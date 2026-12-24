/**
 * Buildings, streets, water, greenery and places from Overture Maps: one open
 * map of the world joining OpenStreetMap with footprints that Google and
 * Microsoft traced from satellite images. Read tile by tile straight from its
 * public bucket.
 */
import { PMTiles } from "pmtiles";
import { classifyRings, VectorTile, type VectorTileFeature } from "@mapbox/vector-tile";
import PbfReader from "pbf";
import { coveringTiles, wrapTileX, type PlateBounds } from "../plate/geo";
import { isInside, type Shape } from "./shape";
import type { Building, CityPlace, PlaceKind, StreetKind } from "./types";

const BUCKET = "https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com";
type SetName = "buildings" | "transportation" | "base" | "places";
const ZOOM: Record<SetName, number> = { buildings: 14, transportation: 14, base: 13, places: 14 };
/** Streets just outside the outline still carry traffic through it. */
const STREET_MARGIN = 0.2;

/** Old releases are deleted after about two months, so the newest is looked up. */
let release: Promise<string> | null = null;
function newestRelease(): Promise<string> {
  release ??= fetch(`${BUCKET}/?list-type=2&prefix=tiles/&delimiter=/`)
    .then((response) => {
      if (!response.ok) throw new Error(`overture-${response.status}`);
      return response.text();
    })
    .then((list) => {
      const names = [...list.matchAll(/<Prefix>tiles\/(\d{4}-\d\d-\d\d\.\d+)\/</g)].map(
        (m) => m[1],
      );
      if (!names.length) throw new Error("overture-empty");
      return names.sort().reverse()[0];
    })
    .catch((error) => {
      release = null;
      throw error;
    });
  return release;
}

const archives = new Map<string, PMTiles>();
async function archive(set: SetName): Promise<PMTiles> {
  const url = `${BUCKET}/tiles/${await newestRelease()}/${set}.pmtiles`;
  let found = archives.get(url);
  if (!found) archives.set(url, (found = new PMTiles(url)));
  return found;
}

interface Tile {
  layers: VectorTile["layers"];
  /** Tile units → u, v. */
  place(x: number, y: number): [number, number];
}

export async function loadTiles(set: SetName, bounds: PlateBounds, margin = 0): Promise<Tile[]> {
  const span = bounds.x1 - bounds.x0;
  const wide = {
    ...bounds,
    x0: bounds.x0 - span * margin,
    x1: bounds.x1 + span * margin,
    y0: bounds.y0 - span * margin,
    y1: bounds.y1 + span * margin,
  };
  const zoom = ZOOM[set];
  const n = 2 ** zoom;
  const source = await archive(set);
  const tiles = await Promise.all(
    coveringTiles(wide, zoom).map(async ([x, y]) => {
      const answer = await source.getZxy(zoom, wrapTileX(x, zoom), y);
      if (!answer) return null;
      const { layers } = new VectorTile(new PbfReader(new Uint8Array(answer.data)));
      return {
        layers,
        place: (px: number, py: number): [number, number] => [
          ((x + px / 4096) / n - bounds.x0) / span,
          ((y + py / 4096) / n - bounds.y0) / span,
        ],
      };
    }),
  );
  return tiles.filter((tile) => tile !== null);
}

export function* features(tiles: Tile[], layer: string): Generator<[VectorTileFeature, Tile]> {
  for (const tile of tiles) {
    const found = tile.layers[layer];
    if (!found) continue;
    for (let k = 0; k < found.length; k++) yield [found.feature(k), tile];
  }
}

const POLYGON = 3;
const LINE = 2;
const POINT = 1;

const flat = (line: { x: number; y: number }[], tile: Tile) => {
  const out: number[] = [];
  for (const { x, y } of line) out.push(...tile.place(x, y));
  return out;
};

/** Polygons that touch the square, each as an outer ring and its holes. */
function polygonsOf(feature: VectorTileFeature, tile: Tile): number[][][] {
  return classifyRings(feature.loadGeometry())
    .map((polygon) => polygon.map((ring) => flat(ring, tile)))
    .filter(([outer]) => {
      let [w, e, n, s] = [1, 0, 1, 0];
      for (let k = 0; k < outer.length; k += 2) {
        w = Math.min(w, outer[k]);
        e = Math.max(e, outer[k]);
        n = Math.min(n, outer[k + 1]);
        s = Math.max(s, outer[k + 1]);
      }
      return e > 0 && w < 1 && s > 0 && n < 1;
    });
}

/** Signed area and middle of a ring. */
export function ringMiddle(ring: number[]): { area: number; u: number; v: number } {
  let area = 0;
  let u = 0;
  let v = 0;
  const [ou, ov] = ring;
  for (let k = 0; k < ring.length; k += 2) {
    const next = (k + 2) % ring.length;
    const [ax, ay] = [ring[k] - ou, ring[k + 1] - ov];
    const [bx, by] = [ring[next] - ou, ring[next + 1] - ov];
    const cross = ax * by - bx * ay;
    area += cross;
    u += (ax + bx) * cross;
    v += (ay + by) * cross;
  }
  if (Math.abs(area) < 1e-14) return { area: 0, u: ou, v: ov };
  return { area: area / 2, u: ou + u / (3 * area), v: ov + v / (3 * area) };
}

