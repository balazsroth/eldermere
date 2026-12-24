/** All spells and hits. Times in seconds, sizes in metres. Structure of a script: set-up, then a step that runs every frame until it returns false. */
import { Color, Quaternion, Vector3 } from 'three';
import type { VfxId } from '../../core/contracts';
import { LIGHT, UP, V, above, clamp01, easeOut, envelope, smooth, type Ctx, type Fx, type Script, type Step } from './core';
import { Trail, arcPath } from './ribbons';
import { growAlong, pointAlong, type Solid } from './solids';
import type { RampId } from './textures';

const SMOKE = 0x2a2624, ASH = 0x4a4540, DUST = 0x9a8a72, MIST = 0xc4dcf0;
const TAU = Math.PI * 2;
type Dec = ReturnType<Fx['decal']>;
const v1 = V(), v2 = V(), v3 = V();
const range = (c: Ctx, a: number, b: number) => a + (b - a) * c.rand();
const onRing = (p: Vector3, a: number, r: number, y = 0) => V(p.x + Math.sin(a) * r, p.y + y, p.z + Math.cos(a) * r);
/** Runs `cb` after the current effect state for `seconds`; keeps the script alive until then. */
const alive = (seconds: number, cb?: (dt: number) => void) => (f: Fx): Step => (dt) => { cb?.(dt); return f.t < seconds; };

// ================================================================ fire
const sparks = (c: Ctx, at: Vector3, n: number, o: { ramp?: RampId; tint?: Color | number; speed?: [number, number]; dir?: Vector3; cone?: number; size?: number; life?: [number, number]; gravity?: number; glow?: number } = {}) =>
  c.ps.emit(n, { sprite: 'streak', at, dir: o.dir ?? UP, cone: o.cone ?? Math.PI, speed: o.speed ?? [3, 11], life: o.life ?? [0.25, 0.9], size: [0.03 * (o.size ?? 1), 0.065 * (o.size ?? 1)], grow: 0.4, gravity: o.gravity ?? -11, drag: 1.4, stretch: 0.03, ramp: o.ramp ?? 'ember', tint: o.tint, glow: o.glow ?? 1.3, fadeOut: 0.6, floor: c.ground(at) + 0.02 });
const embers = (c: Ctx, at: Vector3, n: number, r: number, ramp: RampId = 'ember', tint?: Color | number, life: [number, number] = [1.2, 3.2]) =>
  c.ps.emit(n, { sprite: 'ember', at, radius: r, dir: UP, cone: 0.9, speed: [0.4, 2.4], life, size: [0.035, 0.085], grow: 0.3, gravity: 0.5, drag: 0.8, noise: 0.55, noiseFreq: 0.9, ramp, tint, glow: 1.5, fadeOut: 0.5, delay: [0, 0.25] });
const debris = (c: Ctx, at: Vector3, n: number, speed: number, size: [number, number], life = 2.4) => {
  const y = c.ground(at); n = Math.round(n * Math.min(1, 0.4 + c.ps.density * 0.6));
  for (let i = 0; i < n; i++) { const a = c.rand() * TAU, s = range(c, size[0], size[1]), h = speed * range(c, 0.45, 1); c.sol.add('rock', V(at.x + Math.sin(a) * 0.3, y + 0.15, at.z + Math.cos(a) * 0.3), { scale: V(s, s * range(c, 0.6, 1), s), vel: V(Math.sin(a) * h * 0.62, h * range(c, 0.7, 1.15), Math.cos(a) * h * 0.62), spin: V(range(c, -9, 9), range(c, -9, 9), range(c, -9, 9)), gravity: 13, floor: y, life: life * range(c, 0.7, 1.2), shrink: 0.5, delay: 0 }); }
};
const ringDust = (c: Ctx, at: Vector3, r: number, n: number, speed: [number, number], tint: number = DUST, size: [number, number] = [0.7, 1.4], life: [number, number] = [0.7, 1.5], opacity = 0.42) =>
  c.ps.emit(n, { sprite: 'smoke', at: above(at, 0.15), radius: r, ring: true, out: speed, dir: UP, cone: 0.4, speed: [0.1, 0.7], life, size, grow: 2.1, drag: 2.6, opacity, tint, tintVar: 0.2, loops: 0.6, spin: [0, 0.6], fadeOut: 0.12 });

const fireball: Script = (c, f) => {
  const s = f.scale, trail = new Trail({ kind: 'fire', ramp: 'ember', width: 0.36 * s, taper: 1, glow: 0.7 }, 0.26, c.rand());
  const core = new Trail({ kind: 'glow', ramp: 'ember', width: 0.16 * s, taper: 1, glow: 0.55 }, 0.16, 0);
  const l = f.light(f.at, { color: LIGHT.ember, power: 26 * s, radius: 11, life: 1, attack: 0.08, flicker: 0.25 });
  const heat = f.bend(1, f.at, 1.5 * s), orb = f.surface('orb', 'ember');
  // muzzle: flames lick back from the staff before the ball leaves
  c.ps.emit(9, { sprite: 'fireball', at: f.at, radius: 0.12 * s, dir: f.dir, cone: 1.1, speed: [0.6, 3.2], life: [0.1, 0.22], size: [0.25 * s, 0.5 * s], grow: 1.5, loops: 0.5, ramp: 'ember', glow: 0.3, opacity: 0.3, spin: [0, 3] });
  c.ps.emit(1, { sprite: 'star', at: f.at, life: [0.14, 0.14], size: [1.8 * s, 1.8 * s], grow: 0.4, ramp: 'ember', glow: 0.6, rot: [0, 0] });
  sparks(c, f.at, 14, { dir: f.dir, cone: 0.7, speed: [2, 9] });
  let seen = false;
  return (dt) => {
    if (f.stopping) {
      if (!seen) {
        seen = true; f.end();
        c.ps.emit(8, { sprite: 'fireball', at: f.at, radius: 0.2 * s, dir: UP, cone: Math.PI, speed: [0.5, 2.6], life: [0.25, 0.5], size: [0.5 * s, 0.9 * s], grow: 1.6, loops: 0.5, ramp: 'ember', glow: 0.5, opacity: 0.35 });
        sparks(c, f.at, 18); c.fl.add(f.at, { color: LIGHT.ember, power: 40, radius: 9, life: 0.35 });
      }
      const a = trail.draw(c.rib, c.time, 1 - f.since / 0.3); core.draw(c.rib, c.time, 1 - f.since / 0.12); return a && f.since < 0.35;
    }
    const v = v1.copy(f.vel); if (v.lengthSq() < 0.01) v.copy(f.dir).multiplyScalar(0.01);
    const grow = smooth(0, 0.12, f.t);
    trail.push(f.at, c.time); core.push(f.at, c.time); trail.draw(c.rib, c.time, 0.9 * grow); core.draw(c.rib, c.time, 0.7);
    // body: overlapping turbulent flames that keep pace with the ball
    f.rate('core', 70, dt, { sprite: 'fireball', at: f.at, radius: 0.07 * s, inherit: v2.copy(v).multiplyScalar(0.97), life: [0.12, 0.22], size: [1.15 * s * grow, 1.6 * s * grow], grow: 0.8, loops: 0.35, ramp: 'ember', glow: 0.36, opacity: 0.3, fadeIn: 0.25, spin: [0, 4] });
    orb.mesh.position.copy(f.at); orb.mesh.scale.setScalar(0.24 * s * Math.max(0.05, grow)); orb.glow = 0.75;
    f.rate('halo', 30, dt, { sprite: 'glow', at: f.at, inherit: v2.copy(v).multiplyScalar(0.98), life: [0.07, 0.12], size: [1.5 * s, 1.9 * s], ramp: 'ember', glow: 0.14, fadeIn: 0.3 });
    // tongues torn off backwards
    f.rate('tongue', 85, dt, { sprite: 'wispFire', at: f.at, radius: 0.16 * s, inherit: v2.copy(v).multiplyScalar(0.8), speed: [0.2, 1.1], cone: Math.PI, life: [0.08, 0.26], size: [0.45 * s, 0.85 * s], grow: 0.15, growPow: 1, loops: 0.7, gravity: 2.4, drag: 2, ramp: 'ember', glow: 0.5, opacity: 0.25, spin: [0, 3] });
    f.rate('spark', 46, dt, { sprite: 'ember', at: f.at, radius: 0.2 * s, inherit: v2.copy(v).multiplyScalar(0.22), speed: [0.3, 1.8], cone: Math.PI, life: [0.35, 1.1], size: [0.03, 0.07], grow: 0.3, gravity: -1.2, drag: 1.2, noise: 0.5, ramp: 'ember', glow: 1.5 });
    f.rate('smoke', 22, dt, { sprite: 'wispy', at: f.at, radius: 0.15 * s, inherit: v2.copy(v).multiplyScalar(0.1), speed: [0.1, 0.5], cone: 1, life: [0.6, 1.2], size: [0.4 * s, 0.7 * s], grow: 2.2, gravity: 0.5, drag: 1.5, opacity: 0.2, tint: SMOKE, loops: 0.6, fadeIn: 0.3, fadeOut: 0.2 });
    l.at.copy(f.at); if (heat) { heat.mesh.position.copy(f.at); heat.p.x = 0; }
    return f.t < 12;
  };
};

/** The blast shared by explosion and meteor. */
function blast(c: Ctx, f: Fx, at: Vector3, s: number): void {
  const y = c.ground(at), low = above(at, 0.35 * s);
  c.ps.emit(1, { sprite: 'star6', at: low, life: [0.16, 0.16], size: [7 * s, 7 * s], grow: 0.5, ramp: 'ember', glow: 0.3, rot: [0, 0.5] });
  c.ps.emit(1, { sprite: 'glow', at: low, life: [0.3, 0.3], size: [6 * s, 6 * s], grow: 1.25, ramp: 'ember', glow: 0.22, fadeOut: 0 });
  // simulated fireballs: one big in the middle, more around it at different ages
  c.ps.emit(2, { sprite: 'explosion', at: above(at, 0.75 * s), radius: 0.15 * s, life: [1.25, 1.5], size: [4.4 * s, 5.0 * s], grow: 1.12, ramp: 'ember', glow: 0.75, opacity: 0.94, tint: 0x5a5048, spin: [0, 0.12], fadeIn: 0.01, fadeOut: 0.42, gravity: 0.9, lit: 1.1 });
  c.ps.emit(7, { sprite: 'plume', at: above(at, 0.5 * s), radius: 0.75 * s, out: [1.8 * s, 4.4 * s], dir: UP, cone: 1.2, speed: [0.5, 2.4], life: [1.1, 2.0], size: [1.2 * s, 2.0 * s], grow: 2.1, growPow: 0.4, drag: 2.6, ramp: 'ember', glow: 0.8, opacity: 0.9, tint: 0x4e463f, spin: [0, 0.5], fadeIn: 0.01, fadeOut: 0.35, delay: [0, 0.07] });
  c.ps.emit(16, { sprite: 'wispFire', at: low, radius: 0.5 * s, out: [3 * s, 8 * s], dir: UP, cone: 1.4, speed: [0.6, 3], life: [0.3, 0.75], size: [1.0 * s, 1.9 * s], grow: 1.5, drag: 3.2, loops: 0.7, ramp: 'ember', glow: 1.0, opacity: 0.35, spin: [0, 2] });
  sparks(c, low, 70, { speed: [4 * s, 17 * s], cone: 1.65, life: [0.35, 1.3], size: 1.15, glow: 1.5 });
  embers(c, above(at, 0.8 * s), 46, 1.3 * s);
  ringDust(c, V(at.x, y, at.z), 0.8 * s, 22, [4 * s, 8.5 * s]);
  c.ps.emit(9, { sprite: 'smoke', at: above(at, 1.2 * s), radius: 0.9 * s, dir: UP, cone: 0.5, speed: [0.7, 2.1], life: [1.8, 3.4], size: [1.6 * s, 2.6 * s], grow: 2, drag: 0.8, noise: 0.25, opacity: 0.55, lit: 1.4, tint: 0x3a3532, tintVar: 0.25, loops: 0.7, spin: [0, 0.3], fadeIn: 0.25, fadeOut: 0.15, delay: [0.2, 0.7] });
  c.fl.add(above(at, 1.1 * s), { color: 0xffbf80, power: 260 * s, radius: 20 * s, life: 0.24, attack: 0.012 });
  c.fl.add(above(at, 1.4 * s), { color: 0xff8038, power: 85 * s, radius: 16 * s, life: 1.0, attack: 0.05, flicker: 0.3 });
}

const fireExplosion: Script = (c, f) => {
  const s = f.scale, y = c.ground(f.at), g = V(f.at.x, y, f.at.z);
  blast(c, f, f.at, s); debris(c, f.at, 9, 7.5, [0.07, 0.2]); c.shake(f.at, 0.6 * s);
  const scorch = f.decal('scorch', g, 2.6 * s, { ramp: 'ember', glow: 1.2, height: 1.4 }), wave = f.decal('wave', g, 5 * s, { ramp: 'ember', a: 0.05, b: 0.25, tint: DUST, glow: 0.5, height: 1.6 });
  const bend = f.bend(0, f.at, 6.5 * s);
  return (dt) => {
    const t = f.t; if (t < 2.2) f.rate('burn', 11 * (1 - t / 2.2), dt, { sprite: 'flame', at: g, radius: 1.5 * s, flat: 1, life: [0.6, 1.1], size: [0.35, 0.75], grow: 0.9, loops: 0.9, ramp: 'ember', glow: 0.85, opacity: 0.2, fadeIn: 0.25 }, false);
    wave.progress = easeOut(t / 0.5) * 0.98; wave.opacity = 1 - smooth(0.12, 0.5, t);
    if (bend) { bend.p.x = easeOut(t / 0.45, 2); bend.p.y = 1 - smooth(0.2, 0.45, t); }
    scorch.progress = clamp01(t / 5); scorch.opacity = 1 - smooth(5.5, 8, t); return t < 8;
  };
};

