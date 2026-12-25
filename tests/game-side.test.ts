import { describe, expect, it, vi } from 'vitest';
import { LORE, NPC_LIST, QUEST_LIST } from '../src/data/story';
import { INTERACTS } from '../src/data/realm';
import { Sim } from '../src/game/sim/sim';
import { resolveSpot } from '../src/game/sim/env';
import { FlatEnv } from '../tools/game/flat';
import { Walker, tell } from '../tools/game/walker';

// Generous: the machine may be busy with other things.
vi.setConfig({ testTimeout: 120_000 });

const SIDE = QUEST_LIST.filter((q) => !q.main).map((q) => q.id), MAIN = QUEST_LIST.filter((q) => q.main).map((q) => q.id);
describe('side quests', () => {
  it('are offered by someone and can be finished', () => {
    const env = new FlatEnv(), sim = new Sim(env, 3), w = new Walker(sim, env, { classId: 'warrior', skill: 0.9, level: 10, x: -171, z: 143 }, MAIN.slice(0, 6));
    w.swift = true; sim.dispatch({ t: 'debug', id: 'p1', op: 'god', a: 1 }); tell(sim, w, 4000); expect(w.stuck).toBe('');
    // Ask around: every side quest must come out of a conversation, not out of nowhere.
    for (let round = 0; round < 4; round++) for (const n of NPC_LIST) {
      if (n.spot.interior) continue; const at = resolveSpot(env, n.spot); w.body.x = at.x + 1; w.body.z = at.z; w.body.y = at.y;
      for (let i = 0; i < 25; i++) { w.act(); sim.step(); w.hear(sim.drain()); sim.dispatch({ t: 'debug', id: 'p1', op: 'kill', a: 60 }); } w.converse(n.id);
    }
    expect(SIDE.filter((q) => !w.p.prog.quests[q]), 'never offered').toEqual([]);
    w.order = SIDE; const t = tell(sim, w, 4000); console.log(`${Math.round(t)} s`, w.stuck, JSON.stringify(Object.fromEntries(Object.entries(w.done).filter(([k]) => k[0] === 's'))));
    expect(w.stuck).toBe(''); expect(w.finished).toBe(true);
  }, 60_000);
  it('every note can be read', () => {
    const env = new FlatEnv(), sim = new Sim(env, 3), w = new Walker(sim, env, { classId: 'rogue', level: 10 }, []);
    for (const i of INTERACTS.filter((q) => q.lore)) { const at = resolveSpot(env, i.spot); w.p.inside = !!i.spot.interior; sim.dispatch({ t: 'move', id: 'p1', x: at.x, y: at.y, z: at.z, yaw: 0, pitch: 0, vx: 0, vy: 0, vz: 0, mv: 1 }); sim.dispatch({ t: 'interact', id: 'p1', target: i.id }); }
    expect([...LORE.keys()].filter((id) => !w.p.prog.flags[id])).toEqual([]);
  });
});
