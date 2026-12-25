/**
 * Plays the story in the running game (`?debug`: `__eldermere.guide()`): walks, talks, opens and fights through the same
 * session, controller and fighter as a person. Long ways are shortened by a jump. Used to prove that the quest line can
 * be finished in the real world with its real walls; every place it could not walk to is listed in `helped`.
 */
import { spot } from '../../data/spots';
import { CLASS_DEFS } from '../../data/classes';
import type { DialogueChoice, ItemInstance, ObjectiveDef } from '../../data/defs';
import { itemDef } from '../../data/items';
import { INTERACT, SPAWN, STONE_ORDER } from '../../data/realm';
import { NPCS, QUEST_LIST, QUESTS } from '../../data/story';
import { check, openChoices, openObjectives, questState } from '../sim/cond';
import { resolveSpot } from '../sim/env';
import { slotKey } from '../sim/loadout';
import { canLearn } from '../sim/progress';
import { used } from '../sim/story';
import { yawOf } from '../sim/math';
import type { PlayerState } from '../sim/types';
import type { Intent } from './fighter';
import type { Session } from './session';

export class Guide {
  readonly log: string[] = []; readonly helped: string[] = []; stuck = ''; deaths = 0; /** Lowest part of the life seen, by objective. */ readonly low: Record<string, number> = {}; wants: string[] = []; paused = false;
  private wait = 0; private last = ''; private since = 0; private tried = new Set<string>(); private goal: { x: number; z: number } | null = null; private bestD = 1e9; private bestAt = 0; private n = 0; private hold: number | null = null;
  constructor(private readonly s: Session, private readonly physics: Parameters<typeof resolveSpot>[0], readonly order: string[] = QUEST_LIST.filter((q) => q.main).map((q) => q.id)) { s.autopilot = (i) => this.tick(i); this.log.push(`start ${this.order.join(' ')}`); }
  private get p(): PlayerState { return this.s.p!; }
  private get now(): number { return this.s.d.link.now; }
  get quest(): string | undefined { return this.order.find((q) => questState(this.p, q) === 'active'); }
  get finished(): boolean { return this.order.every((q) => questState(this.p, q) === 'done'); }
  get objective(): string { return this.last; }
  stop(): void { this.s.autopilot = null; }

