/** The tall buildings of the capital, after photographs of each. */
import type { Flat } from "./khmer";
import { GLASS, WINDOWS, type Kit, type Three } from "./kit";

/** A tower whose outline changes on its way up; panes are drawn along its walls. */
function loft(kit: Kit, levels: [y: number, plan: Flat[]][], colour: string, style = GLASS) {
  for (let i = 1; i < levels.length; i++) {
    const [[low, from], [high, to]] = [levels[i - 1]!, levels[i]!];
    let along = 0;
    from.forEach(([x, z], k) => {
      const next = (k + 1) % from.length;
      const [u, w] = from[next]!;
      const far = along + Math.hypot(u - x, w - z);
      const [[a, b], [c, d]] = [to[k]!, to[next]!];
      kit.quad([u, low, w], [x, low, z], [a, high, b], [c, high, d], colour, style, [[far, low], [along, low], [along, high], [far, high]]); // prettier-ignore
      along = far;
    });
  }
  const [y, plan] = levels[levels.length - 1]!;
  plan.forEach(([x, z], k) => {
    const [u, w] = plan[(k + 1) % plan.length]!;
    kit.triangle([[plan[0]![0], y, plan[0]![1]], [u, y, w], [x, y, z]], "#cfd6d8"); // prettier-ignore
  });
}

/** A ledge that runs round an outline. */
function ledge(kit: Kit, plan: Flat[], y: number, high: number, grow: number, colour: string) {
  const [cx, cz] = [0, 1].map((k) => plan.reduce((sum, p) => sum + p[k]!, 0) / plan.length) as Flat;
  const wide = plan.map(([x, z]): Flat => {
    const far = Math.hypot(x - cx, z - cz) || 1;
    return [x + ((x - cx) / far) * grow, z + ((z - cz) / far) * grow];
  });
  plan.forEach(([x, z], k) => {
    const next = (k + 1) % plan.length;
    const [[a, b], [c, d], [u, w]] = [wide[k]!, wide[next]!, plan[next]!];
    kit.quad([c, y, d], [a, y, b], [a, y + high, b], [c, y + high, d], colour);
    kit.quad([x, y + high, z], [a, y + high, b], [c, y + high, d], [u, y + high, w], colour);
    kit.quad([x, y, z], [u, y, w], [c, y, d], [a, y, b], colour);
  });
}

/** A rectangle from one x to another with rounded corners. */
function rounded(x0: number, x1: number, half: number, r: number, bow = 0): Flat[] {
  const out: Flat[] = [];
  for (const [cx, cz, from] of [
    [x1 - r, half - r, 0],
    [x0 + r, half - r, 90],
    [x0 + r, r - half, 180],
    [x1 - r, r - half, 270],
  ] as const)
    for (let i = 0; i <= 3; i++) {
      const turn = ((from + i * 30) * Math.PI) / 180;
      out.push([cx + Math.cos(turn) * r, cz + Math.sin(turn) * r]);
      // The long sides swell a little.
      if (bow && i === 3 && from % 180 === 0)
        out.push([(x0 + x1) / 2, Math.sign(cz) * (half + bow)]);
    }
  return out;
}

