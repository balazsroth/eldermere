/**
 * The fighting half of a client, without any graphics: which action runs, what may interrupt what, stamina, combos,
 * charging, blocking, own projectiles, and the verdict on every strike aimed at the own character. The page and the
 * test bots run exactly this code.
 */
import { ACTIONS, CLASS_DEFS, DODGE, PERFECT_DODGE } from '../../data/classes';
import { ARENA } from '../../data/balance';
import type { ActionDef, ActionSlot, HitDef, MonsterAttackDef, ProjectileHit } from '../../data/defs';
import { monsterAttack, monsterDef } from '../../data/monsters';
import { actionFor, slotAction, statsOf, type Stats } from '../sim/loadout';
import { clamp, damp, inCone, sweepCapsule, turnTo, wrap, yawOf } from '../sim/math';
import { surface, type SimEnv } from '../sim/env';
import { strikesAt } from '../sim/combat';
import { has, helpless, rooted } from '../sim/status';
import type { Aim, AttackState, HitPart, Id, PlayerState, Resolve, SimEvent } from '../sim/types';
import { MV } from '../sim/types';
import type { SimLink } from './link';
import { me } from './link';

/** A body as this client sees it right now (interpolated), so that what looks like a hit is a hit. */
export interface TargetView { id: Id; x: number; y: number; z: number; yaw: number; radius: number; height: number; def: string | null }
export interface Vec { x: number; y: number; z: number }

export interface Intent {
  /** Wanted walking direction in the world, length 0..1. */ mx: number; mz: number;
  attack: boolean; guard: boolean; sprint: boolean; crouch: boolean;
  /** Keys pressed in this frame. */ press: ActionSlot[];
  /** Eye direction and the spot under the crosshair. */ aim: Aim; point: Vec;
  /** Soft or hard lock. */ target: Id | null;
}
/** What the running action demands from the body. */
export interface Drive { speed: number; face: number | null; turn: number; vx: number; vz: number; hop: number; blink: Vec | null; stop: boolean }

export interface Shot {
  key: number; owner: Id; seq: number; hit: number; n: number; def: ProjectileHit | null; foe: MonsterAttackDef | null; attack: Id | null; index: number;
  x: number; y: number; z: number; vx: number; vy: number; vz: number; gravity: number; radius: number; homing: number; life: number; pierce: number; bounce: number; scale: number; full: boolean;
  /** Only for show: somebody else decides what it hits. */ ghost: boolean; target: Id | null; done: Set<Id>; dead: boolean;
}
export interface Hooks {
  action?(a: ActionDef, seq: number, charge: number): void; charging?(a: ActionDef | null): void; charged?(): void;
  landed?(a: ActionDef, h: HitDef, targets: TargetView[], at: Vec): void; whiff?(a: ActionDef): void;
  shot?(s: Shot): void; shotEnd?(s: Shot, at: Vec, hit: boolean): void; bolt?(a: ActionDef, from: Vec, path: Vec[]): void;
  guard?(on: boolean, a: ActionDef): void; verdict?(r: Resolve, k: MonsterAttackDef, a: AttackState | null): void;
  refused?(why: 'cooldown' | 'resource' | 'stamina' | 'target' | 'locked'): void; interrupted?(): void; dodge?(perfect: boolean): void;
}
export interface FighterBody extends Vec { yaw: number; vx: number; vz: number; grounded: boolean; swimming: boolean; height: number; radius: number }
interface Running { a: ActionDef; seq: number; t: number; speed: number; charge: number; done: number[]; hitIds: Map<number, Set<Id>>; ticks: number; dirx: number; dirz: number; moved: number; target: Id | null; landed: boolean; blinked: boolean }

const BUFFER = 0.28, SPRINT_COST = 7, REGEN_DELAY = 0.55, REGEN = 30, SWEEP = 0.09;

export class Fighter {
  cur: Running | null = null;
  charging: { a: ActionDef; t: number; told: boolean } | null = null;
  guard: { a: ActionDef; at: number } | null = null;
  aiming = false;
  stamina = 100; staminaMax = 100;
  shots: Shot[] = []; strikes = new Map<Id, AttackState>();
  chain = 0;
  private seq = 1; private buffer: { slot: ActionSlot; until: number } | null = null; private chainAt = -9; private spentAt = -9; private stunUntil = -1; private wasAttack = false; private attackAt = -9;
  private costs: { seq: number; cost: number }[] = []; private localCd: Record<string, { until: number; seq: number }> = {};
  private dodgeStart = { x: 0, z: 0, t: -9 }; private shotKey = 1; private answered = new Set<string>(); private fresh = true;

  constructor(readonly link: SimLink, readonly env: SimEnv, readonly hooks: Hooks, readonly targets: () => Iterable<TargetView>) {}

  get p(): PlayerState | undefined { return me(this.link); }
  stats(p: PlayerState): Stats { return statsOf(p, this.link.state.arena.active); }
  get now(): number { return this.link.now; }
  /** Resource after everything already asked for. */
  resource(p: PlayerState): number { return Math.max(0, p.res - this.costs.reduce((a, c) => a + (c.seq > p.ack ? c.cost : 0), 0)); }
  cooldown(p: PlayerState, id: string): number { const l = this.localCd[id]; return Math.max(0, Math.max(p.cds[id] ?? 0, l && l.seq > p.ack ? l.until : 0) - this.now); }
  get iframes(): boolean { const m = this.cur?.a.motion?.iframes; return !!m && this.cur!.t >= m[0] && this.cur!.t <= m[1]; }
  get stunned(): boolean { return this.now < this.stunUntil; }
  get busy(): boolean { return !!this.cur || !!this.charging; }
  flags(): number { return (this.guard ? MV.guarding : 0) | (this.aiming || (this.charging && this.p?.classId === 'ranger') ? MV.aiming : 0) | (this.iframes ? MV.dodging : 0) | (this.cur ? MV.busy : 0); }

