import { describe, expect, it } from 'vitest';
import { CLASSES } from '../src/core/contracts';
import { ACTIONS } from '../src/data/classes';
import { ITEMS } from '../src/data/items';
import { INTERACT, SHOPS } from '../src/data/realm';
import { NPCS, QUESTS } from '../src/data/story';
import { newProgress } from '../src/game/sim/progress';
import { Rng } from '../src/game/sim/math';
import { Sim } from '../src/game/sim/sim';
import type { SimCommand } from '../src/game/sim/types';
import { cleanCommand, cleanProfile, cleanProgress, cleanText, LEAP, Pace, TOP_SPEED } from '../src/net/guard';
import { FlatEnv } from '../tools/game/flat';

const LOOK = { race: 'elf', body: 'f', skin: 1, face: 2, hair: 3, hairColor: 1, beard: 0, eyes: 1, dye: 2 };
const aim = { x: 1, y: 2, z: 3, dx: 0, dy: 0, dz: 1 };
describe('commands of a guest', () => {
  it('always act for the guest itself and never carry extra fields', () => {
    expect(cleanCommand({ t: 'equip', id: 'p1', uid: 'i5', evil: 1 }, 'p2')).toEqual({ t: 'equip', id: 'p2', uid: 'i5' });
    expect(cleanCommand({ t: 'cast', seq: 3, action: 'em_l1', charge: 0.5, aim: { ...aim, more: 1 }, point: aim, target: null }, 'p2')).toEqual({ t: 'cast', id: 'p2', seq: 3, action: 'em_l1', charge: 0.5, aim, point: { x: 1, y: 2, z: 3 }, target: null });
  });
  it('refuse everything that belongs to the host, and all nonsense', () => {
    for (const t of ['join', 'leave', 'arena', 'team', 'debug', 'away', 'move', '__proto__', 'constructor', '', 7, null]) expect(cleanCommand({ t, id: 'p2', op: 'god', on: true, x: 0 }, 'p2')).toBeNull();
    for (const bad of [null, 5, 'x', [], {}, { t: 'equip' }, { t: 'equip', uid: '__proto__' }, { t: 'equip', uid: 'a'.repeat(99) }, { t: 'talk', npc: 'toString' }, { t: 'fall', speed: NaN }, { t: 'fall', speed: -1 }, { t: 'resolve', attack: 'a1', n: 0, result: 'win' }, { t: 'travel', place: 'moon' }, { t: 'staff', staff: 'gold' },
      { t: 'cast', seq: 1, action: 'x', charge: Infinity, aim, point: aim, target: null }, { t: 'cast', seq: 1, action: 'x', charge: 0, aim: { ...aim, x: 1e9 }, point: aim, target: null }, { t: 'cast', seq: 1.5, action: 'x', charge: 0, aim, point: aim, target: null }, { t: 'hit', seq: 1, hit: 0, n: 0, targets: 'all', x: 0, y: 0, z: 0 }]) expect(cleanCommand(bad, 'p2')).toBeNull();
    const h = cleanCommand({ t: 'hit', seq: 1, hit: 0, n: 0, x: 0, y: 0, z: 0, targets: [{ id: 'm1', part: 'head', scale: 1 }, { id: 'm1', part: 'head', scale: 1 }, { id: 'm2', part: 'eye', scale: 1 }, { id: 'm3', part: 'body', scale: 99 }, null] }, 'p2') as Extract<SimCommand, { t: 'hit' }>; expect(h.targets).toEqual([{ id: 'm1', part: 'head', scale: 1 }]);
  });
});
describe('characters of guests', () => {
  it('honest ones pass unchanged', () => { for (const c of CLASSES) { const g = newProgress(c); g.flags['i:chest_01'] = true; g.places = ['mereford']; g.quests = {}; g.uid = 5000; expect(cleanProgress(JSON.parse(JSON.stringify(g)), c)).toEqual(g); } });
  it('impossible ones are pulled back', () => {
    const g = cleanProgress({ level: 9999, xp: -5, gold: NaN, points: 1e9, items: [{ uid: 'i1', def: 'nothing' }, { uid: 'i900', def: [...ITEMS.keys()][0], level: 99, rarity: 'common', up: 77, count: 1e9, affixes: [['crit', 1e6], ['__proto__', 1]] }], equipped: { weapon: 'i77', __proto__: 'x', head: 'i900' }, talents: { fake: 9 }, quests: JSON.parse('{"__proto__":{"state":"done"},"nope":{}}'), flags: { 'a b<script>': true, good: true, no: 1 }, places: ['castle', 'castle', 'x'], staff: 'none', uid: 3, tracked: 'nope' }, 'wizard');
    expect(g.level).toBe(12); expect(g.xp).toBe(0); expect(g.gold).toBe(0); expect(g.items.length).toBe(1); expect(g.items[0]!.level).toBe(1); expect(g.items[0]!.up).toBe(0); expect(g.equipped).toEqual({ head: 'i900' }); expect(g.talents).toEqual({}); expect(g.quests).toEqual({}); expect(g.flags).toEqual({ good: true }); expect(g.places).toEqual(['castle']); expect(g.staff).toBe('ember'); expect(g.uid).toBe(901); expect(g.tracked).toBeNull(); expect(g.items[0]!.affixes.every((a) => a[1] < 1)).toBe(true);
    for (const junk of [null, 3, 'x', [], { items: 'x', quests: [], flags: 4 }]) expect(cleanProgress(junk, 'rogue').items.length).toBeGreaterThan(0);
  });
  it('names are plain, short and never empty', () => {
    const n = (name: unknown) => cleanProfile({ name, classId: 'rogue', appearance: LOOK }, 'p9')!.name; expect(n('  Zoltán\u202e\u0000 <b>  ')).toBe('Zoltán <b>'); expect(n('x'.repeat(500)).length).toBe(20); expect(n('\u200b\u200b')).toBe('Vándor'); expect(n({})).toBe('Vándor'); expect(cleanText('Ő\u0301\u0301\u0301\u0301\u0301', 20).length).toBeLessThan(5);
    expect(cleanProfile({ name: 'a', classId: 'god', appearance: LOOK }, 'p')).toBeNull(); expect(cleanProfile({ name: 'a', classId: 'rogue', appearance: { ...LOOK, race: 'cat' } }, 'p')).toBeNull(); expect(cleanProfile({ name: 'a', classId: 'rogue', appearance: { ...LOOK, skin: 1e9, extra: 1 } }, 'p')!.appearance).toEqual({ ...LOOK, skin: 0 });
  });
});
describe('movement', () => {
  const pose = (x: number, y = 0) => ({ x, y, z: 0, yaw: 0, pitch: 0, vx: 0, vy: 0, vz: 0, mv: 1 });
  it('lets honest movement pass, sprints, blinks and falls included', () => { const p = new Pace(); let x = 0, ok = 0; for (let i = 0; i < 900; i++) { x += 9.5 / 30; if (i % 150 === 75) x += 18; if (i % 300 === 0) p.reset({ x, y: 30, z: 0 }); if (p.accept(pose(x, i % 300 < 30 ? 30 - i % 300 : 0), i / 30)) ok++; if (x > 480) { x = 0; p.reset({ x: 0, y: 0, z: 0 }); } } expect(ok).toBe(900); });
  it('stops somebody who is far too fast', () => { const p = new Pace(); p.accept(pose(0), 0); let far = 0; for (let i = 1; i < 300; i++) { const x = Math.min(500, i * 3); if (p.accept(pose(x), i / 30)) far = x; } expect(far).toBeLessThan(LEAP + 10 * TOP_SPEED); expect(p.refused).toBeGreaterThan(20); expect(p.accept(pose(900), 20)).toBe(false); });
});
describe('fuzz against the simulation', () => {
  it('no command of a guest breaks the host', () => {
    const r = new Rng(Number(process.env.SEED ?? 77)), env = new FlatEnv(), sim = new Sim(env, 5), words = [...ACTIONS.keys(), ...ITEMS.keys(), ...INTERACT.keys(), ...Object.keys(SHOPS), ...NPCS.keys(), ...QUESTS.keys(), 'm1', 'm2', 'm5', 'p1', 'p2', 'p3', 'a1', 'i1', 'i2', 'i3', 'leave', 'x', 'potion_health', 'undefined', 'hasOwn'];
    CLASSES.slice(process.env.LATE ? 2 : 0).slice(0, 4).forEach((c, i) => sim.dispatch({ t: 'join', id: `p${i + 1}`, prog: null, profile: { id: 'x', name: c, classId: c, appearance: LOOK as never } }));
    const kinds = ['cast', 'cancel', 'hit', 'resolve', 'guard', 'interact', 'revive', 'talk', 'choose', 'closeTalk', 'closeShop', 'respec', 'respawn', 'equip', 'use', 'dropItem', 'buy', 'sell', 'quick', 'talent', 'staff', 'track', 'travel', 'discover', 'fall'];
    const num = () => (r.chance(0.1) ? r.pick([NaN, Infinity, -1, 1e12, 0.5]) : r.int(0, 12)), at = () => ({ x: r.range(-600, 600), y: r.range(-320, 100), z: r.range(-600, 600), dx: r.range(-1, 1), dy: r.range(-1, 1), dz: r.range(-1, 1) });
    const live = (): string => r.pick([...words, ...Object.keys(sim.s.monsters), ...Object.keys(sim.s.attacks), ...Object.values(sim.s.players).flatMap((p) => p.prog.items.map((i) => i.uid))]); let used = 0, steps = 0; const cost: Record<string, number> = {}; const seen: string[] = [];
    for (let i = 0; i < 60_000; i++) {
      const me = `p${r.int(1, 4)}`, act = r.pick([...ACTIONS.keys()]);
      const raw = { t: r.pick(kinds), seq: r.int(0, 40), action: r.chance(0.9) ? act : live(), charge: r.next(), aim: at(), point: at(), target: r.chance(0.3) ? null : live(), hit: r.int(0, 4), n: num(), targets: Array.from({ length: r.int(0, 5) }, () => ({ id: live(), part: r.pick(['body', 'head', 'back', 'x']), scale: r.range(0, 3) })), attack: live(), result: r.pick(['hit', 'block', 'parry', 'dodge', 'perfect', 'guardbreak']), on: r.chance(0.5), npc: live(), choice: live(), uid: live(), item: live(), talent: live(), staff: r.pick(['ember', 'frost', 'storm', 'elder']), quest: live(), place: r.pick(['mereford', 'castle', 'crypt', 'arena']), speed: r.range(0, 60), ...at() };
      const c = cleanCommand(raw, me); if (c) { used++; const t0 = performance.now(); try { sim.dispatch(c); cost[c.t] = (cost[c.t] ?? 0) + performance.now() - t0; } catch (e) { const k = `${c.t}: ${(e as Error).message}`; if (!seen.includes(k)) { seen.push(k); console.error(k, JSON.stringify(c)); } } }
      if (i % 700 === 0) sim.dispatch({ t: 'debug', id: me, op: 'spawn', a: r.pick(['wolf', 'drowned', 'bandit', 'spider']), b: 5, c: 3, n: 3 }); if (i % 3000 === 2900) sim.dispatch({ t: 'debug', id: me, op: 'clear' }); if (i % 900 === 0) sim.dispatch({ t: 'debug', id: me, op: 'heal' }); if (i % 1500 === 0) sim.dispatch({ t: 'debug', id: me, op: 'gold', a: 5000 });
      if (i % 5 === 0) { const t0 = performance.now(); sim.step(); sim.drain(); steps += performance.now() - t0; }
    }
    console.log('ms', Math.round(steps), Object.entries(cost).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => `${k} ${Math.round(v)}`).join(', '));
    expect(seen).toEqual([]); expect(used).toBeGreaterThan(30_000);
    const holes: string[] = []; JSON.stringify(sim.s, function (k, v: unknown) { if (typeof v === 'number' && !Number.isFinite(v)) holes.push(k); return v; }); expect(holes).toEqual([]);
  }, 110_000);
});
