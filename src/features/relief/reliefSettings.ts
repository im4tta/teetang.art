/** Choices on the relief-map page, its captions, its share link and saved draft. */
import { SITE_URL } from "@/services/share/shareSheet";
import { isCountry, isGroup, isPlaceId, type ReliefPlace } from "./places";
import { LABEL_FONTS, type LabelFont } from "../plate/extras";
import { MAP_VIEWS, MOST_PLACES, type MapView } from "./arrange";
import { METRICS, type Metric } from "./figures";
import {
  DEFAULT_COLORS,
  DEFAULT_RAMP,
  isRamp,
  RELIEF_LOOKS,
  isColors,
  type ReliefLook,
} from "./reliefPaint";

export type CaptionLang = "en" | "km";
export type ReliefSplit = "map" | "height";

export interface ReliefSettings {
  place: string;
  /** More places on the same map, joined by ",", and how they are set out. */
  others: string;
  view: MapView;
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
  /** Colours are hex without "#"; an empty one keeps the look's own. */
  ramp: string;
  waterColor: string;
  seaColor: string;
  roadColor: string;
  cityColor: string;
  sideColor: string;
  snow: boolean;
  /** The figure shown, whether it raises the ground, and its colours. */
  metric: Metric;
  raise: boolean;
  dataLow: string;
  dataHigh: string;
  values: boolean;
  /** Borders outlined; mountains, cities and heritage named; canals drawn. */
  lines: boolean;
  peaks: boolean;
  towns: boolean;
  sites: boolean;
  canals: boolean;
  /** Picture: tone of the map, 1 is as it comes. */
  bright: number;
  contrast: number;
  saturation: number;
  /** Where the light comes from: degrees from north, and above the ground. */
  sunFrom: number;
  sunHigh: number;
  light: number;
  shadow: number;
  paper: string;
  ink: string;
  words: boolean;
  wordsFont: LabelFont;
  wordsSize: number;
  format: PosterFormat;
  /** The nameplate in front. */
  nameplate: boolean;
  plateColor: string;
  letterColor: string;
  plateFont: LabelFont;
  plateRaised: boolean;
  plateWidth: number;
  plateText: number;
  /** Millimetres: letter height or depth, thickness (0 chooses), and distance to the model. */
  plateRelief: number;
  plateThick: number;
  plateGap: number;
  plateLines: boolean;
  plateFrame: boolean;
  plateCompass: boolean;
  captionLang: CaptionLang;
  /** Your own words; null keeps the ones written for the place. */
  kicker: string | null;
  title: string | null;
  line: string | null;
}

export const POSTER_FORMATS = ["4x5", "1x1", "9x16", "16x9"] as const;
export type PosterFormat = (typeof POSTER_FORMATS)[number];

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
  others: "",
  view: "joined",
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
  ramp: DEFAULT_RAMP,
  waterColor: "",
  seaColor: "",
  roadColor: "",
  cityColor: "",
  sideColor: "",
  snow: true,
  metric: "dens",
  raise: true,
  dataLow: "f3e3b3",
  dataHigh: "a3271f",
  values: true,
  lines: false,
  peaks: false,
  towns: false,
  sites: false,
  canals: false,
  bright: 1,
  contrast: 1,
  saturation: 1,
  sunFrom: 51,
  sunHigh: 56,
  light: 1,
  shadow: 0.2,
  paper: "f3f2ee",
  ink: "3f3f3e",
  words: true,
  wordsFont: "display",
  wordsSize: 1,
  format: "4x5",
  nameplate: false,
  plateColor: "",
  letterColor: "",
  plateFont: "display",
  plateRaised: true,
  plateWidth: 0.84,
  plateText: 1,
  plateRelief: 0.8,
  plateThick: 0,
  plateGap: 6,
  plateLines: true,
  plateFrame: false,
  plateCompass: false,
  captionLang: "en",
  kicker: null,
  title: null,
  line: null,
};

export const FEATURED = ["KH", "WLD", "SEA", "KH-17", "PH", "CN-BJ", "JP-13", "TH", "VN", "JP"];

const LINK: Record<keyof ReliefSettings, string> = {
  place: "place",
  others: "with",
  view: "view",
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
  ramp: "rc",
  waterColor: "wc",
  seaColor: "sc",
  roadColor: "rd",
  cityColor: "cc",
  sideColor: "bc",
  snow: "snow",
  metric: "m",
  raise: "up",
  dataLow: "dl",
  dataHigh: "dh",
  values: "val",
  lines: "bl",
  peaks: "pk",
  towns: "tn",
  sites: "hs",
  canals: "cn",
  bright: "br",
  contrast: "co",
  saturation: "sa",
  sunFrom: "sf",
  sunHigh: "su",
  light: "li",
  shadow: "sh",
  paper: "bg",
  ink: "ink",
  words: "words",
  wordsFont: "wf",
  wordsSize: "ws",
  format: "fmt",
  nameplate: "np",
  plateColor: "npc",
  letterColor: "npl",
  plateFont: "npf",
  plateRaised: "npr",
  plateWidth: "npw",
  plateText: "nps",
  plateRelief: "nph",
  plateThick: "npt",
  plateGap: "npg",
  plateLines: "npx",
  plateFrame: "npb",
  plateCompass: "npn",
  captionLang: "cl",
  kicker: "k",
  title: "t",
  line: "l",
};

