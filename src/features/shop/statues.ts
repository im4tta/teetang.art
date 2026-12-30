/** Statues in the provinces that everyone gives directions by, after photographs of each. */
import { limb, lump } from "./figure";
import type { Flat } from "./khmer";
import { LAMP, type Kit, type Three } from "./kit";

/** An ornate street lamp with its cluster of globes. */
function lamp(kit: Kit, [x, y, z]: Three, high: number, colour: string) {
  kit.turned(
    [
      [0.5, 0],
      [0.5, 0.5],
      [0.32, 0.7],
      [0.36, high * 0.16],
      [0.22, high * 0.2],
      [0.15, high * 0.62],
      [0.3, high * 0.65],
      [0.12, high * 0.68],
      [0.1, high * 0.92],
      [0.02, high],
    ],
    [x, y, z],
    colour,
    9,
  );
  for (let i = 0; i < 5; i++) {
    const turn = (i / 5) * Math.PI * 2;
    const [dx, dz] = [Math.cos(turn) * 0.9, Math.sin(turn) * 0.9];
    kit.bar([x, y + high * 0.66, z], [x + dx, y + high * 0.72, z + dz], 0.09, colour);
    kit.turned([[0.12, 0], [0.32, 0.2], [0.26, 0.6], [0, 0.8]], [x + dx, y + high * 0.72, z + dz], "#fff3cf", 7, LAMP); // prettier-ignore
  }
}

/** The letters of a sign as strokes, each from one point of a grid of 2 by 4 to another. */
const STROKES: Record<string, string> = {
  W: "0400 0012 1220 2024",
  E: "0004 0424 0222 0020",
  L: "0400 0020",
  C: "2404 0400 0020",
  O: "0004 0424 2420 2000",
  M: "0004 0412 1224 2420",
  T: "0424 1410",
  K: "0004 0224 0220",
  P: "0004 0424 2422 2202",
};

/** Writes along x on a wall that looks along z. */
function write(kit: Kit, text: string, [x, y, z]: Three, high: number, colour: string) {
  const unit = high / 4;
  [...text].forEach((letter, i) => {
    const left = x + (i - (text.length - 1) / 2) * high * 0.78 - unit;
    for (const stroke of STROKES[letter]?.split(" ") ?? []) {
      const [a, b, c, d] = [...stroke].map(Number) as [number, number, number, number];
      kit.bar([left + a * unit, y + b * unit, z], [left + c * unit, y + d * unit, z], unit * 0.3, colour); // prettier-ignore
    }
  });
}

