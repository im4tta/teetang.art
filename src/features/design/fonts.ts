/** Letters for the Studio: ready ones from Google Fonts, and the owner's own files. */
import { useEffect, useState } from "react";
import type { Design } from "./model";

/** The weights after the name are the ones it has. */
export const FONTS: Record<string, string> = {
  Inter: "400;700",
  Montserrat: "400;700",
  "Playfair Display": "400;700",
  Fraunces: "400;700",
  Cinzel: "400;700",
  Unbounded: "400;700",
  "Bebas Neue": "",
  "Alfa Slab One": "",
  "Yeseva One": "",
  "Great Vibes": "",
  Pacifico: "",
  "Kantumruy Pro": "400;700",
  Battambang: "400;700",
  Moul: "",
  Koulen: "",
  Bokor: "",
  Siemreap: "",
};

/** Khmer letters come from the next font when the first has none. */
export const family = (font: string) =>
  `"${font.replace(/["\\]/g, "")}", "Kantumruy Pro", "Noto Sans Khmer", system-ui, sans-serif`;

/** Fetches the fonts a design uses; the number changes when more have come. */
export function useFonts(design: Pick<Design, "items" | "fonts">, all: boolean): number {
  const [loaded, setLoaded] = useState(0);
  const used = design.items.flatMap((item) => ("font" in item ? [item.font] : []));
  const wanted = [...new Set(all ? Object.keys(FONTS) : ["Inter", "Kantumruy Pro", ...used])]
    .filter((font) => font in FONTS)
    .sort()
    .join("|");

  useEffect(() => {
    for (const font of wanted.split("|")) {
      const id = `design-font-${font.replace(/ /g, "-")}`;
      if (document.getElementById(id)) continue;
      const weights = FONTS[font] ? `:wght@${FONTS[font]}` : "";
      document.head.append(
        Object.assign(document.createElement("link"), {
          id,
          rel: "stylesheet",
          href: `https://fonts.googleapis.com/css2?family=${font.replace(/ /g, "+")}${weights}&display=swap`,
          onload: () => {
            void Promise.allSettled(
              ["400", "700"].flatMap((weight) =>
                // Latin and Khmer letters are in files of their own.
                ["A", "ក"].map((letter) => document.fonts.load(`${weight} 40px "${font}"`, letter)),
              ),
            ).then(() => setLoaded((n) => n + 1));
          },
        }),
      );
    }
  }, [wanted]);

  const { fonts } = design;
  useEffect(() => {
    for (const { name, data } of fonts) {
      if ([...document.fonts].some((face) => face.family.replace(/"/g, "") === name)) continue;
      const face = new FontFace(name, `url(${data})`);
      document.fonts.add(face);
      face.load().then(
        () => setLoaded((n) => n + 1),
        () => document.fonts.delete(face),
      );
    }
  }, [fonts]);
  return loaded;
}

/** A font file as a data URL, once it has proved to be a font. */
export async function readFont(file: File): Promise<{ name: string; data: string }> {
  const name = file.name.replace(/\.\w+$/, "").replace(/[^\p{L}\p{N} _-]/gu, "") || "Font";
  await new FontFace(name, await file.arrayBuffer()).load();
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^;,]*/, "data:font/file"));
    reader.onerror = () => reject(reader.error ?? new Error("unreadable"));
    reader.readAsDataURL(file);
  });
  return { name, data };
}
