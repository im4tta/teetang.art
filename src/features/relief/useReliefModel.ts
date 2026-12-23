/**
 * One relief model from its settings: the outline, the terrain under it, map
 * layers, words, the mesh and its print check. The relief page and the relief
 * Studio both show what this returns, so they always agree.
 */
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "@/context/i18n/context";
import { BASEMAPS } from "../plate/basemaps";
import { loadRoads, loadTileDrape, loadUrbanMask, loadWaterMask, maskToGrid } from "../plate/drape";
import { loadHeightGrid } from "../plate/elevation";
import type { HeightGrid } from "../plate/elevationCore";
import { buildNameplate, type LabelFont, type LabelSolid } from "../plate/extras";
import { editTerrain, printSoups } from "../plate/printModel";
import { inspectParts, type PartReport, type PrintPart } from "../studio/meshJobs";
import {
  METRIC_INFO,
  RAISED_METRES,
  hasFigures,
  isCambodian,
  loadCambodia,
  loadCanals,
  metricFor,
  raisedGround,
  regionGrid,
  type CambodiaData,
} from "./cambodia";
import { flagUrl } from "./poster";
import {
  FRAME_MARGIN,
  areaKm2,
  bordersFromOsm,
  frameFor,
  loadPlace,
  loadPlaces,
  type ReliefPlace,
  type Rings,
} from "./places";
import { buildReliefMesh, colourModel, regionFields, solidModel } from "./reliefModel";
import { filamentsOf, outlineCoverage, type Filaments } from "./reliefPaint";
import { labelSoup, nameplateParts } from "./nameplateParts";
import { placeCaption, type ReliefSettings } from "./reliefSettings";

const CHECK_DELAY_MS = 500;
/** Roads only print as their own colour where the lines are wide enough on the ground. */
const ROAD_PRINT_KM = 150;
const SATELLITE = BASEMAPS.find((map) => map.id === "s2")!;

export interface Site {
  place: ReliefPlace;
  rings: Rings;
  heights: HeightGrid;
  bounds: ReturnType<typeof frameFor>;
  area: number;
}
export type ReliefLoad =
  { status: "loading" } | { status: "error"; reason: string } | { status: "ready" };
type MapLayer = "satellite" | "water" | "urban" | "roads";
type Layers = Partial<Record<MapLayer, HTMLCanvasElement | null>>;

