/** Plays the way to the shop: the camera flies or drives along it, saying where it is. */
import { useEffect, useRef, useState, type RefObject } from "react";
import maplibregl from "maplibre-gl";
import { Pause, Play, Square } from "lucide-react";
import { useI18n } from "@/context/i18n/context";
import { bearing, guide, measure, pointAt, type Road, type Turn } from "./tour";

const VIEWS = {
  fly: { zoom: 16.8, pitch: 55, low: 0 },
  drive: { zoom: 18.4, pitch: 72, low: 0.4 },
} as const;

const ARROWS: Record<Turn, string> = {
  start: "↑",
  straight: "↑",
  left: "←",
  right: "→",
  back: "↓",
  arrive: "●",
};

interface ShopTourProps {
  mapRef: RefObject<maplibregl.Map | null>;
  road: Road;
  shopName: string;
  /** The camera's tilt to go back to afterwards. */
  pitch: number;
  playing: boolean;
  onPlaying: (playing: boolean) => void;
}

export default function ShopTour({
  mapRef,
  road,
  shopName,
  pitch,
  playing,
  onPlaying,
}: ShopTourProps) {
  const { t } = useI18n();
  const [mode, setMode] = useState<keyof typeof VIEWS>("fly");
  const [paused, setPaused] = useState(false);
  const [said, setSaid] = useState<ReturnType<typeof guide> | null>(null);
  const travelled = useRef(0);
  const heading = useRef<number | null>(null);

  const stop = () => {
    onPlaying(false);
    setPaused(false);
    setSaid(null);
    travelled.current = 0;
    heading.current = null;
    const map = mapRef.current;
    if (!map) return;
    const box = road.points.reduce((b, p) => b.extend(p), new maplibregl.LngLatBounds());
    // Tilted back at once: ShopMap would otherwise do it, and stop the move to the whole way.
    map.jumpTo({ pitch, bearing: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 } });
    map.fitBounds(box, { padding: 90, maxZoom: 17, pitch, duration: 800 });
  };

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !playing) return;
    const marks = measure(road.points);
    const total = marks[marks.length - 1]!;
    // A short way is not rushed and a long one does not drag: 15 to 60 seconds.
    const speed = total / Math.min(60, Math.max(15, total / 25));
    const view = VIEWS[mode];
    const dot = document.createElement("div");
    dot.className = "shop-rider";
    const rider = new maplibregl.Marker({ element: dot })
      .setLngLat(pointAt(road.points, marks, travelled.current))
      .addTo(map);
    let frame = 0;
    let last: number | undefined;
    const draw = (time: number) => {
      const passed = last === undefined ? 0 : Math.min(0.1, (time - last) / 1000);
      last = time;
      if (!paused) travelled.current = Math.min(total, travelled.current + passed * speed);
      const at = travelled.current;
      const here = pointAt(road.points, marks, at);
      // Looking a little ahead, and turning gently, keeps corners from jerking.
      const ahead = pointAt(road.points, marks, Math.min(total, at + 35));
      if (at < total - 1) {
        const wanted = bearing(here, ahead);
        const old = heading.current ?? wanted;
        const swing = ((wanted - old + 540) % 360) - 180;
        heading.current = old + swing * Math.min(1, passed * 3);
      }
      rider.setLngLat(here);
      map.jumpTo({
        center: here,
        zoom: view.zoom,
        pitch: view.pitch,
        bearing: heading.current ?? 0,
        padding: { top: map.getContainer().clientHeight * view.low, bottom: 0, left: 0, right: 0 },
      });
      setSaid(guide(road, total, at));
      if (at < total) frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      rider.remove();
    };
  }, [mapRef, road, mode, paused, playing]);

  // A new way ends the tour of the old one.
  useEffect(
    () => () => {
      travelled.current = 0;
      heading.current = null;
      onPlaying(false);
      mapRef.current?.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
    },
    [mapRef, road, onPlaying],
  );

  const arrived = said?.turn === "arrive" && said.ahead < 1;
  const turnText = said && t(`shop.turn.${said.turn}`);

  return (
    <>
      {playing && said && (
        <div className="shop-guide" role="status">
          {arrived ? (
            <strong>
              {t("shop.arrived")} {shopName}
            </strong>
          ) : (
            <>
              <strong>
                <span aria-hidden="true">{ARROWS[said.turn]}</span> {turnText}
                {said.onto && ` · ${said.onto}`}
              </strong>
              <span className="shop-guide__ahead">{Math.round(said.ahead / 10) * 10} m</span>
              {said.street && <span className="shop-guide__street">{said.street}</span>}
            </>
          )}
        </div>
      )}
      <div className="shop-tour">
        {playing ? (
          <>
            {!arrived && (
              <button
                type="button"
                onClick={() => setPaused(!paused)}
                aria-label={t(paused ? "shop.play" : "shop.pause")}
              >
                {paused ? <Play size={20} /> : <Pause size={20} />}
              </button>
            )}
            <button type="button" onClick={stop} aria-label={t("shop.stop")}>
              <Square size={20} />
            </button>
          </>
        ) : (
          <button type="button" onClick={() => onPlaying(true)}>
            <Play size={20} /> {t("shop.preview")}
          </button>
        )}
        {(["fly", "drive"] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={mode === value}
            onClick={() => setMode(value)}
          >
            {t(`shop.mode.${value}`)}
          </button>
        ))}
      </div>
    </>
  );
}
