/** The page as a picture: caption and flag over the model, 4:5, ready to post or frame. */
import type { Caption } from "./reliefSettings";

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

export const POSTER = { width: 2400, height: 3000 };
export const POSTER_PAPER = "#f3f2ee";
const INK = "#3f3f3e";
const KHMER = /[\u1780-\u17ff]/;

export async function drawPoster(
  caption: Caption,
  flag: string | null,
  model: (width: number, height: number) => HTMLCanvasElement,
  credit: string,
): Promise<Blob | null> {
  const { width, height } = POSTER;
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = POSTER_PAPER;
  ctx.fillRect(0, 0, width, height);

  const words = `${caption.kicker}${caption.title}${caption.line}`;
  await Promise.race([
    Promise.all([
      document.fonts.load('400 200px "Bebas Neue"', words),
      document.fonts.load('500 60px "Inter"', words),
      ...(KHMER.test(words) ? [document.fonts.load('700 200px "Kantumruy Pro"', words)] : []),
    ]).catch(() => undefined),
    new Promise((resolve) => setTimeout(resolve, 3000)),
  ]);

  const line = (text: string, px: number, weight: number, spacing: number, y: number) => {
    ctx.fillStyle = INK;
    ctx.textAlign = "center";
    // Spacing would pull Khmer letters out of their clusters.
    const gap = KHMER.test(text) ? 0 : spacing;
    const set = (size: number) => {
      ctx.font = `${weight} ${size}px "Inter", "Kantumruy Pro", "Noto Sans Khmer", sans-serif`;
      ctx.letterSpacing = `${size * gap}px`;
    };
    set(px);
    const wide = ctx.measureText(text).width;
    if (wide > width * 0.86) set((px * width * 0.86) / wide);
    ctx.fillText(text.toLocaleUpperCase(), width / 2, y);
    ctx.letterSpacing = "0px";
  };
  line(caption.kicker, 76, 400, 0.14, 300);

  const image = flag ? await loadFlag(flag) : null;
  const khmer = KHMER.test(caption.title);
  let size = khmer ? 210 : 300;
  const title = khmer ? caption.title : caption.title.toLocaleUpperCase();
  const set = () => {
    ctx.font = khmer
      ? `700 ${size}px "Kantumruy Pro", "Noto Sans Khmer", sans-serif`
      : `400 ${size}px "Bebas Neue", "Kantumruy Pro", Impact, sans-serif`;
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
  const baseline = 560;
  ctx.textAlign = "left";
  ctx.fillStyle = INK;
  ctx.fillText(title, left, baseline);
  if (image) {
    const top = baseline - flagHeight + (khmer ? size * 0.12 : 0);
    ctx.save();
    ctx.shadowColor = "rgb(0 0 0 / 22%)";
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 4;
    ctx.drawImage(image, left + text + gap, top, flagWidth, flagHeight);
    ctx.restore();
  }
  line(caption.line, 56, 500, 0.05, 690);

  const top = 760;
  const space = height - top - 90;
  ctx.drawImage(model(width, space), 0, top);
  ctx.textAlign = "center";
  ctx.font = '400 26px "Inter", sans-serif';
  ctx.fillStyle = "#8d8a83";
  ctx.fillText(credit, width / 2, height - 44, width * 0.94);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}
