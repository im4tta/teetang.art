/** Traffic signals and marked crossings, only where OpenStreetMap says there are some. */
import type { Point } from "./tour";
import { along, ROAD, type Stand, type Streets, type Way } from "./streets";

export interface Mapped {
  signals: Point[];
  crossings: Point[];
}
/** Made by scripts/generate-signals.py. */
let file: Promise<Mapped> | undefined;
export const loadSignals = (): Promise<Mapped> =>
  (file ??= fetch("/signals.json")
    .then((answer) => (answer.ok ? answer.json() : Promise.reject(new Error("signals"))))
    .catch(() => {
      // Better no signal than one that is not there; the next tour asks again.
      file = undefined;
      return { signals: [], crossings: [] };
    }));

export type Light = "green" | "amber" | "red";
/** Seconds of green, of amber, and of red for everybody. Only the places are real, not the timing. */
const [GO, SLOW, CLEAR] = [16, 3, 1];
const HALF = GO + SLOW + CLEAR;

/** What the streets of an axis see: while one has green or amber the other has red. */
export function lightAt(axis: 0 | 1, seconds: number): Light {
  const at = (seconds + axis * HALF) % (HALF * 2);
  return at < GO ? "green" : at < GO + SLOW ? "amber" : "red";
}

export interface Post extends Stand {
  axis: 0 | 1;
}
/** Where vehicles of one direction wait. */
export interface Stop {
  /** Metres along the way, in the direction of travel. */
  at: number;
  back: boolean;
  axis: 0 | 1;
  /** Metres of vehicles already waiting, motorbikes apart from the others. */
  queue: { moto: number; other: number };
}

const DRIVEN = /trunk|primary|secondary|tertiary|minor|motorway/;
const between = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
/** How far two streets are from running the same way, whichever end one starts from. */
const across = (a: number, b: number) => Math.min(between(a, b), between(a + Math.PI, b));

function nearest({ line, marks }: Way, x: number, z: number) {
  let best = { off: Infinity, at: 0 };
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
    const part = Math.min(
      1,
      Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)),
    );
    const off = Math.hypot(a[0] + dx * part - x, a[1] + dz * part - z);
    if (off < best.off) best = { off, at: marks[i - 1]! + (marks[i]! - marks[i - 1]!) * part };
  }
  return best;
}
const onWay = (ways: Way[], x: number, z: number, within: number) =>
  ways
    .map((way) => ({ way, ...nearest(way, x, z) }))
    .filter(({ off }) => off < within)
    .map((hit) => ({ ...hit, turn: along(hit.way, hit.at).turn }));

/**
 * Turns mapped points into signals that face the traffic, and tells the ways where to wait.
 * A point is either the middle of a junction, or the stop line of one approach.
 */
export function placeSignals({ ways, at }: Streets, spots: [x: number, z: number][]): Post[] {
  const driven = ways.filter(({ kind }) => DRIVEN.test(kind));
  const posts: Post[] = [];
  const groups: { x: number; z: number; turn: number }[] = [];
  /** A post on the pavement, right of those who come; not a second one beside another. */
  const put = (way: Way, spot: { x: number; z: number }, facing: number, axis: 0 | 1) => {
    let reach = way.wide / 2 + 1.6;
    const side = () =>
      [spot.x - Math.sin(facing) * reach, spot.z + Math.cos(facing) * reach] as const;
    for (let n = 0; n < 4 && at(...side()) & ROAD; n++) reach += 0.7;
    const [x, z] = side();
    if (posts.some((p) => between(p.turn, facing) < 0.6 && Math.hypot(p.x - x, p.z - z) < 14))
      return;
    posts.push({ x, z, turn: facing, side: 1, axis });
  };
  for (const [x, z] of spots) {
    const near = driven.filter(({ line }) => {
      const [xs, zs] = [line.map((p) => p[0]), line.map((p) => p[1])];
      return (
        Math.min(...xs) < x + 70 &&
        Math.max(...xs) > x - 70 &&
        Math.min(...zs) < z + 70 &&
        Math.max(...zs) > z - 70
      );
    });
    const here = onWay(near, x, z, 8);
    if (!here.length) continue;
    /** Metres to the first street that crosses, from a spot and in a direction. */
    const crossed = (sx: number, sz: number, turn: number, far: number) => {
      for (let m = 0; m <= far; m += 3) {
        const [px, pz] = [sx + Math.cos(turn) * m, sz + Math.sin(turn) * m];
        if (onWay(near, px, pz, 4).some((hit) => across(hit.turn, turn) > 0.5)) return m;
      }
      return Infinity;
    };
    let group = groups.find((g) => Math.hypot(g.x - x, g.z - z) < 45);
    if (!group) groups.push((group = { x, z, turn: here[0]!.turn }));

    for (const { way, at: middle, turn } of here) {
      const crossing = here.filter((other) => across(other.turn, turn) > 0.5);
      const ends = [false, true].filter((back) => !(back && way.oneWay));
      const ahead = ends.map((back) => crossed(x, z, turn + (back ? Math.PI : 0), 45));
      for (const [n, back] of ends.entries()) {
        const facing = turn + (back ? Math.PI : 0);
        let set = 0;
        if (crossing.length) set = Math.max(...crossing.map((other) => other.way.wide)) / 2 + 5;
        // A stop line belongs to those who drive towards the junction, not away from it.
        else if (ahead.length > 1 && ahead[n]! > ahead[1 - n]!) continue;
        const stop = (back ? way.long - middle : middle) - set;
        if (stop < 6) continue;
        const spot = along(way, back ? way.long - stop : stop);
        // Between the two halves of a wide street nobody has to stop again.
        if (crossing.length && crossed(spot.x, spot.z, facing + Math.PI, 18) < Infinity) continue;
        const axis = across(facing, group.turn) > Math.PI / 4 ? 1 : 0;
        const known = (way.stops ??= []);
        if (!known.some((s) => s.back === back && Math.abs(s.at - stop) < 20))
          known.push({ at: stop, back, axis, queue: { moto: 0, other: 0 } });
        put(way, spot, facing, axis);
      }
    }
    // Where the drawing of the streets leaves no room for all that, the mapped spot still counts.
    if (!posts.some((p) => Math.hypot(p.x - x, p.z - z) < 40)) {
      const { way, at: middle, turn } = here[0]!;
      put(way, along(way, middle), turn, 0);
    }
  }
  return posts;
}

/** The streets that marked crossings lie on. */
export const placeCrossings = ({ ways }: Streets, spots: [x: number, z: number][]) =>
  spots.flatMap(([x, z]) => {
    const [hit] = onWay(
      ways.filter(({ kind }) => DRIVEN.test(kind)),
      x,
      z,
      5,
    ).sort((a, b) => a.off - b.off);
    if (!hit) return [];
    const { x: cx, z: cz, turn } = along(hit.way, hit.at);
    return [{ x: cx, z: cz, turn, wide: hit.way.wide }];
  });
