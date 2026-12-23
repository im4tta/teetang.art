/**
 * A loaded city as one small file: places in steps of a few centimetres, each
 * written as the distance from the one before. scripts/generate-city-packs.mjs
 * writes them (gzipped) and the city worker reads them.
 */
import type { Loaded } from "./gather";
import { ringMiddle } from "./overture";
import {
  PLACE_KINDS,
  STREET_KINDS,
  type Building,
  type CityData,
  type CityPlace,
  type HeightFrom,
  type Street,
} from "./types";

const VERSION = 1;
/** Places are kept to this many metres; the maps behind them are drawn to about 0.6. */
const STEP_M = 0.3;
const FROM: HeightFrom[] = ["mapped", "measured", "guess"];

type Kept = "bounds" | "shape" | "fine" | "areaKm2" | "groundStep" | "leftOut" | "treeCount";
interface Head extends Pick<CityData, Kept | "people" | "missing" | "credits"> {
  version: number;
  /** Steps across the square. */
  steps: number;
  elevation: string;
  rough: boolean;
  names: string[];
}
interface Pack {
  loaded: Loaded;
  elevation: string;
  rough: boolean;
}

class Writer {
  private bytes = new Uint8Array(1 << 20);
  private at = 0;
  private last = [0, 0];
  private readonly steps: number;
  constructor(steps: number) {
    this.steps = steps;
  }
  byte(value: number) {
    if (this.at === this.bytes.length) {
      const more = new Uint8Array(this.at * 2);
      more.set(this.bytes);
      this.bytes = more;
    }
    this.bytes[this.at++] = value;
  }
  /** A whole number from 0 up. */
  count(value: number) {
    let rest = value;
    while (rest > 127) {
      this.byte((rest % 128) | 128);
      rest = Math.floor(rest / 128);
    }
    this.byte(rest);
  }
  /** A whole number of either sign. */
  int(value: number) {
    this.count(value < 0 ? -2 * value - 1 : 2 * value);
  }
  /** u, v pairs. */
  line(points: ArrayLike<number>) {
    this.count(points.length / 2);
    for (let k = 0; k < points.length; k++) {
      const next = Math.round(points[k] * this.steps);
      this.int(next - this.last[k % 2]);
      this.last[k % 2] = next;
    }
  }
  /** The next line starts near this corner. */
  from(nodes: ArrayLike<number>, corner: number) {
    this.last = [0, 1].map((side) => Math.round(nodes[corner * 2 + side] * this.steps));
  }
  lines(list: number[][]) {
    this.count(list.length);
    for (const line of list) this.line(line);
  }
  text(value: string) {
    const bytes = new TextEncoder().encode(value);
    this.count(bytes.length);
    for (const byte of bytes) this.byte(byte);
  }
  done() {
    return this.bytes.slice(0, this.at);
  }
}

class Reader {
  private at = 0;
  private last = [0, 0];
  /** Known once the first part is read. */
  steps = 1;
  private readonly bytes: Uint8Array;
  constructor(buffer: ArrayBuffer) {
    this.bytes = new Uint8Array(buffer);
  }
  byte() {
    if (this.at >= this.bytes.length) throw new Error("pack-short");
    return this.bytes[this.at++];
  }
  count() {
    let value = 0;
    let scale = 1;
    for (;;) {
      const byte = this.byte();
      value += (byte & 127) * scale;
      if (byte < 128) return value;
      scale *= 128;
    }
  }
  int() {
    const value = this.count();
    return value % 2 ? -(value + 1) / 2 : value / 2;
  }
  line() {
    const points: number[] = new Array(this.count() * 2);
    for (let k = 0; k < points.length; k++) {
      this.last[k % 2] += this.int();
      points[k] = this.last[k % 2] / this.steps;
    }
    return points;
  }
  /** The next line starts near this corner. */
  from(nodes: ArrayLike<number>, corner: number) {
    this.last = [0, 1].map((side) => Math.round(nodes[corner * 2 + side] * this.steps));
  }
  lines() {
    return this.list(() => this.line());
  }
  list<T>(read: () => T): T[] {
    return Array.from({ length: this.count() }, read);
  }
  text() {
    const length = this.count();
    this.at += length;
    return new TextDecoder().decode(this.bytes.subarray(this.at - length, this.at));
  }
}

