/** The printable card: the shop's name, the map as seen on screen and a code for directions. */
import type { Map as MaplibreMap } from "maplibre-gl";
import { getQrCodeDataUrl } from "@/utils/qrCode";
import { FROM_COLOR, SHOP_COLOR } from "./ShopMap";
import { directionsUrl, type Spot } from "./shopLink";

interface CardOptions {
  map: MaplibreMap;
  shop: Spot;
  from: Spot | null;
  title: string;
  subtitle: string;
  fromLabel: string;
  phone: string;
  scan: string;
}

const WIDTH = 1200;
const EDGE = 60;
const HEAD = 230;
const FOOT = 330;
const FONT = '"Kantumruy Pro", "Noto Sans Khmer", "Inter", sans-serif';

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
}

export async function drawCard(options: CardOptions): Promise<Blob> {
  const { map, shop, from, title, subtitle, phone, scan } = options;
  await Promise.all(
    [700, 400].map((weight) => document.fonts.load(`${weight} 40px "Kantumruy Pro"`, "កa")),
  ).catch(() => undefined);

  // A fresh frame, so that what is copied is what is on screen.
  map.redraw();
  const source = map.getCanvas();
  const inner = WIDTH - EDGE * 2;
  const mapHeight = Math.round((inner * source.clientHeight) / source.clientWidth);
  const scale = inner / source.clientWidth;

  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEAD + mapHeight + FOOT;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);

  const write = (text: string, x: number, y: number, size: number, max: number, weight = 400) => {
    context.font = `${weight} ${size}px ${FONT}`;
    context.fillText(text, x, y, max);
  };

  context.textAlign = "center";
  context.fillStyle = "#1b1a17";
  write(title, WIDTH / 2, 115, 72, inner, 700);
  context.fillStyle = "#6b675e";
  write(subtitle, WIDTH / 2, 185, 36, inner);

  context.drawImage(source, EDGE, HEAD, inner, mapHeight);

  context.save();
  context.beginPath();
  context.rect(EDGE, HEAD, inner, mapHeight);
  context.clip();
  const pins: [Spot | null, string, string][] = [
    [from, FROM_COLOR, options.fromLabel],
    [shop, SHOP_COLOR, title],
  ];
  for (const [spot, color, label] of pins) {
    if (!spot) continue;
    const point = map.project([spot.lon, spot.lat]);
    const x = EDGE + point.x * scale;
    const y = HEAD + point.y * scale;
    context.beginPath();
    context.arc(x, y, 18, 0, Math.PI * 2);
    context.fillStyle = color;
    context.fill();
    context.lineWidth = 6;
    context.strokeStyle = "#ffffff";
    context.stroke();
    context.font = `700 30px ${FONT}`;
    const width = Math.min(context.measureText(label).width, 420) + 28;
    context.fillStyle = color;
    context.beginPath();
    context.roundRect(x - width / 2, y - 82, width, 50, 12);
    context.fill();
    context.fillStyle = "#ffffff";
    write(label, x, y - 46, 30, width - 28, 700);
  }
  context.restore();

  const foot = HEAD + mapHeight;
  const code = await getQrCodeDataUrl(directionsUrl(shop), 240);
  if (code) context.drawImage(await loadImage(code), WIDTH - EDGE - 240, foot + 30, 240, 240);
  context.textAlign = "left";
  context.fillStyle = "#1b1a17";
  const words = inner - 280;
  write(scan, EDGE, foot + 100, 40, words, 700);
  if (phone) write(phone, EDGE, foot + 165, 44, words);
  context.fillStyle = "#6b675e";
  write("teetang.art/shop", EDGE, foot + 230, 28, words);
  write("© OpenStreetMap contributors © OpenMapTiles · OpenFreeMap", EDGE, foot + 300, 22, inner);

  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("no picture"))), "image/png"),
  );
}
