/**
 * Cuts terrain along a border and closes it into printable solids.
 *
 * The border is a field over the terrain's square grid, positive inside. Cells
 * it crosses are clipped where it changes sign (marching squares), so the edge
 * is smooth, neighbouring cells share the same points, and every solid closes
 * whatever the shape: islands, holes and deep bays included.
 *
 * Units are plate units, as in ../plate: x east, y up, z south, the square is
 * 1 wide and centred, and the sea lies at y = 0. The base goes down from there.
 */
import type { HeightGrid } from "../plate/elevationCore";

export const LAND = 1;
export const HIGH = 2;
/** A place that rises less than this has no mountains to colour, only gentle ground. */
const MOUNTAIN_METRES = 150;
export const CITY = 3;
export const SEA = 4;
export type CellClass = typeof LAND | typeof HIGH | typeof CITY | typeof SEA;

export interface RegionFields {
  /** Grid points per side. */
  size: number;
  /** Over 0 where there is land inside the border. */
  land: Float32Array;
  /** Over 0 where the model is solid: the land, plus sea joining its islands. */
  region: Float32Array;
  /** Distance to land, in cells, for shading shallow water. */
  offshore: Float32Array;
  /** How many separate pieces of land there are, leaving out specks. */
  islands: number;
}

/** Distances, in cells, to the nearest set point (Felzenszwalb & Huttenlocher). */
function distances(set: Uint8Array, width: number): Float32Array {
  const FAR = 1e10;
  const out = new Float32Array(set.length);
  for (let k = 0; k < set.length; k++) out[k] = set[k] ? 0 : FAR;
  const f = new Float64Array(width);
  const v = new Int32Array(width);
  const z = new Float64Array(width + 1);
  const pass = (start: number, stride: number) => {
    for (let q = 0; q < width; q++) f[q] = out[start + q * stride];
    let k = 0;
    v[0] = 0;
    z[0] = -Infinity;
    z[1] = Infinity;
    for (let q = 1; q < width; q++) {
      let s = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * (q - v[k]));
      while (s <= z[k]) {
        k--;
        s = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * (q - v[k]));
      }
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = Infinity;
    }
    k = 0;
    for (let q = 0; q < width; q++) {
      while (z[k + 1] < q) k++;
      out[start + q * stride] = (q - v[k]) ** 2 + f[v[k]];
    }
  };
  for (let x = 0; x < width; x++) pass(x, width);
  for (let y = 0; y < width; y++) pass(y * width, 1);
  for (let k = 0; k < out.length; k++) out[k] = Math.sqrt(out[k]);
  return out;
}

/** Labels connected pieces of `inside`; returns each point's piece and the pieces' sizes. */
function pieces(inside: (k: number) => boolean, size: number) {
  const label = new Int32Array(size * size).fill(-1);
  const sizes: number[] = [];
  const stack: number[] = [];
  for (let start = 0; start < label.length; start++) {
    if (label[start] >= 0 || !inside(start)) continue;
    const id = sizes.length;
    let count = 0;
    label[start] = id;
    stack.push(start);
    while (stack.length) {
      const k = stack.pop()!;
      count++;
      const x = k % size;
      for (const next of [
        x > 0 ? k - 1 : -1,
        x < size - 1 ? k + 1 : -1,
        k - size,
        k + size < label.length ? k + size : -1,
      ]) {
        if (next >= 0 && label[next] < 0 && inside(next)) {
          label[next] = id;
          stack.push(next);
        }
      }
    }
    sizes.push(count);
  }
  return { label, sizes };
}

/** Pieces smaller than this share of the whole are left out: too small to print or hold. */
const SPECK = 0.0012;

/**
 * Turns the outline's coverage (0..1 at each grid point) into fields.
 * `join` is how wide a gap of sea is filled to hold islands together, as a
 * share of the square; 0 keeps the land only.
 */
