import { describe, expect, it, vi } from 'vitest';
import { CLASSES } from '../src/core/contracts';
import { armorReduction, monsterHp, STAGGER_BONUS } from '../src/data/balance';
import { ACTIONS } from '../src/data/classes';
import { itemDef } from '../src/data/items';
import { monsterDef } from '../src/data/monsters';
import { hostile, hurtPlayer, strikeMonster } from '../src/game/sim/combat';
import { rollGear, rollRarity } from '../src/game/sim/gear';
import { statsOf } from '../src/game/sim/loadout';
import { Rng } from '../src/game/sim/math';
import { newProgress, giveItem } from '../src/game/sim/progress';
import { downPlayer } from '../src/game/sim/players';
import { Sim } from '../src/game/sim/sim';
import { addStatus, getStatus, has } from '../src/game/sim/status';
import type { MonsterState, SimEvent } from '../src/game/sim/types';
import { exportText, importText, migrate, SAVE_VERSION, type SaveFile } from '../src/game/save/store';
import { Bot, fight } from '../tools/game/bot';
import { FlatEnv } from '../tools/game/flat';

// Generous: the machine may be busy with other things.
vi.setConfig({ testTimeout: 120_000 });

const stage = (classId: (typeof CLASSES)[number] = 'wizard', level = 5, foe = 'bandit', n = 1, seed = 4) => {
  const env = new FlatEnv(), sim = new Sim(env, seed); sim.spawning = false; const bot = new Bot(sim, env, { classId, level, passive: true });
  if (foe) sim.dispatch({ t: 'debug', id: 'p1', op: 'spawn', a: foe, b: 4, c: level, n }); sim.drain(); return { env, sim, bot, p: bot.p, m: sim.monsters[0]! };
};
const hit = (over: object = {}) => ({ coef: 1, element: 'physical' as const, poise: 0, part: 'body' as const, action: null, mods: {}, how: 'hit' as const, fromX: 0, fromZ: 0, ...over });
const mean = (f: () => number, n = 400) => { let s = 0; for (let i = 0; i < n; i++) s += f(); return s / n; };
const run = (sim: Sim, seconds: number): SimEvent[] => { const ev: SimEvent[] = []; for (let i = 0; i < seconds * 30; i++) { sim.step(); ev.push(...sim.drain()); } return ev; };

describe('determinism', () => {
  const play = (seed: number, cut = -1): string => {
    const env = new FlatEnv(); let sim = new Sim(env, seed); sim.spawning = false; const bots = [new Bot(sim, env, { id: 'p1', classId: 'wizard', level: 6 }), new Bot(sim, env, { id: 'p2', classId: 'rogue', level: 6, x: 2 })];
    const script: { t: number; c: Parameters<Sim['dispatch']>[0] }[] = []; const rec = sim.dispatch.bind(sim); sim.dispatch = (c) => { script.push({ t: sim.s.tick, c: structuredClone(c) }); rec(c); };
    sim.dispatch({ t: 'debug', id: 'p1', op: 'spawn', a: 'direwolf', b: 9, c: 6, n: 2 }); sim.dispatch({ t: 'debug', id: 'p1', op: 'spawn', a: 'wraith', b: 12, c: 6, n: 1 });
    fight(sim, bots, 25, () => false); const end = JSON.stringify(sim.snapshot()); if (cut < 0) return end;
    // Same commands again, but the simulation is packed and unpacked half way.
    const env2 = new FlatEnv(); sim = new Sim(env2, seed); sim.spawning = false; for (const o of [{ id: 'p1', classId: 'wizard' as const, level: 6 }, { id: 'p2', classId: 'rogue' as const, level: 6, x: 2 }]) new Bot(sim, env2, o);
    let i = 0; for (let t = 0; t < 750; t++) { while (i < script.length && script[i]!.t === t) sim.dispatch(script[i++]!.c); sim.step(); sim.drain(); if (t === cut) { const text = JSON.stringify(sim.snapshot()); sim = new Sim(new FlatEnv(), 999, JSON.parse(text)); sim.spawning = false; } }
    while (i < script.length) sim.dispatch(script[i++]!.c); return JSON.stringify(sim.snapshot());
  };
  it('same seed and commands give the same world, other seeds another one', () => { expect(play(21)).toBe(play(21)); expect(play(21)).not.toBe(play(22)); });
  it('continues identically from a snapshot', () => { expect(play(21, 330)).toBe(play(21)); });
});

