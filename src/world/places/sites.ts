/** Masonry and ground of the places away from the castle: Caer Vael, Whisperwood, arena, crypt mouth, drowned town, castle interiors. */
import { keepOut, paintCobble, paintDirt, paintSand, stamp } from '../layout/biome';
import { CASTLE_Y, place } from '../layout/layout';
import { heightAt, slopeAt } from '../terrain/height';
import { rand2 } from '../core/noise';
import { CANDLE, GHOST } from '../fx/lamps';
import { PUFFS } from '../fx/puffs';
import { HERO_TREES } from '../veg/trees';
import type { Mesher, V2, V3 } from '../build/mesher';
import { way } from './village';
import { ARCHIVE, HALL } from './castle';

const PI = Math.PI;
const OLD: V3 = [0.98, 1.02, 0.98];
export const WEBS: { x: number; y: number; z: number; yaw: number; s: number }[] = [];

export function sitesGround(): void {
  const C = place('banditCamp'), V = place('caerVael'), W = place('whisperwood'), A = place('arena');
  stamp(paintDirt, C.x, C.z, 13, 13, 0, 7, 235, true); stamp(keepOut, C.x, C.z, 22, 22, 0, 2, 255, true); way([[146, 264], [168, 265], [180, 265]], 2, false);
  stamp(paintDirt, V.x, V.z, 9, 9, 0, 6, 200, true); stamp(keepOut, V.x, V.z, 9, 8, 0, 6, 235, true); stamp(paintCobble, V.x, V.z, 5, 5, 0, 3, 200, true);
  stamp(keepOut, W.x, W.z, 6, 6, 0, 4, 250, true); stamp(paintDirt, W.x, W.z, 3.5, 3.5, 0, 4, 170, true);
  stamp(paintSand, A.x, A.z, 21, 21, 0, 1.5, 255, true); stamp(keepOut, A.x, A.z, 32, 32, 0, 2, 255, true); stamp(paintDirt, A.x, A.z, 31, 31, 0, 5, 190, true); way([[318, 350], [340, 350]], 2.6, false);
  stamp(paintCobble, 235, -258, 6, 6, 0, 3, 230, true); stamp(keepOut, 235, -259, 9, 8, 0, 2, 255, true); stamp(paintDirt, 235, -258, 9, 8, 0, 4, 160, true);
  // ancient trees around the shrine, and a gate of oaks on the path
  for (let i = 0; i < 9; i++) { const a = i * 0.7 + 0.35, r = 14 + 3.5 * rand2(i, 1, 91); const x = W.x + Math.sin(a) * r, z = W.z + Math.cos(a) * r; if (Math.hypot(x - (W.x + 5), z - (W.z + 10)) < 7) continue; HERO_TREES.push({ x, z, k: i % 3 ? 'oak_a' : 'oak_c', s: 1.55 + 0.5 * rand2(i, 2, 91) }); }
  for (let i = 0; i < 7; i++) { const a = i * 0.9; HERO_TREES.push({ x: W.x - 72 + Math.sin(a) * 9, z: W.z + 38 + Math.cos(a) * 9, k: 'dead_a', s: 1.1 + 0.4 * rand2(i, 3, 91) }); }
}
export function buildSites(m: Mesher): void { caerVael(m); whisperwood(m); arena(m); cryptMouth(m); drowned(m); hallInside(m); archiveInside(m); }

