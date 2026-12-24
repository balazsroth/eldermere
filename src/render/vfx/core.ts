import { Color, Vector3, type Object3D } from 'three';
import type { Decals, Decal, DecalKind } from './decals';
import type { Flashes, HeldFlash, FlashOpts } from './lights';
import type { Emit, Particles } from './particles';
import type { Ribbons } from './ribbons';
import type { Solids } from './solids';
import type { Distortion, Surface, SurfaceKind, Surfaces } from './surfaces';
import type { RampId } from './textures';

export interface SpawnOpts {
  dir?: Vector3; target?: Vector3; scale?: number; color?: number; duration?: number; follow?: Object3D;
  /** Swings: roll of the arc in radians and its direction. Without them they alternate. */ tilt?: number; reverse?: boolean;
}

/** Tools that effect scripts work with. */
export interface Ctx {
  ps: Particles; rib: Ribbons; dec: Decals; surf: Surfaces; sol: Solids; fl: Flashes; dist: Distortion | null;
  /** Camera position. */ cam: Vector3; rand: () => number; /** Particle clock, rebased from time to time. */ now: number; /** Monotonic seconds. */ time: number;
  /** Ground height under a point (the point itself when nothing better is known). */ ground(p: Vector3): number;
  shake(at: Vector3, strength: number): void;
}

export type Step = (dt: number) => boolean;
export type Script = (c: Ctx, f: Fx) => Step;

/** State of one running effect; also the handle that the game holds. */
export class Fx {
  readonly at = new Vector3(); readonly prev = new Vector3(); readonly vel = new Vector3();
  readonly dir = new Vector3(0, 0, 1); readonly target = new Vector3(); hasTarget = false;
  scale = 1; color: Color | null = null; duration: number | null = null; follow: Object3D | null = null; tilt: number | null = null; reverse: boolean | null = null;
  t = 0; /** Seconds since stop(), or -1. */ since = -1;
  step: Step = () => false;
  private acc: Record<string, number> = {};
  private owned: (() => void)[] = [];
  constructor(readonly c: Ctx) {}

  setPosition(p: Vector3): void { this.at.copy(p); }
  setTarget(p: Vector3): void { this.target.copy(p); this.hasTarget = true; }
  stop(): void { if (this.since < 0) this.since = 0; }
  get stopping(): boolean { return this.since >= 0; }

  /** Particles per second, independent of the frame rate and spread along the path of this frame. */
  rate(key: string, perSecond: number, dt: number, e: Emit, along = true): void {
    const n = (this.acc[key] ?? this.c.rand()) + perSecond * this.c.ps.density * dt, k = Math.floor(n); this.acc[key] = n - k;
    if (k <= 0) return;
    const d = this.c.ps.density; this.c.ps.density = 1;
    this.c.ps.emit(k, along ? { from: this.prev, dt, ...e } : { dt, ...e }); this.c.ps.density = d;
  }
  /** True once, when the effect passes `time`. */
  at_(time: number, dt: number): boolean { return this.t >= time && this.t - dt < time; }

  own<T>(x: T, free: (x: T) => void): T { this.owned.push(() => free(x)); return x; }
  surface(kind: SurfaceKind, ramp: RampId, tint?: Color | number): Surface { return this.own(this.c.surf.take(kind, ramp, tint), (s) => this.c.surf.release(s)); }
  decal(kind: DecalKind, at: Vector3, radius: number, set?: Parameters<Decals['add']>[3]): Decal { return this.own(this.c.dec.add(kind, at, radius, set), (d) => this.c.dec.remove(d)); }
  light(at: Vector3, o: FlashOpts): HeldFlash { return this.own(this.c.fl.add(at, o, true), (l) => { if (l.held) this.c.fl.release(l, 0.2); }); }
  bend(kind: 0 | 1 | 2, at: Vector3, radius: number) {
    if (!this.c.dist) return null;
    const d = this.own(this.c.dist.take(kind), (x) => this.c.dist!.release(x)); d.mesh.position.copy(at); d.mesh.scale.setScalar(radius); return d;
  }
  end(): void { for (const f of this.owned) f(); this.owned.length = 0; }
}

// ---------------------------------------------------------------- small maths for scripts
export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const smooth = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const easeOut = (x: number, p = 3) => 1 - (1 - clamp01(x)) ** p;
export const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
export const UP = V(0, 1, 0);
export const above = (p: Vector3, h: number) => V(p.x, p.y + h, p.z);
export const LIGHT: Record<RampId, number> = {
  ember: 0xff9a50, frost: 0x86cfff, storm: 0xa78bff, holy: 0xffd58a, shadow: 0x9a5cff, nature: 0x9de05a, steel: 0xffdca8, poison: 0xa6e23a, red: 0xff4a30, water: 0x8fd0e8, mono: 0xffffff, arcane: 0x6fa0ff,
};
/** Fades of a lasting effect: in over `a`, out over `b` after stop or at the end of its duration. Returns 0..1, negative when finished. */
export function envelope(f: Fx, total: number, a: number, b: number): number {
  if (f.since < 0 && f.t >= total) f.since = 0;
  if (f.since >= 0) return f.since >= b ? -1 : 1 - smooth(0, b, f.since);
  return smooth(0, a, f.t);
}
