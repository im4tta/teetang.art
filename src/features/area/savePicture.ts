/** The area map as a square picture, sharper than the screen. */
import type { Map as MaplibreMap } from "maplibre-gl";
import { drawArea, type Picture } from "./drawArea";
import { SIDE } from "./pen";

const PIXELS = 2160;

/** Until the map has drawn everything it is still fetching, or long enough. */
const settled = (map: MaplibreMap) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, 8_000);
    map.once("idle", () => {
      clearTimeout(timer);
      resolve();
    });
    map.triggerRepaint();
  });

export async function savePicture(map: MaplibreMap, picture: Picture): Promise<Blob> {
  const side = map.getContainer().clientWidth;
  const before = map.getPixelRatio();
  const canvas = Object.assign(document.createElement("canvas"), { width: PIXELS, height: PIXELS });
  const ctx = canvas.getContext("2d")!;
  try {
    map.setPixelRatio(PIXELS / side);
    await settled(map);
    ctx.drawImage(map.getCanvas(), 0, 0, PIXELS, PIXELS);
  } finally {
    map.setPixelRatio(before);
  }
  ctx.scale(PIXELS / SIDE, PIXELS / SIDE);
  drawArea(ctx, picture, (lon, lat) => {
    const at = map.project([lon, lat]);
    return [(at.x * SIDE) / side, (at.y * SIDE) / side];
  });
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("no picture"))), "image/png"),
  );
}
