/** What stands and moves in the streets: lamps, poles with their cables, tuk-tuks, cars and motorbikes. */
import {
  AdditiveBlending,
  BufferGeometry,
  CircleGeometry,
  Color,
  Float32BufferAttribute,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  Vector3,
  type Material,
} from "three";
import { Kit, LAMP, SHINE, type Three } from "./kit";
import { lightAt, type placeCrossings, type Post, type Stop } from "./signals";
import { along, luck, type Stand, type Streets, type Way } from "./streets";

const UP = new Vector3(0, 1, 0);
export interface Put {
  x: number;
  z: number;
  turn: number;
  size?: number;
  colour?: string;
}
const where = ({ x, z, turn, size = 1 }: Put, y = 0) =>
  new Matrix4().compose(
    new Vector3(x, y, z),
    new Quaternion().setFromAxisAngle(UP, -turn),
    new Vector3(size, size, size),
  );

export function many(geometry: BufferGeometry, material: Material, puts: Put[], y = 0) {
  const mesh = new InstancedMesh(geometry, material, puts.length);
  puts.forEach((put, i) => {
    mesh.setMatrixAt(i, where(put, y));
    if (put.colour) mesh.setColorAt(i, new Color(put.colour));
  });
  return mesh;
}

/** Models look along x, as the street runs; the dark patch under each stands for its shadow. */
const model = (build: (kit: Kit) => void) => {
  const kit = new Kit();
  build(kit);
  return kit.finish();
};
const under = (kit: Kit, long: number, wide: number) =>
  kit.quad(
    [-long / 2, 0.09, -wide / 2],
    [long / 2, 0.09, -wide / 2],
    [long / 2, 0.09, wide / 2],
    [-long / 2, 0.09, wide / 2],
    "#3f4042",
  );
const wheels = (kit: Kit, r: number, wide: number, spots: [number, number][]) =>
  spots.forEach(([x, z]) => kit.bar([x, r, z - wide / 2], [x, r, z + wide / 2], r, "#1d1e22"));
const lights = (kit: Kit, x: number, y: number, zs: number[]) =>
  zs.forEach((z) => {
    kit.box([0.08, 0.18, 0.34], [x, y, z], "#fff3cf", LAMP);
    kit.box([0.08, 0.16, 0.3], [-x, y, z], "#d8332a", LAMP);
  });
/** One edge outlines the body from the side; it is then as wide as the vehicle. */
const body = (kit: Kit, outline: [number, number][], wide: number, colour: string) =>
  kit.slab(outline, wide, colour);

