/** Draws the outline onto the terrain's grid, and paints the model's surface. */
import { latToY, lonToX, type PlateBounds } from "../plate/geo";
import type { HeightGrid } from "../plate/elevationCore";
import type { Rings } from "./places";
import { CITY, HIGH, LAND, SEA, type ReliefMesh, type RegionFields } from "./reliefModel";

export const RELIEF_LOOKS = ["satellite", "green", "desert", "custom", "data", "filament"] as const;
export type ReliefLook = (typeof RELIEF_LOOKS)[number];

/** Filaments of the multi-colour file: base, land, city and water, to fit a four-slot printer. */
export const DEFAULT_COLORS = "6f5138-5f8f45-c9c3b8-2674a8";
export const isColors = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{6}(-[0-9a-f]{6}){3}$/i.test(value);

/** Low, middle and high ground of the "My colours" look. */
export const DEFAULT_RAMP = "8fae5d-c9a66b-f2eee4";
export const isRamp = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{6}(-[0-9a-f]{6}){2}$/i.test(value);

/**
 * Colour of each part. Mountains share the base's filament; the nameplate takes
 * the cities' and its letters the base's unless they have their own.
 */
export function filamentsOf(colors: string, plate = "", letters = "") {
  const [base, land, city, water] = colors.split("-").map((hex) => `#${hex}`);
  return {
    base,
    land,
    high: base,
    city,
    water,
    label: plate ? `#${plate}` : city,
    letters: letters ? `#${letters}` : base,
  };
}
export type Filaments = ReturnType<typeof filamentsOf>;

const canvasOf = (size: number) =>
  Object.assign(document.createElement("canvas"), { width: size, height: size });

/** How much of each grid point's surroundings lies inside the outline, 0..1. */
export function outlineCoverage(
  parts: Rings[],
  bounds: PlateBounds,
  size: number,
  /** A groove cut along every outline, as a share of the square. */
  groove = 0,
): Float32Array {
  const canvas = canvasOf(size);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const scale = (size - 1) / (bounds.x1 - bounds.x0);
  const trace = (rings: Rings) => {
    ctx.beginPath();
    for (const ring of rings) {
      ring.forEach(([lon, lat], k) => {
        // Grid points sit at pixel centres.
        const x = (lonToX(lon) - bounds.x0) * scale + 0.5;
        const y = (latToY(lat) - bounds.y0) * scale + 0.5;
        if (k) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      });
      ctx.closePath();
    }
  };
  // Halves of a border pixel add up to a whole one.
  ctx.globalCompositeOperation = "lighter";
  for (const rings of parts) {
    trace(rings);
    ctx.fill("evenodd");
  }
  if (groove > 0) {
    ctx.globalCompositeOperation = "destination-out";
    ctx.lineJoin = "round";
    ctx.lineWidth = groove * size;
    for (const rings of parts) {
      trace(rings);
      ctx.stroke();
    }
  }
  const { data } = ctx.getImageData(0, 0, size, size);
  return new Float32Array(size * size).map((_, k) => data[k * 4 + 3] / 255);
}

type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16)) as Rgb;
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

type Ramp = [number, Rgb][];
const RAMPS: Record<"green" | "desert", { low: Ramp; steep: Rgb }> = {
  green: {
    low: [
      [0, rgb("#93a052")],
      [0.12, rgb("#7b9445")],
      [0.35, rgb("#54783a")],
      [0.6, rgb("#5f7044")],
      [0.8, rgb("#84785c")],
      [1, rgb("#a89c86")],
    ],
    steep: rgb("#40682f"),
  },
  desert: {
    low: [
      [0, rgb("#e2c795")],
      [0.2, rgb("#d6b27a")],
      [0.5, rgb("#bd8d5a")],
      [0.8, rgb("#96694a")],
      [1, rgb("#c2a68a")],
    ],
    steep: rgb("#8a5c3c"),
  },
};
/** Low to high ground of the painted looks, for their legends. */
export const RAMP_COLORS = {
  green: RAMPS.green.low.map(([, color]) => `rgb(${color.join(" ")})`),
  desert: RAMPS.desert.low.map(([, color]) => `rgb(${color.join(" ")})`),
};
/** What water, roads and cities look like unless they have a colour of their own. */
export const SURFACE_COLORS = {
  sea: "#15567f",
  water: "#2f7f9d",
  road: "#e9e4d8",
  city: "#b6afa2",
};
const SHALLOW = rgb("#3f9db0");
const DEEP = rgb(SURFACE_COLORS.sea);
const FRESH = rgb(SURFACE_COLORS.water);
const SNOW = rgb("#f4f6f6");

