/**
 * Type vocabulary of the game data. Everything under src/data is plain, serialisable data plus a few pure
 * functions; it is shared by the host simulation and by every client, so both always agree on the rules.
 */
import type {
  AnimName, ClassId, LText, MonsterId, PlaceId, RaceId, VfxId, WeaponModelId,
} from '../core/contracts';
import type { ItemSlot, Rarity } from '../core/ui-contracts';

/** Short constructor for bilingual text, Hungarian first. */
export const T = (hu: string, en: string): LText => ({ hu, en });

export type Element = 'physical' | 'fire' | 'frost' | 'storm' | 'arcane' | 'holy' | 'shadow' | 'nature';

export type StatusId =
  // harmful
  | 'burn' | 'chill' | 'frozen' | 'shock' | 'poison' | 'bleed' | 'root' | 'slow' | 'stun' | 'lifted' | 'grabbed'
  | 'webbed' | 'weak' | 'vulnerable' | 'mark' | 'curse' | 'fear' | 'blind' | 'arcaneMark' | 'whisper'
  // helpful
  | 'regen' | 'sanctuary' | 'warcry' | 'stealth' | 'haste' | 'absorb' | 'unstoppable' | 'stoneskin' | 'opening'
  | 'poisonBlades' | 'elderFlow' | 'tempest' | 'banner' | 'volley' | 'daybreak' | 'nightPact' | 'lucky' | 'moonsight'
  | 'bloodroar' | 'staffRhythm' | 'riposte' | 'steady' | 'empower' | 'secondWind' | 'howl' | 'guardUp' | 'ethereal' | 'enraged';

export interface StatusDef {
  id: StatusId; name: LText; icon: string; bad: boolean; maxStacks: number;
  /** Seconds between ticks for damage or healing over time. */ tick?: number;
  element?: Element;
  /** Movement speed multiplier for one stack (applied once per stack). */ slow?: number;
  /** Takes control away from the victim. */ cc?: 'hard' | 'root';
}

export interface StatusApply {
  id: StatusId; dur: number; stacks?: number;
  /** Damage or healing per tick, as a multiple of attack power (per stack). */ power?: number;
  chance?: number;
}

// ------------------------------------------------------------------ player actions
export type ActionSlot = 'light' | 'heavy' | 'defense' | 'a1' | 'a2' | 'a3' | 'a4' | 'ult' | 'race' | 'dodge';
export const ABILITY_SLOTS = ['a1', 'a2', 'a3', 'a4', 'ult', 'race'] as const;
export type StaffId = 'ember' | 'frost' | 'storm' | 'elder';
export const STAFFS: readonly StaffId[] = ['ember', 'frost', 'storm', 'elder'];

interface HitBase {
  /** Seconds after the action starts. */ at: number;
  /** Damage as a multiple of attack power. */ coef: number;
  element: Element;
  /** Damage to the target's balance; when it runs out the target staggers. */ poise: number;
  /** Metres of push-back. */ knock?: number;
  status?: StatusApply[];
  /** Added critical chance, 0..1. */ crit?: number;
  /** Resource gained per target hit (at most three targets count). */ gain?: number;
  vfx?: VfxId;
}
/** Swing in front of the character. Detected by the attacker's client. */
export interface MeleeHit extends HitBase { kind: 'melee'; range: number; arc: number; max: number }
/** Moving projectile. Simulated by the attacker's client; others see a cosmetic copy. */
export interface ProjectileHit extends HitBase {
  kind: 'projectile'; speed: number; gravity: number; radius: number; life: number;
  pierce?: number; homing?: number; count?: number; spread?: number;
  explode?: { radius: number; coef: number }; impact?: VfxId; look: VfxId; scale?: number; color?: number;
  /** Bounces to further targets after the first hit. */ bounce?: number;
}
/** Immediate strike on the aimed target that jumps to others nearby. */
export interface BoltHit extends HitBase { kind: 'bolt'; range: number; chain: number; hop: number; falloff: number }
/** Area strike around the caster or around the aimed point. */
export interface NovaHit extends HitBase { kind: 'nova'; radius: number; where: 'self' | 'aim' | 'front'; range?: number }
/** Persistent area; it lives in the host simulation. */
export interface ZoneHit { kind: 'zone'; at: number; zone: string; where: 'self' | 'aim' | 'front'; range?: number }
/** Rule implemented in the host (heals, buffs, summons, multi-target finishers). */
export interface EffectHit { kind: 'effect'; at: number; effect: string }
export type HitDef = MeleeHit | ProjectileHit | BoltHit | NovaHit | ZoneHit | EffectHit;