/** Called by scripts/generate-city-packs.mjs. @usedByScript */
export function writePack({ loaded: { data, around }, elevation, rough }: Pack): Uint8Array {
  const steps = Math.ceil(data.bounds.sizeMeters / STEP_M);
  const out = new Writer(steps);
  const names = new Map<string, number>();
  const nameOf = (name: string) => {
    if (!names.has(name)) names.set(name, names.size);
    return names.get(name)!;
  };
  for (const { name } of [...data.streets, ...data.places]) nameOf(name);
  const { bounds, shape, fine, areaKm2, groundStep, leftOut, treeCount } = data;
  const { people, missing, credits } = data;
  const head: Head = {
    version: VERSION,
    steps,
    ...{ bounds, shape, fine, areaKm2, groundStep, leftOut, treeCount, people, missing, credits },
    ...{ elevation, rough, names: [...names.keys()] },
  };
  out.text(JSON.stringify(head));

  let last = 0;
  out.count(data.ground.length);
  for (const height of data.ground) {
    const cm = Math.round(height * 100);
    out.int(cm - last);
    last = cm;
  }
  const shown = new Set(data.buildings);
  out.count(around.length);
  for (const building of around) {
    out.byte(FROM.indexOf(building.from) + (shown.has(building) ? 4 : 0));
    out.count(Math.round(building.height * 10));
    out.lines(building.rings);
  }
  out.line(data.nodes);
  out.count(data.streets.length);
  // Streets follow on from each other, and their ends are the corners above.
  let corner = 0;
  for (const { a, b, kind, inside, name, line } of data.streets) {
    out.int(a - corner);
    out.int(b - a);
    corner = b;
    out.byte(STREET_KINDS.indexOf(kind) + (inside ? 8 : 0));
    out.count(nameOf(name));
    out.from(data.nodes, a);
    out.line(line.slice(2, -2));
  }
  for (const polygons of [data.greens, data.waters]) {
    out.count(polygons.length);
    for (const rings of polygons) out.lines(rings);
  }
  out.lines(data.streams);
  out.line(data.trees.flatMap(([u, v]) => [u, v]));
  for (const tree of data.trees) out.count(Math.round(tree[2] * 10));
  out.line(data.places.flatMap(({ u, v }) => [u, v]));
  for (const { kind, name } of data.places) {
    out.byte(PLACE_KINDS.indexOf(kind));
    out.count(nameOf(name));
  }
  out.count(data.canopy?.length ?? 0);
  for (const height of data.canopy ?? []) out.byte(Math.min(255, Math.round(height)));
  return out.done();
}

export function readPack(buffer: ArrayBuffer): Pack {
  const file = new Reader(buffer);
  const { version, steps, elevation, rough, names, ...head } = JSON.parse(file.text()) as Head;
  if (version !== VERSION) throw new Error("pack-version");
  file.steps = steps;

  let last = 0;
  const ground = Float32Array.from(file.list(() => (last += file.int()) / 100));
  const buildings: Building[] = [];
  const around = file.list((): Building => {
    const flags = file.byte();
    const height = file.count() / 10;
    const rings = file.lines();
    const { u, v } = ringMiddle(rings[0]);
    const building = { rings, u, v, height, from: FROM[flags & 3] };
    if (flags & 4) buildings.push(building);
    return building;
  });
  const nodes = Float32Array.from(file.line());
  let corner = 0;
  const streets = file.list((): Street => {
    const a = corner + file.int();
    const b = (corner = a + file.int());
    const flags = file.byte();
    const name = names[file.count()];
    file.from(nodes, a);
    const line = [nodes[a * 2], nodes[a * 2 + 1], ...file.line(), nodes[b * 2], nodes[b * 2 + 1]];
    let length = 0;
    for (let k = 2; k < line.length; k += 2)
      length += Math.hypot(line[k] - line[k - 2], line[k + 1] - line[k - 1]);
    length *= head.bounds.sizeMeters;
    return { a, b, length, inside: flags >= 8, kind: STREET_KINDS[flags & 7], line, name };
  });
  const greens = file.list(() => file.lines());
  const waters = file.list(() => file.lines());
  const streams = file.lines();
  const stands = file.line();
  const trees = Array.from({ length: stands.length / 2 }, (_, k): [number, number, number] => [
    stands[k * 2],
    stands[k * 2 + 1],
    file.count() / 10,
  ]);
  const spots = file.line();
  const places = Array.from({ length: spots.length / 2 }, (_, k): CityPlace => {
    const kind = PLACE_KINDS[file.byte()];
    return { u: spots[k * 2], v: spots[k * 2 + 1], kind, name: names[file.count()] };
  });
  const cells = file.list(() => file.byte());
  const canopy = cells.length ? Float32Array.from(cells) : null;
  const data: CityData = {
    ...head,
    ...{ ground, buildings, nodes, streets, greens, waters, streams, trees, canopy, places },
  };
  return { loaded: { data, around }, elevation, rough };
}
