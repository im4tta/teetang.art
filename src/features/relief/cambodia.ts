/**
 * Cambodia's own data for the relief map: figures for its provinces and
 * districts, mountains, heritage sites and canals. Built from the Public Data
 * Bot (imeta.cam) by scripts/generate-cambodia-data.mjs.
 */
import { latToY, lonToX, type PlateBounds } from "../plate/geo";
import type { HeightGrid } from "../plate/elevationCore";
import { decodeRing, loadPlaces, loadShapes, type ReliefPlace, type Rings } from "./places";
import { outlineCoverage } from "./reliefPaint";
import type { CaptionLang } from "./reliefSettings";

export const METRICS = ["pop", "dens", "growth", "rain", "temp", "schools", "rice"] as const;
export type Metric = (typeof METRICS)[number];
/** Districts have no population figures of their own. */
const DISTRICT_METRICS: readonly Metric[] = ["rain", "temp", "schools", "rice"];

interface MetricInfo {
  en: string;
  km: string;
  unit: [en: string, km: string];
  source: string;
  /** Heights start at nothing; otherwise at the lowest value, where nothing has no meaning. */
  zero: boolean;
  digits?: number;
}
export const METRIC_INFO: Record<Metric, MetricInfo> = {
  pop: {
    en: "Population, 2026",
    km: "ចំនួនប្រជាជន ឆ្នាំ ២០២៦",
    unit: ["", ""],
    source: "National Institute of Statistics",
    zero: true,
  },
  dens: {
    en: "People per km², 2026",
    km: "ប្រជាជនក្នុង ១ គ.ម.² ឆ្នាំ ២០២៦",
    unit: ["", ""],
    source: "National Institute of Statistics",
    zero: true,
  },
  growth: {
    en: "Population growth a year, 2019–2024",
    km: "កំណើនប្រជាជនប្រចាំឆ្នាំ ២០១៩–២០២៤",
    unit: ["%", "%"],
    source: "data.mef.gov.kh",
    zero: false,
    digits: 1,
  },
  rain: {
    en: "Rain in an average year",
    km: "ទឹកភ្លៀងមធ្យមប្រចាំឆ្នាំ",
    unit: [" mm", " មម"],
    source: "NASA POWER",
    zero: true,
  },
  temp: {
    en: "Average temperature",
    km: "សីតុណ្ហភាពមធ្យម",
    unit: ["°C", "°C"],
    source: "NASA POWER",
    zero: false,
    digits: 1,
  },
  schools: {
    en: "Schools, 2025–2026",
    km: "សាលារៀន ឆ្នាំ ២០២៥–២០២៦",
    unit: ["", ""],
    source: "EMIS (schoolkh)",
    zero: true,
  },
  rice: {
    en: "Dry-season rice 2026, satellite estimate",
    km: "ស្រូវប្រាំង ២០២៦ ប៉ាន់ស្មានពីផ្កាយរណប",
    unit: [" ha", " ហ.ត"],
    source: "NASA MODIS, Open-SEA-Rice-10 © Ginting et al. (CC BY 4.0), adapted",
    zero: true,
  },
};

interface DataFile {
  values: Record<string, { at: [number, number] } & Partial<Record<Metric, number | null>>>;
  peaks: [lon: number, lat: number, name: string, metres: number][];
  sites: [lon: number, lat: number, en: string, km: string, worldHeritage: 0 | 1][];
}
export interface Region {
  id: string;
  name: string;
  nameKm: string;
  rings: Rings;
  at: [number, number];
  values: Partial<Record<Metric, number | null>>;
}
export interface CambodiaData {
  /** Provinces for the country, districts for a province, none for a district. */
  regions: Region[];
  metrics: readonly Metric[];
  peaks: DataFile["peaks"];
  sites: DataFile["sites"];
}

export const isCambodian = (id: string) => /^KH(-\d+)?$/.test(id);
export const hasFigures = (id: string) => /^KH(-\d{1,2})?$/.test(id);

const once = <T>(url: string) => {
  let kept: Promise<T> | null = null;
  return () => {
    kept ??= fetch(url)
      .then((response) => {
        if (!response.ok) throw new Error(`${url}: ${response.status}`);
        return response.json() as Promise<T>;
      })
      .catch((error) => {
        kept = null;
        throw error;
      });
    return kept;
  };
};
const loadFile = once<DataFile>("/borders/KH-data.json");
const loadCanalFile = once<[level: number, line: string][]>("/borders/KH-canals.json");

