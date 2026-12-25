/** Effects outside the shared id list: charging a spell, trails on real blades, and lasting scenery such as torches. */
import { Vector3 } from 'three';
import type { CharacterView } from '../../core/contracts';
import { LIGHT, UP, V, above, clamp01, envelope, smooth, type Script } from './core';
import { BladeTrail } from './ribbons';
import type { RampId } from './textures';

export type School = 'ember' | 'frost' | 'storm' | 'holy' | 'shadow' | 'nature' | 'arcane';
export type TrailStyle = 'steel' | 'ember' | 'frost' | 'shadow' | 'holy' | 'nature' | 'storm';
export type AmbientKind = 'torch' | 'campfire' | 'brazier' | 'candle' | 'crystal' | 'fireflies' | 'embers' | 'chimney' | 'mist' | 'glow';

const v = V(), w = V();

export const charge = (school: School): Script => (c, f) => {
  const s = f.scale, ramp: RampId = school, T = f.duration ?? 1e9, l = f.light(f.at, { color: LIGHT[ramp], power: 1, radius: 7, life: 1 }), orb = f.surface('orb', ramp), arcs: { p: number[]; until: number }[] = [];
  return (dt) => {
    const e = envelope(f, T, 0.15, 0.12); if (e < 0) return false; const k = Math.min(1, f.t / 0.9), o = f.at;
    orb.mesh.position.copy(o); orb.mesh.scale.setScalar(Math.max(0.01, (0.045 + 0.1 * k) * s)); orb.opacity = e; orb.glow = 0.5 + 0.4 * k; l.at.copy(o); l.power = (3 + 15 * k) * e;
    f.rate('in', 26 + 50 * k, dt, { sprite: 'dot', at: o, radius: (0.35 + 0.35 * k) * s, target: o.clone(), mode: 'vortex', pull: 1.7, life: [0.22, 0.5], size: [0.03, 0.075], grow: 0.4, ramp, glow: 1, fadeIn: 0.3, fadeOut: 0.9 }, false);
    f.rate('glow', 26, dt, { sprite: 'glow', at: o, inherit: v.copy(f.vel).multiplyScalar(0.95), life: [0.08, 0.14], size: [(0.3 + 0.5 * k) * s, (0.4 + 0.7 * k) * s], ramp, glow: 0.12 + 0.1 * k, fadeIn: 0.3 }, false);
    if (school === 'ember' || school === 'shadow' || school === 'holy') f.rate('fl', 16 + 26 * k, dt, { sprite: 'wispFire', at: o, radius: 0.05 * s, inherit: v.copy(f.vel).multiplyScalar(0.7), dir: UP, cone: 0.5, speed: [0.2, 0.7], life: [0.18, 0.38], size: [(0.18 + 0.2 * k) * s, (0.26 + 0.34 * k) * s], grow: 0.8, loops: 0.5, ramp, glow: 0.75, fadeIn: 0.2 });
    if (school === 'frost') { f.rate('sn', 14 + 16 * k, dt, { sprite: 'snow', at: o, radius: 0.3 * s, target: o.clone(), mode: 'orbit', pull: 1.1, life: [0.4, 0.8], size: [0.04, 0.1], ramp, glow: 0.8, fadeIn: 0.3, spin: [1, 4] }, false); f.rate('mi', 9, dt, { sprite: 'wispy', at: o, radius: 0.08, dir: w.set(0, -1, 0), cone: 0.7, speed: [0.1, 0.4], life: [0.5, 1], size: [0.15, 0.3], grow: 2, opacity: 0.25, tint: 0xc4dcf0, lit: 1.3, loops: 0.5, fadeIn: 0.2 }); }
    if (school === 'nature') f.rate('lf', 9, dt, { sprite: 'leaf', at: o, radius: 0.35 * s, target: o.clone(), mode: 'orbit', pull: 1.3, life: [0.5, 1], size: [0.05, 0.09], opacity: 1, tint: 0x6f9a34, lit: 1.4, spin: [1, 4], fadeIn: 0.2 }, false);
    if (school === 'storm') { for (let i = arcs.length - 1; i >= 0; i--) if (arcs[i].until < c.time) arcs.splice(i, 1); if (c.rand() < dt * (14 + 22 * k)) { const p: number[] = []; let x = o.x, y = o.y, z = o.z; for (let i = 0; i < 7; i++) { p.push(x, y, z); const q = 0.075 * s * (0.6 + k); x += (c.rand() - 0.5) * 2 * q; y += (c.rand() - 0.5) * 2 * q; z += (c.rand() - 0.5) * 2 * q; } arcs.push({ p, until: c.time + 0.06 }); } for (const a of arcs) c.rib.strip(a.p, a.p.length / 3, { kind: 'bolt', ramp, width: 0.05 * s, taper: 0.6, glow: 0.9 }, e, 0); }
    return true;
  };
};

