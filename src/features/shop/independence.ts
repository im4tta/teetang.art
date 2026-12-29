/**
 * The Independence Monument, after photographs of it from the street: four stepped corner
 * piers, five storeys that close like a lotus, and a hundred nagas at their edges.
 */
import { PLAIN, type Kit, type Three } from "./kit";

type Flat = [x: number, y: number];

const STONE = "#ad6f5e";
const LIT = "#c4806d";
const DEEP = "#7b4b42";
const INNER = "#b3a9a0";
const STAIR = "#b9aa9e";

/** Half as wide as it is at 1; the corners go back in three steps. */
const CORNER: Flat[] = [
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
/** Where the five nagas of a corner stand, and the way each one looks, in degrees. */
const NAGAS: [x: number, z: number, looks: number][] = [
  [0.97, 0.5, 0],
  [0.87, 0.67, 18],
  [0.78, 0.78, 45],
  [0.67, 0.87, 72],
  [0.5, 0.97, 90],
];

/** All the way round, a quarter at a time. */
const PLAN = [0, 1, 2, 3].flatMap((quarter) =>
  CORNER.map(([x, z]): Flat => {
    const [cos, sin] = [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ][quarter] as Flat;
    return [x * cos - z * sin, x * sin + z * cos];
  }),
);

/** Rings of the plan, one over the other: half widths and heights. */
function rings(kit: Kit, plan: Flat[], profile: Flat[], closed = true) {
  for (let i = 1; i < profile.length; i++) {
    const [[r, y], [s, h]] = [profile[i - 1]!, profile[i]!];
    // What hangs over is in its own shade, and what looks up is in the light.
    const colour = s > r + 0.05 ? DEEP : h - y < 0.12 ? LIT : STONE;
    plan.forEach(([x, z], k) => {
      const [u, w] = plan[(k + 1) % plan.length]!;
      kit.quad([x * r, y, z * r], [u * r, y, w * r], [u * s, h, w * s], [x * s, h, z * s], colour);
    });
  }
  if (!closed) return;
  const [r, y] = profile[profile.length - 1]!;
  plan.forEach(([x, z], k) => {
    const [u, w] = plan[(k + 1) % plan.length]!;
    kit.triangle([[0, y, 0], [x * r, y, z * r], [u * r, y, w * r]], LIT); // prettier-ignore
  });
}

/** A hood of heads like a leaf, on a neck that leans out. */
function naga(kit: Kit, [x, y, z]: Three, looks: number, high: number) {
  kit.inside([x, y, z], -looks, () => {
    const leaf: Flat[] = [
      [0, 0],
      [0.2, 0.05],
      [0.34, 0.34],
      [0.3, 0.6],
      [0.14, 0.84],
      [0, 1],
    ];
    const at = ([aside, up]: Flat, out: number): Three => [
      (out + Math.sin(up * 2.6) * 0.16) * high,
      up * high,
      aside * high,
    ];
    for (const side of [-1, 1])
      for (let i = 1; i < leaf.length; i++) {
        const [a, b] = [leaf[i - 1]!, leaf[i]!].map(([w, u]): Flat => [w * side, u]) as [Flat, Flat]; // prettier-ignore
        // A ridge down the middle catches the light.
        kit.quad(at([0, a[1]], 0.16), at(a, 0), at(b, 0), at([0, b[1]], 0.16), side > 0 ? LIT : STONE); // prettier-ignore
        kit.quad(at([0, a[1]], -0.1), at(a, 0), at(b, 0), at([0, b[1]], -0.1), DEEP);
      }
  });
}

/** A storey: its wall, and the cornice that spreads over it. */
const storey = (wall: number, edge: number, y: number, top: number): Flat[] => {
  const c = Math.min(2.2, (top - y) * 0.46);
  return [
    [wall + 0.25, y],
    [wall + 0.25, y + 0.25],
    [wall, y + 0.4],
    [wall, top - c],
    [wall + 0.22, top - c + 0.05],
    [wall + 0.22, top - c * 0.82],
    [wall + (edge - wall) * 0.45, top - c * 0.62],
    [wall + (edge - wall) * 0.45, top - c * 0.5],
    [wall + (edge - wall) * 0.75, top - c * 0.36],
    [wall + (edge - wall) * 0.75, top - c * 0.26],
    [edge, top - c * 0.16],
    [edge, top],
    [edge - 0.3, top + 0.02],
  ];
};

function stairs(kit: Kit) {
  for (const turn of [0, 90, 180, 270])
    kit.inside([0, 0, 0], turn, () => {
      for (let i = 0; i < 12; i++) kit.box([0.62, 3.6 - i * 0.3, 4], [6.6 + i * 0.6, 0, 0], STAIR);
      for (const z of [-2.35, 2.35]) {
        kit.box([5, 2.9, 0.7], [8.4, 0, z], STONE);
        kit.box([4, 1.5, 0.7], [12, 0, z], STONE);
        // Trees clipped into rounds, one on each side of the stairs.
        for (let i = 0; i < 4; i++)
          kit.cone(1.15 - i * 0.2, 1, [12.4, 1.2 + i * 0.72, z * 1.95], "#4f7d33", 9);
      }
    });
}

export function independence(kit: Kit) {
  kit.inside([0, 0, -1], 10, () => {
    // Terraces, each with its moulding.
    for (const [half, y, high] of [
      [13.2, 0, 1.2],
      [10.6, 1.2, 1.2],
      [8.4, 2.4, 1.2],
    ] as const) {
      rings(kit, PLAN, [
        [half, y],
        [half, y + 0.25],
        [half - 0.3, y + 0.35],
        [half - 0.3, y + high - 0.3],
        [half, y + high - 0.2],
        [half, y + high],
        [half - 0.1, y + high + 0.01],
      ]);
    }
    stairs(kit);

    // Four piers of three steps, with room to walk between them.
    const [foot, head] = [3.6, 12.6];
    const pier: Flat[] = [
      [1, 0.36],
      ...CORNER,
      [0.36, 1],
      [0.36, 0.66],
      [0.66, 0.66],
      [0.66, 0.36],
    ];
    for (const [sx, sz] of [
      [1, 1],
      [-1, 1],
      [-1, -1],
      [1, -1],
    ] as const) {
      // prettier-ignore
      const side = pier.map(([x, z]): Flat => [x * sx, z * sz]);
      // Mouldings only on what looks out.
      for (const [grow, from, to] of [
        [6.15, 0, 0.45],
        [5.95, 0.45, 0.8],
        [5.8, 0.8, 1.1],
        [5.5, 1.1, head - foot],
      ] as const)
        side.forEach(([x, z], k) => {
          const [u, w] = side[(k + 1) % side.length]!;
          const inner = k >= pier.length - 4;
          const [a, b] = [foot + from, foot + to];
          kit.quad([x * grow, a, z * grow], [u * grow, a, w * grow], [u * grow, b, w * grow], [x * grow, b, z * grow], inner ? INNER : from === 0.45 ? LIT : STONE); // prettier-ignore
          // The step that each moulding makes.
          if (!inner) kit.quad([x * grow, b, z * grow], [u * grow, b, w * grow], [u * 5.5, b, w * 5.5], [x * 5.5, b, z * 5.5], LIT); // prettier-ignore
        });
    }
    // The flame that burns on great days stands under the tower.
    kit.turned([[1.1, 0], [1.1, 0.3], [0.5, 0.5], [0.4, 1.3], [0.9, 1.7], [0.9, 1.9], [0, 1.9]], [0, foot, 0], "#d8cdbf", 12); // prettier-ignore

    const body: Flat[] = [
      [5.75, head],
      [5.75, head + 0.25],
      [5.62, head + 0.35],
      [5.62, head + 0.6],
      [5.5, head + 0.7],
      [5.5, 15],
      [5.75, 15.1],
      [5.75, 15.5],
      [6.1, 15.9],
      [6.1, 16.2],
      [6.5, 16.6],
      [6.5, 16.95],
      [6.95, 17.4],
      [6.95, 17.75],
      [7.25, 17.95],
      [7.25, 18.25],
      [6.9, 18.28],
    ];
    rings(kit, PLAN, body);
    // The ceiling under it.
    PLAN.forEach(([x, z], k) => {
      const [u, w] = PLAN[(k + 1) % PLAN.length]!;
      kit.triangle([[0, head, 0], [x * 5.75, head, z * 5.75], [u * 5.75, head, w * 5.75]], INNER, PLAIN); // prettier-ignore
    });

    // The edge that each storey's nagas stand on, and the storey behind them.
    const edges: [edge: number, y: number, wall: number, high: number][] = [
      [7.25, 18.25, 5.7, 2.2],
      [6.45, 23, 4.9, 1.8],
      [5.45, 27.2, 4, 1.45],
      [4.25, 30.4, 3, 1.1],
      [3, 32.8, 2, 0.85],
    ];
    edges.forEach(([edge, y, wall, high], i) => {
      const next = edges[i + 1];
      if (next) rings(kit, PLAN, storey(wall, next[0], y, next[1]));
      for (let quarter = 0; quarter < 4; quarter++)
        kit.inside([0, y, 0], quarter * 90, () => {
          for (const [x, z, looks] of NAGAS)
            naga(kit, [x * (edge - 0.35), 0, z * (edge - 0.35)], looks, high);
        });
    });

    // The bud of the lotus, ring over ring, and its needle.
    kit.turned(
      [
        [2.3, 32.8],
        [2.05, 33.3],
        [2.3, 33.7],
        [2.2, 34.1],
        [1.7, 34.25],
        [1.75, 34.6],
        [1.55, 34.9],
        [1.1, 35.05],
        [1.15, 35.35],
        [0.85, 35.7],
        [0.3, 36],
        [0.06, 36.15],
        [0.04, 37],
        [0, 37],
      ],
      [0, 0, 0],
      STONE,
      16,
    );
  });
}
