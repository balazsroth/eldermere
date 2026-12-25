import { describe, expect, it, vi } from 'vitest';
import { RemoteLink } from '../src/game/client/link';
import { Replicator, type Patch } from '../src/game/sim/replication';
import { Sim } from '../src/game/sim/sim';
import type { SimEvent, SimState } from '../src/game/sim/types';
import { Bot } from '../tools/game/bot';
import { FlatEnv } from '../tools/game/flat';

// Generous: the machine may be busy with other things.
vi.setConfig({ testTimeout: 120_000 });

const near = (a: unknown, b: unknown, path: string): void => {
  if (typeof a === 'number' && typeof b === 'number') { if (Math.abs(a - b) > 0.06) throw new Error(`${path}: ${a} != ${b}`); return; }
  if (a && b && typeof a === 'object' && typeof b === 'object') { for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) near((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${path}.${k}`); return; }
  if (a !== b && !(a === undefined && b === undefined)) throw new Error(`${path}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`);
};
const pub = (s: SimState, id: string) => ({
  hours: s.hours, weather: s.weather, props: s.props, arena: s.arena, zones: s.zones, attacks: s.attacks,
  monsters: Object.fromEntries(Object.values(s.monsters).map((m) => { const { mind: _a, dmg: _b, ...r } = m; return [m.id, r]; })),
  drops: Object.fromEntries(Object.values(s.drops).filter((d) => d.owner === id).map((d) => [d.id, d])),
  me: s.players[id], others: Object.values(s.players).filter((p) => p.id !== id).map((p) => ({ x: p.x, z: p.z, hp: p.hp, st: p.statuses, main: p.main, life: p.life, name: p.name })),
});

describe('replication', () => {
  it('keeps a guest identical to the host through a whole fight, with small patches', () => {
    const env = new FlatEnv(), sim = new Sim(env, 5); sim.spawning = false;
    const host = new Bot(sim, env, { id: 'p1', classId: 'warrior', level: 4 }), guest = new Bot(sim, env, { id: 'p2', classId: 'warlock', level: 4, x: 3 });
    const wire: string[] = [], link = new RemoteLink('p2', () => undefined), rep = new Replicator('p2'); let bytes = 0, seen = 0, first = 0;
    for (let i = 0; i < 30 * 40; i++) {
      if (i % 240 === 30) sim.dispatch({ t: 'debug', id: 'p1', op: 'spawn', a: i % 480 === 30 ? 'wolf' : 'drowned', b: 8, c: 3, n: 3 });
      host.act(); guest.act(); sim.step(); const ev = sim.drain(); host.hear(ev); guest.hear(ev);
      wire.push(JSON.stringify([rep.diff(sim.s), ev.filter((e) => !e.to || e.to === 'p2')]));
      const msg = wire.shift()!; if (i) bytes += msg.length; else first = msg.length; const [patch, events] = JSON.parse(msg) as [Patch, SimEvent[]];
      // The guest owns its own movement: it is written locally, never sent back.
      link.send({ t: 'move', id: 'p2', ...guest.body, y: sim.s.players.p2!.y, pitch: 0, vy: 0, mv: sim.s.players.p2!.mv });
      link.receive(patch, events); link.update(1 / 30); seen += link.poll().length;
      const g = link.state.players.p2!, h = sim.s.players.p2!; Object.assign(g, { x: h.x, y: h.y, z: h.z, yaw: h.yaw, pitch: h.pitch, vx: h.vx, vy: h.vy, vz: h.vz, mv: h.mv });
      near(pub(sim.s, 'p2'), pub(link.state, 'p2'), `t${i}`);
      expect(Object.values(link.state.monsters).every((m) => m.mind === undefined)).toBe(true); expect(link.state.players.p1!.prog.items.length).toBe(0);
    }
    expect(seen).toBeGreaterThan(100); expect(Math.abs(link.now - sim.now)).toBeLessThan(0.05);
    const rate = bytes / 40 / 1024; console.log(`first ${first} B, then ${rate.toFixed(1)} KB/s as JSON`); expect(rate).toBeLessThan(60);
  });
});
