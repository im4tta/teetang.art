/** The ground of a town: its round slab, water, green, streets and the bridges over them. */
import {
  BufferGeometry,
  CircleGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshLambertMaterial,
  ShapeUtils,
  Vector2,
  DoubleSide,
} from "three";
import { Kit } from "@/features/shop/kit";
import { span } from "./models";
import type { Flat } from "./plan";
import type { Area, Line, Survey } from "./survey";

const COLOURS = {
  land: "#cbd6a4",
  green: "#a3d072",
  wood: "#86bd5c",
  sand: "#eedda8",
  pitch: "#8ccb74",
  water: "#4c9fd6",
  pavement: "#eae5d8",
  path: "#f3ead2",
  rail: "#8a7f76",
  road: "#5b5e64",
  lanes: "#ffffff",
  slab: "#8d8f93",
};
const BIG = 9;

/** Nothing is drawn past the round edge. */
function round<T extends MeshLambertMaterial>(material: T, radius: number) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vPlace;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvPlace = (modelMatrix * vec4(position, 1.0)).xz;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vPlace;")
      .replace(
        "#include <clipping_planes_fragment>",
        `if (length(vPlace) > ${radius.toFixed(1)}) discard;\n#include <clipping_planes_fragment>`,
      );
  };
  material.customProgramCacheKey = () => `town-round-${radius}`;
  return material;
}

/** Flat triangles, looking up. */
class Sheet {
  private spots: number[] = [];

  add(...corners: Flat[]) {
    const [a, b, c] = corners as [Flat, Flat, Flat];
    const up = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0;
    for (const [x, z] of up ? [a, b, c] : [a, c, b]) this.spots.push(x, 0, z);
  }

  area(rings: Flat[][]) {
    const flat = rings.map((ring) => ring.map(([x, z]) => new Vector2(x, z)));
    const points = rings.flat();
    for (const corners of ShapeUtils.triangulateShape(flat[0]!, flat.slice(1)))
      this.add(...corners.map((n) => points[n]!));
  }

  /** A line as wide as it is in metres, with round ends. */
  stroke(points: Flat[], wide: number) {
    const half = wide / 2;
    points.forEach((b, i) => {
      const a = points[i - 1];
      if (a) {
        const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const [nx, nz] = [(-(b[1] - a[1]) / long) * half, ((b[0] - a[0]) / long) * half];
        const corners: Flat[] = [
          [a[0] + nx, a[1] + nz],
          [b[0] + nx, b[1] + nz],
          [b[0] - nx, b[1] - nz],
          [a[0] - nx, a[1] - nz],
        ];
        this.add(corners[0]!, corners[1]!, corners[2]!);
        this.add(corners[0]!, corners[2]!, corners[3]!);
      }
      // Rounds off the bend, too.
      const rim = (k: number): Flat => [
        b[0] + Math.cos((k * Math.PI) / 4) * half,
        b[1] + Math.sin((k * Math.PI) / 4) * half,
      ];
      for (let k = 1; k < 7; k++) this.add(rim(0), rim(k), rim(k + 1));
    });
  }

  dashes(points: Flat[], wide: number, long = 3, gap = 6) {
    let left = gap;
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1]!, points[i]!];
      const size = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const at = (m: number, aside: number): Flat => [
        a[0] + ((b[0] - a[0]) * m - (b[1] - a[1]) * aside) / size,
        a[1] + ((b[1] - a[1]) * m + (b[0] - a[0]) * aside) / size,
      ];
      while (left + long < size) {
        const corners = [
          at(left, wide / 2),
          at(left + long, wide / 2),
          at(left + long, -wide / 2),
          at(left, -wide / 2),
        ] as const;
        this.add(corners[0], corners[1], corners[2]);
        this.add(corners[0], corners[2], corners[3]);
        left += long + gap;
      }
      left = Math.max(0, left - size);
    }
  }

  finish() {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(this.spots, 3));
    const up = new Float32Array(this.spots.length);
    for (let i = 1; i < up.length; i += 3) up[i] = 1;
    geometry.setAttribute("normal", new Float32BufferAttribute(up, 3));
    return geometry;
  }
}