  // ---------------------------------------------------------------- one frame
  update(dt: number, it: Intent, b: FighterBody): Drive {
    const p = this.p, now = this.now, d: Drive = { speed: 1, face: null, turn: 14, vx: 0, vz: 0, hop: 0, blink: null, stop: false };
    if (!p) return d;
    const st = this.stats(p);
    this.staminaMax = st.stamina; if (this.fresh) { this.stamina = st.stamina; this.fresh = false; }
    if (this.costs.length) this.costs = this.costs.filter((c) => c.seq > p.ack);
    if (p.life !== 'alive' || p.dialogue) { this.abort(); d.stop = p.life !== 'alive' || !!p.dialogue; this.moveShots(dt); return d; }

    const lockedOut = this.stunned || helpless(p);
    if (lockedOut) { if (this.cur || this.charging || this.guard) this.abort(); d.stop = true; }
    else this.command(it, b, p);
    this.wasAttack = it.attack;

    // ---- stamina
    const moving = Math.hypot(it.mx, it.mz) > 0.1, sprinting = it.sprint && moving && !this.cur && !this.charging && !this.guard && p.combatUntil > now;
    if (sprinting) { this.stamina = Math.max(0, this.stamina - SPRINT_COST * dt); if (this.stamina <= 0) this.spentAt = now; }
    else if (now - this.spentAt > REGEN_DELAY) this.stamina = Math.min(st.stamina, this.stamina + REGEN * (this.guard ? 0.45 : 1) * (this.link.state.arena.active ? 0.9 : 1) * dt);

    if (rooted(p)) d.speed = 0;
    for (const s of p.statuses) if (s.id === 'slow') d.speed *= 0.62; else if (s.id === 'chill') d.speed *= 1 - 0.07 * s.stacks; else if (s.id === 'haste' || s.id === 'secondWind') d.speed *= 1.22; else if (s.id === 'stealth') d.speed *= 1.1; else if (s.id === 'bloodroar') d.speed *= 1.08;
    if (this.charging) this.charge(dt, it, b, d, p);
    if (this.guard) { d.speed *= this.guard.a.move; d.face = this.faceTo(it, b); d.turn = 12; }
    if (this.aiming) { d.speed *= 0.5; d.face = yawOf(it.aim.dx, it.aim.dz); d.turn = 16; }
    if (this.cur) this.run(dt, it, b, d, p, st);
    this.moveShots(dt);
    this.judge(b, p);
    return d;
  }

  private faceTo(it: Intent, b: Vec): number { const t = this.view(it.target); return t ? yawOf(t.x - b.x, t.z - b.z) : yawOf(it.aim.dx, it.aim.dz); }
  view(id: Id | null): TargetView | null { if (!id) return null; for (const t of this.targets()) if (t.id === id) return t; return null; }

  // ---------------------------------------------------------------- keys to actions
  private command(it: Intent, b: FighterBody, p: PlayerState): void {
    const now = this.now;
    if (it.attack && !this.wasAttack) { this.attackAt = now; this.buffer = { slot: 'light', until: now + BUFFER }; }
    for (const s of it.press) this.buffer = { slot: s, until: now + BUFFER };
    if (this.buffer) {
      if (now > this.buffer.until) this.buffer = null;
      else if (this.start(this.buffer.slot, it, b, p)) this.buffer = null;
    }
    // Holding the button turns the next strike into a heavy one.
    if (it.attack && now - this.attackAt > 0.24 && !this.charging && !this.buffer && this.free()) this.start('heavy', it, b, p);
    if (this.charging && !it.attack && !this.heldHeavy) this.release(it, b, p);
    // ---- defence
    const def = actionFor(p, CLASS_DEFS[p.classId].defense);
    if (def.guard && !def.guard.maxTime) {
      const can = it.guard && !b.swimming && (!this.cur || this.cur.t >= this.cur.a.dodgeAt || this.cur.a.slot === 'light' && !this.cur.landed && this.cur.t < 0.08) && (def.guard.drainKind === 'resource' ? this.resource(p) > 0 : this.stamina > 0);
      if (can && !this.guard) { this.charging = null; this.hooks.charging?.(null); if (this.cur) this.cur = null; this.guard = { a: def, at: now }; this.link.send({ t: 'guard', id: p.id, on: true }); this.hooks.guard?.(true, def); }
      if (this.guard && !it.guard) this.lower();
    }
    this.aiming = it.guard && !def.guard && !b.swimming && !this.guard;
  }
  /** Set by a key bound to the heavy attack itself. */ heldHeavy = false;
  private free(): boolean { return !this.cur || this.cur.t >= this.cur.a.next / 1; }
  lower(): void { if (!this.guard) return; const a = this.guard.a; this.guard = null; const p = this.p; if (p) this.link.send({ t: 'guard', id: p.id, on: false }); this.hooks.guard?.(false, a); }