const meteor: Script = (c, f) => {
  const s = f.scale, y = c.ground(f.at), g = V(f.at.x, y, f.at.z), T = f.duration ?? 1.15;
  const from = V(-f.dir.x * 9 + 3.5, 24, -f.dir.z * 9 + 1).add(g), p = from.clone(), last = from.clone();
  const ring = f.decal('glyph', g, 3.4 * s, { ramp: 'ember', a: 1, b: 0.05, height: 1.6, glow: 0.75 }), light = f.decal('light', g, 6 * s, { tint: 0xff7a30, height: 2 });
  const trail = new Trail({ kind: 'fire', ramp: 'ember', width: 1.25 * s, taper: 0.6, glow: 0.9 }, 0.42, c.rand(), 0.3);
  const hot = new Trail({ kind: 'glow', ramp: 'ember', width: 0.55 * s, taper: 1, glow: 0.7 }, 0.2, 0, 0.3);
  const l = f.light(p, { color: LIGHT.ember, power: 160, radius: 26, life: 1, attack: 0.3, flicker: 0.2 });
  const rock = c.sol.add('rock', p, { scale: V(0.95 * s, 0.85 * s, 0.95 * s), spin: V(5, 3, 4), life: T, shrink: 0.001 });
  let hit = false, scorch: Dec | null = null, crack: Dec | null = null, wave: Dec | null = null, bend: ReturnType<Fx['bend']> = null;
  return (dt) => {
    const t = f.t;
    ring.progress = Math.min(1, t / (T * 0.45)); ring.opacity = smooth(0, 0.15, t) * (1 - smooth(T, T + 0.25, t)); ring.glow = 0.65 + 0.6 * smooth(T * 0.6, T, t);
    light.opacity = 0.55 * smooth(T * 0.3, T, t) * (1 - smooth(T, T + 0.1, t)) ;
    if (!hit) {
      const k = clamp01(t / T); last.copy(p); p.lerpVectors(from, g, k * k * 0.35 + k * 0.65); rock.pos.copy(p); l.at.copy(p);
      trail.push(p, c.time); hot.push(p, c.time); trail.draw(c.rib, c.time, 1); hot.draw(c.rib, c.time, 0.9);
      const v = v1.subVectors(p, last).divideScalar(Math.max(dt, 1e-3));
      v3.copy(v).normalize().multiplyScalar(0.55 * s).add(p); f.rate('core', 60, dt, { sprite: 'fireball', at: v3, from: last, radius: 0.35 * s, inherit: v2.copy(v).multiplyScalar(0.95), life: [0.12, 0.22], size: [1.9 * s, 2.7 * s], grow: 0.8, loops: 0.3, ramp: 'ember', glow: 0.38, opacity: 0.3, fadeIn: 0.25 });
      f.rate('tongue', 110, dt, { sprite: 'wispFire', at: p, from: last, radius: 0.5 * s, inherit: v2.copy(v).multiplyScalar(0.3), life: [0.25, 0.6], size: [1.2 * s, 2.3 * s], grow: 0.8, drag: 1, loops: 0.7, ramp: 'ember', glow: 0.8, opacity: 0.3 });
      f.rate('smoke', 48, dt, { sprite: 'smoke', at: p, from: last, radius: 0.5 * s, speed: [0.2, 1], cone: 3, life: [1.2, 2.4], size: [1.2 * s, 2.0 * s], grow: 2, opacity: 0.38, tint: SMOKE, loops: 0.7, fadeIn: 0.12, fadeOut: 0.2, drag: 1 });
      f.rate('spark', 90, dt, { sprite: 'ember', at: p, from: last, radius: 0.5 * s, inherit: v2.copy(v).multiplyScalar(0.25), speed: [0.5, 3], cone: 3, life: [0.5, 1.5], size: [0.05, 0.12], grow: 0.3, gravity: -2, noise: 0.5, ramp: 'ember', glow: 1.6 });
      if (k >= 1) {
        hit = true; rock.dead = true; c.fl.release(l, 0.05); blast(c, f, g, 1.45 * s); debris(c, g, 20, 10.5, [0.12, 0.42], 3.4); c.shake(g, 1);
        scorch = f.decal('scorch', g, 4.4 * s, { ramp: 'ember', glow: 1.4, height: 2 }); crack = f.decal('cracks', g, 4.6 * s, { ramp: 'ember', a: Math.floor(c.rand() * 4), glow: 0.9, height: 1.6 });
        wave = f.decal('wave', g, 9 * s, { ramp: 'ember', a: 0.045, b: 0.35, tint: DUST, glow: 0.55, height: 2.4 }); bend = f.bend(0, above(g, 1), 11 * s);
      }
    } else {
      const u = t - T; trail.draw(c.rib, c.time, 1 - u / 0.4);
      scorch!.progress = clamp01(u / 6); scorch!.opacity = 1 - smooth(6, 9, u); crack!.progress = clamp01(u / 0.18); crack!.glow = 0.85 * (1 - smooth(0.4, 4.5, u)) + 0.02; crack!.opacity = 1 - smooth(6, 9, u);
      wave!.progress = easeOut(u / 0.7) * 0.98; wave!.opacity = 1 - smooth(0.2, 0.7, u); if (bend) { bend.p.x = easeOut(u / 0.6, 2); bend.p.y = 1.2 * (1 - smooth(0.25, 0.6, u)); }
      if (u < 3) f.rate('burn', 14 * (1 - u / 3), dt, { sprite: 'flame', at: g, radius: 2.4 * s, flat: 1, life: [0.7, 1.3], size: [0.45, 0.95], grow: 0.9, loops: 1, ramp: 'ember', glow: 0.95, opacity: 0.2, fadeIn: 0.2, gravity: 0.2 }, false);
      return u < 9;
    }
    return true;
  };
};

// ================================================================ frost
const frostMist = (c: Ctx, at: Vector3, n: number, r: number, speed: [number, number], size: [number, number], life: [number, number] = [0.9, 1.9]) =>
  c.ps.emit(n, { sprite: 'wispy', at, radius: r, ring: true, out: speed, dir: UP, cone: 0.5, speed: [0.05, 0.5], life, size, grow: 2, drag: 2.4, opacity: 0.34, tint: MIST, lit: 1.35, loops: 0.6, spin: [0, 0.4], fadeOut: 0.12, noise: 0.12 });
const snow = (c: Ctx, at: Vector3, n: number, r: number, speed: [number, number] = [0.3, 2.4], life: [number, number] = [0.9, 2.4]) =>
  c.ps.emit(n, { sprite: 'snow', at, radius: r, dir: UP, cone: 1.5, speed, life, size: [0.05, 0.13], grow: 0.8, gravity: -0.8, drag: 1.5, noise: 0.4, ramp: 'frost', glow: 0.75, spin: [0.5, 3], floor: c.ground(at) + 0.02 });

const frostLance: Script = (c, f) => {
  const s = f.scale, trail = new Trail({ kind: 'thread', ramp: 'frost', width: 0.24 * s, taper: 0.85, glow: 0.7 }, 0.3, c.rand()), core = new Trail({ kind: 'glow', ramp: 'frost', width: 0.075 * s, taper: 1, glow: 0.8 }, 0.2);
  const l = f.light(f.at, { color: LIGHT.frost, power: 15, radius: 9, life: 1, attack: 0.08 });
  const parts: { s: Solid; back: number; roll: number; off: number }[] = [];
  for (let i = 0; i < 5; i++) { const big = i === 0; parts.push({ s: c.sol.add('shard', f.at, { scale: V(big ? 1 : 0.5, big ? 0.95 * s : 0.42 * s, big ? 1 : 0.5).multiplyScalar(big ? 0.8 : 1), life: 60 }), back: big ? 0.34 : 0.12 + 0.12 * i, roll: i * 1.7, off: big ? 0 : 0.075 }); }
  // anticipation: frost flowers open around the staff tip
  c.ps.emit(10, { sprite: 'snow', at: f.at, radius: 0.35 * s, target: f.at.clone(), pull: 3, life: [0.16, 0.3], size: [0.12, 0.24], ramp: 'frost', glow: 0.8, spin: [2, 6] });
  c.ps.emit(1, { sprite: 'star6', at: f.at, life: [0.18, 0.18], size: [1.5 * s, 1.5 * s], grow: 0.4, ramp: 'frost', glow: 0.55, rot: [0, 0] });
  frostMist(c, f.at, 6, 0.08, [0.5, 1.4], [0.25, 0.45], [0.4, 0.8]);
  const q = new Quaternion(), d = V(); let done = false, rime: ReturnType<Fx['decal']> | null = null;
  return (dt) => {
    if (f.stopping) {
      if (!done) {
        done = true; f.end(); for (const p of parts) p.s.dead = true;
        const y = c.ground(f.at);
        for (let i = 0; i < 11; i++) { const a = range(c, 0, TAU), h = range(c, 2, 6.5); c.sol.add('shard', f.at, { scale: V(0.42, range(c, 0.14, 0.4), 0.42), vel: V(Math.sin(a) * h * 0.7 - f.dir.x * 1.5, range(c, 1, 5), Math.cos(a) * h * 0.7 - f.dir.z * 1.5), quat: new Quaternion().random(), spin: V(range(c, -14, 14), range(c, -14, 14), range(c, -14, 14)), gravity: 13, floor: y, life: range(c, 0.8, 1.7), shrink: 0.4 }); }
        c.ps.emit(26, { sprite: 'shard', at: f.at, dir: v2.copy(f.dir).negate(), cone: 1.7, speed: [2, 8], life: [0.35, 0.9], size: [0.08, 0.2], grow: 0.5, gravity: -9, drag: 1, ramp: 'frost', glow: 0.35, opacity: 0.8, tint: 0xd8efff, spin: [3, 12], floor: y + 0.02 });
        c.ps.emit(1, { sprite: 'star6', at: f.at, life: [0.16, 0.16], size: [2.6 * s, 2.6 * s], grow: 0.4, ramp: 'frost', glow: 0.7 }); c.ps.emit(1, { sprite: 'softRing', at: f.at, life: [0.32, 0.32], size: [0.5, 0.5], grow: 5 * s, ramp: 'frost', glow: 0.35, fadeOut: 0.1 });
        frostMist(c, f.at, 14, 0.2, [1.2, 3.4], [0.6, 1.1]); snow(c, f.at, 22, 0.3); sparks(c, f.at, 16, { ramp: 'frost', speed: [2, 9] }); c.fl.add(f.at, { color: LIGHT.frost, power: 90, radius: 10, life: 0.4 }); c.shake(f.at, 0.15);
        if (f.at.y - y < 1.6) { const g = c.dec.add('frost', V(f.at.x, y, f.at.z), 1.5 * s, { ramp: 'frost', glow: 0.5 }); f.own(g, (x) => c.dec.remove(x)); rime = g; }
      }
      if (rime) { rime.progress = easeOut(f.since / 0.35); rime.opacity = 1 - smooth(2.2, 3.4, f.since); }
      trail.draw(c.rib, c.time, 1 - f.since / 0.3); core.draw(c.rib, c.time, 1 - f.since / 0.2);
      return f.since < (rime ? 3.4 : 0.4);
    }
    d.copy(f.vel); if (d.lengthSq() < 0.05) d.copy(f.dir); d.normalize(); f.dir.copy(d);
    const g = easeOut(f.t / 0.14);
    parts.forEach((p, i) => { q.copy(growAlong(d, f.t * 7 + p.roll)); p.s.quat.copy(q); v1.set(p.off, 0, 0).applyQuaternion(q); p.s.pos.copy(f.at).addScaledVector(d, -p.back * s - (i ? 0.02 * i : 0.35)).add(v1); p.s.scale.setScalar(i ? 0.5 : 0.8).setY((i ? 0.42 : 0.95) * s * g); });
    trail.push(f.at, c.time); core.push(f.at, c.time); trail.draw(c.rib, c.time, 0.85); core.draw(c.rib, c.time, 0.9); l.at.copy(f.at);
    f.rate('glow', 34, dt, { sprite: 'glow', at: f.at, inherit: v2.copy(f.vel).multiplyScalar(0.97), life: [0.07, 0.12], size: [0.6 * s, 0.75 * s], ramp: 'frost', glow: 0.16, fadeIn: 0.3 });
    f.rate('mist', 42, dt, { sprite: 'wispy', at: f.at, radius: 0.08, speed: [0.1, 0.6], cone: 3, inherit: v2.copy(f.vel).multiplyScalar(0.06), life: [0.4, 0.95], size: [0.22 * s, 0.42 * s], grow: 2.3, drag: 1.5, opacity: 0.26, tint: MIST, lit: 1.35, loops: 0.5, fadeIn: 0.15, fadeOut: 0.1 });
    f.rate('snow', 55, dt, { sprite: 'snow', at: f.at, radius: 0.12, speed: [0.2, 1.3], cone: 3, inherit: v2.copy(f.vel).multiplyScalar(0.12), life: [0.4, 1.2], size: [0.035, 0.1], gravity: -1.2, drag: 1.2, noise: 0.3, ramp: 'frost', glow: 0.9, spin: [1, 5] });
    return f.t < 12;
  };
};

const frostNova: Script = (c, f) => {
  const s = f.scale, y = c.ground(f.at), g = V(f.at.x, y, f.at.z), R = 5 * s;
  const rime = f.decal('frost', g, R * 1.08, { ramp: 'frost', glow: 0.9, height: 1.6 }), wave = f.decal('wave', g, R * 1.25, { ramp: 'frost', a: 0.06, b: 0.2, tint: MIST, glow: 0.8, height: 2 });
  const wall = f.surface('wall', 'frost'), bend = f.bend(0, above(g, 0.6), 7 * s); wall.mesh.position.copy(g);
  c.ps.emit(1, { sprite: 'star6', at: above(g, 0.9), life: [0.2, 0.2], size: [5 * s, 5 * s], grow: 0.5, ramp: 'frost', glow: 0.6 });
  c.fl.add(above(g, 1.2), { color: LIGHT.frost, power: 260, radius: 15 * s, life: 0.6 }); c.shake(g, 0.35);
  // three crowns of crystals break through one after another
  const N = Math.round(30 * Math.min(1, 0.5 + c.ps.density * 0.5));
  for (let i = 0; i < N; i++) {
    const k = i % 3, r = [0.34, 0.62, 0.9][k] * R * range(c, 0.88, 1.1), a = (i / N) * TAU * 3 + range(c, -0.3, 0.3), h = [0.75, 1.15, 1.6][k] * range(c, 0.65, 1.2) * Math.sqrt(s), lean = range(c, 0.3, 0.75);
    const p = onRing(g, a, r); p.y = c.ground(V(p.x, y + 0.5, p.z)) - 0.05; const w = range(c, 0.8, 1.5) * h * 0.8;
    c.sol.add('crystal', p, { scale: V(w, h, w), quat: growAlong(V(Math.sin(a) * lean, 1, Math.cos(a) * lean), c.rand() * 6), delay: 0.03 + (r / R) * 0.2, grow: 0.13, life: range(c, 2.3, 3.1), shrink: 0.35, sink: h * 0.8 });
    if (c.rand() < 0.5) { const h2 = h * 0.5, p2 = onRing(p, a + 1.4, 0.2 * h); c.sol.add('crystal', p2, { scale: V(w * 0.6, h2, w * 0.6), quat: growAlong(V(Math.sin(a + 0.9) * 0.9, 1, Math.cos(a + 0.9) * 0.9), c.rand() * 6), delay: 0.06 + (r / R) * 0.2, grow: 0.12, life: range(c, 2.2, 3), shrink: 0.35, sink: h2 }); }
  }
  frostMist(c, above(g, 0.35), 30, 0.7 * s, [5 * s, 10 * s], [1.1, 1.9], [1.2, 2.6]); frostMist(c, above(g, 0.3), 12, R * 0.6, [0.2, 0.8], [1.5, 2.4], [2, 3.4]);
  c.ps.emit(56, { sprite: 'snow', at: above(g, 0.5), radius: 0.8 * s, flat: 0.6, out: [3 * s, 10 * s], dir: UP, cone: 0.9, speed: [0.5, 3.5], life: [0.8, 2.6], size: [0.06, 0.17], gravity: -1.6, drag: 2.2, noise: 0.4, ramp: 'frost', glow: 0.95, spin: [1, 5], floor: y + 0.03 });
  c.ps.emit(26, { sprite: 'shard', at: above(g, 0.3), radius: R * 0.8, flat: 1, dir: UP, cone: 0.7, speed: [2, 6], life: [0.5, 1], size: [0.08, 0.22], gravity: -10, ramp: 'frost', glow: 0.3, opacity: 0.8, tint: 0xd8efff, spin: [3, 11], floor: y + 0.02, delay: [0.05, 0.25] });
  return (dt) => {
    const t = f.t, k = easeOut(t / 0.42); rime.progress = k; rime.opacity = 1 - smooth(3, 4.4, t); rime.glow = 0.9 * (1 - smooth(0.3, 1.6, t)) + 0.25;
    wave.progress = k * 0.8; wave.opacity = 1 - smooth(0.2, 0.55, t); const r = Math.max(0.05, k * R); wall.mesh.scale.set(r, 1.2 * s * (1 - 0.45 * k), r); wall.opacity = 1 - smooth(0.16, 0.5, t); wall.glow = 0.65;
    if (t > 0.5) wall.mesh.visible = false; if (bend) { bend.p.x = easeOut(t / 0.5, 2); bend.p.y = 0.8 * (1 - smooth(0.2, 0.5, t)); }
    if (t > 0.4 && t < 2.6) f.rate('glint', 10, dt, { sprite: 'glint', at: above(g, 0.6), radius: R * 0.8, flat: 0.8, life: [0.25, 0.5], size: [0.25, 0.6], ramp: 'frost', glow: 0.8, fadeIn: 0.4, rot: [0, 0.4] }, false);
    return t < 4.4;
  };
};

