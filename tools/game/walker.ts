/**
 * Plays the story: goes where the journal points, talks, touches things and fights with the usual bot. It only uses
 * commands that a real client can send (long ways are shortened by teleporting, which does not touch any rule).
 */
import { spot } from '../../src/data/spots';
import type { DialogueChoice, ObjectiveDef } from '../../src/data/defs';
import { INTERACT, SPAWN, STONE_ORDER } from '../../src/data/realm';
import { NPCS, QUESTS } from '../../src/data/story';
import { check, openChoices, openObjectives, questState } from '../../src/game/sim/cond';
import { resolveSpot } from '../../src/game/sim/env';
import { used } from '../../src/game/sim/story';
import { Bot, type BotOpts } from './bot';
import type { Sim } from '../../src/game/sim/sim';
import type { SimEnv } from '../../src/game/sim/env';
import type { SimEvent } from '../../src/game/sim/types';

export class Walker extends Bot {
  /** Objective id to the simulated second in which it was finished. */ done: Record<string, number> = {}; deaths = 0; stuck = '';
  /** Every node and choice seen, for the test that no line of the story is unreachable. */ seen = new Set<string>();
  private tried = new Set<string>(); private wait = 0; private last = ''; private since = 0; private rev = -1; talkers = new Set<string>();
  /** Answers it prefers, e.g. the ending. */ wants: string[] = [];
  /** Fights end after two seconds: for tests that are about the story and not about the fight. */ swift = false; private struck = 0;
  constructor(sim: Sim, env: SimEnv, o: BotOpts, public order: string[]) { super(sim, env, o); }
  get quest(): string | undefined { return this.order.find((q) => questState(this.p, q) === 'active'); }
  get finished(): boolean { return this.order.every((q) => questState(this.p, q) === 'done'); }

