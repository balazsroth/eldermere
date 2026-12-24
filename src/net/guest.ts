/** The guest's side: getting in, staying in, and getting back in after a short break. */
import type { UiPlayer } from '../core/ui-contracts';
import type { SimCommand } from '../game/sim/types';
import { Channel, type Msg } from './channel';
import { BUILD, PROTOCOL } from './code';
import { CHAT, cleanText } from './guard';
import { GuestLink, type TickMsg } from './link';
import { writeMove } from './motion';
import { driveHidden, showSeats, TIME, type Frame, type Mode, type Room, type Seat, type Team } from './room';
import { away, TEXT, whyText } from './text';
import { NetError, type Transport, type Wire } from './transport';

const LIMITS = { size: 6_000_000, nodes: 400_000 };
/** Proof that a place in a room is ours; kept for this tab, so that a reload can come back. */
export interface Ticket { code: string; id: string; token: string; at: number }
type State = 'greeting' | 'lobby' | 'coming' | 'world';

export class GuestRoom implements Room {
  mode: Mode = 'coop'; id = ''; private token = ''; private state: State = 'greeting'; private chan: Channel | null = null; private link: GuestLink | null = null; private seats: Seat[] = []; private lost = 0; private tries = 0; private nextTry = 0; private busy = false; private gone = false; private last = 0; private pingAt = 0; private ready = false; private loading = false; private misses = 0; private match = false; private told = false;
  constructor(private f: Frame, private transport: Transport, readonly code: string, private keep: (t: Ticket | null) => void, ticket: Ticket | null) { if (ticket) { this.id = ticket.id; this.token = ticket.token; } this.last = f.clock(); }
  get traffic(): { sent: number; received: number; ping: number; delay: number } { return { sent: this.chan?.sent ?? 0, received: this.chan?.received ?? 0, ping: this.seats.find((s) => s.id === this.id)?.ping ?? 0, delay: this.link?.delay ?? 0 }; }
  /** For the test tools: the connection breaks without a word. */
  cut(): void { this.chan?.close(); this.broken(); }

  // ---------------------------------------------------------------- connecting
  async open(): Promise<void> { const w = await this.transport.join(this.code); if (this.gone) { w.close(); return; } this.attach(w); }
  private attach(w: Wire): void {
    const me = this.f.ctx.self(); if (!me) { this.f.over(TEXT.noCharacter); return; }
    const chan: Channel = (this.chan = new Channel(w, this.f.clock, LIMITS, { msg: (m) => { if (this.chan === chan) this.hear(m); }, fast: (d) => this.link?.bodies(d), close: () => { if (this.chan === chan) this.broken(); }, bad: (e) => { console.warn('[net]', e); if (this.chan === chan) { chan.close(); this.broken(); } } }));
    chan.send({ k: 'hello', v: PROTOCOL, build: BUILD, profile: me.profile, level: me.prog.level, ...(this.id ? { id: this.id, token: this.token, fresh: !this.link } : {}) });
  }
  /** The connection is gone, but the game goes on while we try to find the way back. */
  private broken(): void {
    if (this.gone || this.lost) return; this.chan?.close(); this.chan = null; this.lost = this.f.clock(); this.tries = 0; this.misses = 0; this.nextTry = this.lost + 0.4; if (this.state === 'greeting') { this.end(TEXT.hostGone); return; } this.f.toast(TEXT.lost, true);
  }
  private async retry(): Promise<void> {
    if (this.busy) return; this.busy = true; this.tries++;
    try { const w = await this.transport.join(this.code); if (this.gone) w.close(); else { this.misses = 0; this.attach(w); this.nextTry = this.f.clock() + 6; } }
    catch (e) { const f = e instanceof NetError ? e.fault : 'direct'; if (f === 'noRoom' && ++this.misses >= 4) { this.busy = false; this.end(TEXT.hostGone); return; } this.nextTry = this.f.clock() + Math.min(5, 0.8 + this.tries * 0.7); }
    this.busy = false;
  }
  private end(why: typeof TEXT.closed): void { if (this.gone) return; this.shut(); this.keep(null); this.f.over(why); }
  private shut(): void { this.gone = true; this.chan?.close(); this.chan = null; }

