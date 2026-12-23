/**
 * One map from several places: joined where they are, cut apart like a puzzle,
 * or set side by side. Whatever the view, it comes out as one square with one
 * set of outlines, so the terrain, colours, labels and print work as they do
 * for a single place.
 */
import { loadHeightGrid } from "../plate/elevation";
import type { HeightGrid } from "../plate/elevationCore";
import { latToY, lonToX, plateBounds, xToLon, yToLat, type PlateBounds } from "../plate/geo";
import {
  FRAME_MARGIN,
  areaKm2,
  boxOf,
  decodeRing,
  frameFor,
  isGroup,
  loadPlace,
  loadPlaces,
  loadShapes,
  type ReliefPlace,
  type Rings,
} from "./places";

export const MAP_VIEWS = ["joined", "puzzle", "side", "row", "grid"] as const;
export type MapView = (typeof MAP_VIEWS)[number];
/** Views that move places away from where they are. */
export const isSpread = (view: MapView) => view === "side" || view === "row" || view === "grid";
/** More than this and each is too small to see. */
export const MOST_PLACES = 12;

export interface Piece {
  place: ReliefPlace;
  /** Outline where it is drawn, in the map's own coordinates. */
  rings: Rings;
  area: number;
  /** The ground it shows, and where that square lies on the map (shares of the map). */
  frame: PlateBounds;
  at: [u: number, v: number];
  size: number;
  /** What it takes up on the map: left, top, right, bottom. */
  box: [number, number, number, number];
}

export interface Arrangement {
  /** Stands for all of them in captions and file names. */
  place: ReliefPlace;
  view: MapView;
  pieces: Piece[];
  bounds: PlateBounds;
  area: number;
}

/** Parts of the world come apart like a puzzle; of the whole world, the small pieces would be lost. */
export const hasPieces = (id: string) => isGroup(id) && id !== "WLD";

/** What tells one map from another. */
export function mapKey(place: string, others: string, view: MapView): string {
  const ids = others ? `${place},${others}` : place;
  if (others) return `${ids}/${view}`;
  return hasPieces(place) && view === "puzzle" ? `${ids}/${view}` : ids;
}

const GAP = 0.16;
/** How far around a place its ground is kept, as a share of the map. */
const EDGE = 0.008;

/**
 * Sizes to positions: rows of true-size shapes as square as they come, one
 * row on a common line, or equal tiles.
 */
export function layOut(
  sizes: [number, number][],
  view: MapView,
): { boxes: [x: number, y: number, scale: number][]; side: [number, number] } {
  const scales = sizes.map(([w, h]) => (view === "grid" ? 1 / Math.max(w, h) : 1));
  const own = sizes.map(([w, h], k): [number, number] => [w * scales[k], h * scales[k]]);
  const typical = Math.sqrt(own.reduce((sum, [w, h]) => sum + w * h, 0) / own.length);
  const gap = typical * GAP;
  const cell = view === "grid" ? 1 : 0;
  const pack = (limit: number) => {
    const rows: number[][] = [[]];
    let wide = 0;
    own.forEach(([w], k) => {
      const width = Math.max(w, cell);
      if (rows[rows.length - 1].length && wide + gap + width > limit + 1e-9) {
        rows.push([]);
        wide = 0;
      }
      wide += (rows[rows.length - 1].length ? gap : 0) + width;
      rows[rows.length - 1].push(k);
    });
    const widths = rows.map((row) =>
      row.reduce((sum, k, n) => sum + Math.max(own[k][0], cell) + (n ? gap : 0), 0),
    );
    const heights = rows.map((row) => Math.max(cell, ...row.map((k) => own[k][1])));
    return {
      rows,
      widths,
      heights,
      wide: Math.max(...widths),
      high: heights.reduce((sum, h, n) => sum + h + (n ? gap : 0), 0),
    };
  };
  let best = pack(Infinity);
  if (view !== "row") {
    // Row lengths from very short to one row, for the shape nearest a square.
    for (let k = 1; k <= 40; k++) {
      const next = pack((typical * Math.sqrt(own.length) * k) / 14);
      if (Math.max(next.wide, next.high) < Math.max(best.wide, best.high) - 1e-9) best = next;
    }
  }
  const boxes: [number, number, number][] = [];
  let top = 0;
  best.rows.forEach((row, r) => {
    let left = (best.wide - best.widths[r]) / 2;
    for (const k of row) {
      const [w, h] = own[k];
      const width = Math.max(w, cell);
      // Lined up, they stand on one line; otherwise each is centred in its row.
      const y = view === "row" ? best.heights[r] - h : (best.heights[r] - h) / 2;
      boxes[k] = [left + (width - w) / 2, top + y, scales[k]];
      left += width + gap;
    }
    top += best.heights[r] + gap;
  });
  return { boxes, side: [best.wide, best.high] };
}

