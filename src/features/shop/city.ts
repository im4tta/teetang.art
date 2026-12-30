/** The market, the station and other halls of the capital, after photographs of each. */
import type { Flat } from "./khmer";
import { steps } from "./khmer";
import { GLASS, WINDOWS, type Kit, type Three } from "./kit";

const DARK = "#3f3a30";

export function centralMarket(kit: Kit) {
  const [wall, trim, shade] = ["#eddcae", "#f8efd3", "#cdb67e"];
  kit.inside([-7, 0, 0], 0, () => {
    // The dome: smooth shells, and between them eight stairs of louvred windows.
    const shell = (t: number): Flat => [
      24 * Math.cos(t * 1.24) ** 0.82,
      8.6 + Math.sin(t * 1.24) * 18,
    ];
    kit.turned([[24, 0], [24, 8.6], ...Array.from({ length: 9 }, (_, i) => shell((i + 1) / 9))], [0, 0, 0], wall, 32); // prettier-ignore
    kit.turned([[8.6, 24.8], [9.4, 25.2], [9.4, 25.9], [6, 27.2], [0, 27.6]], [0, 0, 0], trim, 28); // prettier-ignore
    kit.turned([[0.5, 0], [0.12, 0.3], [0.08, 0.9]], [0, 27.5, 0], shade, 6); // prettier-ignore
    for (let i = 0; i < 8; i++)
      kit.inside([0, 0, 0], i * 45 + 12, () => {
        for (let k = 0; k < 5; k++) {
          const [low, up] = [shell(k / 5.4), shell((k + 1) / 5.4)];
          const [out, wide] = [low[0] + 0.5, 9.2 - k * 1.35];
          const high = up[1] - low[1];
          kit.box([out - up[0] + 2, high, wide], [(out + up[0]) / 2 - 1, low[1], 0], wall);
          kit.box([out - up[0] + 2.8, 0.5, wide + 0.8], [(out + up[0]) / 2 - 0.8, up[1] - 0.3, 0], trim); // prettier-ignore
          for (let n = 0; n < 5; n++)
            kit.box([0.2, high * 0.62, wide * 0.13], [out, low[1] + high * 0.12, (n - 2) * wide * 0.19], DARK); // prettier-ignore
        }
      });
    // Four wings of three storeys, each narrower, that end in a round.
    for (const turn of [57, 147, 237, 327])
      kit.inside([0, 0, 0], turn, () => {
        for (const [half, y, high, end] of [
          [12, 0, 6.4, 54],
          [8.4, 6.4, 3.2, 52.6],
          [5, 9.6, 2.8, 51],
        ] as const) {
          const from = 17;
          kit.box([end - from, high, half * 2], [(end + from) / 2, y, 0], wall);
          kit.turned([[half, 0], [half, high]], [end, y, 0], wall, 24); // prettier-ignore
          // Its ledge hangs over a row of openings.
          kit.box([end - from, 0.5, half * 2 + 1.5], [(end + from) / 2, y + high - 0.2, 0], trim);
          kit.turned([[half + 0.75, 0], [half + 0.75, 0.5], [0, 0.55]], [end, y + high - 0.2, 0], trim, 24); // prettier-ignore
          const low = y ? y + 0.5 : 3;
          const tall = y ? high - 1.3 : 2.6;
          for (let i = 0; i < 17; i++) {
            const x = 24 + (i / 16.5) * (end - 24);
            for (const side of [-1, 1]) kit.box([1.1, tall, 0.2], [x, low, side * half], DARK);
          }
          for (let i = 0; i < 9; i++)
            kit.inside([end, low, 0], (i - 4) * 20, () => kit.box([0.2, tall, half * 0.18], [half * 0.99, 0, 0], DARK)); // prettier-ignore
        }
        // Stalls under blue-green awnings along the walls.
        for (const side of [-1, 1])
          kit.quad([22, 3, side * 12], [55, 3, side * 12], [55, 2.3, side * 15], [22, 2.3, side * 15], "#4d9f92"); // prettier-ignore
        kit.box([0.4, 3.6, 5], [66, 0, 0], "#6b5a34");
        kit.box([3, 0.4, 8], [67, 3.8, 0], trim);
      });
    // Between the wings, one hall of stalls on each street: low, with a dark roof in waves,
    // and a passage in the middle that leads to the gate.
    for (const turn of [8.6, 98.6, 188.6, 278.6])
      kit.inside([0, 0, 0], turn, () => {
        const far = 64.6;
        for (const side of [-1, 1])
          for (const [from, to, near, waves] of [
            [2.4, 9.6, 35, 1],
            [9.6, 17.2, 41.5, 1],
            [17.2, 24.8, 50, 1],
            [24.8, 49.5, 57.6, 3],
          ] as const) {
            const wide = (to - from) / waves;
            const [long, x] = [far - near, (far + near) / 2];
            const middle = (side * (from + to)) / 2;
            kit.box([long - 1.6, 3.6, to - from - 0.02], [x, 0, middle], "#8d8a80");
            kit.box([long, 0.9, to - from], [x, 3.6, middle], "#f1eee4");
            kit.box([long + 0.6, 0.35, to - from], [x, 4.5, middle], "#4a9cc4");
            for (let i = 0; i < waves; i++)
              kit.inside([x, 4.85, side * (from + (i + 0.5) * wide)], 90, () => {
                const bow = Array.from({ length: 7 }, (_, k): Flat => {
                  const t = (k / 6) * Math.PI;
                  return [(Math.cos(t) * wide) / 2, Math.sin(t) * 1.5];
                });
                kit.slab(bow, long - 0.8, "#4b4f55");
                for (const z of long > 12 ? [-long / 5, long / 5] : [0])
                  kit.box([wide * 0.34, 0.12, 1.5], [0, 1.44, z], "#dfe6e6");
              });
          }
      });
    // The gates between them: a lattice front with stepped shoulders, and blue letters.
    for (const turn of [12, 102, 192, 282])
      kit.inside([0, 0, 0], turn, () => {
        kit.box([5, 12, 12], [24.5, 0, 0], wall);
        for (const [z, high] of [
          [7, 10.4],
          [8.8, 8.8],
          [10.6, 7.2],
        ] as const)
          for (const side of [-1, 1]) kit.box([4.4, high, 1.7], [24, 0, side * z], wall);
        kit.box([5.6, 0.6, 12.8], [24.6, 12, 0], trim);
        for (let row = 0; row < 3; row++)
          for (let n = -4; n <= 4; n++)
            kit.box([0.2, 0.8, 0.62], [27, 8.2 + row * 1.15, n * 1.15], shade);
        kit.box([0.5, 4.2, 7], [26.9, 0, 0], DARK);
        kit.box([4, 0.4, 13], [28.4, 4.7, 0], trim);
        for (let n = -3; n <= 3; n++)
          kit.box([0.3, n % 2 ? 1.5 : 1.9, 0.75], [27.2, 5.7, n * 1.05], "#2f74b8");
        for (const side of [-1, 1])
          for (let k = 0; k < 3; k++)
            kit.box([0.25, 0.22, 2], [27, 6 + k * 0.6, side * 5], "#2f74b8");
      });
  });
}

