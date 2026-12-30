/** Reads the round piece of the map a town is built from: houses, streets, water, green and trees. */
import { classifyRings, VectorTile } from "@mapbox/vector-tile";
import Pbf from "pbf";
import { ShapeUtils, Vector2 } from "three";
import { loadHeights, type Heights } from "@/features/shop/heights";
import { LANDMARKS } from "@/features/shop/landmarks";
import { WIDTHS } from "@/features/shop/pave";
import { readStreets } from "@/features/shop/streets";
import { plantTrees, type Tree } from "@/features/shop/trees";
import { modelOf } from "./models";
import { FLOOR, outward, type Flat, type Shape, type Spot, type Thing } from "./plan";

const SOURCE = "https://tiles.openfreemap.org/planet";
const ZOOM = 14;
/** Metres round the middle of the earth. */
const EARTH = 40_075_017;
/** The map gives this height to a house whose own it does not know. */
const UNKNOWN = 5;
/** The most trees in a town; a wood is thinned evenly. */
const TREES = 1800;
const STREET_TREES = 900;
/** Metres of ground past what was asked for, so that whatever is at the edge stands on it whole. */
const APRON = 60;
/** Metres kept free at the edge. */
const BRINK = 3;

export interface Area {
  kind: "water" | "green" | "wood" | "sand" | "pitch";
  rings: Flat[][];
  /** Its outline without the edges of the map's tiles. */
  shore: Flat[][];
}
export interface Line {
  kind: "road" | "path" | "rail" | "stream" | "bridge";
  points: Flat[];
  wide: number;
}
export interface Survey {
  radius: number;
  things: Thing[];
  areas: Area[];
  lines: Line[];
}

const GREENS: Record<string, Area["kind"]> = {
  wood: "wood",
  grass: "green",
  farmland: "green",
  wetland: "green",
  sand: "sand",
};

/** How far from the middle its farthest corner is. */
const reachOf = (thing: Omit<Shape, "high">) =>
  Math.max(
    ...[-0.5, 0.5].flatMap((a) =>
      [-0.5, 0.5].map((b) =>
        Math.hypot(...outward({ ...thing, high: 0 }, [thing.wide * a, thing.deep * b])),
      ),
    ),
  );

const luck = (x: number, z: number) =>
  Math.abs(Math.sin(Math.round(x) * 12.9898 + Math.round(z) * 78.233) * 43758.5453) % 1;

/** Turns a place on earth into metres east and south of the middle, and tile squares too. */
function ruler({ lat, lon }: Spot) {
  const n = 2 ** ZOOM;
  const world = (at: Spot): Flat => {
    const s = Math.sin((at.lat * Math.PI) / 180);
    return [(at.lon + 180) / 360, 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)];
  };
  const [cx, cy] = world({ lat, lon });
  const metres = EARTH * Math.cos((lat * Math.PI) / 180);
  return {
    place: (at: Spot): Flat => {
      const [x, y] = world(at);
      return [(x - cx) * metres, (y - cy) * metres];
    },
    /** A spot of a tile, from 0 to 1 across. */
    inTile: (x: number, y: number, u: number, v: number): Flat => [
      ((x + u) / n - cx) * metres,
      ((y + v) / n - cy) * metres,
    ],
    tiles(radius: number) {
      const reach = (radius / metres) * n;
      const [X, Y] = [cx * n, cy * n];
      const list: [number, number][] = [];
      for (let x = Math.floor(X - reach); x <= Math.floor(X + reach); x++)
        for (let y = Math.floor(Y - reach); y <= Math.floor(Y + reach); y++) {
          // A corner tile may not touch the circle.
          const [dx, dy] = [Math.max(x - X, 0, X - x - 1), Math.max(y - Y, 0, Y - y - 1)];
          if (Math.hypot(dx, dy) < reach && y >= 0 && y < n) list.push([x, y]);
        }
      return list;
    },
  };
}

/** Cuts an outline off at a square from 0 to 1. */
function trim(ring: Flat[]): Flat[] {
  let points = ring;
  for (const [axis, edge, keep] of [
    [0, 0, 1],
    [0, 1, -1],
    [1, 0, 1],
    [1, 1, -1],
  ] as const) {
    const inside = (p: Flat) => (p[axis] - edge) * keep >= 0;
    const next: Flat[] = [];
    points.forEach((b, i) => {
      const a = points[(i + points.length - 1) % points.length]!;
      if (inside(a) !== inside(b)) {
        const part = (edge - a[axis]) / (b[axis] - a[axis]);
        next.push([a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part]);
      }
      if (inside(b)) next.push(b);
    });
    points = next;
  }
  return points;
}

