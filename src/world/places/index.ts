/** Everything built by hand or by rule: ground stamps first, then geometry. Order matters: stamps, terrain, plants, stone. */
import { CURTAIN, BRIDGE } from '../layout/layout';
import { keepOut, paintCobble, stamp } from '../layout/biome';
import { Euler, Quaternion, Vector3 } from 'three';
import { Mesher } from '../build/mesher';
import { curtainDistance } from '../terrain/height';
import { heightAt, slopeAt } from '../terrain/height';
import { rand2 } from '../core/noise';
import { HERO_ROCKS } from '../veg/scatter';
import { HERO_TREES } from '../veg/trees';
import type { ColliderDesc } from '../../core/contracts';
import { HOUSES } from '../layout/village';
import { buildVillage, villageGround } from './village';
import { modelColliders, type Placed } from './models';
import { ARCHIVE, GATE, HALL, KEEP, buildCastle } from './castle';

let done = false;
export function prepareGround(): void {
  if (done) return; done = true;
  castleGround(); villageGround();
}
function castleGround(): void {
  // courtyard: cobbled ways, grass between them
  for (let x = -70; x <= 72; x += 1) for (let z = -252; z <= -132; z += 1) { const d = curtainDistance(x, z); if (d < 3) stamp(keepOut, x, z, 0.6, 0.6, 0, 0.8, d < -6 ? 90 : 255); }
  const way = (ax: number, az: number, bx: number, bz: number, w: number) => { const l = Math.hypot(bx - ax, bz - az), n = Math.ceil(l / 1.5); for (let i = 0; i <= n; i++) { const t = i / n; stamp(paintCobble, ax + (bx - ax) * t, az + (bz - az) * t, w, w, 0, 1.4, 255, true); stamp(keepOut, ax + (bx - ax) * t, az + (bz - az) * t, w, w, 0, 0.8, 255, true); } };
  way(GATE.x, GATE.z, -18, -182, 3); way(-18, -182, 24, -192, 2.6); way(-18, -182, HALL.x + 8.6, HALL.z - 9, 2.4); way(-18, -182, ARCHIVE.x + 1, ARCHIVE.z + 9, 2.4); way(24, -190, 72, -184, 2.2); stamp(paintCobble, -16, -184, 9, 9, 0, 3, 255, true);
  for (const [x, z, hx, hz, a] of [[HALL.x, HALL.z, HALL.len / 2 + 1, HALL.w / 2 + 1, 0], [KEEP.x, KEEP.z, 11, 11, 0], [ARCHIVE.x, ARCHIVE.z, ARCHIVE.len / 2 + 1, ARCHIVE.w / 2 + 1, ARCHIVE.yaw]]) stamp(keepOut, x, z, hx, hz, a, 0.5);
  { const n = 40; for (let i = 0; i <= n; i++) { const t = i / n; stamp(keepOut, BRIDGE.ax + (BRIDGE.bx - BRIDGE.ax) * t, BRIDGE.az + (BRIDGE.bz - BRIDGE.az) * t, 5, 5, 0, 1, 255, true); } }
  // crag: rock faces set into the slope below the walls, then pines at its foot
  const P = CURTAIN; let k = 0;
  for (let e = 0; e < P.length; e++) {
    const a = P[e], b = P[(e + 1) % P.length], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), nx = dz / l, nz = -dx / l; const out = curtainDistance((a[0] + b[0]) / 2 + nx * 2, (a[1] + b[1]) / 2 + nz * 2) > 0 ? 1 : -1;
    for (let s = 4; s < l; s += 8.5) for (const d of [7, 14, 22, 31]) {
      k++; const r = rand2(k, e, 77), r2 = rand2(k, e, 79), t = s + (r - 0.5) * 5, D = d + (r2 - 0.5) * 5, x = a[0] + (dx / l) * t + nx * out * D, z = a[1] + (dz / l) * t + nz * out * D, y = heightAt(x, z), sl = slopeAt(x, z, 3); if (y < 1 || y > 47) continue;
      if (Math.abs(z - (-171 + (x + 63) * -0.32)) < 8 && x < -50) continue; const yaw = Math.atan2(nx * out, nz * out) + (r - 0.5) * 0.9;
      if (sl > 0.85 && r2 > 0.12) onSlope(r < 0.36 ? 'cliff_a' : r < 0.66 ? 'cliff_b' : 'cliff_c', x, z, 0.75 + 0.55 * r2, (r - 0.5) * 0.7);
      else if (sl < 0.95 && r < 0.75 && y > 2) HERO_TREES.push({ x, z, k: r < 0.3 ? 'fir_a' : r < 0.5 ? 'fir_b' : r < 0.65 ? 'pine_b' : 'oak_b', s: 0.7 + 0.5 * r2 });
    }
  }
  HERO_TREES.push({ x: -30, z: -196, k: 'oak_a', s: 1.15, yaw: 1 }, { x: 14, z: -176, k: 'elm_a', s: 0.9 }, { x: 50, z: -172, k: 'oak_b', s: 0.9 }, { x: -44, z: -160, k: 'fir_b', s: 0.7 }, { x: 52, z: -212, k: 'fir_a', s: 0.75 }, { x: 45, z: -220, k: 'elm_a', s: 0.8 });
}
const SHELL: Record<string, [number, number]> = { cliff_a: [10.5, 5.2], cliff_b: [7.2, 6.6], cliff_c: [5, 4.4] };
/** Lays a scanned rock face into a slope: its plane follows the ground, its rim stays buried. */
export function onSlope(id: string, x: number, z: number, s: number, turn = 0): void {
  const e = 4, gx = (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e), gz = (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e), g = Math.hypot(gx, gz) || 1e-3, yaw = Math.atan2(-gx, -gz), tilt = -(Math.PI / 2 - Math.atan(g)), [h, d] = SHELL[id];
  const q = new Quaternion().setFromEuler(new Euler(tilt, yaw, turn, 'YXZ')), c = new Vector3(0, h / 2, 0).applyQuaternion(q).multiplyScalar(s), n = new Vector3(0, 0, 1).applyQuaternion(q).multiplyScalar(-d * 0.12 * s);
  // no rim may stand clear of the ground
  let clear = 0; const w = { cliff_a: 10.2, cliff_b: 20.2, cliff_c: 8.3 }[id]!; for (let i = -2; i <= 2; i++) for (let j = 0; j <= 4; j++) { if (Math.abs(i) < 2 && j > 0 && j < 4) continue; const v = new Vector3((i / 4) * w, (j / 4) * h, -d * 0.35).applyQuaternion(q).multiplyScalar(s); clear = Math.max(clear, heightClear(x - c.x + n.x + v.x, heightAt(x, z) - c.y + n.y + v.y, z - c.z + n.z + v.z)); }
  if (clear > 3) return; n.addScaledVector(new Vector3(0, 0, 1).applyQuaternion(q), -clear * 0.8);
  HERO_ROCKS.push({ id, x: x - c.x + n.x, y: heightAt(x, z) - c.y + n.y, z: z - c.z + n.z, s, yaw, tilt: [tilt, turn], solid: false });
}
const heightClear = (x: number, y: number, z: number) => Math.max(0, y - heightAt(x, z));
let solid: Mesher | null = null;
/** Outdoor architecture, also the source of its colliders. */
export function outdoor(): Mesher { if (!solid) { prepareGround(); solid = new Mesher(); buildCastle(solid); buildVillage(solid); } return solid; }
/** Limewash of the houses, one after the other. */
const LIME: [number, number, number][] = [[1.05, 1.0, 0.92], [1.08, 0.94, 0.76], [1.0, 1.02, 1.0], [1.08, 0.86, 0.76], [0.96, 0.98, 0.9], [1.1, 1.02, 0.86]];
/** Finished models standing outdoors. */
export function placed(): Placed[] { prepareGround(); return HOUSES.map((h, i) => ({ id: h.id, x: h.x, y: heightAt(h.x, h.z), z: h.z, yaw: h.yaw, tint: LIME[(i * 5 + 1) % LIME.length] })); }
export function placeColliders(): ColliderDesc[] { return [...outdoor().colliders, ...modelColliders(placed())]; }
