/** The host's side: who is in the room, what they may do, and what they get to see. */
import type { CharacterProfile } from '../core/contracts';
import type { UiPlayer } from '../core/ui-contracts';
import type { LocalHost } from '../game/client/link';
import { DT, MV, type Progress, type SimEvent, type SimState } from '../game/sim/types';
import { Channel, type Msg } from './channel';
import { BUILD, PROTOCOL, randomText } from './code';
import { Feed } from './feed';
import { Bucket, EvenClock, MoveBuffer, Trace } from './flow';
import { CHAT, cleanCommand, cleanProfile, cleanProgress, cleanText, NAME, Pace } from './guard';
import { readMove } from './motion';
import { driveHidden, MAX_ROOM, seatOf, showSeats, TIME, type Frame, type Mode, type Room, type Seat, type Team } from './room';
import { away, joined, left, returned, TEXT, type Why } from './text';
import type { Wire } from './transport';

const LIMITS = { size: 400_000, nodes: 30_000 }, BACKLOG = 64_000;
/** `coming` = in the simulation, still loading the picture. */
type Place = 'lobby' | 'coming' | 'world';
interface Guest {
  seat: Seat; token: string; chan: Channel | null; place: Place; /** When the connection broke; 0 while it stands. */ lost: number; since: number;
  entry: { profile: CharacterProfile; prog: Progress } | null; feed: Feed | null; moves: MoveBuffer; pace: Pace; warp: number;
  cmds: Bucket; chat: Bucket; volume: Bucket; bytes: number; bad: number; pingAt: number; stuck: number; late: number; fastOk: boolean; /** Until when a staged scene protects the guest (0: none), and when the next may begin. */ shield: number; nextScene: number;
}

export class HostRoom implements Room {
  private guests: Guest[] = []; private fresh = new Set<{ chan: Channel; at: number }>(); private me: Seat; private phase: 'lobby' | 'opening' | 'game' = 'lobby'; private link: LocalHost | null = null; private dirty = true; private roomAt = 0; private gone = false; private last = 0;
  private trail: { x: number; y: number; z: number; yaw: number; inside: boolean }[] = []; private boss: string | null = null; private startedAt = 0; private fought = false; private sky: Pick<SimState, 'hours' | 'clock' | 'weather'> | null = null; private warned = false; private trace = new Trace(); private even = new EvenClock();
  constructor(private f: Frame, readonly mode: Mode, readonly id: string, self: { profile: CharacterProfile; prog: Progress }) {
    this.me = seatOf(id, self.profile, self.prog.level, true); if (mode === 'arena') this.me.team = 1; this.last = f.clock();
  }
  /** For the test tools: bytes sent and received so far, per guest. */
  get traffic(): Record<string, { sent: number; received: number; packets: number; backlog: number; ping: number; fast: boolean }> { return Object.fromEntries(this.guests.map((g) => [g.seat.id, { sent: g.chan?.sent ?? 0, received: g.chan?.received ?? 0, packets: g.chan?.packets ?? 0, backlog: g.chan?.backlog ?? 0, ping: g.seat.ping, fast: g.fastOk }])); }

