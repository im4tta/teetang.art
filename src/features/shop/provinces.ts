/** Places outside the capital that everyone there gives directions by. */
import { prang, type Landmark } from "./khmer";
import { WINDOWS, type Kit, type Three } from "./kit";

function bayon(kit: Kit) {
  const stone = "#9d9682";
  const pale = "#b3ac98";
  /** A tower that looks four ways and smiles. */
  const faces = (x: number, z: number, y: number, half: number, high: number) =>
    kit.inside([x, y, z], 0, () => {
      kit.box([half * 2, high * 0.62, half * 2], [0, 0, 0], stone);
      for (const turn of [0, 90, 180, 270])
        kit.inside([0, 0, 0], turn, () => {
          kit.ball([half * 0.45, high * 0.24, half * 0.72], [half * 0.9, high * 0.33, 0], pale, 9);
          kit.ball([half * 0.2, high * 0.05, half * 0.16], [half * 1.32, high * 0.32, 0], pale, 6);
          kit.box([half * 0.2, high * 0.03, half * 0.7], [half * 1.24, high * 0.2, 0], "#6f6a5c");
          for (const side of [-1, 1])
            kit.box(
              [half * 0.14, high * 0.02, half * 0.32],
              [half * 1.24, high * 0.39, side * half * 0.32],
              "#6f6a5c",
            );
        });
      prang(kit, half * 0.95, high * 0.42, high * 0.6, stone, 3);
    });
  const gallery = (wide: number, deep: number, y: number, high: number) => {
    for (const side of [-1, 1]) {
      kit.box([wide, high, 5], [0, y, (side * deep) / 2], stone, WINDOWS);
      kit.box([5, high, deep], [(side * wide) / 2, y, 0], stone, WINDOWS);
    }
  };
  kit.inside([-49, 0, -3], 0, () => {
    kit.box([124, 2, 116], [0, 0, 0], "#a8a18d");
    gallery(116, 106, 2, 4);
  });
  kit.box([53, 2.2, 18], [68, 0, -7], "#a8a18d");
  kit.inside([-50, 0, -2], 0, () => {
    kit.box([74, 7, 68], [0, 0, 0], "#a8a18d");
    gallery(70, 62, 7, 4);
    for (const x of [-35, 0, 35]) for (const z of [-31, 0, 31]) if (x || z) faces(x, z, 7, 3.4, 14);
  });
  kit.inside([-55, 0, -1], 0, () => {
    kit.box([50, 13, 48], [0, 0, 0], stone);
    for (let i = 0; i < 12; i++) {
      const turn = (i / 12) * Math.PI * 2;
      const out = i % 2 ? 21 : 17;
      faces(Math.cos(turn) * out, Math.sin(turn) * out, 13, 2.9, i % 2 ? 12 : 16);
    }
    kit.turned(
      [
        [12, 0],
        [12, 6],
        [9, 7],
        [8, 14],
        [6, 15],
      ],
      [0, 13, 0],
      stone,
      16,
    );
    faces(0, 0, 25, 4.6, 18);
  });
}