export function station(kit: Kit) {
  const [wall, blue, glass] = ["#f4f3ee", "#40629b", "#2f4766"];
  kit.inside([59, 0, -5], 8, () => {
    // Low wings, and the hall behind the front.
    kit.box([18, 8.4, 58], [0, 0, 0], wall);
    kit.box([19.4, 0.5, 59.4], [0, 8.4, 0], blue);
    kit.box([18.6, 0.8, 58.6], [0, 8.9, 0], wall);
    for (const side of [-1, 1])
      for (let i = 0; i < 4; i++)
        for (const face of [-1, 1]) {
          const z = side * (19.4 + i * 2.6);
          for (const [y, high] of [
            [1.2, 2.4],
            [4.8, 2.4],
          ] as const)
            kit.box([0.2, high, 1.5], [face * 9, y, z], glass);
        }
    kit.box([17, 13.4, 28], [0.4, 0, 0], wall);
    kit.box([18.4, 0.45, 28.6], [0.6, 13.4, 0], blue);
    kit.box([17.4, 0.9, 28], [0.4, 13.85, 0], wall);
    for (const [wide, y] of [
      [13, 14.75],
      [8, 15.4],
    ] as const)
      kit.box([1.4, 0.65, wide], [8, y, 0], wall);
    // Between slim piers: long windows, and short ones over them.
    for (let bay = -2; bay <= 2; bay++) {
      const z = bay * 5;
      kit.box([1, 9, 0.9], [9.1, 4.2, z + 2.5], wall);
      for (let n = -1.5; n <= 1.5; n++) {
        kit.box([0.25, 4.6, 0.62], [8.95, 4.8, z + n * 0.95], glass);
        if (bay) kit.box([0.25, 1.5, 0.7], [8.95, 10.6, z + n * 0.95], glass);
      }
    }
    kit.box([1, 9, 0.9], [9.1, 4.2, -12.5], wall);
    // The clock on its round plate.
    kit.inside([9, 11.4, 0], 90, () => {
      for (const [r, deep, colour] of [
        [1.55, 0.5, "#dcd9d0"],
        [1, 0.7, "#fdfcf6"],
        [0.8, 0.8, "#5d6f7e"],
      ] as const)
        kit.slab(Array.from({ length: 18 }, (_, i): Flat => [Math.cos((i * Math.PI) / 9) * r, Math.sin((i * Math.PI) / 9) * r]), deep, colour); // prettier-ignore
      kit.box([0.12, 0.6, 0.9], [0, 0, 0], "#fdfcf6");
      kit.box([0.45, 0.12, 0.9], [-0.2, -0.05, 0], "#fdfcf6");
    });
    // A tower at each side, slim towards the top, under a cap that flares.
    for (const side of [-1, 1])
      kit.inside([7, 0, side * 17], 0, () => {
        kit.turned([[3.6, 0], [3.1, 16], [3.1, 16.4]], [0, 0, 0], wall, 4); // prettier-ignore
        kit.turned([[3.1, 16.4], [3.9, 17.2], [3.9, 17.5]], [0, 0, 0], blue, 4); // prettier-ignore
        kit.turned([[3.9, 17.5], [3.4, 17.8], [3, 18.6], [0, 18.8]], [0, 0, 0], wall, 4); // prettier-ignore
        for (let i = 0; i < 9; i++) kit.box([0.24, 0.5, 1.5], [3.2, 4 + i * 1.2, 0], "#a9b0b4");
      });
    kit.box([5, 0.5, 29], [11.4, 3.9, 0], blue);
    kit.box([4.6, 0.3, 28.4], [11.2, 4.4, 0], wall);
    kit.box([0.3, 3.7, 25], [9, 0, 0], glass);
    for (let i = -4; i <= 4; i++) kit.box([0.5, 3.9, 0.5], [13.2, 0, i * 3.2], wall);
    // Its name in letters on the roof, between two flags.
    for (let i = -4; i <= 4; i++) if (i) kit.box([0.2, 1.1, 0.8], [8, 16.4, i * 1.1], "#2e3340");
    for (const z of [-7, 7]) {
      kit.bar([8, 14, z], [8, 19.4, z], 0.07, "#d8d8d4");
      kit.box([0.08, 0.35, 1.7], [8, 19, z + 0.9], "#2f4b9a");
      kit.box([0.08, 0.5, 1.7], [8, 18.5, z + 0.9], "#c8342c");
      kit.box([0.08, 0.35, 1.7], [8, 18.15, z + 0.9], "#2f4b9a");
    }
  });
}

