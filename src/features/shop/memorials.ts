/** Memorials and stupas of the capital, after photographs of each. */
import { limb, lump } from "./figure";
import {
  colonnade,
  CROSS,
  GOLD,
  horn,
  khmerRoof,
  PLAN,
  prasat,
  rings,
  spire,
  steps,
  YARD,
  type Flat,
  type Paint,
} from "./khmer";
import type { Kit, Three } from "./kit";

const BRONZE = "#7a5230";

/** Someone who stands, `high` metres tall, and looks along z. */
function person(kit: Kit, at: Three, high: number, colour: string, arms: "down" | "up" = "down") {
  const s = high / 1.8;
  kit.inside(at, 0, () => {
    for (const side of [-1, 1]) {
      limb(kit, [[side * 0.13 * s, 0.05 * s, 0.03 * s, 0.09 * s], [side * 0.13 * s, 0.5 * s, 0, 0.09 * s], [side * 0.1 * s, 0.95 * s, 0, 0.13 * s]], colour, 7, 2); // prettier-ignore
      limb(kit, [[side * 0.24 * s, 1.42 * s, 0, 0.08 * s], [side * 0.31 * s, 1.12 * s, 0.02 * s, 0.065 * s], arms === "up" ? [side * 0.14 * s, 1.16 * s, 0.24 * s, 0.05 * s] : [side * 0.24 * s, 0.86 * s, 0.1 * s, 0.05 * s]], colour, 7, 2); // prettier-ignore
    }
    limb(kit, [[0, 0.85 * s, 0, 0.13 * s, 1.35], [0, 1.15 * s, 0, 0.13 * s, 1.3], [0, 1.42 * s, 0, 0.13 * s, 1.55], [0, 1.52 * s, 0, 0.06 * s, 1.2]], colour, 8, 2); // prettier-ignore
    lump(kit, [0.1 * s, 0.13 * s, 0.11 * s], [0, 1.67 * s, 0.01 * s], colour, 8);
  });
}

