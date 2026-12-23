/** One description of a map's legend, shown beside the map and drawn into its pictures. */
export type LegendItem =
  | { kind: "swatch" | "line" | "dash" | "dot"; color: string; label: string; count?: string }
  | { kind: "symbol"; symbol: string; color?: string; label: string }
  | { kind: "ramp"; colors: readonly string[]; from: string; to: string; label?: string };

export interface LegendGroup {
  id: string;
  title: string;
  items: LegendItem[];
  note?: string;
}

const STORAGE = "teetangart.legend";

/** Open unless the visitor hid it, or the map has no room for it; one choice for every map. */
export function readLegendOpen(fallback = true): boolean {
  try {
    const choice = window.localStorage.getItem(STORAGE);
    return choice ? choice !== "hidden" : fallback;
  } catch {
    return fallback;
  }
}

export function writeLegendOpen(open: boolean) {
  try {
    window.localStorage.setItem(STORAGE, open ? "shown" : "hidden");
  } catch {
    // Not remembered; the button still works for this visit.
  }
}

const FACE = '"Inter", "Kantumruy Pro", "Noto Sans Khmer", system-ui, sans-serif';

/** Draws the legend in columns no wider than `width`, and returns the height it took. */
export function drawLegend(
  ctx: CanvasRenderingContext2D,
  groups: LegendGroup[],
  box: { x: number; y: number; width: number; columns: number },
  scale: number,
  ink: string,
  /** Only measures. */
  dry = false,
): number {
  const gap = 28 * scale;
  const column = (box.width - gap * (box.columns - 1)) / box.columns;
  const heights = new Array<number>(box.columns).fill(0);
  const wrap = (text: string, wide: number) => {
    const lines: string[] = [];
    let line = "";
    for (const word of text.split(" ")) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > wide) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    return [...lines, line];
  };
  ctx.save();
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  for (const group of groups) {
    // The shortest column takes the next group.
    const at = heights.indexOf(Math.min(...heights));
    const x = box.x + at * (column + gap);
    let y = box.y + heights[at];
    const text = (value: string, left: number, weight: number, px: number, faint = false) => {
      ctx.font = `${weight} ${px * scale}px ${FACE}`;
      ctx.fillStyle = ink;
      for (const line of wrap(value, column - left)) {
        y += px * 1.4 * scale;
        ctx.globalAlpha = faint ? 0.72 : 1;
        if (!dry) ctx.fillText(line, x + left, y);
        ctx.globalAlpha = 1;
      }
    };
    text(group.title, 0, 700, 15);
    y += 5 * scale;
    for (const item of group.items) {
      if (item.kind === "ramp") {
        if (!dry) {
          const fill = ctx.createLinearGradient(x, 0, x + column, 0);
          item.colors.forEach((color, k) => fill.addColorStop(k / (item.colors.length - 1), color));
          ctx.fillStyle = fill;
          ctx.fillRect(x, y + 4 * scale, column, 9 * scale);
        }
        y += 28 * scale;
        if (!dry) {
          ctx.font = `500 ${12.5 * scale}px ${FACE}`;
          ctx.fillStyle = ink;
          ctx.fillText(item.from, x, y);
          ctx.textAlign = "right";
          ctx.fillText(item.to, x + column, y);
          ctx.textAlign = "left";
        }
        if (item.label) text(item.label, 0, 400, 12.5, true);
        y += 4 * scale;
        continue;
      }
      const top = y;
      text(
        item.label + ("count" in item && item.count ? ` · ${item.count}` : ""),
        26 * scale,
        500,
        13,
      );
      if (dry) continue;
      const mid = top + 13 * scale;
      if (item.kind === "symbol") {
        ctx.fillStyle = item.color ?? ink;
        ctx.font = `700 ${14 * scale}px ${FACE}`;
        ctx.fillText(item.symbol, x + 2 * scale, top + 13 * 1.4 * scale);
        continue;
      }
      ctx.fillStyle = ctx.strokeStyle = item.color;
      if (item.kind === "swatch") {
        ctx.fillRect(x, mid - 6 * scale, 14 * scale, 13 * scale);
        ctx.strokeStyle = "rgb(0 0 0 / 25%)";
        ctx.lineWidth = scale;
        ctx.strokeRect(x, mid - 6 * scale, 14 * scale, 13 * scale);
      } else if (item.kind === "dot") {
        ctx.beginPath();
        ctx.arc(x + 7 * scale, mid, 5 * scale, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.lineWidth = 4 * scale;
        ctx.setLineDash(item.kind === "dash" ? [5 * scale, 4 * scale] : []);
        ctx.beginPath();
        ctx.moveTo(x, mid);
        ctx.lineTo(x + 18 * scale, mid);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    if (group.note) text(group.note, 0, 400, 12, true);
    heights[at] = y - box.y + 20 * scale;
  }
  ctx.restore();
  return Math.max(...heights);
}
