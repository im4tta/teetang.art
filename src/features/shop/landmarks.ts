/**
 * Well-known places as 3D models of our own. Where they stand, their outlines and
 * the way they face are from OpenStreetMap; heights are the published ones where there are any.
 */
import { GLASS, khmerRoof, WINDOWS, type Kit } from "./kit";

interface Landmark {
  name: string;
  lon: number;
  lat: number;
  /** Circles, in metres east and north, whose houses on the map the model replaces. */
  clear: [east: number, north: number, radius: number][];
  /** Lit up at night. */
  floodlit?: boolean;
  build: (kit: Kit) => void;
}

/** A Khmer tower: square storeys that draw in towards a lotus bud. */
function prang(kit: Kit, half: number, high: number, y: number, colour: string, storeys = 6) {
  const each = (high * 0.8) / storeys;
  for (let i = 0; i < storeys; i++) {
    const r = half * Math.sqrt(1 - (i / storeys) ** 1.6 * 0.9);
    const at = y + i * each;
    kit.box([r * 2, each * 0.78, r * 1.4], [0, at, 0], colour);
    kit.box([r * 1.4, each * 0.78, r * 2], [0, at, 0], colour);
    kit.box([r * 2.16, each * 0.22, r * 2.16], [0, at + each * 0.78, 0], colour);
    for (const x of [-1, 1])
      for (const z of [-1, 1]) kit.cone(r * 0.13, each * 0.7, [x * r, at + each, z * r], colour, 4);
  }
  const top = y + high * 0.8;
  const bud = half * 0.34;
  kit.turned(
    [
      [bud, 0],
      [bud * 1.15, high * 0.04],
      [bud * 0.6, high * 0.1],
      [0.05, high * 0.2],
    ],
    [0, top, 0],
    colour,
    10,
  );
}

/** A bell-shaped stupa with its rings and spire. */
function stupa(kit: Kit, r: number, high: number, y: number, colour: string) {
  kit.turned(
    [
      [r, 0],
      [r, high * 0.08],
      [r * 0.86, high * 0.08],
      [r * 0.86, high * 0.16],
      [r * 0.7, high * 0.18],
      [r * 0.62, high * 0.3],
      [r * 0.42, high * 0.42],
      [r * 0.24, high * 0.48],
      [r * 0.26, high * 0.53],
      [r * 0.12, high * 0.72],
      [0.04, high],
    ],
    [0, y, 0],
    colour,
    24,
  );
}

/** A hall with columns round it under a tiered roof. */
export function vihara(
  kit: Kit,
  long: number,
  wide: number,
  { wall = 6, tiers = 3, main = "#d98a2b", edge = "#2f7a4d" } = {},
) {
  kit.box([long, 1, wide], [0, 0, 0], "#e4dccb");
  kit.box([long * 0.8, wall, wide * 0.62], [0, 1, 0], "#f3e6c4", WINDOWS);
  const posts = Math.max(3, Math.round(long / 5));
  for (let i = 0; i <= posts; i++)
    for (const side of [-1, 1])
      kit.box(
        [0.7, wall, 0.7],
        [(i / posts - 0.5) * long * 0.92, 1, side * wide * 0.44],
        "#fbf5e6",
      );
  return khmerRoof(kit, long, wide, wall + 1, { tiers, main, edge });
}

