/** Real-looking houses and landmarks round the way, in place of the map's plain blocks. */
import maplibregl from "maplibre-gl";
import {
  AmbientLight,
  Camera,
  Color,
  DirectionalLight,
  Matrix4,
  Mesh,
  Scene,
  WebGLRenderer,
  type BufferGeometry,
} from "three";
import { buildHouses } from "./houses";
import { Kit, townMaterial } from "./kit";
import { LANDMARKS } from "./landmarks";
import type { skyAt } from "./sun";
import type { Point } from "./tour";

const TOWN_LAYER = "shop-town";
const ZOOM = 14;
/** Metres round the traveller that are built, and from where a landmark is. */
const NEAR = 1100;
const LANDMARK_NEAR = 5000;
/** The most tiles kept; the farthest goes first. */
const MOST_TILES = 6;

type Sky = ReturnType<typeof skyAt>;

export function addTown(map: maplibregl.Map, from: Point) {
  const origin = maplibregl.MercatorCoordinate.fromLngLat(from, 0);
  const metre = origin.meterInMercatorCoordinateUnits();
  const place = ([lon, lat]: Point): [number, number] => {
    const at = maplibregl.MercatorCoordinate.fromLngLat([lon, lat], 0);
    return [(at.x - origin.x) / metre, (at.y - origin.y) / metre];
  };
  const n = 2 ** ZOOM;
  const source = map.getSource("openmaptiles") as maplibregl.VectorTileSource | undefined;
  const blocks = map.getStyle().layers.filter((layer) => layer.type === "fill-extrusion");

  const scene = new Scene();
  scene.visible = false;
  const { material, night } = townMaterial();
  const all = new AmbientLight("#ffffff", 1.5);
  const lamp = new DirectionalLight("#ffffff", 2);
  scene.add(all, lamp);
  const camera = new Camera();
  const frame = new Matrix4()
    .makeTranslation(origin.x, origin.y, 0)
    .multiply(new Matrix4().makeScale(metre, -metre, metre))
    .multiply(new Matrix4().makeRotationX(Math.PI / 2));
  let renderer: WebGLRenderer | null = null;
  let gone = false;
  const stop = new AbortController();

  const marks = LANDMARKS.map((landmark) => ({
    ...landmark,
    at: place([landmark.lon, landmark.lat]),
  }));
  const taken = ([x, z]: [number, number]) =>
    marks.some(({ at, clear }) =>
      clear.some(([east, north, r]) => Math.hypot(x - at[0] - east, z - at[1] + north) < r),
    );
  const stand = (geometry: BufferGeometry, [x, z]: [number, number] = [0, 0]) => {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, 0, z);
    scene.add(mesh);
    return mesh;
  };
  const built = new Set<string>();
  const tiles = new Map<string, Mesh | null>();

  const showBlocks = (shown: boolean) => {
    for (const { id } of blocks)
      map.setLayoutProperty(id, "visibility", shown ? "visible" : "none");
  };

  /** Fetches the tile the map itself is drawn from, and builds its houses. */
  async function load(key: string, x: number, y: number) {
    const address = source?.tiles?.[0];
    if (!address) return;
    tiles.set(key, null);
    try {
      const answer = await fetch(
        address.replace("{z}", String(ZOOM)).replace("{x}", String(x)).replace("{y}", String(y)),
        { signal: stop.signal },
      );
      if (!answer.ok) throw new Error(`tile-${answer.status}`);
      const data = await answer.arrayBuffer();
      if (gone) return;
      const spot = (u: number, v: number): [number, number] => [
        ((x + u) / n - origin.x) / metre,
        ((y + v) / n - origin.y) / metre,
      ];
      const houses = await buildHouses(data, spot, taken);
      if (gone) return houses.dispose();
      tiles.set(key, stand(houses));
    } catch {
      // The plain blocks stay when nothing could be built; a gap is not tried again.
    }
  }

  let loading = false;
  async function around(here: Point) {
    if (loading || gone) return;
    const at = place(here);
    for (const { name, at: mark, floodlit, build } of marks) {
      if (gone || built.has(name) || Math.hypot(mark[0] - at[0], mark[1] - at[1]) > LANDMARK_NEAR)
        continue;
      built.add(name);
      const kit = new Kit();
      kit.floodlit = Boolean(floodlit);
      build(kit);
      stand(kit.finish(), mark);
    }
    const X = (origin.x + at[0] * metre) * n;
    const Y = (origin.y + at[1] * metre) * n;
    const reach = NEAR * metre * n;
    const off = (x: number, y: number) => Math.hypot(x + 0.5 - X, y + 0.5 - Y);
    const wanted: [string, number, number][] = [];
    for (let x = Math.floor(X - reach); x <= Math.floor(X + reach); x++)
      for (let y = Math.floor(Y - reach); y <= Math.floor(Y + reach); y++)
        if (!tiles.has(`${x}/${y}`)) wanted.push([`${x}/${y}`, x, y]);
    wanted.sort((a, b) => off(a[1], a[2]) - off(b[1], b[2]));
    loading = true;
    for (const tile of wanted) if (!gone) await load(...tile);
    loading = false;
    if (gone) return;
    // The blocks go all at once, when everything near has been built, so that no gap is seen.
    if (!scene.visible && [...tiles.values()].some(Boolean)) {
      scene.visible = true;
      showBlocks(false);
    }
    const far = [...tiles.keys()].sort((a, b) => {
      const [ax, ay, bx, by] = [...a.split("/"), ...b.split("/")].map(Number) as number[];
      return off(ax!, ay!) - off(bx!, by!);
    });
    for (const key of far.slice(MOST_TILES)) {
      const mesh = tiles.get(key);
      if (mesh) {
        scene.remove(mesh);
        mesh.geometry.dispose();
      }
      tiles.delete(key);
    }
  }

  map.addLayer(
    {
      id: TOWN_LAYER,
      type: "custom",
      renderingMode: "3d",
      onAdd(_, gl) {
        renderer = new WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true });
        renderer.autoClear = false;
      },
      render(_, args) {
        if (!renderer || !scene.visible) return;
        camera.projectionMatrix = new Matrix4()
          .fromArray(args.defaultProjectionData.mainMatrix as unknown as number[])
          .multiply(frame);
        renderer.resetState();
        renderer.render(scene, camera);
      },
      onRemove() {
        renderer?.dispose();
      },
    },
    map.getLayer("shop-way-edge") ? "shop-way-edge" : undefined,
  );

  return {
    /** Builds what has come near; cheap to ask again and again. */
    around,
    light({ sun, moon }: Sky) {
      const day = sun.altitude;
      const from = day > -4 ? sun : moon;
      const [turn, up] = [from.azimuth, Math.max(12, from.altitude)].map(
        (v) => (v * Math.PI) / 180,
      );
      lamp.position.set(
        Math.sin(turn!) * Math.cos(up!),
        Math.sin(up!),
        -Math.cos(turn!) * Math.cos(up!),
      );
      // White by day, gold when the sun is low, and blue at night.
      const low = Math.min(1, Math.max(0, (22 - day) / 22));
      const dark = Math.min(1, Math.max(0, (2 - day) / 10));
      lamp.color = new Color("#ffffff")
        .lerp(new Color("#ffb066"), low)
        .lerp(new Color("#8fa4e8"), dark);
      all.color = new Color("#eef3ff")
        .lerp(new Color("#e8c3c0"), low)
        .lerp(new Color("#5c6cb0"), dark);
      lamp.intensity = 2.3 - 1.8 * dark;
      all.intensity = 1.5 - 0.7 * dark;
      night.value = dark;
    },
    remove() {
      gone = true;
      stop.abort();
      scene.traverse((part) => part instanceof Mesh && part.geometry.dispose());
      material.dispose();
      if (!map.style?._loaded) return;
      if (map.getLayer(TOWN_LAYER)) map.removeLayer(TOWN_LAYER);
      for (const { id, layout } of blocks)
        map.setLayoutProperty(id, "visibility", layout?.visibility ?? "visible");
    },
  };
}
