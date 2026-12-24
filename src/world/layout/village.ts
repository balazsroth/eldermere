/** Mereford: which house stands where. Yaw turns the front door (local +z) to the street. */
import type { Pad } from './layout';
export interface House { id: string; x: number; z: number; yaw: number; hx: number; hz: number }
export const SQUARE = { x: -212, z: 170 };
export const PIER = { ax: -166, az: 125.5, bx: -128, bz: 105, y: 1.15, w: 1.6 };
const to = (x: number, z: number, tx: number, tz: number) => Math.atan2(tx - x, tz - z);
const H = (id: string, x: number, z: number, tx: number, tz: number, hx: number, hz: number): House => ({ id, x, z, yaw: to(x, z, tx, tz), hx, hz });
export const HOUSES: readonly House[] = [
  H('inn', -224, 149, -215, 166, 6.9, 4.6), H('smithy', -236, 178, -215, 171, 6.4, 3.8), H('chapel', -236, 113, -208, 108, 4.7, 6.9),
  H('house_d', -243, 162, -215, 168, 4.9, 4), H('house_c', -218, 193, -213, 172, 2.9, 4.1), H('house_a', -203, 192, -211, 172, 3.8, 3.3),
  // the quay row looks at the water
  H('house_b', -188, 152, -160, 137, 5.7, 2.9), H('house_e', -181, 170, -150, 156, 5.8, 3), H('house_c', -178, 187, -150, 172, 2.9, 4.1),
  // north road
  H('house_a', -193, 122, -203, 122, 3.8, 3.3), H('house_e', -194, 104, -205, 103, 5.8, 3), H('house_b', -219, 92, -207, 90, 5.7, 2.9), H('house_d', -196, 84, -207, 87, 4.9, 4),
  // south road
  H('house_b', -223, 213, -211, 210, 5.7, 2.9), H('house_d', -198, 215, -209, 218, 4.9, 4), H('house_e', -217, 232, -204, 230, 5.8, 3),
  // the lane to the farm
  H('house_a', -256, 187, -256, 176, 3.8, 3.3), H('house_c', -263, 165, -262, 176, 2.9, 4.1), H('house_e', -277, 190, -279, 180, 5.8, 3), H('house_b', -340, 130, -350, 128, 5.7, 2.9),
];
export const HOUSE_PADS: Pad[] = HOUSES.map((h) => ({ x: h.x, z: h.z, hx: h.hx + 1.3, hz: h.hz + 1.6, yaw: h.yaw, h: 'auto', fade: 4.5 }));
/** From the local frame of a house to the world. */
export const local = (h: { x: number; z: number; yaw: number }, lx: number, lz: number): [number, number] => { const c = Math.cos(h.yaw), s = Math.sin(h.yaw); return [h.x + lx * c + lz * s, h.z - lx * s + lz * c]; };
