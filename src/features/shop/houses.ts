/** The houses of one map tile, with windows, tiled roofs, water tanks and pagodas. */
import { classifyRings, VectorTile } from "@mapbox/vector-tile";
import Pbf from "pbf";
import { ShapeUtils, Vector2 } from "three";
import { Kit, PLAIN, WINDOWS } from "./kit";
import { vihara } from "./landmarks";

/** Metres east and south of the middle the town is built round. */
type Spot = [x: number, z: number];

/** The map gives this height to a house whose own it does not know. */
const UNKNOWN = 5;
const WALLS = [
  "#f1ead9",
  "#f3dfb1",
  "#e9c9b1",
  "#d5e3d3",
  "#cfdde6",
  "#e4e2de",
  "#f0d3c4",
  "#dcd3c0",
];
const TILES = ["#b4532f", "#a8452b", "#c1693c", "#4f7f9c", "#4d8a68", "#9b8f84"];
const TANK = "#cfd6dc";

/** The same number for the same house every time. */
const luck = ([x, z]: Spot, n: number) =>
  Math.abs(Math.sin(Math.round(x) * 12.9898 + Math.round(z) * 78.233 + n) * 43758.5453) % 1;
const pick = <T>(list: T[], part: number) => list[Math.floor(part * list.length)]!;
const apart = (a: Spot, b: Spot) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const middle = (ring: Spot[]): Spot => [
  ring.reduce((sum, [x]) => sum + x, 0) / ring.length,
  ring.reduce((sum, [, z]) => sum + z, 0) / ring.length,
];

/** The four corners of a plain house, its long side first; nothing for any other shape. */
function oblong(ring: Spot[]): Spot[] | null {
  const corners = ring.filter((b, i) => {
    const a = ring[(i + ring.length - 1) % ring.length]!;
    const c = ring[(i + 1) % ring.length]!;
    const bend = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    return Math.abs(bend) > 0.12 * apart(a, b) * apart(b, c);
  });
  if (corners.length !== 4) return null;
  const [a, b, c, d] = corners as [Spot, Spot, Spot, Spot];
  if (Math.abs(apart(a, c) - apart(b, d)) > 0.2 * apart(a, c)) return null;
  return apart(a, b) >= apart(b, c) ? [a, b, c, d] : [b, c, d, a];
}

function walls(kit: Kit, ring: Spot[], from: number, to: number, colour: string) {
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    const long = apart(a, b);
    if (long < 0.3) return;
    // Whole windows only, and none on a wall too short for one.
    const count = Math.round(long / 3.2);
    const end = count * 3.2;
    kit.quad(
      [a[0], from, a[1]],
      [b[0], from, b[1]],
      [b[0], to, b[1]],
      [a[0], to, a[1]],
      colour,
      count ? WINDOWS : PLAIN,
      [
        [0, from],
        [end, from],
        [end, to],
        [0, to],
      ],
    );
  });
}

