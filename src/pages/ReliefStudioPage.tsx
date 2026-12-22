/**
 * The 3D Studio for relief maps: the same model as the relief page, on a
 * printer bed, with the tools that matter for printing it.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Camera, CheckCircle2, Grid3x3, Layers, TriangleAlert } from "lucide-react";
import { I18nProvider, useI18n } from "@/context/i18n/context";
import type { TranslationKey } from "@/context/i18n/types";
import Toaster from "@/components/ui/Toaster";
import { notify } from "@/services/notify";
import { triggerDownloadBlob } from "@/services/export/fileDownloader";
import { SITE_URL } from "@/services/share/shareSheet";
import { useWheelScrollsRows } from "@/hooks/useWheelScrollsRows";
import { printSoups, writeStl } from "@/features/plate/printModel";
import { Range } from "@/features/relief/controls";
import { labelSoup } from "@/features/relief/ReliefScene";
import { roomiestSpot, solidModel } from "@/features/relief/reliefModel";
import { DEFAULT_COLORS } from "@/features/relief/reliefPaint";
import {
  RELIEF_CELLS,
  RELIEF_MAX_MM,
  SEA_MAX,
  readRelief,
  writeRelief,
  type ReliefSettings,
} from "@/features/relief/reliefSettings";
import { slug } from "@/features/relief/slug";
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
const COLOUR_KEYS = ["base", "land", "city", "water"] as const;

function initialSettings(): ReliefSettings {
  const settings = readRelief(window.location.search);
  if (window.location.search) {
    window.history.replaceState(window.history.state, "", "/relief/studio");
  }
  return settings;
}

function Section({
  title,
  children,
  open = true,
}: {
  title: string;
  children: ReactNode;
  open?: boolean;
}) {
  return (
    <details className="studio-section" open={open}>
      <summary>
        <span>{title}</span>
      </summary>
      <div className="studio-section__body">{children}</div>
    </details>
  );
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
    const parts = [{ id: "terrain", soup: solidModel(mesh) }];
    return label ? [...parts, { id: "label", soup: labelSoup(label) }] : parts;
  }, [mesh, label, byHeight, colourParts, filaments]);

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
      link: print.qr ? `${SITE_URL}/relief?place=${placeId}` : null,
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
          ? solid.map((part) => ({
              ...part,
              name: t(part.id === "label" ? "relief.part.label" : "relief.terrain"),
              color: print.colors[part.id === "label" ? Math.min(1, print.bands - 1) : 0],
            }))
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

        <section className="studio-panel">
          <div className="plate-place">
            <h1
              className="plate-place__name"
              data-script={/[\u1780-\u17ff]/.test(title) ? "khmer" : undefined}
            >
              {title}
            </h1>
            <p className="plate-place__meta">{caption.line}</p>
          </div>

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
            <Range
              id="rs-smooth"
              label={t("studio.smooth")}
              value={settings.smooth}
              display={String(settings.smooth)}
              min={0}
              max={6}
              step={1}
              onChange={(smooth) => update({ smooth })}
            />
            <Range
              id="rs-trim-low"
              label={t("studio.trimLow")}
              value={settings.trimLow}
              display={`${Math.round(settings.trimLow * 100)}%`}
              min={0}
              max={0.8}
              step={0.01}
              onChange={(trimLow) => update({ trimLow })}
            />
            <Range
              id="rs-trim-high"
              label={t("studio.trimHigh")}
              value={settings.trimHigh}
              display={`${Math.round(settings.trimHigh * 100)}%`}
              min={0}
              max={0.5}
              step={0.01}
              onChange={(trimHigh) => update({ trimHigh })}
            />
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
                <ul className="studio-bands">
                  {COLOUR_KEYS.map((key, k) => (
                    <li key={key} className="studio-band">
                      <label className="plate-color">
                        <input
                          type="color"
                          value={filaments[key]}
                          onChange={(event) => {
                            const colors = settings.colors.split("-");
                            colors[k] = event.target.value.slice(1);
                            update({ colors: colors.join("-") });
                          }}
                        />
                        <span className="visually-hidden">{t(`relief.color.${key}`)}</span>
                      </label>
                      <span className="studio-band__text" aria-hidden="true">
                        {t(`relief.color.${key}`)}
                      </span>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  className="plate-btn plate-btn--soft"
                  disabled={settings.colors === DEFAULT_COLORS}
                  onClick={() => update({ colors: DEFAULT_COLORS })}
                >
                  {t("relief.resetColours")}
                </button>
              </>
            )}
          </Section>

          <Section title={t("plate.adj.nameplate")} open={false}>
            <label className="plate-switch">
              <input
                type="checkbox"
                checked={settings.nameplate}
                onChange={(event) => update({ nameplate: event.target.checked })}
              />
              <span>{t("relief.nameplate")}</span>
            </label>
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