  // ---------------------------------------------------------------- arrivals
  /** Somebody has found the way to the door. */
  knock(w: Wire): void {
    if (this.gone || this.fresh.size > 8) { w.close(); return; } let guest: Guest | null = null;
    const chan: Channel = new Channel(w, this.f.clock, LIMITS, {
      msg: (m) => { if (guest) this.hear(guest, m); else if (m.k === 'hello') { this.fresh.delete(entry); guest = this.greet(chan, m); } },
      fast: (d) => { if (guest) this.moved(guest, d); }, close: () => { this.fresh.delete(entry); if (guest?.chan === chan) this.dropped(guest); },
      bad: () => { this.fresh.delete(entry); if (guest) this.kick(guest, 'kicked'); else chan.close(); },
    }), entry = { chan, at: this.f.clock() }; this.fresh.add(entry);
  }
  private refuse(chan: Channel, why: Why): null { chan.send({ k: 'no', why }); chan.close(); return null; }
  private greet(chan: Channel, m: Msg): Guest | null {
    if (m.v !== PROTOCOL || m.build !== BUILD) return this.refuse(chan, 'version'); const now = this.f.clock();
    const back = this.guests.find((g) => g.seat.id === m.id && g.token === m.token && typeof m.token === 'string');
    if (back) {
      const was = back.chan; back.chan = chan; was?.close(); const long = back.lost > 0; if (long) back.pace.grant((now - back.lost) * 8); back.lost = 0; back.since = now; back.bad = 0; back.fastOk = true; back.moves.clear(); this.dirty = true;
      const inside = this.inWorld(back); this.welcome(back, inside && m.fresh !== true); this.log(`${back.seat.id} is back`);
      if (inside) { if (m.fresh === true) { this.link!.sim.s.players[back.seat.id]!.ack = 0; back.place = 'coming'; } this.away(back, true); back.feed = new Feed(back.seat.id, back.feed?.warp ?? back.warp); }
      else if (this.phase === 'game' && back.place !== 'lobby') back.place = 'lobby'; if (long && this.phase !== 'game') this.f.toast(returned(back.seat.name)); return back;
    }
    if (this.guests.length >= MAX_ROOM - 1) return this.refuse(chan, 'full');
    const id = `p${randomText(5)}`, profile = cleanProfile(m.profile, id); if (!profile) return this.refuse(chan, 'kicked');
    const seat = seatOf(id, profile, typeof m.level === 'number' && Number.isFinite(m.level) ? Math.max(1, Math.min(99, Math.floor(m.level))) : 1, false); seat.name = this.unique(seat.name);
    if (this.mode === 'arena') seat.team = this.smaller();
    const g: Guest = { seat, token: randomText(24), chan, place: 'lobby', lost: 0, since: now, entry: null, feed: null, moves: new MoveBuffer(), pace: new Pace(), warp: 0, cmds: new Bucket(100, 200), chat: new Bucket(0.7, 5), volume: new Bucket(60_000, 1_200_000), bytes: 0, bad: 0, pingAt: 0, stuck: 0, late: 0, fastOk: true, shield: 0, nextScene: 0 };
    this.guests.push(g); this.dirty = true; this.welcome(g, false); this.log(`${id} joined as ${seat.classId}`); if (this.phase === 'lobby') this.f.toast(joined(seat.name)); return g;
  }
  private welcome(g: Guest, resumed: boolean): void { g.chan!.send({ k: 'welcome', id: g.seat.id, token: g.token, mode: this.mode, phase: this.phase === 'lobby' ? 'lobby' : this.mode === 'arena' && !this.inWorld(g) ? 'match' : 'game', back: resumed, players: this.seats() }); }
  /** Two people may bring the same name; then the second one gets a number. */
  private unique(name: string): string { const all = new Set(this.seats().map((s) => s.name.toLowerCase())); if (!all.has(name.toLowerCase())) return name; for (let i = 2; ; i++) { const n = `${[...name].slice(0, NAME - 3).join('')} ${i}`; if (!all.has(n.toLowerCase())) return n; } }
  private smaller(): Team { const n = (t: Team): number => this.seats().filter((s) => s.team === t).length; return n(1) <= n(2) ? 1 : 2; }
  private seats(): Seat[] { return [this.me, ...this.guests.map((g) => g.seat)]; }
  private inWorld(g: Guest): boolean { return !!this.link?.sim.s.players[g.seat.id]; }
  private log(t: string): void { console.info(`[net] ${t}`); }

