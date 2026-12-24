import { beforeEach, describe, expect, it, vi } from 'vitest';
import { me } from '../src/game/client/link';
import { HostRoom } from '../src/net/host';
import { GuestRoom } from '../src/net/guest';
import { TEXT } from '../src/net/text';
import { TIME } from '../src/net/room';
import { ALPHABET } from '../src/net/code';
import { Hub, Page, run, until } from '../tools/net/harness';

vi.spyOn(console, 'info').mockImplementation(() => undefined);
let hub: Hub; beforeEach(() => { hub = new Hub(); });
const wrong = (code: string): string => (code[0] === 'C' ? 'D' : 'C') + code.slice(1);
async function room(names: string[], mode: 'coop' | 'arena' = 'coop', start = true): Promise<Page[]> {
  const all = names.map((n, i) => new Page(hub, n, (['warrior', 'wizard', 'rogue', 'cleric'] as const)[i % 4])), [host, ...rest] = all as [Page, ...Page[]];
  host.net.host(mode); await until(() => host.screen === 'lobby', all); for (const g of rest) { g.net.join(host.room.code!); await until(() => g.screen === 'lobby', all); g.net.setReady(true); }
  await until(() => host.party.length === names.length && host.party.every((p) => p.ready), all); if (start) { host.net.start(); await until(() => all.every((p) => p.screen === 'game'), all); await run(all, 0.3); } return all;
}
const kill = (host: Page, id: string): void => { const S = host.sim, m = S.s.monsters[id]!; S.dispatch({ t: 'debug', id: host.link.id, op: 'kill' }); void m; };

describe('lobby', () => {
  it('shows names, classes, readiness, teams and the host to everybody', async () => {
    const [h, a, b] = await room(['Anna', 'Béla', 'Béla'], 'arena', false) as [Page, Page, Page]; expect([...h.room.code!].every((c) => ALPHABET.includes(c))).toBe(true);
    const view = (p: Page) => p.party.map((q) => [q.name, q.classId, q.host, q.ready, q.team]); expect(view(h)).toEqual([['Anna', 'warrior', true, true, 1], ['Béla', 'wizard', false, true, 2], ['Béla 2', 'rogue', false, true, 1]]);
    b.net.setTeam(2); await until(() => a.party[2]?.team === 2, [h, a, b]); expect(view(a)).toEqual(view(h)); expect(a.party.map((q) => q.self)).toEqual([false, true, false]); a.net.setReady(false); await until(() => !h.party[1]!.ready, [h, a, b]);
    h.net.start(); expect(h.toasts).toContain(TEXT.notReady.hu); expect(h.live).toBeNull(); a.net.leave(); expect(a.screen).toBe('multiplayer'); await until(() => h.party.length === 2, [h, b]); expect(a.net.active).toBe(false);
  });
  it('explains a wrong code, a full room and another version', async () => {
    const all = await room(['A', 'B', 'C', 'D'], 'coop', false), h = all[0]!, x = new Page(hub, 'X'); x.net.join('ABC'); expect(x.room.error).toEqual(TEXT.noRoom); x.net.join(wrong(h.room.code!)); await until(() => x.room.status === 'error', all); expect(x.room.error).toEqual(TEXT.noRoom); expect(x.net.active).toBe(false);
    x.net.join(h.room.code!); await until(() => x.room.error === TEXT.full, [...all, x]); expect(x.screen).toBe('multiplayer'); all[3]!.net.leave(); await until(() => h.party.length === 3, all);
    const { Packer } = await import('../src/net/pack'); hub.tamper = (who, m) => { if (who !== 'X' || m.t !== 'data') return m; return { ...m, d: Uint8Array.from([0, ...new Packer().pack({ k: 'hello', v: 1, build: 'older123', profile: x.profile, level: 1 })]) }; }; x.net.join(h.room.code!); await until(() => x.room.error === TEXT.version, [...all, x]);
  });
  it('chooses another code when the first one is taken', async () => {
    const h = new Page(hub, 'A'); h.net.host('coop'); await until(() => h.screen === 'lobby'); const code = h.room.code!, spy = vi.spyOn(crypto, 'getRandomValues'); let n = 0;
    spy.mockImplementation((b) => { const u = b as Uint8Array; if (u.length === 12 && n++ === 0) u.fill(0).forEach((_, i) => { u[i] = i < 6 ? ALPHABET.indexOf(code[i]!) : 0; }); else for (let i = 0; i < u.length; i++) u[i] = Math.floor(Math.random() * 200); return b; });
    const b = new Page(hub, 'B'); b.net.host('coop'); await until(() => b.screen === 'lobby', [h]); spy.mockRestore(); expect(n).toBeGreaterThan(1); expect(b.room.code).not.toBe(code);
  });
  it('can be left while connecting', async () => { const x = new Page(hub, 'X'); x.net.join('CDFGHJ'); expect(x.room.status).toBe('joining'); x.net.leave(); expect(x.room.status).toBe('idle'); expect(x.net.active).toBe(false); await until(() => true); });
});