describe('damage', () => {
  it('scales with power, resistance, level, stagger and the back of a golem', () => {
    const { sim, p, m } = stage('wizard', 5, 'bandit'); m.hpMax = m.hp = 1e9; const avg = (o = {}) => mean(() => strikeMonster(sim, p, m, hit(o)));
    const base = avg(); expect(base / statsOf(p).power).toBeGreaterThan(0.85); expect(base / statsOf(p).power).toBeLessThan(1.5); expect(avg({ coef: 2 }) / base).toBeCloseTo(2, 0);
    m.mood = 'stagger'; expect(avg() / base).toBeGreaterThan(STAGGER_BONUS - 0.12); m.mood = 'hunt'; m.level = 12; expect(avg()).toBeLessThan(base * 0.85);
    const g = stage('wizard', 5, 'golem'); g.m.hpMax = g.m.hp = 1e9; g.m.x = 0; g.m.z = 0; g.m.yaw = 0; const front = mean(() => strikeMonster(g.sim, g.p, g.m, hit({ fromZ: 5, element: 'arcane' }))), back = mean(() => strikeMonster(g.sim, g.p, g.m, hit({ fromZ: -5, element: 'arcane' }))); expect(back / front).toBeGreaterThan(2.6);
    const d = stage('cleric', 5, 'drowned'); d.m.hpMax = d.m.hp = 1e9; expect(mean(() => strikeMonster(d.sim, d.p, d.m, hit({ element: 'holy' }))) / mean(() => strikeMonster(d.sim, d.p, d.m, hit({ element: 'frost' })))).toBeGreaterThan(1.4);
  });
  it('armour helps but never makes anyone immune', () => { expect(armorReduction(0, 5)).toBe(0); expect(armorReduction(60, 5)).toBeGreaterThan(0.2); expect(armorReduction(1e6, 1)).toBe(0.6); });
});

describe('statuses', () => {
  it('burning hurts over time and ends', () => { const { sim, p, m } = stage(); const hp = m.hp; addStatus(sim, m, { id: 'burn', dur: 3 }, p.id, 5); const ev = run(sim, 4); expect(ev.some((e) => e.t === 'damage' && e.how === 'dot')).toBe(true); expect(m.hp).toBeLessThan(hp); expect(has(m, 'burn')).toBe(false); });
  it('fire on chill bursts into steam', () => { const { sim, p, m } = stage(); addStatus(sim, m, { id: 'chill', dur: 6 }, p.id); sim.drain(); strikeMonster(sim, p, m, hit({ element: 'fire', action: ACTIONS.get('em_l1')! })); expect(sim.drain().some((e) => e.t === 'reaction' && e.id === 'steam')).toBe(true); });
  it('repeated locks on one enemy get shorter, bosses shrug them off', () => {
    const { sim, p, m } = stage(); addStatus(sim, m, { id: 'stun', dur: 2 }, p.id); const first = getStatus(m, 'stun')!.until - sim.now; m.statuses = []; addStatus(sim, m, { id: 'stun', dur: 2 }, p.id); expect(getStatus(m, 'stun')!.until - sim.now).toBeLessThan(first * 0.7);
    const k = stage('wizard', 10, 'drownedKing'); expect(addStatus(k.sim, k.m, { id: 'frozen', dur: 3 }, 'p1')).toBe(false);
  });
});

