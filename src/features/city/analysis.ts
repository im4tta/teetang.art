/**
 * What the layers tell: where rain collects, which streets carry the city, how
 * far one can see, what lies in shade and how far one can walk. Plain data in
 * and out, so the worker and the tests share it.
 */
import { fillPolygon } from "./fill";
import { isInside, maskOf, type Shape } from "./shape";
import {
  GRID,
  PLACE_KINDS,
  RAIN_STEPS,
  type Building,
  type CityPlace,
  type Openness,
  type PlaceKind,
  type Rain,
  type Routes,
  type Shade,
  type Street,
  type Walk,
} from "./types";
import type { RoadLine } from "./overture";

/** Reads a square grid between its samples; grids here hold cell middles. */
export function sampleGrid(grid: ArrayLike<number>, size: number, u: number, v: number): number {
  const x = Math.min(size - 1, Math.max(0, u * size - 0.5));
  const y = Math.min(size - 1, Math.max(0, v * size - 0.5));
  const i = Math.min(size - 2, Math.floor(x));
  const j = Math.min(size - 2, Math.floor(y));
  const [fx, fy] = [x - i, y - j];
  const k = j * size + i;
  return (
    (grid[k] * (1 - fx) + grid[k + 1] * fx) * (1 - fy) +
    (grid[k + size] * (1 - fx) + grid[k + size + 1] * fx) * fy
  );
}

function boxBlur(grid: Float32Array, size: number, radius: number): Float32Array<ArrayBuffer> {
  let from = Float32Array.from(grid);
  if (radius < 1) return from;
  for (const [step, line] of [
    [1, size],
    [size, 1],
  ]) {
    const to = new Float32Array(from.length);
    for (let row = 0; row < size; row++) {
      const at = (k: number) => from[row * line + Math.min(size - 1, Math.max(0, k)) * step];
      let sum = 0;
      for (let k = -radius; k <= radius; k++) sum += at(k);
      for (let k = 0; k < size; k++) {
        to[row * line + k * step] = sum / (2 * radius + 1);
        sum += at(k + radius + 1) - at(k - radius);
      }
    }
    from = to;
  }
  return from;
}

/** Lowest (or highest) value within `radius` cells, square window. */
function extreme(grid: Float32Array, size: number, radius: number, pick: typeof Math.min) {
  let from = Float32Array.from(grid);
  for (const [step, line] of [
    [1, size],
    [size, 1],
  ]) {
    const to = new Float32Array(from.length);
    for (let row = 0; row < size; row++) {
      for (let k = 0; k < size; k++) {
        let best = from[row * line + k * step];
        for (let d = Math.max(0, k - radius); d <= Math.min(size - 1, k + radius); d++)
          best = pick(best, from[row * line + d * step]);
        to[row * line + k * step] = best;
      }
    }
    from = to;
  }
  return from;
}

/**
 * The bare ground. Radar heights from space include the roofs, so a dense block
 * reads as a low hill and its streets as valleys. Where buildings stand thick,
 * hills narrower than a block are shaved off; elsewhere the heights stay.
 */
export function bareGround(
  heights: Float32Array,
  buildings: Building[],
  sizeM: number,
  step: number,
): Float32Array {
  const cell = sizeM / GRID;
  // Survey by laser already gives the ground.
  if (step <= 10) return heights;
  const cover = new Float32Array(GRID * GRID);
  for (const { rings } of buildings) fillPolygon(rings, GRID, (k) => (cover[k] = 1));
  const reach = Math.max(1, Math.round(45 / cell));
  const built = boxBlur(cover, GRID, reach);
  const opened = extreme(extreme(heights, GRID, reach, Math.min), GRID, reach, Math.max);
  const mixed = heights.map((height, k) => {
    const share = Math.min(1, built[k] * 4);
    return height * (1 - share) + opened[k] * share;
  });
  const soft = Math.round(15 / cell);
  return boxBlur(boxBlur(mixed, GRID, soft), GRID, soft);
}

/**
 * Heights for the buildings nobody mapped: the space survey where there is one,
 * otherwise a plain guess from the footprint.
 */