const STYLE: Record<TrailStyle, { ramp: RampId; glow: number }> = { steel: { ramp: 'steel', glow: 0.5 }, ember: { ramp: 'ember', glow: 0.75 }, frost: { ramp: 'frost', glow: 0.7 }, shadow: { ramp: 'shadow', glow: 0.75 }, holy: { ramp: 'holy', glow: 0.65 }, nature: { ramp: 'nature', glow: 0.65 }, storm: { ramp: 'storm', glow: 0.7 } };
export const weaponTrail = (view: CharacterView, style: TrailStyle): Script => (c, f) => {
  const st = STYLE[style], tr = new BladeTrail({ kind: 'blade', ramp: st.ramp, width: 1, glow: st.glow }, 0.16, c.rand()), T = f.duration ?? 0.5, hand = view.socket('handR'), h = new Vector3(), t = new Vector3();
  return (dt) => {
    const on = f.t < T && !f.stopping;
    if (on) { hand.updateWorldMatrix(true, false); h.setFromMatrixPosition(hand.matrixWorld); view.weaponTip(t); h.lerp(t, 0.35); tr.push(h, t, c.time); f.at.copy(t); if (style !== 'steel' && f.vel.lengthSq() > 9) f.rate('m', 60, dt, { sprite: 'ember', at: t, radius: 0.04, inherit: v.copy(f.vel).multiplyScalar(0.12), life: [0.25, 0.7], size: [0.025, 0.055], noise: 0.4, ramp: st.ramp, glow: 1.2 }); }
    const a = tr.draw(c.rib, c.time, 1); return on || (a && (f.since < 0 ? f.t < T + 0.3 : f.since < 0.3));
  };
};