  private start(slot: ActionSlot, it: Intent, b: FighterBody, p: PlayerState): boolean {
    const now = this.now;
    if (b.swimming && slot !== 'race') return true;
    if (slot === 'defense' && (this.aiming || !actionFor(p, CLASS_DEFS[p.classId].defense).guard?.maxTime)) { if (p.classId !== 'ranger') return true; }
    if (slot === 'light' && now - this.chainAt > 0.85) this.chain = 0;
    const list = slotAction(p, slot, this.chain), a = slot === 'dodge' && p.classId === 'ranger' && this.aiming ? actionFor(p, 'h_disengage') : actionFor(p, list);
    if (this.cur) {
      const open = slot === 'dodge' || a.slot === 'defense' ? this.cur.t >= Math.min(this.cur.a.dodgeAt, this.cur.a.next) : this.cur.t >= this.cur.a.next;
      if (!open) return false;
    }
    const refuse = (w: Parameters<NonNullable<Hooks['refused']>>[0]) => { this.hooks.refused?.(w); return true; };
    if ((this.link.state.arena.active ? ARENA.level : p.level) < a.unlock) return refuse('locked');
    if (this.cooldown(p, a.id) > (this.cur ? 0 : 0.05)) return this.cooldown(p, a.id) < BUFFER ? false : refuse('cooldown');
    if (this.price(p, a) > this.resource(p) + 0.5 && !(p.classId === 'warlock' && p.prog.talents.o_blood && a.slot !== 'light')) return refuse('resource');
    if (a.stamina && this.stamina < Math.min(a.stamina, 8)) return refuse('stamina');
    if (a.needTarget) { const t = this.view(it.target); if (!t || Math.hypot(t.x - b.x, t.z - b.z) > a.needTarget + t.radius || !this.env.sight(b.x, b.y + 1.3, b.z, t.x, t.y + t.height * 0.6, t.z)) return refuse('target'); }
    if (this.guard) this.lower();
    if (this.charging && slot !== 'heavy') { this.charging = null; this.hooks.charging?.(null); }
    if (a.charge) {
      if (this.charging) return true;
      this.cur = null; this.charging = { a, t: 0, told: false }; this.hooks.charging?.(a);
      return true;
    }
    this.begin(a, 1, it, b, p);
    return true;
  }
  /** Cost including the free casts this client already knows about. */
  price(p: PlayerState, a: ActionDef): number {
    if (a.cost > 0 && (has(p, 'elderFlow') || has(p, 'staffRhythm'))) return 0;
    return a.slot === 'heavy' && has(p, 'nightPact') ? a.cost * 0.5 : a.cost;
  }
  private charge(dt: number, _it: Intent, b: FighterBody, d: Drive, p: PlayerState): void {
    const c = this.charging!, st = this.stats(p);
    c.t += dt * (1 + st.haste) * (has(p, 'bloodroar') ? 1.15 : 1);
    d.speed *= c.a.charge!.move; d.face = this.faceTo(_it, b); d.turn = 16;
    if (!c.told && (c.t >= c.a.charge!.full || has(p, 'empower') || has(p, 'riposte') || has(p, 'volley'))) { c.told = true; c.t = Math.max(c.t, c.a.charge!.full); this.hooks.charged?.(); }
  }
  chargePart(): number { return this.charging ? clamp(this.charging.t / this.charging.a.charge!.full, 0, 1) : 0; }
  private release(it: Intent, b: FighterBody, p: PlayerState): void {
    const c = this.charging!, part = this.chargePart(); this.charging = null; this.hooks.charging?.(null);
    if (this.price(p, c.a) > this.resource(p) + 0.5) { this.hooks.refused?.('resource'); return; }
    this.begin(c.a, part, it, b, p);
  }

  private begin(a: ActionDef, charge: number, it: Intent, b: FighterBody, p: PlayerState): void {
    const seq = ++this.seq, st = this.stats(p), now = this.now, t = this.view(it.target);
    let ax = it.aim.dx, az = it.aim.dz;
    const l = Math.hypot(ax, az) || 1; ax /= l; az /= l;
    const wish = Math.hypot(it.mx, it.mz) > 0.15, m = a.motion;
    let dx = ax, dz = az;
    if (m?.dir === 'move') { if (wish) { const k = Math.hypot(it.mx, it.mz); dx = it.mx / k; dz = it.mz / k; } else if (a.slot === 'dodge') { dx = -Math.sin(b.yaw); dz = -Math.cos(b.yaw); } }
    else if (m?.dir === 'back') { dx = -ax; dz = -az; }
    else if (t && a.slot !== 'dodge') { const k = Math.hypot(t.x - b.x, t.z - b.z) || 1; dx = (t.x - b.x) / k; dz = (t.z - b.z) / k; }
    else if (a.hits[0]?.kind === 'melee' && wish && !it.guard) { const k = Math.hypot(it.mx, it.mz); dx = it.mx / k; dz = it.mz / k; }
    const speed = a.slot === 'dodge' ? 1 : (1 + st.haste) * (has(p, 'bloodroar') ? 1.15 : 1) * (has(p, 'haste') ? 1.1 : 1);
    if (a.stamina) { this.stamina = Math.max(0, this.stamina - a.stamina); this.spentAt = now; }
    if (a.cost) this.costs.push({ seq, cost: this.price(p, a) });
    if (a.cooldown) this.localCd[a.id] = { until: now + a.cooldown * (1 - st.cdr) * (has(p, 'elderFlow') && a.slot !== 'ult' ? 0.4 : 1), seq };
    if (a.slot === 'light') { this.chain++; this.chainAt = now + a.dur; } else if (a.slot !== 'dodge') this.chain = 0;
    if (a.slot === 'dodge') this.dodgeStart = { x: b.x, z: b.z, t: now };
    this.cur = { a, seq, t: 0, speed, charge, done: a.hits.map(() => 0), hitIds: new Map(), ticks: 0, dirx: dx, dirz: dz, moved: 0, target: it.target, landed: false, blinked: false };
    this.link.send({ t: 'cast', id: p.id, seq, action: a.id, charge, aim: it.aim, point: it.point, target: it.target });
    if (a.guard) { this.guard = { a, at: now }; this.link.send({ t: 'guard', id: p.id, on: true }); this.hooks.guard?.(true, a); }
    this.hooks.action?.(a, seq, charge);
  }