/** Cuts a line at the same square; it may fall into several. */
function cut(line: Flat[]): Flat[][] {
  const pieces: Flat[][] = [];
  let piece: Flat[] = [];
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    let [from, to] = [0, 1];
    for (const axis of [0, 1] as const) {
      const way = b[axis] - a[axis];
      if (!way) {
        if (a[axis] < 0 || a[axis] > 1) to = -1;
        continue;
      }
      const [p, q] = [-a[axis] / way, (1 - a[axis]) / way];
      from = Math.max(from, Math.min(p, q));
      to = Math.min(to, Math.max(p, q));
    }
    if (from >= to) continue;
    const at = (part: number): Flat => [a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part];
    if (from > 0 || !piece.length) {
      if (piece.length > 1) pieces.push(piece);
      piece = [at(from)];
    }
    piece.push(at(to));
    if (to < 1) {
      pieces.push(piece);
      piece = [];
    }
  }
  if (piece.length > 1) pieces.push(piece);
  return pieces;
}

/** An outline in metres as a thing with its own long side, middle and size. */
function measured(rings: Flat[][]): Pick<Thing, "x" | "z" | "turn" | "wide" | "deep" | "rings"> {
  const [outer] = rings as [Flat[]];
  let [long, angle] = [0, 0];
  outer.forEach((a, i) => {
    const b = outer[(i + 1) % outer.length]!;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length > long) [long, angle] = [length, Math.atan2(a[1] - b[1], b[0] - a[0])];
  });
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const own = rings.map((ring) =>
    ring.map(([x, z]): Flat => [x * cos - z * sin, x * sin + z * cos]),
  );
  const xs = own[0]!.map(([x]) => x);
  const zs = own[0]!.map(([, z]) => z);
  const [left, right, top, low] = [
    Math.min(...xs),
    Math.max(...xs),
    Math.min(...zs),
    Math.max(...zs),
  ];
  const [mx, mz] = [(left + right) / 2, (top + low) / 2];
  return {
    x: mx * cos + mz * sin,
    z: -mx * sin + mz * cos,
    turn: ((((angle * 180) / Math.PI) % 360) + 360) % 360,
    wide: right - left,
    deep: low - top,
    rings: own.map((ring) => ring.map(([x, z]): Flat => [x - mx, z - mz])),
  };
}

const area = (ring: Flat[]) => Math.abs(ShapeUtils.area(ring.map(([x, z]) => new Vector2(x, z))));

function nameOf(properties: Record<string, unknown>, lang: string) {
  const name =
    (lang === "km" && properties["name:km"]) ||
    properties["name:en"] ||
    properties["name:latin"] ||
    properties["name"];
  return typeof name === "string" ? name.slice(0, 60) : undefined;
}

const inRing = (ring: Flat[], x: number, z: number) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = [ring[i]!, ring[j]!];
    if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0])
      inside = !inside;
  }
  return inside;
};

