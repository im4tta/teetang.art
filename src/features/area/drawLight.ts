/**
 * The city at dusk, seen from the air: its streets glow, the project is a beam
 * of light, and names stand over their places on thin stems.
 */
import type { Grip, Picture, Project } from "./drawArea";
import {
  fit,
  inLines,
  KHMER,
  roundPhoto,
  SANS,
  SIDE,
  sign,
  sum,
  type Box,
  type Context,
} from "./pen";

export const LIGHT = { y: 700, r: 490, pitch: 58 };
export const LIGHT_FONT = "Unbounded";
const DISPLAY = `"${LIGHT_FONT}", "Moul", "Kantumruy Pro", system-ui, sans-serif`;
const WARM = "#ffd9a0";
const TURN = Math.PI * 2;
/** Names stay under the headline. */
const SKY = 268;

/** A shaft of light 180 wide, soft at its sides and fading as it rises. */
let kept: { high: number; canvas: HTMLCanvasElement } | null = null;
function beam(high: number): HTMLCanvasElement {
  if (kept?.high === high) return kept.canvas;
  const canvas = Object.assign(document.createElement("canvas"), {
    width: 360,
    height: Math.max(1, Math.round(high + 8)),
  });
  const ctx = canvas.getContext("2d")!;
  const across = ctx.createLinearGradient(0, 0, 360, 0);
  for (let k = 0; k <= 40; k++) {
    const off = Math.abs(k / 20 - 1);
    const strength = 0.42 * Math.exp(-((off * 3.2) ** 2)) * (1 - off);
    across.addColorStop(k / 40, `rgba(255,190,140,${strength.toFixed(3)})`);
  }
  ctx.fillStyle = across;
  ctx.fillRect(0, 0, 360, canvas.height);
  const core = ctx.createLinearGradient(170, 0, 190, 0);
  core.addColorStop(0, "rgba(255,244,220,0)");
  core.addColorStop(0.5, "rgba(255,248,232,1)");
  core.addColorStop(1, "rgba(255,244,220,0)");
  ctx.fillStyle = core;
  ctx.fillRect(170, 0, 20, canvas.height);
  ctx.globalCompositeOperation = "destination-in";
  const up = ctx.createLinearGradient(0, canvas.height, 0, 0);
  up.addColorStop(0, "rgba(0,0,0,0)");
  up.addColorStop(0.05, "rgba(0,0,0,1)");
  up.addColorStop(0.6, "rgba(0,0,0,0.75)");
  up.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = up;
  ctx.fillRect(0, 0, 360, canvas.height);
  kept = { high, canvas };
  return canvas;
}

