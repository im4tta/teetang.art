/**
 * Reads route files: GPX, KML, KMZ (zipped KML) and GeoJSON.
 *
 * Each line in the file stays its own track, so separate paths are not joined
 * by a straight jump. Named points become markers. Unnamed points are only
 * used when the file has no line at all: Garmin's KML export, for one, repeats
 * every track vertex as an unnamed point next to the line itself.
 */
import type { LatLon } from "./routes";

export interface TrackFile {
  name: string;
  tracks: LatLon[][];
  waypoints: { lat: number; lon: number; label: string }[];
}

const isLatLon = ([lat, lon]: LatLon) =>
  Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 85 && Math.abs(lon) <= 180;

const clean = (points: LatLon[]) => {
  const out: LatLon[] = [];
  for (const point of points) {
    if (!isLatLon(point)) continue;
    const last = out[out.length - 1];
    // Drop repeated points, which add nothing and confuse simplifying.
    if (!last || last[0] !== point[0] || last[1] !== point[1]) out.push(point);
  }
  return out;
};

const textOf = (parent: Element, tag: string) =>
  [...parent.children].find((child) => child.localName === tag)?.textContent?.trim() ?? "";

/** Elements by local name, whatever namespace prefix the file uses (kml:, gx:, …). */
const byName = (root: Document | Element, name: string) =>
  [...root.getElementsByTagName("*")].filter((node) => node.localName === name);

function fromKml(doc: Document): TrackFile {
  const tracks: LatLon[][] = [];
  const waypoints: TrackFile["waypoints"] = [];
  const looseVertices: LatLon[] = [];
  let firstLineName = "";

  for (const placemark of byName(doc, "Placemark")) {
    const label = textOf(placemark, "name");
    const lines = byName(placemark, "LineString");
    const gxTracks = byName(placemark, "Track");
    for (const line of lines) {
      const coordinates = byName(line, "coordinates")[0]?.textContent ?? "";
      const points = clean(
        coordinates
          .trim()
          .split(/\s+/)
          .map((tuple) => {
            const [lon, lat] = tuple.split(",").map(Number);
            return [lat, lon] as LatLon;
          }),
      );
      if (points.length > 1) tracks.push(points);
    }
    for (const track of gxTracks) {
      const points = clean(
        byName(track, "coord").map((node) => {
          const [lon, lat] = (node.textContent ?? "").trim().split(/\s+/).map(Number);
          return [lat, lon] as LatLon;
        }),
      );
      if (points.length > 1) tracks.push(points);
    }
    if ((lines.length || gxTracks.length) && label && !firstLineName) firstLineName = label;
    if (lines.length || gxTracks.length) continue;

    const point = byName(placemark, "Point")[0];
    if (!point) continue;
    const [lon, lat] = (byName(point, "coordinates")[0]?.textContent ?? "")
      .trim()
      .split(",")
      .map(Number);
    if (!isLatLon([lat, lon])) continue;
    if (label) waypoints.push({ lat, lon, label });
    else looseVertices.push([lat, lon]);
  }

  if (!tracks.length && looseVertices.length > 1) tracks.push(clean(looseVertices));
  const documentName = byName(doc, "Document")[0];
  const name = firstLineName || (documentName ? textOf(documentName, "name") : "");
  return { name, tracks, waypoints };
}

function fromGpx(doc: Document): TrackFile {
  const point = (node: Element) =>
    [Number(node.getAttribute("lat")), Number(node.getAttribute("lon"))] as LatLon;
  const tracks: LatLon[][] = [];
  // Each <trk> is one track; its segments are joined (they are pauses, not jumps).
  for (const trk of byName(doc, "trk")) {
    const points = clean(byName(trk, "trkpt").map(point));
    if (points.length > 1) tracks.push(points);
  }
  for (const rte of byName(doc, "rte")) {
    const points = clean(byName(rte, "rtept").map(point));
    if (points.length > 1) tracks.push(points);
  }
  const waypoints = byName(doc, "wpt").flatMap((node) => {
    const [lat, lon] = point(node);
    const label = textOf(node, "name");
    return isLatLon([lat, lon]) ? [{ lat, lon, label }] : [];
  });
  // Waypoints alone, unnamed: read them as a route.
  if (!tracks.length && waypoints.length > 1 && waypoints.every((w) => !w.label)) {
    tracks.push(clean(waypoints.map((w) => [w.lat, w.lon] as LatLon)));
    waypoints.length = 0;
  }
  const trk = byName(doc, "trk")[0] ?? byName(doc, "rte")[0];
  const metadata = byName(doc, "metadata")[0];
  const name = (trk && textOf(trk, "name")) || (metadata ? textOf(metadata, "name") : "");
  return { name, tracks, waypoints: waypoints.filter((w) => w.label) };
}

