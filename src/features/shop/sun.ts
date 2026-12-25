/** Where the sun and the moon stand, and the colours of the sky they make. */

/** Degrees: azimuth clockwise from north, altitude above the horizon. */
export interface Aloft {
  azimuth: number;
  altitude: number;
}

const RAD = Math.PI / 180;
const sin = (degrees: number) => Math.sin(degrees * RAD);
const cos = (degrees: number) => Math.cos(degrees * RAD);
/** How far the Earth's axis leans. */
const LEAN = 23.4397;

/** From a place among the stars (ecliptic degrees) to a place above this spot. */
function above(days: number, lat: number, lon: number, length: number, breadth: number): Aloft {
  const rise = Math.atan2(
    sin(length) * cos(LEAN) - Math.tan(breadth * RAD) * sin(LEAN),
    cos(length),
  );
  const tip = Math.asin(sin(breadth) * cos(LEAN) + cos(breadth) * sin(LEAN) * sin(length));
  const hour = (280.16 + 360.9856235 * days + lon) * RAD - rise;
  const altitude = Math.asin(sin(lat) * Math.sin(tip) + cos(lat) * Math.cos(tip) * Math.cos(hour));
  const azimuth = Math.atan2(Math.sin(hour), Math.cos(hour) * sin(lat) - Math.tan(tip) * cos(lat));
  return { azimuth: (azimuth / RAD + 540) % 360, altitude: altitude / RAD };
}

/** To about a third of a degree for the sun and a degree for the moon: finer than a phone shows. */
export function skyAt(time: number, lat: number, lon: number) {
  const days = time / 86_400_000 + 2440587.5 - 2451545;
  const mean = 357.5291 + 0.98560028 * days;
  const sunLength =
    mean + 1.9148 * sin(mean) + 0.02 * sin(2 * mean) + 0.0003 * sin(3 * mean) + 102.9372 + 180;
  const moonLength = 218.316 + 13.176396 * days + 6.289 * sin(134.963 + 13.064993 * days);
  return {
    sun: above(days, lat, lon, sunLength, 0),
    moon: above(days, lat, lon, moonLength, 5.128 * sin(93.272 + 13.22935 * days)),
    /** 0 new, 0.5 full, 1 new again. */
    phase: ((((moonLength - sunLength) % 360) + 360) % 360) / 360,
  };
}

/** Hours the clocks are ahead of UTC there, near enough: seven for Cambodia. */
const ahead = (lon: number) => Math.round(lon / 15);

export function hourAt(time: number, lon: number) {
  return (((time / 3_600_000 + ahead(lon)) % 24) + 24) % 24;
}

/** The same day there, at this hour. */
export const atHour = (time: number, lon: number, hour: number) =>
  time + (hour - hourAt(time, lon)) * 3_600_000;

type Colour = [number, number, number];

interface Shade {
  /** The sun's altitude these belong to. */
  at: number;
  top: Colour;
  low: Colour;
  /** Laid over the ground, `dark` thick. */
  cast: Colour;
  dark: number;
  building: Colour;
}

const SHADES: Shade[] = [
  {
    at: -14,
    top: [5, 9, 24],
    low: [19, 29, 62],
    cast: [7, 14, 44],
    dark: 0.72,
    building: [52, 62, 98],
  },
  {
    at: -6,
    top: [24, 36, 86],
    low: [196, 104, 92],
    cast: [18, 24, 66],
    dark: 0.55,
    building: [84, 84, 118],
  },
  {
    at: 0,
    top: [62, 102, 170],
    low: [252, 176, 104],
    cast: [200, 96, 50],
    dark: 0.2,
    building: [214, 178, 152],
  },
  {
    at: 8,
    top: [66, 138, 214],
    low: [222, 232, 236],
    cast: [255, 190, 110],
    dark: 0.05,
    building: [232, 222, 206],
  },
  {
    at: 25,
    top: [44, 124, 216],
    low: [212, 233, 248],
    cast: [255, 255, 255],
    dark: 0,
    building: [234, 229, 219],
  },
];

/** Plaster, ochre, brick, sea green, blue and grey: how much of each colour the paint gives back. */
const PAINTS: Colour[] = [
  [1, 1, 1],
  [1.06, 0.98, 0.82],
  [1.02, 0.86, 0.76],
  [0.88, 0.99, 0.95],
  [0.87, 0.95, 1.06],
  [0.93, 0.93, 0.95],
];

const css = (colour: Colour) =>
  `rgb(${colour.map((value) => Math.min(255, Math.round(value))).join(" ")})`;

export function shadeAt(altitude: number) {
  const after = SHADES.findIndex((shade) => shade.at >= altitude);
  const b = SHADES[after < 0 ? SHADES.length - 1 : after]!;
  const a = after > 0 ? SHADES[after - 1]! : b;
  const part = a === b ? 0 : (altitude - a.at) / (b.at - a.at);
  const mix = (from: number, to: number) => from + (to - from) * part;
  const mixed = (key: "top" | "low" | "cast" | "building") =>
    a[key].map((value, i) => mix(value, b[key][i]!)) as Colour;
  const blend = (key: "top" | "low" | "cast") => css(mixed(key));
  const plaster = mixed("building");
  return {
    top: blend("top"),
    low: blend("low"),
    cast: blend("cast"),
    /** Each paint a house can have, in this light. */
    walls: PAINTS.map((paint) => css(plaster.map((value, i) => value * paint[i]!) as Colour)),
    dark: mix(a.dark, b.dark),
    night: altitude < -4,
  };
}
