import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  Image as ImageIcon,
  Minus,
  Plus,
  RotateCcw,
  Share2,
  Video,
  X,
} from "lucide-react";
import { I18nProvider, useI18n } from "@/context/i18n/context";
import type { TranslationKey } from "@/context/i18n/types";
import Toaster from "@/components/ui/Toaster";
import { notify } from "@/services/notify";
import { shareOrCopy } from "@/services/share/shareSheet";
import { triggerDownloadBlob } from "@/services/export/fileDownloader";
import { useWheelScrollsRows } from "@/hooks/useWheelScrollsRows";
import { Choice, Range, Section, Switch } from "@/features/relief/controls";
import { slug } from "@/features/relief/slug";
import MapLegend from "@/features/legend/MapLegend";
import MapCompass from "@/features/compass/MapCompass";
import { useNorthInPictures } from "@/features/compass/useNorthInPictures";
import { useLegendOpen } from "@/features/legend/useLegendOpen";
import { videoType } from "@/features/plate/flyover";
import { sunAt } from "@/features/city/analysis";
import { LABEL_ROOM, calloutsFor, drawAnnotation, type Annotation } from "@/features/city/annotate";
import { CityScene, autoTall } from "@/features/city/CityScene";
import {
  BUILDING_MODES,
  LAYERS,
  MOST_KM,
  RAIN_LIMITS,
  SIZES_KM,
  SPACE_MODES,
  SPOTS,
  STREET_MODES,
  cityLink,
  readCity,
  writeCity,
  type CitySettings,
  type LayerId,
  type Spot,
} from "@/features/city/citySettings";
import { compareRows, count, legendFor, notesFor, totalsFor } from "@/features/city/describe";
import { buildingColors, paintLayer, type Findings } from "@/features/city/paint";
import PlacePicker from "@/features/city/PlacePicker";
import { maskOf } from "@/features/city/shape";
import { PLACE_KINDS, type CityData } from "@/features/city/types";
import { useCity, type CityLoad } from "@/features/city/useCity";
import { useFindings } from "@/features/city/useFindings";
import "@/styles/plate.css";
import "@/styles/studio.css";
import "@/styles/relief.css";
import "@/styles/city.css";

const SAVE_DELAY_MS = 400;
/** The stage is this wide before labels get their full size, and the legend its own column. */
const WIDE = 620;
const ROOMY = 1040;
const LEGEND_ROOM = 250;

type Export = "png" | "video" | "3mf" | "stl";

function initialSettings(): CitySettings {
  const settings = readCity(window.location.search);
  if (window.location.search) window.history.replaceState(window.history.state, "", "/city");
  return settings;
}

const dataOf = (load: CityLoad) => (load.status === "ready" ? load.data : null);