  // ---------------------------------------------------------------- the running action
  private run(dt: number, it: Intent, b: FighterBody, d: Drive, p: PlayerState, _st: Stats): void {
    const c = this.cur!, a = c.a, t0 = c.t; c.t += dt * c.speed;
    d.speed *= a.move; d.turn = 20;
    const t = this.view(c.target), firstHit = a.hits.find((h) => h.kind !== 'effect')?.at ?? 0;
    if (t && c.t <= firstHit + 0.02 && a.slot !== 'dodge' && a.motion?.dir !== 'move') { const k = Math.hypot(t.x - b.x, t.z - b.z) || 1; c.dirx = (t.x - b.x) / k; c.dirz = (t.z - b.z) / k; }
    if (a.slot === 'dodge') d.face = a.motion?.dir === 'back' ? yawOf(-c.dirx, -c.dirz) : yawOf(c.dirx, c.dirz);
    else if (a.layer === 'upper' || c.t <= Math.max(firstHit + 0.05, 0.2)) d.face = yawOf(c.dirx, c.dirz);
    else d.face = b.yaw;
    if (a.layer === 'upper' && !t && a.hits[0]?.kind === 'projectile') d.face = yawOf(it.aim.dx, it.aim.dz);

    if (a.lunge && c.t > a.lunge.from && t0 < a.lunge.to) {
      const span = a.lunge.to - a.lunge.from; let dist = Math.hypot(it.mx, it.mz) > 0.2 ? a.lunge.dist * 0.55 : a.lunge.dist * 0.25;
      if (t) dist = clamp(Math.hypot(t.x - b.x, t.z - b.z) - t.radius - 1.15, 0, a.lunge.dist + 0.8);
      const v = (dist / span) * c.speed; if (t) { d.vx += c.dirx * Math.min(v, 14); d.vz += c.dirz * Math.min(v, 14); } else { d.vx += Math.sin(b.yaw) * v; d.vz += Math.cos(b.yaw) * v; }
    }
    const m = a.motion;
    if (m && m.dist > 0) {
      if (m.kind === 'blink') { if (!c.blinked && c.t >= m.from) { c.blinked = true; d.blink = this.blinkTo(b, c, m.dist, m.dir === 'target' ? t : null); this.dodgeStart = { x: b.x, z: b.z, t: this.now }; } }
      else if (c.t > m.from && t0 < m.to && !rooted(p)) {
        const span = m.to - m.from, u = clamp((c.t - m.from) / span, 0, 1), v = ((m.dist / span) * (m.kind === 'dash' ? 1.45 - 0.9 * u : 1)) * c.speed;
        let k = 1; if (t && m.dir === 'aim' && a.slot !== 'dodge') { const gap = Math.hypot(t.x - b.x, t.z - b.z) - t.radius - 0.9; if (gap < 0.1 && a.id !== 'sm_a1') k = 0; }
        d.vx += c.dirx * v * k; d.vz += c.dirz * v * k; d.speed = 0;
        if (m.kind === 'leap' && t0 <= m.from) d.hop = 5.2 * ((m.to - m.from) / 0.42);
      }
    }

    // ---- strikes of this action
    if (a.channel) {
      const n = Math.floor(c.t / a.channel.tick), held = it.press.length === 0 && this.channelHeld;
      while (c.ticks < n) { c.ticks++; a.hits.forEach((_, i) => { c.hitIds.delete(i); this.strike(c, i, it, b, p, c.ticks); }); }
      const far = a.needTarget && (!t || Math.hypot(t.x - b.x, t.z - b.z) > a.needTarget + 3);
      if (!held || c.t >= a.channel.max || far) this.finish();
      return;
    }
    a.hits.forEach((h, i) => { if (h.kind !== 'zone' && h.kind !== 'effect' && c.t >= h.at && (h.kind === 'melee' ? c.t <= h.at + SWEEP + dt * c.speed : c.done[i] === 0)) this.strike(c, i, it, b, p, 1); });
    if (c.t >= a.dur) this.finish();
  }
  /** While the key of a channelled spell is down. */ channelHeld = false;
  private finish(): void {
    const c = this.cur; if (!c) return;
    if (!c.landed && c.a.hits.some((h) => h.kind === 'melee')) this.hooks.whiff?.(c.a);
    if (c.a.guard) this.lower();
    this.cur = null;
  }
  /** Something stopped us: a blow, a fall, a conversation. */
  abort(stun = 0): void {
    if (this.cur) { const p = this.p; if (p) this.link.send({ t: 'cancel', id: p.id, seq: this.cur.seq }); this.cur = null; this.hooks.interrupted?.(); }
    if (this.charging) { this.charging = null; this.hooks.charging?.(null); }
    this.lower(); this.buffer = null; this.aiming = false;
    if (stun) this.stunUntil = Math.max(this.stunUntil, this.now + stun);
  }
  private blinkTo(b: FighterBody, c: Running, dist: number, t: TargetView | null): Vec {
    if (t) {
      // Behind the enemy if there is room, otherwise beside it.
      for (const a of [Math.PI, Math.PI * 0.7, -Math.PI * 0.7, Math.PI / 2, -Math.PI / 2, 0]) {
        const r = t.radius + 1, x = t.x + Math.sin(t.yaw + a) * r, z = t.z + Math.cos(t.yaw + a) * r, y = this.env.floor(x, z, t.y + 0.8);
        if (y !== null && Math.abs(y - t.y) < 1.8 && this.env.clear(t.x, t.y + 0.9, t.z, x, y + 0.9, z, 0.3)) { c.dirx = (t.x - x) / r; c.dirz = (t.z - z) / r; return { x, y, z }; }
      }
      return { x: b.x, y: b.y, z: b.z };
    }
    let best: Vec = { x: b.x, y: b.y, z: b.z }, y = b.y;
    for (let r = 0.5; r <= dist; r += 0.5) {
      const x = b.x + c.dirx * r, z = b.z + c.dirz * r, f = this.env.floor(x, z, y + 0.4);
      if (!this.env.clear(best.x, y + 1, best.z, x, y + 1, z, 0.3)) break;
      if (f === null) continue;
      // Small gaps can be crossed, walls and cliffs cannot.
      if (f > y + 0.9 || f < surface(this.env, f) - 1.2) break;
      if (y - f > 5) continue;
      best = { x, y: f, z }; y = f;
    }
    return best;
  }

