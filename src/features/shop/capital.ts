/** More of Phnom Penh: its memorials, stations, towers and malls. */
import { prang, stupa, vihara, type Landmark } from "./khmer";
import { GLASS, WINDOWS, type Kit } from "./kit";

function sihanouk(kit: Kit) {
  const stone = "#e3cfa4";
  kit.inside([-4.5, 0, -1.5], 4, () => {
    kit.box([18, 1, 18], [0, 0, 0], "#d9cfc0");
    kit.box([14, 1.7, 14], [0, 1, 0], "#c9b88f");
    for (const x of [-4, 4])
      for (const z of [-4, 4]) {
        kit.box([1.7, 9, 1.7], [x, 2.7, z], stone);
        kit.cone(0.9, 3, [x, 14, z], stone, 4);
      }
    kit.box([11, 0.8, 11], [0, 11.7, 0], stone);
    kit.box([9.6, 1.4, 9.6], [0, 12.5, 0], stone);
    kit.inside([0, 0, 0], 0, () => prang(kit, 3.6, 13.1, 13.9, stone, 4));
    // The king in bronze.
    kit.box([2.6, 1.2, 2.6], [0, 2.7, 0], "#8f7a55");
    kit.box([1.1, 3.4, 0.8], [0, 3.9, 0], "#6b4f2c");
    kit.ball([0.45, 0.55, 0.45], [0, 7.8, 0], "#6b4f2c");
  });
}

function station(kit: Kit) {
  const wall = "#f4f0e4";
  kit.inside([59, 0, -5], 8, () => {
    kit.box([20, 9, 58], [0, 0, 0], wall, WINDOWS);
    kit.box([21, 0.7, 59], [0, 9, 0], "#dcd6c6");
    // The tall front with its open grille and the clock, which looks east.
    kit.box([18, 15, 26], [2, 0, 0], wall);
    kit.box([19, 0.8, 27], [2, 15, 0], "#dcd6c6");
    kit.box([12, 2.4, 12], [3, 15.8, 0], wall);
    for (let i = -3; i <= 3; i++) {
      kit.box([0.5, 11, 2.2], [11, 2, i * 3.3], "#7d8f96");
      kit.box([1.1, 13, 0.7], [11.2, 1, i * 3.3 + 1.65], wall);
    }
    kit.ball([0.4, 1.5, 1.5], [9.2, 16.8, 0], "#3b4a52");
    kit.ball([0.5, 1.25, 1.25], [9.3, 16.8, 0], "#fffdf5");
    kit.box([7, 0.6, 24], [14, 4.4, 0], "#dcd6c6");
    for (let i = -3; i <= 3; i++) kit.box([0.5, 4.4, 0.5], [17, 0, i * 3.6], wall);
  });
}

function postOffice(kit: Kit) {
  const wall = "#f0cf7a";
  const trim = "#fff8e6";
  kit.inside([-4, 0, -11], 7.5, () => {
    kit.box([17, 11, 44], [0, 0, 0], wall, WINDOWS);
    kit.box([16, 11, 16], [-15, 0, 0], wall, WINDOWS);
    kit.box([18, 0.7, 45], [0, 5.4, 0], trim);
    kit.box([18.4, 0.8, 45.4], [0, 11, 0], trim);
    kit.inside([0, 11.8, 0], 90, () =>
      kit.slab(
        [
          [-22, 0],
          [-17, 4],
          [17, 4],
          [22, 0],
        ],
        16,
        "#a8553a",
      ),
    );
    // Bays stand out in the middle and at both ends.
    for (const [z, wide, high] of [
      [0, 11, 14],
      [-19, 7, 13],
      [19, 7, 13],
    ] as const) {
      kit.box([19.6, high, wide], [0, 0, z], wall, WINDOWS);
      kit.box([20.4, 0.7, wide + 0.8], [0, high, z], trim);
      kit.inside([0, high + 0.7, z], 90, () =>
        kit.slab(
          [
            [-wide / 2, 0],
            [0, wide * 0.32],
            [wide / 2, 0],
          ],
          19.6,
          trim,
        ),
      );
    }
    for (const z of [-4.4, -1.6, 1.6, 4.4]) kit.box([0.7, 11, 0.7], [10.2, 0, z], trim);
  });
}