function independence(kit: Kit) {
  const stone = "#c07a5f";
  const light = "#d39a7e";
  kit.inside([0, 0, -1], 10, () => {
    kit.box([25, 0.6, 25], [0, 0, 0], "#d9cfc0");
    kit.box([20, 1, 20], [0, 0.6, 0], "#c7b7a4");
    // Four legs, so that one looks through beneath it.
    for (const x of [-4.9, 4.9])
      for (const z of [-4.9, 4.9]) kit.box([4.4, 9, 4.4], [x, 1.6, z], stone);
    kit.box([15.4, 1.2, 15.4], [0, 10.6, 0], light);
    // Five storeys that close like a lotus, each with nagas at its edge.
    let y = 11.8;
    [6.4, 5.5, 4.5, 3.5, 2.5].forEach((half, i) => {
      const high = 4.2 - i * 0.35;
      kit.box([half * 2, high, half * 1.3], [0, y, 0], stone);
      kit.box([half * 1.3, high, half * 2], [0, y, 0], stone);
      y += high;
      kit.box([half * 2.25, 0.5, half * 2.25], [0, y, 0], light);
      for (const side of [-1, 1])
        for (const along of [-1, -0.33, 0.33, 1]) {
          kit.cone(0.32, 1.7, [side * half * 1.08, y + 0.5, along * half], light, 4);
          kit.cone(0.32, 1.7, [along * half, y + 0.5, side * half * 1.08], light, 4);
        }
      y += 0.5;
    });
    const top = 37 - y;
    kit.turned(
      [
        [1.7, 0],
        [2, top * 0.2],
        [1.2, top * 0.5],
        [0.4, top * 0.7],
        [0.04, top],
      ],
      [0, y, 0],
      stone,
      10,
    );
  });
}

function watPhnom(kit: Kit) {
  // The hill the city is named after.
  const hill: [number, number][] = [
    [50, 0],
    [44, 4],
    [34, 12],
    [26, 17],
    [22, 18],
    [0, 18],
  ];
  kit.turned(hill, [9, 0, -4], "#6f9d58", 28);
  for (let i = 0; i < 46; i++) {
    const turn = i * 2.4;
    const part = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
    const out = 27 + part * 20;
    // The stairs on the east side stay free.
    if (Math.cos(turn) > 0.88) continue;
    const y = 16 - ((out - 27) / 20) * 14;
    const [x, z] = [9 + Math.cos(turn) * out, -4 - Math.sin(turn) * out];
    kit.box([0.6, 4, 0.6], [x, y, z], "#6b5138");
    kit.turned(
      [
        [0.1, 0],
        [2.8, 1.4],
        [3, 3.2],
        [1.6, 5.4],
        [0, 6],
      ],
      [x, y + 3, z],
      part < 0.5 ? "#4f7f45" : "#5f9150",
      7,
    );
  }
  kit.inside([15, 18, -4], -5, () => {
    vihara(kit, 26, 14);
    kit.inside([-20, 0, 0], 0, () => stupa(kit, 8, 28, 0, "#ece9e0"));
    // The stairs up from the east.
    for (let i = 0; i < 12; i++)
      kit.box([2.8, 1.5, 8], [16 + i * 2.5, -1.4 - i * 1.5, 0], i % 2 ? "#d8cfbd" : "#e6dece");
  });
}

function centralMarket(kit: Kit) {
  const wall = "#f0d48a";
  const trim = "#fff3cf";
  kit.inside([-7, 0, 0], 0, () => {
    // Steps of the dome, each with a row of openings under it.
    const steps: [number, number, number][] = [
      [23, 0, 9],
      [19.5, 9, 4],
      [16.5, 13, 3.6],
      [13, 16.6, 3.2],
      [9, 19.8, 2.6],
    ];
    for (const [r, y, high] of steps) {
      kit.turned(
        [
          [r, 0],
          [r, high],
        ],
        [0, y, 0],
        wall,
        24,
        WINDOWS,
      );
      kit.turned(
        [
          [r + 0.8, 0],
          [r + 0.8, 0.7],
          [0, 0.9],
        ],
        [0, y + high - 0.7, 0],
        trim,
        24,
      );
    }
    kit.turned(
      [
        [6, 0],
        [4.6, 1.8],
        [1.4, 2.8],
        [0.3, 3.2],
        [0.05, 6],
      ],
      [0, 22.4, 0],
      trim,
      20,
    );
    for (const turn of [57, 147, 237, 327]) {
      kit.inside([0, 0, 0], turn, () => {
        kit.box([46, 6, 24], [41, 0, 0], wall, WINDOWS);
        kit.box([46.6, 0.6, 25], [41, 6, 0], trim);
        kit.box([45, 3.2, 15], [40, 6.6, 0], wall, WINDOWS);
        kit.box([45.6, 0.5, 15.8], [40, 9.8, 0], trim);
        kit.box([44, 2.2, 7], [39, 10.3, 0], wall, WINDOWS);
        kit.box([44.6, 0.5, 7.8], [39, 12.5, 0], trim);
        // The gate at the end.
        kit.box([4, 11.5, 13], [63, 0, 0], wall);
        kit.box([0.4, 7, 6], [65, 0, 0], "#6b5a34");
        kit.box([4.6, 0.7, 14], [63, 11.5, 0], trim);
      });
    }
  });
}