// ================================================================ storm
interface Arc { pts: number[]; n: number; w: number; until: number; a: number }
function boltSet(c: Ctx, from: Vector3, to: Vector3, out: Arc[], width: number, branches: number, until: number): void {
  const L = from.distanceTo(to), main: number[] = []; const n = arcPath(from, to, 0.13, c.rand, main, 6); out.push({ pts: main, n, w: width, until, a: 1 });
  for (let i = 0; i < branches; i++) {
    const k = Math.floor(range(c, 0.1, 0.85) * (n - 1)) * 3, a = V(main[k], main[k + 1], main[k + 2]), d = v3.subVectors(to, from).normalize();
    const e = a.clone().addScaledVector(d, L * range(c, 0.06, 0.2)).add(V(range(c, -1, 1), range(c, -1, 1), range(c, -1, 1)).multiplyScalar(L * 0.12)); const p: number[] = []; out.push({ pts: p, n: arcPath(a, e, 0.22, c.rand, p, 4), w: width * 0.42, until, a: 0.7 });
  }
}
const chainLightning: Script = (c, f) => {
  const s = f.scale; if (!f.hasTarget) f.target.copy(f.at).addScaledVector(f.dir, 8);
  let arcs: Arc[] = [], next = 0; const T = f.duration ?? 0.42, end = f.target;
  const l1 = f.light(f.at, { color: LIGHT.storm, power: 13, radius: 9, life: 1 }), l2 = f.light(end, { color: LIGHT.storm, power: 78, radius: 13, life: 1 });
  c.ps.emit(1, { sprite: 'star6', at: f.at, life: [0.2, 0.2], size: [1.3 * s, 1.3 * s], grow: 0.5, ramp: 'storm', glow: 0.7 });
  c.ps.emit(1, { sprite: 'star6', at: end, life: [0.22, 0.22], size: [3 * s, 3 * s], grow: 0.5, ramp: 'storm', glow: 0.8 }); c.ps.emit(1, { sprite: 'burst', at: end, life: [0.26, 0.26], size: [2.2 * s, 2.2 * s], grow: 1.5, ramp: 'storm', glow: 0.5 });
  sparks(c, end, 34, { ramp: 'storm', speed: [3, 12], life: [0.2, 0.75] }); sparks(c, f.at, 8, { ramp: 'storm', speed: [1, 5], life: [0.1, 0.35] });
  c.ps.emit(5, { sprite: 'thin', at: end, radius: 0.3, speed: [0.3, 1], cone: 3, life: [0.6, 1.3], size: [0.6, 1.0], grow: 2, opacity: 0.3, tint: 0x5c5870, loops: 0.6, gravity: 0.5, fadeIn: 0.2 }); c.shake(end, 0.25);
  return (dt) => {
    const t = f.t, on = t < T && !f.stopping;
    if (c.time >= next) {
      next = c.time + range(c, 0.03, 0.055); arcs = arcs.filter((a) => a.until > c.time);
      if (on) { boltSet(c, f.at, end, arcs, 0.105 * s, 4, c.time + 0.06); if (c.rand() < 0.75) boltSet(c, v1.copy(f.at).add(V(range(c, -0.1, 0.1), range(c, -0.1, 0.1), 0)), end, arcs, 0.05 * s, 2, c.time + 0.06); }
      if (t < T + 0.65) for (let i = 0; i < (on ? 3 : 2); i++) { const a = v1.copy(end).add(V(range(c, -0.4, 0.4), range(c, -0.7, 0.7), range(c, -0.4, 0.4)).multiplyScalar(s)).clone(), b = v2.copy(end).add(V(range(c, -0.55, 0.55), range(c, -0.9, 0.8), range(c, -0.55, 0.55)).multiplyScalar(s)).clone(), p: number[] = []; arcs.push({ pts: p, n: arcPath(a, b, 0.4, c.rand, p, 4), w: 0.035 * s, until: c.time + 0.07, a: 0.8 * (1 - smooth(T, T + 0.65, t)) }); }
    }
    const k = 1 - smooth(T * 0.6, T, t);
    for (const a of arcs) if (a.until > c.time) c.rib.strip(a.pts, a.n, { kind: 'bolt', ramp: 'storm', width: a.w * 2.4, taper: 0.25, glow: 0.9 }, a.a * (on ? 0.55 + 0.45 * k : 1), 0);
    l1.at.copy(f.at); l2.at.copy(end); const fl = on ? 0.6 + 0.6 * c.rand() : 0; l1.power = 13 * fl * k; l2.power = 78 * fl * k + (t < T + 0.65 && !on ? 14 * c.rand() : 0);
    if (on) f.rate('glow', 30, dt, { sprite: 'glow', at: end, life: [0.06, 0.12], size: [1.4 * s, 2 * s], ramp: 'storm', glow: 0.2 }, false);
    return t < T + 0.7;
  };
};

// ================================================================ arcane
const arcaneShield: Script = (c, f) => {
  const s = f.scale, ramp: RampId = f.color ? 'mono' : 'arcane', tint = f.color ?? 0xffffff, T = f.duration ?? 1e9, R = 1.18 * s;
  const shell = f.surface('shell', ramp, tint), glyph = f.decal('glyph', f.at, 1.7 * s, { ramp, tint, a: 1, b: 0.04, glow: 0.7, height: 0.8 }), l = f.light(f.at, { color: f.color ?? LIGHT.arcane, power: 13, radius: 7, life: 1, attack: 0.3 });
  c.ps.emit(16, { sprite: 'dot', at: above(f.at, 0.2), radius: 1.3 * s, ring: true, target: above(f.at, 1.0 * s), mode: 'orbit', pull: 1.6, dir: UP, speed: [1, 3], life: [0.4, 0.8], size: [0.08, 0.16], ramp, tint, glow: 0.8 }); let hit = 0.001, burst = false;
  return (dt) => {
    const e = envelope(f, T, 0.25, 0.4); if (e < 0) return false;
    const o = above(f.at, 0.95 * s); shell.mesh.position.copy(o); shell.mesh.scale.set(R, R * 1.06, R); shell.progress = clamp01(f.t / 0.55); shell.opacity = e; shell.glow = 0.62 * (f.stopping ? 1 + 3 * f.since : 1);
    hit = hit >= 1 ? 1 : hit; if (hit < 1 && hit > 0.001) hit = Math.min(1, hit + dt * 1.8); shell.q.w = hit >= 1 ? 0 : hit;
    glyph.at.copy(f.at); glyph.progress = clamp01(f.t / 0.5); glyph.opacity = e * 0.8; l.at.copy(o);
    f.rate('rune', 5, dt, { sprite: 'rune', at: o, radius: R * 1.02, ring: true, target: o, mode: 'orbit', pull: 0.45, dir: UP, speed: [-0.25, 0.35], life: [1.2, 2], size: [0.16, 0.24], ramp, tint, glow: 0.5, fadeIn: 0.25, rot: [0, 0] }, false);
    if (f.stopping && !burst) { burst = true; c.ps.emit(38, { sprite: 'chip', at: o, radius: R, dir: UP, cone: 3, speed: [0, 0.4], out: [1.5, 4.5], life: [0.35, 0.8], size: [0.08, 0.2], grow: 0.3, gravity: -4, ramp, tint, glow: 0.9, opacity: 0.2, spin: [2, 9] }); c.ps.emit(1, { sprite: 'softRing', at: o, life: [0.35, 0.35], size: [2 * s, 2 * s], grow: 2.2, ramp, tint, glow: 0.3, fadeOut: 0 }); }
    return true;
  };
};

/** Leaving or arriving: light collapses into a vertical slit. */
function warp(c: Ctx, at: Vector3, ramp: RampId, tint: number, s: number, arrive: boolean): void {
  const o = above(at, 0.95 * s);
  c.ps.emit(1, { sprite: 'streak', at: o, life: [0.28, 0.28], size: [2.6 * s, 2.6 * s], grow: arrive ? 0.7 : 1.3, ramp, glow: 0.22, rot: [0, 0], fadeOut: 0.05 }); c.ps.emit(1, { sprite: 'star', at: o, life: [0.22, 0.22], size: [2.8 * s, 2.8 * s], grow: 0.4, ramp, glow: 0.7, rot: [0, 0] });
  c.ps.emit(34, { sprite: 'streak', at: o, radius: 0.55 * s, dir: UP, cone: 0.5, speed: [1.5, 5.5], life: [0.25, 0.7], size: [0.04, 0.09], grow: 0.4, stretch: 0.07, drag: 2, ramp, glow: 0.9 });
  c.ps.emit(30, { sprite: 'dot', at: o, radius: 0.8 * s, target: o, mode: 'vortex', pull: 1.9, life: [0.35, 0.9], size: [0.07, 0.16], grow: 0.4, ramp, glow: 0.9 });
  c.ps.emit(7, { sprite: 'wispy', at: o, radius: 0.4 * s, dir: UP, cone: 1, speed: [0.3, 1.2], life: [0.6, 1.2], size: [0.7, 1.1], grow: 1.7, opacity: 0.3, tint, loops: 0.6, fadeIn: 0.1, fadeOut: 0.1 });
  c.fl.add(o, { color: LIGHT[ramp], power: 80, radius: 9, life: 0.4 });
}
const travel = (ramp: RampId, smoke: number): Script => (c, f) => {
  const s = f.scale, ends = f.hasTarget, a = f.at.clone(), b = f.target.clone(), T = 0.16;
  const g1 = f.decal('wave', a, 2 * s, { ramp, a: 0.07, glow: 0.8 }), g2 = ends ? f.decal('wave', b, 2.4 * s, { ramp, a: 0.07, glow: 0.8 }) : null, bend = f.bend(0, above(ends ? b : a, 1), 3.4 * s);
  warp(c, a, ramp, smoke, s, false); let there = !ends; const threads = Array.from({ length: 5 }, (_, i) => ({ y: 0.3 + i * 0.32, k: c.rand(), sw: range(c, -0.5, 0.5) }));
  return () => {
    const t = f.t; if (!there && t >= T) { there = true; warp(c, b, ramp, smoke, s, true); }
    g1.progress = easeOut(t / 0.4); g1.opacity = 1 - smooth(0.1, 0.45, t); if (g2) { g2.progress = easeOut((t - T) / 0.4); g2.opacity = t < T ? 0 : 1 - smooth(T + 0.1, T + 0.5, t); }
    if (bend) { bend.p.x = easeOut((t - T) / 0.4, 2); bend.p.y = t < T ? 0 : 0.7 * (1 - smooth(T + 0.1, T + 0.4, t)); }
    if (ends && t < 0.6) for (const h of threads) {
      const head = clamp01(t / T), tail = clamp01((t - 0.06) / 0.4), n = 18, p: number[] = [];
      for (let i = 0; i < n; i++) { const u = head + (tail - head) * (i / (n - 1)), w = Math.sin(u * Math.PI); v1.lerpVectors(a, b, u); p.push(v1.x + h.sw * w, v1.y + h.y * s + Math.sin(u * 7 + h.k * 6) * 0.12 * w, v1.z + h.sw * w * 0.6); }
      c.rib.strip(p, n, { kind: 'thread', ramp, width: 0.17 * s, taper: 0.5, glow: 0.8 }, 1 - smooth(0.25, 0.6, t), 0.4, h.k * 5);
    }
    return t < 0.75;
  };
};

// ================================================================ blades
let swing = 0;
function arcSwing(c: Ctx, f: Fx, o: { r: number; T: number; tilt: number; rev: boolean; ramp: RampId; tint?: Color | number; glow: number; pitch?: number; delay?: number; body: number }): Step {
  const a = f.surface('arc', o.ramp, o.tint ?? 0xffffff), yaw = Math.atan2(f.dir.x, f.dir.z), q = new Quaternion(), e = new Quaternion(); a.q.set(2.3, o.body, 0, 0); a.glow = o.glow;
  return () => {
    const t = (f.t - (o.delay ?? 0)) / o.T; a.mesh.visible = t > 0 && t < 1;
    q.setFromAxisAngle(UP, yaw).multiply(e.setFromAxisAngle(V(0, 0, 1), o.tilt + (o.rev ? Math.PI : 0))).multiply(e.setFromAxisAngle(V(1, 0, 0), o.pitch ?? 0)); a.mesh.quaternion.copy(q);
    a.mesh.position.copy(f.at); a.mesh.scale.setScalar(o.r * (0.94 + 0.08 * easeOut(t))); a.progress = clamp01(t); return t < 1;
  };
}
const slashTrail: Script = (c, f) => {
  const i = swing++, tilt = f.tilt ?? [0.32, -0.42, 0.08, -0.2][i % 4], rev = f.reverse ?? i % 2 === 1, s = f.scale;
  const step = arcSwing(c, f, { r: 1.95 * s, T: f.duration ?? 0.32, tilt, rev, ramp: f.color ? 'mono' : 'steel', tint: f.color ?? undefined, glow: 0.75, body: 0.5 });
  return (dt) => step(dt);
};
const daggerTrail: Script = (c, f) => {
  const i = swing++, s = f.scale, base = f.tilt ?? 0, col = f.color ?? undefined, ramp: RampId = f.color ? 'mono' : 'steel';
  const a = arcSwing(c, f, { r: 1.25 * s, T: 0.22, tilt: base + 0.72, rev: i % 2 === 0, ramp, tint: col, glow: 0.75, body: 0.35 }), b = arcSwing(c, f, { r: 1.3 * s, T: 0.22, tilt: base - 0.72, rev: i % 2 === 1, ramp, tint: col, glow: 0.75, body: 0.35, delay: 0.09 });
  return (dt) => { const x = a(dt), y = b(dt); return x || y; };
};

