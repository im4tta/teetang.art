/** Real-looking houses and landmarks round the way, in place of the map's plain blocks. */
import maplibregl from "maplibre-gl";
import {
  Camera,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  InstancedMesh,
  LineSegments,
  Matrix4,
  Mesh,
  PCFShadowMap,
  PlaneGeometry,
  Scene,
  ShadowMaterial,
  Vector2,
  Vector3,
  WebGLRenderer,
  type BufferGeometry,
} from "three";
import { loadHeights } from "./heights";
import { buildHouses } from "./houses";
import { Kit, townMaterial } from "./kit";
import { furnish, makeLife, many, paintRoad, type Mover, type Put } from "./life";
import { LANDMARKS } from "./landmarks";
import { loadSignals, placeCrossings, placeSignals } from "./signals";
import { luck, readStreets } from "./streets";
import { shadeAt, type skyAt } from "./sun";
import type { Point } from "./tour";
import { broadTree, plantTrees, sugarPalm } from "./trees";
import { seen, waterMaterial, waterSurface } from "./water";

const TOWN_LAYER = "shop-town";
const WATER_LAYER = "shop-water";
const ZOOM = 14;
/** Metres round the traveller that are built, and from where a landmark is. */
const NEAR = 1100;
const LANDMARK_NEAR = 5000;
/** Metres each way that throw shadows, and how far one goes before they are cast anew. */
const SHADED = 520;
const SHADE_STEP = 90;
/** The most tiles kept; the farthest goes first. */
const MOST_TILES = 6;
/** Metres round the traveller where vehicles move. */
const TRAFFIC = 420;
/** Milliseconds a picture may take before the town sheds its trimmings. */
const SLOW = 65;

