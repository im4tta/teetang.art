/**
 * Places with a border: countries and their first-level regions ship with the
 * app (public/borders, from Natural Earth and, for Cambodia, OpenStreetMap); any other city or district comes
 * from OpenStreetMap when someone searches for it.
 */
import { latToY, lonToX, plateBounds, xToLon, yToLat, type PlateBounds } from "../plate/geo";

/** Closed outlines as [lon, lat] points; islands and holes alike (even-odd fill). */
export type Rings = [number, number][][];

export interface ReliefPlace {
  /** "KH", "KH-12", or "R1234" for an OpenStreetMap relation. */
  id: string;
  name: string;
  nameKm?: string;
  /** ISO country code, for the flag. */
  countryCode: string;
  country: string;
  /** Part of the world, for countries. */
  region?: string;
  capital?: string;
  people?: number;
  /** The year `people` is for. */
  peopleYear?: number;
  founded?: string;
  /** Another spelling people may search for. */
  other?: string;
  /** The province a Cambodian district is in. */
  parent?: string;
  parentKm?: string;
  /** A part of the world: the countries in it. */
  members?: string[];
  /** The small line above the name, in English and Khmer, where a country has its region. */
  over?: [en: string, km: string];
}

interface PlacesFile {
  /** The year of the populations that do not carry their own. */
  peopleYear: number;
  countries: {
    id: string;
    name: string;
    region: string;
    capital?: string;
    people?: number;
    /** 0 when it is an old estimate, shown without a year. */
    year?: number;
  }[];
  regions: [
    id: string,
    country: string,
    name: string,
    other?: string,
    nameKm?: string,
    people?: number,
  ][];
  /** Parts of the world, their outlines in groups/. */
  groups?: [id: string, name: string, nameKm: string, people: number, members: string[]][];
  /** Cambodia's districts, on their 2014 outlines. */
  districts?: [id: string, province: string, name: string, nameKm: string][];
}
export type PackedShape = { p: number; r: string[] };

export const isOsmId = (id: string) => /^[RW]\d{1,12}$/.test(id);
/** Cambodia's provinces ship from OpenStreetMap; the other built-in borders are Natural Earth's. */
export const bordersFromOsm = (id: string) => isOsmId(id) || /^KH-\d{1,2}$/.test(id);
export const isPlaceId = (id: unknown): id is string =>
  typeof id === "string" && (isOsmId(id) || /^[A-Z]{2,3}(-[A-Z0-9]{1,5})?$/.test(id));

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.json() as Promise<T>;
}

let index: Promise<ReliefPlace[]> | null = null;

/** Every bundled place, countries first. */
export function loadPlaces(): Promise<ReliefPlace[]> {
  index ??= getJson<PlacesFile>("/borders/places.json").then(
    ({ countries, regions, peopleYear, districts = [], groups = [] }) => {
      const provinces = new Map(regions.map((region) => [region[0], region]));
      const names = new Map(countries.map((country) => [country.id, country.name]));
      const khmer = (() => {
        try {
          return new Intl.DisplayNames(["km"], { type: "region", fallback: "none" });
        } catch {
          return null;
        }
      })();
      const inKhmer = (id: string) => {
        const name = id.length === 2 ? khmer?.of(id) : undefined;
        // Browsers without Khmer data answer in another language.
        return name && /[\u1780-\u17ff]/.test(name) ? name : undefined;
      };
      return [
        ...countries.map((country) => ({
          ...country,
          peopleYear: country.people ? (country.year ?? peopleYear) || undefined : undefined,
          nameKm: inKhmer(country.id),
          countryCode: country.id.length === 2 ? country.id : "",
          country: country.name,
        })),
        ...groups.map(([id, name, nameKm, people, members]) => ({
          id,
          name,
          nameKm,
          people,
          peopleYear,
          members,
          countryCode: "",
          country: "",
          over: [
            `${members.length} countries and territories`,
            `ប្រទេស និងដែនដី ${members.length}`,
          ] as [string, string],
        })),
        ...regions.map(([id, country, name, other, nameKm, people]) => ({
          id,
          name,
          other,
          nameKm,
          ...(people ? { people, peopleYear } : {}),
          countryCode: country.length === 2 ? country : "",
          country: names.get(country) ?? "",
        })),
        ...districts.map(([id, parent, name, nameKm]) => ({
          id,
          name,
          nameKm,
          parent,
          parentKm: provinces.get(parent)?.[4],
          countryCode: "KH",
          country: `${provinces.get(parent)?.[2] ?? ""}, ${names.get("KH") ?? "Cambodia"}`,
        })),
      ];
    },
    (error) => {
      index = null;
      throw error;
    },
  );
  return index;
}

