/** The houses of one map tile, with windows, tiled roofs, water tanks and pagodas. */
import { classifyRings, VectorTile } from "@mapbox/vector-tile";
import Pbf from "pbf";
import { ShapeUtils, Vector2 } from "three";
import type { Heights } from "./heights";
import { BACK, HOUSE, Kit, LAMP, PLAIN, RAIL, TILED, WINDOWS } from "./kit";
import { vihara } from "./khmer";
import type { Streets } from "./streets";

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

/** What a house needs to know to turn its shop to the street; `rich` adds balconies. */
interface Front {
  streets: Streets;
  rich: boolean;
}
const AWNINGS = ["#2f6ea3", "#2f7d57", "#b23b34", "#d9a63a", "#e4e1d8", "#7a7f86"];
const BOARDS = ["#c8322b", "#1f5fa8", "#1d7a4b", "#e8b52c", "#f2f2ee", "#6b2f7a", "#e0702a"];

/** Awnings, name boards, balconies and coolers on a wall that looks at a street. */
function shopfront(
  kit: Kit,
  a: Spot,
  b: Spot,
  out: Spot,
  high: number,
  paint: string,
  rich: boolean,
) {
  const long = apart(a, b);
  const at = middle([a, b]);
  // Along x to the right, z towards the street.
  const turn = (Math.atan2(out[0], out[1]) * 180) / Math.PI;
  const shops = Math.max(1, Math.round(long / 4.6));
  const wide = long / shops;
  const floors = Math.round(high / 3.4);
  const balconies = luck(at, 11) < 0.45;
  kit.inside([at[0], 0, at[1]], turn, () => {
    for (let n = 0; n < shops; n++) {
      const x = (n + 0.5) * wide - long / 2;
      const own = (k: number) => luck([at[0] + n * 31, at[1]], k);
      const [l, r] = [x - wide / 2 + 0.12, x + wide / 2 - 0.12];
      const board = own(12) < 0.55;
      if (board) {
        const colour = pick(BOARDS, own(13));
        kit.quad([l, 2.95, 0.22], [r, 2.95, 0.22], [r, 3.85, 0.3], [l, 3.85, 0.3], colour, LAMP);
        // A paler band stands for the writing, which is nobody's real name.
        kit.quad(
          [l + wide * 0.14, 3.25, 0.27],
          [r - wide * 0.14, 3.25, 0.27],
          [r - wide * 0.14, 3.5, 0.3],
          [l + wide * 0.14, 3.5, 0.3],
          colour === "#f2f2ee" || colour === "#e8b52c" ? "#3a3a3a" : "#f6f2e6",
          LAMP,
        );
      }
      if (own(14) < 0.6) {
        const colour = pick(AWNINGS, own(15));
        kit.quad([l, 2.9, 0.05], [r, 2.9, 0.05], [r, 2.4, 1.7], [l, 2.4, 1.7], colour);
        kit.quad([l, 2.4, 1.7], [r, 2.4, 1.7], [r, 2.2, 1.7], [l, 2.2, 1.7], colour);
      }
      if (!rich || floors > 6) continue;
      for (let floor = 1; floor < floors; floor++) {
        const y = floor * 3.4;
        if (balconies && !(board && floor === 1 && own(16) < 0.3)) {
          const [d, top] = [1.05, y + 1];
          kit.quad([l, y, 0], [r, y, 0], [r, y, d], [l, y, d], "#d5d0c4");
          kit.quad([l, y - 0.16, d], [r, y - 0.16, d], [r, y, d], [l, y, d], paint);
          kit.quad(
            [l, y - 0.16, 0],
            [r, y - 0.16, 0],
            [r, y - 0.16, d],
            [l, y - 0.16, d],
            "#8f8a80",
          );
          const bars: Spot[] = [
            [0, 0],
            [wide, 0],
            [wide, 1],
            [0, 1],
          ];
          const rail = own(17) < 0.3 ? PLAIN : RAIL;
          const tint = rail === RAIL ? "#50565c" : paint;
          kit.quad([l, y, d], [r, y, d], [r, top, d], [l, top, d], tint, rail, bars);
          if (own(18 + floor) < 0.15)
            // Plants and washing.
            kit.box(
              [0.5, 0.75, 0.4],
              [l + 0.6, y, d - 0.35],
              own(20) < 0.5 ? "#5c8746" : "#c9776a",
            );
        } else if (own(24 + floor) < 0.22)
          kit.box([0.85, 0.6, 0.34], [r - 0.7, y + 0.35, 0.2], "#d9dbd8");
      }
    }
  });
}

