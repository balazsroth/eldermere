/**
 * Rooms for up to four players. One browser runs the simulation, the others talk to it directly. The game and the
 * interface only know `NetApi`; how it works and where its limits are is written down in docs/NET.md.
 */
import type { LText } from '../core/contracts';
import type { Screen, UiPlayer } from '../core/ui-contracts';
import type { NetApi, NetContext } from '../game/net-api';
import { newCode, randomText, readCode } from './code';
import { GuestRoom, type Ticket } from './guest';
import { HostRoom } from './host';
import { LocalTransport, readWeather } from './local';
import { PeerTransport } from './peer';
import type { Frame, Mode, Room } from './room';
import { rejoin, TEXT } from './text';
import { NetError, type Transport } from './transport';

const TICKET = 'eldermere.room', FRESH = 120_000;
function readTicket(): Ticket | null {
  try { const t = JSON.parse(sessionStorage.getItem(TICKET) ?? 'null') as Ticket | null; return t && typeof t.code === 'string' && typeof t.id === 'string' && typeof t.token === 'string' && Date.now() - t.at < FRESH ? t : null; } catch { return null; }
}
function keepTicket(t: Ticket | null): void { try { if (t) sessionStorage.setItem(TICKET, JSON.stringify(t)); else sessionStorage.removeItem(TICKET); } catch { /* private window */ } }

/**
 * The same game, but a session never ends twice at once and never begins while another one is still ending: a host may
 * finish a match and close the room within the same second.
 */
function steady(g: NetContext): NetContext {
  let ending: Promise<void> | null = null;
  return {
    get ui() { return g.ui; }, get screen() { return (g as NetContext & { screen?: Screen }).screen; }, self: () => g.self(), session: () => g.session(), navigate: (s) => g.navigate(s),
    startHost: async (id) => { await ending; return g.startHost(id); }, startGuest: async (l) => { await ending; return g.startGuest(l); },
    endSession: (reason) => { if (ending) { if (reason) g.ui.toast({ kind: 'warn', text: reason }); return ending; } return (ending = g.endSession(reason).finally(() => { ending = null; })); },
  } as NetContext;
}

export class Net implements NetApi {
  room: Room | null = null; private transport: Transport | null = null; private attempt = 0; private hint: Ticket | null = readTicket(); private hintAt = 0;
  private ctx: NetContext;
  constructor(game: NetContext, private road: () => Transport, private clock: () => number = () => performance.now() / 1000) {
    this.ctx = steady(game);
    if (typeof addEventListener !== 'undefined') addEventListener('pagehide', () => { if (this.room instanceof GuestRoom) { const t = readTicket(); if (t) keepTicket({ ...t, at: Date.now() }); } this.room?.vanish(); this.end(); });
  }
  get active(): boolean { return this.transport !== null; }
  private frame(): Frame { const n = this.attempt; return { ctx: this.ctx, clock: this.clock, toast: (text, warn) => this.ctx.ui.toast({ kind: warn ? 'warn' : 'info', text }), over: (why) => { if (n === this.attempt) void this.over(why); } }; }
  private end(): void { this.attempt++; this.room = null; const t = this.transport; this.transport = null; t?.close(); }
  /** Thrown out: with a session back to the title, otherwise to the screen for joining, always with the reason. */
  private async over(why: LText): Promise<void> {
    this.end(); this.ctx.ui.patch({ room: { status: 'error', error: why }, party: [] });
    if (this.ctx.session()) await this.ctx.endSession(why); else this.ctx.navigate('multiplayer');
  }
  private failed(e: unknown): void { const f = e instanceof NetError ? e : new NetError('broker', String(e)); if (f.fault === 'aborted') return; console.warn('[net]', f.message); this.end(); this.ctx.ui.patch({ room: { status: 'error', error: f.text } }); }

  host(mode: Mode): void { void this.open(mode); }
  private async open(mode: Mode): Promise<void> {
    if (this.transport) return; const me = this.ctx.self(), ui = this.ctx.ui; if (!me) { ui.patch({ room: { status: 'error', error: TEXT.noCharacter } }); return; }
    ui.patch({ room: { status: 'hosting', error: null, mode } }); const n = ++this.attempt; let room: HostRoom | null = null;
    for (let i = 0; ; i++) {
      const code = newCode(), t = (this.transport = this.road());
      try {
        await t.host(code, (w) => { if (room) room.knock(w); else w.close(); }, (up) => { if (n === this.attempt) ui.toast({ kind: up ? 'info' : 'warn', text: up ? TEXT.brokerBack : TEXT.brokerLost }); });
        if (n !== this.attempt) { t.close(); return; }
        room = new HostRoom(this.frame(), mode, `p${randomText(5)}`, me); this.room = room; keepTicket(null); ui.patch({ room: { code, status: 'connected', error: null, mode } }); this.ctx.navigate('lobby'); return;
      } catch (e) {
        if (n !== this.attempt) return; if (e instanceof NetError && e.fault === 'taken' && i < 5) { t.close(); continue; } this.failed(e); return;
      }
    }
  }
  join(text: string): void { void this.enter(text); }
  private async enter(text: string): Promise<void> {
    if (this.transport) return; const ui = this.ctx.ui, code = readCode(text); if (!this.ctx.self()) { ui.patch({ room: { status: 'error', error: TEXT.noCharacter } }); return; } if (!code) { ui.patch({ room: { status: 'error', error: TEXT.noRoom } }); return; }
    ui.patch({ room: { code, status: 'joining', error: null } }); const n = ++this.attempt, ticket = readTicket(), t = (this.transport = this.road()), room = new GuestRoom(this.frame(), t, code, keepTicket, ticket?.code === code ? ticket : null); this.room = room; this.hint = null;
    try { await room.open(); } catch (e) { if (n === this.attempt) this.failed(e); }
  }
  leave(): void {
    if (!this.transport) return; this.room?.close(); this.end(); this.ctx.ui.patch({ room: { status: 'idle', error: null, code: '' }, party: [] });
    if (this.ctx.session()) void this.ctx.endSession(); else this.ctx.navigate('multiplayer');
  }
  closed(): void { if (!this.transport) return; this.room?.close(); this.end(); this.ctx.ui.patch({ room: { status: 'idle', error: null, code: '' } }); }
  setReady(r: boolean): void { this.room?.setReady(r); }
  setTeam(t: 0 | 1 | 2): void { this.room?.setTeam(t); }
  start(): void { this.room?.start(); }
  chat(text: string): void { this.room?.chat(text); }
  update(dt: number): void {
    this.room?.update(dt);
    // After a reload in the middle of a game: remind of the way back, once the title is there.
    if (this.hint && !this.transport && (this.hintAt += dt) > 1.5) { this.ctx.ui.toast({ kind: 'info', text: rejoin(this.hint.code) }); this.hint = null; }
  }
  meta(id: string): Partial<UiPlayer> { return this.room?.meta(id) ?? {}; }
}

/** `?net=local` connects the tabs of one browser instead of real machines. */
export function createNet(ctx: NetContext): NetApi {
  const q = new URLSearchParams(location.search), net = new Net(ctx, q.get('net') === 'local' ? () => new LocalTransport(readWeather(q.get('netsim'))) : () => new PeerTransport());
  if (q.has('debug')) (window as unknown as { __eldermereNet: Net }).__eldermereNet = net; return net;
}
