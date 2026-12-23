/** What City Layers shows, with its share link and saved draft. */
import { SITE_URL } from "@/services/share/shareSheet";
import { PLACE_KINDS, type PlaceKind } from "./types";

/** From the bottom up. */
export const LAYERS = [
  "terrain",
  "rain",
  "space",
  "streets",
  "green",
  "places",
  "buildings",
] as const;
export type LayerId = (typeof LAYERS)[number];
export const STREET_MODES = ["routes", "walk", "shade", "kind"] as const;
export type StreetMode = (typeof STREET_MODES)[number];
export const SPACE_MODES = ["view", "sky", "shade"] as const;
export type SpaceMode = (typeof SPACE_MODES)[number];
export const BUILDING_MODES = ["rain", "height", "plain"] as const;
export type BuildingMode = (typeof BUILDING_MODES)[number];

export interface Spot {
  name: string;
  nameKm: string;
  lat: number;
  lon: number;
  /** The border it is cut to: KH-1202, KH-120102 or an OpenStreetMap id; none for a circle. */
  area?: string;
}

export interface CitySettings {
  spot: Spot;
  /** A second place beside the first. */
  other: Spot | null;
  /** Width of the circle, km, for places without a border. */
  sizeKm: number;
  layers: LayerId[];
  streets: StreetMode;
  space: SpaceMode;
  buildings: BuildingMode;
  kinds: PlaceKind[];
  /** Rain that falls, mm. */
  mm: number;
  /** Sun clock: 12 is when the sun is highest. */
  hour: number;
  month: number;
  /** How far apart the layers float, 0..1. */
  gap: number;
  /** Building height, times the real one; 0 chooses. */
  tall: number;
  /** Where a walk starts, on the area's square. */
  walk: [number, number];
  labels: boolean;
}

const spot = (name: string, nameKm: string, area: string, lat: number, lon: number): Spot => ({
  name,
  nameKm,
  area,
  lat,
  lon,
});

export const SPOTS: Spot[] = [
  spot("Doun Penh", "ដូនពេញ", "KH-1202", 11.5713, 104.9222),
  spot("Prampir Meakkakra", "៧មករា", "KH-1203", 11.5617, 104.9125),
  spot("Tuol Kouk", "ទួលគោក", "KH-1204", 11.5729, 104.8998),
  spot("Chamkar Mon", "ចំការមន", "KH-1201", 11.5435, 104.9233),
  spot("Tonle Basak", "ទន្លេបាសាក់", "KH-120101", 11.5482, 104.9331),
  spot("Phra Nakhon, Bangkok", "ភ្រះនគរ បាងកក", "R92053", 13.7526, 100.4934),
  spot("Hoan Kiem, Hanoi", "ហ័ងគៀម ហាណូយ", "R19331651", 21.0323, 105.8507),
  spot("Downtown Core, Singapore", "កណ្ដាលក្រុង សិង្ហបុរី", "R19910172", 1.2868, 103.8555),
  spot("4th Arrondissement, Paris", "សង្កាត់ទី៤ ប៉ារីស", "R9597", 48.8562, 2.3556),
  spot("City of London", "ទីក្រុងឡុងដ៍", "R51800", 51.5156, -0.092),
  spot("Trastevere, Rome", "ត្រាសតេវេរេ រ៉ូម", "R2529081", 41.8912, 12.4668),
];

/** Wider than this, the pieces are too fine to see and too many to load. */
export const MOST_KM = 14;
export const SIZES_KM = [0.8, 1.2, 1.8, 2.4];
export const RAIN_LIMITS = { min: 10, max: 200, step: 10 };

export const DEFAULT_CITY: CitySettings = {
  spot: SPOTS[0],
  other: null,
  sizeKm: 1.2,
  layers: ["terrain", "rain", "streets", "green", "buildings"],
  streets: "routes",
  space: "view",
  buildings: "rain",
  kinds: ["food", "shops", "learning", "health", "faith"],
  mm: 80,
  hour: 14,
  month: 4,
  gap: 0.8,
  tall: 0,
  walk: [0.5, 0.5],
  labels: true,
};

const clean = (text: string) => text.replace(/~/g, " ").slice(0, 80);
const pack = ({ name, nameKm, lat, lon, area }: Spot) =>
  [lat.toFixed(5), lon.toFixed(5), clean(name), clean(nameKm), ...(area ? [area] : [])].join("~");

const AREA_ID = /^(KH-\d{4}(\d{2})?|[RW]\d{1,12})$/;