const MODELS = {
  car: () =>
    model((kit) => {
      under(kit, 4.5, 2);
      body(kit, [[-2.15, 0.35], [2.15, 0.35], [2.2, 0.75], [1.2, 0.98], [-2, 1.02], [-2.2, 0.8]], 1.75, "#ffffff"); // prettier-ignore
      body(
        kit,
        [
          [-1.75, 1],
          [1.15, 0.97],
          [0.45, 1.46],
          [-1.2, 1.48],
        ],
        1.6,
        "#2a333b",
      );
      body(
        kit,
        [
          [-1.22, 1.46],
          [0.46, 1.44],
          [0.3, 1.53],
          [-1.1, 1.54],
        ],
        1.5,
        "#ffffff",
      );
      wheels(kit, 0.33, 1.84, [[-1.35, 0], [1.35, 0]]); // prettier-ignore
      lights(kit, 2.17, 0.66, [-0.62, 0.62]);
    }),
  /** The pickup or large car that half the capital seems to drive. */
  suv: () =>
    model((kit) => {
      under(kit, 5, 2.2);
      body(
        kit,
        [
          [-2.4, 0.45],
          [2.4, 0.45],
          [2.45, 1],
          [1.5, 1.18],
          [-2.4, 1.2],
        ],
        1.9,
        "#ffffff",
      );
      body(
        kit,
        [
          [-2.3, 1.18],
          [1.45, 1.16],
          [0.75, 1.76],
          [-2.1, 1.78],
        ],
        1.75,
        "#252c33",
      );
      body(
        kit,
        [
          [-2.12, 1.76],
          [0.76, 1.74],
          [0.6, 1.86],
          [-2, 1.87],
        ],
        1.65,
        "#ffffff",
      );
      wheels(kit, 0.4, 1.98, [[-1.5, 0], [1.5, 0]]); // prettier-ignore
      lights(kit, 2.42, 0.86, [-0.68, 0.68]);
    }),
  tuktuk: () =>
    model((kit) => {
      under(kit, 3, 1.5);
      body(kit, [[-1.35, 0.35], [1.1, 0.35], [1.4, 0.75], [1.15, 1.05], [0.75, 0.6], [-1.35, 0.7]], 1.25, "#ffffff"); // prettier-ignore
      body(
        kit,
        [
          [-1.4, 1.78],
          [0.95, 1.74],
          [0.8, 1.9],
          [-1.3, 1.94],
        ],
        1.35,
        "#ffffff",
      );
      body(
        kit,
        [
          [1.12, 1.05],
          [1.16, 1.05],
          [0.94, 1.76],
          [0.9, 1.76],
        ],
        1.15,
        "#8fa9b5",
      );
      for (const z of [-0.6, 0.6])
        for (const x of [-1.3, -0.1]) kit.box([0.06, 1.15, 0.06], [x, 0.66, z], "#3a3d42");
      kit.box([0.3, 0.6, 1.1], [-1.1, 0.7, 0], "#3d2a2a");
      rider(kit, 0.35, 0.62, "#8c9db0");
      wheels(kit, 0.27, 0.16, [[-0.95, -0.6], [-0.95, 0.6], [1.15, 0]]); // prettier-ignore
      lights(kit, 1.38, 0.8, [0]);
    }),
  moto: () =>
    model((kit) => {
      under(kit, 1.9, 0.7);
      wheels(kit, 0.29, 0.11, [[-0.62, 0], [0.62, 0]]); // prettier-ignore
      body(kit, [[-0.75, 0.62], [-0.2, 0.36], [0.4, 0.4], [0.62, 0.95], [0.42, 0.98], [0.2, 0.62]], 0.26, "#ffffff"); // prettier-ignore
      kit.box([0.75, 0.1, 0.27], [-0.3, 0.7, 0], "#25262b");
      kit.box([0.06, 0.06, 0.62], [0.42, 1, 0], "#25262b");
      rider(kit, -0.15, 0.78, "#5f7fa6");
      lights(kit, 0.66, 0.76, [0]);
    }),
};
function rider(kit: Kit, x: number, y: number, shirt: string) {
  kit.bar([x, y, 0], [x + 0.08, y + 0.56, 0], 0.2, shirt, 0.17);
  kit.ball([0.15, 0.17, 0.15], [x + 0.1, y + 0.76, 0], "#33353b", 7);
  for (const z of [-0.17, 0.17]) {
    kit.bar([x, y + 0.03, z * 0.7], [x + 0.36, y - 0.02, z], 0.08, "#2f3440");
    kit.bar([x + 0.06, y + 0.5, z], [x + 0.45, y + 0.28, z * 1.4], 0.05, shirt);
  }
}

const lampPost = () =>
  model((kit) => {
    kit.bar([0, 0, 0], [0, 7.6, 0], 0.1, "#6d7275", 0.06);
    // The arm reaches over the street, which lies towards -z.
    kit.bar([0, 7.5, 0], [0, 7.9, -1.7], 0.05, "#6d7275");
    kit.box([0.28, 0.1, 0.75], [0, 7.8, -1.8], "#fff0c8", LAMP);
  });
const pole = () =>
  model((kit) => {
    kit.box([0.26, 8.4, 0.2], [0, 0, 0], "#a7a49c");
    kit.box([0.1, 0.12, 1.7], [0, 7.9, 0], "#6f665b");
    kit.box([0.45, 0.6, 0.32], [0.1, 5.4, 0.2], "#8b8f8e");
  });
/** After the signals of imeta.cam: a mast over the lanes with two heads, and a low one beside. */
const HEADS: Three[] = [[-0.16, 5.05, -1.7], [-0.16, 5.05, -4.1], [-0.2, 2.5, 0]]; // prettier-ignore
const signalPost = () =>
  model((kit) => {
    kit.bar([0, 0, 0], [0, 6.3, 0], 0.11, "#9aa0a8", 0.08);
    kit.bar([0, 6.05, 0], [0, 6.2, -4.7], 0.06, "#9aa0a8");
    for (const [x, y, z] of HEADS) {
      kit.box([0.04, 1.3, 0.66], [x + 0.14, y - 0.1, z], "#f2c200");
      kit.box([0.26, 1.1, 0.46], [x, y, z], "#16181c");
    }
  });
