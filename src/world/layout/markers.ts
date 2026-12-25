/** Every named point of the world. Heights come from the ground unless given; aliases share a point. */
import type { WorldMarker } from '../../core/contracts';
import { rand2 } from '../core/noise';
import { heightAt, slopeAt } from '../terrain/height';
import { CASTLE_Y, CURTAIN, place, type P2 } from './layout';
import { keepOut, rasterAt } from './biome';
import { GATE, HALL } from '../places/castle';
import { HOUSES, PIER, SQUARE, local } from './village';

/** Crypt interior: x, z like the entrance, floor heights by hall. */
export const CRYPT = { x: 235, z: -285, y: -300 };
const RAMP: readonly [number, number][] = [[30, 0], [14, 0], [4, -4], [-30, -4], [-36, -5.6], [-54, -5.6], [-64, -9], [-120, -9]];
/** Floor height along the crypt axis (dz relative to CRYPT.z). */
export function cryptFloor(dz: number): number {
  if (dz >= RAMP[0][0]) return 0;
  for (let i = 0; i < RAMP.length - 1; i++) { const [a, ya] = RAMP[i], [b, yb] = RAMP[i + 1]; if (dz <= a && dz >= b) return ya + ((yb - ya) * (a - dz)) / (a - b); }
  return -9;
}

/** Nearest dry, level, open spot. */
export function open(x: number, z: number, clear = 0.4, maxSlope = 0.42): P2 {
  const turn = rand2(Math.round(x), Math.round(z), 5) * 6.283;
  for (let r = 0; r < 30; r += 1.2) {
    const n = r ? Math.ceil(r * 3) : 1;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + turn, X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r;
      if (heightAt(X, Z) > clear && slopeAt(X, Z, 1) < maxSlope && rasterAt(keepOut, X, Z) < 200) return [X, Z];
    }
  }
  return [x, z];
}

