import { describe, expect, it, vi } from 'vitest';
import { ARENA } from '../src/data/balance';
import { matchOver } from '../src/game/sim/arena';
import { Sim } from '../src/game/sim/sim';
import type { SimEvent } from '../src/game/sim/types';
import { Bot, fight } from '../tools/game/bot';
import { FlatEnv } from '../tools/game/flat';

// Generous: the machine may be busy with other things.
vi.setConfig({ testTimeout: 120_000 });

const arena = (mode: 'teams' | 'ffa', classes: ('wizard' | 'warrior' | 'rogue' | 'ranger' | 'cleric' | 'warlock')[], levels = [1]) => {
  const env = new FlatEnv(), sim = new Sim(env, 9); sim.spawning = false;
  const bots = classes.map((classId, i) => new Bot(sim, env, { id: `p${i + 1}`, classId, skill: 0.6, level: levels[i % levels.length], x: i * 3 })); return { sim, bots };
};
describe('arena', () => {
  it('plays best of five between two, evens out level and gear, and puts everybody back', () => {
    const { sim, bots } = arena('ffa', ['warrior', 'wizard'], [1, 9]); const log: SimEvent[] = [], before = bots.map((b) => [b.p.x, b.p.hpMax, b.p.level]);
    sim.dispatch({ t: 'arena', op: 'start', mode: 'ffa' }); expect(sim.s.arena.phase).toBe('countdown'); expect(Math.abs(bots[0]!.p.hpMax / bots[1]!.p.hpMax - 1)).toBeLessThan(0.6);
    let hits = 0; const seen = new Set<string>();
    const t = fight(sim, bots, 1500, () => { seen.add(`${sim.s.arena.phase}${sim.s.arena.round}`); if (sim.s.arena.phase === 'countdown') hits += bots.some((b) => b.p.hp < b.p.hpMax) ? 1 : 0; return !sim.s.arena.active; }); void log;
    console.log(`match ${t.toFixed(0)} s, rounds ${[...seen].length}`, sim.s.arena.scores, sim.s.arena.wins); expect(sim.s.arena.active).toBe(false); expect(hits).toBe(0); expect(Math.max(...sim.s.arena.scores)).toBe(Math.ceil(ARENA.rounds / 2));
    bots.forEach((b, i) => { expect(b.p.x).toBeCloseTo(before[i]![0]!, 0); expect(b.p.hpMax).toBe(before[i]![1]); expect(b.p.life).toBe('alive'); });
  }, 60_000);
  it('two against two: no friendly fire, the fallen team loses the round', () => {
    const { sim, bots } = arena('teams', ['cleric', 'ranger', 'rogue', 'warlock']); bots.forEach((b, i) => sim.dispatch({ t: 'team', id: b.id, team: i < 2 ? 1 : 2 })); sim.dispatch({ t: 'arena', op: 'start', mode: 'teams' });
    let friendly = 0; const team = Object.fromEntries(bots.map((b) => [b.id, b.p.team])); for (const b of bots) { const h = b.hear.bind(b); b.hear = (ev) => { for (const e of ev) if (e.t === 'damage' && team[e.src] && team[e.src] === team[e.dst] && e.src !== e.dst) friendly++; h(ev); }; }
    fight(sim, bots, 400, () => sim.s.arena.phase === 'end'); const a = sim.s.arena; expect(a.phase).toBe('end'); expect(friendly).toBe(0); expect(a.scores[0] + a.scores[1]).toBe(1); expect(bots.filter((b) => b.p.team !== a.winner).every((b) => b.p.life !== 'alive')).toBe(true);
  }, 60_000);
  it('the final score stays longer and an absent player neither blocks nor suffers', () => {
    const { sim, bots } = arena('ffa', ['warrior', 'rogue']); sim.dispatch({ t: 'arena', op: 'start', mode: 'ffa' }); sim.dispatch({ t: 'away', id: 'p2', on: true });
    while (!matchOver(sim.s.arena)) { sim.step(); sim.drain(); if (sim.now > 200) break; } sim.step(); expect(sim.s.arena.wins.p1).toBe(3); expect(sim.s.arena.until - sim.now).toBeGreaterThan(ARENA.resultTime - 1); expect(bots[1]!.p.hp).toBe(bots[1]!.p.hpMax);
  });
  it('monsters ignore a player who is away', () => {
    const env = new FlatEnv(), sim = new Sim(env, 2); sim.spawning = false; const b = new Bot(sim, env, { classId: 'wizard', passive: true });
    sim.dispatch({ t: 'away', id: 'p1', on: true }); sim.dispatch({ t: 'debug', id: 'p1', op: 'spawn', a: 'wolf', b: 5, n: 2 }); for (let i = 0; i < 300; i++) sim.step(); expect(b.p.hp).toBe(b.p.hpMax); expect(sim.monsters.every((m) => !m.target)).toBe(true);
    sim.dispatch({ t: 'away', id: 'p1', on: false }); for (let i = 0; i < 300; i++) sim.step(); expect(b.p.hp).toBeLessThan(b.p.hpMax);
  });
});
