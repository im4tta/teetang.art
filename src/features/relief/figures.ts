/**
 * Figures on the relief map: areas that rise and take a colour by a number,
 * and the names that stand on the model. Cambodia's provinces (cambodia.ts)
 * and the world's countries (world.ts) both come out as RegionData.
 */
import { latToY, lonToX, type PlateBounds } from "../plate/geo";
import type { HeightGrid } from "../plate/elevationCore";
import type { Rings } from "./places";
import type { CaptionLang } from "./reliefSettings";

/** Every figure there is; each set of regions has some of them. */
export const METRICS = [
  "pop",
  "dens",
  "growth",
  "income",
  "gdp",
  "life",
  "births",
  "urban",
  "net",
  "power",
  "jobless",
  "area",
  "forest",
  "rain",
  "co2",
  "temp",
  "schools",
  "rice",
] as const;
export type Metric = (typeof METRICS)[number];

export interface MetricInfo {
  en: string;
  km: string;
  unit: [en: string, km: string];
  source: string;
  /** Heights start at nothing; otherwise at the lowest value, where nothing has no meaning. */
  zero: boolean;
  digits?: number;
  /** Written before the number. */
  sign?: string;
  /** Millions and billions in words. */
  big?: boolean;
}
export type Values = Partial<Record<Metric, number | null>>;
export interface Region {
  id: string;
  name: string;
  nameKm: string;
  rings: Rings;
  at: [number, number];
  values: Values;
}
type At = [lon: number, lat: number];
export interface RegionData {
  /** Areas with figures; none where only names are known. */
  regions: Region[];
  metrics: readonly Metric[];
  info: Partial<Record<Metric, MetricInfo>>;
  /** Gaps between outlines up to this share of the map are drawing differences. */
  sliver: number;
  peaks: [...At, name: string, metres: number][];
  sites: [...At, en: string, km: string, worldHeritage: 0 | 1][];
  towns: [...At, name: string][];
  /** Places shown apart from each other, each with its name and size beneath. */
  pieces: { at: At; name: string; nameKm: string; detail: [en: string, km: string] }[];
}

/** The metric asked for, or the first one these regions have. */
export const metricFor = (data: RegionData, wanted: Metric): Metric =>
  data.metrics.includes(wanted) ? wanted : data.metrics[0];

const LARGE: Record<CaptionLang, [number, string][]> = {
  en: [
    [1e12, " trillion"],
    [1e9, " billion"],
    [1e6, " million"],
  ],
  km: [
    [1e9, " ពាន់លាន"],
    [1e6, " លាន"],
  ],
};

export function formatValue(
  info: MetricInfo | undefined,
  value: number | null | undefined,
  lang: CaptionLang,
) {
  if (!info || value === null || value === undefined) return "–";
  const { digits = 0, unit, sign = "", big } = info;
  const large = big ? LARGE[lang].find(([size]) => value >= size) : undefined;
  if (large) {
    return `${sign}${Number((value / large[0]).toPrecision(3)).toLocaleString("en-US")}${large[1]}`;
  }
  // Totals are projections and estimates: three figures are all they can carry.
  const shown = digits || value < 1000 ? value : Number(value.toPrecision(3));
  const text = shown.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return `${sign}${text}${unit[lang === "km" ? 1 : 0]}`;
}

/** Each region's height, 0..1 of the relief. */
function risesOf(regions: Region[], metric: Metric, zero: boolean, seen: boolean[]): number[] {
  // A figure from a place too small to see, such as Monaco, would flatten all the others.
  const visible = regions.filter((_, k) => seen[k]);
  const known = (visible.length ? visible : regions)
    .map((region) => region.values[metric])
    .filter((v) => typeof v === "number");
  const top = Math.max(...known);
  const low = zero ? 0 : Math.min(...known);
  return regions.map((region) => {
    const value = region.values[metric];
    return typeof value === "number" && top > low
      ? Math.min(1, Math.max(0, (value - low) / (top - low)))
      : 0;
  });
}

/** Colour by place in the ranking, so one very high region does not leave the rest alike. */
export function ranksOf(regions: Region[], metric: Metric): (number | null)[] {
  const known = regions
    .map((region) => region.values[metric])
    .filter((v) => typeof v === "number")
    .sort((a, b) => a - b);
  return regions.map((region) => {
    const value = region.values[metric];
    if (typeof value !== "number") return null;
    return known.length > 1 ? known.indexOf(value) / (known.length - 1) : 1;
  });
}

