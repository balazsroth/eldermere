/**
 * Every sound id the audio engine knows. Gameplay calls `audio.sfx(id)` / `audio.loop(id)` with these.
 * An unknown id is safe (one console warning, silence). Every one-shot has several variations and a small
 * random pitch built in, so callers never need to randomise. See README.md.
 */
import type { ClassId, SurfaceKind, VfxId, BodyType, MonsterId } from '../core/contracts';

/** One-shots: `audio.sfx(id, { at?, volume?, rate? })`. */
export const SFX_IDS = [
  // movement (footsteps: see footstepId())
  'step_grass', 'step_dirt', 'step_stone', 'step_wood', 'step_sand', 'step_water', 'step_snow',
  'cloth_move', 'armor_move', 'jump', 'land', 'land_heavy', 'dodge', 'swim_stroke', 'splash_small', 'splash_big',

  // melee
  'sword_draw', 'sword_sheathe', 'sword_swing', 'sword_swing_heavy', 'dagger_swing', 'mace_swing', 'club_swing',
  'hit_flesh', 'hit_armor', 'hit_stone', 'hit_wood', 'dagger_stab', 'backstab', 'mace_hit',
  'shield_block', 'shield_parry', 'shield_bash',

  // bow
  'bow_draw', 'bow_release', 'arrow_flyby', 'arrow_hit_flesh', 'arrow_hit_wood', 'arrow_hit_stone',

  // spell families (travel loops are in LOOP_IDS)
  'fire_cast', 'fire_impact', 'frost_cast', 'frost_impact', 'lightning_cast', 'lightning_impact',
  'arcane_cast', 'arcane_impact', 'holy_cast', 'holy_impact', 'shadow_cast', 'shadow_impact',
  'nature_cast', 'nature_impact', 'hit_magic', 'spell_fizzle',

  // individual abilities
  'meteor_fall', 'meteor_impact', 'fire_explosion', 'frost_nova', 'chain_lightning', 'arcane_shield', 'blink',
  'smoke_bomb', 'poison', 'shadow_step', 'shield_wave', 'ground_slam', 'war_cry_m', 'war_cry_f', 'arrow_fire',
  'arrow_rain', 'root_trap', 'sanctuary', 'smite', 'soul_drain', 'curse', 'void_rift', 'summon', 'telegraph', 'boss_wave',

  // support, items, interaction
  'heal', 'buff', 'debuff', 'potion_drink', 'item_pickup', 'loot_rare', 'gold', 'equip_weapon', 'equip_armor',
  'chest_open', 'door_open', 'door_close', 'door_locked', 'gate_open', 'stone_door', 'lever',
  'bell_big', 'bell_drowned', 'shrine_activate', 'seal_obtain', 'page_turn', 'fire_ignite',

  // monsters
  'wolf_growl', 'wolf_howl', 'wolf_attack', 'wolf_hurt', 'wolf_death',
  'spider_hiss', 'spider_skitter', 'spider_attack', 'spider_hurt', 'spider_death',
  'bandit_alert', 'bandit_attack', 'bandit_hurt', 'bandit_death',
  'drowned_moan', 'drowned_attack', 'drowned_hurt', 'drowned_death',
  'wraith_whisper', 'wraith_attack', 'wraith_hurt', 'wraith_death',
  'golem_idle', 'golem_step', 'golem_attack', 'golem_hurt', 'golem_death',
  'king_roar', 'king_attack', 'king_hurt', 'king_death',

  // player voice
  'effort_m', 'effort_f', 'hurt_m', 'hurt_f', 'death_m', 'death_f',

  // progress
  'level_up', 'quest_accept', 'quest_update', 'quest_complete', 'place_discovered',

  // interface (also accepted without the ui_ prefix, matching UiActions.sound)
  'ui_hover', 'ui_click', 'ui_open', 'ui_close', 'ui_equip', 'ui_error', 'ui_confirm', 'chat_message',

  // arena
  'arena_tick', 'arena_go', 'arena_win', 'arena_lose',
] as const;
export type SfxId = (typeof SFX_IDS)[number];

/**
 * Looping sounds: `const h = audio.loop(id, { at?, volume? }); h.stop(fadeSeconds)`.
 * For loops the `at` vector is followed live: pass the projectile's own position and the sound travels with it
 * (pass `pos.clone()` if the vector is a scratch value that gets reused).
 */
