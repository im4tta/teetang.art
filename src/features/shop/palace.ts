/** The palace, the pagodas and the museum, after photographs of each. */
import {
  colonnade,
  GOLD,
  horn,
  khmerRoof,
  openings,
  PLAN,
  prasat,
  rings,
  spire,
  steps,
  type Flat,
  type Paint,
  type RoofLook,
} from "./khmer";
import { RAIL, type Kit } from "./kit";

const ROYAL: RoofLook = {
  main: "#dd9a35",
  edge: "#4c7a52",
  tip: "#ecc04d",
  gable: "#b98f45",
};
const CREAM = "#f3e6c2";
const STONE = "#e6dcc6";
const BRASS = "#d9a93f";

/** A raised floor with its mouldings, and a balustrade round it. */
function terrace(kit: Kit, [long, wide]: Flat, high: number, colour: string, rail = "#f4efe2") {
  kit.box([long + 0.8, 0.5, wide + 0.8], [0, 0, 0], colour);
  kit.box([long, high - 0.8, wide], [0, 0.5, 0], colour);
  kit.box([long + 0.8, 0.35, wide + 0.8], [0, high - 0.35, 0], rail);
  const [a, b] = [long / 2, wide / 2];
  for (const side of [-1, 1]) {
    kit.quad([-a, high, side * b], [a, high, side * b], [a, high + 1, side * b], [-a, high + 1, side * b], rail, RAIL, [[0, 0], [long * 0.4, 0], [long * 0.4, 1], [0, 1]]); // prettier-ignore
    kit.box([long, 0.2, 0.35], [0, high + 0.95, side * b], rail);
    // The ends stay open for the stairs.
    for (const half of [-1, 1]) {
      const [from, to] = [b * 0.36 * half, b * half];
      kit.quad([side * a, high, from], [side * a, high, to], [side * a, high + 1, to], [side * a, high + 1, from], rail, RAIL, [[0, 0], [b * 0.26, 0], [b * 0.26, 1], [0, 1]]); // prettier-ignore
      kit.box([0.35, 0.2, b * 0.64], [side * a, high + 0.95, half * b * 0.68], rail);
    }
  }
}

export function throneHall(kit: Kit) {
  kit.inside([-1, 0, 2], 32.4, () => {
    terrace(kit, [80, 34], 3.2, STONE);
    for (const way of [0, 180])
      steps(kit, [way ? -40 : 40, 0, 0], way, [11, 3.2, 6], "#9a5f4c", STONE);
    kit.inside([0, 3.2, 0], 0, () => {
      kit.box([54, 7.6, 14], [0, 0, 0], CREAM);
      openings(kit, [50, 14], 0.8, [1.5, 4.6], 11, "#a87422", BRASS);
      for (const end of [-1, 1])
        for (const z of [-4, 0, 4])
          kit.box([0.4, 5, 1.6], [end * 27, 0.6, z], z ? "#a87422" : "#8a5a1c");
      colonnade(kit, [64, 20], 0, 7.6, { gap: 4.4, thick: 0.75, bracket: "#d8d5cc" });
      kit.box([66, 0.9, 21.4], [0, 7.6, 0], BRASS);
      const top = khmerRoof(kit, 68, 23, 8.7, { ...ROYAL, tiers: 4, horns: 0.17 });
      // The arms of the cross, each with its own small spire.
      kit.inside([0, 0, 0], 90, () => {
        kit.box([28, 7.6, 12], [0, 0, 0], CREAM);
        colonnade(kit, [30, 14], 0, 7.6, { gap: 4.6, thick: 0.75, bracket: "#d8d5cc" });
        kit.box([32, 0.9, 15.4], [0, 7.6, 0], BRASS);
        khmerRoof(kit, 34, 18, 8.7, { ...ROYAL, tiers: 3, horns: 0.17 });
        for (const x of [-11.5, 11.5])
          kit.inside([x, 0, 0], 0, () => spire(kit, 1.9, 15, 17.2, GOLD, 4));
      });
      // The great spire; near its needle four white faces of Brahma look out.
      const [foot, high] = [top - 3.4, 55.8];
      spire(kit, 4.6, high - foot, foot);
      const face = foot + (high - foot) * 0.43;
      kit.box([2.4, 2.3, 2.4], [0, face, 0], "#f3e6c2");
      for (const turn of [0, 90, 180, 270])
        kit.inside([0, face, 0], turn, () =>
          kit.ball([0.4, 1.05, 0.7], [1.2, 1.15, 0], "#efe2bf", 8),
        );
    });
  });
}

