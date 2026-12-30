/** What Khmer buildings are put together from: tiered roofs with horns, towers, spires and halls. */
import { PLAIN, TILED, type Kit, type Three } from "./kit";

export interface Landmark {
  name: string;
  lon: number;
  lat: number;
  /** Circles, in metres east and north, whose houses on the map the model replaces. */
  clear: [east: number, north: number, radius: number][];
  /** Lit up at night. */
  floodlit?: boolean;
  build: (kit: Kit) => void;
}

export type Flat = [x: number, y: number];

/** Stone or gold as it looks upright, turned to the light, and under an edge. */
export interface Paint {
  main: string;
  lit: string;
  deep: string;
}

export const GOLD: Paint = { main: "#e0a93a", lit: "#f3cc66", deep: "#a8741f" };

/** One corner after another, a quarter of the way round at a time. */
const allRound = (corner: Flat[]) =>
  [0, 1, 2, 3].flatMap((quarter) =>
    corner.map(([x, z]): Flat => {
      const [cos, sin] = [
        [1, 0],
        [0, 1],
        [-1, 0],
        [0, -1],
      ][quarter] as Flat;
      return [x * cos - z * sin, x * sin + z * cos];
    }),
  );

/** Half as wide as it is at 1; the corners go back in three steps. */
export const CORNER: Flat[] = [
  [1, 0.52],
  [0.9, 0.52],
  [0.9, 0.7],
  [0.8, 0.7],
  [0.8, 0.8],
  [0.7, 0.8],
  [0.7, 0.9],
  [0.52, 0.9],
  [0.52, 1],
];
export const PLAN = allRound(CORNER);
/** The same with a single step, for what is small or far up. */
export const CROSS = allRound([
  [1, 0.5],
  [0.82, 0.5],
  [0.82, 0.82],
  [0.5, 0.82],
  [0.5, 1],
]);

/** A square whose corners are only just cut in, for broad terraces. */
export const YARD = allRound([
  [1, 0.86],
  [0.94, 0.86],
  [0.94, 0.94],
  [0.86, 0.94],
  [0.86, 1],
]);

/** Rings of a plan, one over the other: half widths and heights. */
export function rings(kit: Kit, plan: Flat[], profile: Flat[], paint: Paint, closed = true) {
  for (let i = 1; i < profile.length; i++) {
    const [[r, y], [s, h]] = [profile[i - 1]!, profile[i]!];
    // What hangs over is in its own shade, and what looks up is in the light.
    const colour = s > r + 0.05 ? paint.deep : h - y < 0.12 ? paint.lit : paint.main;
    plan.forEach(([x, z], k) => {
      const [u, w] = plan[(k + 1) % plan.length]!;
      kit.quad([u * r, y, w * r], [x * r, y, z * r], [x * s, h, z * s], [u * s, h, w * s], colour);
    });
  }
  if (!closed) return;
  const [r, y] = profile[profile.length - 1]!;
  plan.forEach(([x, z], k) => {
    const [u, w] = plan[(k + 1) % plan.length]!;
    kit.triangle([[0, y, 0], [u * r, y, w * r], [x * r, y, z * r]], paint.lit); // prettier-ignore
  });
}

/** The curled horn at the end of a ridge; it leans out along x. */
export function horn(kit: Kit, at: Three, turn: number, high: number, colour: string) {
  const outline: Flat[] = [
    [-0.12, -0.05],
    [0.1, -0.05],
    [0.17, 0.25],
    [0.36, 0.46],
    [0.45, 0.68],
    [0.34, 1],
    [0.33, 0.72],
    [0.22, 0.56],
    [-0.02, 0.36],
  ];
  kit.inside(at, turn, () =>
    kit.slab(
      outline.map(([x, y]): Flat => [x * high, y * high]),
      high * 0.07,
      colour,
    ),
  );
}

