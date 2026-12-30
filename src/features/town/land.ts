/** The ground of a town: its round slab, water, green, streets and the bridges over them. */
import {
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  CustomBlending,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshLambertMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  RingGeometry,
  ShaderMaterial,
  ShapeUtils,
  Vector2,
  Vector3,
  DoubleSide,
} from "three";
import { Kit } from "@/features/shop/kit";
import { span } from "./models";
import { outward, type Flat } from "./plan";
import type { Area, Line, Survey } from "./survey";

const COLOURS = {
  land: "#a3b57c",
  green: "#8ab064",
  wood: "#6fa04d",
  sand: "#e3cf9c",
  pitch: "#74ad66",
  water: "#3f8fbd",
  pavement: "#d6d0c2",
  path: "#e2d8c0",
  rail: "#8a7f76",
  road: "#54575d",
  lanes: "#f4f2ea",
  kerb: "#f3efe6",
  slab: "#b7a992",
  foot: "#7d7364",
};
const BIG = 9;

/** Where the ground is paved (red) and where houses take the light from it (green), from above. */
function yards({ radius, things }: Survey) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 2048;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#000";
  context.fillRect(0, 0, 2048, 2048);
  const scale = 1024 / radius;
  context.setTransform(scale, 0, 0, scale, 1024, 1024);
  context.globalCompositeOperation = "lighter";
  context.lineJoin = "round";
  const homes = new Path2D();
  for (const thing of things) {
    if (thing.kind === "tree" || thing.base) continue;
    const [w, d] = [thing.wide / 2, thing.deep / 2];
    const ring = thing.rings?.[0] ?? ([[-w, -d], [w, -d], [w, d], [-w, d]] as Flat[]); // prettier-ignore
    ring.forEach((corner, i) => {
      const [x, z] = outward(thing, corner);
      if (i) homes.lineTo(x, z);
      else homes.moveTo(x, z);
    });
    homes.closePath();
  }
  // Wider and wider, so that it fades out.
  for (const [wide, red, green] of [
    [70, 45, 0],
    [44, 50, 0],
    [20, 60, 0],
    [10, 70, 45],
    [6, 0, 55],
    [3, 0, 70],
  ] as const) {
    // prettier-ignore
    context.strokeStyle = `rgb(${red} ${green} 0)`;
    context.lineWidth = wide;
    context.stroke(homes);
  }
  const texture = new CanvasTexture(canvas);
  texture.flipY = false;
  texture.anisotropy = 4;
  return texture;
}

type Look = "land" | "green" | "water" | "stone";

