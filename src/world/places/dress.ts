/** Every finished model in the world: what stands where. Pure data, shared by drawing, colliders and tests. */
import { heightAt } from '../terrain/height';
import { rand2 } from '../core/noise';
import { HOUSES, SQUARE, local, type House } from '../layout/village';
import { CASTLE_Y, place } from '../layout/layout';
import { CRYPT, allMarkers, cryptFloor } from '../layout/markers';
import { CANDLE, FIRE, GHOST, LAMPS, type Lamp } from '../fx/lamps';
import { PUFFS } from '../fx/puffs';
import { entry, type Placed } from './models';
import { ARCHIVE, HALL, KEEP } from './castle';

type RGB = [number, number, number];
const list: Placed[] = []; let done = false;
interface O { y?: number; s?: number; tint?: RGB; /** colour of its fire */ fire?: RGB; dark?: boolean }
/** Flames and lamps that belong to a model: height, forward offset, reach, power, flame size, halo. */
const LIGHT: Record<string, [number, number, number, number, number, number, number]> = {
  lantern_post: [0.66, 2.45, 0, 13, 13, 0, 1], lantern_wall: [0, 0.07, 0.36, 9, 7, 0, 0.8], brazier: [0, 1.0, 0, 14, 22, 0.75, 1.6], torch_wall: [0, 0.82, 0.23, 12, 14, 0.5, 1.2], fire_pit: [0, 0.22, 0, 16, 26, 0.95, 1.8],
  candelabrum: [0, 0.84, 0, 8, 6, 0.1, 0.55], candlestick: [0, 0.4, 0, 6, 3.5, 0.08, 0.35], lantern_hanging: [0, -0.55, 0, 11, 11, 0, 0.8],
};
function P(id: string, x: number, z: number, yaw = 0, o: O = {}): void {
  const y = o.y ?? heightAt(x, z), s = o.s ?? 1; list.push({ id, x, y, z, yaw, s, tint: o.tint }); const l = LIGHT[id];
  if (l && !o.dark) { const c = Math.cos(yaw), n = Math.sin(yaw), q: Lamp = { x: x + (l[0] * c + l[2] * n) * s, y: y + l[1] * s, z: z + (-l[0] * n + l[2] * c) * s, r: l[3], p: l[4], c: o.fire ?? (l[5] > 0.3 ? FIRE : CANDLE), flame: l[5] * s || undefined, halo: l[6], inside: y < -100, always: y < -100 || id === 'fire_pit' }; LAMPS.push(q); if (id === 'fire_pit') PUFFS.push({ x: q.x, y: q.y + 0.9, z: q.z, kind: 'fire' }); }
}
const aim = (x: number, z: number, tx: number, tz: number) => Math.atan2(tx - x, tz - z);