export const LOOP_IDS = [
  'fire_travel', 'frost_travel', 'lightning_travel', 'arcane_travel', 'holy_travel', 'shadow_travel', 'nature_travel',
  'channel', 'campfire', 'torch', 'burning', 'sanctuary_loop', 'void_rift_loop', 'soul_drain_loop', 'poison_cloud',
  'swim_loop', 'fountain', 'waterfall', 'seal_hum', 'heartbeat', 'wraith_loop', 'golem_loop',
] as const;
export type LoopId = (typeof LOOP_IDS)[number];

export type SpellFamily = 'fire' | 'frost' | 'lightning' | 'arcane' | 'holy' | 'shadow' | 'nature';

export const footstepId = (s: SurfaceKind): SfxId => `step_${s}`;
export const spellCastId = (f: SpellFamily): SfxId => `${f}_cast`;
export const spellImpactId = (f: SpellFamily): SfxId => `${f}_impact`;
export const spellTravelId = (f: SpellFamily): LoopId => `${f}_travel`;
export const effortId = (b: BodyType): SfxId => `effort_${b}`;
export const hurtId = (b: BodyType): SfxId => `hurt_${b}`;
export const deathId = (b: BodyType): SfxId => `death_${b}`;
export const warCryId = (b: BodyType): SfxId => `war_cry_${b}`;

/** Basic-attack swing per class (ranger uses bow_release, casters use their spell's cast id). */
export const CLASS_SWING: Record<ClassId, SfxId> = {
  wizard: 'arcane_cast', rogue: 'dagger_swing', warrior: 'sword_swing', ranger: 'bow_release',
  cleric: 'mace_swing', warlock: 'shadow_cast',
};

/** The sound that belongs to the moment a visual effect is spawned. */
export const VFX_SFX: Record<VfxId, SfxId> = {
  fireball: 'fire_cast', fireExplosion: 'fire_explosion', frostLance: 'frost_cast', frostNova: 'frost_nova',
  chainLightning: 'chain_lightning', meteor: 'meteor_fall', arcaneShield: 'arcane_shield', blink: 'blink',
  slashTrail: 'sword_swing', daggerTrail: 'dagger_swing', smokeBomb: 'smoke_bomb', poison: 'poison',
  shadowStep: 'shadow_step', shieldWave: 'shield_wave', groundSlam: 'ground_slam', warCry: 'war_cry_m',
  arrow: 'bow_release', arrowFire: 'arrow_fire', arrowRain: 'arrow_rain', rootTrap: 'root_trap',
  holyLight: 'holy_cast', heal: 'heal', sanctuary: 'sanctuary', smite: 'smite', shadowBolt: 'shadow_cast',
  soulDrain: 'soul_drain', curse: 'curse', voidRift: 'void_rift', summon: 'summon', hitSpark: 'hit_armor',
  hitMagic: 'hit_magic', blockSpark: 'shield_block', dust: 'land', splash: 'splash_small', levelUp: 'level_up',
  pickup: 'item_pickup', death: 'shadow_impact', bossWave: 'boss_wave', telegraph: 'telegraph',
};

type Voice = { idle: SfxId; attack: SfxId; hurt: SfxId; death: SfxId };
const WOLF: Voice = { idle: 'wolf_growl', attack: 'wolf_attack', hurt: 'wolf_hurt', death: 'wolf_death' };
const BANDIT: Voice = { idle: 'bandit_alert', attack: 'bandit_attack', hurt: 'bandit_hurt', death: 'bandit_death' };
const DROWNED: Voice = { idle: 'drowned_moan', attack: 'drowned_attack', hurt: 'drowned_hurt', death: 'drowned_death' };

/** Direwolves can pass `rate: 0.82` for a bigger animal. */
export const MONSTER_SFX: Record<MonsterId, Voice> = {
  wolf: WOLF, direwolf: WOLF, bandit: BANDIT, banditArcher: BANDIT, drowned: DROWNED, drownedKnight: DROWNED,
  golem: { idle: 'golem_idle', attack: 'golem_attack', hurt: 'golem_hurt', death: 'golem_death' },
  wraith: { idle: 'wraith_whisper', attack: 'wraith_attack', hurt: 'wraith_hurt', death: 'wraith_death' },
  spider: { idle: 'spider_hiss', attack: 'spider_attack', hurt: 'spider_hurt', death: 'spider_death' },
  drownedKing: { idle: 'king_roar', attack: 'king_attack', hurt: 'king_hurt', death: 'king_death' },
};
