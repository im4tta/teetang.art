/**
 * Images laid over the terrain: one of our poster themes, or a raster map
 * (imagery, topographic or relief). Both cover exactly the plate's square, so
 * texture coordinates line up.
 */
import { tileUrlFor, type Basemap } from "./basemaps";
import { coveringTiles, tileZoomFor, wrapTileX, type PlateBounds } from "./geo";

const TILE = 256;
const TILE_ATTEMPTS = 3;
const TILE_LANES = 12;
/** How many levels up to look for a coarser picture of a tile that would not load. */
const COARSER = 3;

const drapeSize = () => (window.innerWidth >= 900 ? 2048 : 1024);

function squareCanvas(size: number) {
  return Object.assign(document.createElement("canvas"), { width: size, height: size });
}

/** How the map's server is doing; when nothing has come after a full round, it is down. */
interface Health {
  loaded: number;
  failed: number;
}

async function loadTile(
  url: string,
  health: Health,
  signal?: AbortSignal,
): Promise<ImageBitmap | null> {
  const down = () => !health.loaded && health.failed >= TILE_LANES;
  for (let attempt = 0; attempt < TILE_ATTEMPTS && !(attempt && down()); attempt++) {
    if (attempt) await new Promise((resolve) => setTimeout(resolve, 300 * 3 ** (attempt - 1)));
    signal?.throwIfAborted();
    try {
      const response = await fetch(url, { signal, mode: "cors" });
      if (response.ok) {
        const image = await createImageBitmap(await response.blob());
        health.loaded++;
        return image;
      }
      // The map has nothing there: asking again will not help.
      if (response.status === 404 || response.status === 403) return null;
    } catch (error) {
      if ((error as Error).name === "AbortError") throw error;
    }
  }
  health.failed++;
  return null;
}

/** Runs `job` over `items`, a few at a time, so a slow connection is not flooded. */
async function inTurn<T, R>(items: T[], job: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const lane = async () => {
    while (next < items.length) {
      const k = next++;
      results[k] = await job(items[k]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(TILE_LANES, items.length) }, lane));
  return results;
}

export async function loadTileDrape(
  bounds: PlateBounds,
  map: Basemap,
  signal?: AbortSignal,
  day = "",
  /** Pixels across, where the picture is one part of a larger one. */
  size = drapeSize(),
): Promise<HTMLCanvasElement> {
  const zoom = tileZoomFor(bounds, size, map.maxZoom);
  const tiles = coveringTiles(bounds, zoom);
  const health: Health = { loaded: 0, failed: 0 };
  const tile = (z: number, x: number, y: number) =>
    loadTile(tileUrlFor(map, z, wrapTileX(x, z), y, day), health, signal);
  const images = await inTurn(tiles, ([x, y]) => tile(zoom, x, y));
  if (images.every((image) => image === null)) {
    throw new Error(`${map.name} is not available right now.`);
  }
  const canvas = squareCanvas(size);
  const ctx = canvas.getContext("2d")!;
  const world = 2 ** zoom * TILE;
  const scale = size / ((bounds.x1 - bounds.x0) * world);
  const place = (x: number, y: number): [number, number, number, number] => [
    (x * TILE - bounds.x0 * world) * scale,
    (y * TILE - bounds.y0 * world) * scale,
    // Half a pixel of overlap hides seams between tiles.
    TILE * scale + 0.5,
    TILE * scale + 0.5,
  ];
  // A hole would show as a black square: a coarser picture of the same ground fills it.
  const coarser = new Map<string, Promise<ImageBitmap | null>>();
  await Promise.all(
    tiles.map(async ([x, y], index) => {
      if (images[index]) return;
      for (let up = 1; up <= Math.min(COARSER, zoom); up++) {
        const [px, py] = [Math.floor(x / 2 ** up), Math.floor(y / 2 ** up)];
        const key = `${up}/${px}/${py}`;
        if (!coarser.has(key)) coarser.set(key, tile(zoom - up, px, py));
        const image = await coarser.get(key)!;
        if (!image) continue;
        const part = TILE / 2 ** up;
        const [sx, sy] = [(x - px * 2 ** up) * part, (y - py * 2 ** up) * part];
        ctx.drawImage(image, sx, sy, part, part, ...place(x, y));
        return;
      }
    }),
  );
  tiles.forEach(([x, y], index) => {
    const image = images[index];
    if (!image) return;
    ctx.drawImage(image, ...place(x, y));
    image.close();
  });
  return canvas;
}