export function drawLight(ctx: Context, picture: Picture, project: Project): Grip[] {
  const grips: Grip[] = [];
  const { lat, lon } = picture.center;
  const [mx, my] = project(lon, lat);
  const north = 1 / 111.32;
  const east = north / Math.cos((lat * Math.PI) / 180);

  // ── Dusk: from violet through ember, melting into the city ──
  const sky = ctx.createLinearGradient(0, 0, 0, SIDE);
  sky.addColorStop(0, "#1b0f3d");
  sky.addColorStop(0.12, "#4d1c63");
  sky.addColorStop(0.24, "#c23d68");
  sky.addColorStop(0.31, "#ff8a55");
  sky.addColorStop(0.36, "rgba(255,150,90,0.62)");
  sky.addColorStop(0.5, "rgba(214,70,100,0.16)");
  sky.addColorStop(0.62, "rgba(20,10,34,0)");
  sky.addColorStop(0.86, "rgba(20,10,34,0.1)");
  sky.addColorStop(1, "rgba(14,7,26,0.9)");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, SIDE, SIDE);

  // ── The headline stands on the horizon and fades into its haze ──
  const title = picture.title || picture.name;
  const heavy = (px: number) => `700 ${px}px ${DISPLAY}`;
  const thin = (px: number) => `300 ${px}px ${DISPLAY}`;
  const titlePx = fit(ctx, title, heavy, KHMER.test(title) ? 110 : 168, SIDE - 96);
  const base = Math.max(150, 62 + titlePx * 0.8);
  const haze = ctx.createLinearGradient(0, base - titlePx * 0.75, 0, base + 6);
  haze.addColorStop(0, "#fff6e6");
  haze.addColorStop(0.55, "#ffe0bd");
  haze.addColorStop(1, "rgba(255,190,140,0.45)");
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.font = heavy(titlePx);
  ctx.fillStyle = haze;
  ctx.fillText(title, 46, base);
  if (picture.script) {
    ctx.font = thin(fit(ctx, picture.script, thin, 34, SIDE - 110));
    ctx.fillStyle = "#fff6e6";
    ctx.fillText(picture.script, 50, base + (KHMER.test(title) ? 72 : 50));
  }

  // ── Rings lying on the ground ──
  const around = (km: number, degree: number) => {
    const angle = (degree / 180) * Math.PI;
    return project(lon + Math.sin(angle) * km * east, lat + Math.cos(angle) * km * north);
  };
  for (const km of picture.rings) {
    ctx.beginPath();
    for (let degree = 0; degree <= 360; degree += 4) ctx.lineTo(...around(km, degree));
    ctx.lineWidth = 5;
    ctx.strokeStyle = "rgba(255,120,150,0.16)";
    ctx.stroke();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = "rgba(255,226,196,0.75)";
    ctx.stroke();
  }

  // ── The project: a beam up to the sky, or its building in that beam ──
  const building = picture.me?.photo ? picture.photos.get(picture.me.photo) : undefined;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const pool = ctx.createRadialGradient(0, 0, 0, 0, 0, 170);
  pool.addColorStop(0, "rgba(255,226,170,0.95)");
  pool.addColorStop(0.25, "rgba(255,150,80,0.45)");
  pool.addColorStop(1, "rgba(255,90,80,0)");
  ctx.save();
  ctx.translate(mx, my);
  ctx.scale(1, 0.52);
  ctx.fillStyle = pool;
  ctx.fillRect(-170, -170, 340, 340);
  ctx.restore();
  ctx.drawImage(beam(my), mx - 90, 0, 180, my + 8);
  ctx.restore();
  let tall = { w: 44, h: my };
  if (building) {
    const scale = Math.min(330 / building.height, 240 / building.width);
    tall = { w: building.width * scale, h: building.height * scale };
    ctx.drawImage(building, mx - tall.w / 2, my - tall.h, tall.w, tall.h);
  }
  const namePx = fit(ctx, picture.name, heavy, 38, 330);
  ctx.font = heavy(namePx);
  const nameW = ctx.measureText(picture.name).width;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = "rgba(20,8,30,0.95)";
  ctx.shadowBlur = 18;
  ctx.fillStyle = "#ffffff";
  ctx.fillText(picture.name, mx, my + 42);
  ctx.fillText(picture.name, mx, my + 42);
  ctx.shadowBlur = 0;

  // ── Places: the nearest to the eye find their room first ──
  const taken: Box[] = [
    { x: mx - nameW / 2 - 8, y: my + 14, w: nameW + 16, h: 54 },
    { x: mx - 80, y: my - 60, w: 160, h: 74 },
    { x: mx - tall.w / 2, y: my - tall.h, w: tall.w, h: tall.h },
    { x: 0, y: SIDE - 74, w: SIDE, h: 74 },
  ];
  const nameFont = `700 21px ${SANS}`;
  const farFont = `600 16px ${SANS}`;
  const waiting = picture.places
    .map((place) => {
      const [gx, gy] = project(place.lon, place.lat);
      return {
        place,
        x: gx + (place.edit?.dx ?? 0) * SIDE,
        y: gy + (place.edit?.dy ?? 0) * SIDE,
        photo: place.edit?.photo ? picture.photos.get(place.edit.photo) : undefined,
      };
    })
    .sort((a, b) => b.y - a.y)
    .map((tag) => {
      ctx.font = nameFont;
      const lines = inLines(ctx, tag.place.name, 190);
      const lead = tag.photo ? 62 : 38;
      const w = lead + Math.max(...lines.map((line) => ctx.measureText(line).width));
      const h = Math.max(tag.photo ? 56 : 0, lines.length * 25 + (tag.place.far ? 22 : 2));
      const options = [false, true].flatMap((left) => {
        const out = [];
        for (let up = 26; tag.y - up - h > SKY || up === 26; up += 8) {
          const box = { x: left ? tag.x - w : tag.x, y: tag.y - up - h, w, h };
          const past = Math.max(0, 6 - box.x) + Math.max(0, box.x + w - SIDE + 6);
          out.push({
            left,
            box,
            room: { x: box.x - 4, y: box.y - 3, w: w + 8, h: h + 6 },
            stem: { x: tag.x - 5, y: box.y, w: 10, h: tag.y - box.y },
            base: past * 3000 + up,
          });
        }
        return out;
      });
      return { ...tag, lead, lines, options, best: options[0]! };
    });
  // Each in turn takes its best place, given where the others now stand.
  for (let round = 0; round < 6; round++) {
    for (const tag of waiting) {
      const others = waiting.filter((other) => other !== tag).map(({ best }) => best);
      const boxes = [...taken, ...others.map(({ box }) => box)];
      const stems = others.map(({ stem }) => stem);
      let least = Infinity;
      for (const option of tag.options) {
        const cost =
          option.base +
          sum(option.room, boxes) * 6 +
          sum(option.room, stems) * 4 +
          sum(option.stem, boxes) * 4;
        if (cost < least) [least, tag.best] = [cost, option];
      }
    }
  }
  taken.push(...waiting.map(({ best }) => best.box));
  const tags = waiting
    .map(({ best, ...tag }) => ({ ...tag, box: best.box, left: best.left }))
    // Drawn from far to near.
    .reverse();
  for (const { x, y, box } of tags) {
    const stem = ctx.createLinearGradient(0, box.y, 0, y);
    stem.addColorStop(0, "#fff3dc");
    stem.addColorStop(1, "rgba(255,190,120,0.6)");
    ctx.strokeStyle = stem;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, box.y);
    ctx.stroke();
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, 0.55);
    for (const [r, ink] of [
      [18, "rgba(255,150,80,0.35)"],
      [7, "#fff3dc"],
    ] as const) {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TURN);
      ctx.fillStyle = ink;
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.textBaseline = "middle";
  for (const { place, x, y, box, left, lead, lines, photo } of tags) {
    const side = left ? -1 : 1;
    // A dark breath behind the words, without an edge.
    ctx.save();
    ctx.shadowColor = "rgba(28,8,40,0.95)";
    ctx.shadowBlur = 16;
    ctx.textAlign = left ? "right" : "left";
    for (let pass = 0; pass < 3; pass++) {
      if (!photo) sign(ctx, place.kind, x + side * 21, box.y + 15, 22, "#ffc27a");
      ctx.font = nameFont;
      ctx.fillStyle = "#ffffff";
      lines.forEach((line, row) => ctx.fillText(line, x + side * lead, box.y + 14 + row * 25));
      ctx.font = farFont;
      ctx.fillStyle = WARM;
      ctx.fillText(place.far, x + side * lead, box.y + 13 + lines.length * 25);
    }
    ctx.restore();
    if (photo) roundPhoto(ctx, photo, x + side * 32, box.y + 28, 25);
    grips.push({ id: place.id, ...box, h: y - box.y });
  }

  // ── How far the rings are, where nothing else is ──
  ctx.font = `600 17px ${SANS}`;
  ctx.textAlign = "center";
  for (const km of picture.rings) {
    const text = picture.ringText(km);
    const w = ctx.measureText(text).width + 14;
    const boxAt = ([x, y]: [number, number]) => ({ x: x - w / 2, y: y - 13, w, h: 26 });
    const spot = [150, 165, 180, 195, 210, 130, 230, 110, 250]
      .map((degree) => around(km, degree))
      .find((at) => sum(boxAt(at), taken) < 1 && at[0] > 40 && at[0] < SIDE - 40);
    if (!spot) continue;
    const box = boxAt(spot);
    taken.push(box);
    ctx.fillStyle = "#2a1236";
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.w, box.h, 13);
    ctx.fill();
    ctx.fillStyle = WARM;
    ctx.fillText(text, spot[0], spot[1] + 1);
  }

  // ── Names of rivers, written on the ground itself where no other name is ──
  for (const line of picture.lines) {
    if (line.kind !== "water") continue;
    const free = line.spots.find((spot) => {
      const [x, y] = project(spot.lon, spot.lat);
      return (
        x > 130 &&
        x < SIDE - 130 &&
        y > 460 &&
        y < 960 &&
        sum({ x: x - 95, y: y - 60, w: 190, h: 120 }, taken) < 1
      );
    });
    if (!free) continue;
    const [x, y] = project(free.lon, free.lat);
    const [ex, ey] = project(free.lon + east * 0.1, free.lat);
    const [sx, sy] = project(free.lon, free.lat - north * 0.1);
    const unit = Math.hypot(ex - x, ey - y);
    taken.push({ x: x - 95, y: y - 60, w: 190, h: 120 });
    ctx.save();
    ctx.transform((ex - x) / unit, (ey - y) / unit, (sx - x) / unit, (sy - y) / unit, x, y);
    ctx.rotate(free.angle);
    ctx.font = thin(30);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(226,214,255,0.85)";
    ctx.fillText(line.name, 0, 0);
    ctx.restore();
  }

  ctx.textBaseline = "alphabetic";
  if (picture.banner) {
    ctx.textAlign = "left";
    ctx.font = thin(fit(ctx, picture.banner, thin, 30, SIDE - 100));
    ctx.fillStyle = "#fff6e6";
    ctx.fillText(picture.banner, 46, SIDE - 42);
  }
  ctx.textAlign = "right";
  ctx.font = `400 13px ${SANS}`;
  ctx.fillStyle = "rgba(255,246,230,0.7)";
  ctx.fillText(picture.credit, SIDE - 14, SIDE - 12);
  return grips;
}