function fromGeoJson(json: unknown): TrackFile {
  const tracks: LatLon[][] = [];
  const waypoints: TrackFile["waypoints"] = [];
  let name = "";
  const line = (coordinates: number[][]) => {
    const points = clean(coordinates.map(([lon, lat]) => [lat, lon] as LatLon));
    if (points.length > 1) tracks.push(points);
  };
  const visit = (node: Record<string, unknown> | null | undefined, label = "") => {
    if (!node || typeof node !== "object") return;
    switch (node.type) {
      case "FeatureCollection":
        (node.features as Record<string, unknown>[]).forEach((feature) => visit(feature));
        break;
      case "Feature": {
        const properties = (node.properties ?? {}) as Record<string, unknown>;
        const featureName = String(properties.name ?? properties.title ?? "");
        const geometry = node.geometry as Record<string, unknown> | null;
        if (featureName && !name && geometry?.type !== "Point") name = featureName;
        visit(geometry, featureName);
        break;
      }
      case "GeometryCollection":
        (node.geometries as Record<string, unknown>[]).forEach((g) => visit(g, label));
        break;
      case "LineString":
        line(node.coordinates as number[][]);
        break;
      case "MultiLineString":
        (node.coordinates as number[][][]).forEach(line);
        break;
      case "Point": {
        const [lon, lat] = node.coordinates as number[];
        if (label && isLatLon([lat, lon])) waypoints.push({ lat, lon, label });
        break;
      }
    }
  };
  visit(json as Record<string, unknown>);
  return { name, tracks, waypoints };
}

/** The first .kml file inside a KMZ (a zip), unpacked with the browser's own inflater. */
export async function unzipKml(data: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(data);
  const view = new DataView(data);
  // The end-of-central-directory record sits in the last 64 KB.
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65_557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new Error("Not a KMZ file");
  const count = view.getUint16(end + 10, true);
  let entry = view.getUint32(end + 16, true);
  const decoder = new TextDecoder();
  const candidates: { name: string; method: number; size: number; offset: number }[] = [];
  for (let n = 0; n < count; n++) {
    if (view.getUint32(entry, true) !== 0x02014b50) break;
    const method = view.getUint16(entry + 10, true);
    const size = view.getUint32(entry + 20, true);
    const nameLength = view.getUint16(entry + 28, true);
    const extraLength = view.getUint16(entry + 30, true);
    const commentLength = view.getUint16(entry + 32, true);
    const offset = view.getUint32(entry + 42, true);
    const name = decoder.decode(bytes.subarray(entry + 46, entry + 46 + nameLength));
    if (/\.kml$/i.test(name)) candidates.push({ name, method, size, offset });
    entry += 46 + nameLength + extraLength + commentLength;
  }
  // doc.kml is the convention; otherwise the first KML file.
  const file = candidates.find((c) => /(^|\/)doc\.kml$/i.test(c.name)) ?? candidates[0];
  if (!file) throw new Error("No KML inside this KMZ");
  const local = file.offset;
  const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
  const raw = bytes.subarray(start, start + file.size);
  if (file.method === 0) return decoder.decode(raw);
  if (file.method !== 8) throw new Error("Unsupported compression in this KMZ");
  const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Response(stream).text();
}

/** Reads text that is GPX, KML or GeoJSON. */
export function parseTrackText(text: string): TrackFile {
  const trimmed = text.trim().replace(/^\uFEFF/, "");
  if (trimmed.startsWith("{")) return fromGeoJson(JSON.parse(trimmed));
  const doc = new DOMParser().parseFromString(trimmed, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) {
    throw new Error("Not a GPX, KML or GeoJSON file");
  }
  const root = doc.documentElement.localName;
  return root === "gpx" ? fromGpx(doc) : fromKml(doc);
}

/** Reads a dropped or chosen file; KMZ is recognised by its zip signature. */
export async function parseTrackFile(file: Blob): Promise<TrackFile> {
  const data = await file.arrayBuffer();
  const head = new Uint8Array(data.slice(0, 4));
  const isZip = head[0] === 0x50 && head[1] === 0x4b && head[2] === 3 && head[3] === 4;
  const text = isZip ? await unzipKml(data) : new TextDecoder().decode(data);
  const result = parseTrackText(text);
  if (!result.tracks.length) throw new Error("No track found in this file");
  return result;
}
