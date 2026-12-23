/**
 * Shared contracts between modules. Every module codes against these types and never reaches
 * into another module's internals. Units: metres, seconds, radians. Y is up.
 * A character with yaw 0 faces +Z; forward = (sin yaw, 0, cos yaw).
 */
import type { Object3D, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';

// ---------------------------------------------------------------- identity
export const RACES = ['human', 'elf', 'dwarf', 'halfling', 'orc'] as const;
export type RaceId = (typeof RACES)[number];
export const CLASSES = ['wizard', 'rogue', 'warrior', 'ranger', 'cleric', 'warlock'] as const;
export type ClassId = (typeof CLASSES)[number];
export type BodyType = 'm' | 'f';
export type Lang = 'hu' | 'en';
/** Bilingual text. Hungarian is the default language; both must always be filled in. */
export interface LText { hu: string; en: string }

export interface Appearance {
  race: RaceId;
  body: BodyType;
  /** Indices into the option lists of the character manifest. */
  skin: number; face: number; hair: number; hairColor: number; beard: number; eyes: number;
  /** Outfit colour variant. */
  dye: number;
}

export interface CharacterProfile {
  id: string;
  name: string;
  classId: ClassId;
  appearance: Appearance;
}

// ---------------------------------------------------------------- characters
/** Logical animation names. The character module maps these to real clips with fallbacks. */
export type AnimName =
  | 'idle' | 'idleCombat' | 'walk' | 'run' | 'sprint' | 'walkBack' | 'strafeL' | 'strafeR'
  | 'jump' | 'fall' | 'land' | 'dodge' | 'swim' | 'swimIdle' | 'crouchIdle' | 'crouchWalk'
  | 'slash1' | 'slash2' | 'slash3' | 'heavy' | 'stab1' | 'stab2' | 'stab3' | 'dualSpin'
  | 'blockIdle' | 'blockHit' | 'shieldBash'
  | 'bowDraw' | 'bowAim' | 'bowRelease'
  | 'cast1' | 'cast2' | 'castHeavy' | 'castUp' | 'channel'
  | 'hit' | 'stagger' | 'knockdown' | 'getUp' | 'death'
  | 'interact' | 'pickup' | 'talk' | 'sit' | 'cheer' | 'drink' | 'howl' | 'roar';

export type SocketName = 'handR' | 'handL' | 'back' | 'hip' | 'head' | 'chest';

export type WeaponModelId =
  | 'staff_ember' | 'staff_frost' | 'staff_storm' | 'staff_elder'
  | 'wand_grimoire' | 'staff_warlock' | 'daggers_iron' | 'daggers_shadow'
  | 'sword_iron' | 'sword_king' | 'shield_kite' | 'shield_round'
  | 'bow_ash' | 'bow_elven' | 'mace_blessed' | 'mace_sun'
  | 'club' | 'axe' | 'none';

export type MonsterId =
  | 'wolf' | 'direwolf' | 'bandit' | 'banditArcher' | 'drowned' | 'drownedKnight'
  | 'golem' | 'wraith' | 'spider' | 'drownedKing';

export interface PlayOpts {
  /** Seconds of cross-fade. */ fade?: number;
  /** Playback speed multiplier. */ speed?: number;
  /** Fit the clip to this duration (overrides speed). */ duration?: number;
  loop?: boolean;
  /** 'upper' blends only the upper body so the legs keep walking. */ layer?: 'full' | 'upper';
}

export interface LocomotionState {
  /** Velocity in the character's local frame, m/s: +z forward, +x to the character's right. */
  forward: number; right: number;
  vertical: number;
  grounded: boolean; swimming: boolean; crouching: boolean; combat: boolean;
}

/** A visible, animated character (player, NPC or monster). Pure presentation, no game rules. */
export interface CharacterView {
  readonly root: Object3D;
  /** Standing height in metres, already including race scaling. */
  readonly height: number;
  setLocomotion(s: LocomotionState): void;
  /** Plays a one-shot (or looping) action. Resolves when it ends or is interrupted. */
  play(name: AnimName, opts?: PlayOpts): Promise<void>;
  stopAction(fade?: number): void;
  isPlaying(name?: AnimName): boolean;
  setWeapon(main: WeaponModelId, off?: WeaponModelId): void;
  setWeaponDrawn(drawn: boolean): void;
  socket(name: SocketName): Object3D;
  /** World position of the weapon tip / staff crystal / bow nock, for VFX. */
  weaponTip(out: Vector3): Vector3;
  setAppearance?(a: Appearance, classId: ClassId): Promise<void>;
  /** Head tracking target in world space, or null. */
  lookAt(target: Vector3 | null): void;
  /** 0..1 hit flash, dissolve (death), ghost (stealth). */
  setEffect(kind: 'flash' | 'dissolve' | 'stealth' | 'frozen' | 'burning', amount: number): void;
  /** LOD hint: distance to the camera. */
  update(dt: number, cameraDistance: number): void;
  dispose(): void;
}

export interface CharacterFactory {
  preload(onProgress?: (f: number) => void): Promise<void>;
  createPlayer(a: Appearance, classId: ClassId): Promise<CharacterView>;
  createNpc(look: string): Promise<CharacterView>;
  createMonster(id: MonsterId): Promise<CharacterView>;
}

// ---------------------------------------------------------------- world
export type PlaceId =
  | 'mereford' | 'castle' | 'whisperwood' | 'caerVael' | 'banditCamp' | 'crypt' | 'arena' | 'lake';

export interface Place { id: PlaceId; name: LText; x: number; z: number; radius: number }

/** Named points the world guarantees to exist and to be reachable on foot. */
export interface WorldMarker { id: string; x: number; y: number; z: number; yaw: number }

export type ColliderDesc =
  | { kind: 'box'; x: number; y: number; z: number; hx: number; hy: number; hz: number; qx: number; qy: number; qz: number; qw: number }
  | { kind: 'cylinder'; x: number; y: number; z: number; radius: number; halfHeight: number }
  | { kind: 'sphere'; x: number; y: number; z: number; radius: number }
  | { kind: 'trimesh'; vertices: Float32Array; indices: Uint32Array };

export type Weather = 'clear' | 'cloudy' | 'fog' | 'rain' | 'storm';
export type SurfaceKind = 'grass' | 'dirt' | 'stone' | 'wood' | 'sand' | 'water' | 'snow';

export interface WorldApi {
  readonly size: number;
  readonly waterLevel: number;
  readonly places: readonly Place[];
  load(onProgress: (f: number, label: LText) => void): Promise<void>;
  /** Terrain height, independent of buildings. Deterministic; works before load(). */
  heightAt(x: number, z: number): number;
  normalAt(x: number, z: number, out: Vector3): Vector3;
  surfaceAt(x: number, z: number): SurfaceKind;
  marker(id: string): WorldMarker;
  markers(prefix: string): WorldMarker[];
  colliders(): readonly ColliderDesc[];
  /** Square height grid for the physics heightfield. */
  heightfield(): { n: number; size: number; heights: Float32Array };
  /** Hours, 0..24. */
  setTime(hours: number): void;
  setWeather(w: Weather, transitionSeconds?: number): void;
  /** Switches lighting/fog/ambience when the camera is inside the crypt. */
  setInterior(kind: 'none' | 'crypt'): void;
  update(dt: number, camera: PerspectiveCamera, focus: Vector3): void;
  /** Animated props by id, e.g. 'castle_gate', 'crypt_door', 'chest_03', 'bell'. */
  setProp(id: string, state: 'open' | 'closed' | 'active' | 'idle'): void;
}

// ---------------------------------------------------------------- rendering
export type QualityLevel = 'low' | 'medium' | 'high' | 'ultra';
export interface QualityConfig {
  level: QualityLevel;
  pixelRatio: number;
  shadows: boolean; shadowMapSize: number; shadowCascades: number; shadowDistance: number;
  ao: boolean; bloom: boolean; godrays: boolean; dof: boolean; motionBlur: boolean; smaa: boolean;
  volumetricClouds: boolean; reflections: 'none' | 'sky' | 'planar';
  viewDistance: number; grassDistance: number; grassDensity: number; treeDensity: number;
  textureSize: 1024 | 2048; particles: number;
}

export interface RenderApi {
  readonly renderer: WebGLRenderer;
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  setQuality(q: QualityConfig): void;
  render(dt: number): void;
  resize(): void;
  /** Short full-screen effects. */
  flash(color: number, strength: number, seconds: number): void;
  setLowHealth(amount: number): void;
  /** Measured frames per second, smoothed. */
  readonly fps: number;
}

export type VfxId =
  | 'fireball' | 'fireExplosion' | 'frostLance' | 'frostNova' | 'chainLightning' | 'meteor' | 'arcaneShield' | 'blink'
  | 'slashTrail' | 'daggerTrail' | 'smokeBomb' | 'poison' | 'shadowStep'
  | 'shieldWave' | 'groundSlam' | 'warCry'
  | 'arrow' | 'arrowFire' | 'arrowRain' | 'rootTrap'
  | 'holyLight' | 'heal' | 'sanctuary' | 'smite'
  | 'shadowBolt' | 'soulDrain' | 'curse' | 'voidRift' | 'summon'
  | 'hitSpark' | 'hitMagic' | 'blockSpark' | 'dust' | 'splash' | 'levelUp' | 'pickup' | 'death' | 'bossWave' | 'telegraph';

export interface VfxHandle {
  setPosition(p: Vector3): void;
  setTarget?(p: Vector3): void;
  /** Lets the effect finish gracefully. */
  stop(): void;
}
export interface VfxApi {
  spawn(id: VfxId, at: Vector3, opts?: { dir?: Vector3; target?: Vector3; scale?: number; color?: number; duration?: number; follow?: Object3D }): VfxHandle;
  update(dt: number, camera: PerspectiveCamera): void;
}

// ---------------------------------------------------------------- audio
export interface AudioApi {
  unlock(): Promise<void>;
  sfx(id: string, opts?: { at?: Vector3; volume?: number; rate?: number }): void;
  loop(id: string, opts?: { at?: Vector3; volume?: number }): { stop(fade?: number): void; setVolume(v: number): void };
  music(state: 'menu' | 'explore' | 'village' | 'forest' | 'combat' | 'boss' | 'crypt' | 'arena' | 'victory' | 'none'): void;
  ambience(state: { place: PlaceId | 'wild'; night: number; rain: number; wind: number; interior: boolean }): void;
  setVolumes(v: { master: number; music: number; sfx: number; ambience: number }): void;
  setListener(position: Vector3, forward: Vector3): void;
}