export function regionFields(coverage: Float32Array, size: number, join: number): RegionFields {
  const land = new Float32Array(coverage.length);
  for (let k = 0; k < land.length; k++) land[k] = coverage[k] - 0.5;
  // The model never touches the square's rim, so every border cell can be clipped.
  for (let k = 0; k < size; k++) {
    land[k] = land[k * size] = land[k * size + size - 1] = land[(size - 1) * size + k] = -0.5;
  }
  const { sizes } = pieces((k) => land[k] > 0, size);
  const total = sizes.reduce((sum, count) => sum + count, 0);
  const islands = sizes.filter((count) => count > total * 0.004).length;

  const radius = Math.round((join * size) / 2);
  const pad = radius + 2;
  const wide = size + pad * 2;
  const set = new Uint8Array(wide * wide);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      if (land[j * size + i] > 0) set[(j + pad) * wide + i + pad] = 1;
    }
  }
  const away = distances(set, wide);
  const offshore = new Float32Array(size * size);
  const region = Float32Array.from(land);
  // Grow the land by the radius, then shrink it back: gaps narrower than twice
  // the radius stay filled, and the outer coast returns to where it was.
  let back: Float32Array | null = null;
  if (radius > 0) {
    const outside = new Uint8Array(set.length);
    for (let k = 0; k < outside.length; k++) outside[k] = away[k] > radius ? 1 : 0;
    back = distances(outside, wide);
  }
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const k = j * size + i;
      const w = (j + pad) * wide + i + pad;
      offshore[k] = away[w];
      const onRim = i === 0 || j === 0 || i === size - 1 || j === size - 1;
      if (back && !onRim) {
        const filled = Math.max(-0.5, Math.min(0.5, (back[w] - radius - 1) / 2));
        region[k] = Math.max(region[k], filled);
      }
    }
  }

  const solid = pieces((k) => region[k] > 0, size);
  const all = solid.sizes.reduce((sum, count) => sum + count, 0);
  for (let k = 0; k < region.length; k++) {
    const id = solid.label[k];
    if (id >= 0 && solid.sizes[id] < Math.max(4, all * SPECK)) region[k] = land[k] = -0.5;
  }
  return { size, land, region, offshore, islands };
}

export interface ReliefInput {
  /** Fixed heights for the bottom and top of the relief, in place of the land's own. */
  levels?: [number, number];
  fields: RegionFields;
  /** Heights over the same square; any size. */
  heights: HeightGrid;
  /** Shares of the relief cut flat, from the bottom and from the top. */
  trimLow?: number;
  trimHigh?: number;
  /** Height of the highest point above the lowest land; 0 chooses. Millimetres. */
  reliefMm: number;
  /** Printed length of the square's side. */
  unitMm: number;
  baseMm: number;
  sizeMeters: number;
  /** Lakes and rivers, then built-up ground, 0..1 over the grid. */
  water?: Float32Array | null;
  city?: Float32Array | null;
}

export interface ReliefMesh {
  /** Points of the clipped grid: x, height, z. */
  points: Float32Array;
  /** The surface, three points per triangle, facing up. */
  triangles: Uint32Array;
  /** What each triangle is made of. */
  classes: Uint8Array;
  /** Cell classes over the grid (0 outside), for colouring the surface. */
  cells: Uint8Array;
  baseDepth: number;
  /** Chosen height of the relief in millimetres, and how much it is stretched. */
  reliefMm: number;
  exaggeration: number;
  min: number;
  max: number;
  /** Extent on the plate: west, east, north, south edges and the highest point. */
  extent: { x0: number; x1: number; z0: number; z1: number; top: number };
}

/** Land stands this far above the sea, so coastlines read on a one-colour print. */
export const SHORE_MM = 0.8;
const LAKE_MM = 0.6;
const FIGURE_RELIEF = 0.065;
/** Thickness of the coloured skin over the base in the multi-colour file. */
export const SKIN_MM = 1.2;

/** A readable height: about 6% of the width for mountains, less for flat land. */
export function autoReliefMm(reliefMetres: number, sizeMeters: number, unitMm: number): number {
  const trueMm = (reliefMetres / sizeMeters) * unitMm;
  const value = Math.max(trueMm, Math.min(unitMm * 0.065, trueMm * 60));
  return Math.round(Math.min(unitMm * 0.3, Math.max(1.5, value)) * 2) / 2;
}