export function silverPagoda(kit: Kit) {
  const look = { ...ROYAL, main: "#cf7f35", edge: "#2f5b4a", gable: "#c39a45" };
  kit.inside([0, 0, 0], 32, () => {
    terrace(kit, [50, 32], 2.6, "#e9e4d8");
    for (const way of [0, 180])
      steps(kit, [way ? -25 : 25, 0, 0], way, [8, 2.6, 5], "#c9c4b8", "#f4efe2");
    kit.inside([0, 2.6, 0], 0, () => {
      kit.box([34, 9, 15], [0, 0, 0], "#f6efdc");
      openings(kit, [31, 15], 1, [1.5, 5.8], 8, "#6d3222", "#e6c06a");
      for (const end of [-1, 1])
        for (const z of [-4, 0, 4]) kit.box([0.4, 6.2, 1.7], [end * 17, 0.6, z], "#6d3222");
      colonnade(kit, [42, 23], 0, 9, { gap: 4, thick: 0.85, colour: "#fbf8ef", bracket: BRASS });
      kit.box([44, 0.8, 24.6], [0, 9, 0], BRASS);
      const top = khmerRoof(kit, 46, 26, 10.1, { ...look, tiers: 4, horns: 0.16, rise: 0.56 });
      // A small cross of gables carries the spire.
      kit.inside([0, 0, 0], 90, () =>
        khmerRoof(kit, 13, 9, top - 7, { ...look, tiers: 2, horns: 0.26 }),
      );
      spire(kit, 1.9, 13, top - 2, GOLD, 4);
    });
  });
}

