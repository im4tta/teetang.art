/** Small 3D models that travel the way: a tuk-tuk, a motorbike, a car or somebody walking. */
import maplibregl from "maplibre-gl";
import {
  AmbientLight,
  BoxGeometry,
  Camera,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Group,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  Scene,
  SphereGeometry,
  WebGLRenderer,
  type BufferGeometry,
} from "three";
import type { Ride } from "./shopLink";
import type { Point } from "./tour";

const RIDE_LAYER = "shop-ride";

/** Metres; forward is -z, up is y, and the wheels stand on 0. */
type Three = [x: number, y: number, z: number];

function build(ride: Ride) {
  const model = new Group();
  const add = (geometry: BufferGeometry, colour: string, [x, y, z]: Three, glow = false) => {
    const material = new MeshLambertMaterial({ color: colour, side: DoubleSide });
    if (glow) material.emissive.set(colour);
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    model.add(mesh);
    return mesh;
  };
  const box = (colour: string, size: Three, at: Three, glow = false) =>
    add(new BoxGeometry(...size), colour, at, glow);
  const wheel = (r: number, wide: number, x: number, z: number) => {
    add(new CylinderGeometry(r, r, wide, 18), "#20222a", [x, r, z]).rotation.z = Math.PI / 2;
    add(new CylinderGeometry(r / 2, r / 2, wide + 0.03, 12), "#c9ced8", [x, r, z]).rotation.z =
      Math.PI / 2;
  };
  const person = (x: number, y: number, z: number, shirt: string) => {
    box(shirt, [0.46, 0.62, 0.28], [x, y + 0.3, z]);
    add(new SphereGeometry(0.17, 14, 10), "#e8b58c", [x, y + 0.8, z]);
  };

  if (ride === "tuktuk") {
    box("#1c7c54", [1.3, 0.55, 2.5], [0, 0.62, 0.1]);
    box("#1c7c54", [0.9, 0.75, 0.5], [0, 0.72, -1.25]);
    box("#bfe3f2", [1.0, 0.6, 0.06], [0, 1.4, -1.12]).rotation.x = -0.2;
    box("#f5c542", [1.45, 0.12, 2.5], [0, 1.9, 0.05]);
    box("#7a2430", [1.15, 0.5, 0.2], [0, 1.1, 1.05]);
    for (const x of [-0.6, 0.6]) {
      for (const z of [-1.0, 0.15, 1.2]) box("#e6e8ee", [0.06, 1.05, 0.06], [x, 1.36, z]);
      box("#e5322d", [0.18, 0.14, 0.05], [x * 0.85, 0.75, 1.37], true);
      wheel(0.32, 0.18, x, 0.95);
    }
    box("#fff3c4", [0.26, 0.2, 0.06], [0, 0.85, -1.52], true);
    wheel(0.32, 0.18, 0, -1.2);
    person(0, 0.85, -0.55, "#f7f7f7");
  } else if (ride === "moto") {
    wheel(0.34, 0.14, 0, -0.75);
    wheel(0.34, 0.14, 0, 0.75);
    box("#c22a35", [0.32, 0.4, 1.0], [0, 0.65, 0.05]);
    box("#c22a35", [0.36, 0.7, 0.14], [0, 0.8, -0.55]).rotation.x = 0.25;
    box("#23252d", [0.34, 0.12, 0.85], [0, 0.92, 0.3]);
    box("#23252d", [0.75, 0.06, 0.06], [0, 1.2, -0.5]);
    box("#fff3c4", [0.2, 0.16, 0.06], [0, 1.05, -0.68], true);
    box("#e5322d", [0.2, 0.1, 0.05], [0, 0.85, 0.76], true);
    person(0, 0.95, 0.1, "#2f6fd6");
    add(new SphereGeometry(0.21, 14, 10), "#f5f5f5", [0, 1.8, 0.12]);
  } else if (ride === "car") {
    box("#1a73e8", [1.8, 0.62, 4.1], [0, 0.65, 0]);
    box("#dcefff", [1.55, 0.55, 2.0], [0, 1.2, 0.2]);
    box("#1a73e8", [1.6, 0.1, 1.75], [0, 1.52, 0.25]);
    for (const x of [-0.85, 0.85]) {
      for (const z of [-1.3, 1.3]) wheel(0.34, 0.22, x, z);
      box("#fff3c4", [0.36, 0.16, 0.06], [x * 0.75, 0.75, -2.06], true);
      box("#e5322d", [0.36, 0.14, 0.06], [x * 0.75, 0.78, 2.06], true);
    }
  } else {
    for (const x of [-0.12, 0.12]) box("#2b3350", [0.17, 0.8, 0.2], [x, 0.4, 0]);
    box("#e2502f", [0.5, 0.65, 0.3], [0, 1.1, 0]);
    for (const x of [-0.32, 0.32]) box("#e8b58c", [0.12, 0.6, 0.14], [x, 1.08, 0]);
    add(new SphereGeometry(0.2, 16, 12), "#e8b58c", [0, 1.62, 0]);
    // A krama round the neck.
    box("#c22a35", [0.42, 0.13, 0.36], [0, 1.42, 0]);
  }
  return model;
}

