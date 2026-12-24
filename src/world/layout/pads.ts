import type { Pad } from './layout';
import { HOUSE_PADS, SQUARE } from './village';
/** Ground levelled for buildings and squares, applied after the roads, in order. */
export const PADS: readonly Pad[] = [
  { x: -128, z: -150, r: 5, h: 46.6, fade: 5 },
  { x: SQUARE.x, z: SQUARE.z, r: 11, h: 'auto', fade: 9 },
  ...HOUSE_PADS,
  // arena floor, forecourt of the crypt, clearing of the forest shrine, camp, ring of stones
  { x: 360, z: 350, r: 27, h: 24, fade: 10 }, { x: 235, z: -259, r: 8, h: 41, fade: 6 }, { x: -310, z: -90, r: 9, h: 25.4, fade: 8 }, { x: 190, z: 265, r: 16, h: 16.6, fade: 12 }, { x: 290, z: -30, r: 17, h: 39, fade: 10 },
];