/** Round tower broken along a ragged line; walls are two shells with a rubble edge. */
function brokenTower(m: Mesher, x: number, z: number, r: number, h: number, seed: number, gap = 0): void {
  const n = 40, y = heightAt(x, z) - 2, th = 1, vn = (t: number, k: number) => { const i = Math.floor(t), f = t - i, a = rand2(i % 9, seed, k), b = rand2((i + 1) % 9, seed, k); return a + (b - a) * f * f * (3 - 2 * f); }; const top = (i: number) => { const a = ((i + n) % n) / n, q = y + 3 + h * Math.max(0.05, 0.30 + 0.62 * Math.sin(a * PI) ** 0.8 - 0.42 * vn(a * 9, 5)); return Math.round((q + 0.9 * rand2(i, seed, 6)) / 0.62) * 0.62; };
  m.at(x, 0, z, gap, () => {
    m.use('elven_stone', OLD); for (let i = 0; i < n; i++) {
      const a = ((i - 0.5) / n) * 2 * PI, b = ((i + 0.5) / n) * 2 * PI, P = (q: number, R: number, Y: number): V3 => [Math.sin(q) * R, Y, Math.cos(q) * R], door = i === 0 || i === 1 || i === n - 1, t0 = Math.max(y + 1, top(i)), y0 = door ? y + 6.4 : y; if (door && t0 < y0 + 0.5) continue;
      m.quad(P(a, r, y0), P(b, r, y0), P(b, r, t0), P(a, r, t0)); m.quad(P(b, r - th, y0), P(a, r - th, y0), P(a, r - th, t0), P(b, r - th, t0)); m.quad(P(a, r, t0), P(b, r, t0), P(b, r - th, t0 + 0.1), P(a, r - th, t0 + 0.1)); const nx = Math.max(y + 1, top(i + 1));
      if (Math.abs(nx - t0) > 0.05) { const lo = Math.min(nx, t0), hi = Math.max(nx, t0); if (nx < t0) m.quad(P(b, r, lo), P(b, r - th, lo), P(b, r - th, hi), P(b, r, hi)); else m.quad(P(b, r - th, lo), P(b, r, lo), P(b, r, hi), P(b, r - th, hi)); }
      if (i === 2 || i === n - 2) m.quad(...(i === 2 ? [P(a, r - th, y), P(a, r, y), P(a, r, y + 6.4), P(a, r - th, y + 6.4)] : [P(b, r, y), P(b, r - th, y), P(b, r - th, y + 6.4), P(b, r, y + 6.4)]) as [V3, V3, V3, V3]);
      if (i % 8 === 4 && t0 > y + 9) m.at(...P((a + b) / 2, r + 0.02, y + 5.4), (a + b) / 2, () => { m.with('glow', [0.05, 0.4, 0.34], () => m.quad([-0.22, 0, 0], [0.22, 0, 0], [0.22, 1.9, 0], [-0.22, 1.9, 0]), 0.05); m.with('elven_stone', 1.2, () => { m.sweep([[-0.32, -0.1], [-0.32, 1.8], [0, 2.3], [0.32, 1.8], [0.32, -0.1]], 0.12, 0.14, 0); }); });
      m.solid(Math.sin((a + b) / 2) * (r - th / 2), (y0 + t0) / 2, Math.cos((a + b) / 2) * (r - th / 2), (PI * r) / n, (t0 - y0) / 2, th / 2, (a + b) / 2);
    }
    m.with('stone_plain', 1.25, () => { m.lathe([[r, y + 7.2], [r + 0.22, y + 7.4], [r + 0.22, y + 7.7], [r, y + 7.95]], n, { a0: 0.42, a1: 2 * PI - 0.42 }); m.lathe([[r + 0.55, y - 1], [r + 0.5, y + 2.6], [r, y + 3]], n, { a0: 0.42, a1: 2 * PI - 0.42 }); });
  });
  for (let i = 0; i < 16; i++) { const a = rand2(i, seed, 7) * 6.283, d = r + 0.8 + 4 * rand2(i, seed, 8) ** 2, X = x + Math.cos(a) * d, Z = z + Math.sin(a) * d, s = 0.25 + 0.5 * rand2(i, seed, 9); m.at(X, heightAt(X, Z) + s * 0.25, Z, a * 3, () => m.with('elven_stone', OLD, () => m.beam([-s, 0, 0], [s, s * (rand2(i, seed, 10) - 0.5), 0.1], s * 0.6, s * 0.5, 0.06))); }
}
function caerVael(m: Mesher): void {
  const V = place('caerVael'); brokenTower(m, V.x - 24, V.z - 24, 5.4, 25, 1, 0.8); brokenTower(m, V.x + 26, V.z - 25, 4.6, 19, 2, -0.8); brokenTower(m, V.x + 31, V.z + 22, 5, 14, 3, -2.4); brokenTower(m, V.x - 4, V.z - 38, 6.4, 32, 4, 0);
  // altar before the northern stones
  m.at(V.x, heightAt(V.x, V.z - 9.4), V.z - 9.4, 0, () => { m.with('stone_plain', 1.2, () => { m.box(0, 0.12, 0, 2.6, 0.14, 1.7, 0.06); m.box(0, 0.36, 0, 2, 0.12, 1.2, 0.06); m.box(0, 0.85, 0, 1.3, 0.4, 0.6, 0.05); m.box(0, 1.32, 0, 1.55, 0.1, 0.78, 0.05, true); }); m.with('glow', [0.06, 0.5, 0.42], () => m.box(0, 0.86, 0.62, 0.7, 0.07, 0.01), 0.1); m.lamp(0, 1.9, 0.6, 9, 7, { c: GHOST, halo: 0.8, tag: 'standing_stones' }); m.solid(0, 0.7, 0, 1.5, 0.72, 0.75); m.solid(0, 0.24, 0, 2.6, 0.26, 1.7); });
  for (const [x, z] of [[-9, 9], [10, -10], [0, 20], [-20, -4]]) PUFFS.push({ x: V.x + x, y: heightAt(V.x + x, V.z + z) + 0.3, z: V.z + z, kind: 'mist', k: 0.6 });
}
function whisperwood(m: Mesher): void {
  const W = place('whisperwood'), y = heightAt(W.x, W.z);
  m.at(W.x, y, W.z - 1, 0, () => { m.with('stone_plain', [1.1, 1.18, 1.1], () => { m.lathe([[4.6, -0.6], [4.5, 0.12], [4.4, 0.16], [3.5, 0.18], [3.4, 0.32], [2.4, 0.34]], 18); m.lathe([[2.42, 0.3], [2.34, 0.5], [0.01, 0.52]], 18); m.lathe([[0.55, 0.5], [0.42, 0.7], [0.36, 1.05], [0.62, 1.2], [0.66, 1.34], [0.5, 1.34], [0.4, 1.22], [0.01, 1.2]], 12, { round: true }); }); m.with('glow', [0.08, 0.6, 0.44], () => m.lathe([[0.46, 1.27], [0.01, 1.27]], 12), 0.18); m.lamp(0, 1.7, 0, 15, 15, { c: GHOST, halo: 1.6, always: true }); m.solidCyl(0, -0.4, 0.17, 0, 4.4); m.solidCyl(0, 0, 0.33, 0, 3.4); m.solidCyl(0, 0, 0.51, 0, 2.36); m.solidCyl(0, 0.4, 1.35, 0, 0.6); });
  PUFFS.push({ x: W.x, y: y + 1.3, z: W.z - 1, kind: 'ghost' });
  // glowing caps in rings and clusters under the old trees
  let lit = 0; for (let i = 0; i < 90; i++) {
    const a = i * 2.39996, r = 9 + 7.4 * Math.sqrt(i) * (0.75 + 0.5 * rand2(i, 1, 93)), x = W.x + Math.cos(a) * r, z = W.z + Math.sin(a) * r; if (slopeAt(x, z) > 0.6) continue; const blue = rand2(i, 2, 93) > 0.6, col: V3 = blue ? [0.14, 0.32, 0.85] : [0.08, 0.6, 0.42], c = 3 + Math.floor(4 * rand2(i, 3, 93));
    for (let k = 0; k < c; k++) { const X = x + (rand2(i, k, 94) - 0.5) * 1.5, Z = z + (rand2(i, k, 95) - 0.5) * 1.5, s = 0.12 + 0.22 * rand2(i, k, 96) ** 2; m.at(X, heightAt(X, Z), Z, k, () => m.detail('fine', () => { m.with('plaster', [0.8, 0.95, 0.9], () => m.lathe([[s * 0.32, -0.05], [s * 0.2, s * 1.2], [s * 0.24, s * 1.75]], 6, { round: true }), 0); m.with('glow', col, () => { m.lathe([[s * 0.25, s * 1.62], [s * 0.98, s * 1.55], [s, s * 1.72], [s * 0.72, s * 2.2], [s * 0.3, s * 2.45], [0.005, s * 2.5]], 9, { round: true }); }, 0.10); })); }
    if (i % 3 === 0 && lit < 26) { lit++; m.lamp(x - W.x + W.x, heightAt(x, z) + 0.7, z, 6.5, 4.5, { c: blue ? [0.25, 0.5, 1] : [0.2, 1, 0.7], halo: 0.9 }); }
  }
  // the spiders' den: webs between the dead trunks, wrapped prey
  const D: V2 = [W.x - 72, W.z + 38]; for (let i = 0; i < 12; i++) { const a = i * 0.9 + 0.45, r = 7.5 + 2.4 * (i % 3), x = D[0] + Math.sin(a) * r, z = D[1] + Math.cos(a) * r; WEBS.push({ x, y: heightAt(x, z) + 1.9 + (i % 4) * 0.8, z, yaw: a + (i % 2 ? 0.5 : 1.4), s: 1.7 + 1.2 * rand2(i, 4, 93) }); }
  for (let i = 0; i < 9; i++) { const a = i * 1.7, r = 3 + (i % 4) * 1.6, x = D[0] + Math.sin(a) * r, z = D[1] + Math.cos(a) * r, s = 0.35 + 0.3 * rand2(i, 6, 93), g = heightAt(x, z); m.at(x, i % 3 ? g : g + 2.6, z, a, () => m.with('plaster', [0.78, 0.78, 0.74], () => m.lathe([[0.02, -0.1], [s * 0.7, s * 0.4], [s * 0.8, s * 1.1], [s * 0.4, s * 2], [0.04, s * 2.3], [0.012, i % 3 ? s * 2.4 : s * 2.3 + 3]], 8, { round: true }), 0.2)); }
  PUFFS.push({ x: D[0], y: heightAt(D[0], D[1]) + 0.3, z: D[1], kind: 'mist', k: 0.7 });
}
function arena(m: Mesher): void {
  const A = place('arena'), y = 24, n = 56, R = 20.6, g = 0.115; // half angle of a gateway
  m.at(A.x, y, A.z, 0, () => {
    const seg = (r0: number, r1: number, f: (a0: number, a1: number) => void) => { void r0; void r1; for (const q of [0, 1]) f(PI / 2 + PI * q + g * (q ? 1 : 1), PI / 2 + PI * (q + 1) - g); };
    m.with('sand', [1.12, 1.0, 0.82], () => { m.lathe([[R, 0.03], [13, 0.035], [6, 0.04], [0.01, 0.045]], 40, { round: true }); m.quad([-R - 9.6, 0.02, 2.3], [R + 9.6, 0.02, 2.3], [R + 9.6, 0.02, -2.3], [-R - 9.6, 0.02, -2.3]); }, 0.0); m.use('ashlar', [1.1, 1.02, 0.88]); const T = 5, tw = 1.5, th = 0.62, h0 = 2.7;
    seg(0, 0, (a, b) => {
      const o = { a0: a, a1: b }; m.with('ashlar', [1.12, 1.03, 0.88], () => { m.lathe([[R, h0 - 0.3], [R, -0.6]], n / 2, { ...o, round: true, inside: false }); m.lathe([[R - 0.18, h0 - 0.02], [R - 0.18, h0 - 0.32], [R, h0 - 0.34]], n / 2, o); m.lathe([[R - 0.18, h0], [R + 0.5, h0 + 0.02]].reverse() as V2[], n / 2, o); });
      for (let t = 0; t < T; t++) { const r = R + 0.5 + t * tw, yy = h0 - 0.45 + t * th; m.with(t % 2 ? 'ashlar' : 'fieldstone', [1.02, 0.96, 0.85], () => { m.lathe([[r + tw, yy], [r, yy]], n / 2, o); m.lathe([[r + tw, yy + th], [r + tw, yy]], n / 2, { ...o, round: true }); }); m.detail('fine', () => m.with('planks', 0.85, () => { m.lathe([[r + tw - 0.05, yy + 0.4], [r + tw - 0.65, yy + 0.4]], n / 2, o); m.lathe([[r + tw - 0.65, yy + 0.4], [r + tw - 0.65, yy + 0.3]], n / 2, o); })); }
      const ro = R + 0.5 + T * tw, yo = h0 - 0.45 + T * th; m.with('ashlar', [1.08, 1, 0.87], () => { m.lathe([[ro, yo], [ro + 1.8, yo]].reverse() as V2[], n / 2, o); m.lathe([[ro + 1.8, -2.5], [ro + 1.8, yo + 1.1]], n / 2, { ...o, round: true }); m.lathe([[ro + 1.8, yo + 1.1], [ro + 1.35, yo + 1.1]], n / 2, o); m.lathe([[ro + 1.35, yo + 1.1], [ro + 1.35, yo]], n / 2, { ...o, round: true }); m.lathe([[ro + 1.8, 2.4], [ro + 2, 2.55], [ro + 2, 2.8], [ro + 1.8, 2.95]], n / 2, o); });
      // pilasters, arches of shadow, banner masts on the outer wall
      const k = 11; for (let i = 0; i <= k; i++) { const q = a + ((b - a) * i) / k; m.at(Math.sin(q) * (ro + 1.8), 0, Math.cos(q) * (ro + 1.8), q, () => { m.with('ashlar', [1.14, 1.05, 0.9], () => { m.box(0, yo / 2 - 1, 0.2, 0.5, yo / 2 + 1.4, 0.3, 0.06); m.box(0, yo + 1.2, -0.1, 0.42, 0.35, 0.42, 0.08); }); if (i % 2 === 0) { m.with('timber', 0.7, () => m.beam([0, yo + 1.3, -0.1], [0, yo + 5.4, -0.1], 0.06, 0.06)); const c: V3 = i % 4 ? [0.10, 0.34, 0.36] : [0.55, 0.12, 0.10]; m.with('cloth', c, () => { m.quad([0.05, yo + 3.4, -0.1], [1.7, yo + 4.1, -0.05], [1.7, yo + 4.4, -0.05], [0.05, yo + 5.3, -0.1]); m.quad([1.7, yo + 4.1, -0.07], [0.05, yo + 3.4, -0.12], [0.05, yo + 5.3, -0.12], [1.7, yo + 4.4, -0.07]); }, 0.3); } else m.with('iron', 0.8, () => m.at(0, yo + 1.5, -0.1, 0, () => { m.lathe([[0.1, 0], [0.32, 0.5], [0.36, 0.62], [0.3, 0.62], [0.1, 0.4]], 9, { round: true }); m.lamp(0, 0.55, 0, 16, 18, { flame: 0.8, halo: 1.5 }); })); }); }
      const c = 22; for (let i = 0; i < c; i++) { const q = a + ((b - a) * (i + 0.5)) / c, w = ((b - a) * (R + 6)) / c / 2, S = (r0: number, r1: number, yb: number, yt: number) => m.solid(Math.sin(q) * ((r0 + r1) / 2), (yb + yt) / 2, Math.cos(q) * ((r0 + r1) / 2), (w * r1) / (R + 6) + 0.1, (yt - yb) / 2, (r1 - r0) / 2, q); S(R, R + 0.5, -1, h0 + 0.6); for (let t = 0; t < T; t++) S(R + 0.5 + t * tw, R + 0.5 + (t + 1) * tw, -0.5, h0 - 0.45 + t * th); S(ro, ro + 1.35, -0.5, yo); S(ro + 1.35, ro + 1.8, -1, yo + 1.1); }
    });
    for (const s of [-1, 1]) m.at(0, 0, 0, (s * PI) / 2, () => {
      const r1 = R + 0.5 + T * tw + 1.8, w = R * g; m.use('ashlar', [1.12, 1.03, 0.88]); // cheek walls of the passage
      for (const e of [-1, 1]) { m.at(e * (w + 0.35), 0, (R + r1) / 2, e > 0 ? -PI / 2 : PI / 2, () => m.quad([-(r1 - R) / 2 - 0.3, -0.6, 0.35], [(r1 - R) / 2 + 0.3, -0.6, 0.35], [(r1 - R) / 2 + 0.3, 6.3, 0.35], [-(r1 - R) / 2 - 0.3, 6.3, 0.35])); m.box(e * (w + 0.75), 3.2, r1 + 0.1, 0.75, 3.8, 0.6, 0.08); m.box(e * (w + 0.75), 7.15, r1 + 0.1, 0.9, 0.18, 0.75, 0.08, true); m.at(e * (w + 0.75), 7.3, r1 + 0.1, 0, () => m.pinnacle(0.4, 2.6)); m.at(e * (w + 0.75), 0, r1 + 0.7, 0, () => m.torch(2.6, 0, 18, 15)); m.solid(e * (w + 0.6), 3, (R + r1) / 2, 0.55, 3.6, (r1 - R) / 2 + 0.6); }
      m.at(0, 0, r1 + 0.65, 0, () => { m.wall([[-w - 0.6, 4.2], [w + 0.6, 4.2], [w + 0.6, 7], [0, 8.4], [-w - 0.6, 7]], [], { th: 1.1 }); m.with('ashlar', [1.2, 1.1, 0.94], () => m.sweep([[-w, 4.2], [w, 4.2]], 0.2, 0.12, -1.1)); m.with('gold', 1, () => m.at(0, 6.1, 0.1, 0, () => m.xfRing(0.62, 0.09))); });
      m.with('cloth', s > 0 ? [0.55, 0.12, 0.1] : [0.1, 0.34, 0.36], () => { for (const e of [-1, 1]) m.quad([e * (w + 0.75) - 0.42, 3.4, r1 + 0.73], [e * (w + 0.75) + 0.42, 3.4, r1 + 0.73], [e * (w + 0.75) + 0.42, 6.6, r1 + 0.73], [e * (w + 0.75) - 0.42, 6.6, r1 + 0.73]); }, 0.3);
      m.solid(0, 6.3, (R + r1) / 2 + 3, w + 0.5, 1.9, 1.2);
    });
  });
}
function cryptMouth(m: Mesher): void {
  const y = 41; m.at(235, y, -266, 0, () => {
    m.use('crypt_stone', [0.95, 1, 1]); m.wall([[-6.4, -1.5], [6.4, -1.5], [6.4, 5.4], [3.4, 6.6], [0, 9.4], [-3.4, 6.6], [-6.4, 5.4]], [{ x: 0, y: 0, w: 3, h: 4.3, kind: 'gate', d: 1.4, glass: null, k: 0.62 }], { th: 0 });
    m.with('stone_plain', 1.1, () => { m.course(12.8, 5.2, 0.24, 0.45); for (const s of [-1, 1]) { m.at(s * 2.7, 0, 0, 0, () => m.buttress(-1, 6.4, 1.05, 1.3, 2.8)); m.at(s * 5.9, 0, 0, 0, () => m.buttress(-1, 5, 1.2, 1.5, 2.2)); } }); m.with('iron', 0.05, () => m.quad([-1.6, 0, -1.45], [1.6, 0, -1.45], [1.6, 4.4, -1.45], [-1.6, 4.4, -1.45]));
    m.at(0, 6.4, 0.06, 0, () => m.with('glow', [0.05, 0.42, 0.36], () => m.xfRing(0.66, 0.07), 0.12)); m.lamp(0, 5.2, 1.2, 12, 9, { c: GHOST, halo: 0.9 });
    m.box(0, 3, -5, 6.4, 4.4, 4.9); for (let i = 0; i < 3; i++) m.box(0, -0.05 - i * 0.16 + 0.1, 1.4 + i * 0.5, 2.6 + i * 0.4, 0.1, 0.9, 0.03);
    for (const s of [-1, 1]) m.solid(s * 3.95, 3, -0.8, 2.45, 4.5, 0.85); m.solid(0, 6.5, -0.8, 1.6, 2.1, 0.85); m.solid(0, 2.5, -1.7, 1.6, 3, 0.2);
  });
  PUFFS.push({ x: 235, y: y + 0.2, z: -262, kind: 'ghost', k: 2 }, { x: 235, y: y + 0.3, z: -255, kind: 'mist', k: 0.5 });
}
/** The old town under the mere: roofless walls and a leaning belfry, still lit. */
function drowned(m: Mesher): void {
  const cx = 8, cz = 70; for (let i = 0; i < 17; i++) {
    const a = i * 2.39996, r = 9 + 8.6 * Math.sqrt(i), x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r * 0.75, g = heightAt(x, z); if (g > -5) continue; const hx = 3 + 1.6 * rand2(i, 1, 97), hz = 2.4 + 1.2 * rand2(i, 2, 97), top = Math.min(-1.7 - g, 4.6 + 2 * rand2(i, 3, 97)), yaw = a * 1.7;
    m.at(x, g, z, yaw, () => { m.use('ruin_stone', [0.75, 0.9, 0.85]); for (let s = 0; s < 4; s++) { const w = s % 2 ? hz : hx, d = s % 2 ? hx : hz; m.at(0, 0, 0, (s * PI) / 2, () => m.at(0, 0, d, 0, () => { const t = (k: number) => top * (0.45 + 0.55 * rand2(i * 4 + s, k, 98)); m.wall([[-w, -1], [w, -1], [w, t(0)], [w * 0.4, t(1)], [-w * 0.2, s % 2 ? top : t(2)], [-w, t(3)]], [], { th: 0.5 }); for (const q of [-0.5, 0.45]) if (t(1) > 2.3) m.with('glow', [0.05, 0.55, 0.40], () => m.quad([q * w - 0.35, 0.9, 0.02], [q * w + 0.35, 0.9, 0.02], [q * w + 0.35, 2.1, 0.02], [q * w - 0.35, 2.1, 0.02]), 0.16); })); } m.lamp(0, 3.4, 0, 17, 150, { c: GHOST, halo: 0, always: true });
      const e = top * 0.8, rg = Math.min(-1.2 - g - e, hz * 1.1); m.with('timber', [0.5, 0.75, 0.7], () => { for (let k = 0; k < 7; k++) { if (rand2(i, k, 99) < 0.2) continue; const X = -hx + (2 * hx * k) / 6; for (const s of [-1, 1]) m.beam([X, e, s * hz], [X + 0.1, e + rg, 0], 0.09, 0.12); } m.beam([-hx, e + rg, 0], [hx * 0.8, e + rg - 0.2, 0], 0.12); }); m.with('slate', [0.7, 1, 0.95], () => { const s = i % 2 ? 1 : -1, X0 = -hx * (0.2 + 0.8 * rand2(i, 8, 99)), X1 = hx * (0.3 + 0.7 * rand2(i, 9, 99)), P: V3[] = [[X0, e, s * hz], [X1, e, s * hz], [X1 - 0.6, e + rg, 0], [X0 + 0.5, e + rg, 0]]; if (s > 0) m.quad(P[0], P[1], P[2], P[3]); else m.quad(P[1], P[0], P[3], P[2]); m.at(0, 0.08, 0, 0, () => { if (s < 0) m.quad(P[0], P[1], P[2], P[3]); else m.quad(P[1], P[0], P[3], P[2]); }); }); });
  }
  const g = heightAt(cx, cz); m.at(cx, g, cz, 0.3, () => { m.use('ruin_stone', [0.8, 0.95, 0.9]); const H = -g - 1.1; for (let s = 0; s < 4; s++) m.at(0, 0, 0, (s * PI) / 2, () => m.at(0, 0, 2.3, 0, () => { m.panel(4.6, -1, H, [{ x: 0, y: H - 3.4, w: 1.5, h: 2.6, kind: 'round', d: 0.5, glass: null }], { th: 0.5 }); m.course(4.6, H - 4, 0.2, 0.3); })); m.with('glow', [0.06, 0.6, 0.44], () => m.at(0, H - 2.6, 0, 0, () => m.lathe([[0.5, 0], [0.62, 0.3], [0.4, 1], [0.05, 1.2]], 10, { round: true })), 0.3); m.lamp(0, H - 1.5, 0, 26, 200, { c: GHOST, halo: 0, always: true }); });
}
const SPINE: V3[] = [[0.42, 0.10, 0.08], [0.12, 0.20, 0.13], [0.10, 0.14, 0.30], [0.38, 0.24, 0.10], [0.24, 0.12, 0.08], [0.50, 0.40, 0.24], [0.20, 0.09, 0.20], [0.16, 0.15, 0.14]];
/** Tall case, foot at y = 0, open towards +z, every board full of books. */
export function bookcase(m: Mesher, w: number, h: number, seed: number): void {
  const d = 0.42, n = Math.floor((h - 0.3) / 0.46), step = (h - 0.3) / n, hw = w / 2;
  m.with('timber', [0.55, 0.42, 0.32], () => { for (const s of [-1, 1]) m.box(s * hw, h / 2, d / 2, 0.045, h / 2, d / 2, 0.012); m.quad([-hw, 0, 0.02], [hw, 0, 0.02], [hw, h, 0.02], [-hw, h, 0.02]); m.box(0, h + 0.05, d / 2, hw + 0.09, 0.06, d / 2 + 0.06, 0.03, true); m.box(0, 0.09, d / 2 + 0.01, hw, 0.09, d / 2, 0.01); for (let i = 1; i <= n; i++) m.box(0, 0.18 + i * step, d / 2, hw, 0.022, d / 2 - 0.01, 0, true); }, 0);
  m.detail('tiny', () => {
    for (let i = 0; i < n; i++) {
      const y = 0.2 + i * step; let x = -hw + 0.07, k = 0; while (x < hw - 0.12) {
        const r = rand2(k, i, seed), r2 = rand2(k, i, seed + 1), t = 0.032 + 0.05 * r, H = step * (0.60 + 0.28 * r2), z = 0.30 + 0.08 * rand2(k, i, seed + 2); k++; if (r > 0.965) { x += 0.16; continue; } const c = SPINE[Math.floor(r2 * 97) % SPINE.length], q = 0.75 + 0.6 * rand2(k, i, seed + 3), L = r2 > 0.93 ? 0.09 : 0; if (x + t > hw - 0.06) break;
        m.with('cloth', [c[0] * q, c[1] * q, c[2] * q], () => { m.quad([x, y, z], [x + t, y, z], [x + t + L, y + H, z], [x + L, y + H, z]); m.quad([x + t, y, z], [x + t, y, 0.05], [x + t + L, y + H, 0.05], [x + t + L, y + H, z]); }, 0); m.with('plaster', [0.72, 0.62, 0.44], () => m.quad([x + L, y + H, z - 0.01], [x + t + L, y + H, z - 0.01], [x + t + L, y + H, 0.05], [x + L, y + H, 0.05]), 0);
        if (r2 > 0.35) m.with('gold', 1, () => { for (const f of r > 0.5 ? [0.2, 0.78] : [0.7]) m.quad([x + L * f, y + H * f, z + 0.003], [x + t + L * f, y + H * f, z + 0.003], [x + t + L * f, y + H * f + 0.018, z + 0.003], [x + L * f, y + H * f + 0.018, z + 0.003]); }, 0); x += t + L + 0.004;
      }
    }
  });
  m.solid(0, h / 2, d / 2, hw + 0.05, h / 2, d / 2);
}
/** Open timber roof seen from below: boarding, trusses, purlins. Frame: ridge along x, walls at y = eave. */
function openRoof(m: Mesher, L: number, w: number, eave: number, ridge: number, bays: number): void {
  const h = w / 2; m.with('planks', [0.52, 0.42, 0.34], () => { for (const s of [0, PI]) m.at(0, 0, 0, s, () => { for (let i = 0; i < bays; i++) { const a = -L / 2 + (L * i) / bays, b = -L / 2 + (L * (i + 1)) / bays; m.quad([b, eave - 0.1, h], [a, eave - 0.1, h], [a, eave + ridge * 0.93, 0], [b, eave + ridge * 0.93, 0]); } }); }, 0);
  m.with('timber', [0.62, 0.5, 0.4], () => { for (let i = 0; i <= bays; i++) { const x = -L / 2 + (L * i) / bays; for (const s of [-1, 1]) { m.beam([x, eave - 0.2, s * (h - 0.1)], [x, eave + ridge * 0.9, 0], 0.17, 0.2); m.beam([x, eave - 0.05, s * h], [x, eave - 0.05, s * h * 0.52], 0.17, 0.17); m.beam([x, eave - 2.8, s * (h - 0.08)], [x, eave - 0.1, s * h * 0.55], 0.13, 0.13); m.beam([x, eave, s * h * 0.54], [x, eave + ridge * 0.44, s * h * 0.54], 0.14, 0.14); } m.beam([x, eave + ridge * 0.43, -h * 0.56], [x, eave + ridge * 0.43, h * 0.56], 0.15, 0.17); m.beam([x, eave + ridge * 0.44, 0], [x, eave + ridge * 0.9, 0], 0.12, 0.12); } for (const s of [-1, 1]) for (const t of [0.3, 0.62]) m.beam([-L / 2, eave + ridge * t * 0.92, s * h * (1 - t)], [L / 2, eave + ridge * t * 0.92, s * h * (1 - t)], 0.1, 0.1); }, 0);
}
function chandelier(m: Mesher, x: number, y: number, z: number, r: number, drop: number, p: number): void {
  m.at(x, y, z, 0, () => { m.with('iron', 0.8, () => { m.lathe([[r - 0.06, -0.05], [r + 0.06, -0.05], [r + 0.06, 0.06], [r - 0.06, 0.06], [r - 0.06, -0.05]], 16); for (let i = 0; i < 4; i++) { const a = (i * PI) / 2; m.beam([Math.sin(a) * r, 0.05, Math.cos(a) * r], [0, r * 0.9, 0], 0.02, 0.02, 0); } m.beam([0, r * 0.88, 0], [0, drop, 0], 0.02, 0.02, 0); }); for (let i = 0; i < 8; i++) { const a = (i / 8) * 2 * PI; m.at(Math.sin(a) * r, 0.06, Math.cos(a) * r, 0, () => { m.with('plaster', [1, 0.96, 0.8], () => m.lathe([[0.04, 0], [0.035, 0.2], [0.005, 0.2]], 6), 0); m.with('glow', [1, 0.6, 0.2], () => m.lathe([[0.012, 0.2], [0.025, 0.26], [0.004, 0.36]], 5, { round: true }), 1); }); } m.lamp(0, 0.1, 0, 21, p * 2.6, { c: CANDLE, halo: 1.6, always: true }); });
}
function hallInside(m: Mesher): void {
  const L = HALL.len - 2.2, w = HALL.w - 2.4; m.at(HALL.x, CASTLE_Y, HALL.z, 0, () => {
    m.with('floor_tiles', [1.05, 0.98, 0.9], () => { for (let i = 0; i < 8; i++) m.quad([-L / 2 + (L * i) / 8, 0.05, w / 2], [-L / 2 + (L * (i + 1)) / 8, 0.05, w / 2], [-L / 2 + (L * (i + 1)) / 8, 0.05, -w / 2], [-L / 2 + (L * i) / 8, 0.05, -w / 2]); }, 0); m.solid(0, -0.45, 0, L / 2, 0.5, w / 2);
    m.with('ashlar', 1.05, () => { m.box(-19, 0.35, 0, 2.95, 0.3, w / 2, 0.05); m.box(-15.75, 0.18, 0, 0.35, 0.14, w / 2, 0.04); }, 0); m.solid(-19, 0.33, 0, 2.95, 0.33, w / 2); m.solid(-15.75, 0.16, 0, 0.35, 0.16, w / 2);
    m.with('cloth', [0.42, 0.07, 0.08], () => { for (let i = 0; i < 10; i++) m.quad([-15.3 + i * 3.6, 0.075, 0.85 + 0.0], [-11.7 + i * 3.6, 0.075, 0.85], [-11.7 + i * 3.6, 0.075, -0.85], [-15.3 + i * 3.6, 0.075, -0.85]); }, 0);
    for (const z of [-4.1, 0, 4.1]) { m.with('planks', [0.8, 0.66, 0.52], () => { m.box(3.5, 0.82, z, 13.2, 0.045, 0.62, 0.02, true); }, 0); m.with('timber', 0.7, () => { for (let i = 0; i < 8; i++) { const x = -8.8 + i * 3.5; for (const s of [-1, 1]) m.box(x, 0.42, z + s * 0.42, 0.06, 0.38, 0.05, 0.01); m.box(x, 0.2, z, 0.05, 0.05, 0.4); } for (const s of [-1, 1]) { m.box(3.5, 0.5, z + s * 1.12, 13.2, 0.03, 0.17, 0.01, true); for (let i = 0; i < 8; i++) m.box(-8.8 + i * 3.5, 0.26, z + s * 1.12, 0.05, 0.22, 0.14); } }, 0); m.solid(3.5, 0.43, z, 13.2, 0.42, 0.62); for (const s of [-1, 1]) m.solid(3.5, 0.26, z + s * 1.12, 13.2, 0.26, 0.17); }
    m.with('planks', [0.7, 0.56, 0.44], () => m.box(-17.8, 1.42, 0, 0.55, 0.05, 5.6, 0.02, true), 0); m.with('timber', 0.6, () => { for (let i = 0; i < 5; i++) m.box(-17.8, 1.02, -5 + i * 2.5, 0.35, 0.36, 0.07, 0.02); }, 0); m.solid(-17.8, 1.04, 0, 0.55, 0.4, 5.6);
    openRoof(m, L, w + 0.6, HALL.eave, HALL.ridge - 0.6, 8); for (let i = 0; i < 4; i++) for (const s of [-1, 1]) chandelier(m, -14 + i * 9.6, 7.6, s * 2.6, 1.05, 10.6, 17);
    for (let i = 0; i <= 8; i++) for (const s of [0, PI]) m.at(0, 0, 0, s, () => m.at(-HALL.len / 2 + (HALL.len * i) / 8, 0, -w / 2 - 0.02, 0, () => m.with('ashlar', [1.14, 1.08, 0.98], () => { if (i > 0 && i < 8) { m.lathe([[0.3, 0], [0.24, 0.3], [0.17, 0.4], [0.17, HALL.eave - 3.2], [0.3, HALL.eave - 2.9], [0.32, HALL.eave - 2.7]], 8, { round: true, a0: -PI / 2, a1: PI / 2 }); } }, 0)));
  });
}
function archiveInside(m: Mesher): void {
  const L = ARCHIVE.len - 2, w = ARCHIVE.w - 2; m.at(ARCHIVE.x, CASTLE_Y, ARCHIVE.z, ARCHIVE.yaw, () => {
    m.with('planks', [0.72, 0.6, 0.48], () => { for (let i = 0; i < 6; i++) m.quad([-L / 2 + (L * i) / 6, 0.05, w / 2], [-L / 2 + (L * (i + 1)) / 6, 0.05, w / 2], [-L / 2 + (L * (i + 1)) / 6, 0.05, -w / 2], [-L / 2 + (L * i) / 6, 0.05, -w / 2]); }, 0); m.solid(0, -0.45, 0, L / 2, 0.5, w / 2);
    // gallery along the back wall
    m.with('planks', [0.6, 0.48, 0.38], () => { m.box(0, 4.9, -w / 2 + 1.1, L / 2, 0.09, 1.1, 0, true); }, 0); m.with('timber', 0.6, () => { for (let i = 0; i <= 10; i++) { const x = -L / 2 + 0.2 + ((L - 0.4) * i) / 10; m.box(x, 2.45, -w / 2 + 2.1, 0.11, 2.42, 0.11, 0.03); m.beam([x, 3.9, -w / 2 + 2.1], [x, 4.8, -w / 2 + 1.2], 0.07); m.box(x, 5.5, -w / 2 + 2.12, 0.06, 0.55, 0.06, 0.02); } m.box(0, 6.02, -w / 2 + 2.12, L / 2, 0.05, 0.07, 0.02, true); m.detail('fine', () => { for (let i = 0; i < 76; i++) m.box(-L / 2 + 0.3 + i * 0.495, 5.45, -w / 2 + 2.12, 0.022, 0.52, 0.022); }); }, 0);
    m.solid(0, 4.9, -w / 2 + 1.1, L / 2, 0.1, 1.1);
    for (let i = 0; i < 11; i++) { const x = -L / 2 + 1.75 + i * 3.45; m.at(x, 0.05, -w / 2 + 0.02, 0, () => bookcase(m, 3.3, 4.5, 200 + i)); if (i % 2 === 0) m.at(x, 5, -w / 2 + 0.02, 0, () => bookcase(m, 1.7, 2.9, 240 + i)); }
    for (const x of [-15.4, -11.4, -7.4, 7.4, 11.4, 15.4]) for (const s of [-1, 1]) m.at(x, 0.05, -0.9, (s * PI) / 2, () => m.at(0, 0, 0.0, 0, () => bookcase(m, 2.5, 3.3, 300 + x * 2 + s)));
    openRoof(m, L, w + 0.6, 14.5, 11.4, 7); for (const x of [-13, -4.5, 4.5, 13]) chandelier(m, x, 6.4, 1.6, 0.9, 10, 15);
  });
}
