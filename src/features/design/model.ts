/** What a design in the Studio is made of. Lengths are in units: every page is 1080 wide. */
import type { Kind } from "@/features/area/mainPlaces";
import type { Drawing } from "./drawings";

export const WIDE = 1080;

export const SIZES = {
  square: { h: 1080, pixels: 2160, cm: [20, 20] },
  post: { h: 1350, pixels: 2160, cm: [20, 25] },
  story: { h: 1920, pixels: 1620, cm: [18, 32] },
  wide: { h: 608, pixels: 2880, cm: [32, 18] },
  a4: { h: 1527, pixels: 2480, cm: [21, 29.7] },
  a4wide: { h: 764, pixels: 3508, cm: [29.7, 21] },
} as const;
export type Size = keyof typeof SIZES;

export const OUTLINES = [
  "rect",
  "round",
  "pill",
  "circle",
  "arch",
  "romdoul",
  "lotus",
  "temple",
  "diamond",
  "hexagon",
  "star",
  "heart",
  "ribbon",
  "line",
] as const;
export type Outline = (typeof OUTLINES)[number];

/** An empty colour is none at all. */
interface Base {
  id: string;
  /** The middle. */
  x: number;
  y: number;
  w: number;
  /** Text and lists are as tall as their lines instead. */
  h: number;
  /** Degrees, clockwise. */
  turn: number;
  /** 0 to 1. */
  opacity: number;
  shadow: boolean;
  locked?: boolean;
  hidden?: boolean;
}

interface Lettering {
  font: string;
  px: number;
  color: string;
}

export interface TextItem extends Base, Lettering {
  type: "text";
  text: string;
  align: "left" | "center" | "right";
  bold: boolean;
  italic: boolean;
  /** Between letters, in units. */
  spacing: number;
  /** Height of a line, in letter sizes. */
  line: number;
  edge: string;
}

export interface ShapeItem extends Base {
  type: "shape";
  outline: Outline;
  fill: string;
  /** The other end of a blend. */
  fill2: string;
  edge: string;
  edgeWidth: number;
}

export interface ImageItem extends Base {
  type: "image";
  /** A data URL; empty until a photo is chosen. */
  photo: string;
  outline: Outline;
  /** Shows the whole photo rather than filling the shape. */
  whole: boolean;
  edge: string;
  edgeWidth: number;
}

export interface IconItem extends Base {
  type: "icon";
  icon: Drawing;
  color: string;
}

export interface GroundColors {
  land: string;
  green: string;
  building: string;
  water: string;
  small: string;
  big: string;
}

export interface MapItem extends Base {
  type: "map";
  outline: Outline;
  colors: GroundColors;
  edge: string;
  edgeWidth: number;
  /** The places nearby: by name, by the numbers of the list, or not at all. */
  marks: "names" | "numbers" | "none";
  px: number;
  ink: string;
  accent: string;
  ring: boolean;
}

export interface ListItem extends Base, Lettering {
  type: "list";
  accent: string;
  numbered: boolean;
  far: boolean;
}

export interface CodeItem extends Base {
  type: "code";
  /** Opens directions to the place when empty. */
  link: string;
}

export type Item = TextItem | ShapeItem | ImageItem | IconItem | MapItem | ListItem | CodeItem;
/** A change to any one item. */
export type Part = Partial<
  Omit<TextItem, "type"> &
    Omit<ShapeItem, "type"> &
    Omit<ImageItem, "type"> &
    Omit<IconItem, "type"> &
    Omit<MapItem, "type"> &
    Omit<ListItem, "type"> &
    Omit<CodeItem, "type">
>;

export const PATTERNS = ["none", "dots", "krama", "romdoul", "waves"] as const;

export interface Design {
  name: string;
  size: Size;
  color: string;
  color2: string;
  pattern: (typeof PATTERNS)[number];
  patternColor: string;
  /** The place all of it is about. */
  lat: number;
  lon: number;
  place: string;
  radius: number;
  /** What the owner changed about the places nearby. */
  near: Record<string, { on?: boolean; name?: string }>;
  /** From the bottom up. */
  items: Item[];
  /** The owner's own fonts, as data URLs. */
  fonts: { name: string; data: string }[];
}

/** A place nearby, ready to draw. */
export interface Near {
  id: string;
  name: string;
  kind: Kind;
  far: string;
  lat: number;
  lon: number;
}

export const GROUNDS: Record<string, GroundColors> = {
  paper: {
    land: "#f6f1e7",
    green: "#dbe6c9",
    building: "#eae2d3",
    water: "#9fd0df",
    small: "#ffffff",
    big: "#f2c46d",
  },
  night: {
    land: "#1b2036",
    green: "#22323b",
    building: "#262c45",
    water: "#17627f",
    small: "#39405c",
    big: "#e0a24a",
  },
  romdoul: {
    land: "#fdf5dc",
    green: "#dbe5bd",
    building: "#f3e4bf",
    water: "#6fa79b",
    small: "#ecd9a4",
    big: "#dfa93f",
  },
  lotus: {
    land: "#fff3e4",
    green: "#e3ebcf",
    building: "#fbe3d3",
    water: "#2f8f83",
    small: "#f6cdbb",
    big: "#e8718f",
  },
  ink: {
    land: "#ffffff",
    green: "#f1f1f1",
    building: "#e4e4e4",
    water: "#c9ced4",
    small: "#c4c4c4",
    big: "#1d1d1f",
  },
  sea: {
    land: "#0f3b46",
    green: "#175049",
    building: "#174b57",
    water: "#6cd0cf",
    small: "#2b6a74",
    big: "#ffd9a0",
  },
};

