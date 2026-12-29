import type { Pt } from "./streets";

/** Parks, clubhouses and surroundings, measured from the two plans and converted to map units. */
const a = (x: number, y: number): Pt => [+(x * 0.555 + 22.7).toFixed(1), +(y * 0.555 + 74.8).toFixed(1)];
const b = (x: number, y: number): Pt => [+(x * 0.708 + 30.7).toFixed(1), +(y * 0.708 + 549.1).toFixed(1)];

export const PARKS: { name: string; points: Pt[] }[] = [
  { name: "West pocket park", points: [a(205, 340), a(262, 390), a(300, 402), a(400, 480), a(530, 655), a(700, 785), a(820, 838), a(290, 846), a(288, 400), a(205, 392)] },
  { name: "Green spine", points: [a(715, 462), a(810, 440), a(812, 535), a(1000, 568), a(1380, 625), a(1400, 540), a(1436, 545), a(1432, 640), a(1722, 660), a(1732, 565), a(1772, 575), a(1762, 670), a(1700, 706), a(1425, 690), a(1420, 780), a(1392, 780), a(1392, 640), a(1180, 640), a(1175, 750), a(1240, 750), a(1240, 650), a(1000, 615), a(840, 575), a(715, 492)] },
  { name: "Central Park", points: [a(975, 885), a(1370, 930), a(1650, 962), a(2020, 985), a(2146, 990), a(2146, 1120), [1160, 681], [986, 681], [845, 694], [700, 712], [632, 716], [478, 700], a(948, 1108)] },
  { name: "Tennis park", points: [b(228, 217), b(400, 203), b(645, 200), b(730, 200), b(732, 245), b(620, 266), b(470, 296), b(420, 308), b(330, 309), b(240, 302)] },
  { name: "Small pocket park", points: [b(505, 422), b(560, 406), b(640, 392), b(648, 455), b(600, 462), b(520, 448)] },
  { name: "East pocket park", points: [b(836, 452), b(1010, 440), b(1200, 410), b(1372, 400), b(1376, 520), b(1440, 535), b(1370, 526), b(1240, 488), b(1080, 448), b(990, 436), b(925, 444), b(930, 505), b(815, 500)] },
  { name: "Eastern green strip", points: [a(2028, 545), a(2088, 545), a(2100, 990), a(2030, 990)] },
];

export const GATE_MARKS = [
  { name: "Caya gate", at: a(1440, 415), size: [26, 14] as const },
  { name: "Caya II gate", at: b(795, 588), size: [24, 12] as const },
];
export const LAWNS: { at: Pt; rx: number; ry: number }[] = [
  { at: a(1092, 1010), rx: 35, ry: 37 },
  { at: a(1530, 1025), rx: 48, ry: 23 },
  { at: a(1935, 1045), rx: 34, ry: 19 },
  { at: a(2078, 1053), rx: 25, ry: 25 },
  { at: a(350, 755), rx: 20, ry: 19 },
  { at: b(345, 258), rx: 47, ry: 27 },
  { at: b(463, 222), rx: 19, ry: 7 },
  { at: b(463, 268), rx: 19, ry: 7 },
  { at: b(575, 428), rx: 26, ry: 8 },
  { at: b(1290, 447), rx: 34, ry: 23 },
  { at: b(1090, 432), rx: 22, ry: 5 },
];
/** Paved rings around the circular lawn and the eastern circle. */
export const RINGS: { at: Pt; r: number; width: number }[] = [
  { at: a(1092, 1010), r: 46, width: 5 },
  { at: a(2078, 1053), r: 30, width: 7 },
  { at: a(1403, 640), r: 9, width: 4 },
];
export const PLAY: { at: Pt; r: number }[] = [
  { at: a(395, 600), r: 15 }, { at: a(450, 680), r: 13 }, { at: a(343, 672), r: 8 }, { at: a(520, 757), r: 14 }, { at: a(580, 786), r: 8 }, { at: b(1195, 425), r: 7 }, { at: b(1187, 458), r: 8 },
];
export const COURTS: { at: Pt; w: number; h: number; rotation: number; kind: "sport" | "tennis" }[] = [
  { at: a(1231, 1017), w: 36, h: 31, rotation: 0, kind: "sport" },
  { at: b(325, 258), w: 19, h: 38, rotation: 32, kind: "tennis" },
  { at: b(374, 258), w: 19, h: 38, rotation: 32, kind: "tennis" },
];
export const STAGE = { at: a(1624, 1031), w: 24, h: 27 };
export const CLUBHOUSES: { name: string; buildings: Pt[][]; pools: { at: Pt; w: number; h: number }[] }[] = [
  { name: "Clubhouse", buildings: [[a(1266, 706), a(1386, 706), a(1386, 757), a(1266, 750)], [a(1352, 668), a(1388, 668), a(1388, 704), a(1352, 704)]], pools: [{ at: a(1310, 654), w: 28, h: 11 }, { at: a(1290, 688), w: 12, h: 11 }] },
  { name: "Clubhouse", buildings: [[b(708, 385), b(826, 362), b(834, 440), b(812, 446), b(804, 408), b(712, 424)]], pools: [{ at: b(753, 434), w: 11, h: 11 }, { at: b(782, 455), w: 20, h: 9 }] },
];
export const ROUNDABOUT = { at: a(655, 150), r: 52 };
/** Simple blocks outside both phases. */
export const NEIGHBOURS: { at: Pt; w: number; h: number; rotation: number }[] = [
  { at: [545, 88], w: 74, h: 38, rotation: 2 }, { at: [735, 88], w: 74, h: 38, rotation: 2 }, { at: [968, 130], w: 52, h: 46, rotation: 24 }, { at: [1200, 110], w: 44, h: 70, rotation: 3 },
  ...[0, 1, 2, 3].map((i) => ({ at: b(130 + i * 165, 640 + i * 24), w: 92, h: 26, rotation: 8 })),
  ...[0, 1, 2, 3].map((i) => ({ at: b(210 + i * 165, 735 + i * 22), w: 92, h: 26, rotation: 8 })),
  { at: b(1015, 785), w: 66, h: 26, rotation: 9 }, { at: b(1140, 810), w: 66, h: 26, rotation: 9 },
  ...[330, 390, 450, 510, 570, 630, 690].map((y) => ({ at: b(1665, y), w: 26, h: 28, rotation: 0 })),
  ...[575, 640, 705, 770].map((y) => ({ at: a(2150, y), w: 24, h: 26, rotation: 0 })),
];
/** Used by the All / Caya / Caya II control: [left, top, right, bottom]. */
export const PHASE_BOUNDS = { all: [20, 110, 1215, 1120], caya: [25, 150, 1165, 705], caya2: [25, 675, 1165, 1110] } as const;
