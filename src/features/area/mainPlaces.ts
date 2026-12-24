/**
 * Picks the main places out of the thousands around a spot. The open data says
 * what a place is and how sure it is, but not how well known it is. For that,
 * its name is looked for in the names of others: shops call themselves after
 * the mall, the monument or the hotel they stand by. Only those close by count,
 * so that a word in use all over town makes nothing famous.
 */

export const KINDS = [
  "mall",
  "sight",
  "health",
  "embassy",
  "study",
  "hotel",
  "park",
  "market",
  "office",
  "fun",
  "cafe",
  "bridge",
] as const;
export type Kind = (typeof KINDS)[number];

/** A place as the open data has it. */
export interface RawPlace {
  id: string;
  name: string;
  category: string;
  /** Its kind in full, from wide to narrow. */
  taxonomy: string;
  brand: string;
  sure: number;
  lat: number;
  lon: number;
}

export interface AreaPlace {
  id: string;
  name: string;
  kind: Kind;
  lat: number;
  lon: number;
  metres: number;
  score: number;
}

const KIND_OF: [RegExp, Kind][] = [
  [/^(shopping_mall|department_store)$/, "mall"],
  [/^(monument|museum|historic_site|buddhist_place_of_worship|cultural_center)$/, "sight"],
  [/^hospital$/, "health"],
  [/^embassy$/, "embassy"],
  [/^(college_university|elementary_school|middle_school|high_school)$/, "study"],
  [/^(hotel|resort|casino)$/, "hotel"],
  [/^(park|public_plaza|national_park|amusement_park)$/, "park"],
  [/^(market|farmers_market)$/, "market"],
  [/^(government_office|government_department|courthouse)$/, "office"],
  [/^(movie_theater|stadium_arena|theatre_venue|event_venue|aquarium|golf_course)$/, "fun"],
  [/^(coffee_shop|cafe)$/, "cafe"],
  [/^bridge$/, "bridge"],
];

/** How much each kind matters on such a map, and how many of it may be ticked at first. */
const WEIGHT: Record<Kind, [weight: number, most: number]> = {
  mall: [1, 3],
  sight: [0.95, 3],
  health: [0.95, 2],
  embassy: [0.8, 3],
  study: [0.85, 3],
  hotel: [0.8, 3],
  park: [0.85, 2],
  market: [0.85, 2],
  office: [0.6, 2],
  fun: [0.7, 2],
  cafe: [0.6, 2],
  bridge: [0.9, 2],
};

/** What is filed as a hospital or a school but is not what people mean by one. */
const NOT_MAIN =
  /dental|dentist|skin|beauty|clinic|cosmetic|\bspa\b|massage|apartment|condo|branch|entrance|parking|\batm\b|for (rent|sale)|real estate|tutor|music|language|librar|taxi|tours?\b|travel|ធ្មេញ|គ្លីនិក|ថ្ពាល់/i;
const SURE_ENOUGH = 0.6;
/** For each kind, how many are offered to choose from. */
const OFFERED = 8;

const LATIN = /[A-Za-z]/;
const KHMER = /[\u1780-\u17ff]/;

/** One short name in the asked language, out of names such as "Royal Palace ព្រះបរមរាជាវាំង | Phnom Penh". */
function tidyName(name: string, lang: "en" | "km"): string {
  const wanted = lang === "km" ? KHMER : LATIN;
  const parts = name
    .replace(/\p{Extended_Pictographic}|\u200b|\ufe0f/gu, "")
    .split(/\s*[|/–—•:]\s*|\s+-\s+|[()（）[\]]|,\s/)
    // Two scripts in one name are the same name twice.
    .flatMap((part) =>
      part.split(
        /(?<=[A-Za-z.'’&\d])\s+(?=[^\sA-Za-z\d&'’.-])|(?<=[^\sA-Za-z\d&'’.-])\s+(?=[A-Za-z])/,
      ),
    )
    .map((part) => part.replace(/\s+/g, " ").trim())
    .filter((part) => part.length > 2);
  return (
    parts.find((part) => wanted.test(part)) ??
    parts.find((part) => LATIN.test(part) || KHMER.test(part)) ??
    parts[0] ??
    name.trim()
  );
}

const plain = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\d]+/gu, " ")
    .trim();
/** The part of a name others would use: "Sofitel" of "Sofitel Phnom Penh Phokeethra". */
const FILLER =
  /\b(the|of|in|at|and|phnom penh|cambodia|kingdom|hotel|resort|integrated|hospital|shopping|mall|center|centre|international|school|university|embassy|park|coffee|cafe|royal|national|market|bridge|museum|city|bakery|house|garden|new|first)\b/g;
const callName = (name: string) => plain(name).replace(FILLER, " ").replace(/\s+/g, " ").trim();

const EARTH_M = 6_371_000;
export function metresApart(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((bLat - aLat) * rad) / 2) ** 2 +
    Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(((bLon - aLon) * rad) / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.sqrt(h));
}

/** How far around a place its name is looked for. */
const AROUND_M = 500;