function sampler(grid: HeightGrid, size: number) {
  if (grid.size === size) return (i: number, j: number) => grid.heights[j * size + i];
  const ratio = (grid.size - 1) / (size - 1);
  return (i: number, j: number) => {
    const fx = i * ratio;
    const fy = j * ratio;
    const x = Math.min(grid.size - 2, Math.floor(fx));
    const y = Math.min(grid.size - 2, Math.floor(fy));
    const h = grid.heights;
    const k = y * grid.size + x;
    const top = h[k] * (1 - fx + x) + h[k + 1] * (fx - x);
    const low = h[k + grid.size] * (1 - fx + x) + h[k + grid.size + 1] * (fx - x);
    return top * (1 - fy + y) + low * (fy - y);
  };
}

/** Lowest and highest land; the lowest skips the last half percent, which is often a data pit. */
function landRange(heights: Float32Array, land: Float32Array): [number, number] {
  const inside = heights.filter((_, k) => land[k] > 0).sort();
  if (!inside.length) return [0, 1];
  return [inside[Math.floor(inside.length * 0.005)], inside[inside.length - 1]];
}

/** Settles each cell on its neighbours' majority, so colours print without lone dots. */
function calm(cells: Uint8Array, across: number) {
  const counts = new Uint8Array(5);
  for (let pass = 0; pass < 2; pass++) {
    const before = Uint8Array.from(cells);
    for (let j = 1; j < across - 1; j++) {
      for (let i = 1; i < across - 1; i++) {
        const k = j * across + i;
        if (!before[k]) continue;
        counts.fill(0);
        for (let dj = -1; dj <= 1; dj++) {
          for (let di = -1; di <= 1; di++) counts[before[k + dj * across + di]]++;
        }
        if (counts[before[k]] >= 3) continue;
        let best = before[k];
        for (let c = 1; c < 5; c++) if (counts[c] > counts[best]) best = c;
        cells[k] = best;
      }
    }
  }
}

/**
 * Two cells of a colour touching only at a corner make an edge with four
 * faces, which slicers reject. Classes only ever go up here, so it ends.
 */
function joinCorners(cells: Uint8Array, across: number) {
  for (let changed = true; changed;) {
    changed = false;
    for (let j = 0; j + 1 < across; j++) {
      for (let i = 0; i + 1 < across; i++) {
        const a = j * across + i;
        for (const [p, q, r, s] of [
          [a, a + across + 1, a + 1, a + across],
          [a + 1, a + across, a, a + across + 1],
        ]) {
          const c = cells[p];
          if (!c || cells[q] !== c || !cells[r] || !cells[s]) continue;
          if (cells[r] === c || cells[s] === c) continue;
          if (cells[r] < c) cells[r] = c;
          else if (cells[s] < c) cells[s] = c;
          else cells[p] = cells[r];
          changed = true;
        }
      }
    }
  }
}