export function goldenLions(kit: Kit) {
  const [gold, mane, shade] = ["#dda62f", "#c08a22", "#9a6a18"];
  const mouth = "#8c2f22";
  kit.turned([[16, 0], [16, 0.5], [0, 0.5]], [0, 0, 0], "#cdbfa6", 32); // prettier-ignore
  kit.turned([[15.6, 0.5], [15.6, 0.9], [15.1, 0.9], [15.1, 0.5]], [0, 0, 0], "#e3b84a", 32); // prettier-ignore
  // Steps of green and yellow, and the carved red stone the lions stand on.
  for (const [long, wide, y, high, colour] of [
    [17, 14.6, 0.5, 0.6, "#c9a83c"],
    [16, 13.6, 1.1, 0.5, "#6f8f45"],
    [15, 12.6, 1.6, 0.35, "#c9a83c"],
    [13.4, 11, 1.95, 0.4, "#8f4a34"],
    [12.6, 10.2, 2.35, 0.6, "#743a2a"],
    [13.2, 10.8, 2.95, 0.3, "#a25a3f"],
  ] as const)
    kit.box([long, high, wide], [0, y, 0], colour);
  for (let i = 0; i < 6; i++) {
    const turn = (i / 6) * Math.PI * 2 + 0.5;
    lamp(kit, [Math.cos(turn) * 13.6, 0.5, Math.sin(turn) * 13.6], 7.6, "#d9a233");
  }
  const head = (x: number, y: number, z: number, s: number, roars: boolean) =>
    kit.inside([x, y, z], 0, () => {
      lump(kit, [1.15 * s, 1.1 * s, 1.02 * s], [0, 0, 0], gold, 12);
      const open = roars ? 0.62 : 0.2;
      // The upper lip on both sides of the nose, and the jaw.
      lump(kit, [0.85 * s, 0.5 * s, 0.7 * s], [0.95 * s, 0.05 * s, 0], gold);
      lump(kit, [0.2 * s, 0.18 * s, 0.28 * s], [1.72 * s, 0.26 * s, 0], shade, 8);
      lump(kit, [0.75 * s, 0.26 * s, 0.52 * s], [0.75 * s, -(0.3 + open) * s, 0], gold);
      if (roars) {
        lump(kit, [0.72 * s, 0.42 * s, 0.5 * s], [0.72 * s, -0.5 * s, 0], mouth);
        for (const side of [-1, 1]) {
          kit.cone(0.1 * s, -0.36 * s, [1.45 * s, -0.24 * s, side * 0.34 * s], "#f8f1dc", 5);
          kit.cone(0.09 * s, 0.32 * s, [1.25 * s, -0.78 * s, side * 0.28 * s], "#f8f1dc", 5);
        }
      }
      for (const side of [-1, 1]) {
        lump(kit, [0.22 * s, 0.4 * s, 0.34 * s], [-0.25 * s, 1.05 * s, side * 0.72 * s], gold, 8);
        lump(kit, [0.3 * s, 0.16 * s, 0.3 * s], [0.68 * s, 0.6 * s, side * 0.46 * s], shade, 8);
        lump(kit, [0.14 * s, 0.13 * s, 0.14 * s], [0.9 * s, 0.46 * s, side * 0.46 * s], "#2c2015", 7); // prettier-ignore
      }
    });
  const paw = (x: number, z: number) => {
    lump(kit, [0.78, 0.38, 0.55], [x, 3.55, z], gold, 9);
    for (const toe of [-0.3, 0, 0.3]) lump(kit, [0.24, 0.24, 0.16], [x + 0.62, 3.46, z + toe], gold, 6); // prettier-ignore
  };
  // The lion rears up on straight forelegs and roars.
  kit.inside([-0.6, 0, -2.2], 0, () => {
    limb(kit, [[-4.4, 4.9, 0, 1.1], [-3, 5.4, 0, 1.45], [-0.8, 5.9, 0, 1.5], [1.4, 7, 0, 1.75], [2.5, 8.6, 0, 1.5], [3, 9.6, 0, 1.1]], gold, 12); // prettier-ignore
    for (const side of [-1, 1]) {
      limb(kit, [[1.7, 7, side * 1, 0.95], [2, 5.4, side * 1.15, 0.6], [2.1, 3.7, side * 1.15, 0.46]], gold); // prettier-ignore
      paw(2.4, side * 1.15);
      limb(kit, [[-3.2, 5.4, side * 0.9, 1.3], [-2.3, 4.4, side * 1.35, 0.8], [-3.4, 3.7, side * 1.35, 0.42]], gold); // prettier-ignore
      paw(-2.9, side * 1.35);
    }
    // The mane falls in locks round the face and down the chest.
    lump(kit, [1.5, 1.9, 1.75], [2.7, 9.4, 0], mane, 14);
    lump(kit, [1.35, 2, 1.45], [2.4, 7.9, 0], mane, 12);
    for (let row = 0; row < 3; row++)
      for (let i = 0; i < 13; i++) {
        const turn = (i / 13) * Math.PI * 2 + row * 0.25;
        const r = 1.35 + row * 0.12;
        const [y, z] = [9.6 + Math.sin(turn) * r, Math.cos(turn) * r];
        const x = 3.3 - row * 0.75;
        limb(kit, [[x, y, z, 0.34], [x - 0.5, 9.5 + Math.sin(turn) * r * 1.35 - 0.2, z * 1.3, 0.24], [x - 0.7, 9.3 + Math.sin(turn) * r * 1.5 - 0.5, z * 1.36, 0.06]], i % 2 ? mane : gold, 5, 2); // prettier-ignore
      }
    head(3.9, 9.9, 0, 1.08, true);
    limb(kit, [[-4.8, 5, 0, 0.3], [-6, 4.4, 0.4, 0.22], [-6.2, 3.7, 1.4, 0.2], [-5.6, 3.6, 2, 0.3]], gold, 7); // prettier-ignore
  });
  // The lioness lies beside him with her head up.
  kit.inside([-0.3, 0, 2.3], 0, () => {
    limb(kit, [[-4.6, 4.2, 0, 0.9], [-3.2, 4.6, 0, 1.3], [-0.8, 4.7, 0, 1.25], [1.3, 5.1, 0, 1.35], [2.5, 6.4, 0, 1.05], [3, 7.3, 0, 0.85]], gold, 12); // prettier-ignore
    for (const side of [-1, 1]) {
      limb(kit, [[1.4, 4.9, side * 0.95, 0.8], [1.9, 3.8, side * 1.2, 0.5], [4, 3.6, side * 1.1, 0.4]], gold); // prettier-ignore
      paw(4.4, side * 1.1);
      limb(kit, [[-3.2, 4.6, side * 1, 1.15], [-1.9, 4, side * 1.6, 0.7], [-3, 3.6, side * 1.6, 0.4]], gold); // prettier-ignore
      paw(-1.6, side * 1.75);
    }
    head(3.7, 7.8, 0, 0.92, false);
    limb(
      kit,
      [
        [-5.2, 4, 0, 0.26],
        [-6, 3.6, 0.8, 0.2],
        [-5.4, 3.5, 1.9, 0.2],
      ],
      gold,
      7,
    );
  });
}

