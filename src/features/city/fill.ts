/** Fills a polygon (outer ring and holes, u and v pairs) into a grid, by even-odd rows. */
export function fillPolygon(rings: number[][], size: number, put: (cell: number) => void) {
  let top = Infinity;
  let bottom = -Infinity;
  for (const ring of rings) {
    for (let k = 1; k < ring.length; k += 2) {
      top = Math.min(top, ring[k]);
      bottom = Math.max(bottom, ring[k]);
    }
  }
  const j0 = Math.max(0, Math.ceil(top * size - 0.5));
  const j1 = Math.min(size - 1, Math.floor(bottom * size - 0.5));
  for (let j = j0; j <= j1; j++) {
    const y = (j + 0.5) / size;
    const xs: number[] = [];
    for (const ring of rings) {
      for (let k = 0; k < ring.length; k += 2) {
        const n = (k + 2) % ring.length;
        const [ya, yb] = [ring[k + 1], ring[n + 1]];
        if (ya > y === yb > y) continue;
        xs.push(ring[k] + ((y - ya) / (yb - ya)) * (ring[n] - ring[k]));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const i0 = Math.max(0, Math.ceil(xs[k] * size - 0.5));
      const i1 = Math.min(size - 1, Math.floor(xs[k + 1] * size - 0.5));
      for (let i = i0; i <= i1; i++) put(j * size + i);
    }
  }
}