/** 0 to 1: how much the names around a place speak of it. */
function mentionsAmong(places: RawPlace[]) {
  const names = places.map(({ name }) => ` ${plain(name)} `);
  const byWord = new Map<string, number[]>();
  names.forEach((name, k) => {
    for (const word of new Set(name.trim().split(" "))) {
      const held = byWord.get(word);
      if (held) held.push(k);
      else byWord.set(word, [k]);
    }
  });
  return (call: string, { lat, lon }: RawPlace): number => {
    const rarest = call
      .split(" ")
      .map((word) => byWord.get(word) ?? [])
      .reduce((a, b) => (b.length < a.length ? b : a));
    let all = 0;
    let close = 0;
    for (const k of rarest) {
      if (!names[k]!.includes(` ${call} `)) continue;
      all++;
      if (metresApart(lat, lon, places[k]!.lat, places[k]!.lon) < AROUND_M) close++;
    }
    // Its own name is one of them.
    if (close < 2) return 0;
    return Math.min(1, Math.log2(close) / 4) * Math.min(1, (1.5 * close) / all);
  };
}

/** The best-known places of each kind within the radius, best first. */
export function mainPlaces(
  all: RawPlace[],
  center: { lat: number; lon: number },
  radius: number,
  lang: "en" | "km",
): AreaPlace[] {
  const near = all
    .map((place) => ({
      place,
      metres: metresApart(center.lat, center.lon, place.lat, place.lon),
    }))
    .filter(({ metres }) => metres <= radius);
  const mentions = mentionsAmong(near.map(({ place }) => place));
  const found: AreaPlace[] = [];
  for (const { place, metres } of near) {
    const kind = KIND_OF.find(([test]) => test.test(place.category))?.[1];
    if (!kind || place.sure < SURE_ENOUGH - (kind === "bridge" ? 0.1 : 0)) continue;
    if (NOT_MAIN.test(place.name)) continue;
    // Towers and housing estates are filed as historic too.
    if (
      place.category === "historic_site" &&
      !/palace|castle|fort|ruin|temple/.test(place.taxonomy)
    )
      continue;
    // Cafés are only of note when they are of a chain people know.
    if (kind === "cafe" && !place.brand) continue;
    const name = tidyName(place.name, lang);
    if (name.length > 48) continue;
    const call = callName(name);
    const known = call.length < 4 ? 0 : mentions(call, place);
    // A name only in the other language can still be shown, but not first.
    const readable = LATIN.test(name) || (lang === "km" && KHMER.test(name)) ? 1 : 0.4;
    const score =
      WEIGHT[kind][0] *
      readable *
      (0.45 * place.sure + 0.45 * known + 0.1 * (1 - metres / radius) + (place.brand ? 0.05 : 0));
    found.push({ id: place.id, name, kind, lat: place.lat, lon: place.lon, metres, score });
  }
  found.sort((a, b) => b.score - a.score);
  const kept: AreaPlace[] = [];
  const count = new Map<Kind, number>();
  for (const place of found) {
    const held = count.get(place.kind) ?? 0;
    if (held >= OFFERED) continue;
    const call = callName(place.name) || plain(place.name);
    // The same place filed twice, or two doors of one chain.
    const twin = kept.some((other) => {
      const theirs = callName(other.name) || plain(other.name);
      const same =
        theirs === call || theirs.startsWith(`${call} `) || call.startsWith(`${theirs} `);
      return same && metresApart(place.lat, place.lon, other.lat, other.lon) < radius * 0.6;
    });
    if (twin) continue;
    count.set(place.kind, held + 1);
    kept.push(place);
  }
  return kept;
}

/** Below this a place is only offered. */
const GOOD_ENOUGH = 0.3;

/**
 * Which to show at first: the best, not too many of a kind, and none on top of
 * another. `spotOf` says where on the picture a place goes, or null where
 * something else covers it.
 */
export function firstChoice(
  places: AreaPlace[],
  spotOf: (place: AreaPlace) => [x: number, y: number] | null,
  most = 18,
  /** Whether two are too close; names are wide and low. */
  tooClose = (a: [number, number], b: [number, number]) =>
    Math.hypot((a[0] - b[0]) / 190, (a[1] - b[1]) / 75) < 1,
): Set<string> {
  const chosen = new Map<string, [number, number]>();
  const count = new Map<Kind, number>();
  for (const place of places) {
    if (chosen.size >= most || place.score < GOOD_ENOUGH) break;
    const held = count.get(place.kind) ?? 0;
    if (held >= WEIGHT[place.kind][1]) continue;
    const at = spotOf(place);
    if (!at) continue;
    const crowded = [...chosen.values()].some((other) => tooClose(other, at));
    if (crowded) continue;
    count.set(place.kind, held + 1);
    chosen.set(place.id, at);
  }
  return new Set(chosen.keys());
}

/** Whether a place this far off is the project itself, as the open data knows it. */
export function isItself(its: string, metres: number, mine: string): boolean {
  const [a, b] = [plain(its), plain(mine)];
  return metres <= 150 && a.length > 2 && b.length > 2 && (a.includes(b) || b.includes(a));
}

/** Where people go to one or to another: nobody puts the other on their own map. */
const RIVALS: Kind[] = ["hotel", "cafe", "mall", "study", "health", "fun"];

/** The kind of place that would send customers elsewhere, if the project is known. */
export function rivalKind(
  all: RawPlace[],
  center: { lat: number; lon: number },
  name: string,
): Kind | undefined {
  const own = all.filter((place) =>
    isItself(place.name, metresApart(center.lat, center.lon, place.lat, place.lon), name),
  );
  return RIVALS.find((kind) =>
    own.some(({ category }) => KIND_OF.find(([test]) => test.test(category))?.[1] === kind),
  );
}

export const distanceText = (metres: number) =>
  metres < 1000 ? `${Math.round(metres / 10) * 10} m` : `${(metres / 1000).toFixed(1)} km`;