/** An opening with a round head in a wall that looks along x, in its white frame. */
function roundWindow(kit: Kit, [x, y, z]: Three, wide: number, high: number, trim: string) {
  const head = (r: number): Flat[] =>
    Array.from({ length: 9 }, (_, i) => [Math.cos((i * Math.PI) / 8) * r, high + Math.sin((i * Math.PI) / 8) * r]); // prettier-ignore
  kit.inside([x, y, z], 90, () => {
    const [a, b] = [wide / 2 + 0.3, wide / 2];
    kit.slab([[a, 0], ...head(a), [-a, 0]], 0.4, trim);
    kit.slab([[b, 0], ...head(b), [-b, 0]], 0.6, "#4a5a60");
    kit.box([0.12, high + b, 0.7], [0, 0, 0], trim);
    kit.box([wide, 0.12, 0.7], [0, high, 0], trim);
  });
}

export function postOffice(kit: Kit) {
  const [wall, trim, roof] = ["#eec273", "#fbf3de", "#b4564a"];
  const pane = "#4d6068";
  kit.inside([-4, 0, -11], 7.5, () => {
    kit.box([17, 10.6, 44], [0, 0, 0], wall);
    kit.box([16, 10.6, 16], [-15, 0, 0], wall, WINDOWS);
    kit.box([17.6, 0.9, 44.6], [0, 0, 0], "#d9c9a4");
    for (const [y, grow, high] of [
      [5.3, 0.9, 0.5],
      [9.8, 0.7, 0.35],
      [10.5, 1.8, 0.6],
      [11.1, 0.6, 0.9],
    ] as const)
      kit.box([17 + grow, high, 44 + grow], [0, y, 0], trim);
    // A low roof that slopes on all four sides.
    const slope = (half: Flat, y: number, top: number, cut: number, z = 0) => {
      const [a, b] = half;
      const line = b - cut;
      kit.quad([a, y, z - b], [a, y, z + b], [0, top, z + line], [0, top, z - line], roof);
      kit.quad([-a, y, z - b], [-a, y, z + b], [0, top, z + line], [0, top, z - line], roof);
      for (const side of [-1, 1])
        kit.triangle([[-a, y, z + side * b], [a, y, z + side * b], [0, top, z + side * line]], roof); // prettier-ignore
    };
    slope([8.4, 21.8], 12, 14.8, 8);
    // Bays along the front: round-headed doors below, pairs of tall windows above.
    for (const side of [-1, 1])
      for (let i = 0; i < 4; i++) {
        const z = side * (7.8 + i * 4);
        roundWindow(kit, [8.6, 0.9, z], 2.2, 2.2, trim);
        for (const n of [-0.72, 0.72]) {
          kit.box([0.4, 3, 1.25], [8.55, 6.3, z + n], trim);
          kit.box([0.6, 2.6, 0.95], [8.55, 6.5, z + n], pane);
        }
        kit.box([0.6, 9.8, 0.5], [8.7, 0.9, z + side * 2], trim);
        for (const back of [-0.72, 0.72]) kit.box([0.4, 2.8, 0.95], [-8.5, 6.4, z + back], pane);
      }
    for (const z of [-22.1, 22.1])
      for (const x of [-5, 0, 5])
        for (const [y, high] of [
          [1, 3.4],
          [6.4, 2.7],
        ] as const)
          kit.box([1.4, high, 0.3], [x, y, z], pane);
    // The middle stands out and rises over the roof, with a clock under a round pediment.
    kit.box([18.6, 12.6, 11.4], [0.4, 0, 0], wall);
    kit.box([19.6, 0.6, 12.2], [0.4, 12, 0], trim);
    for (const z of [-3.6, 0, 3.6]) {
      roundWindow(kit, [9.8, 0.4, z], 2.2, 2.7, trim);
      kit.box([0.6, 3.6, 1.9], [9.75, 6.6, z], pane);
    }
    for (const z of [-5.4, -1.8, 1.8, 5.4]) {
      kit.turned([[0.42, 0], [0.34, 0.3], [0.3, 4.8], [0.46, 5.2]], [10.2, 6, z], trim, 9); // prettier-ignore
      kit.box([0.9, 5.4, 0.9], [9.9, 0, z], trim);
    }
    kit.box([2, 0.4, 12.4], [10.4, 5.4, 0], trim);
    for (let i = -8; i <= 8; i++) kit.box([0.18, 0.9, 0.18], [11.2, 5.8, i * 0.72], trim);
    kit.box([0.3, 0.2, 12.4], [11.2, 6.7, 0], trim);
    kit.box([12, 3.4, 7.4], [3, 12.6, 0], wall);
    kit.box([13, 0.5, 8.4], [3, 16, 0], trim);
    for (const side of [-1, 1])
      kit.inside([8.6, 12.6, side * 4.6], side > 0 ? -90 : 90, () => kit.slab([[-0.9, 0], [1.5, 0], [1, 0.8], [0, 1.3], [-0.9, 3]], 1, trim)); // prettier-ignore
    kit.inside([9.1, 14.4, 0], 90, () => {
      for (const [r, deep, colour] of [
        [1.35, 0.5, trim],
        [1.05, 0.7, "#6d5a3a"],
        [0.9, 0.8, "#fffdf5"],
      ] as const)
        kit.slab(Array.from({ length: 18 }, (_, i): Flat => [Math.cos((i * Math.PI) / 9) * r, Math.sin((i * Math.PI) / 9) * r]), deep, colour); // prettier-ignore
      kit.box([0.1, 0.65, 0.95], [0, 0, 0], "#2c2a26");
      kit.box([0.5, 0.1, 0.95], [0.2, -0.05, 0], "#2c2a26");
      kit.slab([[-4, 1.9], [4, 1.9], [2.4, 2.8], [1.4, 3.5], [0, 3.8], [-1.4, 3.5], [-2.4, 2.8]], 1, trim); // prettier-ignore
    });
    kit.turned([[3.4, 0], [2.6, 0.7], [1.4, 1.1], [1.3, 1.7], [0, 1.9]], [3, 16.5, 0], "#7c4238", 4); // prettier-ignore
  });
}