export function vattanac(kit: Kit) {
  const [glass, fin] = ["#5f8fae", "#c9d6dc"];
  kit.inside([-13, 0, -10], 8.6, () => {
    // The shops: glass under a deep roof, with slanting struts at the front.
    kit.box([152, 14, 60], [0, 0, 0], "#6f93a5", GLASS);
    kit.box([154, 1.4, 62], [0, 14, 0], "#c4ccce");
    kit.box([146, 4.6, 54], [0, 15.4, 0], "#7fa3b5", GLASS);
    kit.box([150, 0.8, 58], [0, 20, 0], "#d6dde0");
    for (let i = -7; i <= 7; i++)
      for (const z of [-1, 1])
        kit.bar([i * 10, 0, z * 34], [i * 10 + 4, 14, z * 30.4], 0.45, "#5c6468");
    // The offices lean out on every side, like a cut stone.
    const box = (x: number, z: number): Flat[] => [[x, z], [-x, z], [-x, -z], [x, -z]]; // prettier-ignore
    kit.inside([-38, 0, 0], 0, () => {
      loft(kit, [[20.8, box(15, 14)], [76, box(23, 21)], [83, box(21, 19)]], "#6e9bb3"); // prettier-ignore
      for (const [y, x, z] of [
        [20.8, 15.2, 14.2],
        [76, 23.2, 21.2],
        [83, 21.2, 19.2],
      ] as const)
        kit.box([x * 2, 0.9, z * 2], [0, y - 0.4, 0], "#dfe6e8");
    });
    kit.inside([50, 0, 2], 0, () => {
      // The dragon's back: the west side swells, then bows over to the east.
      const plan = (t: number) => {
        const west = -22 - Math.sin(t * Math.PI * 0.8) * 5 + t ** 4 * 26;
        const east = 20 + Math.sin(t * Math.PI) * 2.4 - (t > 0.9 ? (t - 0.9) * 10 : 0);
        return rounded(west, east, 19.6 - t ** 6 * 5, Math.min(5, (east - west) * 0.3), 1.6);
      };
      const levels = Array.from({ length: 25 }, (_, i): [number, Flat[]] => [20 + (i / 24) * 167, plan(i / 24)]); // prettier-ignore
      loft(kit, levels, glass);
      // Silver ledges on every other floor, like scales.
      for (let y = 25; y < 176; y += 7.6) ledge(kit, plan((y - 20) / 167), y, 0.7, 0.9, fin);
      // Its spine, and the head that looks out over the city.
      const beak = "#454d54";
      kit.inside([18, 150, 0], 0, () => {
        kit.slab([[-4, -8], [2, -11], [20, 4], [20, 17], [15, 18.5], [-4, 9]], 21, beak); // prettier-ignore
        kit.slab(
          [
            [19.6, 5],
            [20.5, 5.4],
            [20.5, 16],
            [19.6, 16],
          ],
          18.6,
          "#9fc0d2",
        );
        for (const z of [-10.7, 10.7]) kit.inside([0, 0, z], 0, () => kit.slab([[-2, -5], [16, 7], [16, 13], [-2, 5]], 0.4, "#7fa9c0")); // prettier-ignore
      });
    });
  });
}

export function canadia(kit: Kit) {
  const [glass, frame] = ["#7ba3a8", "#e4e8e2"];
  kit.inside([-9, 0, 5], 9.5, () => {
    kit.box([75, 13, 62], [0, 0, 0], "#d8c9ac", WINDOWS);
    kit.box([77, 1, 64], [0, 13, 0], "#efe6d2");
    kit.box([64, 3, 52], [0, 14, 0], "#cbbd9f");
    // The way in, with the sign of the bank over it.
    kit.box([3, 15, 22], [38, 0, 0], "#c2a878");
    kit.box([0.6, 9, 13], [39.6, 0.6, 0], "#5d6f72", GLASS);
    kit.ball([0.5, 2, 2], [39.8, 12, 0], "#d9ab48", 14);
    kit.ball([0.6, 1.2, 1.2], [40, 12, 0], "#f6ecd0", 10);
    const cut = (half: number, c: number): Flat[] => [
      [half, c - half],
      [half, half - c],
      [half - c, half],
      [c - half, half],
      [-half, half - c],
      [-half, c - half],
      [c - half, -half],
      [half - c, -half],
    ];
    loft(
      kit,
      [
        [16, cut(18.4, 4)],
        [106, cut(18.4, 4)],
      ],
      glass,
    );
    for (let y = 20; y < 106; y += 7.6) ledge(kit, cut(18.4, 4), y, 0.5, 0.3, "#b9c9c8");
    for (const turn of [0, 90, 180, 270])
      kit.inside([0, 0, 0], turn, () => {
        // White piers at the cut corners, and a pale strip up the middle of each side.
        kit.inside([0, 0, 0], 45, () => kit.box([1.6, 92, 4.4], [23, 16, 0], frame));
        kit.box([0.7, 90, 3.6], [18.6, 16, 0], frame);
        for (const z of [-9, 9]) kit.box([0.6, 90, 0.5], [18.6, 16, z], frame);
      });
    ledge(kit, cut(18.4, 4), 106, 1.4, 1, frame);
    kit.box([26, 0.4, 26], [0, 107, 0], "#c9cfca");
    // The round crown: a drum of glass, pillars, and a white ring over them.
    kit.turned([[12, 0], [12, 9]], [0, 107, 0], glass, 28, GLASS); // prettier-ignore
    for (let i = 0; i < 14; i++) {
      const turn = (i / 14) * Math.PI * 2;
      kit.box([0.9, 13, 0.9], [Math.cos(turn) * 15.4, 107, Math.sin(turn) * 15.4], frame);
    }
    kit.turned([[14, 0], [17.4, 0], [17.4, 2.6], [14, 2.6], [14, 0]], [0, 119, 0], frame, 32); // prettier-ignore
    kit.turned([[12.6, 0], [12.6, 1], [0, 1.4]], [0, 116, 0], "#c9cfca", 28); // prettier-ignore
    kit.bar([0, 117, 0], [0, 128, 0], 0.35, frame, 0.1);
  });
}