  // ---------------------------------------------------------------- what guests say
  private hear(g: Guest, m: Msg): void {
    const now = this.f.clock(), c = g.chan!; if (!g.volume.take(c.received - g.bytes, now)) { this.kick(g, 'kicked'); return; } g.bytes = c.received;
    switch (m.k) {
      case 'c': { if (!g.cmds.take(1, now)) { if (++g.bad > 3000) this.kick(g, 'kicked'); return; } const cmd = cleanCommand(m.c, g.seat.id); if (!cmd) { if (++g.bad > 300) this.kick(g, 'kicked'); return; } if (g.place === 'world') this.dispatch(cmd); return; }
      case 'ping': if (typeof m.t === 'number') c.send({ k: 'pong', t: m.t }); return;
      case 'pong': { const p = typeof m.t === 'number' ? (now - m.t) * 1000 : NaN; if (p >= 0 && p < 60_000) { g.seat.ping = Math.round(g.seat.ping ? g.seat.ping * 0.6 + p * 0.4 : p); } return; }
      case 'ready': if (this.phase === 'lobby' && typeof m.r === 'boolean') { g.seat.ready = m.r; this.dirty = true; } return;
      case 'team': if (this.phase === 'lobby' && (m.n === 1 || m.n === 2)) { g.seat.team = m.n; this.dirty = true; } return;
      case 'chat': { const text = cleanText(m.x, CHAT); if (!text) return; if (!g.chat.take(1, now)) { c.send({ k: 'info', id: 'chatFast' }); return; } this.say(g.seat.name, text); return; }
      case 'enter': { const p = cleanProfile(m.profile, g.seat.id); if (!p) { this.kick(g, 'kicked'); return; } p.name = g.seat.name; g.entry = { profile: p, prog: cleanProgress(m.prog, p.classId) }; Object.assign(g.seat, { classId: p.classId, level: g.entry.prog.level }); this.dirty = true; this.admit(g); return; }
      case 'in': if (this.inWorld(g)) { g.place = 'world'; this.away(g, false); g.since = now; this.dirty = true; } return;
      // A staged scene covers the guest's screen: nothing may touch it meanwhile. Short, and not one after another.
      case 'scene': if (this.mode !== 'coop' || g.place !== 'world' || !this.inWorld(g)) return; if (m.on === true && now > g.nextScene) { g.shield = now + TIME.scene; this.away(g, true); } else if (m.on === false) this.unshield(g); return;
      case 'away': this.dropped(g); return;
      case 'bye': this.remove(g, true); return;
    }
  }
  private dispatch(c: Parameters<LocalHost['sim']['dispatch']>[0]): void {
    try { this.link?.sim.dispatch(c); } catch (e) { if (!this.warned) { this.warned = true; console.error('[net] command failed', c, e); } }
  }
  private away(g: Guest, on: boolean): void { this.dispatch({ t: 'away', id: g.seat.id, on }); }
  private unshield(g: Guest): void { if (!g.shield) return; g.shield = 0; g.nextScene = this.f.clock() + TIME.sceneGap; if (!g.lost) this.away(g, false); }
  private moved(g: Guest, d: Uint8Array): void {
    const m = readMove(d), now = this.f.clock(), p = this.link?.sim.s.players[g.seat.id]; if (!m || !g.feed || !p || g.place !== 'world') return;
    if (!g.volume.take(d.length, now)) return; g.bytes += d.length;
    // Sent before the guest knew that it had been moved: no longer true.
    if (m.warp !== g.feed.warp) return; if (g.warp !== m.warp) { g.warp = m.warp; g.moves.clear(); g.pace.reset(p); }
    // The fast road can be there and yet lead nowhere.
    if (g.fastOk && this.link!.sim.s.tick - m.seen > 75) { if (!g.late) g.late = now; else if (now - g.late > 2.5) { g.fastOk = false; this.log(`${g.seat.id}: no fast road`); } } else g.late = 0;
    if (p.life !== 'alive') { m.pose.x = p.x; m.pose.y = p.y; m.pose.z = p.z; } if (p.inside !== (m.pose.y < -100)) return;
    if (g.pace.accept(m.pose, now)) g.moves.push(m.t, now, m.pose);
    else if (g.pace.refused > 20) { // Somebody is where he cannot be: back to where the host knows him.
      g.moves.clear(); g.pace.reset(p); this.link!.sim.emit({ t: 'teleport', to: g.seat.id, x: p.x, y: p.y, z: p.z, yaw: p.yaw, inside: p.inside, fade: false }); if (++g.bad > 300) this.kick(g, 'kicked');
    }
  }