describe('the king', () => {
  it('goes through three phases that no blow can skip', () => {
    const { sim, p, m } = stage('warrior', 10, 'drownedKing'); const phases: number[] = []; m.target = 'p1'; m.mind.threat.p1 = 1; p.mem.god = 1;
    for (let i = 0; i < 30 * 400 && m.mood !== 'dead'; i++) { sim.step(); if (i % 15 === 0 && m.mood !== 'phase' && i > 900) strikeMonster(sim, p, m, hit({ coef: 60 })); for (const e of sim.drain()) if (e.t === 'phase') phases.push(e.phase); }
    expect(phases).toEqual([2, 3]); expect(m.mood).toBe('dead');
  });
  it('has more life for a larger party', () => { const one = stage('warrior', 10, '').sim, four = stage('warrior', 10, '').sim; const env = new FlatEnv(); for (const id of ['p2', 'p3', 'p4']) new Bot(four, env, { id, classId: 'cleric', level: 10 }); for (const s of [one, four]) s.dispatch({ t: 'debug', id: 'p1', op: 'spawn', a: 'drownedKing', b: 9, c: 10 }); expect(four.monsters[0]!.hpMax / one.monsters[0]!.hpMax).toBeGreaterThan(2); expect(one.monsters[0]!.hpMax).toBe(monsterHp(monsterDef('drownedKing').hp, 10)); });
});

describe('loot', () => {
  it('rolls only what the class can wear, with rarer things at higher luck', () => {
    const r = new Rng(8); for (const c of CLASSES) for (let i = 0; i < 300; i++) { const it = rollGear(r, `u${i}`, c, 1 + (i % 12), 0.2), d = itemDef(it.def); expect(!d.classes || d.classes.includes(c), `${c} ${it.def}`).toBe(true); expect(it.affixes.every(([, v]) => Number.isFinite(v) && v > 0), it.def).toBe(true); }
    const share = (luck: number) => mean(() => (['epic', 'legendary'].includes(rollRarity(r, luck)) ? 1 : 0), 6000); expect(share(0.6)).toBeGreaterThan(share(0) * 3);
  });
  it('better gear means more power', () => { const { sim, p } = stage('warrior', 8, ''); const was = statsOf(p).power; giveItem(sim, p, '*weapon', 1, { level: 9, rarity: 'epic' }); sim.dispatch({ t: 'equip', id: 'p1', uid: p.prog.items[p.prog.items.length - 1]!.uid }); expect(statsOf(p).power).toBeGreaterThan(was * 1.05); });
});

describe('party of four', () => {
  it('fights, falls, helps each other up and shares the reward', () => {
    const env = new FlatEnv(), sim = new Sim(env, 6); sim.spawning = false; const bots = (['warrior', 'cleric', 'wizard', 'ranger'] as const).map((classId, i) => new Bot(sim, env, { id: `p${i + 1}`, classId, level: 7, skill: 0.85, x: i * 2 }));
    expect(sim.players.length).toBe(4); sim.dispatch({ t: 'join', id: 'p5', prog: null, profile: { ...bots[0]!.p, id: 'p5' } as never }); expect(sim.players.length).toBe(4);
    for (const foe of ['drownedKnight', 'bandit', 'wolf']) sim.dispatch({ t: 'debug', id: 'p1', op: 'spawn', a: foe, b: 10, c: 7, n: 2 }); const xp = bots.map((b) => b.p.prog.xp + b.p.prog.level * 1e4);
    const t = fight(sim, bots, 120, () => !sim.monsters.some(hostile)); expect(sim.monsters.some(hostile)).toBe(false); console.log(`four against six: ${t.toFixed(1)} s`); bots.forEach((b, i) => expect(b.p.prog.xp + b.p.prog.level * 1e4, b.id).toBeGreaterThan(xp[i]!));
    const down = bots[2]!.p; down.hp = 1; sim.dispatch({ t: 'debug', id: 'p3', op: 'spawn', a: 'wolf', b: 2, c: 12, n: 1 }); const w = sim.monsters.find(hostile)!; w.dmg = 50; down.mem = {}; bots[2]!.o.passive = true; for (const id of ['p1', 'p2', 'p4']) sim.s.players[id]!.mem.god = 1; for (let i = 0; i < 900 && down.life === 'alive'; i++) { sim.step(); sim.drain(); } expect(down.life).toBe('downed');
    sim.dispatch({ t: 'debug', id: 'p1', op: 'kill', a: 200 }); const p1 = bots[0]!.p; Object.assign(p1, { x: down.x + 1, z: down.z, y: down.y }); for (let i = 0; i < 30 * 4; i++) { if (i % 3 === 0) sim.dispatch({ t: 'revive', id: 'p1', target: 'p3' }); sim.step(); sim.drain(); } expect([p1.life, down.life, down.mem.reviving ?? 0]).toEqual(['alive', 'alive', 0]);
  });
});

