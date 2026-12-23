/** What City Layers knows about one piece of a city: a district, a commune or a circle. */
import type { PlateBounds } from "../plate/geo";
import type { Shape } from "./shape";

/** Samples per side of the ground, rain, view and shade grids. */
export const GRID = 256;
/** Samples per side of the finer grid of everything that stands on the ground. */
export const fineFor = (sizeM: number) => (sizeM <= 2500 ? 512 : 1024);

/** Where a building's height comes from: mapped, measured from space, or guessed from its size. */
export type HeightFrom = "mapped" | "measured" | "guess";

export interface Building {
  /** Outer ring then holes, each as u, v pairs (0..1 from the west and north). */
  rings: number[][];
  u: number;
  v: number;
  height: number;
  from: HeightFrom;
}

export interface Street {
  /** End nodes. */
  a: number;
  b: number;
  /** Ground length in metres. */
  length: number;
  /** Its middle is within the outline. */
  inside: boolean;
  kind: StreetKind;
  line: number[];
  name: string;
}
export const STREET_KINDS = ["main", "middle", "small", "foot"] as const;
export type StreetKind = (typeof STREET_KINDS)[number];

export const PLACE_KINDS = ["food", "shops", "learning", "health", "faith", "other"] as const;
export type PlaceKind = (typeof PLACE_KINDS)[number];

export interface CityPlace {
  u: number;
  v: number;
  kind: PlaceKind;
  name: string;
}

export interface CityData {
  bounds: PlateBounds;
  /** Where it is cut. */
  shape: Shape;
  /** Samples per side of `canopy` and the shade. */
  fine: number;
  areaKm2: number;
  /** Ground height, GRID × GRID, metres. */
  ground: Float32Array;
  /** Distance between the real height samples behind `ground`, in metres. */
  groundStep: number;
  buildings: Building[];
  /** Buildings too small to matter at this size, left out to keep the model light. */
  leftOut: number;
  /** Street corners, u and v pairs. */
  nodes: Float32Array;
  streets: Street[];
  greens: number[][][];
  waters: number[][][];
  /** Rivers and canals mapped as lines. */
  streams: number[][];
  /** Trees to draw: where, and their height in metres. */
  trees: [number, number, number][];
  /** All trees found; more than are drawn when there are very many. */
  treeCount: number;
  /** Tree height in metres, `fine` × `fine`; null where nobody has measured it. */
  canopy: Float32Array | null;
  /** People living there; null when unknown. */
  people: number | null;
  places: CityPlace[];
  /** Data that did not arrive and may on another try. */
  missing: string[];
  /** Credits for the data in use. */
  credits: string[];
}

export interface Rain {
  /** Water depth in metres, GRID × GRID. */
  depth: Float32Array;
  /** Water against each building: 0 dry, 1 a little, 2 more, 3 most. */
  buildings: Uint8Array;
  counts: [number, number, number, number];
}
/** Depths, in metres, where a little water becomes more, and more becomes most. */
export const RAIN_STEPS = [0.05, 0.15, 0.3] as const;

export interface Openness {
  /** Longest straight view in metres, GRID × GRID; -1 inside buildings. */
  view: Float32Array;
  /** Share of the sky in sight, 0..1; -1 inside buildings. */
  sky: Float32Array;
  meanSky: number;
  longest: number;
}

export interface Shade {
  /** 1 in shade, `fine` × `fine`. */
  mask: Uint8Array;
  /** Share of each street in shade, 0..1. */
  streets: Float32Array;
  /** Share of all street length in shade. */
  share: number;
  /** Height of the sun above the horizon, degrees. */
  sun: number;
}

/** How often each street lies on the shortest way: 0 (rarely) to 4 (main routes). */
export type Routes = Uint8Array;

export interface Walk {
  /** Minutes on foot to the middle of each street; Infinity when it cannot be reached. */
  minutes: Float32Array;
  /** Places within 5, 10 and 15 minutes, by kind. */
  reach: Record<PlaceKind, [number, number, number]>;
}

/** Ground heights from edge to edge, and how far apart they were measured. */
export interface Heights {
  heights: Float32Array;
  size: number;
  step: number;
}

export type CityJob =
  | { type: "load"; key: string; turn: number; bounds: PlateBounds; shape: Shape }
  /** The heights for the load of the same turn; null when they could not be had. */
  | { type: "ground"; turn: number; ground: Heights | null }
  | { type: "open-pack"; key: string; url: string }
  | { type: "rain"; key: string; mm: number }
  | { type: "open"; key: string }
  | { type: "shade"; key: string; hour: number; month: number }
  | { type: "routes"; key: string }
  | { type: "walk"; key: string; u: number; v: number };

/** A city with what is said about its ground and border. */
export interface Ready {
  data: CityData;
  /** Credit for the ground heights. */
  elevation: string;
  /** The border is only roughly known. */
  rough: boolean;
}