export interface RoofLook {
  tiers?: number;
  /** The tiles, and the band of other tiles along their edges. */
  main?: string;
  edge?: string;
  /** Horns, ridges and the boards along the gables. */
  tip?: string;
  /** The carved field between them. */
  gable?: string;
  /** How steep it is, for its width. */
  rise?: number;
  /** How high the horns are, for its width. */
  horns?: number;
}

/** Four corners in whichever order makes them look `out`, so that shadows fall right. */
function face(
  kit: Kit,
  out: Three,
  a: Three,
  b: Three,
  c: Three,
  d: Three,
  colour: string,
  style = PLAIN,
  marks?: Flat[],
) {
  const [[ux, uy, uz], [vx, vy, vz]] = [b, d].map((p): Three => [p[0] - a[0], p[1] - a[1], p[2] - a[2]]) as [Three, Three]; // prettier-ignore
  const looks = (uy * vz - uz * vy) * out[0] + (uz * vx - ux * vz) * out[1] + (ux * vy - uy * vx) * out[2]; // prettier-ignore
  if (looks >= 0) kit.quad(a, b, c, d, colour, style, marks);
  else kit.quad(d, c, b, a, colour, style, marks && [...marks].reverse());
}

/** The roof of a Khmer hall along x: gables over gables, and one skirt of tiles all the way round. */
export function khmerRoof(
  kit: Kit,
  long: number,
  wide: number,
  y: number,
  {
    tiers = 3,
    main = "#d98a2b",
    edge = "#2f7a4d",
    tip = "#f0c04a",
    gable = "#d2a13c",
    rise = 0.6,
    horns = 0.2,
  }: RoofLook = {},
) {
  const rim = Math.min(1, wide * 0.055);
  const mix = (a: Flat, b: Flat, t: number): Flat => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
  ];
  for (let i = 0; i < tiers; i++) {
    const end = (long / 2) * (1 - i * 0.17);
    const half = (wide / 2) * (1 - i * 0.09);
    const high = wide * rise;
    const lift = y + i * wide * 0.075;
    // From the eaves up to the ridge, with the step where the skirt meets the steep part.
    const eave: Flat = [half, lift];
    const step: Flat = [half * 0.66, lift + high * 0.22];
    const foot: Flat = [half * 0.6, lift + high * 0.3];
    const knee: Flat = [half * 0.28, lift + high * 0.62];
    const ridge: Flat = [0, lift + high];
    const out = i ? 0 : half * 0.34;
    for (const side of [-1, 1]) {
      const slope = (low: Flat, up: Flat, xa: number, xb: number, colour: string) => {
        const top = low[1] + Math.hypot(up[0] - low[0], up[1] - low[1]);
        face(
          kit,
          [0, 1, side],
          [-xa, low[1], side * low[0]],
          [xa, low[1], side * low[0]],
          [xb, up[1], side * up[0]],
          [-xb, up[1], side * up[0]],
          colour,
          TILED,
          [
            [-xa, low[1]],
            [xa, low[1]],
            [xb, top],
            [-xb, top],
          ],
        );
      };
      const field = (low: Flat, up: Flat, xa: number, xb: number, hem: number) => {
        const hemmed = mix(low, up, hem);
        const x = xa + (xb - xa) * hem;
        if (hem) slope(low, hemmed, xa, x, edge);
        slope(hemmed, up, x - rim, xb - rim, main);
        // The bands at both ends.
        for (const way of [-1, 1])
          face(
            kit,
            [0, 1, side],
            [way * (x - rim), hemmed[1], side * hemmed[0]],
            [way * x, hemmed[1], side * hemmed[0]],
            [way * xb, up[1], side * up[0]],
            [way * (xb - rim), up[1], side * up[0]],
            edge,
          );
      };
      field(eave, step, end + out, end, 0.24);
      field(foot, knee, end, end, 0.14);
      field(knee, ridge, end, end, 0);
      // The board along the eaves, and the wall in the step.
      const x = end + out;
      face(kit, [0, 1, side], [-x, eave[1] - 0.35, side * eave[0]], [x, eave[1] - 0.35, side * eave[0]], [x, eave[1], side * eave[0]], [-x, eave[1], side * eave[0]], tip); // prettier-ignore
      face(kit, [0, 1, side], [-end, step[1], side * foot[0]], [end, step[1], side * foot[0]], [end, foot[1], side * foot[0]], [-end, foot[1], side * foot[0]], tip); // prettier-ignore
    }
    const x = end + out;
    face(kit, [0, -1, 0], [-x, lift - 0.3, -half], [x, lift - 0.3, -half], [x, lift - 0.3, half], [-x, lift - 0.3, half], "#8a6a45"); // prettier-ignore
    kit.box([end * 2, 0.35, 0.4], [0, ridge[1] - 0.12, 0], tip);
    for (const way of [-1, 1]) {
      if (!i) {
        // The skirt goes round the end too.
        const [low, up]: [number, number] = [way * x, way * end];
        face(kit, [way, 1, 0], [low, lift, -half], [low, lift, half], [up, step[1], step[0]], [up, step[1], -step[0]], main, TILED, [[-half, 0], [half, 0], [step[0], out], [-step[0], out]]); // prettier-ignore
        face(kit, [way, 1, 0], [low, lift - 0.35, -half], [low, lift - 0.35, half], [low, lift, half], [low, lift, -half], tip); // prettier-ignore
      }
      kit.inside([way * end, 0, 0], way > 0 ? 0 : 180, () => {
        const wall = -0.35;
        if (i)
          face(kit, [1, 0, 0], [wall, lift, -half], [wall, lift, half], [wall, step[1], step[0]], [wall, step[1], -step[0]], edge); // prettier-ignore
        face(kit, [1, 0, 0], [wall, step[1], -foot[0]], [wall, step[1], foot[0]], [wall, foot[1], foot[0]], [wall, foot[1], -foot[0]], gable); // prettier-ignore
        face(kit, [1, 0, 0], [wall, foot[1], -foot[0]], [wall, knee[1], -knee[0]], [wall, knee[1], knee[0]], [wall, foot[1], foot[0]], gable); // prettier-ignore
        kit.triangle([[wall, knee[1], -knee[0]], [wall, ridge[1], 0], [wall, knee[1], knee[0]]], gable); // prettier-ignore
        // A smaller field in the light within the carved one.
        const core = foot[1] + high * 0.1;
        kit.triangle([[wall + 0.12, core, -foot[0] * 0.55], [wall + 0.12, core + high * 0.34, 0], [wall + 0.12, core, foot[0] * 0.55]], tip); // prettier-ignore
        const thick = Math.max(0.3, wide * 0.035);
        const board: Flat[] = [
          [foot[0] + thick, foot[1] - thick * 0.4],
          [knee[0] + thick * 0.5, knee[1] + thick * 0.4],
          [0, ridge[1] + thick * 0.6],
        ];
        const inner: Flat[] = [
          [0, ridge[1] - thick * 1.7],
          [knee[0] - thick * 0.7, knee[1] - thick * 0.9],
          [foot[0] - thick * 0.6, foot[1] - thick * 0.4],
        ];
        const flip = ([a, b]: Flat): Flat => [-a, b];
        kit.inside([0, 0, 0], 90, () =>
          kit.slab(
            [
              ...board,
              ...board.slice(0, 2).reverse().map(flip),
              ...inner.slice(1).reverse().map(flip),
              ...inner,
            ],
            0.45,
            tip,
          ),
        );
        horn(kit, [0, ridge[1], 0], 0, wide * horns, tip);
        for (const side of [-1, 1])
          horn(kit, [0, foot[1], side * foot[0]], -90 * side, wide * horns * 0.62, tip);
      });
    }
  }
  return y + (tiers - 1) * wide * 0.075 + wide * rise;
}

