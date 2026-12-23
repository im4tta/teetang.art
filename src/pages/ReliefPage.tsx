import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  CheckCircle2,
  Image as ImageIcon,
  MapPin,
  Minus,
  Plus,
  RotateCcw,
  Share2,
  SlidersHorizontal,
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
import { LABEL_FONTS } from "@/features/plate/extras";
import { printSoups, writeStl } from "@/features/plate/printModel";
import { Choice, ColorField, Range, Section, Switch } from "@/features/relief/controls";
import {
  FilamentColours,
  NameplateControls,
  TerrainControls,
  WordFields,
} from "@/features/relief/panels";
import { isCambodian } from "@/features/relief/cambodia";
import { NO_FIGURE, drawOverlay, pinsFor, ranksOf } from "@/features/relief/figures";
import MapLegend from "@/features/legend/MapLegend";
import MapCompass from "@/features/compass/MapCompass";
import { useNorthInPictures } from "@/features/compass/useNorthInPictures";
import { useLegendOpen } from "@/features/legend/useLegendOpen";
import { reliefLegend } from "@/features/legend/reliefLegend";
import KeyFigures from "@/features/relief/KeyFigures";
import { figuresFor } from "@/features/relief/mapData";
import PlaceBrowser from "@/features/relief/PlaceBrowser";
import PlaceSet from "@/features/relief/PlaceSet";
import ReliefSearch from "@/features/relief/ReliefSearch";
import { ReliefScene } from "@/features/relief/ReliefScene";
import { TITLE_FONTS, drawPoster } from "@/features/relief/poster";
import { loadPlaces, type ReliefPlace } from "@/features/relief/places";
import { RELIEF_LOOKS, paintSurface } from "@/features/relief/reliefPaint";
import {
  DEFAULT_RELIEF,
  FEATURED,
  POSTER_FORMATS,
  RELIEF_MAX_MM,
  SEA_MAX,
  buildReliefLink,
  placesPatch,
  readRelief,
  writeRelief,
  type ReliefSettings,
} from "@/features/relief/reliefSettings";
import { slug } from "@/features/relief/slug";
import { useReliefModel } from "@/features/relief/useReliefModel";
import { build3mf } from "@/features/studio/meshJobs";
import "@/styles/plate.css";
import "@/styles/studio.css";
import "@/styles/relief.css";

const SAVE_DELAY_MS = 400;
/** Painting takes a moment: wait for a dragged colour or slider to rest. */
const PAINT_DELAY_MS = 120;
const FORMAT_NAMES = { "4x5": "4:5", "1x1": "1:1", "9x16": "9:16", "16x9": "16:9" };

/** A colour between two, or grey where there is no figure. */
function between(low: string, high: string, t: number | null): string {
  if (t === null) return NO_FIGURE;
  const at = (hex: string, k: number) => parseInt(hex.slice(k * 2, k * 2 + 2), 16);
  return `rgb(${[0, 1, 2].map((k) => Math.round(at(low, k) + (at(high, k) - at(low, k)) * t)).join(" ")})`;
}

function initialSettings(): ReliefSettings {
  const settings = readRelief(window.location.search);
  if (window.location.search) window.history.replaceState(window.history.state, "", "/relief");
  return settings;
}