/** Paints each shown layer again only when what it shows has changed. */
function useStack(
  scene: CityScene | null,
  slot: 0 | 1,
  data: CityData | null,
  found: Findings,
  settings: CitySettings,
) {
  useEffect(() => {
    scene?.setCity(slot, data);
  }, [scene, slot, data]);
  const { layers, space, streets, kinds, walk } = settings;
  const shows = (id: LayerId) => layers.includes(id);
  const latest = useRef(settings);
  useEffect(() => {
    latest.current = settings;
  });
  const paint = useCallback(
    (id: LayerId) => {
      if (!scene || !data) return;
      const px = window.innerWidth >= 900 && data.bounds.sizeMeters > 2500 ? 2048 : 1536;
      scene.setPaint(
        slot,
        id,
        paintLayer(id, data, found, latest.current, window.innerWidth < 600 ? 1024 : px),
      );
    },
    [scene, slot, data, found],
  );
  const terrain = shows("terrain");
  useEffect(() => {
    if (terrain) paint("terrain");
    // Its picture depends on the city alone.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, data, terrain]);
  const green = shows("green");
  useEffect(() => {
    if (green) paint("green");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, data, green]);
  const rain = shows("rain");
  useEffect(() => {
    if (rain) paint("rain");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, data, rain, found.rain]);
  const open = shows("space");
  useEffect(() => {
    if (open) paint("space");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, data, open, space, found.open, found.shade]);
  const roads = shows("streets");
  useEffect(() => {
    if (roads) paint("streets");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, data, roads, streets, found.routes, found.walk, found.shade, walk]);
  const places = shows("places");
  useEffect(() => {
    if (places) paint("places");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, data, places, kinds]);
  const blocks = shows("buildings");
  useEffect(() => {
    if (blocks && scene && data)
      scene.setBuildingColors(slot, buildingColors(data, found, latest.current));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, slot, data, blocks, settings.buildings, found.rain]);
}

function CityApp() {
  const { t, lang, toggleLang } = useI18n();
  const [settings, setSettings] = useState<CitySettings>(initialSettings);
  const [scene, setScene] = useState<CityScene | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<Export | null>(null);
  const [progress, setProgress] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [comparing, setComparing] = useState(!!settings.other);
  const [inPictures, setInPictures] = useState(true);
  const [northInPictures, setNorthInPictures] = useNorthInPictures();
  const [plateMm, setPlateMm] = useState(160);
  const [stage, setStage] = useState(0);
  const [legendOpen, setLegendOpen] = useLegendOpen();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wordsRef = useRef<HTMLCanvasElement>(null);
  const press = useRef<[number, number] | null>(null);
  const film = useRef<AbortController | null>(null);
  useWheelScrollsRows(".plate-segmented, .plate-chips");

  const update = useCallback(
    (patch: Partial<CitySettings>) => setSettings((current) => ({ ...current, ...patch })),
    [],
  );
  useEffect(() => {
    const timer = setTimeout(() => writeCity(settings), SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [settings]);

  useEffect(() => {
    let created: CityScene;
    try {
      created = new CityScene(canvasRef.current!);
    } catch {
      queueMicrotask(() => setFailed(true));
      return;
    }
    queueMicrotask(() => setScene(created));
    const watcher = new ResizeObserver(([entry]) => setStage(entry.contentRect.width));
    watcher.observe(canvasRef.current!);
    return () => {
      watcher.disconnect();
      film.current?.abort();
      created.dispose();
    };
  }, []);

  const { spot, other } = settings;
  const first = useCity(spot, settings.sizeKm);
  const second = useCity(other, settings.sizeKm);
  const data = dataOf(first.load);
  const data2 = other ? dataOf(second.load) : null;
  const found = useFindings(first.load, settings, !!other);
  const found2 = useFindings(second.load, settings, !!other);
  useStack(scene, 0, data, found, settings);
  useStack(scene, 1, data2, found2, settings);

  useEffect(() => scene?.setLayers(settings.layers), [scene, settings.layers]);
  useEffect(() => scene?.setGap(settings.gap), [scene, settings.gap]);
  useEffect(() => scene?.setTall(settings.tall), [scene, settings.tall]);

  const named = useCallback((place: Spot) => (lang === "km" ? place.nameKm : place.name), [lang]);
  const cities = useMemo(() => (data ? (data2 ? [data, data2] : [data]) : []), [data, data2]);
  const annotation = useMemo((): Annotation => {
    const findings = [found, found2];
    return {
      notes: cities.map((city, k) =>
        notesFor(city, findings[k], settings, maskOf(city.shape, city.fine), t),
      ),
      names: [named(spot), other ? named(other) : ""],
      callouts: cities.flatMap((city, k) =>
        calloutsFor(k as 0 | 1, city, settings.layers, cities.length > 1 ? 2 : 5),
      ),
    };
  }, [cities, found, found2, settings, t, named, spot, other]);
  const legend = useMemo(
    () => (data ? legendFor(data, found, settings, t) : []),
    [data, found, settings, t],
  );

  // ── Words over the drawing ──
  const style = stage >= WIDE ? "wide" : "narrow";
  const roomy = stage >= ROOMY;
  useEffect(() => {
    scene?.setRoom({
      left: roomy && legendOpen ? LEGEND_ROOM : 8,
      right: settings.labels && data ? LABEL_ROOM[style] : 8,
      top: 26,
      bottom: 10,
    });
  }, [scene, style, roomy, legendOpen, settings.labels, data]);
  useEffect(() => {
    if (!scene) return;
    const draw = () => {
      const words = wordsRef.current;
      if (!words) return;
      const view = scene.view();
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      const [w, h] = [Math.round(view.width * ratio), Math.round(view.height * ratio)];
      if (words.width !== w || words.height !== h) Object.assign(words, { width: w, height: h });
      const ctx = words.getContext("2d")!;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, w, h);
      if (!settings.labels || !cities.length) return;
      ctx.scale(ratio, ratio);
      drawAnnotation(ctx, scene, view, cities, annotation, style, 1, {
        top: 8,
        bottom: view.height - 8,
      });
    };
    scene.setOnDraw(draw);
    scene.draw();
    void document.fonts.ready.then(() => scene.draw());
    return () => {
      scene.setOnDraw(null);
    };
  }, [scene, cities, annotation, style, settings.labels]);

  const tap = (x: number, y: number) => {
    const hit = scene?.pick(x, y);
    const city = hit ? cities[hit.slot] : null;
    if (!hit || !city) return setPicked(null);
    if (
      settings.streets === "walk" &&
      settings.layers.includes("streets") &&
      hit.building === null
    ) {
      setPicked(null);
      return update({ walk: hit.at });
    }
    if (hit.building === null) return setPicked(null);
    const { height, from } = city.buildings[hit.building];
    setPicked(
      `${t("city.info.height").replace("{n}", height.toFixed(1))} · ${t(`city.info.${from}`)}`,
    );
  };

  const title = other && data2 ? `${named(spot)} + ${named(other)}` : named(spot);
  const place = `${Math.abs(spot.lat).toFixed(2)}° ${spot.lat < 0 ? "S" : "N"}  ${Math.abs(spot.lon).toFixed(2)}° ${spot.lon < 0 ? "W" : "E"}`;
  const cut = spot.area
    ? t("city.kicker.area")
    : t("city.kicker.circle").replace("{n}", String(settings.sizeKm));
  const credits = [...new Set(cities.flatMap((city) => city.credits))];
  const elevation = first.load.status === "ready" ? first.load.elevation : "";
  const credit = [...credits, elevation].filter(Boolean).join(" · ");

  const save = async (kind: Export) => {
    if (!scene || !data || busy) return;
    setBusy(kind);
    setProgress(0);
    // Let the spinner show before the heavy work blocks the page.
    await new Promise((resolve) => setTimeout(resolve, 30));
    const base = `teetang-${slug(spot.name)}-layers`;
    const sheet = {
      title,
      lines: [`${place} · ${cut}`],
      annotation,
      cities,
      legend: inPictures ? legend : null,
      totals: totalsFor(data, t),
      credit: `${credit} · teetang.art`,
      north: northInPictures,
    };
    try {
      if (kind === "png") {
        const { drawSheet } = await import("@/features/city/poster");
        await triggerDownloadBlob(await drawSheet(scene, sheet), `${base}.png`);
      } else if (kind === "video") {
        const { recordCity } = await import("@/features/city/poster");
        film.current = new AbortController();
        const clip = await recordCity(
          scene,
          sheet,
          Math.max(0.6, settings.gap),
          setProgress,
          film.current.signal,
        );
        await triggerDownloadBlob(clip, `${base}.${videoType()!.extension}`);
      } else {
        const { layOut, plateParts } = await import("@/features/city/print");
        const parts = plateParts(data, found, settings, plateMm, t);
        if (kind === "3mf") {
          const { build3mf } = await import("@/features/studio/meshJobs");
          await triggerDownloadBlob(
            await build3mf(layOut(parts, plateMm), title),
            `${base}-${plateMm}mm.3mf`,
          );
        } else {
          const { deflate, writeStl, zip } = await import("@/features/plate/printModel");
          const files = await Promise.all(
            settings.layers
              .map((id) => ({ id, own: parts.filter((part) => part.layer === id) }))
              .filter(({ own }) => own.length)
              .map(async ({ id, own }, k) => {
                const model = new Uint8Array(writeStl(own, `teetang.art ${id}`));
                return {
                  name: `${String(k + 1).padStart(2, "0")}-${id}.stl`,
                  data: model,
                  packed: await deflate(model),
                };
              }),
          );
          await triggerDownloadBlob(zip(files, "application/zip"), `${base}-${plateMm}mm-stl.zip`);
        }
      }
      notify(t("plate.downloaded"), { tone: "success" });
    } catch (error) {
      if ((error as Error).name !== "AbortError")
        notify(t("plate.downloadFailed"), { tone: "error" });
    } finally {
      film.current = null;
      setBusy(null);
    }
  };

  const share = async () => {
    const outcome = await shareOrCopy({
      title: `${title} · teetang.art`,
      url: cityLink(settings),
    });
    if (outcome === "copied") notify(t("plate.linkCopied"), { tone: "success" });
    if (outcome === "failed") notify(t("plate.downloadFailed"), { tone: "error" });
  };

  const toggleLayer = (id: LayerId) =>
    update({
      layers: LAYERS.filter((own) =>
        own === id ? !settings.layers.includes(id) : settings.layers.includes(own),
      ),
    });
  const move = (id: Spot) => {
    setPicked(null);
    update({ spot: id, walk: [0.5, 0.5] });
  };

  const loads = other ? [first, second] : [first];
  const loading = loads.some(({ load }) => load.status === "loading");
  const broken = loads.find(({ load }) => load.status === "error");
  const missing = [...new Set(cities.flatMap((city) => city.missing))];
  const rough = loads.some(({ load }) => load.status === "ready" && load.rough);
  const leftOut = cities.reduce((sum, city) => sum + city.leftOut, 0);
  const shows = (id: LayerId) => settings.layers.includes(id);
  const usesSun =
    !!other ||
    (shows("space") && settings.space === "shade") ||
    (shows("streets") && settings.streets === "shade");
  const usesRain =
    !!other || shows("rain") || (shows("buildings") && settings.buildings === "rain");
  const sun = sunAt(spot.lat, settings.month, settings.hour).high;
  const months = useMemo(() => {
    const format = new Intl.DateTimeFormat(lang === "km" ? "km-KH" : "en-GB", { month: "long" });
    return Array.from({ length: 12 }, (_, k) => format.format(new Date(2026, k, 15)));
  }, [lang]);
  const tall = settings.tall || (data ? autoTall(data) : 1);

  return (
    <div className="plate-page studio-page relief-page city-page">
      <header className="plate-header">
        <Link to="/" className="plate-brand" aria-label={t("relief.back")}>
          <ArrowLeft size={22} aria-hidden="true" />
          <span>teetang.art</span>
        </Link>
        <h1 className="plate-header__title">{t("city.title")}</h1>
        <button
          type="button"
          className="plate-icon-btn"
          onClick={share}
          aria-label={t("city.share")}
          title={t("city.share")}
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
          className="studio-stage relief-stage city-stage"
          aria-busy={loading}
          data-roomy={roomy}
        >
          <div className="city-heading">
            <h2 lang={lang}>{title}</h2>
            <p>
              <span>{place}</span> · {cut}
            </p>
          </div>
          <div className="city-view">
            <canvas
              ref={canvasRef}
              className="relief-canvas"
              role="img"
              tabIndex={0}
              aria-label={`${title}. ${t("city.title")}. ${t("plate.a11y.keys")}`}
              data-ready={scene && data && !loading ? "true" : "false"}
              onPointerDown={(event) => (press.current = [event.clientX, event.clientY])}
              onPointerUp={(event) => {
                const from = press.current;
                press.current = null;
                // A drag turns the city; only a still press picks something.
                if (from && Math.hypot(event.clientX - from[0], event.clientY - from[1]) < 6)
                  tap(event.clientX, event.clientY);
              }}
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
                if (event.key === "0" || event.key === "Home") scene?.setView("angle");
                else if (moves[event.key]) scene?.nudge(...moves[event.key]);
                else return;
                event.preventDefault();
              }}
            />
            <canvas ref={wordsRef} className="city-words" aria-hidden="true" />
            {data && <MapCompass scene={scene} />}
            {roomy && data && (
              <MapLegend
                groups={legend}
                open={legendOpen}
                onOpen={setLegendOpen}
                className="map-legend--over"
              />
            )}
            {loading && (
              <p className="plate-stage__pill" role="status">
                <span className="plate-spinner" aria-hidden="true" />
                {t("city.loading")}
              </p>
            )}
            {picked && !loading && (
              <p className="plate-stage__pill" role="status">
                {picked}
              </p>
            )}
            {broken && broken.load.status === "error" && (
              <div className="relief-error" role="alert">
                <p>
                  {broken.load.reason === "too-wide"
                    ? t("city.tooWide").replace("{n}", String(MOST_KM))
                    : t("city.error")}
                </p>
                {broken.load.reason !== "too-wide" && (
                  <button type="button" className="plate-btn" onClick={broken.retry}>
                    {t("plate.retry")}
                  </button>
                )}
              </div>
            )}
            {failed && (
              <p className="plate-stage__message" role="alert">
                {t("plate.noWebgl")}
              </p>
            )}
          </div>
          <div className="city-pull">
            <span aria-hidden="true">{t("city.together")}</span>
            <input
              type="range"
              className="plate-range"
              aria-label={t("city.gap")}
              min={0}
              max={1}
              step={0.01}
              value={settings.gap}
              onChange={(event) => update({ gap: Number(event.target.value) })}
            />
            <span aria-hidden="true">{t("city.apart")}</span>
          </div>
          <div className="relief-tools" role="toolbar" aria-label={t("studio.view")}>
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
            {(
              [
                ["relief.zoomIn", Plus, () => scene?.nudge(0, 0, 0.85)],
                ["relief.zoomOut", Minus, () => scene?.nudge(0, 0, 1.18)],
                ["relief.reset", RotateCcw, () => scene?.setView("angle")],
              ] as const
            ).map(([key, Icon, run]) => (
              <button
                key={key}
                type="button"
                className="studio-tool"
                aria-label={t(key)}
                title={t(key)}
                onClick={run}
              >
                <Icon size={18} aria-hidden="true" />
              </button>
            ))}
          </div>
          {!roomy && data && (
            <MapLegend
              groups={legend}
              open={legendOpen}
              onOpen={setLegendOpen}
              className="map-legend--strip"
            />
          )}
          {data && !other && (
            <dl className="city-totals">
              {totalsFor(data, t).map(({ id, value, label }) => (
                <div key={id} data-total={id}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          )}
        </section>

        <section className="studio-panel">
          <p className="plate-note city-intro">{t("city.intro")}</p>
          <div className="plate-chips relief-featured" role="group" aria-label={t("city.place")}>
            {SPOTS.map((own) => (
              <button
                key={own.area}
                type="button"
                className="plate-chip"
                aria-pressed={spot.area === own.area}
                onClick={() => move(own)}
              >
                {named(own)}
              </button>
            ))}
          </div>

          <Section title={t("city.place")}>
            <PlacePicker spot={spot} onPick={move} />
            <Choice
              label={t("city.shape")}
              options={[
                ...(spot.area ? [{ id: "border", text: t("city.shape.border") }] : []),
                ...SIZES_KM.map((km) => ({
                  id: String(km),
                  text: `${t("city.shape.circle")} ${km} km`,
                })),
              ]}
              value={spot.area ? "border" : String(settings.sizeKm)}
              onChange={(id) => {
                if (id === "border") return;
                const { area: _, ...point } = spot;
                update({ spot: point, sizeKm: Number(id), walk: [0.5, 0.5] });
              }}
            />
            {rough && <p className="plate-note">{t("city.rough")}</p>}
            {missing.length > 0 && (
              <p className="plate-note" role="status">
                {t("city.missing")}{" "}
                {missing.map((id) => t(`city.missing.${id}` as TranslationKey)).join(", ")}.{" "}
                <button
                  type="button"
                  className="relief-link"
                  onClick={() => loads.forEach(({ retry }) => retry())}
                >
                  {t("plate.retry")}
                </button>
              </p>
            )}
            {leftOut > 0 && (
              <p className="plate-note">{t("city.leftOut").replace("{n}", count(leftOut))}</p>
            )}
            <button
              type="button"
              className="plate-btn plate-btn--soft"
              aria-expanded={comparing}
              onClick={() => {
                if (comparing) update({ other: null });
                setComparing(!comparing);
              }}
            >
              {comparing ? (
                <X size={18} aria-hidden="true" />
              ) : (
                <Plus size={18} aria-hidden="true" />
              )}
              {t(comparing ? "city.compare.off" : "city.compare.on")}
            </button>
            {comparing && (
              <>
                <div
                  className="plate-chips relief-featured"
                  role="group"
                  aria-label={t("city.compare.on")}
                >
                  {SPOTS.filter((own) => own.area !== spot.area).map((own) => (
                    <button
                      key={own.area}
                      type="button"
                      className="plate-chip"
                      aria-pressed={other?.area === own.area}
                      onClick={() => update({ other: own })}
                    >
                      {named(own)}
                    </button>
                  ))}
                </div>
                <PlacePicker spot={other} onPick={(own) => update({ other: own })} />
              </>
            )}
          </Section>

          {other && data && data2 && (
            <Section title={t("city.compare.title")}>
              <div className="city-table">
                <table>
                  <thead>
                    <tr>
                      <td />
                      <th scope="col">{named(spot)}</th>
                      <th scope="col">{named(other)}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {compareRows(
                      [
                        { data, found, mask: maskOf(data.shape, data.fine) },
                        { data: data2, found: found2, mask: maskOf(data2.shape, data2.fine) },
                      ],
                      t,
                    ).map(({ id, label, values }) => (
                      <tr key={id}>
                        <th scope="row">{label}</th>
                        {values.map((value, k) => (
                          <td key={k}>{value}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="plate-note">{t("city.compare.each")}</p>
            </Section>
          )}

          <Section title={t("city.layers")}>
            <ul className="city-layers">
              {[...LAYERS].reverse().map((id) => (
                <li key={id} data-layer={id}>
                  <Switch
                    label={t(`city.layer.${id}`)}
                    checked={shows(id)}
                    onChange={() => toggleLayer(id)}
                  />
                  {id === "buildings" && shows(id) && (
                    <Choice
                      label={t("city.layer.buildings")}
                      showLabel={false}
                      options={BUILDING_MODES.map((mode) => ({
                        id: mode,
                        text: t(`city.buildings.${mode}`),
                      }))}
                      value={settings.buildings}
                      onChange={(buildings) => update({ buildings })}
                    />
                  )}
                  {id === "streets" && shows(id) && (
                    <>
                      <Choice
                        label={t("city.layer.streets")}
                        showLabel={false}
                        options={STREET_MODES.map((mode) => ({
                          id: mode,
                          text: t(`city.streets.${mode}`),
                        }))}
                        value={settings.streets}
                        onChange={(streets) => update({ streets })}
                      />
                      {(settings.streets === "routes" || settings.streets === "walk") && (
                        <p className="plate-note">{t(`city.streets.${settings.streets}.hint`)}</p>
                      )}
                      {settings.streets === "walk" && found.walk && (
                        <div className="city-table">
                          <table>
                            <thead>
                              <tr>
                                <th scope="col">{t("city.walk.title")}</th>
                                {["5", "10", "15"].map((n) => (
                                  <th key={n} scope="col">
                                    {t("city.walk.min").replace("{n}", n)}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {PLACE_KINDS.map((kind) => (
                                <tr key={kind}>
                                  <th scope="row">{t(`city.place.${kind}`)}</th>
                                  {found.walk!.reach[kind].map((n, k) => (
                                    <td key={k}>{count(n)}</td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </>
                  )}
                  {id === "space" && shows(id) && (
                    <>
                      <Choice
                        label={t("city.layer.space")}
                        showLabel={false}
                        options={SPACE_MODES.map((mode) => ({
                          id: mode,
                          text: t(`city.space.${mode}`),
                        }))}
                        value={settings.space}
                        onChange={(space) => update({ space })}
                      />
                      <p className="plate-note">{t(`city.space.${settings.space}.hint`)}</p>
                    </>
                  )}
                  {id === "places" && shows(id) && (
                    <div
                      className="plate-chips relief-metrics"
                      role="group"
                      aria-label={t("city.layer.places")}
                    >
                      {PLACE_KINDS.map((kind) => (
                        <button
                          key={kind}
                          type="button"
                          className="plate-chip"
                          aria-pressed={settings.kinds.includes(kind)}
                          onClick={() =>
                            update({
                              kinds: PLACE_KINDS.filter((own) =>
                                own === kind
                                  ? !settings.kinds.includes(kind)
                                  : settings.kinds.includes(own),
                              ),
                            })
                          }
                        >
                          {t(`city.place.${kind}`)}
                        </button>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ul>
            <Range
              id="city-tall"
              label={t("city.tall")}
              value={tall}
              display={`× ${tall}`}
              min={0.5}
              max={8}
              step={0.5}
              onChange={(value) => update({ tall: value })}
              auto={{
                label: t("plate.adj.auto"),
                on: settings.tall === 0,
                reset: () => update({ tall: 0 }),
              }}
            />
            <div className="plate-toggles">
              <Switch
                label={t("city.labels")}
                checked={settings.labels}
                onChange={(labels) => update({ labels })}
              />
              <Switch label={t("legend.title")} checked={legendOpen} onChange={setLegendOpen} />
            </div>
          </Section>

          {usesRain && (
            <Section title={t("city.rain")}>
              <Range
                id="city-rain"
                label={t("city.rain.amount")}
                value={settings.mm}
                display={`${settings.mm} mm`}
                {...RAIN_LIMITS}
                onChange={(mm) => update({ mm })}
              />
              <p className="plate-note">
                {t("city.rain.hint").replace("{n}", String(Math.round(data?.groundStep ?? 30)))}
              </p>
            </Section>
          )}
          {usesSun && (
            <Section title={t("city.sun")}>
              <Range
                id="city-hour"
                label={t("city.sun.hour")}
                value={settings.hour}
                display={`${settings.hour}:00`}
                min={6}
                max={18}
                step={1}
                onChange={(hour) => update({ hour })}
              />
              <Range
                id="city-month"
                label={t("city.sun.month")}
                value={settings.month}
                display={months[settings.month - 1]}
                min={1}
                max={12}
                step={1}
                onChange={(month) => update({ month })}
              />
              <p className="plate-note">{t(sun <= 1 ? "city.sun.night" : "city.sun.hint")}</p>
            </Section>
          )}

          <Section title={t("city.save")}>
            <div className="city-saves">
              <button
                type="button"
                className="plate-btn plate-btn--primary"
                disabled={!data || loading || busy !== null}
                aria-busy={busy === "png"}
                onClick={() => save("png")}
              >
                {busy === "png" ? (
                  <span className="plate-spinner" aria-hidden="true" />
                ) : (
                  <ImageIcon size={18} aria-hidden="true" />
                )}
                {t("city.save.png")}
              </button>
              <button
                type="button"
                className="plate-btn plate-btn--soft"
                disabled={!data || loading || (busy !== null && busy !== "video") || !videoType()}
                aria-busy={busy === "video"}
                onClick={() => (busy === "video" ? film.current?.abort() : save("video"))}
              >
                {busy === "video" ? (
                  <X size={18} aria-hidden="true" />
                ) : (
                  <Video size={18} aria-hidden="true" />
                )}
                {busy === "video" ? `${Math.round(progress * 100)}%` : t("city.save.video")}
              </button>
            </div>
            <p className="plate-note">
              {t(videoType() ? "city.save.videoHint" : "city.save.noVideo")}
            </p>
            <div className="plate-toggles">
              <Switch label={t("city.save.legend")} checked={inPictures} onChange={setInPictures} />
              <Switch
                label={t("map.northInPictures")}
                checked={northInPictures}
                onChange={setNorthInPictures}
              />
            </div>
          </Section>

          <Section title={t("city.print")} open={false}>
            <p className="plate-note">{t("city.print.hint")}</p>
            <Range
              id="city-plate"
              label={t("city.print.width")}
              value={plateMm}
              display={`${plateMm} mm`}
              min={80}
              max={250}
              step={10}
              onChange={setPlateMm}
            />
            <div className="city-saves">
              {(["3mf", "stl"] as const).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  className="plate-btn plate-btn--soft"
                  disabled={!data || loading || busy !== null || !settings.layers.length}
                  aria-busy={busy === kind}
                  onClick={() => save(kind)}
                >
                  {busy === kind && <span className="plate-spinner" aria-hidden="true" />}
                  {t(`city.print.${kind}`)}
                </button>
              ))}
            </div>
          </Section>

          {credit && (
            <p className="plate-note city-credit">
              {t("city.data")}: {credit}
            </p>
          )}
        </section>
      </main>
      <Toaster />
    </div>
  );
}

export default function CityPage() {
  return (
    <I18nProvider>
      <CityApp />
    </I18nProvider>
  );
}
