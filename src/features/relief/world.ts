/**
 * Figures for every country (World Bank and United Nations), and the names of
 * cities and mountains anywhere (Natural Earth). Built by
 * scripts/generate-world-data.mjs.
 */
import { once } from "./cambodia";
import type { Metric, MetricInfo, RegionData, Values } from "./figures";

export const WORLD_METRICS: readonly Metric[] = [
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
];

const BANK = "World Bank (CC BY 4.0)";
const PERCENT: [string, string] = ["%", "%"];
/** Names without their year, which comes with the figures. */
const INFO: Partial<Record<Metric, MetricInfo>> = {
  pop: {
    en: "Population",
    km: "ចំនួនប្រជាជន",
    unit: ["", ""],
    source: "World Bank (CC BY 4.0), United Nations (CC BY 3.0 IGO)",
    zero: true,
    big: true,
  },
  dens: {
    en: "People per km² of land",
    km: "ប្រជាជនក្នុង ១ គ.ម.²",
    unit: ["", ""],
    source: BANK,
    zero: true,
  },
  growth: {
    en: "Population growth a year",
    km: "កំណើនប្រជាជនប្រចាំឆ្នាំ",
    unit: PERCENT,
    source: BANK,
    zero: false,
    digits: 1,
  },
  income: {
    en: "GDP per person",
    km: "ផ.ស.ស. ក្នុងមនុស្សម្នាក់",
    unit: ["", ""],
    source: BANK,
    zero: true,
    sign: "$",
  },
  gdp: {
    en: "Size of the economy (GDP)",
    km: "ទំហំសេដ្ឋកិច្ច (ផ.ស.ស.)",
    unit: ["", ""],
    source: BANK,
    zero: true,
    sign: "$",
    big: true,
  },
  life: {
    en: "Life expectancy",
    km: "អាយុសង្ឃឹមរស់",
    unit: [" years", " ឆ្នាំ"],
    source: BANK,
    zero: false,
    digits: 1,
  },
  births: {
    en: "Children per woman",
    km: "កូនក្នុងស្ត្រីម្នាក់",
    unit: ["", ""],
    source: BANK,
    zero: true,
    digits: 1,
  },
  urban: {
    en: "People living in cities",
    km: "ប្រជាជនរស់នៅទីក្រុង",
    unit: PERCENT,
    source: BANK,
    zero: true,
  },
  net: {
    en: "People using the internet",
    km: "អ្នកប្រើអ៊ីនធឺណិត",
    unit: PERCENT,
    source: BANK,
    zero: true,
  },
  power: {
    en: "People with electricity",
    km: "ប្រជាជនមានអគ្គិសនី",
    unit: PERCENT,
    source: BANK,
    zero: true,
  },
  jobless: {
    en: "Unemployment",
    km: "អត្រាគ្មានការងារធ្វើ",
    unit: PERCENT,
    source: BANK,
    zero: true,
    digits: 1,
  },
  area: {
    en: "Area",
    km: "ទំហំផ្ទៃដី",
    unit: [" km²", " គ.ម.²"],
    source: BANK,
    zero: true,
  },
  forest: {
    en: "Land covered by forest",
    km: "ផ្ទៃដីគ្របដណ្ដប់ដោយព្រៃឈើ",
    unit: PERCENT,
    source: BANK,
    zero: true,
  },
  rain: {
    en: "Rain in an average year",
    km: "ទឹកភ្លៀងមធ្យមប្រចាំឆ្នាំ",
    unit: [" mm", " មម"],
    source: BANK,
    zero: true,
  },
  co2: {
    en: "CO₂ per person",
    km: "ឧស្ម័ន CO₂ ក្នុងមនុស្សម្នាក់",
    unit: [" t", " តោន"],
    source: BANK,
    zero: true,
    digits: 1,
  },
};

interface WorldFile {
  /** The year most countries' figures are for. */
  years: Record<string, number>;
  /** A figure alone is for that year; another year comes with it. */
  values: Record<
    string,
    { at: [number, number] } & Partial<Record<Metric, number | [value: number, year: number]>>
  >;
}
export interface WorldFigures {
  info: RegionData["info"];
  countries: Map<
    string,
    { at: [number, number]; values: Values; years: Partial<Record<Metric, number>> }
  >;
}

const loadFile = once<WorldFile>("/borders/world-data.json");
let figures: Promise<WorldFigures> | null = null;

export function loadWorldFigures(): Promise<WorldFigures> {
  figures ??= loadFile().then(
    (file) => {
      const info: RegionData["info"] = {};
      for (const metric of WORLD_METRICS) {
        const own = INFO[metric]!;
        const year = file.years[metric];
        info[metric] = { ...own, en: `${own.en}, ${year}`, km: `${own.km} ${year}` };
      }
      const countries: WorldFigures["countries"] = new Map();
      for (const [id, { at, ...raw }] of Object.entries(file.values)) {
        const values: Values = {};
        const years: Partial<Record<Metric, number>> = {};
        for (const metric of WORLD_METRICS) {
          const value = raw[metric];
          if (value === undefined) continue;
          values[metric] = Array.isArray(value) ? value[0] : value;
          if (Array.isArray(value)) years[metric] = value[1];
        }
        countries.set(id, { at, values, years });
      }
      return { info, countries };
    },
    (error) => {
      figures = null;
      throw error;
    },
  );
  return figures;
}

export const loadNames = once<Pick<RegionData, "peaks" | "towns">>("/borders/names.json");