function ounalom(kit: Kit) {
  kit.inside([24, 0, -8], 14, () => {
    kit.box([31, 5, 23], [0, 0, 0], "#efe3c2", WINDOWS);
    kit.box([32, 0.6, 24], [0, 5, 0], "#fff8e6");
    kit.box([28, 4.6, 20], [0, 5.6, 0], "#efe3c2", WINDOWS);
    kit.box([29, 0.6, 21], [0, 10.2, 0], "#fff8e6");
    kit.inside([0, 10.8, 0], 0, () => {
      vihara(kit, 28, 17, { wall: 4, tiers: 3 });
      prang(kit, 1.5, 11, 13, "#f0c04a", 4);
    });
  });
}

function friendship(kit: Kit) {
  const stone = "#cfc6b4";
  const gold = "#c99a35";
  kit.box([26, 0.8, 26], [0, 0, 0], "#d9cfc0");
  kit.box([20, 0.5, 20], [0, 0.8, 0], "#c7bda9");
  kit.box([13, 2, 9], [0, 0.8, 0], stone);
  // Two leaning pillars that meet in a Khmer crown.
  for (const side of [-1, 1])
    kit.slab(
      [
        [side * 5.5, 2.8],
        [side * 3.2, 2.8],
        [side * 0.4, 15],
        [side * 0.4, 18],
        [side * 2.4, 18],
      ],
      2.4,
      stone,
    );
  kit.cone(1.6, 5, [0, 18, 0], stone, 4);
  // Two soldiers behind a mother and her child.
  for (const [x, z, high] of [
    [-1.7, 1.5, 4],
    [1.7, 1.5, 4],
    [0, 2.8, 3.4],
  ] as const) {
    kit.turned(
      [
        [0.8, 0],
        [0.6, high * 0.5],
        [0.75, high * 0.8],
        [0.2, high * 0.86],
      ],
      [x, 2.8, z],
      gold,
      9,
    );
    kit.ball([0.4, 0.5, 0.4], [x, 2.8 + high, z], gold, 8);
  }
}

function nagaWorld(kit: Kit) {
  const cream = "#ecdcb8";
  kit.inside([20, 0, 17], 1, () => {
    kit.box([146, 18, 128], [0, 0, 0], cream, WINDOWS);
    kit.box([148, 1, 130], [0, 18, 0], "#c9a45a");
    kit.box([145, 0.3, 127], [0, 19, 0], "#d9d3c4");
    kit.box([112, 29, 30], [0, 19, 34], cream, WINDOWS);
    kit.box([30, 29, 98], [-52, 19, 0], cream, WINDOWS);
    kit.box([30, 22, 60], [52, 19, -20], cream, WINDOWS);
    kit.box([114, 1, 32], [0, 48, 34], "#c9a45a");
    kit.box([111, 0.3, 29], [0, 49, 34], "#d9d3c4");
    kit.box([32, 1, 100], [-52, 48, 0], "#c9a45a");
    kit.box([29, 0.3, 97], [-52, 49, 0], "#d9d3c4");
    // The gold crown over the corner.
    kit.turned(
      [
        [12, 0],
        [12, 5],
        [8, 8],
        [3, 10],
        [0.2, 18],
      ],
      [-52, 49, 34],
      "#d9ab48",
      8,
    );
  });
}

function naga2(kit: Kit) {
  const gold = "#b58c48";
  kit.box([33, 34, 111], [-46, 0, 41], "#d8c49a", GLASS);
  kit.box([44, 34, 64], [-8, 0, -8], "#d8c49a", GLASS);
  kit.box([36, 59, 22], [17, 0, 37], gold, GLASS);
  // The tower's east side is round.
  kit.turned(
    [
      [22, 0],
      [22, 92],
      [0, 92],
    ],
    [12, 0, -8],
    gold,
    28,
    GLASS,
  );
  kit.box([30, 92, 44], [-4, 0, -8], gold, GLASS);
  kit.box([32, 1.2, 46], [-4, 92, -8], "#f0dcae");
  kit.turned(
    [
      [17, 0],
      [17, 4],
      [0, 4],
    ],
    [8, 92, -8],
    "#f0dcae",
    24,
  );
}