/** Top of the raised regions, in the metres the relief model works in. */
export const RAISED_METRES = 1000;

/**
 * Which region each grid point is in. Slivers between outlines take their
 * neighbour's; wider gaps, such as the Tonle Sap, belong to none (-1).
 */
export function regionGrid(
  regions: Region[],
  bounds: PlateBounds,
  size: number,
  sliver: number,
): Int16Array {
  const ids = new Int16Array(size * size).fill(-1);
  const best = new Uint8Array(size * size).fill(5);
  const canvas = Object.assign(document.createElement("canvas"), { width: size, height: size });
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const scale = (size - 1) / (bounds.x1 - bounds.x0);
  regions.forEach((region, id) => {
    const box = [size, size, 0, 0];
    ctx.beginPath();
    for (const ring of region.rings) {
      ring.forEach(([lon, lat], k) => {
        const x = (lonToX(lon) - bounds.x0) * scale + 0.5;
        const y = (latToY(lat) - bounds.y0) * scale + 0.5;
        if (k) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
        box[0] = Math.min(box[0], x);
        box[1] = Math.min(box[1], y);
        box[2] = Math.max(box[2], x);
        box[3] = Math.max(box[3], y);
      });
      ctx.closePath();
    }
    // Only the region's own corner of the map: the world has over 200 of them.
    const left = Math.max(0, Math.floor(box[0]) - 1);
    const top = Math.max(0, Math.floor(box[1]) - 1);
    const wide = Math.min(size, Math.ceil(box[2]) + 1) - left;
    const high = Math.min(size, Math.ceil(box[3]) + 1) - top;
    if (wide <= 0 || high <= 0) return;
    ctx.clearRect(left, top, wide, high);
    ctx.fill("evenodd");
    const { data } = ctx.getImageData(left, top, wide, high);
    for (let n = 0; n < wide * high; n++) {
      const cover = data[n * 4 + 3];
      const k = (top + Math.floor(n / wide)) * size + left + (n % wide);
      if (cover <= best[k]) continue;
      best[k] = cover;
      ids[k] = id;
    }
  });
  // Spread outwards one ring of cells at a time.
  let reach = Math.round(size * sliver);
  let edge: number[] = [];
  ids.forEach((id, k) => id >= 0 && edge.push(k));
  while (edge.length && reach-- > 0) {
    const next: number[] = [];
    for (const k of edge) {
      const i = k % size;
      for (const n of [
        i > 0 ? k - 1 : -1,
        i < size - 1 ? k + 1 : -1,
        k - size,
        k + size < ids.length ? k + size : -1,
      ]) {
        if (n < 0 || ids[n] >= 0) continue;
        ids[n] = ids[k];
        next.push(n);
      }
    }
    edge = next;
  }
  return ids;
}

/** The least share of the map a region takes up to be seen on it. */
const SEEN = 0.0003;

/** Ground raised by a figure in place of the terrain. */
export function raisedGround(
  ids: Int16Array,
  regions: Region[],
  metric: Metric,
  zero: boolean,
  size: number,
): HeightGrid {
  const cells = new Uint32Array(regions.length);
  for (const id of ids) if (id >= 0) cells[id]++;
  const rises = risesOf(
    regions,
    metric,
    zero,
    [...cells].map((count) => count > ids.length * SEEN),
  );
  return {
    size,
    heights: Float32Array.from(ids, (id) => (id < 0 ? 0 : rises[id] * RAISED_METRES)),
  } as HeightGrid;
}

/** Ground without a figure. */
export const NO_FIGURE = "#8f959b";

export interface Overlay {
  bounds: PlateBounds;
  /** Areas filled by colour, and lines around them. */
  fills?: { rings: Rings; color: string }[];
  outlines?: { rings: Rings; color: string }[];
  canals?: { level: number; line: [number, number][] }[] | null;
  canalColor: string;
  sliver?: number;
}

