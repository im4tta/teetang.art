/**
 * Cutting into a finished print model: dowel holes where tiles meet, and a
 * message and QR code engraved in the underside. All sizes are print
 * millimetres with x east, y north, z up and the base on z = 0.
 *
 * Booleans come from three-bvh-csg; every cutter here is a closed solid, as
 * it needs.
 */
import { BufferAttribute, BufferGeometry, CylinderGeometry, Matrix4 } from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { weld } from "../plate/printModel";
import { extrudeMask } from "./extrude";
import { Brush, Evaluator, SUBTRACTION } from "three-bvh-csg";

function brushOf(soup: Float32Array): Brush {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(soup, 3));
  const merged = mergeVertices(geometry, 1e-4);
  merged.computeVertexNormals();
  geometry.dispose();
  const brush = new Brush(merged);
  brush.updateMatrixWorld();
  return brush;
}

/** `solid` with every cutter taken out of it, as a triangle list. */
export function subtract(solid: Float32Array, cutters: Float32Array[]): Float32Array {
  if (!cutters.length) return solid;
  const evaluator = new Evaluator();
  evaluator.attributes = ["position", "normal"];
  evaluator.useGroups = false;
  // Constrained triangulation keeps the cut's edges conforming (no T-junctions),
  // so the result stays watertight. The setting is missing from the types.
  (evaluator as Evaluator & { useCDTClipping: boolean }).useCDTClipping = true;
  let result = brushOf(solid);
  for (const cutter of cutters) {
    const next = evaluator.evaluate(result, brushOf(cutter), SUBTRACTION);
    result.geometry.dispose();
    result = next;
  }
  const flat = result.geometry.index ? result.geometry.toNonIndexed() : result.geometry;
  const out = new Float32Array(flat.getAttribute("position").array as Float32Array);
  result.geometry.dispose();
  flat.dispose();
  return stitched(out);
}

/**
 * Stitches the seams a cut can leave: places where one long edge meets two
 * shorter ones. Nothing is missing there to the eye, but the edges have no
 * partner, which slicers report as a hole. A flat triangle joins them.
 */
function stitched(soup: Float32Array): Float32Array {
  const { vertices, triangles } = weld(soup);
  const count = vertices.length / 3;
  const uses = new Map<number, number>();
  for (let k = 0; k < triangles.length; k += 3) {
    for (let i = 0; i < 3; i++) {
      const a = triangles[k + i];
      const b = triangles[k + ((i + 1) % 3)];
      if (a === b) continue;
      const back = b * count + a;
      const waiting = uses.get(back) ?? 0;
      if (waiting > 1) uses.set(back, waiting - 1);
      else if (waiting === 1) uses.delete(back);
      else uses.set(a * count + b, (uses.get(a * count + b) ?? 0) + 1);
    }
  }
  if (!uses.size) return soup;
  // Every open edge a→b still needs b→a: follow those round into loops.
  const next = new Map<number, number[]>();
  for (const [edge, times] of uses) {
    const a = Math.floor(edge / count);
    const b = edge % count;
    for (let n = 0; n < times; n++) next.set(b, [...(next.get(b) ?? []), a]);
  }
  const added: number[] = [];
  for (const start of next.keys()) {
    while (next.get(start)?.length) {
      const loop = [start];
      for (let at = next.get(start)!.pop(); at !== undefined && at !== start;) {
        loop.push(at);
        at = next.get(at)?.pop();
      }
      for (let n = 1; n + 1 < loop.length; n++) {
        for (const v of [loop[0], loop[n], loop[n + 1]]) {
          added.push(...vertices.subarray(v * 3, v * 3 + 3));
        }
      }
    }
  }
  const out = new Float32Array(soup.length + added.length);
  out.set(soup);
  out.set(added, soup.length);
  return out;
}