export async function loadCambodia(placeId: string): Promise<CambodiaData> {
  const [file, places] = await Promise.all([loadFile(), loadPlaces()]);
  const country = placeId === "KH";
  const inside = (place: ReliefPlace) =>
    country
      ? /^KH-\d{1,2}$/.test(place.id) && !place.parent
      : place.parent !== undefined && place.parent === placeId;
  const chosen = places.filter(inside);
  const shapes = chosen.length ? await loadShapes(country ? "KH" : "KH-districts") : {};
  return {
    regions: chosen
      .filter((place) => shapes[place.id] && file.values[place.id])
      .map((place) => {
        const { at, ...values } = file.values[place.id];
        const { p, r } = shapes[place.id];
        return {
          id: place.id,
          name: place.name,
          nameKm: place.nameKm ?? place.name,
          rings: r.map((ring) => decodeRing(ring, p)),
          at,
          values,
        };
      }),
    metrics: country ? METRICS : DISTRICT_METRICS,
    peaks: file.peaks,
    sites: file.sites,
  };
}

export async function loadCanals(): Promise<{ level: number; line: [number, number][] }[]> {
  return (await loadCanalFile()).map(([level, line]) => ({ level, line: decodeRing(line, 4) }));
}

/** The metric asked for, or the first one these regions have. */
export const metricFor = (data: CambodiaData, wanted: Metric): Metric =>
  data.metrics.includes(wanted) ? wanted : data.metrics[0];

export function formatValue(metric: Metric, value: number | null | undefined, lang: CaptionLang) {
  if (value === null || value === undefined) return "–";
  const { digits = 0, unit } = METRIC_INFO[metric];
  // Totals are projections and estimates: three figures are all they can carry.
  const shown = digits || value < 1000 ? value : Number(value.toPrecision(3));
  const text = shown.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return `${text}${unit[lang === "km" ? 1 : 0]}`;
}

/** Each region's height, 0..1 of the relief. */
function risesOf(regions: Region[], metric: Metric): number[] {
  const known = regions.map((region) => region.values[metric]).filter((v) => typeof v === "number");
  const top = Math.max(...known);
  const low = METRIC_INFO[metric].zero ? 0 : Math.min(...known);
  return regions.map((region) => {
    const value = region.values[metric];
    return typeof value === "number" && top > low ? (value - low) / (top - low) : 0;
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
/** Gaps between outlines up to this share of the map are drawing differences. */
const SLIVER = 0.0125;

/**
 * Which region each grid point is in. Slivers between outlines take their
 * neighbour's; wider gaps, such as the Tonle Sap, belong to none (-1).
 */
export function regionGrid(regions: Region[], bounds: PlateBounds, size: number): Int16Array {
  const ids = new Int16Array(size * size).fill(-1);
  const best = new Float32Array(size * size).fill(0.02);
  regions.forEach((region, id) => {
    outlineCoverage(region.rings, bounds, size).forEach((cover, k) => {
      if (cover <= best[k]) return;
      best[k] = cover;
      ids[k] = id;
    });
  });
  // Spread outwards one ring of cells at a time.
  let reach = Math.round(size * SLIVER);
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

/** Ground raised by a figure in place of the terrain. */
export function raisedGround(
  ids: Int16Array,
  regions: Region[],
  metric: Metric,
  size: number,
): HeightGrid {
  const rises = risesOf(regions, metric);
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
    ctx.lineWidth = size * SLIVER * 2;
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
  kind: "peak" | "site" | "value";
  title: string;
  detail: string;
  /** Plate units: x east, z south. */
  x: number;
  z: number;
}

/** Peaks to choose from: the highest first, of which the scene keeps what fits. */
const PEAKS_OFFERED = 60;

/** Labels for what is on the map, most important first; the scene leaves out what would overlap. */
export function pinsFor(
  data: CambodiaData,
  bounds: PlateBounds,
  onLand: (x: number, z: number) => boolean,
  show: { values: Metric | null; peaks: boolean; sites: boolean },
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
      ? [...data.regions]
          .sort((a, b) => (b.values[metric] ?? -1e9) - (a.values[metric] ?? -1e9))
          .map((region) =>
            put(region.at, {
              kind: "value",
              title: km ? region.nameKm : region.name,
              detail: formatValue(metric, region.values[metric], lang),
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
  ];
  let peaks = 0;
  return all.filter((pin) => {
    if (Math.abs(pin.x) > 0.5 || Math.abs(pin.z) > 0.5 || !onLand(pin.x, pin.z)) return false;
    return pin.kind !== "peak" || ++peaks <= PEAKS_OFFERED;
  });
}
