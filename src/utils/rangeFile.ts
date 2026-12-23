/**
 * Big raster files, read piece by piece through our own proxies.
 *
 * The CDN in front of those keeps one answer per address and does not look at
 * the Range header, so the piece is named in the address as well. Without that,
 * the first piece anyone asked for was handed out for every other one.
 */
import type { GeoTIFF } from "geotiff";

const addressOf = (url: string, range: string) =>
  `${url}${url.includes("?") ? "&" : "?"}bytes=${range.replace("bytes=", "")}`;

/** Asks for one piece, such as `bytes=0-1023`. */
export function fetchRange(url: string, range: string, signal?: AbortSignal | null) {
  return fetch(addressOf(url, range), { headers: { Range: range }, signal });
}

/** Whether an answer holds the piece that was asked for; the end of the file may cut it short. */
export function isPiece(range: string, contentRange: string | null): boolean {
  const asked = /^bytes=(\d+)-(\d+)$/.exec(range);
  const got = /^bytes (\d+)-(\d+)\/(\d+|\*)$/.exec(contentRange ?? "");
  if (!asked || !got || asked[1] !== got[1]) return false;
  return asked[2] === got[2] || Number(got[2]) === Number(got[3]) - 1;
}

/** Opens a GeoTIFF whose pieces are fetched as they are needed. */
export async function openRaster(
  url: string,
  options: { blockSize?: number } = {},
  signal?: AbortSignal,
): Promise<GeoTIFF> {
  const { BaseClient, BaseResponse, fromCustomClient } = await import("geotiff");
  class Piece extends BaseResponse {
    constructor(private readonly response: Response) {
      super();
    }
    get status() {
      return this.response.status;
    }
    getHeader(name: string) {
      return this.response.headers.get(name) ?? "";
    }
    getData() {
      return this.response.arrayBuffer();
    }
  }
  class Client extends BaseClient {
    async request(init: RequestInit = {}) {
      const range = new Headers(init.headers).get("range") ?? "";
      const response = await fetchRange(url, range, init.signal);
      if (response.status === 206 && !isPiece(range, response.headers.get("content-range"))) {
        throw new Error("range-mismatch");
      }
      return new Piece(response);
    }
  }
  return fromCustomClient(new Client(url), { allowFullFile: false, ...options }, signal);
}