/** A closed cylinder as a triangle list, along x or y, centred at `centre`. */
export function cylinder(
  axis: "x" | "y" | "z",
  centre: [number, number, number],
  radius: number,
  length: number,
): Float32Array {
  const geometry = new CylinderGeometry(radius, radius, length, 24, 1, false);
  // CylinderGeometry runs along y.
  if (axis === "x") geometry.applyMatrix4(new Matrix4().makeRotationZ(Math.PI / 2));
  if (axis === "z") geometry.applyMatrix4(new Matrix4().makeRotationX(Math.PI / 2));
  geometry.translate(...centre);
  const flat = geometry.toNonIndexed();
  const out = new Float32Array(flat.getAttribute("position").array as Float32Array);
  geometry.dispose();
  flat.dispose();
  return out;
}

const DEPTH = 0.6;
const CELL = 0.25;

/**
 * Text lines drawn on a canvas and turned into a mask at 0.25 mm per cell,
 * mirrored top to bottom so they read correctly when the plate is turned
 * over (north edge towards you).
 */
function textMask(
  lines: string[],
  widthMm: number,
): { mask: Uint8Array; cols: number; rows: number } {
  const lineMm = Math.min(7, widthMm / 14);
  const cols = Math.round(widthMm / CELL);
  const rows = Math.round((lines.length * lineMm * 1.4) / CELL);
  const canvas = Object.assign(document.createElement("canvas"), { width: cols, height: rows });
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const px = lineMm / CELL;
  lines.forEach((line, k) => {
    ctx.font = `700 ${px}px "Space Grotesk", "Kantumruy Pro", system-ui, sans-serif`;
    let size = px;
    while (ctx.measureText(line).width > cols * 0.96 && size > 4) {
      size *= 0.92;
      ctx.font = `700 ${size}px "Space Grotesk", "Kantumruy Pro", system-ui, sans-serif`;
    }
    ctx.fillText(line, cols / 2, (k + 0.5) * px * 1.4);
  });
  const { data } = ctx.getImageData(0, 0, cols, rows);
  const mask = new Uint8Array(cols * rows);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      mask[(rows - 1 - j) * cols + i] = data[(j * cols + i) * 4 + 3] > 127 ? 1 : 0;
    }
  }
  return { mask, cols, rows };
}

/**
 * Cutters for the underside: a message and a QR code to the plate's link,
 * engraved 0.6 mm deep. The QR code uses about 1 mm per module when it fits.
 */
export async function undersideCutters(options: {
  widthMm: number;
  message: string;
  link: string | null;
}): Promise<Float32Array[]> {
  const { widthMm } = options;
  const cutters: Float32Array[] = [];
  const half = widthMm / 2;
  // Overlap below the base so the cut opens cleanly through the bottom face.
  const z0 = -0.2;
  const z1 = DEPTH;
  let qrTop = -half * 0.1;
  if (options.link) {
    const { default: QRCode } = await import("qrcode");
    const code = QRCode.create(options.link, { errorCorrectionLevel: "M" });
    const modules = code.modules.size;
    const side = Math.min(widthMm * 0.5, modules * 1.0);
    // Mirrored top to bottom, like the text, so it scans the right way round.
    const mask = new Uint8Array(modules * modules);
    for (let j = 0; j < modules; j++) {
      for (let i = 0; i < modules; i++) {
        mask[(modules - 1 - j) * modules + i] = code.modules.get(j, i) ? 1 : 0;
      }
    }
    const rect = { x0: -side / 2, y0: -half * 0.05 - side, width: side, height: side };
    cutters.push(extrudeMask(mask, modules, modules, rect, z0, z1));
    qrTop = rect.y0 + side;
  }
  const lines = options.message
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 3);
  if (lines.length) {
    const width = widthMm * 0.8;
    const { mask, cols, rows } = textMask(lines, width);
    const height = rows * CELL;
    const y0 = options.link ? qrTop + widthMm * 0.06 : -height / 2;
    cutters.push(extrudeMask(mask, cols, rows, { x0: -width / 2, y0, width, height }, z0, z1));
  }
  return cutters;
}
