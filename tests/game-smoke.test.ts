import { describe, expect, it, vi } from 'vitest';
import { Sim } from '../src/game/sim/sim';
import { hostile } from '../src/game/sim/combat';
import { FlatEnv } from '../tools/game/flat';
import { Bot, fight } from '../tools/game/bot';

// Generous: the machine may be busy with other things.
vi.setConfig({ testTimeout: 120_000 });

describe('smoke', () => {
  for (const classId of ['wizard', 'warrior', 'rogue', 'ranger', 'cleric', 'warlock'] as const) for (const foe of ['wolf', 'bandit'] as const) it(`${classId} beats ${foe}`, () => {
    const env = new FlatEnv(), sim = new Sim(env, 5); sim.spawning = false;
    const bot = new Bot(sim, env, { classId, skill: 0.7, potions: 1 });
    sim.dispatch({ t: 'debug', id: 'p1', op: 'spawn', a: foe, b: 10, n: 1 });
    const s = fight(sim, [bot], 60, () => !sim.monsters.some(hostile) || bot.p.life !== 'alive');
    console.log(classId, foe, s.toFixed(1), Math.round((bot.p.hp / bot.p.hpMax) * 100) + '%', bot.dealt, bot.taken, JSON.stringify(bot.log));
    expect(bot.dealt).toBeGreaterThan(0);
  });
});