export interface MotionDef {
  kind: 'dash' | 'blink' | 'leap'; dist: number; from: number; to: number;
  dir: 'move' | 'aim' | 'back' | 'target'; iframes?: [number, number];
}

export interface GuardDef {
  /** Seconds at the start in which a hit counts as perfectly timed. */ parry: number;
  /** Fraction of damage removed by a normal block. */ reduce: number;
  /** Frontal arc in radians that is protected. */ arc: number;
  /** Stamina or resource lost per blocked hit, per point of monster poise damage. */ drain: number;
  drainKind: 'stamina' | 'resource';
  /** For stances that end by themselves. */ maxTime?: number;
}

export interface CastFx { id: VfxId; at: number; where: 'hand' | 'self' | 'front' | 'aim' | 'follow'; scale?: number; color?: number; dur?: number }

export interface ActionDef {
  id: string; slot: ActionSlot; name: LText; desc: LText; icon: string; family: Element;
  /** Resource cost; stamina costs are listed separately. */ cost: number; stamina?: number;
  cooldown: number;
  anim: AnimName; layer: 'full' | 'upper';
  /** Length of the action, the moment the next action may begin, and the moment a dodge may interrupt. */
  dur: number; next: number; dodgeAt: number;
  /** Walking speed factor while the action runs. */ move: number;
  lunge?: { dist: number; from: number; to: number };
  motion?: MotionDef;
  hits: HitDef[];
  charge?: { full: number; min: number; max: number; hold: AnimName; move: number };
  /** Repeats `hits` every `tick` seconds while the key is held. */
  channel?: { tick: number; max: number; costPerTick: number };
  guard?: GuardDef;
  fx?: CastFx[]; sfx?: { id: string; at: number }[];
  /** Camera trauma on a successful hit, 0..1, and hit-stop in seconds. */ shake?: number; stop?: number;
  /** The strike needs a target (soft lock or hard lock) within this range. */ needTarget?: number;
  unlock: number;
  /** Damage multiplier against players in the arena. */ pvp?: number;
  tags?: string[];
}

export interface TalentDef {
  id: string; name: LText; desc: LText; icon: string; maxRank: number; requires: string[]; col: number; row: number;
  /** Static change to an action. Must be pure: it receives a private copy. */
  mod?: (a: ActionDef, rank: number) => void;
}

export interface ResourceDef { id: 'mana' | 'energy' | 'rage' | 'focus' | 'faith' | 'souls'; name: LText; max: number; start: number; regen: number; regenIdle: number; color: number }

export interface ClassDef {
  id: ClassId; name: LText; desc: LText; icon: string; resource: ResourceDef;
  hp: number; hpPerLevel: number; armor: number; stamina: number; speed: number; crit: number;
  weapon: { main: WeaponModelId; off: WeaponModelId };
  crosshair: 'dot' | 'bow' | 'magic';
  /** Light attack chain, in order. For the wizard each staff has its own. */
  light: string[]; heavy: string; defense: string; abilities: [string, string, string, string]; ult: string;
  staffs?: Record<StaffId, { light: string[]; heavy: string; abilities: [string, string, string, string]; ult: string; model: WeaponModelId; level: number; name: LText; color: number }>;
  actions: ActionDef[]; talents: TalentDef[];
  armorKind: 'cloth' | 'leather' | 'plate';
}

export interface RaceDef {
  id: RaceId; name: LText; desc: LText;
  passive: { name: LText; desc: LText; icon: string };
  active: ActionDef;
  hpMul: number; staminaMul: number; speedMul: number; armor: number;
  /** Multiplier on how far monsters notice this character. */ noise: number;
  scale: number;
}