export function arc(kit: Kit) {
  const [stone, light, shade] = ["#e3d8c0", "#f1e9d6", "#bfb294"];
  kit.inside([0, 0, 0], 38, () => {
    kit.box([54, 0.5, 32], [0, 0, 0], "#cfc5b0");
    kit.box([49, 0.5, 27], [0, 0.5, 0], "#dcd3bf");
    // Two feet, each with a smaller way through it from side to side.
    for (const side of [-1, 1])
      kit.inside([side * 14.65, 0, 0], 90, () => kit.arch([22, 21, 14.7], [0, 1, 0], [8.4, 15], stone)); // prettier-ignore
    // The great arch over them.
    const bow = Array.from({ length: 13 }, (_, i): Flat => {
      const turn = Math.PI * (1 - i / 12);
      return [Math.cos(turn) * 7.3, 22 + Math.sin(turn) * 7.3];
    });
    kit.slab([[-22, 22], ...bow, [22, 22], [22, 34], [-22, 34]], 22, stone);
    // The ring of stones round it, and its keystone.
    for (const z of [-11.1, 11.1])
      kit.inside([0, 0, z], 0, () => {
        for (let i = 0; i < 12; i++) {
          const [a, b] = [i, i + 1].map((k) => (k * Math.PI) / 12) as [number, number];
          kit.slab([[Math.cos(a) * 7.3, 22 + Math.sin(a) * 7.3], [Math.cos(a) * 8.7, 22 + Math.sin(a) * 8.7], [Math.cos(b) * 8.7, 22 + Math.sin(b) * 8.7], [Math.cos(b) * 7.3, 22 + Math.sin(b) * 7.3]], 0.5, i % 2 ? light : stone); // prettier-ignore
        }
        kit.slab(
          [
            [-0.7, 29],
            [0.7, 29],
            [1.1, 32],
            [-1.1, 32],
          ],
          1,
          light,
        );
      });
    // Ledges: over the feet, the frieze, the great cornice, and the attic with its shields.
    for (const [y, grow, high, colour] of [
      [20.8, 1.3, 0.6, light],
      [21.4, 0.6, 0.6, stone],
    ] as const)
      for (const side of [-1, 1])
        kit.box([14.7 + grow, high, 22 + grow], [side * 14.65, y, 0], colour);
    for (const [y, grow, high, colour] of [
      [32.4, 0.7, 0.4, light],
      [32.8, 0.3, 1.8, shade],
      [34.6, 1.4, 0.4, light],
      [35, 2.6, 0.7, light],
      [35.7, 0.4, 0.5, stone],
      [36.2, -0.6, 5, stone],
      [41.2, 0.8, 0.6, light],
      [41.8, 0, 0.9, stone],
      [42.7, 0.6, 0.4, light],
    ] as const)
      kit.box([44 + grow, high, 22 + grow], [0, y, 0], colour);
    for (const z of [-1, 1]) {
      for (let i = -14; i <= 14; i++) {
        // People walk along the frieze, small against the stone.
        kit.box([0.6, 1.3, 0.3], [i * 1.5, 33, z * 11.2], stone);
        if (i % 2 === 0) kit.ball([0.75, 0.75, 0.3], [i * 1.45, 38.7, z * 10.8], light, 8);
        else kit.box([0.5, 4.2, 0.3], [i * 1.45, 36.6, z * 10.8], light);
      }
      for (const x of [-1, 1])
        kit.inside([x * 14.65, 0, z * 11.2], 0, () => {
          // The carved groups on the feet: a winged figure over a crowd, on a plinth.
          kit.box([8.4, 3.4, 1.8], [0, 1, 0], stone);
          kit.box([9, 0.4, 2.2], [0, 4.4, 0], light);
          kit.box([6.4, 9.4, 0.7], [0, 4.8, 0], shade);
          for (const [dx, y, high] of [
            [-2.2, 4.8, 4.4],
            [-0.8, 4.8, 5.2],
            [0.9, 4.8, 5],
            [2.3, 4.8, 4.2],
            [0, 10, 3.4],
          ] as const) {
            kit.turned([[0.75, 0], [0.55, high * 0.45], [0.7, high * 0.72], [0.25, high * 0.84]], [dx, y, z * 0.6], light, 7); // prettier-ignore
            kit.ball([0.36, 0.42, 0.36], [dx, y + high * 0.93, z * 0.6], light, 6);
          }
          for (const side of [-1, 1])
            kit.slab([[side * 0.4, 11.4], [side * 2.6, 13.8], [side * 3, 12.4], [side * 0.6, 10.6]], 0.8, light); // prettier-ignore
          // The scene in its frame above.
          kit.box([9.2, 5, 0.4], [0, 23.6, 0], light);
          kit.box([8.4, 4.2, 0.6], [0, 24, 0], shade);
          for (let i = -3; i <= 3; i++) {
            kit.box([0.6, 2.2, 0.8], [i * 1.1, 24.1, 0], stone);
            kit.ball([0.26, 0.3, 0.45], [i * 1.1, 26.6, 0], stone, 6);
          }
        });
    }
  });
}

