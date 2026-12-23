/**
 * Builds public/borders/ for the relief-map page: every country and
 * first-level region (province, state, municipality), small enough to ship.
 *
 *   node scripts/generate-borders.mjs <folder>
 *
 * The folder holds the unzipped Natural Earth 1:10m layers (public domain,
 * https://naturalearth.s3.amazonaws.com/10m_cultural/<layer>.zip):
 *   ne_10m_admin_0_countries, ne_10m_admin_1_states_provinces,
 *   ne_10m_populated_places_simple
 * and population.json, the World Bank's SP.POP.TOTL answer (CC BY 4.0):
 *   https://api.worldbank.org/v2/country/all/indicator/SP.POP.TOTL?format=json&date=2024&per_page=400
 * and cambodia.geojson: Cambodia's 25 provinces as they are today, from OpenStreetMap
 * (ODbL), one feature each with properties.iso ("KH-1"...). Natural Earth's are older
 * than the 2013 split of Kampong Cham and the growth of Phnom Penh. In ISO order:
 *   https://nominatim.openstreetmap.org/lookup?format=geojson&polygon_geojson=1&polygon_threshold=0.0005&osm_ids=
 *   R2200390,R6608542,R2200442,R2200303,R2215016,R2198944,R2200183,R2200251,R2199066,R2200456,R2200450,R2199033,R2198922
 *   ,R2200477,R2200278,R2200301,R2200393,R3279394,R2198916,R2301441,R2200220,R2200402,R2200024,R2200322,R3714841
 *
 * Output: places.json (names, capitals, populations) and one <country>.json of
 * outlines per country, as delta-encoded polylines.
 */
import fs from "node:fs";
import path from "node:path";
import polygonClipping from "polygon-clipping";

const source = process.argv[2];
if (!source) throw new Error("Usage: node scripts/generate-borders.mjs <folder>");
const out = path.resolve(import.meta.dirname, "../public/borders");
const layer = (name, ext) => fs.readFileSync(path.join(source, name, `${name}.${ext}`));

function readDbf(name) {
  const b = layer(name, "dbf");
  const count = b.readUInt32LE(4);
  const header = b.readUInt16LE(8);
  const record = b.readUInt16LE(10);
  const fields = [];
  for (let o = 32, at = 1; b[o] !== 13; o += 32) {
    fields.push({ key: b.toString("latin1", o, o + 11).replace(/\0.*$/, ""), at, size: b[o + 16] });
    at += b[o + 16];
  }
  return Array.from({ length: count }, (_, i) => {
    const start = header + i * record;
    return Object.fromEntries(
      fields.map(({ key, at, size }) => [
        key,
        b
          .toString("utf8", start + at, start + at + size)
          .replace(/\0/g, "")
          .trim(),
      ]),
    );
  });
}

/** Rings of every polygon record, in file order. */
function readShp(name) {
  const b = layer(name, "shp");
  const shapes = [];
  for (let o = 100; o < b.length; o += 8 + b.readUInt32BE(o + 4) * 2) {
    const r = o + 8;
    const rings = [];
    if (b.readUInt32LE(r) === 5) {
      const parts = b.readUInt32LE(r + 36);
      const points = b.readUInt32LE(r + 40);
      const data = r + 44 + parts * 4;
      for (let p = 0; p < parts; p++) {
        const from = b.readUInt32LE(r + 44 + p * 4);
        const to = p + 1 < parts ? b.readUInt32LE(r + 48 + p * 4) : points;
        const ring = [];
        for (let k = from; k < to; k++) {
          ring.push([b.readDoubleLE(data + k * 16), b.readDoubleLE(data + k * 16 + 8)]);
        }
        rings.push(ring);
      }
    }
    shapes.push(rings);
  }
  return shapes;
}

const signedArea = (ring) => {
  let sum = 0;
  for (let k = 0; k < ring.length; k++) {
    const [ax, ay] = ring[k];
    const [bx, by] = ring[(k + 1) % ring.length];
    sum += ax * by - bx * ay;
  }
  return sum / 2;
};

