/** The shapes of the Studio: photos, maps and plain colour all take the same ones. */
import type { Outline } from "./model";

const TURN = Math.PI * 2;

/** Points and curves on a square from -1 to 1. */
const DRAWN: Partial<Record<Outline, string>> = {
  lotus:
    "M0-1C.2-.8.32-.56.36-.34C.48-.5.6-.6.76-.66C.8-.42.76-.18.68.02C.8-.06.9-.1 1-.1C.96.44.56.8 0 .8C-.56.8-.96.44-1-.1C-.9-.1-.8-.06-.68.02C-.76-.18-.8-.42-.76-.66C-.6-.6-.48-.5-.36-.34C-.32-.56-.2-.8 0-1Z",
  temple:
    "M0-1C.03-.8.08-.66.14-.54C.24-.48.24-.36.22-.26L.34-.22C.35-.36.38-.46.44-.56C.5-.46.53-.36.54-.22L.66-.18V.02C.67-.1.7-.2.76-.3C.82-.2.85-.1.86.02L.94.06V.6H1V1H-1V.6H-.94V.06L-.86.02C-.85-.1-.82-.2-.76-.3C-.7-.2-.67-.1-.66.02V-.18L-.54-.22C-.53-.36-.5-.46-.44-.56C-.38-.46-.35-.36-.34-.22L-.22-.26C-.24-.36-.24-.48-.14-.54C-.08-.66-.03-.8 0-1Z",
  heart:
    "M0 .94C-.5.56-1 .2-1-.34C-1-.74-.74-.94-.48-.94C-.24-.94-.08-.8 0-.62C.08-.8.24-.94.48-.94C.74-.94 1-.74 1-.34C1 .2 .5.56 0 .94Z",
};

const corners = (path: Path2D, points: [number, number][]) => {
  points.forEach(([x, y], k) => (k ? path.lineTo(x, y) : path.moveTo(x, y)));
  path.closePath();
};

/** A flower of three broad petals that touch, one of them pointing down. */
function romdoul(): string {
  const at = (degrees: number, far: number) => {
    const angle = (degrees * Math.PI) / 180;
    // Two petals up and one down: its middle is not the flower's.
    const [x, y] = [Math.cos(angle) * far, (Math.sin(angle) * far - 0.18) / 0.95];
    return `${x.toFixed(4)} ${y.toFixed(4)}`;
  };
  const petals = [90, 210, 330].map(
    (tip) =>
      `C${at(tip - 46, 0.98)} ${at(tip - 13, 0.93)} ${at(tip, 1.12)}` +
      `C${at(tip + 13, 0.93)} ${at(tip + 46, 0.98)} ${at(tip + 60, 0.46)}`,
  );
  return `M${at(30, 0.46)}${petals.join("")}Z`;
}

/** The shape's edge, with its middle at 0, 0. */
export function outlinePath(outline: Outline, w: number, h: number): Path2D {
  const path = new Path2D();
  const [x, y] = [w / 2, h / 2];
  const small = Math.min(w, h);
  // Cambodia's national flower.
  const drawn = outline === "romdoul" ? romdoul() : DRAWN[outline];
  if (drawn) path.addPath(new Path2D(drawn), new DOMMatrix([x, 0, 0, y, 0, 0]));
  else if (outline === "round") path.roundRect(-x, -y, w, h, small * 0.09);
  else if (outline === "pill") path.roundRect(-x, -y, w, h, small / 2);
  else if (outline === "circle") path.ellipse(0, 0, x, y, 0, 0, TURN);
  else if (outline === "arch") {
    const rise = Math.min(x, h);
    path.moveTo(-x, y);
    path.lineTo(-x, -y + rise);
    path.ellipse(0, -y + rise, x, rise, 0, Math.PI, TURN);
    path.lineTo(x, y);
    path.closePath();
  } else if (outline === "ribbon") {
    const point = Math.min(h / 2, w / 4);
    corners(path, [
      [-x + point, -y],
      [x - point, -y],
      [x, 0],
      [x - point, y],
      [-x + point, y],
      [-x, 0],
    ]);
  } else if (outline === "diamond" || outline === "hexagon" || outline === "star") {
    const points = { diamond: 4, hexagon: 6, star: 10 }[outline];
    corners(
      path,
      Array.from({ length: points }, (_, k) => {
        const angle = (k / points) * TURN - Math.PI / 2;
        const far = outline === "star" && k % 2 ? 0.45 : 1;
        return [Math.cos(angle) * x * far, Math.sin(angle) * y * far] as [number, number];
      }),
    );
  } else path.rect(-x, -y, w, h);
  return path;
}