function vattanac(kit: Kit) {
  kit.inside([-13, 0, -10], 8.6, () => {
    kit.box([152, 20, 60], [0, 0, 0], "#7fa3b5", GLASS);
    kit.box([150, 1, 58], [0, 20, 0], "#d6dde0");
    kit.box([40, 62, 40], [-38, 21, 0], "#86aabd", GLASS);
    kit.inside([50, 0, 2], 0, () => {
      // The dragon's back: the west side swells, then bows over to the east.
      const west = Array.from({ length: 19 }, (_, i): [number, number] => {
        const t = i / 18;
        return [-22 - Math.sin(t * Math.PI * 0.8) * 5 + t ** 4 * 26, 20 + t * 167];
      });
      kit.slab(
        [[20, 20], [20, 128], [25, 134], [25, 158], [19, 166], ...west.reverse()],
        40,
        "#4d86a8",
        GLASS,
      );
      kit.box([1, 150, 41], [20.2, 20, 0], "#cfe0e8");
      for (const z of [-20.4, 20.4]) kit.box([1.2, 118, 1.2], [0, 20, z], "#dcebf2");
    });
  });
}

function canadia(kit: Kit) {
  kit.inside([-9, 0, 5], 9.5, () => {
    kit.box([75, 16, 62], [0, 0, 0], "#c9cfc9", WINDOWS);
    kit.box([36, 92, 36], [0, 16, 0], "#5f8f86", GLASS);
    for (const x of [-18, 18])
      for (const z of [-18, 18]) kit.box([4, 94, 4], [x, 16, z], "#e9ece6");
    kit.box([28, 7, 28], [0, 108, 0], "#5f8f86", GLASS);
    kit.box([30, 1, 30], [0, 115, 0], "#e9ece6");
    kit.cone(1, 12, [0, 116, 0], "#e9ece6");
  });
}

function throneHall(kit: Kit) {
  const gold = "#f0c04a";
  kit.inside([-1, 0, 2], 32.4, () => {
    kit.box([84, 2.4, 34], [0, 0, 0], "#e8dfcd");
    kit.inside([0, 2.4, 0], 0, () => {
      vihara(kit, 62, 22, { wall: 8, tiers: 4, main: "#e2a53a", edge: "#3f7f4f" });
      kit.inside([0, 0, 0], 90, () => {
        vihara(kit, 34, 18, { wall: 8, tiers: 3, main: "#e2a53a", edge: "#3f7f4f" });
      });
      prang(kit, 4, 20, 20, gold, 5);
      // The white faces of Brahma, and the spire over them.
      kit.box([3.4, 3.6, 3.4], [0, 36.5, 0], "#f8f4ea");
      kit.cone(1.5, 16.5, [0, 40.1, 0], gold);
      for (const x of [-20, 20]) kit.inside([x, 0, 0], 0, () => prang(kit, 2, 13, 19, gold, 4));
    });
  });
}

