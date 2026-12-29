/** Projects that have been announced and not yet built, to be seen where they are to stand. */
import type { Flat, Style, Thing, Work } from "./plan";

interface Piece {
  style: Style;
  from: Flat;
  to: Flat;
  wide: number;
  high: number;
}

export interface Project {
  id: string;
  name: string;
  nameKm: string;
  lat: number;
  lon: number;
  radius: number;
  pieces: Piece[];
  sources: { name: string; url: string }[];
}

/**
 * What was published: two cable-stayed bridges of 1.19 and 1.18 km, 27.5 m wide, and
 * 1.17 km of road, 22.5 m wide, to Road 380. The line between the places that were named
 * is ours, as no exact route has been published, and so are the heights.
 */
export const PROJECTS: Project[] = [
  {
    id: "korea-bridge",
    name: "Cambodia-Korea Friendship Bridge",
    nameKm: "ស្ពានមិត្តភាពកម្ពុជា-កូរ៉េ",
    lat: 11.57221,
    lon: 104.9414,
    radius: 1750,
    pieces: [
      { style: "one", from: [-1480, -240], to: [-500, 430], wide: 27.5, high: 16 },
      { style: "two", from: [-150, 280], to: [1010, 65], wide: 27.5, high: 18 },
      { style: "road", from: [1010, 65], to: [1330, 30], wide: 22.5, high: 1 },
      { style: "road", from: [1330, 30], to: [1460, -150], wide: 22.5, high: 1 },
      { style: "road", from: [1460, -150], to: [1520, -570], wide: 22.5, high: 1 },
    ],
    sources: [
      {
        name: "Construction & Property",
        url: "https://construction-property.com/cambodia-korea-friendship-bridge-moves-toward-construction-as-official-bidding-opens/",
      },
      {
        name: "Fresh News",
        url: "https://m.freshnews.com.kh/localnews/269061-2022-12-09-10-35-58.html",
      },
    ],
  },
];

export const projectOf = (id?: string) => PROJECTS.find((project) => project.id === id);

/** From one end to the other, as the thing that stands between them. */
export const between = (from: Flat, to: Flat) => ({
  x: (from[0] + to[0]) / 2,
  z: (from[1] + to[1]) / 2,
  turn: (Math.atan2(from[1] - to[1], to[0] - from[0]) * 180) / Math.PI,
  wide: Math.hypot(to[0] - from[0], to[1] - from[1]),
});

export const workOf = ({ id, pieces }: Project): Work => ({
  changes: {},
  added: pieces.map(({ style, from, to, wide, high }, i): Thing => ({
    id: `${id}-${i}`,
    kind: "bridge",
    style,
    ...between(from, to),
    deep: wide,
    high,
  })),
});