export function durian(kit: Kit) {
  const clay = "#a9604a";
  const [dark, light] = ["#874536", "#c07a5e"];
  kit.turned([[11, 0], [11, 0.4], [10.4, 0.4], [10.4, 0.8], [0, 0.8]], [0, 0, 0], "#cbbfad", 32); // prettier-ignore
  // A low rail of clay posts.
  for (let i = 0; i < 24; i++) {
    const turn = (i / 24) * Math.PI * 2;
    kit.turned([[0.24, 0], [0.24, 0.2], [0.12, 0.35], [0.18, 0.8], [0.06, 1.1]], [Math.cos(turn) * 9.4, 0.8, Math.sin(turn) * 9.4], clay, 7); // prettier-ignore
  }
  // The basket: a foot, and a woven bowl that flares out under a hedge.
  kit.turned([[5.2, 0.8], [5.2, 1.3], [4.7, 1.5], [4.7, 2]], [0, 0, 0], dark, 28); // prettier-ignore
  const bowl: Flat[] = [];
  for (let i = 0; i <= 5; i++) {
    const r = 4.7 + Math.sin((i / 5) * 1.5) * 1.5;
    bowl.push([r, 2 + i * 0.4], [r + 0.14, 2.2 + i * 0.4]);
  }
  kit.turned(bowl, [0, 0, 0], clay, 28);
  for (let i = 0; i < 28; i++) {
    const turn = (i / 28) * Math.PI * 2;
    kit.bar([Math.cos(turn) * 4.75, 2, Math.sin(turn) * 4.75], [Math.cos(turn + 0.1) * 6.3, 4.2, Math.sin(turn + 0.1) * 6.3], 0.12, light); // prettier-ignore
  }
  kit.turned([[6.2, 4.1], [6.6, 4.3], [6.5, 4.9], [5.6, 5.1], [0, 5.1]], [0, 0, 0], "#4f7d38", 28); // prettier-ignore
  /** A fruit with its thorns, each standing straight out of the skin. */
  const fruit = ([x, y, z]: Three, r: number, high: number, rows: number) => {
    // Wide low down, and drawn in towards the stalk.
    const skin = (up: number): Flat => {
      const t = Math.sin(up);
      return [Math.cos(up) * r * (1 - 0.16 * t), t * high];
    };
    const profile = Array.from({ length: 13 }, (_, i) => skin(-Math.PI / 2 + (Math.PI * i) / 12));
    kit.turned(profile, [x, y, z], dark, 16);
    for (let row = 1; row < rows; row++) {
      const up = -Math.PI / 2 + (Math.PI * row) / rows;
      const [out, rise] = skin(up);
      const round = Math.max(5, Math.round(rows * 1.9 * Math.cos(up)));
      const wide = r * 0.17;
      for (let i = 0; i < round; i++) {
        const turn = ((i + (row % 2) / 2) / round) * Math.PI * 2;
        // Five in the round is a seam where the fruit would split.
        const seam = Math.abs(((turn * 5) / (Math.PI * 2) + 0.5) % 1) < 0.09;
        const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
        const tip: Three = [x + cos * (out + r * 0.17 * Math.cos(up)), y + rise + r * 0.17 * Math.sin(up), z + sin * (out + r * 0.17 * Math.cos(up))]; // prettier-ignore
        const base = [0, 1, 2, 3].map((k): Three => {
          const [a, b] = [Math.cos((k * Math.PI) / 2) * wide, Math.sin((k * Math.PI) / 2) * wide];
          const o = out * 0.98 - b * Math.sin(up);
          return [x + cos * o - sin * a, y + rise + b * Math.cos(up), z + sin * o + cos * a];
        });
        if (!seam)
          base.forEach((p, k) => kit.triangle([p, base[(k + 1) % 4]!, tip], k === 1 ? light : k === 3 ? dark : clay)); // prettier-ignore
      }
    }
    limb(kit, [[x, y + high * 0.94, z, r * 0.16], [x + 0.06, y + high * 1.15, z, r * 0.1], [x + 0.22, y + high * 1.42, z, r * 0.13]], light, 8, 2); // prettier-ignore
  };
  fruit([0, 9, 0], 3, 3.7, 15);
  // Other fruit of Kampot round its foot: mangosteens, pineapples and smaller durians.
  for (let i = 0; i < 12; i++) {
    const turn = (i / 12) * Math.PI * 2;
    const [x, z] = [Math.cos(turn) * 4.1, Math.sin(turn) * 4.1];
    if (i % 3 === 1) {
      lump(kit, [0.62, 0.95, 0.62], [x, 5.9, z], light, 9);
      for (let k = 0; k < 6; k++)
        kit.bar([x, 6.7, z], [x + Math.cos(k) * 0.55, 7.5, z + Math.sin(k) * 0.55], 0.13, dark, 0.02); // prettier-ignore
    } else
      for (const [dx, dy, dz] of [
        [0, 0, 0],
        [0.7, -0.05, 0.6],
        [-0.5, 0.75, 0.1],
      ] as const) {
        lump(kit, [0.62, 0.55, 0.62], [x + dx, 5.6 + dy, z + dz], i % 2 ? clay : dark, 9);
        kit.cone(0.22, 0.2, [x + dx, 6.1 + dy, z + dz], light, 5);
      }
  }
}

