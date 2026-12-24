/**
 * The map: places, roads, stream, building ground. Plain data shared by terrain, vegetation, architecture,
 * markers and tests. Metres; x east, z south (north is -z). Yaw 0 faces +z.
 */
import type { Place, PlaceId } from '../../core/contracts';

export const SIZE = 1024;
export const HALF = 512;
export const WATER = 0;

export const PLACES: readonly Place[] = [
  { id: 'lake', name: { hu: 'Eldermere tava', en: 'Lake Eldermere' }, x: 0, z: 50, radius: 170 },
  { id: 'mereford', name: { hu: 'Mereford', en: 'Mereford' }, x: -215, z: 165, radius: 75 },
  { id: 'castle', name: { hu: 'Eldermere vára', en: 'Castle Eldermere' }, x: 0, z: -190, radius: 85 },
  { id: 'whisperwood', name: { hu: 'Suttogó-erdő', en: 'Whisperwood' }, x: -310, z: -90, radius: 130 },
  { id: 'caerVael', name: { hu: 'Caer Vael', en: 'Caer Vael' }, x: 290, z: -30, radius: 75 },
  { id: 'banditCamp', name: { hu: 'Banditák tábora', en: 'Bandit Camp' }, x: 190, z: 265, radius: 50 },
  { id: 'crypt', name: { hu: 'Az Elsüllyedt Kripta', en: 'The Sunken Crypt' }, x: 235, z: -285, radius: 40 },
  { id: 'arena', name: { hu: 'A Gyűrű', en: 'The Ring' }, x: 360, z: 350, radius: 45 },
];
export const place = (id: PlaceId): Place => PLACES.find((p) => p.id === id)!;

export type P2 = readonly [number, number];
export interface Road {
  id: string; pts: readonly P2[]; /** half width of the driven surface */ w: number;
  /** 0 = beaten earth, 1 = cobbled */ paved: number;
  /** Fixed heights at the first / last point. */ h0?: number; h1?: number;
  /** Half width over which the ground is graded next to it. */ shoulder: number;
}

export const CASTLE_Y = 48;
export const BRIDGE = { ax: -130, az: -149, bx: -64, bz: -170, y: 46.6, w: 3.5 } as const;

export const ROADS: readonly Road[] = [
  { id: 'lakeroad', w: 2.6, paved: 0.35, shoulder: 9, h0: 3.6, h1: BRIDGE.y,
    pts: [[-204, 138], [-203, 118], [-207, 88], [-216, 50], [-213, 8], [-196, -32], [-176, -72], [-166, -108], [-150, -138], [BRIDGE.ax, BRIDGE.az]] },
  { id: 'forestroad', w: 1.7, paved: 0, shoulder: 6,
    pts: [[-213, 8], [-240, -14], [-268, -34], [-286, -62], [-306, -84]] },
  { id: 'southroad', w: 2.4, paved: 0.2, shoulder: 8,
    pts: [[-212, 206], [-203, 232], [-168, 262], [-100, 284], [-20, 296], [55, 292], [100, 300], [150, 334], [215, 346], [280, 346], [318, 350]] },
  { id: 'camproad', w: 1.8, paved: 0, shoulder: 6, pts: [[55, 292], [92, 278], [122, 268], [146, 264]] },
  { id: 'ruinsroad', w: 2.1, paved: 0.1, shoulder: 7,
    pts: [[280, 346], [286, 310], [276, 262], [262, 205], [258, 150], [250, 95], [262, 48], [280, 18], [288, -4]] },
  { id: 'cryptroad', w: 1.7, paved: 0, shoulder: 6,
    pts: [[294, -72], [294, -112], [280, -158], [262, -198], [244, -232], [235, -262]] },
  { id: 'posternroad', w: 1.7, paved: 0.1, shoulder: 6, h0: CASTLE_Y,
    pts: [[70, -186], [92, -186], [116, -178], [144, -184], [170, -206], [204, -222], [244, -232]] },
  { id: 'farmroad', w: 1.8, paved: 0, shoulder: 6, pts: [[-262, 176], [-292, 182], [-322, 170], [-346, 148], [-352, 118]] },
];

/** Stream from the northern peaks, over the fall beside the castle, through the gorge into the mere. */
export const STREAM: readonly P2[] = [
  [-60, -508], [-78, -462], [-100, -412], [-122, -362], [-116, -318], [-104, -284], [-100, -266], [-98, -246], [-97, -214], [-100, -178], [-93, -142], [-83, -110], [-70, -82], [-56, -58],
];
export const FALL = { x: -100, z: -264, top: 52, bottom: 11.5 } as const;

/** Curtain wall of the castle (corner towers), clockwise from the tower south of the gate. */
export const CURTAIN: readonly P2[] = [
  [-60, -152], [-24, -136], [30, -137], [62, -158], [68, -204], [38, -240], [-14, -246], [-52, -226], [-66, -190],
];

/** Ground graded flat: discs or rotated rectangles. */
export interface Pad { x: number; z: number; r?: number; hx?: number; hz?: number; yaw?: number; h: number | 'auto'; fade: number }

export const MEREFORD_SHORE = { nx: -0.8823529411764706, nz: 0.4705882352941176 } as const;