describe('a game together', () => {
  it('carries movement, commands, monsters, loot and progress', async () => {
    const all = await room(['Anna', 'Béla']), [h, g] = all as [Page, Page]; expect(h.me.name).toBe('Anna'); expect(Object.keys(g.link.state.players).length).toBe(2);
    const gx = g.x; for (let i = 0; i < 60; i++) { g.x += 0.15; h.z += 0.1; await run(all, 1 / 30); } await run(all, 0.4); expect(h.sim.s.players[g.link.id]!.x).toBeCloseTo(gx + 9, 1); expect(g.link.state.players[h.link.id]!.z).toBeCloseTo(h.z, 1);
    h.sim.dispatch({ t: 'debug', id: h.link.id, op: 'spawn', a: 'wolf', b: 6, c: 1, n: 2 }); await run(all, 0.5); expect(Object.keys(g.link.state.monsters).length).toBe(2); const xp = g.me.prog.xp; kill(h, Object.keys(h.sim.s.monsters)[0]!); await run(all, 1);
    expect(g.me.prog.xp).toBeGreaterThan(xp); expect(h.me.prog.xp).toBeGreaterThan(0); expect(g.events.some((e) => e.t === 'death')).toBe(true); 
    // Two people speak at the same moment: the order in which the host hears it counts, and is the same on every screen.
    g.net.chat(' szia\u202e '); h.net.chat('hello'); await run(all, 0.2); expect(h.chats).toEqual(['Anna: hello', 'Béla: szia']); expect(g.chats).toEqual(h.chats); g.net.chat('megy?'); await run(all, 0.2); h.net.chat('megy'); await run(all, 0.2); expect(h.chats.slice(2)).toEqual(['Béla: megy?', 'Anna: megy']); expect(g.chats).toEqual(h.chats);
    const m = g.net.meta(h.link.id); expect(m.host).toBe(true); expect(h.net.meta(g.link.id).ready).toBe(true); const lvl = g.me.prog.xp; g.net.closed(); await run([h], 0.3); expect(Object.keys(h.sim.s.players).length).toBe(1); expect(lvl).toBeGreaterThan(0);
  });
  it('lets somebody join late, next to the host', async () => {
    const all = await room(['Anna', 'Béla']), [h, g] = all as [Page, Page]; for (let i = 0; i < 90; i++) { h.x += 0.2; await run(all, 1 / 30); } const late = new Page(hub, 'Cili', 'ranger'); late.net.join(h.room.code!); await until(() => late.screen === 'game', [...all, late]); await run([...all, late], 0.4);
    expect(Math.hypot(late.x - h.x, late.z - h.z)).toBeLessThan(6); expect(Object.keys(g.link.state.players).length).toBe(3); expect(late.link.state.players[g.link.id]!.name).toBe('Béla'); expect(h.sim.s.players[late.link.id]!.mem.away).toBeFalsy();
  });
  it('a guest carries on where it was after a short break, also when the host moved it', async () => {
    const all = await room(['Anna', 'Béla']), [h, g] = all as [Page, Page], id = g.link.id, link = g.link; h.sim.dispatch({ t: 'debug', id: h.link.id, op: 'spawn', a: 'wolf', b: 25, c: 1, n: 1 }); await run(all, 0.3);
    hub.deaf.add('Béla'); await run(all, TIME.silence + 2); expect(h.sim.s.players[id]!.mem.away).toBe(1); expect(g.toasts).toContain(TEXT.lost.hu); g.x += 5; h.sim.dispatch({ t: 'debug', id: h.link.id, op: 'clear' }); hub.deaf.delete('Béla');
    await until(() => g.toasts.includes(TEXT.back.hu), all); await run(all, 1); expect(g.link).toBe(link); expect(g.link.id).toBe(id); expect(h.sim.s.players[id]!.mem.away).toBeFalsy(); expect(h.sim.s.players[id]!.x).toBeCloseTo(g.x, 1); expect(Object.keys(g.link.state.monsters)).toEqual(Object.keys(h.sim.s.monsters));
    (g.net.room as GuestRoom).cut(); h.sim.dispatch({ t: 'debug', id, op: 'teleport', a: 100, b: 50 }); await until(() => g.toasts.filter((t) => t === TEXT.back.hu).length === 2, all); await run(all, 0.6); expect(g.x).toBeCloseTo(100, 0); expect(h.sim.s.players[id]!.x).toBeCloseTo(100, 0);
  });
  it('gives up a lost guest after a while, and a lost host too; progress stays', async () => {
    const all = await room(['Anna', 'Béla']), [h, g] = all as [Page, Page]; kill(h, ''); hub.deaf.add('Béla'); await run(all, TIME.silence + TIME.hold + 3); expect(Object.keys(h.sim.s.players).length).toBe(1);
    await until(() => g.live === null, all, 9000); expect(g.room.error).toEqual(TEXT.hostGone); expect(g.saved).toBe(1); expect(g.net.active).toBe(false); expect(h.live).not.toBeNull();
  }, 20_000);
  it('a staged scene shields a guest, but not for ever', async () => {
    const all = await room(['Anna', 'Béla']), [h, g] = all as [Page, Page], mem = () => h.sim.s.players[g.link.id]!.mem.away; g.link.send({ t: 'away', id: h.link.id, on: true }); await run(all, 0.2); expect(mem()).toBe(1); expect(h.me.mem.away).toBeFalsy(); g.link.send({ t: 'away', id: '', on: false }); await run(all, 0.2); expect(mem()).toBeFalsy();
    g.link.send({ t: 'away', id: '', on: true }); await run(all, 0.2); expect(mem()).toBeFalsy(); await run(all, TIME.sceneGap); g.link.send({ t: 'away', id: '', on: true }); await run(all, 0.2); expect(mem()).toBe(1); await run(all, TIME.scene); expect(mem()).toBeFalsy();
  }, 20_000);
  it('a host that leaves says so', async () => { const all = await room(['Anna', 'Béla']), [h, g] = all as [Page, Page]; h.net.closed(); await until(() => g.live === null && g.screen === 'multiplayer', [g]); expect(g.room.error).toEqual(TEXT.closed); expect(g.room.status).toBe('error'); });
  it('a page that slept does not throw anybody out', async () => { const all = await room(['Anna', 'Béla']), [h, g] = all as [Page, Page]; const { clock } = await import('../tools/net/harness'); clock.t += 40; await run(all, 2); expect(Object.keys(h.sim.s.players).length).toBe(2); expect(g.toasts).not.toContain(TEXT.lost.hu); });
});

