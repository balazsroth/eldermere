/**
 * State, commands and events of the host simulation. Everything is plain JSON. Times are absolute simulation
 * seconds ("until", "ready at"), never countdowns, so an idle entity does not change from tick to tick and
 * produces no network traffic.
 */
import type { Appearance, CharacterProfile, ClassId, LText, PlaceId, WeaponModelId, Weather } from '../../core/contracts';
import type { Element, GameEffect, ItemInstance, StaffId, StatusId } from '../../data/defs';

export type Id = string;
export const HZ = 30;
export const DT = 1 / HZ;

/** Bits of `PlayerState.mv`, written by the client that owns the character. */
export const MV = { grounded: 1, swimming: 2, crouching: 4, sprinting: 8, drawn: 16, guarding: 32, aiming: 64, dodging: 128, busy: 256 } as const;

export interface Status { id: StatusId; until: number; stacks: number; src: Id; /** Damage or healing per tick and stack, already multiplied by the caster's power. */ power: number; next: number }

export interface QuestLog { state: 'active' | 'done'; obj: Record<string, number> }

/** Everything that is saved with a character. */
export interface Progress {
  level: number; xp: number; gold: number; points: number;
  items: ItemInstance[];
  /** Slot (or `weapon:ember` and so on for the wizard's four staffs) to item uid. */
  equipped: Record<string, string>;
  talents: Record<string, number>;
  quests: Record<string, QuestLog>; tracked: string | null;
  flags: Record<string, true>;
  places: PlaceId[];
  staff: StaffId; uid: number; kills: number; deaths: number;
}

export interface PlayerState {
  id: Id; name: string; classId: ClassId; appearance: Appearance;
  // ---- owned by the player's client
  x: number; y: number; z: number; yaw: number; pitch: number; vx: number; vy: number; vz: number; mv: number;
  // ---- owned by the host
  inside: boolean; level: number; hp: number; hpMax: number; res: number; resMax: number; absorb: number;
  life: 'alive' | 'downed' | 'dead'; lifeAt: number;
  statuses: Status[]; staff: StaffId | null; main: WeaponModelId; off: WeaponModelId; team: 0 | 1 | 2;
  combatUntil: number;
  /** Action id to the time it is ready again. */ cds: Record<string, number>;
  /** Number of the last cast command the host has handled; lets the client settle its predictions. */ ack: number;
  dialogue: { npc: string; node: string } | null; shop: string | null;
  /** Saved part; replaced as a whole when `rev` changes. */ prog: Progress; rev: number;
  /** Counters of talents and unique items. */ mem: Record<string, number>;
}

export interface MonsterMind {
  home: { x: number; y: number; z: number }; threat: Record<Id, number>; cd: Record<string, number>;
  think: number; mx: number; mz: number; speed: number; face: Id | null;
  slot: number; path: number[] | null; pathAt: number; goalX: number; goalZ: number; commit: number; flags: Record<string, number>;
  patrol: { x: number; z: number; until: number } | null; leash: number; lost: number; stuck: number;
}
export type MonsterMood = 'idle' | 'talk' | 'alert' | 'hunt' | 'attack' | 'stagger' | 'down' | 'flee' | 'return' | 'phase' | 'dead' | 'rise';
export interface MonsterState {
  id: Id; def: string; level: number; side: 0 | 1; owner: Id | null; until: number; group: string;
  x: number; y: number; z: number; yaw: number; vx: number; vz: number;
  hp: number; hpMax: number; poise: number; poiseMax: number; poiseAt: number;
  mood: MonsterMood; moodAt: number;
  /** Attack being performed: definition id, start, strike and end time. */ act: { id: string; at: number; hit: number; end: number } | null;
  target: Id | null; statuses: Status[]; phase: number; dmg: number; inside: boolean;
  /** Private to the host; never sent. */ mind: MonsterMind;
}

export interface ShotPath { x: number; y: number; z: number; dx: number; dy: number; dz: number }
/** A strike announced by the host. Each client decides for its own character whether it lands. */
export interface AttackState {
  id: Id; src: Id; def: string; atk: string; x: number; y: number; z: number; yaw: number;
  at: number; lockAt: number; hitAt: number; endAt: number; locked: boolean; fired: boolean;
  /** Pools: centre and own strike time. */ pts: { x: number; y: number; z: number; t: number }[];
  /** Players already resolved (with pool index for pools). */ done: Record<string, true>;
  miss: boolean; target: Id | null; dmg: number; reflected?: boolean;
}

