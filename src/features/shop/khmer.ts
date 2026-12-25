/** What Khmer buildings are put together from: towers, stupas and halls. */
import { khmerRoof, WINDOWS, type Kit } from "./kit";

export interface Landmark {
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
export function prang(
  kit: Kit,
  half: number,
  high: number,
  y: number,
  colour: string,
  storeys = 6,
) {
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
export function stupa(kit: Kit, r: number, high: number, y: number, colour: string) {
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
