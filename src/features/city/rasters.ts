/**
 * Pieces of the big open rasters (tree height, population, building height),
 * read through /api/raster and resampled onto the circle's square.
 */
import { lonToX, latToY, plateToLonLat, type PlateBounds } from "../plate/geo";
import { treeTops, type Tree } from "./analysis";
import { isInside, type Shape } from "./shape";

const PROXY = "/api/raster";
const tileUrl = (set: string, tile: string) =>
  `${PROXY}?set=${set}&tile=${encodeURIComponent(tile)}`;

async function find(set: string, query: string): Promise<string[]> {
  const response = await fetch(`${PROXY}?set=${set}&find=${query}`);
  if (!response.ok) throw new Error(`${set}-${response.status}`);
  return (await response.json()) as string[];
}

interface Window {
  /** Value at a position in the file's own coordinates; NaN outside or without data. */
  at(x: number, y: number): number;
  /** Size of one pixel in the file's units. */
  step: number;
}

/**
 * Reads the part of a file that covers a box, from the smallest copy inside it
 * that still has `wanted` pixels across. Null when the file does not exist.
 */
async function readWindow(
  url: string,
  box: [number, number, number, number],
  wanted: number,
  sample = 0,
): Promise<Window | null> {
  const probe = await fetch(url, { headers: { Range: "bytes=0-0" } });
  if (probe.status === 404) return null;
  if (probe.status !== 206) throw new Error(`raster-${probe.status}`);
  const { fromUrl } = await import("geotiff");
  const tiff = await fromUrl(url, { allowFullFile: false });
  const full = await tiff.getImage(0);
  const [west, south, east, north] = full.getBoundingBox();
  const across = box[2] - box[0];
  let image = full;
  for (let k = 1; k < (await tiff.getImageCount()); k++) {
    const other = await tiff.getImage(k);
    // One-bit copies are masks, not data.
    if (Number(other.getBitsPerSample()) < 8) continue;
    const pixels = (other.getWidth() * across) / (east - west);
    if (pixels >= wanted && other.getWidth() < image.getWidth()) image = other;
  }
  const width = image.getWidth();
  const height = image.getHeight();
  const px = (x: number) => ((x - west) / (east - west)) * width;
  const py = (y: number) => ((north - y) / (north - south)) * height;
  const x0 = Math.max(0, Math.floor(px(box[0])));
  const x1 = Math.min(width, Math.ceil(px(box[2])) + 1);
  const y0 = Math.max(0, Math.floor(py(box[3])));
  const y1 = Math.min(height, Math.ceil(py(box[1])) + 1);
  if (x1 <= x0 || y1 <= y0) return null;
  const [data] = (await image.readRasters({
    window: [x0, y0, x1, y1],
    samples: [sample],
  })) as unknown as [ArrayLike<number>];
  const noData = full.getGDALNoData();
  return {
    step: (east - west) / width,
    at(x, y) {
      const i = Math.floor(px(x));
      const j = Math.floor(py(y));
      if (i < x0 || j < y0 || i >= x1 || j >= y1) return NaN;
      const value = data[(j - y0) * (x1 - x0) + i - x0];
      return value === noData ? NaN : value;
    },
  };
}

const MERCATOR_HALF = 20_037_508.342789244;
const CANOPY_ZOOM = 10;

/** The files of the tree-height map that cover a square, and the square in their metres. */
function canopyTiles(bounds: PlateBounds) {
  const n = 2 ** CANOPY_ZOOM;
  const tiles: string[] = [];
  for (let y = Math.floor(bounds.y0 * n); y <= Math.floor(bounds.y1 * n); y++) {
    for (let x = Math.floor(bounds.x0 * n); x <= Math.floor(bounds.x1 * n); x++) {
      let key = "";
      for (let bit = CANOPY_ZOOM - 1; bit >= 0; bit--)
        key += ((x >> bit) & 1) + 2 * ((y >> bit) & 1);
      tiles.push(key);
    }
  }
  const metres = (value: number) => (value * 2 - 1) * MERCATOR_HALF;
  const box: [number, number, number, number] = [
    metres(bounds.x0),
    -metres(bounds.y1),
    metres(bounds.x1),
    -metres(bounds.y0),
  ];
  return { tiles, box };
}

