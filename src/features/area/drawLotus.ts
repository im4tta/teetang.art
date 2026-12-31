/**
 * The area as a lotus on a pond: the map is its heart, and each petal is a
 * place, opening towards where that place lies.
 */
import type { Grip, Picture, Project, ShownPlace } from "./drawArea";
import { fit, KHMER, roundPhoto, SANS, SIDE, sign, type Context } from "./pen";

/** The heart: where the map shows through. */
export const LOTUS = { y: 606, r: 190, pitch: 0 };
export const LOTUS_FONT = "Yeseva One";
const DISPLAY = `"${LOTUS_FONT}", "Moul", "Kantumruy Pro", Georgia, serif`;

const INK = "#4a1233";
const POND = "#0c3a36";
const CREAM = "#fff1df";
const GOLD = "#f6b93b";
const CX = SIDE / 2;
const CY = LOTUS.y;
/** Where petals start and end, from the middle. */
const FROM = 212;
const TO = 456;
const TURN = Math.PI * 2;

/** One petal along the x axis: full in the middle, drawn out to a fine tip. */
function petal(ctx: Context, from: number, to: number, half: number) {
  const at = (share: number) => from + (to - from) * share;
  ctx.beginPath();
  ctx.moveTo(from, -half * 0.4);
  ctx.bezierCurveTo(at(0.22), -half * 1.02, at(0.55), -half * 1.22, at(0.82), -half * 0.5);
  ctx.quadraticCurveTo(at(0.92), -half * 0.2, to, 0);
  ctx.quadraticCurveTo(at(0.92), half * 0.2, at(0.82), half * 0.5);
  ctx.bezierCurveTo(at(0.55), half * 1.22, at(0.22), half * 1.02, from, half * 0.4);
  ctx.closePath();
}

/** Breaks a name over as many as three lines, as large as they fit. */
function setName(ctx: Context, name: string, wide: number, high: number) {
  const words = name.split(" ");
  let best = { px: 0, lines: [name], worth: -Infinity };
  ctx.font = `700 20px ${SANS}`;
  // Every way to break it in one, two or three: large first, then few and even lines.
  for (let a = 1; a <= words.length; a++) {
    for (let b = a; b <= words.length; b++) {
      const lines = [words.slice(0, a), words.slice(a, b), words.slice(b)]
        .filter((line) => line.length)
        .map((line) => line.join(" "));
      const longest = Math.max(...lines.map((line) => ctx.measureText(line).width));
      const px = Math.min(22, (20 * wide) / longest, high / (lines.length * 1.16));
      const worth = px - lines.length * 0.8 - longest / 100;
      if (worth > best.worth) best = { px, lines, worth };
    }
  }
  return best;
}

/**
 * Petals go round evenly, and there may be more of them than places. Each place
 * takes one, in the order of the compass, so that all together turn as little
 * as can be from where they really lie.
 */
function arrange(places: ShownPlace[], spots: Map<string, [number, number]>) {
  const count = Math.max(13, places.length);
  const step = TURN / count;
  const list = places
    .map((place) => {
      const [x, y] = spots.get(place.id)!;
      return { place, angle: Math.atan2(y - CY, x - CX) };
    })
    .sort((a, b) => a.angle - b.angle);
  const start = -Math.PI / 2;
  let best = { cost: Infinity, slots: [] as number[] };
  const first = list.length ? Math.round((list[0]!.angle - start) / step) : 0;
  const reach = Math.ceil(count / 2);
  for (let from = first - reach; list.length && from <= first + reach; from++) {
    // cost[j]: the least so far with the latest place on petal `from + j`.
    let cost = Array.from({ length: count }, (_, j) => (j ? Infinity : 0));
    const cameFrom: number[][] = [];
    list.forEach(({ angle }, k) => {
      const off = (j: number) => (start + (from + j) * step - angle) ** 2;
      if (!k) {
        cost[0] = off(0);
        return;
      }
      const next = Array<number>(count).fill(Infinity);
      const back = Array<number>(count).fill(0);
      let least = 0;
      for (let j = 1; j < count; j++) {
        if (cost[j - 1]! < cost[least]!) least = j - 1;
        next[j] = cost[least]! + off(j);
        back[j] = least;
      }
      cameFrom.push(back);
      cost = next;
    });
    let j = cost.indexOf(Math.min(...cost));
    if (cost[j]! >= best.cost) continue;
    const slots = [j];
    for (const back of [...cameFrom].reverse()) slots.unshift((j = back[j]!));
    best = { cost: cost[slots[slots.length - 1]!]!, slots: slots.map((slot) => slot + from) };
  }
  const held = new Map(
    best.slots.map((slot, k) => [((slot % count) + count) % count, list[k]!.place]),
  );
  return {
    step,
    all: Array.from({ length: count }, (_, k) => ({
      angle: start + k * step,
      place: held.get(k),
    })),
  };
}