describe('a hostile guest', () => {
  it('cannot act for others, cannot teleport, cannot crash the host', async () => {
    const all = await room(['Anna', 'Mallory']), [h, g] = all as [Page, Page], hid = h.link.id, gid = g.link.id, chan = (g.net.room as unknown as { chan: { send(m: unknown): void; fast(d: Uint8Array): void } }).chan;
    for (const c of [{ t: 'leave', id: hid }, { t: 'debug', id: hid, op: 'kill' }, { t: 'away', id: hid, on: true }, { t: 'arena', op: 'start' }, { t: 'fall', id: hid, speed: 90 }, null, 5, { t: 'talk', npc: 'constructor' }]) chan.send({ k: 'c', c }); for (const m of [{ k: 'room', players: [] }, { k: 'team', n: 'x' }, { k: 'chat', x: {} }, { k: 'pong', t: -1e9 }, { k: 'pong', t: 'x' }, { k: 'zzz' }, { k: 'ready', r: 5 }]) chan.send(m);
    chan.fast(new Uint8Array(500)); await run(all, 0.3); expect(h.sim.s.players[hid]!.hp).toBe(h.sim.s.players[hid]!.hpMax); expect(h.sim.s.players[gid]!.hp).toBeLessThan(h.sim.s.players[gid]!.hpMax); expect(h.sim.s.players[hid]!.mem.away).toBeFalsy(); expect(h.chats).toEqual([]);
    const x0 = h.sim.s.players[gid]!.x; g.x += 300; await run(all, 3); expect(Math.abs(h.sim.s.players[gid]!.x - x0)).toBeLessThan(30); expect(Math.abs(g.x - x0)).toBeLessThan(30);
    const bytes = hub.make('Mallory')(`eldermere-v1-${h.room.code}`); hub.tamper = (who, m) => (who === 'Mallory' && m.t === 'data' ? { ...m, d: Uint8Array.from({ length: 40 }, () => Math.floor(Math.random() * 256)) } : m); void bytes; await until(() => Object.keys(h.sim.s.players).length === 1, all, 6000); hub.tamper = null; await run([h], 0.5); expect(h.live).not.toBeNull();
  });
  it('flooding only costs the flooder its place', async () => { const all = await room(['Anna', 'Mallory']), [h, g] = all as [Page, Page], chan = (g.net.room as unknown as { chan: { send(m: unknown): void } }).chan; for (let i = 0; i < 60 && Object.keys(h.sim.s.players).length > 1; i++) { for (let k = 0; k < 120; k++) chan.send({ k: 'c', c: { t: 'interact', target: 'x', pad: 'y'.repeat(40) } }); await run(all, 1 / 30); } await run(all, 0.3); expect(Object.keys(h.sim.s.players).length).toBe(1); expect((h.net.room as HostRoom).mode).toBe('coop'); });
});