function walls(
  kit: Kit,
  ring: Spot[],
  from: number,
  to: number,
  colour: string,
  style: number,
  front?: Front,
) {
  const turned = ShapeUtils.area(ring.map(([x, z]) => new Vector2(x, z))) > 0 ? 1 : -1;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    const long = apart(a, b);
    if (long < 0.3) return;
    const out: Spot = [((b[1] - a[1]) / long) * turned, ((a[0] - b[0]) / long) * turned];
    const street =
      style === HOUSE &&
      long > 2.4 &&
      (!front || front.streets.facesStreet((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, ...out));
    if (street && front) shopfront(kit, a, b, out, to, colour, front.rich);
    // Whole windows only, and none on a wall too short for one.
    const count = Math.round(long / 3.2);
    const end = count * 3.2;
    kit.quad(
      [a[0], from, a[1]],
      [b[0], from, b[1]],
      [b[0], to, b[1]],
      [a[0], to, a[1]],
      colour,
      !count ? PLAIN : style === HOUSE && !street ? BACK : style,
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
  {
    known,
    measured,
    base,
    colour,
  }: { known: number; measured: number; base: number; colour?: string },
  worship: Spot[],
  front?: Front,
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
  // The map seldom says how high; then it is as measured from above, or else likely.
  const storeys =
    area < 60 ? 1 + luck(at, 1) * 2 : area < 1500 ? 2 + luck(at, 1) * 3 : 2 + luck(at, 1);
  const floors = measured ? Math.max(1, Math.round(measured / 3.4)) : Math.floor(storeys);
  const high = known === UNKNOWN ? floors * 3.4 : known;
  const paint = colour ?? pick(WALLS, luck(at, 2));
  for (const each of rings)
    walls(kit, each, base, high, paint, colour || high > 28 ? WINDOWS : HOUSE, front);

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
    const slope = Math.hypot(wide / 2, top - high);
    const marks: [number, number][] = [
      [0, 0],
      [long, 0],
      [long, slope],
      [0, slope],
    ];
    kit.quad(eave(a), eave(b), far, near, roof, TILED, marks);
    kit.quad(eave(c), eave(d), near, far, roof, TILED, marks);
    const end = [marks[0]!, [wide, 0], [wide / 2, slope]] as [number, number][];
    kit.triangle([eave(b), eave(c), far], cut ? roof : paint, cut ? TILED : PLAIN, end);
    kit.triangle([eave(d), eave(a), near], cut ? roof : paint, cut ? TILED : PLAIN, end);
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

/** The middle one of the heights measured over a house. */
function measure(ring: { x: number; y: number }[], extent: number, heights: Heights) {
  const [mx, my] = [0, 1].map(
    (k) => ring.slice(0, -1).reduce((sum, p) => sum + (k ? p.y : p.x), 0) / (ring.length - 1),
  ) as [number, number];
  const found = [{ x: mx, y: my }, ...ring.slice(0, -1)]
    // Corners are half drawn in, off the street and the neighbour.
    .map((p) => heights((p.x + (mx - p.x) / 2) / extent, (p.y + (my - p.y) / 2) / extent))
    .filter(Boolean)
    .sort((a, b) => a - b);
  return found[Math.floor(found.length / 2)] ?? 0;
}

/** Milliseconds of building at a time, so that the ride goes on smoothly meanwhile. */
const SLICE = 8;

/** `place` turns a spot of the tile, from 0 to 1 across, into metres. */
export async function buildHouses(
  tile: ArrayBuffer,
  place: (x: number, y: number) => Spot,
  taken: (spot: Spot) => boolean,
  heights?: Heights,
  front?: Front,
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
  let slice = SLICE;
  for (let i = 0; building && i < building.length; i++) {
    const feature = building.feature(i);
    const { render_height, render_min_height, hide_3d, colour } = feature.properties;
    if (hide_3d) continue;
    for (const polygon of classifyRings(feature.loadGeometry())) {
      if (performance.now() - since > slice) {
        const rested = performance.now();
        await new Promise((resume) => setTimeout(resume));
        since = performance.now();
        // Where pictures take long anyway, longer slices are not felt, and the town comes sooner.
        slice = Math.min(60, Math.max(SLICE, (since - rested) * 0.3));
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
          measured: heights ? measure(polygon[0]!, building.extent, heights) : 0,
          base: Number(render_min_height) || 0,
          // Seldom told, and then of old stone more than of paint.
          ...(/^#[0-9a-f]{6}$/i.test(String(colour)) && { colour: String(colour) }),
        },
        worship,
        front,
      );
    }
  }
  return kit.finish();
}
