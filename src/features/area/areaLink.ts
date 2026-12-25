/** What an area map holds: the part that goes in its link, and the part kept on this device. */
import { SITE_URL } from "@/services/share/shareSheet";
import { parseSpot } from "@/features/shop/shopLink";
import type { Kind } from "./mainPlaces";

export const RADII = [1, 2, 3, 5] as const;
export const LOOKS = ["lotus", "romdoul", "light", "krama", "night", "day"] as const;
export type Look = (typeof LOOKS)[number];
/** The styles with room for a QR code. */
export const WITH_CODE: readonly Look[] = ["romdoul", "krama"];

export interface Area {
  lat: number;
  lon: number;
  name: string;
  /** Kilometres. */
  radius: number;
  title: string;
  script: string;
  banner: string;
  look: Look;
  /** With a QR code for directions, in the styles that have room for one. */
  code: boolean;
}

/** Koh Pich, Phnom Penh: something to look at before a place is chosen. */
const START = { lat: 11.5497, lon: 104.9405 };

const TEXTS = [
  ["n", "name"],
  ["t", "title"],
  ["w", "script"],
  ["b", "banner"],
] as const;

export function readArea(search: string): Area {
  const query = new URLSearchParams(search);
  const text = (key: string) => (query.get(key) ?? "").slice(0, 60);
  const radius = Number(query.get("r"));
  return {
    ...(parseSpot(query.get("c") ?? "") ?? START),
    name: text("n"),
    title: text("t"),
    script: text("w"),
    banner: text("b"),
    radius: RADII.find((km) => km === radius) ?? 3,
    look: LOOKS.find((look) => look === query.get("look")) ?? "lotus",
    code: query.get("qr") !== "0",
  };
}

export function areaQuery(area: Partial<Area> & { lat: number; lon: number }): string {
  const query = new URLSearchParams({ c: `${area.lat.toFixed(6)},${area.lon.toFixed(6)}` });
  for (const [key, field] of TEXTS) if (area[field]) query.set(key, area[field]);
  if (area.radius && area.radius !== 3) query.set("r", String(area.radius));
  if (area.look && area.look !== "lotus") query.set("look", area.look);
  if (area.code === false) query.set("qr", "0");
  return `?${query}`;
}

export const areaUrl = (area: Area) => `${SITE_URL}/area${areaQuery(area)}`;

/** What the owner changed about a place; `me` is the project itself. */
export interface Edit {
  on?: boolean;
  name?: string;
  /** A small picture, as a data URL. */
  photo?: string;
  /** Moved from where it stands, in shares of the picture's width. */
  dx?: number;
  dy?: number;
}

export interface AddedPlace {
  id: string;
  name: string;
  kind: Kind;
  lat: number;
  lon: number;
}

export interface Changes {
  edits: Record<string, Edit>;
  added: AddedPlace[];
}

export const NO_CHANGES: Changes = { edits: {}, added: [] };
const KEY = "teetangart.area.v1";
const spotKey = ({ lat, lon }: { lat: number; lon: number }) =>
  `${lat.toFixed(5)},${lon.toFixed(5)}`;

/** Changes belong to one spot: another project starts afresh. */
export function readChanges(area: Area): Changes {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "null") as
      (Changes & { at: string }) | null;
    if (kept?.at === spotKey(area)) return { edits: kept.edits, added: kept.added };
  } catch {
    // Unreadable or no storage: start afresh.
  }
  return NO_CHANGES;
}

/** False when the device has no room for the pictures. */
export function keepChanges(area: Area, changes: Changes): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify({ at: spotKey(area), ...changes }));
    return true;
  } catch {
    return false;
  }
}