/** Bridges whose ends meet are one; a hash of the end tells. */
const end = ([x, z]: Flat) => `${Math.round(x / 3)},${Math.round(z / 3)}`;

function bridges(lines: Line[]) {
  const kit = new Kit();
  const ends = new Map<string, number>();
  for (const { points } of lines)
    for (const point of [points[0]!, points[points.length - 1]!])
      ends.set(end(point), (ends.get(end(point)) ?? 0) + 1);
  for (const { points, wide } of lines) {
    const joined = [points[0]!, points[points.length - 1]!].map(
      (point) => ends.get(end(point))! > 1,
    ) as [boolean, boolean];
    const long = points.reduce(
      (sum, p, i) => (i ? sum + Math.hypot(p[0] - points[i - 1]![0], p[1] - points[i - 1]![1]) : 0),
      0,
    );
    // A culvert is no more than a kerb.
    const high = joined[0] || joined[1] ? 7 : Math.min(wide > 6 ? 8 : 4.5, long / 14);
    span(kit, points, wide + (wide > 6 ? 2 : 0), high, joined);
  }
  return kit.finish();
}

export function layLand({ radius, areas, lines }: Survey) {
  const group = new Group();
  const used: { dispose(): void }[] = [];
  // All of it before the houses, which stand on it.
  let order = -99;
  const lay = (geometry: BufferGeometry, colour: string) => {
    // One over the other in this order: at such distances their heights could not be told apart.
    const material = round(
      new MeshLambertMaterial({ color: colour, depthTest: false, depthWrite: false }),
      radius,
    );
    const mesh = new Mesh(geometry, material);
    mesh.renderOrder = order++;
    mesh.receiveShadow = true;
    group.add(mesh);
    used.push(geometry, material);
  };
  const sheet = (colour: string, draw: (sheet: Sheet) => void) => {
    const made = new Sheet();
    draw(made);
    lay(made.finish(), colour);
  };
  const fill = (kind: Area["kind"]) =>
    sheet(COLOURS[kind], (made) => {
      for (const area of areas) if (area.kind === kind) made.area(area.rings);
      if (kind === "water")
        for (const line of lines) if (line.kind === "stream") made.stroke(line.points, line.wide);
    });
  const strokes = (colour: string, kind: Line["kind"], extra = 0) =>
    sheet(colour, (made) => {
      for (const line of lines) if (line.kind === kind) made.stroke(line.points, line.wide + extra);
    });

  const high = radius * 0.09;
  const side = new CylinderGeometry(radius, radius * 0.965, high, 160, 1, true);
  side.translate(0, -high / 2, 0);
  const stone = new MeshLambertMaterial({ color: COLOURS.slab, side: DoubleSide });
  const rim = new Mesh(side, stone);
  rim.renderOrder = -100;
  group.add(rim);
  used.push(side, stone);

  lay(new CircleGeometry(radius, 160).rotateX(-Math.PI / 2), COLOURS.land);
  for (const kind of ["green", "sand", "wood", "pitch", "water"] as const) fill(kind);
  strokes(COLOURS.pavement, "road", 3);
  strokes(COLOURS.path, "path");
  strokes(COLOURS.rail, "rail");
  strokes(COLOURS.road, "road");
  sheet(COLOURS.lanes, (made) => {
    for (const { kind, points, wide } of lines)
      if (kind === "road" && wide >= BIG) made.dashes(points, 0.35);
  });

  const decks = bridges(lines.filter(({ kind }) => kind === "bridge"));
  const concrete = round(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }), radius);
  concrete.customProgramCacheKey = () => `town-round-${radius}-deck`;
  const spans = new Mesh(decks, concrete);
  spans.castShadow = spans.receiveShadow = true;
  used.push(decks, concrete);
  return { ground: group, spans, dispose: () => used.forEach((each) => each.dispose()) };
}