export function buildReliefMesh(input: ReliefInput): ReliefMesh {
  const { fields, unitMm, sizeMeters, water, city } = input;
  const { size, land, region } = fields;
  const at = sampler(input.heights, size);
  const metres = new Float32Array(size * size);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) metres[j * size + i] = at(i, j);
  let [min, max] = landRange(metres, land);
  if (input.trimLow || input.trimHigh) {
    // Shares of the land's own relief: the square around it may hold higher peaks or deep sea.
    const relief = max - min;
    const floor = min + relief * (input.trimLow ?? 0);
    const ceiling = Math.max(floor + 1, max - relief * (input.trimHigh ?? 0));
    for (let k = 0; k < metres.length; k++) {
      metres[k] = Math.min(ceiling, Math.max(floor, metres[k]));
    }
    [min, max] = [floor, ceiling];
  }
  if (input.levels) [min, max] = input.levels;
  const range = Math.max(1, max - min);
  const reliefMm =
    input.reliefMm ||
    // Figures have no real height: the same share of the model, whatever ground it covers.
    (input.levels ? unitMm * FIGURE_RELIEF : autoReliefMm(range, sizeMeters, unitMm));

  const y = new Float32Array(size * size);
  for (let k = 0; k < y.length; k++) {
    if (land[k] <= 0) continue;
    const rise = Math.max(0, metres[k] - min) / range;
    const mm = SHORE_MM + rise * reliefMm - (water && water[k] >= 0.5 ? LAKE_MM : 0);
    y[k] = mm / unitMm;
  }

  const across = size - 1;
  const cells = new Uint8Array(across * across);
  for (let j = 0; j < across; j++) {
    for (let i = 0; i < across; i++) {
      const a = j * size + i;
      const corners = [a, a + 1, a + size, a + size + 1];
      const inside = corners.filter((k) => region[k] > 0);
      if (!inside.length) continue;
      const mean = (grid: Float32Array) =>
        inside.reduce((sum, k) => sum + grid[k], 0) / inside.length;
      const height = (mean(metres) - min) / range;
      cells[j * across + i] =
        mean(land) <= 0 || (water && mean(water) >= 0.5)
          ? SEA
          : city && mean(city) >= 0.5
            ? CITY
            : height > 0.45 && range >= MOUNTAIN_METRES
              ? HIGH
              : LAND;
    }
  }
  calm(cells, across);
  joinCorners(cells, across);

  // Points where the border crosses a grid edge, shared by the cells beside it.
  const points: number[] = [];
  const ids = new Int32Array(size * size).fill(-1);
  const crossX = new Int32Array(size * size).fill(-1);
  const crossZ = new Int32Array(size * size).fill(-1);
  const push = (i: number, j: number, height: number) => {
    points.push(i / across - 0.5, height, j / across - 0.5);
    return points.length / 3 - 1;
  };
  const corner = (k: number) => {
    if (ids[k] < 0) ids[k] = push(k % size, Math.floor(k / size), y[k]);
    return ids[k];
  };
  const crossing = (a: number, b: number) => {
    const [from, to] = a < b ? [a, b] : [b, a];
    const sideways = to - from === 1;
    const table = sideways ? crossX : crossZ;
    if (table[from] < 0) {
      // Kept off the grid points themselves, where triangles would have no area.
      const t = Math.min(0.94, Math.max(0.06, region[from] / (region[from] - region[to])));
      const i = from % size;
      const j = Math.floor(from / size);
      const inner = region[from] > 0 ? from : to;
      table[from] = push(i + (sideways ? t : 0), j + (sideways ? 0 : t), y[inner]);
    }
    return table[from];
  };

  const triangles: number[] = [];
  const classes: number[] = [];
  for (let j = 0; j < across; j++) {
    for (let i = 0; i < across; i++) {
      const kind = cells[j * across + i];
      if (!kind) continue;
      const a = j * size + i;
      // Anticlockwise from above.
      const corners = [a, a + size, a + size + 1, a + 1];
      const polygon: number[] = [];
      for (let c = 0; c < 4; c++) {
        const here = corners[c];
        const next = corners[(c + 1) % 4];
        if (region[here] > 0) polygon.push(corner(here));
        if (region[here] > 0 !== region[next] > 0) polygon.push(crossing(here, next));
      }
      for (let c = 1; c + 1 < polygon.length; c++) {
        triangles.push(polygon[0], polygon[c], polygon[c + 1]);
        classes.push(kind);
      }
    }
  }

  const extent = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity, top: 0 };
  for (let k = 0; k < points.length; k += 3) {
    extent.x0 = Math.min(extent.x0, points[k]);
    extent.x1 = Math.max(extent.x1, points[k]);
    extent.top = Math.max(extent.top, points[k + 1]);
    extent.z0 = Math.min(extent.z0, points[k + 2]);
    extent.z1 = Math.max(extent.z1, points[k + 2]);
  }
  return {
    points: new Float32Array(points),
    triangles: new Uint32Array(triangles),
    classes: new Uint8Array(classes),
    cells,
    baseDepth: input.baseMm / unitMm,
    reliefMm,
    exaggeration: reliefMm / unitMm / (range / sizeMeters),
    min,
    max,
    extent,
  };
}

