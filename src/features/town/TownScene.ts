/** Shows a town as a round model on a table, and says what is under a finger. */
import {
  BoxGeometry,
  BufferGeometry,
  DirectionalLight,
  DoubleSide,
  EdgesGeometry,
  Float32BufferAttribute,
  Group,
  HemisphereLight,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MOUSE,
  PCFShadowMap,
  PerspectiveCamera,
  Plane,
  Quaternion,
  Raycaster,
  Scene,
  Spherical,
  TOUCH,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { Kit, townMaterial } from "@/features/shop/kit";
import { layLand } from "./land";
import { modelFor, raise } from "./models";
import { NO_WORK, outward, shown, type Change, type Flat, type Thing, type Work } from "./plan";
import type { Survey } from "./survey";
import { makeTraffic } from "./traffic";

const FIELD = 35;
/** Pixels. */
const LIFT = 34;
const RAD = Math.PI / 180;
/** Milliseconds of building at a time, so that the drawing goes on smoothly meanwhile. */
const SLICE = 10;
/** Houses in one mesh. */
const BATCH = 2500;
const ZERO = new Matrix4().makeScale(0, 0, 0);
const UP = new Vector3(0, 1, 0);

type Home =
  | { mesh: Mesh; from: number; to: number; kept?: Float32Array }
  | { mesh: InstancedMesh; at: number };

export const LIGHTS = ["day", "dusk", "night"] as const;
export type Light = (typeof LIGHTS)[number];

/** The sun or moon, the light of the sky, how far the lamps are on, and the sky from the top down. */
const LIT: Record<
  Light,
  {
    from: [number, number, number];
    sun: [string, number];
    air: [above: string, below: string, much: number];
    night: number;
    sky: [string, string, string];
  }
> = {
  day: {
    from: [-0.55, 0.78, 0.42],
    sun: ["#fff2dc", 3.1],
    air: ["#e6efff", "#a9a48f", 1.7],
    night: 0,
    sky: ["#8fc0f0", "#c4dff7", "#eef6fd"],
  },
  dusk: {
    from: [-0.86, 0.3, 0.42],
    sun: ["#ffab62", 3],
    air: ["#d9bfd6", "#77686a", 1.25],
    night: 0.45,
    sky: ["#43629f", "#e29a86", "#fbd2a0"],
  },
  night: {
    from: [0.5, 0.75, 0.4],
    sun: ["#8fa4e8", 0.8],
    air: ["#6577bd", "#2b2f4a", 1],
    night: 1,
    sky: ["#060b1f", "#101a3b", "#26345f"],
  },
};

/** Seconds: the town as it is, then what is planned rises, and then the flight round it. */
const NOW = 3;
const BUILT = 7.5;
export const SHOWN = 18;

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function matrixOf(thing: Thing) {
  const model = modelFor(thing)!;
  return new Matrix4().compose(
    new Vector3(thing.x, 0, thing.z),
    new Quaternion().setFromAxisAngle(UP, thing.turn * RAD),
    new Vector3(thing.wide / model.wide, thing.high / model.high, thing.deep / model.deep),
  );
}

export class TownScene {
  /** Told whenever the picture has moved, so that labels can follow. */
  onView: () => void = () => {};
  readonly controls: OrbitControls;
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FIELD, 1, 10, 20_000);
  private readonly sun = new DirectionalLight("#fff4e0", 2.6);
  private readonly look = townMaterial(30_000);
  private readonly town = new Group();
  private readonly mark = new LineSegments(
    new EdgesGeometry(new BoxGeometry(1, 1, 1).translate(0, 0.5, 0)),
    new LineBasicMaterial({ color: "#1f5fd0", depthTest: false, transparent: true }),
  );
  private readonly rule = new Mesh(
    new BufferGeometry(),
    new MeshBasicMaterial({
      color: "#1f5fd0",
      depthTest: false,
      transparent: true,
      side: DoubleSide,
    }),
  );
  private readonly homes = new Map<string, Home>();
  private readonly things = new Map<string, Thing>();
  /** Meshes of what was changed or added, and what each was built from. */
  private readonly own = new Map<string, { mesh: Mesh; key: string; shared: boolean }>();
  private readonly owners = new Map<Mesh, { starts: number[]; ids: string[] }>();
  private readonly ray = new Raycaster();
  private readonly watcher: ResizeObserver;
  private work: Work = NO_WORK;
  private land: ReturnType<typeof layLand> | null = null;
  private radius = 1000;
  private frame = 0;
  private gone = false;
  private glide: ((now: number) => boolean) | null = null;
  private rising: ((now: number) => boolean) | null = null;
  private readonly air = new HemisphereLight();
  private sky = LIT.day.sky;
  private wide = 1000;
  private found: Survey | null = null;
  /** The plan that is being shown to people, and the cars in it. */
  private tour: {
    work: Work;
    cars: ReturnType<typeof makeTraffic>;
    whole: [Vector3, number];
    main: [Vector3, number];
  } | null = null;
  private filming = false;
  /** Told when a showing goes from what is there now to what is planned. */
  private onStage: (planned: boolean) => void = () => {};

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    // The shadows are cast once and kept until something is built.
    this.renderer.shadowMap.autoUpdate = false;
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.screenSpacePanning = false;
    this.controls.minDistance = 40;
    this.controls.maxPolarAngle = 86 * RAD;
    this.controls.addEventListener("change", () => this.draw());
    this.controls.addEventListener("start", () => (this.glide = null));
    this.scene.add(this.air, this.sun, this.sun.target);
    this.scene.add(this.town, this.mark, this.rule);
    this.mark.visible = this.rule.visible = false;
    this.mark.renderOrder = this.rule.renderOrder = 50;
    this.watcher = new ResizeObserver(() => this.fit());
    this.watcher.observe(canvas.parentElement!);
    this.fit();
  }

  private fit() {
    const { clientWidth, clientHeight } = this.canvas.parentElement!;
    if (!clientWidth || !clientHeight || this.filming) return;
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    this.renderer.setSize(clientWidth, clientHeight, false);
    this.camera.aspect = clientWidth / clientHeight;
    // A little higher than the middle, clear of the tools below.
    this.camera.setViewOffset(clientWidth, clientHeight, 0, LIFT, clientWidth, clientHeight);
    this.camera.updateProjectionMatrix();
    this.draw();
  }

  /** Draws at the next chance, and goes on by itself only while something glides. */
  draw() {
    if (this.frame || this.gone) return;
    this.frame = requestAnimationFrame((now) => {
      this.frame = 0;
      if (this.glide && !this.glide(now)) this.glide = null;
      if (this.rising && !this.rising(now)) this.rising = null;
      this.render();
      if (this.glide || this.rising) this.draw();
    });
  }

  private render() {
    const far = this.camera.position.distanceTo(this.controls.target);
    this.camera.near = Math.max(1, far / 60);
    this.camera.far = far + this.radius * 5;
    this.camera.updateProjectionMatrix();
    this.look.eye.value.copy(this.camera.position);
    this.renderer.render(this.scene, this.camera);
    this.onView();
  }

  /** Builds the town in small steps; it stays hidden until `rise`. */
  async build(survey: Survey, signal: AbortSignal) {
    this.radius = survey.radius;
    this.found = survey;
    this.town.visible = false;
    this.land = layLand(survey);
    this.scene.add(this.land.ground);
    this.town.add(this.land.spans);
    const wide = survey.radius * 1.06;
    Object.assign(this.sun.shadow.camera, { left: -wide, right: wide, top: wide, bottom: -wide });
    Object.assign(this.sun.shadow.camera, { near: 10, far: wide * 6 });
    const fine = Math.min(window.innerWidth < 700 ? 2048 : 4096, this.renderer.capabilities.maxTextureSize); // prettier-ignore
    this.sun.shadow.mapSize.set(fine, fine);
    this.sun.shadow.bias = -0.0006;
    this.sun.castShadow = true;
    this.wide = wide;
    this.light("day");

    const blocks = survey.things.filter(({ kind }) => kind === "block");
    let since = performance.now();
    for (let first = 0; first < blocks.length; first += BATCH) {
      const kit = new Kit();
      const [starts, ids]: [number[], string[]] = [[], []];
      for (const thing of blocks.slice(first, first + BATCH)) {
        starts.push(kit.corners);
        ids.push(thing.id);
        raise(kit, thing);
        if (performance.now() - since < SLICE) continue;
        await new Promise((resume) => setTimeout(resume));
        signal.throwIfAborted();
        since = performance.now();
      }
      const mesh = this.stand(new Mesh(kit.finish(), this.look.material));
      this.town.add(mesh);
      this.owners.set(mesh, { starts, ids });
      ids.forEach((id, i) =>
        this.homes.set(id, { mesh, from: starts[i]!, to: starts[i + 1] ?? kit.corners }),
      );
    }
    for (const palm of [false, true])
      this.plant(survey.things.filter((each) => each.kind === "tree" && !!each.palm === palm));
    for (const thing of survey.things) if (thing.kind === "mark") this.plant([thing]);
    for (const thing of survey.things) this.things.set(thing.id, thing);
    this.renderer.shadowMap.needsUpdate = true;
  }

  /** Day, dusk or night. */
  light(when: Light) {
    const { from, sun, air, night, sky } = LIT[when];
    const towards = new Vector3(...from).normalize();
    this.sun.position.copy(towards).multiplyScalar(this.wide * 3);
    this.sun.color.set(sun[0]);
    this.sun.intensity = sun[1];
    this.air.color.set(air[0]);
    this.air.groundColor.set(air[1]);
    this.air.intensity = air[2];
    this.look.sun.value.copy(towards);
    this.look.night.value = night;
    this.look.top.value.set(sky[0]);
    this.look.low.value.set(sky[2]);
    this.land?.colour.value.set(sky[1]).lerp(this.look.low.value, 0.6);
    this.land?.sun.value.copy(towards);
    this.sky = sky;
    this.renderer.shadowMap.needsUpdate = true;
    this.draw();
  }

  private stand<T extends Mesh>(mesh: T) {
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }

  private plant(things: Thing[]) {
    if (!things.length) return;
    const mesh = this.stand(
      new InstancedMesh(modelFor(things[0]!)!.geometry, this.look.material, things.length),
    );
    things.forEach((thing, at) => {
      mesh.setMatrixAt(at, matrixOf(thing));
      this.homes.set(thing.id, { mesh, at });
    });
    this.town.add(mesh);
    this.owners.set(mesh, { starts: [], ids: things.map(({ id }) => id) });
  }

  /** The houses grow out of the ground. */
  rise() {
    this.town.visible = true;
    this.renderer.shadowMap.needsUpdate = true;
    if (calm()) return this.draw();
    const began = performance.now();
    this.rising = (now) => {
      const part = Math.min(1, Math.max(0, (now - began) / 1400));
      this.town.scale.y = Math.max(0.001, 1 - (1 - part) ** 3);
      this.renderer.shadowMap.needsUpdate = true;
      return part < 1;
    };
    this.draw();
  }

  /** A thing as it stands now. */
  thing(id: string): Thing | null {
    const change = this.work.changes[id];
    const thing = this.things.get(id) ?? this.work.added.find((each) => each.id === id);
    return thing && !change?.gone ? shown(thing, change) : null;
  }

  private hide(id: string, away: boolean) {
    const home = this.homes.get(id);
    if (!home) return;
    if ("at" in home) {
      home.mesh.setMatrixAt(home.at, away ? ZERO : matrixOf(this.things.get(id)!));
      home.mesh.instanceMatrix.needsUpdate = true;
      home.mesh.computeBoundingSphere();
      return;
    }
    const spots = home.mesh.geometry.getAttribute("position");
    const all = spots.array as Float32Array;
    if (away && !home.kept) {
      home.kept = all.slice(home.from * 3, home.to * 3);
      all.fill(0, home.from * 3, home.to * 3);
    } else if (!away && home.kept) {
      all.set(home.kept, home.from * 3);
      delete home.kept;
    }
    spots.needsUpdate = true;
  }

  /** Brings the town to this state of the work; only what differs is built again. */
  show(work: Work) {
    const before = this.work;
    if (work === before) return;
    this.work = work;
    const wanted = new Map<string, [Thing, Change | undefined]>();
    for (const thing of work.added) wanted.set(thing.id, [thing, work.changes[thing.id]]);
    for (const [id, change] of Object.entries(work.changes)) {
      const thing = this.things.get(id);
      if (thing) wanted.set(id, [thing, change]);
    }
    for (const [id, old] of this.own)
      if (!wanted.has(id) || wanted.get(id)![1]?.gone) this.drop(id, old);
    for (const id of Object.keys(before.changes)) if (!work.changes[id]) this.hide(id, false);
    for (const [id, [thing, change]] of wanted) {
      if (work.changes[id] && !before.changes[id]) this.hide(id, true);
      if (change?.gone) continue;
      const key = JSON.stringify(change ?? {});
      const old = this.own.get(id);
      if (old?.key === key) continue;
      if (old) this.drop(id, old);
      const now = shown(thing, change);
      const model = modelFor(now);
      let mesh: Mesh;
      if (model) {
        mesh = new Mesh(model.geometry, this.look.material);
        mesh.applyMatrix4(matrixOf(now));
      } else {
        const kit = new Kit();
        raise(kit, now, thing);
        mesh = new Mesh(kit.finish(), this.look.material);
      }
      this.town.add(this.stand(mesh));
      this.own.set(id, { mesh, key, shared: Boolean(model) });
      this.owners.set(mesh, { starts: [], ids: [id] });
    }
    this.renderer.shadowMap.needsUpdate = true;
    this.draw();
  }

  private drop(id: string, { mesh, shared }: { mesh: Mesh; shared: boolean }) {
    this.town.remove(mesh);
    this.own.delete(id);
    this.owners.delete(mesh);
    if (!shared) mesh.geometry.dispose();
  }

  /** Gets a showing of the plan ready. */
  begin(work: Work, onStage: (planned: boolean) => void) {
    this.onStage = onStage;
    if (this.tour || !this.found) return;
    this.glide = null;
    const { added, changes } = work;
    const planned = added.map((thing) => shown(thing, changes[thing.id]));
    // What was added is what it is about, and the largest of it the most.
    const spots = planned.flatMap((thing) =>
      [-0.5, 0.5].map((end) => outward(thing, [thing.wide * end, 0])),
    );
    let whole: [Vector3, number] = [new Vector3(), this.radius];
    let main: [Vector3, number] = [new Vector3(), this.radius * 0.6];
    if (spots.length) {
      const [xs, zs] = [spots.map(([x]) => x), spots.map(([, z]) => z)];
      const [a, b] = [new Vector3(Math.min(...xs), 0, Math.min(...zs)), new Vector3(Math.max(...xs), 0, Math.max(...zs))]; // prettier-ignore
      const big = planned.reduce((best, each) => (each.wide > best.wide ? each : best));
      whole = [a.clone().add(b).multiplyScalar(0.5), Math.max(160, a.distanceTo(b) * 0.55)];
      main = [new Vector3(big.x, big.high, big.z), Math.max(90, big.wide * 0.42)];
    }
    const cars = makeTraffic(this.found, planned, this.look.material);
    this.town.add(cars.mesh);
    this.tour = { work, cars, whole, main };
  }

  /** The showing at a moment, in seconds from its start; the same each time. */
  pose(time: number) {
    if (!this.tour) return;
    const { work, cars, whole, main } = this.tour;
    const some = work !== NO_WORK && work.added.length + Object.keys(work.changes).length > 0;
    const planned = !some || time >= NOW;
    this.show(planned ? work : NO_WORK);
    this.onStage(planned);
    if (some && planned) {
      let i = 0;
      for (const { id } of work.added) {
        const mesh = this.own.get(id)?.mesh;
        if (!mesh) continue;
        mesh.userData.high ??= mesh.scale.y;
        const part = Math.min(1, Math.max(0, (time - NOW - Math.min(i++ * 0.45, 2.2)) / 2.2));
        mesh.scale.y = Math.max(0.001, 1 - (1 - part) ** 3) * (mesh.userData.high as number);
      }
      if (time < BUILT + 0.1) this.renderer.shadowMap.needsUpdate = true;
    }
    cars.at(time, time > BUILT - 1);

    const soft = (from: number, to: number) => {
      const part = Math.min(1, Math.max(0, (time - from) / (to - from)));
      return part * part * (3 - 2 * part);
    };
    const near = soft(NOW, BUILT + 3);
    // An upright picture is narrower, so it is taken from further away.
    const back = 1.55 * Math.max(1, 0.95 / this.camera.aspect);
    const target = whole[0].clone().lerp(main[0], near);
    const far = (whole[1] * 1.35 * (1 - near) + main[1] * near) * back;
    const low = (54 + 24 * soft(BUILT, SHOWN)) * RAD;
    this.controls.target.copy(target);
    this.controls.maxDistance = Math.max(this.controls.maxDistance, far * 1.1);
    this.camera.position
      .setFromSpherical(new Spherical(far, low, -0.75 + time * 0.115))
      .add(target);
    this.camera.lookAt(target);
  }

  /** Shows the plan by itself, until `end`. */
  play(work: Work, onStage: (planned: boolean) => void) {
    this.begin(work, onStage);
    let [time, last] = [0, 0];
    this.glide = (now) => {
      // A slow device takes longer over it, and misses nothing.
      if (last) time += Math.min(0.1, Math.max(0, now - last) / 1000);
      last = now;
      this.pose(time);
      return Boolean(this.tour);
    };
    this.draw();
  }

  end() {
    if (!this.tour) return;
    this.onStage = () => {};
    const { work, cars } = this.tour;
    this.glide = null;
    this.pose(SHOWN);
    this.show(work);
    this.town.remove(cars.mesh);
    cars.dispose();
    this.tour = null;
    this.renderer.shadowMap.needsUpdate = true;
    this.frameAll(false);
  }

  /** Draws for a film of this many pixels, until what comes back is called. */
  roll(width: number, height: number) {
    this.filming = true;
    this.glide = null;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.clearViewOffset();
    return () => {
      this.filming = false;
      this.fit();
    };
  }

  /** One picture of the film, on its sky. */
  shoot(context: CanvasRenderingContext2D, time: number) {
    this.pose(time);
    this.render();
    if (this.renderer.getContext().isContextLost()) throw new Error("graphics lost");
    this.backdrop(context);
    context.drawImage(this.canvas, 0, 0);
  }

  private backdrop(context: CanvasRenderingContext2D) {
    const { width, height } = context.canvas;
    const sky = context.createLinearGradient(0, 0, 0, height);
    this.sky.forEach((colour, i) => sky.addColorStop(i / 2, colour));
    context.fillStyle = sky;
    context.fillRect(0, 0, width, height);
  }

  /** Frames a thing in blue. */
  select(id: string | null) {
    const thing = id ? this.thing(id) : null;
    this.mark.visible = Boolean(thing);
    if (thing) {
      this.mark.position.set(thing.x, 0, thing.z);
      this.mark.rotation.y = thing.turn * RAD;
      this.mark.scale.set(thing.wide + 1.5, thing.high + 0.8, thing.deep + 1.5);
    }
    this.draw();
  }

  /** Draws a line on the ground, or a cross while there is only one end. */
  measure(points: Flat[]) {
    this.rule.visible = points.length > 0;
    const spots: number[] = [];
    const arm = this.radius / 70;
    const stroke = (from: Flat, to: Flat) => {
      const long = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
      const [nx, nz] = [to[1] - from[1], from[0] - to[0]].map((v) => (v / long) * (arm / 7));
      const corner = ([x, z]: Flat, side: number) => [x + nx! * side, 1, z + nz! * side];
      const [a, b, c, d] = [corner(from, 1), corner(to, 1), corner(to, -1), corner(from, -1)];
      spots.push(...a!, ...b!, ...c!, ...a!, ...c!, ...d!);
    };
    for (const [x, z] of points) {
      stroke([x - arm, z], [x + arm, z]);
      stroke([x, z - arm], [x, z + arm]);
    }
    if (points.length === 2) stroke(points[0]!, points[1]!);
    this.rule.geometry.dispose();
    this.rule.geometry = new BufferGeometry();
    this.rule.geometry.setAttribute("position", new Float32BufferAttribute(spots, 3));
    this.draw();
  }

  private aim(x: number, y: number) {
    const { left, top, width, height } = this.canvas.getBoundingClientRect();
    this.camera.updateMatrixWorld();
    this.ray.setFromCamera(
      new Vector2(((x - left) / width) * 2 - 1, 1 - ((y - top) / height) * 2),
      this.camera,
    );
  }

  /** The thing at a point of the window. */
  hit(x: number, y: number): string | null {
    this.aim(x, y);
    const [first] = this.ray.intersectObjects([...this.owners.keys()], false);
    const owner = first && this.owners.get(first.object as Mesh);
    if (!owner) return null;
    if (first.instanceId !== undefined) return owner.ids[first.instanceId] ?? null;
    if (!owner.starts.length) return owner.ids[0]!;
    // The last one that begins before this corner.
    const corner = first.face!.a;
    let [low, high] = [0, owner.starts.length - 1];
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (owner.starts[middle]! <= corner) low = middle;
      else high = middle - 1;
    }
    return owner.ids[low]!;
  }

  /** The spot of the ground there; `inside` asks for one on the round slab. */
  ground(x: number, y: number, inside = true): Flat | null {
    this.aim(x, y);
    const at = this.ray.ray.intersectPlane(new Plane(UP, 0), new Vector3());
    return at && (!inside || Math.hypot(at.x, at.z) < this.radius) ? [at.x, at.z] : null;
  }

  /** Where a spot is seen, in pixels of the stage. */
  screen([x, y, z]: [number, number, number]) {
    const { clientWidth, clientHeight } = this.canvas;
    this.camera.updateMatrixWorld();
    const at = new Vector3(x, y, z).project(this.camera);
    return { x: ((at.x + 1) / 2) * clientWidth, y: ((1 - at.y) / 2) * clientHeight };
  }

  /** Metres of height that a pixel up the screen stands for, at a thing. */
  climb({ x, z, high }: Thing) {
    const far = this.camera.position.distanceTo(new Vector3(x, high, z));
    const flat = Math.max(0.35, Math.sin(this.controls.getPolarAngle()));
    return (2 * far * Math.tan((FIELD / 2) * RAD)) / this.canvas.clientHeight / flat;
  }

  /** What one finger, or the left button, does when it is dragged. */
  drags(pans: boolean) {
    this.controls.mouseButtons = {
      LEFT: pans ? MOUSE.PAN : MOUSE.ROTATE,
      MIDDLE: MOUSE.DOLLY,
      RIGHT: pans ? MOUSE.ROTATE : MOUSE.PAN,
    };
    this.controls.touches = {
      ONE: pans ? TOUCH.PAN : TOUCH.ROTATE,
      TWO: pans ? TOUCH.DOLLY_ROTATE : TOUCH.DOLLY_PAN,
    };
  }

  /** The whole town: from the side, or from straight above with north up. */
  frameAll(above: boolean, at = false) {
    const wide = (this.radius * 1.05) / Math.tan((FIELD / 2) * RAD);
    // From the side it looks half as high as it is wide, and the towers need some sky.
    const far = Math.max(wide / this.camera.aspect, above ? wide * 1.15 : wide * 0.66);
    const back = above ? far : far + this.radius * 0.45;
    this.controls.maxDistance = back * 2;
    this.fly(new Spherical(back, above ? 0.0001 : 62 * RAD, above ? 0 : -0.35), new Vector3(), at);
  }

  /** Zooms, turns and tilts by a step. */
  step({ zoom = 1, turn = 0, tilt = 0, north = false }) {
    const now = new Spherical().setFromVector3(
      this.camera.position.clone().sub(this.controls.target),
    );
    const { minDistance, maxDistance, maxPolarAngle } = this.controls;
    now.radius = Math.min(maxDistance, Math.max(minDistance, now.radius / zoom));
    now.theta = north ? 0 : now.theta + turn * RAD;
    now.phi = Math.min(maxPolarAngle, Math.max(0.0001, now.phi + tilt * RAD));
    this.fly(now, this.controls.target.clone());
  }

  /** Degrees clockwise from north that the view looks. */
  get bearing() {
    return -this.controls.getAzimuthalAngle() / RAD;
  }

  private fly(to: Spherical, target: Vector3, at = false) {
    const place = (where: Spherical, middle: Vector3) => {
      this.controls.target.copy(middle);
      this.camera.position.setFromSpherical(where).add(middle);
      this.controls.update();
    };
    if (at || calm()) {
      this.glide = null;
      place(to, target);
      return this.draw();
    }
    const from = new Spherical().setFromVector3(
      this.camera.position.clone().sub(this.controls.target),
    );
    const middle = this.controls.target.clone();
    // The short way round.
    const turn = Math.atan2(Math.sin(to.theta - from.theta), Math.cos(to.theta - from.theta));
    const began = performance.now();
    this.glide = (now) => {
      const part = Math.min(1, Math.max(0, (now - began) / 420));
      const soft = part * part * (3 - 2 * part);
      const mix = (a: number, b: number) => a + (b - a) * soft;
      place(
        new Spherical(mix(from.radius, to.radius), mix(from.phi, to.phi), from.theta + turn * soft),
        middle.clone().lerp(target, soft),
      );
      return part < 1;
    };
    this.draw();
  }

  /** The view as a picture of its own, on the sky. */
  picture(title: string, credit: string) {
    const marked = this.mark.visible;
    this.mark.visible = false;
    const { clientWidth, clientHeight } = this.canvas;
    const ratio = Math.min(4, 2400 / Math.max(clientWidth, clientHeight));
    const before = this.renderer.getPixelRatio();
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(clientWidth, clientHeight, false);
    this.render();
    const picture = document.createElement("canvas");
    [picture.width, picture.height] = [this.canvas.width, this.canvas.height];
    const context = picture.getContext("2d")!;
    this.backdrop(context);
    context.drawImage(this.canvas, 0, 0);
    this.renderer.setPixelRatio(before);
    this.mark.visible = marked;
    this.fit();
    const size = Math.max(picture.width, picture.height) / 40;
    context.fillStyle = this.look.night.value > 0.3 ? "#ffffff" : "#17324f";
    context.font = `700 ${size}px Inter, "Kantumruy Pro", "Noto Sans Khmer", sans-serif`;
    context.fillText(title, size, size * 1.8, picture.width - size * 2);
    context.font = `${size * 0.4}px Inter, sans-serif`;
    context.fillText(credit, size, picture.height - size * 0.7, picture.width - size * 2);
    return new Promise<Blob>((done, failed) =>
      picture.toBlob((blob) => (blob ? done(blob) : failed(new Error("no picture"))), "image/png"),
    );
  }

  dispose() {
    this.gone = true;
    cancelAnimationFrame(this.frame);
    this.watcher.disconnect();
    this.controls.dispose();
    this.tour?.cars.dispose();
    this.land?.dispose();
    for (const [id, old] of this.own) this.drop(id, old);
    for (const mesh of this.owners.keys())
      if (mesh instanceof InstancedMesh) mesh.dispose();
      else mesh.geometry.dispose();
    for (const line of [this.mark, this.rule]) {
      line.geometry.dispose();
      line.material.dispose();
    }
    this.sun.shadow.dispose();
    this.look.material.dispose();
    this.renderer.dispose();
  }
}
