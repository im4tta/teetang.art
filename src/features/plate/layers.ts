/**
 * The plate cut into stacked sheets, like a layered paper or card model: one
 * sheet for every contour band, each with a flat top and straight walls.
 *
 * Sheet k covers every place at or above its level, so the lowest sheet is the
 * whole plate and each one above it is a smaller outline. Stacked, the sheets
 * make a terraced copy of the terrain; pulled apart, they show how it is built.
 *
 * Positions are local to a sheet: the top face is at y = 0 and the walls hang
 * down to y = -thickness. The scene lifts each sheet by moving it as a whole.
 * The plate's own outline and the shape warp are kept, so every plate shape works.
 */
import { contourInterval, type PlateGeometry } from "./geometry";

/** The grid is thinned to about this many cells a side: sheets stay light, and flat tops need no more. */
const MAX_CELLS = 128;
/** A fully open gap between two sheets, in sheet thicknesses. */
const GAP = 2;
/** About how many sheets a plate is cut into. */
export const TARGET_SHEETS = 12;

export interface Sheet {
  /** The elevation, in metres, at and above which this sheet exists. */
  level: number;
  /** Where the sheet's band sits between the plate's lowest (0) and highest (1) point. */
  fraction: number;
  /** Triangles: the top face first, then the walls, as x, y, z per corner. */
  position: Float32Array;
  normal: Float32Array;
  /** How many of the vertices belong to the top face; the rest are walls. */
  topVertices: number;
}

export interface LayerStack {
  sheets: Sheet[];
  /** How thick every sheet is, in plate units. */
  thickness: number;
}

interface Corner {
  x: number;
  z: number;
  /** True when this point is where the contour crosses a cell edge. */
  crossing: boolean;
  /** The cell edge it lies on: 0 north, 1 east, 2 south, 3 west. */
  edge: number;
}

/** Which cell edge the segment u→v runs along, or -1 when it cuts across the cell (a contour). */
function edgeOf(u: Corner, v: Corner): number {
  if (!u.crossing && !v.crossing) return u.edge;
  if (!u.crossing && v.crossing && u.edge === v.edge) return u.edge;
  if (u.crossing && !v.crossing && (u.edge + 1) % 4 === v.edge) return u.edge;
  return -1;
}

/** The elevations at which sheets begin, lowest first; the first is at or below the lowest point. */
export function sheetLevels(min: number, max: number, target = TARGET_SHEETS): number[] {
  if (!(max - min > 1e-6)) return [min];
  const step = contourInterval(min, max, target);
  const levels: number[] = [];
  for (let level = Math.floor(min / step) * step; level <= max; level += step) levels.push(level);
  return levels;
}

