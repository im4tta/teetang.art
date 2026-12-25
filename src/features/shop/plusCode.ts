/**
 * Plus Codes (Open Location Code): "7P3QHW3C+XX" holds a place by itself, and
 * "HW3C+XX Phnom Penh", as Google Maps copies it, is the one nearest that town.
 */
import type { Spot } from "./shopLink";

const DIGITS = "23456789CFGHJMPQRVWX";
/** Digits before the plus of a whole code. */
const WHOLE = 8;

export interface PlusCode {
  code: string;
  /** The town written after a short code; without one it is near wherever the map is. */
  town: string;
  whole: boolean;
}

export function readPlusCode(text: string): PlusCode | null {
  const value = text
    .trim()
    .replace(/^https?:\/\/(?:www\.)?plus\.codes\//i, "")
    .replace(/%2B/i, "+");
  const found = value.match(/^([2-9CFGHJMPQRVWX]{4,8})\+([2-9CFGHJMPQRVWX]{2,7})(?:[\s,]+(.*))?$/i);
  if (!found || found[1]!.length % 2) return null;
  const code = `${found[1]}+${found[2]}`.toUpperCase();
  const whole = found[1]!.length === WHOLE;
  // The world ends at the ninth and the eighteenth digit.
  if (whole && (DIGITS.indexOf(code[0]!) > 8 || DIGITS.indexOf(code[1]!) > 17)) return null;
  return { code, town: (found[3] ?? "").trim(), whole };
}

/** The middle of the square a whole code stands for. */
function decode(code: string): Spot {
  const digits = [...code.replace("+", "")].map((digit) => DIGITS.indexOf(digit));
  let [lat, lon] = [-90, -180];
  let [high, wide] = [400, 400];
  digits.forEach((digit, index) => {
    if (index >= 10) {
      // From the eleventh on, each digit is one of five rows by four columns.
      high /= 5;
      wide /= 4;
      lat += Math.floor(digit / 4) * high;
      lon += (digit % 4) * wide;
    } else if (index % 2 === 0) {
      high /= 20;
      lat += digit * high;
    } else {
      wide /= 20;
      lon += digit * wide;
    }
  });
  return { lat: lat + high / 2, lon: lon + wide / 2 };
}

export function plusCodeSpot({ code, whole }: PlusCode, near: Spot): Spot {
  if (whole) return decode(code);
  // The digits left out are those of the town, or of the square beside it when that is nearer.
  const missing = WHOLE - code.indexOf("+");
  let start = "";
  let step = 400;
  for (let i = 0; i < missing; i += 2) {
    step /= 20;
    start += DIGITS[Math.floor((near.lat + 90) / step + 1e-9) % 20]!;
    start += DIGITS[Math.floor((near.lon + 180) / step + 1e-9) % 20]!;
  }
  const spot = decode(start + code);
  const nearest = (value: number, wanted: number) =>
    value + Math.round((wanted - value) / step) * step;
  return { lat: nearest(spot.lat, near.lat), lon: nearest(spot.lon, near.lon) };
}