/** A tower of Angkor: storeys that swell and close like a bud of lotus, with a flame over each edge. */
export function prasat(
  kit: Kit,
  half: number,
  high: number,
  y: number,
  paint: Paint,
  { storeys = 7, body = 0.26, plan = CROSS } = {},
) {
  const foot = high * body;
  const crown = high * 0.09;
  const profile: Flat[] = [
    [half * 1.08, y],
    [half * 1.08, y + foot * 0.1],
    [half, y + foot * 0.14],
    [half, y + foot * 0.84],
    [half * 1.14, y + foot * 0.9],
    [half * 1.14, y + foot],
  ];
  const wide = (t: number) => half * Math.sqrt(Math.max(0.02, 1 - t ** 1.9 * 0.93));
  const rise = high - foot - crown;
  let at = y + foot;
  for (let i = 0; i < storeys; i++) {
    const [t, next] = [i / storeys, (i + 1) / storeys];
    // Lower storeys are higher.
    const to = y + foot + rise * (1 - (1 - next) ** 1.25);
    const [r, edge] = [wide(t) * 0.92, wide(t + 0.4 / storeys) * 1.03];
    profile.push([r, at + 0.02], [r, to - (to - at) * 0.34], [edge, to - (to - at) * 0.2], [edge, to]); // prettier-ignore
    const flame = (to - at) * 0.75;
    for (const turn of [0, 90, 180, 270])
      kit.inside([0, at, 0], turn, () => {
        const x = r * 1.1;
        for (const [z, w] of [
          [0, r * 0.3],
          [-r * 0.66, r * 0.13],
          [r * 0.66, r * 0.13],
        ] as const)
          kit.triangle([[z ? x * 0.84 : x, 0, z - w], [z ? x * 0.84 : x, 0, z + w], [x * 0.84, flame, z]], paint.lit); // prettier-ignore
      });
    at = to;
  }
  rings(kit, plan, profile, paint);
  const r = wide(1) * 1.25;
  kit.turned(
    [
      [r, 0],
      [r * 1.3, crown * 0.2],
      [r * 0.9, crown * 0.45],
      [r * 0.5, crown * 0.55],
      [r * 0.55, crown * 0.7],
      [0.02, crown],
    ],
    [0, at, 0],
    paint.main,
    10,
  );
}