let count = 0;
export const newId = () => `${Date.now().toString(36)}-${(count++).toString(36)}`;

const base = (x: number, y: number, w: number, h: number): Base => ({
  id: newId(),
  x,
  y,
  w,
  h,
  turn: 0,
  opacity: 1,
  shadow: false,
});

type Rest<T extends Item> = Partial<Omit<T, "type" | "id">>;

export const text = (
  words: string,
  x: number,
  y: number,
  w: number,
  px: number,
  part: Rest<TextItem> = {},
): TextItem => ({
  ...base(x, y, w, px),
  type: "text",
  text: words,
  font: "Inter",
  px,
  color: "#1b1a17",
  align: "center",
  bold: true,
  italic: false,
  spacing: 0,
  line: 1.2,
  edge: "",
  ...part,
});

export const shape = (
  outline: Outline,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  part: Rest<ShapeItem> = {},
): ShapeItem => ({
  ...base(x, y, w, h),
  type: "shape",
  outline,
  fill,
  fill2: "",
  edge: "",
  edgeWidth: 6,
  ...part,
});

export const image = (
  outline: Outline,
  x: number,
  y: number,
  w: number,
  h: number,
  part: Rest<ImageItem> = {},
): ImageItem => ({
  ...base(x, y, w, h),
  type: "image",
  photo: "",
  outline,
  whole: false,
  edge: "",
  edgeWidth: 8,
  ...part,
});

export const icon = (
  name: Drawing,
  x: number,
  y: number,
  side: number,
  color: string,
): IconItem => ({ ...base(x, y, side, side), type: "icon", icon: name, color });

export const mapItem = (
  outline: Outline,
  x: number,
  y: number,
  w: number,
  h: number,
  ground: keyof typeof GROUNDS,
  part: Rest<MapItem> = {},
): MapItem => ({
  ...base(x, y, w, h),
  type: "map",
  outline,
  colors: GROUNDS[ground]!,
  edge: "#ffffff",
  edgeWidth: 10,
  marks: "names",
  px: 22,
  ink: "#26303f",
  accent: "#c0392b",
  ring: false,
  ...part,
});

export const list = (
  x: number,
  y: number,
  w: number,
  px: number,
  part: Rest<ListItem> = {},
): ListItem => ({
  ...base(x, y, w, px),
  type: "list",
  font: "Inter",
  px,
  color: "#26303f",
  accent: "#c0392b",
  numbered: true,
  far: true,
  ...part,
});

export const code = (x: number, y: number, side: number): CodeItem => ({
  ...base(x, y, side, side),
  type: "code",
  link: "",
});

/** The same design on another page: everything keeps its size and its share of the height. */
export function resized(design: Design, size: Size): Design {
  const by = SIZES[size].h / SIZES[design.size].h;
  return {
    ...design,
    size,
    items: design.items.map((item) => {
      // What covers the page goes on covering it.
      const full = item.w >= WIDE && item.h >= SIZES[design.size].h;
      return { ...item, y: item.y * by, h: full ? item.h * by : item.h };
    }),
  };
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const TYPES = ["text", "shape", "image", "icon", "map", "list", "code"];
const isPhoto = (url: unknown) => typeof url === "string" && /^(data:image\/|$)/.test(url);

/** A design from a file someone sent: null unless it is one. */
export function readDesign(json: string): Design | null {
  let made: unknown;
  try {
    made = JSON.parse(json);
  } catch {
    return null;
  }
  if (!isObject(made) || !isObject(made.design)) return null;
  const design = made.design;
  const numbers = (from: Record<string, unknown>, keys: string[]) =>
    keys.every((key) => Number.isFinite(from[key]));
  const good =
    typeof design.name === "string" &&
    typeof design.place === "string" &&
    typeof design.color === "string" &&
    Object.keys(SIZES).includes(String(design.size)) &&
    numbers(design, ["lat", "lon", "radius"]) &&
    isObject(design.near) &&
    Array.isArray(design.fonts) &&
    design.fonts.every((font) => isObject(font) && /^data:/.test(String(font.data))) &&
    Array.isArray(design.items) &&
    design.items.every(
      (item) =>
        isObject(item) &&
        TYPES.includes(String(item.type)) &&
        typeof item.id === "string" &&
        numbers(item, ["x", "y", "w", "h", "turn", "opacity"]) &&
        (item.type !== "text" ||
          (typeof item.text === "string" && numbers(item, ["px", "line"]))) &&
        (item.type !== "map" || isObject(item.colors)) &&
        // Only pictures that came with the file, never one fetched from elsewhere.
        (item.type !== "image" || isPhoto(item.photo)),
    );
  return good ? (design as unknown as Design) : null;
}