/** Emission falls with distance and stops beyond `far`; the light fades with it. */
const lod = (cam: Vector3, at: Vector3, far: number) => { const d = cam.distanceTo(at); return d > far ? 0 : 1 - smooth(far * 0.5, far, d); };
const flameSet = (o: { size: number; n: number; power: number; radius: number; spread: number; smoke: number; sparks: number; far: number }) => (cam: Vector3): Script => (c, f) => {
  const s = f.scale, ramp: RampId = f.color ? 'mono' : 'ember', tint = f.color ?? undefined, l = f.light(above(f.at, o.size * s * 0.6), { color: f.color ?? 0xff8b42, power: o.power * s, radius: o.radius * s, life: 1, attack: 0.5, flicker: 0.16 });
  return (dt) => {
    const e = envelope(f, f.duration ?? 1e9, 0.3, 0.6); if (e < 0) return false; const k = lod(cam, f.at, o.far) * e; l.at.copy(f.at); l.at.y += o.size * s * 0.6; l.power = o.power * s * k; if (k <= 0) return true;
    f.rate('fl', o.n * (0.5 + 0.5 * k), dt, { sprite: 'flame', at: f.at, radius: o.spread * s, flat: 1, life: [0.55, 0.95], size: [o.size * 0.42 * s, o.size * 0.62 * s], grow: 0.85, loops: 0.85, ramp, tint, glow: 0.7, opacity: 0.22, fadeIn: 0.25, fadeOut: 0.5, gravity: 0.35 }, false);
    f.rate('base', o.n * 0.8, dt, { sprite: 'torch', at: f.at, radius: o.spread * 0.5 * s, flat: 1, life: [0.4, 0.7], size: [o.size * 0.3 * s, o.size * 0.42 * s], loops: 0.6, ramp, tint, glow: 0.42, opacity: 0.2, fadeIn: 0.3, fadeOut: 0.5 }, false);
    f.rate('halo', 7, dt, { sprite: 'glow', at: l.at, life: [0.25, 0.4], size: [o.size * 2.2 * s, o.size * 2.8 * s], ramp, tint, glow: 0.035, fadeIn: 0.4 }, false);
    if (k > 0.25) { f.rate('sp', o.sparks * k, dt, { sprite: 'ember', at: above(f.at, o.size * 0.25 * s), radius: o.spread * s, dir: UP, cone: 0.35, speed: [0.5, 1.7], life: [0.6, 1.8], size: [0.014, 0.034], grow: 0.4, gravity: 0.5, noise: 0.55, ramp, tint, glow: 1.6 }, false); f.rate('sm', o.smoke * k, dt, { sprite: 'thin', at: above(f.at, o.size * 0.85 * s), radius: o.spread * s, dir: UP, cone: 0.2, speed: [0.5, 1.0], life: [1.4, 2.8], size: [o.size * 0.4 * s, o.size * 0.65 * s], grow: 2.6, opacity: 0.15, tint: 0x3a3532, loops: 0.7, noise: 0.18, fadeIn: 0.3, fadeOut: 0.2 }, false); }
    return true;
  };
};
export const AMBIENT: Record<AmbientKind, (cam: Vector3) => Script> = {
  torch: flameSet({ size: 0.5, n: 13, power: 13, radius: 9, spread: 0.035, smoke: 2.2, sparks: 4, far: 70 }),
  candle: flameSet({ size: 0.1, n: 5, power: 1.6, radius: 3.5, spread: 0.003, smoke: 0, sparks: 0, far: 22 }),
  brazier: flameSet({ size: 0.85, n: 20, power: 26, radius: 13, spread: 0.14, smoke: 3.5, sparks: 8, far: 90 }),
  campfire: flameSet({ size: 1.25, n: 26, power: 38, radius: 15, spread: 0.26, smoke: 6, sparks: 14, far: 110 }),
  crystal: (cam) => (c, f) => { const ramp: RampId = f.color ? 'mono' : 'arcane', tint = f.color ?? undefined, l = f.light(f.at, { color: f.color ?? LIGHT.arcane, power: 6 * f.scale, radius: 7, life: 1, attack: 0.6 }); return (dt) => { const e = envelope(f, f.duration ?? 1e9, 0.4, 0.4); if (e < 0) return false; const k = lod(cam, f.at, 60) * e, p = 0.85 + 0.15 * Math.sin(f.t * 1.9); l.at.copy(f.at); l.power = 6 * f.scale * k * p; if (k <= 0) return true; f.rate('g', 9, dt, { sprite: 'glow', at: f.at, inherit: f.vel, life: [0.2, 0.32], size: [0.55 * f.scale, 0.75 * f.scale], ramp, tint, glow: 0.07 * p, fadeIn: 0.4 }, false); f.rate('m', 7 * k, dt, { sprite: 'ember', at: f.at, radius: 0.22 * f.scale, dir: UP, cone: 0.6, speed: [0.05, 0.3], life: [0.8, 1.8], size: [0.012, 0.03], noise: 0.25, ramp, tint, glow: 1.3, fadeIn: 0.3 }, false); return true; }; },
  // Light without a visible source, for faces in a conversation at night. `scale` is its strength.
  glow: () => (c, f) => { const l = f.light(f.at, { color: f.color ?? 0xffd2a0, power: 1.4 * f.scale, radius: 4.5 * Math.max(1, Math.sqrt(f.scale)), life: 1, attack: 0.7 }); return () => { const e = envelope(f, f.duration ?? 1e9, 0.7, 0.5); if (e < 0) return false; l.at.copy(f.at); l.power = 1.4 * f.scale * e; return true; }; },
  fireflies: (cam) => (c, f) => (dt) => { const e = envelope(f, f.duration ?? 1e9, 1, 1.5); if (e < 0) return false; const k = lod(cam, f.at, 55) * e; f.rate('f', 5 * f.scale * k, dt, { sprite: 'dot', at: above(f.at, 0.9), radius: 5 * f.scale, flat: 0.75, speed: [0.02, 0.2], cone: 3, life: [2, 4.5], size: [0.045, 0.085], noise: 0.5, noiseFreq: 0.6, ramp: 'nature', glow: 0.9, fadeIn: 0.35, fadeOut: 0.6 }, false); return true; },
  embers: (cam) => (c, f) => (dt) => { const e = envelope(f, f.duration ?? 1e9, 0.5, 1); if (e < 0) return false; f.rate('e', 9 * f.scale * lod(cam, f.at, 70) * e, dt, { sprite: 'ember', at: above(f.at, 0.2), radius: 2.5 * f.scale, flat: 1, dir: UP, cone: 0.4, speed: [0.3, 1.1], life: [1.8, 4], size: [0.02, 0.05], grow: 0.4, noise: 0.6, ramp: 'ember', glow: 1.4 }, false); return true; },
  chimney: (cam) => (c, f) => (dt) => { const e = envelope(f, f.duration ?? 1e9, 0.5, 2); if (e < 0) return false; f.rate('s', 3.2 * lod(cam, f.at, 320) * e, dt, { sprite: 'wispy', at: f.at, radius: 0.12, dir: v.set(0.35, 1, 0.12), cone: 0.14, speed: [0.7, 1.2], life: [4, 7], size: [0.5 * f.scale, 0.8 * f.scale], grow: 4.5, growPow: 0.8, opacity: 0.26, tint: 0x8f8d8c, loops: 0.9, noise: 0.16, noiseFreq: 0.3, fadeIn: 0.12, fadeOut: 0.2, spin: [0, 0.15] }, false); return true; },
  mist: (cam) => (c, f) => (dt) => { const e = envelope(f, f.duration ?? 1e9, 2, 2); if (e < 0) return false; f.rate('m', 1.1 * lod(cam, f.at, 120) * e, dt, { sprite: 'wispy', at: above(f.at, 0.5), radius: 9 * f.scale, flat: 1, dir: V(1, 0, 0.3), cone: 0.4, speed: [0.1, 0.35], life: [7, 13], size: [4, 7.5], grow: 1.5, opacity: 0.12, tint: 0xc2ccd2, loops: 0.6, fadeIn: 0.35, fadeOut: 0.5, spin: [0, 0.03] }, false); return true; },
};
