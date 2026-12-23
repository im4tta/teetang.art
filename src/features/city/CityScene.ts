/**
 * The layers of a city as discs floating one above the other, up to two cities
 * side by side. Draws only when something changes; words are laid over the
 * picture by whoever asks where things are on the screen.
 */
import {
  AmbientLight,
  Box3,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  ColorManagement,
  DirectionalLight,
  DoubleSide,
  EdgesGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PerspectiveCamera,
  Quaternion,
  Raycaster,
  Scene,
  ShapeUtils,
  Vector2,
  Vector3,
  WebGLRenderer,
  LinearSRGBColorSpace,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { sampleGrid } from "./analysis";
import { groundRange } from "./contourStep";
import type { LayerId } from "./citySettings";
import { COLORS } from "./paint";
import { isInside, ringsOf } from "./shape";
import { GRID, type CityData } from "./types";
import { northOf } from "../compass/north";

ColorManagement.enabled = false;

const FOV = 26;
const VIEWS = {
  angle: new Vector3(-0.35, 0.72, 1).normalize(),
  top: new Vector3(0, 1, 0.001).normalize(),
  front: new Vector3(0, 0.16, 1).normalize(),
};
export type CityView = keyof typeof VIEWS;

/** Cells per side of the ground's mesh. */
const MESH = 128;
/** Thickness of the block of ground at the bottom. */
const BLOCK = 0.045;
/** Height of the whole stack when it is pulled fully apart, by layers shown. */
const APART = 0.27;
const TOGETHER = 0.0012;
/** Ground relief is stretched until it is this share of the circle's width. */
const RELIEF_SHARE = 0.045;
const MOST_STRETCH = 10;

/** Wide areas would show their houses as specks, so heights grow with the width. */
export const autoTall = (data: CityData) =>
  Math.round(Math.min(5, Math.max(1, data.bounds.sizeMeters / 1500)) * 2) / 2;

export const stretchOf = (data: CityData) => {
  const { low, high } = groundRange(data.ground, data.shape);
  const relief = (high - low) / data.bounds.sizeMeters;
  return Math.min(MOST_STRETCH, Math.max(1, RELIEF_SHARE / Math.max(relief, 1e-6)));
};

export interface Room {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface Picture {
  camera: PerspectiveCamera;
  width: number;
  height: number;
}

/** West, north, east and south ends of the outline. */
function boxOf(data: CityData): [number, number, number, number] {
  const box: [number, number, number, number] = [1, 1, 0, 0];
  for (const ring of ringsOf(data.shape)) {
    for (let k = 0; k < ring.length; k++) {
      box[k % 2] = Math.min(box[k % 2], ring[k]);
      box[2 + (k % 2)] = Math.max(box[2 + (k % 2)], ring[k]);
    }
  }
  return box;
}

interface Stack {
  data: CityData;
  group: Group;
  layers: Map<LayerId, { group: Group; paint: Mesh<BufferGeometry, MeshBasicMaterial> }>;
  sheets: MeshBasicMaterial[];
  buildings: Mesh<BufferGeometry, MeshLambertMaterial> | null;
  /** First vertex of each building. */
  firsts: Uint32Array;
  /** Ground under each vertex of the buildings, and its height above it. */
  stand: { attribute: BufferAttribute; base: Float32Array; rise: Float32Array }[];
  crowns: InstancedMesh | null;
  outline: CanvasTexture;
  heightAt(u: number, v: number): number;
}

export class CityScene {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FOV, 1, 0.05, 60);
  private readonly controls: OrbitControls;
  private readonly frameBox = new LineSegments(
    new EdgesGeometry(new BoxGeometry(1, 1, 1)),
    new LineBasicMaterial({ color: 0x9a958a, transparent: true, opacity: 0.45 }),
  );
  private stacks: (Stack | null)[] = [null, null];
  private shown: LayerId[] = [];
  private gap = 1;
  private tall = 0;
  /** Room kept free for words, in pixels. */
  private room: Room = { left: 0, right: 0, top: 0, bottom: 0 };
  private extent = { wide: 1, deep: 1 };
  /** While pictures are being taken nothing else draws. */
  private held = false;
  private frame = 0;
  private disposed = false;
  private readonly watcher: ResizeObserver;
  /** Called after every drawing, to lay words over it. */
  private onDraw: (() => void) | null = null;
  private onTurn: ((angle: number) => void) | null = null;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    });
    this.renderer.outputColorSpace = LinearSRGBColorSpace;
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.setClearColor(0x000000, 0);
    const sun = new DirectionalLight(0xffffff, 2.1);
    sun.position.set(-1, 1.6, 0.9);
    this.scene.add(sun, new AmbientLight(0xffffff, 1.5), this.frameBox);
    this.frameBox.visible = false;
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = false;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.minDistance = 0.6;
    this.controls.maxDistance = 14;
    this.controls.addEventListener("change", () => this.draw());
    this.watcher = new ResizeObserver(() => this.resize());
    this.watcher.observe(canvas);
    this.setView("angle");
  }

  setOnDraw(draw: (() => void) | null) {
    this.onDraw = draw;
  }

  /** Tells `report` where north is after every drawing. */
  setOnTurn(report: ((angle: number) => void) | null) {
    this.onTurn = report;
    if (report) this.draw();
  }

  private resize() {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    if (!width || !height || this.held) return;
    this.renderer.setSize(width, height, false);
    this.fit(this.camera);
    this.draw();
  }

  draw() {
    if (this.frame || this.disposed || this.held) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      if (!this.held) this.drawNow();
    });
  }

  drawNow() {
    this.renderer.render(this.scene, this.camera);
    this.onDraw?.();
    this.onTurn?.(northOf(this.camera));
  }

  // ── Building the stacks ──

  setCity(slot: 0 | 1, data: CityData | null) {
    const old = this.stacks[slot];
    if (old?.data === data) return;
    if (old) {
      this.scene.remove(old.group);
      old.outline.dispose();
      old.group.traverse((thing) => {
        const mesh = thing as Mesh;
        mesh.geometry?.dispose();
        const material = mesh.material as MeshBasicMaterial | undefined;
        material?.map?.dispose();
        material?.dispose();
      });
    }
    this.stacks[slot] = data ? this.build(data) : null;
    this.arrange();
    this.fit(this.camera);
  }

  private build(data: CityData): Stack {
    const size = data.bounds.sizeMeters;
    const { low } = groundRange(data.ground, data.shape);
    const stretch = stretchOf(data);
    const heightAt = (u: number, v: number) =>
      ((sampleGrid(data.ground, GRID, u, v) - low) / size) * stretch;
    const stack: Stack = {
      data,
      group: new Group(),
      layers: new Map(),
      sheets: [],
      buildings: null,
      stand: [],
      crowns: null,
      outline: this.outlineOf(data),
      firsts: new Uint32Array(data.buildings.length + 1),
      heightAt,
    };
    this.scene.add(stack.group);
    return stack;
  }

  /** White inside the outline, clear outside. */
  private outlineOf(data: CityData) {
    const size = 1024;
    const canvas = Object.assign(document.createElement("canvas"), { width: size, height: size });
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    for (const ring of ringsOf(data.shape)) {
      for (let k = 0; k < ring.length; k += 2) ctx.lineTo(ring[k] * size, ring[k + 1] * size);
      ctx.closePath();
    }
    ctx.fill("evenodd");
    return new CanvasTexture(canvas);
  }

  /** A sheet that follows the ground; its picture is clear outside the outline. */
  private sheet(stack: Stack) {
    const points = new Float32Array((MESH + 1) ** 2 * 3);
    const uvs = new Float32Array((MESH + 1) ** 2 * 2);
    const index: number[] = [];
    for (let j = 0; j <= MESH; j++) {
      for (let i = 0; i <= MESH; i++) {
        const k = j * (MESH + 1) + i;
        const [u, v] = [i / MESH, j / MESH];
        points.set([u - 0.5, stack.heightAt(u, v), v - 0.5], k * 3);
        uvs.set([u, 1 - v], k * 2);
        if (i < MESH && j < MESH)
          index.push(k, k + MESH + 1, k + 1, k + 1, k + MESH + 1, k + MESH + 2);
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(points, 3));
    geometry.setAttribute("uv", new BufferAttribute(uvs, 2));
    geometry.setIndex(index);
    return geometry;
  }

  /** The outline as a line on the ground, and as a wall down from it. */
  private edge(stack: Stack, thick: number) {
    const line: number[] = [];
    const wall: number[] = [];
    for (const ring of ringsOf(stack.data.shape)) {
      const path: [number, number, number][] = [];
      for (let k = 0; k < ring.length; k += 2) {
        const n = (k + 2) % ring.length;
        const [du, dv] = [ring[n] - ring[k], ring[n + 1] - ring[k + 1]];
        const pieces = Math.max(1, Math.ceil(Math.hypot(du, dv) * MESH));
        for (let p = 0; p < pieces; p++) {
          const [u, v] = [ring[k] + (du * p) / pieces, ring[k + 1] + (dv * p) / pieces];
          path.push([u - 0.5, stack.heightAt(u, v), v - 0.5]);
        }
      }
      path.forEach((a, k) => {
        const b = path[(k + 1) % path.length];
        line.push(...a, ...b);
        wall.push(...a, ...b, a[0], -thick, a[2], ...b, b[0], -thick, b[2], a[0], -thick, a[2]);
      });
    }
    const geometryOf = (points: number[]) => {
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", new BufferAttribute(new Float32Array(points), 3));
      return geometry;
    };
    const side = geometryOf(wall);
    side.computeVertexNormals();
    return { line: geometryOf(line), side };
  }

  private layer(stack: Stack, id: LayerId) {
    const known = stack.layers.get(id);
    if (known) return known;
    const group = new Group();
    const ground = id === "terrain";
    const top = this.sheet(stack);
    const { line, side } = this.edge(stack, ground ? BLOCK : 0);
    const paint = new Mesh(
      top,
      new MeshBasicMaterial({
        transparent: true,
        depthWrite: ground,
        alphaTest: ground ? 0.5 : 0,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    );
    if (ground) {
      group.add(new Mesh(side, new MeshLambertMaterial({ color: 0xd2cdc2, side: DoubleSide })));
    } else {
      side.dispose();
      // Clear card, only seen once the layers part.
      const card = new MeshBasicMaterial({
        color: 0xffffff,
        map: stack.outline,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      stack.sheets.push(card);
      const mesh = new Mesh(top, card);
      mesh.position.y = -0.0006;
      group.add(mesh);
    }
    group.add(
      new LineSegments(
        line,
        new LineBasicMaterial({ color: 0x7d786d, transparent: true, opacity: 0.7 }),
      ),
    );
    group.add(paint);
    if (id === "buildings") this.addBuildings(stack, group);
    if (id === "green") this.addTrees(stack, group);
    stack.group.add(group);
    const made = { group, paint };
    stack.layers.set(id, made);
    return made;
  }

  private addBuildings(stack: Stack, group: Group) {
    const { data, firsts } = stack;
    const size = data.bounds.sizeMeters;
    // x, ground, z, height above the ground
    const walls: number[] = [];
    const roofs: number[] = [];
    data.buildings.forEach(({ rings, u, v, height }, n) => {
      firsts[n] = walls.length / 4;
      const base = stack.heightAt(u, v) - 0.002;
      const roof = height / size;
      const outlines = rings.map((ring) => {
        const line: Vector2[] = [];
        for (let k = 0; k < ring.length; k += 2)
          line.push(new Vector2(ring[k] - 0.5, ring[k + 1] - 0.5));
        if (line[0].distanceTo(line[line.length - 1]) < 1e-9) line.pop();
        return line;
      });
      if (outlines[0].length < 3) return;
      // Outer rings run one way and holes the other, so walls face out.
      outlines.forEach((line, k) => {
        if (ShapeUtils.isClockWise(line) !== k > 0) line.reverse();
      });
      const [outer, ...holes] = outlines;
      const all = outlines.flat();
      for (const [a, b, c] of ShapeUtils.triangulateShape(outer, holes))
        for (const k of [a, c, b]) walls.push(all[k].x, base, all[k].y, roof);
      for (const line of outlines) {
        line.forEach((p, k) => {
          const q = line[(k + 1) % line.length];
          walls.push(p.x, base, p.y, roof, q.x, base, q.y, 0, p.x, base, p.y, 0);
          walls.push(p.x, base, p.y, roof, q.x, base, q.y, roof, q.x, base, q.y, 0);
          roofs.push(p.x, base, p.y, roof, q.x, base, q.y, roof);
        });
      }
    });
    firsts[data.buildings.length] = walls.length / 4;
    const standing = (from: number[]) => {
      const count = from.length / 4;
      const points = new Float32Array(count * 3);
      const base = new Float32Array(count);
      const rise = new Float32Array(count);
      for (let k = 0; k < count; k++) {
        points[k * 3] = from[k * 4];
        points[k * 3 + 2] = from[k * 4 + 2];
        base[k] = from[k * 4 + 1];
        rise[k] = from[k * 4 + 3];
      }
      const attribute = new BufferAttribute(points, 3);
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", attribute);
      stack.stand.push({ attribute, base, rise });
      return geometry;
    };
    const geometry = standing(walls);
    geometry.setAttribute(
      "color",
      new BufferAttribute(new Float32Array(walls.length * 0.75).fill(0.8), 3),
    );
    stack.buildings = new Mesh(geometry, new MeshLambertMaterial({ vertexColors: true }));
    stack.buildings.add(
      new LineSegments(
        standing(roofs),
        new LineBasicMaterial({ color: 0x1c1b19, transparent: true, opacity: 0.35 }),
      ),
    );
    this.raise(stack);
    geometry.computeVertexNormals();
    group.add(stack.buildings);
  }

  /** Puts roofs and tree tops at their height, times `tall`. */
  private raise(stack: Stack) {
    const tall = this.tall || autoTall(stack.data);
    for (const { attribute, base, rise } of stack.stand) {
      const points = attribute.array as Float32Array;
      for (let k = 0; k < base.length; k++) points[k * 3 + 1] = base[k] + rise[k] * tall;
      attribute.needsUpdate = true;
    }
    stack.buildings?.geometry.computeBoundingSphere();
    const { trees, bounds } = stack.data;
    if (!stack.crowns) return;
    const place = new Matrix4();
    const turn = new Quaternion();
    trees.forEach(([u, v, height], k) => {
      const wide = (Math.max(1.6, height * 0.3) * Math.sqrt(tall)) / bounds.sizeMeters;
      const high = (height * 0.5 * tall) / bounds.sizeMeters;
      place.compose(
        new Vector3(u - 0.5, stack.heightAt(u, v) + high, v - 0.5),
        turn,
        new Vector3(wide, high, wide),
      );
      stack.crowns!.setMatrixAt(k, place);
    });
    stack.crowns.instanceMatrix.needsUpdate = true;
  }

  private addTrees(stack: Stack, group: Group) {
    const { trees } = stack.data;
    if (!trees.length) return;
    stack.crowns = new InstancedMesh(
      new IcosahedronGeometry(1, 0),
      new MeshLambertMaterial({ color: new Color(COLORS.trunk) }),
      trees.length,
    );
    this.raise(stack);
    group.add(stack.crowns);
  }

  // ── What is shown ──

  setLayers(shown: LayerId[]) {
    this.shown = shown;
    this.arrange();
  }

  setGap(gap: number) {
    this.gap = gap;
    this.arrange();
  }

  setTall(tall: number) {
    this.tall = tall;
    for (const stack of this.stacks) if (stack) this.raise(stack);
    this.draw();
  }

  setRoom(room: Room) {
    this.room = room;
    this.fit(this.camera);
    this.draw();
  }

  setPaint(slot: 0 | 1, id: LayerId, picture: HTMLCanvasElement) {
    const stack = this.stacks[slot];
    if (!stack) return;
    const { paint } = this.layer(stack, id);
    const { material } = paint;
    paint.visible = true;
    material.map?.dispose();
    const map = new CanvasTexture(picture);
    map.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    material.map = map;
    material.needsUpdate = true;
    this.draw();
  }

  setBuildingColors(slot: 0 | 1, colors: (readonly number[])[]) {
    const stack = this.stacks[slot];
    if (!stack) return;
    this.layer(stack, "buildings");
    const attribute = stack.buildings!.geometry.getAttribute("color") as BufferAttribute;
    const array = attribute.array as Float32Array;
    colors.forEach((color, n) => {
      for (let k = stack.firsts[n]; k < stack.firsts[n + 1]; k++)
        for (let c = 0; c < 3; c++) array[k * 3 + c] = color[c] / 255;
    });
    attribute.needsUpdate = true;
    this.draw();
  }

  /** Two cities side by side share one scale: the wider one fills its square. */
  private widest() {
    return Math.max(...this.stacks.map((stack) => stack?.data.bounds.sizeMeters ?? 0));
  }

  private floor(n: number) {
    return n * (TOGETHER + (APART - TOGETHER) * this.gap);
  }

  private arrange() {
    this.stack();
    this.fit(this.camera);
    this.draw();
  }

  /** Centres the shapes, one or two side by side, at one common scale. */
  private place() {
    const own = this.stacks.filter((stack) => stack !== null);
    const sizes = own.map((stack) => {
      const scale = stack.data.bounds.sizeMeters / this.widest();
      const [west, north, east, south] = boxOf(stack.data);
      stack.group.scale.setScalar(scale);
      stack.group.position.z = (0.5 - (north + south) / 2) * scale;
      return {
        stack,
        scale,
        middle: (west + east) / 2,
        wide: (east - west) * scale,
        deep: (south - north) * scale,
      };
    });
    const wide =
      sizes.reduce((sum, size) => sum + size.wide, 0) + 0.2 * Math.max(0, own.length - 1);
    this.extent = { wide: wide || 1, deep: Math.max(0.3, ...sizes.map(({ deep }) => deep)) };
    let left = -wide / 2;
    for (const size of sizes) {
      size.stack.group.position.x = left + size.wide / 2 + (0.5 - size.middle) * size.scale;
      left += size.wide + 0.2;
    }
  }

  /** Puts every layer at its height. */
  private stack() {
    this.place();
    let order = 0;
    this.stacks.forEach((stack) => {
      if (!stack) return;
      for (const id of this.shown) this.layer(stack, id);
      for (const [id, { group, paint }] of stack.layers) {
        const n = this.shown.indexOf(id);
        group.visible = n >= 0;
        if (n < 0) continue;
        group.position.y = (this.floor(n) * this.widest()) / stack.data.bounds.sizeMeters;
        // Clear sheets are drawn from the bottom up.
        order = n * 4;
        group.children.forEach((child, k) => (child.renderOrder = order + k));
        paint.visible = paint.material.map !== null;
      }
      for (const sheet of stack.sheets) sheet.opacity = 0.42 * Math.min(1, this.gap * 4);
    });
    const high = this.floor(Math.max(0, this.shown.length - 1)) + 0.14;
    this.frameBox.visible = this.gap > 0.02 && this.stacks.some(Boolean);
    this.frameBox.scale.set(this.extent.wide + 0.12, high + 0.06, this.extent.deep + 0.12);
    this.frameBox.position.y = high / 2 - 0.03;
    this.scene.updateMatrixWorld();
  }

  // ── Camera ──

  /** Moves a camera along its line of sight until the frame fits the picture. */
  private fit(
    camera: PerspectiveCamera,
    direction?: Vector3,
    width = this.canvas.clientWidth || 1,
    height = this.canvas.clientHeight || 1,
    room = this.room,
  ) {
    const wide = Math.max(width * 0.3, width - room.left - room.right);
    const high = Math.max(height * 0.3, height - room.top - room.bottom);
    const aspect = wide / high;
    const box = new Box3().setFromObject(this.frameBox);
    if (box.isEmpty() || !this.stacks.some(Boolean)) {
      box.set(new Vector3(-0.58, 0, -0.58), new Vector3(0.58, 1, 0.58));
    }
    const middle = box.getCenter(new Vector3());
    const way = direction ?? camera.position.clone().sub(this.controls.target).normalize();
    camera.setViewOffset(wide, high, -room.left, -room.top, width, height);
    const tan = Math.tan(((FOV / 2) * Math.PI) / 180);
    camera.position.copy(middle).add(way);
    camera.lookAt(middle);
    camera.updateMatrixWorld();
    const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const up = new Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    let far = 0;
    for (const x of [box.min.x, box.max.x]) {
      for (const y of [box.min.y, box.max.y]) {
        for (const z of [box.min.z, box.max.z]) {
          const p = new Vector3(x, y, z).sub(middle);
          const near = p.dot(way);
          far = Math.max(
            far,
            near + Math.abs(p.dot(up)) / tan,
            near + Math.abs(p.dot(right)) / (tan * aspect),
          );
        }
      }
    }
    camera.position.copy(middle).addScaledVector(way, far * 1.02);
    camera.lookAt(middle);
    if (camera === this.camera) {
      this.controls.target.copy(middle);
      this.controls.update();
    }
  }

  setView(view: CityView) {
    this.fit(this.camera, VIEWS[view]);
    this.draw();
  }

  /** Turns and tilts by degrees, and zooms by a factor. */
  nudge(turn: number, tilt: number, zoom: number) {
    const { target } = this.controls;
    const arm = this.camera.position.clone().sub(target);
    const length = arm.length() * zoom;
    const theta = Math.atan2(arm.x, arm.z) + (turn * Math.PI) / 180;
    const phi = Math.min(
      Math.PI * 0.49,
      Math.max(0.001, Math.acos(arm.y / arm.length()) + (tilt * Math.PI) / 180),
    );
    this.camera.position
      .setFromSphericalCoords(Math.min(14, Math.max(0.6, length)), phi, theta)
      .add(target);
    this.camera.lookAt(target);
    this.controls.update();
    this.draw();
  }

  /** Turns north to the top, at the same tilt and distance. */
  faceNorth() {
    const arm = this.camera.position.clone().sub(this.controls.target);
    this.nudge((-Math.atan2(arm.x, arm.z) * 180) / Math.PI, 0, 1);
  }

  // ── For words and taps ──

  /** Where a spot on a layer is in a picture of the given size, in pixels. */
  project(
    slot: 0 | 1,
    id: LayerId,
    spot: [number, number],
    picture: Picture,
  ): [number, number] | null {
    const stack = this.stacks[slot];
    const layer = stack?.layers.get(id);
    if (!stack || !layer || !this.shown.includes(id)) return null;
    const [u, v] = spot;
    const point = new Vector3(u - 0.5, stack.heightAt(u, v), v - 0.5)
      .applyMatrix4(layer.group.matrixWorld)
      .project(picture.camera);
    return [((point.x + 1) / 2) * picture.width, ((1 - point.y) / 2) * picture.height];
  }

  /** The view on the page, for `project`. */
  view(): Picture {
    return {
      camera: this.camera,
      width: this.canvas.clientWidth,
      height: this.canvas.clientHeight,
    };
  }

  /** What is under a tap: a building, else a place on the streets' disc. */
  pick(
    clientX: number,
    clientY: number,
  ): { slot: 0 | 1; building: number | null; at: [number, number] } | null {
    const box = this.canvas.getBoundingClientRect();
    const ray = new Raycaster();
    ray.setFromCamera(
      new Vector2(
        ((clientX - box.left) / box.width) * 2 - 1,
        1 - ((clientY - box.top) / box.height) * 2,
      ),
      this.camera,
    );
    for (const slot of [0, 1] as const) {
      const stack = this.stacks[slot];
      if (!stack) continue;
      const roof = stack.buildings;
      if (roof && this.shown.includes("buildings")) {
        const [hit] = ray.intersectObject(roof, false);
        if (hit?.face) {
          const at = hit.face.a;
          let low = 0;
          let high = stack.firsts.length - 1;
          while (high - low > 1) {
            const mid = (low + high) >> 1;
            if (stack.firsts[mid] <= at) low = mid;
            else high = mid;
          }
          return {
            slot,
            building: low,
            at: [
              (hit.point.x - stack.group.position.x) / stack.group.scale.x + 0.5,
              (hit.point.z - stack.group.position.z) / stack.group.scale.x + 0.5,
            ],
          };
        }
      }
      const disc = stack.layers.get("streets");
      if (disc && this.shown.includes("streets")) {
        const [hit] = ray.intersectObject(disc.paint, false);
        if (hit?.uv && isInside(stack.data.shape, hit.uv.x, 1 - hit.uv.y))
          return { slot, building: null, at: [hit.uv.x, 1 - hit.uv.y] };
      }
    }
    return null;
  }

  /**
   * Holds the drawing at a fixed size for as long as pictures are taken, each
   * turned by an angle in radians and pulled apart by `gap`.
   */
  film(width: number, height: number, room: Room) {
    const ratio = this.renderer.getPixelRatio();
    const { gap } = this;
    const way = this.camera.position.clone().sub(this.controls.target).normalize();
    this.held = true;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    return {
      shoot: (turn: number, open = gap): Picture & { canvas: HTMLCanvasElement } => {
        // The frame stays put while the layers move inside it.
        this.gap = gap;
        this.stack();
        const camera = this.camera.clone();
        this.fit(
          camera,
          way.clone().applyAxisAngle(new Vector3(0, 1, 0), turn),
          width,
          height,
          room,
        );
        this.gap = open;
        this.stack();
        camera.updateMatrixWorld();
        this.renderer.render(this.scene, camera);
        return { canvas: this.canvas, camera, width, height };
      },
      end: () => {
        this.held = false;
        this.gap = gap;
        this.renderer.setPixelRatio(ratio);
        this.arrange();
        this.resize();
        if (!this.disposed) this.drawNow();
      },
    };
  }

  /** The view at any size, with the camera it was taken with. */
  picture(width: number, height: number, room: Room): Picture & { canvas: HTMLCanvasElement } {
    const film = this.film(width, height, room);
    const shot = film.shoot(0);
    const canvas = Object.assign(document.createElement("canvas"), { width, height });
    canvas.getContext("2d")!.drawImage(shot.canvas, 0, 0);
    film.end();
    return { ...shot, canvas };
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.watcher.disconnect();
    this.controls.dispose();
    this.setCity(0, null);
    this.setCity(1, null);
    this.renderer.dispose();
  }
}
