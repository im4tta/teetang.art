/** Trees in the parks and woods of one map tile, clear of its roads and houses. */
import { classifyRings, VectorTile } from "@mapbox/vector-tile";
import Pbf from "pbf";
import { Kit } from "./kit";
import { luck, readStreets, within } from "./streets";

export interface Tree {
  x: number;
  z: number;
  size: number;
  turn: number;
  palm: boolean;
}

/** The most trees in a tile, and the metres between them. */
const MOST = 450;
const APART = { wood: 15, grass: 24 };

/** A broad tree of the city's parks, 8 metres high. */
export function broadTree() {
  const kit = new Kit();
  kit.bar([0, 0, 0], [0.1, 3.4, 0], 0.32, "#7a6148", 0.2);
  kit.ball([2.5, 1.8, 2.5], [0, 4.7, 0], "#4f7d3a", 8);
  kit.ball([1.8, 1.5, 1.7], [1.1, 5.9, 0.5], "#5f9145", 7);
  kit.ball([1.7, 1.5, 1.8], [-0.9, 6.2, -0.6], "#588a40", 7);
  return kit.finish();
}

/** The sugar palm, Cambodia's national tree. */
export function sugarPalm() {
  const kit = new Kit();
  kit.bar([0, 0, 0], [0.15, 9.4, 0], 0.32, "#6f6152", 0.22);
  for (let i = 0; i < 11; i++) {
    const turn = i * 2.4;
    const up = 0.9 - (i % 4) * 0.5;
    const [x, z] = [Math.cos(turn), Math.sin(turn)];
    kit.inside([0.15 + x * 1.35, 9.9 + up * 1.2, z * 1.35], (-turn * 180) / Math.PI, () => {
      const [near, far, low] = [-1.1, 1, up * 0.8];
      kit.quad(
        [near, -low, 0],
        [0.3, 0.1, 0.85],
        [far, low, 0],
        [0.3, 0.1, -0.85],
        i % 2 ? "#577f3c" : "#486f35",
      );
    });
  }
  return kit.finish();
}

/** `place` turns a spot of the tile, from 0 to 1 across, into metres. */
export function plantTrees(
  tile: ArrayBuffer,
  place: (x: number, y: number) => [number, number],
  taken: (spot: [number, number]) => boolean,
  streets = readStreets(tile, place),
): Tree[] {
  const { layers } = new VectorTile(new Pbf(tile));
  const { landcover } = layers;
  if (!landcover) return [];
  const [west, north] = place(0, 0);
  const wide = place(1, 0)[0] - west;
  const trees: Tree[] = [];
  for (let i = 0; i < landcover.length; i++) {
    const area = landcover.feature(i);
    const kind = String(area.properties.class);
    if (kind !== "wood" && kind !== "grass") continue;
    const step = (APART[kind] / wide) * landcover.extent;
    for (const rings of classifyRings(area.loadGeometry())) {
      const xs = rings[0]!.map((p) => p.x);
      const ys = rings[0]!.map((p) => p.y);
      const [left, right] = [
        Math.max(0, Math.min(...xs)),
        Math.min(landcover.extent, Math.max(...xs)),
      ];
      const [top, low] = [
        Math.max(0, Math.min(...ys)),
        Math.min(landcover.extent, Math.max(...ys)),
      ];
      for (let gx = Math.ceil(left / step); gx * step < right; gx++)
        for (let gy = Math.ceil(top / step); gy * step < low; gy++) {
          const seed = gx * 7.3 + gy * 131.7;
          const x = (gx + luck(seed) * 0.8 - 0.4) * step;
          const y = (gy + luck(seed + 1) * 0.8 - 0.4) * step;
          const [u, v] = [x / landcover.extent, y / landcover.extent];
          if (u < 0 || v < 0 || u >= 1 || v >= 1 || !within(rings, x, y)) continue;
          const spot: [number, number] = [west + u * wide, north + v * wide];
          if (!streets.free(...spot, 2.4)) continue;
          if (taken(spot)) continue;
          trees.push({
            x: spot[0],
            z: spot[1],
            size: 0.75 + luck(seed + 2) * 0.6,
            turn: luck(seed + 3) * Math.PI * 2,
            palm: luck(seed + 4) < (kind === "wood" ? 0.08 : 0.25),
          });
        }
    }
  }
  if (trees.length <= MOST) return trees;
  // A forest is thinned evenly.
  const every = trees.length / MOST;
  return Array.from({ length: MOST }, (_, i) => trees[Math.floor(i * every)]!);
}