export function fillHeights(buildings: Building[], survey: Float32Array | null, sizeM: number) {
  const fine = survey ? Math.sqrt(survey.length) : 0;
  for (const building of buildings) {
    if (building.height) continue;
    if (survey) {
      const found: number[] = [];
      fillPolygon(building.rings, fine, (k) => survey[k] >= 0 && found.push(survey[k]));
      if (!found.length) {
        const value = survey[cellOf(building.u, building.v, fine)];
        if (value >= 0) found.push(value);
      }
      if (found.length) {
        // Roof edges blur into the ground, so the upper values tell the height.
        found.sort((a, b) => a - b);
        const height = found[Math.floor((found.length - 1) * 0.8)];
        if (height >= 2) {
          building.height = height;
          building.from = "measured";
          continue;
        }
      }
    }
    let area = 0;
    const [ring] = building.rings;
    for (let k = 0; k < ring.length; k += 2) {
      const n = (k + 2) % ring.length;
      area += ring[k] * ring[n + 1] - ring[n] * ring[k + 1];
    }
    const m2 = (Math.abs(area) / 2) * sizeM * sizeM;
    building.height = m2 < 40 ? 3.2 : m2 < 150 ? 5 : m2 < 600 ? 7 : 9;
    building.from = "guess";
  }
}

const cellOf = (u: number, v: number, size: number) =>
  Math.min(size - 1, Math.max(0, Math.floor(v * size))) * size +
  Math.min(size - 1, Math.max(0, Math.floor(u * size)));

/** A tree: where it stands (u, v), and its height in metres. */
export type Tree = [number, number, number];

/** Lower growth than this is a hedge or a shrub. */
const LEAST_TREE_M = 3;
/** How far from its top a tree of this height keeps others away, in metres. */
const crownOf = (height: number) => 1.5 + 0.15 * height;
/** Taken for a tree whose height nobody knows. */
export const UNKNOWN_TREE_M = 6;
/** A crown that rises this far over a roof hangs over it; lower, it is the roof itself. */
export const OVER_ROOF_M = 2;

/**
 * Trees in a piece of the tree-height map: every spot higher than all around it
 * within the crown a tree of that height has. Small trees are thus told apart
 * where they stand close, and a big one is not counted twice. `margin` cells
 * along the edges are only looked at, not counted; pieces overlap by that much.
 */
export function treeTops(
  heights: ArrayLike<number>,
  width: number,
  cellM: number,
  margin: number,
): { i: number; j: number; height: number }[] {
  const rows = heights.length / width;
  const tops: { i: number; j: number; height: number }[] = [];
  for (let j = margin; j < rows - margin; j++) {
    for (let i = margin; i < width - margin; i++) {
      const height = heights[j * width + i];
      if (!(height >= LEAST_TREE_M && height < 120)) continue;
      const reach = Math.min(margin, Math.max(1, Math.round(crownOf(height) / cellM)));
      let top = true;
      for (let dj = -reach; dj <= reach && top; dj++) {
        for (let di = -reach; di <= reach; di++) {
          if (di * di + dj * dj > reach * reach) continue;
          const other = heights[(j + dj) * width + i + di];
          // Among equals the first one wins. Cloud and gaps read 255.
          if (
            other < 120 &&
            (other > height || (other === height && (dj < 0 || (dj === 0 && di < 0))))
          ) {
            top = false;
            break;
          }
        }
      }
      if (top) tops.push({ i, j, height });
    }
  }
  return tops;
}

/** A mapped tree and one seen from space this close together are the same tree. */
const SAME_TREE_M = 6;

/**
 * Adds the trees people have mapped and the height map missed. Each tree that
 * was seen stands for one mapped tree at most, so a row whose crowns touch
 * still gets all its trees, and none is counted twice.
 */