const fold = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** Bundled places matching what was typed: names that start with it first. */
export function searchPlaces(places: ReliefPlace[], query: string, limit = 7): ReliefPlace[] {
  const wanted = fold(query.trim());
  if (!wanted) return [];
  const scored: [number, ReliefPlace][] = [];
  places.forEach((place) => {
    const names = [place.name, place.other, place.nameKm].filter(Boolean).map((n) => fold(n!));
    let score = Infinity;
    for (const name of names) {
      if (name === wanted) score = 0;
      else if (name.startsWith(wanted)) score = Math.min(score, 1);
      else if (name.includes(` ${wanted}`)) score = Math.min(score, 2);
      else if (wanted.length > 2 && name.includes(wanted)) score = Math.min(score, 3);
    }
    if (score < Infinity) scored.push([score, place]);
  });
  // The sort is stable, so countries stay ahead of regions with the same score.
  return scored
    .sort((a, b) => a[0] - b[0])
    .slice(0, limit)
    .map(([, place]) => place);
}

export function decodeRing(text: string, precision: number): [number, number][] {
  const factor = 10 ** precision;
  const ring: [number, number][] = [];
  const last = [0, 0];
  let at = 0;
  while (at < text.length) {
    for (const axis of [0, 1]) {
      let shift = 0;
      let value = 0;
      let byte: number;
      do {
        byte = text.charCodeAt(at++) - 63;
        value |= (byte & 0x1f) << shift;
        shift += 5;
      } while (byte >= 0x20);
      last[axis] += value & 1 ? ~(value >> 1) : value >> 1;
    }
    ring.push([last[0] / factor, last[1] / factor]);
  }
  return ring;
}

// ── OpenStreetMap ──

const NOMINATIM = "https://nominatim.openstreetmap.org";

interface NominatimPlace {
  osm_type?: string;
  osm_id?: number;
  name?: string;
  display_name?: string;
  address?: Record<string, string>;
  extratags?: Record<string, string> | null;
  namedetails?: Record<string, string> | null;
  geojson?: { type: string; coordinates: unknown };
}

export interface FoundPlace {
  place: ReliefPlace;
  label: string;
  rings: Rings;
}

export const boxOf = (points: [number, number][]) => {
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of points) {
    box[0] = Math.min(box[0], x);
    box[1] = Math.min(box[1], y);
    box[2] = Math.max(box[2], x);
    box[3] = Math.max(box[3], y);
  }
  return box;
};

function readNominatim(entry: NominatimPlace): FoundPlace | null {
  const { geojson, osm_type: type, osm_id: osmId } = entry;
  if (!geojson || !osmId || (type !== "relation" && type !== "way")) return null;
  const polygons = (
    geojson.type === "Polygon"
      ? [geojson.coordinates]
      : geojson.type === "MultiPolygon"
        ? geojson.coordinates
        : []
  ) as [number, number][][][];
  const pieces = polygons
    .filter((polygon) => polygon[0]?.length > 3)
    .map((polygon) => ({ polygon, box: boxOf(polygon[0]) }))
    .sort(
      (a, b) =>
        (b.box[2] - b.box[0]) * (b.box[3] - b.box[1]) -
        (a.box[2] - a.box[0]) * (a.box[3] - a.box[1]),
    );
  if (!pieces.length) return null;
  // Far-off exclaves would shrink the main part to a dot.
  const main = pieces[0].box;
  const reach = Math.hypot(main[2] - main[0], main[3] - main[1]) * 0.3;
  const rings = pieces
    .filter(
      ({ box }) =>
        Math.hypot(
          Math.max(0, box[0] - main[2], main[0] - box[2]),
          Math.max(0, box[1] - main[3], main[1] - box[3]),
        ) <= reach,
    )
    .flatMap(({ polygon }) => polygon);
  const label = entry.display_name ?? entry.name ?? "";
  const people = Number(entry.extratags?.population?.replace(/[\s,]/g, ""));
  const founded = /^\d{3,4}/.exec(entry.extratags?.start_date ?? "")?.[0];
  return {
    label,
    rings,
    place: {
      id: `${type === "relation" ? "R" : "W"}${osmId}`,
      name: entry.namedetails?.["name:en"] || entry.name || label.split(",")[0],
      nameKm: entry.namedetails?.["name:km"],
      countryCode: (entry.address?.country_code ?? "").toUpperCase(),
      country: entry.address?.country ?? "",
      ...(people > 0 ? { people } : {}),
      ...(founded ? { founded } : {}),
    },
  };
}