/** Tree height in metres, `size × size`, or null where it was never measured. */
export async function loadCanopy(bounds: PlateBounds, size: number): Promise<Float32Array | null> {
  const { tiles, box } = canopyTiles(bounds);
  const windows = (
    await Promise.all(tiles.map((tile) => readWindow(tileUrl("canopy", tile), box, size)))
  ).filter((window) => window !== null);
  if (!windows.length) return null;
  const out = new Float32Array(size * size);
  let known = 0;
  for (let j = 0; j < size; j++) {
    const y = box[3] - ((j + 0.5) / size) * (box[3] - box[1]);
    for (let i = 0; i < size; i++) {
      const x = box[0] + ((i + 0.5) / size) * (box[2] - box[0]);
      for (const window of windows) {
        const value = window.at(x, y);
        // 255 marks cloud and other gaps.
        if (!(value >= 0 && value < 120)) continue;
        out[j * size + i] = value;
        known++;
        break;
      }
    }
  }
  return known > size * size * 0.5 ? out : null;
}

/** Up to this wide, trees are looked for in the sharpest copy of the map: 1.2 m a cell. */
const SHARP_KM = 7;
/** Cells per side of a piece; its edges are read twice, so that no tree is cut in two. */
const PIECE = 1536;
const MARGIN = 6;

/** Bytes per request: the sharp copy is big, and many small requests are slow. */
const SOURCE = { allowFullFile: false, blockSize: 512 * 1024 };

/** Every tree inside the outline that the height map shows, roofs mistaken for trees included. */
export async function loadTrees(bounds: PlateBounds, shape: Shape): Promise<Tree[]> {
  const { tiles, box } = canopyTiles(bounds);
  const { fromUrl } = await import("geotiff");
  const trees: Tree[] = [];
  const read = async (tile: string) => {
    const probe = await fetch(tileUrl("canopy", tile), { headers: { Range: "bytes=0-0" } });
    if (probe.status === 404) return;
    if (probe.status !== 206) throw new Error(`raster-${probe.status}`);
    const tiff = await fromUrl(tileUrl("canopy", tile), SOURCE);
    const full = await tiff.getImage(0);
    const [west, , east, north] = full.getBoundingBox();
    let image = full;
    if (bounds.sizeMeters > SHARP_KM * 1000) {
      for (let k = 1; k < (await tiff.getImageCount()); k++) {
        const other = await tiff.getImage(k);
        if (Number(other.getBitsPerSample()) === 8 && other.getWidth() * 2 === full.getWidth())
          image = other;
      }
    }
    const [wide, high] = [image.getWidth(), image.getHeight()];
    const cell = (east - west) / wide;
    // The map's metres are stretched away from the equator; the ground's are not.
    const cellM = (cell / (box[2] - box[0])) * bounds.sizeMeters;
    const x0 = Math.max(0, Math.floor((box[0] - west) / cell));
    const x1 = Math.min(wide, Math.ceil((box[2] - west) / cell));
    const y0 = Math.max(0, Math.floor((north - box[3]) / cell));
    const y1 = Math.min(high, Math.ceil((north - box[1]) / cell));
    const piece = async (left: number, top: number) => {
      const [a, b] = [Math.max(0, left - MARGIN), Math.max(0, top - MARGIN)];
      const [c, d] = [
        Math.min(wide, left + PIECE + MARGIN, x1 + MARGIN),
        Math.min(high, top + PIECE + MARGIN, y1 + MARGIN),
      ];
      const [heights] = (await image.readRasters({
        window: [a, b, c, d],
        samples: [0],
      })) as unknown as [ArrayLike<number>];
      for (const { i, j, height } of treeTops(heights, c - a, cellM, MARGIN)) {
        const u = (west + (a + i + 0.5) * cell - box[0]) / (box[2] - box[0]);
        const v = (box[3] - (north - (b + j + 0.5) * cell)) / (box[3] - box[1]);
        if (!isInside(shape, u, v)) continue;
        trees.push([u, v, height]);
      }
    };
    const pieces: Promise<void>[] = [];
    for (let top = y0; top < y1; top += PIECE)
      for (let left = x0; left < x1; left += PIECE) pieces.push(piece(left, top));
    await Promise.all(pieces);
  };
  await Promise.all(tiles.map(read));
  return trees;
}

/** About how many people live inside the outline, or null without data. */
export async function loadPeople(bounds: PlateBounds, shape: Shape): Promise<number | null> {
  const names = await find("people", "1");
  const box: [number, number, number, number] = [
    bounds.west,
    bounds.south,
    bounds.east,
    bounds.north,
  ];
  // Files are up to 10 degrees across from the corner in their name.
  const near = names.filter((name) => {
    const [, lat, lon] = /lat_(-?\d+)_lon_(-?\d+)/.exec(name)!.map(Number);
    return (
      lat <= bounds.north &&
      lat + 10 >= bounds.south &&
      lon <= bounds.east &&
      lon + 10 >= bounds.west
    );
  });
  const windows = (
    await Promise.all(
      // Only the full-size copy holds counts that can be added up.
      near.map((tile) => readWindow(tileUrl("people", tile), box, Infinity)),
    )
  ).filter((window) => window !== null);
  if (!windows.length) return null;
  let total = 0;
  let any = false;
  const step = windows[0].step;
  const span = bounds.x1 - bounds.x0;
  for (let lat = bounds.south + step / 2; lat < bounds.north; lat += step) {
    for (let lon = bounds.west + step / 2; lon < bounds.east; lon += step) {
      if (!isInside(shape, (lonToX(lon) - bounds.x0) / span, (latToY(lat) - bounds.y0) / span))
        continue;
      for (const window of windows) {
        const value = window.at(lon, lat);
        if (!(value > 0)) continue;
        total += value;
        any = true;
        break;
      }
    }
  }
  return any ? Math.round(total) : null;
}

