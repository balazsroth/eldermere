/** Table of fight lengths. Run: npx vitest run --config tools/game/tune.config.ts (not part of the normal tests). */
import { it } from 'vitest';
import { CLASSES as ALL } from '../../src/core/contracts';
const CLASSES = ALL.filter((c) => !process.env.ONLY || process.env.ONLY.split(',').includes(c));
import { hostile } from '../../src/game/sim/combat';
import { Sim } from '../../src/game/sim/sim';
import { Bot, fight } from './bot';
import { FlatEnv } from './flat';

const one = (classId: (typeof ALL)[number], foe: string, level: number, n: number, seed: number, max: number, skill = Number(process.env.SKILL ?? 0.75), foeLevel = level) => {
  const env = new FlatEnv(), sim = new Sim(env, seed); sim.spawning = false; const b = new Bot(sim, env, { classId, skill, level, potions: 3, staffs: process.env.SWAP ? ['ember', 'frost', 'storm', 'elder'] : undefined });
  sim.dispatch({ t: 'debug', id: 'p1', op: 'spawn', a: foe, b: 10, c: foeLevel, n }); let t0 = -1;
  const t = fight(sim, [b], max, () => { if (t0 < 0 && b.dealt > 0) t0 = sim.now; return !sim.monsters.some(hostile) || b.p.life !== 'alive'; });
  return { t: t0 < 0 ? t : sim.now - t0, win: !sim.monsters.some(hostile), hp: Math.max(0, b.p.hp / b.p.hpMax) };
};
const FOES: [string, number, number, number, number?][] = (process.env.FOES ? JSON.parse(process.env.FOES) : [['wolf', 1, 1, 60], ['wolf', 3, 3, 90], ['bandit', 1, 1, 60], ['bandit', 5, 2, 90], ['banditArcher', 5, 1, 60], ['drowned', 1, 1, 60], ['drowned', 4, 3, 90], ['direwolf', 5, 1, 90], ['spider', 4, 3, 90], ['wraith', 7, 1, 90], ['drownedKnight', 8, 1, 120], ['golem', 6, 1, 180], ['grayfather', 3, 1, 240], ['matriarch', 5, 1, 240], ['maren', 5, 1, 240], ['wardenGolem', 6, 1, 300], ['gatekeeper', 9, 1, 300], ['drownedKing', 10, 1, 600]]) as never;
it('tune', () => {
  console.log(['foe'.padEnd(18), ...CLASSES.map((c) => c.padEnd(15))].join(''));
  for (const [foe, level, n, max, fl] of FOES) console.log([`${foe}${n > 1 ? ` x${n}` : ''} L${level}${fl ? `/${fl}` : ''}`.padEnd(18), ...CLASSES.map((c) => { const r = Array.from({ length: Number(process.env.RUNS ?? 5) }, (_, i) => i + 1).map((s) => one(c, foe, level, n, s * 7, max, undefined, fl)), wins = r.filter((x) => x.win); const avg = (l: number[]) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : NaN); return `${avg((wins.length ? wins : r).map((x) => x.t)).toFixed(1)}s ${Math.round(avg(r.map((x) => x.hp)) * 100)}% ${wins.length}/${r.length}`.padEnd(15); })].join(''));
}, 600_000);
it.runIf(!!process.env.DPS)('sustained damage on one target', () => {
  for (const level of [2, 5, 8, 11]) console.log([`DPS L${level}`.padEnd(18), ...CLASSES.map((c) => { const r = [1, 2, 3].map((s) => { const env = new FlatEnv(), sim = new Sim(env, s * 11); sim.spawning = false; const b = new Bot(sim, env, { classId: c, skill: 0.75, level, staffs: process.env.SWAP ? ['ember', 'frost', 'storm', 'elder'] : undefined }); sim.dispatch({ t: 'debug', id: 'p1', op: 'god', a: 1 }); sim.dispatch({ t: 'debug', id: 'p1', op: 'spawn', a: process.env.ON ?? 'drownedKnight', b: 8, c: level }); const m = sim.monsters[0]!; m.hp = m.hpMax = 1e8; let res = 0, n = 0; fight(sim, [b], 90, () => { res += b.p.res / b.p.resMax; n++; return false; }); return [b.dealt / 90, res / n, JSON.stringify(b.log).length]; }); const d = r.reduce((a, x) => a + x[0]!, 0) / 3; return `${d.toFixed(0)} (${Math.round((r.reduce((a, x) => a + x[1]!, 0) / 3) * 100)}% res)`.padEnd(15); })].join(''));
}, 300_000);
it.runIf(!!process.env.WHY)('what hurts the player', () => {
  const [foe, level] = (process.env.WHY ?? 'drownedKing:10').split(':') as [string, string];
  for (const c of CLASSES) for (const seed of [7, 14]) {
    const env = new FlatEnv(), sim = new Sim(env, seed); sim.spawning = false; const b = new Bot(sim, env, { classId: c, skill: Number(process.env.SKILL ?? 0.75), level: Number(level), potions: 3 }); sim.dispatch({ t: 'debug', id: 'p1', op: 'spawn', a: foe, b: 10, c: Number(level) });
    const src: Record<string, number> = {}, tries: Record<string, number> = {}, hits: Record<string, number> = {}; const h = b.hear.bind(b); let last = '';
    b.hear = (ev) => { for (const e of ev) { if (e.t === 'attack') { last = e.a.atk; tries[last] = (tries[last] ?? 0) + 1; } if (e.t === 'damage' && e.dst === 'p1') { const k = `${sim.s.monsters[e.src]?.def.slice(0, 7) ?? '?'}:${e.how === 'hit' ? last : `${e.how}/${e.element}`}`; src[k] = (src[k] ?? 0) + e.amount; hits[k] = (hits[k] ?? 0) + 1; } } h(ev); };
    const t = fight(sim, [b], 500, () => !sim.monsters.some(hostile) || b.p.life !== 'alive'), m = sim.monsters.find((q) => q.def === foe);
    console.log(`WHY ${c.padEnd(8)} ${t.toFixed(0)}s hpMax ${b.p.hpMax} foe ${Math.round((100 * (m?.hp ?? 0)) / (m?.hpMax ?? 1))}% ph${m?.phase} | ${Object.entries(src).sort((x, y) => y[1] - x[1]).slice(0, 7).map(([k, v]) => `${k} ${Math.round(v)}/${hits[k]}`).join(', ')} | tries ${Object.entries(tries).map(([k, v]) => `${k}${v}`).join(' ')}`);
  }
}, 300_000);