function goldenLions(kit: Kit) {
  const gold = "#e0a92e";
  const mane = "#c78a1c";
  kit.turned(
    [
      [16, 0],
      [16, 0.8],
      [0, 0.8],
    ],
    [0, 0, 0],
    "#7fae66",
    28,
  );
  // A lion and a lioness, side by side.
  for (const [z, male] of [
    [-3.6, true],
    [3.6, false],
  ] as const)
    kit.inside([0, 0.8, z], 0, () => {
      kit.box([11, 2.4, 4.6], [0, 0, 0], "#d8cfbd");
      kit.box([11.6, 0.4, 5.2], [0, 2.4, 0], "#b3392f");
      kit.ball([3.4, 1.5, 1.35], [-0.4, 6.3, 0], gold);
      kit.ball([1.7, 1.9, 1.5], [2.2, 6.6, 0], gold);
      for (const x of [-2.9, 2.6])
        for (const side of [-0.85, 0.85]) {
          kit.bar([x, 6, side], [x + 0.3, 3, side], 0.62, gold, 0.42);
          kit.ball([0.75, 0.36, 0.5], [x + 0.6, 3.1, side], gold, 8);
        }
      if (male) {
        kit.ball([1.5, 2.2, 2], [3.1, 8.6, 0], mane);
        kit.ball([1.3, 1.9, 1.5], [2.8, 7.2, 0], mane);
      }
      kit.ball([1.35, 1.3, 1.2], [4, 8.8, 0], gold);
      kit.ball([0.8, 0.6, 0.7], [5.1, 8.4, 0], gold, 8);
      kit.ball([0.22, 0.2, 0.3], [5.8, 8.7, 0], "#3a2a16", 6);
      for (const side of [-1, 1]) {
        kit.ball([0.3, 0.45, 0.4], [3.6, 10, side * 0.95], gold, 6);
        kit.ball([0.16, 0.18, 0.16], [5, 9.2, side * 0.6], "#3a2a16", 6);
      }
      kit.bar([-3.6, 6.8, 0], [-5.2, 5, 0], 0.22, gold);
      kit.ball([0.5, 0.6, 0.45], [-5.4, 4.6, 0], mane, 7);
    });
}

function durian(kit: Kit) {
  kit.turned(
    [
      [9, 0],
      [9, 1],
      [6, 1],
      [6, 2],
      [3.4, 2.4],
      [3, 4.4],
      [0, 4.4],
    ],
    [0, 0, 0],
    "#ddd5c4",
    24,
  );
  /** A fruit with its thorns, each standing straight out of the skin. */
  const fruit = ([x, y, z]: Three, r: number, high: number, rows: number) => {
    kit.ball([r, high, r], [x, y, z], "#8f9a3a", 16);
    for (let row = 1; row < rows; row++) {
      const up = -Math.PI / 2 + (Math.PI * row) / rows;
      const round = Math.max(4, Math.round(rows * 1.9 * Math.cos(up)));
      for (let i = 0; i < round; i++) {
        const turn = ((i + (row % 2) / 2) / round) * Math.PI * 2;
        const at = (grow: number): Three => [
          x + Math.cos(up) * Math.cos(turn) * r * grow,
          y + Math.sin(up) * high * grow,
          z + Math.cos(up) * Math.sin(turn) * r * grow,
        ];
        kit.bar(at(0.95), at(1.16), r * 0.13, "#a9b04a", 0.01);
      }
    }
    kit.bar([x, y + high, z], [x + 0.3, y + high * 1.4, z], r * 0.12, "#6b5138");
  };
  fruit([0, 8.4, 0], 3.4, 4.2, 12);
  // Other fruit of Kampot round its foot.
  for (let i = 0; i < 9; i++) {
    const turn = (i / 9) * Math.PI * 2;
    const colour = ["#d9632f", "#e3b23a", "#7d2f55"][i % 3]!;
    kit.ball([0.9, 0.9, 0.9], [Math.cos(turn) * 4.9, 2.8, Math.sin(turn) * 4.9], colour, 9);
  }
}

function crab(kit: Kit) {
  const [blue, claw, pale] = ["#3f74b8", "#2f5c9c", "#dfe8f0"];
  kit.box([13, 1, 10], [0, 0.6, 0], "#9a7a52");
  for (const x of [-5.5, 0, 5.5])
    for (const z of [-4, 4]) kit.box([0.5, 1.6, 0.5], [x, -0.6, z], "#7a5f3e");
  kit.ball([4, 1.3, 2.7], [0, 3.6, 0], blue, 18);
  kit.ball([3.7, 0.9, 2.4], [0, 3.1, 0], pale, 14);
  for (const side of [-1, 1]) {
    // The long spine each side of a blue swimming crab, its eyes, legs and claws.
    kit.bar([side * 3.6, 3.7, 0], [side * 5.8, 3.9, -0.2], 0.5, blue, 0.02);
    kit.bar([side * 0.7, 4, -2.3], [side * 0.8, 5, -2.8], 0.14, blue);
    kit.ball([0.26, 0.3, 0.26], [side * 0.8, 5.1, -2.8], "#1c1c22", 7);
    for (let i = 0; i < 4; i++) {
      const z = -0.6 + i * 0.8;
      const knee: Three = [side * (5 - i * 0.2), 4.6, z + i * 0.5];
      kit.bar([side * 3, 3.2, z], knee, 0.26, claw);
      kit.bar(knee, [side * (6.2 - i * 0.5), 1.7, z + i * 0.9], 0.24, claw, 0.05);
    }
    const [elbow, wrist]: [Three, Three] = [
      [side * 4.8, 4.9, -2.8],
      [side * 3.9, 7.2, -4.2],
    ];
    kit.bar([side * 2.7, 3.5, -1.6], elbow, 0.42, blue);
    kit.bar(elbow, wrist, 0.5, blue, 0.6);
    kit.ball([0.75, 1, 0.6], wrist, blue, 10);
    kit.bar(wrist, [side * 3.3, 9.6, -4.6], 0.5, claw, 0.06);
    kit.bar(wrist, [side * 4.6, 9.2, -4.6], 0.36, pale, 0.05);
  }
}

