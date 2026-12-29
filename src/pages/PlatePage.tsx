import {
  lazy,
  Suspense,
  type CSSProperties,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Box,
  Camera,
  Compass,
  Glasses,
  Dices,
  LocateFixed,
  Download,
  Move,
  Route,
  Share2,
  SlidersHorizontal,
  MapPinned,
  ChevronDown,
  Mountain,
} from "lucide-react";
import { I18nProvider, useI18n } from "@/context/i18n/context";
import type { TranslationKey } from "@/context/i18n/types";
import Toaster from "@/components/ui/Toaster";
import { notify } from "@/services/notify";
import { copyText, shareOrCopy } from "@/services/share/shareSheet";
import { triggerDownloadBlob } from "@/services/export/fileDownloader";
import { tapFeedback } from "@/utils/haptics";
import { useWheelScrollsRows } from "@/hooks/useWheelScrollsRows";
import type { SearchResult } from "@/services/location/types";
import { plateBounds, plateToLonLat } from "@/features/plate/geo";
import {
  decodeTracks,
  drawOverlay,
  elevationProfile,
  formatDistance,
  routeInfoTags,
  routeMask,
  toPlateUv,
  type LatLon,
} from "@/features/plate/routes";
import { loadHeightGrid } from "@/features/plate/elevation";
import { elevationCredit } from "@/features/plate/elevationBuild";
import { computeViewshed } from "@/features/plate/viewshed";
import { computeSlope } from "@/features/plate/slope";
import { computeDrainage } from "@/features/plate/drainage";
import { analyseTrail } from "@/features/plate/trail";
import { POINT_STYLE } from "@/features/plate/trailStyle";
import { readOpenTopoKey, sourceById } from "@/features/plate/elevationSources";
import type { HeightGrid } from "@/features/plate/elevationCore";
import { autoExaggeration, buildPlateGeometry, contourInterval } from "@/features/plate/geometry";
import {
  DEFAULT_PLATE,
  DENSITY_LINES,
  PLATE_STYLES,
  PICKER_BASES,
  SIZE_PRESETS,
  type PickerBase,
  sizeToSlider,
  sliderToSize,
  buildPlateLink,
  flagEmoji,
  parsePlateLink,
  plateLabel,
  readPlateDraft,
  writePlateDraft,
  type PlateSettings,
} from "@/features/plate/plateSettings";
import { pickSurprise } from "@/features/plate/surprisePlaces";
import {
  BUILDING_MAX_METRES,
  loadBuildingHeights,
  loadMapDrape,
  loadRoads,
  loadTileDrape,
  loadWaterMask,
  maskToGrid,
} from "@/features/plate/drape";
import { recentDay, resolveBasemap, type Basemap } from "@/features/plate/basemaps";
import { buildPlateExtras, surfaceHeightAt, type PlateExtras } from "@/features/plate/extras";
import { loadPhoto } from "@/features/plate/photos";
import type { PhotoInput } from "@/features/plate/photo";
import type { ArMode } from "@/features/plate/ar";
import { videoType } from "@/features/plate/flyover";
import { lessonById } from "@/features/plate/lessons";
import {
  EXPLORE_ALL,
  cachePlateOffline,
  explorePlate,
  readSaved,
  writeSaved,
  type ExplorePlace,
  type SavedPlate,
} from "@/features/plate/explore";
import PlateView, { type PlateViewHandle } from "@/features/plate/components/PlateView";
import PlaceSearch from "@/features/plate/components/PlaceSearch";
import type { AreaChange } from "@/features/plate/components/AreaPicker";
import type { PlateDownload } from "@/features/plate/components/DownloadSheet";
import { onSlowConnection } from "@/pages/plateLoader";
import { reportProblem } from "@/utils/reportProblem";
import MapLegend from "@/features/legend/MapLegend";
import { drawNorth } from "@/features/compass/north";
import { useNorthInPictures } from "@/features/compass/useNorthInPictures";
import { useLegendOpen } from "@/features/legend/useLegendOpen";
import { plateLegend } from "@/features/legend/plateLegend";
import type { ThemeColors } from "@/services/theme/types";
import { useSpentLink } from "@/hooks/useSpentLink";
import "@/styles/plate.css";

const AreaPicker = lazy(() => import("@/features/plate/components/AreaPicker"));
const AdjustSheet = lazy(() => import("@/features/plate/components/AdjustSheet"));
const DownloadSheet = lazy(() => import("@/features/plate/components/DownloadSheet"));
const PhotoView = lazy(() => import("@/features/plate/components/PhotoView"));
const RouteSheet = lazy(() => import("@/features/plate/components/RouteSheet"));
const TrailSheet = lazy(() => import("@/features/plate/components/TrailSheet"));
const TrailCards = lazy(() => import("@/features/plate/components/TrailCards"));
const TrailDock = lazy(() =>
  import("@/features/plate/components/TrailCards").then((m) => ({ default: m.TrailDock })),
);
const ExploreSheet = lazy(() => import("@/features/plate/components/ExploreSheet"));

// Low-end phones and slow or data-saver connections get a lighter terrain grid.
const LOW_END = (navigator.hardwareConcurrency ?? 8) <= 4 || onSlowConnection();
/** The quick first plate: few tiles to fetch, so it shows almost at once. */
const PREVIEW_CELLS = 64;
const GRID_CELLS = LOW_END ? 192 : 256;
const DRAFT_DELAY_MS = 400;
/** Nameplate grid cells per plate width: about 0.3 mm on a 10 cm print. */
const LABEL_CELLS = LOW_END ? 240 : 340;
const EXTRAS_DELAY_MS = 120;

/** The raster map behind a style, or null for styles drawn from the terrain alone. */
function basemapFor(plate: PlateSettings): Basemap | null {
  if (plate.style === "satellite")
    return resolveBasemap("imagery", plate.basemap, plate.lat, plate.lon);
  if (plate.style === "topo") return resolveBasemap("topo", plate.basemap, plate.lat, plate.lon);
  return null;
}

/** How this viewer likes the Move map; kept in this browser only. */
interface PickerPrefs {
  base: PickerBase;
  dim: number;
}
const PICKER_PREFS_KEY = "teetangart.plate.picker";

function readPickerPrefs(): PickerPrefs {
  const fallback: PickerPrefs = { base: "map", dim: 0.25 };
  try {
    const saved = JSON.parse(window.localStorage.getItem(PICKER_PREFS_KEY) ?? "null");
    return {
      base: PICKER_BASES.includes(saved?.base) ? saved.base : fallback.base,
      dim: typeof saved?.dim === "number" ? Math.min(0.8, Math.max(0, saved.dim)) : fallback.dim,
    };
  } catch {
    return fallback;
  }
}

type Load<T> = { status: "loading" } | { status: "error" } | { status: "ready"; value: T };

const isPlateLink = (search: string) => parsePlateLink(search) !== null;
const never = () => false;

function initialPlate(): PlateSettings {
  return { ...DEFAULT_PLATE, ...(parsePlateLink(window.location.search) ?? readPlateDraft()) };
}

const slug = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .toLowerCase() || "plate";

const COMPASS = ["e", "ne", "n", "nw", "w", "sw", "s", "se"] as const;

/** What a screen reader says about the plate: its highest and lowest points and where the summit is. */
function describePlate(
  t: (key: TranslationKey) => string,
  title: string,
  geometry: { max: number; min: number; peak: { u: number; v: number } },
): string {
  const dx = geometry.peak.u - 0.5;
  const dy = 0.5 - geometry.peak.v;
  const where =
    Math.hypot(dx, dy) < 0.12
      ? t("plate.dir.centre")
      : t(
          `plate.dir.${COMPASS[Math.round(Math.atan2(dy, dx) / (Math.PI / 4) + 8) % 8]}` as TranslationKey,
        );
  return t("plate.a11y.summary")
    .replace("{title}", title)
    .replace("{max}", formatMetres(geometry.max))
    .replace("{where}", where)
    .replace("{min}", formatMetres(geometry.min));
}