export function joinTrees(seen: Tree[], mapped: [number, number][], sizeM: number): Tree[] {
  const near = SAME_TREE_M / sizeM;
  const cells = new Map<string, number[]>();
  const cell = (u: number, v: number, a = 0, b = 0) =>
    `${Math.floor(u / near) + a},${Math.floor(v / near) + b}`;
  seen.forEach(([u, v], k) => {
    const list = cells.get(cell(u, v));
    if (list) list.push(k);
    else cells.set(cell(u, v), [k]);
  });
  const taken = new Set<number>();
  const out = [...seen];
  for (const [u, v] of mapped) {
    let same = -1;
    let least = near;
    for (let a = -1; a <= 1; a++) {
      for (let b = -1; b <= 1; b++) {
        for (const k of cells.get(cell(u, v, a, b)) ?? []) {
          const away = Math.hypot(seen[k][0] - u, seen[k][1] - v);
          if (away < least && !taken.has(k)) [same, least] = [k, away];
        }
      }
    }
    if (same >= 0) taken.add(same);
    else out.push([u, v, UNKNOWN_TREE_M]);
  }
  return out;
}

/** An even spread of at most `most` of them. */
export function thin<T>(list: T[], most: number): T[] {
  if (list.length <= most) return list;
  const skip = list.length / most;
  return Array.from({ length: most }, (_, k) => list[Math.floor(k * skip)]);
}

// ── Rain ─────────────────────────────────────────────────────────────────

const RAIN_ROUNDS = 700;
/** Share of the rain that lawns, parks and tree roots take in. */
const SOAK = 0.6;

/**
 * Lets `mm` of rain fall and run downhill, cell to cell, until it has settled.
 * Only the ground steers it: heights this coarse cannot tell which gap between
 * two houses lets water out. Rivers and lakes, and the edge of the map, carry
 * water away; drains are taken to be full.
 */
export function rainOn(
  ground: Float32Array,
  buildings: Building[],
  greens: number[][][],
  waters: number[][][],
  canopy: Float32Array | null,
  mm: number,
): Rain {
  const cells = GRID * GRID;
  const sink = new Uint8Array(cells);
  for (const rings of waters) fillPolygon(rings, GRID, (k) => (sink[k] = 1));
  const fall = new Float32Array(cells).fill(mm / 1000);
  const green = new Uint8Array(cells);
  for (const rings of greens) fillPolygon(rings, GRID, (k) => (green[k] = 1));
  if (canopy) {
    const fine = Math.sqrt(canopy.length);
    const scale = fine / GRID;
    for (let k = 0; k < cells; k++) {
      const [i, j] = [k % GRID, Math.floor(k / GRID)];
      if (canopy[j * scale * fine + i * scale] >= 3) green[k] = 1;
    }
  }
  // What grows under a roof's edge does not drink its rain.
  for (const { rings } of buildings) fillPolygon(rings, GRID, (k) => (green[k] = 0));
  for (let k = 0; k < cells; k++) if (green[k]) fall[k] *= 1 - SOAK;

  const depth = new Float32Array(cells);
  const change = new Float32Array(cells);
  const showers = RAIN_ROUNDS * 0.4;
  const flow = (k: number, next: number) => {
    const slope = ground[k] + depth[k] - ground[next] - depth[next];
    // Never more than a cell holds, shared between its four sides.
    const amount =
      slope > 0 ? Math.min(slope * 0.2, depth[k] / 4) : -Math.min(-slope * 0.2, depth[next] / 4);
    change[k] -= amount;
    change[next] += amount;
  };
  for (let round = 0; round < RAIN_ROUNDS; round++) {
    if (round < showers) for (let k = 0; k < cells; k++) depth[k] += fall[k] / showers;
    change.fill(0);
    for (let k = 0; k < cells; k++) {
      if (k % GRID < GRID - 1) flow(k, k + 1);
      if (k < cells - GRID) flow(k, k + GRID);
    }
    for (let k = 0; k < cells; k++) depth[k] = sink[k] ? 0 : Math.max(0, depth[k] + change[k]);
    for (let k = 0; k < GRID; k++) {
      depth[k] = depth[cells - 1 - k] = depth[k * GRID] = depth[k * GRID + GRID - 1] = 0;
    }
  }

  const classes = new Uint8Array(buildings.length);
  const counts: Rain["counts"] = [0, 0, 0, 0];
  buildings.forEach(({ rings, u, v }, k) => {
    let sum = 0;
    let under = 0;
    fillPolygon(rings, GRID, (cell) => {
      sum += depth[cell];
      under++;
    });
    const mean = under ? sum / under : depth[cellOf(u, v, GRID)];
    classes[k] = RAIN_STEPS.filter((step) => mean >= step).length;
    counts[classes[k]]++;
  });
  return { depth, buildings: classes, counts };
}