describe('arena', () => {
  const fight = async (all: Page[], loser: Page): Promise<void> => { const h = all[0]!, S = h.sim, end = S.s.arena.round; for (let i = 0; i < 700 && S.s.arena.phase !== 'fight'; i++) await run(all, 1 / 30); S.s.players[loser.link.id]!.hp = 0; S.s.players[loser.link.id]!.life = 'dead'; for (let i = 0; i < 60 && S.s.arena.phase === 'fight'; i++) await run(all, 1 / 30); void end; };
  it('runs from the lobby through all rounds and back, and once more', async () => {
    const all = await room(['Anna', 'Béla'], 'arena'), [h, g] = all as [Page, Page], before = h.sim.s.hours; for (let match = 0; match < 2; match++) {
      await until(() => h.live && h.sim.s.arena.active && g.live && g.link.state.arena.active, all); expect(h.sim.s.players[h.link.id]!.team).toBe(1); expect(h.sim.s.players[g.link.id]!.team).toBe(2); await run(all, 0.3); expect(Math.hypot(h.x - 360, h.z - 350)).toBeLessThan(60); expect(Math.hypot(g.x - 360, g.z - 350)).toBeLessThan(60); expect(g.link.state.hours).toBeCloseTo(16.6, 1);
      for (let r = 0; r < 3; r++) await fight(all, g); expect(h.sim.s.arena.scores).toEqual([3, 0]); expect(g.link.state.arena.scores).toEqual([3, 0]); if (!match) { h.screen = 'lobby'; } // The host already looks at the lobby: the rest must go on for the guest.
      await until(() => all.every((p) => p.live === null && p.screen === 'lobby'), all, 9000); await run(all, 0.3); expect(g.party.length).toBe(2); expect(h.party.map((p) => p.ready)).toEqual([true, false]); expect(all.every((p) => p.net.active)).toBe(true); if (match) break; g.net.setReady(true); await until(() => h.party[1]!.ready, all); h.net.start(); await until(() => all.every((p) => p.screen === 'game'), all);
    } void before;
  }, 40_000);
  it('a newcomer waits in the lobby, and a match without opponents ends', async () => {
    const all = await room(['Anna', 'Béla'], 'arena'), [h, g] = all as [Page, Page]; await until(() => h.sim.s.arena.active, all); const x = new Page(hub, 'Xénia'); x.net.join(h.room.code!); await until(() => x.screen === 'lobby', [...all, x]); expect(x.toasts).toContain(TEXT.running.hu); expect(me(h.link)).toBeTruthy(); expect(Object.keys(h.sim.s.players).length).toBe(2);
    g.net.closed(); await until(() => h.live === null && h.screen === 'lobby', [h, x], 6000); await run([h, x], 0.3); expect(h.party.length).toBe(2); expect(h.party[1]!.name).toBe('Xénia'); expect(h.toasts).toContain(TEXT.matchOff.hu);
  }, 20_000);
});