type Sky = ReturnType<typeof skyAt>;
interface Tile {
  houses: Mesh;
  /** Trees, lamps, poles and what is parked. */
  things: Group;
  /** Dropped first on a slow device. */
  trimmings: Group;
  water: Mesh | null;
  movers: Mover[];
  lights: ReturnType<ReturnType<typeof makeLife>["lights"]>;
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
  const { material, night, eye, sun: sunlight, top, low: horizon } = townMaterial();
  /** A small screen gets half as much in its streets. */
  const small = window.innerWidth < 700;
  const life = makeLife(material, eye);
  scene.add(...life.fleet);
  const pond = new Scene();
  const ripples = waterMaterial();
  // The sky from above, and what the ground gives back from below.
  const all = new HemisphereLight("#ffffff", "#8a8072", 1.9);
  const lamp = new DirectionalLight("#ffffff", 2);
  scene.add(all, lamp, lamp.target);
  // The shadows are cast once and kept until the sun, the town or the traveller has moved.
  lamp.castShadow = true;
  // A phone gets softer ones, a quarter of the work.
  const fine = small ? 1024 : 2048;
  lamp.shadow.mapSize.set(fine, fine);
  // Faces are drawn from both sides, so only the depth can keep a wall from shading itself.
  lamp.shadow.bias = -0.0004;
  Object.assign(lamp.shadow.camera, { left: -SHADED, right: SHADED, top: SHADED, bottom: -SHADED });
  Object.assign(lamp.shadow.camera, { near: 100, far: 2600 });
  const shadeAround = new Vector2();
  const shade = new ShadowMaterial({ color: "#1c2740", transparent: true, depthWrite: false });
  // The ground is not one flat colour: stains, dust and the grain of the asphalt.
  shade.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vGround;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvGround = (modelMatrix * vec4(position, 1.0)).xz;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec2 vGround;
        float dot2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float cloudy(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(dot2(i), dot2(i + vec2(1, 0)), f.x), mix(dot2(i + vec2(0, 1)), dot2(i + vec2(1, 1)), f.x), f.y);
        }`,
      )
      .replace(
        "#include <opaque_fragment>",
        `#include <opaque_fragment>
        float near = 1.0 - smoothstep(0.1, 0.8, fwidth(vGround.x) + fwidth(vGround.y));
        float worn = cloudy(vGround * 0.045) * 0.5 + cloudy(vGround * 0.31) * 0.3 + near * 0.35 * cloudy(vGround * 5.0);
        float rim = 1.0 - smoothstep(0.75, 1.0, length(vGround - uMiddle) / ${SHADED}.0);
        gl_FragColor.a = 1.0 - (1.0 - gl_FragColor.a) * (1.0 - 0.2 * worn * rim);`,
      )
      .replace("varying vec2 vGround;", "varying vec2 vGround;\nuniform vec2 uMiddle;");
    shader.uniforms.uMiddle = { value: shadeAround };
  };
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
    shadeAround.set(...middle);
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
  const group = (shaded: boolean, ...parts: [BufferGeometry, Put[]][]) => {
    const all = new Group();
    for (const [geometry, puts] of parts) {
      if (!puts.length) continue;
      const mesh = many(geometry, material, puts);
      mesh.castShadow = shaded;
      mesh.receiveShadow = true;
      all.add(mesh);
    }
    scene.add(all);
    return all;
  };
  const clear = (tile: Tile) => {
    scene.remove(tile.houses, tile.things, tile.trimmings);
    if (tile.water) pond.remove(tile.water);
    tile.houses.geometry.dispose();
    tile.water?.geometry.dispose();
    for (const part of [...tile.things.children, ...tile.trimmings.children]) {
      if (part instanceof InstancedMesh) part.dispose();
      else if (part instanceof LineSegments || part instanceof Mesh) part.geometry.dispose();
    }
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
      const [answer, heights, mapped] = await Promise.all([
        fetch(
          address.replace("{z}", String(ZOOM)).replace("{x}", String(x)).replace("{y}", String(y)),
          { signal: stop.signal },
        ),
        loadHeights(x, y, stop.signal),
        loadSignals(),
      ]);
      if (!answer.ok) throw new Error(`tile-${answer.status}`);
      const data = await answer.arrayBuffer();
      if (gone) return;
      const spot = (u: number, v: number): [number, number] => [
        ((x + u) / n - origin.x) / metre,
        ((y + v) / n - origin.y) / metre,
      ];
      const streets = readStreets(data, spot);
      await rest();
      const houses = await buildHouses(data, spot, taken, heights, { streets, rich: !small });
      if (gone) return houses.dispose();
      const trees = plantTrees(data, spot, taken, streets);
      await rest();
      if (gone) return houses.dispose();
      // Those a little outside also hold up the traffic that is drawn to there.
      const close = (points: Point[]) => points.map(place).filter((p) => streets.inside(p, 60));
      const signals = placeSignals(streets, close(mapped.signals)).filter((post) =>
        streets.inside([post.x, post.z]),
      );
      const crossings = placeCrossings(streets, close(mapped.crossings)).filter((crossing) =>
        streets.inside([crossing.x, crossing.z]),
      );
      const { lamps, poles, wires, parked } = furnish(streets, small ? 0.5 : 1);
      const avenue = streets.avenue().filter(({ x, z }) => !taken([x, z]));
      const grown = [
        ...trees,
        ...avenue.map(({ x, z }) => ({ x, z, turn: x, size: 0.6 + luck(x) * 0.35, palm: false })),
      ];
      const things = group(
        true,
        [kinds[0]!, grown.filter(({ palm }) => !palm)],
        [kinds[1]!, grown.filter(({ palm }) => palm)],
        [life.posts.lamp, lamps],
        [life.posts.pole, poles],
        [life.posts.signal, signals],
      );
      const lights = life.lights(signals);
      const paint = new Mesh(paintRoad(crossings, signals), material);
      paint.receiveShadow = true;
      things.add(paint, ...lights.meshes);
      const trimmings = group(
        true,
        ...(["car", "suv", "tuktuk", "moto"] as const).map((kind): [BufferGeometry, Put[]] => [
          life.shapes[kind],
          parked[kind],
        ]),
      );
      trimmings.add(life.lines(wires));
      if (lamps.length) {
        // The light of a lamp lies on the street before it.
        const pools = lamps.map(({ x, z, turn }) => ({
          x: x + Math.sin(turn) * 2,
          z: z - Math.cos(turn) * 2,
          turn,
        }));
        const shine = many(life.pool, life.shine, pools, 0.1);
        shine.renderOrder = 2;
        trimmings.add(shine);
      }
      trimmings.visible = !plain;
      const surface = waterSurface(data, spot);
      const water = surface && new Mesh(surface, ripples);
      if (water) pond.add(water);
      tiles.set(key, {
        houses: stand(houses),
        things,
        trimmings,
        water,
        movers: life.drive(streets.ways),
        lights,
      });
      gather();
      castShadows();
    } catch {
      // The plain blocks stay when nothing could be built; a gap is not tried again.
    }
  }

  /** Lets the ride go on before the next piece of work. */
  const rest = () => new Promise((resume) => setTimeout(resume));
  let plain = false;
  const gather = () => {
    const movers = [...tiles.values()].flatMap((tile) => tile?.movers ?? []);
    life.near(plain ? [] : movers, middle, TRAFFIC, small ? 0.4 : 1);
  };
  /** Watches how long pictures take, and sheds what can be missed. */
  let [before, pace, counted] = [0, 0, 0];
  const mind = (now: number) => {
    const took = now - before;
    before = now;
    if (plain || took > 400) return;
    pace += (took - pace) * 0.05;
    if (++counted < 120 || pace < SLOW) return;
    plain = true;
    for (const tile of tiles.values()) if (tile) tile.trimmings.visible = false;
    gather();
    castShadows();
  };
  const lookFrom = () => {
    const { lng, lat } = map.getCenter();
    const [x, z] = place([lng, lat]);
    const [pitch, bearing, field] = [
      map.getPitch(),
      map.getBearing(),
      map.getVerticalFieldOfView(),
    ].map((v) => (v * Math.PI) / 180) as [number, number, number];
    const pixel = 1 / (512 * 2 ** map.getZoom() * metre);
    const far = (map.getContainer().clientHeight / 2 / Math.tan(field / 2)) * pixel;
    const back = Math.sin(pitch) * far;
    eye.value.set(
      x - Math.sin(bearing) * back,
      Math.cos(pitch) * far,
      z + Math.cos(bearing) * back,
    );
    ripples.uniforms.eye!.value.copy(eye.value);
    ripples.uniforms.here!.value.set(x, 0, z);
  };

  /** The film's own time, in milliseconds, in place of the clock. */
  let still: number | null = null;
  const clock = () => still ?? performance.now();

  let loading = false;
  async function around(here: Point) {
    if (gone) return;
    const at = place(here);
    if (Math.hypot(at[0] - middle[0], at[1] - middle[1]) > SHADE_STEP) {
      middle = at;
      gather();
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

  const project = (args: maplibregl.CustomRenderMethodInput) =>
    new Matrix4()
      .fromArray(args.defaultProjectionData.mainMatrix as unknown as number[])
      .multiply(frame);
  // Under the streets, so that bridges stay above it.
  const { layers } = map.getStyle();
  const overWater = layers[layers.findIndex(({ id }) => id === "water") + 1]?.id;
  let painter: WebGLRenderer | null = null;
  if (overWater && map.getLayer("water"))
    map.addLayer(
      {
        id: WATER_LAYER,
        type: "custom",
        onAdd(_, gl) {
          painter = new WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true });
          painter.autoClear = false;
        },
        render(_, args) {
          if (!painter || !scene.visible) return;
          lookFrom();
          ripples.uniforms.time!.value = (clock() / 1000) % 1000;
          camera.projectionMatrix = project(args);
          const { width, height } = map.getCanvas();
          painter.setViewport(0, 0, width, height);
          painter.resetState();
          painter.render(pond, camera);
        },
        onRemove() {
          painter?.dispose();
        },
      },
      overWater,
    );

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
        const now = clock();
        // A film takes the time it needs.
        if (still === null) mind(now);
        lookFrom();
        life.move(now / 1000);
        for (const tile of tiles.values()) tile?.lights.turn(now / 1000);
        camera.projectionMatrix = project(args);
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
    /** Whether something near is still being built. */
    busy: () => loading,
    /** Lets time go by picture by picture; nothing gives it back to the clock. */
    freeze(time: number | null) {
      still = time;
    },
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
      lamp.color = new Color("#fff2dc")
        .lerp(new Color("#ffb066"), low)
        .lerp(new Color("#8fa4e8"), dark);
      all.color = new Color("#dbe8ff")
        .lerp(new Color("#e8c3c0"), low)
        .lerp(new Color("#5c6cb0"), dark);
      all.groundColor = new Color("#8f8576").lerp(new Color("#2b2f4a"), dark);
      // The sun does more than the sky, so that every wall has a bright and a shaded side.
      lamp.intensity = 3.3 - 2.8 * dark;
      all.intensity = 1.5 - 0.7 * dark;
      const air = shadeAt(day);
      top.value.set(air.top);
      horizon.value.set(air.low);
      sunlight.value.copy(towards);
      ripples.uniforms.top!.value.copy(seen(air.top));
      ripples.uniforms.low!.value.copy(seen(air.low));
      ripples.uniforms.sun!.value.copy(towards);
      ripples.uniforms.glint!.value.copy(seen("#fff1d0")).multiplyScalar(1 - 0.75 * dark);
      life.shine.opacity = dark * 0.5;
      shade.opacity = 0.55 - 0.33 * dark;
      night.value = dark;
      castShadows();
    },
    remove() {
      gone = true;
      stop.abort();
      scene.traverse((part) => part instanceof Mesh && part.geometry.dispose());
      for (const tile of tiles.values()) if (tile) clear(tile);
      lamp.shadow.dispose();
      shade.dispose();
      life.remove();
      ripples.dispose();
      kinds.forEach((geometry) => geometry.dispose());
      material.dispose();
      if (!map.style?._loaded) return;
      for (const id of [TOWN_LAYER, WATER_LAYER]) if (map.getLayer(id)) map.removeLayer(id);
      for (const { id, layout } of blocks)
        map.setLayoutProperty(id, "visibility", layout?.visibility ?? "visible");
    },
  };
}
