/**
 * The relief map on a studio table: the painted surface, cut-earth sides, a
 * soft shadow and a slow, steady camera. Draws only when something changes.
 */
import {
  AmbientLight,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  ColorManagement,
  DirectionalLight,
  Group,
  HemisphereLight,
  LinearSRGBColorSpace,
  Mesh,
  MeshStandardMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  LineBasicMaterial,
  LineSegments,
  Scene,
  ShadowMaterial,
  Sprite,
  SpriteMaterial,
  Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { LabelSolid } from "../plate/extras";
import type { Pin } from "./figures";
import { labelSoup } from "./nameplateParts";
import { openEdges, type ReliefMesh } from "./reliefModel";
import { northOf } from "../compass/north";
import { stopGlide } from "../compass/stopGlide";

// Plain sRGB throughout, as in the plate's scenes.
ColorManagement.enabled = false;

const FOV = 24;
const SUN_FAR = 2.3;
const SUN_LIGHT = 2.6;
const PLATE_LIGHT = 0.8;
const VIEW = new Vector3(-0.22, 1, 0.92).normalize();

type ReliefView = "angle" | "top" | "front";
const VIEWS: Record<ReliefView, Vector3> = {
  angle: VIEW,
  // Not quite straight down, so north stays at the top.
  top: new Vector3(0, 1, 0.001).normalize(),
  front: new Vector3(0, 0.32, 1).normalize(),
};

interface ReliefStyle {
  /** One colour for the sides, or null for cut earth. */
  side: string | null;
  bright: number;
  contrast: number;
  saturation: number;
  /** Degrees: the light's bearing from north, and its height above the ground. */
  sunFrom: number;
  sunHigh: number;
  light: number;
  shadow: number;
}

/** Height of a two-line label, in plate units and in pixels, and how many mountains to name. */
const LABEL_HIGH = 0.047;
const LABEL_PIXELS = 116;
const MOST_PEAKS = 10;
const MOST_TOWNS = 12;
/** How far height and depth move a point up the screen in the standard view. */
const VIEW_RISE = Math.hypot(VIEW.x, VIEW.z);
const VIEW_DEPTH = VIEW.y;

const PIN_MARKS = { peak: "▲ ", site: "◆ ", town: "● ", value: "" };

function drawPin(pin: Pin): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  const face = '"Inter", "Kantumruy Pro", "Noto Sans Khmer", sans-serif';
  const [big, small] = [`700 40px ${face}`, `600 34px ${face}`];
  const title = PIN_MARKS[pin.kind] + pin.title;
  ctx.font = big;
  let wide = ctx.measureText(title).width;
  ctx.font = small;
  wide = Math.max(wide, ctx.measureText(pin.detail).width);
  canvas.width = Math.ceil(wide + 40);
  canvas.height = pin.detail ? 116 : 72;
  ctx.fillStyle = "rgb(255 255 255 / 90%)";
  ctx.beginPath();
  ctx.roundRect(0, 0, canvas.width, canvas.height, 18);
  ctx.fill();
  ctx.textAlign = "center";
  ctx.fillStyle = "#1c1b19";
  ctx.font = big;
  ctx.fillText(title, canvas.width / 2, 50);
  ctx.font = small;
  ctx.fillStyle = "#55514a";
  ctx.fillText(pin.detail, canvas.width / 2, 98);
  return canvas;
}