/** One colour of all three heads, turned to those who come. */
const lens = (n: number) =>
  model((kit) => {
    for (const [x, y, z] of HEADS) {
      const at = y + 0.9 - n * 0.35;
      // Eight-sided, in three bands.
      const [r, s, face] = [0.15, 0.062, x - 0.14];
      const bands = [[-r, s, -s, r], [-s, r, s, r], [s, r, r, s]] as const; // prettier-ignore
      for (const [y1, half1, y2, half2] of bands)
        kit.quad(
          [face, at + y1, z - half1],
          [face, at + y1, z + half1],
          [face, at + y2, z + half2],
          [face, at + y2, z - half2],
          "#ffffff",
          SHINE,
        );
    }
  });
const LENSES = [
  { light: "red", on: "#ff3b2f", off: "#3d0d0b" },
  { light: "amber", on: "#ffb21f", off: "#3b2a06" },
  { light: "green", on: "#33f59a", off: "#08301d" },
] as const;

/** Zebra stripes, and the line to wait behind. */
export function paintRoad(crossings: ReturnType<typeof placeCrossings>, posts: Post[]) {
  const kit = new Kit();
  const bar = (x: number, z: number, turn: number, long: number, wide: number, side: number) => {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const at = (u: number, v: number): Three => [x + c * u - s * v, 0.08, z + s * u + c * v];
    kit.quad(
      at(-long / 2, side - wide / 2),
      at(long / 2, side - wide / 2),
      at(long / 2, side + wide / 2),
      at(-long / 2, side + wide / 2),
      "#ece7da",
    );
  };
  for (const { x, z, turn, wide } of crossings)
    for (let v = -wide / 2 + 0.6; v < wide / 2 - 0.2; v += 1.1) bar(x, z, turn, 3, 0.55, v);
  for (const { x, z, turn } of posts) bar(x, z, turn, 0.4, 3.2, -3.2);
  return kit.finish();
}
const HANGS: [y: number, z: number][] = [[8.05, -0.75], [8.05, 0], [8.05, 0.75], [6.6, 0.15], [6.35, 0.1], [6.1, 0.18]]; // prettier-ignore

const FLEET = ["car", "suv", "tuktuk", "moto"] as const;
type Kind = (typeof FLEET)[number];
const PAINTS: Record<Kind, string[]> = {
  car: ["#e9eaec", "#b8bcc2", "#33363b", "#7c1f24", "#26466e", "#d6d0c2"],
  suv: ["#f0f0ee", "#24262a", "#24262a", "#8d9196", "#5a4a3a"],
  tuktuk: ["#2f8f5b", "#e0b43a", "#2d6fb0", "#c0392f", "#5b4a86"],
  moto: ["#c22a35", "#2b2d33", "#2b2d33", "#2f63a8", "#d8d8d8"],
};
const kindOf = (n: number): Kind =>
  n < 0.56 ? "moto" : n < 0.74 ? "tuktuk" : n < 0.89 ? "car" : "suv";

interface Mover {
  way: Way;
  kind: Kind;
  /** Metres along its way, in its own direction. */
  from: number;
  speed: number;
  aside: number;
  back: boolean;
  colour: string;
  i: number;
  /** The red light it stands at. */
  held?: Stop;
}
/** Metres a waiting vehicle takes up. */
const ROOM = { moto: 2.3, tuktuk: 3.8, car: 5.6, suv: 6 };

/** Everything of one tile that stands still. `size` tells how much of it, from 0 to 1. */
export function furnish(streets: Streets, size: number) {
  const thin = <T>(list: T[], most: number) => {
    const every = Math.max(1, list.length / (most * size));
    return Array.from(
      { length: Math.floor(list.length / every) },
      (_, i) => list[Math.floor(i * every)]!,
    );
  };
  const facing = (stand: Stand): Put => ({
    ...stand,
    turn: stand.turn + (stand.side < 0 ? Math.PI : 0),
  });
  const lamps = thin(streets.lamps(), 420).map(facing);
  const rows: Stand[][] = [];
  let count = 0;
  for (const row of streets.poles())
    if (count < 420 * size) count += rows[rows.push(row) - 1]!.length;
  const parked = Object.fromEntries(FLEET.map((kind) => [kind, [] as Put[]])) as Record<
    Kind,
    Put[]
  >;
  for (const spot of thin(streets.parked(), 520)) {
    const seed = spot.x * 3.1 + spot.z;
    const kind = kindOf(luck(seed) * 0.98);
    // Motorbikes stand across the kerb, the others along it.
    const turn = spot.turn + (kind === "moto" ? Math.PI / 2 : 0) + (luck(seed + 1) - 0.5) * 0.15;
    parked[kind].push({ ...spot, turn, colour: pickPaint(kind, seed + 2) });
  }
  return { lamps, poles: rows.flat(), wires: wires(rows), parked };
}
const pickPaint = (kind: Kind, seed: number) =>
  PAINTS[kind][Math.floor(luck(seed) * PAINTS[kind].length)]!;