/** Draws areas, borders and canals onto the painted map, inside its outline only. */
export function drawOverlay(canvas: HTMLCanvasElement, overlay: Overlay) {
  const ctx = canvas.getContext("2d")!;
  const size = canvas.width;
  const { bounds } = overlay;
  const scale = size / (bounds.x1 - bounds.x0);
  const trace = (line: [number, number][]) =>
    line.forEach(([lon, lat], k) => {
      const x = (lonToX(lon) - bounds.x0) * scale;
      const y = (latToY(lat) - bounds.y0) * scale;
      if (k) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    });
  const path = (rings: Rings) => {
    ctx.beginPath();
    for (const ring of rings) {
      trace(ring);
      ctx.closePath();
    }
  };
  ctx.save();
  ctx.globalCompositeOperation = "source-atop";
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  if (overlay.fills?.length) {
    ctx.fillStyle = NO_FIGURE;
    ctx.fillRect(0, 0, size, size);
  }
  // Wide first, to close the slivers between outlines drawn in different years.
  for (const { rings, color } of overlay.fills ?? []) {
    path(rings);
    ctx.strokeStyle = color;
    ctx.lineWidth = size * (overlay.sliver ?? 0) * 2;
    ctx.stroke();
  }
  for (const { rings, color } of overlay.fills ?? []) {
    path(rings);
    ctx.fillStyle = color;
    ctx.fill("evenodd");
  }
  for (const { rings, color } of overlay.outlines ?? []) {
    path(rings);
    ctx.strokeStyle = color;
    ctx.lineWidth = size / 680;
    ctx.stroke();
  }
  if (overlay.canals) {
    ctx.strokeStyle = overlay.canalColor;
    for (const level of [3, 2, 1]) {
      ctx.beginPath();
      for (const canal of overlay.canals) if (canal.level === level) trace(canal.line);
      ctx.lineWidth = (size / 2048) * [0, 4, 2.6, 1.6][level];
      ctx.stroke();
    }
  }
  ctx.restore();
}

// ── Labels standing on the model ──

export interface Pin {
  kind: "peak" | "site" | "town" | "value";
  title: string;
  detail: string;
  /** Plate units: x east, z south. */
  x: number;
  z: number;
}

/** Peaks and cities to choose from: the first ones, of which the scene keeps what fits. */
const OFFERED = 60;

/** Labels for what is on the map, most important first; the scene leaves out what would overlap. */
export function pinsFor(
  data: RegionData,
  bounds: PlateBounds,
  onLand: (x: number, z: number) => boolean,
  show: { values: Metric | null; peaks: boolean; sites: boolean; towns: boolean; pieces: boolean },
  lang: CaptionLang,
): Pin[] {
  const km = lang === "km";
  const span = bounds.x1 - bounds.x0;
  const put = (at: [number, number], pin: Omit<Pin, "x" | "z">): Pin => ({
    ...pin,
    x: (lonToX(at[0]) - bounds.x0) / span - 0.5,
    z: (latToY(at[1]) - bounds.y0) / span - 0.5,
  });
  const metric = show.values;
  const all = [
    ...(show.sites
      ? data.sites.map(([lon, lat, en, khmer]) =>
          put([lon, lat], { kind: "site", title: km ? khmer : en, detail: "" }),
        )
      : []),
    ...(metric
      ? data.regions
          // Of many, those without a figure only take room from the rest.
          .filter(({ values }) => data.regions.length < 30 || typeof values[metric] === "number")
          .sort((a, b) => (b.values[metric] ?? -1e9) - (a.values[metric] ?? -1e9))
          .map((region) =>
            put(region.at, {
              kind: "value",
              title: km ? region.nameKm : region.name,
              detail: formatValue(data.info[metric], region.values[metric], lang),
            }),
          )
      : []),
    ...(show.pieces && !metric
      ? data.pieces.map((piece) =>
          put(piece.at, {
            kind: "value",
            title: km ? piece.nameKm : piece.name,
            detail: piece.detail[km ? 1 : 0],
          }),
        )
      : []),
    ...(show.peaks
      ? data.peaks.map(([lon, lat, name, metres]) =>
          put([lon, lat], {
            kind: "peak",
            title: name,
            detail: `${metres.toLocaleString("en-US")} ${km ? "ម" : "m"}`,
          }),
        )
      : []),
    ...(show.towns
      ? data.towns.map(([lon, lat, name]) =>
          put([lon, lat], { kind: "town", title: name, detail: "" }),
        )
      : []),
  ];
  const count = { peak: 0, town: 0, site: 0, value: 0 };
  return all.filter((pin) => {
    if (Math.abs(pin.x) > 0.5 || Math.abs(pin.z) > 0.5) return false;
    // Places set apart always keep their name, even where their middle is sea.
    const named = pin.kind === "value" && data.pieces.length > 0;
    if (!named && !onLand(pin.x, pin.z)) return false;
    return pin.kind === "value" || pin.kind === "site" || ++count[pin.kind] <= OFFERED;
  });
}
