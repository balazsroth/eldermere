/** The guest's end of the simulation: puts together what arrives on both roads and keeps time with the host. */
import { ACTIONS } from '../data/classes';
import type { SimLink } from '../game/client/link';
import { movePlayer } from '../game/sim/players';
import { applyPatch, type Patch } from '../game/sim/replication';
import { emptyState } from '../game/sim/sim';
import type { Id, SimCommand, SimEvent, SimState } from '../game/sim/types';
import { DT } from '../game/sim/types';
import { nextWarp } from './feed';
import { Follower } from './flow';
import { readBodies, type Pose } from './motion';

export type TickMsg = { n: number; s?: number; p?: Omit<Patch, 'tick' | 'time'>; i?: Record<string, number>; e?: SimEvent[]; f?: number; q?: number };
const isStep = (action: string): boolean => { const a = ACTIONS.get(action); return !!a && (a.slot === 'dodge' || a.motion?.kind === 'blink'); };

export class GuestLink implements SimLink {
  readonly state: SimState = emptyState(0); readonly host = false; delay = DT * 2.5; now = 0;
  /** Teleports carried out so far. */ warp = 0; /** Newest tick that came on the fast road. */ seen = 0;
  private queue: { e: SimEvent; due: number }[] = []; private who = new Map<number, { g: 'p' | 'm'; id: Id; tick: number }>(); private follow = new Follower(); private known = false; /** The own clock, as even as the pictures. */ local = NaN;
  constructor(readonly id: Id, private post: (c: SimCommand) => void, private clock: () => number) {}
  get ready(): boolean { return !!this.state.players[this.id]; }

  receive(m: TickMsg): void {
    const s = this.state, tick = s.tick, time = s.time, at = m.n * DT, patch: Patch = { ...m.p, tick: m.n, time: at }; if (m.f) this.restart(patch, m.q ?? 0);
    applyPatch(s, patch);
    for (const key in m.i) { const n = m.i[key]!, g = key[0] === 'p' ? 'p' : 'm'; this.who.set(n, { g, id: key.slice(2), tick: m.n }); }
    if (this.who.size > 600) for (const [n, w] of this.who) if (!(w.g === 'p' ? s.players : s.monsters)[w.id]) this.who.delete(n);
    // With two roads the time comes with the bodies, so that a position always belongs to its moment.
    if (m.s && !m.f && tick >= m.n - 90) { s.tick = tick; s.time = time; } else { this.follow.arrive(at, this.clock()); if (tick > m.n && !m.f) { s.tick = tick; s.time = time; } }
    for (const e of m.e ?? []) this.queue.push({ e, due: e.t === 'cast' && e.id !== this.id && isStep(e.action) ? at : 0 });
  }
  /** Bodies; packets may be missing, late or in the wrong order. */
  bodies(b: Uint8Array): void {
    const r = readBodies(b), s = this.state; if (!r || !this.known) return; if (r.tick > this.seen) this.follow.arrive(r.tick * DT, this.clock()); this.seen = Math.max(this.seen, r.tick);
    for (const q of r.list) {
      const w = this.who.get(q.n); if (!w || w.tick > r.tick) continue; w.tick = r.tick;
      if (w.g === 'm') { const e = s.monsters[w.id]; if (e) { e.x = q.x; e.y = q.y; e.z = q.z; e.yaw = q.yaw; e.vx = q.vx; e.vz = q.vz; } }
      else { const e = s.players[w.id]; if (e && q.player && w.id !== this.id) { e.x = q.x; e.y = q.y; e.z = q.z; e.yaw = q.yaw; e.vx = q.vx; e.vy = q.vy; e.vz = q.vz; e.pitch = q.pitch; e.mv = q.mv; } }
    }
    if (r.tick > s.tick) { s.tick = r.tick; s.time = r.tick * DT; }
  }
  /** The host tells everything anew: at the beginning and after a lost connection. */
  private restart(patch: Patch, warp: number): void {
    const s = this.state, mine = s.players[this.id], old = { props: s.props, zones: s.zones }, fresh = patch.p?.[this.id] as Partial<Pose> & { inside?: boolean } | undefined;
    this.queue = []; this.who.clear(); this.follow = new Follower(); this.seen = 0;
    if (this.known) {
      const props = (patch.w?.props ?? {}) as SimState['props']; for (const id in props) if (props[id] !== old.props[id]) this.queue.push({ e: { t: 'prop', id, state: props[id]! }, due: 0 });
      if (fresh && mine) { // The own body stays where it is, unless the host has moved it in the meantime.
        if (warp !== this.warp) { this.queue.push({ e: { t: 'teleport', x: fresh.x!, y: fresh.y!, z: fresh.z!, yaw: fresh.yaw!, inside: !!fresh.inside, fade: true }, due: 0 }); this.warp = (warp + 255) & 255; }
        else for (const k of ['x', 'y', 'z', 'yaw', 'pitch', 'vx', 'vy', 'vz', 'mv'] as const) fresh[k] = mine[k];
      }
    } else this.warp = warp;
    for (const id in patch.z) if (patch.z[id] && !old.zones[id]) this.queue.push({ e: { t: 'zone', z: patch.z[id] as unknown as SimState['zones'][string] }, due: 0 });
    this.known = true; for (const g of ['players', 'monsters', 'zones', 'drops', 'attacks'] as const) s[g] = {};
  }

  send(c: SimCommand): void { if (c.t === 'move') { const p = this.state.players[this.id]; if (p) movePlayer(null, p, c); } this.post(c); }
  /** Dodges and blinks of others wait until their delayed bodies get there; everything else is news at once. */
  poll(): SimEvent[] {
    if (!this.queue.length) return []; const t = this.now - this.delay, out: SimEvent[] = [], rest: typeof this.queue = [];
    for (const q of this.queue) if (q.due > t && q.due - t < 1) rest.push(q); else { out.push(q.e); if (q.e.t === 'teleport') this.warp = nextWarp(this.warp); }
    this.queue = rest; return out;
  }
  /**
   * Pictures appear at even intervals, but the moment at which a frame is computed wanders by milliseconds. So time moves
   * by the length of the frames and only leans toward the real clock; otherwise everybody would tremble.
   */
  update(dt = 0): void {
    if (!this.follow.ready) return; const real = this.clock(), off = real - (this.local + dt); this.local = Math.abs(off) > 0.1 || Number.isNaN(off) ? real : this.local + dt + off * 0.06;
    const t = this.follow.now(this.local); this.now = t < this.now && this.now - t < 0.5 ? this.now : t;
    this.delay = Math.max(DT * 1.4, Math.min(0.45, DT * 1.2 + this.follow.late));
  }
}
