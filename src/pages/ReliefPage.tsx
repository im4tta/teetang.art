import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  CheckCircle2,
  Image as ImageIcon,
  RotateCcw,
  Share2,
  TriangleAlert,
} from "lucide-react";
import { I18nProvider, useI18n } from "@/context/i18n/context";
import type { TranslationKey } from "@/context/i18n/types";
import Toaster from "@/components/ui/Toaster";
import { notify } from "@/services/notify";
import { shareOrCopy } from "@/services/share/shareSheet";
import { triggerDownloadBlob } from "@/services/export/fileDownloader";
import { tapFeedback } from "@/utils/haptics";
import { useWheelScrollsRows } from "@/hooks/useWheelScrollsRows";
import { BASEMAPS } from "@/features/plate/basemaps";
import {
  loadRoads,
  loadTileDrape,
  loadUrbanMask,
  loadWaterMask,
  maskToGrid,
} from "@/features/plate/drape";
import { loadHeightGrid } from "@/features/plate/elevation";
import type { HeightGrid } from "@/features/plate/elevationCore";
import { buildNameplate, type LabelSolid } from "@/features/plate/extras";
import { printSoups, writeStl } from "@/features/plate/printModel";
import ReliefSearch from "@/features/relief/ReliefSearch";
import { ReliefScene, labelSoup } from "@/features/relief/ReliefScene";
import { drawPoster, flagUrl } from "@/features/relief/poster";
import {
  FRAME_MARGIN,
  areaKm2,
  frameFor,
  isOsmId,
  loadPlace,
  loadPlaces,
  type ReliefPlace,
  type Rings,
} from "@/features/relief/places";
import {
  buildReliefMesh,
  colourModel,
  regionFields,
  solidModel,
} from "@/features/relief/reliefModel";
import {
  FILAMENTS,
  RELIEF_LOOKS,
  outlineCoverage,
  paintSurface,
} from "@/features/relief/reliefPaint";
import {
  FEATURED,
  RELIEF_CELLS,
  RELIEF_MAX_MM,
  SEA_MAX,
  buildReliefLink,
  placeCaption,
  readRelief,
  writeRelief,
  type ReliefSettings,
} from "@/features/relief/reliefSettings";
import {
  build3mf,
  inspectParts,
  type PartReport,
  type PrintPart,
} from "@/features/studio/meshJobs";
import "@/styles/plate.css";
import "@/styles/studio.css";
import "@/styles/relief.css";

const SAVE_DELAY_MS = 400;
const CHECK_DELAY_MS = 500;
/** Roads only print as their own colour where the lines are wide enough on the ground. */
const ROAD_PRINT_KM = 150;
const SATELLITE = BASEMAPS.find((map) => map.id === "s2")!;

interface Site {
  place: ReliefPlace;
  rings: Rings;
  heights: HeightGrid;
  bounds: ReturnType<typeof frameFor>;
  area: number;
}
type Load = { status: "loading" } | { status: "error"; reason: string } | { status: "ready" };
type MapLayer = "satellite" | "water" | "urban" | "roads";
type Layers = Partial<Record<MapLayer, HTMLCanvasElement | null>>;

function initialSettings(): ReliefSettings {
  const settings = readRelief(window.location.search);
  if (window.location.search) window.history.replaceState(window.history.state, "", "/relief");
  return settings;
}

const slug = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .toLowerCase() || "place";

function Range({
  id,
  label,
  display,
  min,
  max,
  step,
  value,
  onChange,
  auto,
}: {
  id: string;
  label: string;
  display: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
  auto?: { label: string; on: boolean; reset: () => void };
}) {
  return (
    <div className="plate-field">
      <div className="plate-field__row">
        <label className="plate-field__label" htmlFor={id}>
          {label}
        </label>
        <output className="plate-field__value" htmlFor={id}>
          {display}
        </output>
        {auto && (
          <button
            type="button"
            className="plate-chip"
            aria-pressed={auto.on}
            aria-label={`${label}: ${auto.label}`}
            onClick={auto.reset}
          >
            {auto.label}
          </button>
        )}
      </div>
      <input
        id={id}
        type="range"
        className="plate-range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </div>
  );
}

