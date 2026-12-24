import type { Page } from "@playwright/test";
import { zxyToTileId } from "pmtiles";
import { serveTiles } from "./plateTiles";
import { bytes, text, uint, varint, zigzag } from "./vectorTiles";

/**
 * A stand-in for Overture's bucket: every tile holds the same small town, eight
 * by eight blocks with a street along each edge. The other sources stay
 * blocked, as when they are down, so the page must cope without them.
 */

type Properties = Record<string, string | number>;
export interface Feature {
  type: 1 | 2 | 3;
  /** Points in tile units, 0..4096. */
  points: [number, number][];
  properties: Properties;
}

export function layer(name: string, features: Feature[]): number[] {
  const keys: string[] = [];
  const values: (string | number)[] = [];
  const index = <T>(list: T[], value: T) => {
    const at = list.indexOf(value);
    return at >= 0 ? at : list.push(value) - 1;
  };
  const encoded = features.flatMap(({ type, points, properties }) => {
    const tags = Object.entries(properties).flatMap(([key, value]) => [
      index(keys, key),
      index(values, value),
    ]);
    const steps = points.map(([x, y], k) => {
      const [px, py] = k ? points[k - 1] : [0, 0];
      return [zigzag(x - px), zigzag(y - py)];
    });
    const geometry = [
      (1 << 3) | 1,
      ...steps[0],
      ...(steps.length > 1 ? [((steps.length - 1) << 3) | 2, ...steps.slice(1).flat()] : []),
      ...(type === 3 ? [(1 << 3) | 7] : []),
    ];
    return bytes(2, [
      ...bytes(2, tags.flatMap(varint)),
      ...uint(3, type),
      ...bytes(4, geometry.flatMap(varint)),
    ]);
  });
  return bytes(3, [
    ...uint(15, 2),
    ...text(1, name),
    ...encoded,
    ...keys.flatMap((key) => text(3, key)),
    ...values.flatMap((value) =>
      bytes(4, typeof value === "string" ? text(1, value) : uint(4, value)),
    ),
    ...uint(5, 4096),
  ]);
}

const BLOCK = 512;
const steps = Array.from({ length: 9 }, (_, k) => k * BLOCK);

function town(known: Feature[]): Record<string, number[]> {
  const buildings: Feature[] = [];
  const places: Feature[] = [...known];
  for (let i = 0; i < 8; i++) {
    for (let j = 0; j < 8; j++) {
      const [x, y] = [i * BLOCK + 130, j * BLOCK + 130];
      buildings.push({
        type: 3,
        points: [
          [x, y],
          [x + 250, y],
          [x + 250, y + 250],
          [x, y + 250],
        ],
        properties: { id: `b${i}-${j}`, height: 6 + ((i * 3 + j) % 9) * 4 },
      });
      places.push({
        type: 1,
        points: [[x + 60, y + 60]],
        properties: { id: `p${i}-${j}`, basic_category: "restaurant", confidence: 1 },
      });
    }
  }
  const streets = steps.flatMap((at, k): Feature[] => [
    {
      type: 2,
      points: steps.map((x) => [x, at]),
      properties: { id: `h${k}`, subtype: "road", class: k === 4 ? "primary" : "residential" },
    },
    {
      type: 2,
      points: steps.map((y) => [at, y]),
      properties: { id: `v${k}`, subtype: "road", class: "residential" },
    },
  ]);
  return {
    buildings: layer("building", buildings),
    transportation: layer("segment", streets),
    base: layer("land", [{ type: 1, points: [[900, 900]], properties: { class: "tree" } }]),
    places: layer("place", places),
  };
}

/** A PMTiles archive in which one tile stands for a whole zoom level. */
function archive(tile: number[], zoom: number): Buffer {
  const directory = Buffer.from(
    [1, zxyToTileId(zoom, 0, 0), 4 ** zoom, tile.length, 1].flatMap(varint),
  );
  const metadata = Buffer.from("{}");
  const header = Buffer.alloc(127);
  header.write("PMTiles", 0, "ascii");
  header.writeUInt8(3, 7);
  const at = [127, directory.length, 127 + directory.length, metadata.length];
  const tiles = at[2] + metadata.length;
  [...at, 0, 0, tiles, tile.length, 4 ** zoom, 1, 1].forEach((value, k) =>
    header.writeBigUInt64LE(BigInt(value), 8 + k * 8),
  );
  // Clustered, nothing compressed, vector tiles of a single zoom.
  header.set([1, 1, 1, 1, zoom, zoom], 96);
  return Buffer.concat([header, directory, metadata, Buffer.from(tile)]);
}

/** `known`: places in every tile besides the town's nameless restaurants. */
export async function serveCity(page: Page, known: Feature[] = []) {
  await serveTiles(page);
  // Trees, people and measured heights come through our own proxy.
  // No city is ready beforehand: the site answers with its page, and the maps are asked instead.
  await page.route("**/cities/*.bin", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
  );
  await page.route("**/api/raster**", (route) => route.abort());
  const files = Object.fromEntries(
    Object.entries(town(known)).map(([set, tile]) => [
      set,
      archive(tile, set === "base" ? 13 : 14),
    ]),
  );
  await page.route(
    "https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/**",
    (route) => {
      const headers = { "access-control-allow-origin": "*", "access-control-expose-headers": "*" };
      const { pathname } = new URL(route.request().url());
      const set = /(\w+)\.pmtiles$/.exec(pathname)?.[1];
      if (!set)
        return route.fulfill({
          headers,
          contentType: "application/xml",
          body: "<ListBucketResult><Prefix>tiles/2026-12-16.0/</Prefix></ListBucketResult>",
        });
      const file = files[set];
      const range = /bytes=(\d+)-(\d+)/.exec(route.request().headers().range ?? "");
      const [from, to] = range ? [Number(range[1]), Number(range[2])] : [0, file.length - 1];
      const body = file.subarray(from, Math.min(file.length, to + 1));
      return route.fulfill({
        status: 206,
        headers: {
          ...headers,
          "content-range": `bytes ${from}-${from + body.length - 1}/${file.length}`,
        },
        contentType: "application/octet-stream",
        body,
      });
    },
  );
}
