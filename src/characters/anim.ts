/** Animation controller: locomotion blend tree, actions with cross-fades and an upper-body layer. */
import type { AnimName, LocomotionState, PlayOpts } from '../core/contracts';
import type { Anims } from './data';
import { NB, Pose, UPPER, sample } from './pose';
import { clamp, damp, smooth } from './quat';

/** What a character carries decides its stance. */
export type Stance = 'none' | 'staff' | 'sword' | 'shield' | 'dual' | 'bow' | 'mace' | 'zombie' | 'large' | 'float';
export interface Segment { clip: string; from?: number; to?: number; speed?: number; hold?: boolean }
export interface Def { seg: Segment[]; loop?: boolean; /** legs may keep walking while it plays */ free?: boolean; fade?: number; stay?: boolean }
export const D = (clip: string, from = 0, to = 1, o: Partial<Def> & { speed?: number } = {}): Def => ({ seg: [{ clip, from, to, speed: o.speed }], ...o });

/** AnimName -> clips. Values are fractions of the clip. */
export const ACTIONS: Record<AnimName, Def> = {
  idle: D('idle', 0, 1, { loop: true }), idleCombat: D('idleSword', 0, 1, { loop: true }), walk: D('walk', 0, 1, { loop: true }), run: D('run', 0, 1, { loop: true }), sprint: D('sprint', 0, 1, { loop: true }),
  walkBack: D('walkBack', 0, 1, { loop: true }), strafeL: D('strafeL', 0, 1, { loop: true }), strafeR: D('strafeR', 0, 1, { loop: true }),
  jump: D('jump', 0.2, 0.75, { speed: 1.4 }), fall: D('fall', 0, 1, { loop: true }), land: D('land', 0, 0.8, { speed: 1.5, free: true }), dodge: D('roll', 0.04, 0.86, { speed: 1.7, fade: 0.08 }),
  swim: D('swim', 0, 1, { loop: true }), swimIdle: D('swimIdle', 0, 1, { loop: true }), crouchIdle: D('crouchIdle', 0, 1, { loop: true }), crouchWalk: D('crouchWalk', 0, 1, { loop: true }),
  slash1: { seg: [{ clip: 'slashA' }, { clip: 'slashArec', to: 0.7 }], free: true }, slash2: { seg: [{ clip: 'slashB' }, { clip: 'slashBrec', to: 0.7 }], free: true }, slash3: D('slashC', 0.02, 0.9, { free: true, speed: 1.15 }),
  heavy: D('overhead', 0.02, 0.95, { speed: 1.2 }), stab1: D('stab', 0.05, 0.85, { free: true, speed: 1.5 }), stab2: D('dualCross', 0.05, 0.85, { free: true, speed: 1.4 }), stab3: D('dualCombo', 0.05, 0.92, { free: true, speed: 1.35 }), dualSpin: D('dualCombo', 0.05, 0.95, { speed: 1.6 }),
  blockIdle: D('defend', 0, 0.55, { stay: true, free: true, speed: 1.8 }), blockHit: D('shieldBreak', 0, 0.7, { free: true, speed: 1.5 }), shieldBash: D('shieldOne', 0, 1, { free: true, speed: 1.2 }),
  bowDraw: D('bowPull', 0, 1, { stay: true, free: true, speed: 1.6 }), bowAim: D('bowAim', 0, 1, { loop: true, free: true }), bowRelease: D('bowRelease', 0, 1, { free: true, speed: 1.3 }),
  cast1: D('castShoot', 0, 1, { free: true, speed: 1.1 }), cast2: { seg: [{ clip: 'staffCombo', from: 0.02, to: 0.36, speed: 1.4 }], free: true }, castHeavy: D('swing2h', 0.02, 0.92, { speed: 1.15 }), castUp: D('powerBurst', 0.1, 0.55, { free: true, speed: 1.4 }), channel: D('channel', 0, 1, { loop: true, free: true }),
  hit: D('hitChest', 0, 1, { free: true }), stagger: D('hitHead', 0, 1, { speed: 0.8 }), knockdown: D('knockback', 0, 1, { stay: true }), getUp: D('getUp', 0, 1, { speed: 1.1 }), death: D('deathC', 0, 1, { stay: true }),
  interact: D('interact', 0.1, 0.8, { speed: 1.4, free: true }), pickup: D('pickup', 0.05, 0.85, { speed: 1.5 }), talk: D('talk', 0, 1, { loop: true, free: true }), sit: D('sit', 0, 1, { loop: true }), cheer: D('cheer', 0, 1, { free: true }), drink: D('drink', 0, 1, { free: true }),
  howl: D('powerBurst', 0.07, 0.42), roar: D('powerBurst', 0.07, 0.40),
};

