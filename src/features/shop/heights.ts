/**
 * Measured heights of buildings, from Google Open Buildings 2.5D Temporal (CC BY 4.0).
 * Made by scripts/generate-heights.py for the larger towns; there is none elsewhere.
 */
const SIZE = 256;

/** Metres at a spot of the tile, from 0 to 1 across; 0 where nothing is known. */
export type Heights = (x: number, y: number) => number;

export async function loadHeights(x: number, y: number, signal: AbortSignal) {
  try {
    const answer = await fetch(`/heights/${x}-${y}.bin`, { signal });
    if (!answer.ok || !answer.body) return undefined;
    const plain = answer.body.pipeThrough(new DecompressionStream("gzip"));
    const data = new Uint8Array(await new Response(plain).arrayBuffer());
    if (data.length !== SIZE * SIZE) return undefined;
    const at = (part: number) => Math.min(SIZE - 1, Math.max(0, Math.floor(part * SIZE)));
    const heights: Heights = (u, v) => data[at(v) * SIZE + at(u)]!;
    return heights;
  } catch {
    // Without them the houses are given a likely height.
    return undefined;
  }
}