/** The page's text colour, for the fly-over's title. */
function stageInk(): string {
  const page = document.querySelector(".plate-page");
  const value = page ? getComputedStyle(page).getPropertyValue("--plate-ink").trim() : "";
  return /^#[0-9a-f]{6}$/i.test(value) ? value : "#1b1a17";
}

/** The page's background colour, so the photo's studio backdrop blends in. */
function stageBackdrop(): string {
  const page = document.querySelector(".plate-page");
  const value = page ? getComputedStyle(page).getPropertyValue("--plate-bg").trim() : "";
  return /^#[0-9a-f]{6}$/i.test(value) ? value : "#f1efe9";
}

/** Buildings show on plates up to this size, where they are big enough to see. */
const BUILDINGS_MAX_KM = 6;
/** Buildings stand at this many times their true height on the plate. */
const BUILDING_SCALE = 2;

/** A lesson's name; the contour lesson keeps its original keys. */
function lessonTitle(t: (key: TranslationKey) => string, id: string) {
  return id === "contours"
    ? t("plate.lesson.start")
    : t(`plate.lesson.${id}.title` as TranslationKey);
}

function lessonText(t: (key: TranslationKey) => string, id: string, step: number) {
  return id === "contours"
    ? t(`plate.lesson.${step + 1}` as TranslationKey)
    : t(`plate.lesson.${id}.${step + 1}` as TranslationKey);
}

/** Rows that scroll sideways; the mouse wheel scrolls them too. */
const SIDEWAYS_ROWS = ".plate-segmented, .plate-chips, .plate-theme-row";

const formatMetres = (metres: number) => `${Math.round(metres).toLocaleString("en-US")} m`;

