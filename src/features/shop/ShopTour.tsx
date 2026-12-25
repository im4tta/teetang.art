/**
 * Plays the way to the shop: the camera flies or drives along it under the
 * real sky, or Street View walks it, and it says where it is.
 */
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import maplibregl from "maplibre-gl";
import {
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Square,
  Video,
  X,
} from "lucide-react";
import { useI18n } from "@/context/i18n/context";
import { DRAWINGS } from "@/features/design/drawings";
import { clamp } from "@/utils/geo/math";
import type { Rig } from "./film";
import FilmPanel from "./FilmPanel";
import { SHOP_COLOR } from "./ShopMap";
import MiniMap from "./MiniMap";
import RidePicker from "./RidePicker";
import StreetView from "./StreetView";
import { makeScene } from "./scene";
import type { Phone } from "./phone";
import type { Ride, ShopIcon, Spot } from "./shopLink";
import { makeSigns, type Place } from "./signs";
import { atHour, hourAt, skyAt } from "./sun";
import {
  ARROWS,
  bearing,
  guide,
  measure,
  nearestOn,
  pointAt,
  swing,
  type Point,
  type Road,
} from "./tour";

const VIEWS = {
  fly: { zoom: 16.8, pitch: 60, low: 0, ride: 44 },
  drive: { zoom: 19, pitch: 74, low: 0.4, ride: 84 },
} as const;
const MODES = ["fly", "drive", "street"] as const;
type Mode = (typeof MODES)[number];

const SPEEDS = [0.5, 1, 2, 4];
/** Metres between two Street View pictures, and seconds each is looked at. */
const STEP = 25;
const PICTURE_SECONDS = 4;

/** What the user has added to the camera of the mode. */
const STRAIGHT = { look: 0, tilt: 0, zoom: 0 };
const turned = (camera: typeof STRAIGHT, by: Partial<typeof STRAIGHT>) => ({
  look: swing(0, camera.look + (by.look ?? 0)),
  tilt: clamp(camera.tilt + (by.tilt ?? 0), -60, 12),
  zoom: clamp(camera.zoom + (by.zoom ?? 0), -3, 2),
});

/** Seconds: a short way is not rushed and a long one does not drag. */
const lasts = (total: number) => Math.min(60, Math.max(15, total / 25));

const clock = (hour: number) => {
  const minutes = Math.floor(hour * 60) % 1440;
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
};

interface ShopTourProps {
  mapRef: RefObject<maplibregl.Map | null>;
  road: Road;
  shop: Spot;
  shopName: string;
  /** On the shop's pin. */
  icon: ShopIcon;
  /** The camera's tilt to go back to afterwards. */
  pitch: number;
  playing: boolean;
  onPlaying: (playing: boolean) => void;
  ride: Ride;
  onRide: (ride: Ride) => void;
  /** The phone that leads, in place of the clock. */
  phone?: RefObject<Phone | null>;
  /** Whether a film of the way is being set up or made. */
  film: boolean;
  onFilm: (film: boolean) => void;
  /** While its pictures are being drawn nothing may change the way. */
  filming: boolean;
  onFilming: (filming: boolean) => void;
}