  private strike(c: Running, i: number, it: Intent, b: FighterBody, p: PlayerState, n: number): void {
    const h = c.a.hits[i]!, first = c.done[i] === 0; c.done[i]!++;
    if (h.kind === 'zone' || h.kind === 'effect') return;
    let ids = c.hitIds.get(i); if (!ids) c.hitIds.set(i, (ids = new Set()));
    const send = (list: { t: TargetView; part: HitPart; scale: number }[], x: number, y: number, z: number) => {
      if (!list.length) return;
      c.landed = true;
      this.link.send({ t: 'hit', id: p.id, seq: c.seq, hit: i, n, targets: list.map((q) => ({ id: q.t.id, part: q.part, scale: q.scale })), x, y, z });
      this.hooks.landed?.(c.a, h, list.map((q) => q.t), { x, y, z });
    };
    if (h.kind === 'melee') {
      const yaw = yawOf(c.dirx, c.dirz), dance = p.mem.dance === 1, list: { t: TargetView; part: HitPart; scale: number }[] = [];
      for (const t of this.targets()) {
        if (ids.has(t.id) || ids.size >= (dance ? 6 : h.max) || Math.abs(t.y + t.height * 0.4 - b.y - 0.9) > t.height * 0.6 + 1.3) continue;
        if (!inCone(b.x, b.z, yaw, h.range, dance ? Math.PI * 2 : h.arc, t.x, t.z, t.radius) || !this.env.sight(b.x, b.y + 1.1, b.z, t.x, t.y + Math.min(1.1, t.height * 0.6), t.z)) continue;
        ids.add(t.id); list.push({ t, part: 'body', scale: 1 });
      }
      const m = list[0]?.t; send(list, m?.x ?? b.x, (m?.y ?? b.y) + 1, m?.z ?? b.z);
    } else if (h.kind === 'nova') {
      let x = b.x, y = b.y, z = b.z;
      if (h.where === 'front') { x += c.dirx * (h.range ?? 2); z += c.dirz * (h.range ?? 2); } else if (h.where === 'aim') { const l = Math.hypot(it.point.x - x, it.point.z - z), k = Math.min(1, (h.range ?? 20) / Math.max(l, 0.01)); x += (it.point.x - x) * k; z += (it.point.z - z) * k; y = it.point.y; }
      const list: { t: TargetView; part: HitPart; scale: number }[] = [];
      for (const t of this.targets()) if (!ids.has(t.id) && Math.hypot(t.x - x, t.z - z) < h.radius + t.radius && Math.abs(t.y - y) < 3.5) { ids.add(t.id); list.push({ t, part: 'body', scale: 1 }); }
      send(list, x, y + 0.6, z);
    } else if (h.kind === 'bolt') {
      const from = this.hand(b), path: Vec[] = [], list: { t: TargetView; part: HitPart; scale: number }[] = [];
      let t = this.view(it.target) ?? this.view(c.target);
      if (t && (Math.hypot(t.x - b.x, t.z - b.z) > h.range + t.radius || !this.env.sight(b.x, b.y + 1.4, b.z, t.x, t.y + t.height * 0.6, t.z))) t = null;
      let k = 1;
      for (let j = 0; t && j <= h.chain; j++) {
        ids.add(t.id); list.push({ t, part: 'body', scale: k }); path.push({ x: t.x, y: t.y + t.height * 0.6, z: t.z }); k *= h.falloff;
        const o: TargetView = t; let bd = h.hop; t = null;
        for (const q of this.targets()) if (!ids.has(q.id)) { const e = Math.hypot(q.x - o.x, q.z - o.z) - q.radius; if (e < bd) { bd = e; t = q; } }
      }
      if (!path.length) { const r = h.range * 0.7; path.push({ x: from.x + it.aim.dx * r, y: from.y + it.aim.dy * r, z: from.z + it.aim.dz * r }); }
      if (c.a.channel) ids.clear();
      this.hooks.bolt?.(c.a, from, path);
      send(list, list[0]?.t.x ?? b.x, (list[0]?.t.y ?? b.y) + 1, list[0]?.t.z ?? b.z);
    } else if (first || c.a.channel) this.launch(c, h, i, it, b, p);
  }
  hand(b: FighterBody): Vec { const s = Math.sin(b.yaw), c = Math.cos(b.yaw); return { x: b.x + s * 0.55 + c * -0.28, y: b.y + b.height * 0.78, z: b.z + c * 0.55 - s * -0.28 }; }

