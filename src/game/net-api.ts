/** The seam between the game and the network module. The game works without one (then rooms are simply unavailable). */
import type { CharacterProfile, LText } from '../core/contracts';
import type { Screen, UiApi, UiPlayer } from '../core/ui-contracts';
import type { LocalHost, SimLink } from './client/link';
import type { Session } from './client/session';
import type { Progress } from './sim/types';

export interface NetContext {
  readonly ui: UiApi;
  /** Character that would play now: the most recently used one. Null when none exists yet. */
  self(): { profile: CharacterProfile; prog: Progress } | null;
  /**
   * Starts the own world as the host of a room and joins the own character under `id`. Resolves when the world is on
   * screen. Set `onTick` of the result to forward events, and dispatch commands of guests to `sim`.
   */
  startHost(id: string): Promise<LocalHost>;
  /** Starts the picture for a guest. `link.state` must already hold the own player. */
  startGuest(link: SimLink): Promise<void>;
  /** Ends the running session and returns to the title; `reason` is shown as a notice. Progress is saved first. */
  endSession(reason?: LText): Promise<void>;
  /** Shows a menu screen (lobby, multiplayer) or the running game. */
  navigate(s: Screen): void;
  session(): Session | null;
}
/** What the game calls. Everything about rooms in the interface ends up here. */
export interface NetApi {
  /** True while a room is open or joined: the game then never pauses and keeps ticking in a hidden tab. */ readonly active: boolean;
  host(mode: 'coop' | 'arena'): void; join(code: string): void; leave(): void;
  setReady(r: boolean): void; setTeam(t: 0 | 1 | 2): void; start(): void; chat(text: string): void;
  /** Every frame, also in menus. */ update(dt: number): void;
  /** Ping, host mark and readiness for the list of companions. */ meta(id: string): Partial<UiPlayer>;
  /** The session ended for another reason (quit to title). */ closed(): void;
}
