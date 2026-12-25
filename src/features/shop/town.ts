/** Real-looking houses and landmarks round the way, in place of the map's plain blocks. */
import maplibregl from "maplibre-gl";
import {
  AmbientLight,
  Camera,
  Color,
  DirectionalLight,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  PCFShadowMap,
  PlaneGeometry,
  Quaternion,
  Scene,
  ShadowMaterial,
  Vector3,
  WebGLRenderer,
  type BufferGeometry,
} from "three";
import { loadHeights } from "./heights";
import { buildHouses } from "./houses";
import { Kit, townMaterial } from "./kit";
import { LANDMARKS } from "./landmarks";
import type { skyAt } from "./sun";
import type { Point } from "./tour";
import { broadTree, plantTrees, sugarPalm, type Tree } from "./trees";

const TOWN_LAYER = "shop-town";
const ZOOM = 14;
/** Metres round the traveller that are built, and from where a landmark is. */
const NEAR = 1100;
const LANDMARK_NEAR = 5000;
/** Metres each way that throw shadows, and how far one goes before they are cast anew. */
const SHADED = 520;
const SHADE_STEP = 90;
/** The most tiles kept; the farthest goes first. */
const MOST_TILES = 6;

type Sky = ReturnType<typeof skyAt>;
interface Tile {
  houses: Mesh;
  wood: Group;
}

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
  scene.add(all, lamp, lamp.target);
  // The shadows are cast once and kept until the sun, the town or the traveller has moved.
  lamp.castShadow = true;
  // A phone gets softer ones, a quarter of the work.
  const fine = window.innerWidth < 700 ? 1024 : 2048;
  lamp.shadow.mapSize.set(fine, fine);
  // Faces are drawn from both sides, so only the depth can keep a wall from shading itself.
  lamp.shadow.bias = -0.0004;
  Object.assign(lamp.shadow.camera, { left: -SHADED, right: SHADED, top: SHADED, bottom: -SHADED });
  Object.assign(lamp.shadow.camera, { near: 100, far: 2600 });
  const shade = new ShadowMaterial({ color: "#1c2740", transparent: true, depthWrite: false });
  const ground = new Mesh(new PlaneGeometry(SHADED * 2, SHADED * 2).rotateX(-Math.PI / 2), shade);
  ground.receiveShadow = true;
  ground.renderOrder = 1;
  scene.add(ground);
  const towards = new Vector3(0, 1, 0);
  let middle: [number, number] = [0, 0];
  const castShadows = () => {
    lamp.target.position.set(middle[0], 0, middle[1]);
    lamp.position.copy(lamp.target.position).addScaledVector(towards, 1300);
    ground.position.set(middle[0], 0.06, middle[1]);
    if (renderer) renderer.shadowMap.needsUpdate = true;
    map.triggerRepaint();
  };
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
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  };
  const kinds = [broadTree(), sugarPalm()];
  const plant = (trees: Tree[]) => {
    const wood = new Group();
    kinds.forEach((geometry, kind) => {
      const own = trees.filter(({ palm }) => palm === Boolean(kind));
      if (!own.length) return;
      const mesh = new InstancedMesh(geometry, material, own.length);
      own.forEach(({ x, z, size, turn }, i) =>
        mesh.setMatrixAt(
          i,
          new Matrix4().compose(
            new Vector3(x, 0, z),
            new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), turn),
            new Vector3(size, size, size),
          ),
        ),
      );
      mesh.castShadow = mesh.receiveShadow = true;
      wood.add(mesh);
    });
    scene.add(wood);
    return wood;
  };
  const clear = (tile: Tile) => {
    scene.remove(tile.houses, tile.wood);
    tile.houses.geometry.dispose();
    for (const part of tile.wood.children) (part as InstancedMesh).dispose();
  };
  const built = new Set<string>();
  const tiles = new Map<string, Tile | null>();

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
      const [answer, heights] = await Promise.all([
        fetch(
          address.replace("{z}", String(ZOOM)).replace("{x}", String(x)).replace("{y}", String(y)),
          { signal: stop.signal },
        ),
        loadHeights(x, y, stop.signal),
      ]);
      if (!answer.ok) throw new Error(`tile-${answer.status}`);
      const data = await answer.arrayBuffer();
      if (gone) return;
      const spot = (u: number, v: number): [number, number] => [
        ((x + u) / n - origin.x) / metre,
        ((y + v) / n - origin.y) / metre,
      ];
      const houses = await buildHouses(data, spot, taken, heights);
      if (gone) return houses.dispose();
      tiles.set(key, { houses: stand(houses), wood: plant(plantTrees(data, spot, taken)) });
      castShadows();
    } catch {
      // The plain blocks stay when nothing could be built; a gap is not tried again.
    }
  }

  let loading = false;
  async function around(here: Point) {
    if (gone) return;
    const at = place(here);
    if (Math.hypot(at[0] - middle[0], at[1] - middle[1]) > SHADE_STEP) {
      middle = at;
      castShadows();
    }
    if (loading) return;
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
      const tile = tiles.get(key);
      if (tile) clear(tile);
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
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = PCFShadowMap;
        renderer.shadowMap.autoUpdate = false;
        renderer.shadowMap.needsUpdate = true;
        // The map squeezes its depths a little, which would lift every shadow off its caster.
        const { shadowMap } = renderer;
        const cast = shadowMap.render.bind(shadowMap);
        shadowMap.render = (...scenery) => {
          if (!shadowMap.needsUpdate) return;
          const [near, far] = gl.getParameter(gl.DEPTH_RANGE) as [number, number];
          gl.depthRange(0, 1);
          cast(...scenery);
          gl.depthRange(near, far);
        };
      },
      render(_, args) {
        if (!renderer || !scene.visible) return;
        camera.projectionMatrix = new Matrix4()
          .fromArray(args.defaultProjectionData.mainMatrix as unknown as number[])
          .multiply(frame);
        // The map's canvas may have changed its size since; the shadows leave another view behind.
        const { width, height } = map.getCanvas();
        renderer.setViewport(0, 0, width, height);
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
      towards.set(Math.sin(turn!) * Math.cos(up!), Math.sin(up!), -Math.cos(turn!) * Math.cos(up!));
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
      shade.opacity = 0.42 - 0.2 * dark;
      night.value = dark;
      castShadows();
    },
    remove() {
      gone = true;
      stop.abort();
      scene.traverse((part) => part instanceof Mesh && part.geometry.dispose());
      for (const tile of tiles.values())
        tile?.wood.children.forEach((part) => (part as InstancedMesh).dispose());
      lamp.shadow.dispose();
      shade.dispose();
      material.dispose();
      if (!map.style?._loaded) return;
      if (map.getLayer(TOWN_LAYER)) map.removeLayer(TOWN_LAYER);
      for (const { id, layout } of blocks)
        map.setLayoutProperty(id, "visibility", layout?.visibility ?? "visible");
    },
  };
}
