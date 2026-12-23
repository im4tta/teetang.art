/** Colours of the layers, and the pictures laid on their discs. */
import { contourStep } from "./contourStep";
import type { CitySettings, LayerId } from "./citySettings";
import { isInside, maskOf, ringsOf, type Shape } from "./shape";
import {
  GRID,
  type CityData,
  type Openness,
  type PlaceKind,
  type Rain,
  type Routes,
  type Shade,
  type StreetKind,
  type Walk,
} from "./types";

export const COLORS = {
  ink: "#2b2b2a",
  paper: "#f7f6f2",
  accent: "#b3263a",
  land: "#ebe9e3",
  contour: "#8f8a7e",
  water: "#8dbbd8",
  rain: ["#bcdcf2", "#5a9fd6", "#1f5fa8", "#0b2a66"],
  /** Buildings by the water around them: dry, a little, more, most. */
  wet: ["#3b3b39", "#f2b705", "#dd5f1c", "#9c1c2e"],
  view: ["#f6ecd2", "#e0b866", "#a86c1d", "#5a3308"],
  sky: ["#3a2a63", "#7f6bb3", "#c9bfe2", "#f3f0fa"],
  shade: "#4b4a78",
  sun: "#f6d98a",
  /** From streets rarely on the way to the main routes. */
  routes: ["#c9c4ba", "#e9b48a", "#e08047", "#c2401f", "#7a1220"],
  walk: ["#0b5a52", "#2f9d8f", "#97d3c7", "#cfccc4"],
  street: { main: "#4a4945", middle: "#76736b", small: "#a29e94", foot: "#c4b9a5" } as Record<
    StreetKind,
    string
  >,
  park: "#d5e6bf",
  tree: ["#a5cc84", "#5c9a4c", "#22592b"],
  trunk: "#3f8a3f",
  height: ["#e9dfe9", "#b98fbb", "#7c4a86", "#3f1a4d"],
  building: "#dcd8ce",
  place: {
    food: "#f47230",
    shops: "#257de0",
    learning: "#6a4ce2",
    health: "#d12f4e",
    faith: "#c99200",
    other: "#8b877d",
  } as Record<PlaceKind, string>,
} as const;

const rgb = (hex: string) => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16));

/** A colour along a ramp, t from 0 to 1. */
export function along(ramp: readonly string[], t: number): [number, number, number] {
  const at = Math.min(1, Math.max(0, t)) * (ramp.length - 1);
  const k = Math.min(ramp.length - 2, Math.floor(at));
  const [a, b] = [rgb(ramp[k]), rgb(ramp[k + 1])];
  return [0, 1, 2].map((c) => a[c] + (b[c] - a[c]) * (at - k)) as [number, number, number];
}
export const css = (color: readonly number[]) => `rgb(${color.map(Math.round).join(" ")})`;

/** Depth at which rain is drawn at its darkest, metres. */
export const RAIN_FULL_M = 0.6;
/** Shallower water is only a wet street. */
export const RAIN_LEAST_M = 0.02;
export const TREE_FULL_M = 20;

/** Height at which the building ramp is darkest: most of the city, not its one tower. */
export function heightTop(data: CityData): number {
  const heights = data.buildings.map(({ height }) => height).sort((a, b) => a - b);
  const top = heights[Math.floor((heights.length - 1) * 0.98)] ?? 10;
  return Math.max(10, Math.ceil(top / 5) * 5);
}

const STREET_M: Record<StreetKind, number> = { main: 13, middle: 9, small: 5.5, foot: 2.5 };

export interface Findings {
  rain: Rain | null;
  open: Openness | null;
  shade: Shade | null;
  routes: Routes | null;
  walk: Walk | null;
}

type Pixel = (k: number, out: Uint8ClampedArray, at: number) => void;