/** Edges with a triangle on one side only, as point pairs in the surface's own direction. */
export function openEdges(triangles: ArrayLike<number>, count: number): [number, number][] {
  const edges = new Set<number>();
  for (let k = 0; k < triangles.length; k += 3) {
    for (let c = 0; c < 3; c++) {
      const p = triangles[k + c];
      const q = triangles[k + ((c + 1) % 3)];
      if (!edges.delete(q * count + p)) edges.add(p * count + q);
    }
  }
  return [...edges].map((edge) => [Math.floor(edge / count), edge % count]);
}

/** Closes part of the surface into a solid between two heights at each point. */
function prism(
  mesh: ReliefMesh,
  triangles: ArrayLike<number>,
  top: (k: number) => number,
  bottom: (k: number) => number,
): Float32Array {
  const { points } = mesh;
  const walls = openEdges(triangles, points.length / 3);
  const soup = new Float32Array((triangles.length * 2 + walls.length * 6) * 3);
  let n = 0;
  const put = (k: number, height: number) => {
    soup[n++] = points[k * 3];
    soup[n++] = height;
    soup[n++] = points[k * 3 + 2];
  };
  for (let k = 0; k < triangles.length; k += 3) {
    const [a, b, c] = [triangles[k], triangles[k + 1], triangles[k + 2]];
    put(a, top(a));
    put(b, top(b));
    put(c, top(c));
    put(a, bottom(a));
    put(c, bottom(c));
    put(b, bottom(b));
  }
  for (const [p, q] of walls) {
    put(q, top(q));
    put(p, top(p));
    put(p, bottom(p));
    put(q, top(q));
    put(p, bottom(p));
    put(q, bottom(q));
  }
  return soup;
}

/** Centre and radius, in plate units, of the largest circle inside the model: room to engrave. */
export function roomiestSpot({ region, size }: RegionFields): { x: number; z: number; r: number } {
  const gap = distances(
    Uint8Array.from(region, (value) => (value > 0 ? 0 : 1)),
    size,
  );
  let best = 0;
  for (let k = 1; k < gap.length; k++) if (gap[k] > gap[best]) best = k;
  const across = size - 1;
  return {
    x: (best % size) / across - 0.5,
    z: Math.floor(best / size) / across - 0.5,
    r: Math.min(gap[best], across / 2) / across,
  };
}

/** The whole model as one solid, for a single-colour STL. */
export const solidModel = (mesh: ReliefMesh): Float32Array =>
  prism(
    mesh,
    mesh.triangles,
    (k) => mesh.points[k * 3 + 1],
    () => -mesh.baseDepth,
  );

export type ColourPartId = "base" | "land" | "high" | "city" | "water";
const PART_IDS: [CellClass, ColourPartId][] = [
  [LAND, "land"],
  [HIGH, "high"],
  [CITY, "city"],
  [SEA, "water"],
];

/** The model split by colour: a base, and a thin skin of land, mountains, city and water on it. */
export function colourModel(
  mesh: ReliefMesh,
  unitMm: number,
): { id: ColourPartId; soup: Float32Array }[] {
  const skin = SKIN_MM / unitMm;
  const top = (k: number) => mesh.points[k * 3 + 1];
  const under = (k: number) => top(k) - skin;
  const parts: { id: ColourPartId; soup: Float32Array }[] = [
    { id: "base", soup: prism(mesh, mesh.triangles, under, () => -mesh.baseDepth) },
  ];
  for (const [kind, id] of PART_IDS) {
    const own: number[] = [];
    mesh.classes.forEach((value, k) => {
      if (value === kind) own.push(...mesh.triangles.subarray(k * 3, k * 3 + 3));
    });
    if (own.length) parts.push({ id, soup: prism(mesh, own, top, under) });
  }
  return parts;
}