export function sihanouk(kit: Kit) {
  const pier = "#efe2c4";
  const paint: Paint = { main: "#e3b75c", lit: "#f3cd78", deep: "#a07434" };
  kit.inside([-4.5, 0, -1.5], 4, () => {
    rings(kit, CROSS, [[10, 0], [10, 0.7], [9.7, 0.75], [8, 0.8], [8, 1.5], [7.8, 1.55], [6.6, 1.6], [6.6, 2.4], [6.4, 2.45]], { main: "#cfc2ac", lit: "#e2d8c6", deep: "#a59a86" }); // prettier-ignore
    for (const turn of [90, 270]) steps(kit, [0, 0, 0], turn, [4.4, 2.4, 11], "#d9d0be");
    // Four piers, each of three shafts that step back.
    for (const x of [-1, 1])
      for (const z of [-1, 1]) {
        for (const [w, out, colour] of [
          [1.8, 4.2, pier],
          [1.3, 4.9, "#5b3b2c"],
        ] as const)
          kit.box([w, 8.4, w], [x * out, 2.4, z * out], colour);
        kit.box([1.1, 8.4, 1.1], [x * 5.2, 2.4, z * 3.5], pier);
        kit.box([1.1, 8.4, 1.1], [x * 3.5, 2.4, z * 5.2], pier);
        kit.box([3, 0.6, 3], [x * 4.5, 2.4, z * 4.5], paint.main);
        kit.box([3, 0.7, 3], [x * 4.5, 10.1, z * 4.5], paint.main);
      }
    // The gilded cornice, and storeys of roof that shrink to a needle.
    rings(kit, PLAN, [[5.4, 10.8], [5.4, 11.4], [5.9, 11.6], [5.9, 11.9], [6.5, 12.2], [6.5, 12.5], [7, 12.8], [7, 13.2], [6.7, 13.25]], paint); // prettier-ignore
    PLAN.forEach(([x, z], k) => {
      const [u, w] = PLAN[(k + 1) % PLAN.length]!;
      kit.triangle(
        [
          [0, 10.8, 0],
          [x * 5.4, 10.8, z * 5.4],
          [u * 5.4, 10.8, w * 5.4],
        ],
        pier,
      );
    });
    let y = 13.2;
    for (const [i, [half, high]] of (
      [
        [5.7, 1.9],
        [4.6, 1.7],
        [3.5, 1.5],
        [2.5, 1.3],
      ] as const
    ).entries()) {
      // Tiles of orange between edges of gold.
      rings(kit, PLAN, [[half, y], [half * 0.86, y + high * 0.55]], { main: "#c8763a", lit: "#c8763a", deep: "#c8763a" }, false); // prettier-ignore
      rings(kit, PLAN, [[half * 0.86, y + high * 0.55], [half * 0.92, y + high * 0.7], [half * 0.92, y + high], [half * 0.7, y + high + 0.02]], paint); // prettier-ignore
      for (const turn of [45, 135, 225, 315]) {
        const r = (half + 0.5) * 1.12;
        horn(kit, [r * Math.cos((turn * Math.PI) / 180), y - 0.1, -r * Math.sin((turn * Math.PI) / 180)], turn, 1.7 - i * 0.25, paint.lit); // prettier-ignore
      }
      for (const turn of [0, 90, 180, 270])
        kit.inside([0, y, 0], turn, () => {
          const w = half * 0.42;
          const [near, far, top] = [half * 1.04, half * 0.98, high * 0.7];
          kit.quad([near, 0, w], [near, 0, -w], [far, top, -w * 0.6], [far, top, w * 0.6], paint.main); // prettier-ignore
          kit.triangle([[far, top, w * 0.6], [far, top, -w * 0.6], [half * 0.94, high * 1.25, 0]], paint.lit); // prettier-ignore
        });
      y += high;
    }
    spire(kit, 1.7, 27 - y, y - 0.05, paint, 3);
    // The king in bronze, on his pedestal.
    kit.box([3, 0.5, 3], [0, 2.4, 0], "#4b4038");
    kit.box([2.4, 1.2, 2.4], [0, 2.9, 0], "#6a5a4c");
    kit.inside([0, 4.1, 0], -90, () => person(kit, [0, 0, 0], 4.6, BRONZE));
  });
}