export function drawLotus(ctx: Context, picture: Picture, project: Project): Grip[] {
  const heart = () => ctx.arc(CX, CY, LOTUS.r, 0, TURN);

  // ── The pond, with the heart left open ──
  ctx.beginPath();
  ctx.rect(0, 0, SIDE, SIDE);
  heart();
  const water = ctx.createRadialGradient(CX, CY, 200, CX, CY, 820);
  water.addColorStop(0, "#1f6b60");
  water.addColorStop(0.55, POND);
  water.addColorStop(1, "#06211f");
  ctx.fillStyle = water;
  ctx.fill("evenodd");

  // Ripples run outwards, further apart as they go.
  for (let k = 0, r = TO + 22; r < 1000; k++, r += 16 + k * 7) {
    ctx.beginPath();
    ctx.arc(CX, CY, r, 0, TURN);
    ctx.lineWidth = Math.max(0.8, 2.6 - k * 0.2);
    ctx.strokeStyle = `rgba(190,236,214,${Math.max(0.05, 0.34 - k * 0.03)})`;
    ctx.stroke();
  }

  const spots = new Map<string, [number, number]>(
    picture.places.map(({ id, lon, lat }) => [id, project(lon, lat)]),
  );
  const { step, all } = arrange(picture.places, spots);
  // A petal without a place may open towards the river.
  const rivers = new Map<number, string>();
  for (const line of picture.lines) {
    if (line.kind !== "water") continue;
    const towards = line.spots.map(({ lon, lat }) => {
      const [x, y] = project(lon, lat);
      return Math.atan2(y - CY, x - CX);
    });
    const at = all.findIndex(
      ({ angle, place }, k) =>
        !place && !rivers.has(k) && towards.some((a) => Math.cos(a - angle) > Math.cos(step / 2)),
    );
    if (at >= 0) rivers.set(at, line.name);
  }
  const half = Math.tan(step / 2) * (FROM + (TO - FROM) * 0.5);

  // ── The petals behind, seen between the others ──
  for (const { angle } of all) {
    ctx.save();
    ctx.translate(CX, CY);
    ctx.rotate(angle + step / 2);
    petal(ctx, FROM - 20, TO + 6, half * 1.1);
    const shade = ctx.createLinearGradient(FROM, 0, TO, 0);
    shade.addColorStop(0, "#8f1f55");
    shade.addColorStop(1, "#e0447f");
    ctx.fillStyle = shade;
    ctx.fill();
    ctx.restore();
  }

  // ── One petal for each place ──
  for (const [k, { angle, place }] of all.entries()) {
    const river = rivers.get(k);
    ctx.save();
    ctx.translate(CX, CY);
    ctx.rotate(angle);
    petal(ctx, FROM - 8, TO, half);
    const blush = ctx.createLinearGradient(FROM, 0, TO, 0);
    blush.addColorStop(0, river ? "#e3f4e6" : CREAM);
    blush.addColorStop(0.55, river ? "#a9dccb" : "#ffdfe0");
    blush.addColorStop(1, river ? "#3aa394" : "#f7679a");
    ctx.shadowColor = "rgba(60,6,38,0.45)";
    ctx.shadowBlur = 14;
    ctx.fillStyle = blush;
    ctx.fill();
    ctx.shadowBlur = 0;
    // Veins, from the heart to the tip.
    ctx.save();
    ctx.clip();
    ctx.lineWidth = 1;
    ctx.strokeStyle = river ? "rgba(20,100,90,0.28)" : "rgba(214,60,120,0.22)";
    for (let vein = -3; vein <= 3; vein++) {
      ctx.beginPath();
      ctx.moveTo(FROM - 8, vein * half * 0.1);
      ctx.quadraticCurveTo((FROM + TO) / 2, vein * half * 0.44, TO, 0);
      ctx.stroke();
    }
    ctx.restore();
    // Upright on both sides of the flower.
    const flip = Math.cos(angle) < 0;
    if (river) {
      const { px, lines } = setName(ctx, river, 150, half * 1.2);
      ctx.translate(FROM + 112, 0);
      if (flip) ctx.rotate(Math.PI);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#0f4c44";
      const size = Math.min(26, px * 1.2);
      ctx.font = `400 ${size}px ${DISPLAY}`;
      lines.forEach((line, row) =>
        ctx.fillText(line, 0, (row - (lines.length - 1) / 2) * size * 1.1),
      );
    }
    if (place) {
      const upright = (r: number, draw: () => void) => {
        ctx.save();
        ctx.translate(r, 0);
        if (flip) ctx.rotate(Math.PI);
        draw();
        ctx.restore();
      };
      const photo = place.edit?.photo ? picture.photos.get(place.edit.photo) : undefined;
      upright(FROM + 22, () => {
        ctx.rotate(-angle - (flip ? Math.PI : 0));
        if (photo) roundPhoto(ctx, photo, 0, 0, 25);
        else sign(ctx, place.kind, 0, 0, 24, "#c42766");
      });
      const { px, lines } = setName(ctx, place.name, 146, half * 1.1);
      upright(FROM + (photo ? 128 : 116), () => {
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = INK;
        ctx.font = `700 ${px}px ${SANS}`;
        const gap = px * 1.14;
        const small = Math.min(16, px * 0.86);
        const top = -((lines.length - 1) * gap + (place.far ? small * 1.3 : 0)) / 2;
        lines.forEach((line, row) => ctx.fillText(line, 0, top + row * gap));
        ctx.font = `500 ${small}px ${SANS}`;
        ctx.fillStyle = "#b01f5b";
        ctx.fillText(place.far, 0, top + (lines.length - 1) * gap + small * 1.4);
      });
    }
    ctx.restore();
  }

  // ── In the heart: how far, and a thread from each place to its petal ──
  ctx.save();
  ctx.beginPath();
  heart();
  ctx.clip();
  const depth = ctx.createRadialGradient(CX, CY, LOTUS.r * 0.7, CX, CY, LOTUS.r);
  depth.addColorStop(0, "rgba(74,18,51,0)");
  depth.addColorStop(1, "rgba(74,18,51,0.3)");
  ctx.fillStyle = depth;
  ctx.fillRect(CX - LOTUS.r, CY - LOTUS.r, LOTUS.r * 2, LOTUS.r * 2);
  const { lat, lon } = picture.center;
  const degrees = 1 / (111.32 * Math.cos((lat * Math.PI) / 180));
  const [hx, hy] = project(lon, lat);
  ctx.font = `700 13px ${SANS}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  // How far is said where no thread runs.
  const quiet =
    all.find(({ place, angle }) => !place && Math.sin(angle) > -0.9)?.angle ?? Math.PI / 4;
  for (const km of picture.rings) {
    const r = project(lon + km * degrees, lat)[0] - hx;
    ctx.beginPath();
    ctx.arc(hx, hy, r, 0, TURN);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = "rgba(74,18,51,0.45)";
    ctx.stroke();
    ctx.lineWidth = 4;
    ctx.strokeStyle = CREAM;
    ctx.fillStyle = INK;
    // The last one is the rim itself, and the first may lie under the name.
    if (r > LOTUS.r * 0.95 || r < 80) continue;
    const [x, y] = [hx + Math.cos(quiet) * r, hy + Math.sin(quiet) * r];
    ctx.strokeText(picture.ringText(km), x, y);
    ctx.fillText(picture.ringText(km), x, y);
  }
  for (const { angle, place } of all) {
    if (!place) continue;
    const [x, y] = spots.get(place.id)!;
    const [ex, ey] = [CX + Math.cos(angle) * LOTUS.r, CY + Math.sin(angle) * LOTUS.r];
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(
      CX + Math.cos(angle) * LOTUS.r * 0.82,
      CY + Math.sin(angle) * LOTUS.r * 0.82,
      ex,
      ey,
    );
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, TURN);
    ctx.fillStyle = "#c42766";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = CREAM;
    ctx.stroke();
  }
  ctx.restore();

  // ── Stamens round the heart ──
  const threads = 72;
  for (let k = 0; k < threads; k++) {
    const angle = (k / threads) * TURN;
    const to = LOTUS.r + (k % 2 ? 19 : 12);
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    ctx.beginPath();
    ctx.moveTo(CX + cos * (LOTUS.r - 1), CY + sin * (LOTUS.r - 1));
    ctx.lineTo(CX + cos * to, CY + sin * to);
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#e79a2b";
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(CX + cos * to, CY + sin * to, 3.6, 0, TURN);
    ctx.fillStyle = GOLD;
    ctx.fill();
  }
  ctx.beginPath();
  heart();
  ctx.lineWidth = 5;
  ctx.strokeStyle = GOLD;
  ctx.stroke();

  // ── The project, in the middle ──
  const building = picture.me?.photo ? picture.photos.get(picture.me.photo) : undefined;
  ctx.save();
  ctx.shadowColor = "rgba(74,18,51,0.5)";
  ctx.shadowBlur = 10;
  if (building) {
    const scale = Math.min(120 / building.height, 110 / building.width);
    const [w, h] = [building.width * scale, building.height * scale];
    ctx.drawImage(building, hx - w / 2, hy - h, w, h);
  } else {
    ctx.fillStyle = GOLD;
    for (let k = 0; k < 8; k++) {
      ctx.save();
      ctx.translate(hx, hy);
      ctx.rotate((k * TURN) / 8);
      petal(ctx, 3, 19, 7);
      ctx.fill();
      ctx.restore();
    }
  }
  ctx.restore();
  const plateFont = (px: number) => `400 ${px}px ${DISPLAY}`;
  const plate = fit(ctx, picture.name, plateFont, 21, 170);
  ctx.font = plateFont(plate);
  const plateW = ctx.measureText(picture.name).width + 26;
  const plateY = hy + (building ? 4 : 22);
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.roundRect(hx - plateW / 2, plateY, plateW, 32, 16);
  ctx.fill();
  ctx.fillStyle = CREAM;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(picture.name, hx, plateY + 17);

  // ── The words: across the top, and in the two corners the flower leaves free ──
  const title = picture.title || picture.name;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = CREAM;
  ctx.font = plateFont(fit(ctx, title, plateFont, KHMER.test(title) ? 66 : 104, SIDE - 110));
  ctx.fillText(title, CX, 122);
  const corner = (text: string, x: number, align: CanvasTextAlign, ink: string) => {
    if (!text) return;
    const { lines } = setName(ctx, text, 130, 110);
    const size = Math.min(...lines.map((line) => fit(ctx, line, plateFont, 38, 250)));
    ctx.font = plateFont(size);
    ctx.textAlign = align;
    ctx.fillStyle = ink;
    lines.forEach((line, row) =>
      ctx.fillText(line, x, 1034 - (lines.length - 1 - row) * size * 1.15),
    );
  };
  corner(picture.script, 44, "left", "#ffb3cb");
  corner(picture.banner, SIDE - 44, "right", GOLD);
  ctx.font = `400 13px ${SANS}`;
  ctx.textAlign = "right";
  ctx.fillStyle = "rgba(255,241,223,0.75)";
  ctx.fillText(picture.credit, SIDE - 14, SIDE - 12);
  return [];
}