const FLOOR_M = 3.2;

/** Heights here are only those people mapped; the rest are 0 and filled in later. */
export async function loadBuildings(bounds: PlateBounds): Promise<Building[]> {
  const tiles = await loadTiles("buildings", bounds);
  const seen = new Map<string, { building: Building; area: number }>();
  for (const [feature, tile] of features(tiles, "building")) {
    if (feature.type !== POLYGON) continue;
    const { id, height, num_floors, is_underground } = feature.properties;
    if (is_underground === true) continue;
    polygonsOf(feature, tile).forEach((rings, part) => {
      const { area, u, v } = ringMiddle(rings[0]);
      // Those outside the outline still hide the ground from the survey and cast shade.
      if (!area || !inSquare(u, v)) return;
      const mapped = Number(height) || Number(num_floors) * FLOOR_M || 0;
      const key = `${id}/${part}`;
      // A building on a tile's edge comes twice; the larger piece is the whole one.
      const known = seen.get(key);
      if (known && known.area >= Math.abs(area)) return;
      seen.set(key, {
        area: Math.abs(area),
        building: { rings, u, v, height: mapped, from: mapped ? "mapped" : "guess" },
      });
    });
  }
  return [...seen.values()].map(({ building }) => building);
}

const KIND_OF_ROAD: Record<string, StreetKind> = {
  motorway: "main",
  trunk: "main",
  primary: "main",
  secondary: "middle",
  tertiary: "middle",
  footway: "foot",
  path: "foot",
  steps: "foot",
  pedestrian: "foot",
  cycleway: "foot",
  bridleway: "foot",
};
/** Lines beside or inside something else, which would double or clutter the streets. */
const NOT_STREETS = new Set([
  "sidewalk",
  "crosswalk",
  "parking_aisle",
  "driveway",
  "cycle_crossing",
]);

export interface RoadLine {
  line: number[];
  kind: StreetKind;
  name: string;
}

export async function loadRoads(bounds: PlateBounds): Promise<RoadLine[]> {
  const tiles = await loadTiles("transportation", bounds, STREET_MARGIN);
  const roads: RoadLine[] = [];
  // The map thins out points on straight lines, junctions included, so they are put back.
  const junctions = new Map<string, { x: number; y: number }>();
  const inTile = (id: unknown, tile: Tile) => `${tiles.indexOf(tile)}/${String(id)}`;
  for (const [feature, tile] of features(tiles, "connector")) {
    if (feature.type !== POINT) continue;
    junctions.set(inTile(feature.properties.id, tile), feature.loadGeometry()[0][0]);
  }
  for (const [feature, tile] of features(tiles, "segment")) {
    const { subtype, subclass } = feature.properties;
    const type = String(feature.properties.class ?? "");
    if (feature.type !== LINE || (subtype && subtype !== "road")) continue;
    if (NOT_STREETS.has(String(subclass))) continue;
    const kind = KIND_OF_ROAD[type] ?? "small";
    const name = String(feature.properties["@name"] ?? "");
    let meets: { connector_id: string }[] = [];
    try {
      meets = JSON.parse(String(feature.properties.connectors ?? "[]"));
    } catch {
      // A street without its junctions still draws.
    }
    const points = meets
      .map(({ connector_id }) => junctions.get(inTile(connector_id, tile)))
      .filter((point) => !!point);
    for (const line of feature.loadGeometry()) {
      for (const piece of insideTile(withPoints(line, points)))
        roads.push({ line: flat(piece, tile), kind, name });
    }
  }
  return roads;
}

/** The line with each point put where it passes closest, unless it is there already. */
function withPoints(line: { x: number; y: number }[], points: { x: number; y: number }[]) {
  const out = line.map(({ x, y }) => ({ x, y }));
  for (const point of points) {
    let best = 0;
    let least = Infinity;
    for (let k = 1; k < out.length; k++) {
      const [a, b] = [out[k - 1], out[k]];
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const long = dx * dx + dy * dy;
      const t = long
        ? Math.min(1, Math.max(0, ((point.x - a.x) * dx + (point.y - a.y) * dy) / long))
        : 0;
      const d = Math.hypot(a.x + dx * t - point.x, a.y + dy * t - point.y);
      if (d < least) [least, best] = [d, k];
    }
    // Farther off than rounding explains: it belongs to a part cut away at the tile's edge.
    if (least > 3) continue;
    const [a, b] = [out[best - 1], out[best]];
    if (Math.hypot(a.x - point.x, a.y - point.y) < 1.5) out[best - 1] = { ...point };
    else if (Math.hypot(b.x - point.x, b.y - point.y) < 1.5) out[best] = { ...point };
    else out.splice(best, 0, { ...point });
  }
  return out;
}