/** The gilded spire over a palace: a few steep storeys, and a long needle of rings. */
export function spire(kit: Kit, half: number, high: number, y: number, paint = GOLD, storeys = 5) {
  const body = high * 0.42;
  const profile: Flat[] = [];
  for (let i = 0; i < storeys; i++) {
    const r = half * (1 - (i / storeys) * 0.72);
    const [a, b] = [y + (body * i) / storeys, y + (body * (i + 1)) / storeys];
    profile.push([r * 0.86, a], [r * 0.8, b - (b - a) * 0.35], [r, b - (b - a) * 0.2], [r, b]);
    for (const turn of [45, 135, 225, 315])
      horn(kit, [r * 1.08 * Math.cos((turn * Math.PI) / 180), b - 0.1, -r * 1.08 * Math.sin((turn * Math.PI) / 180)], turn, (b - a) * 0.8, paint.lit); // prettier-ignore
  }
  rings(kit, CROSS, profile, paint);
  const r = half * 0.34;
  const needle: Flat[] = [[r, 0]];
  for (let i = 0; i < 5; i++) {
    const t = i / 5;
    const w = r * (1 - t * 0.78);
    needle.push([w, high * 0.5 * t * 0.55 + 0.01], [w * 1.25, high * 0.5 * (t + 0.08) * 0.55], [w * 0.85, high * 0.5 * (t + 0.14) * 0.55]); // prettier-ignore
  }
  needle.push([r * 0.16, high * 0.36], [0.03, high * 0.58]);
  kit.turned(needle, [0, y + body, 0], paint.main, 10);
}