// ------------------------------------------------------------------ monsters
export type AttackShape =
  | { kind: 'cone'; range: number; arc: number }
  | { kind: 'circle'; radius: number; ahead: number }
  | { kind: 'line'; length: number; width: number }
  | { kind: 'ring'; speed: number; max: number; band: number }
  | { kind: 'projectile'; speed: number; gravity: number; radius: number; life: number; look: VfxId; count?: number; spread?: number; homing?: number }
  /** Circles on the ground under or around the victims. */
  | { kind: 'pools'; radius: number; count: number; spread: number; stagger: number };

export interface MonsterAttackDef {
  id: string; anim: AnimName;
  /** Seconds: wind-up until the strike, moment the aim freezes (fraction of wind-up), pause afterwards. */
  windup: number; lock: number; recover: number;
  shape: AttackShape;
  /** Damage as a multiple of the monster's attack power. */ coef: number;
  element: Element; poise: number; knock?: number; status?: StatusApply[];
  min: number; max: number; cooldown: number; weight: number;
  blockable: boolean; parryable: boolean;
  /** Metres moved toward the target during the strike. */ lunge?: number;
  /** How the danger is shown. */ tell: 'flash' | 'red' | 'ground';
  /** Follow-up attack started immediately after the strike. */ then?: string; thenChance?: number;
  /** Only in these boss phases. */ phases?: number[];
  ranged?: boolean; sfx?: string; vfx?: VfxId; yell?: boolean;
}

export type BrainId = 'wolf' | 'spider' | 'bandit' | 'archer' | 'drowned' | 'knight' | 'wraith' | 'golem' | 'king' | 'shade' | 'decoy';

export interface MonsterDef {
  id: string; view: MonsterId; name: LText; brain: BrainId;
  hp: number; atk: number; speed: number; run: number; turn: number;
  radius: number; height: number; scale: number; poise: number;
  sight: number; hearing: number; leash: number;
  xp: number; gold: [number, number]; loot: string;
  resist: Partial<Record<Element, number>>;
  /** 1 = full crowd control, 0 = immune. */ cc: number;
  undead?: boolean; elite?: boolean; boss?: boolean; swims?: boolean;
  attacks: MonsterAttackDef[];
  weapon?: [WeaponModelId, WeaponModelId];
  /** A person with an own face: the body is made with `createNpc(look)` instead of the model of `view`. */ look?: string;
}

// ------------------------------------------------------------------ items
export type StatId =
  | 'power' | 'hp' | 'armor' | 'crit' | 'critDmg' | 'haste' | 'leech' | 'resRegen' | 'cdr' | 'speed' | 'stamina'
  | 'fire' | 'frost' | 'storm' | 'arcane' | 'holy' | 'shadow' | 'nature' | 'physical' | 'poise' | 'heal' | 'gold' | 'xp' | 'thorns' | 'dodge';

export interface AffixDef { id: string; stat: StatId; name: LText; min: number; max: number; perLevel?: number; slots: ItemSlot[]; pct: boolean; weight: number }

export interface ItemDef {
  id: string; slot: ItemSlot; name: LText; desc: LText; icon: string; value: number; classes?: ClassId[];
  weapon?: { main: WeaponModelId; off?: WeaponModelId; staff?: StaffId };
  /** Relative strength of the slot's main stat. */ base?: number;
  stack?: number;
  /** Fixed affixes and special rule of a unique item. */ unique?: { id: string; text: LText; affixes: [string, number][] };
  use?: { heal?: number; res?: number; status?: StatusApply[]; cooldown: number };
  rarity?: Rarity; minLevel?: number;
}

export interface ItemInstance { uid: string; def: string; level: number; rarity: Rarity; affixes: [string, number][]; up: number; count: number }

// ------------------------------------------------------------------ places, quests, dialogue
/** A position: a world marker when it exists, otherwise an offset from the centre of a place. */
export interface Spot { marker?: string; alt?: string[]; place: PlaceId; dx: number; dz: number; yaw?: number; interior?: boolean }

