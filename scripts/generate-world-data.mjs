/**
 * The world for the relief map: figures for every country, parts of the world
 * with their countries' outlines, and the names of cities and mountains.
 *
 *   node scripts/generate-world-data.mjs <folder>
 *
 * Run it after generate-borders.mjs, with the same folder, which also needs
 * ne_10m_geography_regions_elevation_points (Natural Earth, public domain,
 * https://naturalearth.s3.amazonaws.com/10m_physical/<layer>.zip) and the World
 * Bank's figures (CC BY 4.0) in wb/<indicator>.json, for each indicator below:
 *   https://api.worldbank.org/v2/country/all/indicator/<indicator>?format=json&mrnev=1&per_page=400
 */
import fs from "node:fs";
import path from "node:path";
import { boxOf, encode, readDbf, readShp, signedArea, simplify } from "./shapes.mjs";

const source = process.argv[2];
if (!source) throw new Error("Usage: node scripts/generate-world-data.mjs <folder>");
const out = path.resolve(import.meta.dirname, "../public/borders");

/** metric: [indicator, decimals kept] */
const INDICATORS = {
  area: ["AG.SRF.TOTL.K2", 0],
  dens: ["EN.POP.DNST", 1],
  growth: ["SP.POP.GROW", 1],
  income: ["NY.GDP.PCAP.CD", 0],
  gdp: ["NY.GDP.MKTP.CD", -6],
  life: ["SP.DYN.LE00.IN", 1],
  births: ["SP.DYN.TFRT.IN", 1],
  urban: ["SP.URB.TOTL.IN.ZS", 0],
  net: ["IT.NET.USER.ZS", 0],
  power: ["EG.ELC.ACCS.ZS", 0],
  jobless: ["SL.UEM.TOTL.ZS", 1],
  forest: ["AG.LND.FRST.ZS", 0],
  rain: ["AG.LND.PRCP.MM", 0],
  co2: ["EN.GHG.CO2.PC.CE.AR5", 1],
};
/** Figures this much older than most countries' are left out. */
const TOO_OLD = 5;

/** [id, English, Khmer, box to cut to, which countries] */
const GROUPS = [
  ["WLD", "World", "ពិភពលោក", [-180, -57, 180, 84], () => true],
  ["SEA", "Southeast Asia", "អាស៊ីអាគ្នេយ៍", [91, -12, 142, 29], sub("South-Eastern Asia")],
  ["ASI", "Asia", "អាស៊ី", [25, -12, 147, 56], (row) => row.CONTINENT === "Asia"],
  ["EAA", "East Asia", "អាស៊ីបូព៌ា", [73, 17, 147, 54], sub("Eastern Asia")],
  ["SAS", "South Asia", "អាស៊ីខាងត្បូង", [43, -2, 98, 41], sub("Southern Asia")],
  [
    "MEA",
    "Middle East",
    "មជ្ឈិមបូព៌ា",
    [24, 11, 64, 43],
    (row) => row.SUBREGION === "Western Asia" || ["EGY", "IRN"].includes(row.ADM0_A3),
  ],
  // Russia as far as the Urals.
  ["EUR", "Europe", "អឺរ៉ុប", [-25, 34, 60, 72], (row) => row.CONTINENT === "Europe"],
  ["AFR", "Africa", "អាហ្វ្រិក", [-26, -36, 60, 38], (row) => row.REGION_UN === "Africa"],
  [
    "NAC",
    "North America",
    "អាមេរិកខាងជើង",
    [-170, 7, -10, 84],
    (row) => row.CONTINENT === "North America",
  ],
  ["SOU", "South America", "អាមេរិកខាងត្បូង", [-82, -56, -34, 13], sub("South America")],
  ["OCE", "Oceania", "អូសេអានី", [112, -48, 192, 20], (row) => row.REGION_UN === "Oceania"],
];
function sub(name) {
  return (row) => row.SUBREGION === name;
}