/** A block of golden glass with upright fins, and white cores that rise through it. */
function golden(
  kit: Kit,
  [wide, high, deep]: Three,
  [x, y, z]: Three,
  { band = 0, cores = 3, colour = "#b99643" } = {},
) {
  kit.inside([x, y, z], 0, () => {
    kit.box([wide, high, deep], [0, 0, 0], colour, GLASS);
    if (band) kit.box([wide + 0.8, band, deep + 0.8], [0, 0, 0], "#7a4d2c", GLASS);
    for (const [turn, long, half] of [
      [0, deep, wide / 2],
      [180, deep, wide / 2],
      [90, wide, deep / 2],
      [270, wide, deep / 2],
    ] as const)
      kit.inside([0, 0, 0], turn, () => {
        const count = Math.round(long / 2.6);
        for (let i = 0; i <= count; i++)
          kit.box([0.6, high - band, 0.34], [half + 0.2, band, (i / count - 0.5) * long], i % 2 ? "#d8b765" : "#8f6f2f"); // prettier-ignore
        const strips = Math.max(1, Math.round((cores * long) / Math.max(wide, deep)));
        for (let i = 0; i <= strips; i++)
          kit.box([1.5, high + 1.6, 2.6], [half + 0.1, 0, (i / strips - 0.5) * (long - 2.6)], "#efece2"); // prettier-ignore
      });
    kit.box([wide - 0.6, 0.5, deep - 0.6], [0, high, 0], "#c9c4b6");
    // A white frame floats over the roof.
    kit.box([wide * 0.6, 4, deep * 0.5], [0, high + 0.5, 0], "#d6d1c4");
    kit.box([wide + 3, 0.8, deep + 3], [0, high + 4.5, 0], "#f1eee5");
  });
}

export function nagaWorld(kit: Kit) {
  const [cream, white] = ["#d9d6cd", "#eceae3"];
  kit.inside([20, 0, 17], 1, () => {
    kit.box([146, 17, 128], [0, 0, 0], cream);
    for (const [turn, long, half] of [
      [0, 128, 73],
      [180, 128, 73],
      [90, 146, 64],
      [270, 146, 64],
    ] as const)
      kit.inside([0, 0, 0], turn, () => {
        // Glass at the street, a band of dark louvres, and white piers.
        kit.box([0.5, 5, long - 3], [half, 0.6, 0], "#5f7078", GLASS);
        kit.box([5, 0.6, long * 0.8], [half + 2.4, 6, 0], white);
        kit.box([0.5, 4.6, long * 0.82], [half, 7.6, 0], "#4b4a47");
        for (let i = -5; i <= 5; i++)
          kit.box([1.2, 17.6, 1.6], [half + 0.2, 0, (i / 10.4) * long], white);
      });
    kit.box([148, 1.2, 130], [0, 17, 0], white);
    kit.box([145, 0.4, 127], [0, 18.2, 0], "#c4c0b5");
    golden(kit, [112, 28, 30], [0, 18.4, 34], { band: 7, cores: 5 });
    golden(kit, [30, 28, 98], [-52, 18.4, 0], { band: 7, cores: 5 });
    golden(kit, [30, 22, 60], [52, 18.4, -20], { band: 5, cores: 3 });
    // The front with its great screen between two round-shouldered towers.
    kit.inside([73, 0, 22], 0, () => {
      kit.box([7, 27, 34], [1, 0, 0], white);
      kit.box([0.6, 13, 24], [4.7, 8.6, 0], "#26282c");
      kit.box([0.7, 2.6, 22], [4.8, 22.2, 0], "#c9a24c");
      for (const z of [-19, 19]) {
        kit.turned([[4, 0], [4, 31]], [0, 0, z], white, 18); // prettier-ignore
        kit.turned([[4.4, 0], [4.4, 1], [3, 2], [0, 2.4]], [0, 31, z], cream, 18); // prettier-ignore
        for (let i = 0; i < 6; i++) kit.turned([[4.08, 0], [4.08, 0.5]], [0, 6 + i * 4, z], "#a9a59a", 18); // prettier-ignore
      }
      kit.box([10, 1, 40], [6, 6.4, 0], white);
    });
  });
}