// ── Views, sky and shade ─────────────────────────────────────────────────

/** Height of everything standing on the ground, FINE × FINE: roofs and tree crowns. */
export function standing(
  buildings: Building[],
  canopy: Float32Array | null,
  fine: number,
): Float32Array {
  const out = canopy
    ? canopy.map((height) => (height >= 3 ? height : 0))
    : new Float32Array(fine * fine);
  const roofs = new Float32Array(fine * fine);
  for (const { rings, height } of buildings)
    fillPolygon(rings, fine, (k) => (roofs[k] = Math.max(roofs[k], height)));
  for (let k = 0; k < out.length; k++) if (roofs[k]) out[k] = roofs[k];
  return out;
}

const EYE_M = 1.6;
const WAYS = 24;

export function openness(
  ground: Float32Array,
  buildings: Building[],
  shape: Shape,
  sizeM: number,
  fine: number,
): Openness {
  // Trees are left out: one can see under and between their crowns.
  const high = standing(buildings, null, fine);
  const inside = maskOf(shape, GRID);
  const cell = sizeM / fine;
  const view = new Float32Array(GRID * GRID).fill(-1);
  const sky = new Float32Array(GRID * GRID).fill(-1);
  const land = new Float32Array(fine * fine);
  for (let j = 0; j < fine; j++)
    for (let i = 0; i < fine; i++)
      land[j * fine + i] = sampleGrid(ground, GRID, (i + 0.5) / fine, (j + 0.5) / fine);
  const ways = Array.from({ length: WAYS }, (_, k) => {
    const angle = (k / WAYS) * Math.PI * 2;
    return [Math.cos(angle), Math.sin(angle)];
  });
  let sum = 0;
  let count = 0;
  let longest = 0;
  for (let j = 0; j < GRID; j++) {
    for (let i = 0; i < GRID; i++) {
      const [u, v] = [(i + 0.5) / GRID, (j + 0.5) / GRID];
      if (!inside[j * GRID + i]) continue;
      const x0 = u * fine;
      const y0 = v * fine;
      const here = Math.floor(y0) * fine + Math.floor(x0);
      if (high[here]) continue;
      const eye = land[here] + EYE_M;
      let open = 0;
      let far = 0;
      for (const [dx, dy] of ways) {
        let steepest = 0;
        let seen = -1;
        let d = 1;
        for (; ; d += 1 + d * 0.02) {
          const x = Math.floor(x0 + dx * d);
          const y = Math.floor(y0 + dy * d);
          if (x < 0 || y < 0 || x >= fine || y >= fine) break;
          const k = y * fine + x;
          const rise = land[k] + high[k] - eye;
          if (rise <= 0) continue;
          if (seen < 0) seen = d;
          steepest = Math.max(steepest, rise / (d * cell));
        }
        open += 1 / (1 + steepest * steepest);
        far = Math.max(far, (seen < 0 ? d : seen) * cell);
      }
      const k = j * GRID + i;
      sky[k] = open / WAYS;
      view[k] = Math.min(far, sizeM);
      sum += sky[k];
      longest = Math.max(longest, view[k]);
      count++;
    }
  }
  return { view, sky, meanSky: count ? sum / count : 0, longest };
}

/** Where the sun stands at a sun-clock hour (12 = highest) in the middle of a month, in degrees. */
export function sunAt(lat: number, month: number, hour: number): { high: number; from: number } {
  const day = (month - 1) * 30.44 + 15;
  const rad = Math.PI / 180;
  const tilt = 23.44 * rad * Math.sin(((day - 81) / 365) * 2 * Math.PI);
  const turn = (hour - 12) * 15 * rad;
  const phi = lat * rad;
  const sin = Math.sin(phi) * Math.sin(tilt) + Math.cos(phi) * Math.cos(tilt) * Math.cos(turn);
  const high = Math.asin(sin);
  // Bearing from north, clockwise.
  const from = Math.atan2(
    -Math.cos(tilt) * Math.sin(turn),
    Math.sin(tilt) * Math.cos(phi) - Math.cos(tilt) * Math.sin(phi) * Math.cos(turn),
  );
  return { high: high / rad, from: (((from / rad) % 360) + 360) % 360 };
}