/** Rings moved a whole turn, to lie next to `lon` across the 180° line. */
const nearTo = (rings: Rings, lon: number): Rings => {
  const box = boxOf(rings.flat());
  const by = Math.round((lon - (box[0] + box[2]) / 2) / 360) * 360;
  return by ? rings.map((ring) => ring.map(([x, y]): [number, number] => [x + by, y])) : rings;
};

/**
 * A place without the specks far from its main land. On its own map they only
 * take room, and they are too small to print.
 */
function withoutSpecks(rings: Rings): Rings {
  const extent = (ring: [number, number][]) => {
    const [w, s, e, n] = boxOf(ring);
    return (e - w) * (n - s);
  };
  const largest = Math.max(...rings.map(extent));
  const [w, s, e, n] = boxOf(rings.filter((ring) => extent(ring) > largest * 0.02).flat());
  return rings.filter((ring) => {
    const own = boxOf(ring);
    return own[0] < e && own[2] > w && own[1] < n && own[3] > s;
  });
}

const VIEW_NAMES: Record<MapView, [string, string]> = {
  joined: ["Together on the map", "ភ្ជាប់គ្នាលើផែនទី"],
  puzzle: ["Piece by piece", "ផ្គុំគ្នា"],
  side: ["Side by side, at true size", "ទន្ទឹមគ្នា តាមទំហំពិត"],
  row: ["From smallest to largest", "ពីតូចទៅធំ"],
  grid: ["Side by side", "ទន្ទឹមគ្នា"],
};

/** One place to stand for several, for the words around the map. */
function together(places: ReliefPlace[], key: string, view: MapView): ReliefPlace {
  const inKhmer = (place: ReliefPlace) => place.nameKm ?? place.name;
  const few = places.length <= 3;
  const years = new Set(places.map((place) => place.peopleYear));
  const people = places.reduce((sum, place) => sum + (place.people ?? NaN), 0);
  const regions = new Set(places.map((place) => place.region));
  const kind = [...regions].every(Boolean) ? ["countries", "ប្រទេស"] : ["places", "កន្លែង"];
  return {
    id: key,
    name: few ? places.map((place) => place.name).join(", ") : `${places.length} ${kind[0]}`,
    nameKm: few ? places.map(inKhmer).join(" · ") : `${kind[1]} ${places.length}`,
    countryCode: "",
    country: "",
    over: VIEW_NAMES[view],
    ...(people > 0 ? { people, peopleYear: years.size === 1 ? [...years][0] : undefined } : {}),
  };
}

