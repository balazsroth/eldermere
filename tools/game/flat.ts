/** An endless meadow with the real place names: the world of the unit tests. The crypt is a flat hall at y = -300. */
import type { Place, PlaceId } from '../../src/core/contracts';
import type { SimEnv } from '../../src/game/sim/env';

const P = (id: PlaceId, x: number, z: number, radius: number): Place => ({ id, name: { hu: id, en: id }, x, z, radius });
export const PLACES: Place[] = [P('lake', 0, 50, 170), P('mereford', -215, 165, 75), P('castle', 0, -190, 85), P('whisperwood', -310, -90, 130), P('caerVael', 290, -30, 75), P('banditCamp', 190, 265, 50), P('crypt', 235, -285, 40), P('arena', 360, 350, 45)];
export class FlatEnv implements SimEnv {
  readonly waterLevel = -20; readonly places = PLACES;
  /** Optional walls as circles. */ constructor(readonly pillars: { x: number; z: number; r: number }[] = []) {}
  floor(_x: number, _z: number, y: number): number | null { return y < -100 ? -300 : 0; }
  private hit(ax: number, az: number, bx: number, bz: number, r: number): number {
    let best = 1;
    for (const p of this.pillars) { const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz, t = l2 ? Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.z - az) * dz) / l2)) : 0; if (Math.hypot(ax + dx * t - p.x, az + dz * t - p.z) < p.r + r) best = Math.min(best, t * 0.98); }
    return best;
  }
  clear(ax: number, _ay: number, az: number, bx: number, _by: number, bz: number, r: number): boolean { return this.hit(ax, az, bx, bz, r) >= 1; }
  sight(ax: number, _ay: number, az: number, bx: number, _by: number, bz: number): boolean { return this.hit(ax, az, bx, bz, 0) >= 1; }
  ray(ax: number, ay: number, az: number, bx: number, by: number, bz: number): number { const f = ay < -100 ? -300 : 0, g = by < f ? (ay - f) / (ay - by) : 1; return Math.min(g, this.hit(ax, az, bx, bz, 0)); }
  marker(): null { return null; }
}
