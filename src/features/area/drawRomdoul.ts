/**
 * The area as a romdoul, Cambodia's national flower. It has three broad petals
 * round three small ones, so what is nearby comes in three groups, a petal for
 * each. Numbers lead from the lists to the map in its heart.
 */
import type { Grip, Picture, Project, ShownPlace } from "./drawArea";
import type { Kind } from "./mainPlaces";
import { CREDIT, drawCode, fit, inLines, KHMER, roundPhoto, SANS, SIDE, type Context } from "./pen";

/** The heart: where the map shows through. */
export const ROMDOUL = { y: 556, r: 172, pitch: 0 };
export const ROMDOUL_FONT = "Fraunces";
const DISPLAY = `"${ROMDOUL_FONT}", "Moul", "Kantumruy Pro", Georgia, serif`;

export const GROUPS = ["shop", "care", "play"] as const;
export type Group = (typeof GROUPS)[number];
const GROUP_OF: Record<Kind, Group> = {
  mall: "shop",
  market: "shop",
  cafe: "shop",
  health: "care",
  study: "care",
  office: "care",
  embassy: "care",
  sight: "play",
  park: "play",
  fun: "play",
  hotel: "play",
  bridge: "play",
};
export const groupOf = (kind: Kind) => GROUP_OF[kind];

const TURN = Math.PI * 2;
const CX = SIDE / 2;
const CY = ROMDOUL.y;
const INK = "#3a1530";
const IVORY = "#fff6d8";
const PETALS: Record<Group, { angle: number; ink: string }> = {
  shop: { angle: (-150 / 180) * Math.PI, ink: "#a8481c" },
  care: { angle: (-30 / 180) * Math.PI, ink: "#1f6b58" },
  play: { angle: Math.PI / 2, ink: "#7a2458" },
};

/** A thick petal along the x axis, broad below its blunt tip. */
function petal(ctx: Context, from: number, to: number, half: number) {
  const at = (share: number) => from + (to - from) * share;
  ctx.beginPath();
  ctx.moveTo(from, -half * 0.5);
  ctx.bezierCurveTo(at(0.12), -half * 1.02, at(0.44), -half * 1.16, at(0.72), -half * 0.78);
  ctx.bezierCurveTo(at(0.88), -half * 0.56, at(0.95), -half * 0.24, to, 0);
  ctx.bezierCurveTo(at(0.95), half * 0.24, at(0.88), half * 0.56, at(0.72), half * 0.78);
  ctx.bezierCurveTo(at(0.44), half * 1.16, at(0.12), half * 1.02, from, half * 0.5);
  ctx.closePath();
}

function leaf(ctx: Context, x: number, y: number, angle: number, long: number, half: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(long * 0.2, -half * 1.3, long * 0.75, -half * 1.2, long, 0);
  ctx.bezierCurveTo(long * 0.75, half * 1.2, long * 0.2, half * 1.3, 0, 0);
  const gloss = ctx.createLinearGradient(0, -half, 0, half);
  gloss.addColorStop(0, "#3f7d55");
  gloss.addColorStop(0.49, "#27593f");
  gloss.addColorStop(0.51, "#1b4632");
  gloss.addColorStop(1, "#123426");
  ctx.fillStyle = gloss;
  ctx.fill();
  ctx.clip();
  ctx.strokeStyle = "rgba(196,224,160,0.3)";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(long, 0);
  for (let k = 1; k < 9; k++) {
    for (const side of [-1, 1]) {
      ctx.moveTo((long * k) / 10, 0);
      ctx.quadraticCurveTo(
        long * (k / 10 + 0.09),
        side * half * 0.5,
        long * (k / 10 + 0.2),
        side * half,
      );
    }
  }
  ctx.stroke();
  ctx.restore();
}