/** `detail` is how far, in degrees, an outline may stray from the true border. */
const nominatimFields = (detail = 0.0005) =>
  `format=jsonv2&polygon_geojson=1&polygon_threshold=${detail}&addressdetails=1&extratags=1&namedetails=1&accept-language=en`;
const found = new Map<string, FoundPlace>();

const keep = (entries: NominatimPlace[]) => {
  const results = entries.map(readNominatim).filter((entry) => entry !== null);
  for (const entry of results) found.set(entry.place.id, entry);
  return results;
};

/** Cities, districts and other areas with a border. Asked once per search, never while typing. */
export async function searchOsmPlaces(
  query: string,
  signal?: AbortSignal,
  detail?: number,
): Promise<FoundPlace[]> {
  const url = `${NOMINATIM}/search?${nominatimFields(detail)}&limit=6&q=${encodeURIComponent(query)}`;
  return keep(await getJson<NominatimPlace[]>(url, signal));
}

/** The province, state or district you are standing in. */
export async function placeAt(lat: number, lon: number): Promise<string | null> {
  // About a kilometre is close enough to find a province; no need to send more.
  const at = `lat=${lat.toFixed(2)}&lon=${lon.toFixed(2)}`;
  const entry = await getJson<NominatimPlace>(
    `${NOMINATIM}/reverse?${nominatimFields()}&zoom=5&${at}`,
  );
  // The outline that ships with the app, when it has this province.
  const iso = entry.address?.["ISO3166-2-lvl4"];
  if (iso && (await loadPlaces()).some((place) => place.id === iso)) return iso;
  return keep([entry])[0]?.place.id ?? null;
}

export const loadShapes = (file: string, signal?: AbortSignal) =>
  getJson<Record<string, PackedShape>>(`/borders/${file}.json`, signal);

/** A place and its outline from its id. */
export async function loadPlace(
  id: string,
  signal?: AbortSignal,
  detail?: number,
): Promise<{ place: ReliefPlace; rings: Rings }> {
  if (isOsmId(id)) {
    const known = found.get(id);
    if (known) return known;
    const [entry] = keep(
      await getJson<NominatimPlace[]>(
        `${NOMINATIM}/lookup?${nominatimFields(detail)}&osm_ids=${id}`,
        signal,
      ),
    );
    if (!entry) throw new Error("no-border");
    return entry;
  }
  const place = (await loadPlaces()).find((entry) => entry.id === id);
  if (!place) throw new Error("unknown-place");
  // Regions sit in their country's file.
  const file = place.parent
    ? "KH-districts"
    : isCountry(place)
      ? id
      : place.countryCode || id.slice(0, 3);
  const shapes = await loadShapes(file, signal);
  const shape = shapes[id];
  if (!shape) throw new Error("no-border");
  return { place, rings: shape.r.map((ring) => decodeRing(ring, shape.p)) };
}

export const isCountry = (place: ReliefPlace) => place.region !== undefined;

/** Parts of the world, as in GROUPS in scripts/generate-world-data.mjs. */
const GROUP_IDS = ["WLD", "SEA", "ASI", "EAA", "SAS", "MEA", "EUR", "AFR", "NAC", "SOU", "OCE"];
export const isGroup = (id: string) => GROUP_IDS.includes(id);
/** A place already found on OpenStreetMap. */
export const foundPlace = (id: string) => found.get(id)?.place;

/** The square of the world that holds the outline, with a little room around it. */
export const FRAME_MARGIN = 1.04;

export function frameFor(rings: Rings): PlateBounds {
  const points = rings.flat();
  const box = boxOf(points.map(([lon, lat]) => [lonToX(lon), latToY(lat)]));
  const lat = yToLat((box[1] + box[3]) / 2);
  const span = Math.max(box[2] - box[0], box[3] - box[1]) * FRAME_MARGIN;
  const km = span * 40_075.016686 * Math.cos((lat * Math.PI) / 180);
  return plateBounds(lat, xToLon((box[0] + box[2]) / 2), km);
}

/** Ground area in km², from the outline. */
export function areaKm2(rings: Rings): number {
  const R = 6371;
  const rad = Math.PI / 180;
  // Outer rings and holes wind opposite ways, so the signed sum subtracts holes.
  let sum = 0;
  for (const ring of rings) {
    for (let k = 0; k < ring.length; k++) {
      const [ax, ay] = ring[k];
      const [bx, by] = ring[(k + 1) % ring.length];
      sum += (bx - ax) * rad * (2 + Math.sin(ay * rad) + Math.sin(by * rad));
    }
  }
  return Math.abs((sum * R * R) / 2);
}