/** Nothing is drawn past the round edge, and nothing is of one flat colour. */
function round(material: MeshLambertMaterial, radius: number, yard: CanvasTexture, look: Look) {
  const grass = look === "land" || look === "green";
  material.onBeforeCompile = (shader) => {
    shader.uniforms.yard = { value: yard };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vPlace;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvPlace = (modelMatrix * vec4(position, 1.0)).xyz;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vPlace;
        uniform sampler2D yard;
        float dot2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float cloudy(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(dot2(i), dot2(i + vec2(1, 0)), f.x), mix(dot2(i + vec2(0, 1)), dot2(i + vec2(1, 1)), f.x), f.y);
        }`,
      )
      .replace(
        "#include <clipping_planes_fragment>",
        `if (length(vPlace.xz) > ${radius.toFixed(1)}) discard;\n#include <clipping_planes_fragment>`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        vec2 at = vPlace.xz;
        vec4 near = texture2D(yard, at / ${(radius * 2).toFixed(1)} + 0.5);
        // The grain goes before it would flicker.
        float fine = 1.0 - smoothstep(0.3, 1.2, fwidth(at.x) + fwidth(at.y));
        float broad = cloudy(at * 0.021) * 0.6 + cloudy(at * 0.09) * 0.4;
        float grain = (cloudy(at * 0.9) - 0.5) * fine;
        ${grass ? "diffuseColor.rgb *= mix(vec3(0.84, 0.9, 0.82), vec3(1.14, 1.08, 1.0), broad) * (1.0 + 0.16 * grain);" : ""}
        ${look === "stone" ? "diffuseColor.rgb *= 0.94 + 0.1 * broad + 0.08 * grain;" : ""}
        ${look === "land" ? "diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.56, 0.51, 0.42) * (0.88 + 0.22 * broad + 0.12 * grain), smoothstep(0.12, 0.62, near.r + (broad - 0.5) * 0.25) * 0.92);" : ""}
        ${
          look === "water"
            ? `float ripple = cloudy(at * vec2(0.05, 0.11)) * 0.6 + cloudy(at * vec2(0.21, 0.4)) * 0.4 * fine;
        float flat_ = 1.0 - abs(normalize(cameraPosition - vPlace).y);
        diffuseColor.rgb = mix(diffuseColor.rgb * (0.86 + 0.24 * ripple), vec3(0.62, 0.78, 0.9), 0.55 * flat_ * flat_);`
            : "if (vPlace.y < 0.5) diffuseColor.rgb *= 1.0 - 0.3 * near.g;"
        }`,
      );
  };
  material.customProgramCacheKey = () => `town-round-${radius}-${look}`;
  return material;
}

/** What the model stands on: a floor that fades into the sky, with its soft shadow. */
function underneath(radius: number, y: number) {
  const [colour, sun] = [{ value: new Color() }, { value: new Vector3(0, 1, 0) }];
  const material = new ShaderMaterial({
    uniforms: { colour, sun },
    vertexShader: `varying vec2 at;
      void main() { at = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec2 at;
      uniform vec3 colour, sun;
      void main() {
        float far = length(at) / ${radius.toFixed(1)};
        float shade = 1.0 - smoothstep(0.86, 1.32, length(at + sun.xz * ${(radius * 0.16).toFixed(1)}) / ${radius.toFixed(1)});
        float foot = 1.0 - smoothstep(0.98, 1.07, far);
        float much = 1.0 - smoothstep(1.2, 3.9, far);
        gl_FragColor = vec4(colour * (1.0 - 0.34 * shade) * (1.0 - 0.3 * foot), 1.0);
        #include <colorspace_fragment>
        gl_FragColor *= much;
        // A little grain, or the soft edges would show as rings.
        gl_FragColor += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 128.0 * much;
      }`,
    // With the solid things, since the ground above leaves no depth to test against.
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
    depthWrite: false,
  });
  const floor = new Mesh(new CircleGeometry(radius * 4, 96).rotateX(-Math.PI / 2), material);
  floor.position.y = y;
  floor.renderOrder = -101;
  return { floor, colour, sun };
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

export function layLand(survey: Survey) {
  const { radius, areas, lines } = survey;
  const yard = yards(survey);
  const group = new Group();
  const used: { dispose(): void }[] = [yard];
  // All of it before the houses, which stand on it.
  let order = -99;
  const lay = (geometry: BufferGeometry, colour: string, look: Look = "stone") => {
    // One over the other in this order: at such distances their heights could not be told apart.
    const material = round(
      new MeshLambertMaterial({ color: colour, depthTest: false, depthWrite: false }),
      radius,
      yard,
      look,
    );
    const mesh = new Mesh(geometry, material);
    mesh.renderOrder = order++;
    mesh.receiveShadow = true;
    group.add(mesh);
    used.push(geometry, material);
  };
  const sheet = (colour: string, draw: (sheet: Sheet) => void, look?: Look) => {
    const made = new Sheet();
    draw(made);
    lay(made.finish(), colour, look);
  };
  const fill = (kind: Area["kind"]) =>
    sheet(COLOURS[kind], (made) => {
      for (const area of areas) if (area.kind === kind) made.area(area.rings);
      if (kind === "water")
        for (const line of lines) if (line.kind === "stream") made.stroke(line.points, line.wide);
    }, kind === "water" ? "water" : kind === "sand" ? "stone" : "green"); // prettier-ignore
  const strokes = (colour: string, kind: Line["kind"], extra = 0) =>
    sheet(colour, (made) => {
      for (const line of lines) if (line.kind === kind) made.stroke(line.points, line.wide + extra);
    });

  // A pale kerb round the town, on a foot of earth.
  const [out, lip, high] = [radius * 1.014, radius * 0.016, radius * 0.085];
  for (const [upper, lower, from, to, colour] of [
    [out, out, 0, lip, COLOURS.kerb],
    [out * 0.99, out * 0.99, lip, high * 0.8, COLOURS.slab],
    [out * 0.99, out * 0.99, high * 0.8, high, COLOURS.foot],
  ] as const) {
    const side = new CylinderGeometry(upper, lower, to - from, 200, 1, true);
    side.translate(0, -(from + to) / 2, 0);
    const stone = new MeshLambertMaterial({ color: colour, side: DoubleSide });
    const rim = new Mesh(side, stone);
    rim.renderOrder = -100;
    group.add(rim);
    used.push(side, stone);
  }
  const { floor, colour, sun } = underneath(out, -high);
  group.add(floor);
  used.push(floor.geometry, floor.material);
  const kerb = new RingGeometry(radius * 0.995, out, 200).rotateX(-Math.PI / 2);
  const pale = new MeshLambertMaterial({
    color: COLOURS.kerb,
    depthTest: false,
    depthWrite: false,
  });
  const ring = new Mesh(kerb, pale);
  ring.renderOrder = -50;
  ring.receiveShadow = true;
  group.add(ring);
  used.push(kerb, pale);

  lay(new CircleGeometry(radius, 160).rotateX(-Math.PI / 2), COLOURS.land, "land");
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
  const concrete = round(
    new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }),
    radius,
    yard,
    "stone",
  );
  const spans = new Mesh(decks, concrete);
  spans.castShadow = spans.receiveShadow = true;
  used.push(decks, concrete);
  return {
    ground: group,
    spans,
    colour,
    sun,
    dispose: () => used.forEach((each) => each.dispose()),
  };
}
