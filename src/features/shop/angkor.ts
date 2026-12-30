/** The temples of Angkor, after photographs from the ground and from the air. */
import { lump } from "./figure";
import { PLAN, prasat, steps, type Flat, type Paint } from "./khmer";
import type { Kit } from "./kit";

const SAND: Paint = { main: "#a69d89", lit: "#beb5a0", deep: "#746d5d" };
const DARK = "#3d3932";

/** Half a round of stone tiles on a wall: the roofs of Angkor. */
const vault = (half: number, y: number, high: number): Flat[] => [
  [-half, y],
  [-half * 0.92, y + high * 0.45],
  [-half * 0.55, y + high * 0.85],
  [0, y + high],
  [half * 0.55, y + high * 0.85],
  [half * 0.92, y + high * 0.45],
  [half, y],
];

/** A gallery along x: pillars in front of the dark, a stone vault, and a half vault over the pillars. */
function gallery(kit: Kit, long: number, y: number, high: number, out: number, gap = 3.4) {
  kit.box([long, high, 2.4], [0, y, 0], SAND.main);
  kit.box([long, high * 0.62, 0.2], [0, y + 0.5, out * 1.3], DARK);
  kit.inside([0, 0, 0], 90, () => {
    kit.slab(vault(1.7, y + high, 1.9), long, "#878070");
    const side = -out;
    kit.slab([[side * 1.2, y + high], [side * 3, y + high * 0.72], [side * 3, y + high * 0.62], [side * 1.2, y + high * 0.72]], long, "#7d7666"); // prettier-ignore
  });
  const count = Math.max(2, Math.round(long / gap));
  for (let i = 0; i <= count; i++)
    kit.box([0.7, high * 0.62, 0.7], [(i / count - 0.5) * long, y, out * 2.6], SAND.lit);
  kit.box([long, 0.5, 4.4], [0, y - 0.02, out], SAND.lit);
}

/** A gate in the middle of a gallery: a porch with its pointed pediment, and a small tower. */
function gate(kit: Kit, y: number, high: number, tall: number, reach = 5) {
  kit.box([7, high * 1.2, 7], [0, y, 0], SAND.main);
  kit.box([reach, high, 4.6], [reach * 0.5 + 2.6, y, 0], SAND.main);
  kit.box([0.3, high * 0.75, 1.7], [reach + 3, y, 0], DARK);
  kit.inside([reach * 0.5 + 2.6, 0, 0], 90, () => kit.slab(vault(2.5, y + high, 2.6), reach + 0.6, "#878070")); // prettier-ignore
  kit.inside(
    [reach + 3.2, y + high, 0],
    90,
    () =>
    kit.slab([[-3, 0], [3, 0], [2.6, 1.6], [1.4, 2.6], [0, 4.2], [-1.4, 2.6], [-2.6, 1.6]], 0.6, SAND.lit), // prettier-ignore
  );
  for (const z of [-2.2, 2.2]) kit.box([0.7, high, 0.7], [reach + 3.6, y, z], SAND.lit);
  if (tall) prasat(kit, 3.1, tall, y + high * 1.15, SAND, { storeys: 4, body: 0.1 });
}

function enclosure(kit: Kit, [wide, deep]: Flat, y: number, high: number, gates: number) {
  for (const [turn, long, far] of [
    [0, wide, deep],
    [180, wide, deep],
    [90, deep, wide],
    [270, deep, wide],
  ] as const)
    kit.inside([0, 0, 0], turn, () => {
      kit.inside([0, 0, far / 2], 0, () => gallery(kit, long, y, high, 1));
      if (gates) kit.inside([0, 0, far / 2], -90, () => gate(kit, y, high * 1.15, gates));
    });
}

/** A step of the pyramid, with the mouldings that run round it. */
function plinth(kit: Kit, [wide, deep]: Flat, y: number, high: number) {
  for (const [grow, from, to, colour] of [
    [2, 0, 0.16, SAND.lit],
    [1.2, 0.16, 0.3, SAND.deep],
    [0.4, 0.3, 0.7, SAND.main],
    [1.2, 0.7, 0.84, SAND.deep],
    [2, 0.84, 1, SAND.lit],
  ] as const)
    kit.box([wide + grow, high * (to - from), deep + grow], [0, y + high * from, 0], colour);
}