  private launch(c: Running, h: ProjectileHit, i: number, it: Intent, b: FighterBody, p: PlayerState): void {
    const o = this.hand(b), t = this.view(it.target) ?? this.view(c.target);
    let gx = it.point.x, gy = it.point.y, gz = it.point.z;
    if (t) { gx = t.x; gy = t.y + t.height * (p.classId === 'ranger' && this.aiming ? 0.8 : 0.6); gz = t.z; }
    // While aiming by hand the arrow goes exactly where the crosshair points.
    if (this.aiming || (p.classId === 'ranger' && c.a.charge && it.guard)) { gx = it.point.x; gy = it.point.y; gz = it.point.z; }
    let dx = gx - o.x, dy = gy - o.y, dz = gz - o.z; const l = Math.hypot(dx, dy, dz) || 1;
    if (l < 1.2) { dx = c.dirx; dy = 0; dz = c.dirz; } else { dx /= l; dy /= l; dz /= l; }
    const speed = h.speed * (c.a.charge && p.classId === 'ranger' ? 0.75 + 0.35 * c.charge : 1), fly = l / speed;
    // Lead a moving target a little.
    const count = (h.count ?? 1) * (has(p, 'volley') && (c.a.slot === 'light' || c.a.slot === 'heavy') ? 3 : 1), spread = has(p, 'volley') && !h.count ? 0.16 : h.spread ?? 0;
    for (let k = 0; k < count; k++) {
      const a = count > 1 ? (k / (count - 1) - 0.5) * spread : 0, s = Math.sin(a), q = Math.cos(a), vx = (dx * q + dz * s) * speed, vz = (dz * q - dx * s) * speed;
      this.add({ owner: p.id, seq: c.seq, hit: i, n: k, def: h, x: o.x, y: o.y, z: o.z, vx, vy: dy * speed + 0.5 * h.gravity * fly, vz, gravity: h.gravity, radius: h.radius, homing: h.homing ?? 0, life: h.life, pierce: h.pierce ?? 0, bounce: h.bounce ?? 0, scale: (h.scale ?? 1) * (c.a.charge ? 0.75 + 0.45 * c.charge : 1), full: c.charge > 0.95 && !!c.a.charge, ghost: false, target: t?.id ?? null });
    }
  }
  private add(s: Omit<Shot, 'key' | 'done' | 'dead' | 'foe' | 'attack' | 'index'> & Partial<Shot>): Shot {
    const q: Shot = { foe: null, attack: null, index: 0, ...s, key: this.shotKey++, done: new Set(), dead: false };
    this.shots.push(q); this.hooks.shot?.(q); return q;
  }
  /** Shows a projectile that belongs to another player. */
  ghost(owner: Id, a: ActionDef, i: number, from: Vec, aim: Aim, point: Vec, target: Id | null, charge: number): void {
    const h = a.hits[i]; if (h?.kind !== 'projectile') return;
    const t = this.view(target), gx = t?.x ?? point.x, gy = t ? t.y + t.height * 0.6 : point.y, gz = t?.z ?? point.z, l = Math.hypot(gx - from.x, gy - from.y, gz - from.z) || 1, n = h.count ?? 1; void aim;
    for (let k = 0; k < n; k++) { const w = n > 1 ? (k / (n - 1) - 0.5) * (h.spread ?? 0) : 0, s = Math.sin(w), q = Math.cos(w), dx = (gx - from.x) / l, dz = (gz - from.z) / l; this.add({ owner, seq: 0, hit: i, n: k, def: h, ...from, vx: (dx * q + dz * s) * h.speed, vy: ((gy - from.y) / l) * h.speed + 0.5 * h.gravity * (l / h.speed), vz: (dz * q - dx * s) * h.speed, gravity: h.gravity, radius: h.radius, homing: h.homing ?? 0, life: h.life, pierce: h.pierce ?? 0, bounce: 0, scale: (h.scale ?? 1) * (0.75 + 0.45 * charge), full: charge > 0.95 && !!a.charge, ghost: true, target }); }
  }

