/**
 * The only door between a client and the simulation. Single player and the host of a room use `LocalHost`; a guest
 * uses a link of the net module with the same shape. Nothing in the client may touch the simulation in another way.
 */
import type { Id, PlayerState, SimCommand, SimEvent, SimState } from '../sim/types';
import { DT } from '../sim/types';
import type { Sim } from '../sim/sim';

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