/** Hits happen inside bodies: bring the flash to their surface, as seen from the camera. */
const surfaceHit = (c: Ctx, f: Fx, by = 0.32) => { v1.subVectors(c.cam, f.at); f.at.addScaledVector(v1.normalize(), Math.min(by, 0.3 * c.cam.distanceTo(f.at))); };
const hitSpark: Script = (c, f) => {
  const s = f.scale, d = f.dir; surfaceHit(c, f);
  c.ps.emit(1, { sprite: 'star', at: f.at, life: [0.1, 0.1], size: [1.0 * s, 1.0 * s], grow: 0.5, ramp: 'steel', glow: 0.55 }); c.ps.emit(1, { sprite: 'burst', at: f.at, life: [0.13, 0.13], size: [0.7 * s, 0.7 * s], grow: 1.7, ramp: 'steel', glow: 0.4 });
  sparks(c, f.at, 16, { ramp: 'steel', dir: d, cone: 1.1, speed: [2.5, 9], life: [0.12, 0.4], size: 0.8 * s, glow: 1.1 });
  c.ps.emit(5, { sprite: 'thin', at: f.at, dir: d, cone: 1.2, speed: [0.4, 1.6], life: [0.3, 0.6], size: [0.25 * s, 0.45 * s], grow: 2, drag: 3, opacity: 0.35, tint: 0xa89c8c, loops: 0.4, fadeOut: 0.1 }); c.fl.add(f.at, { color: LIGHT.steel, power: 6, radius: 5, life: 0.14 });
  return alive(0.05)(f);
};
const hitMagic: Script = (c, f) => {
  surfaceHit(c, f);
  const s = f.scale, tint = f.color ?? new Color(LIGHT.arcane), ramp: RampId = f.color ? 'mono' : 'arcane', soft = tint.clone().lerp(new Color(1, 1, 1), 0.15);
  c.ps.emit(1, { sprite: 'star6', at: f.at, life: [0.16, 0.16], size: [1.7 * s, 1.7 * s], grow: 0.5, ramp, tint: soft, glow: 0.75 }); c.ps.emit(1, { sprite: 'softRing', at: f.at, life: [0.28, 0.28], size: [0.4 * s, 0.4 * s], grow: 4.6, ramp, tint, glow: 0.4, fadeOut: 0 });
  c.ps.emit(8, { sprite: 'wispFire', at: f.at, radius: 0.15 * s, dir: UP, cone: 3, speed: [0.6, 2.6], life: [0.25, 0.6], size: [0.45 * s, 0.85 * s], grow: 1.5, drag: 2, loops: 0.7, ramp, tint, glow: 0.8 }); c.ps.emit(5, { sprite: 'wisp', at: f.at, radius: 0.2, dir: UP, cone: 3, speed: [0.5, 1.8], life: [0.35, 0.7], size: [0.5 * s, 0.9 * s], grow: 1.3, ramp, tint, glow: 0.55, spin: [0, 2] });
  sparks(c, f.at, 24, { ramp, tint: soft, speed: [2, 8], gravity: -5 }); embers(c, f.at, 9, 0.25 * s, ramp, soft, [0.5, 1.3]); c.fl.add(f.at, { color: tint, power: 16, radius: 8, life: 0.32 });
  return alive(0.05)(f);
};
const blockSpark: Script = (c, f) => {
  surfaceHit(c, f);
  const s = f.scale, bend = f.bend(0, f.at, 1.5 * s);
  c.ps.emit(1, { sprite: 'star6', at: f.at, life: [0.15, 0.15], size: [2.0 * s, 2.0 * s], grow: 0.45, ramp: 'steel', glow: 0.75, rot: [0.2, 0.5] }); c.ps.emit(1, { sprite: 'softRing', at: f.at, life: [0.16, 0.16], size: [0.3 * s, 0.3 * s], grow: 3.2, ramp: 'steel', glow: 0.12, fadeOut: 0 });
  sparks(c, f.at, 34, { ramp: 'steel', dir: f.dir, cone: 1.45, speed: [4, 13], life: [0.18, 0.6], glow: 1.4 }); sparks(c, f.at, 10, { ramp: 'ember', dir: f.dir, cone: 1.2, speed: [1, 5], life: [0.4, 0.9], glow: 1.2 }); c.fl.add(f.at, { color: LIGHT.steel, power: 13, radius: 7, life: 0.2 }); c.shake(f.at, 0.12);
  return () => { if (bend) { bend.p.x = easeOut(f.t / 0.22, 2); bend.p.y = 0.45 * (1 - f.t / 0.22); } return f.t < 0.22; };
};

// ================================================================ rogue, warrior
const smokeBomb: Script = (c, f) => {
  const s = f.scale, y = c.ground(f.at), g = V(f.at.x, y, f.at.z), T = f.duration ?? 3.2;
  c.ps.emit(1, { sprite: 'burst', at: above(g, 0.3), life: [0.14, 0.14], size: [2.4 * s, 2.4 * s], grow: 1.3, ramp: 'steel', glow: 0.4 }); sparks(c, above(g, 0.2), 14, { ramp: 'ember', speed: [2, 7], life: [0.15, 0.5] }); c.fl.add(above(g, 0.6), { color: 0xffd9a0, power: 50, radius: 8, life: 0.18 });
  c.ps.emit(10, { sprite: 'plume', at: above(g, 0.6 * s), radius: 0.5 * s, out: [2 * s, 4.6 * s], dir: UP, cone: 1.2, speed: [0.3, 1.8], life: [T * 0.6, T], size: [1.8 * s, 2.8 * s], grow: 1.5, growPow: 0.3, drag: 3.2, opacity: 0.92, lit: 1.7, tint: 0x7d7889, tintVar: 0.2, spin: [0, 0.25], fadeIn: 0.02, fadeOut: 0.3 });
  c.ps.emit(26, { sprite: 'smoke', at: above(g, 0.7 * s), radius: 0.7 * s, out: [1.5 * s, 5 * s], dir: UP, cone: 1.2, speed: [0.2, 1.5], life: [T * 0.6, T * 1.1], size: [1.4 * s, 2.4 * s], grow: 1.7, growPow: 0.35, drag: 3, opacity: 0.7, lit: 1.7, tint: 0x8d8898, tintVar: 0.25, loops: 1.1, spin: [0, 0.35], fadeIn: 0.03, fadeOut: 0.35, noise: 0.18, noiseFreq: 0.5 });
  ringDust(c, g, 0.6 * s, 16, [4 * s, 7 * s], 0x6a6474); const wave = f.decal('wave', g, 4 * s, { ramp: 'mono', a: 0.06, b: 0.35, tint: 0x8d86a0, glow: 0.05 });
  return () => { wave.progress = easeOut(f.t / 0.45); wave.opacity = 1 - smooth(0.1, 0.5, f.t); return f.t < 0.6; };
};
const poison: Script = (c, f) => {
  const s = f.scale, T = f.duration ?? 4, on = f.follow !== null, pool = on ? null : f.decal('pool', f.at, 2.5 * s, { ramp: 'poison', a: 0.8, b: 0.5, glow: 0.85, height: 1 }), l = f.light(f.at, { color: LIGHT.poison, power: on ? 4 : 9, radius: 6, life: 1, attack: 0.4 });
  if (!on) { c.ps.emit(14, { sprite: 'drops', at: above(f.at, 0.2), dir: UP, cone: 1.2, speed: [1.5, 4.5], life: [0.4, 0.8], size: [0.3, 0.6], gravity: -9, opacity: 0.8, tint: 0x7da010, lit: 1.3 }); }
  return (dt) => {
    const e = envelope(f, T, 0.35, 0.7); if (e < 0) return false; const o = on ? above(f.at, 0.9) : f.at, R = on ? 0.45 : 2.0 * s;
    if (pool) { pool.at.copy(f.at); pool.progress = easeOut(f.t / 0.6) * 1.25; pool.opacity = e; } l.at.copy(above(o, 0.5));
    if (e > 0.5) {
      f.rate('fume', on ? 9 : 15, dt, { sprite: 'wispy', at: above(o, on ? 0 : 0.15), radius: R, flat: on ? 0.2 : 1, dir: UP, cone: 0.4, speed: [0.3, 0.9], life: [1, 2.1], size: [on ? 0.45 : 0.9, on ? 0.8 : 1.6], grow: 1.8, opacity: 0.34, tint: 0x8aa82a, lit: 1.35, loops: 0.7, noise: 0.25, fadeIn: 0.3, fadeOut: 0.3 }, false);
      f.rate('glow', on ? 5 : 8, dt, { sprite: 'glow', at: above(o, 0.3), radius: R, flat: 0.8, dir: UP, cone: 0.3, speed: [0.3, 0.8], life: [0.8, 1.5], size: [0.5, 0.95], grow: 1.3, ramp: 'poison', glow: 0.09, fadeIn: 0.35, spin: [0, 0.8] }, false);
      f.rate('bubble', on ? 5 : 16, dt, { sprite: 'bubble', at: above(o, 0.06), radius: R, flat: on ? 0 : 1, dir: UP, cone: 0.2, speed: [0.05, 0.45], life: [0.4, 1.1], size: [0.06, 0.2], grow: 1.7, ramp: 'poison', glow: 0.6, rot: [0, 0], fadeIn: 0.2, fadeOut: 0.9 }, false);
    }
    return true;
  };
};
const shieldWave: Script = (c, f) => {
  const s = f.scale, y = c.ground(f.at), g = V(f.at.x, y, f.at.z), d = V(f.dir.x, 0, f.dir.z).normalize(), yaw = Math.atan2(d.x, d.z), o = V(f.at.x, Math.max(f.at.y, y + 0.9), f.at.z).addScaledVector(d, 0.5);
  const arcs = [0, 1, 2].map((i) => { const a = f.surface('arc', 'steel', 0xfff0d8); a.q.set(0.9, 0.25, 0, 0); a.mesh.quaternion.setFromAxisAngle(UP, yaw + (i - 1) * 0.42).multiply(new Quaternion().setFromAxisAngle(V(0, 0, 1), Math.PI / 2)); return a; });
  const bend = f.bend(0, o, 4 * s); f.dir.copy(d);
  c.ps.emit(1, { sprite: 'star', at: o, life: [0.16, 0.16], size: [2.8 * s, 2.8 * s], grow: 0.5, ramp: 'steel', glow: 0.7 }); sparks(c, o, 26, { ramp: 'steel', dir: d, cone: 0.7, speed: [6, 16], life: [0.2, 0.5] });
  c.ps.emit(26, { sprite: 'smoke', at: above(g, 0.2), dir: d, cone: 0.65, speed: [5, 12], life: [0.6, 1.3], size: [0.6, 1.1], grow: 2.4, drag: 2.8, opacity: 0.42, tint: DUST, loops: 0.6, fadeOut: 0.1, floor: y + 0.1 }); c.ps.emit(26, { sprite: 'streak', at: o, radius: 0.5, dir: d, cone: 0.6, speed: [8, 18], life: [0.2, 0.42], size: [0.03, 0.07], stretch: 0.045, drag: 2, ramp: 'steel', glow: 0.7 });
  c.fl.add(o, { color: LIGHT.steel, power: 70, radius: 9, life: 0.3 }); c.shake(o, 0.35); debris(c, V(g.x + d.x, g.y, g.z + d.z), 6, 5, [0.05, 0.13], 1.6);
  return () => { const t = f.t / 0.42; arcs.forEach((a) => { a.mesh.position.copy(o).addScaledVector(d, easeOut(t, 2) * 3.6 * s); a.mesh.scale.setScalar((0.55 + 1.35 * easeOut(t, 2)) * s); a.progress = 0.25 + 0.75 * clamp01(t); a.opacity = 1 - smooth(0.35, 1, t); a.glow = 0.5; }); if (bend) { bend.mesh.position.copy(o).addScaledVector(d, easeOut(t, 2) * 2.5); bend.p.x = easeOut(t, 2); bend.p.y = 1 - clamp01(t); } return t < 1; };
};
const groundSlam: Script = (c, f) => {
  const s = f.scale, y = c.ground(f.at), g = V(f.at.x, y, f.at.z), crack = f.decal('cracks', g, 4 * s, { ramp: 'ember', a: Math.floor(c.rand() * 4), glow: 1, height: 1.4, yaw: c.rand() * 6 }), wave = f.decal('wave', g, 5.4 * s, { ramp: 'ember', a: 0.05, b: 0.5, tint: DUST, glow: 0.3, height: 2 }), bend = f.bend(0, above(g, 0.4), 7 * s);
  c.ps.emit(1, { sprite: 'burst', at: above(g, 0.35), life: [0.14, 0.14], size: [3.4 * s, 3.4 * s], grow: 1.3, ramp: 'ember', glow: 0.45 }); ringDust(c, g, 0.6 * s, 34, [4 * s, 10 * s], DUST, [0.9, 1.7], [0.8, 1.9], 0.55);
  c.ps.emit(12, { sprite: 'plume', at: above(g, 0.3), radius: 1.1 * s, flat: 1, dir: UP, cone: 0.35, speed: [1.2, 3.6], life: [0.7, 1.4], size: [1.0 * s, 1.9 * s], grow: 1.5, drag: 1.8, gravity: -2, opacity: 0.7, tint: 0x8d7c64, tintVar: 0.15, fadeOut: 0.25 });
  c.ps.emit(40, { sprite: 'chip', at: above(g, 0.1), radius: 1.6 * s, flat: 1, dir: UP, cone: 0.6, speed: [2, 8], life: [0.5, 1.2], size: [0.05, 0.16], grow: 0.8, gravity: -13, opacity: 1, tint: 0x877b6c, tintVar: 0.3, spin: [3, 12], floor: y + 0.03, fadeOut: 0.8 }); sparks(c, above(g, 0.2), 26, { speed: [3, 11], cone: 1.4 }); debris(c, g, 16, 8, [0.09, 0.3], 2.6);
  // slabs heave up around the blow
  for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU + range(c, -0.2, 0.2), r = range(c, 0.9, 1.7) * s, h = range(c, 0.35, 0.75); c.sol.add('rock', onRing(g, a, r, -0.06), { scale: V(0.55, h, 0.4).multiplyScalar(s), quat: growAlong(V(Math.sin(a) * 0.9, 1, Math.cos(a) * 0.9), a), delay: 0.02 * i * 0.5, grow: 0.09, life: range(c, 2.6, 3.4), shrink: 0.6, sink: 0.6 }); }
  c.fl.add(above(g, 0.8), { color: 0xff9a50, power: 120, radius: 11, life: 0.4 }); c.shake(g, 0.8);
  return () => { const t = f.t; crack.progress = clamp01(t / 0.14); crack.glow = 0.62 * (1 - smooth(0.15, 1.3, t)) + 0.02; crack.opacity = 1 - smooth(4, 6, t); wave.progress = easeOut(t / 0.55) * 0.98; wave.opacity = 1 - smooth(0.15, 0.55, t); if (bend) { bend.p.x = easeOut(t / 0.5, 2); bend.p.y = 1 - smooth(0.2, 0.5, t); } return t < 6; };
};
const warCry: Script = (c, f) => {
  const s = f.scale, g = f.at.clone(), o = above(g, 1.25), waves = [0, 1, 2].map(() => f.decal('wave', g, 6 * s, { ramp: 'red', a: 0.045, glow: 0.5, height: 1.6 })), bends = [0, 1, 2].map(() => f.bend(0, o, 5 * s)), beam = f.surface('beam', 'red', 0xffc8a0); beam.q.set(0.7, 1.3, 1, 0);
  c.ps.emit(1, { sprite: 'burst', at: o, life: [0.35, 0.35], size: [2.4 * s, 2.4 * s], grow: 2, ramp: 'red', glow: 0.35, fadeOut: 0 }); c.ps.emit(34, { sprite: 'streak', at: above(g, 0.1), radius: 0.8 * s, ring: true, dir: UP, cone: 0.12, speed: [2.5, 7], life: [0.35, 0.9], size: [0.03, 0.06], stretch: 0.1, drag: 1.2, ramp: 'red', glow: 0.8, delay: [0, 0.35] }); embers(c, o, 26, 0.9 * s, 'red'); ringDust(c, g, 0.5, 14, [3, 6]);
  c.fl.add(o, { color: LIGHT.red, power: 90, radius: 11, life: 0.8, attack: 0.05 }); c.shake(o, 0.35);
  return () => { const t = f.t; waves.forEach((w, i) => { const u = t - i * 0.17; w.progress = u < 0 ? 0 : easeOut(u / 0.75, 2); w.opacity = u < 0 ? 0 : 1 - smooth(0.25, 0.75, u); const b = bends[i]; if (b) { b.p.x = clamp01(u / 0.5); b.p.y = u < 0 ? 0 : 0.9 * (1 - clamp01(u / 0.5)); } }); beam.mesh.position.copy(f.follow ? f.at : g); beam.mesh.scale.set(0.95 * s, 2.8 * s, 0.95 * s); beam.opacity = smooth(0, 0.08, t) * (1 - smooth(0.3, 0.95, t)); beam.glow = 0.55; return t < 1.15; };
};