export function crab(kit: Kit) {
  const [blue, deep, pale, red] = ["#4a7fb5", "#2f5f98", "#e4e4dc", "#b5503c"];
  const wood = "#8d7a60";
  // A table on piles in the sea, with a word of welcome along both sides.
  for (const x of [-5.2, -1.8, 1.8, 5.2])
    for (const z of [-3, 3]) kit.box([0.5, 2.4, 0.5], [x, -0.7, z], "#6b5b47");
  kit.box([12.4, 0.35, 7.6], [0, 1.6, 0], wood);
  kit.box([12.8, 0.25, 8], [0, 1.95, 0], "#d9d6cc");
  for (const z of [-3.9, 3.9]) {
    kit.box([11.6, 1.5, 0.2], [0, 0.4, z], "#c9d6dd");
    kit.box([11.2, 1.25, 0.26], [0, 0.52, z], "#2f63a3");
    kit.inside([0, 0, z], z > 0 ? 0 : 180, () =>
      write(kit, "WELCOME TO KEP", [0, 0.78, 0.14], 0.8, "#eef3f2"),
    );
  }
  // The shell stands up at the front; its belly is white, its rim has teeth.
  kit.inside([0, 5.3, 0.4], 0, () => {
    lump(kit, [3.7, 1.5, 2.5], [0, 0.1, 0], blue, 18);
    lump(kit, [3.45, 1.45, 2.35], [0, -0.35, -0.28], pale, 16);
    for (let i = 0; i < 5; i++) kit.box([1.7 - i * 0.22, 0.1, 0.5], [0, -1.2 + i * 0.2, -2.05 - i * 0.12], "#c9c6ba"); // prettier-ignore
    for (const side of [-1, 1]) {
      kit.bar([side * 3.2, 0.3, 0], [side * 4.9, 0.7, -0.1], 0.42, pale, 0.03);
      for (let i = 0; i < 5; i++) {
        const turn = 0.45 + i * 0.27;
        kit.bar([side * Math.cos(turn) * 3.3, 0.45, -Math.sin(turn) * 2.2], [side * Math.cos(turn) * 3.95, 0.85, -Math.sin(turn) * 2.75], 0.24, pale, 0.03); // prettier-ignore
      }
      limb(
        kit,
        [
          [side * 0.6, 0.5, -2, 0.16],
          [side * 0.75, 1.05, -2.5, 0.15],
        ],
        blue,
        7,
        2,
      );
      lump(kit, [0.26, 0.28, 0.26], [side * 0.78, 1.3, -2.55], "#1c1c22", 8);
    }
  });
  for (const side of [-1, 1]) {
    // Four legs a side: thick blue thighs, knees up, and red-lined shins down to the table.
    for (let i = 0; i < 4; i++) {
      const z = -1 + i * 1;
      const [far, high] = [5.1 - Math.abs(i - 1) * 0.35, 5.6 - i * 0.35];
      limb(kit, [[side * 2.6, 4.9, z * 0.8, 0.42], [side * 4, high, z, 0.52], [side * far, high - 0.3, z * 1.1, 0.46]], pale, 8, 2); // prettier-ignore
      limb(kit, [[side * far, high - 0.3, z * 1.1, 0.5], [side * (far + 0.35), 3.9, z * 1.2, 0.52], [side * (far - 0.2), 2.9, z * 1.25, 0.32], [side * (far - 0.9), 2.25, z * 1.3, 0.12]], i % 2 ? blue : deep, 8, 2); // prettier-ignore
      kit.bar(
        [side * (far - 0.35), 4.6, z * 1.1],
        [side * (far - 0.4), 3, z * 1.22],
        0.16,
        red,
        0.1,
      );
    }
  }
  /** A claw: its arm, the swollen hand, and two long fingers with teeth between them. */
  const claw = (arm: Three[], tips: [Three, Three]) => {
    const [shoulder, elbow, wrist] = arm as [Three, Three, Three];
    limb(
      kit,
      [
        [...shoulder, 0.55],
        [...elbow, 0.62],
      ],
      pale,
      9,
    );
    lump(kit, [0.72, 0.66, 0.66], elbow, blue, 9);
    limb(kit, [[...elbow, 0.55], [...(elbow.map((v, i) => (v + wrist[i]!) / 2) as Three), 0.85], [...wrist, 0.68]], blue, 10); // prettier-ignore
    for (const [k, tip] of tips.entries()) {
      const mid = wrist.map((v, i) => (v + tip[i]!) / 2 + (i === 1 ? (k ? -0.12 : 0.3) : 0)) as Three; // prettier-ignore
      limb(
        kit,
        [
          [...wrist, 0.55],
          [...mid, 0.36],
          [...tip, 0.06],
        ],
        k ? pale : deep,
        8,
      );
      // Teeth along the inner edge of the finger.
      for (let i = 0; i < 4; i++) {
        const t = i / 4.6;
        const at = mid.map((v, c) => v + (tip[c]! - v) * t) as Three;
        const r = 0.34 * (1 - t) + 0.05;
        lump(kit, [0.12, 0.13, 0.12], [at[0], at[1] + (k ? r : -r), at[2]], "#f3efe2", 5);
      }
    }
  };
  // One claw is flung up and back over the shell, the other reaches out.
  claw([[2.6, 5.4, -1.4], [4.9, 8, -1.8], [3, 9.4, -2.2]], [[-1.4, 10.4, -2.4], [-1, 9.1, -2.4]]); // prettier-ignore
  claw([[-2.6, 5.4, -1.4], [-4.4, 6.6, -2.2], [-6.2, 7.4, -2.6]], [[-9, 9.3, -2.8], [-9.1, 8, -2.9]]); // prettier-ignore
}

