/** Puts simple shapes together into one mesh, with windows drawn on its walls by the shader. */
import {
  BoxGeometry,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Float32BufferAttribute,
  LatheGeometry,
  Matrix4,
  MeshLambertMaterial,
  Quaternion,
  Shape,
  SphereGeometry,
  Vector2,
  Vector3,
} from "three";

/**
 * What is drawn on a face: nothing, windows, the panes of a glass tower, a house with shutters
 * on the street and ledges above, or the rows of a tiled roof.
 */
export const PLAIN = 0;
export const WINDOWS = 1;
export const GLASS = 2;
export const HOUSE = 3;
export const TILED = 4;
/** Shines at night. */
export const LAMP = 5;
/** A house wall that no street passes: windows and ledges, but no shutters. */
export const BACK = 6;
/** Upright bars with nothing between them. */
export const RAIL = 7;
/** Shines day and night. */
export const SHINE = 8;

type Flat = [x: number, y: number];
/** Metres: x is east, y is up and z is south, before `inside` turns them. */
export type Three = [x: number, y: number, z: number];

export class Kit {
  /** Whether lamps shine on it at night. */
  floodlit = false;
  private spots: number[] = [];
  private colours: number[] = [];
  private faces: number[] = [];
  private frame = new Matrix4();
  private paints = new Map<string, Color>();

  /** Corners so far, to know which part of the mesh is whose. */
  get corners() {
    return this.spots.length / 3;
  }

  private paint(colour: string) {
    let found = this.paints.get(colour);
    if (!found) this.paints.set(colour, (found = new Color(colour)));
    return found;
  }

  /** Builds with its own middle, `turn` degrees from east towards north. */
  inside([x, y, z]: Three, turn: number, build: () => void) {
    const before = this.frame;
    this.frame = before
      .clone()
      .multiply(new Matrix4().makeTranslation(x, y, z))
      .multiply(new Matrix4().makeRotationY((turn * Math.PI) / 180));
    build();
    this.frame = before;
  }

  /** One triangle; `marks` say for each corner how far along and how high on the wall it is. */
  triangle(corners: Three[], colour: string, style = PLAIN, marks?: Flat[]) {
    const { r, g, b } = this.paint(colour);
    const point = new Vector3();
    corners.forEach((corner, i) => {
      point.set(...corner).applyMatrix4(this.frame);
      this.spots.push(point.x, point.y, point.z);
      this.colours.push(r, g, b);
      this.faces.push(marks?.[i]![0] ?? 0, marks?.[i]![1] ?? 0, style + (this.floodlit ? 0.25 : 0));
    });
  }

  quad(a: Three, b: Three, c: Three, d: Three, colour: string, style = PLAIN, marks?: Flat[]) {
    this.triangle([a, b, c], colour, style, marks && [marks[0]!, marks[1]!, marks[2]!]);
    this.triangle([a, c, d], colour, style, marks && [marks[0]!, marks[2]!, marks[3]!]);
  }

  shape(geometry: BufferGeometry, colour: string, style = PLAIN) {
    const loose = geometry.index ? geometry.toNonIndexed() : geometry;
    const at = loose.getAttribute("position");
    const [a, b, c, n] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
    for (let i = 0; i < at.count; i += 3) {
      [a, b, c].forEach((corner, k) => corner.fromBufferAttribute(at, i + k));
      n.subVectors(b, a).cross(new Vector3().subVectors(c, a)).normalize();
      // Along the wall, whichever way it looks; nothing is drawn on a roof.
      const wall = style !== PLAIN && Math.abs(n.y) < 0.6;
      const marks = [a, b, c].map((p): Flat => [Math.abs(n.x) > Math.abs(n.z) ? p.z : p.x, p.y]);
      this.triangle(
        [a, b, c].map((p) => p.toArray() as Three),
        colour,
        wall ? style : PLAIN,
        marks,
      );
    }
    loose.dispose();
    geometry.dispose();
  }

  /** Stands on `at`. */
  box([wide, high, deep]: Three, [x, y, z]: Three, colour: string, style = PLAIN) {
    this.shape(new BoxGeometry(wide, high, deep).translate(x, y + high / 2, z), colour, style);
  }