/** The places that can join a map: real ones, once each, and not whole parts of the world. */
export function otherPlaces(place: string, ids: string[]): string {
  if (isGroup(place)) return "";
  return [...new Set(ids)]
    .filter((id) => isPlaceId(id) && id !== place && !isGroup(id))
    .slice(0, MOST_PLACES - 1)
    .join(",");
}

/** What changes with the places on the map: words, height and sea were set for the ones before. */
export const placesPatch = ([place, ...others]: string[]): Partial<ReliefSettings> => ({
  place,
  others: otherPlaces(place, others),
  sea: -1,
  reliefMm: 0,
  kicker: null,
  title: null,
  line: null,
});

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
  const color = (key: keyof ReliefSettings) => {
    const raw = input[key];
    return typeof raw === "string" && /^[0-9a-f]{6}$/i.test(raw)
      ? raw.toLowerCase()
      : (d[key] as string);
  };
  const font = (key: "wordsFont" | "plateFont") =>
    LABEL_FONTS.includes(input[key] as LabelFont) ? (input[key] as LabelFont) : d[key];
  const cells = Number(input.cells);
  const sea = num("sea", -1, SEA_MAX);
  const place = isPlaceId(input.place) ? input.place : d.place;
  return {
    place,
    others: otherPlaces(place, String(input.others ?? "").split(",")),
    view: MAP_VIEWS.includes(input.view as MapView) ? (input.view as MapView) : d.view,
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
    ramp: isRamp(input.ramp) ? input.ramp.toLowerCase() : d.ramp,
    waterColor: color("waterColor"),
    seaColor: color("seaColor"),
    roadColor: color("roadColor"),
    cityColor: color("cityColor"),
    sideColor: color("sideColor"),
    snow: flag("snow"),
    metric: METRICS.includes(input.metric as Metric) ? (input.metric as Metric) : d.metric,
    raise: flag("raise"),
    dataLow: color("dataLow"),
    dataHigh: color("dataHigh"),
    values: flag("values"),
    lines: flag("lines"),
    peaks: flag("peaks"),
    towns: flag("towns"),
    sites: flag("sites"),
    canals: flag("canals"),
    bright: num("bright", 0.5, 1.6),
    contrast: num("contrast", 0.5, 1.6),
    saturation: num("saturation", 0, 2),
    sunFrom: num("sunFrom", 0, 360),
    sunHigh: num("sunHigh", 25, 85),
    light: num("light", 0.4, 1.6),
    shadow: num("shadow", 0, 0.6),
    paper: color("paper"),
    ink: color("ink"),
    words: flag("words"),
    wordsFont: font("wordsFont"),
    wordsSize: num("wordsSize", 0.5, 1.4),
    format: POSTER_FORMATS.includes(input.format as PosterFormat)
      ? (input.format as PosterFormat)
      : d.format,
    nameplate: flag("nameplate"),
    plateColor: color("plateColor"),
    letterColor: color("letterColor"),
    plateFont: font("plateFont"),
    plateRaised: flag("plateRaised"),
    plateWidth: num("plateWidth", 0.4, 1),
    plateText: num("plateText", 0.6, 1.8),
    plateRelief: num("plateRelief", 0.4, 3),
    plateThick: num("plateThick", 0, 20),
    plateGap: num("plateGap", 0, 30),
    plateLines: flag("plateLines"),
    plateFrame: flag("plateFrame"),
    plateCompass: flag("plateCompass"),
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

/** A link with only the places in it, short enough for a code engraved on a print. */
export const mapLink = ({ place, others, view }: ReliefSettings) =>
  buildReliefLink({ ...DEFAULT_RELIEF, place, others, view });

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

export const REGIONS_KM: Record<string, string> = {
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
    facts.push(
      `${km ? "ប្រជាជន" : "Population"}: ${people(place.people, lang)}${place.peopleYear ? ` (${place.peopleYear})` : ""}`,
    );
  }
  if (place.founded) facts.push(`${km ? "បង្កើត" : "Founded"}: ${place.founded}`);
  if (!facts.length) {
    const rounded = Number(area.toPrecision(3)).toLocaleString("en-US");
    facts.push(km ? `ផ្ទៃដី: ~${rounded} គ.ម.²` : `Area: ~${rounded} km²`);
  }
  const region = place.region ?? "";
  return {
    kicker: place.over
      ? place.over[km ? 1 : 0]
      : isCountry(place)
        ? km
          ? (REGIONS_KM[region] ?? region)
          : region
        : km
          ? place.parentKm
            ? `${place.parentKm}, ${countryKm || "កម្ពុជា"}`
            : countryKm || place.country
          : place.country,
    title: km ? place.nameKm || place.name : place.name,
    line: facts.join(" • "),
  };
}