export interface ZoneState { id: Id; def: string; owner: Id; side: 0 | 1; x: number; y: number; z: number; at: number; until: number; next: number; radius: number; power: number; pulses: number; mods: Record<string, number>; inside: boolean }
export interface DropState { id: Id; owner: Id; x: number; y: number; z: number; until: number; gold: number; item: ItemInstance | null }
export interface CastRecord { player: Id; seq: number; action: string; charge: number; at: number; used: Record<string, number>; mods: Record<string, number>; target: Id | null; px: number; py: number; pz: number; pvp: boolean }
export interface PendingHit { at: number; player: Id; seq: number; hit: number }
export interface SpawnerState { alive: boolean; readyAt: number; asked: boolean; ids: Id[] }

export interface ArenaState {
  active: boolean; mode: 'teams' | 'ffa'; phase: 'lobby' | 'countdown' | 'fight' | 'end'; round: number; until: number;
  scores: [number, number]; wins: Record<Id, number>; winner: 0 | 1 | 2; winnerId: Id | null; back: Record<Id, { x: number; y: number; z: number; hp: number; res: number }>;
}

export interface SimState {
  v: 1; tick: number; time: number; rng: number; nextId: number;
  hours: number; clock: boolean; weather: Weather; weatherUntil: number; lastBell: number;
  players: Record<Id, PlayerState>; monsters: Record<Id, MonsterState>; zones: Record<Id, ZoneState>; drops: Record<Id, DropState>;
  attacks: Record<Id, AttackState>; casts: Record<string, CastRecord>; pending: PendingHit[];
  /** Delayed spoken lines and effects. */ script: { at: number; player: Id | null; effect: GameEffect }[];
  spawners: Record<string, SpawnerState>; props: Record<string, 'open' | 'closed' | 'active' | 'idle'>;
  arena: ArenaState;
}

// ------------------------------------------------------------------ commands: client to host
export interface Aim { x: number; y: number; z: number; /** Unit direction. */ dx: number; dy: number; dz: number }
export type HitPart = 'body' | 'head' | 'back';
export type Resolve = 'hit' | 'block' | 'parry' | 'dodge' | 'perfect' | 'guardbreak';

export type SimCommand =
  | { t: 'join'; id: Id; profile: CharacterProfile; prog: Progress | null; host?: boolean; at?: { x: number; y: number; z: number; yaw: number; inside: boolean } }
  | { t: 'leave'; id: Id }
  | { t: 'move'; id: Id; x: number; y: number; z: number; yaw: number; pitch: number; vx: number; vy: number; vz: number; mv: number }
  /** Starts an action. `point` is the aimed spot on the ground, `target` the soft or hard lock. */
  | { t: 'cast'; id: Id; seq: number; action: string; charge: number; aim: Aim; point: { x: number; y: number; z: number }; target: Id | null }
  /** Ends an action early (dodge, stagger): host-run parts that have not happened yet are dropped. */
  | { t: 'cancel'; id: Id; seq: number }
  /** The attacker's client saw hit number `hit` of cast `seq` land. `n` counts projectiles or channel ticks. */
  | { t: 'hit'; id: Id; seq: number; hit: number; n: number; targets: { id: Id; part: HitPart; scale: number }[]; x: number; y: number; z: number }
  /** The victim's client decided how a monster's strike ended for its own character. */
  | { t: 'resolve'; id: Id; attack: Id; n: number; result: Resolve }
  | { t: 'guard'; id: Id; on: boolean }
  | { t: 'interact'; id: Id; target: string }
  | { t: 'revive'; id: Id; target: Id }
  | { t: 'talk'; id: Id; npc: string } | { t: 'choose'; id: Id; choice: string } | { t: 'closeTalk'; id: Id } | { t: 'closeShop'; id: Id }
  | { t: 'equip'; id: Id; uid: string } | { t: 'use'; id: Id; uid: string } | { t: 'quick'; id: Id; item: string } | { t: 'dropItem'; id: Id; uid: string }
  | { t: 'buy'; id: Id; uid: string } | { t: 'sell'; id: Id; uid: string }
  | { t: 'talent'; id: Id; talent: string } | { t: 'respec'; id: Id } | { t: 'staff'; id: Id; staff: StaffId }
  | { t: 'track'; id: Id; quest: string } | { t: 'travel'; id: Id; place: PlaceId } | { t: 'discover'; id: Id; place: PlaceId } | { t: 'respawn'; id: Id }
  | { t: 'fall'; id: Id; speed: number }
  /** Host only: the connection of this player is interrupted; its body waits, untouchable and unnoticed. */
  | { t: 'away'; id: Id; on: boolean }
  | { t: 'arena'; op: 'start' | 'stop'; mode?: 'teams' | 'ffa' } | { t: 'team'; id: Id; team: 0 | 1 | 2 }
  | { t: 'debug'; id: Id; op: 'teleport' | 'time' | 'weather' | 'spawn' | 'god' | 'item' | 'step' | 'level' | 'gold' | 'heal' | 'kill' | 'clear' | 'flag' | 'cooldowns' | 'points'; a?: string | number; b?: number; c?: number; n?: number };