export function naga2(kit: Kit) {
  const [green, frame] = ["#a9ad55", "#c6c8c6"];
  // Rooms at the back, blue and brown.
  kit.box([33, 34, 111], [-46, 0, 41], "#6f7f8c", GLASS);
  for (let i = -6; i <= 6; i++) kit.box([33.8, 35, 1.2], [-46, 0, 41 + i * 9], "#b8a88c");
  kit.box([34, 0.8, 112], [-46, 34, 41], frame);
  // The lower tower, under a white roof that tilts.
  golden(kit, [36, 59, 22], [17, 0, 37], { band: 12, cores: 2, colour: "#c2a14c" });
  // The front: green-gold glass in a frame of grey stone, with its corners cut off.
  const plan: Flat[] = [
    [33.6, -15],
    [33.6, 6],
    [24, 14.5],
    [-28, 14.5],
    [-28, -30.5],
    [18, -30.5],
  ];
  loft(kit, [[7, plan], [41, plan]], green); // prettier-ignore
  loft(kit, [[0, plan], [7, plan]], "#57504a"); // prettier-ignore
  for (const [y, high] of [
    [6.4, 1.8],
    [15.4, 1],
    [38.6, 3.4],
  ] as const)
    ledge(kit, plan, y, high, 0.9, frame);
  plan.forEach(([x, z], k) => {
    const [u, w] = plan[(k + 1) % plan.length]!;
    const count = Math.max(2, Math.round(Math.hypot(u - x, w - z) / 4.4));
    for (let i = 0; i < count; i++) {
      const t = i / count;
      kit.box([i ? 0.6 : 1.8, 34, i ? 0.6 : 1.8], [x + (u - x) * t, 7, z + (w - z) * t], frame);
    }
  });
  kit.box([0.6, 9, 14], [34, 27, -4.5], "#1f2226");
  // The tall tower: ribbed gold on two sides, dark on the others, white at the edges.
  kit.box([30, 91, 38], [-6, 0, -9], "#b7a94e", GLASS);
  for (let i = 0; i <= 14; i++) kit.box([0.7, 50, 0.5], [9.1, 41, -28 + i * 2.7], i % 2 ? "#dccb7c" : "#847a34"); // prettier-ignore
  kit.box([30.6, 90, 0.6], [-6, 0, -28.2], "#33393d", GLASS);
  kit.box([30.6, 90, 0.6], [-6, 0, 10.2], "#33393d", GLASS);
  for (const x of [-21, 9])
    for (const z of [-28, 10]) kit.box([1.8, 93, 1.8], [x, 0, z], "#f1eee6");
  kit.box([31.6, 1, 39.6], [-6, 91, -9], "#f1eee6");
  kit.box([18, 3.4, 22], [-6, 92, -9], "#cfccc2");
}