  private moveShots(dt: number): void {
    if (!this.shots.length) return;
    const p = this.p;
    for (const s of this.shots) {
      const t = s.homing > 0 && s.target ? (s.foe ? null : this.view(s.target)) : null;
      if (t && !s.done.has(t.id)) {
        const sp = Math.hypot(s.vx, s.vy, s.vz), yaw = Math.atan2(s.vx, s.vz), want = yawOf(t.x - s.x, t.z - s.z), flat = Math.hypot(s.vx, s.vz), y = turnTo(yaw, want, s.homing * dt), d = Math.hypot(t.x - s.x, t.z - s.z);
        if (Math.abs(wrap(want - yaw)) < 2.2) { const vy = damp(s.vy, ((t.y + t.height * 0.6 - s.y) / Math.max(d, 1)) * flat, s.homing * 1.5, dt), f = Math.sqrt(Math.max(1, sp * sp - vy * vy)); s.vx = Math.sin(y) * f; s.vz = Math.cos(y) * f; s.vy = vy; }
      }
      s.vy -= s.gravity * dt; s.life -= dt;
      const nx = s.x + s.vx * dt, ny = s.y + s.vy * dt, nz = s.z + s.vz * dt, free = this.env.ray(s.x, s.y, s.z, nx, ny, nz);
      if (s.foe) this.foeShot(s, nx, ny, nz, free, p);
      else {
        const hits: { t: TargetView; k: number; part: HitPart }[] = [];
        for (const q of this.targets()) if (!s.done.has(q.id)) { const k = sweepCapsule(s.x, s.y, s.z, nx, ny, nz, q.x, q.y, q.z, q.height, q.radius + s.radius); if (k >= 0 && k <= free) { const y = s.y + (ny - s.y) * k; hits.push({ t: q, k, part: y > q.y + q.height * 0.78 ? 'head' : 'body' }); } }
        hits.sort((a, b) => a.k - b.k);
        for (const h of hits) { if (s.dead) break; this.shotHit(s, h.t, h.part, { x: s.x + (nx - s.x) * h.k, y: s.y + (ny - s.y) * h.k, z: s.z + (nz - s.z) * h.k }); }
        if (!s.dead && free < 1) { const at = { x: s.x + (nx - s.x) * free, y: s.y + (ny - s.y) * free, z: s.z + (nz - s.z) * free }; s.dead = true; if (s.def?.explode && !s.ghost) this.burst(s, at, null); this.hooks.shotEnd?.(s, at, false); }
      }
      if (s.dead) continue;
      s.x = nx; s.y = ny; s.z = nz;
      if (s.life <= 0) { s.dead = true; this.hooks.shotEnd?.(s, { x: nx, y: ny, z: nz }, false); }
    }
    this.shots = this.shots.filter((s) => !s.dead);
  }
  private shotHit(s: Shot, t: TargetView, part: HitPart, at: Vec): void {
    s.done.add(t.id);
    const h = s.def!, p = this.p;
    if (!s.ghost && p) {
      if (h.explode) this.burst(s, at, { t, part }); else this.link.send({ t: 'hit', id: p.id, seq: s.seq, hit: s.hit, n: s.n, targets: [{ id: t.id, part, scale: 1 }], x: at.x, y: at.y, z: at.z });
      this.hooks.landed?.(ACTIONS.get(this.actionOf(s)) ?? DODGE, h, [t], at);
    }
    if (s.pierce > 0) { s.pierce--; this.hooks.shotEnd?.({ ...s, dead: false }, at, true); return; }
    if (s.bounce > 0) {
      s.bounce--; let next: TargetView | null = null, bd = 10;
      for (const q of this.targets()) if (!s.done.has(q.id)) { const d = Math.hypot(q.x - t.x, q.z - t.z); if (d < bd) { bd = d; next = q; } }
      if (next) { const sp = Math.hypot(s.vx, s.vy, s.vz), dx = next.x - at.x, dy = next.y + next.height * 0.6 - at.y, dz = next.z - at.z, l = Math.hypot(dx, dy, dz) || 1; s.vx = (dx / l) * sp; s.vy = (dy / l) * sp; s.vz = (dz / l) * sp; s.target = next.id; s.life = Math.max(s.life, 0.6); s.homing = Math.max(s.homing, 6); this.hooks.shotEnd?.({ ...s, dead: false }, at, true); return; }
    }
    s.dead = true; this.hooks.shotEnd?.(s, at, true);
  }
  private seqAction = new Map<number, string>();
  private actionOf(s: Shot): string { return this.seqAction.get(s.seq) ?? this.link.state.casts[`${s.owner}#${s.seq}`]?.action ?? 'dodge'; }
  private burst(s: Shot, at: Vec, main: { t: TargetView; part: HitPart } | null): void {
    const e = s.def!.explode!, p = this.p!, targets: { id: Id; part: HitPart; scale: number }[] = [];
    if (main) targets.push({ id: main.t.id, part: main.part, scale: 1 });
    for (const q of this.targets()) if (q.id !== main?.t.id && Math.hypot(q.x - at.x, q.z - at.z) < e.radius + q.radius && at.y > q.y - e.radius && at.y < q.y + q.height + e.radius) targets.push({ id: q.id, part: 'body', scale: e.coef });
    if (targets.length) this.link.send({ t: 'hit', id: p.id, seq: s.seq, hit: s.hit, n: s.n, targets, ...at });
  }

  // ---------------------------------------------------------------- strikes against us
  /** Feeds host events that matter for fighting. Call for every polled event. */
  event(e: SimEvent): void {
    const id = this.link.id;
    switch (e.t) {
      case 'cast': if (e.id === id) this.seqAction.set(e.seq, e.action); if (this.seqAction.size > 60) for (const k of this.seqAction.keys()) { this.seqAction.delete(k); if (this.seqAction.size < 40) break; } break;
      case 'reject': delete this.localCd[this.cur?.a.id ?? '']; this.costs = this.costs.filter((c) => c.seq !== e.seq); if (this.cur?.seq === e.seq) { this.cur = null; this.hooks.interrupted?.(); } break;
      case 'attack': this.strikes.set(e.a.id, { ...e.a, pts: e.a.pts.map((q) => ({ ...q })), done: {} }); break;
      case 'lock': { const a = this.strikes.get(e.id); if (a) { a.x = e.x; a.y = e.y; a.z = e.z; a.yaw = e.yaw; a.hitAt = e.hitAt; a.locked = true; } break; }
      case 'cancelAttack': this.strikes.delete(e.id); break;
      case 'fire': {
        const a = this.strikes.get(e.id); if (!a) break;
        const k = monsterAttack(monsterDef(a.def), a.atk), sh = k.shape; if (sh.kind !== 'projectile') break;
        e.shots.forEach((q, i) => { const v = Math.hypot(sh.speed, q.dy * sh.speed); this.add({ owner: a.src, seq: 0, hit: 0, n: i, def: null, foe: k, attack: a.id, index: i, x: q.x, y: q.y, z: q.z, vx: q.dx * v, vy: q.dy * v, vz: q.dz * v, gravity: sh.gravity, radius: sh.radius, homing: sh.homing ?? 0, life: sh.life, pierce: 0, bounce: 0, scale: 1, full: false, ghost: false, target: a.target }); });
        break;
      }
      case 'stagger': break;
      case 'revived': if (e.id === id) this.fresh = true; break;
      case 'teleport': this.abort(); break;
    }
  }
  /** A blow that throws the character off balance. */
  flinch(heavy: boolean): void { this.abort(heavy ? 0.42 : 0.24); }