  private tick(i: Intent): void {
    if (this.paused || this.stuck || !this.s.p) return; const p = this.p, now = this.now; this.n++;
    if (p.life !== 'alive') { if (p.life === 'dead' && now - p.lifeAt > 4 && this.n % 30 === 0) { this.s.d.link.send({ t: 'respawn', id: p.id }); this.deaths++; this.log.push(`${now.toFixed(0)} died`); } return; }
    this.low[this.last] = Math.min(this.low[this.last] ?? 1, Math.round((p.hp / p.hpMax) * 100) / 100); if (this.n % 300 === 7) this.grow(); if (now >= this.wait) { this.goal = null; this.plan(); }
    this.fight(i); if (this.goal) this.walk(i, this.goal); this.care(i);
  }
  /** Spends talent points and wears what is better, as any player would between two fights. */
  private grow(): void {
    const p = this.p, send = this.s.d.link.send.bind(this.s.d.link), id = p.id; if (p.combatUntil > this.now) return;
    if (p.prog.points > 0) { const t = CLASS_DEFS[p.classId].talents.find((q) => canLearn(p, q.id)); if (t) send({ t: 'talent', id, talent: t.id }); }
    const worth = (i: ItemInstance) => i.level + ['common', 'fine', 'rare', 'epic', 'legendary'].indexOf(i.rarity) * 1.5 + i.up;
    for (const it of p.prog.items) {
      const d = itemDef(it.def); if (['consumable', 'quest', 'material'].includes(d.slot) || (d.classes && !d.classes.includes(p.classId)) || it.level > p.prog.level + 1) continue;
      const cur = p.prog.items.find((q) => q.uid === p.prog.equipped[slotKey(p.classId, it)]); if (!cur || (cur !== it && worth(it) > worth(cur))) { send({ t: 'equip', id, uid: it.uid }); return; }
    }
  }
  private foe() { const p = this.p; return Object.values(this.s.d.link.state.monsters).filter((m) => m.side === 0 && m.mood !== 'dead' && m.inside === p.inside && Math.abs(m.y - p.y) < 6).map((m) => ({ m, d: Math.hypot(m.x - p.x, m.z - p.z) })).filter((q) => q.d < 28 && (q.m.target || q.d < 14)).sort((a, b) => a.d - b.d)[0]; }
  /** Drinks when it is needed and rolls aside from most of what is announced, about as well as an average player. */
  private care(i: Intent): void {
    const p = this.p, b = this.s.body, now = this.now; if (p.mem.god) return;
    if (p.hp < p.hpMax * 0.45 && (p.cds.potion ?? 0) <= now && p.prog.items.some((q) => itemDef(q.def).use?.heal)) { const it = p.prog.items.find((q) => itemDef(q.def).use?.heal)!; if (this.n % 20 === 0) this.s.d.link.send({ t: 'use', id: p.id, uid: it.uid }); }
    for (const a of this.s.fighter.strikes.values()) {
      if (this.judged.has(a.id)) continue; const left = a.hitAt - now, d = Math.hypot(a.x - b.x, a.z - b.z); if (left > 0.2 || d > 12) continue;
      this.judged.add(a.id); if (this.judged.size > 300) this.judged.clear(); if (left < -0.1 || Math.random() > 0.7) continue;
      const s = this.n % 2 ? 1 : -1; i.mx = Math.cos(a.yaw) * s; i.mz = -Math.sin(a.yaw) * s; i.attack = false; i.press.length = 0; i.press.push('dodge'); return;
    }
  }
  private judged = new Set<string>();
  private fight(i: Intent): void {
    const f = this.foe(); if (!f) return; const b = this.s.body, yaw = yawOf(f.m.x - b.x, f.m.z - b.z), melee = ['warrior', 'rogue', 'cleric'].includes(this.p.classId);
    this.s.aim.hard = f.m.id; this.s.cam.yaw = yaw; i.attack = this.n % 16 < 8; if (this.n % 150 === 40) i.press.push((['a1', 'a2', 'a3', 'a4'] as const)[Math.floor(this.n / 150) % 4]!);
    if (f.d > (melee ? 2.2 : 11)) { i.mx = Math.sin(yaw); i.mz = Math.cos(yaw); } else if (!melee && f.d < 5) { i.mx = -Math.sin(yaw); i.mz = -Math.cos(yaw); }
  }
  private walk(i: Intent, g: { x: number; z: number }): void {
    const b = this.s.body, dx = g.x - b.x, dz = g.z - b.z, d = Math.hypot(dx, dz); if (d < 0.6) return;
    if (d < this.bestD - 0.4) { this.bestD = d; this.bestAt = this.now; }
    // Walls and houses: go round to alternating sides first, then ask for help.
    const held = this.now - this.bestAt, turn = held > 1.2 ? (Math.floor(held / 1.6) % 2 ? 1.25 : -1.25) : 0, a = Math.atan2(dx, dz) + turn; i.mx = Math.sin(a); i.mz = Math.cos(a); i.sprint = d > 8; if (!this.foe()) this.s.cam.yaw = Math.atan2(dx, dz);
    if (held > 8) { this.helped.push(`${this.last} ${g.x.toFixed(0)},${g.z.toFixed(0)} from ${b.x.toFixed(1)},${b.y.toFixed(1)},${b.z.toFixed(1)} (${d.toFixed(1)} m)`); this.jump(g.x, g.z); }
  }
  private jump(x: number, z: number): void { const p = this.p, y = this.physics.floor(x, z, p.inside ? -297 : 400) ?? 0; this.s.applyPlace(x, y, z, this.s.body.yaw, p.inside); this.wait = this.now + 0.5; this.bestD = 1e9; this.bestAt = this.now; }
  private near(x: number, z: number, r: number, inside: boolean): boolean {
    const p = this.p, b = this.s.body, d = Math.hypot(b.x - x, b.z - z);
    if (inside !== p.inside) { this.touch(inside ? 'crypt_door' : 'crypt_exit'); return false; }
    if (d < r) { this.bestD = 1e9; this.bestAt = this.now; return true; }
    if (d > 45 && p.combatUntil < this.now) { const k = 24 / d; this.jump(x + (b.x - x) * k, z + (b.z - z) * k); return false; }
    if (!this.goal || Math.hypot(this.goal.x - x, this.goal.z - z) > 3) { if (Math.abs(d - this.bestD) > 6) { this.bestD = d; this.bestAt = this.now; } } this.goal = { x, z }; return false;
  }
  private touch(id: string): void {
    const it = INTERACT.get(id)!, at = resolveSpot(this.physics, it.spot);
    if (!!it.spot.interior !== this.p.inside) { this.near(at.x, at.z, 0, !!it.spot.interior); return; }
    if (this.near(at.x, at.z, 2, !!it.spot.interior)) { this.s.d.link.send({ t: 'interact', id: this.p.id, target: id }); this.wait = this.now + 1; }
  }
  private converse(npc: string): void {
    const n = NPCS.get(npc)!, at = resolveSpot(this.physics, n.spot), send = this.s.d.link.send.bind(this.s.d.link), id = this.p.id;
    if (!this.near(at.x, at.z, 2.6, !!n.spot.interior)) return;
    const d = this.p.dialogue; if (!d) { send({ t: 'talk', id, npc }); this.wait = this.now + 0.4; return; }
    const list = openChoices(NPCS.get(d.npc)!.nodes[d.node]!, this.p, this.s.d.link.state.hours), key = (c: DialogueChoice) => `${d.npc}/${d.node}/${c.id}`; this.wait = this.now + 0.25;
    if (!list.length) { send({ t: 'closeTalk', id }); return; }
    const rank = (c: DialogueChoice) => (this.wants.includes(c.id) ? -9 : 0) + (this.tried.has(key(c)) ? 10 : 0) + (c.kind === 'leave' ? 5 : c.kind === 'shop' ? 6 : c.kind === 'quest' ? 0 : 1), c = list.sort((a, b) => rank(a) - rank(b))[0]!;
    this.tried.add(key(c)); send({ t: 'choose', id, choice: c.id });
  }
  private plan(): void {
    const p = this.p, q = this.quest; if (!q) { if (this.finished && this.last !== 'finished') { this.last = 'finished'; this.log.push(`${this.now.toFixed(0)} finished`); } return; }
    const o = openObjectives(p, QUESTS.get(q)!)[0]; if (!o) { this.stuck = `${q}: no open objective`; return; }
    if (o.id !== this.last) { this.last = o.id; this.since = this.now; this.log.push(`${this.now.toFixed(0)} ${o.id}`); } else if (this.now - this.since > (o.kind === 'kill' ? 1800 : 300)) { const f = this.foe(); this.stuck = `${o.id} for ${Math.round(this.now - this.since)} s at ${p.x.toFixed(0)},${p.y.toFixed(0)},${p.z.toFixed(0)}, dialogue ${p.dialogue?.npc ?? 'none'}/${p.dialogue?.node ?? ''}, foe ${f ? `${f.m.def} ${f.m.mood} ${f.d.toFixed(1)} m ${Math.round(f.m.hp)} hp` : 'none'}, goal ${this.goal ? `${this.goal.x.toFixed(0)},${this.goal.z.toFixed(0)}` : 'none'}`; return; }
    if (p.shop) this.s.d.link.send({ t: 'closeShop', id: p.id }); if (p.dialogue && o.kind !== 'talk' && o.kind !== 'flag') { this.converse(p.dialogue.npc); return; }
    // Fights come first, but someone who cannot be reached must not hold up the story for ever.
    const f = this.foe(); if (f?.m.target === p.id && !p.dialogue) { this.hold ??= this.now; if (this.now - this.hold < 45) return; } else this.hold = null; this.pursue(o);
  }
  private pursue(o: ObjectiveDef): void {
    const p = this.p, S = this.s.d.link.state;
    if (o.kind === 'talk') { this.converse(o.target[0]!); return; }
    if (o.kind === 'interact') { const id = o.target.find((t) => !used(p, t)); if (id) this.touch(id); return; }
    if (o.kind === 'flag') {
      if (o.target[0] === 'stones_solved') { this.touch(STONE_ORDER[p.mem.stone ?? 0]!); return; }
      const id = [...INTERACT.values()].find((i) => i.effects?.some((e) => e.do === 'flag' && e.id === o.target[0]) && check(i.show, p, S.hours) && check(i.if, p, S.hours))?.id; if (id) { this.touch(id); return; }
      const npc = [...NPCS.values()].find((n) => Object.values(n.nodes).some((w) => w.choices.some((c) => c.effects?.some((e) => e.do === 'flag' && e.id === o.target[0]))) && check(n.show, p, S.hours)); if (npc) this.converse(npc.id); return;
    }
    const where = o.at ?? SPAWN.get(o.spawn ?? o.group ?? '')?.spot ?? spot('start'), at = resolveSpot(this.physics, where), inside = !!where.interior;
    if (o.kind === 'reach') { this.near(at.x, at.z, 2, inside); return; }
    const m = Object.values(S.monsters).filter((q) => q.mood !== 'dead' && q.side === 0 && o.target.includes(q.def) && q.inside === p.inside).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0], a = this.now * 0.3;
    this.near(m ? m.x : at.x + Math.sin(a) * 6, m ? m.z : at.z + Math.cos(a) * 6, 2, inside);
  }
}

