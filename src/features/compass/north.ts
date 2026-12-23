/** Which way north is in a picture of the world, and the mark that says so. */

interface Seen {
  matrixWorld: { elements: ArrayLike<number> };
  updateMatrixWorld(): void;
}

/** Seen from a lower angle than this, the ground is too flat to read a direction from. */
const LEAST_TILT = 0.35;

/**
 * The direction of north on the screen, in degrees clockwise from straight up,
 * for a map lying flat with north at -z. Foreshortening counts: from a low
 * angle, a line to the north-east leans further to the side than from above.
 */
export function northOf(camera: Seen): number {
  camera.updateMatrixWorld();
  const m = camera.matrixWorld.elements;
  const lift = Math.max(LEAST_TILT, Math.abs(m[9]));
  return degrees(Math.atan2(-m[2], m[0] * lift));
}

/** The same for a map on a poster, which turns and tilts by its own numbers. */
export function northOfMap(map: { getBearing(): number; getPitch(): number }): number {
  const turn = (-map.getBearing() * Math.PI) / 180;
  const lift = Math.max(LEAST_TILT, Math.cos((map.getPitch() * Math.PI) / 180));
  return degrees(Math.atan2(Math.sin(turn), Math.cos(turn) * lift));
}

// Adding zero turns -0 into 0.
const degrees = (radians: number) => Math.round((radians * 1800) / Math.PI) / 10 + 0;

type Point = [number, number];
export interface NorthMark {
  north: Point[];
  south: Point[];
  letter: Point;
}

/** The needle and its letter in a circle of radius 1; the letter stays upright. */
export function northMark(angle: number): NorthMark {
  const a = (angle * Math.PI) / 180;
  const at = (ahead: number, aside: number): Point => [
    Math.sin(a) * ahead + Math.cos(a) * aside,
    -Math.cos(a) * ahead + Math.sin(a) * aside,
  ];
  return {
    north: [at(0.42, 0), at(-0.12, 0.23), at(-0.12, -0.23)],
    south: [at(-0.66, 0), at(-0.12, 0.23), at(-0.12, -0.23)],
    letter: at(0.68, 0),
  };
}

export const NORTH_COLORS = {
  north: "#d3202f",
  south: "#8d8a83",
  ink: "#2b2b2a",
  paper: "#ffffff",
};
export const LETTER_SIZE = 0.54;
const LETTER = '"Inter", system-ui, sans-serif';

/** Draws the mark into a picture, centred on x and y. */
export function drawNorth(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  angle: number,
) {
  const mark = northMark(angle);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(radius, radius);
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, Math.PI * 2);
  ctx.fillStyle = NORTH_COLORS.paper;
  ctx.fill();
  ctx.lineWidth = 0.04;
  ctx.strokeStyle = "rgb(0 0 0 / 22%)";
  ctx.stroke();
  for (const part of ["north", "south"] as const) {
    ctx.beginPath();
    for (const point of mark[part]) ctx.lineTo(...point);
    ctx.closePath();
    ctx.fillStyle = NORTH_COLORS[part];
    ctx.fill();
  }
  ctx.restore();
  // At its real size: browsers round very small fonts.
  ctx.save();
  ctx.fillStyle = NORTH_COLORS.ink;
  ctx.font = `800 ${radius * LETTER_SIZE}px ${LETTER}`;
  ctx.letterSpacing = "0px";
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(
    "N",
    x + mark.letter[0] * radius,
    y + (mark.letter[1] + LETTER_SIZE * 0.36) * radius,
  );
  ctx.restore();
}

/** Where the mark goes on a poster, clear of a QR code or logo and inside the poster's shape. */
export function northSpot(
  width: number,
  height: number,
  shape: string,
  /** Centres of what is already there, as fractions of the poster. */
  taken: Point[] = [],
): { x: number; y: number; radius: number } {
  const least = Math.min(width, height);
  const radius = least * 0.045;
  const edge = least * 0.035 + radius;
  if (shape === "rectangle" || shape === "rounded") {
    const spots: Point[] = [
      [edge, edge],
      [width - edge, edge],
      [edge, height * 0.3],
    ];
    const free = spots.find(([x, y]) =>
      taken.every(([u, v]) => Math.hypot(x - u * width, y - v * height) > least * 0.2),
    );
    const [x, y] = free ?? spots[2];
    return { x, y, radius };
  }
  const down: Record<string, number> = { diamond: 0.2, star: 0.25, triangle: 0.3, heart: 0.3 };
  const y =
    shape === "circle"
      ? height / 2 - least / 2 + edge
      : Math.max(edge, height * (down[shape] ?? 0));
  return { x: width / 2, y, radius };
}

const STORAGE = "teetangart.north";

/** Whether saved 3D pictures carry the mark; one choice for every map. */
export function readNorthInPictures(): boolean {
  try {
    return window.localStorage.getItem(STORAGE) !== "hidden";
  } catch {
    return true;
  }
}

export function writeNorthInPictures(on: boolean) {
  try {
    window.localStorage.setItem(STORAGE, on ? "shown" : "hidden");
  } catch {
    // Not remembered; the switch still works for this visit.
  }
}

/** Where the poster's QR code and logo sit, as fractions of the poster. */
export function takenSpots(form: {
  showQrCode: boolean;
  qrX: string;
  qrY: string;
  logoUrl: string;
  logoX: string;
  logoY: string;
}): Point[] {
  const spots: Point[] = [];
  if (form.showQrCode) spots.push([Number(form.qrX) / 100, Number(form.qrY) / 100]);
  if (form.logoUrl) spots.push([Number(form.logoX) / 100, Number(form.logoY) / 100]);
  return spots;
}

/** The same spots as fractions of the left (0) or right (1) half of a poster of two maps. */
export const halfSpots = (taken: Point[], half: number): Point[] =>
  taken.map(([u, v]) => [u * 2 - half, v]);
