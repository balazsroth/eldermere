/** Smoothness: following another machine's clock, playing movement back evenly, and limits on how much may arrive. */
import { lerp, lerpAngle } from '../game/sim/math';
import type { Pose } from './motion';

/**
 * Learns how a remote time line runs against the own clock. The quickest recent packets give the offset, the slowest
 * ones tell how long to wait so that (nearly) nobody comes too late.
 */
export class Follower {
  private win: { at: number; off: number }[] = []; private offset = NaN; private last = 0; private checked = -1;
  private best = NaN; private lateNow = 0; /** Smoothed waiting time for stragglers, in seconds. */ late = 0;
  constructor(private maxLate = 0.4) {}
  arrive(remote: number, local: number): void { this.win.push({ at: local, off: remote - local }); if (this.win.length > 240) this.win.shift(); if (Number.isNaN(this.best)) this.measure(local); }
  private measure(local: number): void {
    this.checked = local; while (this.win.length > 8 && this.win[0]!.at < local - 3) this.win.shift(); if (!this.win.length) return;
    const all = this.win.map((w) => w.off), peak = Math.max(...all), fresh = this.win.filter((w) => w.at > local - 0.7).map((w) => w.off);
    // A host that runs slower than real time falls behind steadily: then only the last moments count.
    this.best = fresh.length ? Math.min(peak, Math.max(...fresh) + 0.08) : peak;
    const sorted = all.sort((a, b) => a - b); this.lateNow = Math.max(0, this.best - sorted[Math.floor(sorted.length * 0.04)]!);
  }
  /** The remote time right now. Runs smoothly and never backwards; jumps only when it is far off. */
  now(local: number): number {
    if (Number.isNaN(this.best)) return 0; const dt = Math.max(0, Math.min(0.25, local - this.last)); this.last = local;
    if (local - this.checked > 0.2) this.measure(local);
    const err = this.best - this.offset; if (Number.isNaN(this.offset) || Math.abs(err) > 0.5) { this.offset = this.best; this.late = Math.min(this.maxLate, this.lateNow); }
    else { const k = (Math.abs(err) > 0.12 ? 0.25 : 0.06) * dt; this.offset += Math.max(-k, Math.min(k, err)); }
    // Waiting longer happens quickly, waiting less slowly: a hiccup is seen once, not twice.
    const want = Math.min(this.maxLate, this.lateNow); this.late += Math.max(-0.04 * dt, Math.min(0.35 * dt, want - this.late));
    return local + this.offset;
  }
  get ready(): boolean { return !Number.isNaN(this.best); }
}

/**
 * Pictures appear at even intervals, but the moment at which a frame is computed wanders by milliseconds. This clock moves
 * by the length of the frames and only leans toward the real one; otherwise everybody would tremble.
 */
export class EvenClock {
  t = NaN;
  step(dt: number, real: number): number { const off = real - (this.t + dt); this.t = Math.abs(off) > 0.1 || Number.isNaN(off) ? real : this.t + dt + off * 0.06; return this.t; }
}

/** Movement of a guest as the host plays it back: evenly, one pose per tick, however unevenly the packets came. */
export class MoveBuffer {
  private list: { t: number; pose: Pose }[] = []; private follow = new Follower(0.22);
  push(t: number, local: number, pose: Pose): void {
    const n = this.list.length; if (n && t <= this.list[n - 1]!.t) { if (this.list[n - 1]!.t - t > 5) this.clear(); else return; }
    this.follow.arrive(t, local); this.list.push({ t, pose }); if (this.list.length > 60) this.list.shift();
  }
  /** Where the body is now, or null when nothing new is known. */
  next(local: number): Pose | null {
    const l = this.list; if (!l.length) return null; const t = this.follow.now(local) - this.follow.late - 1 / 30;
    while (l.length > 2 && l[1]!.t <= t) l.shift();
    const a = l[0]!, b = l[1]; if (!b) return a.pose; if (t >= b.t) { this.list = [b]; return b.pose; } if (t <= a.t) return a.pose;
    const k = (t - a.t) / (b.t - a.t), p = a.pose, q = b.pose; if (Math.hypot(q.x - p.x, q.z - p.z) > 6) return p;
    return { x: lerp(p.x, q.x, k), y: lerp(p.y, q.y, k), z: lerp(p.z, q.z, k), yaw: lerpAngle(p.yaw, q.yaw, k), pitch: lerp(p.pitch, q.pitch, k), vx: q.vx, vy: q.vy, vz: q.vz, mv: q.mv };
  }
  clear(): void { this.list = []; this.follow = new Follower(0.22); }
}

/**
 * The host's own body between two pictures. The simulation reads it once per tick, a little early or late each time;
 * sent like that it would tremble on the screens of the others. So it is noted with its time and read back a tick later.
 */
export class Trace {
  private list: { t: number; x: number; y: number; z: number; yaw: number }[] = [];
  note(t: number, p: { x: number; y: number; z: number; yaw: number }): void { const l = this.list[this.list.length - 1]; if (l && t <= l.t) return; if (l && Math.hypot(p.x - l.x, p.z - l.z) + Math.abs(p.y - l.y) > 3) this.list = []; this.list.push({ t, x: p.x, y: p.y, z: p.z, yaw: p.yaw }); if (this.list.length > 40) this.list.shift(); }
  at(t: number): { x: number; y: number; z: number; yaw: number } | null {
    const l = this.list; if (!l.length || t - l[l.length - 1]!.t > 0.3 || t < l[0]!.t) return null; let i = l.length - 1; while (i > 0 && l[i - 1]!.t > t) i--; const b = l[i]!, a = l[Math.max(0, i - 1)]!, k = b.t > a.t ? Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t))) : 1;
    return { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), z: lerp(a.z, b.z, k), yaw: lerpAngle(a.yaw, b.yaw, k) };
  }
  clear(): void { this.list = []; }
}

/** So much per second, with a reserve for bursts. */
export class Bucket {
  private left: number; private at = NaN;
  constructor(private rate: number, private reserve: number) { this.left = reserve; }
  take(n: number, now: number): boolean {
    if (!Number.isNaN(this.at)) this.left = Math.min(this.reserve, this.left + Math.max(0, now - this.at) * this.rate); this.at = now;
    if (this.left < n) return false; this.left -= n; return true;
  }
  fill(): void { this.left = this.reserve; }
  /** Once more than the reserve, for something that was missed. */ grant(n: number): void { this.left += n; this.at = NaN; }
}