function ramp(stops: Ramp, t: number): Rgb {
  let k = 1;
  while (k < stops.length - 1 && t > stops[k][0]) k++;
  const [from, a] = stops[k - 1];
  const [to, b] = stops[k];
  return mix(a, b, clamp01((t - from) / (to - from)));
}

/** Smooth repeating noise, 0..1. */
const noiseTable = (() => {
  const table = new Float32Array(64 * 64);
  let seed = 7;
  for (let k = 0; k < table.length; k++) {
    seed = (seed * 16807) % 2147483647;
    table[k] = seed / 2147483647;
  }
  return table;
})();
function noise(x: number, y: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const at = (i: number, j: number) => noiseTable[((j & 63) << 6) | (i & 63)];
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  return (
    (at(x0, y0) * (1 - sx) + at(x0 + 1, y0) * sx) * (1 - sy) +
    (at(x0, y0 + 1) * (1 - sx) + at(x0 + 1, y0 + 1) * sx) * sy
  );
}

const pixels = (canvas: HTMLCanvasElement | null | undefined, size: number) => {
  if (!canvas) return null;
  const small = canvasOf(size);
  const ctx = small.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(canvas, 0, 0, size, size);
  return ctx.getImageData(0, 0, size, size).data;
};

export interface PaintInput {
  look: ReliefLook;
  mesh: ReliefMesh;
  fields: RegionFields;
  heights: HeightGrid;
  bounds: PlateBounds;
  /** Colours of the "Print colours" look. */
  filaments: Filaments;
  /** The "My colours" look, and colours that replace a look's own (hex without "#", or empty). */
  ramp: string;
  colors: { water: string; sea: string; road: string; city: string };
  snow: boolean;
  /** Map imagery and masks over the same square, when they have loaded. */
  satellite?: HTMLCanvasElement | null;
  water?: HTMLCanvasElement | null;
  urban?: HTMLCanvasElement | null;
  roads?: HTMLCanvasElement | null;
}

