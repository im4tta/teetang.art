/**
 * One relief model from its settings: the outline, the terrain under it, map
 * layers, words, the mesh and its print check. The relief page and the relief
 * Studio both show what this returns, so they always agree.
 */
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "@/context/i18n/context";
import { BASEMAPS } from "../plate/basemaps";
import { loadRoads, loadTileDrape, loadUrbanMask, loadWaterMask, maskToGrid } from "../plate/drape";
import type { HeightGrid } from "../plate/elevationCore";
import { buildNameplate, type LabelFont, type LabelSolid } from "../plate/extras";
import { editTerrain, printSoups } from "../plate/printModel";
import { inspectParts, type PartReport, type PrintPart } from "../studio/meshJobs";
import {
  isSpread,
  loadArrangement,
  loadGround,
  loadPicture,
  mapKey,
  type Arrangement,
} from "./arrange";
import { isCambodian, loadCanals } from "./cambodia";
import { RAISED_METRES, metricFor, raisedGround, regionGrid, type RegionData } from "./figures";
import { figuresFor, loadMapData } from "./mapData";
import { flagUrl } from "./poster";
import { FRAME_MARGIN, bordersFromOsm, isGroup, loadPlaces, type ReliefPlace } from "./places";
import { buildReliefMesh, colourModel, regionFields, solidModel } from "./reliefModel";
import { filamentsOf, outlineCoverage, type Filaments } from "./reliefPaint";
import { labelSoup, nameplateParts } from "./nameplateParts";
import { placeCaption, type ReliefSettings } from "./reliefSettings";

const CHECK_DELAY_MS = 500;
/** Roads only print as their own colour where the lines are wide enough on the ground. */
const ROAD_PRINT_KM = 150;
const SATELLITE = BASEMAPS.find((map) => map.id === "s2")!;

/** A groove between puzzle pieces, as a share of the map; finer where there are many. */
const GROOVE = 0.012;
const FINE_GROOVE = 0.007;
/** Rivers, towns and roads mean nothing on a map wider than this share of the world. */
const WIDEST = 0.5;