export function dress(): readonly Placed[] {
  if (done) return list; done = true;
  village(); castle(); camp(); ruins(); wood(); ring(); crypt(); shrines(); return list;
}
/** Limewash of the houses, one after the other. */
const LIME: RGB[] = [[1.05, 1.0, 0.92], [1.08, 0.94, 0.76], [1.0, 1.02, 1.0], [1.08, 0.86, 0.76], [0.96, 0.98, 0.9], [1.1, 1.02, 0.86]];
const CLUTTER = ['barrel_a', 'crate_long', 'barrel_b', 'sack', 'bench_plain', 'hay_bale', 'bucket', 'basket_lidded', 'crate_small', 'sack_lying'];
function village(): void {
  const at = (h: House, id: string, lx: number, lz: number, yaw = 0, o: O = {}) => { const [x, z] = local(h, lx, lz); P(id, x, z, h.yaw + yaw, { ...o, y: o.y === undefined ? undefined : heightAt(h.x, h.z) + o.y }); };
  HOUSES.forEach((h, i) => {
    P(h.id, h.x, h.z, h.yaw, { tint: LIME[(i * 5 + 1) % LIME.length] }); const d = entry(h.id)?.door ?? [0, 0.3, h.hz]; if (h.id !== 'smithy') at(h, 'lantern_wall', d[0] + 1.0, d[2] - (h.id === 'inn' ? 0.02 : 0), 0, { y: 2.1 });
    if (i < 3) return; // clutter along the front and one side
    for (let k = 0; k < 4; k++) { const r = rand2(i, k, 61), r2 = rand2(i, k, 62), side = k === 3; const lx = side ? h.hx + 0.55 : (k === 1 ? -1 : 1) * (h.hx - 0.7 - r * 0.9), lz = side ? (r - 0.5) * h.hz : h.hz + 0.45 + 0.2 * r2; if (!side && Math.abs(lx - d[0]) < 1.5) continue; at(h, CLUTTER[Math.floor(r2 * CLUTTER.length)], lx, lz, side ? 1.57 : (r - 0.5) * 0.7); }
  });
  const [inn, smith, chapel] = HOUSES;
  // inn: tables, stools, casks behind the bar; the hearth is part of the house
  for (const [x, z, y] of [[-1.3, 1.9, 0], [0.9, -0.4, 0.15], [-1.7, -1.4, -0.1]] as const) { at(inn, 'table_trestle', x, z, y, { y: 0.38 }); at(inn, 'candlestick', x + 0.25, z, 0, { y: 1.17 }); at(inn, 'goblet', x - 0.4, z + 0.1, 0, { y: 1.17 }); at(inn, 'bowl', x - 0.1, z - 0.15, 0, { y: 1.17 }); for (const s of [-1, 1]) { at(inn, 'stool', x - 0.5, z + s * 0.75, s, { y: 0.38 }); at(inn, 'stool', x + 0.6, z + s * 0.72, s * 2, { y: 0.38 }); } }
  for (const x of [2.6, 3.5, 4.4]) at(inn, 'cask', x, -3.3, 0.2, { y: 0.38 }); at(inn, 'lantern_hanging', 3.6, 0.6, 0, { y: 3.2 }); at(inn, 'lantern_hanging', -1, 0.6, 0, { y: 3.2 }); at(inn, 'jug', 3.2, -1.8, 0.3, { y: 1.48 }); at(inn, 'goblet', 4.3, -1.7, 0, { y: 1.48 });
  at(inn, 'barrel_a', -3.6, 5.1); at(inn, 'barrel_b', -4.4, 5.2, 1); at(inn, 'bench_plain', 3.6, 5.0); at(inn, 'crate_long', 6.9, 5.2, 0.4); at(inn, 'sack', 5.9, 5.3); { const [x, z] = local(inn, -5.5, -0.2); LAMPS.push({ x, y: heightAt(inn.x, inn.z) + 0.95, z, r: 9, p: 14, c: FIRE, flame: 0.7, halo: 0.8 }); }
  // smithy
  at(smith, 'anvil', 1.7, 1.5, 0.5, { y: 0.1 }); at(smith, 'bucket', 0.9, 2.4, 0, { y: 0.1 }); at(smith, 'barrel_a', 4.9, 2.7, 0, { y: 0.1 }); at(smith, 'crate_long', 4.6, -0.6, 1.5, { y: 0.1 }); at(smith, 'shield_kite', 5.55, 0.9, -1.57, { y: 0.9 }); at(smith, 'hatchet', 4.4, 2.5, 0.4, { y: 0.1 }); at(smith, 'table_trestle', 4.6, -2.2, 0.05, { y: 0.1 }); { const [x, z] = local(smith, 3.1, -2.1); LAMPS.push({ x, y: heightAt(smith.x, smith.z) + 1.25, z, r: 10, p: 18, c: FIRE, flame: 0.55, halo: 1, always: true }); }
  // chapel
  for (const s of [-1, 1]) { at(chapel, 'candelabrum', s * 1.7, -5, 0, { y: 0.55, s: 1.3 }); at(chapel, 'candlestick', s * 0.5, -5.2, 0, { y: 1.45 }); }
  // square and quay
  const [sx, sz] = [SQUARE.x, SQUARE.z]; P('market_stall_teal', sx - 8.4, sz - 1.6, aim(-8.4, -1.6, 0, 0)); P('cart', sx + 9.4, sz + 9, 0.7); P('hay_bale', sx + 10.6, sz + 11.4, 0.9); P('barrel_b', sx + 7.2, sz + 8.6); P('sack', sx + 7.7, sz + 7.6, 1); P('sack_lying', sx - 10, sz + 7.6, 2); P('crate_long', sx - 10.6, sz + 6.2, 0.4); P('crate_small', sx - 10.5, sz + 6.3, 0.9, { y: heightAt(sx - 10.6, sz + 6.2) + 0.46 }); P('basket_lidded', sx + 10.8, sz + 4.4);
  P('bench_plain', sx + 4.6, sz - 9.4, 0.2); P('bench_plain', sx - 3.6, sz - 9.8, -0.1); P('banner_pole', sx - 5, sz + 10.6, 0.4); P('banner_pole', sx + 12, sz - 2.4, -1.2);
  P('signpost', -200.2, 141.5, 0.8); P('signpost', -207.6, 209.5, 2); P('signpost', -209.4, 12, 1.2); P('signpost', 58, 288, 0.4); P('signpost', 256, 46, -0.6); P('signpost', 283.5, 343, 1);
  P('crate_long', -169, 129.4, 0.3); P('crate_long', -169.2, 128, 1.2); P('barrel_a', -170.4, 128.6); P('barrel_b', -163.6, 129.8); P('sack', -168.4, 130.6, 2); P('rowing_boat', -155, 138.5, 2.4, { y: heightAt(-155, 138.5) - 0.02 }); P('rowing_boat', -152, 152, 1.9, { y: heightAt(-152, 152) });
  P('cart', -344, 140, 2.2); P('hay_bale', -350, 136, 0.3); P('hay_bale', -351.2, 136.6, 1.8); P('hay_bale', -350.6, 136.2, 1, { y: heightAt(-350.6, 136.2) + 0.5 }); P('hay_bale', -268, 192, 0.2); P('hay_bale', -269.3, 192.4, 1.7);
}
function castle(): void {
  const Y = CASTLE_Y, H = (id: string, lx: number, lz: number, yaw = 0, o: O = {}) => P(id, HALL.x + lx, HALL.z + lz, yaw, { ...o, y: Y + (o.y ?? 0.06) });
  // hall: three long tables, the high table on its dais
  for (let r = 0; r < 3; r++) for (let i = 0; i < 9; i++) { const x = -8.5 + i * 3, z = (r - 1) * 4.1; if (i % 2 === 0) H('candelabrum', x, z, i, { y: 0.88, s: 0.8, dark: i % 4 !== 0 }); if ((i + r) % 3) { H('goblet', x + 0.7, z + 0.3, i, { y: 0.88 }); H('bowl', x + 1.2, z - 0.25, 0, { y: 0.88 }); } if ((i * 3 + r) % 5 === 0) H('jug', x - 0.8, z + 0.1, i, { y: 0.88 }); }
  for (let i = 0; i < 7; i++) H('chair_high', -19.6, -4.8 + i * 1.6, Math.PI / 2, { y: 0.66, s: i === 3 ? 1.35 : 1.05 }); for (const z of [-3.4, 0, 3.4]) H('candelabrum', -17.7, z, z, { y: 1.48, s: 0.9 });
  for (const s of [-1, 1]) { H('statue_gothic', -20.4, s * 5.6, Math.PI / 2, { s: 1.25, y: 0.66 }); H('brazier', -14.6, s * 5.7, 0, { s: 1.15 }); H('brazier', 19.4, s * 5, 0, { s: 1.15 }); } for (let i = 0; i < 4; i++) for (const s of [-1, 1]) H('banner_wall', -14.4 + i * 11.5, s * 6.72, s > 0 ? Math.PI : 0, { y: 7.4 - (s < 0 ? 1.2 : 0), s: 1.35 });
  H('lion_head', -21.7, 0, Math.PI / 2, { y: 5.6, s: 2 });
  // archive: shelves in rows, reading desks between
  const c = Math.cos(ARCHIVE.yaw), n = Math.sin(ARCHIVE.yaw), A = (id: string, lx: number, lz: number, yaw = 0, o: O = {}) => P(id, ARCHIVE.x + lx * c + lz * n, ARCHIVE.z - lx * n + lz * c, ARCHIVE.yaw + yaw, { ...o, y: Y + (o.y ?? 0.06) });
  for (let i = 0; i < 12; i++) { const x = -17.4 + i * 3.16; A('bookshelf', x, -4.9, 0, { s: 1.75 }); if (i % 3 !== 1 && Math.abs(x) > 3.4) { A('bookshelf', x, -0.6, Math.PI / 2, { s: 1.6 }); A('bookshelf', x + 0.95, -0.6, -Math.PI / 2, { s: 1.6 }); } }
  for (const x of [-7, 7, -14.5]) { A('table_trestle', x, 3.1, 0.03); A('candelabrum', x + 0.7, 3.1, 0, { y: 0.86, s: 0.75 }); A('books_row', x - 0.5, 3.2, 0.2, { y: 0.86 }); A('book', x + 0.1, 3, 0.7, { y: 0.86 }); A('chair_high', x, 4.1, Math.PI); A('stool', x + 0.6, 2.2); } A('cabinet', 17.6, 2.6, -Math.PI / 2, { s: 1.3 }); A('bust', -18, 3.4, Math.PI / 2, { y: 0.06, s: 2 });
  // yard
  P('barrel_a', 28.4, -176, 0, { y: Y }); P('barrel_b', 28.6, -174.9, 1, { y: Y }); P('crate_long', 28.2, -178.4, 0.2, { y: Y }); P('cart', 42, -164, 2.5, { y: Y }); P('hay_bale', 45, -166.6, 0.4, { y: Y }); P('hay_bale', 46, -165.4, 1.4, { y: Y }); P('bench_plain', -26, -190.5, 0.6, { y: Y }); P('bench_plain', -8, -178, 2.8, { y: Y }); P('anvil', 47, -174, 1, { y: Y }); P('barrel_a', -42, -162, 0, { y: Y }); P('crate_small', -43.2, -162.4, 0.5, { y: Y });
  for (const s of [-1, 1]) { P('banner_pole', HALL.x + 8.6 + s * 4.4, HALL.z - 11, Math.PI, { y: Y }); P('brazier', HALL.x + 8.6 + s * 3, HALL.z - 10.6, 0, { y: Y }); P('statue_gothic', -57 + s * 1.2, -173 + s * 5.4, 1.27, { y: Y, s: 1.1 }); P('banner_pole', KEEP.x - 12, KEEP.z + s * 4, -Math.PI / 2, { y: Y }); }
}
function camp(): void {
  const C = place('banditCamp'), R = 21, n = Math.round((2 * Math.PI * R) / 4.02), gate = Math.PI * 1.5;
  for (let i = 0; i < n; i++) { const a = gate + ((i + 0.5) / n) * 2 * Math.PI, d = Math.abs(((a - gate + Math.PI) % (2 * Math.PI)) - Math.PI); if (d < 0.15) continue; const x = C.x + Math.sin(a) * R, z = C.z + Math.cos(a) * R; P('palisade_4m', x, z, a, { y: Math.min(heightAt(x - Math.cos(a) * 2, z + Math.sin(a) * 2), heightAt(x + Math.cos(a) * 2, z - Math.sin(a) * 2)) }); }
  P('watch_tower', C.x - 17.5, C.z - 6.4, Math.PI / 2); P('watch_tower', C.x + 10, C.z + 15, Math.PI + 0.5);
  for (const [x, z, k] of [[-9, -11.5, 0], [-2.5, -14.5, 1], [4, -14, 0], [-11, 11, 1], [-4.5, 14, 0], [2.4, 14.4, 1]] as const) P(k ? 'tent_b' : 'tent_a', C.x + x, C.z + z, aim(x, z, 0, 0) + 0.1 * k);
  P('pavilion_red', C.x + 15.4, C.z - 8.6, aim(15.4, -8.6, 2, 0)); P('fire_pit', C.x, C.z); for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.5; P('bench_plain', C.x + Math.sin(a) * 2.8, C.z + Math.cos(a) * 2.8, a); }
  P('table_trestle', C.x + 9.8, C.z - 8.8, 0.4); P('candlestick', C.x + 9.6, C.z - 8.8, 0, { y: heightAt(C.x + 9.8, C.z - 8.8) + 0.8 }); P('banner_pole', C.x + 11.6, C.z - 12, -0.6); P('banner_pole', C.x - 19.4, C.z + 4.2, -1.57); P('cart', C.x - 9, C.z + 4.6, 0.4);
  for (const [id, x, z, y] of [['crate_long', 15.5, 4.2, 0.3], ['crate_long', 15.6, 5.6, 1.4], ['barrel_a', 16.6, 6.8, 0], ['barrel_b', 15.4, 7.6, 1], ['sack', 13.2, 7.8, 2], ['sack_lying', 12.6, 9, 0.7], ['hay_bale', -13.6, 5.8, 0.4], ['hay_bale', -14.2, 7.4, 1.5], ['barrel_a', -6.6, -8.8, 0], ['bucket', -5.8, -8.4, 0], ['shield_kite', -7.4, 9.4, 0.4], ['crate_small', 1.2, -11.4, 0.5], ['anvil', -13.6, -3.6, 1]] as const) P(id, C.x + x, C.z + z, y);
  for (const [x, z] of [[-18.8, 3.4], [-18.8, -3.2], [12.6, 0.6], [7, -9.6]]) P('brazier', C.x + x, C.z + z); for (const [x, z, y] of [[-27, -4.6, 1.3], [-27.6, 5.2, 1.8], [-24.6, 9.4, 2.2], [-25, -9.6, 0.9]]) P('spiked_barrier', C.x + x, C.z + z, y);
}
function ruins(): void {
  const V = place('caerVael'), kinds = ['standing_stone_a', 'standing_stone_c', 'standing_stone_b', 'standing_stone_a']; [[18, -16], [-18, -16], [-14, 14], [18, 14]].forEach(([x, z], i) => { const X = V.x + x * 0.74 + Math.sign(x) * 1.1, Z = V.z + z * 0.74 + Math.sign(z) * 1.1; P(kinds[i], X, Z, aim(X, Z, V.x, V.z), { s: 1.35 }); });
  for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.283 + 0.3, x = Math.cos(a) * 16.5, z = Math.sin(a) * 15.5; if ([[18, -16], [-18, -16], [-14, 14], [18, 14]].some(([p, q]) => Math.hypot(p * 0.8 - x, q * 0.8 - z) < 4.4)) continue; P(['standing_stone_d', 'standing_stone_b', 'standing_stone_d'][i % 3], V.x + x, V.z + z, aim(x, z, 0, 0) + 0.2, { s: 1 + 0.25 * rand2(i, 3, 9) }); }
  P('elven_arch', V.x - 2, V.z + 21.5, 0, { s: 1.15 }); P('elven_arch', V.x + 24, V.z - 4, -1.5); P('elven_arch', V.x - 23.5, V.z - 7, 1.45, { s: 0.95 });
  for (const [x, z, b] of [[-7, 20.4, 0], [3, 21, 1], [-11, 24, 1], [7.4, 24, 0], [22.6, -10, 1], [23.4, 2.6, 0], [-22, -13, 0], [-23, 0, 1], [5, -24, 0], [-5, -25, 1], [0, -26.4, 0]] as const) P(b ? 'elven_column_broken' : 'elven_column', V.x + x, V.z + z, x);
  for (const [k, x, z, y] of [['a', 12, 24.6, 0.2], ['b', -17, 22, 2.6], ['c', 27, 8.6, 1.4], ['a', 28.4, -14, 1.7], ['b', -27, -14.4, 4.7], ['c', -12, -25.4, 3.2], ['a', 13.6, -26, 3.1], ['c', -28, 8, 1.2]] as const) P(`ruin_wall_${k}`, V.x + x, V.z + z, y, { s: 1.1 });
}
function wood(): void {
  const W = place('whisperwood'); P('elven_arch', W.x, W.z - 5.4, 0, { s: 0.95 }); for (const [x, z, b] of [[-5.4, -4.4, 1], [5.6, -4, 0], [-7.6, 1.6, 1], [7.8, 2.2, 1]] as const) P(b ? 'elven_column_broken' : 'elven_column', W.x + x, W.z + z, z);
  for (let i = 0; i < 26; i++) { const a = i * 2.4, r = 4.5 + (i % 9) * 0.55 + rand2(i, 1, 71), x = W.x + Math.cos(a) * r, z = W.z + Math.sin(a) * r; P(['mushroom_red', 'mushroom_brown', 'mushroom_pale'][i % 3], x, z, a, { s: 0.8 + 1.6 * rand2(i, 2, 71) }); }
  for (const id of ['forest_lamp_1', 'forest_lamp_2', 'forest_lamp_3']) { const m = allMarkers().get(id)!; P('standing_stone_d', m.x - Math.sin(m.yaw) * 1.3, m.z - Math.cos(m.yaw) * 1.3, m.yaw, { s: 1.1 }); }
}
function ring(): void {
  const A = place('arena'); P('pavilion_teal', A.x - 41, A.z + 11, aim(-41, 11, -44, 0)); P('pavilion_red', A.x - 40, A.z - 14, aim(-40, -14, -44, 0)); P('pavilion_teal', A.x - 49, A.z + 14, aim(-49, 14, -46, 0), { s: 0.8 });
  for (const s of [-1, 1]) { P('banner_pole', A.x - 32.5, A.z + s * 4.6, -Math.PI / 2, { s: 1.15 }); P('brazier', A.x - 31, A.z + s * 3.4, 0, { s: 1.2 }); } for (const [id, x, z, y] of [['barrel_a', -36, -11, 0], ['crate_long', -36.4, -12.6, 0.4], ['bench_plain', -44, 7, 0.3], ['anvil', -36, 9.4, 1], ['table_trestle', -36.6, -8.6, 1.5], ['shield_kite', -37, 13.2, 0.7], ['hay_bale', -46, -13, 0.4]] as const) P(id, A.x + x, A.z + z, y);
}
/** Way stones for travelling; the stone stands behind the point where the traveller appears. */
function shrines(): void {
  for (const id of ['travel_mereford', 'travel_whisperwood', 'travel_caerVael', 'travel_banditCamp', 'travel_castle', 'travel_crypt', 'travel_arena']) { const m = allMarkers().get(id)!, x = m.x - Math.sin(m.yaw) * 1.7, z = m.z - Math.cos(m.yaw) * 1.7; P('standing_stone_b', x, z, m.yaw); LAMPS.push({ x: m.x - Math.sin(m.yaw) * 1.1, y: heightAt(x, z) + 1.6, z: m.z - Math.cos(m.yaw) * 1.1, r: 8, p: 6, c: GHOST, halo: 0.7 }); }
  for (const i of [1, 2, 3]) { const m = allMarkers().get(`campfire_${i}`)!; P('fire_pit', m.x, m.z); P('crate_small', m.x + 1.7, m.z + 0.6, 0.6); P('sack_lying', m.x - 1.5, m.z - 1.2, 1.2); }
  for (const id of ['lore_01', 'lore_02', 'lore_03', 'lore_04', 'lore_05', 'lore_06', 'lore_07', 'lore_08', 'lore_09', 'lore_10']) { const m = allMarkers().get(id); if (!m) continue; const x = m.x + 0.7 * Math.cos(m.yaw), z = m.z - 0.7 * Math.sin(m.yaw); P('crate_small', x, z, m.yaw, { y: m.y }); P('book', x, z, m.yaw + 0.4, { y: m.y + 0.31 }); }
}
function crypt(): void {
  // above: graves around the forecourt
  for (const [id, x, z, y] of [['gravestone_a', 227.6, -258.6, 0.4], ['gravestone_cross', 229.6, -254.6, 0.1], ['gravestone_b', 226.4, -254, 0.6], ['gravestone_a', 242.8, -259.4, -0.3], ['gravestone_cross', 243.4, -254, -0.5], ['gravestone_b', 240.4, -251, -0.2], ['elven_column_broken', 230.4, -262.4, 0], ['elven_column_broken', 239.8, -262.2, 1]] as const) P(id, x, z, y);
  for (const s of [-1, 1]) P('brazier', 235 + s * 3.6, -262, 0, { fire: GHOST, s: 1.2 });
  // below
  const K = CRYPT, k = (id: string, ox: number, oz: number, yaw = 0, o: O = {}) => P(id, K.x + ox, K.z + oz, yaw, { fire: GHOST, ...o, y: K.y + (o.y ?? 0) + cryptFloor(oz) });
  for (const s of [-1, 1]) {
    k('torch_wall', s * 3.92, 20, -s * 1.5708, { y: 1.9 }); k('torch_wall', s * 3.92, 10, -s * 1.5708, { y: 3.4, dark: true }); k('statue_gothic', s * 2.7, 27.6, Math.PI - s * 0.4, { s: 0.9 });
    for (let i = 0; i < 4; i++) { const z = -3.6 - i * 8.2; k('sarcophagus', s * 15.6, z, s * 1.5708, { s: 1.1 }); k('candelabrum', s * 13.4, z + 1.5, 0, { dark: i % 2 === 0 }); if (i % 2) k('torch_wall', s * 17.42, z - 4, -s * 1.5708, { y: 2.6 }); }
    k('brazier', s * 5.2, -28, 0, { s: 1.2 }); k('crypt_pillar_broken', s * 9, -41, s); k('crypt_pillar_broken', s * 5.5, -50.6, s * 2); k('sarcophagus', s * 13, -46, 0.3 * s, { s: 1.1 }); k('torch_wall', s * 15.42, -45, -s * 1.5708, { y: 2.4 });
    k('brazier', s * 5.4, -66.5, 0, { s: 1.3 }); k('statue_gothic', s * 5.6, -71, Math.PI * 0.5 - s * 1.5708 + (s > 0 ? Math.PI : 0), { s: 1.2 });
    for (let i = 0; i < 4; i++) k('brazier', s * 15.6, -80 - i * 9.6, 0, { s: 1.5 }); k('candelabrum', s * 4.4, -108.6, 0, { s: 1.6 }); k('statue_gothic', s * 7.6, -113.6, 0, { s: 1.7 }); for (let i = 0; i < 3; i++) k('sarcophagus', s * 18, -84 - i * 11, s * 1.5708, { s: 1.15 });
  }
  k('vase', -16.6, -26, 0, { s: 1.5 }); k('vase', -16, -27, 1, { s: 1.2 }); k('pot_brass', 16.6, -3, 0, { s: 1.3 }); k('bust', 16.8, -28.6, -1.5708, { s: 1.6 });
}