/** A small stone house for the holy books, on a high base. */
function library(kit: Kit, at: [number, number, number], paint: Paint) {
  kit.inside(at, 0, () => {
    kit.box([15, 2, 9], [0, 0, 0], paint.deep);
    kit.box([13, 4, 6], [0, 2, 0], paint.main);
    kit.inside([0, -3, 0], 90, () => kit.slab(vault(3.2, 9, 3), 13.6, "#878070"));
    for (const side of [-1, 1]) kit.box([0.3, 2.8, 1.6], [side * 6.45, 2, 0], DARK);
  });
}

export function angkorWat(kit: Kit) {
  // The way in from the west, with its naga rails.
  kit.box([70, 2, 9], [-128, 0, 4], SAND.lit);
  kit.box([10, 1.9, 22], [-131, 0, 4], SAND.lit);
  for (const z of [-4.3, 4.3]) {
    kit.bar([-162, 3, 4 + z], [-97, 3, 4 + z], 0.4, SAND.main);
    for (let i = 0; i < 12; i++) kit.box([0.6, 1, 0.6], [-161 + i * 5.8, 2, 4 + z], SAND.deep);
  }
  kit.inside([12, 0, 4], 0, () => {
    plinth(kit, [216, 186], 0, 3);
    enclosure(kit, [202, 172], 3, 5, 7);
    for (const x of [-101, 101])
      for (const z of [-86, 86])
        kit.inside([x, 0, z], 0, () => {
          kit.box([8, 6.6, 8], [0, 3, 0], SAND.main);
          prasat(kit, 3.2, 7, 9, SAND, { storeys: 3, body: 0.1 });
        });
    for (const turn of [0, 90, 180, 270])
      steps(kit, [turn % 180 ? 0 : turn ? -108 : 108, 0, turn === 90 ? -93 : turn === 270 ? 93 : 0], turn, [6, 3, 5], SAND.lit); // prettier-ignore
    // Libraries in the yard, and the cross of galleries that leads up.
    for (const z of [-66, 66]) library(kit, [-76, 3, z], SAND);
    for (const z of [-16, 0, 16])
      kit.inside([-75, 0, z], 0, () => gallery(kit, 52, 3, 5, z < 0 ? 1 : -1));
  });
  kit.inside([18, 0, 4], 0, () => {
    plinth(kit, [125, 106], 3, 5);
    enclosure(kit, [115, 96], 8, 5, 5);
    for (const x of [-57.5, 57.5])
      for (const z of [-48, 48])
        kit.inside([x, 0, z], 0, () => prasat(kit, 4.6, 17, 11, SAND, { storeys: 5 }));
  });
  kit.inside([25, 0, 4], 0, () => {
    // The steep pyramid, with three stairs on each side.
    for (let i = 0; i < 3; i++)
      kit.inside([0, 8 + i * 5, 0], 0, () => plinth(kit, [70 - i * 5, 70 - i * 5], 0, 5));
    for (const turn of [0, 90, 180, 270])
      kit.inside([0, 8, 0], turn, () => {
        for (const z of [-25, 0, 25]) steps(kit, [29.5, 0, z], 0, [5, 15, 11], SAND.lit, SAND.main);
      });
    enclosure(kit, [52, 52], 23, 4.4, 0);
    for (const turn of [0, 90])
      kit.inside([0, 0, 0], turn, () => {
        gallery(kit, 50, 23, 4.8, 1);
        kit.box([50, 4.8, 3], [0, 23, 0], SAND.main);
      });
    for (const x of [-26, 26])
      for (const z of [-26, 26])
        kit.inside([x, 0, z], 0, () => prasat(kit, 5.6, 26, 23, SAND, { storeys: 7, plan: PLAN }));
    for (const turn of [0, 90, 180, 270])
      kit.inside([0, 0, 0], turn, () => kit.inside([6, 0, 0], 0, () => gate(kit, 23, 7.5, 0, 6)));
    prasat(kit, 8, 42, 23, SAND, { storeys: 8, plan: PLAN });
  });
}