describe('defeat', () => {
  it('fills the flasks and makes a great foe a little easier each time, down to four tenths', () => {
    const { sim, p } = stage('rogue', 3, 'grayfather'), m = sim.monsters.find((q) => q.def === 'grayfather')!, wound = () => { p.hp = p.hpMax = 1e5; p.mem.untouchable = 0; p.life = 'alive'; const was = p.hp; hurtPlayer(sim, p, 1000, m.id, 'physical', 'hit', 0); return was - p.hp; };
    const first = wound(), seen: number[] = [];
    for (let i = 0; i < 8; i++) { Object.assign(p, { x: m.x + 1, z: m.z, y: m.y, inside: m.inside }); m.target = p.id; p.prog.items = p.prog.items.filter((q) => q.def !== 'potion_health'); downPlayer(sim, p, m.id); p.lifeAt = sim.now - 60; sim.dispatch({ t: 'respawn', id: p.id }); expect(p.life).toBe('alive'); expect(p.prog.items.reduce((n, q) => n + (q.def === 'potion_health' ? q.count : 0), 0)).toBe(3); seen.push(Math.round((wound() / first) * 100) / 100); }
    expect(seen).toEqual([0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.4, 0.4]);
  });
});

describe('arriving together', () => {
  it('nobody stands inside a companion after a respawn at the same stone', () => {
    const env = new FlatEnv(), sim = new Sim(env, 3); sim.spawning = false; (['warrior', 'cleric', 'wizard', 'ranger'] as const).forEach((classId, i) => new Bot(sim, env, { id: `p${i + 1}`, classId, level: 1, x: 30 + i * 3 }));
    for (const p of sim.players) { p.life = 'dead'; p.hp = 0; p.lifeAt = sim.now - 60; } for (const p of sim.players) sim.dispatch({ t: 'respawn', id: p.id }); sim.step();
    const l = sim.players; for (const a of l) { expect(a.life).toBe('alive'); for (const b of l) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.9); }
  });
});

describe('saves', () => {
  const file = (): SaveFile => ({ v: SAVE_VERSION, id: 'a1', profile: { id: 'a1', name: 'Alaric', classId: 'ranger', appearance: { race: 'elf', body: 'f', skin: 1, face: 2, hair: 3, hairColor: 1, beard: 0, eyes: 2, dye: 1 } }, prog: newProgress('ranger'), pos: { x: 1, y: 2, z: 3, yaw: 1, inside: false }, hours: 22, weather: 'fog', props: { lamp_1: 'active' }, played: 61, updated: 5 });
  it('survive export and import unchanged', () => { const a = file(); expect(importText(exportText([a]))).toEqual([a]); });
  it('refuse foreign or newer files and mend old ones', () => { expect(() => importText('{"x":1}')).toThrow(); expect(migrate({ ...file(), v: SAVE_VERSION + 1 })).toBeNull(); expect(migrate({ id: 'x' })).toBeNull(); const old = file() as unknown as { prog: Record<string, unknown>; props?: unknown }; delete old.prog.flags; delete old.props; expect(migrate(old)!.prog.flags).toEqual({}); });
  it('a character comes back into the world as it left', () => {
    const { sim, p } = stage('ranger', 6, ''); giveItem(sim, p, '*ring', 1, { rarity: 'rare' }); const saved = importText(exportText([{ ...file(), prog: p.prog }]))[0]!;
    const next = new Sim(new FlatEnv(), 77); next.dispatch({ t: 'join', id: 'q', profile: { ...saved.profile, appearance: p.appearance }, prog: saved.prog }); expect(next.s.players.q!.prog).toEqual(p.prog); expect(statsOf(next.s.players.q!)).toEqual(statsOf(p));
  });
});
export type { MonsterState };
