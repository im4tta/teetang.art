/** Finds places anywhere in the world that City Layers can show. */
import type { TFunction } from "@/context/i18n/types";
import { searchLocations } from "@/services/container";
import { searchOsmPlaces } from "../relief/places";
import { spotFound, widthOf } from "./areas";
import { MOST_KM, type Spot } from "./citySettings";

export interface Found {
  spot: Spot;
  detail: string;
}
/** Fine enough for a neighbourhood's streets. */
const DETAIL = 0.00005;

/** Places with a border that fits; when there are none, points, shown as a circle. */
export async function findSpots(text: string, t: TFunction): Promise<Found[]> {
  const all = await searchOsmPlaces(text, undefined, DETAIL);
  const bordered = all
    .filter(({ rings }) => widthOf(rings) <= MOST_KM && widthOf(rings) >= 0.2)
    .map((place) => ({ spot: spotFound(place), detail: place.label }));
  if (bordered.length) return bordered;
  // A whole city too wide to show: its middle.
  const detail = t(all.length ? "city.pick.middle" : "city.pick.noBorder");
  return (await searchLocations(text, 4)).map((place) => ({
    spot: {
      name: place.shortLabel,
      nameKm: place.nameKm ?? place.shortLabel,
      lat: place.lat,
      lon: place.lon,
    },
    detail,
  }));
}
