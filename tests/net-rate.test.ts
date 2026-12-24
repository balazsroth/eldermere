import { describe, expect, it } from 'vitest';
import { CLASSES } from '../src/core/contracts';
import { Rng } from '../src/game/sim/math';
import { Sim } from '../src/game/sim/sim';
import type { SimEvent, SimState } from '../src/game/sim/types';
import { Feed } from '../src/net/feed';
import { GuestLink, type TickMsg } from '../src/net/link';
import { Packer, Unpacker } from '../src/net/pack';
import { Bot } from '../tools/game/bot';
import { FlatEnv } from '../tools/game/flat';

/** What everybody must agree on, positions left out. */
const rules = (s: SimState, id: string): unknown => JSON.parse(JSON.stringify({ hours: s.hours, props: s.props, arena: s.arena, zones: Object.keys(s.zones).sort(), attacks: Object.keys(s.attacks).sort(), prog: s.players[id]!.prog, cds: s.players[id]!.cds, monsters: Object.values(s.monsters).map((m) => [m.id, m.def, m.mood, m.target, m.statuses.length]).sort(), players: Object.values(s.players).map((p) => [p.id, p.life, p.team, p.statuses.length]).sort() }, (_k, v: unknown) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v)));
describe('traffic', () => {
  it('four players against a dozen monsters stay far below 40 KB/s, over a road that loses and shuffles packets', () => {
    const env = new FlatEnv(), sim = new Sim(env, 5), r = new Rng(8); sim.spawning = false; const bots = CLASSES.slice(0, 4).map((c, i) => new Bot(sim, env, { id: `p${i + 1}`, classId: c, level: 6, x: i * 2, potions: 20 }));
    const feed = new Feed('p2'), pack = new Packer(), un = new Unpacker(); let clock = 0; const link = new GuestLink('p2', () => undefined, () => clock); let reliable = 0, fast = 0, first = 0, packets = 0, worst = 0, seen = 0, off = 0; const air: { at: number; d: Uint8Array }[] = [], wire: { at: number; d: Uint8Array }[] = [], seconds = 60; let busiest = 0, window = 0;
    for (let i = 0; i < 30 * seconds; i++) {
      const split = i < 1200 || i > 1400; if (!split) off++; // For a while the fast road is closed.
      if (i % 240 === 30) sim.dispatch({ t: 'debug', id: 'p1', op: 'spawn', a: ['wolf', 'drowned', 'bandit', 'spider'][(i / 240 | 0) % 4], b: 9, c: 6, n: Math.max(0, 12 - Object.values(sim.s.monsters).filter((m) => m.mood !== 'dead').length) }); if (i % 120 === 0) for (const b of bots) sim.dispatch({ t: 'debug', id: b.id, op: 'heal' });
      for (const b of bots) b.act(); sim.step(); const ev: SimEvent[] = sim.drain(); for (const b of bots) b.hear(ev); feed.hear(ev); clock = i / 30;
      const m = feed.build(sim.s, split); if (m) { const d = pack.pack(m); if (i) { reliable += d.length; packets++; window += d.length; } else first = d.length; wire.push({ at: clock + 0.02, d }); }
      if (split) { const d = feed.bodies(sim.s); fast += d.length; window += d.length; packets++; if (!r.chance(0.1)) air.push({ at: clock + r.range(0.005, 0.07), d }); } if (i % 30 === 29) { busiest = Math.max(busiest, window); window = 0; }
      while (wire.length && wire[0]!.at <= clock) link.receive(un.unpack(wire.shift()!.d) as unknown as TickMsg); for (const q of air.filter((a) => a.at <= clock)) link.bodies(q.d); for (let k = air.length - 1; k >= 0; k--) if (air[k]!.at <= clock) air.splice(k, 1);
      link.update(); seen += link.poll().length; if (i < 90) continue;
      for (const e of [...sim.monsters, ...sim.players]) { if (e.id === 'p2') continue; const g = link.state.monsters[e.id] ?? link.state.players[e.id]; if (!g) continue; const d = Math.hypot(g.x - e.x, g.z - e.z); worst = Math.max(worst, d); }
    }
    // Quiet at the end: everything still under way arrives, and then nothing may differ.
    for (const w of wire) link.receive(un.unpack(w.d) as unknown as TickMsg);
    for (let i = 0; i < 40; i++) { clock += 1 / 30; const m = feed.build(sim.s, true); if (m) link.receive(un.unpack(pack.pack(m)) as unknown as TickMsg); link.bodies(feed.bodies(sim.s)); }
    expect(rules(link.state, 'p2')).toEqual(rules(sim.s, 'p2')); const kb = (n: number): string => (n / seconds / 1024).toFixed(1); console.log(`first message ${first} B; reliable ${kb(reliable)} KB/s, bodies ${kb(fast)} KB/s, ${(packets / seconds).toFixed(0)} packets/s (about ${kb(packets * 75)} KB/s of headers); busiest second ${(busiest / 1024).toFixed(1)} KB; worst position error ${worst.toFixed(2)} m; ${seen} events`);
    expect((reliable + fast) / seconds / 1024).toBeLessThan(25); expect(busiest / 1024).toBeLessThan(40); expect(seen).toBeGreaterThan(500); expect(worst).toBeLessThan(20);
    for (const e of [...sim.monsters, ...sim.players]) { if (e.id === 'p2') continue; const g = link.state.monsters[e.id] ?? link.state.players[e.id]; expect(g).toBeTruthy(); expect(Math.hypot(g!.x - e.x, g!.y - e.y, g!.z - e.z)).toBeLessThan(0.05); }
  }, 60_000);
});
