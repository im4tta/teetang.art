/** What a town is made of, what was changed in it, and where that is kept. */
export interface Spot {
  lat: number;
  lon: number;
}
/** Metres east and south of the middle of the town. */
export type Flat = [x: number, z: number];

export type Kind = "block" | "mark" | "house" | "tower" | "tree" | "bridge";

/** How a bridge is held up: by one tower and its cables, by two, and so on; a road lies flat. */
export const STYLES = ["one", "two", "hung", "arch", "plain"] as const;
export type Style = (typeof STYLES)[number] | "road";

/** Where a thing stands and how big it is. */
export interface Shape {
  x: number;
  z: number;
  /** Degrees from east towards north that its long side is turned. */
  turn: number;
  wide: number;
  deep: number;
  high: number;
  wall?: string;
  roof?: string;
  style?: Style;
}

/** A thing as it was found on the map, or as it was put there. */
export interface Thing extends Shape {
  id: string;
  kind: Kind;
  name?: string;
  /** The outline round its own middle, along its own sides; the first ring is the outer one. */
  rings?: Flat[][];
  /** Metres above the ground where it begins. */
  base?: number;
  palm?: boolean;
}

export type Change = Partial<Shape> & { gone?: true };

/** All that was done to a town; the map itself is fetched again. */
export interface Work {
  changes: Record<string, Change>;
  added: Thing[];
}
export const NO_WORK: Work = { changes: {}, added: [] };

export interface SavedTown extends Spot {
  id: string;
  name: string;
  radius: number;
  /** When it was first built, in milliseconds; 0 before that. */
  made: number;
  approved: boolean;
  work: Work;
  picture?: string;
  /** The announced project it shows, and what tells it from another town at the same place. */
  project?: string;
  key?: string;
}

/** What an address says of a town. */
export interface Asked extends Spot {
  radius: number;
  name: string;
  project?: string;
  key?: string;
}

export const LEAST = 250;
export const MOST = 2000;
export const STEP = 50;
/** The highest a building can be made, about 200 floors. */
const TALLEST = 600;
export const FLOOR = 3.2;

export const CITIES = [
  { key: "town.pp", name: "Phnom Penh", lat: 11.5595, lon: 104.9288 },
  { key: "town.sr", name: "Siem Reap", lat: 13.3582, lon: 103.8582 },
  { key: "town.bb", name: "Battambang", lat: 13.1027, lon: 103.1985 },
  { key: "town.sv", name: "Sihanoukville", lat: 10.6095, lon: 103.5295 },
  { key: "town.kp", name: "Kampot", lat: 10.6104, lon: 104.1815 },
] as const;

const within = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

export const fitRadius = (metres: number) =>
  within(Math.round((Number.isFinite(metres) ? metres : 1000) / STEP) * STEP, LEAST, MOST);

/** Keeps sizes within what can be built. */
export function fitChange(change: Change): Change {
  const fit = { ...change };
  if (fit.high !== undefined) fit.high = within(fit.high, 1, TALLEST);
  if (fit.wide !== undefined) fit.wide = within(fit.wide, 1, 800);
  if (fit.deep !== undefined) fit.deep = within(fit.deep, 1, 800);
  if (fit.turn !== undefined) fit.turn = ((fit.turn % 360) + 360) % 360;
  return fit;
}

const WORD = /^[a-z0-9-]{1,24}$/;

/** `?c=11.55950,104.92880&r=1000&n=Name`, and `p` for a project or `k` for a plan that was sent. */
export function readTown(search: string): Asked | null {
  const query = new URLSearchParams(search);
  const [lat, lon] = (query.get("c") ?? "").split(",").map(Number);
  // The map has no poles.
  if (!query.get("c") || !(Math.abs(lat!) <= 80) || !(Math.abs(lon!) <= 180)) return null;
  const [project, key] = [query.get("p") ?? "", query.get("k") ?? ""];
  return {
    lat: lat!,
    lon: lon!,
    radius: fitRadius(Number(query.get("r") ?? 1000)),
    name: (query.get("n") ?? "").slice(0, 60),
    ...(WORD.test(project) && { project }),
    ...(WORD.test(key) && { key }),
  };
}

export function townQuery({ lat, lon, radius, name, project, key }: Asked) {
  const query = new URLSearchParams();
  if (project) query.set("p", project);
  if (key) query.set("k", key);
  if (name) query.set("n", name);
  const more = query.toString();
  return `?c=${lat.toFixed(5)},${lon.toFixed(5)}&r=${radius}${more && `&${more}`}`;
}

const KEY = "teetangart.towns.v1";

export function readTowns(): SavedTown[] {
  try {
    const towns: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(towns)
      ? (towns as SavedTown[]).filter((town) => town?.id && town.work?.changes && town.work.added)
      : [];
  } catch {
    return [];
  }
}

/** Whether there was room for them. */
export function keepTowns(towns: SavedTown[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(towns));
    return true;
  } catch {
    return false;
  }
}

/** A thing as it is now, with what was changed. */
export const shown = (thing: Thing, change?: Change): Thing => ({ ...thing, ...change });

/** Every thing that still stands, as it is now. */
export function standing(things: Thing[], { changes, added }: Work): Thing[] {
  return [...things, ...added]
    .filter(({ id }) => !changes[id]?.gone)
    .map((thing) => shown(thing, changes[thing.id]));
}

/** From the thing's own sides to the ground, and back. */
export function outward({ x, z, turn }: Shape, [along, across]: Flat): Flat {
  const [cos, sin] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)];
  return [x + along * cos + across * sin, z - along * sin + across * cos];
}
export function inward({ x, z, turn }: Shape, [east, south]: Flat): Flat {
  const [cos, sin] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)];
  const [dx, dz] = [east - x, south - z];
  return [dx * cos - dz * sin, dx * sin + dz * cos];
}