function silverPagoda(kit: Kit) {
  kit.inside([0, 0, 0], 32, () => {
    kit.box([50, 2, 32], [0, 0, 0], "#ece6da");
    kit.inside([0, 2, 0], 0, () =>
      vihara(kit, 44, 25, { wall: 9, tiers: 4, main: "#e2a53a", edge: "#3f7f4f" }),
    );
  });
}

function museum(kit: Kit) {
  const roof = { main: "#b4532f", edge: "#8c3a22", tip: "#a8452b" };
  const hall = (long: number, wide: number, wall: number, tiers: number) => {
    kit.box([long * 0.96, wall, wide * 0.8], [0, 0, 0], "#b9553a", WINDOWS);
    khmerRoof(kit, long, wide, wall, { tiers, ...roof });
  };
  // Three halls round the garden, and the long front that faces the river.
  kit.inside([-36, 0, 11], 23.3, () => {
    kit.box([34, 0.3, 28], [0, 0, 0], "#7fae66");
    kit.inside([0, 0, -22], 0, () => hall(56, 13, 6, 2));
    kit.inside([0, 0, 22], 0, () => hall(56, 13, 6, 2));
    kit.inside([-22, 0, 0], 90, () => hall(56, 13, 6, 2));
  });
  kit.inside([-2, 0, -8], 113.3, () => {
    hall(84, 17, 7, 3);
    kit.inside([0, 0, 0], 90, () => hall(30, 17, 9, 3));
    prang(kit, 2.4, 14, 20, "#a8452b", 5);
  });
}

function stadium(kit: Kit) {
  const [cx, cz] = [-10, 5];
  const rows = 9;
  const spots = 40;
  const point = (row: number, i: number): [number, number] => {
    // All round but for the west, where the hall is.
    const turn = ((-140 + (280 * i) / spots) * Math.PI) / 180;
    const out = row / rows;
    return [cx + Math.cos(turn) * (64 + out * 31), cz - Math.sin(turn) * (102 + out * 33)];
  };
  for (let i = 0; i < spots; i++) {
    for (let row = 0; row < rows; row++) {
      const y = 1 + row * 1.5;
      const ring = [point(row, i), point(row, i + 1), point(row + 1, i + 1), point(row + 1, i)];
      const [a, b, c, d] = ring.map(([x, z]): [number, number, number] => [x, y, z]);
      kit.quad(a!, b!, c!, d!, row % 2 ? "#d8d3c6" : "#c9c2b2");
      kit.quad([a![0], y - 1.5, a![2]], [b![0], y - 1.5, b![2]], b!, a!, "#b3ab9a");
      if (row === rows - 1) kit.quad([d![0], 0, d![2]], [c![0], 0, c![2]], c!, d!, "#c4bba8");
    }
  }
  const pitch = Array.from({ length: 28 }, (_, i): [number, number, number] => {
    const turn = (i / 28) * Math.PI * 2;
    return [cx + Math.cos(turn) * 58, 0.2, cz + Math.sin(turn) * 96];
  });
  pitch.forEach((p, i) => kit.triangle([[cx, 0.2, cz], p, pitch[(i + 1) % 28]!], "#b5603f"));
  kit.box([68, 0.2, 105], [cx, 0.2, cz], "#6faa55");
  for (const [x, z] of [
    [84, 92],
    [84, -82],
    [-52, 128],
    [-52, -118],
  ] as const) {
    kit.box([1.4, 44, 1.4], [x, 0, z], "#aeb4ba");
    kit.box([7, 5, 1], [x, 44, z], "#f5f3e2");
  }
  // The indoor hall: four roofs that spread from four columns, with light between them.
  kit.inside([-125, 0, 11], 1, () => {
    kit.box([98, 3, 98], [0, 0, 0], "#cfc7b6");
    kit.box([72, 11, 72], [0, 3, 0], "#a9a18f", WINDOWS);
    for (const x of [-19, 19])
      for (const z of [-19, 19])
        kit.turned(
          [
            [2.5, 0],
            [18, 5],
            [18, 7],
            [0, 7],
          ],
          [x, 14, z],
          "#e2dccd",
          4,
        );
  });
}

