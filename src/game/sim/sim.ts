/**
 * The host simulation. `dispatch` takes commands, `step` advances one tick of 1/30 s, `drain` hands out events.
 * It never reads the clock of the machine, never calls Math.random and never touches three.js or the page.
 */
import type { Id, MonsterState, PlayerState, SimCommand, SimEvent, SimState, ZoneState } from './types';
import { DT, HZ } from './types';
import type { SimEnv } from './env';
import { Rng } from './math';
import { Nav } from './nav';
import { stepAi } from './ai';
import { stepArena } from './arena';
import { applyHit, resolveAttack, startCast, stepAttacks, stepCasts } from './combat';
import { debugCommand } from './debug';
import { joinPlayer, leavePlayer, movePlayer, respawnPlayer, revive, stepPlayers } from './players';
import { stepSpawns } from './spawns';
import { stepStatuses } from './status';
import { stepWorld } from './worldstate';
import { stepZones } from './areas';
import * as progress from './progress';
import * as story from './story';
import { arenaCommand, setTeam } from './arena';

export function emptyState(seed: number): SimState {
  return {
    v: 1, tick: 0, time: 0, rng: seed | 0, nextId: 1, hours: 23.4, clock: true, weather: 'fog', weatherUntil: 420, lastBell: -1,
    players: {}, monsters: {}, zones: {}, drops: {}, attacks: {}, casts: {}, pending: [], script: [], spawners: {}, props: {},
    arena: { active: false, mode: 'ffa', phase: 'lobby', round: 0, until: 0, scores: [0, 0], wins: {}, winner: 0, winnerId: null, back: {} },
  };
}

export class Sim {
  s: SimState; readonly rng: Rng; readonly nav: Nav;
  private events: SimEvent[] = [];
  /** Off in the arena and in tests that want an empty world. */ spawning = true;

  constructor(readonly env: SimEnv, seed = 1, state?: SimState) {
    this.s = state ?? emptyState(seed);
    this.rng = new Rng(this.s.rng);
    this.nav = new Nav(env);
  }
  get now(): number { return this.s.time; }
  get players(): PlayerState[] { return Object.values(this.s.players); }
  get monsters(): MonsterState[] { return Object.values(this.s.monsters); }
  get zones(): ZoneState[] { return Object.values(this.s.zones); }
  id(prefix: string): Id { return `${prefix}${this.s.nextId++}`; }
  emit(e: SimEvent): void { this.events.push(e); }
  /** Events since the last call, in order. */
  drain(): SimEvent[] { const e = this.events; this.events = []; return e; }

  dispatch(c: SimCommand): void {
    if (c.t === 'join') { joinPlayer(this, c); return; }
    if (c.t === 'arena') { arenaCommand(this, c.op, c.mode ?? 'ffa'); return; }
    const p = this.s.players[c.id];
    if (!p) return;
    switch (c.t) {
      case 'leave': leavePlayer(this, p); break;
      case 'move': movePlayer(this, p, c); break;
      case 'cast': startCast(this, p, c); break;
      case 'cancel': this.s.pending = this.s.pending.filter((h) => !(h.player === p.id && h.seq === c.seq)); break;
      case 'hit': applyHit(this, p, c); break;
      case 'resolve': resolveAttack(this, p, c.attack, c.n, c.result); break;
      case 'guard': p.mem.guardAt = c.on ? this.now : -1; if (!c.on) progress.releaseGuard(this, p); break;
      case 'interact': story.interact(this, p, c.target); break;
      case 'revive': revive(this, p, c.target); break;
      case 'talk': story.talk(this, p, c.npc); break;
      case 'choose': story.choose(this, p, c.choice); break;
      case 'closeTalk': p.dialogue = null; break;
      case 'closeShop': p.shop = null; break;
      case 'equip': progress.equip(this, p, c.uid); break;
      case 'use': progress.useItem(this, p, c.uid); break;
      case 'quick': progress.quickUse(this, p, c.item); break;
      case 'dropItem': progress.dropItem(this, p, c.uid); break;
      case 'buy': progress.buy(this, p, c.uid); break;
      case 'sell': progress.sell(this, p, c.uid); break;
      case 'talent': progress.learn(this, p, c.talent); break;
      case 'respec': progress.respec(this, p); break;
      case 'staff': progress.swapStaff(this, p, c.staff); break;
      case 'track': progress.change(p, (g) => { g.tracked = c.quest; }); break;
      case 'travel': story.travel(this, p, c.place); break;
      case 'discover': story.discover(this, p, c.place); break;
      case 'respawn': respawnPlayer(this, p); break;
      case 'fall': progress.fallDamage(this, p, c.speed); break;
      case 'team': setTeam(this, p, c.team); break;
      case 'away': p.mem.away = c.on ? 1 : 0; if (c.on) { p.vx = p.vy = p.vz = 0; p.dialogue = null; p.shop = null; } break;
      case 'debug': debugCommand(this, p, c); break;
    }
  }

  step(): void {
    const s = this.s;
    s.tick++; s.time = s.tick / HZ;
    stepWorld(this, DT);
    stepPlayers(this, DT);
    stepCasts(this);
    stepSpawns(this);
    stepAi(this, DT);
    stepAttacks(this);
    stepZones(this, DT);
    stepStatuses(this);
    stepArena(this);
    story.stepStory(this);
    s.rng = this.rng.s;
  }

  /** Complete copy of the state, private monster minds included: a simulation restored from it continues identically. */
  snapshot(): SimState { this.s.rng = this.rng.s; return structuredClone(this.s); }
  applySnapshot(s: SimState): void { this.s = structuredClone(s); this.rng.s = s.rng; this.events = []; }
}