export function taDambong(kit: Kit) {
  const skin = "#33363d";
  const [gold, cloth, trim] = ["#e6b743", "#9c3428", "#c98f2c"];
  kit.turned([[15, 0], [15, 1], [14.4, 1.05], [14.4, 0.6], [0, 0.6]], [0, 0, 0], "#c9a45a", 36); // prettier-ignore
  kit.turned([[14.2, 0.62], [9.4, 0.7]], [0, 0, 0], "#6f9d52", 36); // prettier-ignore
  // A round white pedestal carved with lotus leaves.
  kit.turned([[7, 0.6], [7, 1.1], [6.2, 1.2], [6.2, 2.1], [5.8, 2.2], [5.6, 3], [6, 3.3], [6, 3.7], [0, 3.7]], [0, 0, 0], "#ded8ca", 30); // prettier-ignore
  for (let i = 0; i < 24; i++)
    kit.inside([0, 0, 0], i * 15, () => kit.triangle([[5.95, 2.1, 0.7], [5.95, 2.1, -0.7], [6.12, 3.3, 0]], "#c3bba8")); // prettier-ignore
  kit.inside([0, 0.3, 0], 0, () => {
    // He sits on his heels with his knees wide apart.
    lump(kit, [1.75, 1.15, 1.35], [0, 4.7, -0.5], cloth, 12);
    for (const side of [-1, 1]) {
      limb(kit, [[side * 0.8, 4.9, -0.3, 1.02], [side * 2.2, 4.7, 0.7, 0.95], [side * 3.3, 4.35, 1.7, 0.72]], cloth); // prettier-ignore
      kit.inside([side * 3.35, 4.3, 1.75], 0, () => lump(kit, [0.76, 0.74, 0.74], [0, 0, 0], skin));
      limb(kit, [[side * 3.35, 4.2, 1.7, 0.66], [side * 2.6, 3.95, 0, 0.6], [side * 1.7, 3.8, -1.7, 0.36]], skin); // prettier-ignore
      lump(kit, [0.4, 0.34, 0.75], [side * 1.6, 3.75, -2.1], skin, 8);
      limb(kit, [[side * 2.85, 4.75, 2.15, 0.1], [side * 3.3, 5.05, 1.2, 0.1], [side * 3.1, 4.95, 0.4, 0.1]], gold, 6); // prettier-ignore
      // Broad shoulders, elbows out, and hands that hold a golden bowl.
      limb(kit, [[side * 1.45, 9, -0.1, 0.62], [side * 2.25, 7.9, 0.15, 0.5], [side * 2.4, 7, 0.5, 0.42]], skin); // prettier-ignore
      limb(kit, [[side * 2.4, 7, 0.5, 0.42], [side * 1.5, 7.3, 1.5, 0.38], [side * 0.62, 7.75, 1.95, 0.3]], skin); // prettier-ignore
      lump(kit, [0.3, 0.42, 0.34], [side * 0.55, 7.9, 2], skin, 8);
      kit.inside([side * 2.05, 8.25, 0.05], 0, () => lump(kit, [0.62, 0.2, 0.62], [0, 0, 0], gold, 9)); // prettier-ignore
      kit.inside([side * 1.2, 7.45, 1.68], 0, () => lump(kit, [0.24, 0.44, 0.44], [0, 0, 0], gold, 8)); // prettier-ignore
    }
    limb(kit, [[0, 5, -0.3, 1.05, 1.3], [0, 6.2, -0.2, 0.98, 1.2], [0, 7.6, -0.1, 1.1, 1.42], [0, 8.8, -0.1, 0.95, 1.7], [0, 9.4, 0, 0.5, 1.2]], skin, 14); // prettier-ignore
    for (const side of [-1, 1]) lump(kit, [0.72, 0.5, 0.35], [side * 0.72, 8.2, 0.85], skin, 9);
    // His belt, and the cloth that falls from it.
    kit.turned([[1.42, 0], [1.5, 0.2], [1.42, 0.42]], [0, 5.65, -0.25], gold, 16); // prettier-ignore
    kit.slab([[-0.45, 5.8], [0.45, 5.8], [0.62, 4.6], [0, 3.9], [-0.62, 4.6]], 2.7, trim); // prettier-ignore
    kit.turned([[1.05, 0], [1.2, 0.12], [0.9, 0.24]], [0, 9.05, 0.05], gold, 14); // prettier-ignore
    kit.turned([[0.3, 0], [0.36, 0.1], [0.14, 0.24], [0.42, 0.5], [0.66, 0.85], [0.6, 0.95], [0.5, 0.85], [0, 0.8]], [0, 7.6, 2.05], gold, 14); // prettier-ignore
    // The black stick that Battambang is named after lies across it.
    limb(
      kit,
      [
        [-4.2, 8.78, 2.1, 0.2],
        [0, 8.78, 2.1, 0.26],
        [4.2, 8.78, 2.1, 0.34],
      ],
      "#26282c",
      9,
    );
    for (const [x, r] of [
      [-4.1, 0.26],
      [-3.2, 0.28],
      [3.2, 0.36],
      [4.1, 0.42],
    ] as const)
      kit.bar([x - 0.12, 8.78, 2.1], [x + 0.12, 8.78, 2.1], r, gold);
    // His face: open eyes, a moustache, and long ears.
    limb(
      kit,
      [
        [0, 9.1, 0, 0.5],
        [0, 9.8, 0.05, 0.5],
      ],
      skin,
    );
    lump(kit, [0.82, 1.05, 0.88], [0, 10.4, 0.15], skin, 14);
    lump(kit, [0.17, 0.3, 0.22], [0, 10.35, 1.02], skin, 7);
    lump(kit, [0.34, 0.1, 0.12], [0, 9.92, 0.92], "#8c4a40", 7);
    lump(kit, [0.42, 0.06, 0.1], [0, 10.06, 0.95], "#17181b", 7);
    for (const side of [-1, 1]) {
      lump(kit, [0.18, 0.11, 0.1], [side * 0.34, 10.6, 0.89], "#f2efe6", 7);
      lump(kit, [0.075, 0.09, 0.06], [side * 0.34, 10.6, 0.98], "#17181b", 6);
      kit.bar([side * 0.14, 10.8, 0.96], [side * 0.56, 10.84, 0.82], 0.05, "#17181b");
      lump(kit, [0.13, 0.42, 0.24], [side * 0.84, 10.3, 0.05], skin, 7);
      lump(kit, [0.12, 0.17, 0.12], [side * 0.88, 9.82, 0.08], gold, 6);
    }
    kit.turned([[0.92, 0], [0.98, 0.12], [0.9, 0.42], [0.98, 0.5], [0.76, 0.7], [0.62, 0.9], [0.66, 0.98], [0.4, 1.2], [0.42, 1.28], [0.16, 1.55], [0.02, 1.95]], [0, 10.85, 0.1], gold, 14); // prettier-ignore
  });
}
