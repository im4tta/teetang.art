import dem from "../../api/dem";
import raster from "../../api/raster";
import { fetchRange, isPiece } from "../../src/utils/rangeFile";
import { expect, test } from "./fixtures";

// The CDN keeps one answer per address and ignores the Range header. A piece that
// is not named in its address must never be kept, or it is served for all others.
for (const [name, handler, path] of [
  ["raster", raster, "/api/raster?set=canopy&tile=1322123230"],
  ["dem", dem, "/api/dem?tile=N11E104"],
] as const) {
  test(`${name}: only pieces named in the address are kept by the CDN`, async () => {
    const real = globalThis.fetch;
    globalThis.fetch = async () =>
      new Response("x", { status: 206, headers: { "content-range": "bytes 0-0/9" } });
    try {
      const ask = (query: string) =>
        handler(
          new Request(`http://localhost${path}${query}`, { headers: { Range: "bytes=0-0" } }),
        );
      const named = await ask("&bytes=0-0");
      expect(named.status).toBe(206);
      expect(named.headers.get("cache-control")).toContain("immutable");
      expect((await ask("")).headers.get("cache-control")).toBe("no-store");
      expect((await ask("&bytes=0-99")).status).toBe(400);
    } finally {
      globalThis.fetch = real;
    }
  });
}

test("the app names each piece in the address and turns down the wrong one", async () => {
  const real = globalThis.fetch;
  const asked: string[] = [];
  globalThis.fetch = async (url) => {
    asked.push(String(url));
    return new Response("");
  };
  try {
    await fetchRange("/api/dem?tile=N11E104", "bytes=5-9");
  } finally {
    globalThis.fetch = real;
  }
  expect(asked).toEqual(["/api/dem?tile=N11E104&bytes=5-9"]);
  expect(isPiece("bytes=0-99", "bytes 0-99/500")).toBe(true);
  expect(isPiece("bytes=400-599", "bytes 400-499/500")).toBe(true);
  expect(isPiece("bytes=0-99", "bytes 0-0/500")).toBe(false);
  expect(isPiece("bytes=100-199", "bytes 0-99/500")).toBe(false);
});