/** Lays a grid of coloured cells over the whole square, smoothed. */
function layGrid(ctx: CanvasRenderingContext2D, size: number, across: number, pixel: Pixel) {
  const small = Object.assign(document.createElement("canvas"), { width: size, height: size });
  const inner = small.getContext("2d")!;
  const image = inner.createImageData(size, size);
  for (let k = 0; k < size * size; k++) pixel(k, image.data, k * 4);
  inner.putImageData(image, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(small, 0, 0, across, across);
}

const put = (out: Uint8ClampedArray, at: number, color: readonly number[], alpha: number) => {
  out[at] = color[0];
  out[at + 1] = color[1];
  out[at + 2] = color[2];
  out[at + 3] = alpha;
};

function tracePolygon(ctx: CanvasRenderingContext2D, rings: number[][], px: number) {
  for (const ring of rings) {
    ring.forEach((_, k) => {
      if (k % 2) return;
      if (k) ctx.lineTo(ring[k] * px, ring[k + 1] * px);
      else ctx.moveTo(ring[k] * px, ring[k + 1] * px);
    });
    ctx.closePath();
  }
}

function traceLine(ctx: CanvasRenderingContext2D, line: number[], px: number) {
  ctx.moveTo(line[0] * px, line[1] * px);
  for (let k = 2; k < line.length; k += 2) ctx.lineTo(line[k] * px, line[k + 1] * px);
}

/** Contour lines straight from the ground grid. */
function contours(ctx: CanvasRenderingContext2D, ground: Float32Array, step: number, px: number) {
  const at = (n: number) => ((n + 0.5) / GRID) * px;
  ctx.beginPath();
  for (let j = 0; j < GRID - 1; j++) {
    for (let i = 0; i < GRID - 1; i++) {
      const k = j * GRID + i;
      const corner = [ground[k], ground[k + 1], ground[k + GRID + 1], ground[k + GRID]];
      const low = Math.min(...corner);
      const high = Math.max(...corner);
      for (let level = Math.ceil(low / step) * step; level < high; level += step) {
        const cuts: [number, number][] = [];
        const edges = [
          [0, 1, 0, 0, 1, 0],
          [1, 2, 1, 0, 1, 1],
          [2, 3, 1, 1, 0, 1],
          [3, 0, 0, 1, 0, 0],
        ];
        for (const [a, b, ax, ay, bx, by] of edges) {
          if (corner[a] > level === corner[b] > level) continue;
          const t = (level - corner[a]) / (corner[b] - corner[a]);
          cuts.push([at(i + ax + (bx - ax) * t), at(j + ay + (by - ay) * t)]);
        }
        for (let c = 0; c + 1 < cuts.length; c += 2) {
          ctx.moveTo(...cuts[c]);
          ctx.lineTo(...cuts[c + 1]);
        }
      }
    }
  }
  ctx.stroke();
}

/** The picture on one layer's disc; transparent where the layer has nothing. */
export function paintLayer(
  id: LayerId,
  data: CityData,
  found: Findings,
  settings: CitySettings,
  px: number,
): HTMLCanvasElement {
  const canvas = Object.assign(document.createElement("canvas"), { width: px, height: px });
  const ctx = canvas.getContext("2d")!;
  const metre = px / data.bounds.sizeMeters;
  ctx.beginPath();
  tracePolygon(ctx, ringsOf(data.shape), px);
  ctx.clip("evenodd");
  ctx.lineJoin = ctx.lineCap = "round";

  const drawWater = () => {
    ctx.fillStyle = ctx.strokeStyle = COLORS.water;
    ctx.beginPath();
    for (const rings of data.waters) tracePolygon(ctx, rings, px);
    ctx.fill("evenodd");
    ctx.lineWidth = Math.max(2, 5 * metre);
    ctx.beginPath();
    for (const line of data.streams) traceLine(ctx, line, px);
    ctx.stroke();
  };

  if (id === "terrain") {
    const { ground } = data;
    const cell = data.bounds.sizeMeters / GRID;
    const land = rgb(COLORS.land);
    layGrid(ctx, GRID, px, (k, out, at) => {
      const i = k % GRID;
      const east = ground[Math.min(GRID - 1, i + 1) - i + k] - ground[Math.max(0, i - 1) - i + k];
      const south = ground[Math.min(GRID * GRID - 1, k + GRID)] - ground[Math.max(0, k - GRID)];
      // Light from the north-west, stronger where the ground is nearly flat.
      const tilt = ((east + south) / (2 * cell)) * 5;
      const light = 1 + Math.max(-0.22, Math.min(0.08, tilt));
      put(
        out,
        at,
        land.map((c) => c * light),
        255,
      );
    });
    ctx.strokeStyle = COLORS.contour;
    ctx.lineWidth = px / 900;
    contours(ctx, ground, contourStep(ground, data.shape), px);
    drawWater();
  } else if (id === "rain") {
    drawWater();
    const depth = found.rain?.depth;
    if (depth) {
      layGrid(ctx, GRID, px, (k, out, at) => {
        const water = depth[k];
        if (water < RAIN_LEAST_M / 2) return;
        const alpha = Math.min(1, (water - RAIN_LEAST_M / 2) / RAIN_LEAST_M) * 235;
        put(out, at, along(COLORS.rain, water / RAIN_FULL_M), alpha);
      });
    }
  } else if (id === "space") {
    if (settings.space === "shade" && found.shade) {
      const { mask } = found.shade;
      const [dark, bright] = [rgb(COLORS.shade), rgb(COLORS.sun)];
      layGrid(ctx, data.fine, px, (k, out, at) => put(out, at, mask[k] ? dark : bright, 255));
    } else if (settings.space !== "shade" && found.open) {
      const { view, sky } = found.open;
      const top = viewTop(data);
      layGrid(ctx, GRID, px, (k, out, at) => {
        const value = settings.space === "sky" ? sky[k] : view[k] / top;
        if (value < 0) return;
        put(out, at, along(settings.space === "sky" ? COLORS.sky : COLORS.view, value), 255);
      });
    }
  } else if (id === "streets") {
    const { routes, walk, shade } = found;
    const order = data.streets.map((_, k) => k);
    const mode = settings.streets;
    if (mode === "routes" && routes) order.sort((a, b) => routes[a] - routes[b]);
    if (mode === "walk" && walk) order.sort((a, b) => walk.minutes[b] - walk.minutes[a]);
    for (const k of order) {
      const { kind, line } = data.streets[k];
      let color = COLORS.street[kind];
      let wide = STREET_M[kind];
      if (mode === "routes") {
        color = COLORS.routes[routes?.[k] ?? 0];
        wide = [2.5, 4, 6, 9, 13][routes?.[k] ?? 0];
      } else if (mode === "walk") {
        const minutes = walk?.minutes[k] ?? Infinity;
        color = COLORS.walk[minutes <= 5 ? 0 : minutes <= 10 ? 1 : minutes <= 15 ? 2 : 3];
        wide = Math.max(4, wide);
      } else if (mode === "shade") {
        color = css(along([COLORS.sun, "#b9995f", COLORS.shade], shade?.streets[k] ?? 0));
        wide = Math.max(4, wide);
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(px / 700, wide * metre);
      ctx.beginPath();
      traceLine(ctx, line, px);
      ctx.stroke();
    }
    if (mode === "walk") {
      const [u, v] = walkStart(data.shape, settings.walk);
      ctx.fillStyle = COLORS.accent;
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = px / 200;
      ctx.beginPath();
      ctx.arc(u * px, v * px, px / 65, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else if (id === "green") {
    ctx.fillStyle = COLORS.park;
    for (const rings of data.greens) {
      ctx.beginPath();
      tracePolygon(ctx, rings, px);
      ctx.fill("evenodd");
    }
    const { canopy } = data;
    if (canopy) {
      layGrid(ctx, data.fine, px, (k, out, at) => {
        if (canopy[k] >= 3) put(out, at, along(COLORS.tree, canopy[k] / TREE_FULL_M), 255);
      });
    }
  } else if (id === "places") {
    const size = Math.max(px / 260, 5 * metre);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = size / 4;
    for (const { u, v, kind } of data.places) {
      if (!settings.kinds.includes(kind)) continue;
      ctx.fillStyle = COLORS.place[kind];
      ctx.beginPath();
      ctx.arc(u * px, v * px, size, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
  return canvas;
}

/** Views longer than half the circle all count as open. */
export const viewTop = (data: CityData) => Math.round(data.bounds.sizeMeters / 2 / 50) * 50;

/** Where the walk starts: the spot chosen, or near the middle when that lies outside. */
export function walkStart(shape: Shape, [u, v]: [number, number]): [number, number] {
  if (isInside(shape, u, v)) return [u, v];
  const mask = maskOf(shape, 64);
  let best: [number, number] = [0.5, 0.5];
  let least = Infinity;
  for (let k = 0; k < mask.length; k++) {
    if (!mask[k]) continue;
    const [x, y] = [((k % 64) + 0.5) / 64, (Math.floor(k / 64) + 0.5) / 64];
    const far = Math.hypot(x - 0.5, y - 0.5);
    if (far < least) [least, best] = [far, [x, y]];
  }
  return best;
}

/** One colour for each building. */
export function buildingColors(
  data: CityData,
  found: Findings,
  settings: CitySettings,
): (readonly number[])[] {
  const mode = settings.buildings;
  const top = heightTop(data);
  return data.buildings.map(({ height }, k) => {
    if (mode === "rain" && found.rain) return rgb(COLORS.wet[found.rain.buildings[k]]);
    if (mode === "height") return along(COLORS.height, height / top);
    return rgb(COLORS.building);
  });
}
