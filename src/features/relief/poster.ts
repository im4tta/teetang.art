/** The page as a picture: caption and flag over the model, 4:5, ready to post or frame. */
import type { LabelFont } from "../plate/extras";
import { drawLegend, type LegendGroup } from "../legend/legend";
import { drawNorth } from "../compass/north";
import type { Caption, PosterFormat } from "./reliefSettings";

const FLAGS = import.meta.glob<string>("../../../node_modules/flag-icons/flags/4x3/*.svg", {
  query: "?url&no-inline",
  import: "default",
  eager: true,
});

export const flagUrl = (countryCode: string): string | null =>
  FLAGS[`../../../node_modules/flag-icons/flags/4x3/${countryCode.toLowerCase()}.svg`] ?? null;

async function loadFlag(url: string): Promise<HTMLImageElement | null> {
  try {
    const svg = await (await fetch(url)).text();
    // Firefox only draws an SVG onto a canvas when it says how big it is.
    const sized = svg.replace(/<svg /, '<svg width="640" height="480" ');
    const source = URL.createObjectURL(new Blob([sized], { type: "image/svg+xml" }));
    const image = new Image();
    image.src = source;
    await image.decode();
    URL.revokeObjectURL(source);
    return image;
  } catch {
    return null;
  }
}

const SIZES: Record<PosterFormat, [number, number]> = {
  "4x5": [2400, 3000],
  "1x1": [2400, 2400],
  "9x16": [2160, 3840],
  "16x9": [3840, 2160],
};
/** The title's face; the smaller lines stay in Inter except for serif and mono. */
export const TITLE_FONTS: Record<LabelFont, { title: string; weight: number; small: string }> = {
  display: { title: '"Bebas Neue"', weight: 400, small: '"Inter"' },
  grotesk: { title: '"Space Grotesk"', weight: 700, small: '"Inter"' },
  serif: { title: 'Georgia, "Times New Roman"', weight: 700, small: 'Georgia, "Times New Roman"' },
  mono: { title: '"JetBrains Mono"', weight: 500, small: '"JetBrains Mono"' },
};
export interface PosterStyle {
  format: PosterFormat;
  paper: string;
  ink: string;
  words: boolean;
  font: LabelFont;
  size: number;
  legend?: LegendGroup[] | null;
  /** Where north is in the model, in degrees from straight up; null leaves the arrow out. */
  north?: number | null;
}
const KHMER = /[\u1780-\u17ff]/;

export async function drawPoster(
  caption: Caption,
  flag: string | null,
  model: (width: number, height: number) => HTMLCanvasElement,
  credit: string,
  style: PosterStyle,
): Promise<Blob | null> {
  const [width, height] = SIZES[style.format];
  // Words were laid out for a 2400 × 3000 sheet; wide sheets have less height for them.
  const unit = Math.min(width / 2400, height / 2400) * style.size;
  const face = TITLE_FONTS[style.font];
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = style.paper;
  ctx.fillRect(0, 0, width, height);

  const words = `${caption.kicker}${caption.title}${caption.line}`;
  await Promise.race([
    Promise.all([
      document.fonts.load(`${face.weight} 200px ${face.title}`, words),
      document.fonts.load(`500 60px ${face.small}`, words),
      ...(KHMER.test(words) ? [document.fonts.load('700 200px "Kantumruy Pro"', words)] : []),
    ]).catch(() => undefined),
    new Promise((resolve) => setTimeout(resolve, 3000)),
  ]);

  const line = (text: string, px: number, weight: number, spacing: number, y: number) => {
    ctx.fillStyle = style.ink;
    ctx.textAlign = "center";
    // Spacing would pull Khmer letters out of their clusters.
    const gap = KHMER.test(text) ? 0 : spacing;
    const set = (size: number) => {
      ctx.font = `${weight} ${size}px ${face.small}, "Kantumruy Pro", "Noto Sans Khmer", sans-serif`;
      ctx.letterSpacing = `${size * gap}px`;
    };
    set(px);
    const wide = ctx.measureText(text).width;
    if (wide > width * 0.86) set((px * width * 0.86) / wide);
    ctx.fillText(text.toLocaleUpperCase(), width / 2, y);
    ctx.letterSpacing = "0px";
  };
  // Baselines from the top of the sheet.
  const at = (y: number) => 224 * (unit / style.size) + (y - 224) * unit;
  if (style.words) line(caption.kicker, 76 * unit, 400, 0.14, at(300));

  const image = flag && style.words ? await loadFlag(flag) : null;
  const khmer = KHMER.test(caption.title);
  let size = (khmer ? 210 : style.font === "display" ? 300 : 220) * unit;
  const title = khmer ? caption.title : caption.title.toLocaleUpperCase();
  const set = () => {
    ctx.font = khmer
      ? `700 ${size}px "Kantumruy Pro", "Noto Sans Khmer", sans-serif`
      : `${face.weight} ${size}px ${face.title}, "Kantumruy Pro", Impact, sans-serif`;
  };
  const parts = () => {
    const text = ctx.measureText(title).width;
    const flagHeight = size * (khmer ? 0.9 : 0.7);
    const flagWidth = image ? flagHeight * (4 / 3) : 0;
    const gap = image ? size * 0.2 : 0;
    return { text, flagHeight, flagWidth, gap, all: text + gap + flagWidth };
  };
  set();
  const wide = parts().all;
  if (wide > width * 0.86) {
    size *= (width * 0.86) / wide;
    set();
  }
  const { text, flagHeight, flagWidth, gap, all } = parts();
  const left = (width - all) / 2;
  const baseline = at(560);
  ctx.textAlign = "left";
  ctx.fillStyle = style.ink;
  if (style.words) ctx.fillText(title, left, baseline);
  if (image) {
    const top = baseline - flagHeight + (khmer ? size * 0.12 : 0);
    ctx.save();
    ctx.shadowColor = "rgb(0 0 0 / 22%)";
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 4;
    ctx.drawImage(image, left + text + gap, top, flagWidth, flagHeight);
    ctx.restore();
  }
  if (style.words) line(caption.line, 56 * unit, 500, 0.05, at(690));

  const top = style.words ? at(760) : 90;
  // The legend stands along the bottom, in as many columns as it has groups.
  let legend = 0;
  if (style.legend?.length) {
    const columns = Math.min(style.legend.length, width > height ? 4 : 3);
    const scale = width > height ? 1.8 : 2.2;
    const wide = Math.min(width * 0.88, columns * 330 * scale);
    const box = { x: (width - wide) / 2, y: 0, width: wide, columns };
    legend = drawLegend(ctx, style.legend, box, scale, style.ink, true);
    box.y = height - 90 - legend;
    drawLegend(ctx, style.legend, box, scale, style.ink);
  }
  const space = height - top - 90 - legend;
  ctx.drawImage(model(width, space), 0, top);
  if (style.north != null) {
    const radius = Math.min(width, height) * 0.036;
    drawNorth(ctx, width - 90 - radius, top + radius + 10, radius, style.north);
  }
  ctx.textAlign = "center";
  ctx.font = '400 26px "Inter", sans-serif';
  ctx.fillStyle = style.ink;
  ctx.globalAlpha = 0.6;
  ctx.fillText(credit, width / 2, height - 44, width * 0.94);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}