function angkorWat(kit: Kit) {
  const stone = "#a39a86";
  const roof = "#8b8371";
  const gallery = (wide: number, deep: number, y: number, high: number) => {
    for (const side of [-1, 1]) {
      kit.box([wide, high, 6], [0, y, (side * deep) / 2], stone, WINDOWS);
      kit.box([wide, 1.6, 4], [0, y + high, (side * deep) / 2], roof);
      kit.box([6, high, deep], [(side * wide) / 2, y, 0], stone, WINDOWS);
      kit.box([4, 1.6, deep], [(side * wide) / 2, y + high, 0], roof);
    }
  };
  kit.inside([12, 0, 4], 0, () => {
    kit.box([200, 3, 170], [0, 0, 0], "#b4a995");
    gallery(190, 160, 3, 5);
  });
  kit.inside([18, 0, 4], 0, () => {
    kit.box([122, 8, 106], [0, 0, 0], "#aa9f8b");
    gallery(110, 94, 8, 5);
    for (const x of [-55, 55])
      for (const z of [-47, 47]) kit.inside([x, 0, z], 0, () => prang(kit, 5, 14, 12, stone, 4));
  });
  kit.inside([26, 0, 6], 0, () => {
    for (let i = 0; i < 4; i++) kit.box([72 - i * 4, 4, 72 - i * 4], [0, 8 + i * 3.8, 0], stone);
    gallery(52, 52, 23, 4);
    for (const x of [-26, 26])
      for (const z of [-26, 26]) kit.inside([x, 0, z], 0, () => prang(kit, 6, 24, 24, stone, 6));
    kit.box([48, 5, 8], [0, 23, 0], stone);
    kit.box([8, 5, 48], [0, 23, 0], stone);
    prang(kit, 8.5, 41, 24, stone, 7);
  });
}

export const LANDMARKS: Landmark[] = [
  {
    name: "Independence Monument",
    lon: 104.928188,
    lat: 11.556437,
    clear: [[0, 0, 15]],
    floodlit: true,
    build: independence,
  },
  {
    name: "Wat Phnom",
    lon: 104.92321,
    lat: 11.576103,
    clear: [[14, 4, 15]],
    floodlit: true,
    build: watPhnom,
  },
  {
    name: "Central Market",
    lon: 104.92108,
    lat: 11.569586,
    clear: [[-7, 0, 25]],
    floodlit: true,
    build: centralMarket,
  },
  {
    name: "Vattanac Capital",
    lon: 104.9189,
    lat: 11.5734,
    clear: [
      [-13, 10, 40],
      [43, 18, 20],
    ],
    build: vattanac,
  },
  { name: "Canadia Tower", lon: 104.9187, lat: 11.5722, clear: [[-9, -5, 30]], build: canadia },
  {
    name: "Throne Hall",
    lon: 104.930812,
    lat: 11.563642,
    clear: [[-6, -4, 18]],
    floodlit: true,
    build: throneHall,
  },
  {
    name: "Silver Pagoda",
    lon: 104.931707,
    lat: 11.562496,
    clear: [[0, 0, 14]],
    floodlit: true,
    build: silverPagoda,
  },
  {
    name: "National Museum",
    lon: 104.929293,
    lat: 11.565461,
    clear: [
      [-33, -8, 22],
      [-2, 8, 24],
    ],
    floodlit: true,
    build: museum,
  },
  {
    name: "Olympic Stadium",
    lon: 104.9122,
    lat: 11.5584,
    clear: [
      [0, -5, 60],
      [-125, -11, 45],
    ],
    build: stadium,
  },
  { name: "Angkor Wat", lon: 103.8667, lat: 13.4125, clear: [[12, -4, 45]], build: angkorWat },
];