// ================================================================ ranger
const arrowBase = (fire: boolean): Script => (c, f) => {
  const s = f.scale, a = c.sol.add('arrow', f.at, { scale: V(s, s, s), life: 1e6, shrink: 0.3 }), air = new Trail({ kind: 'air', ramp: 'steel', width: 0.028 * s, taper: 0.8, tint: new Color(0xdfe6ee) }, 0.22, 0), hot = fire ? new Trail({ kind: 'fire', ramp: 'ember', width: 0.13 * s, taper: 0.9, glow: 0.75 }, 0.24, c.rand()) : null;
  const l = fire ? f.light(f.at, { color: LIGHT.ember, power: 11, radius: 7, life: 1, flicker: 0.3 }) : null, d = f.dir.clone(); let done = false; a.quat.copy(pointAlong(d)); if (!fire) c.ps.emit(2, { sprite: 'thin', at: f.at, dir: d, cone: 0.4, speed: [0.5, 1.4], life: [0.2, 0.35], size: [0.15, 0.25], grow: 2, opacity: 0.2, tint: 0xcccccc });
  return (dt) => {
    if (f.stopping) {
      if (!done) {
        done = true; const out = v1.copy(d).negate().clone(); a.life = a.age + 5; a.pos.copy(f.at).addScaledVector(d, 0.08);
        c.ps.emit(5, { sprite: 'thin', at: f.at, dir: out, cone: 1, speed: [0.4, 1.6], life: [0.3, 0.7], size: [0.18, 0.34], grow: 2, drag: 2, opacity: 0.35, tint: DUST, loops: 0.4 }); c.ps.emit(8, { sprite: 'chip', at: f.at, dir: out, cone: 1, speed: [1, 4], life: [0.25, 0.55], size: [0.02, 0.05], gravity: -11, opacity: 1, tint: 0x8a7355, spin: [4, 12] });
        if (fire) { f.end(); a.life = a.age + 1.6; c.ps.emit(6, { sprite: 'fireball', at: f.at, radius: 0.1, dir: UP, cone: 1.6, speed: [0.4, 1.8], life: [0.25, 0.5], size: [0.4 * s, 0.75 * s], grow: 1.5, loops: 0.4, ramp: 'ember', glow: 0.55, opacity: 0.3 }); sparks(c, f.at, 18, { dir: out, cone: 1.4, speed: [2, 7] }); embers(c, f.at, 8, 0.2); c.fl.add(f.at, { color: LIGHT.ember, power: 45, radius: 8, life: 0.5, flicker: 0.3 }); }
      }
      air.draw(c.rib, c.time, 0.5); hot?.draw(c.rib, c.time, 1 - f.since / 0.25);
      if (fire && f.since < 1.3) f.rate('burn', 12, dt, { sprite: 'flame', at: f.at, radius: 0.05, life: [0.3, 0.55], size: [0.22, 0.38], loops: 0.7, ramp: 'ember', glow: 0.9, opacity: 0.2, fadeIn: 0.2 }, false);
      return f.since < (fire ? 1.4 : 0.3);
    }
    if (f.vel.lengthSq() > 0.5) d.copy(f.vel).normalize(); pointAlong(d, a.quat); a.pos.copy(f.at); v2.copy(f.at).addScaledVector(d, -0.7 * s); air.push(v2, c.time); air.draw(c.rib, c.time, 0.55);
    if (fire) { v3.copy(f.at).addScaledVector(d, -0.08); hot!.push(v3, c.time); hot!.draw(c.rib, c.time, 1); l!.at.copy(f.at); const from = f.prev; f.rate('flame', 80, dt, { sprite: 'fireball', at: v3, from, radius: 0.03, inherit: v2.copy(f.vel).multiplyScalar(0.9), life: [0.08, 0.17], size: [0.24 * s, 0.36 * s], grow: 0.7, loops: 0.3, ramp: 'ember', glow: 0.5, opacity: 0.3 }); f.rate('ember', 40, dt, { sprite: 'ember', at: f.at, radius: 0.05, inherit: v2.copy(f.vel).multiplyScalar(0.12), speed: [0.2, 1], cone: 3, life: [0.3, 0.9], size: [0.02, 0.05], gravity: -1.5, noise: 0.4, ramp: 'ember', glow: 1.4 }); f.rate('smoke', 16, dt, { sprite: 'thin', at: f.at, inherit: v2.copy(f.vel).multiplyScalar(0.05), life: [0.4, 0.9], size: [0.16, 0.3], grow: 2.6, opacity: 0.2, tint: SMOKE, loops: 0.5, gravity: 0.4 }); }
    if (f.t > 12) { a.dead = true; return false; } return true;
  };
};
const arrowRain: Script = (c, f) => {
  const s = f.scale, g = V(f.at.x, c.ground(f.at), f.at.z), T = f.duration ?? 2, R = 4 * s, glyph = f.decal('glyph', g, R, { ramp: 'nature', a: 3, b: 0.03, glow: 0.7, height: 2 });
  interface A { s: Solid; to: Vector3; t0: number; hit: boolean; from: Vector3 } const list: A[] = [], n = Math.round(46 * Math.min(1.2, 0.5 + c.ps.density * 0.5)), lean = V(f.dir.x * -4, 15, f.dir.z * -4), FT = 0.3;
  for (let i = 0; i < n; i++) { const r = R * 0.95 * Math.sqrt(c.rand()), a = c.rand() * TAU, to = onRing(g, a, r); to.y = c.ground(V(to.x, g.y + 0.5, to.z)); const t0 = 0.35 + (i / n) * (T - 0.4) + range(c, 0, 0.08), from = to.clone().add(lean).add(V(range(c, -1, 1), 0, range(c, -1, 1))); list.push({ s: c.sol.add('arrow', from, { delay: t0, life: FT + range(c, 1.4, 2.4), shrink: 0.4, quat: pointAlong(v1.subVectors(to, from), new Quaternion()), sink: 0.3 }), to, t0, hit: false, from }); }
  return (dt) => {
    const t = f.t; glyph.progress = clamp01(t / 0.4); glyph.opacity = smooth(0, 0.2, t) * (1 - smooth(T, T + 0.6, t));
    for (const a of list) {
      const u = (t - a.t0) / FT; if (u < 0 || a.hit) continue;
      if (u < 1) { a.s.pos.lerpVectors(a.from, a.to, u); v1.lerpVectors(a.from, a.to, Math.max(0, u - 0.28)); const p = [a.s.pos.x, a.s.pos.y, a.s.pos.z, (a.s.pos.x + v1.x) / 2, (a.s.pos.y + v1.y) / 2, (a.s.pos.z + v1.z) / 2, v1.x, v1.y, v1.z]; c.rib.strip(p, 3, { kind: 'glow', ramp: 'nature', width: 0.035, taper: 0.9, glow: 0.6 }, 0.75); }
      else { a.hit = true; a.s.pos.copy(a.to).addScaledVector(v1.subVectors(a.to, a.from).normalize(), 0.1); c.ps.emit(3, { sprite: 'smoke', at: above(a.to, 0.08), dir: UP, cone: 1, speed: [0.4, 1.6], life: [0.4, 0.9], size: [0.25, 0.5], grow: 2, drag: 2, opacity: 0.4, tint: DUST, loops: 0.5 }); c.ps.emit(5, { sprite: 'chip', at: above(a.to, 0.05), dir: UP, cone: 0.9, speed: [1.5, 4.5], life: [0.3, 0.6], size: [0.025, 0.06], gravity: -11, opacity: 1, tint: 0x857662, spin: [3, 9] }); c.ps.emit(2, { sprite: 'leaf', at: above(a.to, 0.1), dir: UP, cone: 1, speed: [0.8, 2], life: [0.9, 1.7], size: [0.07, 0.13], gravity: -1.6, drag: 1.5, noise: 0.5, opacity: 1, tint: 0x6c8c34, lit: 1.3, spin: [1, 5] }); c.ps.emit(1, { sprite: 'star', at: above(a.to, 0.08), life: [0.1, 0.1], size: [0.6, 0.6], ramp: 'nature', glow: 0.4 }); }
    }
    if (t < T) f.rate('mote', 14, dt, { sprite: 'ember', at: above(g, 0.1), radius: R * 0.9, flat: 1, dir: UP, cone: 0.3, speed: [0.3, 1.2], life: [0.7, 1.5], size: [0.03, 0.07], noise: 0.3, ramp: 'nature', glow: 1.1, fadeIn: 0.2 }, false);
    return t < T + 0.7;
  };
};
const rootTrap: Script = (c, f) => {
  const s = f.scale, g = V(f.at.x, c.ground(f.at), f.at.z), T = f.duration ?? 3, R = 1.15 * s, glyph = f.decal('glyph', g, 2.2 * s, { ramp: 'nature', a: 3, b: 0.05, glow: 0.8 }), crack = f.decal('cracks', g, 1.9 * s, { ramp: 'nature', a: 1, glow: 0.6, height: 1 }), l = f.light(above(g, 0.6), { color: LIGHT.nature, power: 14, radius: 7, life: 1, attack: 0.2 }), roots: Solid[] = [];
  for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU + range(c, -0.15, 0.15), h = range(c, 1.0, 1.75) * s, r = R * range(c, 0.82, 1.1); roots.push(c.sol.add('root', onRing(g, a, r), { scale: V(1.2 * s * range(c, 0.8, 1.2) * (c.rand() < 0.5 ? -1 : 1), h, 1.25 * s), quat: new Quaternion().setFromAxisAngle(UP, a), delay: 0.03 + i * 0.012, grow: 0.26, life: T + range(c, 0.2, 0.5), shrink: 0.5, sink: h })); }
  ringDust(c, g, R, 14, [0.5, 2.4], 0x7d6a4e, [0.45, 0.85]); c.ps.emit(26, { sprite: 'chip', at: g, radius: R, ring: true, dir: UP, cone: 0.6, speed: [1.5, 5], life: [0.4, 0.9], size: [0.04, 0.11], gravity: -11, opacity: 1, tint: 0x55432c, spin: [3, 10], floor: g.y + 0.02 }); c.ps.emit(24, { sprite: 'leaf', at: above(g, 0.4), radius: R, dir: UP, cone: 1, speed: [1, 3.6], life: [1, 2.4], size: [0.09, 0.17], gravity: -1.7, drag: 1.4, noise: 0.6, opacity: 1, tint: 0x64862c, tintVar: 0.4, lit: 1.4, spin: [1, 5], floor: g.y + 0.03 }); c.shake(g, 0.2);
  return (dt) => { const e = envelope(f, T, 0.2, 0.5); if (e < 0) return false; if (f.stopping) for (const r of roots) r.life = Math.min(r.life, r.age - r.delay + 0.5); glyph.progress = clamp01(f.t / 0.35); glyph.opacity = e; glyph.glow = 0.65 + 0.12 * Math.sin(f.t * 4); crack.progress = clamp01(f.t / 0.2); crack.opacity = e; f.rate('mote', 11, dt, { sprite: 'ember', at: above(g, 0.2), radius: R * 1.2, flat: 0.8, dir: UP, cone: 0.4, speed: [0.2, 0.9], life: [0.8, 1.7], size: [0.03, 0.065], noise: 0.35, ramp: 'nature', glow: 1.2, fadeIn: 0.2 }, false); return true; };
};