export function peacePalace(kit: Kit) {
  const [wall, light, shade] = ["#dccfbb", "#efe6d6", "#b3a48e"];
  const glass = "#34434f";
  const crest = (z: number, y: number, x: number) =>
    kit.inside([x, y, z], 0, () => kit.slab([[-1.7, 0], [1.7, 0], [1.2, 0.9], [0, 2], [-1.2, 0.9]], 0.7, light)); // prettier-ignore
  /** A tall strip of dark glass between two pilasters. */
  const strip = (x: number, z: number, out: number, top: number) => {
    kit.box([2.6, top - 5, 0.3], [x, 4.4, z + out * 0.1], glass, GLASS);
    for (const side of [-2, 2]) {
      kit.box([0.95, top - 3.4, 1.4], [x + side, 3.4, z + out * 0.5], light);
      kit.box([1.3, 0.6, 1.8], [x + side, top - 0.6, z + out * 0.5], wall);
    }
  };
  kit.inside([0, 0, 0], 8.6, () => {
    kit.box([116, 1.4, 42], [0, 0, 6.5], shade);
    kit.box([112, 25, 39], [0, 1.4, 6.5], wall);
    // The front, to the north, is held between the wings; the back is one long wall.
    const [front, back] = [-13, 26];
    for (let i = -6; i <= 6; i++) strip(i * 5.9, front, -1, 25);
    for (let i = -9; i <= 9; i++) strip(i * 5.9, back, 1, 25);
    for (const [y, grow, high, colour] of [
      [2, 1.6, 1.4, light],
      [25, 2.6, 0.8, light],
      [25.8, 1, 1.4, wall],
      [27.2, 3.6, 0.7, light],
      [27.9, 2.2, 0.9, wall],
    ] as const)
      kit.box([112 + grow, high, 39 + grow], [0, y, 6.5], colour);
    for (let i = -6; i <= 6; i++) {
      if (Math.abs(i) > 1) crest(front - 0.6, 28.8, i * 5.9);
      crest(back + 0.6, 28.8, i * 8.6);
    }
    // The wings at both ends are higher and stand out.
    for (const side of [-1, 1])
      kit.inside([side * 53.7, 0, -7], 0, () => {
        kit.box([29.4, 1.4, 53.4], [0, 0, 0], shade);
        kit.box([28, 30, 52], [0, 1.4, 0], wall);
        for (const [y, grow, high] of [
          [2, 1, 1.4],
          [28, 1.6, 0.7],
          [30.4, 3.4, 0.9],
          [31.3, 1.8, 1.4],
        ] as const)
          kit.box([28 + grow, high, 52 + grow], [0, y, 0], light);
        for (const z of [-1, 1])
          for (const x of [-9, -3, 3, 9]) {
            strip(x, z * 26, z, 28);
            crest(z * 26, 32.7, x);
          }
        for (const face of [-1, 1])
          for (let i = -3; i <= 3; i++) {
            const z = i * 6.6;
            // Towards the middle only what stands out before the front.
            if (face !== side && z > -10) continue;
            kit.inside([face * 14, 0, z], 90, () => strip(0, 0, face, 28));
          }
      });
    kit.box([78, 4.6, 22], [0, 28.8, 7], wall, WINDOWS);
    kit.box([80, 0.8, 24], [0, 33.4, 7], light);
    // The crest in the middle, with the arms of the kingdom, and the porch over the drive.
    kit.inside([0, 28.8, front - 0.8], 0, () => {
      kit.slab([[-8, 0], [8, 0], [7, 2], [4.6, 3], [3, 5.6], [0, 8.6], [-3, 5.6], [-4.6, 3], [-7, 2]], 1.2, light); // prettier-ignore
      kit.ball([1.9, 2.1, 0.4], [0, 3.8, -0.6], "#d9ab48", 12);
      kit.ball([1.3, 1.5, 0.4], [0, 3.8, -0.75], "#3f6ea8", 10);
    });
    kit.box([36, 1.4, 12], [0, 7.4, front - 6], light);
    kit.box([37, 0.5, 13], [0, 8.8, front - 6], wall);
    for (const x of [-16, -8, 8, 16]) kit.turned([[1, 0], [0.75, 0.4], [0.68, 7], [1, 7.4]], [x, 0, front - 10], light, 12); // prettier-ignore
    kit.bar([0, 34, 7], [0, 45.4, 7], 0.16, "#d8d8d4", 0.08);
    for (const [y, high, colour] of [
      [44.4, 0.6, "#2f4b9a"],
      [43.4, 1, "#c8342c"],
      [42.8, 0.6, "#2f4b9a"],
    ] as const)
      kit.box([3.2, high, 0.08], [1.7, y, 7], colour);
  });
}