/** Pillars round a rectangle, each with its foot, its head and the bracket under the eaves. */
export function colonnade(
  kit: Kit,
  [long, wide]: Flat,
  y: number,
  high: number,
  { gap = 4.6, thick = 0.7, colour = "#fbf5e6", bracket = "" } = {},
) {
  const [across, along] = [Math.max(2, Math.round(wide / gap)), Math.max(2, Math.round(long / gap))]; // prettier-ignore
  const post = (x: number, z: number, looks: number) =>
    kit.inside([x, y, z], looks, () => {
      kit.box([thick, high, thick], [0, 0, 0], colour);
      kit.box([thick * 1.5, high * 0.06, thick * 1.5], [0, 0, 0], colour);
      if (!bracket) return;
      kit.box([thick * 1.4, high * 0.05, thick * 1.4], [0, high * 0.78, 0], bracket);
      kit.slab(
        [
          [thick * 0.5, high * 0.8],
          [thick * 2.6, high],
          [thick * 0.5, high],
        ],
        thick * 0.5,
        bracket,
      );
    });
  for (let i = 0; i <= along; i++)
    for (const side of [-1, 1]) post((i / along - 0.5) * long, (side * wide) / 2, -90 * side);
  for (let i = 1; i < across; i++)
    for (const side of [-1, 1])
      post((side * long) / 2, (i / across - 0.5) * wide, side > 0 ? 0 : 180);
}

/** Steps that go down along x, from `high` to the ground; walls beside them if `cheek`. */
export function steps(
  kit: Kit,
  [x, y, z]: Three,
  turn: number,
  [wide, high, run]: Three,
  colour: string,
  cheek = "",
) {
  const count = Math.max(3, Math.round(high / 0.45));
  kit.inside([x, y, z], turn, () => {
    for (let i = 0; i < count; i++) {
      const part = (i + 1) / count;
      kit.box([run / count + 0.02, high * (1 - part * 0.98), wide], [((i + 0.5) / count) * run, 0, 0], colour); // prettier-ignore
    }
    if (cheek)
      for (const side of [-1, 1])
        kit.inside([0, 0, side * (wide / 2 + 0.4)], 0, () =>
          kit.slab(
            [
              [0, 0],
              [run + 0.6, 0],
              [run + 0.6, 0.8],
              [run, 0.9],
              [0, high + 0.8],
            ],
            0.8,
            cheek,
          ),
        );
  });
}

/** Tall openings side by side on both long walls, each in its frame. */
export function openings(
  kit: Kit,
  [long, wide]: Flat,
  y: number,
  [broad, high]: Flat,
  count: number,
  dark: string,
  frame: string,
) {
  for (let i = 0; i < count; i++)
    for (const side of [-1, 1]) {
      const x = ((i + 0.5) / count - 0.5) * long;
      kit.box([broad * 1.35, high * 1.08, 0.24], [x, y, (side * wide) / 2], frame);
      kit.box([broad, high, 0.4], [x, y, (side * wide) / 2], dark);
      kit.inside([x, y + high * 1.08, (side * (wide + 0.1)) / 2], 0, () =>
        kit.slab(
          [
            [-broad * 0.75, 0],
            [broad * 0.75, 0],
            [0, broad * 0.8],
          ],
          0.24,
          frame,
        ),
      );
    }
}

/** A plain pagoda: a hall with columns round it under a tiered roof. */
export function vihara(kit: Kit, long: number, wide: number, look: RoofLook = {}) {
  const wall = 6;
  kit.box([long, 0.5, wide], [0, 0, 0], "#d9cfbb");
  kit.box([long * 0.96, 0.5, wide * 0.94], [0, 0.5, 0], "#e4dccb");
  kit.box([long * 0.8, wall, wide * 0.62], [0, 1, 0], "#f3e6c4");
  openings(kit, [long * 0.76, wide * 0.62], 2, [1.2, 2.6], Math.max(2, Math.round(long / 7)), "#6b3a22", "#e0b65a"); // prettier-ignore
  colonnade(kit, [long * 0.92, wide * 0.88], 1, wall, { gap: 5.4 });
  return khmerRoof(kit, long, wide, wall + 1.3, { tiers: 3, ...look });
}