function taDambong(kit: Kit) {
  const skin = "#5d4a38";
  const [gold, cloth] = ["#e0b040", "#b3392f"];
  kit.turned(
    [
      [15, 0],
      [15, 0.8],
      [0, 0.8],
    ],
    [0, 0, 0],
    "#7fae66",
    28,
  );
  kit.box([8, 2.6, 8], [0, 0.8, 0], "#e9dfc8");
  kit.box([8.8, 0.5, 8.8], [0, 3.4, 0], gold);
  // He kneels, and holds the stick that Battambang is named after across his hands.
  for (const side of [-1, 1]) {
    kit.bar([side * 0.9, 5.4, -0.8], [side * 1.7, 4.8, 1.9], 0.85, cloth);
    kit.bar([side * 1.7, 4.5, 1.9], [side * 1.5, 4.3, -1.6], 0.6, skin, 0.4);
    kit.bar([side * 1.75, 9, 0], [side * 2.3, 7.3, 0.7], 0.5, skin);
    kit.bar([side * 2.3, 7.3, 0.7], [side * 1.7, 7.1, 2.4], 0.42, skin);
    kit.ball([0.45, 0.32, 0.45], [side * 1.7, 7.1, 2.6], skin, 8);
    kit.ball([0.55, 0.3, 0.55], [side * 2.05, 8.3, 0.3], gold, 8);
  }
  kit.ball([1.5, 1, 1.2], [0, 5.6, -0.4], cloth);
  kit.ball([1.55, 2.2, 1.1], [0, 7.6, -0.2], skin);
  kit.box([2.6, 0.5, 2], [0, 6.1, -0.3], gold);
  kit.ball([0.95, 1.15, 1], [0, 10.5, 0], skin);
  kit.ball([0.16, 0.22, 0.2], [0, 10.45, 0.98], skin, 6);
  kit.turned(
    [
      [1.05, 0],
      [0.95, 0.5],
      [0.4, 0.9],
      [0.05, 1.8],
    ],
    [0, 11.2, 0],
    gold,
    10,
  );
  kit.bar([-4.6, 7.5, 2.6], [4.6, 7.5, 2.6], 0.24, "#8a5a2b", 0.32);
}

export const PROVINCES: Landmark[] = [
  {
    name: "Bayon",
    lon: 103.859366,
    lat: 13.4412,
    clear: [
      [-50, 2, 62],
      [74, 6, 25],
    ],
    build: bayon,
  },
  {
    name: "Golden Lions",
    lon: 103.523644,
    lat: 10.610637,
    clear: [],
    floodlit: true,
    build: goldenLions,
  },
  {
    name: "Kampot Durian",
    lon: 104.181515,
    lat: 10.610601,
    clear: [],
    floodlit: true,
    build: durian,
  },
  { name: "Kep Crab", lon: 104.29935, lat: 10.476429, clear: [], floodlit: true, build: crab },
  {
    name: "Lok Ta Dambong",
    lon: 103.208501,
    lat: 13.090639,
    clear: [],
    floodlit: true,
    build: taDambong,
  },
];