export function bayon(kit: Kit) {
  const stone: Paint = { main: "#9b9482", lit: "#b4ad99", deep: "#6d6658" };
  const pale = "#aba390";
  /** A tower that looks four ways and smiles. */
  const faces = (x: number, z: number, y: number, half: number, high: number) =>
    kit.inside([x, y, z], 0, () => {
      kit.box([half * 2, high * 0.2, half * 2], [0, 0, 0], stone.main);
      kit.box([half * 2.2, high * 0.04, half * 2.2], [0, high * 0.18, 0], stone.lit);
      kit.box([half * 1.6, high * 0.46, half * 1.6], [0, high * 0.2, 0], stone.main);
      for (const turn of [0, 90, 180, 270])
        kit.inside([0, high * 0.42, 0], turn, () => {
          const [w, h] = [half * 0.74, high * 0.22];
          // A broad face with full lips, closed eyes, long ears and a band of flowers.
          lump(kit, [half * 0.52, h, w], [half * 0.72, 0, 0], pale, 7);
          lump(kit, [half * 0.14, h * 0.32, w * 0.19], [half * 1.24, -h * 0.05, 0], pale, 5);
          lump(kit, [half * 0.13, h * 0.09, w * 0.46], [half * 1.13, -h * 0.4, 0], "#bdb5a1", 5);
          kit.box([half * 0.1, h * 0.04, w * 0.96], [half * 1.17, -h * 0.49, 0], stone.deep);
          for (const side of [-1, 1]) {
            lump(kit, [half * 0.12, h * 0.1, w * 0.25], [half * 1.08, h * 0.2, side * w * 0.42], "#bdb5a1", 5); // prettier-ignore
            kit.box([half * 0.1, h * 0.05, w * 0.5], [half * 1.13, h * 0.34, side * w * 0.42], stone.deep); // prettier-ignore
            kit.box([half * 0.3, h * 1.1, w * 0.16], [half * 0.62, -h * 0.55, side * w * 1.02], stone.lit); // prettier-ignore
          }
          kit.box([half * 0.6, h * 0.2, w * 1.8], [half * 0.72, h * 0.6, 0], stone.lit);
        });
      prasat(kit, half * 0.98, high * 0.4, high * 0.6, stone, { storeys: 3, body: 0.12 });
    });
  kit.inside([-49, 0, -3], 0, () => {
    plinth(kit, [122, 114], 0, 2);
    enclosure(kit, [112, 102], 2, 4, 5);
  });
  library(kit, [-1, 2, 34], stone);
  library(kit, [-3, 2, -48], stone);
  kit.box([53, 2.2, 18], [68, 0, -7], stone.lit);
  for (const z of [-15.6, 1.6]) kit.bar([42, 3, z], [94, 3, z], 0.36, stone.main);
  kit.inside([-50, 0, -2], 0, () => {
    plinth(kit, [72, 66], 2, 5);
    enclosure(kit, [68, 60], 7, 4, 0);
    for (const x of [-35, 0, 35]) for (const z of [-31, 0, 31]) if (x || z) faces(x, z, 7, 3.4, 14);
  });
  kit.inside([-55, 0, -1], 0, () => {
    plinth(kit, [48, 46], 7, 6);
    for (let i = 0; i < 12; i++) {
      const turn = (i / 12) * Math.PI * 2;
      const out = i % 2 ? 21 : 17;
      faces(Math.cos(turn) * out, Math.sin(turn) * out, 13, 2.9, i % 2 ? 12 : 16);
    }
    kit.turned([[12, 0], [12.6, 1], [12, 1.4], [12, 5], [12.6, 5.6], [12.6, 6.2], [9, 6.4], [9, 11.4], [9.6, 12], [9.6, 12.6], [6, 13]], [0, 13, 0], stone.main, 16); // prettier-ignore
    for (let i = 0; i < 16; i++)
      kit.inside([0, 13, 0], i * 22.5 + 11.25, () => kit.box([0.3, 3, 1.4], [11.8, 1.6, 0], DARK));
    faces(0, 0, 25, 4.6, 18.4);
  });
}