  /** A profile of radius and height, turned round; four sides make a square tower. */
  turned(profile: Flat[], [x, y, z]: Three, colour: string, sides = 20, style = PLAIN) {
    const points = profile.map(([r, h]) => new Vector2(r * (sides === 4 ? Math.SQRT2 : 1), h));
    const geometry = new LatheGeometry(points, sides);
    if (sides === 4) geometry.rotateY(Math.PI / 4);
    this.shape(geometry.translate(x, y, z), colour, style);
  }

  cone(r: number, high: number, [x, y, z]: Three, colour: string, sides = 8) {
    this.shape(new ConeGeometry(r, high, sides).translate(x, y + high / 2, z), colour);
  }

  /** An egg of three half-widths round its middle. */
  ball([rx, ry, rz]: Three, [x, y, z]: Three, colour: string, sides = 12) {
    const egg = new SphereGeometry(1, sides, Math.ceil(sides * 0.7));
    this.shape(egg.scale(rx, ry, rz).translate(x, y, z), colour);
  }

  /** A round bar from one point to another. */
  bar(from: Three, to: Three, r: number, colour: string, end = r) {
    const [a, b] = [new Vector3(...from), new Vector3(...to)];
    const way = b.clone().sub(a);
    const bar = new CylinderGeometry(end, r, way.length(), 7);
    bar.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), way.normalize()));
    this.shape(bar.translate(...(a.add(b).multiplyScalar(0.5).toArray() as Three)), colour);
  }

  /** A wall across x with a round-headed way through it. */
  arch(
    [wide, high, deep]: Three,
    [x, y, z]: Three,
    [gap, rise]: Flat,
    colour: string,
    style = PLAIN,
  ) {
    const half = gap / 2;
    const bow = Array.from({ length: 9 }, (_, i): Flat => {
      const turn = Math.PI * (1 - i / 8);
      return [x + Math.cos(turn) * half, y + rise - half + Math.sin(turn) * half];
    });
    this.inside([0, 0, z], 0, () =>
      this.slab(
        [
          [x - wide / 2, y],
          [x - half, y],
          ...bow,
          [x + half, y],
          [x + wide / 2, y],
          [x + wide / 2, y + high],
          [x - wide / 2, y + high],
        ],
        deep,
        colour,
        style,
      ),
    );
  }

  /** An outline of x and y, `deep` long and centred on z. */
  slab(outline: Flat[], deep: number, colour: string, style = PLAIN) {
    const shape = new Shape(outline.map(([x, y]) => new Vector2(x, y)));
    this.shape(
      new ExtrudeGeometry(shape, { depth: deep, bevelEnabled: false }).translate(0, 0, -deep / 2),
      colour,
      style,
    );
  }

  finish() {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(this.spots, 3));
    geometry.setAttribute("color", new Float32BufferAttribute(this.colours, 3));
    geometry.setAttribute("face", new Float32BufferAttribute(this.faces, 3));
    geometry.computeVertexNormals();
    return geometry;
  }
}

/** How steep it is, for its width. */
const RISE = 0.5;

/** The roof of a Khmer hall along x: gables over gables, with their curled tips. */
export function khmerRoof(
  kit: Kit,
  long: number,
  wide: number,
  y: number,
  { tiers = 3, main = "#d98a2b", edge = "#2f7a4d", tip = "#f0c04a" } = {},
) {
  for (let i = 0; i < tiers; i++) {
    const length = long * (1 - i * 0.17);
    const half = (wide / 2) * (1 - i * 0.1);
    const high = wide * RISE;
    const lift = y + i * wide * 0.075;
    const gable = (grow: number): Flat[] => [
      [-half * grow, lift],
      [-half * 0.55 * grow, lift + high * 0.3 * grow],
      [0, lift + high * grow],
      [half * 0.55 * grow, lift + high * 0.3 * grow],
      [half * grow, lift],
    ];
    kit.inside([0, 0, 0], 90, () => kit.slab(gable(1), length, main));
    for (const end of [-1, 1]) {
      const x = (end * length) / 2;
      kit.inside([x, 0, 0], 90, () => kit.slab(gable(1.05), 0.7, edge));
      kit.inside([x + end * 0.36, 0, 0], 90, () => kit.slab(gable(0.8), 0.2, tip));
      kit.cone(0.3, wide * 0.22, [x, lift + high, 0], tip, 5);
    }
  }
  return y + (tiers - 1) * wide * 0.075 + wide * RISE;
}