export function friendship(kit: Kit) {
  const marble = "#e6e2d8";
  const base: Paint = { main: "#ddd0b0", lit: "#ece2c8", deep: "#b3a583" };
  rings(kit, CROSS, [[13, 0], [13, 0.5], [12.8, 0.55]], { main: "#b9ada0", lit: "#c9bdb0", deep: "#8f8579" }); // prettier-ignore
  rings(kit, CROSS, [[9, 0.5], [9, 0.8], [8.8, 0.85], [8.8, 1.2], [9, 1.3], [9, 1.6], [7.2, 1.62], [7.2, 2], [7.4, 2.1], [7.4, 2.4], [7.2, 2.45]], base); // prettier-ignore
  steps(kit, [0, 0.4, 0], -90, [5, 2, 10.6], "#8a3f34", "#ddd0b0");
  kit.box([6.4, 2.6, 6.4], [0, 2.4, 0], base.main);
  kit.box([6.8, 0.3, 6.8], [0, 5, 0], base.lit);
  // What is written on it, in gold on black.
  kit.box([2.4, 1.9, 0.2], [0, 2.8, 3.2], "#24262a");
  for (let i = 0; i < 4; i++) kit.box([1.7 - (i % 2) * 0.5, 0.12, 0.1], [0, 4.3 - i * 0.36, 3.3], "#d9b45c"); // prettier-ignore
  // Two square shafts side by side, joined at the back, with a slot between them.
  for (const x of [-1.25, 1.25]) {
    kit.box([1.5, 10.6, 3.2], [x, 5.3, -0.6], marble);
    for (let i = 1; i < 9; i++) kit.box([1.54, 0.05, 3.24], [x, 5.3 + i * 1.2, -0.6], "#c3beb2");
  }
  kit.box([1.2, 10.6, 1.4], [0, 5.3, -1.2], "#cfcabd");
  // The seal between them, and the two flags at the sides.
  kit.inside([0, 13, 0.4], 0, () => {
    for (const [r, z, colour] of [
      [0.95, 0.5, "#c99a35"],
      [0.72, 0.62, "#f0cd72"],
    ] as const)
      kit.slab(Array.from({ length: 16 }, (_, i): Flat => [Math.cos((i * Math.PI) / 8) * r, Math.sin((i * Math.PI) / 8) * r]), z * 2, colour); // prettier-ignore
  });
  for (const x of [-2.03, 2.03]) {
    kit.box([0.08, 0.8, 1.3], [x, 13.6, -0.1], "#c8342c");
    kit.box([0.1, 0.24, 1.3], [x, 13.6, -0.1], x < 0 ? "#2f4b9a" : "#c8342c");
    kit.ball([0.06, 0.18, 0.18], [x * 1.02, 14, -0.1], x < 0 ? "#f4f0e6" : "#f0cd52", 6);
  }
  // The gilded crown: a steep gable on every side, and the spire.
  kit.box([4.6, 0.5, 4], [0, 15.9, -0.6], GOLD.main);
  for (const turn of [0, 90])
    kit.inside(
      [0, 0, -0.6],
      turn,
      () =>
      khmerRoof(kit, 4.6, 4.4, 16.4, { tiers: 2, main: "#c08a34", edge: GOLD.deep, tip: "#ecc04d", gable: "#8fa3a8", rise: 0.78, horns: 0.3 }), // prettier-ignore
    );
  kit.inside([0, 0, -0.6], 0, () => spire(kit, 1, 6.4, 18.2, GOLD, 3));
  // Two soldiers, and a mother with her child before them.
  const dark = "#6f665a";
  kit.box([4.4, 0.5, 2.4], [0, 5.3, 2], "#8d8373");
  person(kit, [-0.95, 5.8, 1.7], 4.5, dark);
  person(kit, [0.95, 5.8, 1.7], 4.5, dark);
  for (const x of [-0.95, 0.95]) kit.turned([[0.36, 0], [0.3, 0.25], [0.05, 0.4]], [x, 10.1, 1.72], "#5d554b", 9); // prettier-ignore
  person(kit, [0, 5.8, 2.6], 3.9, "#7d7365", "up");
  kit.turned(
    [
      [0.95, 0],
      [0.7, 1],
      [0.42, 2.1],
    ],
    [0, 5.8, 2.6],
    "#7d7365",
    10,
  );
  lump(kit, [0.42, 0.3, 0.26], [0.1, 8.4, 3.2], "#8d8373", 7);
  lump(kit, [0.19, 0.2, 0.19], [-0.34, 8.6, 3.2], "#8d8373", 7);
  kit.bar([1.5, 7.6, 2.2], [0.7, 9.4, 2.4], 0.1, "#4c453c");
}