/** Longitude and latitude to metres in a UTM zone (WGS 84, good to a few centimetres). */
export function toUtm(lon: number, lat: number, zone: number): [number, number] {
  const a = 6_378_137;
  const f = 1 / 298.257223563;
  const e2 = f * (2 - f);
  const ep2 = e2 / (1 - e2);
  const phi = (lat * Math.PI) / 180;
  const lambda = ((lon - (zone * 6 - 183)) * Math.PI) / 180;
  const sin = Math.sin(phi);
  const cos = Math.cos(phi);
  const n = a / Math.sqrt(1 - e2 * sin * sin);
  const t = Math.tan(phi) ** 2;
  const c = ep2 * cos * cos;
  const A = lambda * cos;
  const m =
    a *
    ((1 - e2 / 4 - (3 * e2 ** 2) / 64 - (5 * e2 ** 3) / 256) * phi -
      ((3 * e2) / 8 + (3 * e2 ** 2) / 32 + (45 * e2 ** 3) / 1024) * Math.sin(2 * phi) +
      ((15 * e2 ** 2) / 256 + (45 * e2 ** 3) / 1024) * Math.sin(4 * phi) -
      ((35 * e2 ** 3) / 3072) * Math.sin(6 * phi));
  const east =
    500_000 +
    0.9996 *
      n *
      (A + ((1 - t + c) * A ** 3) / 6 + ((5 - 18 * t + t * t + 72 * c - 58 * ep2) * A ** 5) / 120);
  const north =
    0.9996 *
    (m +
      n *
        Math.tan(phi) *
        (A ** 2 / 2 +
          ((5 - t + 9 * c + 4 * c * c) * A ** 4) / 24 +
          ((61 - 58 * t + t * t + 600 * c - 330 * ep2) * A ** 6) / 720));
  return [east, lat < 0 ? north + 10_000_000 : north];
}

/** Rough boxes of the regions the height survey covers. */
const SURVEYED = [
  [-36, 38, -26, 60], // Africa
  [-12, 38, 60, 155], // South and Southeast Asia
  [-57, 33, -118, -33], // Latin America
];

/** Building height in metres, `size × size`; NaN without data, or null outside the survey. */
export async function loadHeights(bounds: PlateBounds, size: number): Promise<Float32Array | null> {
  const [lon, lat] = plateToLonLat(bounds, 0.5, 0.5);
  if (!SURVEYED.some(([s, n, w, e]) => lat > s && lat < n && lon > w && lon < e)) return null;
  const zone = Math.floor((lon + 180) / 6) + 1;
  const corners = [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ].map(([u, v]) => toUtm(...plateToLonLat(bounds, u, v), zone));
  // Rounded outwards, so nearby circles ask the same question.
  const round = (value: number, way: 1 | -1) => way * Math.ceil((way * value) / 500) * 500;
  const es = corners.map(([e]) => e);
  const ns = corners.map(([, n]) => n);
  const box: [number, number, number, number] = [
    Math.min(...es),
    Math.min(...ns),
    Math.max(...es),
    Math.max(...ns),
  ];
  const epsg = (lat < 0 ? 32_700 : 32_600) + zone;
  const tiles = await find(
    "heights",
    [epsg, round(box[0], -1), round(box[1], -1), round(box[2], 1), round(box[3], 1)].join(","),
  );
  const windows = // Bands: count, height, presence.
    (
      await Promise.all(tiles.map((tile) => readWindow(tileUrl("heights", tile), box, size, 1)))
    ).filter((window) => window !== null);
  if (!windows.length) return null;
  const out = new Float32Array(size * size).fill(NaN);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const [e, n] = toUtm(...plateToLonLat(bounds, (i + 0.5) / size, (j + 0.5) / size), zone);
      for (const window of windows) {
        const value = window.at(e, n);
        if (!(value >= 0 && value < 200)) continue;
        out[j * size + i] = value;
        break;
      }
    }
  }
  return out;
}