/** One tile of the map, read into the survey. */
function readTile(
  data: ArrayBuffer,
  place: (u: number, v: number) => Flat,
  radius: number,
  taken: (x: number, z: number) => boolean,
  lang: string,
  heights?: Heights,
): Survey {
  const { layers } = new VectorTile(new Pbf(data));
  const things: Thing[] = [];
  const areas: Area[] = [];
  const lines: Line[] = [];
  const near = ([x, z]: Flat, more = 0) => Math.hypot(x, z) < radius + more;

  const { building, poi, transportation, water, waterway, landcover, landuse, park } = layers;
  for (let i = 0; building && i < building.length; i++) {
    const feature = building.feature(i);
    const { render_height, render_min_height, hide_3d, colour } = feature.properties;
    if (hide_3d) continue;
    for (const polygon of classifyRings(feature.loadGeometry())) {
      let rings = polygon.map((ring) =>
        ring.slice(0, -1).map(({ x, y }): Flat => [x / building.extent, y / building.extent]),
      );
      const ring = rings[0]!;
      if (ring.length < 3) continue;
      // The tiles overlap a little: a house belongs to the one its middle is in, and one too long
      // for the overlap is cut at the edge, so that its halves meet.
      const past = ring.some(([u, v]) => Math.min(u, v) < -0.0145 || Math.max(u, v) > 1.0145);
      if (past) rings = rings.map(trim).filter((each) => each.length > 2);
      else {
        const [u, v] = [0, 1].map((k) => ring.reduce((sum, p) => sum + p[k]!, 0) / ring.length);
        if (u! < 0 || v! < 0 || u! >= 1 || v! >= 1) continue;
      }
      if (!rings[0]) continue;
      const seen = rings[0];
      const flat = rings.map((each) => each.map(([u, v]) => place(u, v)));
      const size = area(flat[0]!);
      if (size < 8) continue;
      const shape = measured(flat);
      if (reachOf(shape) > radius - BRINK || taken(shape.x, shape.z)) continue;
      const known = Number(render_height) || UNKNOWN;
      const [mu, mv] = [0, 1].map((k) => seen.reduce((sum, p) => sum + p[k]!, 0) / seen.length);
      const above = heights
        ? [[mu!, mv!], ...seen.map(([u, v]) => [(u + mu!) / 2, (v + mv!) / 2])]
            .map(([u, v]) => heights(u!, v!))
            .filter(Boolean)
            .sort((a, b) => a - b)
        : [];
      const guess = size < 60 ? 1 : 2 + Math.floor(luck(shape.x, shape.z) * (size < 1500 ? 3 : 1));
      const high = known !== UNKNOWN ? known : above[Math.floor(above.length / 2)] || guess * FLOOR;
      things.push({
        ...shape,
        id: `b${Math.round(shape.x)},${Math.round(shape.z)},${Math.round(size)}`,
        kind: "block",
        high: Math.max(2.4, high),
        ...(Number(render_min_height) > 0 && { base: Number(render_min_height) }),
        ...(/^#[0-9a-f]{6}$/i.test(String(colour)) && { wall: String(colour) }),
      });
    }
  }

  // A house has no name of its own on the map: it takes that of the place inside it.
  const named = new Map<Thing, number>();
  for (let i = 0; poi && i < poi.length; i++) {
    const feature = poi.feature(i);
    const name = nameOf(feature.properties, lang);
    const point = feature.loadGeometry()[0]?.[0];
    if (!name || !point) continue;
    const [x, z] = place(point.x / poi.extent, point.y / poi.extent);
    const home = things.find((thing) => {
      if (Math.hypot(thing.x - x, thing.z - z) > Math.hypot(thing.wide, thing.deep) / 2)
        return false;
      const turn = (thing.turn * Math.PI) / 180;
      const [dx, dz] = [x - thing.x, z - thing.z];
      return inRing(
        thing.rings![0]!,
        dx * Math.cos(turn) - dz * Math.sin(turn),
        dx * Math.sin(turn) + dz * Math.cos(turn),
      );
    });
    const rank = Number(feature.properties["rank"]) || 99;
    if (home && rank < (named.get(home) ?? Infinity)) {
      home.name = name;
      named.set(home, rank);
    }
  }

  const patches = (layer: typeof water, kindOf: (kind: string) => Area["kind"] | undefined) => {
    for (let i = 0; layer && i < layer.length; i++) {
      const feature = layer.feature(i);
      const kind = feature.type === 3 && kindOf(String(feature.properties["class"]));
      if (!kind) continue;
      for (const polygon of classifyRings(feature.loadGeometry())) {
        const parts = polygon.map((ring) =>
          ring.map(({ x, y }): Flat => [x / layer.extent, y / layer.extent]),
        );
        const metres = (ring: Flat[]) => ring.map(([u, v]) => place(u, v));
        const rings = parts
          .map((ring) => trim(ring.slice(0, -1)))
          .filter((ring) => ring.length > 2)
          .map(metres);
        if (rings[0]) areas.push({ kind, rings, shore: parts.flatMap(cut).map(metres) });
      }
    }
  };
  patches(landcover, (kind) => GREENS[kind]);
  patches(park, () => "green");
  patches(landuse, (kind) =>
    kind === "pitch" || kind === "stadium" ? "pitch" : kind === "cemetery" ? "green" : undefined,
  );
  patches(water, () => "water");

  const strokes = (
    layer: typeof water,
    kindOf: (properties: Record<string, unknown>) => Pick<Line, "kind" | "wide"> | null,
  ) => {
    for (let i = 0; layer && i < layer.length; i++) {
      const feature = layer.feature(i);
      const what = feature.type === 2 && kindOf(feature.properties);
      if (!what) continue;
      for (const raw of feature.loadGeometry())
        for (const piece of cut(raw.map(({ x, y }) => [x / layer.extent, y / layer.extent]))) {
          const points = piece.map(([u, v]) => place(u, v));
          if (points.some((point) => near(point, 300))) lines.push({ ...what, points });
        }
    }
  };
  strokes(waterway, ({ class: kind, brunnel }) =>
    brunnel === "tunnel" ? null : { kind: "stream", wide: kind === "river" ? 12 : 4 },
  );
  strokes(transportation, ({ class: type, brunnel }) => {
    const kind = String(type);
    if (brunnel === "tunnel" || kind === "ferry") return null;
    const wide = WIDTHS[kind] ?? (kind === "rail" ? 3 : /path|pedestrian/.test(kind) ? 2 : 0);
    if (!wide) return null;
    if (brunnel === "bridge") return { kind: "bridge", wide: Math.max(3, wide) };
    return { kind: kind === "rail" ? "rail" : wide > 2 ? "road" : "path", wide };
  });

  return { radius, things, areas, lines };
}

const rest = () => new Promise((resume) => setTimeout(resume));

export async function survey(
  centre: Spot,
  asked: number,
  lang: string,
  signal: AbortSignal,
): Promise<Survey> {
  const answer = await fetch(SOURCE, { signal });
  const address = answer.ok && ((await answer.json()) as { tiles?: string[] }).tiles?.[0];
  if (!address) throw new Error("no map");
  const { place, inTile, tiles } = ruler(centre);

  const sights = LANDMARKS.map((mark) => {
    const at = place(mark);
    const { middle, wide, deep, high } = modelOf(mark.name)!;
    const where = { x: at[0] + middle[0], z: at[1] + middle[1], turn: 0, wide, deep, high };
    return { mark, at, ...where, reach: reachOf(where) + BRINK };
  });
  // The ground grows for a landmark at the edge of what was asked for.
  const radius = Math.max(
    asked + APRON,
    ...sights.filter(({ at }) => Math.hypot(...at) < asked).map(({ reach }) => reach),
  );
  // Any other that would hang over the edge is left to the plain houses of the map.
  const marks = sights.filter(({ reach }) => reach <= radius);
  const taken = (x: number, z: number) =>
    marks.some(({ mark, at }) =>
      mark.clear.some(([east, north, r]) => Math.hypot(x - at[0] - east, z - at[1] + north) < r),
    );
  const all: Survey = { radius, things: [], areas: [], lines: [] };
  for (const { mark, x, z, turn, wide, deep, high } of marks)
    all.things.push({ id: `m${mark.name}`, kind: "mark", name: mark.name, x, z, turn, wide, deep, high }); // prettier-ignore

  const loaded = await Promise.all(
    tiles(radius).map(async ([x, y]) => {
      const [tile, heights] = await Promise.all([
        fetch(
          address.replace("{z}", String(ZOOM)).replace("{x}", String(x)).replace("{y}", String(y)),
          { signal },
        ),
        loadHeights(x, y, signal),
      ]);
      // An empty square of the map is no fault.
      if (!tile.ok && tile.status !== 404) throw new Error(`tile-${tile.status}`);
      return { x, y, heights, data: tile.ok ? await tile.arrayBuffer() : new ArrayBuffer(0) };
    }),
  );
  const [trees, lined]: [Thing[], Thing[]] = [[], []];
  const planted = (tree: Tree): Thing => ({
    id: `t${tree.x.toFixed(1)},${tree.z.toFixed(1)}`,
    kind: "tree",
    x: tree.x,
    z: tree.z,
    turn: (tree.turn * 180) / Math.PI,
    palm: tree.palm,
    ...treeSize(tree.size, tree.palm),
  });
  const grows = ({ x, z }: { x: number; z: number }) => Math.hypot(x, z) < radius - 4;
  for (const { x, y, heights, data } of loaded) {
    if (!data.byteLength) continue;
    const spot = (u: number, v: number) => inTile(x, y, u, v);
    const { things, areas, lines } = readTile(data, spot, radius, taken, lang, heights);
    // One by one: a tile can hold more than fit in a call.
    for (const thing of things) all.things.push(thing);
    all.areas.push(...areas);
    for (const line of lines) all.lines.push(line);
    await rest();
    signal.throwIfAborted();
    const streets = readStreets(data, spot);
    for (const tree of plantTrees(data, spot, ([tx, tz]) => taken(tx, tz), streets))
      if (grows(tree)) trees.push(planted(tree));
    for (const at of streets.avenue())
      if (grows(at) && !taken(at.x, at.z))
        lined.push(planted({ x: at.x, z: at.z, turn: at.x, size: 0.7 + luck(at.x, at.z) * 0.4, palm: false })); // prettier-ignore
    await rest();
    signal.throwIfAborted();
  }
  for (const [list, most] of [
    [trees, TREES],
    [lined, STREET_TREES],
  ] as const) {
    // prettier-ignore
    const every = Math.max(1, list.length / most);
    for (let i = 0; Math.floor(i) < list.length; i += every) all.things.push(list[Math.floor(i)]!);
  }
  return all;
}

/** Metres of a tree that is `size` times the usual one. */
export function treeSize(size: number, palm = false) {
  const [wide, high] = palm ? [6, 12] : [5.6, 7.7];
  return { wide: wide * size, deep: wide * size, high: high * size };
}