export function shakyamuni(kit: Kit) {
  const gold: Paint = { main: "#dca032", lit: "#f0bd4f", deep: "#a26a1c" };
  // Round its pool a low white fence.
  kit.turned([[10, 0], [10, 0.7], [9.3, 0.75]], [0, 0, 0], "#9a4a38", 32); // prettier-ignore
  kit.turned([[9.3, 0.7], [0, 0.7]], [0, 0, 0], "#a9c7c4", 32); // prettier-ignore
  for (let i = 0; i < 40; i++) {
    const [a, b] = [i, i + 1].map((k) => (k * Math.PI) / 20) as [number, number];
    const at = (turn: number, y: number): Three => [Math.cos(turn) * 9.6, y, Math.sin(turn) * 9.6];
    kit.bar(at(a, 0.7), at(b, 1.9), 0.09, "#f4f1e8");
    kit.bar(at(b, 0.7), at(a, 1.9), 0.09, "#f4f1e8");
  }
  // The drum, with its bands and its four red doors.
  kit.turned(
    [
      [6.4, 0.7],
      [6.4, 1.6],
      [5.9, 1.8],
      [6, 2.6],
      [5.5, 2.8],
      [5.3, 6.6],
      [5.7, 6.8],
      [5.7, 7.3],
      [6, 7.4],
      [6, 7.9],
      [4, 8],
    ],
    [0, 0, 0],
    gold.main,
    28,
  );
  for (const turn of [0, 90, 180, 270])
    kit.inside([0, 0, 0], turn, () => {
      kit.box([0.8, 3.7, 2.3], [5.3, 2.6, 0], gold.lit);
      kit.box([0.9, 3.2, 1.6], [5.35, 2.6, 0], "#9c3a26");
      kit.inside([5.4, 6.3, 0], 90, () => kit.slab([[-1.4, 0], [1.4, 0], [0.7, 0.8], [0, 1.5], [-0.7, 0.8]], 0.7, gold.lit)); // prettier-ignore
    });
  // Three storeys that step in, with a small stupa at every corner.
  let y = 7.9;
  for (const [half, high] of [
    [4.4, 2.5],
    [3.5, 2.2],
    [2.6, 1.9],
  ] as const) {
    rings(kit, PLAN, [[half, y], [half, y + high * 0.12], [half * 0.92, y + high * 0.2], [half * 0.9, y + high * 0.55], [half * 0.98, y + high * 0.65], [half * 0.98, y + high * 0.75], [half * 1.05, y + high * 0.85], [half * 1.05, y + high]], gold); // prettier-ignore
    for (const x of [-1, 1])
      for (const z of [-1, 1])
        kit.turned([[0.5, 0], [0.5, 0.3], [0.36, 0.4], [0.32, 0.9], [0.1, 1.2], [0.02, 1.9]], [x * half * 0.86, y + high, z * half * 0.86], gold.lit, 8); // prettier-ignore
    y += high;
  }
  for (const turn of [0, 90, 180, 270])
    kit.inside([0, 0, 0], turn, () => {
      for (const [r, at] of [
        [4.5, 9.4],
        [3.6, 11.8],
        [2.7, 13.8],
      ] as const)
        kit.inside([r, at, 0], 90, () => kit.slab([[-0.9, 0], [0.9, 0], [0.55, 0.8], [0, 1.5], [-0.55, 0.8]], 0.5, gold.lit)); // prettier-ignore
    });
  // An open lantern of columns, and the bud over it.
  kit.box([1.4, 3.4, 1.4], [0, y, 0], "#7d4a22");
  colonnade(kit, [2.4, 2.4], y, 3.4, { gap: 1.2, thick: 0.34, colour: gold.lit });
  kit.turned(
    [
      [1.7, 0],
      [1.9, 0.3],
      [1.7, 0.6],
      [1.4, 0.8],
      [1.6, 1.2],
      [1.45, 2],
      [1, 2.4],
      [1.1, 2.8],
      [0.6, 3.8],
      [0.2, 5.6],
      [0.03, 26.2 - y - 3.4],
    ],
    [0, y + 3.4, 0],
    gold.main,
    12,
  );
}

