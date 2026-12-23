import { useCallback, useSyncExternalStore } from "react";
import type { RefObject } from "react";
import type { Map as MaplibreMap } from "maplibre-gl";
import NorthNeedle from "./NorthNeedle";
import { northOfMap, northSpot } from "./north";

/** The north arrow on the poster's preview, where the export draws it. */
export default function PosterNorth({
  mapRef,
  shape,
  aspect,
  taken,
  half,
}: {
  mapRef: RefObject<MaplibreMap | null>;
  shape: string;
  /** Width over height of the whole poster. */
  aspect: number;
  taken: [number, number][];
  /** On a poster of two maps, which one. */
  half?: "left" | "right";
}) {
  const subscribe = useCallback(
    (changed: () => void) => {
      const map = mapRef.current;
      map?.on("rotate", changed);
      map?.on("pitch", changed);
      return () => {
        map?.off("rotate", changed);
        map?.off("pitch", changed);
      };
    },
    [mapRef],
  );
  const angle = useSyncExternalStore(subscribe, () =>
    mapRef.current ? northOfMap(mapRef.current) : 0,
  );
  const width = (aspect * 1000) / (half ? 2 : 1);
  const { x, y, radius } = northSpot(width, 1000, shape, taken);
  return (
    <svg
      className="poster-north"
      viewBox={`0 0 ${aspect * 1000} 1000`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <g transform={`translate(${x + (half === "right" ? width : 0)} ${y}) scale(${radius})`}>
        <circle r={1} fill="#fff" stroke="rgb(0 0 0 / 22%)" strokeWidth={0.04} />
        <NorthNeedle angle={angle} />
      </g>
    </svg>
  );
}
