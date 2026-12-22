/** Choices on the relief-map page, its captions, its share link and saved draft. */
import { SITE_URL } from "@/services/share/shareSheet";
import { isCountry, isPlaceId, type ReliefPlace } from "./places";
import { DEFAULT_COLORS, RELIEF_LOOKS, isColors, type ReliefLook } from "./reliefPaint";

export type CaptionLang = "en" | "km";
export type ReliefSplit = "map" | "height";

export interface ReliefSettings {
  place: string;
  look: ReliefLook;
  /** How wide a gap of sea is filled between islands, as a share of the map; -1 chooses. */
  sea: number;
  widthMm: number;
  baseMm: number;
  /** Height of the highest point in millimetres; 0 chooses. */
  reliefMm: number;
  cells: number;
  /** Studio: blur passes, and how much of the lowest and highest ground is cut flat. */
  smooth: number;
  trimLow: number;
  trimHigh: number;
  /** Studio: filament per kind of ground, or colours stacked by height. */
  split: ReliefSplit;
  /** Base, land, city and water filaments as hex without "#", joined by "-". */
  colors: string;
  water: boolean;
  cities: boolean;
  roads: boolean;
  flag: boolean;
  nameplate: boolean;
  captionLang: CaptionLang;
  /** Your own words; null keeps the ones written for the place. */
  kicker: string | null;
  title: string | null;
  line: string | null;
}

export const SEA_MAX = 0.4;
export const RELIEF_MAX_MM = 40;
export const RELIEF_CELLS = [
  { cells: 192, id: "draft" },
  { cells: 256, id: "normal" },
  { cells: 384, id: "fine" },
  { cells: 512, id: "ultra" },
] as const;

export const DEFAULT_RELIEF: ReliefSettings = {
  place: "KH",
  look: "satellite",
  sea: -1,
  widthMm: 150,
  baseMm: 10,
  reliefMm: 0,
  cells: 384,
  smooth: 0,
  trimLow: 0,
  trimHigh: 0,
  split: "map",
  colors: DEFAULT_COLORS,
  water: true,
  cities: true,
  roads: true,
  flag: true,
  nameplate: false,
  captionLang: "en",
  kicker: null,
  title: null,
  line: null,
};

export const FEATURED = ["KH", "KH-17", "PH", "CN-BJ", "JP-13", "TH", "VN", "JP"];

const LINK: Record<keyof ReliefSettings, string> = {
  place: "place",
  look: "look",
  sea: "sea",
  widthMm: "w",
  baseMm: "b",
  reliefMm: "h",
  cells: "d",
  smooth: "sm",
  trimLow: "tl",
  trimHigh: "th",
  split: "split",
  colors: "c",
  water: "water",
  cities: "city",
  roads: "road",
  flag: "flag",
  nameplate: "np",
  captionLang: "cl",
  kicker: "k",
  title: "t",
  line: "l",
};

function sanitize(input: Partial<Record<keyof ReliefSettings, unknown>>): ReliefSettings {
  const d = DEFAULT_RELIEF;
  const num = (key: keyof ReliefSettings, min: number, max: number) => {
    const raw = input[key];
    const value = raw === "" || raw == null ? NaN : Number(raw);
    return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : (d[key] as number);
  };
  const flag = (key: keyof ReliefSettings) => {
    const raw = input[key];
    return raw === true || raw === "1"
      ? true
      : raw === false || raw === "0"
        ? false
        : (d[key] as boolean);
  };
  const text = (key: keyof ReliefSettings) =>
    typeof input[key] === "string" ? (input[key] as string).slice(0, 90) : null;
  const cells = Number(input.cells);
  const sea = num("sea", -1, SEA_MAX);
  return {
    place: isPlaceId(input.place) ? input.place : d.place,
    look: RELIEF_LOOKS.includes(input.look as ReliefLook) ? (input.look as ReliefLook) : d.look,
    sea: sea < 0 ? -1 : sea,
    widthMm: num("widthMm", 60, 300),
    baseMm: num("baseMm", 3, 30),
    reliefMm: num("reliefMm", 0, RELIEF_MAX_MM),
    cells: RELIEF_CELLS.some((option) => option.cells === cells) ? cells : d.cells,
    smooth: Math.round(num("smooth", 0, 6)),
    trimLow: num("trimLow", 0, 0.8),
    trimHigh: num("trimHigh", 0, 0.5),
    split: input.split === "height" ? "height" : "map",
    colors: isColors(input.colors) ? input.colors.toLowerCase() : d.colors,
    water: flag("water"),
    cities: flag("cities"),
    roads: flag("roads"),
    flag: flag("flag"),
    nameplate: flag("nameplate"),
    captionLang: input.captionLang === "km" ? "km" : "en",
    kicker: text("kicker"),
    title: text("title"),
    line: text("line"),
  };
}

