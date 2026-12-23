/** Boundary between game logic and interface. The game writes UiState; the UI calls UiActions. */
import type { CharacterProfile, ClassId, LText, PlaceId, QualityLevel, Appearance } from './contracts';

export type Screen =
  | 'loading' | 'title' | 'characters' | 'creator' | 'multiplayer' | 'lobby' | 'settings' | 'credits' | 'game';
export type Panel = 'none' | 'pause' | 'inventory' | 'skills' | 'journal' | 'map' | 'dialogue' | 'shop' | 'settings' | 'death' | 'arenaResult';
export type Rarity = 'common' | 'fine' | 'rare' | 'epic' | 'legendary';
export type ItemSlot = 'weapon' | 'offhand' | 'head' | 'chest' | 'hands' | 'feet' | 'ring' | 'amulet' | 'consumable' | 'quest' | 'material';

export interface UiItem {
  uid: string; defId: string; name: LText; desc: LText; slot: ItemSlot; rarity: Rarity; icon: string;
  level: number; count: number; value: number; classes?: ClassId[];
  stats: { label: LText; value: string }[];
  equipped: boolean; usable: boolean;
}
export interface UiAbility {
  id: string; key: string; name: LText; desc: LText; icon: string;
  /** Seconds left / total. */ cooldown: number; cooldownMax: number;
  cost: number; affordable: boolean; unlocked: boolean; unlockLevel: number; rank: number; maxRank: number;
}
export interface UiTalent { id: string; name: LText; desc: LText; icon: string; rank: number; maxRank: number; requires: string[]; col: number; row: number; available: boolean }
export interface UiQuest {
  id: string; name: LText; desc: LText; main: boolean; state: 'active' | 'done'; tracked: boolean;
  objectives: { text: LText; count: number; total: number; done: boolean }[];
  rewards: { xp: number; gold: number; items: { name: LText; rarity: Rarity; icon: string }[] };
}
export interface UiPlayer {
  id: string; name: string; classId: ClassId; level: number; hp: number; hpMax: number; host: boolean; self: boolean; ready: boolean; ping: number; team: 0 | 1 | 2; alive: boolean;
}
export interface UiMapPin { id: string; kind: 'self' | 'ally' | 'quest' | 'enemy' | 'npc' | 'shop' | 'travel' | 'place'; x: number; z: number; yaw?: number; label?: LText; discovered?: boolean }
export interface UiDialogue { speaker: LText; portrait: string; text: LText; choices: { id: string; text: LText; kind: 'talk' | 'quest' | 'shop' | 'leave' }[] }

export interface UiSettings {
  lang: 'hu' | 'en'; quality: QualityLevel | 'auto'; renderScale: number; fov: number; mouse: number; invertY: boolean;
  master: number; music: number; sfx: number; ambience: number; subtitles: boolean; cameraShake: number; uiScale: number;
  showFps: boolean; reducedMotion: boolean; keys: Record<string, string>;
}

/** Plain data snapshot. The UI module turns it into signals; the game calls `patch` with changed fields only. */
export interface UiState {
  screen: Screen; panel: Panel;
  loading: { progress: number; label: LText };
  profiles: (CharacterProfile & { level: number; place: LText; playedSeconds: number })[];
  hud: {
    hp: number; hpMax: number; mana: number; manaMax: number; stamina: number; staminaMax: number;
    /** 'mana' | 'energy' | 'rage' | 'focus' | 'faith' | 'souls' */ resource: string;
    level: number; xp: number; xpMax: number; gold: number; potions: number;
    abilities: UiAbility[]; buffs: { id: string; icon: string; name: LText; seconds: number; bad: boolean }[];
    target: { name: LText; level: number; hp: number; hpMax: number; elite: boolean } | null;
    boss: { name: LText; title: LText; hp: number; hpMax: number; phase: number; phases: number } | null;
    crosshair: 'none' | 'dot' | 'bow' | 'magic'; charge: number; lockedOn: boolean;
    interact: { key: string; text: LText } | null;
    heading: number; time: number; place: LText; fps: number; inCombat: boolean;
  };
  party: UiPlayer[];
  room: { code: string; status: 'idle' | 'hosting' | 'joining' | 'connected' | 'error'; error: LText | null; mode: 'coop' | 'arena' };
  arena: { active: boolean; round: number; scores: [number, number]; seconds: number; phase: 'lobby' | 'countdown' | 'fight' | 'end'; winner: 0 | 1 | 2 } ;
  inventory: UiItem[]; stats: { label: LText; value: string; hint: LText }[];
  skillPoints: number; talents: UiTalent[];
  quests: UiQuest[]; pins: UiMapPin[]; places: { id: PlaceId; name: LText; x: number; z: number; discovered: boolean }[];
  dialogue: UiDialogue | null;
  shop: { name: LText; items: (UiItem & { price: number })[] } | null;
  settings: UiSettings;
}

export type UiToast =
  | { kind: 'item'; item: Pick<UiItem, 'name' | 'rarity' | 'icon'>; count: number }
  | { kind: 'quest'; title: LText; text: LText }
  | { kind: 'place'; name: LText }
  | { kind: 'level'; level: number }
  | { kind: 'info' | 'warn'; text: LText };

export interface UiApi {
  patch(p: { [K in keyof UiState]?: UiState[K] extends readonly unknown[] | null ? UiState[K] : UiState[K] extends object ? Partial<UiState[K]> : UiState[K] }): void;
  toast(t: UiToast): void;
  /** Screen-space floating combat text; x, y in CSS pixels. */
  floatText(x: number, y: number, text: string, kind: 'damage' | 'crit' | 'heal' | 'taken' | 'xp' | 'miss'): void;
  subtitle(speaker: LText, text: LText, seconds: number): void;
  chat(from: string, text: string): void;
  /** Element that hosts the 3D preview in the creator (transparent area). */
  readonly previewRect: () => DOMRect | null;
  /** True while a panel wants the mouse cursor. */
  wantsCursor(): boolean;
}

export interface UiActions {
  navigate(s: Screen): void; openPanel(p: Panel): void;
  createCharacter(name: string, classId: ClassId, a: Appearance): void;
  previewCharacter(classId: ClassId, a: Appearance): void; rotatePreview(dx: number): void; zoomPreview(d: number): void;
  play(profileId: string): void; deleteCharacter(profileId: string): void;
  host(mode: 'coop' | 'arena'): void; join(code: string): void; leaveRoom(): void; setReady(r: boolean): void; setTeam(t: 0 | 1 | 2): void; startRoom(): void;
  equip(uid: string): void; use(uid: string): void; drop(uid: string): void; buy(uid: string): void; sell(uid: string): void;
  learnTalent(id: string): void; trackQuest(id: string): void; choose(choiceId: string): void; travel(place: PlaceId): void;
  setSettings(s: Partial<UiSettings>): void; sendChat(text: string): void; respawn(): void; quitToTitle(): void;
  sound(id: 'hover' | 'click' | 'open' | 'close' | 'equip' | 'error' | 'confirm'): void;
}