// ================================================================ cleric
const motes = (f: Fx, dt: number, at: Vector3, r: number, n: number, ramp: RampId = 'holy') => f.rate('motes', n, dt, { sprite: 'ember', at, radius: r, flat: 1, dir: UP, cone: 0.18, speed: [0.5, 1.8], life: [0.9, 2], size: [0.03, 0.085], grow: 0.5, noise: 0.22, ramp, glow: 1.4, fadeIn: 0.2 }, false);
const holyLight: Script = (c, f) => {
  const s = f.scale, g = V(f.at.x, c.ground(f.at), f.at.z), T = f.duration ?? 1.3, b1 = f.surface('beam', 'holy'), b2 = f.surface('beam', 'holy'), glyph = f.decal('glyph', g, 1.6 * s, { ramp: 'holy', a: 0, b: -0.06, glow: 0.9 }), pool = f.decal('light', g, 4.5 * s, { tint: 0xffc870, height: 2 }), l = f.light(above(g, 1.6), { color: LIGHT.holy, power: 90, radius: 13, life: 1, attack: 0.12 }); b1.q.set(0.5, -0.9, 0.55, 0); b2.q.set(0.9, -1.8, 0.7, 0);
  c.ps.emit(3, { sprite: 'shaft', at: above(g, 3.2), radius: 0.6 * s, flat: 1, life: [T, T], size: [6 * s, 8 * s], ramp: 'holy', glow: 0.17, rot: [-0.06, 0.06], fadeIn: 0.12, fadeOut: 0.3 });
  return (dt) => {
    const e = envelope(f, T, 0.14, 0.45); if (e < 0) return false; const w = 0.35 + 0.65 * easeOut(f.t / 0.22);
    b1.mesh.position.copy(g); b1.mesh.scale.set(1.15 * s * w, 9, 1.15 * s * w); b1.opacity = e * 0.75; b1.glow = 0.5; b2.mesh.position.copy(g); b2.mesh.scale.set(0.42 * s * w, 11, 0.42 * s * w); b2.opacity = e; b2.glow = 0.75; glyph.progress = clamp01(f.t / 0.3); glyph.opacity = e; pool.opacity = e * 0.75; l.power = 90 * e;
    if (f.at_(0.1, dt)) { c.ps.emit(1, { sprite: 'star6', at: above(g, 0.5), life: [0.3, 0.3], size: [3 * s, 3 * s], grow: 0.6, ramp: 'holy', glow: 0.55, rot: [0, 0] }); sparks(c, above(g, 0.2), 24, { ramp: 'holy', speed: [2, 7], cone: 1.4, gravity: -4 }); }
    motes(f, dt, above(g, 0.1), 1.2 * s, 46 * e); f.rate('fall', 16, dt, { sprite: 'dot', at: above(g, 5), radius: 0.7 * s, flat: 0.3, dir: v1.set(0, -1, 0), cone: 0.05, speed: [2, 5], life: [0.6, 1.1], size: [0.05, 0.11], ramp: 'holy', glow: 0.9, fadeIn: 0.2 }, false); return true;
  };
};
/** Two ribbons winding upwards around a body. */
const helix = (c: Ctx, at: Vector3, t: number, T: number, r: number, h: number, ramp: RampId, alpha: number, turns = 1.6, strands = 2) => {
  const head = t / T, n = 30;
  for (let k = 0; k < strands; k++) { const p: number[] = []; let m = 0; for (let i = 0; i < n; i++) { const u = head - (i / (n - 1)) * 0.42; if (u < 0 || u > 1) continue; const a = u * turns * TAU + (k * TAU) / strands, q = r * (1 - u * 0.35); p.push(at.x + Math.sin(a) * q, at.y + 0.05 + u * h, at.z + Math.cos(a) * q); m++; } c.rib.strip(p, m, { kind: 'thread', ramp, width: 0.1, taper: 0.9, glow: 0.9 }, alpha, 1, k * 1.3); }
};
const heal: Script = (c, f) => {
  const s = f.scale, T = f.duration ?? 1.7, glyph = f.decal('glyph', f.at, 1.15 * s, { ramp: 'holy', a: 0, b: 0.09, glow: 0.7, height: 0.8 }), l = f.light(f.at, { color: 0xe8e08a, power: 20, radius: 7, life: 1, attack: 0.25 }), col = f.surface('beam', 'holy', 0xe6ffc0); col.q.set(0.6, 0.55, 1, 0);
  return (dt) => {
    const e = envelope(f, T, 0.2, 0.5); if (e < 0) return false; const o = above(f.at, 1); glyph.at.copy(f.at); glyph.progress = clamp01(f.t / 0.4); glyph.opacity = e * 0.9; l.at.copy(o); l.power = 20 * e; col.mesh.position.copy(f.at); col.mesh.scale.set(0.75 * s, 2.5 * s, 0.75 * s); col.opacity = e * 0.55; col.glow = 0.4;
    helix(c, f.at, f.t, 1.35, 0.72 * s, 2.3 * s, 'holy', e); helix(c, f.at, f.t - 0.22, 1.35, 0.6 * s, 2.0 * s, 'nature', e * 0.8);
    f.rate('mote', 34 * e, dt, { sprite: 'ember', at: above(f.at, 0.15), radius: 0.7 * s, flat: 0.9, dir: UP, cone: 0.1, speed: [0.7, 1.9], life: [0.8, 1.6], size: [0.04, 0.1], grow: 0.4, noise: 0.18, ramp: 'holy', glow: 1.3, fadeIn: 0.2 }, false); f.rate('green', 18 * e, dt, { sprite: 'dot', at: above(f.at, 0.2), radius: 0.65 * s, flat: 0.8, dir: UP, cone: 0.1, speed: [0.5, 1.5], life: [0.8, 1.5], size: [0.08, 0.17], noise: 0.2, ramp: 'nature', glow: 0.8, fadeIn: 0.25 }, false); f.rate('leafl', 6 * e, dt, { sprite: 'glint', at: o, radius: 0.6 * s, life: [0.3, 0.6], size: [0.2, 0.42], ramp: 'holy', glow: 0.7, fadeIn: 0.4, rot: [0, 0] }, false); return true;
  };
};
const sanctuary: Script = (c, f) => {
  const s = f.scale, R = 5 * s, g = V(f.at.x, c.ground(f.at), f.at.z), T = f.duration ?? 6, dome = f.surface('dome', 'holy'), glyph = f.decal('glyph', g, R * 0.98, { ramp: 'holy', a: 0, b: 0.015, glow: 0.75, height: 2.4 }), pool = f.decal('light', g, R * 1.5, { tint: 0xffc46a, height: 3 }), l = f.light(above(g, 2), { color: LIGHT.holy, power: 55, radius: 15, life: 1, attack: 0.4 }), wave = f.decal('wave', g, R * 1.3, { ramp: 'holy', a: 0.05, glow: 0.8, height: 2 });
  c.ps.emit(1, { sprite: 'star6', at: above(g, 1), life: [0.35, 0.35], size: [4 * s, 4 * s], grow: 0.6, ramp: 'holy', glow: 0.5, rot: [0, 0] }); c.ps.emit(30, { sprite: 'dot', at: above(g, 0.1), radius: R, ring: true, dir: UP, cone: 0.1, speed: [1, 4.5], life: [0.6, 1.4], size: [0.08, 0.18], drag: 1.2, ramp: 'holy', glow: 1 });
  return (dt) => { const e = envelope(f, T, 0.3, 0.8); if (e < 0) return false; dome.mesh.position.copy(g); dome.mesh.scale.set(R, R * 0.82, R); dome.progress = clamp01(f.t / 0.9); dome.opacity = e * 0.9; dome.glow = 0.5 + 0.05 * Math.sin(f.t * 2.2); glyph.progress = clamp01(f.t / 0.8); glyph.opacity = e; pool.opacity = e * 0.4; l.power = 55 * e; wave.progress = easeOut(f.t / 0.8); wave.opacity = 1 - smooth(0.3, 0.8, f.t); motes(f, dt, above(g, 0.05), R * 0.92, 34 * e * s); f.rate('rune', 3.5 * e, dt, { sprite: 'rune', at: above(g, 0.3), radius: R * 0.8, flat: 1, dir: UP, cone: 0.05, speed: [0.35, 0.8], life: [2, 3.4], size: [0.22, 0.36], ramp: 'holy', glow: 0.45, fadeIn: 0.3, rot: [0, 0] }, false); return true; };
};
const smite: Script = (c, f) => {
  const s = f.scale, g = V(f.at.x, c.ground(f.at), f.at.z), A = 0.16, beam = f.surface('beam', 'holy'), crack = f.decal('cracks', g, 2.4 * s, { ramp: 'holy', a: 2, glow: 0, height: 1.2, opacity: 0 }), wave = f.decal('wave', g, 3.6 * s, { ramp: 'holy', a: 0.06, b: 0.2, tint: DUST, glow: 0.9, opacity: 0 }), glyph = f.decal('glyph', g, 1.5 * s, { ramp: 'holy', a: 0, b: 0.2, glow: 0.8 }), bend = f.bend(0, above(g, 0.6), 4 * s); beam.q.set(1.1, -4.5, 0.25, 0); let arcs: Arc[] = [], next = 0;
  return (dt) => {
    const t = f.t, u = t - A; glyph.progress = clamp01(t / A); glyph.opacity = 1 - smooth(0.3, 0.7, t);
    if (f.at_(A, dt)) {
      c.ps.emit(1, { sprite: 'star6', at: above(g, 0.7), life: [0.2, 0.2], size: [6 * s, 6 * s], grow: 0.45, ramp: 'holy', glow: 0.8, rot: [0, 0] }); c.ps.emit(1, { sprite: 'burst', at: above(g, 0.7), life: [0.3, 0.3], size: [3 * s, 3 * s], grow: 1.6, ramp: 'holy', glow: 0.5, fadeOut: 0 }); sparks(c, above(g, 0.3), 56, { ramp: 'holy', speed: [4, 14], cone: 1.5 }); embers(c, above(g, 0.4), 26, 0.8 * s, 'holy'); ringDust(c, g, 0.4, 16, [3, 7]); c.ps.emit(14, { sprite: 'wispFire', at: above(g, 0.3), radius: 0.4, out: [2, 5], dir: UP, cone: 1, speed: [0.5, 3], life: [0.18, 0.42], size: [0.8, 1.5], grow: 1.5, drag: 2, ramp: 'holy', glow: 0.42, loops: 0.6 });
      c.fl.add(above(g, 1.5), { color: 0xffe2a8, power: 330, radius: 16, life: 0.5 }); c.shake(g, 0.55); debris(c, g, 6, 6, [0.05, 0.14], 1.6);
    }
    if (u > 0 && u < 0.32) { if (c.time > next) { next = c.time + 0.04; arcs = []; const top = above(g, 13).add(V(range(c, -0.6, 0.6), 0, range(c, -0.6, 0.6))); boltSet(c, top, g, arcs, 0.13 * s, 3, 1e9); } for (const a of arcs) c.rib.strip(a.pts, a.n, { kind: 'bolt', ramp: 'holy', width: a.w * 2.4, taper: 0.1, glow: 0.9 }, a.a * (1 - smooth(0.15, 0.32, u)), 0); }
    const w = u < 0 ? 0.12 : (0.75 * (1 - smooth(0.08, 0.5, u)) + 0.05); beam.mesh.position.copy(g); beam.mesh.scale.set(w * s, 14, w * s); beam.opacity = u < 0 ? smooth(0, A, t) * 0.7 : 1 - smooth(0.18, 0.55, u); beam.glow = u < 0 ? 0.5 : 1.1;
    if (u > 0) { crack.opacity = 1 - smooth(2.4, 3.6, u); crack.progress = clamp01(u / 0.1); crack.glow = 1.3 * (1 - smooth(0.2, 1.8, u)) + 0.02; wave.progress = easeOut(u / 0.5); wave.opacity = 1 - smooth(0.15, 0.5, u); if (bend) { bend.p.x = easeOut(u / 0.45, 2); bend.p.y = 1 - smooth(0.2, 0.45, u); } } else if (bend) bend.p.y = 0;
    return u < 3.6;
  };
};

