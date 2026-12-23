/**
 * Borders a city can be cut to. Cambodia's districts and communes come from the
 * Public Data Bot (scripts/generate-city-areas.py), the rest of the world from
 * OpenStreetMap.
 */
import { latToY, lonToX, plateBounds, xToLon, yToLat, type PlateBounds } from "../plate/geo";
import { sourceById } from "../plate/elevationSources";
import { boxOf, decodeRing, loadPlace, type FoundPlace } from "../relief/places";
import { once } from "../relief/cambodia";
import { MOST_KM, type Spot } from "./citySettings";
import type { Shape } from "./shape";

type Detail = 0 | 1;
interface AreaFile {
  districts: [id: string, en: string, km: string, detail: Detail, rings: string[]][];
  communes: [
    id: string,
    district: string,
    en: string,
    km: string,
    detail: Detail,
    rings: string[],
  ][];
}

const files = new Map<string, () => Promise<AreaFile>>();
/** One province's districts and communes; `province` is a number, as in KH-12. */
export function loadAreas(province: string): Promise<AreaFile> {
  let load = files.get(province);
  if (!load) files.set(province, (load = once<AreaFile>(`/borders/KH-areas/${province}.json`)));
  return load();
}
export const provinceOf = (area: string) => String(Number(area.slice(3, 5)));

export interface Site {
  bounds: PlateBounds;
  shape: Shape;
  /** The border is only roughly known. */
  rough: boolean;
}

type Rings = [number, number][][];
/** Fine enough to follow a street corner. */
const OSM_DETAIL = 0.00005;

async function ringsOf(area: string): Promise<{ rings: Rings; rough: boolean }> {
  if (!area.startsWith("KH-")) {
    return { rings: (await loadPlace(area, undefined, OSM_DETAIL)).rings, rough: false };
  }
  const file = await loadAreas(provinceOf(area));
  const district = file.districts.find(([id]) => id === area);
  const commune = file.communes.find(([id]) => id === area);
  const [detail, rings] = district
    ? [district[3], district[4]]
    : commune
      ? [commune[4], commune[5]]
      : [0, []];
  if (!rings.length) throw new Error("no-border");
  return { rings: rings.map((ring) => decodeRing(ring, 5)), rough: !detail };
}

const MARGIN = 1.02;
const EARTH_KM = 40_075.016686;

function squareAround(rings: Rings): PlateBounds {
  const [west, south, east, north] = boxOf(rings.flat());
  const [x0, x1, y0, y1] = [lonToX(west), lonToX(east), latToY(north), latToY(south)];
  const lat = yToLat((y0 + y1) / 2);
  const span = Math.max(x1 - x0, y1 - y0) * MARGIN;
  return plateBounds(lat, xToLon((x0 + x1) / 2), span * EARTH_KM * Math.cos((lat * Math.PI) / 180));
}

export async function siteOf(spot: Spot, sizeKm: number): Promise<Site> {
  if (!spot.area) {
    return { bounds: plateBounds(spot.lat, spot.lon, sizeKm), shape: [], rough: false };
  }
  const { rings, rough } = await ringsOf(spot.area);
  const bounds = squareAround(rings);
  if (bounds.sizeMeters > MOST_KM * 1000) throw new Error("too-wide");
  const span = bounds.x1 - bounds.x0;
  const shape = rings.map((ring) => {
    const [first, last] = [ring[0], ring[ring.length - 1]];
    const open = first[0] === last[0] && first[1] === last[1] ? ring.slice(0, -1) : ring;
    return open.flatMap(([lon, lat]) => [
      (lonToX(lon) - bounds.x0) / span,
      (latToY(lat) - bounds.y0) / span,
    ]);
  });
  return { bounds, shape, rough };
}

const middleOf = (rings: Rings): [lat: number, lon: number] => {
  const [west, south, east, north] = boxOf(rings.flat());
  return [(south + north) / 2, (west + east) / 2];
};

/** A district or commune as a place to show. */
export async function spotOf(area: string): Promise<Spot> {
  const file = await loadAreas(provinceOf(area));
  const district = file.districts.find(([id]) => id === area);
  const commune = file.communes.find(([id]) => id === area);
  const { rings } = await ringsOf(area);
  const [lat, lon] = middleOf(rings);
  const [name, nameKm] = district ? [district[1], district[2]] : [commune![2], commune![3]];
  return { name, nameKm, area, lat, lon };
}

export function spotFound({ place, rings, label }: FoundPlace): Spot {
  const [lat, lon] = middleOf(rings);
  return {
    name: place.name || label,
    nameKm: place.nameKm ?? place.name,
    area: place.id,
    lat,
    lon,
  };
}

/** About how wide a border is, in km. */
export const widthOf = (rings: Rings) => squareAround(rings).sizeMeters / 1000;

export const widthOfArea = async (area: string) => widthOf((await ringsOf(area)).rings);

/** Samples per side of the ground a city is loaded with. */
export const GROUND_CELLS = 256;

/** Laser survey in the United States, the best worldwide radar elsewhere. */
export const groundSource = (bounds: PlateBounds): string =>
  sourceById("usgs3dep")?.covers(bounds) ? "usgs3dep" : "copernicus";