export function shadeAt(
  high: Float32Array,
  streets: Street[],
  shape: Shape,
  sizeM: number,
  lat: number,
  month: number,
  hour: number,
): Shade {
  const { high: sun, from } = sunAt(lat, month, hour);
  const fine = Math.sqrt(high.length);
  const inside = maskOf(shape, fine);
  const mask = new Uint8Array(fine * fine);
  const cell = sizeM / fine;
  let top = 0;
  for (const height of high) top = Math.max(top, height);
  if (sun <= 1) mask.fill(1);
  else {
    const rise = Math.tan((sun * Math.PI) / 180) * cell;
    const dx = Math.sin((from * Math.PI) / 180);
    const dy = -Math.cos((from * Math.PI) / 180);
    const reach = top / rise;
    for (let j = 0; j < fine; j++) {
      for (let i = 0; i < fine; i++) {
        const k = j * fine + i;
        // Under a roof or a crown.
        if (high[k]) {
          mask[k] = 1;
          continue;
        }
        for (let d = 1; d <= reach; d++) {
          const x = Math.round(i + dx * d);
          const y = Math.round(j + dy * d);
          if (x < 0 || y < 0 || x >= fine || y >= fine) break;
          if (high[y * fine + x] > d * rise) {
            mask[k] = 1;
            break;
          }
        }
      }
    }
  }
  const shares = new Float32Array(streets.length);
  let shaded = 0;
  let total = 0;
  streets.forEach(({ line, length }, n) => {
    let hit = 0;
    let steps = 0;
    for (let k = 2; k < line.length; k += 2) {
      const du = line[k] - line[k - 2];
      const dv = line[k + 1] - line[k - 1];
      const pieces = Math.max(1, Math.ceil(Math.hypot(du, dv) * fine));
      for (let p = 0; p < pieces; p++) {
        const u = line[k - 2] + (du * (p + 0.5)) / pieces;
        const v = line[k - 1] + (dv * (p + 0.5)) / pieces;
        const cell = cellOf(u, v, fine);
        if (u < 0 || v < 0 || u > 1 || v > 1 || !inside[cell]) continue;
        steps++;
        hit += mask[cell];
      }
    }
    shares[n] = steps ? hit / steps : 0;
    if (!steps) return;
    shaded += shares[n] * length;
    total += length;
  });
  return { mask, streets: shares, share: total ? shaded / total : 0, sun };
}

// ── Streets ──────────────────────────────────────────────────────────────

/** Joins road lines where they share a point, and cuts them there. */
export function streetNetwork(
  roads: RoadLine[],
  shape: Shape,
  sizeM: number,
): { nodes: Float32Array; streets: Street[] } {
  // Half a metre: finer than the map, coarser than its rounding at tile edges.
  const snap = sizeM / 0.6;
  const key = (u: number, v: number) => `${Math.round(u * snap)},${Math.round(v * snap)}`;
  const uses = new Map<string, number>();
  const lines = roads.map(({ line }) => {
    const keys: string[] = [];
    for (let k = 0; k < line.length; k += 2) keys.push(key(line[k], line[k + 1]));
    keys.forEach((at, k) => {
      const end = k === 0 || k === keys.length - 1;
      uses.set(at, (uses.get(at) ?? 0) + (end ? 1 : 2));
    });
    return keys;
  });
  const ids = new Map<string, number>();
  const nodes: number[] = [];
  const nodeAt = (at: string, u: number, v: number) => {
    let id = ids.get(at);
    if (id === undefined) {
      ids.set(at, (id = nodes.length / 2));
      nodes.push(u, v);
    }
    return id;
  };
  const streets: Street[] = [];
  roads.forEach(({ line, kind, name }, n) => {
    const keys = lines[n];
    let from = 0;
    for (let k = 1; k < keys.length; k++) {
      // A point used only by the middle of this line is no corner.
      if (k < keys.length - 1 && uses.get(keys[k]) === 2) continue;
      const piece = line.slice(from * 2, k * 2 + 2);
      let length = 0;
      for (let p = 2; p < piece.length; p += 2)
        length += Math.hypot(piece[p] - piece[p - 2], piece[p + 1] - piece[p - 1]) * sizeM;
      const a = nodeAt(keys[from], piece[0], piece[1]);
      const b = nodeAt(keys[k], piece[piece.length - 2], piece[piece.length - 1]);
      if (length > 0.5) {
        const middle = 2 * Math.floor(piece.length / 4);
        const inside =
          isInside(shape, piece[middle], piece[middle + 1]) ||
          isInside(shape, piece[middle - 2], piece[middle - 1]);
        streets.push({ a, b, length, inside, kind, line: piece, name });
      }
      from = k;
    }
  });
  return { nodes: Float32Array.from(nodes), streets };
}