export function museum(kit: Kit) {
  const wall = "#b3533c";
  const dark = "#4a2a24";
  const look: RoofLook = {
    main: "#b8623a",
    edge: "#9c4a30",
    tip: "#a8402c",
    gable: "#8f4a34",
    horns: 0.24,
  };
  const hall = (long: number, wide: number, high: number, tiers: number, gap = 4) => {
    kit.box([long * 0.98, 1.2, wide * 0.96], [0, 0, 0], "#9c4434");
    kit.box([long * 0.94, high - 1, wide * 0.6], [0, 1, 0], wall);
    openings(kit, [long * 0.92, wide * 0.6], 1.8, [1.4, high * 0.5], Math.round(long / 6), dark, "#c8684c"); // prettier-ignore
    colonnade(kit, [long * 0.94, wide * 0.84], 1.2, high - 1.2, { gap, thick: 0.8, colour: "#a94a36" }); // prettier-ignore
    kit.box([long * 0.97, 0.5, wide * 0.9], [0, high, 0], "#9c4030");
    return khmerRoof(kit, long, wide, high + 0.8, { ...look, tiers });
  };
  const ringed = (y: number, half: number, high: number) => {
    // White rings round a dark red bell, and a needle.
    rings(kit, PLAN, [[half, y], [half * 0.8, y + high * 0.16], [half, y + high * 0.18], [half, y + high * 0.24]], { main: "#a8402c", lit: "#c56247", deep: "#7c3022" }); // prettier-ignore
    for (let i = 0; i < 4; i++) {
      const r = half * (0.82 - i * 0.16);
      kit.turned([[r, 0], [r * 1.1, high * 0.05], [r * 0.8, high * 0.09]], [0, y + high * (0.24 + i * 0.1), 0], i % 2 ? "#b04a34" : "#efe3d8", 12); // prettier-ignore
    }
    kit.cone(half * 0.26, high * 0.4, [0, y + high * 0.6, 0], "#b04a34", 8);
  };
  // Three halls round the garden, and the long front that faces the river.
  kit.inside([-36, 0, 11], 23.3, () => {
    kit.box([34, 0.3, 28], [0, 0, 0], "#6f9d52");
    kit.box([34, 0.34, 2.4], [0, 0, 0], "#d8c7ac");
    kit.box([2.4, 0.34, 28], [0, 0, 0], "#d8c7ac");
    kit.inside([0, 0, -22], 0, () => hall(56, 13, 6, 2, 5));
    kit.inside([0, 0, 22], 0, () => hall(56, 13, 6, 2, 5));
    kit.inside([-22, 0, 0], 90, () => hall(56, 13, 6, 2, 5));
  });
  kit.inside([-2, 0, -8], 113.3, () => {
    const top = hall(84, 16, 7, 3);
    // The gate of the front, with the highest gable, and a wing at either end.
    kit.inside([0, 0, 4], -90, () => {
      const high = hall(26, 15, 8.6, 3);
      kit.box([0.5, 6, 3.4], [11.2, 1.2, 0], "#3b2620");
      steps(kit, [12.6, 0, 0], 0, [6, 1.4, 3.4], "#d9cdb8", "#9c4434");
      kit.inside([-4, 0, 0], 0, () => ringed(high - 2.4, 2.4, 13));
    });
    for (const x of [-33, 33]) {
      kit.inside([x, 0, 2], -90, () => hall(24, 12, 7, 2));
      kit.inside([x, 0, 0], 0, () => ringed(top - 3.4, 1.9, 9));
    }
  });
}

/** The great white bell on the hill: square terraces, ribs round the bell, and a ringed spire. */
function greatStupa(kit: Kit, r: number, high: number) {
  const paint: Paint = { main: "#dedad0", lit: "#f0ede5", deep: "#b6b0a2" };
  rings(kit, PLAN, [[r, 0], [r, 1.2], [r * 0.95, 1.3], [r * 0.93, 3], [r, 3.2], [r, 3.7], [r * 0.86, 3.8], [r * 0.84, 5.6], [r * 0.9, 5.8], [r * 0.9, 6.2]], paint); // prettier-ignore
  const bell: Flat[] = [
    [r * 0.8, 6.2],
    [r * 0.8, 7],
    [r * 0.74, 7.2],
    [r * 0.75, 8],
    [r * 0.68, 8.2],
    [r * 0.66, 9.6],
    [r * 0.6, 11.6],
    [r * 0.5, 13.6],
    [r * 0.4, 15],
    [r * 0.34, 15.4],
  ];
  kit.turned(bell, [0, 0, 0], paint.main, 24);
  kit.box([r * 0.56, 1.6, r * 0.56], [0, 15.4, 0], paint.main);
  kit.box([r * 0.64, 0.4, r * 0.64], [0, 17, 0], paint.lit);
  // Ring over ring, up to the tip.
  const cone: Flat[] = [];
  for (let i = 0; i < 8; i++) {
    const w = r * (0.25 - i * 0.026);
    const y = 17.4 + i * 0.85;
    cone.push([w * 0.86, y], [w, y + 0.2], [w, y + 0.55], [w * 0.86, y + 0.7]);
  }
  kit.turned([...cone, [r * 0.04, 24.6], [0.05, high]], [0, 0, 0], paint.main, 14);
}

