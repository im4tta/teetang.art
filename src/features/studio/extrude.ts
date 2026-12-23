/** Turns a black-and-white picture into a solid. */

/**
 * Raises the set cells of a `cols × rows` mask (row 0 at the north) into
 * boxes between z0 and z1 over `rect`, joined into one closed solid.
 * Cells touching only at a corner are joined, so every edge has two faces.
 */
export function extrudeMask(
  mask: Uint8Array,
  cols: number,
  rows: number,
  rect: { x0: number; y0: number; width: number; height: number },
  z0: number,
  z1: number,
): Float32Array {
  const on = (i: number, j: number) =>
    i >= 0 && j >= 0 && i < cols && j < rows && mask[j * cols + i] === 1;
  for (let changed = true; changed;) {
    changed = false;
    for (let j = 0; j + 1 < rows; j++) {
      for (let i = 0; i + 1 < cols; i++) {
        const nw = on(i, j);
        const ne = on(i + 1, j);
        const sw = on(i, j + 1);
        const se = on(i + 1, j + 1);
        if ((nw && se && !ne && !sw) || (ne && sw && !nw && !se)) {
          mask[j * cols + i] = 1;
          mask[j * cols + i + 1] = 1;
          changed = true;
        }
      }
    }
  }
  const cw = rect.width / cols;
  const ch = rect.height / rows;
  // Column i runs east; row j runs south from the north edge (y0 + height).
  const x = (i: number) => rect.x0 + i * cw;
  const y = (j: number) => rect.y0 + rect.height - j * ch;
  const out: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[]) =>
    out.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      if (!on(i, j)) continue;
      const [xa, xb, yn, ys] = [x(i), x(i + 1), y(j), y(j + 1)];
      // Counter-clockwise seen from outside each face.
      quad([xa, ys, z1], [xb, ys, z1], [xb, yn, z1], [xa, yn, z1]);
      quad([xa, ys, z0], [xa, yn, z0], [xb, yn, z0], [xb, ys, z0]);
      if (!on(i, j - 1)) quad([xa, yn, z0], [xa, yn, z1], [xb, yn, z1], [xb, yn, z0]);
      if (!on(i, j + 1)) quad([xa, ys, z0], [xb, ys, z0], [xb, ys, z1], [xa, ys, z1]);
      if (!on(i + 1, j)) quad([xb, ys, z0], [xb, yn, z0], [xb, yn, z1], [xb, ys, z1]);
      if (!on(i - 1, j)) quad([xa, ys, z0], [xa, ys, z1], [xa, yn, z1], [xa, yn, z0]);
    }
  }
  return new Float32Array(out);
}
