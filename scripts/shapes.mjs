/** Reading shapefiles, and packing outlines small enough to ship. */
import fs from "node:fs";
import path from "node:path";

const layer = (source, name, ext) => fs.readFileSync(path.join(source, name, `${name}.${ext}`));

export function readDbf(source, name) {
  const b = layer(source, name, "dbf");
  const count = b.readUInt32LE(4);
  const header = b.readUInt16LE(8);
  const record = b.readUInt16LE(10);
  const fields = [];
  for (let o = 32, at = 1; b[o] !== 13; o += 32) {
    fields.push({ key: b.toString("latin1", o, o + 11).replace(/\0.*$/, ""), at, size: b[o + 16] });
    at += b[o + 16];
  }
  return Array.from({ length: count }, (_, i) => {
    const start = header + i * record;
    return Object.fromEntries(
      fields.map(({ key, at, size }) => [
        key,
        b
          .toString("utf8", start + at, start + at + size)
          .replace(/\0/g, "")
          .trim(),
      ]),
    );
  });
}

/** Rings of every polygon record, in file order. */
export function readShp(source, name) {
  const b = layer(source, name, "shp");
  const shapes = [];
  for (let o = 100; o < b.length; o += 8 + b.readUInt32BE(o + 4) * 2) {
    const r = o + 8;
    const rings = [];
    if (b.readUInt32LE(r) === 5) {
      const parts = b.readUInt32LE(r + 36);
      const points = b.readUInt32LE(r + 40);
      const data = r + 44 + parts * 4;
      for (let p = 0; p < parts; p++) {
        const from = b.readUInt32LE(r + 44 + p * 4);
        const to = p + 1 < parts ? b.readUInt32LE(r + 48 + p * 4) : points;
        const ring = [];
        for (let k = from; k < to; k++) {
          ring.push([b.readDoubleLE(data + k * 16), b.readDoubleLE(data + k * 16 + 8)]);
        }
        rings.push(ring);
      }
    }
    shapes.push(rings);
  }
  return shapes;
}

export const signedArea = (ring) => {
  let sum = 0;
  for (let k = 0; k < ring.length; k++) {
    const [ax, ay] = ring[k];
    const [bx, by] = ring[(k + 1) % ring.length];
    sum += ax * by - bx * ay;
  }
  return sum / 2;
};

export const boxOf = (points) => {
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of points) {
    box[0] = Math.min(box[0], x);
    box[1] = Math.min(box[1], y);
    box[2] = Math.max(box[2], x);
    box[3] = Math.max(box[3], y);
  }
  return box;
};

export function simplify(points, tolerance) {
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  // Rings start and end on one point: split at the farthest so neither half is flat.
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [from, to] = stack.pop();
    const [ax, ay] = points[from];
    const dx = points[to][0] - ax;
    const dy = points[to][1] - ay;
    const length = dx * dx + dy * dy;
    let worst = 0;
    let at = -1;
    for (let k = from + 1; k < to; k++) {
      const px = points[k][0] - ax;
      const py = points[k][1] - ay;
      const t = length ? Math.min(1, Math.max(0, (px * dx + py * dy) / length)) : 0;
      const d = Math.hypot(px - t * dx, py - t * dy);
      if (d > worst) [worst, at] = [d, k];
    }
    if (worst > tolerance) {
      keep[at] = 1;
      stack.push([from, at], [at, to]);
    }
  }
  return points.filter((_, k) => keep[k]);
}

export function encode(points, precision) {
  let text = "";
  let last = [0, 0];
  for (const point of points) {
    const now = point.map((value) => Math.round(value * 10 ** precision));
    for (const axis of [0, 1]) {
      let v = now[axis] - last[axis];
      v = v < 0 ? ~(v << 1) : v << 1;
      for (; v >= 0x20; v >>= 5) text += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
      text += String.fromCharCode(v + 63);
    }
    last = now;
  }
  return text;
}