export async function loadArrangement(
  placeId: string,
  others: string,
  wanted: MapView,
  signal?: AbortSignal,
): Promise<Arrangement> {
  const key = mapKey(placeId, others, wanted);
  let found: { place: ReliefPlace; rings: Rings }[];
  let place: ReliefPlace;
  let view: MapView = "joined";
  if (isGroup(placeId)) {
    const places = await loadPlaces();
    const group = places.find((entry) => entry.id === placeId);
    if (!group) throw new Error("unknown-place");
    const shapes = await loadShapes(`groups/${placeId}`, signal);
    const byId = new Map(places.map((entry) => [entry.id, entry]));
    found = Object.entries(shapes)
      .filter(([id]) => byId.has(id))
      .map(([id, { p, r }]) => ({
        place: byId.get(id)!,
        rings: r.map((ring) => decodeRing(ring, p)),
      }));
    if (wanted === "puzzle" && hasPieces(placeId)) view = "puzzle";
    place = { ...group, id: key };
  } else {
    const ids = [placeId, ...others.split(",").filter(Boolean)];
    found = await Promise.all(ids.map((id) => loadPlace(id, signal)));
    if (ids.length > 1) view = wanted;
    place =
      ids.length > 1
        ? together(
            found.map((entry) => entry.place),
            key,
            view,
          )
        : found[0].place;
  }
  const areas = found.map((entry) => areaKm2(entry.rings));
  const area = areas.reduce((sum, own) => sum + own, 0);

  if (!isSpread(view)) {
    if (found.length > 1 && !isGroup(placeId)) {
      const box = boxOf(found[0].rings.flat());
      found = found.map((entry) => ({
        ...entry,
        rings: nearTo(entry.rings, (box[0] + box[2]) / 2),
      }));
    }
    const bounds = frameFor(found.flatMap((entry) => entry.rings));
    const pieces = found.map((entry, k): Piece => ({
      ...entry,
      area: areas[k],
      frame: bounds,
      at: [0, 0],
      size: 1,
      box: [0, 0, 1, 1],
    }));
    return { place, view, pieces, bounds, area };
  }

  const order = found.map((_, k) => k);
  if (view === "row") order.sort((a, b) => areas[a] - areas[b]);
  const items = order.map((k) => {
    const rings = withoutSpecks(found[k].rings);
    const frame = frameFor(rings);
    const span = frame.x1 - frame.x0;
    const [w, n, e, s] = boxOf(
      rings.flat().map(([lon, lat]) => [lonToX(lon), latToY(lat)] as [number, number]),
    );
    // Shares of the frame.
    const inner = [
      (w - frame.x0) / span,
      (n - frame.y0) / span,
      (e - frame.x0) / span,
      (s - frame.y0) / span,
    ];
    return { place: found[k].place, rings, area: areas[k], frame, inner };
  });
  const { boxes, side } = layOut(
    items.map(({ frame, inner }) => [
      (inner[2] - inner[0]) * frame.sizeMeters,
      (inner[3] - inner[1]) * frame.sizeMeters,
    ]),
    view,
  );
  const whole = Math.max(...side) * FRAME_MARGIN;
  // Tiles have no common scale: an average stands for it.
  const metres = boxes.reduce((sum, [, , scale]) => sum + whole / scale, 0) / boxes.length;
  const middle =
    items.reduce((sum, { frame }) => sum + Math.abs(frame.north + frame.south) / 2, 0) /
    items.length;
  // A made-up square on the equator, far from the poles where the projection ends.
  const bounds: PlateBounds = {
    ...plateBounds(0, 0, Math.min(metres / 1000, view === "row" ? Infinity : 30_000)),
    // For the snow line, which follows the latitude.
    north: middle,
    south: middle,
  };
  const span = bounds.x1 - bounds.x0;
  const pieces = items.map(({ inner, rings, frame, ...own }, k): Piece => {
    const [x, y, scale] = boxes[k];
    const size = (frame.sizeMeters * scale) / whole;
    const left = 0.5 + (x - side[0] / 2) / whole;
    const top = 0.5 + (y - side[1] / 2) / whole;
    const at: [number, number] = [left - inner[0] * size, top - inner[1] * size];
    const put = ([lon, lat]: [number, number]): [number, number] => [
      xToLon(
        bounds.x0 + (at[0] + ((lonToX(lon) - frame.x0) / (frame.x1 - frame.x0)) * size) * span,
      ),
      yToLat(
        bounds.y0 + (at[1] + ((latToY(lat) - frame.y0) / (frame.y1 - frame.y0)) * size) * span,
      ),
    ];
    return {
      ...own,
      rings: rings.map((ring) => ring.map(put)),
      frame,
      at,
      size,
      box: [left, top, left + (inner[2] - inner[0]) * size, top + (inner[3] - inner[1]) * size],
    };
  });
  return { place, view, pieces, bounds, area };
}