export function watPhnom(kit: Kit) {
  // The hill the city is named after.
  const hill: Flat[] = [
    [50, 0],
    [44, 4],
    [34, 12],
    [26, 17],
    [22, 18],
    [0, 18],
  ];
  kit.turned(hill, [9, 0, -4], "#6f9d58", 28);
  for (let i = 0; i < 52; i++) {
    const turn = i * 2.4;
    const part = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
    const out = 27 + part * 20;
    // The stairs on the east side stay free, and the clock on the south.
    if (Math.cos(turn) > 0.88 || Math.sin(turn) < -0.86) continue;
    const y = 16 - ((out - 27) / 20) * 14;
    const [x, z] = [9 + Math.cos(turn) * out, -4 - Math.sin(turn) * out];
    const grown = 0.85 + part * 0.4;
    kit.bar([x, y, z], [x + part - 0.5, y + 4.4 * grown, z], 0.35, "#6b5138", 0.22);
    const leaf = ["#4f7f45", "#5f9150", "#6d9b4e"][i % 3]!;
    kit.ball([3 * grown, 2.3 * grown, 3 * grown], [x, y + 5.6 * grown, z], leaf, 8);
    kit.ball([2 * grown, 1.7 * grown, 2 * grown], [x + 1.3, y + 7.4 * grown, z - 0.8], leaf, 7);
  }
  // The clock of flowers on the slope.
  kit.inside([9, 0, -4], -90, () => {
    const at = (r: number, turn: number, lift: number): [number, number, number] => {
      const [up, z] = [Math.sin(turn) * r, Math.cos(turn) * r];
      return [40 - up * 0.78, 7.4 + up * 0.62 + lift, z];
    };
    const ring = (r: number, lift: number, colour: string) => {
      for (let i = 0; i < 24; i++)
        kit.triangle([at(0, 0, lift), at(r, (i * Math.PI) / 12, lift), at(r, ((i + 1) * Math.PI) / 12, lift)], colour); // prettier-ignore
    };
    ring(5.6, 0.5, "#e8e2d2");
    ring(5.1, 0.6, "#3f7a3a");
    ring(1.2, 0.72, "#d8553f");
    for (let i = 0; i < 12; i++) kit.box([0.5, 0.35, 0.5], at(4.4, (i * Math.PI) / 6, 0.5), "#fbf7ea"); // prettier-ignore
    for (const [far, turn] of [
      [4, 1.2],
      [2.8, 2.6],
    ] as const)
      kit.bar(at(0, 0, 0.9), at(far, turn, 0.9), 0.16, "#fbf7ea", 0.06);
  });
  kit.inside([15, 18, -4], -5, () => {
    kit.box([30, 0.8, 17], [0, 0, 0], "#d8cfbd");
    kit.inside([0, 0.8, 0], 0, () => {
      kit.box([20, 6, 9], [0, 0, 0], "#e9d6a8");
      openings(kit, [19, 9], 1, [1.3, 3.2], 5, "#5d2e22", "#d8a84a");
      kit.box([0.4, 4.4, 2.2], [10, 0.2, 0], "#5d2e22");
      colonnade(kit, [25, 13], 0, 6, { gap: 4.2, colour: "#efe0ba", bracket: "#e8dfcd" });
      kit.box([26.4, 0.6, 14.4], [0, 6, 0], "#d8a84a");
      khmerRoof(kit, 27.5, 15.5, 6.9, { tiers: 3, main: "#a8623a", edge: "#7d4129", tip: "#e2b85c", gable: "#c8913f", horns: 0.24 }); // prettier-ignore
    });
    kit.inside([-24, 0, 0], 0, () => {
      greatStupa(kit, 8.6, 28);
      for (const x of [-8.4, 8.4])
        for (const z of [-8.4, 8.4])
          kit.turned([[1, 0], [1, 0.8], [0.8, 1], [0.7, 2], [0.3, 2.8], [0.05, 4.6]], [x, 0, z], "#dedad0", 10); // prettier-ignore
    });
    // The great stairs from the east, with a naga along each side that lifts its seven heads.
    const [from, run] = [19, 27];
    for (let i = 0; i < 24; i++)
      kit.box([run / 24 + 0.02, 1.4, 6.4], [from + ((i + 0.5) * run) / 24, -0.9 - i * 0.75, 0], i % 2 ? "#9d8474" : "#b39a88"); // prettier-ignore
    for (const side of [-1, 1]) {
      const z = side * 3.9;
      kit.inside([0, 0, z], 0, () => {
        kit.slab([[from, -1.6], [from + run, -18.6], [from + run, -16.6], [from, 1]], 1.1, "#8a4038"); // prettier-ignore
        kit.slab([[from, 1], [from + run, -16.6], [from + run, -15.8], [from, 1.8]], 0.9, "#e9dcc4"); // prettier-ignore
      });
      kit.inside([from + 1 + run, -18, z], 0, () => {
        kit.box([2.2, 2.6, 2], [0, 0, 0], "#8a4038");
        kit.slab([[-1, 2.4], [0.6, 2.4], [1.2, 4.4], [0.9, 6.6], [0.2, 6.6], [-0.2, 4.4]], 0.9, "#eadfca"); // prettier-ignore
        kit.inside([0.8, 0, 0], 90, () => {
          const hood = Array.from({ length: 15 }, (_, i): Flat => {
            const turn = -0.5 + (i / 14) * (Math.PI + 1);
            const r = 2 + (i % 2 ? 0.35 : 0);
            return [Math.cos(turn) * r * 0.82, 5.4 + Math.sin(turn) * r * 1.15];
          });
          kit.slab(hood, 0.5, "#eadfca");
          for (let i = 0; i < 7; i++) {
            const turn = 0.1 + (i / 6) * (Math.PI - 0.2);
            kit.ball([0.3, 0.42, 0.35], [Math.cos(turn) * 1.4, 5.5 + Math.sin(turn) * 1.8, 0.35], "#d3c3a8", 6); // prettier-ignore
          }
        });
      });
    }
  });
}

