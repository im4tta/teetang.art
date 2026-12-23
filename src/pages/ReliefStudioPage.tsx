/**
 * The 3D Studio for relief maps: the same model as the relief page, on a
 * printer bed, with the tools that matter for printing it.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  Grid3x3,
  Layers,
  MapPin,
  TriangleAlert,
} from "lucide-react";
import { I18nProvider, useI18n } from "@/context/i18n/context";
import type { TranslationKey } from "@/context/i18n/types";
import Toaster from "@/components/ui/Toaster";
import { notify } from "@/services/notify";
import { triggerDownloadBlob } from "@/services/export/fileDownloader";
import { useWheelScrollsRows } from "@/hooks/useWheelScrollsRows";
import { printSoups, writeStl } from "@/features/plate/printModel";
import { Range, Section } from "@/features/relief/controls";
import {
  FilamentColours,
  NameplateControls,
  TerrainControls,
  WordFields,
} from "@/features/relief/panels";
import PlaceBrowser from "@/features/relief/PlaceBrowser";
import { nameplateParts } from "@/features/relief/nameplateParts";
import { roomiestSpot, solidModel } from "@/features/relief/reliefModel";
import {
  RELIEF_MAX_MM,
  SEA_MAX,
  mapLink,
  placesPatch,
  readRelief,
  writeRelief,
  type ReliefSettings,
} from "@/features/relief/reliefSettings";
import { slug } from "@/features/relief/slug";
import MapLegend from "@/features/legend/MapLegend";
import { useLegendOpen } from "@/features/legend/useLegendOpen";
import { bandLegend, filamentLegend } from "@/features/legend/reliefLegend";
import { useReliefModel } from "@/features/relief/useReliefModel";
import BandColours from "@/features/studio/BandColours";
import { build3mf, type PrintPart } from "@/features/studio/meshJobs";
import { StudioScene, type StudioView } from "@/features/studio/StudioScene";
import {
  BED_SIZES,
  MATERIALS,
  changeHeights,
  colourChangeGuide,
  estimateFilament,
  readPrintSettings,
  writePrintSettings,
  type PrintSettings,
} from "@/features/studio/studioSettings";
import "@/styles/plate.css";
import "@/styles/studio.css";
import "@/styles/relief.css";

const SAVE_DELAY_MS = 400;
const VIEWS: StudioView[] = ["iso", "top", "front", "side"];

function initialSettings(): ReliefSettings {
  const settings = readRelief(window.location.search);
  if (window.location.search) {
    window.history.replaceState(window.history.state, "", "/relief/studio");
  }
  return settings;
}

function ReliefStudioApp() {
  const { t, lang, toggleLang } = useI18n();
  const [settings, setSettings] = useState<ReliefSettings>(initialSettings);
  const [print, setPrint] = useState<PrintSettings>(readPrintSettings);
  const [wireframe, setWireframe] = useState(false);
  const [section, setSection] = useState<number | null>(null);
  const [busy, setBusy] = useState<"stl" | "3mf" | "png" | null>(null);
  const [scene, setScene] = useState<StudioScene | null>(null);
  const [failed, setFailed] = useState(false);
  const [browsing, setBrowsing] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useWheelScrollsRows(".plate-segmented, .plate-chips");

  const update = useCallback(
    (patch: Partial<ReliefSettings>) => setSettings((current) => ({ ...current, ...patch })),
    [],
  );
  const updatePrint = useCallback(
    (patch: Partial<PrintSettings>) => setPrint((current) => ({ ...current, ...patch })),
    [],
  );

  const save = useCallback(() => {
    writeRelief(settings);
    writePrintSettings(print);
  }, [settings, print]);
  useEffect(() => {
    const timer = setTimeout(save, SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [save]);

  useEffect(() => {
    let created: StudioScene;
    try {
      created = new StudioScene(canvasRef.current!);
    } catch {
      queueMicrotask(() => setFailed(true));
      return;
    }
    queueMicrotask(() => setScene(created));
    return () => created.dispose();
  }, []);

  const model = useReliefModel(settings, { imagery: false });
  const { site, load, retry, missing, placeId, fields, mesh, label, unitMm, settled } = model;
  const { caption, filaments, solid, colourParts, reports, closed, dims, sea, autoSea } = model;
  const byHeight = settings.split === "height";

  // ── 3D view ──
  const bottomMm = (mesh?.baseDepth ?? 0) * unitMm;
  const topMm = dims?.height ?? 0;
  const changes = useMemo(() => changeHeights(print, bottomMm, topMm), [print, bottomMm, topMm]);
  const shown = useMemo<{ id: string; soup: Float32Array; color?: string }[]>(() => {
    if (!mesh) return [];
    if (!byHeight) return colourParts().map((part) => ({ ...part, color: filaments[part.id] }));
    const plate = label ? nameplateParts(label, mesh.baseDepth) : [];
    return [
      { id: "terrain", soup: solidModel(mesh) },
      ...plate.map((part) => ({ ...part, color: filaments[part.id] })),
    ];
  }, [mesh, label, byHeight, colourParts, filaments]);

  const [legendOpen, setLegendOpen] = useLegendOpen();
  const legend = useMemo(
    () =>
      !mesh
        ? []
        : [
            byHeight
              ? bandLegend(print.colors.slice(0, print.bands), changes, bottomMm, topMm, t)
              : filamentLegend(filaments, t),
          ],
    [mesh, byHeight, print.colors, print.bands, changes, bottomMm, topMm, filaments, t],
  );

  useEffect(() => {
    if (!scene || !mesh || !shown.length) return;
    const south = label ? label.rect.z0 + label.rect.depth : mesh.extent.z1;
    scene.setModel({ parts: shown, widthMm: unitMm, lift: mesh.baseDepth, reach: south });
  }, [scene, mesh, label, shown, unitMm]);
  useEffect(() => {
    scene?.setBands(print.colors.slice(0, print.bands), changes);
  }, [scene, print.colors, print.bands, changes]);
  useEffect(() => scene?.setBed(print.bedMm), [scene, print.bedMm]);
  useEffect(() => scene?.setWireframe(wireframe), [scene, wireframe]);
  useEffect(() => scene?.setSection(section), [scene, section]);
  const frameKey = mesh ? `${placeId}:${Math.round(unitMm / 20)}` : "";
  useEffect(() => {
    if (scene && frameKey) scene.setView("iso");
  }, [scene, frameKey]);

  // ── Printing ──
  const fitsBed = !dims || Math.max(dims.width, dims.depth) <= print.bedMm;
  const totals = reports?.reduce(
    (sum, report) => ({
      volume: sum.volume + report.volume,
      area: sum.area + report.area,
      triangles: sum.triangles + report.triangles,
    }),
    { volume: 0, area: 0, triangles: 0 },
  );
  const filament = totals ? estimateFilament(totals.volume, totals.area, print) : null;
  const title = caption.title || site?.place.name || "";
  const fileBase = `teetang-${slug(site?.place.name ?? "")}-relief-${Math.round(settings.widthMm)}mm`;

  /** Engraves the message and QR code where the bottom is widest. */
  const withUnderside = async (parts: PrintPart[]): Promise<PrintPart[]> => {
    const message = print.underside.trim();
    if (!fields || (!message && !print.qr)) return parts;
    const { subtract, undersideCutters } = await import("@/features/studio/cutouts");
    const spot = roomiestSpot(fields);
    const cutters = await undersideCutters({
      // The engraving's corners reach a little past half its width.
      widthMm: spot.r * 2 * unitMm * 0.8,
      message,
      link: print.qr ? mapLink(settings) : null,
    });
    for (const cutter of cutters) {
      for (let k = 0; k < cutter.length; k += 3) {
        cutter[k] += spot.x * unitMm;
        cutter[k + 1] -= spot.z * unitMm;
      }
    }
    return parts.map((part) =>
      part.id === "terrain" || part.id === "base"
        ? { ...part, soup: subtract(part.soup, cutters) }
        : part,
    );
  };

  const download = async (kind: "stl" | "3mf" | "png") => {
    if (!mesh || !scene || busy) return;
    setBusy(kind);
    // Let the spinner show before the heavy work blocks the page.
    await new Promise((resolve) => setTimeout(resolve, 30));
    try {
      let blob: Blob | null;
      if (kind === "png") {
        blob = await scene.snapshot();
      } else if (kind === "stl") {
        const parts = await withUnderside(solid);
        blob = new Blob([writeStl(parts, `teetang.art ${placeId}`)], { type: "model/stl" });
      } else {
        const parts: PrintPart[] = byHeight
          ? [
              ...solid
                .filter((part) => part.id === "terrain")
                .map((part) => ({ ...part, name: t("relief.terrain"), color: print.colors[0] })),
              ...printSoups(
                label ? nameplateParts(label, mesh.baseDepth) : [],
                unitMm,
                mesh.baseDepth,
              ).map((part) => ({
                ...part,
                name: t(`relief.part.${part.id}` as TranslationKey),
                color: filaments[part.id as "label" | "letters"],
              })),
            ]
          : printSoups(colourParts(), unitMm, mesh.baseDepth).map((part) => ({
              ...part,
              name: t(`relief.part.${part.id}` as TranslationKey),
              color: filaments[part.id],
            }));
        blob = await build3mf(await withUnderside(parts), title);
      }
      if (!blob) throw new Error("empty");
      await triggerDownloadBlob(blob, `${fileBase}.${kind}`);
      notify(t("plate.downloaded"), { tone: "success" });
    } catch {
      notify(t("plate.downloadFailed"), { tone: "error" });
    } finally {
      setBusy(null);
    }
  };

  const downloadGuide = async () => {
    const colors = print.colors.slice(0, print.bands);
    const guide = colourChangeGuide(changes, colors, print.layerMm, title);
    await triggerDownloadBlob(
      new Blob([guide], { type: "text/plain;charset=utf-8" }),
      `${fileBase}-colour-changes.txt`,
    );
    notify(t("plate.downloaded"), { tone: "success" });
  };

  const size = dims
    ? `${Math.round(dims.width)} × ${Math.round(dims.depth)} × ${dims.height.toFixed(1)} mm`
    : "…";
  const reliefMm = settings.reliefMm || (mesh?.reliefMm ?? 0);

  return (
    <div className="plate-page studio-page">
      <header className="plate-header">
        <Link
          to="/relief"
          className="plate-brand"
          aria-label={t("relief.backToMap")}
          onClick={save}
        >
          <ArrowLeft size={22} aria-hidden="true" />
          <span>{t("relief.title")}</span>
        </Link>
        <span className="plate-header__title">{t("relief.studio")}</span>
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
        <section className="studio-stage" aria-busy={load.status === "loading"}>
          <canvas
            ref={canvasRef}
            className="studio-canvas"
            role="img"
            aria-label={`${title} ${t("relief.studio")}`}
            data-ready={scene && mesh && settled ? "true" : "false"}
          />
          {load.status === "loading" && (
            <div className="plate-stage__loading" role="status">
              <span className="plate-spinner" aria-hidden="true" />
              {t("plate.loading")}
            </div>
          )}
          {load.status === "error" && (
            <div className="plate-stage__message" role="alert">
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

          <div className="studio-toolbar" role="toolbar" aria-label={t("studio.view")}>
            {VIEWS.map((view) => (
              <button
                key={view}
                type="button"
                className="studio-tool"
                onClick={() => scene?.setView(view)}
              >
                {t(`studio.view.${view}` as TranslationKey)}
              </button>
            ))}
            <button
              type="button"
              className="studio-tool"
              aria-pressed={wireframe}
              aria-label={t("studio.wireframe")}
              title={t("studio.wireframe")}
              onClick={() => setWireframe((on) => !on)}
            >
              <Grid3x3 size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="studio-tool"
              aria-label={t("studio.snapshot")}
              title={t("studio.snapshot")}
              disabled={!mesh || busy !== null}
              onClick={() => download("png")}
            >
              <Camera size={18} aria-hidden="true" />
            </button>
          </div>

          {dims && (
            <p className="studio-dims">
              {size}
              {!fitsBed && (
                <span className="studio-warn">
                  <TriangleAlert size={14} aria-hidden="true" /> {t("studio.tooBig")}
                </span>
              )}
            </p>
          )}

          <label className="studio-cut">
            <span>
              <Layers size={16} aria-hidden="true" /> {t("studio.section")}
            </span>
            <input
              type="range"
              className="plate-range"
              min={0}
              max={1}
              step={0.005}
              value={section === null ? 1 : section / Math.max(1, topMm)}
              onChange={(event) => {
                const value = Number(event.target.value);
                setSection(value >= 1 ? null : value * topMm);
              }}
            />
            <output>
              {section === null ? t("studio.sectionOff") : `${section.toFixed(1)} mm`}
            </output>
          </label>
        </section>
        <MapLegend
          groups={legend}
          open={legendOpen}
          onOpen={setLegendOpen}
          className="map-legend--over map-legend--studio"
        />

        <section className="studio-panel">
          <div className="plate-place relief-studio-place">
            <h1
              className="plate-place__name"
              data-script={/[\u1780-\u17ff]/.test(title) ? "khmer" : undefined}
            >
              {title}
            </h1>
            <p className="plate-place__meta">{caption.line}</p>
          </div>
          <button
            type="button"
            className="plate-btn plate-btn--soft"
            aria-haspopup="dialog"
            onClick={() => setBrowsing(true)}
          >
            <MapPin size={18} aria-hidden="true" />
            {t("relief.places")}
          </button>

          <Section title={t("studio.size")}>
            <Range
              id="rs-width"
              label={t("relief.longest")}
              value={settings.widthMm}
              display={`${settings.widthMm} mm`}
              min={60}
              max={300}
              step={5}
              onChange={(widthMm) => update({ widthMm })}
            />
            <Range
              id="rs-base"
              label={t("studio.base")}
              value={settings.baseMm}
              display={`${settings.baseMm} mm`}
              min={3}
              max={30}
              step={0.5}
              onChange={(baseMm) => update({ baseMm })}
            />
            <Range
              id="rs-height"
              label={t("relief.height")}
              value={reliefMm}
              display={`${reliefMm.toFixed(1)} mm`}
              min={0.5}
              max={RELIEF_MAX_MM}
              step={0.5}
              onChange={(value) => update({ reliefMm: value })}
              auto={{
                label: t("plate.adj.auto"),
                on: settings.reliefMm === 0,
                reset: () => update({ reliefMm: 0 }),
              }}
            />
            <fieldset className="plate-field">
              <legend className="plate-field__label">{t("studio.bed")}</legend>
              <div className="plate-chips">
                {BED_SIZES.map((bedMm) => (
                  <button
                    key={bedMm}
                    type="button"
                    className="plate-chip"
                    aria-pressed={print.bedMm === bedMm}
                    onClick={() => updatePrint({ bedMm })}
                  >
                    {bedMm}
                  </button>
                ))}
              </div>
            </fieldset>
          </Section>

          <Section title={t("studio.terrain")}>
            <TerrainControls settings={settings} onChange={update} />
            <Range
              id="rs-sea"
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
                <button type="button" className="relief-link" onClick={retry}>
                  {t("plate.retry")}
                </button>
              </p>
            )}
          </Section>

          <Section title={t("studio.colours")}>
            <div
              className="plate-segmented plate-segmented--wide"
              role="group"
              aria-label={t("relief.split")}
            >
              {(["map", "height"] as const).map((split) => (
                <button
                  key={split}
                  type="button"
                  aria-pressed={settings.split === split}
                  onClick={() => update({ split })}
                >
                  {t(`relief.split.${split}`)}
                </button>
              ))}
            </div>
            {byHeight ? (
              <>
                <p className="plate-note">{t("studio.coloursHint")}</p>
                <BandColours
                  print={print}
                  changes={changes}
                  onChange={updatePrint}
                  onGuide={downloadGuide}
                />
              </>
            ) : (
              <>
                <p className="plate-note">{t("relief.splitMapHint")}</p>
                <FilamentColours settings={settings} filaments={filaments} onChange={update} />
              </>
            )}
          </Section>

          <Section title={t("plate.adj.nameplate")}>
            <NameplateControls settings={settings} filaments={filaments} onChange={update} />
            {settings.nameplate && <WordFields caption={caption} onChange={update} />}
          </Section>

          <Section title={t("studio.underside")} open={false}>
            <label className="plate-field">
              <span className="plate-field__label">{t("studio.message")}</span>
              <textarea
                className="plate-input studio-textarea"
                rows={3}
                maxLength={120}
                value={print.underside}
                placeholder={t("studio.messagePlaceholder")}
                onChange={(event) => updatePrint({ underside: event.target.value })}
              />
            </label>
            <label className="plate-switch">
              <input
                type="checkbox"
                checked={print.qr}
                onChange={(event) => updatePrint({ qr: event.target.checked })}
              />
              <span>{t("relief.qr")}</span>
            </label>
            <p className="plate-note">{t("relief.undersideHint")}</p>
          </Section>

          <Section title={t("studio.check")}>
            <dl className="studio-stats">
              <div>
                <dt>{t("studio.dimensions")}</dt>
                <dd>{size}</dd>
              </div>
              <div>
                <dt>{t("studio.triangles")}</dt>
                <dd>{totals ? totals.triangles.toLocaleString("en-US") : "…"}</dd>
              </div>
              <div>
                <dt>{t("studio.volume")}</dt>
                <dd>{totals ? `${totals.volume.toFixed(1)} cm³` : "…"}</dd>
              </div>
              <div>
                <dt>{t("studio.filament")}</dt>
                <dd>
                  {filament
                    ? `≈ ${Math.round(filament.grams)} g · ${filament.metres.toFixed(1)} m`
                    : "…"}
                </dd>
              </div>
            </dl>
            <div
              className="plate-segmented plate-segmented--wide"
              role="group"
              aria-label={t("studio.material")}
            >
              {MATERIALS.map((material) => (
                <button
                  key={material}
                  type="button"
                  aria-pressed={print.material === material}
                  onClick={() => updatePrint({ material })}
                >
                  {material.toUpperCase()}
                </button>
              ))}
            </div>
            <Range
              id="rs-infill"
              label={t("studio.infill")}
              value={print.infill}
              display={`${print.infill}%`}
              min={0}
              max={100}
              step={5}
              onChange={(infill) => updatePrint({ infill })}
            />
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
          </Section>

          <div className="studio-export">
            {(["stl", "3mf"] as const).map((kind) => (
              <button
                key={kind}
                type="button"
                className={`plate-btn ${kind === "stl" ? "plate-btn--primary" : "plate-btn--soft"}`}
                disabled={!mesh || !settled || busy !== null}
                aria-busy={busy === kind}
                onClick={() => download(kind)}
              >
                {busy === kind ? <span className="plate-spinner" aria-hidden="true" /> : null}
                {t(`relief.download.${kind}`)}
              </button>
            ))}
          </div>
          <p className="plate-note">{model.credit}</p>
        </section>
      </main>
      {browsing && (
        <PlaceBrowser
          current={settings.place}
          others={settings.others}
          onSelect={(ids) => update(placesPatch(ids))}
          onClose={() => setBrowsing(false)}
        />
      )}
      <Toaster />
    </div>
  );
}

export default function ReliefStudioPage() {
  return (
    <I18nProvider>
      <ReliefStudioApp />
    </I18nProvider>
  );
}
