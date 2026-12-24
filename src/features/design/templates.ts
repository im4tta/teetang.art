/** Designs to start from. Every part of them can be changed. */
import {
  code,
  icon,
  image,
  list,
  mapItem,
  shape,
  SIZES,
  text,
  WIDE,
  type Design,
  type Size,
} from "./model";

export const TEMPLATES = ["home", "hotel", "shop", "story", "flyer", "night", "blank"] as const;
export type Template = (typeof TEMPLATES)[number];

export type About = Pick<Design, "lat" | "lon" | "radius" | "place"> & {
  title: string;
  line: string;
};
/** Words to replace, in the visitor's language. */
export type Say = (
  key: "place" | "home" | "hotel" | "shop" | "near" | "price" | "phone" | "beds" | "line",
) => string;

const C = WIDE / 2;

export function makeDesign(template: Template, about: About, say: Say, name: string): Design {
  const { title, line, ...where } = about;
  const place = where.place || say("place");
  const start = (size: Size, part: Partial<Design>): Design => ({
    name,
    size,
    color: "#ffffff",
    color2: "",
    pattern: "none",
    patternColor: "#e9e3d6",
    near: {},
    items: [],
    fonts: [],
    ...where,
    ...part,
  });
  const page = (size: Size) => SIZES[size].h;

  if (template === "home") {
    const green = "#123c33";
    return start("post", {
      color: "#f7f2e8",
      items: [
        image("rect", C, 330, WIDE, 660),
        shape("rect", C, 1010, WIDE, 700, green),
        text(title || say("home"), 340, 760, 580, 74, {
          font: "Playfair Display",
          color: "#f7e9c6",
          align: "left",
          line: 1.1,
        }),
        text(place, 340, 885, 580, 32, { color: "#ffffff", align: "left", bold: false }),
        icon("bed-double", 78, 970, 46, "#e6bd62"),
        text(say("beds"), 360, 970, 480, 30, { color: "#ffffff", align: "left", bold: false }),
        icon("tag", 78, 1040, 46, "#e6bd62"),
        text(say("price"), 360, 1040, 480, 30, { color: "#ffffff", align: "left" }),
        icon("phone", 78, 1110, 46, "#e6bd62"),
        text(say("phone"), 360, 1110, 480, 30, { color: "#ffffff", align: "left" }),
        code(130, 1230, 150),
        mapItem("circle", 810, 960, 470, 470, "paper", {
          edge: "#e6bd62",
          marks: "numbers",
          accent: "#a33b20",
        }),
      ],
    });
  }
  if (template === "hotel") {
    return start("square", {
      color: "#3a1242",
      color2: "#1d0825",
      pattern: "romdoul",
      patternColor: "#4b1c55",
      items: [
        text(title || say("hotel"), C, 104, 960, 76, { font: "Fraunces", color: "#fff1cf" }),
        text(line || say("line"), C, 184, 860, 30, { color: "#e9c778", bold: false }),
        mapItem("romdoul", C, 555, 860, 720, "romdoul", {
          edge: "#e9c778",
          marks: "names",
          accent: "#8c1d4f",
          px: 20,
        }),
        shape("pill", C, 975, 640, 84, "#e9c778"),
        text(place, C, 976, 590, 38, { font: "Fraunces", color: "#3a1242" }),
      ],
    });
  }
  if (template === "shop") {
    const red = "#b3202c";
    return start("square", {
      color: "#fff7ec",
      pattern: "krama",
      patternColor: "#e9a4a0",
      items: [
        shape("round", C, C, 940, 940, "#fffaf2", { edge: red, edgeWidth: 8 }),
        text(title || say("shop"), C, 158, 820, 84, {
          font: "Alfa Slab One",
          color: red,
          bold: false,
        }),
        text(place, C, 250, 820, 42, { color: "#2a1a16" }),
        image("circle", 260, 480, 320, 320, { edge: red }),
        mapItem("round", 700, 560, 480, 520, "paper", { edge: red, accent: red, px: 21 }),
        code(260, 790, 210),
        icon("phone", 520, 900, 44, red),
        text(say("phone"), 755, 900, 400, 32, { align: "left", color: "#2a1a16" }),
      ],
    });
  }
  if (template === "story") {
    return start("story", {
      color: "#0f3b46",
      color2: "#0a2129",
      items: [
        image("arch", C, 560, 860, 860, { edge: "#ffd9a0" }),
        text(title || say("shop"), C, 1075, 960, 96, {
          font: "Yeseva One",
          color: "#ffd9a0",
          bold: false,
          line: 1.05,
        }),
        text(place, C, 1190, 900, 42, { color: "#ffffff" }),
        mapItem("pill", C, 1440, 900, 380, "sea", {
          edge: "#ffd9a0",
          ink: "#ffffff",
          accent: "#e4572e",
        }),
        text(say("phone"), C, 1720, 900, 44, { color: "#ffffff" }),
      ],
    });
  }
  if (template === "flyer") {
    const blue = "#1d2a44";
    return start("a4", {
      color: "#ffffff",
      items: [
        shape("rect", C, 125, WIDE, 250, blue),
        text(title || say("home"), C, 100, 980, 50, { font: "Cinzel", color: "#f7e7a8" }),
        text(place, C, 175, 900, 34, { color: "#ffffff", bold: false }),
        mapItem("round", C, 640, 980, 680, "paper", {
          edge: blue,
          marks: "numbers",
          accent: "#c2571a",
          ring: true,
        }),
        text(say("near"), 370, 1040, 620, 34, { align: "left", color: blue }),
        list(370, 1262, 620, 27, { accent: "#c2571a" }),
        code(870, 1190, 270),
        text(say("phone"), 870, 1385, 340, 32, { color: blue }),
      ],
    });
  }
  if (template === "night") {
    return start("wide", {
      color: "#0d1022",
      items: [
        mapItem("rect", C, page("wide") / 2, WIDE, page("wide"), "night", {
          edge: "",
          ink: "#ffffff",
          accent: "#ff6a3c",
          px: 18,
        }),
        shape("round", 235, 455, 400, 190, "#0d1022", { opacity: 0.86 }),
        text(title || say("hotel"), 235, 425, 350, 40, { font: "Unbounded", color: "#ffc27a" }),
        text(place, 235, 505, 350, 24, { color: "#ffffff", bold: false }),
      ],
    });
  }
  return start("square", {});
}

/** A finished picture to add to, such as an area map. */
export const overPicture = (about: About, photo: string, name: string): Design => ({
  ...makeDesign("blank", about, () => "", name),
  items: [{ ...image("rect", C, C, WIDE, WIDE), photo, locked: true }],
});
