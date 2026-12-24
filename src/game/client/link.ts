/**
 * The only door between a client and the simulation. Single player and the host of a room use `LocalHost`; a guest
 * uses a link of the net module with the same shape. Nothing in the client may touch the simulation in another way.
 */
import type { Id, PlayerState, SimCommand, SimEvent, SimState } from '../sim/types';
import { DT } from '../sim/types';
import { emptyState, type Sim } from '../sim/sim';
import { movePlayer } from '../sim/players';
import { applyPatch, type Patch } from '../sim/replication';

export interface SimLink {
  /** Latest known state. Read only; monster minds are missing for guests. */ readonly state: SimState;
  /** Simulation time in seconds, advancing smoothly with every frame. All "until" and "at" values refer to it. */ readonly now: number;
  /** How far behind `now` other characters are drawn, so that there is always a next position to move toward. */ readonly delay: number;
  readonly id: Id;
  /** Runs the simulation itself (single player or host). */ readonly host: boolean;
  send(c: SimCommand): void;
  /** Events for this client since the last call. */
  poll(): SimEvent[];
  update(dt: number): void;
}
export const me = (l: SimLink): PlayerState | undefined => l.state.players[l.id];

/** Runs the simulation in this browser. `onEvents` lets the net module forward everything to guests. */
export class LocalHost implements SimLink {
  readonly delay = DT * 1.5; readonly host = true;
  paused = false;
  /** Called once per tick, after the events of the tick are known. */ onTick: ((events: SimEvent[]) => void) | null = null;
  private acc = 0; private queue: SimEvent[] = [];
  constructor(readonly sim: Sim, readonly id: Id) {}
  get state(): SimState { return this.sim.s; }
  get now(): number { return this.sim.s.time + this.acc; }
  send(c: SimCommand): void { this.sim.dispatch(c); this.collect(); }
  poll(): SimEvent[] { const q = this.queue; this.queue = []; return q; }
  private collect(): void { const ev = this.sim.drain(); if (!ev.length) return; for (const e of ev) if (!e.to || e.to === this.id) this.queue.push(e); this.pendingNet.push(...ev); }
  private pendingNet: SimEvent[] = [];
  update(dt: number): void {
    if (this.paused) return;
    // A tab that was in the background does not try to catch up on minutes.
    this.acc += Math.min(dt, 0.25);
    while (this.acc >= DT) { this.acc -= DT; this.sim.step(); this.collect(); this.onTick?.(this.pendingNet); this.pendingNet = []; }
  }
}

/** Guest side of a room. The net module moves patches, events and commands; everything else is the same as at home. */
export class RemoteLink implements SimLink {
  readonly state = emptyState(0); readonly host = false;
  /** Others are drawn this far in the past. Raise it on a bad connection. */ delay = DT * 3;
  private queue: SimEvent[] = []; private clock = 0; private target = 0;
  /** `post` sends a command to the host. */
  constructor(readonly id: Id, private post: (c: SimCommand) => void) {}
  get now(): number { return this.clock; }
  /** True as soon as the own character has arrived: time to call `NetContext.startGuest`. */ get ready(): boolean { return !!this.state.players[this.id]; }
  /** A tick from the host, in order. Apply the patch before the events: they refer to entities in it. */
  receive(patch: Patch, events: SimEvent[]): void {
    applyPatch(this.state, patch); this.target = patch.time;
    if (Math.abs(this.target - this.clock) > 0.4) this.clock = this.target;
    for (const e of events) if (!e.to || e.to === this.id) this.queue.push(e);
  }
  send(c: SimCommand): void { if (c.t === 'move') { const p = this.state.players[this.id]; if (p) movePlayer(null, p, c); } this.post(c); }
  poll(): SimEvent[] { const q = this.queue; this.queue = []; return q; }
  /** Own clock that leans toward the host's, so that a late packet never makes time jump or run backwards. */
  update(dt: number): void { this.target += dt; this.clock += dt * Math.max(0.5, Math.min(1.5, 1 + (this.target - this.clock - dt) * 2)); }
}
