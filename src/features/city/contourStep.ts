import { maskOf, type Shape } from "./shape";

/** A round step that gives about ten contour lines from the lowest ground to the highest. */
export function contourStep(ground: ArrayLike<number>, shape: Shape): number {
  const { low, high } = groundRange(ground, shape);
  const want = Math.max(0.1, (high - low) / 10);
  const unit = 10 ** Math.floor(Math.log10(want));
  return unit * ([1, 2, 5, 10].find((n) => n * unit >= want) ?? 10);
}

const ranges = new WeakMap<object, { low: number; high: number }>();
/** Lowest and highest ground inside the outline, but for the odd stray hundredth at either end. */
export function groundRange(
  ground: ArrayLike<number>,
  shape: Shape,
): { low: number; high: number } {
  const known = ranges.get(ground);
  if (known) return known;
  const mask = maskOf(shape, Math.sqrt(ground.length));
  const inside: number[] = [];
  for (let k = 0; k < ground.length; k++) if (mask[k]) inside.push(ground[k]);
  inside.sort((a, b) => a - b);
  const at = (share: number) => inside[Math.round((inside.length - 1) * share)] ?? 0;
  const range = { low: at(0.01), high: at(0.99) };
  ranges.set(ground, range);
  return range;
}
