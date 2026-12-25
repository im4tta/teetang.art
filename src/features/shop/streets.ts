/** The streets of one map tile: where asphalt and houses lie, and what stands along the kerb. */
import { classifyRings, VectorTile } from "@mapbox/vector-tile";
import Pbf from "pbf";
import { WIDTHS } from "./pave";
import type { Stop } from "./signals";

type Spot = [x: number, z: number];
export interface Way {
  line: Spot[];
  /** Metres from the start at each point. */
  marks: number[];
  long: number;
  wide: number;
  kind: string;
  oneWay: boolean;
  /** Where its traffic waits at a red light. */
  stops?: Stop[];
}
export interface Stand {
  x: number;
  z: number;
  /** The street's own heading there, in radians from east towards south. */
  turn: number;
  /** 1 on the right of the way, -1 on the left. */
  side: number;
}

export const ROAD = 1;
const BUILT = 2;
const WET = 4;
const PATH = 8;
/** Squares across a tile: about 2 metres each. */
const GRID = 1200;
const BIG = /trunk|primary|secondary|tertiary/;

export const luck = (n: number) => Math.abs(Math.sin(n * 12.9898) * 43758.5453) % 1;

export function within(rings: { x: number; y: number }[][], x: number, y: number) {
  let inside = false;
  for (const ring of rings)
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [a, b] = [ring[i]!, ring[j]!];
      if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x)
        inside = !inside;
    }
  return inside;
}

/** The spot `metres` along the way, and its heading. */
export function along({ line, marks }: Way, metres: number, from = 1) {
  let i = from;
  while (i < line.length - 1 && marks[i]! < metres) i++;
  while (i > 1 && marks[i - 1]! > metres) i--;
  const [a, b] = [line[i - 1]!, line[i]!];
  const part = (metres - marks[i - 1]!) / (marks[i]! - marks[i - 1]! || 1);
  return {
    x: a[0] + (b[0] - a[0]) * part,
    z: a[1] + (b[1] - a[1]) * part,
    turn: Math.atan2(b[1] - a[1], b[0] - a[0]),
    i,
  };
}