export async function loadMapDrape(
  bounds: PlateBounds,
  themeId: string,
  signal?: AbortSignal,
): Promise<HTMLCanvasElement> {
  const [{ default: maplibregl }, { generateMapStyle }, { getTheme }, exportUtils] =
    await Promise.all([
      import("maplibre-gl"),
      import("@/services/map/maplibreStyle"),
      import("@/services/theme/themeRepository"),
      import("@/services/export/exportUtils"),
    ]);
  signal?.throwIfAborted();
  const size = drapeSize();
  const container = exportUtils.createOffscreenContainer(size, size);
  document.body.appendChild(container);
  const map = new maplibregl.Map({
    container,
    style: generateMapStyle(getTheme(themeId), { distanceMeters: bounds.sizeMeters / 2 }),
    bounds: [
      [bounds.west, bounds.south],
      [bounds.east, bounds.north],
    ],
    fitBoundsOptions: { padding: 0 },
    interactive: false,
    attributionControl: false,
    pixelRatio: 1,
    fadeDuration: 0,
    canvasContextAttributes: { preserveDrawingBuffer: true },
  });
  try {
    await exportUtils.waitForMapIdle(map);
    signal?.throwIfAborted();
    const canvas = squareCanvas(size);
    canvas.getContext("2d")!.drawImage(map.getCanvas(), 0, 0, size, size);
    return canvas;
  } finally {
    map.remove();
    container.remove();
  }
}

const WATER_SOURCE = "https://tiles.openfreemap.org/planet";

type MaskLayer = Record<string, unknown> & { id: string; type: string };

/** Draws OpenStreetMap vector layers (OpenFreeMap) over the plate's square, on black. */
async function renderVectorMask(
  bounds: PlateBounds,
  layers: MaskLayer[],
  signal?: AbortSignal,
  size = 1024,
): Promise<HTMLCanvasElement> {
  const [{ default: maplibregl }, exportUtils] = await Promise.all([
    import("maplibre-gl"),
    import("@/services/export/exportUtils"),
  ]);
  signal?.throwIfAborted();
  const container = exportUtils.createOffscreenContainer(size, size);
  document.body.appendChild(container);
  const map = new maplibregl.Map({
    container,
    style: {
      version: 8,
      sources: { osm: { type: "vector", url: WATER_SOURCE } },
      layers: [
        { id: "land", type: "background", paint: { "background-color": "#000000" } },
        ...(layers as never[]),
      ],
    },
    bounds: [
      [bounds.west, bounds.south],
      [bounds.east, bounds.north],
    ],
    fitBoundsOptions: { padding: 0 },
    interactive: false,
    attributionControl: false,
    pixelRatio: 1,
    fadeDuration: 0,
    canvasContextAttributes: { preserveDrawingBuffer: true },
  });
  // A tile that fails leaves a gap; a source that fails leaves nothing at all.
  let unavailable = false;
  map.on("error", (event) => {
    if (!("tile" in event)) unavailable = true;
  });
  try {
    await exportUtils.waitForMapIdle(map);
    signal?.throwIfAborted();
    // Without the tile list the map settles empty, which is not the same as "nothing here".
    if (unavailable) throw new Error("OpenStreetMap data is not available right now.");
    const canvas = squareCanvas(size);
    canvas.getContext("2d")!.drawImage(map.getCanvas(), 0, 0, size, size);
    return canvas;
  } finally {
    map.remove();
    container.remove();
  }
}

/**
 * Lakes, reservoirs, wide rivers and river lines from OpenStreetMap (through
 * OpenFreeMap's vector tiles), white on black over the plate's square.
 * Streams are only drawn on small plates, where they are wide enough to see.
 */