export type Cond =
  | { quest: string; state: 'none' | 'active' | 'done' }
  | { obj: string; done: boolean }
  | { flag: string; is?: boolean }
  | { race: RaceId } | { class: ClassId } | { night: boolean } | { level: number } | { item: string; n?: number } | { gold: number }
  | { all: Cond[] } | { any: Cond[] } | { not: Cond };

export type GameEffect =
  | { do: 'startQuest'; quest: string }
  | { do: 'objective'; id: string }
  | { do: 'flag'; id: string; value?: boolean }
  | { do: 'item'; id: string; n?: number; rarity?: Rarity; level?: number }
  | { do: 'take'; id: string; n?: number }
  | { do: 'gold'; n: number } | { do: 'xp'; n: number }
  | { do: 'shop'; id: string } | { do: 'heal' }
  | { do: 'spawn'; group: string }
  | { do: 'prop'; id: string; state: 'open' | 'closed' | 'active' | 'idle' }
  | { do: 'say'; who: string; text: LText; seconds: number }
  | { do: 'time'; hours: number } | { do: 'weather'; w: 'clear' | 'cloudy' | 'fog' | 'rain' | 'storm' }
  | { do: 'teleport'; to: Spot }
  | { do: 'cinematic'; id: string }
  | { do: 'sfx'; id: string };

export interface DialogueChoice { id: string; text: LText; kind: 'talk' | 'quest' | 'shop' | 'leave'; if?: Cond; to?: string; effects?: GameEffect[] }
export interface DialogueNode { text: LText; variants?: { if: Cond; text: LText }[]; speaker?: string; effects?: GameEffect[]; choices: DialogueChoice[] }
export interface NpcDef {
  id: string; name: LText; title: LText; look: string; portrait: string; spot: Spot;
  anim?: AnimName; show?: Cond;
  /** First matching entry opens the conversation. */ entry: { if?: Cond; node: string }[];
  nodes: Record<string, DialogueNode>;
  /** Short lines spoken when a player walks by. */ barks?: { if?: Cond; text: LText }[];
}

export interface ObjectiveDef {
  id: string; text: LText; kind: 'talk' | 'kill' | 'collect' | 'reach' | 'interact' | 'flag';
  /** Npc id, monster def ids, item id, place spot or interactable ids, depending on the kind. */ target: string[];
  count: number; at?: Spot; radius?: number;
  /** Only becomes active when these objectives are done. */ after?: string[];
  onDone?: GameEffect[];
  /** Encounter that must exist while the objective is active. */ spawn?: string;
  /** Kills only count from this spawn group. */ group?: string;
}
export interface QuestDef {
  id: string; main: boolean; chapter?: number; name: LText; desc: LText;
  /** Journal text once finished. */ epilogue: LText;
  requires?: Cond; auto?: boolean; objectives: ObjectiveDef[];
  rewards: { xp: number; gold: number; items: { id: string; rarity?: Rarity }[] };
  onStart?: GameEffect[]; onDone?: GameEffect[]; level: number;
}

export interface InteractDef {
  id: string; kind: 'chest' | 'lore' | 'shrine' | 'object' | 'door' | 'travel'; spot: Spot; text: LText; radius?: number;
  show?: Cond; if?: Cond; deny?: LText; repeat?: boolean; prop?: string; tier?: number; hold?: number;
  effects?: GameEffect[]; lore?: string;
}

export interface SpawnDef {
  id: string; spot: Spot; radius: number; units: { def: string; n: number; perPlayer?: number }[]; level: number;
  /** Seconds until the group returns after being defeated; 0 = never on its own. */ respawn: number;
  show?: Cond; leash?: number; patrol?: number; ambush?: number;
  /** Factor on the damage they deal; below 1 for the first fights of the story. */ dmg?: number;
}
export interface LoreDef { id: string; title: LText; author: LText; text: LText }
export interface ShopDef { id: string; name: LText; stock: { item?: string; gen?: ItemSlot; rarity?: Rarity; markup?: number }[]; upgrades?: boolean; buys: boolean }