const STANCE_IDLE: Record<Stance, [string, string]> = { none: ['idle', 'idleDual'], staff: ['idle', 'idleStaff'], sword: ['idle', 'idleSword'], shield: ['idle', 'idleShield'], dual: ['idle', 'idleDual'], bow: ['idle', 'idleSword'], mace: ['idle', 'idleSword'], zombie: ['idleHurt', 'idleHurt'], large: ['idle', 'idle'], float: ['levitate', 'levitate'] };

interface Playing { name: AnimName; def: Def; time: number; total: number; rate: number; loop: boolean; upper: boolean; weight: number; fadeIn: number; fadeOut: number; ending: boolean; done: () => void; pose: Pose; segs: { clip: string; a: number; b: number; len: number }[]; hold: boolean }

const tmp = new Pose(), tmp2 = new Pose();

export class Animator {
  readonly pose = new Pose();
  readonly loco: LocomotionState = { forward: 0, right: 0, vertical: 0, grounded: true, swimming: false, crouching: false, combat: false };
  stance: Stance = 'none'; female = false;
  /** Overrides the resting clip (NPC habits) */ idleClip: string | null = null;
  /** Yaw between the travel direction the legs follow and the body front; the solver turns the pelvis by it and the spine back. */
  legYaw = 0;
  /** 0 idle .. 1 moving */ moving = 0; actionWeight = 0; lowerWeight = 0;
  private time = Math.random() * 10; phase = Math.random(); speed = 0; private air = 0; private swim = 0; private crouch = 0; private combat = 0; private back = 0; private yaw = 0;
  private stack: Playing[] = [];

  constructor(private readonly anims: Anims, readonly leg: number, public defs: Partial<Record<AnimName, Def>> = {}) { const c = anims.clip('idle'); sample(anims, c, this.time, this.pose); }

  play(name: AnimName, o: PlayOpts = {}): Promise<void> {
    const def = this.defs[name] ?? ACTIONS[name]; if (!def) return Promise.resolve(); const segs = def.seg.filter((s) => this.anims.has(s.clip)).map((s) => { const c = this.anims.clip(s.clip), a = (s.from ?? 0) * c.dur, b = (s.to ?? 1) * c.dur; return { clip: s.clip, a, b, len: (b - a) / (s.speed ?? 1) }; }); if (!segs.length) return Promise.resolve();
    const total = segs.reduce((t, s) => t + s.len, 0), loop = o.loop ?? def.loop ?? false, fade = o.fade ?? def.fade ?? 0.14;
    const same = this.stack.find((p) => p.name === name && p.loop && loop && !p.ending); if (same) return new Promise((r) => { const d = same.done; same.done = () => { d(); r(); }; });
    for (const p of this.stack) this.end(p, fade);
    return new Promise((done) => this.stack.push({ name, def, time: 0, total, rate: o.duration ? total / o.duration : o.speed ?? 1, loop, upper: o.layer === 'upper', weight: 0, fadeIn: fade, fadeOut: 0.2, ending: false, done, pose: new Pose(), segs, hold: !!def.stay }));
  }
  private end(p: Playing, fade: number) { if (p.ending) return; p.ending = true; p.fadeOut = fade; const d = p.done; p.done = () => {}; d(); }
  stop(fade = 0.18) { for (const p of this.stack) this.end(p, fade); }
  isPlaying(name?: AnimName) { return this.stack.some((p) => !p.ending && (!name || p.name === name)); }
  current(): AnimName | null { const p = this.stack[this.stack.length - 1]; return p && !p.ending ? p.name : null; }
  /** 0..1 progress of the current action */
  progress() { const p = this.stack[this.stack.length - 1]; return p ? clamp(p.time / p.total, 0, 1) : 0; }

  private samplePlaying(p: Playing, out: Pose) {
    let t = p.time; if (p.loop) t %= p.total; t = clamp(t, 0, p.total);
    for (let i = 0; i < p.segs.length; i++) { const s = p.segs[i]; if (t <= s.len || i === p.segs.length - 1) { sample(this.anims, this.anims.clip(s.clip), s.a + (s.b - s.a) * clamp(t / s.len, 0, 1), out); return; } t -= s.len; }
  }

