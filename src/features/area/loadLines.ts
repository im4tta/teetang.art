/** Names of the main streets, bridges and rivers, from the most detailed tiles of the map. */
import { VectorTile } from "@mapbox/vector-tile";
import Pbf from "pbf";
import { coveringTiles, plateToLonLat, wrapTileX, type PlateBounds } from "@/features/plate/geo";
import type { NamedLine } from "./drawArea";
import { BIG, TILES } from "./ground";
import { metresApart } from "./mainPlaces";

const ZOOM = 14;
type Spot = NamedLine["spots"][number];
export interface FoundLine {
  names: { en: string; km: string };
  kind: NamedLine["kind"];
  bridge: boolean;
  spots: Spot[];
}

/** Not a name for a poster: "Street 93", "Flyover". */
const PLAIN = /^(street|st\.?|national road)\s*\w*$|flyover|roundabout/i;
const BRIDGE = /bridge|ស្ពាន/i;
/** Names are tried this far apart along their line. */
const APART_M = 180;
const MOST_SPOTS = 30;

// "Mao Tse Toung Boulevard (Street 245)" → "Mao Tse Toung Blvd"
const short = (name: string) =>
  name
    .replace(/\s*\(.*\)$/, "")
    .replace(/\bBoulevard\b/, "Blvd")
    .trim();

async function tilesOf(bounds: PlateBounds) {
  const info = await fetch(TILES);
  if (!info.ok) throw new Error(`tiles-${info.status}`);
  const { tiles } = (await info.json()) as { tiles: string[] };
  return Promise.all(
    coveringTiles(bounds, ZOOM).map(async ([x, y]) => {
      const url = tiles[0]!
        .replace("{z}", String(ZOOM))
        .replace("{x}", String(wrapTileX(x, ZOOM)))
        .replace("{y}", String(y));
      const answer = await fetch(url);
      // Out at sea there may be no tile.
      if (!answer.ok) return null;
      return { x, y, layers: new VectorTile(new Pbf(await answer.arrayBuffer())).layers };
    }),
  );
}

export async function loadLines(
  bounds: PlateBounds,
  center: { lat: number; lon: number },
): Promise<FoundLine[]> {
  const n = 2 ** ZOOM;
  const span = bounds.x1 - bounds.x0;
  const found = new Map<string, FoundLine & { length: number }>();
  for (const tile of await tilesOf(bounds)) {
    if (!tile) continue;
    for (const [layerName, kind, classes] of [
      ["waterway", "water", ["river"]],
      ["transportation_name", "road", BIG],
    ] as const) {
      const layer = tile.layers[layerName];
      for (let i = 0; layer && i < layer.length; i++) {
        const feature = layer.feature(i);
        const p = feature.properties;
        if (!(classes as readonly string[]).includes(String(p.class))) continue;
        const en = short(String(p["name:en"] || p["name:latin"] || p.name || ""));
        if (!en || en.length > 34 || PLAIN.test(en)) continue;
        const line = found.get(en) ?? {
          names: { en, km: short(String(p["name:km"] || p["name:nonlatin"] || en)) },
          kind,
          bridge: BRIDGE.test(en),
          spots: [],
          length: 0,
        };
        found.set(en, line);
        for (const points of feature.loadGeometry()) {
          const at = points.map(({ x, y }) =>
            plateToLonLat(
              bounds,
              ((tile.x + x / layer.extent) / n - bounds.x0) / span,
              ((tile.y + y / layer.extent) / n - bounds.y0) / span,
            ),
          );
          for (let k = 1; k < at.length; k++) {
            const [a, b] = [at[k - 1]!, at[k]!];
            line.length += metresApart(a[1], a[0], b[1], b[0]);
            // The direction over a longer stretch, as the line itself wiggles.
            const [from, to] = [at[Math.max(0, k - 4)]!, at[Math.min(at.length - 1, k + 3)]!];
            const lat = (a[1] + b[1]) / 2;
            const east = (to[0] - from[0]) * Math.cos((lat * Math.PI) / 180);
            line.spots.push({
              lat,
              lon: (a[0] + b[0]) / 2,
              angle: Math.atan((from[1] - to[1]) / (east || 1e-9)),
            });
          }
        }
      }
    }
  }
  const off = ({ lat, lon }: Spot) => metresApart(lat, lon, center.lat, center.lon);
  const lines = [...found.values()].sort((a, b) => b.length - a.length);
  const isBridge = ({ bridge }: FoundLine) => bridge;
  return [
    ...lines.filter(({ kind }) => kind === "water").slice(0, 3),
    ...lines.filter(isBridge).slice(0, 4),
    ...lines.filter((line) => line.kind === "road" && !isBridge(line)).slice(0, 9),
  ].map(({ names, kind, bridge, spots }) => {
    const kept: Spot[] = [];
    for (const spot of spots.sort((a, b) => off(a) - off(b))) {
      if (kept.length >= MOST_SPOTS) break;
      if (kept.every((o) => metresApart(spot.lat, spot.lon, o.lat, o.lon) > APART_M)) {
        kept.push(spot);
      }
    }
    return { names, kind, bridge, spots: kept };
  });
}
