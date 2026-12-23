/** Loads one piece of a city and answers questions about it, off the main thread. */
import { mainRoutes, openness, rainOn, shadeAt, standing, walkFrom } from "./analysis";
import { gatherCity, type Loaded } from "./gather";
import { readPack } from "./pack";
import type { CityData, CityJob, Heights, Ready } from "./types";

const cities = new Map<string, Loaded & { high: Float32Array; lat: number }>();
/** Two on screen, and the ones just left. */
const KEEP = 4;

function keep(key: string, { data, around }: Loaded): CityData {
  const { north, south } = data.bounds;
  cities.set(key, {
    data,
    around,
    high: standing(around, data.canopy, data.fine),
    lat: (north + south) / 2,
  });
  if (cities.size > KEEP) cities.delete(cities.keys().next().value!);
  return data;
}

/** Loads that still need the ground, which comes from the page alongside. */
const waiting = new Map<number, (ground: Heights | null) => void>();

/** A city made ready beforehand: one small file in place of hundreds of requests. */
async function open(key: string, url: string): Promise<Ready> {
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`pack-${response.status}`);
  const bytes = response.body.pipeThrough(new DecompressionStream("gzip"));
  const { loaded, elevation, rough } = readPack(await new Response(bytes).arrayBuffer());
  return { data: keep(key, loaded), elevation, rough };
}

async function run(job: CityJob): Promise<unknown> {
  if (job.type === "load") {
    const heights = new Promise<Heights>((resolve, reject) =>
      waiting.set(job.turn, (ground) =>
        ground ? resolve(ground) : reject(new Error("no-ground")),
      ),
    );
    return keep(job.key, await gatherCity(job.bounds, job.shape, heights));
  }
  if (job.type === "ground") {
    waiting.get(job.turn)?.(job.ground);
    waiting.delete(job.turn);
    return null;
  }
  if (job.type === "open-pack") return open(job.key, job.url);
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