/** Moves numbers off each other and off the project, but never out of the heart. */
function spread(spots: [number, number][], apart: number, [hx, hy]: [number, number]) {
  const at = spots.map(([x, y]) => ({ x, y }));
  for (let round = 0; round < 60; round++) {
    at.forEach((a, i) => {
      at.slice(i + 1).forEach((b, k) => {
        const gap = Math.hypot(b.x - a.x, b.y - a.y);
        if (gap >= apart) return;
        // Two on one spot part in a direction of their own.
        const angle = gap ? Math.atan2(b.y - a.y, b.x - a.x) : i + k;
        const push = (apart - gap) / 2;
        a.x -= Math.cos(angle) * push;
        a.y -= Math.sin(angle) * push;
        b.x += Math.cos(angle) * push;
        b.y += Math.sin(angle) * push;
      });
    });
    for (const spot of at) {
      const near = Math.hypot(spot.x - hx, spot.y - hy);
      if (near < 41) {
        const angle = near ? Math.atan2(spot.y - hy, spot.x - hx) : 0;
        spot.x = hx + Math.cos(angle) * 41;
        spot.y = hy + Math.sin(angle) * 41;
      }
      const far = Math.hypot(spot.x - CX, spot.y - CY);
      const most = ROMDOUL.r - 17;
      if (far <= most) continue;
      spot.x = CX + ((spot.x - CX) * most) / far;
      spot.y = CY + ((spot.y - CY) * most) / far;
    }
  }
  return at;
}

