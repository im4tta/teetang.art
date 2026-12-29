/** Builds each thing of a town out of simple shapes. */
import { ShapeUtils, Vector2, type BufferGeometry } from "three";
import { Kit, PLAIN, TILED, WINDOWS, type Three } from "@/features/shop/kit";
import { LANDMARKS } from "@/features/shop/landmarks";
import { broadTree, sugarPalm } from "@/features/shop/trees";
import type { Flat, Thing } from "./plan";

const WALLS = ["#f4ecdb", "#f5e2b8", "#eccfb8", "#dbe7d9", "#d6e2ea", "#ebe8e3", "#f2d9cb"];
const TOWERS = ["#c3d2e0", "#d6dee6", "#adc1d4", "#e4e2dc", "#b9cbd6"];
const HALL = "#e2dfd6";
const TILES = ["#c4603a", "#b9532f", "#cf7a48", "#5f8dab", "#5c9a76"];
const ROOF = "#d3cfc5";
const GARDEN = "#9cc873";
const CONCRETE = "#cfc9bc";
const ASPHALT = "#5b5e64";

const luck = ({ id }: Thing, n: number) => {
  let sum = n * 97;
  for (let i = 0; i < id.length; i++) sum = (sum * 31 + id.charCodeAt(i)) % 1_000_003;
  return Math.abs(Math.sin(sum * 12.9898) * 43758.5453) % 1;
};
const pick = (list: string[], part: number) => list[Math.floor(part * list.length)]!;
const box = (wide: number, deep: number): Flat[] => [
  [-wide / 2, -deep / 2],
  [wide / 2, -deep / 2],
  [wide / 2, deep / 2],
  [-wide / 2, deep / 2],
];

/** What it is painted with when nobody has chosen. */
export function paints(thing: Thing) {
  const { kind, high, wide, deep } = thing;
  const tower = kind === "tower" || high > 26;
  const hall = !tower && wide * deep > 2600;
  const pitched =
    kind === "house" ||
    (kind === "block" &&
      !thing.base &&
      high < 14 &&
      Math.min(wide, deep) > 4 &&
      wide * deep < 700 &&
      thing.rings?.length === 1 &&
      thing.rings[0]!.length <= 5 &&
      luck(thing, 3) < 0.62);
  return {
    pitched,
    wall: thing.wall ?? (hall ? HALL : pick(tower ? TOWERS : WALLS, luck(thing, 1))),
    roof:
      thing.roof ??
      (pitched ? pick(TILES, luck(thing, 2)) : tower && luck(thing, 4) < 0.4 ? GARDEN : ROOF),
  };
}

/** A building, from its outline; `kit` puts it where it stands. */
function building(kit: Kit, thing: Thing, size: { wide: number; deep: number }) {
  const { wide, deep, high, base = 0 } = thing;
  const [sx, sz] = [wide / size.wide, deep / size.deep];
  const rings = thing.rings?.map((ring) => ring.map(([x, z]): Flat => [x * sx, z * sz])) ?? [
    box(wide, deep),
  ];
  const { pitched, wall, roof } = paints(thing);
  for (const ring of rings)
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length]!;
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (long < 0.05) return;
      // Whole windows only, and none on a wall too short for one.
      const count = Math.round(long / 3.2);
      kit.quad([a[0], base, a[1]], [b[0], base, b[1]], [b[0], high, b[1]], [a[0], high, a[1]], wall, count ? WINDOWS : PLAIN, [[0, base], [count * 3.2, base], [count * 3.2, high], [0, high]]); // prettier-ignore
    });
  if (pitched) {
    // Along the longer side, sloping on all four.
    const [half, side] = [(wide / 2) * 1.05, (deep / 2) * 1.05];
    const flip = side > half;
    const [l, s] = flip ? [side, half] : [half, side];
    const top = high + s * 0.75;
    const at = (x: number, y: number, z: number): Three => (flip ? [z, y, x] : [x, y, z]);
    const [near, far] = [at(-(l - s * 0.9), top, 0), at(l - s * 0.9, top, 0)];
    const slope = Math.hypot(s, top - high);
    const [a, b, c, d] = [
      at(-l, high, -s),
      at(l, high, -s),
      at(l, high, s),
      at(-l, high, s),
    ] as const;
    const marks: Flat[] = [[0, 0], [l * 2, 0], [l * 2 - s, slope], [s, slope]]; // prettier-ignore
    kit.quad(a, b, far, near, roof, TILED, marks);
    kit.quad(d, c, far, near, roof, TILED, marks);
    const end: Flat[] = [[0, 0], [s * 2, 0], [s, slope]]; // prettier-ignore
    kit.triangle([b, c, far], roof, TILED, end);
    kit.triangle([a, d, near], roof, TILED, end);
    return;
  }
  const flat = rings.map((ring) => ring.map(([x, z]) => new Vector2(x, z)));
  const points = flat.flat();
  for (const corners of ShapeUtils.triangulateShape(flat[0]!, flat.slice(1)))
    kit.triangle(
      corners.map((n): Three => [points[n]!.x, high, points[n]!.y]),
      roof,
    );
  // The room of the lift and the water tank.
  if (high > 26 && Math.min(wide, deep) > 14)
    kit.box([wide * 0.3, 3.4, deep * 0.3], [0, high, 0], wall);
}

