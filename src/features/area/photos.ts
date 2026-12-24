/** Logos and photos the owner adds: made small, and kept ready for drawing. */
import { useEffect, useMemo, useState } from "react";

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("not a picture"));
    image.src = src;
  });
}

/** A picture file as a small data URL; what is see-through stays so. */
export async function shrinkPhoto(file: File, most: number): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const image = await loadImage(url);
    const scale = Math.min(1, most / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/webp", 0.88);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function usePhotos(urls: string[]): Map<string, HTMLImageElement> {
  const [ready, setReady] = useState<Map<string, HTMLImageElement>>(() => new Map());
  const key = useMemo(() => urls.join("\n"), [urls]);
  useEffect(() => {
    let cancelled = false;
    const wanted = key ? key.split("\n") : [];
    void Promise.all(
      wanted.map(async (url) => [url, await loadImage(url).catch(() => null)] as const),
    ).then((loaded) => {
      if (cancelled) return;
      setReady(new Map(loaded.flatMap(([url, image]) => (image ? [[url, image] as const] : []))));
    });
    return () => {
      cancelled = true;
    };
  }, [key]);
  return ready;
}