/** A ring cut to a box, one side at a time. */
function clip(ring, [w, s, e, n]) {
  const sides = [
    [0, w, 1],
    [0, e, -1],
    [1, s, 1],
    [1, n, -1],
  ];
  let points = ring;
  for (const [axis, edge, sign] of sides) {
    const inside = (p) => (p[axis] - edge) * sign >= 0;
    if (points.every(inside)) continue;
    const kept = [];
    points.forEach((b, k) => {
      const a = points[(k || points.length) - 1];
      if (inside(a) !== inside(b)) {
        const t = (edge - a[axis]) / (b[axis] - a[axis]);
        kept.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
      if (inside(b)) kept.push(b);
    });
    points = kept;
    if (points.length < 3) return [];
  }
  return points;
}

const placesFile = path.join(out, "places.json");
const places = JSON.parse(fs.readFileSync(placesFile, "utf8"));
const known = new Map(places.countries.map((country) => [country.id, country]));
const rows = readDbf(source, "ne_10m_admin_0_countries");
const shapes = readShp(source, "ne_10m_admin_0_countries");
const countries = [];
const idOf = new Map();
rows.forEach((row, k) => {
  const id = row.ISO_A2_EH === "-99" ? row.ADM0_A3 : row.ISO_A2_EH;
  if (!known.has(id) || countries.some((country) => country.id === id)) return;
  countries.push({ id, row, rings: shapes[k] });
  idOf.set(row.ADM0_A3 === "KOS" ? "XKX" : row.ISO_A3_EH, id);
});

// ── Figures ──
const values = {};
for (const { id, row } of countries) {
  values[id] = { at: [Number(row.LABEL_X), Number(row.LABEL_Y)].map((v) => Number(v.toFixed(2))) };
  const { people, year } = known.get(id);
  if (people && year !== 0) values[id].pop = [people, year ?? places.peopleYear];
}
const years = { pop: places.peopleYear };
for (const [metric, [indicator, digits]] of Object.entries(INDICATORS)) {
  const [, list] = JSON.parse(
    fs.readFileSync(path.join(source, "wb", `${indicator}.json`), "utf8"),
  );
  // The World Bank's own groups of countries have no place on the map.
  const found = list.filter((entry) => idOf.has(entry.countryiso3code) && entry.value !== null);
  const counts = {};
  for (const { date } of found) counts[date] = (counts[date] ?? 0) + 1;
  years[metric] = Number(Object.keys(counts).reduce((a, b) => (counts[b] > counts[a] ? b : a)));
  for (const { countryiso3code, value, date } of found) {
    if (Number(date) < years[metric] - TOO_OLD) continue;
    const scale = 10 ** digits;
    values[idOf.get(countryiso3code)][metric] = [Math.round(value * scale) / scale, Number(date)];
  }
}
// A country keeps its own year only where it differs.
for (const own of Object.values(values)) {
  for (const [metric, value] of Object.entries(own)) {
    if (metric !== "at" && value[1] === years[metric]) own[metric] = value[0];
  }
}
fs.writeFileSync(path.join(out, "world-data.json"), JSON.stringify({ years, values }));

// ── Parts of the world ──
fs.rmSync(path.join(out, "groups"), { recursive: true, force: true });
fs.mkdirSync(path.join(out, "groups"));
places.groups = GROUPS.map(([id, name, nameKm, box, has]) => {
  const size = Math.max(box[2] - box[0], box[3] - box[1]);
  const file = {};
  for (const country of countries.filter(({ row }) => has(row))) {
    const rings = country.rings
      .map((ring) =>
        // Oceania lies across the 180° line.
        box[2] > 180 && boxOf(ring)[2] < 0 ? ring.map(([x, y]) => [x + 360, y]) : ring,
      )
      .map((ring) => clip(ring, box))
      .filter((ring) => ring.length > 2)
      .sort((a, b) => Math.abs(signedArea(b)) - Math.abs(signedArea(a)));
    const kept = rings
      .filter((ring, k) => {
        const [w, s, e, n] = boxOf(ring);
        return k === 0 || Math.max(e - w, n - s) > size / 250;
      })
      .map((ring) => {
        const whole = [...ring.filter((p, k) => k === 0 || p !== ring[0]), ring[0]];
        return simplify(whole, Math.min(size / 2000, Math.sqrt(Math.abs(signedArea(ring))) / 8));
      })
      .filter((ring) => ring.length > 3)
      .map((ring) => encode(ring.slice(0, -1), 3));
    if (kept.length) file[country.id] = { p: 3, r: kept };
  }
  fs.writeFileSync(path.join(out, "groups", `${id}.json`), JSON.stringify(file));
  const members = Object.keys(file);
  const people = members.reduce((sum, member) => sum + (known.get(member).people ?? 0), 0);
  return [id, name, nameKm, people, members];
});
fs.writeFileSync(placesFile, JSON.stringify(places));

// ── Names on the map, most important first ──
const point = (lon, lat) => [Number(Number(lon).toFixed(3)), Number(Number(lat).toFixed(3))];
const seen = new Set();
const peaks = readDbf(source, "ne_10m_geography_regions_elevation_points")
  .filter((row) => row.name && Number(row.elevation) > 0 && !/depression/i.test(row.featurecla))
  .filter((row) => !seen.has(row.name) && seen.add(row.name))
  .sort((a, b) => b.elevation - a.elevation)
  .map((row) => [
    ...point(row.long_x ?? row.longitude, row.lat_y ?? row.latitude),
    row.name_en || row.name,
    Math.round(Number(row.elevation)),
  ]);
const towns = readDbf(source, "ne_10m_populated_places_simple")
  .filter((row) => row.name && row.featurecla !== "Historic place")
  .sort((a, b) => b.pop_max - a.pop_max)
  .map((row) => [...point(row.longitude, row.latitude), row.name]);
fs.writeFileSync(path.join(out, "names.json"), JSON.stringify({ peaks, towns }));
console.log(`${countries.length} countries, ${peaks.length} peaks, ${towns.length} towns`, years);
