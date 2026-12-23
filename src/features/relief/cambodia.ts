/**
 * Cambodia's own data for the relief map: figures for its provinces and
 * districts, mountains, heritage sites and canals. Built from the Public Data
 * Bot (imeta.cam) by scripts/generate-cambodia-data.mjs.
 */
import type { Metric, MetricInfo, Region, RegionData } from "./figures";
import { decodeRing, loadPlaces, loadShapes, type ReliefPlace } from "./places";

const PROVINCE_METRICS: readonly Metric[] = [
  "pop",
  "dens",
  "growth",
  "rain",
  "temp",
  "schools",
  "rice",
];
/** Districts have no population figures of their own. */
const DISTRICT_METRICS: readonly Metric[] = ["rain", "temp", "schools", "rice"];

const METRIC_INFO: Partial<Record<Metric, MetricInfo>> = {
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
export type CambodiaData = Pick<RegionData, "regions" | "metrics" | "info" | "peaks" | "sites">;

export const isCambodian = (id: string) => /^KH(-\d+)?$/.test(id);
export const isProvince = (id: string) => /^KH-\d{1,2}$/.test(id);

export const once = <T>(url: string) => {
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
      .map((place): Region => {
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
    metrics: country ? PROVINCE_METRICS : DISTRICT_METRICS,
    info: METRIC_INFO,
    peaks: file.peaks,
    sites: file.sites,
  };
}

export async function loadCanals(): Promise<{ level: number; line: [number, number][] }[]> {
  return (await loadCanalFile()).map(([level, line]) => ({ level, line: decodeRing(line, 4) }));
}
