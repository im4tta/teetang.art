/**
 * Range proxy for the open rasters behind City Layers, whose buckets send no
 * CORS headers:
 *
 *   canopy   tree height, 1 m (Meta and WRI)
 *   people   people per 30 m cell (Meta, High Resolution Settlement Layer)
 *   heights  building height, Africa, South and Southeast Asia and Latin
 *            America (Google Open Buildings 2.5D Temporal, 2023)
 *
 * `?set=…&tile=…` with a Range header forwards that piece of one file.
 * `?set=people&find=1` and `?set=heights&find=<epsg>,<e0>,<n0>,<e1>,<n1>` name the
 * files to read, since those two name their tiles in ways nobody can guess.
 *
 * Only well-formed tile names and single byte ranges get through, so it cannot
 * be used as an open proxy or to pull whole files.
 */
export const config = { runtime: "edge" };

const META = "https://dataforgood-fb-data.s3.amazonaws.com";
const GOOGLE = "https://storage.googleapis.com/open-buildings-temporal-data/v1";
const GOOGLE_LIST = "https://storage.googleapis.com/storage/v1/b/open-buildings-temporal-data/o";
const PEOPLE = `${META}/hrsl-cogs/hrsl_general`;
const YEAR = "2023_06_30";

const SETS: Record<string, { tile: RegExp; url: (tile: string) => string }> = {
  canopy: {
    tile: /^[0-3]{10}$/,
    url: (tile) => `${META}/forests/v2/global/dinov3_global_chm_v2_ml3/chm/${tile}.tif`,
  },
  people: {
    tile: /^v1(\.\d)?\/cog_globallat_-?\d{1,2}_lon_-?\d{1,3}_general-v[\d.]{1,8}$/,
    url: (tile) => `${PEOPLE}/${tile}.tif`,
  },
  heights: {
    tile: /^[0-9a-f]{3,10}_2023_06_30\/tile_[\w-]{6,20}$/,
    url: (tile) => `${GOOGLE}/geotiffs/${tile}.tif`,
  },
};

const RANGE = /^bytes=\d{1,11}-\d{1,11}$/;
/** Biggest piece one request may ask for; files are read in small blocks. */
const MAX_BYTES = 8 * 1024 * 1024;
const DAY = 86_400;

const json = (value: unknown, seconds: number) =>
  new Response(JSON.stringify(value), {
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": `public, max-age=${seconds}, s-maxage=${seconds}`,
    },
  });

async function read(url: string): Promise<Response> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status}`);
  return response;
}

/** Every population file, by name; the name holds its south-west corner. */
async function findPeople(): Promise<string[]> {
  const list = await (await read(`${PEOPLE}/hrsl_general-latest.vrt`)).text();
  const names = [...list.matchAll(/>(v1[^<]+)\.tif</g)].map((match) => match[1]);
  return [...new Set(names)].filter((name) => SETS.people.tile.test(name));
}

interface Manifest {
  uriPrefix: string;
  tilesets: {
    sources: {
      uris: string[];
      affineTransform: { scaleX: number; scaleY: number; translateX: number; translateY: number };
      dimensions: { width: number; height: number };
    }[];
  }[];
}

/** The height files that touch a box, given in the metres of one UTM zone. */
async function findHeights(epsg: number, box: number[]): Promise<string[]> {
  const glob = encodeURIComponent(`v1/manifests/*_EPSG_${epsg}_${YEAR}.json`);
  const { items = [] } = (await (
    await read(`${GOOGLE_LIST}?matchGlob=${glob}&fields=items(name)`)
  ).json()) as { items?: { name: string }[] };
  const [e0, n0, e1, n1] = box;
  const found: string[] = [];
  await Promise.all(
    items.map(async ({ name }) => {
      const manifest = (await (
        await read(`${GOOGLE}/${name.replace(/^v1\//, "")}`)
      ).json()) as Manifest;
      const prefix = manifest.uriPrefix.split("/geotiffs/")[1] ?? "";
      for (const { sources } of manifest.tilesets) {
        for (const { uris, affineTransform: at, dimensions } of sources) {
          const east = at.translateX + at.scaleX * dimensions.width;
          const south = at.translateY + at.scaleY * dimensions.height;
          if (at.translateX > e1 || east < e0 || south > n1 || at.translateY < n0) continue;
          const tile = `${prefix}${uris[0]}`.replace(/\.tif$/, "");
          if (SETS.heights.tile.test(tile)) found.push(tile);
        }
      }
    }),
  );
  return found.sort();
}

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method not allowed", { status: 405 });
  }
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("set") ?? "";
  const set = Object.keys(SETS).includes(id) ? SETS[id] : null;
  if (!set) return new Response("Unknown set", { status: 400 });

  const find = searchParams.get("find");
  if (find !== null) {
    try {
      if (id === "people") return json(await findPeople(), DAY);
      const numbers = /^32[67]\d\d(,-?\d{1,8}){4}$/.test(find) ? find.split(",").map(Number) : null;
      if (id !== "heights" || !numbers) return new Response("Bad search", { status: 400 });
      const [epsg, ...box] = numbers;
      if (box[2] - box[0] > 20_000 || box[3] - box[1] > 20_000) {
        return new Response("Area too large", { status: 400 });
      }
      return json(await findHeights(epsg, box), 30 * DAY);
    } catch {
      return new Response("Upstream error", { status: 502 });
    }
  }

  const tile = searchParams.get("tile") ?? "";
  if (!set.tile.test(tile)) return new Response("Bad tile name", { status: 400 });
  const range = request.headers.get("range");
  // The CDN keeps one answer per address, whatever the Range header says, so
  // only a piece that is named in the address may be kept.
  const named = searchParams.get("bytes");
  if (named !== null && `bytes=${named}` !== range) {
    return new Response("The range and the address differ", { status: 400 });
  }
  const [from, to] = (range ?? "").replace("bytes=", "").split("-").map(Number);
  if (!range || !RANGE.test(range) || to < from || to - from >= MAX_BYTES) {
    return new Response("A single byte range is required", { status: 416 });
  }

  const upstream = await fetch(set.url(tile), { headers: { Range: range } });
  // The buckets answer 403 or 404 for a tile that does not exist (open sea, no data).
  if (upstream.status === 403 || upstream.status === 404) {
    return new Response("No data here", {
      status: 404,
      headers: { "Cache-Control": `public, s-maxage=${DAY}` },
    });
  }
  if (upstream.status !== 206 || !upstream.body) {
    return new Response("Upstream error", { status: 502 });
  }
  const headers = new Headers({ "Content-Type": "image/tiff", "Accept-Ranges": "bytes" });
  for (const name of ["content-range", "content-length", "etag"]) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  // A file's bytes never change, so browsers and the CDN may keep them.
  headers.set(
    "Cache-Control",
    named === null ? "no-store" : "public, max-age=31536000, s-maxage=31536000, immutable",
  );
  return new Response(request.method === "HEAD" ? null : upstream.body, { status: 206, headers });
}
