/** The places near what a design is about, from open data. */
import { useEffect, useMemo, useState } from "react";
import { loadPlaces } from "@/features/area/loadPlaces";
import {
  distanceText,
  firstChoice,
  isItself,
  mainPlaces,
  rivalKind,
  type RawPlace,
} from "@/features/area/mainPlaces";
import { plateBounds } from "@/features/plate/geo";
import { onMap } from "./drawDesign";
import type { Design, Near } from "./model";

const MOST = 8;

export function useNear(design: Design, lang: "en" | "km") {
  const { lat, lon, radius, place, near } = design;
  const wanted = design.items.some(({ type }) => type === "map" || type === "list");
  const key = `${lat},${lon},${radius}`;
  const [found, setFound] = useState<{ key: string; places: RawPlace[] | null } | null>(null);
  useEffect(() => {
    if (!wanted) return;
    let cancelled = false;
    loadPlaces(plateBounds(lat, lon, radius * 2))
      .then((places) => !cancelled && setFound({ key, places }))
      .catch(() => !cancelled && setFound({ key, places: null }));
    return () => {
      cancelled = true;
    };
  }, [wanted, key, lat, lon, radius]);
  const raw = found?.key === key ? found.places : undefined;

  const offered = useMemo(
    () =>
      raw
        ? mainPlaces(raw, { lat, lon }, radius * 1000, lang).filter(
            ({ name, metres }) => !isItself(name, metres, place),
          )
        : [],
    [raw, lat, lon, radius, lang, place],
  );
  const first = useMemo(() => {
    const rivals = raw ? rivalKind(raw, { lat, lon }, place) : undefined;
    const about = { lat, lon, radius } as Design;
    return firstChoice(
      offered.filter(({ kind }) => kind !== rivals),
      (its) => onMap(about, { w: 1000, h: 1000 }, its.lat, its.lon),
      MOST,
    );
  }, [offered, raw, lat, lon, radius, place]);

  const isOn = (id: string) => near[id]?.on ?? first.has(id);
  const chosen: Near[] = offered
    .filter(({ id }) => isOn(id))
    .sort((a, b) => a.metres - b.metres)
    .map(({ metres, ...its }) => ({
      ...its,
      name: near[its.id]?.name ?? its.name,
      far: distanceText(metres),
    }));
  return { offered, chosen, isOn, state: raw === undefined ? "loading" : raw ? "ready" : "failed" };
}
