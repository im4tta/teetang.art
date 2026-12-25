/**
 * Google Street View along the way, with a small Google map of where that is.
 * Google does not allow its street pictures beside another company's map, so
 * this covers ours for as long as it is open.
 */
import { useState } from "react";
import { ExternalLink, RotateCcw, RotateCw, StepBack, StepForward } from "lucide-react";
import { useI18n } from "@/context/i18n/context";
import { GOOGLE_MAPS_KEY } from "@/services/config";
import type { Point } from "./tour";

const round = (heading: number) => ((Math.round(heading) % 360) + 360) % 360;
const write = ([lon, lat]: Point) => `${lat.toFixed(6)},${lon.toFixed(6)}`;

/** With a key, Google's official embeds, which cost nothing; without, the open ones. */
function streetUrl(spot: Point, heading: number) {
  return GOOGLE_MAPS_KEY
    ? `https://www.google.com/maps/embed/v1/streetview?key=${GOOGLE_MAPS_KEY}&location=${write(spot)}&heading=${round(heading)}&fov=80`
    : `https://maps.google.com/maps?q=&layer=c&cbll=${write(spot)}&cbp=11,${round(heading)},0,0,0&output=svembed`;
}

const mapUrl = (spot: Point) =>
  GOOGLE_MAPS_KEY
    ? `https://www.google.com/maps/embed/v1/place?key=${GOOGLE_MAPS_KEY}&q=${write(spot)}&zoom=17`
    : `https://maps.google.com/maps?q=${write(spot)}&z=17&output=embed`;

/** The next picture loads behind the one on show, so that a step does not flash. */
function Frames({ url, title }: { url: string; title: string }) {
  const [shown, setShown] = useState(url);
  return [...new Set([shown, url])].map((address) => (
    <iframe
      key={address}
      src={address}
      title={title}
      aria-hidden={address !== shown || undefined}
      data-waiting={address !== shown || undefined}
      onLoad={() => setShown(address)}
      referrerPolicy="strict-origin-when-cross-origin"
      allowFullScreen
    />
  ));
}

interface StreetViewProps {
  spot: Point;
  heading: number;
  miniMap: boolean;
  onStep: (steps: number) => void;
  onLook: (degrees: number) => void;
}

export default function StreetView({ spot, heading, miniMap, onStep, onLook }: StreetViewProps) {
  const { t } = useI18n();
  return (
    <div className="shop-street">
      <div className="shop-street__view">
        <Frames url={streetUrl(spot, heading)} title={t("shop.mode.street")} />
      </div>
      {miniMap && (
        <div className="shop-street__map">
          <Frames url={mapUrl(spot)} title={t("shop.miniMap")} />
        </div>
      )}
      <div className="shop-street__steps" role="group" aria-label={t("shop.walk")}>
        <button type="button" onClick={() => onLook(-45)} aria-label={t("shop.lookLeft")}>
          <RotateCcw size={20} />
        </button>
        <button type="button" onClick={() => onStep(-1)} aria-label={t("shop.stepBack")}>
          <StepBack size={20} />
        </button>
        <button type="button" onClick={() => onStep(1)} aria-label={t("shop.stepOn")}>
          <StepForward size={20} />
        </button>
        <button type="button" onClick={() => onLook(45)} aria-label={t("shop.lookRight")}>
          <RotateCw size={20} />
        </button>
        <a
          href={`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${write(spot)}&heading=${round(heading)}`}
          target="_blank"
          rel="noreferrer"
          aria-label={t("shop.go")}
        >
          <ExternalLink size={20} />
        </a>
      </div>
    </div>
  );
}
