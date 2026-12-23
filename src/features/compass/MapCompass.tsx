import { useEffect, useState } from "react";
import { useI18n } from "@/context/i18n/context";
import NorthNeedle from "./NorthNeedle";
import "@/styles/compass.css";

export interface Turning {
  /** Reports the direction of north after every drawing. */
  setOnTurn(report: ((angle: number) => void) | null): void;
  faceNorth(): void;
}

/** Shows where north is as the map turns; a tap brings it back to the top. */
export default function MapCompass({ scene }: { scene: Turning | null }) {
  const { t } = useI18n();
  const [angle, setAngle] = useState(0);
  useEffect(() => {
    scene?.setOnTurn(setAngle);
    return () => scene?.setOnTurn(null);
  }, [scene]);
  if (!scene) return null;
  return (
    <button
      type="button"
      className="map-compass"
      aria-label={t("map.resetToNorth")}
      title={t("map.resetToNorth")}
      onClick={() => scene.faceNorth()}
    >
      <svg viewBox="-1 -1 2 2" aria-hidden="true">
        <NorthNeedle angle={angle} />
      </svg>
    </button>
  );
}