function arc(kit: Kit) {
  const stone = "#e9dfc8";
  kit.inside([0, 0, 0], 38, () => {
    kit.box([54, 1, 32], [0, 0, 0], "#d2c8b2");
    kit.arch([44, 38, 22], [0, 1, 0], [14.6, 29], stone);
    for (const [y, grow, high] of [
      [21, 1.2, 1],
      [31, 1.6, 1.2],
      [39, 2.4, 1.4],
    ] as const)
      for (const side of [-1, 1]) {
        const at = y > 30 ? 0 : side * 14.7;
        kit.box([y > 30 ? 44 + grow : 14.8 + grow, high, 22 + grow], [at, y, 0], "#f6eedb");
      }
    kit.box([41, 4, 19], [0, 40.4, 0], stone);
    // The carved groups on the four feet.
    for (const x of [-14.7, 14.7])
      for (const z of [-11.4, 11.4]) {
        kit.box([8, 1.6, 2], [x, 1, z], "#d2c8b2");
        kit.box([5.6, 9, 1.4], [x, 2.6, z], "#d8ccb0");
        kit.box([8, 4, 0.6], [x, 23.5, z * 0.99], "#d8ccb0");
      }
  });
}

function sorya(kit: Kit) {
  kit.inside([-1, 0, -4], 9, () => {
    kit.box([57, 31, 66], [0, 0, 0], "#e8d9b9", WINDOWS);
    kit.box([58, 1, 67], [0, 31, 0], "#c98f4e");
    kit.box([20, 25, 0.8], [-12, 4, -33.2], "#7fb0c4", GLASS);
  });
  // The round corner with the glass dome.
  kit.turned(
    [
      [16, 0],
      [16, 33],
    ],
    [13, 0, -44],
    "#7fb0c4",
    28,
    GLASS,
  );
  kit.turned(
    [
      [16.8, 0],
      [16.8, 1.2],
      [15, 1.2],
      [13.6, 6],
      [9.6, 10.5],
      [4, 13],
      [0.4, 13.6],
      [0.1, 20],
    ],
    [13, 33, -44],
    "#9cc6d6",
    24,
  );
}

function theBridge(kit: Kit) {
  kit.inside([26, 0, 16], -11.4, () => {
    kit.box([226, 24, 38], [0, 0, 0], "#d9dcdc", WINDOWS);
    kit.box([110, 7, 36], [0, 24, 0], "#8aa7b5", GLASS);
    for (const side of [-1, 1]) {
      const x = side * 48;
      kit.box([38, 123, 32], [x, 31, 0], "#dfe3e4", WINDOWS);
      kit.box([14, 126, 33.4], [x, 31, 0], "#5f8397", GLASS);
      kit.box([39, 1.4, 33], [x, 154, 0], "#aab4b8");
      kit.box([16, 6, 14], [x, 155, 0], "#c7cdd0");
    }
  });
}

function peacePalace(kit: Kit) {
  const wall = "#f5f3ec";
  kit.inside([0, 0, 6], 8.6, () => {
    kit.box([132, 1.6, 52], [0, 0, 0], "#d9d3c4");
    kit.box([116, 20, 34], [0, 1.6, 0], "#a9c0c9", GLASS);
    for (let i = 0; i <= 18; i++)
      for (const z of [-19.5, 19.5]) kit.box([1.5, 20, 1.5], [(i - 9) * 6.9, 1.6, z], wall);
    kit.box([134, 2, 46], [0, 21.6, 0], wall);
    kit.box([92, 6, 30], [0, 23.6, 0], "#a9c0c9", GLASS);
    kit.box([100, 1.6, 38], [0, 29.6, 0], wall);
    kit.box([34, 5, 22], [0, 31.2, 0], wall, WINDOWS);
    kit.box([40, 1.4, 28], [0, 36.2, 0], "#d9ab48");
    kit.inside([0, 37.6, 0], 0, () => prang(kit, 2.6, 9, 0, "#d9ab48", 4));
  });
}

function shakyamuni(kit: Kit) {
  kit.box([20, 1.2, 20], [0, 0, 0], "#d9cfc0");
  kit.box([14, 3, 14], [0, 1.2, 0], "#c4beb0");
  for (const x of [-7, 7])
    for (const z of [-7, 7]) kit.inside([x, 1.2, z], 0, () => stupa(kit, 1.4, 7, 0, "#c4beb0"));
  stupa(kit, 6, 22, 4.2, "#d3cec2");
}

