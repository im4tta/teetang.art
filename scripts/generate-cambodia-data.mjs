/**
 * Cambodia's figures, districts, mountains, heritage sites and canals for the
 * relief map, taken from the Public Data Bot's Mini App (im4tta/metabot).
 *
 *   node scripts/generate-cambodia-data.mjs ../metabot/webapp/public/data
 *
 * Run it after generate-borders.mjs, which starts places.json afresh.
 *
 * Only official or openly published figures are used. The bot's lists of
 * pagodas, banks, shops and sights come from Google Maps and stay out.
 */
import fs from "node:fs";
import path from "node:path";

const source = process.argv[2];
if (!source) throw new Error("Usage: generate-cambodia-data.mjs <metabot/webapp/public/data>");
const out = path.resolve(import.meta.dirname, "../public/borders");
const read = (name) => JSON.parse(fs.readFileSync(path.join(source, name), "utf8"));
const write = (name, value) => fs.writeFileSync(path.join(out, name), JSON.stringify(value));

const { proj } = read("meta.json");
/** The app's map units back to longitude and latitude. */
const lonLat = (x, y) => [
  Number((proj.minx + x / (proj.kx * proj.K)).toFixed(4)),
  Number((proj.maxy - y / proj.K).toFixed(4)),
];

function encode(points, precision) {
  let text = "";
  const last = [0, 0];
  for (const point of points) {
    for (const axis of [0, 1]) {
      const value = Math.round(point[axis] * 10 ** precision);
      let delta = value - last[axis];
      last[axis] = value;
      delta = delta < 0 ? ~(delta << 1) : delta << 1;
      while (delta >= 0x20) {
        text += String.fromCharCode((0x20 | (delta & 0x1f)) + 63);
        delta >>= 5;
      }
      text += String.fromCharCode(delta + 63);
    }
  }
  return text;
}

const rings = (shape) =>
  shape
    .split("M")
    .slice(1)
    .map((part) => {
      const n = part.match(/-?\d+\.?\d*/g).map(Number);
      return Array.from({ length: n.length / 2 }, (_, k) => lonLat(n[k * 2], n[k * 2 + 1]));
    })
    .filter((ring) => ring.length > 3);

const placesFile = path.join(out, "places.json");
const places = JSON.parse(fs.readFileSync(placesFile, "utf8"));
const people = new Map(places.regions.map(([id, , , , , count]) => [id, count]));
const rice = read("rice.json");
const lastSeason = rice.seasons.length - 1;

const values = {};
const provinces = read("adm1.json");
for (const p of provinces) {
  const id = `KH-${p.code}`;
  const pop = people.get(id);
  values[id] = {
    at: lonLat(p.cx, p.cy),
    pop,
    dens: Math.round(pop / p.area),
    growth: p.growth,
    rain: p.rain,
    temp: p.tavg,
    schools: p.schools,
    rice: rice.n[1][p.code]?.[1][lastSeason] ?? null,
  };
}

const shapes = {};
const districts = [];
for (const d of read("adm2.json")) {
  const id = `KH-${d.code.slice(2)}`;
  shapes[id] = { p: 4, r: rings(d.d).map((ring) => encode(ring, 4)) };
  districts.push([id, `KH-${d.prov}`, d.en, d.km]);
  values[id] = {
    at: lonLat(d.cx, d.cy),
    rain: d.rain,
    temp: d.tavg,
    schools: d.schools,
    rice: rice.n[2][d.code]?.[1][lastSeason] ?? null,
  };
}
districts.sort((a, b) => a[2].localeCompare(b[2], "en"));

const peaks = read("points.json")
  .peaks.filter((peak) => peak.n && peak.e > 0)
  .sort((a, b) => b.e - a.e)
  .map((peak) => [...lonLat(...peak.x), peak.n, Math.round(peak.e)]);
// Official titles are too long for a label.
const short = (name) =>
  name
    .split(/[,(]/)[0]
    .replace(/^(Archaeological complex|Temple Zone) of /, "")
    .trim();
const sites = read("heritage.json").sites.flatMap((site) =>
  site.pins
    // Where only the general area is known, a pin would mislead.
    .filter((pin) => !pin.approx)
    .map((pin) => [
      pin.lo,
      pin.la,
      short(pin.en ?? site.en),
      short(pin.km ?? site.km),
      site.kind === "wh" ? 1 : 0,
    ]),
);
// [level: 1 main, 2 secondary, 3 tertiary, encoded line]
const canals = read("canals.json").c.map(([, level, , , line]) => [
  level,
  encode(
    Array.from({ length: line.length / 2 }, (_, k) => lonLat(line[k * 2], line[k * 2 + 1])),
    4,
  ),
]);

places.districts = districts;
fs.writeFileSync(placesFile, JSON.stringify(places));
write("KH-districts.json", shapes);
write("KH-data.json", { riceSeason: rice.seasons[lastSeason], values, peaks, sites });
write("KH-canals.json", canals);
console.log(
  `${provinces.length} provinces, ${districts.length} districts, ${peaks.length} peaks, ` +
    `${sites.length} heritage sites, ${canals.length} canals`,
);