export function buildReliefLink(settings: ReliefSettings): string {
  const params = new URLSearchParams({ place: settings.place });
  for (const [key, param] of Object.entries(LINK) as [keyof ReliefSettings, string][]) {
    const value = settings[key];
    if (key === "place" || value === DEFAULT_RELIEF[key] || value === null) continue;
    params.set(param, typeof value === "boolean" ? (value ? "1" : "0") : String(value));
  }
  return `${SITE_URL}/relief?${params}`;
}

const DRAFT_KEY = "teetangart.relief.v1";

export function readRelief(search: string): ReliefSettings {
  const params = new URLSearchParams(search);
  if (isPlaceId(params.get("place"))) {
    return sanitize(
      Object.fromEntries(
        Object.entries(LINK)
          .filter(([, param]) => params.has(param))
          .map(([key, param]) => [key, params.get(param)]),
      ),
    );
  }
  try {
    return sanitize(JSON.parse(window.localStorage.getItem(DRAFT_KEY) ?? "{}") ?? {});
  } catch {
    return DEFAULT_RELIEF;
  }
}

export function writeRelief(settings: ReliefSettings) {
  try {
    window.localStorage.setItem(DRAFT_KEY, JSON.stringify(settings));
  } catch {
    // The page works without a saved draft.
  }
}

// ── Captions ──

export interface Caption {
  kicker: string;
  title: string;
  line: string;
}

const REGIONS_KM: Record<string, string> = {
  "Southeast Asia": "អាស៊ីអាគ្នេយ៍",
  "Eastern Asia": "អាស៊ីបូព៌ា",
  "Southern Asia": "អាស៊ីខាងត្បូង",
  "Western Asia": "អាស៊ីខាងលិច",
  "Central Asia": "អាស៊ីកណ្ដាល",
  "Northern Europe": "អឺរ៉ុបខាងជើង",
  "Southern Europe": "អឺរ៉ុបខាងត្បូង",
  "Western Europe": "អឺរ៉ុបខាងលិច",
  "Eastern Europe": "អឺរ៉ុបខាងកើត",
  "Northern Africa": "អាហ្វ្រិកខាងជើង",
  "Southern Africa": "អាហ្វ្រិកខាងត្បូង",
  "Western Africa": "អាហ្វ្រិកខាងលិច",
  "Eastern Africa": "អាហ្វ្រិកខាងកើត",
  "Middle Africa": "អាហ្វ្រិកកណ្ដាល",
  "Northern America": "អាមេរិកខាងជើង",
  "Central America": "អាមេរិកកណ្ដាល",
  "South America": "អាមេរិកខាងត្បូង",
  Caribbean: "ការ៉ាអ៊ីប",
};

function people(count: number, lang: CaptionLang): string {
  const round = (value: number) => Number(value.toPrecision(3)).toLocaleString("en-US");
  const large = lang === "km" ? [" ពាន់លាន", " លាន"] : [" billion", " million"];
  if (count >= 1e9) return `~${round(count / 1e9)}${large[0]}`;
  if (count >= 1e6) return `~${round(count / 1e6)}${large[1]}`;
  return `~${round(count)}`;
}

/** The words written for a place; anything not known is left out. */
export function placeCaption(
  place: ReliefPlace,
  area: number,
  lang: CaptionLang,
  countryKm = "",
): Caption {
  const km = lang === "km";
  const facts: string[] = [];
  if (place.capital) {
    const capital = km && place.id === "KH" ? "ភ្នំពេញ" : place.capital;
    facts.push(`${km ? "រដ្ឋធានី" : "Capital"}: ${capital}`);
  }
  if (place.people) {
    facts.push(`${km ? "ប្រជាជន" : "Population"}: ${people(place.people, lang)}`);
  }
  if (place.founded) facts.push(`${km ? "បង្កើត" : "Founded"}: ${place.founded}`);
  if (!facts.length) {
    const rounded = Number(area.toPrecision(3)).toLocaleString("en-US");
    facts.push(km ? `ផ្ទៃដី: ~${rounded} គ.ម.²` : `Area: ~${rounded} km²`);
  }
  const region = place.region ?? "";
  return {
    kicker: isCountry(place)
      ? km
        ? (REGIONS_KM[region] ?? region)
        : region
      : km
        ? countryKm || place.country
        : place.country,
    title: km ? place.nameKm || place.name : place.name,
    line: facts.join(" • "),
  };
}