/**
 * One material for the whole town; `night` lights its windows, and the rest is what glass mirrors.
 * The larger `air`, in metres, the clearer it is far away.
 */
export function townMaterial(air = 5200) {
  const night = { value: 0 };
  const eye = { value: new Vector3() };
  const sun = { value: new Vector3(0, 1, 0) };
  const [top, low] = [{ value: new Color() }, { value: new Color() }];
  const material = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { night, eye, sun, top, low });
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute vec3 face;\nvarying vec3 vFace;\nvarying vec3 vSpot;",
      )
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvFace = face;\nvec4 spot = vec4(position, 1.0);\n#ifdef USE_INSTANCING\nspot = instanceMatrix * spot;\n#endif\nvSpot = (modelMatrix * spot).xyz;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vFace;
        varying vec3 vSpot;
        uniform float night;
        uniform vec3 eye, sun, top, low;
        float mirror = 0.0;
        float pane = 0.0;
        float lit = 0.0;
        // Weather and wear, from broad stains down to the grain of plaster.
        float dot2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float cloudy(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(dot2(i), dot2(i + vec2(1, 0)), f.x), mix(dot2(i + vec2(0, 1)), dot2(i + vec2(1, 1)), f.x), f.y);
        }
        float side(float at, float gap, float soft) {
          return smoothstep(gap - soft, gap + soft, at) * (1.0 - smoothstep(1.0 - gap - soft, 1.0 - gap + soft, at));
        }`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        int kind = int(vFace.z + 0.1);
        if (kind == 7) {
          bool bar = fract(vFace.x * 5.0) < 0.22 || vFace.y > 0.9 || vFace.y < 0.08;
          if (!bar && fwidth(vFace.x) < 0.12) discard;
        } else if (kind == 4) {
          // Rows of tiles, each with its shaded foot.
          float row = vFace.y / 0.55;
          float fine = 1.0 - smoothstep(0.25, 0.7, fwidth(row));
          float tile = fract(sin(dot(floor(vec2(vFace.x / 0.5, row)), vec2(41.3, 289.1))) * 43758.5);
          diffuseColor.rgb *= 1.0 - fine * (0.2 * (1.0 - smoothstep(0.0, 0.35, fract(row))) + 0.12 * tile);
        } else if (kind > 0 && kind != 5 && kind != 8) {
          bool glass = kind == 2;
          vec2 at = vFace.xy / (glass ? vec2(2.4, 3.8) : vec2(3.2, 3.4));
          vec2 soft = clamp(fwidth(at), 0.001, 0.5);
          vec2 gap = glass ? vec2(0.05, 0.1) : vec2(0.24, at.y < 1.0 ? 0.12 : 0.24);
          pane = side(fract(at.x), gap.x, soft.x) * side(fract(at.y), gap.y, soft.y);
          // Far away the windows run together into one tone.
          float far = smoothstep(0.35, 0.9, max(soft.x, soft.y));
          pane = mix(pane, glass ? 0.7 : 0.25, far);
          float luck = fract(sin(dot(floor(at), vec2(12.9898, 78.233))) * 43758.5453);
          lit = pane * mix(step(glass ? 0.6 : 0.5, luck), 0.35, far);
          if (kind == 3 || kind == 6) {
            // Rain leaves its streaks, and every floor has a ledge with its shadow.
            float streak = sin(vFace.x * 1.7 + sin(vFace.x * 5.1)) * 0.5 + 0.5;
            diffuseColor.rgb *= 1.0 - 0.1 * streak * (1.0 - far);
            float rise = fract(at.y);
            float ledge = 1.0 - smoothstep(0.05, 0.05 + soft.y, rise);
            float under = smoothstep(0.9 - soft.y, 0.96, rise);
            diffuseColor.rgb *= 1.0 + (0.14 * ledge - 0.2 * under) * (1.0 - far);
            if (kind == 3 && at.y < 1.0 && at.y > 0.0) {
              // Metal shutters on the street, some of them open.
              float door = side(fract(at.x), 0.08, soft.x) * (1.0 - smoothstep(0.78, 0.78 + soft.y, at.y));
              float ribs = 0.9 + 0.1 * sin(at.y * 80.0) * (1.0 - smoothstep(0.02, 0.06, soft.y));
              vec3 metal = luck < 0.35 ? vec3(0.1, 0.11, 0.12) : luck < 0.6 ? vec3(0.42, 0.46, 0.48)
                : luck < 0.8 ? vec3(0.16, 0.3, 0.42) : vec3(0.2, 0.36, 0.28);
              diffuseColor.rgb = mix(diffuseColor.rgb, metal * ribs, door * mix(1.0, 0.6, far));
              lit = door * step(luck, 0.35) * (1.0 - far * 0.5);
              pane = 0.0;
            }
          }
          // Glass shows more of the sky the higher it is.
          if (glass) diffuseColor.rgb *= 0.86 + 0.3 * smoothstep(0.0, 90.0, vSpot.y);
          mirror = pane * (glass ? 1.0 : 0.55);
          if (!glass && far < 0.9 && pane > 0.0) {
            // Panes sit deep in the wall: its edge shades them above and at one side.
            float deep = max(smoothstep(0.62, 0.78, fract(at.y)), 1.0 - smoothstep(0.24, 0.31, fract(at.x)));
            float bars = 1.0 - smoothstep(0.012, 0.012 + soft.x, abs(fract(at.x) - 0.5));
            mirror *= 1.0 - 0.8 * deep * (1.0 - far);
            pane *= 1.0 - 0.6 * bars * (1.0 - far);
          }
          vec3 tint = glass ? diffuseColor.rgb * (0.75 + luck * 0.35) : vec3(0.1, 0.16, 0.2);
          diffuseColor.rgb = glass
            ? mix(diffuseColor.rgb * 1.5 + 0.08, tint, pane)
            : mix(diffuseColor.rgb, tint, pane * 0.85);
        }
        if (kind != 2 && kind != 5 && kind != 7 && kind != 8) {
          vec2 skin = kind == 0 ? vSpot.xz + vSpot.y : vec2(vSpot.x + vSpot.z, vSpot.y);
          float near = 1.0 - smoothstep(0.1, 0.9, fwidth(skin.x) + fwidth(skin.y));
          float worn = cloudy(skin * vec2(0.35, 0.16)) * 0.6 + cloudy(skin * 1.7) * 0.4;
          diffuseColor.rgb *= 0.88 + 0.2 * worn + near * 0.1 * (cloudy(skin * 9.0) - 0.5);
        }
        // Less of the sky reaches the foot of a wall.
        diffuseColor.rgb *= 0.74 + 0.26 * smoothstep(0.0, 7.0, vSpot.y);
        if (kind == 5 || kind == 8) diffuseColor.rgb = vColor.rgb;`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += vec3(1.0, 0.72, 0.36) * lit * night;
        if (kind == 5) totalEmissiveRadiance += diffuseColor.rgb * night * 1.6;
        if (kind == 8) totalEmissiveRadiance += diffuseColor.rgb * (0.7 + night);
        // Panes give back the sky, the more the flatter they are looked at.
        vec3 look = normalize(eye - vSpot);
        if (mirror > 0.0) {
          vec3 out_ = dot(normal, look) < 0.0 ? -normal : normal;
          vec3 back = reflect(-look, out_);
          float much = mirror * (0.16 + 0.75 * pow(1.0 - max(dot(look, out_), 0.0), 3.0)) * (1.0 - lit * night);
          vec3 sky = back.y > 0.0 ? mix(low, top, min(1.0, back.y * 1.5)) : low * 0.45;
          sky *= 1.0 - 0.75 * night;
          diffuseColor.rgb *= 1.0 - much;
          totalEmissiveRadiance += sky * much;
          totalEmissiveRadiance += vec3(1.0, 0.85, 0.6) * pow(max(dot(back, sun), 0.0), 180.0) * mirror * (1.0 - night);
        }
        if (fract(vFace.z + 0.05) > 0.15) totalEmissiveRadiance += diffuseColor.rgb * vec3(0.48, 0.38, 0.25) * night;`,
      )
      .replace(
        "#include <opaque_fragment>",
        `// The air between takes the colour of the horizon.
        outgoingLight = mix(outgoingLight, low, 0.75 * (1.0 - exp(-distance(eye, vSpot) / ${air.toFixed(1)})));
        #include <opaque_fragment>`,
      );
  };
  return { material, night, eye, sun, top, low };
}
