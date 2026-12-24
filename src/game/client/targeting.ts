/** Who is meant: soft lock under the crosshair, hard lock on a key, and the point the crosshair touches. */
import { sweepCapsule, wrap, yawOf } from '../sim/math';
import type { Aim } from '../sim/types';
import type { CameraRig } from './camera';
import type { TargetView, Vec } from './fighter';
import type { Physics } from './physics';

export class Targeting {
  soft: TargetView | null = null; hard: string | null = null; aim: Aim = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 1 }; point: Vec = { x: 0, y: 0, z: 0 };
  /** Something hostile lies exactly under the crosshair. */ exact: TargetView | null = null;
  private lostAt = 0; private seen = new Map<string, { at: number; ok: boolean }>(); private flick = 0;
  constructor(private ph: Physics) {}
  get target(): string | null { return this.hard ?? this.soft?.id ?? null; }

  private visible(b: Vec, t: TargetView, now: number): boolean {
    const s = this.seen.get(t.id); if (s && now - s.at < 0.2) return s.ok;
    const ok = this.ph.sight(b.x, b.y + 1.45, b.z, t.x, t.y + t.height * 0.7, t.z); this.seen.set(t.id, { at: now, ok }); if (this.seen.size > 80) this.seen.clear(); return ok;
  }
  update(now: number, b: Vec & { height: number }, cam: CameraRig, list: TargetView[], o: { ranged: boolean; reach: number; aiming: boolean; mx: number; mz: number; lookDx: number }): void {
    const f = cam.forward, p = cam.position;
    // ---- crosshair: start beyond the own body so that nothing behind it gets in the way
    const skip = Math.max(0.5, (b.x - p.x) * f.x + (b.y + b.height * 0.8 - p.y) * f.y + (b.z - p.z) * f.z), far = 70, sx = p.x + f.x * skip, sy = p.y + f.y * skip, sz = p.z + f.z * skip, ex = p.x + f.x * far, ey = p.y + f.y * far, ez = p.z + f.z * far;
    let k = this.ph.ray(sx, sy, sz, ex, ey, ez); this.exact = null;
    for (const t of list) { const h = sweepCapsule(sx, sy, sz, ex, ey, ez, t.x, t.y, t.z, t.height, t.radius + 0.12); if (h >= 0 && h < k) { k = h; this.exact = t; } }
    this.point.x = sx + (ex - sx) * k; this.point.y = sy + (ey - sy) * k; this.point.z = sz + (ez - sz) * k;
    if (k >= 1) { // Looking at the sky: areas go to the ground ahead.
      const r = 22; this.point.x = b.x + f.x * r; this.point.z = b.z + f.z * r; this.point.y = Math.max(b.y - 3, Math.min(b.y + 12, b.y + b.height * 0.8 + f.y * r)); }
    const hx = b.x, hy = b.y + b.height * 0.8, hz = b.z, dx = this.point.x - hx, dy = this.point.y - hy, dz = this.point.z - hz, l = Math.hypot(dx, dy, dz) || 1;
    this.aim = { x: hx, y: hy, z: hz, dx: l > 1 ? dx / l : f.x, dy: l > 1 ? dy / l : f.y, dz: l > 1 ? dz / l : f.z };

    // ---- hard lock
    if (this.hard) {
      const t = list.find((q) => q.id === this.hard);
      if (!t) { const next = this.best(now, b, cam, list, 14, 2.2, o); this.hard = next?.id ?? null; }
      else { const d = Math.hypot(t.x - b.x, t.z - b.z); if (d < 34 && this.visible(b, t, now)) this.lostAt = now; else if (now - this.lostAt > 2.5 || d > 40) this.hard = null; }
      // A quick flick of the view hands the lock to the neighbour on that side.
      this.flick = this.flick * 0.8 + o.lookDx;
      if (Math.abs(this.flick) > 0.22 && this.hard) { this.next(now, b, cam, list, Math.sign(this.flick)); this.flick = 0; }
    }
    // ---- soft lock: near the crosshair, or in the direction the player walks for blades
    this.soft = o.aiming ? this.exact : this.exact && Math.hypot(this.exact.x - b.x, this.exact.z - b.z) < o.reach + 4 ? this.exact : this.best(now, b, cam, list, o.reach, o.ranged ? 0.42 : 1.15, o);
  }
  private best(now: number, b: Vec, cam: CameraRig, list: TargetView[], reach: number, cone: number, o: { ranged: boolean; mx: number; mz: number }): TargetView | null {
    let out: TargetView | null = null, bs = Infinity;
    for (const t of list) {
      const dx = t.x - b.x, dz = t.z - b.z, d = Math.hypot(dx, dz) - t.radius; if (d > reach) continue;
      const w = yawOf(dx, dz); let a = Math.abs(wrap(w - cam.yaw)); if (!o.ranged && Math.hypot(o.mx, o.mz) > 0.3) a = Math.min(a * 1.1, Math.abs(wrap(w - yawOf(o.mx, o.mz))));
      if (d < 1.6 && !o.ranged) a *= 0.5; if (a > cone) continue;
      const s = d * (o.ranged ? 0.25 : 0.8) + a * (o.ranged ? 16 : 5) - (t.id === this.soft?.id ? 1 : 0); if (s < bs && this.visible(b, t, now)) { bs = s; out = t; }
    }
    return out;
  }
  toggle(now: number, b: Vec, cam: CameraRig, list: TargetView[]): boolean {
    if (this.hard) { this.hard = null; return false; }
    const t = this.exact ?? this.best(now, b, cam, list, 28, 1.3, { ranged: true, mx: 0, mz: 0 }); this.hard = t?.id ?? null; this.lostAt = now; return !!t;
  }
  next(now: number, b: Vec, cam: CameraRig, list: TargetView[], dir: number): void {
    const cur = list.find((t) => t.id === this.hard), base = cur ? yawOf(cur.x - b.x, cur.z - b.z) : cam.yaw; let out: TargetView | null = null, bs = 9;
    // Looking right turns the yaw toward smaller angles.
    for (const t of list) { if (t.id === this.hard || Math.hypot(t.x - b.x, t.z - b.z) > 28) continue; const a = wrap(yawOf(t.x - b.x, t.z - b.z) - base) * -dir; if (a > 0.02 && a < bs && this.visible(b, t, now)) { bs = a; out = t; } }
    if (out) { this.hard = out.id; this.lostAt = now; }
  }
}