/** Tiles overlap a little: cuts a line at its tile's true edge, so pieces meet and never double. */
function insideTile(line: { x: number; y: number }[]): { x: number; y: number }[][] {
  const out: { x: number; y: number }[][] = [];
  let current: { x: number; y: number }[] = [];
  for (let k = 1; k < line.length; k++) {
    const [a, b] = [line[k - 1], line[k]];
    let t0 = 0;
    let t1 = 1;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    for (const [p, q] of [
      [-dx, a.x],
      [dx, 4096 - a.x],
      [-dy, a.y],
      [dy, 4096 - a.y],
    ]) {
      if (p === 0) {
        if (q < 0) t1 = -1;
      } else if (p < 0) t0 = Math.max(t0, q / p);
      else t1 = Math.min(t1, q / p);
    }
    if (t0 > t1) {
      if (current.length > 1) out.push(current);
      current = [];
      continue;
    }
    const at = (t: number) => ({ x: a.x + dx * t, y: a.y + dy * t });
    if (!current.length) current.push(at(t0));
    current.push(at(t1));
    if (t1 < 1) {
      out.push(current);
      current = [];
    }
  }
  if (current.length > 1) out.push(current);
  return out;
}

const GREEN_LAND = new Set(["forest", "wood", "grass", "grassland", "shrub", "scrub", "wetland"]);
const GREEN_USE = new Set([
  "park",
  "garden",
  "grass",
  "meadow",
  "golf_course",
  "recreation_ground",
  "cemetery",
  "nature_reserve",
  "village_green",
  "flowerbed",
  "orchard",
  "forest",
  "farmland",
  "pitch",
  "playground",
  "dog_park",
]);
const NOT_WATER = new Set(["swimming_pool", "fairway", "hot_spring", "drain"]);

export async function loadGround(bounds: PlateBounds, shape: Shape) {
  const tiles = await loadTiles("base", bounds);
  const greens: number[][][] = [];
  const waters: number[][][] = [];
  const streams: number[][] = [];
  const trees: [number, number][] = [];
  for (const [feature, tile] of features(tiles, "land")) {
    const type = String(feature.properties.class ?? feature.properties.subtype);
    if (feature.type === POINT && type === "tree") {
      for (const [point] of feature.loadGeometry()) {
        const [u, v] = tile.place(point.x, point.y);
        if (isInside(shape, u, v)) trees.push([u, v]);
      }
    } else if (feature.type === POLYGON && GREEN_LAND.has(type)) {
      greens.push(...polygonsOf(feature, tile));
    }
  }
  for (const [feature, tile] of features(tiles, "land_use")) {
    const type = String(feature.properties.class ?? feature.properties.subtype);
    if (feature.type === POLYGON && GREEN_USE.has(type)) greens.push(...polygonsOf(feature, tile));
  }
  for (const [feature, tile] of features(tiles, "water")) {
    const type = String(feature.properties.class ?? feature.properties.subtype);
    // Below level 0 it runs in a pipe under the street.
    if (NOT_WATER.has(type) || Number(feature.properties.level) < 0) continue;
    if (feature.type === POLYGON) waters.push(...polygonsOf(feature, tile));
    else if (feature.type === LINE) {
      for (const line of feature.loadGeometry()) {
        const points = flat(line, tile);
        if (points.some((_, k) => k % 2 === 0 && inSquare(points[k], points[k + 1])))
          streams.push(points);
      }
    }
  }
  return { greens, waters, streams, trees };
}

const inSquare = (u: number, v: number) => u > 0 && u < 1 && v > 0 && v < 1;

/** The first group in Overture's own category path that matches, most telling first. */
const KIND_OF_PLACE: [RegExp, PlaceKind][] = [
  [/worship|temple|church|mosque|pagoda|religious/, "faith"],
  [/health|hospital|clinic|pharmacy|medical|dentist|dental/, "health"],
  [/education|school|university|learning|library|preschool/, "learning"],
  [/food_and_drink|restaurant|cafe|coffee|bakery/, "food"],
  [/shopping|store|market|retail/, "shops"],
];
/** Listings Overture itself doubts are left out: many have closed or never existed. */
const SURE_ENOUGH = 0.6;

export async function loadPlaces(bounds: PlateBounds, shape: Shape): Promise<CityPlace[]> {
  const tiles = await loadTiles("places", bounds);
  const places: CityPlace[] = [];
  const seen = new Set<string>();
  for (const [feature, tile] of features(tiles, "place")) {
    const { id, confidence, taxonomy, basic_category, operating_status } = feature.properties;
    if (Number(confidence) < SURE_ENOUGH || seen.has(String(id))) continue;
    if (operating_status && operating_status !== "open") continue;
    const [[point]] = feature.loadGeometry();
    const [u, v] = tile.place(point.x, point.y);
    if (!isInside(shape, u, v)) continue;
    seen.add(String(id));
    const path = `${taxonomy ?? ""} ${basic_category ?? ""}`;
    places.push({
      u,
      v,
      kind: KIND_OF_PLACE.find(([test]) => test.test(path))?.[1] ?? "other",
      name: String(feature.properties["@name"] ?? ""),
    });
  }
  return places;
}
