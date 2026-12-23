/**
 * The outline a city is cut to: rings of u, v pairs (0..1 over its square), by
 * even-odd, so islands and holes both work. No rings means the full circle.
 */
import { fillPolygon } from "./fill";

export type Shape = number[][];

const ROUND = 180;
/** The circle as a ring, for drawing walls and lines. */
const CIRCLE: number[] = Array.from({ length: ROUND * 2 }, (_, k) => {
  const angle = (Math.floor(k / 2) / ROUND) * Math.PI * 2;
  return 0.5 + (k % 2 ? Math.sin(angle) : Math.cos(angle)) / 2;
});
export const ringsOf = (shape: Shape): number[][] => (shape.length ? shape : [CIRCLE]);

export function isInside(shape: Shape, u: number, v: number): boolean {
  if (!shape.length) return (u - 0.5) ** 2 + (v - 0.5) ** 2 <= 0.25;
  let inside = false;
  for (const ring of shape) {
    for (let k = 0, p = ring.length - 2; k < ring.length; p = k, k += 2) {
      const [ya, yb] = [ring[k + 1], ring[p + 1]];
      if (ya > v !== yb > v && u < ring[k] + ((v - ya) / (yb - ya)) * (ring[p] - ring[k]))
        inside = !inside;
    }
  }
  return inside;
}

const masks = new WeakMap<Shape, Map<number, Uint8Array>>();
/** 1 inside the outline, `size × size`. */
export function maskOf(shape: Shape, size: number): Uint8Array {
  let sizes = masks.get(shape);
  if (!sizes) masks.set(shape, (sizes = new Map()));
  let mask = sizes.get(size);
  if (!mask) {
    const made = (mask = new Uint8Array(size * size));
    fillPolygon(ringsOf(shape), size, (k) => (made[k] = 1));
    sizes.set(size, made);
  }
  return mask;
}

/** Share of the square inside the outline. */
export function shareInside(shape: Shape): number {
  const mask = maskOf(shape, 256);
  let sum = 0;
  for (const cell of mask) sum += cell;
  return sum / mask.length;
}