  // ---------------------------------------------------------------- the world
  /** Tells why the game cannot begin yet, or begins it. */
  start(): void {
    if (this.phase !== 'lobby') return; const here = this.guests.filter((g) => !g.lost), teams = new Set(this.seats().map((s) => s.team));
    if (here.length !== this.guests.length || !here.every((g) => g.seat.ready)) { this.f.toast(TEXT.notReady, true); return; }
    if (this.mode === 'arena') { if (!here.length) { this.f.toast(TEXT.needTwo, true); return; } if (!teams.has(1) || !teams.has(2)) { this.f.toast(TEXT.needBoth, true); return; } }
    void this.open();
  }
  private async open(): Promise<void> {
    this.phase = 'opening'; this.send({ k: 'start' }); for (const g of this.guests) { g.entry = null; g.since = this.f.clock(); }
    let link: LocalHost; try { link = await this.f.ctx.startHost(this.id); }
    catch (e) { console.error('[net] start', e); if (this.gone) return; this.phase = 'lobby'; this.send({ k: 'lobby' }); await this.f.ctx.endSession(); if (!this.gone) { this.f.ctx.navigate('lobby'); this.dirty = true; this.f.toast(TEXT.loadFailed, true); } return; }
    if (this.gone) { await this.f.ctx.endSession(); return; } this.link = link; this.phase = 'game'; this.startedAt = this.f.clock(); this.fought = false; this.trail = []; this.boss = null; this.trace.clear();
    if (this.mode === 'arena') { link.sim.spawning = false; this.f.toast(TEXT.waitArena); }
    link.onTick = (e) => this.tick(e); for (const g of this.guests) if (g.entry) this.admit(g); this.dirty = true;
  }
  private admit(g: Guest): void {
    const link = this.link, e = g.entry; if (!link || !e || g.lost || this.phase !== 'game' || this.inWorld(g) || (this.mode === 'arena' && this.fought)) return; g.entry = null;
    this.dispatch({ t: 'join', id: g.seat.id, profile: e.profile, prog: e.prog, at: this.beside(link) }); if (!this.inWorld(g)) { this.kick(g, 'full'); return; }
    this.away(g, true); g.place = 'coming'; g.since = this.f.clock(); g.feed = new Feed(g.seat.id); g.warp = 0; g.moves.clear(); g.pace.reset(this.link!.sim.s.players[g.seat.id]!);
  }
  /** Next to the host on open, level ground; failing that, where the host has just walked. */
  private beside(link: LocalHost): SimEntry {
    const h = link.sim.s.players[this.id]; if (!h) return undefined; const free = (q: { x: number; z: number }): boolean => !link.sim.players.some((p) => Math.hypot(p.x - q.x, p.z - q.z) < 1.1);
    const env = link.sim.env; for (let i = 0; i < 8; i++) {
      const w = h.yaw + Math.PI + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 0.75, x = h.x + Math.sin(w) * 1.9, z = h.z + Math.cos(w) * 1.9, y = env.floor(x, z, h.y); if (y === null || Math.abs(y - h.y) > 0.6 || (!h.inside && y < env.waterLevel + 0.1) || !free({ x, z })) continue;
      if (env.clear(h.x, h.y + 0.9, h.z, x, y + 0.9, z, 0.35)) return { x, y, z, yaw: h.yaw, inside: h.inside };
    }
    const t = [...this.trail].reverse().find((q) => q.inside === h.inside && Math.abs(q.y - h.y) < 4 && free(q)); return t ?? { x: h.x, y: h.y, z: h.z, yaw: h.yaw, inside: h.inside };
  }
  /** After every step of the simulation. */
  private tick(events: SimEvent[]): void {
    const link = this.link; if (!link) return; const s = link.sim.s, now = this.f.clock(), h = s.players[this.id];
    if (h && h.life === 'alive' && h.mv & MV.grounded && !(h.mv & MV.swimming)) { const l = this.trail[this.trail.length - 1]; if (!l || Math.hypot(l.x - h.x, l.z - h.z) > 1.2) { this.trail.push({ x: h.x, y: h.y, z: h.z, yaw: h.yaw, inside: h.inside }); if (this.trail.length > 12) this.trail.shift(); } }
    for (const e of events) if (e.t === 'boss') this.boss = e.on ? e.id : this.boss === e.id ? null : this.boss;
    // The moment this step stands for, not the one at which the page got round to it.
    const stepAt = (Number.isNaN(this.even.t) ? now : this.even.t) - (link.now - s.time); const own = this.trace.at(s.time - DT), at = own && h?.life === 'alive' ? { [this.id]: own } : undefined;
    for (const g of this.guests) {
      if (!g.feed || !s.players[g.seat.id]) continue; const c = g.chan;
      if (g.lost || !c?.open) { for (const e of events) if (e.t === 'teleport' && e.to === g.seat.id) g.feed.hear([e]); continue; }
      g.feed.hear(events);
      // A guest that cannot keep up gets fewer, larger portions: the next patch holds everything since the last one.
      if (c.backlog > BACKLOG) { if (!g.stuck) g.stuck = now; else if (now - g.stuck > TIME.slow) this.kick(g, 'slow'); continue; } g.stuck = 0;
      const m = g.feed.build(s, g.fastOk); if (m) { if (m.f && this.boss && s.monsters[this.boss]) m.e = [...((m.e as SimEvent[]) ?? []), { t: 'boss', id: this.boss, on: true }]; c.send(m); }
      if (g.fastOk) c.fast(g.feed.bodies(s, at));
      const pose = g.place === 'world' && g.warp === g.feed.warp ? g.moves.next(stepAt) : null; if (pose) this.dispatch({ t: 'move', id: g.seat.id, ...pose });
    }
    if (this.mode === 'arena') this.arena(link, now);
  }
  private arena(link: LocalHost, now: number): void {
    const s = link.sim.s, inside = this.guests.filter((g) => this.inWorld(g));
    if (this.fought) { if (!s.arena.active) void this.endMatch(inside.some((g) => !g.lost) ? null : TEXT.matchOff); return; }
    const waited = now - this.startedAt, waiting = this.guests.some((g) => !g.lost && g.place !== 'world'); if (!this.guests.length) { void this.endMatch(TEXT.matchOff); return; } if (waiting && waited < TIME.arenaWait) return;
    // Everybody at the same hour, in clear light; the host's own evening comes back afterwards.
    this.sky = { hours: s.hours, clock: s.clock, weather: s.weather }; s.hours = 16.6; s.clock = false; s.weather = 'clear';
    for (const q of this.seats()) this.dispatch({ t: 'team', id: q.id, team: q.team }); this.dispatch({ t: 'arena', op: 'start', mode: 'teams' }); this.fought = true;
    if (!s.arena.active) void this.endMatch(TEXT.matchOff);
  }
  /** Everybody back to the lobby; the room stays open for another round. */
  private async endMatch(why: typeof TEXT.matchOff | null): Promise<void> {
    if (this.phase !== 'game') return; this.phase = 'lobby'; const link = this.link; this.link = null; if (link) { link.onTick = null; if (this.sky) Object.assign(link.sim.s, this.sky); } this.sky = null; this.fought = false;
    for (const g of [...this.guests]) { if (g.lost) { this.remove(g, false); continue; } g.feed = null; g.entry = null; g.place = 'lobby'; g.seat.ready = false; g.moves.clear(); }
    this.send({ k: 'lobby', off: !!why }); await this.f.ctx.endSession(); if (this.gone) return; this.f.ctx.navigate('lobby'); this.dirty = true; if (why) this.f.toast(why, true);
  }

