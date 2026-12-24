export const TAU = Math.PI * 2;
export const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const wrap = (a: number): number => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
export const turnTo = (from: number, to: number, max: number): number => { const d = wrap(to - from); return wrap(from + clamp(d, -max, max)); };
export const lerpAngle = (a: number, b: number, t: number): number => wrap(a + wrap(b - a) * t);
/** Yaw that looks along (dx, dz); yaw 0 faces +z. */
export const yawOf = (dx: number, dz: number): number => Math.atan2(dx, dz);
export const dist2 = (ax: number, az: number, bx: number, bz: number): number => Math.hypot(ax - bx, az - bz);
export const damp = (a: number, b: number, rate: number, dt: number): number => a + (b - a) * (1 - Math.exp(-rate * dt));
export const smooth = (x: number): number => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

/** Mulberry32 with its state outside, so the simulation can store it. */
export class Rng {
  constructor(public s: number) {}
  next(): number {
    let t = (this.s = (this.s + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number): number { return a + (b - a) * this.next(); }
  int(a: number, b: number): number { return Math.floor(this.range(a, b + 1)); }
  chance(p: number): boolean { return this.next() < p; }
  pick<T>(list: readonly T[]): T { return list[Math.floor(this.next() * list.length)]!; }
  weighted<T>(list: readonly T[], w: (t: T) => number): T | null {
    let sum = 0;
    for (const t of list) sum += w(t);
    if (sum <= 0) return null;
    let r = this.next() * sum;
    for (const t of list) { r -= w(t); if (r <= 0) return t; }
    return list[list.length - 1] ?? null;
  }
}

// ------------------------------------------------------------------ strike shapes, shared by host, clients and bots
/** Is a body of radius `r` at (px, pz) inside a cone from (ox, oz)? Close targets count even slightly behind. */
export function inCone(ox: number, oz: number, yaw: number, range: number, arc: number, px: number, pz: number, r: number): boolean {
  const dx = px - ox, dz = pz - oz, d = Math.hypot(dx, dz);
  if (d > range + r) return false;
  if (d < r + 0.35 || arc >= TAU - 0.01) return true;
  const half = arc / 2 + Math.asin(Math.min(1, r / Math.max(d, r)));
  return Math.abs(wrap(yawOf(dx, dz) - yaw)) <= half;
}
export function inLine(ox: number, oz: number, yaw: number, length: number, width: number, px: number, pz: number, r: number): boolean {
  const dx = px - ox, dz = pz - oz, s = Math.sin(yaw), c = Math.cos(yaw);
  const along = dx * s + dz * c, side = dx * c - dz * s;
  return along > -r && along < length + r && Math.abs(side) < width / 2 + r;
}
/** Closest approach of a moving point to an upright capsule. Returns the time 0..1 of contact or -1. */
export function sweepCapsule(ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number, height: number, radius: number): number {
  const dx = bx - ax, dz = bz - az, fx = ax - cx, fz = az - cz;
  const a = dx * dx + dz * dz, b = fx * dx + fz * dz, c = fx * fx + fz * fz - radius * radius;
  let t: number;
  if (c <= 0) t = 0;
  else {
    if (a < 1e-9) return -1;
    const disc = b * b - a * c;
    if (disc < 0) return -1;
    t = (-b - Math.sqrt(disc)) / a;
    if (t < 0 || t > 1) return -1;
  }
  const y = ay + (by - ay) * t;
  return y > cy - radius * 0.6 && y < cy + height + radius * 0.6 ? t : -1;
}
