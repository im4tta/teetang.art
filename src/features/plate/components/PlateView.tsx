import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { PlateGeometry } from "../geometry";
import type { PlateExtras } from "../extras";
import { PlateScene, type PlateLook } from "../PlateScene";
import { useI18n } from "@/context/i18n/context";
import MapCompass from "@/features/compass/MapCompass";

export interface PlateViewHandle {
  snapshot: (size: number) => HTMLCanvasElement | null;
  /** The plate with standard materials, for the photo render and GLB export. */
  exportScene: (textureSize?: number) => ReturnType<PlateScene["exportScene"]> | null;
  /** The live scene, for recording a fly-over. */
  scene: () => PlateScene | null;
}

interface PlateViewProps {
  geometry: PlateGeometry | null;
  look: PlateLook;
  drape: HTMLCanvasElement | null;
  /** Route, markers and measuring line drawn on the surface. */
  overlay?: HTMLCanvasElement | null;
  /** Lakes and rivers over the plate's square. */
  waterMask?: HTMLCanvasElement | null;
  /** 0 flattens the relief into a contour map, 1 is its real shape. */
  reliefScale?: number;
  /** In the layers view, how far apart the sheets are pulled: 0 stacked, 1 fully apart. */
  explode?: number;
  /** A second plate beside this one, at the same scale, with both names. */
  compare?: { geometry: PlateGeometry; names: [string, string] } | null;
  /** While set, a tap on the plate reports the point under it (plate texture coordinates). */
  onPick?: ((uv: [number, number]) => void) | null;
  extras: PlateExtras | null;
  /** Text on the summit pin's tag. */
  peakText: string;
  /** Photos for pins, by photo id. */
  markerPhotos?: Map<string, ImageBitmap>;
  /** Tags along the route, at plate points on the surface. */
  routeTags?: { point: [number, number, number]; text: string; accent?: string }[];
  label: string;
  onInteract?: () => void;
  /** Called when the view is moved off centre, or brought back. */
  onPan?: (moved: boolean) => void;
  /** Shows the compass. */
  compass?: boolean;
}

/** The interactive 3D plate. Owns the WebGL scene for as long as it is mounted. */
const PlateView = forwardRef<PlateViewHandle, PlateViewProps>(function PlateView(
  {
    geometry,
    look,
    drape,
    overlay = null,
    waterMask = null,
    reliefScale = 1,
    explode = 0,
    compare = null,
    onPick,
    extras,
    peakText,
    markerPhotos,
    routeTags,
    label,
    onInteract,
    onPan,
    compass = false,
  },
  ref,
) {
  const { t } = useI18n();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [scene, setScene] = useState<PlateScene | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let created: PlateScene;
    try {
      created = new PlateScene(canvasRef.current!);
    } catch {
      // No WebGL (old phone, or blocked by the browser).
      queueMicrotask(() => setFailed(true));
      return;
    }
    queueMicrotask(() => setScene(created));
    return () => created.dispose();
  }, []);

  useEffect(() => {
    if (scene) scene.onInteract = onInteract;
  }, [scene, onInteract]);

  useEffect(() => {
    if (scene) scene.onPan = onPan;
  }, [scene, onPan]);

  useEffect(() => {
    if (scene && geometry) scene.setGeometry(geometry);
  }, [scene, geometry]);

  useEffect(() => {
    scene?.setLook(look);
  }, [scene, look]);

  useEffect(() => {
    scene?.setDrape(drape);
  }, [scene, drape]);

  useEffect(() => {
    scene?.setExtras(extras, peakText, markerPhotos);
  }, [scene, extras, peakText, markerPhotos]);

  useEffect(() => {
    scene?.setRouteTags(routeTags ?? []);
  }, [scene, routeTags]);

  useEffect(() => {
    scene?.setOverlay(overlay);
  }, [scene, overlay]);

  useEffect(() => {
    scene?.setExplode(explode);
  }, [scene, explode]);

  useEffect(() => {
    scene?.setReliefScale(reliefScale);
  }, [scene, reliefScale, geometry, extras]);

  // After the main plate, so the shared colour range covers both.
  useEffect(() => {
    if (!scene || !geometry) return;
    scene.setCompare(compare?.geometry ?? null, compare?.names);
  }, [scene, geometry, compare]);

  useEffect(() => {
    scene?.setWaterMask(waterMask);
  }, [scene, waterMask]);

  // A tap (not a drag) picks a point when picking is on.
  const downAt = useRef<[number, number] | null>(null);

  useImperativeHandle(
    ref,
    () => ({
      snapshot: (size) => scene?.snapshot(size) ?? null,
      exportScene: (textureSize) => scene?.exportScene(textureSize) ?? null,
      scene: () => scene,
    }),
    [scene],
  );

  return (
    <>
      <canvas
        ref={canvasRef}
        className="plate-canvas"
        data-route-tags={routeTags?.length || undefined}
        role="img"
        aria-label={`${label} ${t("plate.a11y.keys")}`}
        // Arrow keys turn and tilt the plate, + and − zoom.
        tabIndex={0}
        data-picking={onPick ? "true" : undefined}
        onPointerDown={(event) => {
          downAt.current = [event.clientX, event.clientY];
        }}
        onPointerUp={(event) => {
          const start = downAt.current;
          downAt.current = null;
          if (!onPick || !scene || !start) return;
          if (Math.hypot(event.clientX - start[0], event.clientY - start[1]) > 6) return;
          const uv = scene.pick(event.clientX, event.clientY);
          if (uv) onPick(uv);
        }}
        onKeyDown={(event) => {
          if (!scene) return;
          // Shift and the arrows move the plate; 0 or Home brings it back to the middle.
          const steps: Record<string, [number, number]> = {
            ArrowLeft: [-0.12, 0],
            ArrowRight: [0.12, 0],
            ArrowUp: [0, 0.12],
            ArrowDown: [0, -0.12],
          };
          if (event.shiftKey && steps[event.key]) {
            event.preventDefault();
            scene.panBy(...steps[event.key]);
            return;
          }
          if (event.key === "0" || event.key === "Home") {
            event.preventDefault();
            scene.recenter();
            return;
          }
          const moves: Record<string, [number, number, number]> = {
            ArrowLeft: [-12, 0, 1],
            ArrowRight: [12, 0, 1],
            ArrowUp: [0, -6, 1],
            ArrowDown: [0, 6, 1],
            "+": [0, 0, 0.88],
            "=": [0, 0, 0.88],
            "-": [0, 0, 1.14],
          };
          const move = moves[event.key];
          if (!move || !scene) return;
          event.preventDefault();
          scene.nudge(...move);
        }}
        data-ready={scene && geometry ? "true" : "false"}
      />
      {compass && geometry && <MapCompass scene={scene} />}
      {failed && (
        <p className="plate-stage__message" role="alert">
          {t("plate.noWebgl")}
        </p>
      )}
    </>
  );
});

export default PlateView;