// ================================================================ warlock
const shadowBolt: Script = (c, f) => {
  const s = f.scale, trail = new Trail({ kind: 'fire', ramp: 'shadow', width: 0.36 * s, taper: 0.8, glow: 0.75 }, 0.4, c.rand()), coil = [0, 1].map((i) => new Trail({ kind: 'glow', ramp: 'shadow', width: 0.05 * s, taper: 1, glow: 0.9 }, 0.34, i)), l = f.light(f.at, { color: LIGHT.shadow, power: 20, radius: 9, life: 1, attack: 0.1 }), orb = f.surface('orb', 'shadow'), d = f.dir.clone(), hole = f.surface('rift', 'shadow'); let done = false;
  c.ps.emit(16, { sprite: 'dot', at: f.at, radius: 0.55 * s, target: f.at.clone(), mode: 'vortex', pull: 2.6, life: [0.15, 0.32], size: [0.08, 0.16], ramp: 'shadow', glow: 0.9 }); c.ps.emit(5, { sprite: 'wispFire', at: f.at, dir: d, cone: 1.2, speed: [0.5, 2.5], life: [0.2, 0.4], size: [0.22, 0.4], grow: 1.4, ramp: 'shadow', glow: 0.3, loops: 0.5 });
  return (dt) => {
    if (f.stopping) {
      if (!done) {
        done = true; f.end(); const o = f.at.clone();
        c.ps.emit(1, { sprite: 'star', at: o, life: [0.18, 0.18], size: [2.4 * s, 2.4 * s], grow: 0.4, ramp: 'shadow', glow: 0.75 }); c.ps.emit(1, { sprite: 'softRing', at: o, life: [0.4, 0.4], size: [0.5, 0.5], grow: 5.5 * s, ramp: 'shadow', glow: 0.4, fadeOut: 0 }); c.ps.emit(18, { sprite: 'wispFire', at: o, radius: 0.2, dir: UP, cone: 3, speed: [1, 4.6], life: [0.3, 0.8], size: [0.7 * s, 1.3 * s], grow: 1.5, drag: 2.4, loops: 0.7, ramp: 'shadow', glow: 0.34, opacity: 0.25 });
        c.ps.emit(9, { sprite: 'smoke', at: o, radius: 0.3, dir: UP, cone: 3, speed: [0.4, 1.8], life: [0.8, 1.7], size: [0.7, 1.2], grow: 2, drag: 1.5, opacity: 0.55, tint: 0x2a2036, loops: 0.7, noise: 0.25, fadeOut: 0.15 }); c.ps.emit(26, { sprite: 'dot', at: o, radius: 0.25, dir: UP, cone: 3, speed: [1.5, 5], target: o, mode: 'orbit', pull: 1.4, life: [0.5, 1.2], size: [0.05, 0.12], drag: 2, ramp: 'shadow', glow: 1 }); sparks(c, o, 22, { ramp: 'shadow', gravity: -3, speed: [2, 8] }); c.fl.add(o, { color: 0x86f08a, power: 80, radius: 10, life: 0.4 }); c.shake(o, 0.15);
      }
      const a = trail.draw(c.rib, c.time, 1 - f.since / 0.4); for (const k of coil) k.draw(c.rib, c.time, 1 - f.since / 0.3); return a && f.since < 0.42;
    }
    if (f.vel.lengthSq() > 0.5) d.copy(f.vel).normalize(); const g = easeOut(f.t / 0.15), side = v1.crossVectors(d, Math.abs(d.y) > 0.9 ? V(1, 0, 0) : UP).normalize(), up = v3.crossVectors(side, d);
    trail.push(f.at, c.time); trail.draw(c.rib, c.time, 0.95); coil.forEach((k, i) => { const a = f.t * 24 + i * Math.PI; k.push(v2.copy(f.at).addScaledVector(side, Math.cos(a) * 0.24 * s).addScaledVector(up, Math.sin(a) * 0.24 * s), c.time); k.draw(c.rib, c.time, 0.9); });
    hole.mesh.position.copy(f.at); hole.mesh.scale.setScalar(0.15 * s * g); hole.glow = 1; orb.mesh.position.copy(f.at); orb.mesh.scale.setScalar(0.25 * s * g); orb.glow = 0.32; l.at.copy(f.at);
    f.rate('flame', 70, dt, { sprite: 'wispFire', at: f.at, radius: 0.12 * s, inherit: v2.copy(f.vel).multiplyScalar(0.72), speed: [0.2, 0.9], cone: 3, life: [0.16, 0.4], size: [0.45 * s, 0.8 * s], grow: 0.7, loops: 0.6, gravity: 1, ramp: 'shadow', glow: 0.32, fadeIn: 0.15 }); f.rate('smoke', 34, dt, { sprite: 'wispy', at: f.at, radius: 0.1, inherit: v2.copy(f.vel).multiplyScalar(0.1), speed: [0.1, 0.6], cone: 3, life: [0.5, 1.1], size: [0.32 * s, 0.6 * s], grow: 2.2, opacity: 0.42, tint: 0x241a30, loops: 0.6, noise: 0.25, fadeIn: 0.15, fadeOut: 0.15 }); f.rate('mote', 36, dt, { sprite: 'ember', at: f.at, radius: 0.2, inherit: v2.copy(f.vel).multiplyScalar(0.15), life: [0.4, 1.1], size: [0.03, 0.07], noise: 0.7, ramp: 'shadow', glow: 1.3 }); return f.t < 12;
  };
};
const soulDrain: Script = (c, f) => {
  const s = f.scale, T = f.duration ?? 2.5; if (!f.hasTarget) f.target.copy(f.at).addScaledVector(f.dir, 6);
  const l1 = f.light(f.at, { color: 0x7ff08a, power: 14, radius: 6, life: 1, attack: 0.3 }), l2 = f.light(f.target, { color: LIGHT.shadow, power: 26, radius: 8, life: 1, attack: 0.2 }), th = Array.from({ length: 5 }, (_, i) => ({ r: range(c, 0.2, 0.62), p: c.rand() * TAU, w: range(c, 0.07, 0.16), k: range(c, 0.7, 1.3), seed: i * 1.7 }));
  return (dt) => {
    const e = envelope(f, T, 0.3, 0.35); if (e < 0) return false; const a = f.target, b = f.at, dir = v1.subVectors(b, a), L = dir.length(); dir.normalize(); const side = v2.crossVectors(dir, UP).normalize().clone(), up = v3.crossVectors(side, dir).clone(), reach = smooth(0, 0.35, f.t);
    for (const q of th) { const p: number[] = [], n = 34; for (let i = 0; i < n; i++) { const u = 1 - reach + (i / (n - 1)) * reach, w = Math.sin(Math.pow(1 - u, 0.8) * Math.PI) * q.r * s, an = q.p + u * 5.5 * q.k + f.t * 2.6 * q.k; const x = Math.cos(an) * w, y = Math.sin(an) * w + Math.sin(u * Math.PI) * 0.22; p.push(b.x + (a.x - b.x) * u + side.x * x + up.x * y, b.y + (a.y - b.y) * u + side.y * x + up.y * y, b.z + (a.z - b.z) * u + side.z * x + up.z * y); } c.rib.strip(p, n, { kind: 'thread', ramp: 'shadow', width: q.w * s * 1.2, taper: -0.5, glow: 0.42 }, e * 0.9, 0.12, q.seed, -f.t * 5, 0.06); }
    f.rate('soul', 34 * e, dt, { sprite: 'wispFire', at: a, radius: 0.35 * s, target: b.clone(), pull: 1.5, noise: 0.5, life: [0.6, 1.05], size: [0.3, 0.55], grow: 0.35, ramp: 'shadow', glow: 0.3, fadeIn: 0.15, fadeOut: 0.85, spin: [0, 2] }, false); f.rate('dot', 48 * e, dt, { sprite: 'dot', at: a, radius: 0.45 * s, target: b.clone(), pull: 1.8, noise: 0.7, life: [0.5, 1.1], size: [0.07, 0.15], grow: 0.5, ramp: 'shadow', glow: 1.1, fadeOut: 0.9 }, false); f.rate('dark', 11 * e, dt, { sprite: 'wispy', at: a, radius: 0.35, dir: UP, cone: 1, speed: [0.2, 0.8], life: [0.6, 1.2], size: [0.5, 0.9], grow: 1.6, opacity: 0.5, tint: 0x1d1428, loops: 0.6, fadeIn: 0.25 }, false); f.rate('core', 18 * e, dt, { sprite: 'glow', at: b, life: [0.1, 0.18], size: [0.45 * s, 0.7 * s], ramp: 'shadow', glow: 0.22, fadeIn: 0.3 }, false);
    l1.at.copy(b); l2.at.copy(a); l1.power = 14 * e; l2.power = 26 * e * (0.8 + 0.3 * Math.sin(f.t * 17)); return true;
  };
};
const curse: Script = (c, f) => {
  const s = f.scale, T = f.duration ?? 4, glyph = f.decal('glyph', f.at, 1.35 * s, { ramp: 'shadow', a: 2, b: -0.05, glow: 0.85, height: 0.9 }), l = f.light(f.at, { color: LIGHT.shadow, power: 12, radius: 6, life: 1, attack: 0.4 });
  c.ps.emit(8, { sprite: 'rune', at: above(f.at, 2.3 * s), radius: 0.7 * s, ring: true, target: above(f.at, 1.1 * s), pull: 2.5, life: [0.5, 0.7], size: [0.35, 0.45], ramp: 'shadow', glow: 0.8, rot: [0, 0], fadeIn: 0.2, fadeOut: 0.8 });
  return (dt) => {
    const e = envelope(f, T, 0.35, 0.6); if (e < 0) return false; const o = above(f.at, 1.0 * s); glyph.at.copy(f.at); glyph.progress = clamp01(f.t / 0.55); glyph.opacity = e; l.at.copy(o); l.power = 12 * e;
    for (let k = 0; k < 3; k++) { const p: number[] = [], n = 20, y = 0.35 + k * 0.55 + 0.09 * Math.sin(f.t * 2 + k * 2); for (let i = 0; i < n; i++) { const a = f.t * (2.2 + k * 0.4) * (k % 2 ? -1 : 1) - (i / (n - 1)) * 2.6 * (k % 2 ? -1 : 1) + k * 2; p.push(f.at.x + Math.sin(a) * 0.62 * s, f.at.y + y * s + Math.sin(a * 2) * 0.06, f.at.z + Math.cos(a) * 0.62 * s); } c.rib.strip(p, n, { kind: 'thread', ramp: 'shadow', width: 0.085 * s, taper: 0.9, glow: 0.85 }, e, 1, k); }
    f.rate('rune', 5 * e, dt, { sprite: 'rune', at: o, radius: 0.8 * s, ring: true, target: o, mode: 'orbit', pull: -0.7, dir: UP, speed: [0.05, 0.4], life: [1.1, 1.9], size: [0.17, 0.27], ramp: 'shadow', glow: 0.6, fadeIn: 0.3, rot: [0, 0] }, false); f.rate('smoke', 15 * e, dt, { sprite: 'wispy', at: above(f.at, 0.15), radius: 0.7 * s, flat: 0.9, dir: UP, cone: 0.3, speed: [0.3, 1.2], life: [0.9, 1.9], size: [0.45, 0.9], grow: 1.8, opacity: 0.48, tint: 0x271c34, loops: 0.7, noise: 0.3, fadeIn: 0.25 }, false); f.rate('mote', 16 * e, dt, { sprite: 'ember', at: above(f.at, 0.2), radius: 0.7 * s, flat: 0.8, dir: UP, cone: 0.2, speed: [0.3, 1.2], life: [0.8, 1.7], size: [0.03, 0.07], noise: 0.4, ramp: 'shadow', glow: 1.2 }, false); return true;
  };
};
const voidRift: Script = (c, f) => {
  const s = f.scale, g = V(f.at.x, c.ground(f.at), f.at.z), o = above(g, 1.55 * s), T = f.duration ?? 4, R = 3.5 * s, hole = f.surface('rift', 'shadow'), pool = f.decal('pool', g, R, { ramp: 'shadow', a: 0.75, b: 1.5, glow: 0.9, height: 2 }), l = f.light(o, { color: LIGHT.shadow, power: 60, radius: 13, life: 1, attack: 0.3 }), lens = f.bend(2, o, 2.7 * s), cr = f.decal('cracks', g, 2.8 * s, { ramp: 'shadow', a: 3, glow: 0.8, height: 1.2 }); let closed = false;
  c.ps.emit(1, { sprite: 'streak', at: o, life: [0.25, 0.25], size: [4 * s, 4 * s], grow: 1.2, ramp: 'shadow', glow: 0.8, rot: [0.15, 0.25], fadeOut: 0 }); c.shake(o, 0.4);
  const rocks = Array.from({ length: 9 }, () => ({ s: c.sol.add('rock', g, { scale: V().setScalar(range(c, 0.06, 0.2) * s), spin: V(range(c, -4, 4), range(c, -4, 4), 2), life: T + 0.3, grow: 0.4, shrink: 0.2 }), a: c.rand() * TAU, r: range(c, 1.2, 2.3) * s, w: range(c, 0.9, 1.7), y: range(c, -0.8, 0.7) * s }));
  return (dt) => {
    const e = envelope(f, T, 0.35, 0.3); if (e < 0) return false; const open = f.stopping ? 1 + 0.35 * Math.sin(Math.min(1, f.since / 0.3) * Math.PI) - smooth(0.12, 0.3, f.since) : easeOut(f.t / 0.4) * (1 + 0.035 * Math.sin(f.t * 9));
    hole.mesh.position.copy(o); hole.mesh.scale.setScalar(Math.max(0.01, 0.72 * s * open)); hole.glow = 0.9; pool.progress = easeOut(f.t / 0.7) * 1.25; pool.opacity = e; cr.progress = clamp01(f.t / 0.3); cr.opacity = e; cr.glow = 0.7 + 0.25 * Math.sin(f.t * 5); l.power = 60 * e * (0.85 + 0.2 * Math.sin(f.t * 13)); if (lens) lens.p.y = e * open;
    for (const r of rocks) { r.a += r.w * dt * 1.6; const q = r.r * (1 - 0.45 * smooth(0, T, f.t)) * (f.stopping ? 1 - smooth(0, 0.28, f.since) : 1); r.s.pos.set(o.x + Math.sin(r.a) * q, o.y + r.y + Math.sin(r.a * 1.7) * 0.15, o.z + Math.cos(r.a) * q); }
    for (let k = 0; k < 5; k++) { const p: number[] = [], n = 26, tl = [0.25, -0.35, 0.6, -0.1, 0.05][k]; for (let i = 0; i < n; i++) { const u = i / (n - 1), a = f.t * (4.2 - k * 0.3) - u * 3.6 + k * 1.3, q = (0.78 + u * 1.15 + k * 0.05) * s * open, x = Math.sin(a) * q, z = Math.cos(a) * q; p.push(o.x + x, o.y + x * tl + z * tl * 0.4, o.z + z); } c.rib.strip(p, n, { kind: 'thread', ramp: 'shadow', width: 0.12 * s, taper: 0.8, glow: 0.4 }, e * 0.95, 0.8, k * 0.77, f.t * 3); }
    f.rate('in', 64 * e, dt, { sprite: 'dot', at: o, radius: 2.7 * s, target: o, mode: 'vortex', pull: 1.4, life: [0.6, 1.4], size: [0.06, 0.15], grow: 0.4, ramp: 'shadow', glow: 1, fadeIn: 0.25, fadeOut: 0.85 }, false); f.rate('fog', 22 * e, dt, { sprite: 'wispy', at: above(g, 0.25), radius: R * 0.95, flat: 1, target: o, mode: 'vortex', pull: 0.7, life: [1, 1.9], size: [0.8, 1.5], grow: 0.8, opacity: 0.5, tint: 0x2a1c3c, loops: 0.7, fadeIn: 0.3 }, false); f.rate('flame', 16 * e, dt, { sprite: 'wispFire', at: o, radius: 0.72 * s, target: o, mode: 'orbit', pull: 1.4, life: [0.3, 0.6], size: [0.6 * s, 1.0 * s], ramp: 'shadow', glow: 0.26, loops: 0.6, fadeIn: 0.3 }, false);
    if (f.stopping && !closed && f.since > 0.2) { closed = true; c.ps.emit(1, { sprite: 'star6', at: o, life: [0.24, 0.24], size: [5.5 * s, 5.5 * s], grow: 0.4, ramp: 'shadow', glow: 0.8 }); c.ps.emit(20, { sprite: 'wispFire', at: o, dir: UP, cone: 3, speed: [2, 7], life: [0.3, 0.8], size: [0.9, 1.6], grow: 1.4, drag: 2.5, ramp: 'shadow', glow: 0.45, loops: 0.6 }); sparks(c, o, 40, { ramp: 'shadow', speed: [3, 12], gravity: -4 }); c.fl.add(o, { color: 0xa0ffb0, power: 220, radius: 15, life: 0.45 }); c.shake(o, 0.5); } return true;
  };
};
const summon: Script = (c, f) => {
  const s = f.scale, g = V(f.at.x, c.ground(f.at), f.at.z), T = f.duration ?? 2, ramp: RampId = 'shadow', glyph = f.decal('glyph', g, 1.9 * s, { ramp, a: 2, b: 0.08, glow: 0.9 }), pool = f.decal('pool', g, 1.35 * s, { ramp, a: 0.92, b: 2.2, glow: 0.8, height: 0.9 }), beam = f.surface('beam', ramp), l = f.light(above(g, 0.8), { color: LIGHT.shadow, power: 40, radius: 9, life: 1, attack: 0.6, flicker: 0.2 }); beam.q.set(0.8, 1.1, 1, 0);
  return (dt) => {
    const e = envelope(f, T, 0.3, 0.6); if (e < 0) return false; const k = clamp01(f.t / T); glyph.progress = clamp01(f.t / 0.7); glyph.opacity = e; pool.progress = 1.25 * easeOut((f.t - 0.35) / 0.8, 2); pool.opacity = f.t < 0.35 ? 0 : e; beam.mesh.position.copy(g); beam.mesh.scale.set(1.15 * s, (0.6 + 2.8 * k) * s, 1.15 * s); beam.opacity = e * smooth(0.3, 1, f.t) * 0.85; beam.glow = 0.55; l.power = 40 * e * (0.4 + k);
    f.rate('fl', 30 * e * smooth(0.3, 0.8, f.t), dt, { sprite: 'flame', at: g, radius: 1.15 * s, ring: true, life: [0.4, 0.8], size: [0.5 * s, 0.95 * s], loops: 0.8, ramp, glow: 0.5, fadeIn: 0.2 }, false); f.rate('sm', 26 * e, dt, { sprite: 'smoke', at: above(g, 0.15), radius: 1.3 * s, flat: 1, dir: UP, cone: 0.4, speed: [0.3, 1.4], life: [0.9, 1.9], size: [0.7, 1.2], grow: 1.8, opacity: 0.55, tint: 0x251a32, loops: 0.7, noise: 0.25, fadeIn: 0.2 }, false); f.rate('mt', 40 * e, dt, { sprite: 'ember', at: above(g, 0.1), radius: 1.3 * s, flat: 1, target: above(g, 1.6), mode: 'orbit', pull: 0.9, dir: UP, speed: [0.6, 2.2], life: [0.7, 1.5], size: [0.035, 0.08], ramp, glow: 1.3 }, false);
    if (f.at_(T - 0.05, dt)) { const o = above(g, 1); c.ps.emit(1, { sprite: 'star', at: o, life: [0.25, 0.25], size: [3.6 * s, 3.6 * s], grow: 0.5, ramp, glow: 0.7, rot: [0, 0] }); c.ps.emit(16, { sprite: 'plume', at: o, radius: 0.5, out: [1, 3], dir: UP, cone: 1, speed: [0.3, 1.2], life: [0.7, 1.4], size: [1.0, 1.7], grow: 1.4, drag: 2, opacity: 0.75, tint: 0x2a1e38, fadeOut: 0.2 }); sparks(c, o, 30, { ramp, gravity: -3 }); c.fl.add(o, { color: 0x9dffae, power: 130, radius: 12, life: 0.5 }); c.shake(o, 0.3); } return true;
  };
};