export class ReliefScene {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FOV, 1, 0.05, 40);
  private readonly controls: OrbitControls;
  private readonly model = new Group();
  private readonly surface = new Mesh(
    new BufferGeometry(),
    new MeshStandardMaterial({ roughness: 0.92, metalness: 0 }),
  );
  private readonly sides = new Mesh(
    new BufferGeometry(),
    new MeshStandardMaterial({ roughness: 1, metalness: 0 }),
  );
  private readonly plate = new Mesh(
    new BufferGeometry(),
    new MeshStandardMaterial({ roughness: 0.8, metalness: 0 }),
  );
  /** The nameplate's top, where the letters have a colour of their own. */
  private readonly plateTop = new Mesh(
    new BufferGeometry(),
    new MeshStandardMaterial({ roughness: 0.8, metalness: 0 }),
  );
  private readonly pins = new Group();
  private readonly stems = new LineSegments(
    new BufferGeometry(),
    new LineBasicMaterial({ color: 0x2b2a27 }),
  );
  private points: Float32Array = new Float32Array(0);
  private pinList: Pin[] = [];
  private pinTops: Vector3[] = [];
  private pinRound = 0;
  private readonly sunAt = new Vector3(1.0, 1.9, -0.8);
  private readonly tone = { uTone: { value: new Vector3(1, 1, 1) } };
  private readonly ground: Mesh<PlaneGeometry, ShadowMaterial>;
  private readonly sun = new DirectionalLight(0xfff3e2, SUN_LIGHT);
  private readonly sideUniforms = {
    uDepth: { value: 0.05 },
    uPlain: { value: 0 },
    uPlainColor: { value: new Color("#6f5138") },
  };
  /** Points the view must hold: the model's outline, top and bottom. */
  private hull: Vector3[] = [];
  private readonly resizeObserver: ResizeObserver;
  private frame = 0;
  private activeUntil = 0;
  private touched = false;
  private disposed = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.outputColorSpace = LinearSRGBColorSpace;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;

    this.sides.material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.sideUniforms);
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vAt;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = position;");
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
          varying vec3 vAt;
          uniform float uDepth;
          uniform float uPlain;
          uniform vec3 uPlainColor;
          float hash3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
          float noise3(vec3 p) {
            vec3 i = floor(p), f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x),
                  mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
              mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x),
                  mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z);
          }`,
        )
        .replace(
          "vec4 diffuseColor = vec4( diffuse, opacity );",
          `// Soil over layers of rock, cracked and stained.
          float below = -vAt.y / uDepth;
          float wave = noise3(vec3(vAt.xz * 9.0, 0.0)) * 0.22;
          float layer = noise3(vec3((below + wave) * 7.0, 3.0, 1.0));
          float fine = noise3(vec3(vAt.x * 160.0, vAt.y * 320.0, vAt.z * 160.0));
          float crack = noise3(vec3(vAt.x * 70.0, vAt.y * 14.0, vAt.z * 70.0));
          vec3 earth = mix(vec3(0.36, 0.26, 0.19), vec3(0.66, 0.54, 0.42), layer);
          earth = mix(vec3(0.25, 0.18, 0.12), earth, smoothstep(0.02, 0.22, below + wave * 0.4));
          earth *= 0.72 + 0.32 * fine + 0.26 * smoothstep(0.2, 0.75, crack);
          vec4 diffuseColor = vec4(mix(earth, uPlainColor, uPlain), opacity);`,
        );
    };

    // Brightness, contrast and saturation of the painted map.
    this.surface.material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.tone);
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform vec3 uTone;")
        .replace(
          "#include <map_fragment>",
          `#include <map_fragment>
          vec3 toned = (diffuseColor.rgb - 0.5) * uTone.y + 0.5;
          toned = mix(vec3(dot(toned, vec3(0.299, 0.587, 0.114))), toned, uTone.z);
          diffuseColor.rgb = clamp(toned * uTone.x, 0.0, 1.0);`,
        );
    };

    this.ground = new Mesh(new PlaneGeometry(6, 6), new ShadowMaterial({ opacity: 0.2 }));
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.receiveShadow = true;
    for (const mesh of [this.surface, this.sides, this.plate, this.plateTop]) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.model.add(mesh);
    }
    this.plate.visible = this.plateTop.visible = false;
    this.stems.visible = false;
    this.stems.frustumCulled = false;
    this.scene.add(this.model, this.ground, this.stems, this.pins);
    this.scene.add(new HemisphereLight(0xffffff, 0xb8b0a2, 1.5), new AmbientLight(0xffffff, 0.35));
    this.sun.position.copy(this.sunAt);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.radius = 9;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.004;
    Object.assign(this.sun.shadow.camera, {
      left: -0.95,
      right: 0.95,
      top: 0.95,
      bottom: -0.95,
      near: 0.2,
      far: 5,
    });
    this.scene.add(this.sun);

    this.controls = new OrbitControls(this.camera, canvas);
    Object.assign(this.controls, {
      enableDamping: true,
      dampingFactor: 0.1,
      maxPolarAngle: Math.PI * 0.47,
      minDistance: 0.4,
      maxDistance: 12,
    });
    this.controls.addEventListener("start", () => {
      this.touched = true;
      this.wake(Infinity);
    });
    this.controls.addEventListener("end", () => this.wake(900));
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas);
    this.resize();
  }

  private onTurn: ((angle: number) => void) | null = null;

  /** Tells `report` where north is after every drawing. */
  setOnTurn(report: ((angle: number) => void) | null) {
    this.onTurn = report;
    if (report) this.wake(0);
  }

  private wake(ms: number) {
    if (this.disposed) return;
    const until = ms === Infinity ? Infinity : performance.now() + ms;
    this.activeUntil = this.activeUntil === Infinity ? until : Math.max(this.activeUntil, until);
    if (!this.frame) this.frame = requestAnimationFrame(this.tick);
  }

  private tick = () => {
    this.frame = 0;
    if (this.disposed) return;
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.onTurn?.(northOf(this.camera));
    if (!this.frame && performance.now() < this.activeUntil) {
      this.frame = requestAnimationFrame(this.tick);
    }
  };

  private resize() {
    const { clientWidth, clientHeight } = this.canvas;
    if (!clientWidth || !clientHeight) return;
    this.renderer.setSize(clientWidth, clientHeight, false);
    this.camera.aspect = clientWidth / clientHeight;
    this.camera.updateProjectionMatrix();
    if (this.touched) this.wake(0);
    else this.resetView();
  }

  setModel(mesh: ReliefMesh, label: LabelSolid | null) {
    const { points, triangles, baseDepth, extent } = mesh;
    this.points = points;
    const uvs = new Float32Array((points.length / 3) * 2);
    for (let k = 0; k < uvs.length / 2; k++) {
      uvs[k * 2] = points[k * 3] + 0.5;
      uvs[k * 2 + 1] = 0.5 - points[k * 3 + 2];
    }
    const surface = new BufferGeometry();
    surface.setAttribute("position", new BufferAttribute(points, 3));
    surface.setAttribute("uv", new BufferAttribute(uvs, 2));
    surface.setIndex(new BufferAttribute(triangles, 1));
    surface.computeVertexNormals();
    this.replace(this.surface, surface);

    const edges = openEdges(triangles, points.length / 3);
    const walls = new Float32Array(edges.length * 18);
    let n = 0;
    const put = (k: number, low: boolean) => {
      walls[n++] = points[k * 3];
      walls[n++] = low ? -baseDepth : points[k * 3 + 1];
      walls[n++] = points[k * 3 + 2];
    };
    for (const [p, q] of edges) {
      put(q, false);
      put(p, false);
      put(p, true);
      put(q, false);
      put(p, true);
      put(q, true);
    }
    const sides = new BufferGeometry();
    sides.setAttribute("position", new BufferAttribute(walls, 3));
    sides.computeVertexNormals();
    this.replace(this.sides, sides);
    this.sideUniforms.uDepth.value = baseDepth;

    this.plate.visible = this.plateTop.visible = label !== null;
    if (label) {
      const top = new BufferGeometry();
      top.setAttribute("position", new BufferAttribute(label.surface, 3));
      top.setAttribute("uv", new BufferAttribute(label.uvs, 2));
      top.setIndex(new BufferAttribute(label.index, 1));
      top.computeVertexNormals();
      this.replace(this.plateTop, top);
      const soup = labelSoup({ ...label, index: new Uint32Array(0) });
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", new BufferAttribute(soup, 3));
      geometry.computeVertexNormals();
      this.replace(this.plate, geometry);
    }

    this.ground.position.y = -baseDepth - 0.001;
    this.hull = [];
    const step = Math.max(1, Math.floor(edges.length / 240));
    for (let k = 0; k < edges.length; k += step) {
      const p = edges[k][0] * 3;
      this.hull.push(new Vector3(points[p], points[p + 1], points[p + 2]));
      this.hull.push(new Vector3(points[p], -baseDepth, points[p + 2]));
      // Where its shadow falls, so the picture does not cut it off.
      const reach = (points[p + 1] + baseDepth) / this.sunAt.y;
      this.hull.push(
        new Vector3(
          points[p] - this.sunAt.x * reach,
          -baseDepth,
          points[p + 2] - this.sunAt.z * reach,
        ),
      );
    }
    this.hull.push(new Vector3((extent.x0 + extent.x1) / 2, extent.top, extent.z0));
    if (label) {
      const { x0, z0, width, depth } = label.rect;
      this.hull.push(new Vector3(x0, -baseDepth, z0 + depth));
      this.hull.push(new Vector3(x0 + width, -baseDepth, z0 + depth));
    }
    this.standPins();
    if (this.touched) this.wake(0);
    else this.resetView();
  }

  /** Labels on stems over the model; they are part of the picture too. */
  async setPins(pins: Pin[]) {
    const round = ++this.pinRound;
    if (pins.length) {
      const words = pins.map((pin) => pin.title + pin.detail).join("");
      await Promise.race([
        Promise.all([
          document.fonts.load('700 40px "Inter"', words),
          document.fonts.load('700 40px "Kantumruy Pro"', words),
        ]).catch(() => undefined),
        new Promise((resolve) => setTimeout(resolve, 3000)),
      ]);
    }
    if (this.disposed || round !== this.pinRound) return;
    this.pinList = pins;
    this.standPins();
    if (this.touched) this.wake(0);
    else this.resetView();
  }

  private clearPins() {
    for (const sprite of this.pins.children as Sprite[]) {
      sprite.material.map?.dispose();
      sprite.material.dispose();
    }
    this.pins.clear();
  }

  /** Stands each label over the ground under it, leaving out those that would cover another. */
  private standPins() {
    this.clearPins();
    this.pinTops = [];
    const { points } = this;
    const lines: number[] = [];
    // Small screens need larger labels to stay readable.
    const scale = Math.min(1.9, Math.max(1, 720 / (this.canvas.clientWidth || 720)));
    const taken: { x: number; v: number; wide: number; high: number }[] = [];
    const count = { peak: 0, town: 0, site: 0, value: 0 };
    for (const pin of points.length ? this.pinList : []) {
      if (pin.kind === "peak" && count.peak >= MOST_PEAKS) continue;
      if (pin.kind === "town" && count.town >= MOST_TOWNS) continue;
      let near = Infinity;
      let ground = 0;
      for (let k = 0; k < points.length; k += 3) {
        const away = (points[k] - pin.x) ** 2 + (points[k + 2] - pin.z) ** 2;
        if (away < near) [near, ground] = [away, points[k + 1]];
      }
      const top = ground + (pin.kind === "value" || pin.kind === "town" ? 0.012 : 0.03);
      const canvas = drawPin(pin);
      const high = LABEL_HIGH * scale * (canvas.height / LABEL_PIXELS);
      const wide = (high * canvas.width) / canvas.height;
      // Up and down the screen in the standard view.
      const spot = { x: pin.x, v: top * VIEW_RISE + high / 2 - pin.z * VIEW_DEPTH, wide, high };
      const covers = (o: typeof spot) =>
        Math.abs(o.x - spot.x) < (o.wide + wide) / 2 &&
        Math.abs(o.v - spot.v) < (o.high + high) / 2;
      if (taken.some(covers)) continue;
      taken.push(spot);
      count[pin.kind]++;
      const sprite = new Sprite(
        new SpriteMaterial({
          map: new CanvasTexture(canvas),
          transparent: true,
          depthTest: false,
        }),
      );
      sprite.scale.set(wide, high, 1);
      sprite.center.set(0.5, 0);
      sprite.position.set(pin.x, top, pin.z);
      sprite.renderOrder = 10;
      this.pins.add(sprite);
      lines.push(pin.x, ground, pin.z, pin.x, top, pin.z);
      this.pinTops.push(
        new Vector3(pin.x - wide / 2, top + high, pin.z),
        new Vector3(pin.x + wide / 2, top + high, pin.z),
      );
    }
    this.stems.geometry.dispose();
    this.stems.geometry = new BufferGeometry();
    this.stems.geometry.setAttribute("position", new BufferAttribute(new Float32Array(lines), 3));
    this.stems.visible = lines.length > 0;
    this.canvas.dataset.pins = String(this.pins.children.length);
  }

  private replace(mesh: Mesh, geometry: BufferGeometry) {
    mesh.geometry.dispose();
    mesh.geometry = geometry;
  }

  /** Paints the nameplate: its own colour, and the letters'. */
  setPlateColours(label: LabelSolid, plate: string, letters: string) {
    const { width, height } = label.texture;
    const canvas = Object.assign(document.createElement("canvas"), { width, height });
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(label.texture, 0, 0);
    ctx.globalCompositeOperation = "source-in";
    ctx.fillStyle = letters;
    ctx.fillRect(0, 0, width, height);
    ctx.globalCompositeOperation = "destination-over";
    ctx.fillStyle = plate;
    ctx.fillRect(0, 0, width, height);
    const { material } = this.plateTop;
    material.map?.dispose();
    const texture = new CanvasTexture(canvas);
    // Its texture coordinates run down the label, like the canvas.
    texture.flipY = false;
    texture.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    if (!material.map) material.needsUpdate = true;
    material.map = texture;
    // The studio lights add up to more than one: held back, a colour looks as it was picked.
    material.color.setScalar(PLATE_LIGHT);
    this.plate.material.color.set(plate).multiplyScalar(PLATE_LIGHT);
    this.wake(0);
  }

  setStyle(style: ReliefStyle) {
    this.tone.uTone.value.set(style.bright, style.contrast, style.saturation);
    this.sideUniforms.uPlain.value = style.side ? 1 : 0;
    if (style.side) this.sideUniforms.uPlainColor.value.set(style.side);
    const from = (style.sunFrom * Math.PI) / 180;
    const high = (style.sunHigh * Math.PI) / 180;
    this.sunAt
      .set(Math.sin(from) * Math.cos(high), Math.sin(high), -Math.cos(from) * Math.cos(high))
      .multiplyScalar(SUN_FAR);
    this.sun.position.copy(this.sunAt);
    this.sun.intensity = SUN_LIGHT * style.light;
    this.ground.material.opacity = style.shadow;
    this.wake(0);
  }

  setSurface(canvas: HTMLCanvasElement) {
    const { material } = this.surface;
    material.map?.dispose();
    const texture = new CanvasTexture(canvas);
    texture.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const first = material.map === null;
    material.map = texture;
    if (first) material.needsUpdate = true;
    this.wake(0);
  }

  /** Moves the camera along its line of sight until the model fills the frame. */
  private frameModel(camera: PerspectiveCamera, direction: Vector3, target: Vector3) {
    const hull = [...this.hull, ...this.pinTops];
    if (!hull.length) return;
    const vertical = Math.tan((camera.fov * Math.PI) / 360);
    const point = new Vector3();
    // Two rounds: centre what is seen, then fit it.
    let distance = 3;
    for (let round = 0; round < 4; round++) {
      camera.position.copy(target).addScaledVector(direction, distance);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      const box = [Infinity, -Infinity, Infinity, -Infinity];
      let grow = -Infinity;
      for (const corner of hull) {
        point.copy(corner).applyMatrix4(camera.matrixWorldInverse);
        const x = point.x / -point.z;
        const y = point.y / -point.z;
        box[0] = Math.min(box[0], x);
        box[1] = Math.max(box[1], x);
        box[2] = Math.min(box[2], y);
        box[3] = Math.max(box[3], y);
        grow = Math.max(
          grow,
          Math.abs(point.x) / (vertical * camera.aspect) + point.z,
          Math.abs(point.y) / vertical + point.z,
        );
      }
      const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
      const up = new Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
      target.addScaledVector(right, ((box[0] + box[1]) / 2) * distance);
      target.addScaledVector(up, ((box[2] + box[3]) / 2) * distance);
      if (round > 0) distance = Math.max(0.4, distance + grow * 1.0) * (round === 3 ? 1.07 : 1);
    }
    camera.position.copy(target).addScaledVector(direction, distance);
    camera.lookAt(target);
  }

  resetView = () => this.setView("angle");

  setView(view: ReliefView) {
    // A resize keeps the standard view fitted, and leaves a chosen one alone.
    this.touched = view !== "angle";
    const target = new Vector3();
    this.frameModel(this.camera, VIEWS[view], target);
    this.controls.target.copy(target);
    this.wake(400);
  }

  /** Turns and tilts by degrees, and zooms, for the keyboard. */
  nudge(turn: number, tilt: number, zoom: number) {
    this.touched = true;
    const offset = this.camera.position.clone().sub(this.controls.target);
    offset.applyAxisAngle(new Vector3(0, 1, 0), (turn * Math.PI) / 180);
    const across = new Vector3().crossVectors(new Vector3(0, 1, 0), offset).normalize();
    const angle = offset.angleTo(new Vector3(0, 1, 0));
    const next = Math.min(1.45, Math.max(0.05, angle + (tilt * Math.PI) / 180));
    offset.applyAxisAngle(across, next - angle).multiplyScalar(zoom);
    this.camera.position.copy(this.controls.target).add(offset);
    this.wake(500);
  }

  /** Turns north to the top, at the same tilt and distance. */
  faceNorth() {
    stopGlide(this.controls);
    const arm = this.camera.position.clone().sub(this.controls.target);
    this.nudge((-Math.atan2(arm.x, arm.z) * 180) / Math.PI, 0, 1);
  }

  /** Where north is in the current view and its pictures, in degrees from straight up. */
  get north(): number {
    return northOf(this.camera);
  }

  /** The model from the current angle, framed for a picture of this size, on transparent. */
  picture(width: number, height: number): HTMLCanvasElement {
    const camera = this.camera.clone();
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    const direction = this.camera.position.clone().sub(this.controls.target).normalize();
    this.frameModel(camera, direction, new Vector3());
    const ratio = this.renderer.getPixelRatio();
    const limit = this.renderer.capabilities.maxTextureSize;
    const scale = Math.min(1, limit / Math.max(width, height));
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(Math.round(width * scale), Math.round(height * scale), false);
    this.renderer.render(this.scene, camera);
    const out = Object.assign(document.createElement("canvas"), { width, height });
    out.getContext("2d")!.drawImage(this.canvas, 0, 0, width, height);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(this.canvas.clientWidth, this.canvas.clientHeight, false);
    this.renderer.render(this.scene, this.camera);
    return out;
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.surface.material.map?.dispose();
    this.plateTop.material.map?.dispose();
    this.clearPins();
    this.stems.geometry.dispose();
    this.stems.material.dispose();
    for (const mesh of [this.surface, this.sides, this.plate, this.plateTop, this.ground]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.sun.shadow.map?.dispose();
    this.renderer.dispose();
  }
}