export function useReliefModel(
  settings: ReliefSettings,
  /** The studio paints by part, so it can leave the satellite imagery out. */
  { imagery = true }: { imagery?: boolean } = {},
) {
  const { t } = useI18n();
  const [site, setSite] = useState<Site | null>(null);
  const [load, setLoad] = useState<ReliefLoad>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [layers, setLayers] = useState<Layers>({});
  const [missing, setMissing] = useState<MapLayer[]>([]);
  const [countryKm, setCountryKm] = useState("");
  const [label, setLabel] = useState<LabelSolid | null>(null);
  const [reports, setReports] = useState<PartReport[] | null>(null);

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

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  const bounds = site?.bounds ?? null;
  const placeId = site?.place.id ?? "";
  // Map layers come after the model is up; it looks complete without them.
  const wanted = [
    imagery && settings.look === "satellite" && "satellite",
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

  // ── Cambodia's own figures, places and canals ──
  const wantsData =
    isCambodian(placeId) &&
    (settings.look === "data" || settings.lines || settings.peaks || settings.sites);
  const [cambodia, setCambodia] = useState<{ id: string; data: CambodiaData } | null>(null);
  const [canals, setCanals] = useState<Awaited<ReturnType<typeof loadCanals>> | null>(null);
  const [dataFailed, setDataFailed] = useState(false);
  useEffect(() => {
    if (!wantsData) return;
    let cancelled = false;
    loadCambodia(placeId).then(
      (data) => {
        if (cancelled) return;
        setCambodia({ id: placeId, data });
        setDataFailed(false);
      },
      () => !cancelled && setDataFailed(true),
    );
    return () => {
      cancelled = true;
    };
  }, [wantsData, placeId, attempt]);
  const wantsCanals = isCambodian(placeId) && settings.canals;
  useEffect(() => {
    if (!wantsCanals || canals) return;
    let cancelled = false;
    loadCanals().then(
      (value) => !cancelled && setCanals(value),
      () => !cancelled && setDataFailed(true),
    );
    return () => {
      cancelled = true;
    };
  }, [wantsCanals, canals, attempt]);
  const data = wantsData && cambodia?.id === placeId ? cambodia.data : null;
  /** The figure on show, where this place has one. */
  const metric =
    data && data.regions.length && shown.look === "data" && hasFigures(placeId)
      ? metricFor(data, shown.metric)
      : null;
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

  const raised = metric !== null && shown.raise;
  // Lakes, towns and roads would only hide the figures.
  const waterLayer = metric ? null : shown.water ? layers.water : null;
  const urbanLayer = metric ? null : shown.cities ? layers.urban : null;
  const roadLayer = metric ? null : shown.roads ? layers.roads : null;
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

  const heights = useMemo(
    () =>
      site &&
      editTerrain(site.heights, {
        smooth: shown.smooth,
        trimLow: 0,
        trimHigh: 0,
      }),
    [site, shown.smooth],
  );
  const raisedHeights = useMemo(() => {
    if (!raised || !site || !data || !metric || !size) return null;
    const ids = regionGrid(data.regions, site.bounds, size);
    return raisedGround(ids, data.regions, metric, size);
  }, [raised, site, data, metric, size]);
  const mesh = useMemo(
    () =>
      site && fields && heights
        ? buildReliefMesh({
            fields,
            heights: raisedHeights ?? heights,
            // Figures keep their true proportions.
            ...(raisedHeights
              ? { levels: [0, RAISED_METRES] as [number, number] }
              : { trimLow: shown.trimLow, trimHigh: shown.trimHigh }),
            reliefMm: shown.reliefMm,
            unitMm,
            baseMm: shown.baseMm,
            sizeMeters: site.bounds.sizeMeters,
            water: waterGrid,
            city: cityGrid,
          })
        : null,
    [
      site,
      fields,
      heights,
      raisedHeights,
      shown.trimLow,
      shown.trimHigh,
      shown.reliefMm,
      shown.baseMm,
      unitMm,
      waterGrid,
      cityGrid,
    ],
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
  const figure = metric ? METRIC_INFO[metric] : null;
  const figureLine = figure && (settings.captionLang === "km" ? figure.km : figure.en);
  const caption = {
    kicker: settings.kicker ?? written.kicker,
    title: settings.title ?? written.title,
    line: settings.line ?? figureLine ?? written.line,
  };
  const flag = settings.flag && site ? flagUrl(site.place.countryCode) : null;

  const plateKey =
    shown.nameplate && mesh && caption.title.trim()
      ? JSON.stringify([
          caption,
          mesh.extent.z1,
          mesh.baseDepth,
          unitMm,
          {
            font: shown.plateFont,
            raised: shown.plateRaised,
            width: shown.plateWidth,
            size: shown.plateText,
            reliefMm: shown.plateRelief,
            thickMm: shown.plateThick,
            gapMm: shown.plateGap,
            lines: shown.plateLines,
            frame: shown.plateFrame,
            compass: shown.plateCompass,
          },
        ])
      : "";
  useEffect(() => {
    let cancelled = false;
    if (!plateKey) {
      queueMicrotask(() => !cancelled && setLabel(null));
    } else {
      const [words, south, baseDepth, widthMm, plate] = JSON.parse(plateKey) as [
        typeof caption,
        number,
        number,
        number,
        {
          font: LabelFont;
          raised: boolean;
          width: number;
          size: number;
          reliefMm: number;
          thickMm: number;
          gapMm: number;
          lines: boolean;
          frame: boolean;
          compass: boolean;
        },
      ];
      buildNameplate(
        {
          title: words.title,
          lines: plate.lines ? [words.kicker, words.line].filter((text) => text.trim()) : [],
          font: plate.font,
          compass: plate.compass,
          scale: null,
          width: plate.width,
          size: plate.size,
          frame: plate.frame,
        },
        {
          // With no gap it tucks under the edge, so both print as one piece.
          z: south + plate.gapMm / widthMm,
          baseDepth,
          widthMm,
          reliefMm: plate.reliefMm,
          raised: plate.raised,
          thickMm: plate.thickMm || undefined,
        },
      ).then(
        (value) => !cancelled && setLabel(value),
        () => !cancelled && setLabel(null),
      );
    }
    return () => {
      cancelled = true;
    };
  }, [plateKey]);

  // ── Printing ──
  const filaments = useMemo(
    () => filamentsOf(shown.colors, shown.plateColor, shown.letterColor),
    [shown.colors, shown.plateColor, shown.letterColor],
  );
  const solid = useMemo<PrintPart[]>(() => {
    if (!mesh) return [];
    const parts: { id: string; soup: Float32Array }[] = [{ id: "terrain", soup: solidModel(mesh) }];
    if (label) parts.push({ id: "label", soup: labelSoup(label) });
    return printSoups(parts, unitMm, mesh.baseDepth).map((part) => ({
      ...part,
      name: part.id,
      color: filaments.land,
    }));
  }, [mesh, label, unitMm, filaments]);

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

  const osmBorders = bordersFromOsm(placeId);
  const district = /^KH-\d{3,}$/.test(placeId);
  const credit = [
    imagery && settings.look === "satellite" && layers.satellite ? SATELLITE.credit : "",
    `${t("relief.terrain")}: ${site?.heights.meta?.label ?? "AWS Terrain Tiles"}`,
    `${t("relief.borders")}: ${
      district
        ? "2014, imeta.cam"
        : osmBorders || (placeId === "KH" && metric)
          ? "© OpenStreetMap"
          : "Natural Earth"
    }`,
    figure ? `${t("relief.figures")}: ${figure.source}, imeta.cam` : "",
    data && (shown.peaks || shown.sites) ? `${t("relief.names")}: imeta.cam` : "",
    wantsCanals && canals ? `${t("relief.canals")}: MOWRAM, imeta.cam` : "",
    !osmBorders && (waterLayer || urbanLayer || roadLayer) ? "© OpenStreetMap" : "",
  ]
    .filter(Boolean)
    .join(" · ");

  /** The model split by filament, for the 3MF: ground by kind, and the nameplate. */
  const colourParts = useCallback((): { id: keyof Filaments; soup: Float32Array }[] => {
    if (!mesh) return [];
    const parts: { id: keyof Filaments; soup: Float32Array }[] = colourModel(mesh, unitMm);
    if (label) parts.push(...nameplateParts(label, mesh.baseDepth));
    return parts;
  }, [mesh, label, unitMm]);

  return {
    /** The settings the model was built from; they trail the controls while it is busy. */
    shown,
    site,
    load,
    retry,
    missing,
    placeId,
    heights,
    fields,
    mesh,
    label,
    unitMm,
    sea,
    autoSea,
    caption,
    flag,
    filaments,
    satelliteLayer: layers.satellite,
    waterLayer,
    urbanLayer,
    roadLayer,
    solid,
    colourParts,
    reports,
    closed,
    dims,
    credit,
    // What is on screen matches what the settings ask for.
    data,
    metric,
    raised: raisedHeights !== null,
    canals: wantsCanals ? canals : null,
    dataFailed: dataFailed && (wantsData || wantsCanals),
    settled: load.status === "ready" && placeId === settings.place,
  };
}
