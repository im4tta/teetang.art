/** Builds each thing of a town out of simple shapes. */
import { ShapeUtils, Vector2, type BufferGeometry } from "three";
import { GLASS, HOUSE, Kit, LAMP, PLAIN, TILED, WINDOWS, type Three } from "@/features/shop/kit";
import { LANDMARKS } from "@/features/shop/landmarks";
import { broadTree, sugarPalm } from "@/features/shop/trees";
import type { Flat, Shape, Style, Thing } from "./plan";

const WALLS = ["#f4ecdb", "#f5e2b8", "#eccfb8", "#dbe7d9", "#d6e2ea", "#ebe8e3", "#f2d9cb"];
const TOWERS = ["#c3d2e0", "#d6dee6", "#adc1d4", "#e4e2dc", "#b9cbd6"];
const HALL = "#e2dfd6";
const TILES = ["#c4603a", "#b9532f", "#cf7a48", "#5f8dab", "#5c9a76"];
const ROOFS = ["#cdc8bc", "#bdbab2", "#d6cfc0", "#b3afa8", "#c9b9a6"];
const GARDEN = "#8fb56c";
const STEEL = "#dfe4e8";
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
      (pitched
        ? pick(TILES, luck(thing, 2))
        : tower && luck(thing, 4) < 0.3
          ? GARDEN
          : pick(ROOFS, luck(thing, 5))),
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
  // Shops and shutters below, or a tower all of glass.
  const front = high > 26 ? (luck(thing, 6) < 0.45 ? GLASS : WINDOWS) : HOUSE;
  for (const ring of rings)
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length]!;
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (long < 0.05) return;
      // Whole windows only, and none on a wall too short for one.
      const count = Math.round(long / 3.2);
      kit.quad([a[0], base, a[1]], [b[0], base, b[1]], [b[0], high, b[1]], [a[0], high, a[1]], wall, count ? front : PLAIN, [[0, base], [count * 3.2, base], [count * 3.2, high], [0, high]]); // prettier-ignore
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
  // The walls go on a little above a flat roof.
  const top = high - base > 5 ? high - 0.9 : high;
  const spots: { x: number; z: number; room: number }[] = [];
  for (const corners of ShapeUtils.triangulateShape(flat[0]!, flat.slice(1))) {
    const [a, b, c] = corners.map((n) => points[n]!) as [Vector2, Vector2, Vector2];
    kit.triangle(
      [a, b, c].map(({ x, y }): Three => [x, top, y]),
      roof,
    );
    const sides = [a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)];
    // As far as the nearest side of the triangle.
    const room = Math.abs(ShapeUtils.area([a, b, c]) * 2) / (sides[0]! + sides[1]! + sides[2]!);
    const at = (p: "x" | "y") =>
      (a[p] * sides[1]! + b[p] * sides[2]! + c[p] * sides[0]!) /
      (sides[0]! + sides[1]! + sides[2]!);
    spots.push({ x: at("x"), z: at("y"), room });
  }
  if (top === high) return;
  // The room of the stairs or lift on the roof, water tanks, and the cooling of a hall.
  spots.sort((a, b) => b.room - a.room);
  spots.slice(0, 5).forEach(({ x, z, room }, i) => {
    if (room < 1.7) return;
    const size = Math.min(room * 1.1, high > 26 ? 9 : 4);
    if (!i) return kit.box([size, high > 26 ? 4.2 : 3, size], [x, top, z], wall);
    if (high <= 26 && wide * deep < 900 && luck(thing, 6 + i) < 0.7) {
      const r = Math.min(1.1, room * 0.5);
      kit.box([r * 1.6, 1, r * 1.6], [x, top, z], "#8b8f94");
      return kit.turned([[0, 2.6], [r * 0.8, 2.4], [r, 2], [r, 0]], [x, top + 1, z], STEEL, 8); // prettier-ignore
    }
    for (const side of [-1, 1])
      kit.box([size * 0.8, 1.5, size * 0.4], [x, top, z + side * size * 0.35], STEEL);
  });
}

/** Metres above the ground along a bridge: up a ramp, level, and down again. */
function deckHeight(at: number, long: number, high: number, joined: [boolean, boolean], slope = 9) {
  const ramp = Math.min(long * 0.4, high * slope);
  const up = (metres: number) => {
    const part = Math.min(1, Math.max(0, metres / ramp));
    return part * part * (3 - 2 * part);
  };
  return high * Math.min(joined[0] ? 1 : up(at), joined[1] ? 1 : up(long - at));
}

