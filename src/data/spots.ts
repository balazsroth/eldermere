/**
 * Every position the game rules refer to, in one table. `marker` names a point the world module guarantees;
 * the offsets are used when a marker is missing (test worlds) and as a sanity check.
 */
import type { PlaceId } from '../core/contracts';
import type { Spot } from './defs';

const at = (place: PlaceId, dx: number, dz: number, marker?: string | string[], more: Partial<Spot> = {}): Spot => {
  const list = typeof marker === 'string' ? [marker] : marker ?? [];
  return { place, dx, dz, marker: list[0], alt: list.slice(1), ...more };
};

export const SPOTS = {
  // ---------------------------------------------------------------- Mereford
  start: at('mereford', 44, -22, ['spawn_player', 'start', 'pier_end'], { yaw: -2.06 }),
  respawn_mereford: at('mereford', 2, -6, ['respawn_mereford', 'travel_mereford', 'shrine_mereford']),
  npc_tobin: at('mereford', 39, -21, ['npc_tobin', 'npc_fisher', 'npc_ferryman']),
  npc_hesper: at('mereford', -6, 4, ['npc_hesper', 'npc_elder']),
  npc_nell: at('mereford', 22, -8, ['npc_nell', 'npc_child']),
  npc_corin: at('mereford', 18, 14, ['npc_corin', 'npc_boy']),
  npc_odile: at('mereford', -22, 14, ['npc_odile', 'npc_innkeeper', 'inn']),
  npc_amabel: at('mereford', -16, -18, ['npc_amabel', 'npc_healer', 'npc_priest']),
  npc_brannoc: at('mereford', 8, 24, ['npc_brannoc', 'npc_smith', 'smithy']),
  npc_pipkin: at('mereford', 2, 12, ['npc_pipkin', 'npc_merchant', 'market']),
  npc_edda: at('mereford', 6, -30, ['npc_edda', 'npc_guard']),
  npc_moth: at('mereford', -40, 26, ['npc_moth', 'npc_gravedigger', 'graveyard']),
  npc_jonas: at('mereford', 30, 2, ['npc_jonas', 'npc_villager', 'npc_widower']),
  npc_maren_village: at('mereford', 10, -34, ['npc_maren_village', 'npc_guard2']),
  shore_night: at('mereford', 34, 22, ['shore_night', 'beach_mereford', 'shore']),
  pier: at('mereford', 40, -18, ['pier', 'pier_end']),
  chest_mereford: at('mereford', -34, -26, ['chest_01']),
  // ---------------------------------------------------------------- around the mere
  keepsake_1: at('mereford', 40, 44, ['keepsake_1', 'keepsake_01']),
  keepsake_2: at('lake', -118, 142, ['keepsake_2', 'keepsake_02']),
  keepsake_3: at('lake', 26, 190, ['keepsake_3', 'keepsake_03']),
  keepsake_4: at('lake', -182, -60, ['keepsake_4', 'keepsake_04']),
  keepsake_5: at('lake', 176, 66, ['keepsake_5', 'keepsake_05']),
  boot_thief: at('lake', -100, 238, ['boot_thief', 'spawn_road_south']),
  chest_shore: at('lake', 120, 170, ['chest_02']),
  road_south: at('lake', -20, 244, ['spawn_bandit_road']),
  // ---------------------------------------------------------------- Whisperwood
  npc_ilvane: at('whisperwood', -6, 4, ['npc_ilvane', 'npc_warden', 'npc_hermit']),
  shrine_forest: at('whisperwood', 0, 0, ['shrine_forest', 'shrine_whisperwood', 'shrine']),
  lamp_1: at('whisperwood', 34, -28, ['forest_lamp_1', 'shrine_stone_1']),
  lamp_2: at('whisperwood', -40, -34, ['forest_lamp_2', 'shrine_stone_2']),
  lamp_3: at('whisperwood', -22, 52, ['forest_lamp_3', 'shrine_stone_3']),
  den_wolf: at('whisperwood', -62, -58, ['wolf_den', 'spawn_wolf_alpha', 'boss_wolf']),
  den_spider: at('whisperwood', -72, 38, ['spider_nest', 'spider_den', 'spawn_spider_nest']),
  egg_1: at('whisperwood', -66, 32, ['egg_1']), egg_2: at('whisperwood', -78, 44, ['egg_2']), egg_3: at('whisperwood', -64, 48, ['egg_3']),
  chest_forest: at('whisperwood', -86, -20, ['chest_03']),
  // ---------------------------------------------------------------- Caer Vael
  npc_quillon: at('caerVael', -20, 26, ['npc_quillon', 'npc_scholar']),
  stone_1: at('caerVael', 18, -16, ['stone_1', 'standing_stone_1']), stone_2: at('caerVael', -18, -16, ['stone_2', 'standing_stone_2']),
  stone_3: at('caerVael', -14, 14, ['stone_3', 'standing_stone_3']), stone_4: at('caerVael', 18, 14, ['stone_4', 'standing_stone_4']),
  golem_ring: at('caerVael', 0, 0, ['boss_golem', 'golem_ring', 'spawn_golem']),
  seal_ruins: at('caerVael', 0, -8, ['seal_ruins', 'altar_ruins']),
  shrine_ruins: at('caerVael', -28, 34, ['shrine_ruins', 'shrine_caerVael', 'travel_caerVael']),
  chest_ruins: at('caerVael', 34, -30, ['chest_04']),
  rubbing_1: at('caerVael', 40, 20, ['rubbing_1']), rubbing_2: at('whisperwood', 78, 30, ['rubbing_2']),
  rubbing_3: at('castle', 118, 6, ['rubbing_3']), rubbing_4: at('lake', 212, 10, ['rubbing_4']),
  // ---------------------------------------------------------------- bandit camp
  camp_gate: at('banditCamp', -42, 0, ['camp_gate', 'banditCamp_gate']),
  camp_center: at('banditCamp', 0, 0, ['camp_center', 'spawn_camp']),
  maren: at('banditCamp', 14, -4, ['boss_bandit', 'camp_tent', 'spawn_captain']),
  npc_maren: at('banditCamp', 16, -8, ['npc_maren', 'boss_bandit']),
  chest_camp: at('banditCamp', 22, 10, ['chest_05']),
  shrine_camp: at('banditCamp', -58, 6, ['shrine_camp', 'shrine_banditCamp', 'travel_banditCamp']),
  // ---------------------------------------------------------------- castle
  castle_gate: at('castle', -58, 26, ['castle_gate', 'gate_castle']), castle_postern: at('castle', 48, 10, ['castle_postern']),
  castle_court: at('castle', -10, 10, ['castle_court', 'courtyard', 'spawn_castle']),
  npc_osric: at('castle', 6, -22, ['npc_osric', 'npc_ghost', 'archive']),
  confession: at('castle', 12, -26, ['confession', 'archive_desk', 'castle_archive']),
  chest_castle: at('castle', 36, -10, ['chest_06']),
  chest_treasury: at('castle', 30, 16, ['chest_07']),
  shrine_castle: at('castle', -70, 40, ['shrine_castle', 'travel_castle']),
  // ---------------------------------------------------------------- crypt
  crypt_door: at('crypt', 0, 0, ['crypt_door', 'crypt_entrance']),
  shrine_crypt: at('crypt', 6, 20, ['shrine_crypt', 'travel_crypt']),
  crypt_in: at('crypt', 0, 22, ['crypt_start', 'crypt_entry', 'crypt_inside'], { interior: true }),
  crypt_exit: at('crypt', 0, 26, ['crypt_exit'], { interior: true }),
  crypt_hall: at('crypt', 0, -14, ['crypt_hall', 'crypt_room_1'], { interior: true }),
  crypt_guard: at('crypt', 0, -40, ['boss_gatekeeper', 'crypt_gatekeeper', 'crypt_room_2'], { interior: true }),
  candle_1: at('crypt', -14, -14, ['crypt_candle_1', 'candle_1'], { interior: true }),
  candle_2: at('crypt', 14, -18, ['crypt_candle_2', 'candle_2'], { interior: true }),
  candle_3: at('crypt', 0, -60, ['crypt_candle_3', 'candle_3'], { interior: true }),
  king: at('crypt', 0, -96, ['boss_king', 'crypt_boss', 'boss_arena'], { interior: true }),
  king_entry: at('crypt', 0, -74, ['crypt_boss_entry', 'boss_door'], { interior: true }),
  bell: at('crypt', 0, -112, ['bell', 'drowned_bell', 'crypt_bell'], { interior: true }),
  chest_crypt: at('crypt', 12, -40, ['chest_08', 'chest_crypt'], { interior: true }),
  // ---------------------------------------------------------------- arena
  npc_gorrim: at('arena', -40, -16, ['npc_gorrim', 'npc_arena']),
  arena_center: at('arena', 0, 0, ['arena_center', 'arena']),
  arena_a: at('arena', -16, 0, ['arena_spawn_1', 'arena_a'], { yaw: Math.PI / 2 }), arena_b: at('arena', 16, 0, ['arena_spawn_2', 'arena_b'], { yaw: -Math.PI / 2 }),
  arena_c: at('arena', 0, -16, ['arena_spawn_3', 'arena_c'], { yaw: 0 }), arena_d: at('arena', 0, 16, ['arena_spawn_4', 'arena_d'], { yaw: Math.PI }),
  shrine_arena: at('arena', -46, -6, ['shrine_arena', 'travel_arena']),
  // ---------------------------------------------------------------- lore notes
  lore_1: at('mereford', -26, 18, ['lore_1', 'lore_01']), lore_2: at('mereford', -42, 30, ['lore_2', 'lore_02']),
  lore_3: at('whisperwood', 4, -4, ['lore_3', 'lore_03']), lore_4: at('whisperwood', -70, 28, ['lore_4', 'lore_04']),
  lore_5: at('caerVael', -24, 20, ['lore_5', 'lore_05']), lore_6: at('banditCamp', 18, 2, ['lore_6', 'lore_06']),
  lore_7: at('castle', 20, -20, ['lore_7', 'lore_07']), lore_8: at('castle', -20, 20, ['lore_8', 'lore_08']),
  lore_9: at('crypt', -10, -6, ['lore_9', 'lore_09'], { interior: true }), lore_10: at('arena', -34, -22, ['lore_10']),
} satisfies Record<string, Spot>;
export type SpotId = keyof typeof SPOTS;
export const spot = (id: SpotId): Spot => SPOTS[id];