function ReliefApp() {
  const { t, lang, toggleLang } = useI18n();
  const [settings, setSettings] = useState<ReliefSettings>(initialSettings);
  const [featured, setFeatured] = useState<ReliefPlace[]>([]);
  const [busy, setBusy] = useState<"stl" | "3mf" | "png" | null>(null);
  const [scene, setScene] = useState<ReliefScene | null>(null);
  const [failed, setFailed] = useState(false);
  const [browsing, setBrowsing] = useState<"one" | "several" | null>(null);
  const [legendOpen, setLegendOpen] = useLegendOpen();
  /** Null until chosen: maps of a figure say nothing without their legend. */
  const [northInPictures, setNorthInPictures] = useNorthInPictures();
  const [legendInPicture, setLegendInPicture] = useState<boolean | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useWheelScrollsRows(".plate-segmented, .plate-chips");

  const update = useCallback(
    (patch: Partial<ReliefSettings>) => setSettings((current) => ({ ...current, ...patch })),
    [],
  );
  const choosePlaces = useCallback(
    (ids: string[]) => {
      tapFeedback();
      update(placesPatch(ids));
    },
    [update],
  );
  const choosePlace = useCallback((id: string) => choosePlaces([id]), [choosePlaces]);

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

  const model = useReliefModel(settings);
  const { site, load, retry, missing, placeId, mesh, fields, heights, label, sea, autoSea } = model;
  const { caption, flag, filaments, solid, reports, closed, dims, credit, settled } = model;
  const { satelliteLayer, waterLayer, urbanLayer, roadLayer, shown } = model;
  const { data, metric, raised, canals, dataFailed, several, tooWide, tooSmall } = model;

  // ── 3D view ──
  useEffect(() => {
    if (scene && mesh) scene.setModel(mesh, label);
  }, [scene, mesh, label]);
  useEffect(() => {
    if (scene && placeId) scene.resetView();
  }, [scene, placeId]);
  useEffect(() => {
    if (!scene || !mesh || !fields || !heights || !site) return;
    const paint = () => {
      const texture = paintSurface(
        {
          // Without figures, as in other countries, the green look stands in.
          look: shown.look === "data" ? "green" : shown.look,
          filaments,
          ramp: shown.ramp,
          colors: {
            water: shown.waterColor,
            sea: shown.seaColor,
            road: shown.roadColor,
            city: shown.cityColor,
          },
          snow: shown.snow,
          mesh,
          fields,
          heights,
          bounds: site.bounds,
          satellite: satelliteLayer,
          water: waterLayer,
          urban: urbanLayer,
          roads: roadLayer,
        },
        window.innerWidth >= 900 ? 2048 : 1024,
      );
      const ranks = metric && data ? ranksOf(data.regions, metric) : [];
      drawOverlay(texture, {
        bounds: site.bounds,
        fills:
          metric && data
            ? data.regions.map(({ rings }, k) => ({
                rings,
                color: between(shown.dataLow, shown.dataHigh, ranks[k]),
              }))
            : [],
        // Puzzle pieces have their borders cut out already.
        outlines:
          site.view !== "puzzle" && (metric || shown.lines)
            ? (metric || !several ? (data?.regions ?? []) : site.pieces).map(({ rings }) => ({
                rings,
                color: "rgb(255 255 255 / 85%)",
              }))
            : [],
        sliver: data?.sliver,
        canals,
        canalColor: "#37b6e9",
      });
      scene.setSurface(texture);
    };
    const timer = setTimeout(paint, PAINT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [
    scene,
    mesh,
    fields,
    heights,
    site,
    shown.look,
    shown.ramp,
    shown.waterColor,
    shown.seaColor,
    shown.roadColor,
    shown.cityColor,
    shown.snow,
    shown.dataLow,
    shown.dataHigh,
    shown.lines,
    data,
    metric,
    several,
    canals,
    filaments,
    satelliteLayer,
    waterLayer,
    urbanLayer,
    roadLayer,
  ]);
  useEffect(() => {
    if (scene && label) scene.setPlateColours(label, filaments.label, filaments.letters);
  }, [scene, label, filaments.label, filaments.letters]);
  useEffect(() => {
    if (!scene) return;
    if (!data || !site || !fields) {
      void scene.setPins([]);
      return;
    }
    const across = fields.size - 1;
    const onLand = (x: number, z: number) =>
      fields.land[Math.round((z + 0.5) * across) * fields.size + Math.round((x + 0.5) * across)] >
      0;
    void scene.setPins(
      pinsFor(
        data,
        site.bounds,
        onLand,
        {
          values: shown.values ? metric : null,
          peaks: shown.peaks,
          sites: shown.sites,
          towns: shown.towns,
          pieces: shown.values,
        },
        shown.captionLang,
      ),
    );
  }, [
    scene,
    data,
    site,
    fields,
    metric,
    shown.values,
    shown.peaks,
    shown.sites,
    shown.towns,
    shown.captionLang,
  ]);
  const side = settings.sideColor
    ? `#${settings.sideColor}`
    : settings.look === "filament"
      ? filaments.base
      : null;
  const { bright, contrast, saturation, sunFrom, sunHigh, light, shadow } = settings;
  useEffect(() => {
    scene?.setStyle({ side, bright, contrast, saturation, sunFrom, sunHigh, light, shadow });
  }, [scene, side, bright, contrast, saturation, sunFrom, sunHigh, light, shadow]);

  const legend = useMemo(
    () =>
      site && mesh && fields
        ? reliefLegend(
            {
              settings: shown,
              filaments,
              data,
              metric,
              ground: raised ? null : { low: mesh.min, high: mesh.max },
              drawn: {
                water: !!waterLayer,
                sea: fields.land.some((land, k) => land <= 0 && fields.region[k] > 0),
                roads: !!roadLayer,
                cities: !!urbanLayer,
                canals: !!canals?.length,
              },
              borders: site.view !== "puzzle" && (!!metric || shown.lines) && !!data,
            },
            t,
          )
        : [],
    [
      site,
      mesh,
      fields,
      shown,
      filaments,
      data,
      metric,
      raised,
      waterLayer,
      roadLayer,
      urbanLayer,
      canals,
      t,
    ],
  );
  const withLegend = legendInPicture ?? !!metric;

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
          {
            format: settings.format,
            paper: `#${settings.paper}`,
            ink: `#${settings.ink}`,
            words: settings.words,
            font: settings.wordsFont,
            size: settings.wordsSize,
            legend: withLegend ? legend : null,
            north: northInPictures ? scene.north : null,
          },
        );
      } else if (kind === "stl") {
        blob = new Blob([writeStl(solid, `teetang.art ${site!.place.id}`)], { type: "model/stl" });
      } else {
        blob = await build3mf(
          printSoups(model.colourParts(), model.unitMm, mesh.baseDepth).map((part) => ({
            ...part,
            name: t(`relief.part.${part.id}` as TranslationKey),
            color: filaments[part.id],
          })),
          title,
        );
      }
      if (!blob) throw new Error("empty");
      const base = `teetang-${slug(site!.place.name)}-relief`;
      await triggerDownloadBlob(
        blob,
        kind === "png" ? `${base}.png` : `${base}-${Math.round(settings.widthMm)}mm.${kind}`,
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

  const canShowFigures = figuresFor(settings.place, settings.others) !== null;
  const figure = metric ? data!.info[metric]! : null;
  const ids = [settings.place, ...settings.others.split(",").filter(Boolean)];
  const onMap: ("peaks" | "towns" | "sites" | "canals" | "lines")[] = [
    "peaks",
    "towns",
    ...(ids.some(isCambodian) ? (["sites"] as const) : []),
    ...(ids.length === 1 && isCambodian(settings.place) ? (["canals"] as const) : []),
    ...(canShowFigures || ids.length > 1 ? (["lines"] as const) : []),
  ];
  const auto = t("plate.adj.auto");
  const ramp = settings.ramp.split("-");
  /** Everything as it came, for the place on screen. */
  const resetAll = () => {
    setSettings({
      ...DEFAULT_RELIEF,
      place: settings.place,
      others: settings.others,
      view: settings.view,
    });
    scene?.resetView();
    notify(t("relief.resetDone"), { tone: "success" });
  };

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
        <section
          className="studio-stage relief-stage"
          style={{ background: `#${settings.paper}`, color: `#${settings.ink}` }}
          aria-busy={load.status === "loading"}
        >
          {site && settings.words && (
            <div
              className="relief-caption"
              style={{ "--relief-words": settings.wordsSize } as CSSProperties}
            >
              <p className="relief-caption__kicker" data-script={script(caption.kicker)}>
                {caption.kicker}
              </p>
              <h2
                className="relief-caption__title"
                data-script={script(caption.title)}
                data-font={settings.wordsFont}
                style={{
                  fontFamily: `${TITLE_FONTS[settings.wordsFont].title}, "Kantumruy Pro", sans-serif`,
                  fontWeight: script(caption.title) ? 700 : TITLE_FONTS[settings.wordsFont].weight,
                }}
              >
                <span>{caption.title}</span>
                {flag && <img src={flag} alt="" />}
              </h2>
              <p className="relief-caption__line" data-script={script(caption.line)}>
                {caption.line}
              </p>
            </div>
          )}
          <div className="relief-view">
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
            {mesh && <MapCompass scene={scene} />}
          </div>
          {load.status === "loading" && (
            <p className="plate-stage__pill" role="status">
              <span className="plate-spinner" aria-hidden="true" />
              {t("plate.loading")}
            </p>
          )}
          {load.status === "error" && (
            <div className="relief-error" role="alert">
              <p>{t(load.reason === "no-border" ? "relief.noBorder" : "plate.error")}</p>
              <button type="button" className="plate-btn" onClick={retry}>
                {t("plate.retry")}
              </button>
            </div>
          )}
          {failed && (
            <p className="plate-stage__message" role="alert">
              {t("plate.noWebgl")}
            </p>
          )}
          <div className="relief-tools" role="toolbar" aria-label={t("studio.view")}>
            <button
              type="button"
              className="studio-tool"
              aria-label={t("relief.places")}
              title={t("relief.places")}
              aria-haspopup="dialog"
              onClick={() => setBrowsing("one")}
            >
              <MapPin size={18} aria-hidden="true" />
              <span className="relief-tools__text">{t("relief.places")}</span>
            </button>
            {(["angle", "top", "front"] as const).map((view) => (
              <button
                key={view}
                type="button"
                className="studio-tool"
                onClick={() => scene?.setView(view)}
              >
                {view === "angle" ? "3D" : t(`studio.view.${view}`)}
              </button>
            ))}
            <button
              type="button"
              className="studio-tool"
              aria-label={t("relief.zoomIn")}
              title={t("relief.zoomIn")}
              onClick={() => scene?.nudge(0, 0, 0.85)}
            >
              <Plus size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="studio-tool"
              aria-label={t("relief.zoomOut")}
              title={t("relief.zoomOut")}
              onClick={() => scene?.nudge(0, 0, 1.18)}
            >
              <Minus size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="studio-tool"
              aria-label={t("relief.reset")}
              title={t("relief.reset")}
              onClick={() => scene?.resetView()}
            >
              <RotateCcw size={18} aria-hidden="true" />
            </button>
          </div>
          {site && <p className="relief-credit">{credit}</p>}
        </section>
        <MapLegend
          groups={legend}
          open={legendOpen}
          onOpen={setLegendOpen}
          className="map-legend--over"
        />

        <section className="studio-panel">
          <ReliefSearch onSelect={choosePlace} />
          <div
            className="plate-chips relief-featured"
            role="group"
            aria-label={t("relief.featured")}
          >
            <button
              type="button"
              className="plate-chip relief-browse"
              aria-haspopup="dialog"
              onClick={() => setBrowsing("one")}
            >
              <MapPin size={16} aria-hidden="true" /> {t("relief.allPlaces")}
            </button>
            {featured.map((place) => (
              <button
                key={place.id}
                type="button"
                className="plate-chip"
                aria-pressed={settings.place === place.id && !settings.others}
                onClick={() => choosePlace(place.id)}
              >
                {(lang === "km" && place.nameKm) || place.name}
              </button>
            ))}
          </div>

          <PlaceSet
            settings={settings}
            tooSmall={
              settled ? tooSmall.map((place) => (lang === "km" && place.nameKm) || place.name) : []
            }
            onPlaces={choosePlaces}
            onView={(view) => update({ view, sea: -1, reliefMm: 0 })}
            onAdd={() => setBrowsing("several")}
          />

          <Section title={t("relief.look")}>
            <div className="relief-looks">
              <Choice
                label={t("relief.look")}
                showLabel={false}
                options={RELIEF_LOOKS.filter((id) => id !== "data" || canShowFigures).map((id) => ({
                  id,
                  text: t(`relief.look.${id}`),
                }))}
                value={settings.look}
                onChange={(look) => update({ look })}
              />
            </div>
            {settings.look === "filament" && (
              <>
                <p className="plate-note">{t("relief.filamentHint")}</p>
                <FilamentColours settings={settings} filaments={filaments} onChange={update} />
              </>
            )}
            {settings.look === "data" && data && metric && figure && (
              <>
                <div
                  className="plate-chips relief-metrics"
                  role="group"
                  aria-label={t("relief.metric")}
                >
                  {data.metrics.map((id) => (
                    <button
                      key={id}
                      type="button"
                      className="plate-chip"
                      aria-pressed={metric === id}
                      onClick={() => update({ metric: id, line: null })}
                    >
                      {t(`relief.metric.${id}`)}
                    </button>
                  ))}
                </div>
                <p className="plate-note">
                  {figure[lang === "km" ? "km" : "en"]} · {figure.source}.{" "}
                  {metric === "rice" && `${t("relief.riceNote")} `}
                  {t(figure.zero ? "relief.metricZero" : "relief.metricLow")}
                </p>
                <div className="relief-colors">
                  <ColorField
                    label={t("relief.dataLow")}
                    value={`#${settings.dataLow}`}
                    onChange={(dataLow) => update({ dataLow })}
                  />
                  <ColorField
                    label={t("relief.dataHigh")}
                    value={`#${settings.dataHigh}`}
                    onChange={(dataHigh) => update({ dataHigh })}
                  />
                </div>
                <div className="plate-toggles">
                  <Switch
                    label={t("relief.raise")}
                    checked={settings.raise}
                    onChange={(raise) => update({ raise })}
                  />
                  <Switch
                    label={t("relief.values")}
                    checked={settings.values}
                    onChange={(values) => update({ values })}
                  />
                </div>
              </>
            )}
            {settings.look === "custom" && (
              <div className="relief-colors">
                {(["low", "mid", "high"] as const).map((key, k) => (
                  <ColorField
                    key={key}
                    label={t(`relief.ramp.${key}`)}
                    value={`#${ramp[k]}`}
                    onChange={(hex) =>
                      update({ ramp: ramp.map((own, n) => (n === k ? hex : own)).join("-") })
                    }
                  />
                ))}
              </div>
            )}
            {!metric && (
              <div className="plate-toggles">
                {(["water", "cities", "roads"] as const)
                  .filter(() => !tooWide)
                  .map((key) => (
                    <Switch
                      key={key}
                      label={t(`relief.${key}`)}
                      checked={settings[key]}
                      onChange={(on) => update({ [key]: on })}
                    />
                  ))}
                {settings.look !== "satellite" && settings.look !== "filament" && (
                  <Switch
                    label={t("relief.snow")}
                    checked={settings.snow}
                    onChange={(snow) => update({ snow })}
                  />
                )}
              </div>
            )}
            {missing.length > 0 && (
              <p className="plate-note" role="status">
                {t("relief.layersMissing")}{" "}
                <button type="button" className="relief-link" onClick={retry}>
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
            {mesh && !raised && (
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
          </Section>

          <KeyFigures
            place={settings.place}
            others={settings.others}
            metric={settings.look === "data" ? (metric ?? settings.metric) : null}
            onMetric={
              canShowFigures ? (id) => update({ look: "data", metric: id, line: null }) : null
            }
            onRegion={(group) => update({ ...placesPatch([group]), look: "data" })}
          />

          <Section title={t("relief.onMap")}>
            <div className="plate-toggles">
              {onMap.map((key) => (
                <Switch
                  key={key}
                  label={t(
                    key !== "lines"
                      ? `relief.${key}`
                      : settings.place === "KH" && !several
                        ? "relief.lines"
                        : isCambodian(settings.place) && !several
                          ? "relief.districtLines"
                          : "relief.borders",
                  )}
                  checked={settings[key]}
                  onChange={(on) => update({ [key]: on })}
                />
              ))}
              {ids.length > 1 && settings.look !== "data" && settings.view !== "joined" && (
                <Switch
                  label={t("relief.values")}
                  checked={settings.values}
                  onChange={(values) => update({ values })}
                />
              )}
            </div>
            <p className="plate-note" role={dataFailed ? "alert" : undefined}>
              {t(dataFailed ? "relief.dataFailed" : "relief.onMapHint")}{" "}
              {dataFailed && (
                <button type="button" className="relief-link" onClick={retry}>
                  {t("plate.retry")}
                </button>
              )}
            </p>
          </Section>

          <Section title={t("relief.tone")} open={false}>
            {settings.look !== "filament" && (
              <div className="relief-colors">
                {(
                  [
                    ["waterColor", "relief.color.water", "2f7f9d"],
                    ["seaColor", "relief.color.sea", "15567f"],
                    ["roadColor", "relief.roads", "e9e4d8"],
                    ["cityColor", "relief.cities", "b6b0a4"],
                    ["sideColor", "relief.color.side", "6f5138"],
                  ] as const
                ).map(([key, text, usual]) => (
                  <ColorField
                    key={key}
                    label={t(text)}
                    value={`#${settings[key] || usual}`}
                    resetLabel={auto}
                    onChange={(hex) => update({ [key]: hex })}
                    onReset={settings[key] ? () => update({ [key]: "" }) : undefined}
                  />
                ))}
              </div>
            )}
            <Range
              id="relief-bright"
              label={t("relief.bright")}
              value={settings.bright}
              display={`${Math.round(settings.bright * 100)}%`}
              min={0.5}
              max={1.6}
              step={0.05}
              onChange={(bright) => update({ bright })}
            />
            <Range
              id="relief-contrast"
              label={t("relief.contrast")}
              value={settings.contrast}
              display={`${Math.round(settings.contrast * 100)}%`}
              min={0.5}
              max={1.6}
              step={0.05}
              onChange={(contrast) => update({ contrast })}
            />
            <Range
              id="relief-saturation"
              label={t("relief.saturation")}
              value={settings.saturation}
              display={`${Math.round(settings.saturation * 100)}%`}
              min={0}
              max={2}
              step={0.05}
              onChange={(saturation) => update({ saturation })}
            />
          </Section>

          <Section title={t("relief.light")} open={false}>
            <Range
              id="relief-sunFrom"
              label={t("relief.sunFrom")}
              value={settings.sunFrom}
              display={`${Math.round(settings.sunFrom)}°`}
              min={0}
              max={360}
              step={5}
              onChange={(sunFrom) => update({ sunFrom })}
            />
            <Range
              id="relief-sunHigh"
              label={t("relief.sunHigh")}
              value={settings.sunHigh}
              display={`${Math.round(settings.sunHigh)}°`}
              min={25}
              max={85}
              step={1}
              onChange={(sunHigh) => update({ sunHigh })}
            />
            <Range
              id="relief-light"
              label={t("relief.lightPower")}
              value={settings.light}
              display={`${Math.round(settings.light * 100)}%`}
              min={0.4}
              max={1.6}
              step={0.05}
              onChange={(light) => update({ light })}
            />
            <Range
              id="relief-shadow"
              label={t("relief.shadow")}
              value={settings.shadow}
              display={`${Math.round(settings.shadow * 100)}%`}
              min={0}
              max={0.6}
              step={0.02}
              onChange={(shadow) => update({ shadow })}
            />
            <div className="relief-colors">
              <ColorField
                label={t("relief.paper")}
                value={`#${settings.paper}`}
                onChange={(paper) => update({ paper })}
              />
              <ColorField
                label={t("relief.ink")}
                value={`#${settings.ink}`}
                onChange={(ink) => update({ ink })}
              />
            </div>
            <Choice
              label={t("relief.format")}
              options={POSTER_FORMATS.map((id) => ({ id, text: FORMAT_NAMES[id] }))}
              value={settings.format}
              onChange={(format) => update({ format })}
            />
          </Section>

          <Section title={t("relief.words")} open={false}>
            <Choice
              label={t("relief.captionLang")}
              showLabel={false}
              options={[
                { id: "en", text: "English" },
                { id: "km", text: "ខ្មែរ" },
              ]}
              value={settings.captionLang}
              onChange={(captionLang) =>
                update({ captionLang, kicker: null, title: null, line: null })
              }
            />
            <WordFields caption={caption} onChange={update} />
            <Choice
              label={t("relief.np.font")}
              options={LABEL_FONTS.map((id) => ({ id, text: t(`plate.font.${id}`), font: id }))}
              value={settings.wordsFont}
              onChange={(wordsFont) => update({ wordsFont })}
            />
            <Range
              id="relief-wordsSize"
              label={t("relief.np.text")}
              value={settings.wordsSize}
              display={`${Math.round(settings.wordsSize * 100)}%`}
              min={0.5}
              max={1.4}
              step={0.05}
              onChange={(wordsSize) => update({ wordsSize })}
            />
            <div className="plate-toggles">
              <Switch
                label={t("relief.showWords")}
                checked={settings.words}
                onChange={(words) => update({ words })}
              />
              <Switch
                label={t("city.save.legend")}
                checked={withLegend}
                onChange={setLegendInPicture}
              />
              <Switch
                label={t("map.northInPictures")}
                checked={northInPictures}
                onChange={setNorthInPictures}
              />
              <Switch
                label={t("relief.flag")}
                checked={settings.flag}
                onChange={(flag) => update({ flag })}
              />
            </div>
            <p className="plate-note">{t("relief.peopleHint")}</p>
          </Section>

          <Section title={t("plate.adj.nameplate")}>
            <NameplateControls settings={settings} filaments={filaments} onChange={update} />
          </Section>

          <Section title={t("studio.terrain")} open={false}>
            <TerrainControls settings={settings} onChange={update} />
          </Section>

          <Section title={t("relief.print")}>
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
          </Section>

          <Link
            to="/relief/studio"
            className="plate-btn plate-btn--soft"
            // The draft is saved a moment after each change: save it now.
            onClick={() => writeRelief(settings)}
          >
            <SlidersHorizontal size={18} aria-hidden="true" />
            {t("relief.openStudio")}
          </Link>

          <button type="button" className="plate-btn plate-btn--soft" onClick={resetAll}>
            <RotateCcw size={18} aria-hidden="true" />
            {t("relief.resetAll")}
          </button>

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
      {browsing && (
        <PlaceBrowser
          current={settings.place}
          others={settings.others}
          gathering={browsing === "several"}
          onSelect={choosePlaces}
          onClose={() => setBrowsing(null)}
        />
      )}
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