/** Metres of the longest side, by which each is drawn equally big on the screen. */
const LENGTHS: Record<Ride, number> = { tuktuk: 3, moto: 2.3, car: 4.1, walk: 2 };

export function addRide(map: maplibregl.Map, ride: Ride, pixels: number) {
  const scene = new Scene();
  const model = build(ride);
  scene.add(model);
  const all = new AmbientLight("#ffffff", 1.6);
  const lamp = new DirectionalLight("#ffffff", 2.2);
  lamp.position.set(-0.5, 1, 0.6);
  scene.add(all, lamp);
  const camera = new Camera();
  let renderer: WebGLRenderer | null = null;
  let here: Point = [0, 0];
  let heading = 0;

  map.addLayer({
    id: RIDE_LAYER,
    type: "custom",
    renderingMode: "3d",
    onAdd(_, gl) {
      renderer = new WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true });
      renderer.autoClear = false;
    },
    render(_, args) {
      if (!renderer) return;
      const at = maplibregl.MercatorCoordinate.fromLngLat(here, 0);
      const metre = at.meterInMercatorCoordinateUnits();
      // A true tuk-tuk is a speck from up here: keep it big enough to follow.
      const seen = (LENGTHS[ride] * metre * 512 * 2 ** map.getZoom()) / pixels;
      const size = metre * Math.max(1, 1 / seen);
      camera.projectionMatrix = new Matrix4()
        .fromArray(args.defaultProjectionData.mainMatrix as unknown as number[])
        .multiply(new Matrix4().makeTranslation(at.x, at.y, at.z))
        .scale({ x: size, y: -size, z: size } as never)
        .multiply(new Matrix4().makeRotationX(Math.PI / 2));
      model.rotation.y = (-heading * Math.PI) / 180;
      // The map's canvas may have changed its size since.
      const { width, height } = map.getCanvas();
      renderer.setViewport(0, 0, width, height);
      renderer.resetState();
      // Never lost behind a house.
      renderer.clearDepth();
      renderer.render(scene, camera);
    },
    onRemove() {
      model.traverse((part) => {
        if (!(part instanceof Mesh)) return;
        part.geometry.dispose();
        (part.material as MeshLambertMaterial).dispose();
      });
      renderer?.dispose();
    },
  });

  return {
    move(point: Point, facing: number) {
      here = point;
      heading = facing;
    },
    light(night: boolean) {
      all.intensity = night ? 0.7 : 1.6;
      lamp.intensity = night ? 0.8 : 2.2;
    },
    remove() {
      if (map.style?._loaded && map.getLayer(RIDE_LAYER)) map.removeLayer(RIDE_LAYER);
    },
  };
}
