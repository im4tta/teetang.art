/**
 * Well-known districts, made ready beforehand so that they open at once.
 * After changing this list: node scripts/generate-city-packs.mjs
 */
import type { Spot } from "./citySettings";

export interface Famous extends Spot {
  area: string;
  /** The city it belongs to, as people would type it. */
  city: string;
  cityKm: string;
}

type Row = [
  area: string,
  city: string,
  cityKm: string,
  name: string,
  nameKm: string,
  lat: number,
  lon: number,
];

const ROWS: Row[] = [
  ["KH-1202", "Phnom Penh", "ភ្នំពេញ", "Doun Penh", "ដូនពេញ", 11.5713, 104.9222],
  ["KH-1203", "Phnom Penh", "ភ្នំពេញ", "Prampir Meakkakra", "៧មករា", 11.5617, 104.9125],
  ["KH-1204", "Phnom Penh", "ភ្នំពេញ", "Tuol Kouk", "ទួលគោក", 11.5729, 104.8998],
  ["KH-1201", "Phnom Penh", "ភ្នំពេញ", "Chamkar Mon", "ចំការមន", 11.5435, 104.9233],
  ["KH-120101", "Phnom Penh", "ភ្នំពេញ", "Tonle Basak", "ទន្លេបាសាក់", 11.5482, 104.9331],
  ["KH-171004", "Siem Reap", "សៀមរាប", "Sala Kamreuk", "សាលាកំរើក", 13.3488, 103.8675],
  ["KH-020310", "Battambang", "បាត់ដំបង", "Svay Por", "ស្វាយប៉ោ", 13.0945, 103.1969],
  ["R9597", "Paris", "ប៉ារីស", "4th Arrondissement", "សង្កាត់ទី៤", 48.8562, 2.3556],
  ["R9521", "Paris", "ប៉ារីស", "7th Arrondissement", "សង្កាត់ទី៧", 48.8549, 2.3116],
  ["R9531", "Paris", "ប៉ារីស", "18th Arrondissement", "សង្កាត់ទី១៨", 48.8919, 2.3487],
  ["R51800", "London", "ឡុងដ៍", "City of London", "ទីក្រុងឡុងដ៍", 51.5156, -0.092],
  ["R51781", "London", "ឡុងដ៍", "Westminster", "វេសមីនស្ទ័រ", 51.5118, -0.1636],
  ["R7340060", "New York", "ញូវយ៉ក", "Midtown Manhattan", "មីដថោន ម៉ាន់ហាតាន់", 40.7509, -73.9826],
  ["R7340078", "New York", "ញូវយ៉ក", "Lower Manhattan", "ម៉ាន់ហាតាន់ខាងត្បូង", 40.7036, -74.0209],
  ["R1759477", "Tokyo", "តូក្យូ", "Shibuya", "ស៊ីប៊ុយ៉ា", 35.6668, 139.6927],
  ["R1761742", "Tokyo", "តូក្យូ", "Chiyoda", "ឈីយ៉ូដា", 35.6869, 139.7565],
  ["R357816", "Kyoto", "ក្យូតូ", "Nakagyo", "ណាកាហ្គ្យូ", 35.0095, 135.7479],
  ["R358727", "Osaka", "អូសាកា", "Chuo", "ឈូអូ", 34.6789, 135.5161],
  ["R2419947", "Seoul", "សេអ៊ូល", "Jung-gu", "ជុងហ្គូ", 37.5579, 126.9942],
  ["R92053", "Bangkok", "បាងកក", "Phra Nakhon", "ភ្រះនគរ", 13.7526, 100.4934],
  ["R19331651", "Hanoi", "ហាណូយ", "Hoan Kiem", "ហ័ងគៀម", 21.0323, 105.8507],
  ["R19910172", "Singapore", "សិង្ហបុរី", "Downtown Core", "កណ្ដាលក្រុង", 1.2868, 103.8555],
  ["R2558879", "Hong Kong", "ហុងកុង", "Central and Western", "ហុងកុងកណ្ដាល", 22.2748, 114.1391],
  ["R2783061", "Taipei", "តៃប៉ិ", "Zhongzheng", "ចុងចឹង", 25.0293, 121.5207],
  ["R371650", "Shanghai", "សៀងហៃ", "Huangpu", "ហួងភូ", 31.2182, 121.4791],
  ["R103707", "Manila", "ម៉ានីល", "Intramuros", "អ៊ីនត្រាមូរ៉ូស", 14.5895, 120.9742],
  ["R7212530", "Jakarta", "ហ្សាការតា", "Menteng", "ម៉េនតេង", -6.2017, 106.8345],
  ["R7885399", "Mumbai", "មុំបៃ", "South Mumbai", "មុំបៃខាងត្បូង", 18.9206, 72.8252],
  ["R18471738", "Dubai", "ឌូបៃ", "Downtown Dubai", "កណ្ដាលក្រុងឌូបៃ", 25.1948, 55.2768],
  ["R1765892", "Istanbul", "អ៊ីស្តង់ប៊ុល", "Beyoğlu", "បេយូលូ", 41.0428, 28.9674],
  ["R2529081", "Rome", "រ៉ូម", "Trastevere", "ត្រាសតេវេរេ", 41.8912, 12.4668],
  ["R11960504", "Amsterdam", "អាំស្ទែរដាំ", "Centrum", "កណ្ដាលក្រុង", 52.3733, 4.9037],
  ["R3765380", "Barcelona", "បាសេឡូណា", "Ciutat Vella", "ទីក្រុងចាស់", 41.375, 2.1813],
  ["R3008998", "Barcelona", "បាសេឡូណា", "Eixample", "អេឆាំប្លា", 41.3935, 2.1644],
  ["R356761", "Madrid", "ម៉ាឌ្រីដ", "Centro", "កណ្ដាលក្រុង", 40.4178, -3.7067],
  ["R6427496", "Lisbon", "លីសបោន", "Santa Maria Maior", "សាន់តាម៉ារីយ៉ាម៉ាយ័រ", 38.7127, -9.1328],
  ["R1990592", "Vienna", "វីយ៉ែន", "Innere Stadt", "ទីក្រុងខាងក្នុង", 48.209, 16.3701],
  ["R16566", "Berlin", "ប៊ែរឡាំង", "Mitte", "មីតធើ", 52.5222, 13.3977],
  ["R15107966", "Prague", "ប្រាក", "Prague 1", "ប្រាកទី១", 50.0855, 14.4114],
  ["R1606103", "Budapest", "ប៊ុយដាប៉ែស", "5th District", "សង្កាត់ទី៥", 47.5002, 19.0519],
  ["R5695398", "Stockholm", "ស្តុកខុល", "Gamla stan", "ទីក្រុងចាស់", 59.3249, 18.0719],
  ["R8341994", "Edinburgh", "អេឌីនបឺក", "Old Town", "ទីក្រុងចាស់", 55.9512, -3.1818],
  ["R9833255", "Chicago", "ឈីកាហ្គោ", "The Loop", "ឡូប", 41.879, -87.6204],
  ["R4033663", "Boston", "បូស្តុន", "Back Bay", "បេកបេយ៍", 42.3505, -71.0808],
  ["R11674025", "Vancouver", "វ៉ាន់កូវើ", "Downtown", "កណ្ដាលក្រុង", 49.283, -123.1181],
  [
    "R16865226",
    "Mexico City",
    "ម៉ិកស៊ិកស៊ីធី",
    "Centro Histórico",
    "កណ្ដាលក្រុងប្រវត្តិសាស្ត្រ",
    19.434,
    -99.1368,
  ],
  ["R5514744", "Rio de Janeiro", "រីយ៉ូ", "Copacabana", "កូប៉ាកាបាណា", -22.9726, -43.1837],
  ["R2731081", "São Paulo", "សៅប៉ូឡូ", "Sé", "សេ", -23.5462, -46.6319],
  ["R2223069", "Buenos Aires", "ប៊ុយណូស៊ែរ", "San Telmo", "សាន់តែលម៉ូ", -34.6225, -58.3702],
  ["R5489824", "Havana", "ឡាហាវ៉ាន", "Old Havana", "ឡាហាវ៉ានចាស់", 23.1288, -82.3552],
  ["R2034619", "Cape Town", "ខេបថោន", "City Centre", "កណ្ដាលក្រុង", -33.922, 18.4236],
];

