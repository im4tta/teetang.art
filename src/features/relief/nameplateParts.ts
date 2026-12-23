/** The nameplate split by colour: the plate, and its letters as solids of their own. */
import { buildGridSolid, type GridSolid, type LabelSolid } from "../plate/extras";
import { extrudeMask } from "../studio/extrude";

/** A nameplate as plain triangles. */
export function labelSoup({ surface, index, shell }: GridSolid): Float32Array {
  const soup = new Float32Array(index.length * 3 + shell.length);
  index.forEach((v, k) => soup.set(surface.subarray(v * 3, v * 3 + 3), k * 3));
  soup.set(shell, index.length * 3);
  return soup;
}

/**
 * Raised letters become their own closed solid standing on a plain plate, so
 * they can print in a second filament. Engraved ones are only a hollow in the
 * plate: there is nothing to colour.
 */
export function nameplateParts(
  label: LabelSolid,
  baseDepth: number,
): { id: "label" | "letters"; soup: Float32Array }[] {
  const { mask, rect, top } = label;
  if (!mask.raised || !mask.cells.includes(1)) return [{ id: "label", soup: labelSoup(label) }];
  let high = top;
  for (let k = 1; k < label.surface.length; k += 3) high = Math.max(high, label.surface[k]);
  const letters = extrudeMask(
    mask.cells.slice(),
    mask.cols,
    mask.rows,
    { x0: rect.x0, y0: -(rect.z0 + rect.depth), width: rect.width, height: rect.depth },
    top,
    high,
  );
  // From x east, y north, z up to x east, y up, z south.
  for (let k = 0; k < letters.length; k += 3) {
    const north = letters[k + 1];
    letters[k + 1] = letters[k + 2];
    letters[k + 2] = -north;
  }
  const plain = buildGridSolid(1, 1, rect, -baseDepth, () => top);
  return [
    { id: "label", soup: labelSoup(plain) },
    { id: "letters", soup: letters },
  ];
}