function house(
  kit: Kit,
  rings: Spot[][],
  { known, base, colour }: { known: number; base: number; colour?: string },
  worship: Spot[],
) {
  const [ring] = rings as [Spot[]];
  const at = middle(ring);
  const area = Math.abs(ShapeUtils.area(ring.map(([x, z]) => new Vector2(x, z))));
  if (area < 8) return;
  const four = oblong(ring);
  const [long, wide] = four ? [apart(four[0]!, four[1]!), apart(four[1]!, four[2]!)] : [0, 0];
  if (
    four &&
    area > 120 &&
    area < 1500 &&
    wide > 7 &&
    worship.some((spot) => apart(spot, at) < long)
  ) {
    const [a, b] = four as [Spot, Spot];
    const turn = (Math.atan2(a[1] - b[1], b[0] - a[0]) * 180) / Math.PI;
    kit.inside([at[0], 0, at[1]], turn, () => {
      vihara(kit, long, wide);
    });
    return;
  }
  // Most are two to four storeys; the open data seldom says.
  const storeys =
    area < 60 ? 1 + luck(at, 1) * 2 : area < 1500 ? 2 + luck(at, 1) * 3 : 2 + luck(at, 1);
  const high = known === UNKNOWN ? Math.floor(storeys) * 3.4 : known;
  const paint = colour ?? pick(WALLS, luck(at, 2));
  for (const each of rings) walls(kit, each, base, high, paint);

  if (!colour && four && high < 15 && wide > 4 && area < 700 && luck(at, 3) < 0.65) {
    const [a, b, c, d] = four as [Spot, Spot, Spot, Spot];
    const roof = pick(TILES, luck(at, 4));
    const top = high + wide * 0.32;
    // Sloping on all four sides, or with a gable at either end.
    const cut = luck(at, 5) < 0.5 ? wide / 2 / long : 0;
    const ridge = (p: Spot, q: Spot, r: Spot, s: Spot): [number, number, number] => {
      const [m, o] = [middle([p, q]), middle([r, s])];
      return [m[0] + (o[0] - m[0]) * cut, top, m[1] + (o[1] - m[1]) * cut];
    };
    const [near, far] = [ridge(d, a, b, c), ridge(b, c, d, a)];
    const eave = ([x, z]: Spot): [number, number, number] => [
      x + (x - at[0]) * 0.05,
      high,
      z + (z - at[1]) * 0.05,
    ];
    kit.quad(eave(a), eave(b), far, near, roof);
    kit.quad(eave(c), eave(d), near, far, roof);
    kit.triangle([eave(b), eave(c), far], cut ? roof : paint);
    kit.triangle([eave(d), eave(a), near], cut ? roof : paint);
    return;
  }

  // A flat roof inside a low wall, with what stands on it.
  const flat = rings.map((each) => each.map(([x, z]) => new Vector2(x, z)));
  const points = flat.flat();
  for (const [i, j, k] of ShapeUtils.triangulateShape(flat[0]!, flat.slice(1)))
    kit.triangle(
      [i!, j!, k!].map((n) => [points[n]!.x, high - 0.05, points[n]!.y]),
      colour ?? (luck(at, 6) < 0.3 ? "#b98a72" : "#c9c5bc"),
    );
  if (area < 60 || colour) return;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    kit.quad(
      [a[0], high, a[1]],
      [b[0], high, b[1]],
      [b[0], high + 0.9, b[1]],
      [a[0], high + 0.9, a[1]],
      paint,
    );
  });
  if (!four) return;
  const beside = (part: number): Spot => [
    at[0] + (four[0]![0] - at[0]) * part,
    at[1] + (four[0]![1] - at[1]) * part,
  ];
  const [x, z] = beside(0.5);
  kit.box([3, 2.6, 3], [x, high, z], paint);
  if (luck(at, 7) < 0.7) {
    const [tx, tz] = beside(-0.45);
    kit.turned(
      [
        [0.9, 0],
        [0.9, 2],
        [0.3, 2.5],
        [0, 2.5],
      ],
      [tx, high + 0.8, tz],
      TANK,
      8,
    );
  }
}

/** Milliseconds of building at a time, so that the ride goes on smoothly meanwhile. */
const SLICE = 8;

/** `place` turns a spot of the tile, from 0 to 1 across, into metres. */
export async function buildHouses(
  tile: ArrayBuffer,
  place: (x: number, y: number) => Spot,
  taken: (spot: Spot) => boolean,
) {
  const { layers } = new VectorTile(new Pbf(tile));
  const kit = new Kit();
  const { building, poi } = layers;
  const worship: Spot[] = [];
  for (let i = 0; poi && i < poi.length; i++) {
    const feature = poi.feature(i);
    if (feature.properties.class !== "place_of_worship") continue;
    if (
      !/buddhist/i.test(String(feature.properties.subclass)) &&
      !/wat|pagoda|វត្ត/i.test(String(feature.properties.name))
    )
      continue;
    const [[point]] = feature.loadGeometry();
    if (point) worship.push(place(point.x / poi.extent, point.y / poi.extent));
  }
  let since = performance.now();
  for (let i = 0; building && i < building.length; i++) {
    const feature = building.feature(i);
    const { render_height, render_min_height, hide_3d, colour } = feature.properties;
    if (hide_3d) continue;
    for (const polygon of classifyRings(feature.loadGeometry())) {
      if (performance.now() - since > SLICE) {
        await new Promise((resume) => setTimeout(resume));
        since = performance.now();
      }
      const rings = polygon.map((ring) =>
        ring.slice(0, -1).map(({ x, y }) => place(x / building.extent, y / building.extent)),
      );
      if (!rings[0] || rings[0].length < 3 || taken(middle(rings[0]))) continue;
      house(
        kit,
        rings,
        {
          known: Number(render_height) || UNKNOWN,
          base: Number(render_min_height) || 0,
          // Seldom told, and then of old stone more than of paint.
          ...(/^#[0-9a-f]{6}$/i.test(String(colour)) && { colour: String(colour) }),
        },
        worship,
      );
    }
  }
  return kit.finish();
}