const boxOf = (points) => {
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of points) {
    box[0] = Math.min(box[0], x);
    box[1] = Math.min(box[1], y);
    box[2] = Math.max(box[2], x);
    box[3] = Math.max(box[3], y);
  }
  return box;
};

const contains = (ring, [x, y]) => {
  let inside = false;
  for (let k = 0, j = ring.length - 1; k < ring.length; j = k++) {
    const [ax, ay] = ring[k];
    const [bx, by] = ring[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
};

/** Ground kilometres between two boxes, near enough for grouping islands. */
function boxGap(a, b) {
  const lat = ((a[1] + a[3] + b[1] + b[3]) / 4) * (Math.PI / 180);
  const dx = Math.max(0, a[0] - b[2], b[0] - a[2]) * Math.cos(lat);
  const dy = Math.max(0, a[1] - b[3], b[1] - a[3]);
  return Math.hypot(dx, dy);
}

/**
 * The part of a country people picture: its main land and what lies near it.
 * Far-off islands and overseas regions would shrink the rest to a dot. Large
 * separate halves (Malaysia) and the piece with the capital always stay.
 */
function mainPart(rings, capital) {
  const area = (ring) => Math.abs(signedArea(ring)) * Math.cos((boxOf(ring)[1] * Math.PI) / 180);
  const outer = rings.filter((ring) => signedArea(ring) < 0);
  const holes = rings.filter((ring) => signedArea(ring) >= 0);
  if (!outer.length) return [];
  const largest = outer.reduce((a, b) => (area(b) > area(a) ? b : a));
  const mid = (boxOf(largest)[0] + boxOf(largest)[2]) / 2;
  // Bring pieces across the 180° line next to the main one.
  const shift = (ring) => {
    const box = boxOf(ring);
    const by = Math.round((mid - (box[0] + box[2]) / 2) / 360) * 360;
    return by ? ring.map(([x, y]) => [x + by, y]) : ring;
  };
  const pieces = outer.map((ring) => {
    const moved = shift(ring);
    return { ring: moved, box: boxOf(moved), area: area(ring) };
  });
  const main = pieces.find((piece) => piece.area === area(largest));
  const width = (main.box[2] - main.box[0]) * Math.cos((main.box[1] * Math.PI) / 180);
  const size = Math.hypot(width, main.box[3] - main.box[1]);
  const kept = new Set([main]);
  for (let grew = true; grew;) {
    grew = false;
    for (const piece of pieces) {
      if (kept.has(piece)) continue;
      const gap = Math.min(...[...kept].map((other) => boxGap(piece.box, other.box)));
      const near = gap < size * 0.15;
      const half = piece.area > main.area * 0.25 && gap < size * 0.8;
      const seat = capital && gap < size * 2 && contains(piece.ring, capital);
      if (near || half || seat) {
        kept.add(piece);
        grew = true;
      }
    }
  }
  const lands = [...kept].map((piece) => piece.ring);
  return [
    ...lands,
    ...holes.map(shift).filter((hole) => lands.some((land) => contains(land, hole[0]))),
  ];
}

function simplify(points, tolerance) {
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  // Rings start and end on one point: split at the farthest so neither half is flat.
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [from, to] = stack.pop();
    const [ax, ay] = points[from];
    const dx = points[to][0] - ax;
    const dy = points[to][1] - ay;
    const length = dx * dx + dy * dy;
    let worst = 0;
    let at = -1;
    for (let k = from + 1; k < to; k++) {
      const px = points[k][0] - ax;
      const py = points[k][1] - ay;
      const t = length ? Math.min(1, Math.max(0, (px * dx + py * dy) / length)) : 0;
      const d = Math.hypot(px - t * dx, py - t * dy);
      if (d > worst) [worst, at] = [d, k];
    }
    if (worst > tolerance) {
      keep[at] = 1;
      stack.push([from, at], [at, to]);
    }
  }
  return points.filter((_, k) => keep[k]);
}

function encode(points, precision) {
  let text = "";
  let last = [0, 0];
  for (const point of points) {
    const now = point.map((value) => Math.round(value * 10 ** precision));
    for (const axis of [0, 1]) {
      let v = now[axis] - last[axis];
      v = v < 0 ? ~(v << 1) : v << 1;
      for (; v >= 0x20; v >>= 5) text += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
      text += String.fromCharCode(v + 63);
    }
    last = now;
  }
  return text;
}

/** {p: decimal places, r: rings}; detail follows the place's own size. */
function pack(rings) {
  const box = boxOf(rings.flat());
  const size = Math.max(box[2] - box[0], box[3] - box[1]);
  const precision = size > 20 ? 3 : size > 1 ? 4 : 5;
  const r = rings
    .filter((ring) => {
      const [w, s, e, n] = boxOf(ring);
      return Math.max(e - w, n - s) > size / 250;
    })
    .map((ring) => simplify(ring, size / 1600))
    .filter((ring) => ring.length > 3)
    .map((ring) => encode(ring.slice(0, -1), precision));
  return { p: precision, r };
}

const CAMBODIA = {
  "KH-1": ["Banteay Meanchey", "បន្ទាយមានជ័យ"],
  "KH-2": ["Battambang", "បាត់ដំបង"],
  "KH-3": ["Kampong Cham", "កំពង់ចាម"],
  "KH-4": ["Kampong Chhnang", "កំពង់ឆ្នាំង"],
  "KH-5": ["Kampong Speu", "កំពង់ស្ពឺ"],
  "KH-6": ["Kampong Thom", "កំពង់ធំ"],
  "KH-7": ["Kampot", "កំពត"],
  "KH-8": ["Kandal", "កណ្តាល"],
  "KH-9": ["Koh Kong", "កោះកុង"],
  "KH-10": ["Kratie", "ក្រចេះ"],
  "KH-11": ["Mondulkiri", "មណ្ឌលគិរី"],
  "KH-12": ["Phnom Penh", "ភ្នំពេញ"],
  "KH-13": ["Preah Vihear", "ព្រះវិហារ"],
  "KH-14": ["Prey Veng", "ព្រៃវែង"],
  "KH-15": ["Pursat", "ពោធិ៍សាត់"],
  "KH-16": ["Ratanakiri", "រតនគិរី"],
  "KH-17": ["Siem Reap", "សៀមរាប"],
  "KH-18": ["Preah Sihanouk", "ព្រះសីហនុ"],
  "KH-19": ["Stung Treng", "ស្ទឹងត្រែង"],
  "KH-20": ["Svay Rieng", "ស្វាយរៀង"],
  "KH-21": ["Takeo", "តាកែវ"],
  "KH-22": ["Oddar Meanchey", "ឧត្តរមានជ័យ"],
  "KH-23": ["Kep", "កែប"],
  "KH-24": ["Pailin", "ប៉ៃលិន"],
  "KH-25": ["Tboung Khmum", "ត្បូងឃ្មុំ"],
};

const OTHER_SPELLINGS = { "KH-18": "Sihanoukville", "KH-25": "Tbong Khmum" };

const population = new Map(
  JSON.parse(fs.readFileSync(path.join(source, "population.json"), "utf8"))[1].map((row) => [
    row.countryiso3code,
    row.value,
  ]),
);
const cities = readDbf("ne_10m_populated_places_simple");
const capitals = new Map(
  cities
    .filter((city) => city.featurecla === "Admin-0 capital")
    .map((city) => [city.adm0_a3, city]),
);

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const countries = [];
const files = new Map();
const idOf = new Map();

const shapes0 = readShp("ne_10m_admin_0_countries");
readDbf("ne_10m_admin_0_countries").forEach((row, k) => {
  if (
    row.ISO_A2_EH === "AQ" ||
    (row.ISO_A2_EH === "-99" && !["SOL", "CYN"].includes(row.ADM0_A3))
  ) {
    return;
  }
  const id = row.ISO_A2_EH === "-99" ? row.ADM0_A3 : row.ISO_A2_EH;
  if (files.has(id)) return;
  const capital = capitals.get(row.ADM0_A3);
  const rings = mainPart(
    shapes0[k],
    capital && [Number(capital.longitude), Number(capital.latitude)],
  );
  const shape = rings.length ? pack(rings) : null;
  if (!shape?.r.length) return;
  idOf.set(row.ADM0_A3, id);
  files.set(id, { [id]: shape });
  const people = population.get(row.ISO_A3_EH) ?? Number(row.POP_EST);
  countries.push({
    id,
    name: row.NAME_LONG || row.NAME,
    region: row.SUBREGION.replace("South-Eastern Asia", "Southeast Asia"),
    ...(capital ? { capital: capital.name } : {}),
    ...(people > 0 ? { people } : {}),
  });
});

const shapes1 = readShp("ne_10m_admin_1_states_provinces");
const rows1 = readDbf("ne_10m_admin_1_states_provinces");
const uses = new Map();
for (const row of rows1) uses.set(row.iso_3166_2, (uses.get(row.iso_3166_2) ?? 0) + 1);
const regions = [];
rows1.forEach((row, k) => {
  if (row.adm0_a3 === "KHM") return;
  const country = idOf.get(row.adm0_a3);
  const name = row.name_en || row.name;
  if (!country || !name) return;
  const clean = /^[A-Z]{2}-[A-Z0-9]{1,3}$/.test(row.iso_3166_2) && uses.get(row.iso_3166_2) === 1;
  const id = clean ? row.iso_3166_2 : row.adm1_code.replace(/[^A-Z0-9-]/g, "");
  const rings = mainPart(shapes1[k]);
  const shape = rings.length ? pack(rings) : null;
  if (!shape?.r.length || files.get(country)[id]) return;
  files.get(country)[id] = shape;
  // [id, country, name, other spelling to search by, Khmer name]
  regions.push([id, country, name, ...(row.name !== name ? [row.name] : [])]);
});

// OpenStreetMap's coastal provinces reach out over their waters: keep what is on the coast's side.
const COASTAL = ["KH-7", "KH-9", "KH-18", "KH-23"];
const cambodiaLand = shapes0[
  readDbf("ne_10m_admin_0_countries").findIndex((row) => row.ADM0_A3 === "KHM")
]
  .filter((ring) => signedArea(ring) < 0)
  .map((ring) => [ring]);
const provinces = JSON.parse(fs.readFileSync(path.join(source, "cambodia.geojson"), "utf8"));
for (const { properties, geometry } of provinces.features) {
  const { iso } = properties;
  let polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  if (COASTAL.includes(iso)) polygons = polygonClipping.intersection(polygons, cambodiaLand);
  // Outlines clockwise and holes the other way, as in the shapefiles.
  const rings = polygons.flatMap((polygon) =>
    polygon.map((ring, k) => (signedArea(ring) < 0 === (k === 0) ? ring : [...ring].reverse())),
  );
  files.get("KH")[iso] = pack(mainPart(rings));
  const [name, khmer] = CAMBODIA[iso];
  const other = OTHER_SPELLINGS[iso] ?? "";
  regions.push([iso, "KH", name, other, khmer]);
}

const byName = (a, b) => a.localeCompare(b, "en");
countries.sort((a, b) => byName(a.name, b.name));
regions.sort((a, b) => byName(a[2], b[2]));
for (const [id, shapes] of files)
  fs.writeFileSync(path.join(out, `${id}.json`), JSON.stringify(shapes));
fs.writeFileSync(path.join(out, "places.json"), JSON.stringify({ countries, regions }));
console.log(`${countries.length} countries, ${regions.length} regions`);