export function loadWaterMask(
  bounds: PlateBounds,
  signal?: AbortSignal,
): Promise<HTMLCanvasElement> {
  const size = 1024;
  const lineClasses = bounds.sizeMeters <= 5000 ? ["river", "canal", "stream"] : ["river", "canal"];
  return renderVectorMask(
    bounds,
    [
      {
        id: "water",
        type: "fill",
        source: "osm",
        "source-layer": "water",
        paint: { "fill-color": "#ffffff", "fill-antialias": true },
      },
      {
        id: "waterway",
        type: "line",
        source: "osm",
        "source-layer": "waterway",
        filter: ["in", ["get", "class"], ["literal", lineClasses]],
        // About 0.4% of the plate's width: visible, and deep enough to print.
        paint: { "line-color": "#ffffff", "line-width": size * 0.004 },
        layout: { "line-cap": "round", "line-join": "round" },
      },
    ],
    signal,
    size,
  );
}

/** Built-up ground from OpenStreetMap, white on black over the plate's square. */
export function loadUrbanMask(
  bounds: PlateBounds,
  signal?: AbortSignal,
): Promise<HTMLCanvasElement> {
  return renderVectorMask(
    bounds,
    [
      {
        id: "urban",
        type: "fill",
        source: "osm",
        "source-layer": "landuse",
        filter: [
          "in",
          ["get", "class"],
          ["literal", ["residential", "suburb", "neighbourhood", "commercial", "industrial"]],
        ],
        paint: { "fill-color": "#ffffff", "fill-antialias": true },
      },
    ],
    signal,
  );
}

/** Tallest building the height map can hold; taller ones are capped. */
export const BUILDING_MAX_METRES = 255;

/**
 * Buildings as a height map: each footprint is filled with a grey whose
 * brightness is its height (black = ground, white = 255 m or more).
 * Only drawn on plates of 6 km or less, where buildings are big enough to see.
 */
export function loadBuildingHeights(
  bounds: PlateBounds,
  signal?: AbortSignal,
): Promise<HTMLCanvasElement> {
  return renderVectorMask(
    bounds,
    [
      {
        id: "buildings",
        type: "fill",
        source: "osm",
        "source-layer": "building",
        paint: {
          // Buildings without a height are drawn as about three storeys.
          "fill-color": [
            "interpolate",
            ["linear"],
            ["coalesce", ["get", "render_height"], 10],
            0,
            "#000000",
            BUILDING_MAX_METRES,
            "#ffffff",
          ],
          "fill-antialias": false,
        },
      },
    ],
    signal,
    2048,
  );
}

/** Main roads as white lines on black, scaled to the plate, for drawing on the surface. */
export function loadRoads(bounds: PlateBounds, signal?: AbortSignal): Promise<HTMLCanvasElement> {
  const size = 2048;
  // Thinner minor roads, and none on big plates where they would cover everything.
  const classes =
    bounds.sizeMeters <= 6000
      ? ["motorway", "trunk", "primary", "secondary", "tertiary", "minor"]
      : bounds.sizeMeters <= 25_000
        ? ["motorway", "trunk", "primary", "secondary"]
        : ["motorway", "trunk", "primary"];
  return renderVectorMask(
    bounds,
    [
      {
        id: "roads",
        type: "line",
        source: "osm",
        "source-layer": "transportation",
        filter: ["in", ["get", "class"], ["literal", classes]],
        paint: {
          "line-color": "#ffffff",
          "line-width": [
            "match",
            ["get", "class"],
            ["motorway", "trunk"],
            size * 0.0035,
            ["primary", "secondary"],
            size * 0.0025,
            size * 0.0015,
          ],
        },
        layout: { "line-cap": "round", "line-join": "round" },
      },
    ],
    signal,
    size,
  );
}

/** A mask canvas resampled to a grid of `size × size` values in 0..1 (red channel). */
export function maskToGrid(canvas: HTMLCanvasElement, size: number): Float32Array {
  const small = squareCanvas(size);
  const ctx = small.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(canvas, 0, 0, size, size);
  const { data } = ctx.getImageData(0, 0, size, size);
  const out = new Float32Array(size * size);
  for (let k = 0; k < out.length; k++) out[k] = data[k * 4] / 255;
  return out;
}
