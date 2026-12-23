import {
  useCallback,
  useEffect,
  useRef,
  useState,
  lazy,
  Suspense,
  type ComponentProps,
  type CSSProperties,
} from "react";
import { useMobileViewport } from "@/hooks/useMobileViewport";
import { usePosterContext } from "@/context/PosterContext";
import type { PosterForm } from "@/context/posterReducer";
import { useMapSync, distanceToZoom, resolveZoomBounds, zoomToDistance } from "@/hooks/useMapSync";
import MarkerOverlay from "@/components/ui/MarkerOverlay";
import RouteOverlay from "@/components/ui/RouteOverlay";
import RouteEndpointsOverlay from "@/components/ui/RouteEndpointsOverlay";
import PoiOverlay from "@/components/ui/PoiOverlay";
import GradientFades from "@/components/ui/GradientFades";
import PosterTextOverlay from "@/components/ui/PosterTextOverlay";
import DualPosterTextOverlay from "@/components/ui/DualPosterTextOverlay";
import PosterMediaOverlay from "@/components/ui/PosterMediaOverlay";
import { clamp } from "@/utils/geo/math";
import { getContrastBorderColor } from "@/utils/color";
import { POSTER_SHAPES, type PosterShape } from "@/services/poster/clipShapes";
import UserGuide from "@/components/ui/UserGuide";
import PickerModal from "@/components/ui/PickerModal";
import { useI18n } from "@/context/i18n/context";
const ExportFab = lazy(() => import("@/components/ui/ExportFab"));
// MapLibre is the largest download; the rest of the editor renders while it loads.
const MapPreview = lazy(() => import("@/components/ui/MapPreview"));
import MapPrimaryControls from "@/components/ui/MapPrimaryControls";
import { InfoIcon } from "@/components/ui/Icons";
import {
  DEFAULT_POSTER_WIDTH_CM,
  DEFAULT_POSTER_HEIGHT_CM,
  DEFAULT_DISTANCE_METERS,
} from "@/services/config";
import { ensureGoogleFont, reverseGeocodeCoordinates } from "@/services/container";
import { getQrCodeDataUrl } from "@/utils/qrCode";
import { resolveQrTarget } from "@/services/share/posterLink";
import {
  createCustomLayoutOption,
  formatLayoutDimensions,
  getLayoutOption,
} from "@/services/layout/layoutRepository";
import MapLegend from "@/features/legend/MapLegend";
import { useLegendOpen } from "@/features/legend/useLegendOpen";
import { posterLegend } from "@/features/legend/posterLegend";
import { themeOptions } from "@/services/theme/themeRepository";
import { useSwipeGestures } from "@/hooks/useSwipeGestures";
import PosterInfoBadge from "@/components/ui/PosterInfoBadge";
import SwipeHintOverlay from "@/components/ui/SwipeHintOverlay";
import { PropertyCardOverlay, ShopSignageOverlay } from "@/components/ui/PosterLayoutOverlays";
import PosterFooterBar from "@/components/ui/PosterFooterBar";
import { useRouteInteractions } from "@/hooks/useRouteInteractions";
import PosterNorth from "@/features/compass/PosterNorth";
import { halfSpots, takenSpots } from "@/features/compass/north";
import "@/styles/compass.css";
import { useMapBearing } from "@/hooks/useMapBearing";
import { useMapRecenter } from "@/hooks/useMapRecenter";

const LOCKED_HINT = "Map is locked to prevent unintended movement.";
const UNLOCK_HINT = `${LOCKED_HINT}\nClick to unlock map editing.`;
const RECENTER_HINT = "Recenter map to the current location";
const COUNTRY_VIEW_ZOOM = 10;
const CONTINENT_VIEW_ZOOM = 6;

/** The item `step` places after `current` in `list`, wrapping around at either end. */
function cycle<T extends string>(list: readonly T[], current: string, step: number): T {
  const index = list.indexOf(current as T);
  return list[(index + step + list.length) % list.length];
}

/** MapPreview behind a Suspense boundary that shows a shimmer while MapLibre loads. */
function LazyMap(props: ComponentProps<typeof MapPreview>) {
  return (
    <Suspense
      fallback={
        <div className="map-container map-loading" style={props.containerStyle} aria-busy="true" />
      }
    >
      <MapPreview {...props} />
    </Suspense>
  );
}