function winWin(kit: Kit) {
  const marble = "#e6e1d6";
  kit.inside([0, 0, 0], -25.7, () => {
    // Four steps of the base, 17 metres in all, and the carved wall round it.
    for (const [wide, y, high] of [
      [117, 0, 4],
      [83, 4, 5],
      [67, 9, 4],
      [54, 13, 4],
    ] as const) {
      kit.box([wide, high, wide], [0, y, 0], marble);
      kit.box([wide + 1.4, 0.8, wide + 1.4], [0, y + high - 1, 0], "#c9a45a");
      kit.box([wide + 1.6, 0.3, wide + 1.6], [0, y + high - 0.2, 0], "#f1eee6");
    }
    for (const turn of [0, 90, 180, 270])
      kit.inside([0, 0, 0], turn, () => {
        kit.box([1, 2.4, 100], [58.8, 0.4, 0], "#b7ab93");
        for (let i = 0; i < 14; i++)
          kit.box([3.4, 1.22, 14], [57 - i * 2.4, i * 1.21, 0], "#d2cbbb");
        kit.inside([39, 4, 39], 0, () => prang(kit, 2.6, 13, 0, "#d9ab48", 4));
      });
    // The three-sided pillar.
    const side = (r: number, i: number): [number, number] => [
      Math.cos((i * Math.PI * 2) / 3) * r,
      Math.sin((i * Math.PI * 2) / 3) * r,
    ];
    kit.turned(
      [
        [16, 0],
        [16, 3],
        [12, 4],
      ],
      [0, 17, 0],
      marble,
      24,
    );
    for (let i = 0; i < 3; i++) {
      const [a, b, c, d] = [side(9, i), side(9, i + 1), side(5, i + 1), side(5, i)];
      kit.quad([a[0], 21, a[1]], [b[0], 21, b[1]], [c[0], 50, c[1]], [d[0], 50, d[1]], "#f1eee6");
      kit.triangle(
        [
          [d[0], 50, d[1]],
          [c[0], 50, c[1]],
          [0, 54, 0],
        ],
        "#d9ab48",
      );
    }
  });
}

export const CAPITAL: Landmark[] = [
  {
    name: "Norodom Sihanouk Memorial",
    lon: 104.93004,
    lat: 11.55649,
    clear: [[-4.5, 1.5, 6]],
    floodlit: true,
    build: sihanouk,
  },
  {
    name: "Phnom Penh Railway Station",
    lon: 104.9163,
    lat: 11.5725,
    clear: [[66, 3, 16]],
    floodlit: true,
    build: station,
  },
  {
    name: "Central Post Office",
    lon: 104.925646,
    lat: 11.575209,
    clear: [[-13, 9, 15]],
    floodlit: true,
    build: postOffice,
  },
  {
    name: "Wat Ounalom",
    lon: 104.929637,
    lat: 11.567946,
    clear: [[24, 8, 10]],
    floodlit: true,
    build: ounalom,
  },
  {
    name: "Cambodia-Vietnam Friendship Monument",
    lon: 104.93277,
    lat: 11.558702,
    clear: [[0, 0, 6]],
    floodlit: true,
    build: friendship,
  },
  {
    name: "NagaWorld",
    lon: 104.9369,
    lat: 11.555801,
    clear: [[2, -30, 40]],
    floodlit: true,
    build: nagaWorld,
  },
  {
    name: "NagaWorld 2",
    lon: 104.934669,
    lat: 11.555916,
    clear: [
      [-6, -20, 22],
      [18, -37, 12],
    ],
    build: naga2,
  },
  {
    name: "Arc de Triomphe, Koh Pich",
    lon: 104.940333,
    lat: 11.544753,
    clear: [[0, 2, 20]],
    floodlit: true,
    build: arc,
  },
  { name: "Sorya Mall", lon: 104.920898, lat: 11.567515, clear: [[6, 38, 24]], build: sorya },
  { name: "The Bridge", lon: 104.936144, lat: 11.552101, clear: [[26, -16, 24]], build: theBridge },
  {
    name: "Peace Palace",
    lon: 104.914911,
    lat: 11.570432,
    clear: [[0, 3, 25]],
    floodlit: true,
    build: peacePalace,
  },
  {
    name: "Preah Shakyamuni Stupa",
    lon: 104.917599,
    lat: 11.57266,
    clear: [[0, 0, 6]],
    floodlit: true,
    build: shakyamuni,
  },
  {
    name: "Win-Win Memorial",
    lon: 104.885257,
    lat: 11.678646,
    clear: [[0, 0, 50]],
    floodlit: true,
    build: winWin,
  },
];