/**
 * A deck on piers along a line. An end that is `joined` goes on in the next bridge.
 * No piers stand within `clear` metres of its middle.
 */
export function span(
  kit: Kit,
  points: Flat[],
  wide: number,
  high: number,
  joined: [boolean, boolean] = [false, false],
  { slope = 9, clear = 0 } = {},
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
      y: deckHeight(marks[i]!, long, high, joined, slope) + 0.35,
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
      if (b.y > 2.5 && Math.abs(marks[i]! - long / 2) > clear)
        kit.inside([line[i]![0], 0, line[i]![1]], (b.turn * 180) / Math.PI, () =>
          kit.box([1.6, b.y - 1, wide * 0.62], [0, 0, 0], CONCRETE),
        );
    }
  }
  return long;
}

/** As a big one climbs: some four metres in a hundred. */
const GENTLE = 22;
const LEVEL: [boolean, boolean] = [false, false];

/** What a bridge is held up by; short ones need nothing. */
export const styleOf = ({ style, wide }: Shape): Style => style ?? (wide < 110 ? "plain" : "hung");

/** Metres above the ground of the road on a bridge, `x` metres from its middle. */
export function deckOf(thing: Shape, x: number) {
  const { wide: long, high } = thing;
  const style = styleOf(thing);
  if (style === "road") return 0.35;
  const slope = style === "hung" || (style === "plain" && !thing.style) ? 9 : GENTLE;
  return deckHeight(x + long / 2, long, high, LEVEL, slope) + 0.35;
}

const WHITE = "#f3f1ea";
const GOLD = "#f0b545";

/** Lamps along both edges, lanes, and a kerb down the middle of a broad one. */
function furnish(kit: Kit, thing: Thing) {
  const { wide: long, deep: wide } = thing;
  const y = (x: number) => deckOf(thing, x);
  const strip = (z: number, half: number, from: number, to: number, colour: string, up = 0.06) =>
    kit.quad([from, y(from) + up, z - half], [to, y(to) + up, z - half], [to, y(to) + up, z + half], [from, y(from) + up, z + half], colour); // prettier-ignore
  const broad = wide > 18;
  for (let x = -long / 2; x < long / 2 - 1; x += 10) {
    const to = Math.min(long / 2, x + 10);
    if (broad) {
      strip(0, 1.2, x, to, "#d9d4c6", 0.3);
      for (const side of [-1, 1]) {
        // The footpath, and the dashes between the two lanes.
        strip(side * (wide / 2 - 1.6), 1.2, x, to, "#d9d4c6", 0.2);
        strip(side * (wide / 4 - 0.6), 0.14, x, x + (to - x) * 0.5, "#ffffff");
      }
    } else strip(0, 0.14, x, x + (to - x) * 0.5, "#ffffff");
  }
  if (wide < 8) return;
  const posts = Math.max(1, Math.round(long / 42));
  for (let i = 0; i < posts; i++) {
    const x = -long / 2 + ((i + 0.5) * long) / posts;
    for (const side of [-1, 1]) {
      const z = side * (wide / 2 - 0.4);
      kit.box([0.28, 8, 0.28], [x, y(x), z], "#c9ccd0");
      kit.box([0.6, 0.3, 2], [x, y(x) + 8, z - side], "#ffe2a8", LAMP);
    }
  }
}