/** Metres above the ground along a bridge: up a ramp, level, and down again. */
function deckHeight(at: number, long: number, high: number, joined: [boolean, boolean]) {
  const ramp = Math.min(long * 0.4, high * 9);
  const up = (metres: number) => {
    const part = Math.min(1, Math.max(0, metres / ramp));
    return part * part * (3 - 2 * part);
  };
  return high * Math.min(joined[0] ? 1 : up(at), joined[1] ? 1 : up(long - at));
}

/** A deck on piers along a line. An end that is `joined` goes on in the next bridge. */
export function span(
  kit: Kit,
  points: Flat[],
  wide: number,
  high: number,
  joined: [boolean, boolean] = [false, false],
) {
  const line: Flat[] = [];
  points.forEach((b, i) => {
    const a = points[i - 1];
    if (!a) return line.push(b);
    const pieces = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 10));
    for (let k = 1; k <= pieces; k++)
      line.push([a[0] + ((b[0] - a[0]) * k) / pieces, a[1] + ((b[1] - a[1]) * k) / pieces]);
  });
  const marks = [0];
  for (let i = 1; i < line.length; i++)
    marks.push(marks[i - 1]! + Math.hypot(line[i]![0] - line[i - 1]![0], line[i]![1] - line[i - 1]![1])); // prettier-ignore
  const long = marks[marks.length - 1]!;
  const sides = line.map((p, i) => {
    const [a, b] = [line[Math.max(0, i - 1)]!, line[Math.min(line.length - 1, i + 1)]!];
    const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
    const size = Math.hypot(dx, dz) || 1;
    const aside = (metres: number, y: number): Three => [
      p[0] - (dz / size) * metres,
      y,
      p[1] + (dx / size) * metres,
    ];
    return {
      aside,
      y: deckHeight(marks[i]!, long, high, joined) + 0.35,
      turn: Math.atan2(-dz, dx),
    };
  });
  let next = 18;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [sides[i - 1]!, sides[i]!];
    const half = wide / 2;
    kit.quad(a.aside(-half, a.y), a.aside(half, a.y), b.aside(half, b.y), b.aside(-half, b.y), ASPHALT); // prettier-ignore
    for (const side of [-half, half]) {
      // A low wall, and the edge of the deck under it.
      kit.quad(a.aside(side, a.y - 1.1), b.aside(side, b.y - 1.1), b.aside(side, b.y + 0.9), a.aside(side, a.y + 0.9), CONCRETE); // prettier-ignore
      const inner = side * (1 - 0.7 / wide);
      kit.quad(a.aside(side, a.y + 0.9), b.aside(side, b.y + 0.9), b.aside(inner, b.y + 0.9), a.aside(inner, a.y + 0.9), "#e9e4d8"); // prettier-ignore
    }
    if (wide > 8 && i % 2)
      kit.quad(a.aside(-0.15, a.y + 0.05), a.aside(0.15, a.y + 0.05), b.aside(0.15, b.y + 0.05), b.aside(-0.15, b.y + 0.05), "#ffffff"); // prettier-ignore
    if (marks[i]! > next && marks[i]! < long - 8) {
      next = marks[i]! + 32;
      if (b.y > 2.5)
        kit.inside([line[i]![0], 0, line[i]![1]], (b.turn * 180) / Math.PI, () =>
          kit.box([1.6, b.y - 1, wide * 0.62], [0, 0, 0], CONCRETE),
        );
    }
  }
  return long;
}

