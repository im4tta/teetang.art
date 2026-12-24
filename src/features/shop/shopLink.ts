/**
 * What a shop map holds, and how it is written into its link:
 * `/shop?s=11.55,104.92&f=11.56,104.91&n=Name&l=Landmark&p=Phone&view=3d`.
 */
import { SITE_URL } from "@/services/share/shareSheet";

export type Spot = { lat: number; lon: number };

export interface Shop {
  shop: Spot | null;
  from: Spot | null;
  name: string;
  landmark: string;
  phone: string;
  tilted: boolean;
}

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
  const text = query.toString();
  return text ? `?${text}` : "";
}

export const shopUrl = (shop: Shop) => `${SITE_URL}/shop${shopQuery(shop)}`;

/** Turn-by-turn directions to the shop, from wherever the customer is. */
export const directionsUrl = ({ lat, lon }: Spot) =>
  `https://www.google.com/maps/dir/?api=1&destination=${lat.toFixed(6)},${lon.toFixed(6)}`;