export function buildLayerStack(geometry: PlateGeometry): LayerStack {
  const { size, surface, elevations, min, max, verticalScale } = geometry;
  const stride = Math.max(1, Math.ceil((size - 1) / MAX_CELLS));
  // Grid lines kept, always including the last so the outline stays whole.
  const lines: number[] = [];
  for (let i = 0; i < size - 1; i += stride) lines.push(i);
  lines.push(size - 1);
  const n = lines.length;

  const levels = sheetLevels(min, max);
  const relief = Math.max(0, max - min) * verticalScale;
  const thickness = Math.max(0.006, relief / levels.length);
  const range = Math.max(1e-6, max - min);
  const step = levels.length > 1 ? levels[1] - levels[0] : 0;

  const sheets: Sheet[] = [];
  const at = (p: number, q: number) => lines[q] * size + lines[p];

  for (const level of levels) {
    const tops: number[] = [];
    const walls: number[] = [];

    for (let q = 0; q < n - 1; q++) {
      for (let p = 0; p < n - 1; p++) {
        const ids = [at(p, q), at(p + 1, q), at(p + 1, q + 1), at(p, q + 1)];
        const heights = ids.map((id) => elevations[id]);
        const inside = heights.map((h) => h >= level);
        if (!inside[0] && !inside[1] && !inside[2] && !inside[3]) continue;

        // Walk the cell's outline and keep what is inside the sheet.
        const polygon: Corner[] = [];
        for (let s = 0; s < 4; s++) {
          const t = (s + 1) % 4;
          const from = ids[s] * 3;
          const to = ids[t] * 3;
          if (inside[s]) {
            polygon.push({ x: surface[from], z: surface[from + 2], crossing: false, edge: s });
          }
          if (inside[s] !== inside[t]) {
            const f = (level - heights[s]) / (heights[t] - heights[s]);
            polygon.push({
              x: surface[from] + (surface[to] - surface[from]) * f,
              z: surface[from + 2] + (surface[to + 2] - surface[from + 2]) * f,
              crossing: true,
              edge: s,
            });
          }
        }
        const m = polygon.length;
        if (m < 3) continue;

        // The top face, a fan. The walk runs clockwise seen from above, so the
        // corners are taken in reverse to face up.
        for (let k = 1; k < m - 1; k++) {
          for (const v of [polygon[0], polygon[k + 1], polygon[k]]) tops.push(v.x, 0, v.z);
        }

        // Walls along the contour and along the plate's own edge.
        let cx = 0;
        let cz = 0;
        for (const v of polygon) {
          cx += v.x / m;
          cz += v.z / m;
        }
        for (let k = 0; k < m; k++) {
          const u = polygon[k];
          const v = polygon[(k + 1) % m];
          const edge = edgeOf(u, v);
          const onOuterEdge =
            (edge === 0 && q === 0) ||
            (edge === 1 && p === n - 2) ||
            (edge === 2 && q === n - 2) ||
            (edge === 3 && p === 0);
          if (edge !== -1 && !onOuterEdge) continue;
          if (Math.hypot(v.x - u.x, v.z - u.z) < 1e-7) continue;
          // Two triangles from the top edge down to the foot of the sheet.
          walls.push(u.x, 0, u.z, v.x, 0, v.z, v.x, -thickness, v.z);
          walls.push(u.x, 0, u.z, v.x, -thickness, v.z, u.x, -thickness, u.z);
          // Remember which way is out, from the middle of the cell.
          const dx = v.x - u.x;
          const dz = v.z - u.z;
          let nx = dz;
          let nz = -dx;
          if (nx * ((u.x + v.x) / 2 - cx) + nz * ((u.z + v.z) / 2 - cz) < 0) {
            nx = -nx;
            nz = -nz;
          }
          const length = Math.hypot(nx, nz) || 1;
          walls.push(nx / length, nz / length);
        }
      }
    }
    if (!tops.length) continue;

    // Walls were pushed with one outward direction per quad at the end of its
    // six corners; unpack them into per-vertex normals.
    const wallVertices: number[] = [];
    const wallNormals: number[] = [];
    for (let k = 0; k < walls.length; k += 20) {
      const nx = walls[k + 18];
      const nz = walls[k + 19];
      for (let c = 0; c < 18; c++) wallVertices.push(walls[k + c]);
      for (let c = 0; c < 6; c++) wallNormals.push(nx, 0, nz);
    }

    const topVertices = tops.length / 3;
    const position = new Float32Array(tops.length + wallVertices.length);
    position.set(tops, 0);
    position.set(wallVertices, tops.length);
    const normal = new Float32Array(position.length);
    for (let k = 0; k < topVertices; k++) normal[k * 3 + 1] = 1;
    normal.set(wallNormals, tops.length);

    sheets.push({
      level,
      fraction: Math.min(1, Math.max(0, (level + step / 2 - min) / range)),
      position,
      normal,
      topVertices,
    });
  }
  return { sheets, thickness };
}

/** Where sheet `index` (0 = lowest) rests when the stack is `explode` apart, in plate units above the bottom. */
export function sheetHeight(
  index: number,
  count: number,
  thickness: number,
  explode: number,
  lift = 0,
): number {
  // Gaps open from the top down: the highest sheets leave first.
  let gap = 0;
  for (let k = 1; k <= index; k++) {
    const u = count > 1 ? (k - 1) / (count - 1) : 1;
    gap += Math.min(1.25, Math.max(0, explode * 1.5 - 0.5 * (1 - u)));
  }
  return (index + 1) * thickness + gap * thickness * GAP + lift;
}

/** How far above the assembled stack its top sheet reaches when fully apart, in plate units. */
export function explodedRise(count: number, thickness: number): number {
  return sheetHeight(count - 1, count, thickness, 1) - count * thickness;
}
