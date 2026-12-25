/**
 * A player made of rules: walks, dodges, blocks and uses its class through the same `Fighter` as a person.
 * `skill` 0..1 decides how often it reacts to a strike and how cleanly. Used by the tests and by tune.ts.
 */
import type { ClassId, RaceId } from '../../src/core/contracts';
import { ACTIONS, CLASS_DEFS } from '../../src/data/classes';
import type { ActionSlot, StaffId } from '../../src/data/defs';
import { monsterAttack, monsterDef } from '../../src/data/monsters';
import { Fighter, type FighterBody, type Intent, type TargetView } from '../../src/game/client/fighter';
import { LocalHost } from '../../src/game/client/link';
import type { SimEnv } from '../../src/game/sim/env';
import { statsOf } from '../../src/game/sim/loadout';
import { damp, Rng, turnTo, yawOf } from '../../src/game/sim/math';
import type { Rarity } from '../../src/core/ui-contracts';
import type { ItemInstance } from '../../src/data/defs';
import { itemDef } from '../../src/data/items';
import { canLearn, giveItem } from '../../src/game/sim/progress';
import { slotKey } from '../../src/game/sim/loadout';
import type { Sim } from '../../src/game/sim/sim';
import { hostile } from '../../src/game/sim/combat';
import { has } from '../../src/game/sim/status';
import type { SimEvent } from '../../src/game/sim/types';
import { DT, MV } from '../../src/game/sim/types';

/** Lets several bots share one simulation: only the first one advances it. */
export class SharedHost extends LocalHost {
  events: SimEvent[] = [];
  override send(c: Parameters<LocalHost['send']>[0]): void { this.sim.dispatch(c); }
  override get now(): number { return this.sim.s.time; }
}
export interface BotOpts { id?: string; classId: ClassId; race?: RaceId; skill?: number; level?: number; x?: number; y?: number; z?: number; potions?: number; staffs?: StaffId[]; passive?: boolean; prefer?: number }