export function paintSurface(input: PaintInput, size: number): HTMLCanvasElement {
  const { mesh, fields, heights, look } = input;
  const canvas = canvasOf(size);
  const ctx = canvas.getContext("2d")!;

  if (look === "filament") {
    const across = fields.size - 1;
    const small = canvasOf(across);
    const image = small.getContext("2d")!.createImageData(across, across);
    const colors: Record<number, Rgb> = {
      [LAND]: rgb(input.filaments.land),
      [HIGH]: rgb(input.filaments.high),
      [CITY]: rgb(input.filaments.city),
      [SEA]: rgb(input.filaments.water),
      0: rgb(input.filaments.base),
    };
    mesh.cells.forEach((kind, k) => image.data.set([...colors[kind], 255], k * 4));
    small.getContext("2d")!.putImageData(image, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(small, 0, 0, size, size);
    return canvas;
  }

  const satellite = look === "satellite" ? pixels(input.satellite, size) : null;
  const water = pixels(input.water, size);
  const urban = pixels(input.urban, size);
  const roads = pixels(input.roads, size);
  const own = input.ramp.split("-").map((hex) => rgb(`#${hex}`));
  const style: { low: Ramp; steep: Rgb } =
    look === "custom"
      ? {
          low: [
            [0, own[0]],
            [0.5, own[1]],
            [1, own[2]],
          ],
          steep: mix(own[1], [0, 0, 0], 0.35),
        }
      : RAMPS[look === "desert" ? "desert" : "green"];
  const chosen = (hex: string, fallback: Rgb) => (hex ? rgb(`#${hex}`) : fallback);
  const { colors } = input;
  const fresh = chosen(colors.water, FRESH);
  const roadway = chosen(colors.road, rgb(SURFACE_COLORS.road));
  const city = colors.city ? rgb(`#${colors.city}`) : null;
  const deep = chosen(colors.sea, DEEP);
  const shallow = colors.sea ? mix(deep, [255, 255, 255], 0.3) : SHALLOW;
  const range = Math.max(1, mesh.max - mesh.min);
  const metresPerPixel = input.bounds.sizeMeters / size;
  // Permanent snow: about 5,000 m in the tropics, down to the ground near the poles.
  const middle = (Math.abs(input.bounds.north + input.bounds.south) / 2) * (Math.PI / 180);
  const snowLine = Math.max(300, 5200 * Math.cos(middle * 1.25));
  const image = ctx.createImageData(size, size);
  const { data } = image;

  const gridStep = (heights.size - 1) / (size - 1);
  const fieldStep = (fields.size - 1) / (size - 1);
  const bilinear = (grid: Float32Array, width: number, fx: number, fy: number) => {
    const x = Math.min(width - 2, Math.floor(fx));
    const y = Math.min(width - 2, Math.floor(fy));
    const tx = fx - x;
    const ty = fy - y;
    const k = y * width + x;
    return (
      (grid[k] * (1 - tx) + grid[k + 1] * tx) * (1 - ty) +
      (grid[k + width] * (1 - tx) + grid[k + width + 1] * tx) * ty
    );
  };

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const k = (py * size + px) * 4;
      const fx = px * fieldStep;
      const fy = py * fieldStep;
      if (bilinear(fields.region, fields.size, fx, fy) < -0.499) continue;
      const land = bilinear(fields.land, fields.size, fx, fy);
      const grain = noise(px / 5, py / 5) * 0.6 + noise(px / 1.7, py / 1.7) * 0.4;
      let color: Rgb;
      if (land <= 0) {
        const far = bilinear(fields.offshore, fields.size, fx, fy);
        const wide = noise(px / 60, py / 60);
        color = mix(shallow, deep, clamp01(0.25 + (far - 0.5) / 4) * 0.85 + wide * 0.15);
      } else {
        const gx = px * gridStep;
        const gy = py * gridStep;
        const h = bilinear(heights.heights, heights.size, gx, gy);
        // Where a piece of imagery is missing, the painted ground stands in.
        if (satellite && satellite[k + 3] > 250) {
          // Satellite mosaics are dark and flat for a model: lift and saturate them.
          const base: Rgb = [satellite[k], satellite[k + 1], satellite[k + 2]];
          const grey = base[0] * 0.3 + base[1] * 0.59 + base[2] * 0.11;
          color = base.map(
            (value) => 255 * clamp01(((grey + (value - grey) * 1.35) / 255) * 1.35 + 0.03),
          ) as Rgb;
        } else {
          const right = bilinear(
            heights.heights,
            heights.size,
            Math.min(heights.size - 1, gx + gridStep),
            gy,
          );
          const below = bilinear(
            heights.heights,
            heights.size,
            gx,
            Math.min(heights.size - 1, gy + gridStep),
          );
          // Steepness as it looks on the stretched model.
          const slope = (Math.hypot(right - h, below - h) / metresPerPixel) * mesh.exaggeration;
          const t = clamp01((h - mesh.min) / range + (grain - 0.5) * 0.08);
          color = mix(
            ramp(style.low, t),
            style.steep,
            clamp01(slope * 0.9 - 0.12) * (1 - t * 0.6) * 0.85,
          );
          const shade = 0.86 + grain * 0.28;
          color = [color[0] * shade, color[1] * shade, color[2] * shade];
          if (input.snow) {
            color = mix(color, SNOW, clamp01((h - snowLine) / 400 + (grain - 0.5) * 0.8));
          }
        }
        if (urban && urban[k] > 20 && (!satellite || city)) {
          // Rooftops: small light and grey blocks.
          const block = noiseTable[(((py >> 1) & 63) << 6) | ((px >> 1) & 63)];
          const roof = city
            ? mix(city, [255, 255, 255], block * 0.25)
            : mix(rgb("#8f887c"), rgb("#ddd6c8"), block);
          color = mix(color, roof, (urban[k] / 255) * 0.85);
        }
        if (roads && roads[k] > 8) color = mix(color, roadway, (roads[k] / 255) * 0.75);
        if (water && water[k] > 8) color = mix(color, fresh, water[k] / 255);
      }
      data[k] = color[0];
      data[k + 1] = color[1];
      data[k + 2] = color[2];
      data[k + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}