export function ounalom(kit: Kit) {
  kit.inside([24, 0, -8], 14, () => {
    kit.box([31, 1.2, 23], [0, 0, 0], "#d9cdb4");
    kit.box([27, 6, 18], [0, 1.2, 0], "#f0dca4");
    openings(kit, [26, 18], 2, [1.6, 3.2], 6, "#6d3a24", "#fff3d2");
    kit.box([29.6, 0.7, 21.6], [0, 7.2, 0], "#f8efd6");
    kit.box([24, 6.4, 13], [0, 7.9, 0], "#f0dca4");
    openings(kit, [23, 13], 8.6, [1.5, 3.8], 5, "#6d3a24", "#e6c06a");
    colonnade(kit, [28, 19], 1.2, 13.1, { gap: 4.7, thick: 0.85, colour: "#e2bd62", bracket: "#f3e3b4" }); // prettier-ignore
    kit.box([29.8, 0.8, 20.6], [0, 14.3, 0], "#e2bd62");
    // Red tiles with pale blue boards and gables.
    khmerRoof(kit, 31, 22.4, 15.4, { tiers: 3, main: "#b4532f", edge: "#c67a4a", tip: "#c3d2d8", gable: "#8fb1c2", horns: 0.2 }); // prettier-ignore
    steps(kit, [15.5, 0, 0], 0, [9, 1.4, 3], "#d9d3c4", "#f0dca4");
  });
  // Golden towers in front of it.
  kit.inside([24, 0, -8], 14, () => {
    for (const z of [-9.5, 9.5])
      kit.inside([19, 0, z], 0, () => {
        kit.box([5.4, 1.4, 5.4], [0, 0, 0], "#8a4038");
        prasat(kit, 2, 13, 1.4, GOLD, { storeys: 6, body: 0.32 });
        for (const turn of [45, 135, 225, 315])
          horn(kit, [2.5 * Math.cos((turn * Math.PI) / 180), 1.4, -2.5 * Math.sin((turn * Math.PI) / 180)], turn, 1.5, "#ecc04d"); // prettier-ignore
      });
  });
}