export const FAMOUS: Famous[] = ROWS.map(([area, city, cityKm, name, nameKm, lat, lon]) => ({
  area,
  city,
  cityKm,
  name,
  nameKm,
  lat,
  lon,
}));

/** As the title of its map: "7th Arrondissement, Paris"; at home the district says enough. */
export const spotOfFamous = (place: Famous): Spot => {
  const home = place.area.startsWith("KH");
  return {
    ...place,
    name: home ? place.name : `${place.name}, ${place.city}`,
    nameKm: home ? place.nameKm : `${place.nameKm} ${place.cityKm}`,
  };
};

const ready = new Set(FAMOUS.map(({ area }) => area));
export const isReady = (area: string) => ready.has(area);
export const packUrl = (area: string) => `/cities/${area}.bin`;

const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

/**
 * Those whose city or own name starts with what was typed, or holds it as a
 * later word; with `whole`, only those named exactly so.
 */
export function famousLike(text: string, limit = 5, whole = false): Famous[] {
  const wanted = fold(text);
  if (!wanted) return [];
  const rank = (name: string) => {
    if (whole) return fold(name) === wanted ? 0 : 9;
    const at = fold(name).indexOf(wanted);
    return at === 0 ? 0 : at > 0 && /[\s-]/.test(fold(name)[at - 1]) ? 1 : 9;
  };
  return FAMOUS.map((place) => ({
    place,
    rank: Math.min(
      ...[place.city, place.cityKm, place.name, place.nameKm].map((name) => rank(name)),
    ),
  }))
    .filter(({ rank }) => rank < 9)
    .sort((a, b) => a.rank - b.rank)
    .slice(0, limit)
    .map(({ place }) => place);
}
