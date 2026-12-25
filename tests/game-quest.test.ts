import { describe, expect, it, vi } from 'vitest';
import { QUESTS } from '../src/data/story';
import { Sim } from '../src/game/sim/sim';
import { FlatEnv } from '../tools/game/flat';
import { Walker, tell } from '../tools/game/walker';

// Generous: the machine may be busy with other things.
vi.setConfig({ testTimeout: 120_000 });

const MAIN = ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8'];
describe('story', () => {
  it('can be finished from the pier to the ending by playing it', () => {
    const env = new FlatEnv(), sim = new Sim(env, 11), w = new Walker(sim, env, { classId: 'wizard', skill: 0.9, x: -171, z: 143 }, MAIN);
    sim.dispatch({ t: 'debug', id: 'p1', op: 'god', a: 1 });
    const t = tell(sim, w, 3600 * 1.5); console.log(`${Math.round(t / 60)} min, level ${w.p.level}, gold ${w.p.prog.gold}`, w.stuck, JSON.stringify(w.done));
    expect(w.stuck).toBe(''); expect(w.finished).toBe(true);
    for (const q of MAIN) for (const o of QUESTS.get(q)!.objectives) expect(w.done[o.id], o.id).toBeDefined();
  }, 120_000);
});