  // ---------------------------------------------------------------- losing people
  private dropped(g: Guest): void {
    if (g.lost || this.gone) return; g.lost = this.f.clock(); g.chan?.close(); g.moves.clear(); g.seat.ready = false; g.entry = null; this.dirty = true; this.log(`${g.seat.id} lost`);
    if (this.inWorld(g)) { this.away(g, true); this.f.toast(away(g.seat.name), true); this.send({ k: 'info', id: 'away', name: g.seat.name }); }
  }
  private kick(g: Guest, why: Why): void { this.log(`${g.seat.id} removed: ${why}`); g.chan?.send({ k: 'no', why }); this.remove(g, true); }
  private remove(g: Guest, tell: boolean): void {
    if (!this.guests.includes(g)) return; this.guests = this.guests.filter((q) => q !== g); g.chan?.close(); g.feed = null; this.dirty = true;
    if (this.inWorld(g)) this.dispatch({ t: 'leave', id: g.seat.id }); else if (tell) { this.f.toast(left(g.seat.name)); }
  }

  // ---------------------------------------------------------------- time
  update(dt: number): void {
    if (this.gone) return; const now = this.f.clock(), gap = now - this.last; this.last = now; this.even.step(dt, now);
    // This page itself was asleep (loading, a closed laptop): nobody else is to blame for the silence.
    if (gap > 1.5) for (const c of [...this.guests.map((g) => g.chan), ...[...this.fresh].map((q) => q.chan)]) if (c) c.heard = Math.max(c.heard, now - 1);
    for (const q of this.fresh) if (now - q.at > TIME.hello) { this.fresh.delete(q); q.chan.close(); }
    for (const g of [...this.guests]) {
      if (g.lost) { if (now - g.lost > (this.inWorld(g) ? TIME.hold : TIME.holdSeat)) this.remove(g, true); continue; }
      if (g.shield && now > g.shield) this.unshield(g);
      const c = g.chan!; if (now - c.heard > (g.place === 'coming' || this.phase === 'opening' ? TIME.loading : TIME.silence)) { this.dropped(g); continue; }
      if (now >= g.pingAt) { g.pingAt = now + TIME.ping; c.send({ k: 'ping', t: now }); }
    }
    driveHidden(this.f.ctx, dt); const body = this.f.ctx.session()?.body; if (this.link && body) this.trace.note(this.link.now, body);
    if (this.dirty || now - this.roomAt > 2) { this.dirty = false; this.roomAt = now; this.send({ k: 'room', players: this.seats() }); showSeats(this.f.ctx, this.seats(), this.id); }
  }
  private send(m: Msg): void { for (const g of this.guests) if (!g.lost) g.chan?.send(m); }
  private say(from: string, text: string): void { this.f.ctx.ui.chat(from, text); this.send({ k: 'chat', from, x: text }); }

  // ---------------------------------------------------------------- the own player
  meta(id: string): Partial<UiPlayer> { const g = this.guests.find((q) => q.seat.id === id); return id === this.id ? { host: true, ready: true, ping: 0 } : g ? { host: false, ready: !g.lost && g.place === 'world', ping: g.seat.ping } : {}; }
  setReady(): void { /* the host is always ready */ }
  setTeam(t: Team): void { if (this.phase === 'lobby' && t) { this.me.team = t; this.dirty = true; } }
  chat(text: string): void { const s = cleanText(text, CHAT); if (s) this.say(this.me.name, s); }
  close(): void { if (this.gone) return; this.send({ k: 'no', why: 'closed' }); this.gone = true; if (this.link) this.link.onTick = null; for (const g of this.guests) g.chan?.close(); for (const q of this.fresh) q.chan.close(); }
  vanish(): void { this.close(); }
}
type SimEntry = { x: number; y: number; z: number; yaw: number; inside: boolean } | undefined;