interface Links {
  first: Int32Array;
  to: Int32Array;
  street: Int32Array;
}

function linksOf(count: number, streets: Street[]): Links {
  const first = new Int32Array(count + 1);
  for (const { a, b } of streets) {
    first[a + 1]++;
    first[b + 1]++;
  }
  for (let k = 0; k < count; k++) first[k + 1] += first[k];
  const fill = first.slice();
  const to = new Int32Array(streets.length * 2);
  const street = new Int32Array(streets.length * 2);
  streets.forEach(({ a, b }, k) => {
    to[fill[a]] = b;
    street[fill[a]++] = k;
    to[fill[b]] = a;
    street[fill[b]++] = k;
  });
  return { first, to, street };
}

/** Shortest distances from one corner. `order` gets the corners as they are reached. */
function shortest(
  links: Links,
  streets: Street[],
  start: number,
  distance: Float64Array,
  order: number[],
  ways?: Float64Array,
) {
  distance.fill(Infinity);
  distance[start] = 0;
  ways?.fill(0);
  if (ways) ways[start] = 1;
  order.length = 0;
  const heap: [number, number][] = [[0, start]];
  const done = new Uint8Array(distance.length);
  while (heap.length) {
    const [d, node] = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      let at = 0;
      for (;;) {
        let child = at * 2 + 1;
        if (child >= heap.length) break;
        if (child + 1 < heap.length && heap[child + 1][0] < heap[child][0]) child++;
        if (heap[child][0] >= last[0]) break;
        heap[at] = heap[child];
        at = child;
      }
      heap[at] = last;
    }
    if (done[node]) continue;
    done[node] = 1;
    order.push(node);
    for (let k = links.first[node]; k < links.first[node + 1]; k++) {
      const next = links.to[k];
      const reach = d + streets[links.street[k]].length;
      if (reach < distance[next] - 1e-6) {
        distance[next] = reach;
        if (ways) ways[next] = ways[node];
        let at = heap.length;
        heap.push([reach, next]);
        while (at > 0) {
          const parent = (at - 1) >> 1;
          if (heap[parent][0] <= reach) break;
          heap[at] = heap[parent];
          at = parent;
        }
        heap[at] = [reach, next];
      } else if (ways && !done[next] && Math.abs(reach - distance[next]) <= 1e-6) {
        ways[next] += ways[node];
      }
    }
  }
}

/** Work allowed for the routes, in corner visits; larger towns start from a spread of corners. */
const ROUTE_WORK = 3_000_000;
/** Streets in the busiest class, the next, and so on, as shares of all. */
const ROUTE_SHARES = [0.05, 0.15, 0.35, 0.65];

