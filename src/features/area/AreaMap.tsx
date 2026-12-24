import { useEffect, useRef, useState, type RefObject } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { metresApart } from "./mainPlaces";
import { drawArea, frame, type Grip, type Picture } from "./drawArea";
import { SIDE } from "./pen";
import { LOTUS } from "./drawLotus";
import { groundStyle } from "./ground";

interface AreaMapProps {
  mapRef: RefObject<maplibregl.Map | null>;
  picture: Picture;
  /** Kilometres. */
  radius: number;
  /** The next tap says where the project is. */
  placing: boolean;
  onPlace: (spot: { lat: number; lon: number }) => void;
  /** Something was dragged this far, in shares of the picture. */
  onMove: (id: string, dx: number, dy: number) => void;
}

export default function AreaMap(props: AreaMapProps) {
  const { mapRef, picture, radius } = props;
  const { lat, lon } = picture.center;
  const { y: middle, r, pitch } = frame(picture);
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const latest = useRef(props);
  const paint = useRef(() => {});
  const [ready, setReady] = useState(false);

  useEffect(() => {
    latest.current = props;
    paint.current();
  });

  useEffect(() => {
    const { center, look } = latest.current.picture;
    const map = new maplibregl.Map({
      container: boxRef.current!,
      style: groundStyle(look),
      center: [center.lon, center.lat],
      zoom: 12,
      // The credit is in the picture itself.
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      fadeDuration: 0,
      canvasContextAttributes: { preserveDrawingBuffer: true },
    });
    map.touchZoomRotate.disableRotation();
    mapRef.current = map;

    let grips: Grip[] = [];
    const draw = () => {
      const canvas = canvasRef.current;
      const side = boxRef.current?.clientWidth;
      if (!canvas || !side) return;
      const pixels = Math.round(side * Math.min(3, window.devicePixelRatio || 1));
      if (canvas.width !== pixels) canvas.width = canvas.height = pixels;
      const ctx = canvas.getContext("2d")!;
      ctx.setTransform(pixels / SIDE, 0, 0, pixels / SIDE, 0, 0);
      ctx.clearRect(0, 0, SIDE, SIDE);
      grips = drawArea(ctx, latest.current.picture, (x, y) => {
        const at = map.project([x, y]);
        return [(at.x * SIDE) / side, (at.y * SIDE) / side];
      });
    };
    paint.current = draw;
    map.on("move", draw);
    map.on("resize", draw);
    map.on("idle", () => {
      draw();
      setReady(true);
    });

    map.on("click", ({ lngLat, point }) => {
      // Only where the ground can be seen.
      const { look } = latest.current.picture;
      const scale = SIDE / (boxRef.current?.clientWidth || 1);
      const off = Math.hypot(point.x * scale - SIDE / 2, point.y * scale - LOTUS.y);
      if (look === "lotus" && off > LOTUS.r) return;
      if (latest.current.placing) latest.current.onPlace({ lat: lngLat.lat, lon: lngLat.lng });
    });

    // ── Dragging a place or the project ──
    let held: { id: string; x: number; y: number } | null = null;
    const take = (event: maplibregl.MapMouseEvent | maplibregl.MapTouchEvent) => {
      if (latest.current.placing) return;
      if ("points" in event && event.points.length > 1) return;
      const scale = SIDE / (boxRef.current?.clientWidth || 1);
      const [x, y] = [event.point.x * scale, event.point.y * scale];
      // The one drawn last is on top.
      const grip = grips
        .filter((g) => x >= g.x - 8 && x <= g.x + g.w + 8 && y >= g.y - 8 && y <= g.y + g.h + 8)
        .pop();
      if (!grip) return;
      event.preventDefault();
      held = { id: grip.id, x, y };
    };
    const pull = (event: maplibregl.MapMouseEvent | maplibregl.MapTouchEvent) => {
      if (!held) return;
      const scale = SIDE / (boxRef.current?.clientWidth || 1);
      const [x, y] = [event.point.x * scale, event.point.y * scale];
      latest.current.onMove(held.id, (x - held.x) / SIDE, (y - held.y) / SIDE);
      held = { ...held, x, y };
    };
    const drop = () => (held = null);
    map.on("mousedown", take);
    map.on("touchstart", take);
    map.on("mousemove", pull);
    map.on("touchmove", pull);
    window.addEventListener("mouseup", drop);
    window.addEventListener("touchend", drop);
    return () => {
      window.removeEventListener("mouseup", drop);
      window.removeEventListener("touchend", drop);
      paint.current = () => {};
      map.remove();
      mapRef.current = null;
    };
  }, [mapRef]);

  useEffect(() => {
    // The first style was given when the map was made; this one is then the same.
    mapRef.current?.setStyle(groundStyle(picture.look));
  }, [mapRef, picture.look]);

  // The whole circle is in view, with a little to spare.
  useEffect(() => {
    const side = boxRef.current?.clientWidth;
    if (!side) return;
    const across = metresApart(lat, lon, lat, lon + 0.01) * 100;
    const wide = (radius * 1000 * SIDE) / r / across;
    mapRef.current?.jumpTo({
      center: [lon, lat],
      zoom: Math.log2((side * 360) / (512 * wide)),
      pitch,
      padding: {
        left: 0,
        right: 0,
        top: side * Math.max(0, (2 * middle) / SIDE - 1),
        bottom: side * Math.max(0, 1 - (2 * middle) / SIDE),
      },
    });
  }, [mapRef, lat, lon, radius, middle, r, pitch]);

  return (
    <div className="area-map" data-ready={ready} data-placing={props.placing}>
      <div ref={boxRef} className="area-map__ground" />
      <canvas ref={canvasRef} className="area-map__words" aria-hidden="true" />
    </div>
  );
}
