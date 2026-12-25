/**
 * What a shop map holds, and how it is written into its link:
 * `/shop?s=11.55,104.92&f=11.56,104.91&n=Name&l=Landmark&p=Phone&view=3d`,
 * with `v` for points the way goes by, `r=free` when it is drawn by hand,
 * `i` for the shop's icon and `c` for what drives there.
 */
import { SITE_URL } from "@/services/share/shareSheet";

export type Spot = { lat: number; lon: number };

/** What travels the way in the preview. */
export const RIDES = ["tuktuk", "moto", "car", "walk"] as const;
export type Ride = (typeof RIDES)[number];

/** Drawings a shop can put on its pin. */
export const SHOP_ICONS = [
  "store",
  "coffee",
  "utensils",
  "shopping-bag",
  "bed-double",
  "house",
  "building-2",
  "landmark",
  "car",
  "dumbbell",
  "gift",
  "heart",
] as const;
export type ShopIcon = (typeof SHOP_ICONS)[number];

/** OSRM's open server takes a hundred; this keeps the link short enough to send. */
export const MOST_VIA = 20;

export interface Shop {
  shop: Spot | null;
  from: Spot | null;
  name: string;
  landmark: string;
  phone: string;
  tilted: boolean;
  /** Points the way is led through, from the landmark to the shop. */
  via: Spot[];
  /** Straight from point to point, for lanes no map knows. */
  free: boolean;
  icon: ShopIcon;
  ride: Ride;
}

const oneOf = <T extends string>(list: readonly T[], value: string | null): T =>
  list.find((item) => item === value) ?? list[0]!;

const isSpot = (lat: number, lon: number) =>
  Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 85 && Math.abs(lon) <= 180;

/**
 * Coordinates typed or pasted: "11.5564, 104.9282", or a full Google Maps link.
 * A link holds both the pin (`!3d…!4d…`) and the middle of the screen (`@…`):
 * the pin wins. Short `maps.app.goo.gl` links hold neither.
 */
export function parseSpot(text: string): Spot | null {
  const value = text.trim();
  const number = String.raw`(-?\d{1,3}(?:\.\d+)?)`;
  const pair = `${number}\\s*(?:,|%2C)\\s*\\+?${number}`;
  const patterns = /^https?:/i.test(value)
    ? [`!3d${number}!4d${number}`, `[?&](?:q|query|destination|ll)=${pair}`, `@${pair}`]
    : [`^${pair}$`];
  for (const pattern of patterns) {
    const found = value.match(new RegExp(pattern));
    if (!found) continue;
    const lat = Number(found[1]);
    const lon = Number(found[2]);
    if (isSpot(lat, lon)) return { lat, lon };
  }
  return null;
}

const write = ({ lat, lon }: Spot) => `${lat.toFixed(6)},${lon.toFixed(6)}`;

export function readShop(search: string): Shop {
  const query = new URLSearchParams(search);
  return {
    shop: parseSpot(query.get("s") ?? ""),
    from: parseSpot(query.get("f") ?? ""),
    name: (query.get("n") ?? "").slice(0, 60),
    landmark: (query.get("l") ?? "").slice(0, 60),
    phone: (query.get("p") ?? "").slice(0, 40),
    tilted: query.get("view") === "3d",
    via: (query.get("v") ?? "")
      .split(";")
      .slice(0, MOST_VIA)
      .flatMap((text) => parseSpot(text) ?? []),
    free: query.get("r") === "free",
    icon: oneOf(SHOP_ICONS, query.get("i")),
    ride: oneOf(RIDES, query.get("c")),
  };
}

export function shopQuery(shop: Shop): string {
  const query = new URLSearchParams();
  if (shop.shop) query.set("s", write(shop.shop));
  if (shop.from) query.set("f", write(shop.from));
  if (shop.name) query.set("n", shop.name);
  if (shop.landmark) query.set("l", shop.landmark);
  if (shop.phone) query.set("p", shop.phone);
  if (shop.tilted) query.set("view", "3d");
  if (shop.via.length) query.set("v", shop.via.map(write).join(";"));
  if (shop.free) query.set("r", "free");
  if (shop.icon !== SHOP_ICONS[0]) query.set("i", shop.icon);
  if (shop.ride !== RIDES[0]) query.set("c", shop.ride);
  const text = query.toString();
  return text ? `?${text}` : "";
}

export const shopUrl = (shop: Shop) => `${SITE_URL}/shop${shopQuery(shop)}`;

/** Turn-by-turn directions to the shop, from wherever the customer is. */
export const directionsUrl = ({ lat, lon }: Spot) =>
  `https://www.google.com/maps/dir/?api=1&destination=${lat.toFixed(6)},${lon.toFixed(6)}`;