  update(dt: number): void {
    const l = this.loco, a = this.anims; this.time += dt;
    // ---- locomotion
    const v = Math.hypot(l.forward, l.right), target = l.grounded || l.swimming ? v : v * 0.6; this.speed += (target - this.speed) * damp(12, dt);
    const s = this.speed / this.leg; this.moving = this.stance === 'float' ? 0 : smooth(0.12, 0.7, s);
    let dir = v > 0.15 ? Math.atan2(l.right, l.forward) : this.yaw; const wantBack = Math.abs(dir) > 1.9 ? 1 : Math.abs(dir) < 1.6 ? 0 : this.back > 0.5 ? 1 : 0; this.back += (wantBack - this.back) * damp(14, dt);
    if (wantBack) dir = dir > 0 ? dir - Math.PI : dir + Math.PI; if (v > 0.15) this.yaw += clamp(dir - this.yaw, -Math.PI, Math.PI) * damp(11, dt); this.legYaw = this.yaw * this.moving * (l.swimming ? 0.4 : 1);
    this.air += ((l.grounded || l.swimming ? 0 : 1) - this.air) * damp(l.grounded ? 16 : 9, dt); this.swim += ((l.swimming ? 1 : 0) - this.swim) * damp(5, dt); this.crouch += ((l.crouching ? 1 : 0) - this.crouch) * damp(9, dt); this.combat += ((l.combat ? 1 : 0) - this.combat) * damp(6, dt);
    const [i0, i1] = STANCE_IDLE[this.stance], P = this.pose, idle = this.idleClip ?? i0;
    sample(a, a.clip(idle), this.time, P); if (this.stance === 'zombie') { const c = a.clip('zombieWalkB'); P.blend(sample(a, c, c.dur * (0.16 + 0.07 * Math.sin(this.time * 0.9)), tmp), 0.85, UPPER); } if (this.combat > 0.01 && i1 !== idle) P.blend(sample(a, a.clip(i1), this.time, tmp), this.combat);
    if (this.moving > 0.001) {
      // gait ladder by speed in leg lengths per second
      const zombie = this.stance === 'zombie', walk = zombie ? 'zombieWalkB' : this.stance === 'large' ? 'walkLarge' : this.female ? 'walkF' : 'walk', run = zombie ? 'zombieRun' : 'run';
      const vw = a.clip(walk).speed!, vr = a.clip(run).speed!, vs = a.clip('sprint').speed!, k1 = smooth(1.5, 3.4, s), k2 = zombie ? 0 : smooth(5.4, 7.2, s);
      const cyc = (n: string) => a.clip(n).dur / (a.clip(n).cycles ?? 1), stride = (vw * cyc(walk) * (1 - k1) + vr * cyc(run) * k1) * (1 - k2) + vs * cyc('sprint') * k2, dirSign = this.back > 0.5 ? -1 : 1;
      this.phase += (dt * s / Math.max(stride, 0.2)) * dirSign; this.phase -= Math.floor(this.phase / 12) * 12;
      const ph = this.phase; sample(a, a.clip(walk), ph * cyc(walk), tmp); if (k1 > 0.001) tmp.blend(sample(a, a.clip(run), ph * cyc(run), tmp2), k1); if (k2 > 0.001) tmp.blend(sample(a, a.clip('sprint'), ph * cyc('sprint'), tmp2), k2);
      if (this.crouch > 0.01) tmp.blend(sample(a, a.clip('crouchWalk'), ph * cyc('crouchWalk'), tmp2), this.crouch);
      if (this.crouch > 0.01) P.blend(sample(a, a.clip('crouchIdle'), this.time, tmp2), this.crouch);
      P.blend(tmp, this.moving);
    } else { this.phase = 0; if (this.crouch > 0.01) P.blend(sample(a, a.clip('crouchIdle'), this.time, tmp2), this.crouch); }
    if (this.air > 0.01) P.blend(sample(a, a.clip('fall'), this.time, tmp), this.air);
    if (this.swim > 0.01) { sample(a, a.clip('swimIdle'), this.time, tmp); tmp.blend(sample(a, a.clip('swim'), this.time * clamp(0.7 + s * 0.25, 0.7, 1.6), tmp2), smooth(0.2, 1.2, s)); P.blend(tmp, this.swim); }
    // ---- actions
    this.actionWeight = 0; this.lowerWeight = 0;
    for (let i = 0; i < this.stack.length; i++) {
      const p = this.stack[i]; p.time += dt * p.rate;
      if (!p.loop && p.time >= p.total) { if (p.hold) { if (p.done) { const d = p.done; p.done = () => {}; d(); } } else this.end(p, Math.min(0.22, p.total * 0.4)); }
      p.weight = p.ending ? p.weight - dt / Math.max(p.fadeOut, 1e-3) : Math.min(1, p.weight + dt / Math.max(p.fadeIn, 1e-3));
      if (p.weight <= 0 && p.ending) { this.stack.splice(i--, 1); continue; }
      this.samplePlaying(p, p.pose); const w = p.weight * p.weight * (3 - 2 * p.weight), legs = p.upper ? 0 : p.def.free ? 1 - Math.max(this.moving, this.air) : 1;
      for (let b = 0; b < NB; b++) mask[b] = UPPER[b] + (1 - UPPER[b]) * legs;
      P.blend(p.pose, w, mask); this.actionWeight = Math.max(this.actionWeight, w); this.lowerWeight = Math.max(this.lowerWeight, w * legs);
    }
  }
}
const mask = new Float32Array(NB);