  override hear(ev: SimEvent[]): void {
    super.hear(ev);
    for (const e of ev) { if (e.t === 'quest' && e.kind === 'objective' && e.obj && (!e.to || e.to === this.id)) this.done[e.obj] ??= Math.round(this.sim.now); if (e.t === 'death' && e.id === this.id) this.deaths++; }
  }
  override act(): void {
    const S = this.sim, p = this.p; this.goal = null;
    if (p.life !== 'alive') { if (p.life === 'dead' && S.now - p.lifeAt > 3) S.dispatch({ t: 'respawn', id: this.id }); super.act(); return; }
    if (this.swift && S.now - this.struck > 2) { this.struck = S.now; S.dispatch({ t: 'debug', id: this.id, op: 'kill', a: 26 }); }
    if (p.rev !== this.rev) { this.study(); this.dress(); this.rev = this.p.rev; } if (S.now >= this.wait) this.plan(); super.act();
  }
  private near(x: number, z: number, r: number, inside: boolean): boolean {
    const p = this.p, d = Math.hypot(p.x - x, p.z - z);
    if (inside !== p.inside) { this.touch(inside ? 'crypt_door' : 'crypt_exit'); return false; }
    if (d < r) return true;
    if (d > 45 && p.combatUntil < this.sim.now) { const k = 26 / d, nx = x + (p.x - x) * k, nz = z + (p.z - z) * k; this.jump(nx, nz); } else this.goal = { x, z };
    return false;
  }
  private jump(x: number, z: number): void { this.body.x = x; this.body.z = z; this.body.y = this.env.floor(x, z, this.p.inside ? -298 : 400) ?? 0; this.body.vx = this.body.vz = 0; this.wait = this.sim.now + 0.3; }
  private touch(id: string): void {
    const i = INTERACT.get(id)!, at = resolveSpot(this.env, i.spot);
    if (!!i.spot.interior !== this.p.inside) { this.near(at.x, at.z, 0, !!i.spot.interior); return; }
    if (this.near(at.x, at.z, 1.8, !!i.spot.interior)) { this.sim.dispatch({ t: 'interact', id: this.id, target: id }); this.wait = this.sim.now + 0.8; }
  }
  /** Asks everything there is to ask, prefers what moves the story, leaves last. */
  converse(npc: string): void {
    const S = this.sim, n = NPCS.get(npc)!, at = resolveSpot(this.env, n.spot); this.talkers.add(npc);
    if (!this.near(at.x, at.z, 2.4, !!n.spot.interior)) return;
    if (!this.p.dialogue) { S.dispatch({ t: 'talk', id: this.id, npc }); this.wait = S.now + 0.3; }
    for (let i = 0; i < 60 && this.p.dialogue; i++) {
      const d = this.p.dialogue; this.seen.add(`${d.npc}/${d.node}`); const list = openChoices(NPCS.get(d.npc)!.nodes[d.node]!, this.p, S.s.hours), key = (c: DialogueChoice) => `${d.npc}/${d.node}/${c.id}`;
      if (!list.length) { S.dispatch({ t: 'closeTalk', id: this.id }); break; }
      const rank = (c: DialogueChoice) => (this.wants.includes(c.id) ? -9 : 0) + (this.tried.has(key(c)) ? 10 : 0) + (c.kind === 'leave' ? 5 : c.kind === 'shop' ? 6 : c.kind === 'quest' ? 0 : 1);
      const c = list.sort((a, b) => rank(a) - rank(b))[0]!; this.tried.add(key(c)); S.dispatch({ t: 'choose', id: this.id, choice: c.id });
    }
    if (this.p.shop) S.dispatch({ t: 'closeShop', id: this.id });
  }
  private plan(): void {
    const p = this.p, S = this.sim, qid = this.quest; if (!qid) return;
    const o = openObjectives(p, QUESTS.get(qid)!)[0]; if (!o) { this.stuck = `${qid}: no open objective`; return; }
    if (o.id !== this.last) { this.last = o.id; this.since = S.now; } else if (S.now - this.since > 420) this.stuck = `${o.id} for ${Math.round(S.now - this.since)} s at ${p.x.toFixed(0)},${p.z.toFixed(0)}${p.inside ? ' inside' : ''}`;
    this.pursue(o);
  }
  private pursue(o: ObjectiveDef): void {
    const p = this.p, S = this.sim; if (p.combatUntil > S.now && [...this.targets()].some((t) => Math.hypot(t.x - p.x, t.z - p.z) < 25 && S.s.monsters[t.id]?.target)) return;
    if (o.kind === 'talk') { this.converse(o.target[0]!); return; }
    if (o.kind === 'interact') { const id = o.target.find((t) => !used(p, t)); if (id) this.touch(id); return; }
    if (o.kind === 'flag') { if (o.target[0] === 'stones_solved') this.touch(STONE_ORDER[p.mem.stone ?? 0]!); else { const id = [...INTERACT.values()].find((i) => i.effects?.some((e) => e.do === 'flag' && e.id === o.target[0]) && check(i.show, p, S.s.hours) && check(i.if, p, S.s.hours))?.id; if (id) this.touch(id); else { const npc = [...NPCS.values()].find((n) => JSON.stringify(n.nodes).includes(o.target[0]!)); if (npc) this.converse(npc.id); else this.stuck = `nothing sets ${o.target[0]}`; } } return; }
    const at = resolveSpot(this.env, o.at ?? SPAWN.get(o.spawn ?? o.group ?? '')?.spot ?? spot('start')), inside = !!(o.at ?? SPAWN.get(o.spawn ?? '')?.spot)?.interior;
    if (o.kind === 'reach') { this.near(at.x, at.z, 2, inside); return; }
    // Kill: walk around the place until they come or are found.
    const m = S.monsters.filter((q) => q.mood !== 'dead' && q.side === 0 && o.target.includes(q.def) && q.inside === p.inside).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
    const a = S.now * 0.35, gx = m ? m.x : at.x + Math.sin(a) * 9, gz = m ? m.z : at.z + Math.cos(a) * 9; if (!inside && !m && Math.hypot(p.x - at.x, p.z - at.z) > 60) { this.jump(at.x + 48, at.z); this.wait = S.now + 1.2; return; }
    this.near(gx, gz, 1.5, inside);
  }
}
/** Runs until the listed quests are done, the walker is stuck, or the time is up. */
export function tell(sim: Sim, w: Walker, seconds: number, others: Bot[] = []): number {
  const t0 = sim.now;
  while (sim.now - t0 < seconds && !w.finished && !w.stuck) { w.act(); for (const b of others) b.act(); const e1 = sim.drain(); sim.step(); const ev = [...e1, ...sim.drain()]; w.hear(ev); for (const b of others) b.hear(ev); }
  return sim.now - t0;
}
