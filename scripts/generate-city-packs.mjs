/**
 * Makes the districts in src/features/city/famous.ts ready beforehand: one
 * gzipped file each in public/cities, gathered by the app's own code from the
 * same open maps, so that they open with one request in place of hundreds.
 *
 *   node scripts/generate-city-packs.mjs            those without a file
 *   node scripts/generate-city-packs.mjs R9597 …    these, again
 *   node scripts/generate-city-packs.mjs --all      all of them, again
 *
 * Run it again now and then: the files keep the map as it was on that day.
 * Borders are asked of Nominatim one at a time, as its rules want.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import sharp from "sharp";
import { createServer } from "vite";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "public/cities");
const AT_ONCE = 3;

const vite = await createServer({
  root: ROOT,
  appType: "custom",
  logLevel: "error",
  server: { middlewareMode: true, hmr: false, ws: false },
});
const load = (file) => vite.ssrLoadModule(file);
const proxies = {
  "/api/raster": (await load("/api/raster.ts")).default,
  "/api/dem": (await load("/api/dem.ts")).default,
};

// The app asks its own server for some things; here they are answered in place.
const online = globalThis.fetch;
let border = Promise.resolve();
globalThis.fetch = async (input, init = {}) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith("/api/")) {
    const { pathname } = new URL(url, "http://localhost");
    return proxies[pathname](new Request(`http://localhost${url}`, { headers: init.headers }));
  }
  if (url.startsWith("/")) return new Response(readFileSync(path.join(ROOT, "public", url)));
  if (!url.includes("nominatim")) return online(input, init);
  const turn = border;
  border = turn.then(() => new Promise((resolve) => setTimeout(resolve, 1500)));
  await turn;
  const headers = { ...init.headers, "User-Agent": "teetang.art city packs" };
  return online(input, { ...init, headers });
};

const { FAMOUS } = await load("/src/features/city/famous.ts");
const { GROUND_CELLS, groundSource, siteOf } = await load("/src/features/city/areas.ts");
const { gatherCity } = await load("/src/features/city/gather.ts");
const { readPack, writePack } = await load("/src/features/city/pack.ts");
const { buildElevation } = await load("/src/features/plate/elevationBuild.ts");

/** Heights are kept in the colours of these PNG tiles, so they are read as they are. */
async function readTile(url) {
  const response = await fetch(url);
  if (!response.ok) return null;
  const { data, info } = await sharp(Buffer.from(await response.arrayBuffer()))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const sources = response.headers.get("x-amz-meta-x-imagery-sources") ?? undefined;
  return { width: info.width, height: info.height, data, sources };
}

/**
 * Where there is a laser survey, the next best is the tiles made from surveys of
 * the bare ground. Radar would take the roofs of Manhattan for hills.
 */
async function groundOf(bounds) {
  const source = groundSource(bounds);
  const grid = await buildElevation(bounds, GROUND_CELLS, { source }, readTile);
  if (grid.meta.used !== source && source === "copernicus") throw new Error("no-ground");
  return grid;
}

async function make(place) {
  const { bounds, shape, rough } = await siteOf(place, 0);
  const grid = await groundOf(bounds);
  const { heights, size, meta } = grid;
  const loaded = await gatherCity(
    bounds,
    shape,
    Promise.resolve({ heights, size, step: meta.resolutionM }),
  );
  // A file with holes would hide them from everyone; better none at all.
  const { ground } = loaded.data;
  if (loaded.data.missing.length) throw new Error(`missing ${loaded.data.missing}`);
  loaded.data.credits.push(`map of ${new Date().toISOString().slice(0, 10)}`);
  const bytes = writePack({ loaded, elevation: meta.label, rough });
  const { data } = readPack(bytes.buffer).loaded;
  if (data.buildings.length !== loaded.data.buildings.length) throw new Error("unreadable");
  const file = gzipSync(bytes, { level: 9 });
  mkdirSync(OUT, { recursive: true });
  writeFileSync(path.join(OUT, `${place.area}.bin`), file);
  const at = `${((bounds.north + bounds.south) / 2).toFixed(4)}, ${((bounds.east + bounds.west) / 2).toFixed(4)}`;
  console.log(
    `${place.area} ${place.city}, ${place.name}: ${Math.round(file.length / 1024)} KB, ` +
      `${(bounds.sizeMeters / 1000).toFixed(1)} km, ${data.buildings.length} buildings, ` +
      `${data.treeCount} trees, ${data.people} people, ` +
      `ground ${Math.round(Math.min(...ground))}–${Math.round(Math.max(...ground))} m (${meta.label}) [${at}]`,
  );
}

const asked = process.argv.slice(2);
const queue = FAMOUS.filter(({ area }) =>
  asked.length
    ? asked.includes("--all") || asked.includes(area)
    : !existsSync(path.join(OUT, `${area}.bin`)),
);
let failed = 0;
await Promise.all(
  Array.from({ length: AT_ONCE }, async () => {
    for (let place = queue.shift(); place; place = queue.shift()) {
      try {
        await make(place);
      } catch (error) {
        failed++;
        console.error(`${place.area} ${place.city}, ${place.name}: ${error.message}`);
      }
    }
  }),
);
await vite.close();
process.exit(failed ? 1 : 0);
