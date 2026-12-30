/** Bodies for statues: limbs that swell and taper along a bent line, and round lumps of flesh. */
import {
  BufferGeometry,
  CatmullRomCurve3,
  Float32BufferAttribute,
  SphereGeometry,
  Vector3,
} from "three";
import type { Kit, Three } from "./kit";

/** Where the middle of a limb runs, how thick it is there, and how wide for that thickness. */
export type Joint = [x: number, y: number, z: number, r: number, wide?: number];

/** A limb through its joints, closed and rounded at both ends. */
export function limb(kit: Kit, joints: Joint[], colour: string, sides = 10, fine = 3) {
  const line = new CatmullRomCurve3(
    joints.map(([x, y, z]) => new Vector3(x, y, z)),
    false,
    "centripetal",
  );
  const last = (joints.length - 1) * fine;
  const [across, over] = [new Vector3(), new Vector3()];
  const spots: number[] = [];
  const ring = (at: Vector3, way: Vector3, r: number, wide: number) => {
    // Each ring is turned as little as can be from the one before, so that nothing is wrung.
    if (!spots.length)
      across.crossVectors(new Vector3(0, Math.abs(way.y) > 0.9 ? 0 : 1, Math.abs(way.y) > 0.9 ? 1 : 0), way); // prettier-ignore
    across.addScaledVector(way, -across.dot(way)).normalize();
    over.crossVectors(way, across).normalize();
    for (let i = 0; i < sides; i++) {
      const turn = (i / sides) * Math.PI * 2;
      const p = at
        .clone()
        .addScaledVector(across, Math.cos(turn) * r * wide)
        .addScaledVector(over, Math.sin(turn) * r);
      spots.push(p.x, p.y, p.z);
    }
  };
  for (let i = 0; i <= last; i++) {
    const t = i / last;
    const k = Math.min(joints.length - 2, Math.floor(i / fine));
    const part = i / fine - k;
    // Smoothly from one thickness to the next.
    const ease = part * part * (3 - 2 * part);
    const [a, b] = [joints[k]!, joints[k + 1]!];
    const r = a[3] + (b[3] - a[3]) * ease;
    const wide = (a[4] ?? 1) + ((b[4] ?? 1) - (a[4] ?? 1)) * ease;
    const at = line.getPoint(t);
    const way = line.getTangent(t);
    if (!i) ring(at.clone().addScaledVector(way, -r * 0.5), way, r * 0.6, wide);
    ring(at, way, r, wide);
    if (i === last) ring(at.clone().addScaledVector(way, r * 0.5), way, r * 0.6, wide);
  }
  const rows = spots.length / 3 / sides;
  const index: number[] = [];
  for (let row = 0; row < rows - 1; row++)
    for (let i = 0; i < sides; i++) {
      const next = (i + 1) % sides;
      const [a, b] = [row * sides + i, row * sides + next];
      index.push(a, b, b + sides, a, b + sides, a + sides);
    }
  for (let i = 1; i < sides - 1; i++) {
    index.push(0, i + 1, i);
    index.push((rows - 1) * sides, (rows - 1) * sides + i, (rows - 1) * sides + i + 1);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(spots, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  kit.round(geometry, colour);
}

/** A smooth egg of three half-widths round its middle. */
export function lump(kit: Kit, [rx, ry, rz]: Three, [x, y, z]: Three, colour: string, sides = 10) {
  const egg = new SphereGeometry(1, sides, Math.ceil(sides * 0.7));
  kit.round(egg.scale(rx, ry, rz).translate(x, y, z), colour);
}
