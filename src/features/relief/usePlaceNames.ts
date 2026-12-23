import { useEffect, useMemo, useState } from "react";
import { foundPlace, loadPlaces, type ReliefPlace } from "./places";

/** Places by id: the ones that ship with the app, and any found on OpenStreetMap. */
export function usePlaces() {
  const [places, setPlaces] = useState<ReliefPlace[]>([]);
  useEffect(() => {
    loadPlaces().then(setPlaces, () => undefined);
  }, []);
  const byId = useMemo(() => new Map(places.map((place) => [place.id, place])), [places]);
  return { places, byId, placeOf: (id: string) => byId.get(id) ?? foundPlace(id) };
}