function getPois(form: PosterForm): string[] {
  return ["poiSchools", "poiHospitals", "poiMarkets", "poiBanks", "poiRestaurants"].filter(
    (k) => form[k as keyof PosterForm],
  );
}

export default function PreviewPanel() {
  const { state, dispatch, effectiveTheme, effectiveTheme2, mapStyle, mapStyle2, mapRef, mapRef2 } =
    usePosterContext();
  const { t } = useI18n();
  const { form, selectedLocation, userLocation, isMarkerEditorActive, activeMarkerId } = state;
  const hasVisibleMarkers = form.showMarkers && state.markers.length > 0;
  const {
    mapCenter,
    mapZoom,
    mapMinZoom,
    mapMaxZoom,
    handleMove,
    handleMoveEnd,
    setContainerWidth,
    overzoomScale,
  } = useMapSync(state, dispatch, mapRef);

  const frameRef = useRef<HTMLDivElement | null>(null);
  const ghostCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const badgeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [isUserGuideOpen, setIsUserGuideOpen] = useState(false);
  const [frameWidth, setFrameWidth] = useState(0);
  const [qrPreviewResult, setQrPreviewResult] = useState<{
    data: string;
    url: string;
  } | null>(null);
  const [badgeVisible, setBadgeVisible] = useState(true);
  const isMobileViewport = useMobileViewport();
  // On a phone the poster fills the screen, so its legend waits to be asked for.
  const [legendOpen, setLegendOpen] = useLegendOpen(!isMobileViewport);
  // Bumped each time a map instance is created so map-bound listeners attach.
  const [mapVersion, setMapVersion] = useState(0);
  const handleMapReady = useCallback(() => setMapVersion((v) => v + 1), []);

  const isDualCity = form.layoutMode === "dual-city";
  const isPropertyCard = form.layoutMode === "property-card";
  const isShopSignage = form.layoutMode === "shop-signage";

  // ── Derived map2 values (needed by recenter + render) ──────────────────
  const formLat2 = Number(form.latitude2) || 0,
    formLon2 = Number(form.longitude2) || 0;
  const formDistance2 = Number(form.distance2) || DEFAULT_DISTANCE_METERS;
  const mapCenter2: [number, number] = [formLon2, formLat2];
  const halfContainerPx = Math.max(300, frameWidth / 2);
  const mapZoom2 = clamp(
    distanceToZoom(formDistance2, formLat2, halfContainerPx),
    mapMinZoom,
    mapMaxZoom,
  );

  // ── Extracted hooks ────────────────────────────────────────────────────
  const {
    routeDrawOverlayRef,
    handleRouteEndpointDragEnd,
    handleViaPointDragEnd,
    handleViaPointDelete,
  } = useRouteInteractions({
    mapRef,
    routes: state.routes,
    snapToRoads: form.snapToRoads,
    routeDrawMode: state.routeDrawMode,
    routesLength: state.routes.length,
    dispatch,
    mapVersion,
  });

  const {
    mapBearing,
    isEditing,
    isRotationEnabled,
    handleStartEditing,
    handleFinishEditing,
    handleToggleRotation,
    handleRotateBy,
    handleBearingChange,
    handleCompassReset,
  } = useMapBearing({
    mapRef,
    mapRef2,
    isDualCity,
    isMarkerEditorActive,
    mapVersion,
  });

  const handleStartMapEditing = () => {
    setBadgeVisible(true);
    handleStartEditing();
  };

  const { handleRecenter } = useMapRecenter({
    mapRef,
    mapRef2,
    isDualCity,
    mapCenter2,
    mapZoom2,
    selectedLocation,
    userLocation,
    dispatch,
    onBearingReset: () => {}, // bearing reset already handled inside useMapBearing's handleCompassReset
  });

  // ── Ghost canvas sync ──────────────────────────────────────────────────
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const syncGhost = () => {
      const ghost = ghostCanvasRef.current,
        src = map.getCanvas();
      if (!ghost || !src) return;
      if (ghost.width !== src.width || ghost.height !== src.height) {
        ghost.width = src.width;
        ghost.height = src.height;
      }
      ghost.getContext("2d")?.drawImage(src, 0, 0);
    };
    map.on("render", syncGhost);
    return () => {
      map.off("render", syncGhost);
    };
  }, [mapRef, mapVersion]);

  // ── Badge timer ────────────────────────────────────────────────────────
  useEffect(() => {
    clearTimeout(badgeTimerRef.current!);
    if (isEditing) return;
    badgeTimerRef.current = setTimeout(() => setBadgeVisible(false), 4000);
    return () => clearTimeout(badgeTimerRef.current!);
  }, [form.theme, form.mapShape, form.layoutMode, isMobileViewport, isEditing]);

  // ── Container width observer ───────────────────────────────────────────
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      setFrameWidth(e.contentRect.width);
      setContainerWidth(e.contentRect.width);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [setContainerWidth]);

  // ── Google font preload ────────────────────────────────────────────────
  useEffect(() => {
    const f = form.fontFamily.trim();
    if (f) void ensureGoogleFont(f).catch(() => {});
  }, [form.fontFamily]);

  // ── QR code preview ────────────────────────────────────────────────────
  const qrPreviewData = form.showQrCode ? resolveQrTarget(form) : "";
  const qrPreviewUrl =
    qrPreviewData && qrPreviewResult?.data === qrPreviewData ? qrPreviewResult.url : "";

  useEffect(() => {
    if (!qrPreviewData) return;
    let alive = true;
    void getQrCodeDataUrl(qrPreviewData, 300).then((url) => {
      if (alive) setQrPreviewResult({ data: qrPreviewData, url });
    });
    return () => {
      alive = false;
    };
  }, [qrPreviewData]);

  // ── handleMove2 / handleMoveEnd2 (dual-city second panel) ─────────────
  const handleMove2 = useCallback((_: [number, number], __: number) => {}, []);
  const handleMoveEnd2 = useCallback(
    (center: [number, number], zoom: number, byUser: boolean) => {
      const [lon, lat] = center;
      const hw = Math.max(300, frameWidth / 2);
      const bounds = resolveZoomBounds(lat, hw);
      const dist = zoomToDistance(clamp(zoom, bounds.minZoom, bounds.maxZoom), lat, hw);
      dispatch({
        type: "SET_FORM_FIELDS",
        record: byUser,
        fields: {
          latitude2: lat.toFixed(6),
          longitude2: lon.toFixed(6),
          distance2: String(Math.round(dist)),
        },
      });
      void reverseGeocodeCoordinates(lat, lon)
        .then((r) => {
          const city = String(r.city ?? "").trim(),
            country = String(r.country ?? "").trim();
          if (city || country)
            dispatch({
              type: "SET_FORM_FIELDS",
              record: false,
              fields: {
                ...(city ? { displayCity2: city } : {}),
                ...(country ? { displayCountry2: country } : {}),
              },
            });
        })
        .catch(() => {});
    },
    [dispatch, frameWidth],
  );

  // ── Marker interactions ────────────────────────────────────────────────
  const handleActiveMarkerChange = useCallback(
    (id: string | null) => dispatch({ type: "SET_ACTIVE_MARKER", markerId: id }),
    [dispatch],
  );
  const handleMarkerPositionChange = useCallback(
    (id: string, lat: number, lon: number) =>
      dispatch({ type: "UPDATE_MARKER", markerId: id, changes: { lat, lon } }),
    [dispatch],
  );
  const handleMarkerSizeChange = useCallback(
    (id: string, size: number) =>
      dispatch({ type: "UPDATE_MARKER", markerId: id, changes: { size } }),
    [dispatch],
  );

  // ── Derived display values ─────────────────────────────────────────────
  const widthCm = Number(form.width) || DEFAULT_POSTER_WIDTH_CM;
  const heightCm = Number(form.height) || DEFAULT_POSTER_HEIGHT_CM;
  const aspect = widthCm / heightCm;
  const formLat = Number(form.latitude) || 0,
    formLon = Number(form.longitude) || 0;
  const layoutOption = getLayoutOption(form.layout) ?? createCustomLayoutOption(widthCm, heightCm);
  const layoutLabel = `${layoutOption.name} (${formatLayoutDimensions(layoutOption)})`;
  const activePois = getPois(form);

  const isCityView = mapZoom >= COUNTRY_VIEW_ZOOM;
  const isCountryView = mapZoom >= CONTINENT_VIEW_ZOOM && !isCityView;
  const cityLabel = isCityView
    ? form.displayCity || form.location || "Phnom Penh"
    : isCountryView
      ? form.displayCountry || "Cambodia"
      : form.displayContinent || "Earth";
  const countryLabel = isCityView
    ? form.displayCountry || "Cambodia"
    : isCountryView
      ? form.displayContinent || "Asia"
      : "Earth";
  const footerCityLabel = form.footerCity || form.displayCity || form.location || "Phnom Penh";
  const footerCountryLabel = form.footerCountry || form.displayCountry || "Cambodia";

  const cycleTheme = (step: number, startX?: number) => {
    const isRight = isDualCity && startX !== undefined && startX > window.innerWidth / 2;
    const current = isRight ? form.theme2 || form.theme : form.theme;
    const ids = themeOptions.map((option) => option.id);
    dispatch({ type: isRight ? "SET_THEME2" : "SET_THEME", themeId: cycle(ids, current, step) });
  };
  const cycleShape = (step: number) =>
    dispatch({
      type: "SET_FIELD",
      name: "mapShape",
      value: cycle(POSTER_SHAPES, form.mapShape, step),
    });
  const swipeHandlers = useSwipeGestures({
    onSwipeLeft: (startX?: number) => cycleTheme(1, startX),
    onSwipeRight: (startX?: number) => cycleTheme(-1, startX),
    onSwipeUp: () => cycleShape(1),
    onSwipeDown: () => cycleShape(-1),
  });

  const commonMapProps = {
    interactive: (isEditing || state.routeDrawMode) && !isMarkerEditorActive,
    allowRotation: isEditing && isRotationEnabled,
    minZoom: mapMinZoom,
    maxZoom: mapMaxZoom,
    overzoomScale,
  };
  const markerOverlayProps = {
    markers: state.markers,
    customIcons: state.customMarkerIcons,
    mapRef,
    isMarkerEditMode: isMarkerEditorActive,
    activeMarkerId,
    onActiveMarkerChange: handleActiveMarkerChange,
    onMarkerPositionChange: handleMarkerPositionChange,
    onMarkerSizeChange: handleMarkerSizeChange,
    overzoomScale,
  };
  const routeOverlayProps = {
    routes: state.routes,
    mapRef,
    visible: form.showRoutes,
    overzoomScale,
  };
  const endpointProps = {
    ...routeOverlayProps,
    customIcons: state.customMarkerIcons,
    draggable: !state.routeDrawMode && state.routeEditMode,
    onEndpointDragEnd: handleRouteEndpointDragEnd,
    onViaPointDragEnd: handleViaPointDragEnd,
    onViaPointDelete: handleViaPointDelete,
  };

  return (
    <section className="preview-panel">
      <div className="poster-viewport">
        <div className="poster-ghost-layer" aria-hidden="true">
          <canvas ref={ghostCanvasRef} className="poster-ghost-canvas" />
        </div>
        <div className="desktop-layout-label" aria-hidden="true">
          {layoutLabel}
        </div>

        <div
          ref={frameRef}
          className={`poster-frame poster-frame--${form.mapShape}`}
          style={
            {
              "--poster-aspect": `${aspect}`,
              "--poster-bg": effectiveTheme.ui.bg,
              "--poster-border-color": getContrastBorderColor(effectiveTheme.ui.bg, 0.35),
            } as CSSProperties
          }
        >
          {isDualCity ? (
            <>
              <div className="dual-map-container">
                <div className="dual-map-half dual-map-half--left">
                  <LazyMap
                    onReady={handleMapReady}
                    style={mapStyle}
                    center={mapCenter}
                    zoom={mapZoom}
                    mapRef={mapRef}
                    {...commonMapProps}
                    onMove={handleMove}
                    onMoveEnd={handleMoveEnd}
                    radiusMeters={Number(form.radiusMeters) || 0}
                    radiusStyle={form.radiusStyle}
                    radiusLabel={form.radiusLabel}
                    containerStyle={{ width: "100%", height: "100%" }}
                  />
                </div>
                <div className="dual-map-half dual-map-half--right">
                  <LazyMap
                    onReady={handleMapReady}
                    style={mapStyle2}
                    center={mapCenter2}
                    zoom={mapZoom2}
                    mapRef={mapRef2}
                    {...{ ...commonMapProps, interactive: isEditing && !isMarkerEditorActive }}
                    onMove={handleMove2}
                    onMoveEnd={handleMoveEnd2}
                    containerStyle={{ width: "100%", height: "100%" }}
                  />
                </div>
              </div>
              {form.showMarkers && (
                <>
                  <GradientFades color={effectiveTheme.ui.bg} />
                  <GradientFades color={effectiveTheme2.ui.bg} />
                </>
              )}
              {mapVersion > 0 && <RouteOverlay key={mapVersion} {...routeOverlayProps} />}
              {mapVersion > 0 && <RouteEndpointsOverlay key={mapVersion} {...endpointProps} />}
              {hasVisibleMarkers && mapVersion > 0 && (
                <MarkerOverlay key={mapVersion} {...markerOverlayProps} />
              )}
              {form.showPois && mapVersion > 0 && (
                <PoiOverlay
                  key={mapVersion}
                  mapRef={mapRef}
                  center={mapCenter}
                  visible={form.showPois}
                  activeTypes={activePois}
                />
              )}
              <DualPosterTextOverlay
                city1={cityLabel}
                country1={countryLabel}
                lat1={formLat}
                lon1={formLon}
                city2={form.displayCity2 || form.location2 || "Paris"}
                country2={form.displayCountry2 || "France"}
                lat2={formLat2}
                lon2={formLon2}
                fontFamily={form.fontFamily}
                textColor={effectiveTheme.ui.text}
                textColor2={effectiveTheme2.ui.text}
                landColor={effectiveTheme.map.land}
                showPosterText={form.showPosterText}
                includeCredits={form.includeCredits}
                showOverlay={form.showMarkers}
                showCoordinates={form.showCoordinates}
                titleAllCaps={form.titleAllCaps}
                showUnderline={form.showUnderline}
                letterSpacing={form.letterSpacing}
                coordsFormat={form.coordsFormat}
              />
            </>
          ) : (
            <>
              <LazyMap
                onReady={handleMapReady}
                style={mapStyle}
                center={mapCenter}
                zoom={mapZoom}
                mapRef={mapRef}
                {...commonMapProps}
                onMove={handleMove}
                onMoveEnd={handleMoveEnd}
                radiusMeters={Number(form.radiusMeters) || 0}
                radiusStyle={form.radiusStyle}
                radiusLabel={form.radiusLabel}
              />
              {form.showMarkers && <GradientFades color={effectiveTheme.ui.bg} />}
              {mapVersion > 0 && <RouteOverlay key={mapVersion} {...routeOverlayProps} />}
              {mapVersion > 0 && <RouteEndpointsOverlay key={mapVersion} {...endpointProps} />}
              {form.showPois && mapVersion > 0 && (
                <PoiOverlay
                  key={mapVersion}
                  mapRef={mapRef}
                  center={mapCenter}
                  visible={form.showPois}
                  activeTypes={activePois}
                />
              )}
              {hasVisibleMarkers && mapVersion > 0 && (
                <MarkerOverlay key={mapVersion} {...markerOverlayProps} />
              )}
              {!isPropertyCard && !isShopSignage && (
                <PosterTextOverlay
                  city={cityLabel}
                  country={countryLabel}
                  lat={formLat}
                  lon={formLon}
                  fontFamily={form.fontFamily}
                  textColor={effectiveTheme.ui.text}
                  landColor={effectiveTheme.map.land}
                  showPosterText={form.showPosterText}
                  includeCredits={form.includeCredits}
                  showOverlay={form.showMarkers}
                  showCoordinates={form.showCoordinates}
                  titleAllCaps={form.titleAllCaps}
                  showUnderline={form.showUnderline}
                  shape={form.mapShape as PosterShape}
                  aspect={Number.isFinite(aspect) && aspect > 0 ? aspect : 1}
                  letterSpacing={form.letterSpacing}
                  titleAlign={form.titleAlign}
                  coordsFormat={form.coordsFormat}
                />
              )}
            </>
          )}

          <PosterMediaOverlay
            qrUrl={qrPreviewUrl}
            showQrCode={form.showQrCode}
            qrPosition={form.qrPosition}
            qrX={form.qrX}
            qrY={form.qrY}
            qrSize={form.qrSize}
            qrOpacity={form.qrOpacity}
            qrPadding={form.qrPadding}
            qrLabel={form.qrLabel}
            logoUrl={form.logoUrl}
            logoPosition={form.logoPosition}
            logoX={form.logoX}
            logoY={form.logoY}
            logoSize={form.logoSize}
            logoOpacity={form.logoOpacity}
            logoPadding={form.logoPadding}
          />

          {isPropertyCard && (
            <PropertyCardOverlay form={form} cityLabel={cityLabel} theme={effectiveTheme.ui} />
          )}
          {isShopSignage && (
            <ShopSignageOverlay
              form={form}
              cityLabel={cityLabel}
              countryLabel={countryLabel}
              theme={effectiveTheme.ui}
            />
          )}

          {form.showNorth &&
            mapVersion > 0 &&
            (isDualCity ? (
              <>
                <PosterNorth
                  key={`${mapVersion}-left`}
                  mapRef={mapRef}
                  shape="rectangle"
                  aspect={Number.isFinite(aspect) && aspect > 0 ? aspect : 1}
                  taken={halfSpots(takenSpots(form), 0)}
                  half="left"
                />
                <PosterNorth
                  key={`${mapVersion}-right`}
                  mapRef={mapRef2}
                  shape="rectangle"
                  aspect={Number.isFinite(aspect) && aspect > 0 ? aspect : 1}
                  taken={halfSpots(takenSpots(form), 1)}
                  half="right"
                />
              </>
            ) : (
              <PosterNorth
                key={mapVersion}
                mapRef={mapRef}
                shape={form.mapShape}
                aspect={Number.isFinite(aspect) && aspect > 0 ? aspect : 1}
                taken={takenSpots(form)}
              />
            ))}
          {form.showBorder && <div className="poster-border" />}
          {!isDualCity && (
            <PosterFooterBar
              style={form.footerStyle}
              cityLabel={footerCityLabel}
              countryLabel={footerCountryLabel}
              theme={effectiveTheme.ui}
            />
          )}
        </div>

        {state.routeDrawMode && (
          <div ref={routeDrawOverlayRef} className="route-draw-hint" role="status">
            {t("routes.clickToPlaceStart")}
          </div>
        )}

        <SwipeHintOverlay
          isMobileViewport={isMobileViewport}
          isEditing={isEditing}
          isMarkerEditorActive={isMarkerEditorActive}
          routeDrawMode={state.routeDrawMode}
          swipeHandlers={swipeHandlers}
        />
      </div>

      <MapLegend
        groups={posterLegend(
          form,
          isDualCity
            ? [
                { colors: effectiveTheme, name: cityLabel },
                { colors: effectiveTheme2, name: form.displayCity2 || form.location2 || "Paris" },
              ]
            : [{ colors: effectiveTheme, name: cityLabel }],
          state.routes,
          state.markers,
          t,
        )}
        open={legendOpen}
        onOpen={setLegendOpen}
        className="map-legend--poster"
      />

      <PosterInfoBadge
        form={form}
        layoutLabel={layoutLabel}
        isDualCity={isDualCity}
        isMobile={isMobileViewport}
        badgeVisible={badgeVisible}
        isEditing={isEditing}
        badgeTimerRef={badgeTimerRef}
        onVisibilityChange={setBadgeVisible}
      />

      <div className="map-controls" aria-label="Map controls">
        <PickerModal
          open={isUserGuideOpen}
          title={t("nav.userGuide")}
          onClose={() => setIsUserGuideOpen(false)}
        >
          <UserGuide />
        </PickerModal>
        <div className="map-control-group">
          <MapPrimaryControls
            isMapEditing={isEditing}
            isMarkerEditorActive={isMarkerEditorActive}
            routeDrawMode={state.routeDrawMode}
            recenterHint={RECENTER_HINT}
            unlockHint={UNLOCK_HINT}
            onRecenter={handleRecenter}
            onStartEditing={handleStartMapEditing}
            onFinishEditing={handleFinishEditing}
            isRotationEnabled={isRotationEnabled}
            onToggleRotation={handleToggleRotation}
            onRotateBy={handleRotateBy}
            mapBearing={mapBearing}
            onBearingChange={handleBearingChange}
            onCompassReset={handleCompassReset}
          />
          {isMobileViewport && (
            <button
              type="button"
              className="map-control-btn user-guide-btn"
              onClick={() => setIsUserGuideOpen(true)}
              aria-label={t("nav.userGuide")}
            >
              <InfoIcon />
            </button>
          )}
          <Suspense fallback={null}>
            <ExportFab isMobile={isMobileViewport} />
          </Suspense>
        </div>
      </div>
    </section>
  );
}