export function sorya(kit: Kit) {
  const [wall, white, grey] = ["#ddd6c8", "#f1ede2", "#9aa1a4"];
  kit.inside([-1, 0, -4], 9, () => {
    kit.box([57, 27, 66], [0, 0, 0], wall);
    // Long floors with open galleries, deep under their slabs.
    for (let i = 0; i < 6; i++) {
      kit.box([58.6, 0.7, 67.6], [0, 4.4 + i * 4.4, 0], white);
      if (i < 5) kit.box([57.4, 2, 66.4], [0, 6.4 + i * 4.4, 0], "#6f8792", GLASS);
    }
    for (const [turn, long, half] of [
      [0, 66, 28.7],
      [180, 66, 28.7],
      [90, 57, 33.2],
      [270, 57, 33.2],
    ] as const)
      kit.inside([0, 0, 0], turn, () => {
        kit.box([0.4, 3.6, long - 4], [half, 0.2, 0], "#5d6b70", GLASS);
        for (let i = 0; i <= 7; i++) kit.box([0.9, 27, 0.9], [half, 0, (i / 7 - 0.5) * long * 0.97], white); // prettier-ignore
      });
    kit.box([55, 1, 64], [0, 27, 0], "#c9b08a");
    // The plain block behind the corner.
    kit.box([18, 38, 26], [19, 0, -16], "#c9c6bd");
    for (let i = 0; i < 7; i++) kit.box([0.4, 1.8, 18], [28.2, 6 + i * 4.4, -16], "#66757c");
  });
  // The round corner: floors of glass between white rings, a wide collar, and a dark dome.
  kit.inside([13, 0, -44], 0, () => {
    kit.turned([[14.6, 0], [14.6, 31]], [0, 0, 0], "#7fa9b8", 36, GLASS); // prettier-ignore
    for (let i = 0; i < 7; i++) {
      const y = 4 + i * 4.4;
      kit.turned([[14.6, 0], [15.7, 0], [15.7, 0.9], [14.6, 0.9]], [0, y, 0], i % 2 ? white : grey, 36); // prettier-ignore
    }
    for (let i = 0; i < 12; i++) {
      const turn = (i / 12) * Math.PI * 2;
      kit.box([1, 31, 1], [Math.cos(turn) * 15.2, 0, Math.sin(turn) * 15.2], grey);
    }
    kit.turned([[14.6, 30], [19, 31.6], [19, 33], [14, 33.2]], [0, 0, 0], white, 36); // prettier-ignore
    kit.turned([[14, 33], [14, 37]], [0, 0, 0], "#e0b56a", 36, GLASS); // prettier-ignore
    kit.turned([[14, 36.6], [16.4, 37.2], [16.4, 38.2], [12.6, 38.4]], [0, 0, 0], white, 36); // prettier-ignore
    kit.turned([[12.6, 38.2], [12.2, 41], [10.8, 43.6], [8.4, 45.8], [4.8, 47.4], [0.6, 48]], [0, 0, 0], "#47555e", 28); // prettier-ignore
    for (let i = 0; i < 14; i++) {
      const turn = (i / 14) * Math.PI * 2;
      const at = (r: number, y: number): Three => [Math.cos(turn) * r, y, Math.sin(turn) * r];
      kit.bar(at(12.7, 38.3), at(10.9, 43.7), 0.13, grey);
      kit.bar(at(10.9, 43.7), at(4.8, 47.5), 0.13, grey);
    }
    kit.bar([0, 47.8, 0], [0, 53, 0], 0.16, grey, 0.05);
  });
}

export function theBridge(kit: Kit) {
  const [glass, grid] = ["#3f668c", "#c3c5c3"];
  kit.inside([26, 0, 16], -11.4, () => {
    kit.box([226, 7, 38], [0, 0, 0], "#5d7482", GLASS);
    kit.box([228, 0.8, 40], [0, 7, 0], "#e6e6e0");
    kit.box([224, 16, 36], [0, 7.8, 0], "#b9bdbb", WINDOWS);
    kit.box([227, 1, 39], [0, 23.4, 0], "#e6e6e0");
    for (const side of [-1, 1])
      kit.inside([side * 48, 0, 0], side > 0 ? 0 : 180, () => {
        // Two slabs that slide past each other: one of blue glass, one a grid of balconies.
        kit.box([26, 130, 15], [-7, 24, 8.4], glass, GLASS);
        kit.box([26, 122, 15], [7, 24, -8.4], glass, GLASS);
        kit.box([9, 134, 12], [-8, 24, -3], "#aeb4b4");
        for (const [x, z, y, high] of [
          [6.3, 8.4, 24, 126],
          [20.3, -8.4, 24, 118],
        ] as const)
          kit.box([0.6, high, 15.4], [x, y, z], grid, WINDOWS);
        // The grid stands out from the glass: a slab for every other floor, and fins between.
        for (const [x, z, face, top] of [
          [-7, 8.4, 1, 154],
          [7, -8.4, -1, 146],
        ] as const) {
          const out = z + face * 7.8;
          for (let y = 28; y < top - 4; y += 6.8) kit.box([25, 0.5, 1.5], [x, y, out], grid);
          for (let i = -4; i <= 4; i++)
            if (Math.abs(i) !== 2) kit.box([0.45, top - 26, 1.3], [x + i * 3, 25, out], i % 4 ? grid : "#8d979b"); // prettier-ignore
          kit.box([26.8, 1.6, 15.8], [x, top - 1, z], grid);
          // A tall blade at the outer edge runs over the roof.
          kit.box([1.2, top - 20, 17.6], [x + face * -13.2, 24, z], "#e6e8e6");
        }
      });
    // The bridges between them that gave it its name.
    for (const y of [66, 112]) {
      kit.box([58, 5, 9], [0, y, 0], "#39444c", GLASS);
      kit.box([58, 0.7, 10], [0, y + 5, 0], grid);
      kit.box([58, 0.7, 10], [0, y - 0.6, 0], grid);
    }
    // The company's name in lights along the edge of the roof.
    kit.box([20, 2.6, 0.5], [-41, 151.6, -16.4], "#33404a");
  });
}
