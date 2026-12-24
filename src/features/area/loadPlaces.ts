/** Every place Overture Maps knows of in a square. */
import { features, loadTiles } from "@/features/city/overture";
import { plateToLonLat, type PlateBounds } from "@/features/plate/geo";
import type { RawPlace } from "./mainPlaces";

const brandOf = (json: unknown): string => {
  try {
    return (JSON.parse(String(json)) as { names?: { primary?: string } }).names?.primary ?? "";
  } catch {
    return "";
  }
};

export async function loadPlaces(bounds: PlateBounds): Promise<RawPlace[]> {
  const places = new Map<string, RawPlace>();
  for (const [feature, tile] of features(await loadTiles("places", bounds), "place")) {
    const { id, confidence, taxonomy, basic_category, operating_status, brand } =
      feature.properties;
    const name = String(feature.properties["@name"] ?? "");
    if (!name || (operating_status && operating_status !== "open")) continue;
    const [[point]] = feature.loadGeometry();
    const [lon, lat] = plateToLonLat(bounds, ...tile.place(point.x, point.y));
    places.set(String(id), {
      id: String(id),
      name,
      category: String(basic_category ?? ""),
      taxonomy: String(taxonomy ?? ""),
      brand: brand ? brandOf(brand) : "",
      sure: Number(confidence) || 0,
      lat,
      lon,
    });
  }
  return [...places.values()];
}