// ================================================================ general
const dust: Script = (c, f) => { const s = f.scale, y = c.ground(f.at), col = f.color ?? new Color(DUST); c.ps.emit(9, { sprite: 'smoke', at: V(f.at.x, y + 0.08, f.at.z), radius: 0.18 * s, ring: true, out: [0.6 * s, 1.8 * s], dir: UP, cone: 0.6, speed: [0.1, 0.7], life: [0.45, 1.0], size: [0.36 * s, 0.7 * s], grow: 2.3, drag: 2.6, opacity: 0.6, tint: col, tintVar: 0.15, loops: 0.5, spin: [0, 0.6], fadeOut: 0.1 }); c.ps.emit(4, { sprite: 'chip', at: V(f.at.x, y + 0.04, f.at.z), dir: UP, cone: 0.9, speed: [0.8, 2.2], life: [0.25, 0.5], size: [0.015, 0.04], gravity: -9, opacity: 1, tint: col, spin: [3, 9] }); return alive(0.05)(f); };
const splash: Script = (c, f) => {
  const s = f.scale, g = f.at.clone(), rip = f.decal('ripple', g, 2.4 * s, { ramp: 'water', glow: 0.55, tint: 0xffffff, height: 0.6 });
  c.ps.emit(26, { sprite: 'drops', at: above(g, 0.05), radius: 0.2 * s, ring: true, out: [0.4 * s, 1.5 * s], dir: UP, cone: 0.35, speed: [2 * s, 5 * s], life: [0.45, 0.95], size: [0.1 * s, 0.26 * s], grow: 1.3, gravity: -11, opacity: 0.6, tint: 0xd4e6ee, lit: 1.5, rot: [0, 6], fadeOut: 0.6, floor: g.y });
  c.ps.emit(60, { sprite: 'streak', at: above(g, 0.05), radius: 0.25 * s, dir: UP, cone: 0.75, speed: [2 * s, 6.5 * s], life: [0.35, 0.9], size: [0.012, 0.028], stretch: 0.03, gravity: -12, opacity: 0.8, tint: 0xe4f2f8, lit: 1.7, floor: g.y }); c.ps.emit(9, { sprite: 'wispy', at: above(g, 0.2 * s), radius: 0.3 * s, dir: UP, cone: 0.8, speed: [0.5, 2 * s], life: [0.5, 1.1], size: [0.5 * s, 0.9 * s], grow: 1.9, drag: 1.8, gravity: -1.5, opacity: 0.42, tint: 0xd8e8f0, lit: 1.4, loops: 0.5, fadeOut: 0.1 });
  return () => { rip.progress = clamp01(f.t / 1.5); rip.opacity = 1 - smooth(0.8, 1.5, f.t); return f.t < 1.5; };
};
const levelUp: Script = (c, f) => {
  const s = f.scale, ramp: RampId = f.color ? 'mono' : 'holy', tint = f.color ?? 0xffffff, beam = f.surface('beam', ramp, tint), glyph = f.decal('glyph', f.at, 2 * s, { ramp, tint, a: 0, b: 0.12, glow: 0.9 }), wave = f.decal('wave', f.at, 4.5 * s, { ramp, tint, a: 0.05, glow: 0.9 }), l = f.light(f.at, { color: f.color ?? LIGHT.holy, power: 90, radius: 13, life: 1, attack: 0.25 }), bend = f.bend(0, above(f.at, 1), 5 * s), T = 2.3; beam.q.set(0.55, 0.9, 1, 0);
  return (dt) => {
    const e = envelope(f, T, 0.12, 0.6), t = f.t; if (e < 0) return false; const o = above(f.at, 1.1 * s); beam.mesh.position.copy(f.at); const w = 0.95 * s * (0.5 + 0.5 * easeOut(t / 0.35)); beam.mesh.scale.set(w, 5.5 * s * easeOut(t / 0.4), w); beam.opacity = e * (1 - 0.6 * smooth(0.7, T, t)); beam.glow = 0.62; glyph.at.copy(f.at); glyph.progress = clamp01(t / 0.45); glyph.opacity = e; wave.progress = easeOut((t - 0.3) / 0.8); wave.opacity = t < 0.3 ? 0 : 1 - smooth(0.6, 1.1, t); l.at.copy(o); l.power = 90 * e * (1 - 0.55 * smooth(0.5, T, t)); if (bend) { bend.p.x = easeOut((t - 0.3) / 0.6, 2); bend.p.y = t < 0.3 ? 0 : 0.8 * (1 - smooth(0.5, 0.9, t)); }
    helix(c, f.at, t, 1.1, 1.0 * s, 2.9 * s, ramp, e, 2, 3); helix(c, f.at, t - 0.45, 1.1, 0.85 * s, 2.7 * s, ramp, e * 0.8, 2, 2);
    if (f.at_(0.3, dt)) { c.ps.emit(1, { sprite: 'star6', at: o, life: [0.4, 0.4], size: [4.5 * s, 4.5 * s], grow: 0.6, ramp, tint, glow: 0.6, rot: [0, 0] }); c.ps.emit(1, { sprite: 'burst', at: o, life: [0.7, 0.7], size: [3.2 * s, 3.2 * s], grow: 1.6, ramp, tint, glow: 0.35, fadeOut: 0, spin: [0.3, 0.3] }); sparks(c, o, 44, { ramp, tint, speed: [2, 8], gravity: -4, life: [0.5, 1.3] }); }
    f.rate('mote', 60 * e, dt, { sprite: 'ember', at: above(f.at, 0.1), radius: 1.1 * s, flat: 1, dir: UP, cone: 0.12, speed: [1, 3.2], life: [0.8, 1.7], size: [0.04, 0.1], noise: 0.2, ramp, tint, glow: 1.4 }, false); f.rate('rune', 7 * e, dt, { sprite: 'rune', at: above(f.at, 0.4), radius: 1.05 * s, ring: true, target: o, mode: 'orbit', pull: 0.7, dir: UP, speed: [0.5, 1.2], life: [1, 1.6], size: [0.2, 0.32], ramp, tint, glow: 0.6, rot: [0, 0], fadeIn: 0.25 }, false); return true;
  };
};
const pickup: Script = (c, f) => {
  const s = f.scale, ramp: RampId = f.color ? 'mono' : 'holy', tint = f.color ?? undefined, to = f.hasTarget ? f.target.clone() : above(f.at, 1.1);
  c.ps.emit(1, { sprite: 'star', at: f.at, life: [0.25, 0.25], size: [0.9 * s, 0.9 * s], grow: 0.5, ramp, tint, glow: 0.55, rot: [0, 0] }); c.ps.emit(1, { sprite: 'softRing', at: f.at, life: [0.35, 0.35], size: [0.25 * s, 0.25 * s], grow: 4, ramp, tint, glow: 0.3, fadeOut: 0 }); c.ps.emit(16, { sprite: 'ember', at: f.at, radius: 0.25 * s, target: to, pull: 2.4, noise: 0.35, life: [0.45, 0.85], size: [0.05, 0.1], grow: 0.4, ramp, tint, glow: 1.3, fadeOut: 0.8 }); c.ps.emit(5, { sprite: 'glint', at: above(f.at, 0.15), radius: 0.35 * s, life: [0.3, 0.6], size: [0.25, 0.5], ramp, tint, glow: 0.7, rot: [0, 0], fadeIn: 0.35, delay: [0, 0.2] }); c.fl.add(f.at, { color: f.color ?? LIGHT.holy, power: 9, radius: 4, life: 0.4 });
  return alive(0.05)(f);
};
const death: Script = (c, f) => {
  const s = f.scale, ramp: RampId = f.color ? 'mono' : 'frost', tint = f.color ?? undefined, g = V(f.at.x, c.ground(f.at), f.at.z), l = f.light(above(g, 0.7), { color: f.color ?? 0x9fc4d8, power: 14, radius: 6, life: 1, attack: 0.3 }), T = 1.3;
  c.ps.emit(8, { sprite: 'smoke', at: above(g, 0.3), radius: 0.6 * s, flat: 0.6, dir: UP, cone: 0.8, speed: [0.2, 0.9], life: [1, 2], size: [0.7 * s, 1.2 * s], grow: 1.7, opacity: 0.45, tint: ASH, loops: 0.7, fadeIn: 0.2, fadeOut: 0.2 });
  return (dt) => { const e = envelope(f, T, 0.2, 0.7); if (e < 0) return false; l.power = 14 * e; f.rate('ash', 50 * e, dt, { sprite: 'ember', at: above(g, 0.35), radius: 0.75 * s, flat: 0.55, dir: UP, cone: 0.35, speed: [0.3, 1.3], life: [1, 2.3], size: [0.03, 0.08], grow: 0.3, noise: 0.5, ramp, tint, glow: 1.1, fadeIn: 0.15 }, false); f.rate('soul', 13 * e, dt, { sprite: 'wispFire', at: above(g, 0.35), radius: 0.5 * s, flat: 0.7, dir: UP, cone: 0.15, speed: [0.7, 1.7], life: [0.9, 1.7], size: [0.35, 0.7], grow: 1.4, noise: 0.3, ramp, tint, glow: 0.16, fadeIn: 0.3, rot: [-0.5, 0.5] }, false); f.rate('flake', 16 * e, dt, { sprite: 'chip', at: above(g, 0.4), radius: 0.6 * s, flat: 0.5, dir: UP, cone: 0.5, speed: [0.3, 1.1], life: [1, 2], size: [0.02, 0.055], grow: 0.4, noise: 0.5, opacity: 0.9, tint: 0x2c2a2a, spin: [1, 5] }, false); return true; };
};
const bossWave: Script = (c, f) => {
  const s = f.scale, g = V(f.at.x, c.ground(f.at), f.at.z), R = 12 * s, T = f.duration ?? 1.4, ramp: RampId = f.color ? 'mono' : 'water', tint = f.color ?? 0x9fe0d8, wall = f.surface('wall', ramp, tint), wall2 = f.surface('wall', ramp, tint), wave = f.decal('wave', g, R * 1.02, { ramp, tint, a: 0.035, b: 0.3, glow: 0.9, height: 3 }), crack = f.decal('cracks', g, 4 * s, { ramp, tint, a: 0, glow: 1, height: 1.6 }), l = f.light(above(g, 1), { color: 0x8fe0d0, power: 200, radius: 18, life: 1 }), bend = f.bend(0, above(g, 0.6), R * 1.05);
  c.ps.emit(1, { sprite: 'burst', at: above(g, 0.6), life: [0.25, 0.25], size: [6 * s, 6 * s], grow: 1.3, ramp, tint, glow: 0.45 }); c.ps.emit(60, { sprite: 'drops', at: above(g, 0.1), radius: 0.8 * s, dir: UP, cone: 0.6, speed: [4, 11], life: [0.6, 1.3], size: [0.12, 0.34], gravity: -12, opacity: 0.6, tint: 0xb8d6d8, lit: 1.5, floor: g.y }); debris(c, g, 12, 8, [0.08, 0.28]); c.shake(g, 1);
  return (dt) => {
    const k = clamp01(f.t / T), r = Math.max(0.1, k * R), fade = 1 - smooth(0.78, 1, k); wall.mesh.position.copy(g); wall.mesh.scale.set(r, 1.9 * s * (1 - 0.35 * k), r); wall.opacity = fade; wall.glow = 0.8; wall2.mesh.position.copy(g); wall2.mesh.scale.set(r * 0.93, 1.1 * s, r * 0.93); wall2.opacity = fade * 0.7; wall2.glow = 0.5; if (k >= 1) wall.mesh.visible = wall2.mesh.visible = false; wave.progress = k * 0.98; wave.opacity = fade; crack.progress = clamp01(f.t / 0.2); crack.opacity = 1 - smooth(3, 4.5, f.t); crack.glow = 1 - smooth(0.4, 2, f.t) + 0.02; l.power = 200 * (1 - k); if (bend) { bend.p.x = k; bend.p.y = 0.8 * fade; }
    if (k < 0.95) { f.rate('foam', 130 * s, dt, { sprite: 'wispy', at: above(g, 0.4), radius: r, ring: true, out: [2, 5], dir: UP, cone: 0.4, speed: [0.6, 2.4], life: [0.4, 0.95], size: [0.8, 1.6], grow: 1.6, drag: 1.6, gravity: -2, opacity: 0.45, tint: f.color ?? 0xb4d2d4, lit: 1.35, loops: 0.5, fadeOut: 0.1 }, false); f.rate('drop', 120 * s, dt, { sprite: 'streak', at: above(g, 0.3), radius: r, ring: true, out: [3, 8], dir: UP, cone: 0.5, speed: [2, 6], life: [0.35, 0.8], size: [0.015, 0.035], stretch: 0.016, gravity: -13, ramp, tint, glow: 0.7, floor: g.y }, false); } return f.t < 4.5;
  };
};
const telegraph: Script = (c, f) => {
  const shape = f.tilt ?? 0, T = f.duration ?? 1.2, g = V(f.at.x, c.ground(f.at), f.at.z), tint = f.color ?? 0xffffff, ramp: RampId = f.color ? 'mono' : 'red'; let d: ReturnType<Fx['decal']>;
  if (shape === 2) { const v = v1.subVectors(f.target, f.at).setY(0), L = v.length(); d = f.decal('tLine', V(g.x + v.x / 2, g.y, g.z + v.z / 2), f.scale / 2, { ramp, tint, depth: L / 2, yaw: Math.atan2(v.x, v.z), height: 2.5 }); }
  else d = f.decal(shape === 1 ? 'tCone' : 'tCircle', g, f.scale, { ramp, tint, a: Math.PI / 4, yaw: Math.atan2(f.dir.x, f.dir.z), height: 2.5 }); d.seed = 0;
  return () => { const e = f.stopping ? 1 - f.since / 0.15 : f.t < T ? smooth(0, 0.1, f.t) : 1 - (f.t - T) / 0.22; if (e <= 0) return false; if (f.follow && shape !== 2) d.at.copy(f.at).setY(c.ground(f.at)); d.progress = Math.min(1.02, f.t / T); d.opacity = e; d.glow = f.t >= T && !f.stopping ? 1.6 : 0.72; return true; };
};

export const SCRIPTS: Record<VfxId, Script> = {
  fireball, fireExplosion, frostLance, frostNova, chainLightning, meteor, arcaneShield, blink: travel('arcane', 0x3a4670),
  slashTrail, daggerTrail, smokeBomb, poison, shadowStep: travel('shadow', 0x1c1426),
  shieldWave, groundSlam, warCry, arrow: arrowBase(false), arrowFire: arrowBase(true), arrowRain, rootTrap,
  holyLight, heal, sanctuary, smite, shadowBolt, soulDrain, curse, voidRift, summon,
  hitSpark, hitMagic, blockSpark, dust, splash, levelUp, pickup, death, bossWave, telegraph,
};