/** How often each street lies on the shortest way between two corners, in five classes. */
export function mainRoutes(count: number, streets: Street[]): Routes {
  const links = linksOf(count, streets);
  const use = new Float64Array(streets.length);
  const distance = new Float64Array(count);
  const ways = new Float64Array(count);
  const share = new Float64Array(count);
  const order: number[] = [];
  const starts = Math.max(1, Math.min(count, Math.floor(ROUTE_WORK / Math.max(1, count))));
  for (let s = 0; s < starts; s++) {
    shortest(links, streets, Math.floor((s * count) / starts), distance, order, ways);
    share.fill(0);
    // From the farthest corner back, each hands its trips to the streets it was reached by.
    for (let n = order.length - 1; n > 0; n--) {
      const node = order[n];
      for (let k = links.first[node]; k < links.first[node + 1]; k++) {
        const before = links.to[k];
        const street = links.street[k];
        if (Math.abs(distance[before] + streets[street].length - distance[node]) > 1e-6) continue;
        const part = (ways[before] / ways[node]) * (1 + share[node]);
        share[before] += part;
        use[street] += part;
      }
    }
  }
  const ranked = [...use.keys()].sort((a, b) => use[b] - use[a]);
  const classes = new Uint8Array(streets.length);
  ranked.forEach((street, rank) => {
    const at = ROUTE_SHARES.findIndex((limit) => rank < limit * ranked.length);
    classes[street] = at < 0 || !use[street] ? 0 : 4 - at;
  });
  return classes;
}

/** 4.8 km/h. */
const WALK_M_PER_MIN = 80;
export const WALK_MINUTES = [5, 10, 15] as const;

export function walkFrom(
  nodes: Float32Array,
  streets: Street[],
  places: CityPlace[],
  sizeM: number,
  u: number,
  v: number,
): Walk {
  const count = nodes.length / 2;
  const reach = Object.fromEntries(
    PLACE_KINDS.map((kind) => [kind, [0, 0, 0]]),
  ) as unknown as Record<PlaceKind, [number, number, number]>;
  const minutes = new Float32Array(streets.length).fill(Infinity);
  if (!count) return { minutes, reach };
  const links = linksOf(count, streets);
  // The largest connected web: a courtyard path that leads nowhere is no place to start.
  const web = new Int32Array(count).fill(-1);
  let largest = 0;
  let most = 0;
  for (let seed = 0; seed < count; seed++) {
    if (web[seed] >= 0) continue;
    web[seed] = seed;
    const stack = [seed];
    let size = 0;
    while (stack.length) {
      const node = stack.pop()!;
      size++;
      for (let k = links.first[node]; k < links.first[node + 1]; k++) {
        if (web[links.to[k]] >= 0) continue;
        web[links.to[k]] = seed;
        stack.push(links.to[k]);
      }
    }
    if (size > most) [most, largest] = [size, seed];
  }
  // Corners by coarse cell, to find the nearest one quickly.
  const COARSE = 40;
  const cells = new Map<number, number[]>();
  const coarse = (value: number) => Math.floor((value + 0.5) * COARSE);
  for (let k = 0; k < count; k++) {
    if (web[k] !== largest) continue;
    const id = coarse(nodes[k * 2 + 1]) * 1000 + coarse(nodes[k * 2]);
    const list = cells.get(id);
    if (list) list.push(k);
    else cells.set(id, [k]);
  }
  const nearest = (x: number, y: number): [number, number] => {
    let best = -1;
    let least = Infinity;
    for (let ring = 0; ring < COARSE * 2; ring++) {
      for (let dj = -ring; dj <= ring; dj++) {
        for (let di = -ring; di <= ring; di++) {
          if (Math.max(Math.abs(di), Math.abs(dj)) !== ring) continue;
          for (const k of cells.get((coarse(y) + dj) * 1000 + coarse(x) + di) ?? []) {
            const d = Math.hypot(nodes[k * 2] - x, nodes[k * 2 + 1] - y);
            if (d < least) [least, best] = [d, k];
          }
        }
      }
      // One more ring could still hold a closer one.
      if (best >= 0 && least <= ring / COARSE) break;
    }
    return [best, least * sizeM];
  };
  const distance = new Float64Array(count);
  const [start, off] = nearest(u, v);
  shortest(links, streets, start, distance, []);
  streets.forEach(({ a, b, length }, k) => {
    const near = Math.min(distance[a], distance[b]);
    minutes[k] = (off + near + length / 2) / WALK_M_PER_MIN;
  });
  for (const place of places) {
    const [corner, extra] = nearest(place.u, place.v);
    const time = (off + distance[corner] + extra) / WALK_M_PER_MIN;
    WALK_MINUTES.forEach((limit, k) => time <= limit && reach[place.kind][k]++);
  }
  return { minutes, reach };
}
