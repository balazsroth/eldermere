/**
 * The Sunken Crypt, 300 m below its door: stair, pillared hall, flooded chamber, stair, antechamber, throne room.
 * Frame: origin at CRYPT, the way leads towards -z; floor heights follow `cryptFloor`.
 */
import { CRYPT, cryptFloor } from '../layout/markers';
import { GHOST } from '../fx/lamps';
import { PUFFS } from '../fx/puffs';
import { rand2 } from '../core/noise';
import { Mesher, type V2, type V3 } from '../build/mesher';

const PI = Math.PI, WALL: V3 = [0.86, 0.95, 0.98], TRIM: V3 = [1.05, 1.12, 1.12];
export const POOL = { z0: -36, z1: -54, hw: 16, y: -5.18 };

/** Pointed barrel vault along z, seen from below. */
function vault(m: Mesher, x: number, w: number, spring: number, rise: number, z0: number, z1: number, ribs: number): void {
  const h = w / 2, P: V2[] = [], n = 7, k = (h * h + rise * rise) / (2 * h), a = Math.asin(Math.min(1, rise / k)); for (let i = 0; i <= n; i++) { const t = (a * i) / n; P.push([h - k + Math.cos(t) * k, spring + Math.sin(t) * k]); } const A: V2[] = [...P, ...P.slice(0, -1).reverse().map(([p, q]): V2 => [-p, q])], len = Math.abs(z1 - z0), s = Math.max(1, Math.round(len / 5));
  m.at(x, 0, 0, 0, () => {
    m.use('crypt_stone', WALL); for (let j = 0; j < s; j++) { const a0 = z0 + ((z1 - z0) * j) / s, a1 = z0 + ((z1 - z0) * (j + 1)) / s; for (let i = 0; i < A.length - 1; i++) m.quad([A[i][0], A[i][1], a1], [A[i][0], A[i][1], a0], [A[i + 1][0], A[i + 1][1], a0], [A[i + 1][0], A[i + 1][1], a1]); }
    m.with('ruin_stone', TRIM, () => { for (let j = 0; j <= ribs; j++) m.at(0, 0, z0 + ((z1 - z0) * j) / Math.max(1, ribs), 0, () => m.sweep(A, 0.2, 0.24, -0.24)); m.sweepZ([0, spring + rise - 0.12], 0.16, z0, z1); });
  });
}
/** Side walls of a hall with a plinth and engaged shafts. */
function sides(m: Mesher, hw: number, y0: number, y1: number, z0: number, z1: number, step: number): void {
  for (const s of [-1, 1]) m.at(s * hw, 0, (z0 + z1) / 2, (-s * PI) / 2, () => { const w = Math.abs(z1 - z0); m.use('crypt_stone', WALL); m.panel(w, y0 - 0.3, y1); m.with('ruin_stone', TRIM, () => { m.box(0, y0 + 0.25, 0.1, w / 2, 0.35, 0.12, 0.05); m.course(w, y1 - 0.35, 0.24, 0.4); const n = Math.max(1, Math.round(w / step)); for (let i = 0; i <= n; i++) m.at(-w / 2 + (w * i) / n, 0, 0, 0, () => m.lathe([[0.42, y0], [0.36, y0 + 0.5], [0.26, y0 + 0.62], [0.26, y1 - 1.1], [0.42, y1 - 0.75], [0.46, y1 - 0.45]], 8, { round: true, a0: -PI / 2, a1: PI / 2 })); }); m.solid(0, (y0 + y1) / 2, -0.5, w / 2 + 0.5, (y1 - y0) / 2 + 1, 0.5); });
}
/** Cross wall at z with a pointed opening; `f` = +1 shows its face towards +z. */
function across(m: Mesher, hw: number, y0: number, top: number, z: number, f: number, dw: number, dh: number, low = y0): void {
  m.at(0, 0, z, f > 0 ? 0 : PI, () => { m.use('crypt_stone', WALL); m.panel(hw * 2, low - 0.3, top, dw ? [{ x: 0, y: y0, w: dw, h: dh, kind: 'gate', d: 0.01, glass: null, k: 0.62 }] : []); if (dw) m.with('ruin_stone', TRIM, () => m.course(hw * 2, y0 + dh + 0.7, 0.2, 0.35)); });
  if (dw) { for (const s of [-1, 1]) m.solid(s * (hw + dw / 2) / 2, (low + top) / 2, z - f * 0.5, (hw - dw / 2) / 2, (top - low) / 2 + 1, 0.5); m.solid(0, (y0 + dh * 0.8 + top) / 2, z - f * 0.5, dw / 2, (top - y0 - dh * 0.8) / 2, 0.5); } else m.solid(0, (low + top) / 2, z - f * 0.5, hw, (top - low) / 2 + 1, 0.5);
}
function floor(m: Mesher, hw: number, y: number, z0: number, z1: number, tint: V3 | number = 1): void { m.with('crypt_floor', tint, () => { const nx = Math.ceil(hw / 5), nz = Math.ceil(Math.abs(z1 - z0) / 8); for (let i = -nx; i < nx; i++) for (let j = 0; j < nz; j++) { const a = (hw * i) / nx, b = (hw * (i + 1)) / nx, c = z0 + ((z1 - z0) * j) / nz, d = z0 + ((z1 - z0) * (j + 1)) / nz; m.quad([a, y, c], [b, y, c], [b, y, d], [a, y, d]); } }); m.solid(0, y - 0.5, (z0 + z1) / 2, hw + 0.5, 0.5, Math.abs(z1 - z0) / 2 + 0.05); }
function stairs(m: Mesher, hw: number, z0: number, z1: number): void {
  const y0 = cryptFloor(z0), y1 = cryptFloor(z1), n = Math.round(Math.abs(y1 - y0) / 0.17), dz = (z1 - z0) / n, dy = (y1 - y0) / n; m.with('crypt_floor', 1.05, () => { for (let i = 0; i < n; i++) { const y = y0 + dy * (i + 0.5) + 0.085, a = z0 + dz * i, b = a + dz; m.quad([-hw, y, a], [hw, y, a], [hw, y, b], [-hw, y, b]); m.at(0, 0, b, PI, () => m.quad([-hw, y + dy, 0], [hw, y + dy, 0], [hw, y, 0], [-hw, y, 0])); } });
  const l = Math.hypot(z1 - z0, y1 - y0), p = Math.atan2(y0 - y1, Math.abs(z1 - z0)); m.solid(0, (y0 + y1) / 2 - 0.5 / Math.cos(p), (z0 + z1) / 2, hw + 0.5, 0.5, l / 2 + 0.1, 0, -p);
}
function pillar(m: Mesher, x: number, z: number, y0: number, y1: number, r: number, broken = false): void {
  m.at(x, y0, z, 0, () => { const H = broken ? 2.2 + rand2(x, z, 5) * 2.4 : y1 - y0; m.with('ruin_stone', TRIM, () => { m.lathe([[r * 1.75, -0.1], [r * 1.75, 0.35]], 4, { phase: PI / 4 }); m.lathe([[r * 1.75, 0.35], [r * 1.35, 0.5]], 4, { phase: PI / 4 }); m.lathe([[r * 1.3, 0.5], [r * 1.34, 0.66], [r * 1.08, 0.85], [r, 0.95]], 12, { round: true }); if (!broken) { m.lathe([[r, H - 1.5], [r * 1.15, H - 1.35], [r * 1.05, H - 1.2], [r * 1.5, H - 0.55], [r * 1.66, H - 0.4]], 12, { round: true }); m.lathe([[r * 2.1, H - 0.42], [r * 2.1, H - 0.05]], 4, { phase: PI / 4 }); m.lathe([[r * 1.3, H - 0.43], [r * 2.1, H - 0.42]].map((q) => q as V2), 4, { phase: PI / 4 }); } });
    m.with('crypt_stone', TRIM, () => { const e = broken ? H : H - 1.45; m.lathe([[r, 0.9], [r * 0.94, e]], 12, { round: true }); if (broken) m.lathe([[r * 0.94, e], [r * 0.4, e + 0.4], [0.01, e + 0.15]], 9); }); m.solidCyl(0, -0.2, broken ? H : H, 0, r * 1.25); });
}
export function buildCrypt(m: Mesher): void {
  const y1 = cryptFloor(-14), y2 = cryptFloor(-40), y3 = cryptFloor(-90);
  m.at(CRYPT.x, CRYPT.y, CRYPT.z, 0, () => {
    // vestibule and first stair
    floor(m, 4, 0, 30, 14); stairs(m, 4, 14, 4); sides(m, 4, -4.4, 4.6, 30, 4, 5.2); across(m, 4, 0, 8, 30, -1, 0, 0); vault(m, 0, 8, 4.3, 2.6, 30, 4, 4); m.at(0, 0, 29.9, PI, () => { m.with('glow', [0.35, 0.5, 0.6], () => m.quad([-1.3, 0, 0], [1.3, 0, 0], [1.3, 3.8, 0], [-1.3, 3.8, 0]), 0.35); m.with('ruin_stone', TRIM, () => m.sweep([[-1.4, 0], [-1.4, 3.2], [0, 4.4], [1.4, 3.2], [1.4, 0]], 0.25, 0.3, 0)); }); m.lamp(0, 2.4, 27.5, 12, 7, { c: [0.6, 0.85, 1], halo: 0, inside: true, always: true });
    // pillared hall
    const hw = 18, top = y1 + 8.6; floor(m, hw, y1, 4, -30); sides(m, hw, y1, y1 + 5.4, 4, -30, 5.7); across(m, hw, y1, top + 6, 4, -1, 8, 5.6); across(m, hw, y1, top + 6, -30, 1, 8, 5.8);
    vault(m, 0, 14.4, y1 + 5.8, 5.6, 4, -30, 6); for (const s of [-1, 1]) { vault(m, s * 12.6, 10.8, y1 + 5.2, 3.6, 4, -30, 6); for (let i = 0; i <= 6; i++) { const z = 4 - i * 5.667; if (i > 0 && i < 6) pillar(m, s * 7.2, z, y1, y1 + 5.6, 0.72); } for (let i = 0; i < 6; i++) m.at(s * 7.2, 0, 4 - (i + 0.5) * 5.667, PI / 2, () => arcade(m, 5.667, y1 + 5.3, y1 + 9.2)); }
    // ramp into the flooded chamber
    stairs(m, 4, -30, -36); sides(m, 4, y2 - 0.3, y1 + 4.8, -30, -36, 6); vault(m, 0, 8, y1 + 4.5, 2.4, -30, -36, 1);
    const t2 = y2 + 9; floor(m, POOL.hw, y2, -36, -54, [0.7, 0.85, 0.85]); sides(m, POOL.hw, y2, t2 - 3, -36, -54, 6); across(m, POOL.hw, y1 - 0.0, t2 + 5, -36, -1, 8, 6.0, y2); across(m, POOL.hw, y2, t2 + 5, -54, 1, 14, 6.6); vault(m, 0, 32, t2 - 3.2, 7.4, -36, -54, 3); for (const s of [-1, 1]) { pillar(m, s * 10.4, -40.5, y2, y2 + 9.6, 0.8); pillar(m, s * 10.4, -49.5, y2, y2 + 9.6, 0.8, s > 0); }
    // second stair and antechamber
    stairs(m, 7, -54, -64); floor(m, 7, y3, -64, -75.6); sides(m, 7, y3 - 0.2, y2 + 4.6, -54, -76, 5.5); vault(m, 0, 14, y2 + 4.3, 5, -54, -76, 4); across(m, 7, y3, y2 + 11, -75.4, 1, 4.6, 5.4);
    // throne room
    const T = y3 + 16; floor(m, 20, y3, -75.4, -118); sides(m, 20, y3, y3 + 9.6, -76.6, -118, 7); across(m, 20, y3, T + 6, -76.6, -1, 4.6, 5.4); across(m, 20, y3, T + 6, -118, 1, 0, 0); vault(m, 0, 24, y3 + 9.4, 9, -76.6, -118, 6);
    for (const s of [-1, 1]) { vault(m, s * 16, 8.4, y3 + 8.4, 3.6, -76.6, -118, 6); for (let i = 1; i < 6; i++) pillar(m, s * 12, -76.6 - i * 6.9, y3, y3 + 9.4, 1.05); for (let i = 0; i < 6; i++) m.at(s * 12, 0, -76.6 - (i + 0.5) * 6.9, PI / 2, () => arcade(m, 6.9, y3 + 9, y3 + 14)); }
    m.with('glow', [0.05, 0.35, 0.3], () => { for (const r of [5.6, 7.4]) m.at(0, y3 + 0.02, -96, 0, () => m.lathe([[r + 0.09, 0], [r, 0]], 48)); for (let i = 0; i < 8; i++) { const a = (i * PI) / 4; m.at(Math.sin(a) * 6.5, y3 + 0.02, -96 + Math.cos(a) * 6.5, a, () => m.quad([-0.08, 0, 0.8], [0.08, 0, 0.8], [0.08, 0, -0.8], [-0.08, 0, -0.8])); } }, 0.12);
    // dais, throne, bell frame
    m.with('ruin_stone', TRIM, () => { for (let i = 0; i < 4; i++) m.box(0, y3 + 0.09 + i * 0.18, -113.4 - i * 0.35, 6.4 - i * 0.5, 0.1, 4.4 - i * 0.4, 0.04); m.box(0, y3 + 1.5, -117, 1.5, 0.9, 0.9, 0.08); m.box(0, y3 + 3.6, -117.55, 1.6, 2.9, 0.3, 0.1); for (const s of [-1, 1]) { m.box(s * 1.35, y3 + 2, -116.7, 0.22, 1.1, 0.9, 0.06); m.at(s * 1.35, y3 + 6.4, -117.5, 0, () => m.pinnacle(0.3, 3)); } m.at(0, y3 + 6.4, -117.5, 0, () => m.pinnacle(0.42, 4.4)); });
    for (let i = 0; i < 4; i++) m.solid(0, y3 + 0.05 + i * 0.18, -113.4 - i * 0.35, 6.4 - i * 0.5, 0.14, 4.4 - i * 0.4); m.solid(0, y3 + 3, -117.3, 1.7, 3.2, 0.6);
    m.with('timber', 0.45, () => { for (const s of [-1, 1]) { m.beam([s * 2.6, y3 + 0.5, -110.6], [s * 2.1, y3 + 6.2, -112], 0.2); m.beam([s * 2.6, y3 + 0.5, -113.4], [s * 2.1, y3 + 6.2, -112], 0.2); m.solidCyl(s * 2.5, y3, y3 + 5, -112, 0.35); } m.beam([-2.7, y3 + 6.2, -112], [2.7, y3 + 6.2, -112], 0.26); });
    // cold light falling from cracks in the vault
    for (const [x, y, z, p] of [[0, y1 + 9, -13, 30], [0, y2 + 7.5, -45, 44], [0, y3 + 13, -96, 90], [0, y3 + 8, -115, 40], [0, y3 + 6, -69, 16], [0, -0.4, 8, 10]] as const) m.lamp(x, y, z, 26, p, { c: [0.42, 0.75, 0.85], halo: 0, inside: true, always: true });
    // rubble, roots of the hill, broken slabs
    for (let i = 0; i < 90; i++) { const z = 2 - 118 * rand2(i, 1, 41), w = z > -30 ? 17 : z > -54 ? 15 : z > -76 ? 6.4 : 19, sd = i % 2 ? 1 : -1; if ((z < -29 && z > -37) || (z < -53 && z > -65)) continue; const x = sd * (w - 2.8 * rand2(i, 2, 41) ** 2), s = 0.12 + 0.35 * rand2(i, 3, 41) ** 2; m.at(x, cryptFloor(z) + s * 0.3, z, i, () => m.with('crypt_stone', WALL, () => m.beam([-s, 0, 0], [s, s * 0.4 * (rand2(i, 4, 41) - 0.5), 0], s * 0.7, s * 0.45, 0.05))); }
  });
  for (const [x, z, k] of [[0, -45, 1.1], [-8, -42, 0.8], [9, -49, 0.8], [0, -96, 1.2], [-10, -88, 0.8], [11, -104, 0.8]]) PUFFS.push({ x: CRYPT.x + x, y: CRYPT.y + cryptFloor(z) + 0.5, z: CRYPT.z + z, kind: 'mist', k }); for (const [x, z] of [[0, -112], [-14, -14], [14, -18], [5, -59]]) PUFFS.push({ x: CRYPT.x + x, y: CRYPT.y + cryptFloor(z) + 1.4, z: CRYPT.z + z, kind: 'ghost' });
  void GHOST;
}
/** Pointed arch between two pillars with the wall above it, both faces. */
function arcade(m: Mesher, w: number, spring: number, top: number): void {
  const o = { x: 0, y: spring - 4, w: w - 1.5, h: 4 + (w - 1.5) * 0.72, kind: 'gate' as const, k: 0.75 }, A = Mesher.outline(o), a = A.slice(2), C: V2[] = [[-w / 2, spring], ...a.slice().reverse().map(([x, y]): V2 => [x, Math.max(y, spring)]), [w / 2, spring], [w / 2, top], [-w / 2, top]];
  for (const s of [0, PI]) m.at(0, 0, 0, s, () => m.at(0, 0, 0.45, 0, () => { m.use('crypt_stone', WALL); m.face(C, []); m.with('ruin_stone', TRIM, () => m.sweep(a, 0.16, 0.12, 0)); })); m.use('ruin_stone', TRIM); for (let i = 0; i < a.length - 1; i++) m.quad([a[i][0], a[i][1], 0.45], [a[i + 1][0], a[i + 1][1], 0.45], [a[i + 1][0], a[i + 1][1], -0.45], [a[i][0], a[i][1], -0.45]);
}