/** `place` turns a spot of the tile, from 0 to 1 across, into metres. */
export function readStreets(tile: ArrayBuffer, place: (x: number, y: number) => Spot) {
  const { layers } = new VectorTile(new Pbf(tile));
  const { transportation, building, water } = layers;
  const [west, north] = place(0, 0);
  const across = place(1, 0)[0] - west;
  const grid = new Uint8Array(GRID * GRID);
  const cell = across / GRID;
  const at = (x: number, z: number) => {
    const [i, j] = [Math.floor((x - west) / cell), Math.floor((z - north) / cell)];
    return i < 0 || j < 0 || i >= GRID || j >= GRID ? 0 : grid[j * GRID + i]!;
  };
  const inside = ([x, z]: Spot, more = 0) =>
    x >= west - more && z >= north - more && x < west + across + more && z < north + across + more;

  const ways: Way[] = [];
  for (let n = 0; transportation && n < transportation.length; n++) {
    const feature = transportation.feature(n);
    const { class: type, oneway, brunnel } = feature.properties;
    const kind = String(type);
    if (feature.type !== 2 || brunnel === "tunnel" || kind === "ferry") continue;
    const wide = WIDTHS[kind] ?? (/path/.test(kind) ? 1.5 : 0);
    if (!wide) continue;
    for (const raw of feature.loadGeometry()) {
      const line = raw.map((p) => place(p.x / transportation.extent, p.y / transportation.extent));
      const marks = [0];
      for (let i = 1; i < line.length; i++)
        marks.push(
          marks[i - 1]! + Math.hypot(line[i]![0] - line[i - 1]![0], line[i]![1] - line[i - 1]![1]),
        );
      const long = marks[marks.length - 1]!;
      if (line.length < 2 || long < 1) continue;
      if (oneway === -1) {
        line.reverse();
        marks.splice(0, marks.length, ...marks.map((m) => long - m).reverse());
      }
      const way: Way = { line, marks, long, wide, kind, oneWay: Boolean(oneway) };
      if (wide > 2) ways.push(way);
      const reach = Math.max(0, Math.round(wide / 2 / cell - 0.2));
      let from = 1;
      for (let m = 0; m <= long; m += Math.max(cell, wide / 3)) {
        const spot = along(way, m, from);
        from = spot.i;
        const [i, j] = [Math.floor((spot.x - west) / cell), Math.floor((spot.z - north) / cell)];
        for (let v = Math.max(0, j - reach); v <= Math.min(GRID - 1, j + reach); v++)
          for (let u = Math.max(0, i - reach); u <= Math.min(GRID - 1, i + reach); u++)
            grid[v * GRID + u]! |= wide > 2 ? ROAD : PATH;
      }
    }
  }
  for (const [layer, mark] of [
    [building, BUILT],
    [water, WET],
  ] as const)
    for (let n = 0; layer && n < layer.length; n++)
      for (const rings of classifyRings(layer.feature(n).loadGeometry())) {
        // Row by row: between every other pair of edges lies the inside.
        const scaled = rings.map((ring) =>
          ring.map(({ x, y }) => [(x / layer.extent) * GRID, (y / layer.extent) * GRID] as Spot),
        );
        // A house also claims the squares its edge runs through.
        const more = mark === BUILT ? 0.5 : 0;
        const ys = scaled[0]!.map(([, y]) => y);
        const low = Math.min(GRID - 1, Math.floor(Math.max(...ys)));
        for (let row = Math.max(0, Math.floor(Math.min(...ys))); row <= low; row++) {
          for (const y of more ? [row + 0.25, row + 0.75] : [row + 0.5]) {
            const cuts: number[] = [];
            for (const ring of scaled)
              for (let i = 1; i < ring.length; i++) {
                const [a, b] = [ring[i - 1]!, ring[i]!];
                if (a[1] > y !== b[1] > y)
                  cuts.push(a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]));
              }
            cuts.sort((a, b) => a - b);
            for (let i = 1; i < cuts.length; i += 2) {
              const from = Math.max(0, Math.round(cuts[i - 1]! - more));
              const to = Math.min(GRID, Math.round(cuts[i]! + more));
              for (let x = from; x < to; x++) grid[row * GRID + x]! |= mark;
            }
          }
        }
      }

  /** Whether nothing is within a pace of the spot. */
  const free = (x: number, z: number, gap = 1.2) =>
    !(at(x, z) || at(x + gap, z) || at(x - gap, z) || at(x, z + gap) || at(x, z - gap));

  /** Places beside the asphalt, `every` metres; `off` is their distance from it. */
  function beside(way: Way, every: number, off: number, side: 1 | -1 | 0, start = every / 2) {
    const found: Stand[] = [];
    for (let m = start, n = 0; m < way.long; m += every, n++) {
      const spot = along(way, m);
      const hand = side || (n % 2 ? 1 : -1);
      const reach = (way.wide / 2 + off) * hand;
      const x = spot.x - Math.sin(spot.turn) * reach;
      const z = spot.z + Math.cos(spot.turn) * reach;
      if (inside([x, z])) found.push({ x, z, turn: spot.turn, side: hand });
    }
    return found;
  }

  return {
    ways,
    at,
    inside,
    free,
    /** Whether a street is seen from there, looking (dx, dz), before any other house. */
    facesStreet(x: number, z: number, dx: number, dz: number) {
      for (let m = 1.5; m <= 9; m += 1.5) {
        const what = at(x + dx * m, z + dz * m);
        if (what & ROAD) return true;
        if (m > 2 && what & BUILT) return false;
      }
      return false;
    },
    lamps: () =>
      ways
        .filter(({ kind, long }) => BIG.test(kind) && long > 30)
        .flatMap((way) => beside(way, 32, 1.7, 0))
        .filter(({ x, z }) => !at(x, z)),
    /** Trees between the lamps of the large streets. */
    avenue: () =>
      ways
        .filter(({ kind, long }) => BIG.test(kind) && long > 40)
        .flatMap((way) => [...beside(way, 32, 1.9, 1, 8), ...beside(way, 32, 1.9, -1, 24)])
        .filter(({ x, z }) => free(x, z, 0.8)),
    /** Rows of poles along the small streets, each row tied together by its cables. */
    poles: () =>
      ways
        .filter(({ kind, long }) => kind === "minor" && long > 60)
        .map((way) => beside(way, 36, 0.7, 1, 6).filter(({ x, z }) => !(at(x, z) & (ROAD | WET)))),
    parked: () =>
      ways
        .filter(({ kind, long }) => /minor|tertiary/.test(kind) && long > 25)
        .flatMap((way, n) => beside(way, 9, 0.4, 0, 4 + luck(n) * 5))
        .filter(({ x, z }) => luck(x + z) < 0.42 && free(x, z, 1)),
  };
}
export type Streets = ReturnType<typeof readStreets>;