export function stadium(kit: Kit) {
  const [cx, cz] = [-10, 5];
  const rows = 14;
  const spots = 48;
  const point = (row: number, i: number): Flat => {
    // All round but for the west, where the grandstand is.
    const turn = ((-140 + (280 * i) / spots) * Math.PI) / 180;
    const out = row / rows;
    return [cx + Math.cos(turn) * (64 + out * 31), cz - Math.sin(turn) * (102 + out * 33)];
  };
  for (let i = 0; i < spots; i++) {
    // Every eighth part is a stair, a little darker.
    const aisle = i % 8 === 4;
    for (let row = 0; row < rows; row++) {
      const y = 1 + row;
      const ring = [point(row, i), point(row, i + 1), point(row + 1, i + 1), point(row + 1, i)];
      const [a, b, c, d] = ring.map(([x, z]): Three => [x, y, z]);
      kit.quad(a!, b!, c!, d!, aisle ? "#8f8a80" : row % 2 ? "#c3bdb1" : "#b3ada1");
      kit.quad([a![0], y - 1, a![2]], [b![0], y - 1, b![2]], b!, a!, "#8d877b");
      if (row === rows - 1) kit.quad([d![0], 0, d![2]], [c![0], 0, c![2]], c!, d!, "#7f9a62");
    }
  }
  // The track with its white lanes, and the pitch.
  const oval = (grow: number, y: number, i: number): Three => {
    const turn = (i / 40) * Math.PI * 2;
    return [cx + Math.cos(turn) * (58 - grow), y, cz + Math.sin(turn) * (97 - grow)];
  };
  for (let i = 0; i < 40; i++) {
    kit.triangle([[cx, 0.15, cz], oval(0, 0.15, i), oval(0, 0.15, i + 1)], "#b45a40");
    for (let lane = 0; lane < 7; lane++)
      kit.quad(oval(3 + lane * 1.9, 0.2, i), oval(3 + lane * 1.9, 0.2, i + 1), oval(3.2 + lane * 1.9, 0.2, i + 1), oval(3.2 + lane * 1.9, 0.2, i), "#e8dcd2"); // prettier-ignore
    kit.triangle([[cx, 0.22, cz], oval(17, 0.22, i), oval(17, 0.22, i + 1)], "#7fa75c");
  }
  for (let i = 0; i < 10; i++)
    kit.box([66, 0.1, 10.5], [cx, 0.2, cz + (i - 4.5) * 10.5], i % 2 ? "#64a04d" : "#6fae57");
  for (const [w, d, x, z] of [
    [66, 0.3, 0, -52.4],
    [66, 0.3, 0, 52.4],
    [0.3, 105, -33, 0],
    [0.3, 105, 33, 0],
    [66, 0.3, 0, 0],
    [40, 0.3, 0, -36],
    [40, 0.3, 0, 36],
  ] as const)
    kit.box([w, 0.12, d], [cx + x, 0.24, cz + z], "#f4f4ee");
  for (const z of [-52.5, 52.5]) {
    for (const x of [-3.7, 3.7]) kit.box([0.15, 2.4, 0.15], [cx + x, 0.2, cz + z], "#fbfbf6");
    kit.box([7.5, 0.15, 0.15], [cx, 2.5, cz + z], "#fbfbf6");
  }
  for (const [x, z] of [
    [84, 92],
    [84, -82],
    [-52, 128],
    [-52, -118],
  ] as const) {
    kit.bar([x, 0, z], [x, 44, z], 0.9, "#4f7f6a", 0.45);
    kit.box([7, 5, 0.6], [x, 43, z], "#5d6468");
    for (let i = 0; i < 12; i++)
      kit.ball([0.55, 0.55, 0.55], [x - 2.6 + (i % 4) * 1.75, 44 + Math.floor(i / 4) * 1.6, z + (z > 0 ? -0.5 : 0.5)], "#fbf7e2", 6); // prettier-ignore
  }
  kit.inside([-125, 0, 11], 1, () => {
    const [concrete, dark, edge] = ["#b8afa0", "#7d7568", "#d9b43c"];
    // The indoor hall: stands that lean out on ribs, white slats, and a flat roof in four parts.
    kit.box([84, 2.4, 98], [-7, 0, 0], "#c3bbac");
    kit.box([56, 9, 56], [-6, 2.4, 0], "#6d665b");
    for (const turn of [0, 90, 180, 270])
      kit.inside([-6, 0, 0], turn, () => {
        kit.quad([28, 2.4, -28], [28, 2.4, 28], [40, 12, 38], [40, 12, -38], dark);
        for (let i = -6; i <= 6; i++)
          kit.inside([0, 0, i * 5.3], 0, () => kit.slab([[26, 2.4], [30, 2.4], [41.4, 11], [41.4, 13], [38, 12.6]], 0.9, concrete)); // prettier-ignore
        kit.box([1.2, 1.4, 80], [40.6, 12, 0], concrete);
        for (let i = -25; i <= 25; i++) kit.box([0.5, 4.6, 0.9], [40.4, 13.4, i * 1.55], "#ece9e0");
        kit.quad([39.8, 13.4, -39.8], [39.8, 13.4, 39.8], [39.8, 18, 39.8], [39.8, 18, -39.8], "#8b8577"); // prettier-ignore
        // Wide stairs run up under the stands.
        for (const z of [-15, 15]) steps(kit, [31, 0, z], 0, [9, 6, 10], "#cfc8ba");
      });
    for (const x of [-22, 22])
      for (const z of [-22, 22]) {
        kit.box([42.6, 1.4, 42.6], [x - 6, 18, z], "#cfc6b4");
        kit.box([43.4, 0.6, 43.4], [x - 6, 19.4, z], edge);
        kit.turned([[21, 0], [4, 1.6], [2, 1.8], [2, 3], [1, 3.4], [0.2, 6.4]], [x - 6, 20, z], "#c4bcab", 4); // prettier-ignore
        kit.cone(0.5, 4, [x - 6, 24.6, z], edge, 6);
      }
    // The grandstand over the track, with blue seats under its own roof.
    kit.inside([43, 0, -6], 0, () => {
      for (let i = 0; i < 12; i++)
        kit.box([1.4, 2 + i * 0.85, 104], [13 - i * 1.4, 0, 0], i % 4 ? "#3f78c0" : "#c9d3dc");
      for (const z of [-26, 0, 26]) kit.box([17, 11.8, 1.4], [6, 0, z], "#d8d3c8");
      kit.box([20, 0.8, 92], [2, 17.4, 0], "#6b5f4c");
      kit.box([21, 0.7, 93], [2, 18.2, 0], edge);
      for (let i = -4; i <= 4; i++) kit.box([1.2, 16, 1.4], [-5.4, 2, i * 11], concrete);
      for (const z of [-30, 0, 30]) kit.cone(0.4, 6, [0, 18.9, z], edge, 6);
      kit.box([6, 2.6, 8], [13, 13.6, 34], "#4f7f5a");
    });
  });
}
