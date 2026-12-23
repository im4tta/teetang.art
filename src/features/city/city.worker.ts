/** Loads one piece of a city and answers questions about it, off the main thread. */
import {
  bareGround,
  fillHeights,
  joinTrees,
  mainRoutes,
  openness,
  OVER_ROOF_M,
  rainOn,
  sampleGrid,
  shadeAt,
  standing,
  streetNetwork,
  thin,
  walkFrom,
} from "./analysis";
import { ringMiddle, loadBuildings, loadGround, loadPlaces, loadRoads } from "./overture";
import { loadCanopy, loadHeights, loadPeople, loadTrees } from "./rasters";
import { shareInside, isInside } from "./shape";
import { fineFor, GRID, type Building, type CityData, type CityJob } from "./types";

/** Drawn at most; all are counted. */
const MOST_TREES = 12_000;
/** Cells per side of the roofs that trees are told apart from. */
const ROOF_CELLS = 2048;
/** More than this makes a phone struggle; the smallest go first. */
const MOST_BUILDINGS = 30_000;
const cities = new Map<
  string,
  { data: CityData; around: Building[]; high: Float32Array; lat: number }
>();
/** Two on screen, and the ones just left. */
const KEEP = 4;

const footprint = ({ rings }: Building) => Math.abs(ringMiddle(rings[0]).area);

/** The height of the roof at a spot, 0 where there is none. */
function roofsOf(around: Building[]) {
  const roofs = standing(around, null, ROOF_CELLS);
  const cell = (at: number) => Math.min(ROOF_CELLS - 1, Math.max(0, Math.floor(at * ROOF_CELLS)));
  return (u: number, v: number) => roofs[cell(v) * ROOF_CELLS + cell(u)];
}

async function load(job: Extract<CityJob, { type: "load" }>): Promise<CityData> {
  const { bounds, shape, key, step } = job;
  const sizeM = bounds.sizeMeters;
  const fine = fineFor(sizeM);
  const missing: string[] = [];
  const credits = ["Overture Maps", "© OpenStreetMap contributors"];
  const optional = async <T>(name: string, work: Promise<T>, instead: T): Promise<T> => {
    try {
      return await work;
    } catch {
      missing.push(name);
      return instead;
    }
  };
  // Without buildings and streets there is no city to show; the rest can be missing.
  const [around, roads, land, places, canopy, people, survey, crowns] = await Promise.all([
    loadBuildings(bounds),
    loadRoads(bounds),
    optional("ground", loadGround(bounds, shape), {
      greens: [],
      waters: [],
      streams: [],
      trees: [],
    }),
    optional("places", loadPlaces(bounds, shape), []),
    optional("canopy", loadCanopy(bounds, fine), null),
    optional("people", loadPeople(bounds, shape), null),
    optional("heights", loadHeights(bounds, fine), null),
    // Said once when it is missing: the picture of the canopy speaks for both.
    loadTrees(bounds, shape).catch(() => []),
  ]);
  fillHeights(around, survey, sizeM);
  const inside = around.filter(({ u, v }) => isInside(shape, u, v));
  const buildings =
    inside.length > MOST_BUILDINGS
      ? inside
          .map((building) => ({ building, size: footprint(building) * building.height }))
          .sort((a, b) => b.size - a.size)
          .slice(0, MOST_BUILDINGS)
          .map(({ building }) => building)
      : inside;
  if (buildings.some(({ from }) => from === "measured")) {
    credits.push("Google Open Buildings 2.5D (CC BY 4.0)");
  }
  if (canopy) {
    // A roof is not a tree, but a crown may hang over one.
    const roofs = standing(around, null, fine);
    for (let k = 0; k < canopy.length; k++) {
      if (roofs[k] && canopy[k] < roofs[k] + OVER_ROOF_M) canopy[k] = 0;
    }
    credits.push("Meta & WRI canopy height (CC BY 4.0)");
  }
  const roofAt = roofsOf(around);
  const seen = crowns.filter(([u, v, height]) => {
    const roof = roofAt(u, v);
    return !roof || height >= roof + OVER_ROOF_M;
  });
  const trees = joinTrees(seen, land.trees, sizeM);
  if (people !== null) credits.push("Meta HRSL (CC BY 4.0)");

  const ground = new Float32Array(GRID * GRID);
  for (let j = 0; j < GRID; j++) {
    for (let i = 0; i < GRID; i++) {
      // The height grid runs from edge to edge; this one holds cell middles.
      const at = (n: number) => ((n + 0.5) / GRID) * (job.size - 1) + 0.5;
      ground[j * GRID + i] = sampleGrid(job.heights, job.size, at(i) / job.size, at(j) / job.size);
    }
  }
  const data: CityData = {
    bounds,
    shape,
    fine,
    areaKm2: (shareInside(shape) * sizeM * sizeM) / 1e6,
    ground: bareGround(ground, around, sizeM, step),
    groundStep: step,
    buildings,
    leftOut: inside.length - buildings.length,
    ...streetNetwork(roads, shape, sizeM),
    ...land,
    trees: thin(trees, MOST_TREES),
    treeCount: trees.length,
    canopy,
    people,
    places,
    missing,
    credits,
  };
  cities.set(key, {
    data,
    around,
    high: standing(around, canopy, fine),
    lat: (bounds.north + bounds.south) / 2,
  });
  if (cities.size > KEEP) cities.delete(cities.keys().next().value!);
  return data;
}

async function run(job: CityJob): Promise<unknown> {
  if (job.type === "load") return load(job);
  const city = cities.get(job.key);
  if (!city) throw new Error("gone");
  const { data, around, high, lat } = city;
  const sizeM = data.bounds.sizeMeters;
  if (job.type === "rain") {
    return rainOn(data.ground, data.buildings, data.greens, data.waters, data.canopy, job.mm);
  }
  if (job.type === "open") return openness(data.ground, around, data.shape, sizeM, data.fine);
  if (job.type === "shade") {
    return shadeAt(high, data.streets, data.shape, sizeM, lat, job.month, job.hour);
  }
  if (job.type === "routes") return mainRoutes(data.nodes.length / 2, data.streets);
  return walkFrom(data.nodes, data.streets, data.places, sizeM, job.u, job.v);
}

self.onmessage = async ({ data: { id, job } }: MessageEvent<{ id: number; job: CityJob }>) => {
  try {
    self.postMessage({ id, result: await run(job) });
  } catch (error) {
    self.postMessage({ id, error: (error as Error).message || "failed" });
  }
};