  private body: FighterBody | null = null;
  private judge(b: FighterBody, p: PlayerState): void {
    this.body = b;
    const now = this.now;
    for (const a of this.strikes.values()) {
      const def = monsterDef(a.def), k = monsterAttack(def, a.atk), sh = k.shape;
      if (now > a.endAt + 1) { this.strikes.delete(a.id); continue; }
      if (sh.kind === 'projectile' || now < a.hitAt || Math.abs(b.y - a.y) > 3.2) continue;
      if (sh.kind === 'ring') {
        // A wave runs outward along the ground. A jump clears it.
        const r = (now - a.hitAt) * sh.speed; if (r > sh.max || this.answered.has(a.id)) continue;
        const d = Math.hypot(b.x - a.x, b.z - a.z);
        if (Math.abs(d - r) < sh.band * 0.5 + 0.3) { if (b.y - a.y > 0.55 && !b.grounded) { this.answered.add(a.id); this.answer(a, k, 0, 'dodge', p); } else this.verdict(a, k, 0, b, p, a.x, a.z); }
        continue;
      }
      if (sh.kind === 'pools') { a.pts.forEach((q, i) => { if (now >= q.t && !this.answered.has(`${a.id}:${i}`)) { this.answered.add(`${a.id}:${i}`); if (Math.hypot(q.x - b.x, q.z - b.z) < sh.radius + 0.15 && Math.abs(q.y - b.y) < 2) this.verdict(a, k, i, b, p, q.x, q.z); } }); continue; }
      if (this.answered.has(a.id)) continue;
      this.answered.add(a.id);
      if (strikesAt(a, b.x, b.z) >= 0) this.verdict(a, k, 0, b, p, a.x, a.z);
      else if (now - this.dodgeStart.t < 0.32 && strikesAt(a, this.dodgeStart.x, this.dodgeStart.z) >= 0) this.answer(a, k, 0, now - this.dodgeStart.t < PERFECT_DODGE + 0.08 ? 'perfect' : 'dodge', p);
    }
    if (this.answered.size > 400) this.answered.clear();
  }
  private foeShot(s: Shot, nx: number, ny: number, nz: number, free: number, p: PlayerState | undefined): void {
    const b = this.body;
    const end = (k: number, hit: boolean) => { s.dead = true; this.hooks.shotEnd?.(s, { x: s.x + (nx - s.x) * k, y: s.y + (ny - s.y) * k, z: s.z + (nz - s.z) * k }, hit); };
    if (b && p?.life === 'alive' && !s.done.has(p.id)) {
      if (s.homing > 0 && s.target === p.id) { const yaw = Math.atan2(s.vx, s.vz), w = turnTo(yaw, yawOf(b.x - s.x, b.z - s.z), s.homing * 0.016), f = Math.hypot(s.vx, s.vz); s.vx = Math.sin(w) * f; s.vz = Math.cos(w) * f; }
      const k = sweepCapsule(s.x, s.y, s.z, nx, ny, nz, b.x, b.y, b.z, b.height, b.radius + s.radius);
      if (k >= 0 && k <= free) {
        s.done.add(p.id);
        const a = this.strikes.get(s.attack!) ?? this.link.state.attacks[s.attack!];
        if (a) { const r = this.verdict(a, s.foe!, s.index, b, p, s.x - s.vx, s.z - s.vz); if (r !== 'dodge' && r !== 'perfect') { end(k, true); return; } } else { end(k, true); return; }
      }
    }
    // Other bodies stop it for the eye; their own clients decide what it does to them.
    for (const q of Object.values(this.link.state.players)) if (q.id !== p?.id && q.life === 'alive' && sweepCapsule(s.x, s.y, s.z, nx, ny, nz, q.x, q.y, q.z, 1.8, 0.4 + s.radius) >= 0) { end(0.5, true); return; }
    if (free < 1) end(free, false);
  }
  private verdict(a: AttackState, k: MonsterAttackDef, n: number, b: FighterBody, p: PlayerState, fromX: number, fromZ: number): Resolve {
    const now = this.now, mem = `${a.id}#${n}`;
    if (this.answered.has(mem)) return 'dodge';
    if (this.iframes) {
      if (k.shape.kind !== 'ring') this.answered.add(mem);
      const r: Resolve = this.cur!.t < PERFECT_DODGE + 0.04 || now - this.dodgeStart.t < PERFECT_DODGE ? 'perfect' : 'dodge';
      if (k.shape.kind === 'ring') this.answered.add(a.id);
      this.answer(a, k, n, r, p); return r;
    }
    this.answered.add(mem); if (k.shape.kind === 'ring') this.answered.add(a.id);
    let r: Resolve = 'hit';
    const g = this.guard;
    if (g && k.blockable) {
      const gd = g.a.guard!, near = Math.hypot(fromX - b.x, fromZ - b.z) < 0.8, ok = near || Math.abs(wrap(yawOf(fromX - b.x, fromZ - b.z) - b.yaw)) < gd.arc / 2 + 0.15;
      if (ok) {
        if (now - g.at < gd.parry && k.parryable) r = 'parry';
        else {
          r = 'block';
          if (gd.drainKind === 'stamina') { const cost = k.poise * gd.drain; if (cost > this.stamina + 6) { r = 'guardbreak'; this.stamina = 0; this.spentAt = now; this.lower(); } else { this.stamina = Math.max(0, this.stamina - cost); this.spentAt = now; } }
          else if (k.poise * gd.drain > p.res + 4) { r = 'guardbreak'; this.lower(); }
        }
      }
    }
    this.answer(a, k, n, r, p);
    return r;
  }
  private answer(a: AttackState, k: MonsterAttackDef, n: number, r: Resolve, p: PlayerState): void {
    this.link.send({ t: 'resolve', id: p.id, attack: a.id, n, result: r });
    if (r === 'perfect') { this.stamina = Math.min(this.staminaMax, this.stamina + 12); this.hooks.dodge?.(true); }
    this.hooks.verdict?.(r, k, a);
  }
}