export interface Site extends Arrangement {
  heights: HeightGrid;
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
      const map = await loadArrangement(
        settings.place,
        settings.others,
        settings.view,
        controller.signal,
      );
      const heights = await loadGround(map, settings.cells, controller.signal);
      if (controller.signal.aborted) return;
      setSite({ ...map, heights });
      setLoad({ status: "ready" });
    })().catch((error: Error) => {
      if (!controller.signal.aborted) setLoad({ status: "error", reason: error.message });
    });
    return () => controller.abort();
  }, [settings.place, settings.others, settings.view, settings.cells, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  const bounds = site?.bounds ?? null;
  const placeId = site?.place.id ?? "";
  const pieces = site?.pieces;
  const several = (pieces?.length ?? 1) > 1;
  const spread = site !== null && isSpread(site.view);
  const tooWide = bounds !== null && !spread && bounds.x1 - bounds.x0 > WIDEST;
  // Map layers come after the model is up; it looks complete without them.
  const wanted = [
    imagery && settings.look === "satellite" && "satellite",
    !tooWide && settings.water && "water",
    !tooWide && settings.cities && "urban",
    !tooWide && settings.roads && "roads",
  ]
    .filter(Boolean)
    .join(",");
  const loaded = useRef<{ key: string; layers: Layers }>({ key: "", layers: {} });
  useEffect(() => {
    if (!site) return;
    const key = `${placeId}|${site.bounds.x0}`;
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
      satellite: () =>
        loadPicture(site, (square, share) =>
          loadTileDrape(
            square,
            SATELLITE,
            controller.signal,
            "",
            share < 1
              ? Math.max(512, Math.min(2048, 2 ** Math.ceil(Math.log2(share * 2048))))
              : undefined,
          ),
        ),
      water: () => loadPicture(site, (square) => loadWaterMask(square, controller.signal)),
      urban: () => loadPicture(site, (square) => loadUrbanMask(square, controller.signal)),
      roads: () => loadPicture(site, (square) => loadRoads(square, controller.signal)),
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
  }, [site, placeId, wanted, attempt]);

  const shown = useDeferredValue(settings);

  // ── Figures, names and canals ──
  const figures = figuresFor(settings.place, settings.others);
  const { peaks, towns, sites } = settings;
  const wantsData =
    site !== null &&
    ((settings.look === "data" && figures !== null) ||
      (settings.lines && (figures !== null || several)) ||
      (spread && settings.values) ||
      peaks ||
      towns ||
      sites);
  const [mapData, setMapData] = useState<{ of: Site; data: RegionData } | null>(null);
  const [canals, setCanals] = useState<Awaited<ReturnType<typeof loadCanals>> | null>(null);
  const [dataFailed, setDataFailed] = useState(false);
  useEffect(() => {
    if (!wantsData || !site) return;
    let cancelled = false;
    loadMapData(site, { peaks, towns, sites }).then(
      (data) => {
        if (cancelled) return;
        setMapData({ of: site, data });
        setDataFailed(false);
      },
      () => !cancelled && setDataFailed(true),
    );
    return () => {
      cancelled = true;
    };
  }, [wantsData, site, peaks, towns, sites, attempt]);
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
  const data = wantsData && mapData?.of === site ? mapData.data : null;
  /** The figure on show, where this place has one. */
  const metric =
    data && data.regions.length && shown.look === "data" && figures
      ? metricFor(data, shown.metric)
      : null;
  const size = site?.heights.size ?? 0;
  const coverage = useMemo(
    () =>
      site
        ? outlineCoverage(
            site.pieces.map(({ rings }) => rings),
            site.bounds,
            size,
            site.view === "puzzle" ? (site.pieces.length > 15 ? FINE_GROOVE : GROOVE) : 0,
          )
        : null,
    [site, size],
  );
  const landOnly = useMemo(
    () => (coverage ? regionFields(coverage, size, 0) : null),
    [coverage, size],
  );
  // Islands need sea between them to print in one piece.
  const islands = landOnly?.islands ?? 1;
  const autoSea = spread
    ? // Enough to hold each country's own islands, not to join it to the next.
      islands > pieces!.length
      ? 0.03
      : 0
    : site?.view === "puzzle" || isGroup(settings.place)
      ? 0
      : islands > 3
        ? 0.28
        : islands > 1
          ? 0.16
          : 0;
  const sea = shown.sea < 0 ? autoSea : shown.sea;
  const fields = useMemo(
    () => (coverage ? (sea > 0 ? regionFields(coverage, size, sea) : landOnly) : null),
    [coverage, size, sea, landOnly],
  );
  const unitMm = shown.widthMm * FRAME_MARGIN;

  const raised = metric !== null && shown.raise;
  // Lakes, towns and roads would only hide the figures.
  const waterLayer = metric || tooWide ? null : shown.water ? layers.water : null;
  const urbanLayer = metric || tooWide ? null : shown.cities ? layers.urban : null;
  const roadLayer = metric || tooWide ? null : shown.roads ? layers.roads : null;
  const waterGrid = useMemo(
    () => (waterLayer && size ? maskToGrid(waterLayer, size) : null),
    [waterLayer, size],
  );
  const cityGrid = useMemo(() => {
    if (!size || !site) return null;
    const urban = urbanLayer ? maskToGrid(urbanLayer, size) : null;
    const roads =
      roadLayer &&
      Math.min(...site.pieces.map(({ frame }) => frame.sizeMeters)) < ROAD_PRINT_KM * 1000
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
    const ids = regionGrid(data.regions, site.bounds, size, data.sliver);
    return raisedGround(ids, data.regions, metric, data.info[metric]!.zero, size);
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
  const figure = metric ? data!.info[metric]! : null;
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

  const ids = pieces?.map(({ place }) => place.id) ?? [];
  const districts = ids.some((id) => /^KH-\d{3,}$/.test(id));
  const osmBorders =
    ids.some((id) => bordersFromOsm(id) && !/^KH-\d{3,}$/.test(id)) ||
    (placeId === "KH" && metric !== null);
  const naturalEarth = ids.some((id) => !bordersFromOsm(id) && !/^KH-\d{3,}$/.test(id));
  const cambodian = ids.some(isCambodian);
  const worldNames = shown.towns || (shown.peaks && !ids.every(isCambodian));
  const credit = [
    imagery && settings.look === "satellite" && layers.satellite ? SATELLITE.credit : "",
    `${t("relief.terrain")}: ${site?.heights.meta?.label ?? "AWS Terrain Tiles"}`,
    `${t("relief.borders")}: ${[
      districts && "2014, imeta.cam",
      osmBorders && "© OpenStreetMap",
      naturalEarth && !(placeId === "KH" && metric) && "Natural Earth",
    ]
      .filter(Boolean)
      .join(", ")}`,
    figure
      ? `${t("relief.figures")}: ${figure.source}${figures === "cambodia" ? ", imeta.cam" : ""}`
      : "",
    data && (worldNames || (cambodian && (shown.peaks || shown.sites)))
      ? `${t("relief.names")}: ${[
          cambodian && (shown.peaks || shown.sites) && "imeta.cam",
          worldNames && "Natural Earth",
        ]
          .filter(Boolean)
          .join(", ")}`
      : "",
    wantsCanals && canals ? `${t("relief.canals")}: MOWRAM, imeta.cam` : "",
    !osmBorders && (waterLayer || urbanLayer || roadLayer) ? "© OpenStreetMap" : "",
  ]
    .filter(Boolean)
    .join(" · ");

  /** Places that come out smaller than the model can show, such as Singapore next to India. */
  const tooSmall = useMemo<ReliefPlace[]>(() => {
    if (!site || !fields || site.pieces.length < 2) return [];
    // On a joined map of a part of the world, small islands are nobody's concern.
    if (isGroup(settings.place) && site.view !== "puzzle") return [];
    const alone = isSpread(site.view);
    return site.pieces
      .filter(({ rings, box }) => {
        const own = outlineCoverage([rings], site.bounds, size);
        const from = alone ? Math.max(0, Math.floor(box[1] * size)) * size : 0;
        const to = alone ? Math.min(size, Math.ceil(box[3] * size) + 1) * size : own.length;
        for (let k = from; k < to; k++) if (own[k] > 0.3 && fields.land[k] > 0) return false;
        return true;
      })
      .map(({ place }) => place);
  }, [site, fields, size, settings.place]);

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
    figures,
    several,
    tooWide,
    tooSmall,
    settled:
      load.status === "ready" && placeId === mapKey(settings.place, settings.others, settings.view),
  };
}
