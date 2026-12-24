/** What the host's and the guest's side of a room have in common. */
import type { CharacterProfile, ClassId, LText } from '../core/contracts';
import type { Screen, UiPlayer } from '../core/ui-contracts';
import type { NetContext } from '../game/net-api';

export type Mode = 'coop' | 'arena';
export type Team = 0 | 1 | 2;
/** A place in the room, as everybody sees it. */
export interface Seat { id: string; name: string; classId: ClassId; level: number; host: boolean; ready: boolean; team: Team; ping: number }
export interface Room {
  readonly mode: Mode;
  update(dt: number): void; meta(id: string): Partial<UiPlayer>;
  setReady(r: boolean): void; setTeam(t: Team): void; start(): void; chat(text: string): void;
  /** Ends the room for this player; says goodbye first. The session is the caller's business. */ close(): void;
  /** The page is going away right now. */ vanish(): void;
}
/** What a room needs from its surroundings, so that tests can stand in for the page. */
export interface Frame {
  ctx: NetContext; clock(): number;
  /** The room is over for a reason the player should read. */ over(reason: LText): void;
  toast(text: LText, warn?: boolean): void;
}
/** Characters below, in seconds. */
export const TIME = { ping: 1, silence: 9, loading: 75, hold: 30, holdSeat: 12, hello: 12, retry: 32, arenaWait: 60, slow: 15, scene: 75, sceneGap: 20 };
export const MAX_ROOM = 4;

export const seatOf = (id: string, p: CharacterProfile, level: number, host: boolean): Seat => ({ id, name: p.name, classId: p.classId, level, host, ready: host, team: 0, ping: 0 });
/** The list of companions in the lobby; during a game the session draws its own from the simulation. */
export function showSeats(ctx: NetContext, seats: Seat[], self: string): void {
  if (ctx.session()) return; ctx.ui.patch({ party: seats.map((s): UiPlayer => ({ id: s.id, name: s.name, classId: s.classId, level: s.level, hp: 1, hpMax: 1, host: s.host, self: s.id === self, ready: s.ready, ping: s.ping, team: s.team, alive: true })) });
}
/** While somebody looks at the lobby with a match still running behind it, the world must not stand still. */
export function driveHidden(ctx: NetContext, dt: number): void {
  const screen = (ctx as NetContext & { screen?: Screen }).screen, s = ctx.session(); if (s && screen !== undefined && screen !== 'game') s.background(dt);
}