function unpack(text: string | null): Spot | null {
  const [lat, lon, name = "", nameKm = "", area = ""] = (text ?? "").split("~");
  const [a, b] = [Number(lat), Number(lon)];
  if (!text || !lat || !lon || !(Math.abs(a) <= 80) || !(Math.abs(b) <= 180)) return null;
  return {
    lat: a,
    lon: b,
    name: name.slice(0, 80),
    nameKm: nameKm.slice(0, 80),
    ...(AREA_ID.test(area) ? { area } : {}),
  };
}

function toQuery(settings: CitySettings): URLSearchParams {
  const query = new URLSearchParams({ at: pack(settings.spot) });
  if (settings.other) query.set("with", pack(settings.other));
  const base = DEFAULT_CITY;
  const put = (key: string, value: string | number, usual: string | number) => {
    if (value !== usual) query.set(key, String(value));
  };
  put("km", settings.sizeKm, base.sizeKm);
  put("l", settings.layers.join("."), base.layers.join("."));
  put("s", settings.streets, base.streets);
  put("o", settings.space, base.space);
  put("b", settings.buildings, base.buildings);
  put("k", settings.kinds.join("."), base.kinds.join("."));
  put("mm", settings.mm, base.mm);
  put("h", settings.hour, base.hour);
  put("mo", settings.month, base.month);
  put("g", settings.gap, base.gap);
  put("t", settings.tall, base.tall);
  put(
    "w",
    settings.walk.map((n) => n.toFixed(3)).join("~"),
    base.walk.map((n) => n.toFixed(3)).join("~"),
  );
  put("n", settings.labels ? 1 : 0, 1);
  return query;
}

function fromQuery(query: URLSearchParams): CitySettings {
  const base = DEFAULT_CITY;
  const oneOf = <T extends string>(key: string, options: readonly T[], usual: T) =>
    options.find((id) => id === query.get(key)) ?? usual;
  const some = <T extends string>(key: string, options: readonly T[], usual: T[]) => {
    const text = query.get(key);
    if (text === null) return usual;
    const wanted = text.split(".");
    return options.filter((id) => wanted.includes(id));
  };
  const number = (key: string, min: number, max: number, usual: number) => {
    const text = query.get(key);
    const value = Number(text);
    return text === null || text === "" || !Number.isFinite(value)
      ? usual
      : Math.min(max, Math.max(min, value));
  };
  const walk = (query.get("w") ?? "").split("~").map(Number);
  return {
    spot: unpack(query.get("at")) ?? base.spot,
    other: unpack(query.get("with")),
    sizeKm: number("km", 0.5, 3, base.sizeKm),
    layers: some("l", LAYERS, base.layers),
    streets: oneOf("s", STREET_MODES, base.streets),
    space: oneOf("o", SPACE_MODES, base.space),
    buildings: oneOf("b", BUILDING_MODES, base.buildings),
    kinds: some("k", PLACE_KINDS, base.kinds),
    mm: number("mm", RAIN_LIMITS.min, RAIN_LIMITS.max, base.mm),
    hour: number("h", 6, 18, base.hour),
    month: Math.round(number("mo", 1, 12, base.month)),
    gap: number("g", 0, 1, base.gap),
    tall: number("t", 0.5, 5, base.tall),
    walk:
      walk.length === 2 && walk.every((n) => n >= 0 && n <= 1)
        ? (walk as [number, number])
        : base.walk,
    labels: query.get("n") !== "0",
  };
}

const DRAFT = "teetangart.city";

export function readCity(search: string): CitySettings {
  if (new URLSearchParams(search).has("at")) return fromQuery(new URLSearchParams(search));
  try {
    return fromQuery(new URLSearchParams(window.localStorage.getItem(DRAFT) ?? ""));
  } catch {
    return DEFAULT_CITY;
  }
}

export function writeCity(settings: CitySettings) {
  try {
    window.localStorage.setItem(DRAFT, toQuery(settings).toString());
  } catch {
    // Private windows may refuse; the link still works.
  }
}

export const cityLink = (settings: CitySettings) => `${SITE_URL}/city?${toQuery(settings)}`;

/** Opens a place with everything else as usual. */
export const cityPath = (spot: Spot) =>
  `/city?${toQuery({ ...DEFAULT_CITY, spot: { name: spot.name, nameKm: spot.nameKm, lat: spot.lat, lon: spot.lon, area: spot.area } })}`;