// ------------------------------------------------------------------ events: host to clients
/** `to` limits an event to one player's client; without it everyone gets the event. */
export type SimEvent = { to?: Id } & (
  | { t: 'cast'; id: Id; seq: number; action: string; charge: number; aim: Aim; point: { x: number; y: number; z: number }; target: Id | null }
  | { t: 'reject'; seq: number; why: 'cooldown' | 'resource' | 'state' | 'locked' | 'target' }
  | { t: 'damage'; src: Id; dst: Id; amount: number; crit: boolean; element: Element; x: number; y: number; z: number; part: HitPart; how: 'hit' | 'block' | 'dot' | 'thorns' | 'reaction' | 'zone'; killed: boolean; knock: number; dx: number; dz: number; heavy: boolean }
  | { t: 'avoid'; dst: Id; src: Id; how: 'dodge' | 'perfect' | 'parry' | 'lucky' | 'immune' | 'absorb'; x: number; y: number; z: number }
  | { t: 'heal'; src: Id; dst: Id; amount: number }
  | { t: 'status'; dst: Id; id: StatusId; on: boolean; dur: number }
  | { t: 'reaction'; dst: Id; id: string; name: LText; x: number; y: number; z: number; radius: number }
  | { t: 'attack'; a: AttackState } | { t: 'lock'; id: Id; x: number; y: number; z: number; yaw: number; hitAt: number } | { t: 'fire'; id: Id; shots: ShotPath[] } | { t: 'cancelAttack'; id: Id }
  | { t: 'stagger'; id: Id; long: boolean } | { t: 'push'; id: Id; dx: number; dz: number; dist: number; up: number } | { t: 'pull'; id: Id; dx: number; dz: number; speed: number }
  | { t: 'spawn'; id: Id } | { t: 'aggro'; id: Id; target: Id } | { t: 'death'; id: Id; by: Id | null } | { t: 'howl'; id: Id } | { t: 'horn'; id: Id } | { t: 'phase'; id: Id; phase: number } | { t: 'boss'; id: Id; on: boolean }
  | { t: 'zone'; z: ZoneState } | { t: 'zoneEnd'; id: Id; def: string; x: number; y: number; z: number } | { t: 'pulse'; id: Id; def: string; x: number; y: number; z: number; at: { x: number; y: number; z: number } | null }
  | { t: 'effect'; id: Id; effect: string; target: Id | null; x: number; y: number; z: number }
  | { t: 'loot'; item: ItemInstance; count: number } | { t: 'gold'; n: number } | { t: 'xp'; n: number } | { t: 'level'; id: Id; level: number }
  | { t: 'quest'; quest: string; kind: 'start' | 'progress' | 'objective' | 'done'; obj?: string }
  | { t: 'say'; who: string; text: LText; seconds: number } | { t: 'info'; text: LText; warn?: boolean }
  | { t: 'place'; place: PlaceId } | { t: 'lore'; id: string } | { t: 'chest'; id: string }
  | { t: 'teleport'; x: number; y: number; z: number; yaw: number; inside: boolean; fade: boolean }
  | { t: 'prop'; id: string; state: 'open' | 'closed' | 'active' | 'idle' } | { t: 'cinematic'; id: string } | { t: 'sfx'; id: string; x?: number; y?: number; z?: number }
  | { t: 'bell'; n: number } | { t: 'downed'; id: Id } | { t: 'revived'; id: Id; by: Id | null } | { t: 'potion'; id: Id }
  | { t: 'swap'; id: Id; staff: StaffId } | { t: 'joined'; id: Id } | { t: 'left'; id: Id; name: string }
  | { t: 'arena'; phase: ArenaState['phase']; round: number; winner: 0 | 1 | 2; winnerId: Id | null }
);
export type SimEventOf<K extends SimEvent['t']> = Extract<SimEvent, { t: K }>;