function PlateApp({ embed = false }: { embed?: boolean }) {
  const { t, lang, toggleLang } = useI18n();
  const [plate, setPlate] = useState<PlateSettings>(initialPlate);
  // An embedded plate keeps its link: reloading the frame shows the same plate.
  useSpentLink("/plate", embed ? never : isPlateLink);
  const [mode, setMode] = useState<"plate" | "move">("plate");
  const [area, setArea] = useState<AreaChange | null>(null);
  const [picker, setPicker] = useState<PickerPrefs>(readPickerPrefs);
  const [sheet, setSheet] = useState<"adjust" | "download" | "route" | "explore" | "trail" | null>(
    null,
  );
  const [saved, setSaved] = useState<SavedPlate[]>(readSaved);
  /** A second place shown beside this one, at the same scale. */
  const [comparePlace, setComparePlace] = useState<ExplorePlace | null>(null);
  const [compareGrid, setCompareGrid] = useState<HeightGrid | null>(null);
  /** Classroom lesson: which lesson and step is showing, and how raised the relief is. */
  const [lesson, setLesson] = useState<{ id: string; step: number } | null>(null);
  const lessonPlan = lesson ? lessonById(lesson.id) : undefined;
  const lessonStep = lesson && lessonPlan ? lessonPlan.steps[lesson.step] : undefined;
  const [reliefScale, setReliefScale] = useState(1);
  /** Waiting for a tap on the plate: to drop a marker, or the two ends of a measuring line. */
  const [picking, setPicking] = useState<
    null | { kind: "marker" } | { kind: "line"; first: LatLon | null }
  >(null);
  const [measure, setMeasure] = useState<LatLon[] | null>(null);
  const [terrain, setTerrain] = useState<Load<HeightGrid>>({ status: "loading" });
  const [drape, setDrape] = useState<Load<HTMLCanvasElement> | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Kept on this device only; never part of a share link or a saved draft.
  const [openTopoKey, setOpenTopoKey] = useState(readOpenTopoKey);
  const [touched, setTouched] = useState(false);
  // Folding the controls away leaves the title and Download, and the plate the rest of the screen.
  const [folded, setFolded] = useState(readPanelFolded);
  // Whether the plate has been moved off the middle of the stage (two-finger drag).
  const [panned, setPanned] = useState(false);
  const [extras, setExtras] = useState<PlateExtras | null>(null);
  // Bumped whenever web fonts finish loading. The nameplate and tags are drawn
  // on canvases, which keep whatever font was ready; this redraws them once the
  // Khmer (or any other) face has arrived.
  const [fontEpoch, setFontEpoch] = useState(0);
  useEffect(() => {
    const fonts = typeof document !== "undefined" ? document.fonts : undefined;
    if (!fonts) return;
    const bump = () => setFontEpoch((n) => n + 1);
    fonts.addEventListener("loadingdone", bump);
    return () => fonts.removeEventListener("loadingdone", bump);
  }, []);
  const [fullDetail, setFullDetail] = useState(false);
  const [photo, setPhoto] = useState<PhotoInput | null>(null);
  const [arMode, setArMode] = useState<ArMode | null>(null);
  const [arSession, setArSession] = useState<(() => void) | null>(null);
  const arOverlayRef = useRef<HTMLDivElement>(null);
  const [recording, setRecording] = useState<{ progress: number; cancel: () => void } | null>(null);
  const viewRef = useRef<PlateViewHandle>(null);
  /** In the layers view, how far apart the sheets are pulled. */
  const [explode, setExplode] = useState(0.75);
  const creditRef = useRef<HTMLParagraphElement>(null);
  // A finger, or a mouse: the hint says which gestures to use.
  const coarsePointer = useMemo(() => window.matchMedia?.("(pointer: coarse)").matches ?? true, []);

  // The hint sits just above the credit, however many lines the credit runs to.
  useEffect(() => {
    const credit = creditRef.current;
    const stage = credit?.parentElement;
    if (!credit || !stage) return;
    const fit = () => stage.style.setProperty("--plate-credit-h", `${credit.offsetHeight}px`);
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(credit);
    return () => observer.disconnect();
  }, []);

  // A new place starts centred, whatever the last one was moved to.
  useEffect(() => {
    viewRef.current?.scene()?.recenter(true);
  }, [plate.lat, plate.lon, plate.sizeKm]);
  const navigate = useNavigate();
  const stylesRef = useRef<HTMLDivElement>(null);
  useWheelScrollsRows(SIDEWAYS_ROWS);

  // Keep the chosen style in sight when the style row is wider than the panel.
  useEffect(() => {
    const row = stylesRef.current;
    const chosen = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!row || !chosen) return;
    const left = chosen.offsetLeft - row.offsetLeft;
    if (left < row.scrollLeft || left + chosen.offsetWidth > row.scrollLeft + row.clientWidth) {
      row.scrollTo({ left: left - (row.clientWidth - chosen.offsetWidth) / 2, behavior: "smooth" });
    }
  }, [plate.style, mode]);

  const update = useCallback((patch: Partial<PlateSettings>) => {
    setPlate((current) => ({ ...current, ...patch }));
  }, []);

  const bounds = useMemo(
    () => plateBounds(plate.lat, plate.lon, plate.sizeKm),
    [plate.lat, plate.lon, plate.sizeKm],
  );

  // Only a source that uses the visitor's key reloads when the key changes.
  const sourceKey = sourceById(plate.elevation)?.needsKey ? openTopoKey : "";

  // Terrain for the current square: a quick low-detail plate first, then the full one.
  useEffect(() => {
    const controller = new AbortController();
    let fullArrived = false;
    queueMicrotask(() => {
      setTerrain({ status: "loading" });
      setFullDetail(false);
    });
    const request = { source: plate.elevation, key: sourceKey };
    loadHeightGrid(bounds, PREVIEW_CELLS, controller.signal, request).then(
      (value) =>
        !fullArrived && !controller.signal.aborted && setTerrain({ status: "ready", value }),
      () => undefined,
    );
    loadHeightGrid(bounds, GRID_CELLS, controller.signal, request).then(
      (value) => {
        fullArrived = true;
        if (value.meta?.fellBack === "failed") reportProblem("elevation");
        setTerrain({ status: "ready", value });
        setFullDetail(true);
      },
      () => {
        if (controller.signal.aborted) return;
        setTerrain({ status: "error" });
        reportProblem("terrain");
      },
    );
    return () => controller.abort();
  }, [bounds, attempt, plate.elevation, sourceKey]);

  // Map, imagery or topographic map over the terrain.
  const basemap = basemapFor(plate);
  const needsDrape = plate.style === "map" || basemap !== null;
  // Only the daily imagery depends on the date; other maps ignore it.
  const imageryDay = basemap?.daily ? plate.imageryDate : "";
  useEffect(() => {
    if (!needsDrape) {
      queueMicrotask(() => setDrape(null));
      return;
    }
    const controller = new AbortController();
    queueMicrotask(() => setDrape({ status: "loading" }));
    (basemap
      ? loadTileDrape(bounds, basemap, controller.signal, imageryDay)
      : loadMapDrape(bounds, plate.theme, controller.signal)
    ).then(
      (value) => setDrape({ status: "ready", value }),
      () => {
        if (controller.signal.aborted) return;
        setDrape({ status: "error" });
        reportProblem("imagery");
        notify(t("plate.drapeError"), { tone: "error", id: "plate-drape" });
      },
    );
    return () => controller.abort();
  }, [needsDrape, basemap, plate.theme, bounds, t, imageryDay]);

  const deferred = useDeferredValue(plate);
  const grid = terrain.status === "ready" ? terrain.value : null;
  const autoHeight = useMemo(
    () => (grid ? autoExaggeration(grid, bounds.sizeMeters) : 1),
    [grid, bounds.sizeMeters],
  );
  // Lakes and rivers from OpenStreetMap, when asked for.
  const [waterMask, setWaterMask] = useState<HTMLCanvasElement | null>(null);
  useEffect(() => {
    if (!plate.lakes) {
      queueMicrotask(() => setWaterMask(null));
      return;
    }
    const controller = new AbortController();
    loadWaterMask(bounds, controller.signal).then(
      (mask) => setWaterMask(mask),
      () => {
        if (controller.signal.aborted) return;
        setWaterMask(null);
        reportProblem("lakes");
        notify(t("plate.lakesError"), { tone: "error", id: "plate-lakes" });
      },
    );
    return () => controller.abort();
  }, [plate.lakes, bounds, t]);
  const waterReady = deferred.lakes ? waterMask : null;

  // Buildings and roads from OpenStreetMap, when asked for. Buildings only on small plates.
  const wantBuildings = plate.buildings && plate.sizeKm <= BUILDINGS_MAX_KM;
  const [buildingMap, setBuildingMap] = useState<HTMLCanvasElement | null>(null);
  const [roadMap, setRoadMap] = useState<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const fail = () => {
      if (controller.signal.aborted) return;
      reportProblem("city");
      notify(t("plate.cityError"), { tone: "error", id: "plate-city" });
    };
    if (wantBuildings) loadBuildingHeights(bounds, controller.signal).then(setBuildingMap, fail);
    else queueMicrotask(() => setBuildingMap(null));
    if (plate.roads) loadRoads(bounds, controller.signal).then(setRoadMap, fail);
    else queueMicrotask(() => setRoadMap(null));
    return () => controller.abort();
  }, [wantBuildings, plate.roads, bounds, t]);

  // Each day of a trip, and the whole trip joined, for the profile and fly-over.
  const tracks = useMemo(
    () => (deferred.route ? decodeTracks(deferred.route) : []),
    [deferred.route],
  );
  const route = useMemo(() => tracks.flat(), [tracks]);
  const raiseRoute = deferred.routeRaise && tracks.length > 0;
  const geometry = useMemo(
    () =>
      grid
        ? buildPlateGeometry(grid, {
            shape: deferred.shape,
            exaggeration: deferred.exaggeration || autoHeight,
            sizeMeters: bounds.sizeMeters,
            boxDepth: deferred.box,
            // Compared plates share one base level, so their heights compare truly.
            baseMin: compareGrid ? Math.min(grid.min, compareGrid.min) : undefined,
            // A ridge 0.8 mm high on a 10 cm print.
            reliefs: [
              raiseRoute
                ? { mask: routeMask(bounds, tracks, grid.size), size: grid.size, height: 0.008 }
                : null,
              // Buildings at twice their true height, so a city reads at plate size.
              buildingMap
                ? {
                    mask: maskToGrid(buildingMap, grid.size),
                    size: grid.size,
                    height: (BUILDING_MAX_METRES * BUILDING_SCALE) / bounds.sizeMeters,
                  }
                : null,
              // Lakes and rivers sink 0.6 mm into the print.
              waterReady
                ? { mask: maskToGrid(waterReady, grid.size), size: grid.size, height: -0.006 }
                : null,
            ],
          })
        : null,
    [
      grid,
      deferred.shape,
      deferred.exaggeration,
      deferred.box,
      autoHeight,
      bounds,
      raiseRoute,
      tracks,
      waterReady,
      compareGrid,
      buildingMap,
    ],
  );

  // The compared place: same square size and vertical scale as this plate.
  useEffect(() => {
    if (!comparePlace) {
      queueMicrotask(() => setCompareGrid(null));
      return;
    }
    const controller = new AbortController();
    const otherBounds = plateBounds(comparePlace.lat, comparePlace.lon, plate.sizeKm);
    loadHeightGrid(otherBounds, GRID_CELLS, controller.signal).then(setCompareGrid, () => {
      if (!controller.signal.aborted) {
        setComparePlace(null);
        notify(t("plate.error"), { tone: "error" });
      }
    });
    return () => controller.abort();
  }, [comparePlace, plate.sizeKm, t]);
  const compare = useMemo(() => {
    if (!compareGrid || !grid || !comparePlace) return null;
    return {
      geometry: buildPlateGeometry(compareGrid, {
        shape: deferred.shape,
        exaggeration: deferred.exaggeration || autoHeight,
        sizeMeters: bounds.sizeMeters,
        boxDepth: deferred.box,
        baseMin: Math.min(grid.min, compareGrid.min),
      }),
      names: [plate.name || t("plate.untitled"), comparePlace.name] as [string, string],
    };
  }, [
    compareGrid,
    grid,
    comparePlace,
    deferred.shape,
    deferred.exaggeration,
    deferred.box,
    autoHeight,
    bounds.sizeMeters,
    plate.name,
    t,
  ]);

  // A lesson step may flatten the relief, lift it, or change the plate.
  const stepRelief = lessonStep?.relief;
  useEffect(() => {
    if (stepRelief !== "rise") {
      queueMicrotask(() => setReliefScale(stepRelief === "flat" ? 0.02 : 1));
      return;
    }
    let frame = 0;
    const start = performance.now();
    const step = () => {
      const t = Math.min(1, (performance.now() - start) / 2600);
      setReliefScale(0.02 + (1 - 0.02) * (t * t * (3 - 2 * t)));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [stepRelief]);
  /** Moves the lesson to a step, applying that step's changes to the plate. */
  const showLessonStep = (id: string, step: number | null) => {
    if (step === null) {
      setLesson(null);
      return;
    }
    const patch = lessonById(id)?.steps[step]?.patch;
    if (patch) update(patch);
    setLesson({ id, step });
  };

  // How steep the ground is.
  const slope = useMemo(
    () => (grid && deferred.slope ? computeSlope(grid, bounds.sizeMeters) : null),
    [grid, bounds.sizeMeters, deferred.slope],
  );

  // Where rain goes from the chosen pin.
  const rainPin = deferred.markers[deferred.rainFrom];
  const rain = useMemo(() => {
    if (!grid || !rainPin) return null;
    const [u, v] = toPlateUv(bounds, [rainPin.lat, rainPin.lon]);
    if (u < 0 || u > 1 || v < 0 || v > 1) return null;
    return computeDrainage(grid, bounds.sizeMeters, u, v);
  }, [grid, bounds, rainPin]);

  // What can be seen from the chosen pin.
  const viewPin = deferred.markers[deferred.viewFrom];
  const view = useMemo(() => {
    if (!grid || !viewPin) return null;
    const [u, v] = toPlateUv(bounds, [viewPin.lat, viewPin.lon]);
    if (u < 0 || u > 1 || v < 0 || v > 1) return null;
    return computeViewshed(grid, bounds.sizeMeters, u, v, deferred.viewEye);
  }, [grid, bounds, viewPin, deferred.viewEye]);

  // The hike worked out from the elevation: climbs, steepness, and the places along it.
  const trail = useMemo(
    () => (deferred.trail && grid && tracks.length ? analyseTrail(grid, bounds, tracks) : null),
    [deferred.trail, grid, bounds, tracks],
  );

  // Route, markers and measuring line, drawn on the surface.
  const overlay = useMemo(
    () =>
      tracks.length || deferred.markers.length || measure || roadMap || view || slope || rain
        ? drawOverlay(bounds, {
            rain,
            hidden: view,
            slope,
            grades: trail?.segments ?? null,
            tracks,
            markers: deferred.markers,
            color: deferred.routeColor,
            ink: deferred.ink,
            paper: deferred.paper,
            line: measure ?? undefined,
            roads: roadMap,
          })
        : null,
    [
      bounds,
      tracks,
      deferred.markers,
      deferred.routeColor,
      deferred.ink,
      deferred.paper,
      measure,
      roadMap,
      view,
      slope,
      rain,
      trail,
    ],
  );

  // Elevation profile: of the measuring line if there is one, else of the route.
  const [profileDay, setProfileDay] = useState(-1);
  const dayTrack = profileDay >= 0 ? tracks[profileDay] : undefined;
  const profileLine = measure ?? dayTrack ?? (route.length > 1 ? route : null);
  // Information along the route: start, round distances with heights, finish with totals.
  const routeTags = useMemo(() => {
    if (trail && geometry) {
      const distance = (metres: number) => `${(metres / 1000).toFixed(1)} km`;
      return trail.points.map((point) => {
        const { y } = surfaceHeightAt(geometry, point.u, point.v);
        return {
          point: [point.u - 0.5, y, point.v - 0.5] as [number, number, number],
          // Just the name on the plate (the list has the distances), but the finish tells the total.
          text:
            point.kind === "finish"
              ? `${t("plate.trail.point.finish")} · ${distance(point.distance)}`
              : t(`plate.trail.point.${point.kind}` as TranslationKey),
          accent: POINT_STYLE[point.kind].color,
        };
      });
    }
    if (!deferred.routeInfo || !geometry || !grid || !tracks.length) return [];
    let ascent = 0;
    let descent = 0;
    for (const track of tracks) {
      const climb = elevationProfile(grid, bounds, track);
      ascent += climb?.ascent ?? 0;
      descent += climb?.descent ?? 0;
    }
    const metres = (value: number) => `${Math.round(value).toLocaleString("en-US")} m`;
    return routeInfoTags(tracks, bounds).map((tag) => {
      const { y, metres: height } = surfaceHeightAt(geometry, tag.u, tag.v);
      const text =
        tag.kind === "start"
          ? `${t("plate.route.start")} · ${metres(height)}`
          : tag.kind === "day"
            ? `${t("plate.route.day")} ${tag.day} · ${metres(height)}`
            : tag.kind === "finish"
              ? `${t("plate.route.finish")} · ${formatDistance(tag.distance)} · ↑${metres(ascent)} ↓${metres(descent)}`
              : `${formatDistance(tag.distance)} · ${metres(height)}`;
      return {
        point: [tag.u - 0.5, y, tag.v - 0.5] as [number, number, number],
        text,
        accent:
          tag.kind === "distance"
            ? deferred.routeColor
            : tag.kind === "finish"
              ? "#c92a2a"
              : "#2f9e44",
      };
    });
  }, [trail, deferred.routeInfo, deferred.routeColor, geometry, grid, tracks, bounds, t]);

  const profile = useMemo(
    () => (grid && profileLine ? elevationProfile(grid, bounds, profileLine) : null),
    [grid, bounds, profileLine],
  );

  useEffect(() => {
    let cancelled = false;
    import("@/features/plate/ar").then(({ arSupport }) =>
      arSupport().then((mode) => !cancelled && setArMode(mode)),
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const viewInAr = async () => {
    const input = viewRef.current?.exportScene(1024);
    if (!input || !arMode) return;
    try {
      const ar = await import("@/features/plate/ar");
      if (arMode === "quicklook") {
        await ar.openQuickLook(input, `teetang-${slug(plate.name)}.usdz`);
      } else {
        const end = await ar.startWebXr(input, arOverlayRef.current!, () => setArSession(null));
        setArSession(() => end);
      }
    } catch {
      notify(t("plate.ar.failed"), { tone: "error" });
      reportProblem("ar");
    }
  };

  const recordVideo = async () => {
    const scene = viewRef.current?.scene();
    if (!scene || !geometry) return;
    const controller = new AbortController();
    setRecording({ progress: 0, cancel: () => controller.abort() });
    try {
      const { recordFlyover } = await import("@/features/plate/flyover");
      const blob = await recordFlyover(scene, {
        route: route.length > 1 ? route.map((point) => toPlateUv(bounds, point)) : null,
        title,
        subtitle: [subtitle, highest].filter(Boolean).join(" · "),
        background: stageBackdrop(),
        ink: stageInk(),
        onProgress: (progress) =>
          setRecording((current) => (current ? { ...current, progress } : current)),
        signal: controller.signal,
        north: northInPictures,
      });
      const extension = blob.type.includes("mp4") ? "mp4" : "webm";
      await triggerDownloadBlob(blob, `teetang-flyover-${slug(plate.name)}.${extension}`);
      notify(t("plate.downloaded"), { tone: "success" });
    } catch (error) {
      if ((error as Error).name !== "AbortError") {
        notify(t("plate.downloadFailed"), { tone: "error" });
        reportProblem("video");
      }
    } finally {
      setRecording(null);
    }
  };

  const handlePick = useCallback(
    ([u, v]: [number, number]) => {
      const [lon, lat] = plateToLonLat(bounds, u, v);
      if (picking?.kind === "marker") {
        update({
          markers: [
            ...plate.markers,
            { lat, lon, label: `${t("plate.markers.default")} ${plate.markers.length + 1}` },
          ],
        });
        setPicking(null);
        setSheet("route");
      } else if (picking?.kind === "line") {
        if (!picking.first) {
          setPicking({ kind: "line", first: [lat, lon] });
          setMeasure(null);
        } else {
          setMeasure([picking.first, [lat, lon]]);
          setPicking(null);
          setSheet("route");
        }
      }
    },
    [bounds, picking, plate.markers, update, t],
  );

  const drapeReady = drape?.status === "ready" ? drape.value : null;
  // While imagery loads, or if it fails, the plate shows its line drawing.
  // The Map style takes a poster theme's colours; its file only loads when it is needed.
  const [theme, setTheme] = useState<ThemeColors | null>(null);
  useEffect(() => {
    if (deferred.style !== "map") return;
    let wanted = true;
    void import("@/services/theme/themeRepository").then(
      ({ getTheme }) => wanted && setTheme(getTheme(deferred.theme)),
    );
    return () => {
      wanted = false;
    };
  }, [deferred.style, deferred.theme]);
  const [legendOpen, setLegendOpen] = useLegendOpen();
  const [northInPictures, setNorthInPictures] = useNorthInPictures();
  const legend = useMemo(
    () =>
      geometry
        ? plateLegend(
            {
              plate: deferred,
              ground: geometry,
              theme,
              tracks: tracks.length,
              graded: !!trail?.segments.length,
              measuring: !!measure,
              lakes: !!waterReady,
              roads: !!roadMap,
              buildings: !!buildingMap,
              rain: !!rain,
              view: !!view,
            },
            t,
          )
        : [],
    [
      geometry,
      deferred,
      theme,
      tracks,
      trail,
      measure,
      waterReady,
      roadMap,
      buildingMap,
      rain,
      view,
      t,
    ],
  );
  const look = useMemo(
    () => ({
      style: needsDrape && !drapeReady ? ("drawing" as const) : plate.style,
      ink: plate.ink,
      paper: plate.paper,
      side: plate.side,
      shadow: plate.shadow,
      lines: DENSITY_LINES[plate.density],
      palette: plate.palette,
      water: plate.water,
      strata: plate.strata,
      snow: plate.snow,
      flood: plate.flood,
      sunHour: plate.sunHour,
      layers: plate.layers,
    }),
    [
      needsDrape,
      drapeReady,
      plate.style,
      plate.ink,
      plate.paper,
      plate.side,
      plate.shadow,
      plate.density,
      plate.palette,
      plate.water,
      plate.strata,
      plate.snow,
      plate.flood,
      plate.sunHour,
      plate.layers,
    ],
  );

  // Nameplate and summit pin. Text is drawn on a canvas, so wait for typing to pause.
  const label = useMemo(
    () => (geometry ? plateLabel(deferred, geometry.max) : null),
    [geometry, deferred],
  );
  const labelKey = label ? JSON.stringify(label) : "";
  const markerSpots = useMemo(
    () =>
      deferred.markers.map((marker) => {
        const [u, v] = toPlateUv(bounds, [marker.lat, marker.lon]);
        return { u, v, label: marker.label, photo: marker.photo };
      }),
    [deferred.markers, bounds],
  );

  // Pin photos from this device's storage.
  const photoIds = deferred.markers
    .flatMap((marker) => (marker.photo ? [marker.photo] : []))
    .join(",");
  const [markerPhotos, setMarkerPhotos] = useState<Map<string, ImageBitmap>>(new Map());
  useEffect(() => {
    let cancelled = false;
    const ids = photoIds ? photoIds.split(",") : [];
    Promise.all(ids.map(async (id) => [id, await loadPhoto(id)] as const)).then((entries) => {
      if (cancelled) return;
      setMarkerPhotos(
        new Map(entries.filter((entry): entry is [string, ImageBitmap] => entry[1] !== null)),
      );
    });
    return () => {
      cancelled = true;
    };
  }, [photoIds]);
  useEffect(() => {
    if (!geometry) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      buildPlateExtras(geometry, {
        label: labelKey ? (JSON.parse(labelKey) as typeof label) : null,
        raised: deferred.labelRelief === "raised",
        pin: deferred.pin,
        widthMm: 100,
        reliefMm: 0.8,
        cellsPerUnit: LABEL_CELLS,
        markers: markerSpots,
      }).then(
        (value) => !cancelled && setExtras(value),
        () => !cancelled && setExtras(null),
      );
    }, EXTRAS_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [geometry, labelKey, deferred.labelRelief, deferred.pin, markerSpots, fontEpoch]);

  useEffect(() => {
    try {
      window.localStorage.setItem(PICKER_PREFS_KEY, JSON.stringify(picker));
    } catch {
      // Preferences are a convenience; the picker works without them.
    }
  }, [picker]);

  useEffect(() => {
    // An embedded plate runs on this site's origin too: never overwrite the visitor's own draft.
    if (embed) return;
    const timer = setTimeout(() => writePlateDraft(plate), DRAFT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [plate, embed]);

  const goTo = useCallback(
    (place: Partial<PlateSettings> & { lat: number; lon: number }) => {
      tapFeedback();
      setArea(null);
      update(place);
    },
    [update],
  );

  const handleSearch = (result: SearchResult) =>
    goTo({
      lat: result.lat,
      lon: result.lon,
      name: result.shortLabel,
      region: result.city && result.city !== result.shortLabel ? result.city : "",
      country: result.country,
      countryCode: result.countryCode ?? "",
      nameKm: result.nameKm ?? "",
    });

  const showPlate = async () => {
    setMode("plate");
    if (!area) return;
    const moved = Math.hypot(area.lat - plate.lat, area.lon - plate.lon) * 111 > plate.sizeKm / 4;
    update({ lat: area.lat, lon: area.lon, sizeKm: area.sizeKm });
    setArea(null);
    if (!moved) return;
    await relabel(area.lat, area.lon);
  };

  /** Names the plate after the place at (lat, lon): title, Khmer name, region, country. */
  const relabel = async (lat: number, lon: number, fallbackName = "") => {
    // Clear the old place at once, so its name never shows on the new plate.
    update({ name: fallbackName, region: "", country: "", countryCode: "", nameKm: "" });
    try {
      const { reverseGeocodeCoordinates } = await import("@/services/container");
      const place = await reverseGeocodeCoordinates(lat, lon);
      update({
        name: place.shortLabel || fallbackName,
        region: place.city && place.city !== place.shortLabel ? place.city : "",
        country: place.country,
        countryCode: place.countryCode ?? "",
        nameKm: place.nameKm ?? "",
      });
    } catch {
      // Offline: the track's own name, if it has one, stays as the title.
    }
  };

  const title = plate.name || t("plate.untitled");
  const subtitle = [plate.region, plate.country].filter(Boolean).join(", ");
  const highest = geometry ? formatMetres(geometry.max) : "";

  const download = async (kind: PlateDownload) => {
    const north = northInPictures ? (viewRef.current?.scene()?.north ?? null) : null;
    if (kind === "studio") {
      writePlateDraft(plate);
      navigate("/plate/studio");
      return;
    }
    if (kind === "relief") {
      navigate(plate.countryCode ? `/relief?place=${plate.countryCode}` : "/relief");
      return;
    }
    if (kind === "video") {
      setSheet(null);
      await recordVideo();
      return;
    }
    if (kind === "card") {
      const shot = viewRef.current?.snapshot(2048);
      if (!geometry || !shot || !fullDetail) return;
      try {
        const { buildGiftCard } = await import("@/features/plate/giftCard");
        const blob = await buildGiftCard(
          shot,
          plate,
          buildPlateLink(plate),
          { scan: t("plate.card.scan"), highest: t("plate.highest") },
          geometry.max,
          north,
        );
        await triggerDownloadBlob(blob, `teetang-card-${slug(plate.name)}.png`);
        notify(t("plate.downloaded"), { tone: "success" });
      } catch {
        notify(t("plate.downloadFailed"), { tone: "error" });
        reportProblem("download");
      }
      return;
    }
    if (kind === "embed") {
      const name = (plate.name || t("plate.untitled")).replace(/"/g, "&quot;");
      const src = buildPlateLink(plate).replace("/plate?", "/plate/embed?");
      const snippet =
        `<iframe src="${src}" title="${name} · 3D plate" width="100%" height="480" ` +
        `style="border:0;border-radius:16px" loading="lazy" allow="fullscreen; xr-spatial-tracking"></iframe>`;
      const outcome = await copyText(snippet);
      notify(outcome === "copied" ? t("plate.embedCopied") : t("plate.downloadFailed"), {
        tone: outcome === "copied" ? "success" : "error",
      });
      return;
    }
    if (kind === "link") {
      const outcome = await copyText(buildPlateLink(plate));
      notify(outcome === "copied" ? t("plate.linkCopied") : t("plate.downloadFailed"), {
        tone: outcome === "copied" ? "success" : "error",
      });
      return;
    }
    if (!geometry) return;
    const name = `teetang-plate-${slug(plate.name)}`;
    const caption = {
      title: title.toUpperCase(),
      subtitle: [subtitle, highest].filter(Boolean).join(" · "),
    };
    try {
      let blob: Blob;
      if (kind === "png") {
        const shot = viewRef.current?.snapshot(window.innerWidth >= 900 ? 3072 : 2048);
        if (!shot) throw new Error("No image");
        blob = await composePoster(shot, plate, caption, basemap?.credit ?? "", north);
      } else if (kind === "glb") {
        const input = viewRef.current?.exportScene(2048);
        if (!input) throw new Error("No scene");
        const { buildGlb } = await import("@/features/plate/glb");
        blob = await buildGlb(input);
      } else if (kind === "svg") {
        const files = await import("@/features/plate/plateFiles");
        blob = new Blob(
          [
            files.buildContourSvg(geometry, {
              ink: plate.ink,
              paper: plate.paper,
              caption,
              credit: elevationCredit(terrain.status === "ready" ? terrain.value.meta : undefined),
            }),
          ],
          { type: "image/svg+xml" },
        );
      } else {
        const model = await import("@/features/plate/printModel");
        const parts = model.modelParts(geometry, extras);
        const soups = model.printSoups(parts, 100, geometry.baseDepth);
        blob = new Blob([model.writeStl(soups)], { type: "model/stl" });
      }
      await triggerDownloadBlob(blob, `${name}.${kind}`);
      notify(t("plate.downloaded"), { tone: "success" });
    } catch {
      notify(t("plate.downloadFailed"), { tone: "error" });
      reportProblem("download");
    }
  };

  const share = async () => {
    const outcome = await shareOrCopy({
      title: `${title} · teetang.art`,
      url: buildPlateLink(plate),
    });
    if (outcome === "copied") notify(t("plate.linkCopied"), { tone: "success" });
    if (outcome === "failed") notify(t("plate.downloadFailed"), { tone: "error" });
  };

  const pickerArea = area ?? { lat: plate.lat, lon: plate.lon, sizeKm: plate.sizeKm };
  const posterLink = `/create?lat=${plate.lat.toFixed(5)}&lon=${plate.lon.toFixed(5)}&city=${encodeURIComponent(plate.name)}&country=${encodeURIComponent(plate.country)}`;

  return (
    <div className="plate-page" data-embed={embed ? "true" : undefined}>
      {!embed && (
        <header className="plate-header">
          <Link to="/" className="plate-brand" aria-label={t("plate.home")}>
            <img src="/assets/logo.svg" alt="" width={28} height={28} />
            <span>teetang.art</span>
          </Link>
          <span className="plate-header__title">{t("plate.title")}</span>
          <button
            type="button"
            className="plate-icon-btn"
            onClick={() => setSheet("explore")}
            aria-label={t("plate.explore.title")}
            title={t("plate.explore.title")}
          >
            <Compass size={22} />
          </button>
          <button
            type="button"
            className="plate-icon-btn plate-lang"
            onClick={toggleLang}
            aria-label={lang === "en" ? "Switch to Khmer" : "ប្ដូរទៅអង់គ្លេស"}
          >
            {lang === "en" ? "KH" : "EN"}
          </button>
        </header>
      )}

      <main className="plate-main">
        <section className="plate-stage" data-mode={mode} aria-busy={terrain.status === "loading"}>
          {mode === "move" ? (
            <Suspense fallback={<div className="plate-stage__loading" />}>
              <div className="area-picker-frame" style={{ "--dim": picker.dim } as CSSProperties}>
                <AreaPicker
                  {...pickerArea}
                  base={picker.base}
                  onBaseChange={(base) => setPicker((current) => ({ ...current, base }))}
                  onChange={setArea}
                />
              </div>
            </Suspense>
          ) : (
            <>
              <PlateView
                ref={viewRef}
                geometry={geometry}
                look={look}
                drape={drapeReady}
                overlay={overlay}
                reliefScale={reliefScale}
                explode={explode}
                compare={compare}
                waterMask={waterReady}
                onPick={picking ? handlePick : null}
                extras={extras}
                peakText={geometry && plate.pin ? `▲ ${highest}` : ""}
                markerPhotos={markerPhotos}
                routeTags={routeTags}
                label={geometry ? describePlate(t, title, geometry) : `${title} ${subtitle}`}
                onInteract={() => setTouched(true)}
                onPan={setPanned}
                compass={!photo && !lesson}
              />
              {terrain.status === "loading" && (
                <div className="plate-stage__loading" role="status">
                  <span className="plate-spinner" aria-hidden="true" />
                  {t("plate.loading")}
                </div>
              )}
              {terrain.status === "error" && (
                <div className="plate-stage__message" role="alert">
                  <p>{t("plate.error")}</p>
                  <button
                    type="button"
                    className="plate-btn"
                    onClick={() => setAttempt((n) => n + 1)}
                  >
                    {t("plate.retry")}
                  </button>
                </div>
              )}
              {drape?.status === "loading" && terrain.status === "ready" && (
                <div className="plate-stage__pill" role="status">
                  <span className="plate-spinner" aria-hidden="true" />
                  {t("plate.loadingImagery")}
                </div>
              )}
              {plate.layers && geometry && !photo && !lesson && (
                <div className="plate-stage__layers">
                  <label htmlFor="plate-explode">{t("plate.layers.pull")}</label>
                  <input
                    id="plate-explode"
                    type="range"
                    className="plate-range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={explode}
                    onChange={(event) => setExplode(Number(event.target.value))}
                  />
                  <p>{t("plate.layers.hint")}</p>
                </div>
              )}
              {!touched && !plate.layers && geometry && !photo && !lesson && (
                <p className="plate-stage__hint">
                  {t(coarsePointer ? "plate.dragHint" : "plate.dragHintMouse")}
                </p>
              )}
              {panned && !photo && !picking && (
                <button
                  type="button"
                  className="plate-stage__recenter"
                  onClick={() => viewRef.current?.scene()?.recenter()}
                >
                  <LocateFixed size={16} aria-hidden="true" />
                  {t("plate.recenter")}
                </button>
              )}
              {trail && !photo && (
                <>
                  <button
                    type="button"
                    className="plate-stage__trail"
                    aria-label={t("plate.trail.open")}
                    onClick={() => setSheet("trail")}
                  >
                    <Mountain size={16} aria-hidden="true" />
                    {(trail.length / 1000).toFixed(1)} km · +
                    {Math.round(trail.ascent).toLocaleString("en-US")} m
                  </button>
                  <Suspense fallback={null}>
                    <TrailDock summary={trail} countryCode={plate.countryCode} />
                  </Suspense>
                </>
              )}
              {lesson && lessonPlan && (
                <div className="plate-lesson" role="dialog" aria-label={lessonTitle(t, lesson.id)}>
                  <p className="plate-lesson__step">
                    {lessonTitle(t, lesson.id)} · {lesson.step + 1} / {lessonPlan.steps.length}
                  </p>
                  <p>{lessonText(t, lesson.id, lesson.step)}</p>
                  <div className="plate-lesson__actions">
                    <button
                      type="button"
                      className="plate-btn plate-btn--soft"
                      onClick={() => setLesson(null)}
                    >
                      {t("plate.close")}
                    </button>
                    {lesson.step > 0 && (
                      <button
                        type="button"
                        className="plate-btn plate-btn--soft"
                        onClick={() => showLessonStep(lesson.id, lesson.step - 1)}
                      >
                        {t("updates.back")}
                      </button>
                    )}
                    <button
                      type="button"
                      className="plate-btn plate-btn--light"
                      onClick={() =>
                        showLessonStep(
                          lesson.id,
                          lesson.step + 1 < lessonPlan.steps.length ? lesson.step + 1 : null,
                        )
                      }
                    >
                      {lesson.step + 1 < lessonPlan.steps.length
                        ? t("updates.next")
                        : t("updates.finish")}
                    </button>
                  </div>
                </div>
              )}
              {picking && (
                <div className="plate-pick-banner" role="status">
                  <span>
                    {picking.kind === "marker"
                      ? t("plate.pick.marker")
                      : picking.first
                        ? t("plate.pick.lineEnd")
                        : t("plate.pick.lineStart")}
                  </span>
                  <button
                    type="button"
                    className="plate-btn plate-btn--light"
                    onClick={() => {
                      setPicking(null);
                      setSheet("route");
                    }}
                  >
                    {t("plate.pick.cancel")}
                  </button>
                </div>
              )}
              {geometry && !fullDetail && terrain.status === "ready" && (
                <div className="plate-stage__pill" role="status">
                  <span className="plate-spinner" aria-hidden="true" />
                  {t("plate.addingDetail")}
                </div>
              )}
              {recording && (
                <div className="plate-pick-banner" role="status">
                  <span>
                    {t("plate.video.recording")} {Math.round(recording.progress * 100)}%
                  </span>
                  <button
                    type="button"
                    className="plate-btn plate-btn--light"
                    onClick={recording.cancel}
                  >
                    {t("plate.pick.cancel")}
                  </button>
                </div>
              )}
              {geometry && fullDetail && !photo && !recording && arMode && (
                <button type="button" className="plate-photo-btn plate-ar-btn" onClick={viewInAr}>
                  <Glasses size={18} aria-hidden="true" />
                  {t("plate.ar")}
                </button>
              )}
              {geometry && fullDetail && !photo && !recording && (
                <button
                  type="button"
                  className="plate-photo-btn"
                  onClick={() => {
                    tapFeedback();
                    setPhoto(viewRef.current?.exportScene(2048) ?? null);
                  }}
                >
                  <Camera size={18} aria-hidden="true" />
                  {t("plate.photo")}
                </button>
              )}
              {photo && (
                <Suspense fallback={null}>
                  <PhotoView
                    input={photo}
                    backdrop={stageBackdrop()}
                    fileName={`teetang-photo-${slug(plate.name)}.png`}
                    onClose={() => setPhoto(null)}
                  />
                </Suspense>
              )}
            </>
          )}
          {embed && (
            <a
              className="plate-embed-open"
              href={buildPlateLink(plate)}
              target="_blank"
              rel="noopener"
            >
              {plate.name || t("plate.untitled")} · teetang.art ↗
            </a>
          )}
          <p className="plate-credit" ref={creditRef}>
            Elevation:{" "}
            {elevationCredit(terrain.status === "ready" ? terrain.value.meta : undefined)}
            {mode === "plate" && basemap
              ? ` · ${basemap.credit}${basemap.daily ? `, ${plate.imageryDate || recentDay()}` : ""}`
              : ""}
            {mode === "plate" &&
            (plate.style === "map" || plate.lakes || plate.buildings || plate.roads)
              ? " · © OpenStreetMap contributors"
              : ""}
          </p>
        </section>
        {mode === "plate" && !photo && !lesson && (
          <MapLegend
            groups={legend}
            open={legendOpen}
            onOpen={setLegendOpen}
            className="map-legend--over"
          />
        )}

        {!embed && (
          <section
            className="plate-panel"
            data-folded={folded && mode === "plate" ? "true" : undefined}
          >
            <div className="plate-place">
              <div className="plate-place__text">
                <h1
                  className="plate-place__name"
                  data-script={/[\u1780-\u17ff]/.test(title) ? "khmer" : undefined}
                >
                  {title}
                </h1>
                {plate.nameKm && plate.nameKm !== title && (
                  <p className="plate-place__khmer" lang="km">
                    {plate.nameKm}
                  </p>
                )}
                <p className="plate-place__meta">
                  {plate.countryCode && (
                    <span aria-hidden="true">{flagEmoji(plate.countryCode)} </span>
                  )}
                  {subtitle}
                  {subtitle && highest ? " · " : ""}
                  {highest && (
                    <span title={t("plate.highest")}>
                      {highest} <small>{t("plate.highest")}</small>
                    </span>
                  )}
                </p>
              </div>
              <Link
                to={posterLink}
                className="plate-icon-btn"
                aria-label={t("plate.makePoster")}
                title={t("plate.makePoster")}
              >
                <MapPinned size={20} aria-hidden="true" />
              </Link>
              {mode === "plate" && (
                <button
                  type="button"
                  className="plate-icon-btn plate-fold"
                  aria-expanded={!folded}
                  aria-controls="plate-controls"
                  aria-label={folded ? t("plate.panel.show") : t("plate.panel.hide")}
                  title={folded ? t("plate.panel.show") : t("plate.panel.hide")}
                  onClick={() => {
                    tapFeedback();
                    setFolded(!folded);
                    savePanelFolded(!folded);
                  }}
                >
                  <ChevronDown size={20} aria-hidden="true" />
                </button>
              )}
            </div>

            <div id="plate-controls" className="plate-controls">
              {mode === "move" ? (
                <>
                  <div className="plate-bar">
                    <label className="plate-size">
                      <span className="visually-hidden">{t("plate.areaSize")}</span>
                      <input
                        type="range"
                        className="plate-range"
                        min={0}
                        max={100}
                        step={0.5}
                        value={sizeToSlider(pickerArea.sizeKm)}
                        onChange={(event) =>
                          setArea({
                            ...pickerArea,
                            sizeKm: sliderToSize(Number(event.target.value)),
                          })
                        }
                      />
                      <output>{pickerArea.sizeKm} km</output>
                    </label>
                    <button
                      type="button"
                      className="plate-btn plate-btn--light"
                      onClick={showPlate}
                    >
                      {t("plate.showPlate")}
                    </button>
                  </div>
                  <div className="plate-chips" role="group" aria-label={t("plate.areaSize")}>
                    {SIZE_PRESETS.map((km) => (
                      <button
                        key={km}
                        type="button"
                        className="plate-chip"
                        aria-pressed={pickerArea.sizeKm === km}
                        onClick={() => setArea({ ...pickerArea, sizeKm: km })}
                      >
                        {km} km
                      </button>
                    ))}
                  </div>
                  <label className="plate-dim">
                    <span>{t("plate.dim")}</span>
                    <input
                      type="range"
                      className="plate-range"
                      min={0}
                      max={0.8}
                      step={0.05}
                      value={picker.dim}
                      onChange={(event) =>
                        setPicker((current) => ({ ...current, dim: Number(event.target.value) }))
                      }
                    />
                    <output>{Math.round(picker.dim * 100)}%</output>
                  </label>
                </>
              ) : (
                <div className="plate-bar" role="toolbar" aria-label={t("plate.styles")}>
                  <button type="button" className="plate-move" onClick={() => setMode("move")}>
                    <Move size={20} aria-hidden="true" />
                    <span>{t("plate.move")}</span>
                  </button>
                  <div
                    ref={stylesRef}
                    className="plate-segmented"
                    role="group"
                    aria-label={t("plate.styles")}
                  >
                    {PLATE_STYLES.map((style) => (
                      <button
                        key={style}
                        type="button"
                        aria-pressed={plate.style === style}
                        onClick={() => {
                          tapFeedback();
                          update({ style });
                        }}
                      >
                        {t(`plate.style.${style}` as TranslationKey)}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <PlaceSearch onSelect={handleSearch} />

              <div className="plate-actions">
                <button
                  type="button"
                  className="plate-btn plate-btn--soft"
                  onClick={() => {
                    const { sizeKm, ...place } = pickSurprise(plate.name);
                    goTo({ ...place, sizeKm });
                  }}
                >
                  <Dices size={20} aria-hidden="true" />
                  {t("plate.surprise")}
                </button>
                <button
                  type="button"
                  className="plate-btn plate-btn--soft"
                  onClick={() => setSheet("adjust")}
                >
                  <SlidersHorizontal size={20} aria-hidden="true" />
                  {t("plate.adjust")}
                </button>
                <button
                  type="button"
                  className="plate-btn plate-btn--soft"
                  onClick={() => setSheet("route")}
                >
                  <Route size={20} aria-hidden="true" />
                  {t("plate.route.button")}
                </button>
                <button
                  type="button"
                  className="plate-btn plate-btn--soft"
                  onClick={() => download("studio")}
                >
                  <Box size={20} aria-hidden="true" />
                  {t("plate.studio")}
                </button>
              </div>
            </div>

            <div className="plate-cta">
              <button
                type="button"
                className="plate-btn plate-btn--primary"
                disabled={!geometry || !fullDetail || mode === "move"}
                onClick={() => setSheet("download")}
              >
                <Download size={20} aria-hidden="true" />
                {t("plate.download")}
              </button>
              <button
                type="button"
                className="plate-icon-btn plate-icon-btn--large"
                onClick={share}
                aria-label={t("plate.share")}
              >
                <Share2 size={22} />
              </button>
            </div>
          </section>
        )}
      </main>

      <Suspense fallback={null}>
        {sheet === "adjust" && (
          <AdjustSheet
            plate={plate}
            autoExaggeration={autoHeight}
            relief={geometry ? geometry.max - geometry.min : 0}
            contourM={
              geometry
                ? contourInterval(geometry.min, geometry.max, DENSITY_LINES[plate.density])
                : null
            }
            slope={slope ? { maxDegrees: slope.maxDegrees, steepShare: slope.steepShare } : null}
            elevationMeta={terrain.status === "ready" ? terrain.value.meta : undefined}
            openTopoKey={openTopoKey}
            onOpenTopoKey={setOpenTopoKey}
            onChange={update}
            onClose={() => setSheet(null)}
          />
        )}
        {sheet === "explore" && (
          <ExploreSheet
            saved={saved}
            comparing={comparePlace?.name ?? null}
            onOpen={(place) => {
              setSheet(null);
              setComparePlace(null);
              goTo(explorePlate(place) as PlateSettings);
            }}
            onCompare={(place) => {
              setComparePlace(place);
              if (place) setSheet(null);
            }}
            onLesson={(id) => {
              setSheet(null);
              setMode("plate");
              const place = EXPLORE_ALL.find((p) => p.id === lessonById(id)?.place);
              if (place) {
                setComparePlace(null);
                goTo(explorePlate(place) as PlateSettings);
              }
              showLessonStep(id, 0);
            }}
            onSaveOffline={async () => {
              try {
                await cachePlateOffline(
                  bounds,
                  [PREVIEW_CELLS, GRID_CELLS],
                  basemap,
                  window.innerWidth >= 900 ? 2048 : 1024,
                  undefined,
                  imageryDay,
                );
                const entry: SavedPlate = {
                  name: plate.name,
                  lat: plate.lat,
                  lon: plate.lon,
                  sizeKm: plate.sizeKm,
                  savedAt: Date.now(),
                  plate,
                };
                const next = [
                  entry,
                  ...saved.filter((s) => s.name !== plate.name || s.lat !== plate.lat),
                ];
                setSaved(next);
                writeSaved(next);
                notify(t("plate.explore.savedDone"), { tone: "success" });
              } catch {
                notify(t("plate.downloadFailed"), { tone: "error" });
                reportProblem("offline");
              }
            }}
            onOpenSaved={(entry) => {
              setSheet(null);
              goTo({ ...entry.plate, lat: entry.lat, lon: entry.lon } as PlateSettings);
            }}
            onDeleteSaved={(entry) => {
              const next = saved.filter((s) => s.savedAt !== entry.savedAt);
              setSaved(next);
              writeSaved(next);
            }}
            onClose={() => setSheet(null)}
          />
        )}
        {sheet === "trail" && trail && (
          <TrailSheet onClose={() => setSheet(null)}>
            <TrailCards summary={trail} countryCode={plate.countryCode} />
          </TrailSheet>
        )}
        {sheet === "route" && (
          <RouteSheet
            plate={plate}
            profile={profile}
            profileTitle={
              measure ? t("plate.profile.line") : `${title} · ${t("plate.profile.route")}`
            }
            profileDay={profileDay < tracks.length ? profileDay : -1}
            onProfileDay={setProfileDay}
            view={
              view ? { percent: Math.round(view.fraction * 100), farthestM: view.farthestM } : null
            }
            rain={
              rain
                ? {
                    lengthM: rain.lengthM,
                    dropM: rain.dropM,
                    reachesSea: rain.reachesSea,
                    catchmentKm2: rain.catchmentKm2,
                    snapped: rain.snapped,
                  }
                : null
            }
            onChange={update}
            onImported={(center, trackName) => {
              // The track's own name goes on the plate's note line, the place on the title.
              if (trackName && !plate.note.trim()) update({ note: trackName.slice(0, 80) });
              void relabel(center.lat, center.lon, trackName.slice(0, 80));
            }}
            onPick={(kind) => {
              setSheet(null);
              setPicking(kind === "marker" ? { kind } : { kind, first: null });
            }}
            onClose={() => setSheet(null)}
          />
        )}
        {sheet === "download" && (
          <DownloadSheet
            onDownload={download}
            onClose={() => setSheet(null)}
            satellite={basemap !== null}
            video={videoType() !== null}
            north={northInPictures}
            onNorth={setNorthInPictures}
          />
        )}
      </Suspense>
      {/* Shown over the camera view during WebXR AR. */}
      <div ref={arOverlayRef} className="plate-ar-overlay" hidden={!arSession}>
        <p>{t("plate.ar.hint")}</p>
        <button type="button" className="plate-btn plate-btn--light" onClick={() => arSession?.()}>
          {t("plate.close")}
        </button>
      </div>
      <Toaster />
    </div>
  );
}

/** The plate image with a caption underneath, on the plate's own paper colour. */
async function composePoster(
  shot: HTMLCanvasElement,
  plate: PlateSettings,
  caption: { title: string; subtitle: string },
  credit: string,
  north: number | null,
): Promise<Blob> {
  const size = shot.width;
  const canvas = Object.assign(document.createElement("canvas"), {
    width: size,
    height: Math.round(size * 1.25),
  });
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = plate.paper;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // Crop the plate to its visible pixels and centre it above the caption.
  const { data } = shot.getContext("2d")!.getImageData(0, 0, size, size);
  let left = size,
    right = 0,
    top = size,
    bottom = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (data[(y * size + x) * 4 + 3] < 8) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  if (right > left && bottom > top) {
    const width = right - left + 1;
    const height = bottom - top + 1;
    const scale = Math.min((size * 0.84) / width, (size * 0.86) / height);
    const drawWidth = width * scale;
    const drawHeight = height * scale;
    ctx.drawImage(
      shot,
      left,
      top,
      width,
      height,
      (size - drawWidth) / 2,
      size * 0.52 - drawHeight / 2,
      drawWidth,
      drawHeight,
    );
  }
  const unit = size / 1000;
  if (north !== null) drawNorth(ctx, size - 80 * unit, 80 * unit, 42 * unit, north);
  ctx.fillStyle = plate.ink;
  ctx.textAlign = "center";
  ctx.font = `500 ${46 * unit}px "JetBrains Mono", ui-monospace, Menlo, monospace`;
  ctx.letterSpacing = `${10 * unit}px`;
  ctx.fillText(caption.title, size / 2, size + 95 * unit);
  ctx.font = `400 ${22 * unit}px "JetBrains Mono", ui-monospace, Menlo, monospace`;
  ctx.letterSpacing = `${3 * unit}px`;
  ctx.fillText(caption.subtitle, size / 2, size + 145 * unit);
  ctx.globalAlpha = 0.55;
  ctx.font = `400 ${13 * unit}px ui-monospace, Menlo, monospace`;
  ctx.letterSpacing = "0px";
  ctx.fillText(
    `${plate.lat.toFixed(4)}°, ${plate.lon.toFixed(4)}° · ${plate.sizeKm} km · teetang.art${credit ? ` · ${credit}` : ""}`,
    size / 2,
    canvas.height - 40 * unit,
  );
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("toBlob failed"))),
      "image/png",
    ),
  );
}

const PANEL_FOLD_KEY = "teetangart.plate.panelFolded";

function readPanelFolded(): boolean {
  try {
    const saved = window.localStorage.getItem(PANEL_FOLD_KEY);
    if (saved !== null) return saved === "1";
  } catch {
    // No saved choice; fall through to the screen's size.
  }
  // A very short screen (an iPhone SE in Safari) leaves the plate too little room with the
  // controls out, so they start folded there until the visitor chooses otherwise.
  return window.innerHeight < 600;
}

function savePanelFolded(folded: boolean) {
  try {
    window.localStorage.setItem(PANEL_FOLD_KEY, folded ? "1" : "0");
  } catch {
    // The controls still fold; they just open again next visit.
  }
}

export default function PlatePage({ embed = false }: { embed?: boolean }) {
  return (
    <I18nProvider>
      <PlateApp embed={embed} />
    </I18nProvider>
  );
}