/**
 * Fills the world with footsteps from one spot on a fine grid, against the real walls and slopes, and names every
 * quest place, person, object and spawn that nobody can walk (or swim) to.
 */
export async function flood(env: Parameters<typeof resolveSpot>[0], from: Parameters<typeof spot>[0], say: (s: string) => void = () => {}): Promise<{ cells: number; missing: string[] }> {
  const G = 0.7, a = resolveSpot(env, spot(from)), inside = !!spot(from).interior, seen = new Map<number, number[]>(), queue: number[] = [Math.round(a.x / G), Math.round(a.z / G), a.y]; let head = 0, n = 0;
  const key = (i: number, k: number) => (i + 4096) * 8192 + k + 4096, mark = (i: number, k: number, y: number) => { const id = key(i, k), l = seen.get(id); if (l) { if (l.some((v) => Math.abs(v - y) < 1)) return false; l.push(y); } else seen.set(id, [y]); return true; };
  mark(queue[0]!, queue[1]!, a.y); let t = performance.now();
  while (head < queue.length) {
    const i = queue[head++]!, k = queue[head++]!, y = queue[head++]!, x = i * G, z = k * G; n++;
    if (head > 3e6) { queue.splice(0, head); head = 0; }
    if (performance.now() - t > 60) { await new Promise((ok) => setTimeout(ok)); t = performance.now(); if (n % 40 === 0) say(`${n} cells`); }
    for (const [di, dk] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const ni = i + di, nk = k + dk, nx = ni * G, nz = nk * G; if (Math.abs(nx) > 505 || Math.abs(nz) > 505) continue;
      let f = env.floor(nx, nz, y); if (f === null) continue; if (!inside && f < env.waterLevel - 0.95) f = env.waterLevel - 0.95;
      const l = seen.get(key(ni, nk)); if (l?.some((v) => Math.abs(v - f!) < 1)) continue;
      if (f - y > 0.75 || f - y < -5 || !env.clear(x, Math.max(y, f) + 0.75, z, nx, Math.max(y, f) + 0.75, nz, 0.28)) continue;
      if (mark(ni, nk, f)) queue.push(ni, nk, f);
    }
  }
  const spots: [string, Parameters<typeof resolveSpot>[1]][] = [...[...NPCS.values()].map((q) => [`npc ${q.id}`, q.spot] as [string, typeof q.spot]), ...[...INTERACT.values()].map((q) => [`object ${q.id}`, q.spot] as [string, typeof q.spot]), ...[...SPAWN.values()].map((q) => [`spawn ${q.id}`, q.spot] as [string, typeof q.spot]), ...QUEST_LIST.flatMap((q) => q.objectives.filter((o) => o.at).map((o) => [`goal ${o.id}`, o.at!] as [string, NonNullable<typeof o.at>]))];
  const missing: string[] = [];
  for (const [name, s] of spots) {
    if (!!s.interior !== inside) continue; const p = resolveSpot(env, s), i = Math.round(p.x / G), k = Math.round(p.z / G); let ok = false, best = 99;
    for (let r = 0; r <= 40 && !ok; r++) for (let q = -r; q <= r; q++) for (const [u, v] of [[q, -r], [q, r], [-r, q], [r, q]] as const) { const l = seen.get(key(i + u, k + v)); if (l?.some((y) => Math.abs(y - p.y) < 2.2)) { best = Math.min(best, Math.hypot(u, v) * G); if (best <= 2) ok = true; } }
    if (!ok) missing.push(`${name} at ${p.x.toFixed(0)},${p.y.toFixed(0)},${p.z.toFixed(0)}: nearest step ${best > 90 ? 'over 28' : best.toFixed(1)} m`);
  }
  return { cells: n, missing };
}