let cache: Map<string, WorldMarker> | null = null;
export function allMarkers(): Map<string, WorldMarker> {
  if (cache) return cache; const M = (cache = new Map<string, WorldMarker>());
  const put = (ids: string | string[], x: number, z: number, yaw = 0, y?: number) => { const h = y ?? heightAt(x, z); for (const id of typeof ids === 'string' ? [ids] : ids) M.set(id, { id, x, y: h, z, yaw }); };
  const at = (ids: string | string[], p: P2, face?: P2, y?: number) => put(ids, p[0], p[1], face ? Math.atan2(face[0] - p[0], face[1] - p[1]) : 0, y);
  const near = (ids: string | string[], x: number, z: number, face?: P2, slope?: number) => at(ids, open(x, z, 0.4, slope), face);

  // ---------------------------------------------------------------- Mereford
  const S: P2 = [SQUARE.x, SQUARE.z], pl = Math.hypot(PIER.bx - PIER.ax, PIER.bz - PIER.az), dx = (PIER.bx - PIER.ax) / pl, dz = (PIER.bz - PIER.az) / pl, back = Math.atan2(-dx, -dz);
  const pier = (ids: string | string[], s: number, side: number, yaw: number) => put(ids, PIER.ax + dx * s - dz * side, PIER.az + dz * s + dx * side, yaw, PIER.y);
  pier(['spawn_player', 'start', 'pier_end'], pl - 3, 0, back); pier('spawn_coop_1', pl - 4.6, 0.8, back); pier('spawn_coop_2', pl - 4.6, -0.8, back); pier('spawn_coop_3', pl - 6.2, 0.8, back); pier('spawn_coop_4', pl - 6.2, -0.8, back);
  pier(['npc_tobin', 'npc_fisher', 'npc_ferryman'], pl - 13, 1.05, back + 0.9); pier('pier', pl * 0.45, 0, back);
  const hh = (i: number, lx: number, lz: number) => local(HOUSES[i], lx, lz);
  at(['respawn_mereford', 'travel_mereford', 'shrine_mereford'], [S[0] + 7, S[1] - 6], S);
  at(['npc_odile', 'npc_innkeeper', 'inn'], hh(0, 2.4, 6.2), S); at('inn_inside', hh(0, 0, 0.6), hh(0, 0, 9), heightAt(HOUSES[0].x, HOUSES[0].z) + 0.38);
  at('smithy_inside', hh(1, -1.7, 1), hh(1, -1.7, 6), heightAt(HOUSES[1].x, HOUSES[1].z) + 0.16); at('chapel_inside', hh(2, 0, 1), hh(2, 0, 9), heightAt(HOUSES[2].x, HOUSES[2].z) + 0.3); at(['npc_brannoc', 'npc_smith', 'smithy'], hh(1, 3.1, 4.9), S); at(['npc_amabel', 'npc_healer', 'npc_priest', 'npc_priestess'], hh(2, 1.8, 8.6), [-206, 108]);
  at(['npc_hesper', 'npc_elder'], hh(3, -1.5, 5.8), S); at(['npc_pipkin', 'npc_merchant', 'market'], [S[0] - 7, S[1] + 5.2], S);
  at(['npc_nell', 'npc_child', 'npc_villager_1'], [S[0] + 3.4, S[1] - 3.2], [S[0], S[1]]); at(['npc_corin', 'npc_boy', 'npc_villager_2'], [-199, 178], S);
  at(['npc_jonas', 'npc_villager', 'npc_widower', 'npc_villager_3'], [-172, 146], [-140, 130]); at(['npc_moth', 'npc_gravedigger', 'graveyard', 'npc_villager_4'], [-250, 124.5], [-240, 122]);
  at('npc_villager_5', hh(8, -0.5, 6), hh(8, 0, 12)); at('npc_villager_6', hh(10, 1, 5), [-205, 103]); at('npc_villager_7', [-262, 178.5], [-250, 176]); at('npc_villager_8', hh(14, 1, 6), [-209, 218]);
  at(['npc_edda', 'npc_guard', 'npc_guard_1'], [-203.5, 74], [-205, 60]); at(['npc_maren_village', 'npc_guard2', 'npc_guard_2'], [-205, 238], [-196, 250]); at('npc_guard_3', [-169.5, 123], [-150, 116]);
  near(['shore_night', 'beach_mereford', 'shore'], -163, 140, [-140, 128]); at('chest_01', hh(1, -5.2, -5.6), hh(1, -5.2, -9)); at(['lore_1', 'lore_01'], hh(0, -4.6, 6.2), S); at(['lore_2', 'lore_02'], [-254, 122.6], [-248, 122]);
  near('campfire_1', -158, 146); near(['keepsake_1', 'keepsake_01'], -168, 212); near('chest_09', -352, 141);

  // ---------------------------------------------------------------- around the mere
  near(['keepsake_2', 'keepsake_02'], -118, 196); near(['keepsake_3', 'keepsake_03'], 26, 246); near(['keepsake_4', 'keepsake_04'], -186, -8); near(['keepsake_5', 'keepsake_05'], 178, 116);
  near(['boot_thief', 'spawn_road_south'], -100, 288); near(['chest_02', 'chest_shore'], 120, 222); near('spawn_bandit_road', -20, 300); near('travel_lake', 52, 286); near('campfire_3', 60, 284); near('rubbing_4', 214, 60); near('chest_10', 150, -40);
  for (let i = 0; i < 6; i++) near(`enemy_drowned_${i + 1}`, [-148, -120, 30, 96, 158, -170][i], [178, 214, 236, 226, 128, 20][i], [0, 50]);

  // ---------------------------------------------------------------- Whisperwood
  const W = place('whisperwood'), w: P2 = [W.x, W.z];
  at(['npc_ilvane', 'npc_warden', 'npc_hermit'], [W.x - 5.2, W.z + 4.4], w); at(['shrine_forest', 'shrine_whisperwood', 'shrine', 'seal_forest'], [W.x, W.z + 2.6], [W.x, W.z + 9]); near('travel_whisperwood', W.x + 7, W.z + 6, w);
  near(['forest_lamp_1', 'shrine_stone_1'], W.x + 34, W.z - 28, w); near(['forest_lamp_2', 'shrine_stone_2'], W.x - 40, W.z - 34, w); near(['forest_lamp_3', 'shrine_stone_3'], W.x - 22, W.z + 52, w);
  near(['wolf_den', 'spawn_wolf_alpha', 'boss_wolf'], W.x - 62, W.z - 58, w); near(['spider_nest', 'spider_den', 'spawn_spider_nest'], W.x - 72, W.z + 38, w); near('egg_1', W.x - 66, W.z + 32); near('egg_2', W.x - 78, W.z + 44); near('egg_3', W.x - 64, W.z + 48);
  near('chest_03', W.x - 86, W.z - 20, w); near('chest_11', W.x + 20, W.z - 70, w); near(['lore_3', 'lore_03'], W.x + 4, W.z - 5, w); near(['lore_4', 'lore_04'], W.x - 70, W.z + 28, w); near('rubbing_2', W.x + 74, W.z + 30, w); near('campfire_2', W.x + 44, W.z + 44, w);
  for (let i = 0; i < 10; i++) { const a = i * 2.4, r = 26 + 7 * i; near(`enemy_wolf_${i + 1}`, W.x - 14 + Math.cos(a) * r, W.z - 10 + Math.sin(a) * r * 0.75, w); }
  for (let i = 0; i < 6; i++) { const a = i * 1.047; near(`enemy_spider_${i + 1}`, W.x - 72 + Math.cos(a) * 13, W.z + 38 + Math.sin(a) * 13, w); }

  // ---------------------------------------------------------------- Caer Vael
  const V = place('caerVael'), v: P2 = [V.x, V.z];
  near(['npc_quillon', 'npc_scholar'], V.x - 20, V.z + 24, v);
  for (let i = 0; i < 4; i++) { const p = [[18, -16], [-18, -16], [-14, 14], [18, 14]][i]; at([`stone_${i + 1}`, `standing_stone_${i + 1}`], [V.x + p[0] * 0.74, V.z + p[1] * 0.74], v); }
  at(['boss_golem', 'golem_ring', 'spawn_golem', 'enemy_golem_1'], v, [V.x, V.z + 9]); at(['seal_ruins', 'altar_ruins'], [V.x, V.z - 6.6], v); near(['shrine_ruins', 'shrine_caerVael', 'travel_caerVael'], V.x - 6, V.z + 27, v);
  near('chest_04', V.x + 34, V.z - 28, v); near('chest_12', V.x - 34, V.z - 36, v); near('rubbing_1', V.x + 38, V.z + 14, v); near(['lore_5', 'lore_05'], V.x - 24, V.z + 18, v);
  for (let i = 0; i < 6; i++) { const a = i * 1.047 + 0.5; near(`enemy_wraith_${i + 1}`, V.x + Math.cos(a) * (i === 3 ? 21 : 31), V.z + Math.sin(a) * 27, v); }

  // ---------------------------------------------------------------- bandit camp
  const C = place('banditCamp'), c: P2 = [C.x, C.z];
  near(['camp_gate', 'banditCamp_gate'], C.x - 40, C.z, [C.x - 60, C.z]); at(['camp_center', 'spawn_camp'], [C.x - 4.5, C.z + 3], c); at('campfire_4', c, c); at(['boss_bandit', 'camp_tent', 'spawn_captain', 'enemy_banditBoss_1'], [C.x + 11, C.z - 3], c); at('npc_maren', [C.x + 11.2, C.z - 5.6], c);
  at('chest_05', [C.x + 14, C.z + 6], c); at('seal_camp', [C.x + 9, C.z + 4], c); near(['shrine_camp', 'shrine_banditCamp', 'travel_banditCamp'], C.x - 56, C.z + 6, c); at(['lore_6', 'lore_06'], [C.x + 12, C.z + 2.4], c); near('chest_13', C.x + 6, C.z + 40, c);
  for (let i = 0; i < 10; i++) { const a = i * 0.628 + 0.3, r = i < 6 ? 12 : 26; near(`enemy_bandit_${i + 1}`, C.x + Math.cos(a) * r, C.z + Math.sin(a) * r, i % 2 ? c : [C.x - 40, C.z]); }
  for (let i = 0; i < 4; i++) near(`enemy_banditArcher_${i + 1}`, C.x + [-32, -32, 8, 12][i], C.z + [-10, 10, -24, 24][i], [C.x - 60, C.z]);

  // ---------------------------------------------------------------- castle
  const Y = CASTLE_Y;
  { const a = CURTAIN[3], b = CURTAIN[4]; put('castle_postern', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.atan2(-(b[1] - a[1]), b[0] - a[0]) + Math.PI, CASTLE_Y); } put(['castle_gate', 'gate_castle'], GATE.x + Math.sin(GATE.yaw) * 3.4, GATE.z + Math.cos(GATE.yaw) * 3.4, GATE.yaw, CASTLE_Y - 1.4); at(['castle_court', 'courtyard', 'spawn_castle'], [-20, -186], [-60, -172], Y); at(['npc_osric', 'npc_ghost', 'archive', 'npc_archivist'], [-7, -223.5], [-12, -214], Y); at(['confession', 'archive_desk', 'castle_archive', 'archive_book'], [-20.3, -220.3], [-19.6, -219], Y);
  at(['hall_inside', 'great_hall'], [HALL.x + 17.5, HALL.z + 2.05], [HALL.x, HALL.z], Y); at('chest_06', [23, -146], [10, -146], Y); at('chest_07', [44, -222], [36, -214], Y); near(['shrine_castle', 'travel_castle'], -136, -143, [-100, -158]); at(['lore_7', 'lore_07'], [14, -206], [4, -200], Y); at(['lore_8', 'lore_08'], [-34, -172], [-20, -180], Y); near('rubbing_3', 118, -184, [90, -186]); at('npc_guard_4', [-51.5, -164.5], [-60, -168], Y); at('chest_14', [-46, -214], [-36, -206], Y);

  // ---------------------------------------------------------------- crypt: entrance above, halls below
  const K = CRYPT, k = (ids: string | string[], ox: number, oz: number, fx = 0, fz = 40) => put(ids, K.x + ox, K.z + oz, Math.atan2(fx - ox, fz - oz), K.y + cryptFloor(oz));
  at(['crypt_door', 'crypt_entrance', 'crypt_enter'], [235, -263], [235, -240]); near(['shrine_crypt', 'travel_crypt'], 241, -256, [235, -262]);
  k(['crypt_start', 'crypt_entry', 'crypt_inside'], 0, 22, 0, -40); k('crypt_exit', 0, 26); k(['crypt_hall', 'crypt_room_1'], 0, -14); k(['boss_gatekeeper', 'crypt_gatekeeper', 'crypt_room_2'], 0, -40);
  k(['crypt_candle_1', 'candle_1'], -14, -14, 0, -14); k(['crypt_candle_2', 'candle_2'], 14, -18, 0, -18); k(['crypt_candle_3', 'candle_3'], 5, -59, 0, -59);
  k(['boss_king', 'crypt_boss', 'boss_arena'], 0, -96); k(['crypt_boss_entry', 'boss_door'], 0, -74, 0, -100); k(['bell', 'drowned_bell', 'crypt_bell'], 0, -112); k(['chest_08', 'chest_crypt'], 12, -40, 0, -40); k(['lore_9', 'lore_09'], -10, -6, 0, -6);
  for (let i = 0; i < 6; i++) k(`enemy_drowned_${i + 7}`, [-8, 8, -5, 6, -9, 9][i], [-10, -12, -24, -26, -44, -46][i]);
  for (let i = 0; i < 5; i++) k(`enemy_drownedKnight_${i + 1}`, [-6, 6, 0, -12, 12][i], [-20, -20, -52, -88, -88][i]);

  // ---------------------------------------------------------------- arena
  const A = place('arena'), a: P2 = [A.x, A.z];
  at(['arena_center', 'arena'], a, [A.x - 9, A.z]); at(['arena_spawn_1', 'arena_a', 'arena_red_1'], [A.x - 15, A.z - 1.6], a); at('arena_red_2', [A.x - 15, A.z + 1.6], a); at(['arena_spawn_2', 'arena_b', 'arena_blue_1'], [A.x + 15, A.z - 1.6], a); at('arena_blue_2', [A.x + 15, A.z + 1.6], a);
  at(['arena_spawn_3', 'arena_c'], [A.x, A.z - 15], a); at(['arena_spawn_4', 'arena_d'], [A.x, A.z + 15], a); near(['npc_gorrim', 'npc_arena'], A.x - 38, A.z - 5, [A.x - 60, A.z]); near(['shrine_arena', 'travel_arena'], A.x - 46, A.z - 7, a); near('lore_10', A.x - 34, A.z - 12, a);
  return M;
}