export default function ShopTour(props: ShopTourProps) {
  const { mapRef, road, shop, shopName, pitch, playing, onPlaying, ride, onRide, phone } = props;
  const { film, onFilm, filming, onFilming, icon } = props;
  const { t } = useI18n();
  // Led by the phone one looks along the street, as one stands in it.
  const [mode, setMode] = useState<Mode>(phone ? "drive" : "fly");
  const [reading, setReading] = useState<{
    speed: number | null;
    within: number;
    off: number;
  } | null>(null);
  const [paused, setPaused] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [camera, setCamera] = useState(STRAIGHT);
  /** The hour chosen for the sky, or nothing for the time it is there now. */
  const [hour, setHour] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [signs, setSigns] = useState(true);
  const [miniMap, setMiniMap] = useState(true);
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<Place | null>(null);
  const [full, setFull] = useState(false);
  const [at, setAt] = useState(0);
  /** The way's own heading there, without the user's look aside. */
  const [facing, setFacing] = useState(0);
  const [stage, setStage] = useState<HTMLElement | null>(null);

  const marks = useMemo(() => measure(road.points), [road]);
  const total = marks[marks.length - 1]!;
  const travelled = useRef(0);
  const heading = useRef<number | null>(null);
  /** Where the traveller is drawn, on its way to the phone's last spot. */
  const stand = useRef<Point | null>(null);
  const live = useRef({ paused, speed, camera, signs, time: now, road, phone });
  const scene = useRef<ReturnType<typeof makeScene> | null>(null);
  const model = useRef<{ light: (night: boolean) => void } | null>(null);
  const houses = useRef<ReturnType<(typeof import("./town"))["addTown"]> | null>(null);

  const rig = useRef<Rig | null>(null);

  const time = hour === null ? now : atHour(now, shop.lon, hour);
  useEffect(() => {
    live.current = { paused, speed, camera, signs, time, road, phone };
  });

  const seek = (metres: number) => {
    travelled.current = clamp(metres, 0, total);
    heading.current = null;
    setAt(travelled.current);
  };
  const leave = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    setPaused(false);
    setOpen(false);
    setPlace(null);
    setCamera(STRAIGHT);
    seek(0);
  };

  const stop = () => {
    onPlaying(false);
    onFilm(false);
    leave();
    const map = mapRef.current;
    if (!map) return;
    const box = road.points.reduce((b, p) => b.extend(p), new maplibregl.LngLatBounds());
    // Once the page has its own shape again, which on a phone the tour had filled.
    requestAnimationFrame(() => {
      if (mapRef.current !== map) return;
      map.resize();
      // Tilted back at once: ShopMap would otherwise do it, and stop the move to the whole way.
      map.jumpTo({ pitch, bearing: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 } });
      map.fitBounds(box, { padding: 90, maxZoom: 17, pitch, duration: 800 });
    });
  };

  // Built houses take the place of the plain blocks once they have come, and stay for the whole tour.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !playing) return;
    let gone = false;
    import("./town")
      .then(({ addTown }) => {
        if (gone) return;
        const [lon, lat] = live.current.road.points[0]!;
        houses.current = addTown(map, [lon, lat]);
        houses.current.light(skyAt(live.current.time, lat, lon));
      })
      .catch(() => undefined);
    return () => {
      gone = true;
      houses.current?.remove();
      houses.current = null;
    };
  }, [mapRef, playing]);

  // The way travelled in the 3D map.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !playing || mode === "street") return;
    const pace = total / lasts(total);
    const view = VIEWS[mode];
    const made = makeScene(map, mode === "drive");
    scene.current = made;
    made.setTime(live.current.time);
    // The credits fold up to their button, as they do once a map is moved by hand.
    map
      .getContainer()
      .querySelector(".maplibregl-compact-show")
      ?.classList.remove("maplibregl-compact-show");
    const boards = makeSigns(map, road.points, marks, setPlace);

    // A plain dot until the model has come, or for good when it cannot.
    const dot = document.createElement("div");
    dot.className = "shop-rider";
    const rider = new maplibregl.Marker({ element: dot })
      .setLngLat(pointAt(road.points, marks, travelled.current))
      .addTo(map);
    let vehicle: ReturnType<(typeof import("./rides"))["addRide"]> | null = null;
    let gone = false;
    import("./rides")
      .then(({ addRide }) => {
        if (gone) return;
        vehicle = addRide(map, ride, view.ride);
        vehicle.light(made.setTime(live.current.time).sun.altitude < -4);
        model.current = vehicle;
        rider.remove();
      })
      .catch(() => undefined);

    let frame = 0;
    let last: number | undefined;
    let told = 0;
    const move = (passed: number, going: boolean, ratio?: number) => {
      const { phone, speed: times, camera: user } = live.current;
      if (going) travelled.current = Math.min(total, travelled.current + passed * pace * times);
      const metres = travelled.current;
      const leader = phone?.current;
      let here = pointAt(road.points, marks, metres);
      if (leader?.fix) {
        const { at: near, off } = nearestOn(road.points, marks, leader.fix.spot);
        travelled.current = near;
        // Near the way one is on it: GPS wanders by some metres.
        const on = off < Math.max(25, Math.min(60, leader.fix.within));
        const aim = on ? pointAt(road.points, marks, near) : leader.fix.spot;
        const old = stand.current ?? aim;
        const part =
          Math.hypot(aim[0] - old[0], aim[1] - old[1]) > 0.002 ? 1 : 1 - Math.exp(-passed * 2);
        here = [old[0] + (aim[0] - old[0]) * part, old[1] + (aim[1] - old[1]) * part];
        stand.current = here;
      }
      // Looking a little ahead, and turning gently, keeps corners from jerking.
      const ahead = pointAt(road.points, marks, Math.min(total, metres + 35));
      const wanted = leader?.heading ?? (metres < total - 1 ? bearing(here, ahead) : null);
      const old =
        heading.current ?? wanted ?? bearing(pointAt(road.points, marks, total - 20), here);
      heading.current =
        wanted === null
          ? old
          : old + swing(old, wanted) * Math.min(1, passed * (phone ? 6 : 3 * times));
      rider.setLngLat(here);
      vehicle?.move(here, heading.current);
      map.jumpTo({
        center: here,
        zoom: view.zoom + user.zoom,
        pitch: clamp(view.pitch + user.tilt, 0, 84),
        bearing: heading.current + user.look,
        padding: { top: map.getContainer().clientHeight * view.low, bottom: 0, left: 0, right: 0 },
      });
      return { here, facing: heading.current, air: made.draw(ratio) };
    };
    const draw = (stamp: number) => {
      const passed = last === undefined ? 0 : Math.min(0.1, (stamp - last) / 1000);
      last = stamp;
      const { phone, paused: still, signs: shown } = live.current;
      const { here, facing: faced } = move(passed, !still && !phone);
      const leader = phone?.current;
      if (stamp - told > 120) {
        told = stamp;
        setAt(travelled.current);
        setFacing(faced);
        if (leader?.fix) {
          const { speed, within, spot } = leader.fix;
          setReading({ speed, within, off: nearestOn(road.points, marks, spot).off });
        }
        boards.update(travelled.current, shown);
        void houses.current?.around(here);
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);

    // A film is made picture by picture, however long each one takes.
    rig.current = {
      begin() {
        cancelAnimationFrame(frame);
        const before = travelled.current;
        travelled.current = 0;
        heading.current = null;
        return () => {
          houses.current?.freeze(null);
          travelled.current = before;
          heading.current = null;
          last = undefined;
          if (!gone) frame = requestAnimationFrame(draw);
        };
      },
      move(passed, going, ratio) {
        const moved = move(passed, going, ratio);
        return { ...moved, at: travelled.current };
      },
      ready: () => Boolean(vehicle && houses.current),
      async build(here) {
        await houses.current?.around(here);
        return !houses.current?.busy();
      },
      freeze: (time) => houses.current?.freeze(time),
      signs(at) {
        boards.update(at, live.current.signs);
        return boards.standing();
      },
    };

    // Dragging looks round, and the wheel or two fingers come nearer.
    const surface = map.getCanvasContainer();
    const gestures = [
      map.dragPan,
      map.dragRotate,
      map.scrollZoom,
      map.touchZoomRotate,
      map.touchPitch,
      map.doubleClickZoom,
      map.keyboard,
    ];
    gestures.forEach((gesture) => gesture.disable());
    const fingers = new Map<number, { x: number; y: number }>();
    const span = () => {
      const [a, b] = [...fingers.values()];
      return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    };
    const drag = (event: PointerEvent) => {
      const old = fingers.get(event.pointerId);
      if (!old) return;
      const before = span();
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (fingers.size > 1) {
        const zoom = before && span() ? Math.log2(span() / before) : 0;
        setCamera((camera) => turned(camera, { zoom }));
      } else {
        const by = { look: (old.x - event.clientX) * 0.25, tilt: (event.clientY - old.y) * -0.12 };
        setCamera((camera) => turned(camera, by));
      }
    };
    const down = (event: PointerEvent) => {
      if (event.target instanceof Element && event.target.closest("button")) return;
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    };
    const up = (event: PointerEvent) => void fingers.delete(event.pointerId);
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      setCamera((camera) => turned(camera, { zoom: clamp(-event.deltaY / 400, -0.4, 0.4) }));
    };
    surface.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", drag);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    surface.addEventListener("wheel", wheel, { passive: false });

    return () => {
      gone = true;
      rig.current = null;
      cancelAnimationFrame(frame);
      surface.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", drag);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      surface.removeEventListener("wheel", wheel);
      gestures.forEach((gesture) => gesture.enable());
      rider.remove();
      vehicle?.remove();
      boards.remove();
      made.restore();
      scene.current = null;
      model.current = null;
    };
  }, [mapRef, road, marks, total, mode, playing, ride]);

  // Street View belongs to Google and cannot be filmed.
  if (film && mode === "street" && playing) setMode("drive");

  // The same way in Street View goes from picture to picture.
  useEffect(() => {
    if (!playing || mode !== "street" || !phone) return;
    // Pictures change by whole steps and turns, not with every tremble.
    const timer = window.setInterval(() => {
      const { fix, heading: faced } = phone.current ?? {};
      if (!fix) return;
      const { at: near, off } = nearestOn(road.points, marks, fix.spot);
      setAt((old) => (Math.abs(near - old) > STEP / 2 ? near : old));
      if (faced != null) setFacing((old) => (Math.abs(swing(old, faced)) > 4 ? faced : old));
      travelled.current = near;
      setReading({ speed: fix.speed, within: fix.within, off });
    }, 500);
    return () => window.clearInterval(timer);
  }, [playing, mode, phone, road, marks]);

  useEffect(() => {
    if (!playing || mode !== "street" || paused || phone) return;
    const timer = window.setInterval(
      () => {
        travelled.current = Math.min(total, travelled.current + STEP);
        setAt(travelled.current);
        if (travelled.current >= total) setPaused(true);
      },
      (PICTURE_SECONDS * 1000) / speed,
    );
    return () => window.clearInterval(timer);
  }, [playing, mode, paused, phone, speed, total]);

  // A phone that leads, or makes a film, must not fall asleep.
  const awake = Boolean(phone) || filming;
  useEffect(() => {
    if (!playing || !awake || !("wakeLock" in navigator)) return;
    let gone = false;
    let lock: WakeLockSentinel | undefined;
    const hold = () => {
      if (document.visibilityState !== "visible") return;
      navigator.wakeLock.request("screen").then(
        (held) => (gone ? void held.release() : (lock = held)),
        () => undefined,
      );
    };
    hold();
    document.addEventListener("visibilitychange", hold);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", hold);
      void lock?.release();
    };
  }, [playing, awake]);

  // Some iPhone browsers lay the page under the clock without saying so.
  useEffect(() => {
    if (!playing || !stage || !/iPhone/.test(navigator.userAgent)) return;
    const measure = () => {
      const { height } = window.screen;
      const under = height >= 812 && window.innerHeight >= height - 20;
      stage.style.setProperty("--clock", under ? "54px" : "0px");
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [playing, stage]);

  // The sky follows the clock, or the hour that was chosen.
  useEffect(() => {
    if (!playing || filming) return;
    const timer = window.setInterval(() => setNow(Date.now()), 20_000);
    return () => window.clearInterval(timer);
  }, [playing, filming]);
  useEffect(() => {
    const sky = scene.current?.setTime(time);
    if (!sky) return;
    model.current?.light(sky.sun.altitude < -4);
    houses.current?.light(sky);
  }, [time]);

  useEffect(() => {
    const changed = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", changed);
    return () => document.removeEventListener("fullscreenchange", changed);
  }, []);

  useEffect(() => {
    if (!playing || filming) return;
    const press = (event: KeyboardEvent) => {
      if (event.target instanceof Element && event.target.closest("input, button, a, select"))
        return;
      const by = { ArrowUp: STEP, ArrowDown: -STEP }[event.key];
      const look = { ArrowLeft: -15, ArrowRight: 15 }[event.key];
      if (event.key === " ") setPaused((old) => !old);
      else if (by) {
        travelled.current = clamp(travelled.current + by, 0, total);
        setAt(travelled.current);
      } else if (look) setCamera((camera) => turned(camera, { look }));
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [playing, filming, total]);

  // A new way ends the tour of the old one.
  useEffect(
    () => () => {
      travelled.current = 0;
      // A phone that left the way goes on along the new one.
      if (live.current.phone?.current) return;
      heading.current = null;
      onPlaying(false);
      mapRef.current?.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
    },
    [mapRef, road, onPlaying],
  );

  if (!playing) {
    return (
      <div className="shop-tour">
        <button type="button" className="shop-tour__start" onClick={() => onPlaying(true)}>
          <Play size={20} /> {t("shop.preview")}
        </button>
      </div>
    );
  }

  const said = guide(road, total, at);
  // Past its end the nearest point of the way is the shop, however far off that is.
  const astray = Boolean(phone && reading && reading.off > Math.max(40, reading.within));
  const arrived = said.turn === "arrive" && said.ahead < (phone ? 25 : 1) && !astray;
  const spot = pointAt(road.points, marks, at);
  // At the end of the way Street View turns to the shop's door.
  const door: Point = [shop.lon, shop.lat];
  const onward = arrived ? door : pointAt(road.points, marks, Math.min(total, at + 15));
  const wayFacing =
    (onward[0] === spot[0] && onward[1] === spot[1]) || phone ? facing : bearing(spot, onward);
  const winds = t("shop.winds").split(" ");
  const shownHour = hour ?? hourAt(now, shop.lon);

  const choose = (value: Mode) => {
    setMode(value);
    setPlace(null);
    if (value === "street") onFilm(false);
    // Each picture is for looking at: it goes on when asked to.
    if (value === "street") {
      setPaused(true);
      setCamera((old) => ({ ...old, look: 0 }));
    }
  };

  return (
    <div
      className="shop-ride-on"
      data-mode={mode}
      ref={(element) => setStage(element?.parentElement ?? null)}
    >
      {mode === "street" && (
        <StreetView
          spot={spot}
          heading={wayFacing + camera.look}
          miniMap={miniMap}
          onStep={(steps) => seek(at + steps * STEP)}
          onLook={(look) => setCamera((old) => turned(old, { look }))}
        />
      )}
      {mode !== "street" && miniMap && (
        <MiniMap
          points={road.points}
          spot={spot}
          heading={facing + camera.look}
          label={t("shop.miniMap")}
        />
      )}

      <div className="shop-guide" role="status">
        {arrived ? (
          <strong>
            {t("shop.arrived")} {shopName}
          </strong>
        ) : (
          <>
            {astray ? (
              <strong>{t("shop.astray")}</strong>
            ) : (
              <>
                {" "}
                <strong>
                  <span aria-hidden="true">{ARROWS[said.turn]}</span> {t(`shop.turn.${said.turn}`)}
                  {said.onto && ` · ${said.onto}`}
                </strong>
                <span className="shop-guide__ahead">{Math.round(said.ahead / 10) * 10} m</span>
              </>
            )}{" "}
            {said.street && !astray && <span className="shop-guide__street">{said.street}</span>}
            {phone && reading && (
              <span className="shop-guide__street">
                {Math.round(Math.max(0, reading.speed ?? 0) * 3.6)} km/h · GPS ±
                {Math.round(reading.within)} m
              </span>
            )}
          </>
        )}
      </div>

      {mode !== "street" && (
        <button
          type="button"
          className="shop-compass"
          onClick={() => setCamera({ ...camera, look: 0 })}
          aria-label={`${t("shop.compass")}: ${Math.round((facing + camera.look + 720) % 360)}°`}
        >
          <svg
            viewBox="0 0 44 44"
            style={{ rotate: `${-facing - camera.look}deg` }}
            aria-hidden="true"
          >
            <path d="m22 5 6 17H16Z" fill="#d23f31" />
            <path d="m22 39 6-17H16Z" fill="#8b8f96" />
          </svg>
          <span>{winds[Math.round(((facing + camera.look + 720) % 360) / 45) % 8]}</span>
        </button>
      )}

      {place && mode !== "street" && (
        <div className="shop-place" role="dialog" aria-label={place.name}>
          <strong>{place.name}</strong>
          <button
            type="button"
            onClick={() => {
              seek(nearestOn(road.points, marks, place.spot).at);
              choose("street");
            }}
          >
            {t("shop.mode.street")}
          </button>
          <a
            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${place.name} ${place.spot[1].toFixed(5)},${place.spot[0].toFixed(5)}`)}`}
            target="_blank"
            rel="noreferrer"
          >
            Google Maps
          </a>
          <button type="button" onClick={() => setPlace(null)} aria-label={t("shop.close")}>
            <X size={18} />
          </button>
        </div>
      )}

      {open && !film && (
        <div className="shop-settings" role="dialog" aria-label={t("shop.settings")}>
          <div className="shop-settings__row">
            <strong>{t("shop.sky")}</strong>
            <span>{clock(shownHour)}</span>
            <button type="button" aria-pressed={hour === null} onClick={() => setHour(null)}>
              {t("shop.now")}
            </button>
          </div>
          <input
            type="range"
            aria-label={t("shop.sky")}
            aria-valuetext={clock(shownHour)}
            min={0}
            max={23.75}
            step={0.25}
            value={shownHour}
            onChange={(event) => setHour(Number(event.target.value))}
          />
          <strong>{t("shop.ride")}</strong>
          <RidePicker value={ride} onChange={onRide} />
          <div className="shop-settings__row">
            <strong>{t("shop.camera")}</strong>
            <button type="button" onClick={() => setCamera(STRAIGHT)}>
              <RotateCcw size={16} /> {t("shop.cameraBack")}
            </button>
          </div>
          {(
            [
              ["zoom", -3, 2, 0.1],
              ["tilt", -60, 12, 1],
              ["look", -180, 180, 5],
            ] as const
          ).map(([key, min, max, step]) => (
            <label key={key} className="shop-settings__slide">
              <span>{t(`shop.camera.${key}`)}</span>
              <input
                type="range"
                min={min}
                max={max}
                step={step}
                value={camera[key]}
                onChange={(event) => setCamera({ ...camera, [key]: Number(event.target.value) })}
              />
            </label>
          ))}
          {(
            [
              ["shop.signs", signs, setSigns],
              ["shop.miniMap", miniMap, setMiniMap],
            ] as const
          ).map(([label, on, set]) => (
            <label key={label} className="shop-settings__check">
              <input type="checkbox" checked={on} onChange={(event) => set(event.target.checked)} />
              {t(label)}
            </label>
          ))}
        </div>
      )}

      <div className="shop-tour shop-tour--on">
        {!phone && (
          <>
            {" "}
            <input
              type="range"
              className="shop-tour__line"
              aria-label={t("shop.along")}
              aria-valuetext={`${Math.round(at)} m`}
              min={0}
              max={Math.ceil(total)}
              value={at}
              onChange={(event) => seek(Number(event.target.value))}
            />
            {arrived ? (
              <button
                type="button"
                onClick={() => {
                  seek(0);
                  setPaused(mode === "street");
                }}
                aria-label={t("shop.again")}
              >
                <RotateCcw size={20} />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setPaused(!paused)}
                aria-label={t(paused ? "shop.play" : "shop.pause")}
              >
                {paused ? <Play size={20} /> : <Pause size={20} />}
              </button>
            )}
          </>
        )}{" "}
        <button type="button" onClick={stop} aria-label={t("shop.stop")}>
          <Square size={20} />
        </button>
        {!phone && (
          <button
            type="button"
            onClick={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]!)}
            aria-label={`${t("shop.speed")} ${speed}×`}
          >
            {speed}×
          </button>
        )}{" "}
        {MODES.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={mode === value}
            onClick={() => choose(value)}
          >
            {t(`shop.mode.${value}`)}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={open}
          onClick={() => {
            setOpen(!open);
            onFilm(false);
          }}
          aria-label={t("shop.settings")}
        >
          <SlidersHorizontal size={20} />
        </button>
        {!phone && (
          <button
            type="button"
            aria-pressed={film}
            onClick={() => {
              setOpen(false);
              onFilm(!film);
            }}
            aria-label={t("shop.film")}
          >
            <Video size={20} />
          </button>
        )}
        {document.fullscreenEnabled && (
          <button
            type="button"
            onClick={() => void (full ? document.exitFullscreen() : stage?.requestFullscreen())}
            aria-label={t(full ? "shop.fullOff" : "shop.full")}
          >
            {full ? <Minimize size={20} /> : <Maximize size={20} />}
          </button>
        )}
      </div>
      {film && !phone && (
        <FilmPanel
          mapRef={mapRef}
          rig={rig}
          road={road}
          shop={shop}
          shopName={shopName}
          icon={DRAWINGS[icon]}
          colour={SHOP_COLOR}
          seconds={lasts(total) / speed}
          onFilming={onFilming}
          onClose={() => onFilm(false)}
        />
      )}
    </div>
  );
}
