/** Cars that go along the big streets, and over what was added, while a town is being shown. */
import { InstancedMesh, Matrix4, Quaternion, Vector3, Color, type Material } from "three";
import { Kit, LAMP } from "@/features/shop/kit";
import { deckOf } from "./models";
import { outward, type Thing } from "./plan";
import type { Survey } from "./survey";

const MOST_CARS = 320;
const BIG = 9;
const PAINTS = ["#f4f4f2", "#d9dde2", "#2f3338", "#b5352c", "#2c5aa0", "#e0b23c", "#4d7a4f"];
const UP = new Vector3(0, 1, 0);
/** Larger than life, to be seen from so high. */
const SIZE = 1.5;

interface Way {
  points: Vector3[];
  marks: number[];
  /** Metres from the middle of the road to the lane, on the right. */
  aside: number;
  added: boolean;
}

function wayOf(points: Vector3[], wide: number, added: boolean): Way {
  const marks = [0];
  points.forEach((p, i) => i && marks.push(marks[i - 1]! + p.distanceTo(points[i - 1]!)));
  return { points, marks, aside: wide * 0.26, added };
}

function ways({ lines }: Survey, added: Thing[]): Way[] {
  const found: Way[] = [];
  for (const thing of added) {
    if (thing.kind !== "bridge") continue;
    const pieces = Math.max(1, Math.ceil(thing.wide / 20));
    const points = Array.from({ length: pieces + 1 }, (_, i) => {
      const x = -thing.wide / 2 + (i * thing.wide) / pieces;
      const [east, south] = outward(thing, [x, 0]);
      return new Vector3(east, deckOf(thing, x) + 0.05, south);
    });
    found.push(wayOf(points, thing.deep, true));
  }
  for (const { kind, wide, points } of lines) {
    if (kind !== "road" || wide < BIG) continue;
    const way = wayOf(points.map(([x, z]) => new Vector3(x, 0.1, z)), wide, false); // prettier-ignore
    if (way.marks[way.marks.length - 1]! > 90) found.push(way);
  }
  return found;
}

function carShape() {
  const kit = new Kit();
  kit.box([4.4, 0.8, 1.9], [0, 0.35, 0], "#ffffff");
  kit.box([2.4, 0.65, 1.7], [-0.2, 1.15, 0], "#59636e");
  for (const z of [-0.65, 0.65]) {
    kit.box([0.12, 0.25, 0.4], [2.2, 0.6, z], "#fff1c9", LAMP);
    kit.box([0.12, 0.25, 0.4], [-2.2, 0.6, z], "#d8301f", LAMP);
  }
  return kit.finish();
}

export function makeTraffic(survey: Survey, added: Thing[], material: Material) {
  const { radius } = survey;
  const cars: { way: Way; start: number; speed: number; back: boolean }[] = [];
  for (const way of ways(survey, added)) {
    const long = way.marks[way.marks.length - 1]!;
    const count = Math.max(1, Math.round(long / (way.added ? 38 : 75)));
    for (const back of [false, true])
      for (let i = 0; i < count && cars.length < MOST_CARS; i++) {
        const luck = Math.abs(Math.sin((cars.length + 1) * 12.9898) * 43758.5453) % 1;
        cars.push({ way, back, start: ((i + luck * 0.7) * long) / count, speed: 13 });
      }
  }
  const mesh = new InstancedMesh(carShape(), material, Math.max(1, cars.length));
  mesh.count = cars.length;
  mesh.frustumCulled = false;
  cars.forEach((_, i) => mesh.setColorAt(i, new Color(PAINTS[(i * 5) % PAINTS.length])));

  const [spot, way, right] = [new Vector3(), new Vector3(), new Vector3()];
  const [turn, size, matrix] = [new Quaternion(), new Vector3(), new Matrix4()];
  return {
    mesh,
    /** Puts every car where it is at a moment, in seconds; those on what was added wait for it. */
    at(time: number, open: boolean) {
      cars.forEach(({ way: { points, marks, aside, added }, start, speed, back }, i) => {
        const long = marks[marks.length - 1]!;
        const gone = (start + time * speed) % long;
        const along = back ? long - gone : gone;
        let k = 1;
        while (k < marks.length - 1 && marks[k]! < along) k++;
        const [a, b] = [points[k - 1]!, points[k]!];
        spot.lerpVectors(a, b, (along - marks[k - 1]!) / (marks[k]! - marks[k - 1]! || 1));
        way.subVectors(b, a).normalize();
        if (back) way.negate();
        spot.add(right.set(-way.z, 0, way.x).multiplyScalar(aside));
        turn.setFromAxisAngle(UP, Math.atan2(-way.z, way.x));
        // They come and go at the ends without a jump.
        const away = Math.hypot(spot.x, spot.z) > radius - 6;
        const shown = away || (added && !open) ? 0 : Math.min(1, gone / 12, (long - gone) / 12);
        mesh.setMatrixAt(i, matrix.compose(spot, turn, size.setScalar(SIZE * shown)));
      });
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      mesh.geometry.dispose();
      mesh.dispose();
    },
  };
}
