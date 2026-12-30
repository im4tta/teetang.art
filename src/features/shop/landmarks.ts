/**
 * Well-known places as 3D models of our own, made after photographs of them. Where they stand,
 * their outlines and the way they face are from OpenStreetMap; heights are the published ones
 * where there are any.
 */
import { angkorWat, bayon } from "./angkor";
import { arc, centralMarket, peacePalace, postOffice, stadium, station } from "./city";
import { independence } from "./independence";
import type { Landmark } from "./khmer";
import { friendship, shakyamuni, sihanouk, winWin } from "./memorials";
import { museum, ounalom, silverPagoda, throneHall, watPhnom } from "./palace";
import { crab, durian, goldenLions, taDambong } from "./statues";
import { canadia, naga2, nagaWorld, sorya, theBridge, vattanac } from "./towers";

export const LANDMARKS: Landmark[] = [
  {
    name: "Independence Monument",
    lon: 104.928188,
    lat: 11.556437,
    clear: [[0, 0, 15]],
    floodlit: true,
    build: independence,
  },
  {
    name: "Wat Phnom",
    lon: 104.92321,
    lat: 11.576103,
    clear: [[14, 4, 15]],
    floodlit: true,
    build: watPhnom,
  },
  {
    name: "Central Market",
    lon: 104.92108,
    lat: 11.569586,
    clear: [
      [-7, 0, 25],
      [-17, 51, 16],
      [44, 10, 20],
      [3, -51, 16],
      [-58, -10, 20],
    ],
    floodlit: true,
    build: centralMarket,
  },
  {
    name: "Vattanac Capital",
    lon: 104.9189,
    lat: 11.5734,
    clear: [
      [-13, 10, 40],
      [43, 18, 20],
    ],
    build: vattanac,
  },
  { name: "Canadia Tower", lon: 104.9187, lat: 11.5722, clear: [[-9, -5, 30]], build: canadia },
  {
    name: "Throne Hall",
    lon: 104.930812,
    lat: 11.563642,
    clear: [[-6, -4, 18]],
    floodlit: true,
    build: throneHall,
  },
  {
    name: "Silver Pagoda",
    lon: 104.931707,
    lat: 11.562496,
    clear: [[0, 0, 14]],
    floodlit: true,
    build: silverPagoda,
  },
  {
    name: "National Museum",
    lon: 104.929293,
    lat: 11.565461,
    clear: [
      [-33, -8, 22],
      [-2, 8, 24],
    ],
    floodlit: true,
    build: museum,
  },
  {
    name: "Olympic Stadium",
    lon: 104.9122,
    lat: 11.5584,
    clear: [
      [0, -5, 60],
      [-125, -11, 45],
    ],
    build: stadium,
  },
  {
    name: "Angkor Wat",
    lon: 103.8667,
    lat: 13.4125,
    clear: [
      [12, -4, 125],
      [-131, -4, 12],
    ],
    build: angkorWat,
  },
  {
    name: "Norodom Sihanouk Memorial",
    lon: 104.93004,
    lat: 11.55649,
    clear: [[-4.5, 1.5, 6]],
    floodlit: true,
    build: sihanouk,
  },
  {
    name: "Phnom Penh Railway Station",
    lon: 104.9163,
    lat: 11.5725,
    clear: [[66, 3, 16]],
    floodlit: true,
    build: station,
  },
  {
    name: "Central Post Office",
    lon: 104.925646,
    lat: 11.575209,
    clear: [[-13, 9, 15]],
    floodlit: true,
    build: postOffice,
  },
  {
    name: "Wat Ounalom",
    lon: 104.929637,
    lat: 11.567946,
    clear: [[24, 8, 10]],
    floodlit: true,
    build: ounalom,
  },
  {
    name: "Cambodia-Vietnam Friendship Monument",
    lon: 104.93277,
    lat: 11.558702,
    clear: [[0, 0, 6]],
    floodlit: true,
    build: friendship,
  },
  {
    name: "NagaWorld",
    lon: 104.9369,
    lat: 11.555801,
    clear: [[2, -30, 40]],
    floodlit: true,
    build: nagaWorld,
  },
  {
    name: "NagaWorld 2",
    lon: 104.934669,
    lat: 11.555916,
    clear: [
      [-6, -20, 22],
      [18, -37, 12],
    ],
    build: naga2,
  },
  {
    name: "Arc de Triomphe, Koh Pich",
    lon: 104.940333,
    lat: 11.544753,
    // The second is a sliver that the map has inside the arch's own base.
    clear: [
      [0, 2, 20],
      [-8, -21, 8],
    ],
    floodlit: true,
    build: arc,
  },
  { name: "Sorya Mall", lon: 104.920898, lat: 11.567515, clear: [[6, 38, 24]], build: sorya },
  { name: "The Bridge", lon: 104.936144, lat: 11.552101, clear: [[26, -16, 24]], build: theBridge },
  {
    name: "Peace Palace",
    lon: 104.914911,
    lat: 11.570432,
    clear: [[0, 3, 25]],
    floodlit: true,
    build: peacePalace,
  },
  {
    name: "Preah Shakyamuni Stupa",
    lon: 104.917599,
    lat: 11.57266,
    clear: [[0, 0, 6]],
    floodlit: true,
    build: shakyamuni,
  },
  {
    name: "Win-Win Memorial",
    lon: 104.885257,
    lat: 11.678646,
    clear: [[0, 0, 50]],
    floodlit: true,
    build: winWin,
  },
  {
    name: "Bayon",
    lon: 103.859366,
    lat: 13.4412,
    clear: [
      [-50, 2, 62],
      [74, 6, 25],
      [0, -34, 6],
      [-3, 48, 6],
    ],
    build: bayon,
  },
  {
    name: "Golden Lions",
    lon: 103.523644,
    lat: 10.610637,
    clear: [],
    floodlit: true,
    build: goldenLions,
  },
  {
    name: "Kampot Durian",
    lon: 104.181515,
    lat: 10.610601,
    clear: [],
    floodlit: true,
    build: durian,
  },
  { name: "Kep Crab", lon: 104.29935, lat: 10.476429, clear: [], floodlit: true, build: crab },
  {
    name: "Lok Ta Dambong",
    lon: 103.208501,
    lat: 13.090639,
    clear: [],
    floodlit: true,
    build: taDambong,
  },
];