/** Where a point of a piece's ground lies on the map; null when it is off the piece. */
export function onPiece(
  { bounds }: Arrangement,
  { frame, at, size, box }: Piece,
  [lon, lat]: [number, number],
): [number, number] | null {
  const wide = frame.x1 - frame.x0;
  let x = lonToX(lon);
  x += Math.round((frame.x0 + frame.x1) / 2 - x);
  const u = at[0] + ((x - frame.x0) / wide) * size;
  const v = at[1] + ((latToY(lat) - frame.y0) / wide) * size;
  if (u < box[0] || u > box[2] || v < box[1] || v > box[3]) return null;
  const span = bounds.x1 - bounds.x0;
  return [xToLon(bounds.x0 + u * span), yToLat(bounds.y0 + v * span)];
}

/** Terrain for the whole map; places set apart each bring their own. */
export async function loadGround(
  { view, bounds, pieces }: Arrangement,
  cells: number,
  signal?: AbortSignal,
): Promise<HeightGrid> {
  if (!isSpread(view)) return loadHeightGrid(bounds, cells, signal);
  const size = cells + 1;
  const heights = new Float32Array(size * size);
  const grids = await Promise.all(
    pieces.map((piece) =>
      loadHeightGrid(
        piece.frame,
        Math.min(cells, Math.max(48, Math.round(cells * piece.size))),
        signal,
      ),
    ),
  );
  pieces.forEach(({ at, size: share, box }, n) => {
    const grid = grids[n];
    const last = grid.size - 1;
    const [i0, j0] = [box[0], box[1]].map((v) => Math.max(0, Math.floor((v - EDGE) * cells)));
    const [i1, j1] = [box[2], box[3]].map((v) => Math.min(cells, Math.ceil((v + EDGE) * cells)));
    for (let j = j0; j <= j1; j++) {
      const fy = Math.min(last, Math.max(0, ((j / cells - at[1]) / share) * last));
      const y = Math.min(last - 1, Math.floor(fy));
      for (let i = i0; i <= i1; i++) {
        const fx = Math.min(last, Math.max(0, ((i / cells - at[0]) / share) * last));
        const x = Math.min(last - 1, Math.floor(fx));
        const [tx, ty] = [fx - x, fy - y];
        const k = y * grid.size + x;
        const own = grid.heights;
        heights[j * size + i] =
          (own[k] * (1 - tx) + own[k + 1] * tx) * (1 - ty) +
          (own[k + grid.size] * (1 - tx) + own[k + grid.size + 1] * tx) * ty;
      }
    }
  });
  let [min, max] = [Infinity, -Infinity];
  for (const h of heights) {
    min = Math.min(min, h);
    max = Math.max(max, h);
  }
  return { size, heights, min, max, meta: grids[0].meta };
}

/** A picture of the ground for the whole map, from a loader that draws one square. */
export async function loadPicture(
  { view, bounds, pieces }: Arrangement,
  load: (bounds: PlateBounds, share: number) => Promise<HTMLCanvasElement>,
): Promise<HTMLCanvasElement> {
  if (!isSpread(view)) return load(bounds, 1);
  const size = window.innerWidth >= 900 ? 2048 : 1024;
  const canvas = Object.assign(document.createElement("canvas"), { width: size, height: size });
  const ctx = canvas.getContext("2d")!;
  // One at a time: each may open a map of its own.
  for (const { frame, at, size: share, box } of pieces) {
    const own = await load(frame, share);
    const [x0, y0] = [box[0] - EDGE, box[1] - EDGE];
    const [w, h] = [box[2] + EDGE - x0, box[3] + EDGE - y0];
    const scale = own.width / share;
    ctx.drawImage(
      own,
      (x0 - at[0]) * scale,
      (y0 - at[1]) * scale,
      w * scale,
      h * scale,
      x0 * size,
      y0 * size,
      w * size,
      h * size,
    );
  }
  return canvas;
}