export function drawRomdoul(ctx: Context, picture: Picture, project: Project): Grip[] {
  const heart = () => ctx.arc(CX, CY, ROMDOUL.r, 0, TURN);
  const display = (weight: number) => (px: number) => `${weight} ${px}px ${DISPLAY}`;

  // ── Dusk, when the flower smells sweetest; its heart is left open ──
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, SIDE, SIDE);
  heart();
  ctx.clip("evenodd");
  const dusk = ctx.createRadialGradient(CX, CY, 120, CX, CY, 800);
  dusk.addColorStop(0, "#7d3a5f");
  dusk.addColorStop(0.5, "#46193f");
  dusk.addColorStop(1, "#210b26");
  ctx.fillStyle = dusk;
  ctx.fillRect(0, 0, SIDE, SIDE);
  // The scent, drifting off in dots.
  for (let wave = 0; wave < 7; wave++) {
    for (let k = 0; k < 150; k++) {
      const angle = (k / 150) * TURN;
      const r = 500 + wave * 34 + Math.sin(angle * 5 + wave * 0.7) * 16;
      ctx.beginPath();
      ctx.arc(CX + Math.cos(angle) * r, CY + Math.sin(angle) * r, 2.3 - wave * 0.22, 0, TURN);
      ctx.fillStyle = `rgba(255,214,128,${0.5 - wave * 0.06})`;
      ctx.fill();
    }
  }
  for (const [degrees, long, half] of [
    [-178, 560, 82],
    [-112, 400, 62],
    [-68, 400, 62],
    [-2, 560, 82],
    [44, 520, 74],
    [68, 500, 66],
    [112, 500, 66],
    [136, 520, 74],
  ] as const) {
    leaf(ctx, CX, CY, (degrees / 180) * Math.PI, long, half);
  }

  // ── The three small petals ──
  for (const degrees of [-90, 30, 150]) {
    ctx.save();
    ctx.translate(CX, CY);
    ctx.rotate((degrees / 180) * Math.PI);
    petal(ctx, 120, 318, 116);
    const tint = ctx.createLinearGradient(150, 0, 318, 0);
    tint.addColorStop(0, "#8c2f4d");
    tint.addColorStop(0.32, "#d99a4e");
    tint.addColorStop(1, "#f3cf6b");
    ctx.shadowColor = "rgba(20,4,24,0.5)";
    ctx.shadowBlur = 18;
    ctx.fillStyle = tint;
    ctx.fill();
    ctx.restore();
  }

  // ── The three broad ones ──
  for (const group of GROUPS) {
    ctx.save();
    ctx.translate(CX, CY);
    ctx.rotate(PETALS[group].angle);
    petal(ctx, 118, 506, 212);
    const cream = ctx.createLinearGradient(140, 0, 506, 0);
    cream.addColorStop(0, "#c9637a");
    cream.addColorStop(0.16, "#f7dfa6");
    cream.addColorStop(0.45, IVORY);
    cream.addColorStop(0.8, "#fdeab0");
    cream.addColorStop(1, "#efc75c");
    ctx.shadowColor = "rgba(20,4,24,0.6)";
    ctx.shadowBlur = 26;
    ctx.fillStyle = cream;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.clip();
    // Thick petals curl at their edge.
    ctx.lineWidth = 16;
    ctx.strokeStyle = "rgba(214,160,52,0.22)";
    ctx.stroke();
    ctx.lineWidth = 5;
    ctx.strokeStyle = "rgba(255,255,255,0.7)";
    ctx.stroke();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = "rgba(190,140,50,0.16)";
    for (let vein = -4; vein <= 4; vein++) {
      ctx.beginPath();
      ctx.moveTo(130, vein * 20);
      ctx.quadraticCurveTo(330, vein * 62, 506, vein * 4);
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();

  // ── What is nearby, a group to a petal ──
  const inGroup = (group: Group) =>
    picture.places
      .filter(({ kind }) => groupOf(kind) === group)
      .sort((a, b) => a.metres - b.metres);
  const numbered: { place: ShownPlace; ink: string }[] = [];
  const WIDE = 264;
  for (const group of GROUPS) {
    const { angle, ink } = PETALS[group];
    const places = inGroup(group);
    const x = CX + Math.cos(angle) * 332 - WIDE / 2;
    const middle = CY + Math.sin(angle) * (group === "play" ? 316 : 394);
    const row = Math.min(43, 196 / Math.max(1, places.length));
    const head = 40;
    const top = middle - (head + row * places.length) / 2;
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    ctx.fillStyle = ink;
    const heading = picture.groupText(group);
    ctx.font = display(700)(
      fit(ctx, heading, display(700), KHMER.test(heading) ? 21 : 29, WIDE - 30),
    );
    ctx.fillText(heading, x + WIDE / 2, top + 14);
    places.forEach((place, k) => {
      const y = top + head + row * (k + 0.5);
      const small = Math.min(1, row / 34);
      numbered.push({ place, ink });
      ctx.beginPath();
      ctx.arc(x + 13, y, 13 * small, 0, TURN);
      ctx.fillStyle = ink;
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.font = `700 ${14 * small}px ${SANS}`;
      ctx.fillText(String(numbered.length), x + 13, y + 1);
      const photo = place.edit?.photo ? picture.photos.get(place.edit.photo) : undefined;
      if (photo) roundPhoto(ctx, photo, x + 47, y, 17 * small);
      ctx.textAlign = "right";
      ctx.fillStyle = ink;
      ctx.font = `600 ${15 * small}px ${SANS}`;
      ctx.fillText(place.far, x + WIDE, y);
      const from = x + (photo ? 70 : 34);
      const room = x + WIDE - ctx.measureText(place.far).width - 8 - from;
      const bold = (px: number) => `700 ${px}px ${SANS}`;
      ctx.font = bold(18 * small);
      const lines = inLines(ctx, place.name, room);
      const most = lines.length > 1 ? Math.min(16.5, row * 0.42) : 18 * small;
      const size = Math.min(...lines.map((line) => fit(ctx, line, bold, most, room)));
      ctx.font = bold(size);
      ctx.textAlign = "left";
      ctx.fillStyle = INK;
      lines.forEach((line, at) =>
        ctx.fillText(line, from, y + (at - (lines.length - 1) / 2) * size * 1.12),
      );
    });
  }

  // ── In the heart: how far, and the numbers ──
  const { lat, lon } = picture.center;
  const [hx, hy] = project(lon, lat);
  const degrees = 1 / (111.32 * Math.cos((lat * Math.PI) / 180));
  ctx.save();
  ctx.beginPath();
  heart();
  ctx.clip();
  for (const km of picture.rings) {
    ctx.beginPath();
    ctx.arc(hx, hy, project(lon + km * degrees, lat)[0] - hx, 0, TURN);
    ctx.lineWidth = 1.3;
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = "rgba(58,21,48,0.45)";
    ctx.stroke();
  }
  ctx.setLineDash([]);
  const building = picture.me?.photo ? picture.photos.get(picture.me.photo) : undefined;
  if (building) {
    const scale = Math.min(96 / building.height, 90 / building.width);
    const [w, h] = [building.width * scale, building.height * scale];
    ctx.drawImage(building, hx - w / 2, hy - h, w, h);
  } else {
    // A small romdoul of its own.
    for (const [turn, long, half, ink] of [
      [0.5, 15, 8, "#d99a4e"],
      [0, 25, 13, "#fff1b8"],
    ] as const) {
      for (let k = 0; k < 3; k++) {
        ctx.save();
        ctx.translate(hx, hy);
        ctx.rotate(((k + turn) * TURN) / 3 + Math.PI / 2);
        petal(ctx, 2, long, half);
        ctx.fillStyle = ink;
        ctx.fill();
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = INK;
        ctx.stroke();
        ctx.restore();
      }
    }
  }
  const truth = numbered.map(({ place }) => project(place.lon, place.lat));
  const seats = spread(truth, 25, [hx, hy]);
  seats.forEach(({ x, y }, k) => {
    const [tx, ty] = truth[k]!;
    if (Math.hypot(tx - x, ty - y) < 5) return;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(x, y);
    ctx.lineWidth = 2;
    ctx.strokeStyle = numbered[k]!.ink;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(tx, ty, 3, 0, TURN);
    ctx.fillStyle = numbered[k]!.ink;
    ctx.fill();
  });
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  seats.forEach(({ x, y }, k) => {
    ctx.beginPath();
    ctx.arc(x, y, 11.5, 0, TURN);
    ctx.fillStyle = numbered[k]!.ink;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.font = `700 13px ${SANS}`;
    ctx.fillText(String(k + 1), x, y + 1);
  });
  ctx.restore();
  ctx.beginPath();
  heart();
  ctx.lineWidth = 7;
  ctx.strokeStyle = "#f3cf6b";
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#8c2f4d";
  ctx.stroke();

  // ── The project's name, on a ribbon at the rim where no list is ──
  const nameSize = fit(ctx, picture.name, display(700), 27, 220);
  ctx.font = display(700)(nameSize);
  const w = ctx.measureText(picture.name).width + 44;
  const ribbon = CY - ROMDOUL.r - 16;
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.roundRect(CX - w / 2, ribbon - 23, w, 46, 23);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#f3cf6b";
  ctx.stroke();
  ctx.fillStyle = IVORY;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(picture.name, CX, ribbon + 1);

  // ── The words ──
  const title = picture.title || picture.name;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = IVORY;
  ctx.font = display(700)(fit(ctx, title, display(700), KHMER.test(title) ? 64 : 104, SIDE - 110));
  ctx.fillText(title, CX, 124);
  const corner = (text: string, x: number, bottom: number, ink: string, align: CanvasTextAlign) => {
    if (!text) return;
    ctx.font = display(600)(34);
    const lines = inLines(ctx, text, 230);
    const size = Math.min(...lines.map((line) => fit(ctx, line, display(600), 34, 250)));
    ctx.font = display(600)(size);
    ctx.textAlign = align;
    ctx.fillStyle = ink;
    lines.forEach((line, k) => ctx.fillText(line, x, bottom - (lines.length - 1 - k) * size * 1.2));
  };
  ctx.save();
  ctx.shadowColor = "rgba(20,4,24,0.9)";
  ctx.shadowBlur = 12;
  corner(picture.script, 44, picture.banner ? 938 : 1032, "#ffd98a", "left");
  corner(picture.banner, 44, 1032, IVORY, "left");
  ctx.restore();
  drawCode(ctx, picture, SIDE - 44 - 158, 838, 158, INK, IVORY);
  ctx.font = `400 13px ${SANS}`;
  ctx.textAlign = "right";
  ctx.fillStyle = "rgba(255,246,216,0.8)";
  ctx.fillText(CREDIT, SIDE - 14, SIDE - 12);
  return [];
}