/** A tower like an A over the road, with a golden tip, and its two fans of cables. */
function stayed(kit: Kit, thing: Thing, x: number, reach: number) {
  const { deep: wide } = thing;
  const road = deckOf(thing, x);
  const top = road + reach * 0.62;
  // Wide enough at its foot to stand clear of the road.
  const foot = (wide / 2 + 3.6) / (1 - road / top);
  const thick = Math.max(0.7, reach * 0.0115);
  kit.floodlit = true;
  kit.box([thick * 7, 4, foot * 2 + thick * 8], [x, 0, 0], CONCRETE);
  // How far aside a leg stands at a height.
  const lean = (y: number) => foot * (1 - y / (top * 1.02));
  for (const side of [-1, 1]) {
    kit.bar([x, 2, side * lean(2)], [x, top, side * lean(top)], thick * 1.7, WHITE, thick * 0.9);
    const strands = Math.max(5, Math.min(16, Math.round(reach / 12)));
    for (const way of [-1, 1])
      for (let i = 1; i <= strands; i++) {
        const out = x + way * reach * (0.1 + (0.9 * i) / strands);
        const up = road + (top - road) * (0.5 + (0.45 * i) / strands);
        kit.bar([x, up, side * lean(up)], [out, deckOf(thing, out) + 0.4, side * (wide / 2 - 0.3)], 0.2, i % 3 ? WHITE : GOLD); // prettier-ignore
      }
  }
  kit.box([thick * 2, thick * 2, lean(road) * 2 + 1], [x, road - thick * 2 - 1.2, 0], WHITE);
  kit.cone(thick * 1.7, reach * 0.14, [x, top - thick, 0], GOLD, 8);
  kit.floodlit = false;
}

/** Two bows over the road that carry it. */
function bowed(kit: Kit, thing: Thing) {
  const { wide: long, deep: wide } = thing;
  const half = Math.min(long * 0.32, 130);
  const rise = half * 0.42;
  const y = (x: number) => deckOf(thing, x) + rise * (1 - (x / half) ** 2);
  const steps = 18;
  kit.floodlit = true;
  for (let i = 0; i < steps; i++) {
    const [a, b] = [i, i + 1].map((k) => -half + (2 * half * k) / steps) as [number, number];
    for (const z of [-wide / 2 - 0.5, wide / 2 + 0.5]) {
      kit.bar([a, y(a), z], [b, y(b), z], 0.9, WHITE);
      if (i < steps - 1) kit.bar([b, deckOf(thing, b), z], [b, y(b), z], 0.16, WHITE);
    }
    if (i > 4 && i < steps - 5 && i % 2) kit.bar([b, y(b), -wide / 2], [b, y(b), wide / 2], 0.4, WHITE); // prettier-ignore
  }
  kit.floodlit = false;
}

/** A road someone has drawn on the ground. */
function road(kit: Kit, thing: Thing) {
  const { wide: long, deep: wide } = thing;
  const lay = (half: number, y: number, colour: string) => {
    const [x, z] = [long / 2, half];
    kit.quad([-x, y, -z], [x, y, -z], [x, y, z], [-x, y, z], colour);
    // Round ends, so that the next piece joins at any angle.
    for (const end of [-1, 1])
      for (let k = 0; k < 6; k++) {
        const rim = (i: number): Three => [
          end * (x + Math.sin((i * Math.PI) / 6) * z),
          y,
          Math.cos((i * Math.PI) / 6) * z,
        ];
        kit.triangle([[end * x, y, 0], rim(k), rim(k + 1)], colour);
      }
  };
  lay(wide / 2 + 1.5, 0.2, "#eae5d8");
  lay(wide / 2, 0.35, ASPHALT);
}

/** Two towers, with the road hanging from the ropes between them. */
function hung(kit: Kit, { wide: long, deep: wide, high }: Thing) {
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

/** A bridge someone has put there, in the way they chose. */
function bridge(kit: Kit, thing: Thing) {
  const { wide: long, deep: wide, high } = thing;
  const style = styleOf(thing);
  if (style === "road") {
    road(kit, thing);
    return furnish(kit, thing);
  }
  // How far its cables or bows hold it, each way from the middle.
  const two = Math.min(long * 0.21, 110);
  const free = { one: Math.min(long * 0.4, 190), two: two * 2, arch: Math.min(long * 0.32, 130), hung: 0, plain: 0 }[style]; // prettier-ignore
  const ends: Flat[] = [[-long / 2, 0], [long / 2, 0]]; // prettier-ignore
  const old = !thing.style;
  span(kit, ends, wide, high, LEVEL, { slope: old || style === "hung" ? 9 : GENTLE, clear: free * 0.95 }); // prettier-ignore
  if (!old) furnish(kit, thing);
  if (style === "one") stayed(kit, thing, 0, free);
  if (style === "two") for (const side of [-1, 1]) stayed(kit, thing, side * two, two);
  if (style === "arch") bowed(kit, thing);
  if (style === "hung" && long >= 40) hung(kit, thing);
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