/** Cables that sag between one pole and the next. */
function wires(rows: Stand[][]) {
  const points: number[] = [];
  for (const row of rows)
    for (let i = 1; i < row.length; i++) {
      const [a, b] = [row[i - 1]!, row[i]!];
      if (Math.hypot(a.x - b.x, a.z - b.z) > 60) continue;
      HANGS.forEach(([y, z], n) => {
        const end = (stand: Stand): Three => [
          stand.x - Math.sin(stand.turn) * z,
          y,
          stand.z + Math.cos(stand.turn) * z,
        ];
        const [p, q] = [end(a), end(b)];
        const sag = 0.6 + n * 0.12;
        let old = p;
        for (let k = 1; k <= 5; k++) {
          const part = k / 5;
          const next: Three = [
            p[0] + (q[0] - p[0]) * part,
            y - sag * 4 * part * (1 - part),
            p[2] + (q[2] - p[2]) * part,
          ];
          points.push(...old, ...next);
          old = next;
        }
      });
    }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(points, 3));
  return geometry;
}

/** The models once, for every tile. */
export function makeLife(material: Material, eye: { value: Vector3 }) {
  const shapes = Object.fromEntries(FLEET.map((kind) => [kind, MODELS[kind]()])) as Record<
    Kind,
    BufferGeometry
  >;
  const posts = { lamp: lampPost(), pole: pole(), signal: signalPost() };
  const lenses = LENSES.map((colours, n) => ({ ...colours, geometry: lens(n) }));
  const pool = new CircleGeometry(7, 20).rotateX(-Math.PI / 2);
  const glow = [1, ...Array<number>(21).fill(0)];
  pool.setAttribute(
    "color",
    new Float32BufferAttribute(
      glow.flatMap((v) => [v, v * 0.72, v * 0.38]),
      3,
    ),
  );
  const shine = new MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    opacity: 0,
  });
  const cable = new LineBasicMaterial({ color: "#26272a", transparent: true, opacity: 0.75 });
  // A line is never thinner than a pixel, so far cables would run together into black bars.
  cable.onBeforeCompile = (shader) => {
    shader.uniforms.eye = eye;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWire;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvWire = position;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 eye;\nvarying vec3 vWire;")
      .replace(
        "#include <opaque_fragment>",
        "#include <opaque_fragment>\ngl_FragColor.a *= 1.0 - smoothstep(60.0, 260.0, distance(eye, vWire));",
      );
  };

  /** The traffic: always the same number of vehicles on the ways of a tile. */
  const populate = (ways: Way[]): Mover[] =>
    ways
      .filter(({ kind, long }) => /trunk|primary|secondary|tertiary|minor/.test(kind) && long > 50)
      .flatMap((way, n) => {
        const big = way.kind !== "minor";
        const gap = { tertiary: 38, minor: 85 }[way.kind] ?? 24;
        return Array.from({ length: Math.floor(way.long / gap) }, (_, i): Mover => {
          const seed = way.line[0]![0] + n * 17.3 + i * 5.7;
          const kind = kindOf(luck(seed));
          const back = !way.oneWay && i % 2 === 1;
          // On the right; motorbikes keep nearer the kerb.
          const lane = way.oneWay ? luck(seed + 1) * 0.76 - 0.38 : kind === "moto" ? 0.36 : 0.23;
          return {
            way,
            kind,
            back,
            from: (i + luck(seed + 2)) * gap,
            speed: (big ? 7 : 4) * (0.8 + luck(seed + 3) * 0.4),
            aside: way.wide * lane,
            colour: pickPaint(kind, seed + 4),
            i: 1,
          };
        });
      });

  /** How far it is along its way now; at a red light it waits behind those already there. */
  const drive = (mover: Mover, seconds: number, passed: number) => {
    const { way, back, kind } = mover;
    const row = kind === "moto" ? "moto" : "other";
    if (mover.held) {
      if (lightAt(mover.held.axis, seconds) !== "green") return mover.from;
      mover.held = undefined;
    }
    const next = mover.from + mover.speed * passed;
    for (const stop of way.stops ?? []) {
      if (stop.back !== back) continue;
      if (lightAt(stop.axis, seconds) === "green") {
        stop.queue[row] = 0;
        continue;
      }
      const line = stop.at - 1.5 - ROOM[kind] / 2 - stop.queue[row];
      if (mover.from > line || next < line) continue;
      stop.queue[row] += ROOM[kind];
      mover.held = stop;
      return (mover.from = line);
    }
    return (mover.from = next % way.long);
  };
  let before = 0;

  const MOST = 260;
  const fleet = FLEET.map((kind) => {
    const mesh = new InstancedMesh(shapes[kind], material, MOST);
    mesh.setColorAt(0, new Color("#ffffff"));
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    return { kind, mesh, own: [] as Mover[] };
  });

  return {
    shapes,
    posts,
    pool,
    shine,
    cable,
    drive: populate,
    /** The same rule for one vehicle, apart from any picture. */
    step: drive,
    fleet: fleet.map(({ mesh }) => mesh),
    lines: (geometry: BufferGeometry) => new LineSegments(geometry, cable),
    /** Chooses who is near enough to be seen. */
    near(movers: Mover[], [x, z]: [number, number], reach: number, share: number) {
      const close = movers.filter(({ way }) =>
        way.line.some(([a, b]) => Math.hypot(a - x, b - z) < reach),
      );
      for (const part of fleet) {
        part.own = close
          .filter(({ kind }) => kind === part.kind)
          .slice(0, Math.floor(MOST * share));
        part.mesh.count = part.own.length;
        part.own.forEach(({ colour }, i) => part.mesh.setColorAt(i, new Color(colour)));
        part.mesh.instanceColor!.needsUpdate = true;
      }
    },
    /** The lights of some signals, to be switched by `turn`. */
    lights(signals: Post[]) {
      if (!signals.length) return { meshes: [], turn: () => undefined };
      const meshes = lenses.map(({ geometry }) => many(geometry, material, signals));
      let shown = "";
      return {
        meshes,
        turn(seconds: number) {
          const now = [lightAt(0, seconds), lightAt(1, seconds)] as const;
          if (shown === now.join()) return;
          shown = now.join();
          lenses.forEach(({ light, on, off }, n) => {
            const [bright, dull] = [new Color(on), new Color(off)];
            signals.forEach(({ axis }, i) =>
              meshes[n]!.setColorAt(i, now[axis] === light ? bright : dull),
            );
            meshes[n]!.instanceColor!.needsUpdate = true;
          });
        },
      };
    },
    /** Moves everybody on; `seconds` since any beginning. */
    move(seconds: number) {
      const passed = Math.min(0.2, Math.max(0, seconds - before));
      before = seconds;
      const matrix = new Matrix4();
      for (const { mesh, own } of fleet) {
        own.forEach((mover, i) => {
          const { way, back, aside } = mover;
          const gone = drive(mover, seconds, passed);
          const spot = along(way, back ? way.long - gone : gone, mover.i);
          mover.i = spot.i;
          const turn = spot.turn + (back ? Math.PI : 0);
          const x = spot.x - Math.sin(turn) * aside;
          const z = spot.z + Math.cos(turn) * aside;
          // Small at either end of its way, where it comes and goes.
          const size = Math.min(1, Math.max(0.01, Math.min(gone, way.long - gone) / 6));
          const [c, s] = [Math.cos(turn) * size, Math.sin(turn) * size];
          mesh.setMatrixAt(i, matrix.set(c, 0, -s, x, 0, size, 0, 0, s, 0, c, z, 0, 0, 0, 1));
        });
        mesh.instanceMatrix.needsUpdate = true;
      }
    },
    remove() {
      for (const { mesh } of fleet) mesh.dispose();
      for (const shape of [...Object.values(shapes), ...Object.values(posts), pool])
        shape.dispose();
      for (const { geometry } of lenses) geometry.dispose();
      shine.dispose();
      cable.dispose();
    },
  };
}
export type { Mover };