export class Bot {
  readonly fighter: Fighter; readonly link: SharedHost; readonly rng: Rng; readonly id: string;
  body: FighterBody = { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, grounded: true, swimming: false, height: 1.78, radius: 0.32 };
  vy = 0; dealt = 0; taken = 0; goal: { x: number; z: number } | null = null; log: Record<string, number> = {};
  private planned = new Map<string, { at: number; how: 'dodge' | 'guard' | 'jump' }>(); private holdUntil = -1; private guardUntil = -1; private strafe = 1; private nextCast = 0; private heavyAt = 3;
  constructor(readonly sim: Sim, readonly env: SimEnv, readonly o: BotOpts) {
    this.id = o.id ?? 'p1'; this.rng = new Rng(sim.s.nextId * 7919 + this.id.charCodeAt(1)); this.link = new SharedHost(sim, this.id);
    sim.dispatch({ t: 'join', id: this.id, prog: null, profile: { id: this.id, name: this.id, classId: o.classId, appearance: { race: o.race ?? 'human', body: 'm', skin: 0, face: 0, hair: 0, hairColor: 0, beard: 0, eyes: 0, dye: 0 } }, at: { x: o.x ?? 0, y: o.y ?? 0, z: o.z ?? 0, yaw: 0, inside: (o.y ?? 0) < -100 } });
    const p = sim.s.players[this.id]!; if (o.level) this.outfit(o.level); this.body.x = p.x; this.body.y = p.y; this.body.z = p.z;
    this.fighter = new Fighter(this.link, env, { landed: (a) => { this.log[a.id] = (this.log[a.id] ?? 0) + 1; }, verdict: (r) => { this.log[`_${r}`] = (this.log[`_${r}`] ?? 0) + 1; } }, () => this.targets());
  }
  get p() { return this.sim.s.players[this.id]!; }
  /** Level, talents and the gear someone of this level usually wears: one level old and of common to fine make. */
  outfit(level: number, rarity: Rarity = 'fine'): void {
    const S = this.sim; if (level > 1) S.dispatch({ t: 'debug', id: this.id, op: 'level', a: level }); this.study();
    if (level > 1) for (const [i, slot] of (['weapon', 'offhand', 'head', 'chest', 'hands', 'feet', 'ring', 'amulet'] as const).entries()) for (let k = 0; k < (slot === 'weapon' && this.p.classId === 'wizard' ? 6 : 1); k++) giveItem(S, this.p, `*${slot}`, 1, { level: Math.max(1, level - 1), rarity: i % 2 ? 'common' : rarity });
    this.dress(); this.p.hp = this.p.hpMax; this.p.res = Math.max(this.p.res, CLASS_DEFS[this.p.classId].resource.start); S.drain();
  }
  /** Spends all points, top of the tree first. */
  study(): void { for (let guard = 0; guard < 30 && this.p.prog.points > 0; guard++) { const t = CLASS_DEFS[this.p.classId].talents.find((q) => canLearn(this.p, q.id)); if (!t) break; this.sim.dispatch({ t: 'talent', id: this.id, talent: t.id }); } }
  /** Puts on whatever is better than what it wears. */
  dress(): void {
    const worth = (i: ItemInstance) => i.level + ['common', 'fine', 'rare', 'epic', 'legendary'].indexOf(i.rarity) * 1.5 + i.up;
    for (const it of [...this.p.prog.items]) {
      const d = itemDef(it.def); if (['consumable', 'quest', 'material'].includes(d.slot) || (d.classes && !d.classes.includes(this.p.classId)) || it.level > this.p.prog.level + 1) continue;
      const cur = this.p.prog.items.find((q) => q.uid === this.p.prog.equipped[slotKey(this.p.classId, it)]); if (!cur || (cur !== it && worth(it) > worth(cur))) this.sim.dispatch({ t: 'equip', id: this.id, uid: it.uid });
    }
  }
  *targets(): Generator<TargetView> {
    for (const m of this.sim.monsters) if (hostile(m) && m.inside === this.p.inside && !has(m, 'ethereal')) { const d = monsterDef(m.def); yield { id: m.id, x: m.x, y: m.y, z: m.z, yaw: m.yaw, radius: d.radius, height: d.height, def: m.def }; }
    if (this.sim.s.arena.active) for (const q of this.sim.players) if (q !== this.p && q.life === 'alive' && !(this.sim.s.arena.mode === 'teams' && q.team === this.p.team)) yield { id: q.id, x: q.x, y: q.y, z: q.z, yaw: q.yaw, radius: 0.35, height: 1.75, def: null };
  }
  hear(events: SimEvent[]): void {
    for (const e of events) {
      if (e.to && e.to !== this.id) continue;
      this.fighter.event(e);
      if (e.t === 'teleport') { this.body.x = e.x; this.body.y = e.y; this.body.z = e.z; this.body.yaw = e.yaw; }
      if (e.t === 'damage') { if (e.src === this.id) this.dealt += e.amount; if (e.dst === this.id) { this.taken += e.amount; if (e.how === 'hit' && (e.heavy || e.knock >= 2)) this.fighter.flinch(e.heavy); } }
      if (e.t === 'push' && e.id === this.id) { this.body.vx += e.dx * e.dist * 4; this.body.vz += e.dz * e.dist * 4; }
    }
  }
  /** One tick of thinking and moving; call before `sim.step()`. */
  act(): void {
    const p = this.p, b = this.body, now = this.sim.now, skill = this.o.skill ?? 0.7, c = CLASS_DEFS[p.classId], ranged = ['wizard', 'ranger', 'warlock'].includes(p.classId);
    const list = [...this.targets()].sort((a, q) => Math.hypot(a.x - b.x, a.z - b.z) - Math.hypot(q.x - b.x, q.z - b.z)), awake = list.filter((t) => t.def === null || this.sim.s.monsters[t.id]?.target), t = this.o.passive ? undefined : awake[0] ?? list.find((q) => Math.hypot(q.x - b.x, q.z - b.z) < 24);
    const d = t ? Math.hypot(t.x - b.x, t.z - b.z) - t.radius : 99, press: ActionSlot[] = [];
    let mx = 0, mz = 0, attack = false, guard = false, jump = false;
    if (t) {
      const dx = (t.x - b.x) / (d + t.radius || 1), dz = (t.z - b.z) / (d + t.radius || 1), want = ranged ? 9 : (this.o.prefer ?? 1.7);
      if (d > want + (ranged ? 5 : 0.4)) { mx = dx; mz = dz; } else if (ranged && d < 5.5) { mx = -dx; mz = -dz; }
      const home = this.sim.s.monsters[t.id]?.mind.home; if (ranged && home && Math.hypot(b.x - home.x, b.z - home.z) > 20) { mx += (home.x - b.x) / 14; mz += (home.z - b.z) / 14; }
      if (this.sim.s.tick % 50 === 0 && this.rng.chance(0.5)) this.strafe = -this.strafe;
      if (ranged || this.fighter.stamina < 30) { mx += dz * 0.6 * this.strafe; mz -= dx * 0.6 * this.strafe; }
      // ---- attack plan
      const inRange = ranged ? d < 18 : d < 2.6, rested = this.fighter.stamina > (ranged ? 15 : 32);
      if (inRange && rested && !this.fighter.guard) {
        if (now > this.nextCast) {
          const ready = (['ult', 'a1', 'a2', 'a3', 'a4', 'race'] as ActionSlot[]).filter((s) => { const a = ACTIONS.get(this.slot(s))!; return p.level >= a.unlock && this.fighter.cooldown(p, a.id) <= 0 && this.fighter.price(p, a) <= this.fighter.resource(p) && this.useful(a.id, d, awake.length); });
          if (ready.length) { press.push(this.rng.pick(ready)); this.nextCast = now + 1.6; }
        }
        if (now < this.holdUntil) attack = true;
        else if (now > this.heavyAt && this.fighter.price(p, ACTIONS.get(this.slot('heavy'))!) <= this.fighter.resource(p)) { this.holdUntil = now + 1.35; this.heavyAt = now + 3.2 + this.rng.next() * 2; attack = true; }
        else attack = this.sim.s.tick % 4 < 2;
      } else if (now < this.holdUntil && this.fighter.charging) attack = true;
      if (p.classId === 'wizard' && this.o.staffs && this.sim.s.tick % 170 === 60) this.sim.dispatch({ t: 'staff', id: this.id, staff: this.rng.pick(this.o.staffs) });
    } else if (this.goal) { const l = Math.hypot(this.goal.x - b.x, this.goal.z - b.z); if (l > 0.5) { mx = (this.goal.x - b.x) / l; mz = (this.goal.z - b.z) / l; } }
    // Anyone would step out of rising water or poison.
    for (const z of this.sim.zones) if (z.side === 0 && z.inside === p.inside) { const zx = b.x - z.x, zz = b.z - z.z, l = Math.hypot(zx, zz) || 1; if (l < z.radius + 0.6 && this.rng.chance(0.4 + skill * 0.6)) { mx = zx / l; mz = zz / l; } }
    // ---- answer to announced strikes
    for (const a of this.fighter.strikes.values()) {
      const k = monsterAttack(monsterDef(a.def), a.atk);
      if (!this.planned.has(a.id)) {
        const see = this.rng.chance(0.35 + 0.62 * skill), err = (1 - skill) * 0.12, guardable = k.blockable && c.abilities && !!CLASS_DEFS[p.classId].actions.find((x) => x.id === c.defense)?.guard;
        this.planned.set(a.id, { at: see ? a.hitAt - 0.16 + this.rng.range(-err, err) : 1e9, how: k.shape.kind === 'ring' ? 'jump' : guardable && (p.classId === 'warrior' || p.classId === 'cleric' ? this.rng.chance(0.7) : this.rng.chance(0.25)) ? 'guard' : 'dodge' });
      }
      const plan = this.planned.get(a.id)!; let at = plan.at, danger = Math.hypot(a.x - b.x, a.z - b.z) < (k.shape.kind === 'line' ? k.shape.length + 1.5 : 7);
      if (k.shape.kind === 'projectile') { const s = this.fighter.shots.find((q) => q.attack === a.id); danger = false; if (s) { const eta = Math.hypot(s.x - b.x, s.z - b.z) / Math.hypot(s.vx, s.vz); if (plan.at < 1e8 && eta < 0.16) { at = now; danger = true; } } }
      if (k.shape.kind === 'pools') { const q = a.pts.find((w) => Math.hypot(w.x - b.x, w.z - b.z) < 3 && w.t > now); danger = !!q; if (q && plan.at < 1e8) { const l = Math.hypot(b.x - q.x, b.z - q.z) || 1; mx = (b.x - q.x) / l || 1; mz = (b.z - q.z) / l; at = q.t - 0.2; } }
      if (k.shape.kind === 'ring') { const s = k.shape, eta = Math.hypot(a.x - b.x, a.z - b.z) / s.speed + a.hitAt; if (plan.at < 1e8 && now > eta - 0.28 && now < eta) { jump = true; } danger = false; }
      if (danger && now >= at - 0.35 && plan.how === 'guard' && plan.at < 1e8) this.guardUntil = Math.max(this.guardUntil, a.hitAt + 0.15);
      if (danger && now >= at && now < at + 0.25 && plan.how === 'dodge') {
        press.length = 0; press.push('dodge'); plan.at = 1e9;
        // Out of a thrust one steps to the side, not along the blade.
        const rx = b.x - a.x, rz = b.z - a.z, rl = Math.hypot(rx, rz) || 1; if (k.shape.kind === 'line' || k.shape.kind === 'projectile') { const s = -Math.sin(a.yaw) * rz + Math.cos(a.yaw) * rx >= 0 ? 1 : -1; mx = Math.cos(a.yaw) * s; mz = -Math.sin(a.yaw) * s; } else if (k.shape.kind === 'circle') { mx = rx / rl; mz = rz / rl; }
      }
    }
    if (this.planned.size > 80) this.planned.clear();
    // Hold the shield only just before the blow so that good players also parry.
    guard = now < this.guardUntil && (skill < 0.6 || [...this.fighter.strikes.values()].some((a) => a.hitAt - now < 0.2 + 0.25 * (1 - skill) && a.hitAt > now - 0.1));
    if (p.hp < p.hpMax * 0.42 && (p.cds.potion ?? 0) <= now && (this.o.potions ?? 0) > 0 && p.life === 'alive') { this.o.potions!--; if (!p.prog.items.some((i) => i.def === 'potion_health')) this.sim.dispatch({ t: 'debug', id: this.id, op: 'item', a: 'potion_health' }); this.sim.dispatch({ t: 'quick', id: this.id, item: 'potion_health' }); }
    const l = Math.hypot(mx, mz); if (l > 1) { mx /= l; mz /= l; }
    const ax = t ? t.x - b.x : Math.sin(b.yaw), az = t ? t.z - b.z : Math.cos(b.yaw), ay = t ? t.y + t.height * 0.6 - b.y - 1.4 : 0, al = Math.hypot(ax, ay, az) || 1;
    const it: Intent = { mx, mz, attack, guard, sprint: d > 12, crouch: false, press, aim: { x: b.x, y: b.y + 1.5, z: b.z, dx: ax / al, dy: ay / al, dz: az / al }, point: t ? { x: t.x, y: t.y, z: t.z } : { x: b.x + ax * 10, y: b.y, z: b.z + az * 10 }, target: t?.id ?? null };
    const dr = this.fighter.update(DT, it, b), st = statsOf(p), run = (it.sprint ? 6.8 : 4.9) * st.speed * dr.speed;
    if (dr.blink) { b.x = dr.blink.x; b.y = dr.blink.y; b.z = dr.blink.z; }
    const tx = dr.stop ? 0 : mx * run, tz = dr.stop ? 0 : mz * run; b.vx = damp(b.vx, tx, 10, DT); b.vz = damp(b.vz, tz, 10, DT);
    const nx = b.x + (b.vx + dr.vx) * DT, nz = b.z + (b.vz + dr.vz) * DT; if (this.env.clear(b.x, b.y + 0.9, b.z, nx, b.y + 0.9, nz, 0.3)) { b.x = nx; b.z = nz; }
    if (jump && b.grounded) { this.vy = 6.2; b.grounded = false; }
    const f = this.env.floor(b.x, b.z, b.y + 0.2) ?? b.y; if (!b.grounded || b.y > f + 0.05) { this.vy -= 20 * DT; b.y += this.vy * DT; if (b.y <= f) { b.y = f; b.grounded = true; this.vy = 0; } } else b.y = f;
    if (dr.face !== null) b.yaw = turnTo(b.yaw, dr.face, dr.turn * DT); else if (l > 0.1) b.yaw = turnTo(b.yaw, yawOf(mx, mz), 12 * DT);
    this.sim.dispatch({ t: 'move', id: this.id, x: b.x, y: b.y, z: b.z, yaw: b.yaw, pitch: 0, vx: b.vx, vy: this.vy, vz: b.vz, mv: (b.grounded ? MV.grounded : 0) | MV.drawn | this.fighter.flags() });
  }
  private slot(s: ActionSlot): string { const p = this.p, c = CLASS_DEFS[p.classId], k = p.classId === 'wizard' ? c.staffs![p.staff!] : c; return s === 'heavy' ? k.heavy : s === 'ult' ? k.ult : s === 'race' ? `race_${p.appearance.race}` : k.abilities[Number(s[1]) - 1]!; }
  /** Heals only when hurt, escapes only when pressed. */
  private useful(id: string, d: number, n: number): boolean {
    const p = this.p, hurt = p.hp / p.hpMax;
    if (['c_heal', 'race_human', 'race_dwarf'].includes(id)) return hurt < 0.65;
    if (id === 'w_blink') return d < 3 && p.classId === 'wizard';
    if (id === 'r_step') return true;
    if (/ult|pact|day/.test(id)) return n > 1 || hurt < 0.7 || this.boss();
    return d < 20;
  }
  private boss(): boolean { return this.sim.monsters.some((m) => m.target === this.id && (monsterDef(m.def).boss || monsterDef(m.def).elite)); }
}

/** Runs a fight and reports how it went. */
export function fight(sim: Sim, bots: Bot[], seconds: number, done: () => boolean): number {
  const t0 = sim.now;
  while (sim.now - t0 < seconds) { for (const b of bots) b.act(); const e1 = sim.drain(); sim.step(); const ev = [...e1, ...sim.drain()]; for (const b of bots) b.hear(ev); if (done()) break; }
  return sim.now - t0;
}