function ReliefApp() {
  const { t, lang, toggleLang } = useI18n();
  const [settings, setSettings] = useState<ReliefSettings>(initialSettings);
  const [site, setSite] = useState<Site | null>(null);
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [layers, setLayers] = useState<Layers>({});
  const [missing, setMissing] = useState<MapLayer[]>([]);
  const [featured, setFeatured] = useState<ReliefPlace[]>([]);
  const [countryKm, setCountryKm] = useState("");
  const [label, setLabel] = useState<LabelSolid | null>(null);
  const [reports, setReports] = useState<PartReport[] | null>(null);
  const [busy, setBusy] = useState<"stl" | "3mf" | "png" | null>(null);
  const [scene, setScene] = useState<ReliefScene | null>(null);
  const [failed, setFailed] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useWheelScrollsRows(".plate-segmented, .plate-chips");

  const update = useCallback(
    (patch: Partial<ReliefSettings>) => setSettings((current) => ({ ...current, ...patch })),
    [],
  );
  const choosePlace = useCallback(
    (place: string) => {
      tapFeedback();
      // Words, height and sea belong to the place they were set for.
      update({ place, sea: -1, reliefMm: 0, kicker: null, title: null, line: null });
    },
    [update],
  );

  useEffect(() => {
    const timer = setTimeout(() => writeRelief(settings), SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [settings]);

  useEffect(() => {
    let created: ReliefScene;
    try {
      created = new ReliefScene(canvasRef.current!);
    } catch {
      queueMicrotask(() => setFailed(true));
      return;
    }
    queueMicrotask(() => setScene(created));
    return () => created.dispose();
  }, []);

  useEffect(() => {
    loadPlaces().then(
      (places) =>
        setFeatured(FEATURED.map((id) => places.find((p) => p.id === id)).filter((p) => !!p)),
      () => undefined,
    );
  }, []);

  // The outline, then the terrain under it.
  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => setLoad({ status: "loading" }));
    (async () => {
      const { place, rings } = await loadPlace(settings.place, controller.signal);
      const bounds = frameFor(rings);
      const heights = await loadHeightGrid(bounds, settings.cells, controller.signal);
      if (controller.signal.aborted) return;
      setSite({ place, rings, bounds, heights, area: areaKm2(rings) });
      setLoad({ status: "ready" });
    })().catch((error: Error) => {
      if (!controller.signal.aborted) setLoad({ status: "error", reason: error.message });
    });
    return () => controller.abort();
  }, [settings.place, settings.cells, attempt]);

  const bounds = site?.bounds ?? null;
  const placeId = site?.place.id ?? "";
  // Map layers come after the model is up; it looks complete without them.
  const wanted = [
    settings.look === "satellite" && "satellite",
    settings.water && "water",
    settings.cities && "urban",
    settings.roads && "roads",
  ]
    .filter(Boolean)
    .join(",");
  const loaded = useRef<{ key: string; layers: Layers }>({ key: "", layers: {} });
  useEffect(() => {
    if (!bounds) return;
    const key = `${placeId}|${bounds.x0}`;
    if (loaded.current.key !== key) loaded.current = { key, layers: {} };
    const store = loaded.current.layers;
    const names = wanted.split(",").filter(Boolean) as MapLayer[];
    const controller = new AbortController();
    const show = () => {
      if (controller.signal.aborted) return;
      setLayers({ ...store });
      setMissing(names.filter((name) => store[name] === null));
    };
    queueMicrotask(show);
    const loaders: Record<MapLayer, () => Promise<HTMLCanvasElement>> = {
      satellite: () => loadTileDrape(bounds, SATELLITE, controller.signal),
      water: () => loadWaterMask(bounds, controller.signal),
      urban: () => loadUrbanMask(bounds, controller.signal),
      roads: () => loadRoads(bounds, controller.signal),
    };
    (async () => {
      // One at a time: each may open a map of its own.
      for (const name of names) {
        if (store[name]) continue;
        try {
          store[name] = await loaders[name]();
        } catch {
          if (controller.signal.aborted) return;
          store[name] = null;
        }
        show();
      }
    })();
    return () => controller.abort();
  }, [bounds, placeId, wanted, attempt]);

  const shown = useDeferredValue(settings);
  const size = site?.heights.size ?? 0;
  const coverage = useMemo(
    () => (site ? outlineCoverage(site.rings, site.bounds, size) : null),
    [site, size],
  );
  const landOnly = useMemo(
    () => (coverage ? regionFields(coverage, size, 0) : null),
    [coverage, size],
  );
  // Islands need sea between them to print in one piece.
  const islands = landOnly?.islands ?? 1;
  const autoSea = islands > 3 ? 0.28 : islands > 1 ? 0.16 : 0;
  const sea = shown.sea < 0 ? autoSea : shown.sea;
  const fields = useMemo(
    () => (coverage ? (sea > 0 ? regionFields(coverage, size, sea) : landOnly) : null),
    [coverage, size, sea, landOnly],
  );
  const unitMm = shown.widthMm * FRAME_MARGIN;

  const waterLayer = shown.water ? layers.water : null;
  const urbanLayer = shown.cities ? layers.urban : null;
  const roadLayer = shown.roads ? layers.roads : null;
  const waterGrid = useMemo(
    () => (waterLayer && size ? maskToGrid(waterLayer, size) : null),
    [waterLayer, size],
  );
  const cityGrid = useMemo(() => {
    if (!size || !site) return null;
    const urban = urbanLayer ? maskToGrid(urbanLayer, size) : null;
    const roads =
      roadLayer && site.bounds.sizeMeters < ROAD_PRINT_KM * 1000
        ? maskToGrid(roadLayer, size)
        : null;
    if (!urban || !roads) return urban ?? roads;
    return urban.map((value, k) => Math.max(value, roads[k]));
  }, [urbanLayer, roadLayer, size, site]);

  const mesh = useMemo(
    () =>
      site && fields
        ? buildReliefMesh({
            fields,
            heights: site.heights,
            reliefMm: shown.reliefMm,
            unitMm,
            baseMm: shown.baseMm,
            sizeMeters: site.bounds.sizeMeters,
            water: waterGrid,
            city: cityGrid,
          })
        : null,
    [site, fields, shown.reliefMm, shown.baseMm, unitMm, waterGrid, cityGrid],
  );

  // ── Captions ──
  useEffect(() => {
    const code = site?.place.countryCode;
    let cancelled = false;
    loadPlaces().then(
      (places) =>
        !cancelled && setCountryKm(places.find((entry) => entry.id === code)?.nameKm ?? ""),
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [site]);
  const written = useMemo(
    () =>
      site
        ? placeCaption(site.place, site.area, settings.captionLang, countryKm)
        : { kicker: "", title: "", line: "" },
    [site, settings.captionLang, countryKm],
  );
  const caption = {
    kicker: settings.kicker ?? written.kicker,
    title: settings.title ?? written.title,
    line: settings.line ?? written.line,
  };
  const flag = settings.flag && site ? flagUrl(site.place.countryCode) : null;

  const plateKey =
    shown.nameplate && mesh && caption.title.trim()
      ? JSON.stringify([caption, mesh.extent.z1, mesh.baseDepth, unitMm])
      : "";
  useEffect(() => {
    let cancelled = false;
    if (!plateKey) {
      queueMicrotask(() => !cancelled && setLabel(null));
    } else {
      const [words, south, baseDepth, widthMm] = JSON.parse(plateKey) as [
        typeof caption,
        number,
        number,
        number,
      ];
      buildNameplate(
        {
          title: words.title,
          lines: [words.kicker, words.line].filter((text) => text.trim()),
          font: "display",
          compass: false,
          scale: null,
        },
        // A separate piece, 6 mm in front of the model.
        { z: south + 6 / widthMm, baseDepth, widthMm, reliefMm: 0.8 },
      ).then(
        (value) => !cancelled && setLabel(value),
        () => !cancelled && setLabel(null),
      );
    }
    return () => {
      cancelled = true;
    };
  }, [plateKey]);

  // ── 3D view ──
  useEffect(() => {
    if (scene && mesh) scene.setModel(mesh, label);
  }, [scene, mesh, label]);
  useEffect(() => {
    if (scene && placeId) scene.resetView();
  }, [scene, placeId]);
  useEffect(() => {
    if (!scene || !mesh || !fields || !site) return;
    const texture = paintSurface(
      {
        look: shown.look,
        mesh,
        fields,
        heights: site.heights,
        bounds: site.bounds,
        satellite: layers.satellite,
        water: waterLayer,
        urban: urbanLayer,
        roads: roadLayer,
      },
      window.innerWidth >= 900 ? 2048 : 1024,
    );
    scene.setSurface(texture, shown.look === "filament");
  }, [scene, mesh, fields, site, shown.look, layers.satellite, waterLayer, urbanLayer, roadLayer]);

  // ── Printing ──
  const solid = useMemo<PrintPart[]>(() => {
    if (!mesh) return [];
    const parts: { id: string; soup: Float32Array }[] = [{ id: "terrain", soup: solidModel(mesh) }];
    if (label) parts.push({ id: "label", soup: labelSoup(label) });
    return printSoups(parts, unitMm, mesh.baseDepth).map((part) => ({
      ...part,
      name: part.id,
      color: FILAMENTS.land,
    }));
  }, [mesh, label, unitMm]);

  useEffect(() => {
    if (!solid.length) return;
    let cancelled = false;
    queueMicrotask(() => !cancelled && setReports(null));
    const timer = setTimeout(() => {
      inspectParts(solid).then(
        (value) => !cancelled && setReports(value),
        () => undefined,
      );
    }, CHECK_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [solid]);
  const closed = reports?.every((report) => report.closed) ?? false;

  const dims = mesh
    ? {
        width: (mesh.extent.x1 - mesh.extent.x0) * unitMm,
        depth:
          ((label ? label.rect.z0 + label.rect.depth : mesh.extent.z1) - mesh.extent.z0) * unitMm,
        height: (mesh.extent.top + mesh.baseDepth) * unitMm,
      }
    : null;

  const credit = [
    settings.look === "satellite" && layers.satellite ? SATELLITE.credit : "",
    `${t("relief.terrain")}: ${site?.heights.meta?.label ?? "AWS Terrain Tiles"}`,
    `${t("relief.borders")}: ${isOsmId(placeId) ? "© OpenStreetMap" : "Natural Earth"}`,
    !isOsmId(placeId) && (waterLayer || urbanLayer || roadLayer) ? "© OpenStreetMap" : "",
  ]
    .filter(Boolean)
    .join(" · ");

  const download = async (kind: "stl" | "3mf" | "png") => {
    if (!mesh || !scene || busy) return;
    setBusy(kind);
    // Let the spinner show before the heavy work blocks the page.
    await new Promise((resolve) => setTimeout(resolve, 30));
    try {
      const title = caption.title || site!.place.name;
      let blob: Blob | null;
      if (kind === "png") {
        blob = await drawPoster(
          caption,
          flag,
          (width, height) => scene.picture(width, height),
          `${credit} · teetang.art`,
        );
      } else if (kind === "stl") {
        blob = new Blob([writeStl(solid, `teetang.art ${site!.place.id}`)], { type: "model/stl" });
      } else {
        const parts: { id: keyof typeof FILAMENTS; soup: Float32Array }[] = colourModel(
          mesh,
          unitMm,
        );
        if (label) parts.push({ id: "label", soup: labelSoup(label) });
        blob = await build3mf(
          printSoups(parts, unitMm, mesh.baseDepth).map((part) => ({
            ...part,
            name: t(`relief.part.${part.id}` as TranslationKey),
            color: FILAMENTS[part.id],
          })),
          title,
        );
      }
      if (!blob) throw new Error("empty");
      const base = `teetang-${slug(site!.place.name)}-relief`;
      await triggerDownloadBlob(
        blob,
        kind === "png" ? `${base}.png` : `${base}-${Math.round(shown.widthMm)}mm.${kind}`,
      );
      notify(t("plate.downloaded"), { tone: "success" });
    } catch {
      notify(t("plate.downloadFailed"), { tone: "error" });
    } finally {
      setBusy(null);
    }
  };

  const share = async () => {
    const outcome = await shareOrCopy({
      title: `${caption.title} · teetang.art`,
      url: buildReliefLink(settings),
    });
    if (outcome === "copied") notify(t("plate.linkCopied"), { tone: "success" });
    if (outcome === "failed") notify(t("plate.downloadFailed"), { tone: "error" });
  };

  // What is on screen matches what the settings ask for.
  const settled = load.status === "ready" && placeId === settings.place;
  const script = (text: string) => (/[\u1780-\u17ff]/.test(text) ? "khmer" : undefined);

  return (
    <div className="plate-page studio-page relief-page">
      <header className="plate-header">
        <Link to="/" className="plate-brand" aria-label={t("relief.back")}>
          <ArrowLeft size={22} aria-hidden="true" />
          <span>teetang.art</span>
        </Link>
        <h1 className="plate-header__title">{t("relief.title")}</h1>
        <button
          type="button"
          className="plate-icon-btn"
          onClick={share}
          aria-label={t("relief.share")}
          title={t("relief.share")}
        >
          <Share2 size={20} aria-hidden="true" />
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

      <main className="studio-main">
        <section className="studio-stage relief-stage" aria-busy={load.status === "loading"}>
          {site && (
            <div className="relief-caption">
              <p className="relief-caption__kicker" data-script={script(caption.kicker)}>
                {caption.kicker}
              </p>
              <h2 className="relief-caption__title" data-script={script(caption.title)}>
                <span>{caption.title}</span>
                {flag && <img src={flag} alt="" />}
              </h2>
              <p className="relief-caption__line" data-script={script(caption.line)}>
                {caption.line}
              </p>
            </div>
          )}
          <canvas
            ref={canvasRef}
            className="relief-canvas"
            role="img"
            tabIndex={0}
            aria-label={`${caption.title} ${t("relief.title")}. ${t("plate.a11y.keys")}`}
            data-ready={scene && mesh && settled ? "true" : "false"}
            data-place={placeId}
            onKeyDown={(event) => {
              const moves: Record<string, [number, number, number]> = {
                ArrowLeft: [-12, 0, 1],
                ArrowRight: [12, 0, 1],
                ArrowUp: [0, -6, 1],
                ArrowDown: [0, 6, 1],
                "+": [0, 0, 0.88],
                "=": [0, 0, 0.88],
                "-": [0, 0, 1.14],
              };
              if (event.key === "0" || event.key === "Home") scene?.resetView();
              else if (moves[event.key]) scene?.nudge(...moves[event.key]);
              else return;
              event.preventDefault();
            }}
          />
          {load.status === "loading" && (
            <p className="plate-stage__pill" role="status">
              <span className="plate-spinner" aria-hidden="true" />
              {t("plate.loading")}
            </p>
          )}
          {load.status === "error" && (
            <div className="relief-error" role="alert">
              <p>{t(load.reason === "no-border" ? "relief.noBorder" : "plate.error")}</p>
              <button type="button" className="plate-btn" onClick={() => setAttempt((n) => n + 1)}>
                {t("plate.retry")}
              </button>
            </div>
          )}
          {failed && (
            <p className="plate-stage__message" role="alert">
              {t("plate.noWebgl")}
            </p>
          )}
          <button
            type="button"
            className="plate-icon-btn relief-reset"
            aria-label={t("relief.reset")}
            title={t("relief.reset")}
            onClick={() => scene?.resetView()}
          >
            <RotateCcw size={18} aria-hidden="true" />
          </button>
          {site && <p className="relief-credit">{credit}</p>}
        </section>

        <section className="studio-panel">
          <ReliefSearch onSelect={choosePlace} />
          <div className="plate-chips" role="group" aria-label={t("relief.featured")}>
            {featured.map((place) => (
              <button
                key={place.id}
                type="button"
                className="plate-chip"
                aria-pressed={settings.place === place.id}
                onClick={() => choosePlace(place.id)}
              >
                {(lang === "km" && place.nameKm) || place.name}
              </button>
            ))}
          </div>

          <details className="studio-section" open>
            <summary>
              <span>{t("relief.look")}</span>
            </summary>
            <div className="studio-section__body">
              <div
                className="plate-segmented plate-segmented--wide"
                role="group"
                aria-label={t("relief.look")}
              >
                {RELIEF_LOOKS.map((look) => (
                  <button
                    key={look}
                    type="button"
                    aria-pressed={settings.look === look}
                    onClick={() => update({ look })}
                  >
                    {t(`relief.look.${look}`)}
                  </button>
                ))}
              </div>
              {settings.look === "filament" && (
                <p className="plate-note">{t("relief.filamentHint")}</p>
              )}
              <div className="plate-toggles">
                {(["water", "cities", "roads"] as const).map((key) => (
                  <label key={key} className="plate-switch">
                    <input
                      type="checkbox"
                      checked={settings[key]}
                      onChange={(event) => update({ [key]: event.target.checked })}
                    />
                    <span>{t(`relief.${key}`)}</span>
                  </label>
                ))}
              </div>
              {missing.length > 0 && (
                <p className="plate-note" role="status">
                  {t("relief.layersMissing")}{" "}
                  <button
                    type="button"
                    className="relief-link"
                    onClick={() => setAttempt((n) => n + 1)}
                  >
                    {t("plate.retry")}
                  </button>
                </p>
              )}
              <Range
                id="relief-height"
                label={t("relief.height")}
                value={settings.reliefMm || (mesh?.reliefMm ?? 0)}
                display={`${(settings.reliefMm || (mesh?.reliefMm ?? 0)).toFixed(1)} mm`}
                min={0.5}
                max={RELIEF_MAX_MM}
                step={0.5}
                onChange={(reliefMm) => update({ reliefMm })}
                auto={{
                  label: t("plate.adj.auto"),
                  on: settings.reliefMm === 0,
                  reset: () => update({ reliefMm: 0 }),
                }}
              />
              {mesh && (
                <p className="plate-note">
                  {t("relief.exaggeration").replace(
                    "{times}",
                    mesh.exaggeration < 10
                      ? mesh.exaggeration.toFixed(1)
                      : String(Math.round(mesh.exaggeration)),
                  )}
                </p>
              )}
              <Range
                id="relief-sea"
                label={t("relief.sea")}
                value={settings.sea < 0 ? autoSea : settings.sea}
                display={
                  sea > 0 ? `${Math.round(((site?.bounds.sizeMeters ?? 0) / 1000) * sea)} km` : "–"
                }
                min={0}
                max={SEA_MAX}
                step={0.01}
                onChange={(value) => update({ sea: value })}
                auto={{
                  label: t("plate.adj.auto"),
                  on: settings.sea < 0,
                  reset: () => update({ sea: -1 }),
                }}
              />
              <p className="plate-note">{t("relief.seaHint")}</p>
            </div>
          </details>

          <details className="studio-section">
            <summary>
              <span>{t("relief.words")}</span>
            </summary>
            <div className="studio-section__body">
              <div
                className="plate-segmented plate-segmented--wide"
                role="group"
                aria-label={t("relief.captionLang")}
              >
                {(["en", "km"] as const).map((captionLang) => (
                  <button
                    key={captionLang}
                    type="button"
                    aria-pressed={settings.captionLang === captionLang}
                    onClick={() => update({ captionLang, kicker: null, title: null, line: null })}
                  >
                    {captionLang === "en" ? "English" : "ខ្មែរ"}
                  </button>
                ))}
              </div>
              {(["kicker", "title", "line"] as const).map((key) => (
                <label key={key} className="plate-field">
                  <span className="plate-field__label">
                    {t(key === "title" ? "relief.titleField" : `relief.${key}`)}
                  </span>
                  <input
                    type="text"
                    className="plate-input"
                    value={caption[key]}
                    maxLength={90}
                    onChange={(event) => update({ [key]: event.target.value })}
                  />
                </label>
              ))}
              <label className="plate-switch">
                <input
                  type="checkbox"
                  checked={settings.flag}
                  onChange={(event) => update({ flag: event.target.checked })}
                />
                <span>{t("relief.flag")}</span>
              </label>
            </div>
          </details>

          <details className="studio-section" open>
            <summary>
              <span>{t("relief.print")}</span>
            </summary>
            <div className="studio-section__body">
              <Range
                id="relief-width"
                label={t("relief.longest")}
                value={settings.widthMm}
                display={`${settings.widthMm} mm`}
                min={60}
                max={300}
                step={5}
                onChange={(widthMm) => update({ widthMm })}
              />
              <Range
                id="relief-base"
                label={t("studio.base")}
                value={settings.baseMm}
                display={`${settings.baseMm} mm`}
                min={3}
                max={30}
                step={0.5}
                onChange={(baseMm) => update({ baseMm })}
              />
              <fieldset className="plate-field">
                <legend className="plate-field__label">{t("studio.detail")}</legend>
                <div className="plate-segmented plate-segmented--wide">
                  {RELIEF_CELLS.map(({ cells, id }) => (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={settings.cells === cells}
                      onClick={() => update({ cells })}
                    >
                      {t(`studio.detail.${id}`)}
                    </button>
                  ))}
                </div>
              </fieldset>
              <label className="plate-switch">
                <input
                  type="checkbox"
                  checked={settings.nameplate}
                  onChange={(event) => update({ nameplate: event.target.checked })}
                />
                <span>{t("relief.nameplate")}</span>
              </label>
              {dims && (
                <p className="relief-dims">
                  {Math.round(dims.width)} × {Math.round(dims.depth)} × {dims.height.toFixed(1)} mm
                </p>
              )}
              <p
                className="studio-check"
                data-ok={reports ? String(closed) : undefined}
                role="status"
              >
                {!reports ? (
                  <>
                    <span className="plate-spinner" aria-hidden="true" /> {t("studio.checking")}
                  </>
                ) : closed ? (
                  <>
                    <CheckCircle2 size={18} aria-hidden="true" /> {t("studio.closed")}
                  </>
                ) : (
                  <>
                    <TriangleAlert size={18} aria-hidden="true" /> {t("studio.notClosed")}
                  </>
                )}
              </p>
              <p className="plate-note">{t("relief.printHint")}</p>
              <p className="plate-note">{t("relief.bordersHint")}</p>
            </div>
          </details>

          <div className="studio-export relief-export">
            {(
              [
                ["png", t("relief.downloadPng")],
                ["stl", "STL"],
                ["3mf", "3MF"],
              ] as const
            ).map(([kind, text]) => (
              <button
                key={kind}
                type="button"
                className={`plate-btn ${kind === "stl" ? "plate-btn--primary" : "plate-btn--soft"}`}
                disabled={!mesh || !settled || busy !== null}
                aria-busy={busy === kind}
                aria-label={t(`relief.download.${kind}`)}
                onClick={() => download(kind)}
              >
                {busy === kind ? (
                  <span className="plate-spinner" aria-hidden="true" />
                ) : kind === "png" ? (
                  <ImageIcon size={18} aria-hidden="true" />
                ) : null}
                {text}
              </button>
            ))}
          </div>
        </section>
      </main>
      <Toaster />
    </div>
  );
}

export default function ReliefPage() {
  return (
    <I18nProvider>
      <ReliefApp />
    </I18nProvider>
  );
}