export function winWin(kit: Kit) {
  const marble: Paint = { main: "#e2ded4", lit: "#f2efe8", deep: "#b9b3a6" };
  kit.inside([0, 0, 0], -25.7, () => {
    // Four steps of the base, 17 metres in all, with their mouldings.
    for (const [wide, y, high] of [
      [117, 0, 4],
      [83, 4, 5],
      [67, 9, 4],
      [54, 13, 4],
    ] as const) {
      const r = wide / 2;
      rings(kit, YARD, [[r + 0.8, y], [r + 0.8, y + 0.6], [r, y + 0.8], [r, y + high - 1], [r + 0.4, y + high - 0.8], [r + 0.4, y + high - 0.4], [r + 0.8, y + high - 0.3], [r + 0.8, y + high], [r + 0.6, y + high + 0.02]], marble); // prettier-ignore
    }
    for (const turn of [0, 90, 180, 270])
      kit.inside([0, 0, 0], turn, () => {
        // The carved wall tells of the war and of the peace, scene after scene.
        for (let i = -7; i <= 7; i++)
          if (i) {
            kit.box([0.5, 2, 3.3], [58.7, 0.9, i * 3.8], "#c3b59a");
            for (const [z, high] of [
              [-0.9, 1.3],
              [0.1, 1.5],
              [1, 1.2],
            ] as const)
              kit.box([0.3, high, 0.5], [59, 0.9, i * 3.8 + z], "#a8987a");
          }
        for (const [x, y, high, run] of [
          [59, 0, 4, 9],
          [42, 4, 5, 11],
          [34, 9, 4, 8],
          [27.4, 13, 4, 7],
        ] as const)
          steps(kit, [x - run * 0.45, y, 0], 0, [12, high, run], "#d8d2c5", "#efece4");
        // On each corner of the second step, soldiers in gold on a high plinth.
        kit.inside([36, 9, 36], 0, () => {
          rings(kit, CROSS, [[3.2, -5], [3.2, -4.4], [2.6, -4.2], [2.6, -1], [3, -0.7], [3, 0], [2.8, 0.02]], marble); // prettier-ignore
          for (const way of [0, 90, 180, 270])
            kit.inside([0, 0, 0], way, () => person(kit, [0.7, 0, 0.9], 3.4, "#d9a63a"));
          kit.bar([0, 0, 0], [0, 6.2, 0], 0.08, "#e8c469");
          kit.box([1.6, 1, 0.06], [0.8, 5, 0], "#3f86c4");
        });
      });
    // The foot of the pillar: a splayed drum with five doors.
    kit.turned([[17, 17], [17, 18.2], [16, 18.6], [14.4, 23], [13.6, 23.2], [13.4, 24], [9, 27], [7.8, 27.2]], [0, 0, 0], marble.main, 30); // prettier-ignore
    for (let i = 0; i < 5; i++)
      kit.inside([0, 17, 0], i * 72 + 30, () => {
        kit.box([5, 6.4, 5.6], [13.6, 0, 0], marble.lit);
        kit.box([0.3, 4.2, 2.6], [16.1, 0.4, 0], "#4a4640");
        kit.inside([14, 6.4, 0], 90, () => kit.slab([[-3.4, 0], [3.4, 0], [2, 1.7], [0, 3.8], [-2, 1.7]], 4.4, marble.main)); // prettier-ignore
        kit.box([4, 7.4, 1], [12.4, 0, 6.4], marble.main);
      });
    // Three blades lean together; at the top they part.
    const at = (r: number, turn: number): Flat => [Math.cos(turn) * r, Math.sin(turn) * r];
    for (let i = 0; i < 3; i++) {
      const turn = (i * Math.PI * 2) / 3;
      const third = Math.PI / 3;
      const top = 54 - i * 1.4;
      const [low, high] = [
        [at(7.6, turn), at(6, turn + 0.22), at(5, turn + third), at(6, turn - 0.22), at(5, turn - third)], // prettier-ignore
        [at(4.3, turn), at(3.5, turn + 0.3), at(2.7, turn + third * 0.9), at(3.5, turn - 0.3), at(2.7, turn - third * 0.9)], // prettier-ignore
      ] as const;
      const face = (a: number, b: number, colour: string) =>
        kit.quad([low[a]![0], 26, low[a]![1]], [low[b]![0], 26, low[b]![1]], [high[b]![0], top, high[b]![1]], [high[a]![0], top, high[a]![1]], colour); // prettier-ignore
      face(0, 1, marble.lit);
      face(1, 2, marble.main);
      face(0, 3, marble.lit);
      face(3, 4, marble.main);
      for (const [a, b] of [
        [0, 1],
        [1, 2],
        [0, 3],
        [3, 4],
      ] as const)
        kit.triangle([[0, top - 0.6, 0], [high[a]![0], top, high[a]![1]], [high[b]![0], top, high[b]![1]]], marble.lit); // prettier-ignore
      for (const k of [2, 4])
        kit.quad([0, 26, 0], [low[k]![0], 26, low[k]![1]], [high[k]![0], top, high[k]![1]], [0, top - 0.6, 0], marble.deep); // prettier-ignore
    }
    for (const x of [-22, 22])
      for (const z of [-22, 22])
        kit.inside([x, 17, z], 0, () => prasat(kit, 1.5, 6.5, 0, marble, { storeys: 4 }));
  });
}