  // ---------------------------------------------------------------- what the host says
  private hear(m: Msg): void {
    switch (m.k) {
      case 'welcome': this.welcome(m); return;
      case 'no': this.end(whyText(m.why)); return;
      case 'room': if (Array.isArray(m.players)) { this.seats = m.players as Seat[]; const own = this.seats.find((s) => s.id === this.id); if (own) this.ready = own.ready; showSeats(this.f.ctx, this.seats, this.id); } return;
      case 'start': this.enter(); return;
      case 't': this.tick(m as unknown as TickMsg); return;
      case 'lobby': void this.toLobby(m.off === true); return;
      case 'chat': if (typeof m.from === 'string' && typeof m.x === 'string') this.f.ctx.ui.chat(m.from, m.x); return;
      case 'info': if (m.id === 'away' && typeof m.name === 'string') this.f.toast(away(m.name), true); else if (m.id === 'chatFast') this.f.toast(TEXT.chatFast, true); return;
      case 'ping': this.chan?.send({ k: 'pong', t: m.t }); return;
    }
  }
  private welcome(m: Msg): void {
    const before = this.id, was = this.lost > 0; this.id = String(m.id); this.token = String(m.token); this.mode = m.mode === 'arena' ? 'arena' : 'coop'; this.lost = 0; this.keep({ code: this.code, id: this.id, token: this.token, at: Date.now() });
    if (Array.isArray(m.players)) this.seats = m.players as Seat[]; const ui = this.f.ctx.ui; ui.patch({ room: { code: this.code, status: 'connected', error: null, mode: this.mode } });
    if (m.back === true && this.link && before === this.id) { this.state = 'world'; this.chan?.send({ k: 'in' }); this.f.toast(TEXT.back); return; }
    if (m.phase === 'game') { void this.again(); return; }
    this.match = m.phase === 'match'; this.state = 'lobby'; if (this.f.ctx.session()) { void this.toLobby(false); return; }
    this.f.ctx.navigate('lobby'); showSeats(this.f.ctx, this.seats, this.id); if (was) this.f.toast(TEXT.back); else if (this.match) this.f.toast(TEXT.running); if (this.ready && was) this.chan?.send({ k: 'ready', r: true });
  }
  /** The place was given up in the meantime: save what we have and come in through the front door. */
  private async again(): Promise<void> { this.link = null; if (this.f.ctx.session()) await this.f.ctx.endSession(); if (!this.gone) this.enter(); }
  private enter(): void {
    const me = this.f.ctx.self(); if (!me) { this.leave(); this.f.over(TEXT.noCharacter); return; }
    this.state = 'coming'; this.match = false; this.loading = false; this.link = null; this.chan?.send({ k: 'enter', profile: me.profile, prog: me.prog }); this.f.ctx.ui.patch({ room: { status: 'joining' } });
  }
  private tick(m: TickMsg): void {
    if (this.state !== 'coming' && this.state !== 'world') return;
    if (!this.link) { if (!m.f) return; this.link = new GuestLink(this.id, (c) => this.post(c), this.f.clock); }
    const link = this.link; link.receive(m); if (this.state === 'coming' && link.ready && !this.loading) { this.loading = true; void this.load(link); }
  }
  private async load(link: GuestLink): Promise<void> {
    try { link.update(); await this.f.ctx.startGuest(link); } catch (e) { console.error('[net] enter', e); if (!this.gone && this.link === link) { this.leave(); this.f.over(TEXT.loadFailed); } return; } finally { this.loading = false; }
    if (this.gone) { await this.f.ctx.endSession(); return; } if (this.link !== link || (this.state as State) !== 'coming') { if (this.state === 'lobby') await this.back(); return; }
    this.state = 'world'; this.f.ctx.ui.patch({ room: { status: 'connected' } }); this.chan?.send({ k: 'in' }); if (this.mode === 'arena' && !link.state.arena.active) this.f.toast(TEXT.waitArena);
  }
  private async toLobby(off: boolean): Promise<void> { this.state = 'lobby'; this.link = null; this.ready = false; this.match = false; this.f.ctx.ui.patch({ room: { status: 'connected' } }); if (!this.loading) await this.back(); if (off && !this.gone) this.f.toast(TEXT.matchOff, true); }
  private async back(): Promise<void> { await this.f.ctx.endSession(); if (this.gone || this.state !== 'lobby') return; this.f.ctx.navigate('lobby'); showSeats(this.f.ctx, this.seats, this.id); }

  // ---------------------------------------------------------------- what we say
  private post(c: SimCommand): void {
    const chan = this.chan, link = this.link; if (!chan?.open || this.lost || this.state !== 'world' || !link) return;
    if (c.t === 'move') { chan.fast(writeMove({ t: Number.isNaN(link.even.t) ? this.f.clock() : link.even.t, warp: link.warp, seen: link.seen, pose: c })); return; }
    if (c.t === 'away') { chan.send({ k: 'scene', on: c.on }); return; }
    const { id: _id, ...rest } = c as SimCommand & { id?: string }; chan.send({ k: 'c', c: rest });
  }
  update(dt: number): void {
    if (this.gone) return; const now = this.f.clock(), gap = now - this.last; this.last = now; if (gap > 1.5 && this.chan) this.chan.heard = Math.max(this.chan.heard, now - 1);
    if (this.lost) { if (now - this.lost > TIME.retry) this.end(TEXT.hostGone); else if (now >= this.nextTry && !this.busy) { if (this.chan) { this.chan.close(); this.chan = null; } void this.retry(); } }
    else if (this.chan) {
      if (now - this.chan.heard > (this.state === 'coming' ? TIME.loading : this.state === 'greeting' ? TIME.hello : TIME.silence)) this.broken();
      else if (now >= this.pingAt) { this.pingAt = now + TIME.ping; this.chan.send({ k: 'ping', t: now }); }
    }
    driveHidden(this.f.ctx, dt);
  }
  meta(id: string): Partial<UiPlayer> { const s = this.seats.find((q) => q.id === id); return s ? { host: s.host, ready: s.ready || this.state === 'world', ping: s.host ? this.seats.find((q) => q.id === this.id)?.ping ?? 0 : id === this.id ? 0 : s.ping } : {}; }
  setReady(r: boolean): void { this.ready = r; const s = this.seats.find((q) => q.id === this.id); if (s) s.ready = r; showSeats(this.f.ctx, this.seats, this.id); this.chan?.send({ k: 'ready', r }); }
  setTeam(t: Team): void { this.chan?.send({ k: 'team', n: t }); }
  start(): void { /* only the host starts */ }
  chat(text: string): void { const s = cleanText(text, CHAT); if (s) this.chan?.send({ k: 'chat', x: s }); }
  private leave(): void { this.chan?.send({ k: 'bye' }); this.shut(); this.keep(null); }
  close(): void { if (!this.gone) this.leave(); }
  /** A reload looks like this too, so the place is kept for a while. */
  vanish(): void { if (!this.gone) { this.chan?.send({ k: 'away' }); this.shut(); } }
}