/** A bridge someone has put there: a long one hangs from two towers. */
function bridge(kit: Kit, { wide: long, deep: wide, high }: Thing) {
  span(kit, [[-long / 2, 0], [long / 2, 0]], wide, high); // prettier-ignore
  if (long < 110) return;
  const steel = "#6f7780";
  const post = long * 0.27;
  const top = high + long * 0.13;
  const deck = (x: number) => deckHeight(x + long / 2, long, high, [false, false]) + 1;
  for (const z of [-wide / 2 - 0.6, wide / 2 + 0.6]) {
    for (const x of [-post, post]) kit.box([2.2, top, 1.6], [x, 0, z], steel);
    const rope = (x: number) => {
      const out = Math.abs(x) - post;
      if (out <= 0) return high + 3 + (top - high - 3) * (x / post) ** 2;
      const part = Math.min(1, out / (long * 0.2));
      return top + (deck(post + long * 0.2) - top) * part;
    };
    const reach = post + long * 0.2;
    const steps = 28;
    for (let i = 0; i < steps; i++) {
      const [a, b] = [i, i + 1].map((k) => -reach + (2 * reach * k) / steps) as [number, number];
      kit.bar([a, rope(a), z], [b, rope(b), z], 0.35, steel);
      if (Math.abs(b) < reach - 1 && rope(b) > deck(b) + 1)
        kit.bar([b, deck(b), z], [b, rope(b), z], 0.12, steel);
    }
  }
  for (const x of [-post, post]) kit.box([1.8, 1.8, wide + 2], [x, top - 2, 0], steel);
}

interface Model {
  geometry: BufferGeometry;
  /** Metres east and south from where it is placed to its middle; the geometry stands on that. */
  middle: Flat;
  wide: number;
  deep: number;
  high: number;
}
const models = new Map<string, Model>();

function measureModel(geometry: BufferGeometry): Model {
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox!;
  const middle: Flat = [(min.x + max.x) / 2, (min.z + max.z) / 2];
  geometry.translate(-middle[0], 0, -middle[1]);
  return { geometry, middle, wide: max.x - min.x, deep: max.z - min.z, high: max.y };
}

/** A landmark by its name, or one of the two trees; built once and kept. */
export function modelOf(name: string): Model | undefined {
  const found = models.get(name);
  if (found) return found;
  let geometry: BufferGeometry;
  if (name === "tree") geometry = broadTree();
  else if (name === "palm") geometry = sugarPalm();
  else {
    const mark = LANDMARKS.find((each) => each.name === name);
    if (!mark) return;
    const kit = new Kit();
    mark.build(kit);
    geometry = kit.finish();
  }
  const model = measureModel(geometry);
  models.set(name, model);
  return model;
}

/** The kept model of a landmark or tree; other things are built to measure by `raise`. */
export const modelFor = ({ kind, id, palm }: Thing) =>
  kind === "mark" ? modelOf(id.slice(1)) : kind === "tree" ? modelOf(palm ? "palm" : "tree") : undefined; // prettier-ignore

/** Builds a house, tower or bridge where it stands. `from` is the size its outline was drawn at. */
export function raise(kit: Kit, thing: Thing, from: { wide: number; deep: number } = thing) {
  kit.inside([thing.x, 0, thing.z], thing.turn, () =>
    thing.kind === "bridge" ? bridge(kit, thing) : building(kit, thing, from),
  );
}
