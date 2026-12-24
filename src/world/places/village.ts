/** Mereford: ground, pier, quay, square, lanterns, farm. The houses themselves are models, see models.ts. */
import { keepOut, paintCobble, paintDirt, stamp } from '../layout/biome';
import { HOUSES, PIER, SQUARE, local } from '../layout/village';
import { heightAt } from '../terrain/height';
import { rand2 } from '../core/noise';
import { CANDLE } from '../fx/lamps';
import type { Mesher, V2, V3 } from '../build/mesher';
import { HERO_TREES } from '../veg/trees';
import { lantern } from './castle';

const PI = Math.PI;
const LANTERNS: V2[] = [[-204, 158], [-221, 163], [-222, 178], [-203, 181], [-200, 133], [-207, 115], [-199.5, 94], [-211, 78], [-206, 201], [-214, 222], [-201, 236], [-245, 172], [-268, 179], [-181, 145], [-174, 162], [-171, 178]];

/** Lays a trodden or cobbled way along a line. */
export function way(p: V2[], w: number, cobble: boolean, keep = w + 0.3): void {
  for (let i = 0; i < p.length - 1; i++) {
    const [ax, az] = p[i], [bx, bz] = p[i + 1], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 1.2);
    for (let k = 0; k <= n; k++) { const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n; stamp(cobble ? paintCobble : paintDirt, x, z, w, w, 0, 1.2, 255, true); stamp(keepOut, x, z, keep, keep, 0, 0.8, 255, true); }
  }
}
export function villageGround(): void {
  stamp(paintCobble, SQUARE.x, SQUARE.z, 13.5, 12, 0.3, 3, 255, true); stamp(keepOut, SQUARE.x, SQUARE.z, 13.5, 12, 0.3, 1.5, 255, true);
  way([[-204, 138], [-207, 152], [-211, 164]], 2.7, true); way([[-212, 178], [-211, 192], [-212, 206]], 2.6, true); way([[-222, 172], [-240, 172], [-262, 176]], 1.8, false);
  way([[-204, 162], [-192, 162], [-176, 156], [-169, 146], [-167, 134], [-166, 126]], 1.9, true); way([[-176, 156], [-170, 174], [-168, 192]], 1.6, false); way([[-207, 108], [-221, 111], [-230, 112]], 1.5, false); way([[-230, 112], [-242, 122], [-250, 124]], 1, false);
  for (const h of HOUSES) {
    stamp(keepOut, h.x, h.z, h.hx + 0.6, h.hz + 0.6, h.yaw, 0.6); stamp(paintDirt, h.x, h.z, h.hx + 0.5, h.hz + 0.5, h.yaw, 1.8, 190);
    const [x, z] = local(h, 0, h.hz + 1.6); stamp(paintDirt, x, z, 2, 1.8, h.yaw, 1.5, 220); stamp(keepOut, x, z, 1.8, 1.6, h.yaw, 0.8);
  }
  for (const [x, z] of LANTERNS) stamp(keepOut, x, z, 0.5, 0.5, 0, 0.6, 255, true);
  HERO_TREES.push({ x: -225.5, z: 160.5, k: 'oak_b', s: 0.8 }, { x: -254, z: 104, k: 'elm_a', s: 1.1 }, { x: -266, z: 124, k: 'dead_a', s: 0.8 }, { x: -186, z: 132, k: 'elm_a', s: 0.9 }, { x: -192, z: 203, k: 'oak_a', s: 0.85 }, { x: -240, z: 200, k: 'oak_b', s: 1.05 }, { x: -270, z: 205, k: 'elm_a', s: 1 }, { x: -230, z: 78, k: 'oak_a', s: 0.9 }, { x: -183, z: 96, k: 'oak_c', s: 1 }, { x: -168, z: 200, k: 'oak_b', s: 0.9 }, { x: -251, z: 145, k: 'elm_a', s: 0.85 });
}
export function buildVillage(m: Mesher): void {
  pier(m); for (const [x, z] of LANTERNS) lampPost(m, x, z, rand2(x, z, 3) * 6.28);
  well(m, SQUARE.x, SQUARE.z);
  const stalls: [number, number, number][] = [[-220.5, 177, 0], [-202, 173.5, 1], [-203, 164.5, 2]]; for (const [x, z, c] of stalls) stall(m, x, z, Math.atan2(SQUARE.x - x, SQUARE.z - z), c);
  graves(m);
  fence(m, [[-262, 106], [-244.5, 104.5]]); fence(m, [[-262, 106], [-263, 128], [-253, 130]]); fence(m, [[-277, 171], [-292, 172.5], [-305, 167]]); fence(m, [[-275, 200], [-262, 204], [-248, 201]]); fence(m, [[-190, 200], [-182, 207], [-172, 204]]); fence(m, [[-364, 142], [-367, 122], [-357, 108], [-336, 110]]);
  windmill(m, -364, 152);
}
function graves(m: Mesher): void {
  for (let i = 0; i < 14; i++) {
    const x = -259 + (i % 5) * 3.1 + rand2(i, 1, 4), z = 109.5 + Math.floor(i / 5) * 4.4 + rand2(i, 2, 4), t = rand2(i, 3, 4), lean = (t - 0.5) * 0.3;
    m.at(x, heightAt(x, z), z, 0.5 + (t - 0.5) * 0.5, () => m.with('ruin_stone', [0.95, 0.97, 0.98], () => {
      if (i % 3 === 0) { m.beam([0, -0.3, 0], [lean, 1.35, lean * 0.6], 0.11, 0.09, 0.03); m.beam([lean * 0.8 - 0.36, 0.98, lean * 0.5], [lean * 0.8 + 0.36, 0.98, lean * 0.5], 0.09, 0.1, 0.03); }
      else { m.beam([0, -0.3, 0], [lean, 0.75 + t * 0.35, lean * 0.6], 0.32, 0.09, 0.05); }
      m.box(0, 0.02, 0.85, 0.42, 0.06, 0.75, 0.04);
    }));
  }
}
export function lampPost(m: Mesher, x: number, z: number, yaw: number): void {
  m.at(x, heightAt(x, z), z, yaw, () => {
    m.with('timber', 0.75, () => { m.box(0, 1.4, 0, 0.075, 1.75, 0.075, 0.02); m.beam([0, 2.75, -0.1], [0, 2.95, 0.72], 0.05, 0.05); m.beam([0, 2.3, 0.05], [0, 2.86, 0.5], 0.035, 0.035); });
    m.with('fieldstone', 0.9, () => m.box(0, 0.05, 0, 0.24, 0.18, 0.24, 0.06)); m.at(0, 0, 0.66, 0, () => lantern(m, 1.95, 0.85)); m.lamp(0, 2.25, 0.66, 13, 13, { c: CANDLE, halo: 1.05 }); m.solidCyl(0, 0, 3, 0, 0.13);
  });
}
function pier(m: Mesher): void {
  const L = Math.hypot(PIER.bx - PIER.ax, PIER.bz - PIER.az), yaw = Math.atan2(-(PIER.bz - PIER.az), PIER.bx - PIER.ax), y = PIER.y, w = PIER.w;
  m.at(PIER.ax, 0, PIER.az, yaw, () => {
    const post = (x: number, z: number, top: number) => { const p = m.world(x, 0, z), g = heightAt(p.x, p.z) - 0.8; m.with('timber', 0.62, () => m.at(x, 0, z, 0, () => m.lathe([[0.15, g], [0.14, top - 0.02], [0.02, top]], 8, { round: true }))); };
    m.detail('fine', () => m.with('planks', [0.86, 0.84, 0.8], () => { const n = Math.round(L / 0.24); for (let i = 0; i < n; i++) { const r = rand2(i, 7, 9); m.box(i * 0.24 + 0.1, y - 0.04 + r * 0.012, (r - 0.5) * 0.12, 0.112, 0.035, w + 0.06, 0.008, true, (r - 0.5) * 0.015); } }));
    m.with('planks', 0.55, () => m.box(L / 2, y - 0.12, 0, L / 2, 0.045, w - 0.05, 0, true)); m.with('timber', 0.6, () => { for (const s of [-1, 1]) m.box(L / 2, y - 0.25, s * (w - 0.25), L / 2, 0.1, 0.09, 0.02, true); });
    for (let x = 1; x < L; x += 3.6) for (const s of [-1, 1]) post(x, s * (w + 0.12), y + (Math.round(x * 10) % 3 ? 0.35 : 0.95));
    m.with('planks', [0.8, 0.78, 0.74], () => m.box(L - 1.2, y - 0.06, 0, 1.8, 0.06, 4.6, 0.01, true)); for (const s of [-1, 1]) { post(L + 0.4, s * 4.4, y + 0.7); post(L - 2.8, s * 4.4, y + 0.7); }
    for (const [x, s] of [[2, 1], [L * 0.24, -1], [L * 0.47, 1], [L * 0.71, -1], [L - 2.8, 1]] as const) m.at(x, y, s * (w + 0.12), s > 0 ? PI : 0, () => {
      m.with('timber', 0.7, () => { m.box(0, 1.1, 0, 0.07, 1.4, 0.07, 0.02); m.beam([0, 2.35, 0], [0, 2.4, 0.5], 0.04, 0.04); }); m.at(0, 0, 0.46, 0, () => lantern(m, 1.4, 0.8)); m.lamp(0, 1.75, 0.46, 13, 13, { c: CANDLE, halo: 1.1 });
    });
    m.solid(L / 2 - 0.5, y - 0.35, 0, L / 2 + 0.5, 0.35, w); m.solid(L - 1.2, y - 0.35, 0, 1.8, 0.35, 4.6);
  });
  const nx = Math.sin(yaw), nz = Math.cos(yaw);
  for (const [s, o, a] of [[12, 3, 0.08], [22, -3, -0.1], [30, 3.1, 0.2]] as const) { const t = s / L, x = PIER.ax + (PIER.bx - PIER.ax) * t, z = PIER.az + (PIER.bz - PIER.az) * t; boat(m, x + nx * o, -0.12, z + nz * o, yaw + a); }
  boat(m, -158, heightAt(-158, 146) + 0.05, 146, 1.2);
}
export function boat(m: Mesher, x: number, y: number, z: number, yaw: number): void {
  m.at(x, y, z, yaw, () => {
    const N = 9, R: V3[][] = []; for (let i = 0; i <= N; i++) { const t = (i / N) * 2 - 1, b = 0.86 * Math.pow(Math.max(0, 1 - Math.abs(t) ** 2.6), 0.75) + 0.02, k = 0.32 * t * t, X = t * 2.4; R.push([[X, 0.62 + k * 0.7, b], [X * 0.985, 0.3 + k * 0.6, b * 0.9], [X * 0.95, 0.02 + k * 0.5, b * 0.52], [X * 0.93, -0.08 + k * 0.5, 0], [X * 0.95, 0.02 + k * 0.5, -b * 0.52], [X * 0.985, 0.3 + k * 0.6, -b * 0.9], [X, 0.62 + k * 0.7, -b]]); }
    const inn = (p: V3): V3 => [p[0], p[1] + 0.03, p[2] * 0.96];
    m.with('planks', [0.78, 0.7, 0.62], () => { for (let i = 0; i < N; i++) for (let j = 0; j < 6; j++) { const a = R[i][j], b = R[i][j + 1], c = R[i + 1][j + 1], d = R[i + 1][j]; m.quad(a, b, c, d); m.quad(inn(d), inn(c), inn(b), inn(a)); } });
    m.with('timber', 0.8, () => { for (const s of [0, 6]) for (let i = 0; i < N; i++) m.beam(R[i][s], R[i + 1][s], 0.05, 0.035, 0.01); for (const X of [-0.9, 0.5]) m.box(X, 0.42, 0, 0.14, 0.03, 0.78, 0.01, true); m.beam([-1.6, 0.55, 0.3], [1.5, 0.72, 0.62], 0.025, 0.025, 0); m.beam([-1.6, 0.55, -0.1], [1.5, 0.72, 0.2], 0.025, 0.025, 0); });
    m.solid(0, 0.3, 0, 2.2, 0.4, 0.8);
  });
}
function well(m: Mesher, x: number, z: number): void {
  m.at(x, heightAt(x, z), z, 0.4, () => {
    m.with('fieldstone', [1.05, 1.02, 0.96], () => { m.lathe([[1.15, -0.3], [1.12, 0.78]], 14, { round: true }); m.lathe([[0.8, 0.2], [0.8, 0.78]], 14, { round: true, inside: true }); });
    m.with('ashlar', 1.05, () => m.lathe([[1.12, 0.74], [1.24, 0.78], [1.24, 0.92], [0.76, 0.94], [0.76, 0.76]], 14, { round: true })); m.with('glass', [0.5, 0, 0.5], () => m.lathe([[0.8, 0.3], [0.01, 0.3]], 14), 0);
    m.with('timber', 0.75, () => { for (const s of [-1, 1]) { m.box(s * 1.05, 1.6, 0, 0.1, 1.1, 0.1, 0.02); m.beam([s * 1.05, 1.9, 0], [s * 1.05, 2.6, 0.75], 0.05); m.beam([s * 1.05, 1.9, 0], [s * 1.05, 2.6, -0.75], 0.05); } m.beam([-1.1, 1.95, 0], [1.1, 1.95, 0], 0.09); });
    m.with('iron', 1, () => m.beam([0.15, 1.9, 0], [0.15, 1.1, 0], 0.02, 0.02, 0)); m.with('planks', 0.7, () => m.at(0.15, 0.96, 0, 0, () => m.lathe([[0.15, 0], [0.19, 0.3], [0.17, 0.3], [0.14, 0.02]], 10, { round: true })));
    m.at(0, 2.55, 0, 0, () => m.roof(2.7, 1.9, 0.95, { mat: 'shingle', over: 0.18 })); m.solidCyl(0, 0, 1, 0, 1.2); m.solid(1.05, 1.6, 0, 0.1, 1.1, 0.1); m.solid(-1.05, 1.6, 0, 0.1, 1.1, 0.1);
  });
}
const CLOTH: V3[] = [[0.62, 0.16, 0.12], [0.14, 0.3, 0.42], [0.52, 0.4, 0.14]], FRUIT: V3[] = [[0.6, 0.14, 0.08], [0.36, 0.46, 0.14], [0.72, 0.46, 0.2], [0.75, 0.55, 0.12]];
function stall(m: Mesher, x: number, z: number, yaw: number, c: number): void {
  m.at(x, heightAt(x, z), z, yaw, () => {
    m.with('timber', 0.85, () => { for (const s of [-1, 1]) { m.box(s * 1.45, 1.2, 0.8, 0.055, 1.3, 0.055, 0.01); m.box(s * 1.45, 1.42, -0.8, 0.055, 1.52, 0.055, 0.01); } m.beam([-1.5, 2.45, 0.8], [1.5, 2.45, 0.8], 0.05); m.beam([-1.5, 2.9, -0.8], [1.5, 2.9, -0.8], 0.05); });
    const n = 8, f = (t: number) => 2.98 - 0.62 * t - 0.1 * Math.sin(t * PI); // striped awning, both sides
    for (let i = 0; i < n; i++) {
      const a = -1.7 + (3.4 * i) / n, b = a + 3.4 / n;
      m.with('cloth', i % 2 ? [0.95, 0.9, 0.78] : CLOTH[c], () => {
        for (let k = 0; k < 4; k++) { const t0 = k / 4, t1 = (k + 1) / 4, z0 = -1 + 2.3 * t0, z1 = -1 + 2.3 * t1; m.quad([a, f(t1), z1], [b, f(t1), z1], [b, f(t0), z0], [a, f(t0), z0]); m.quad([a, f(t0) - 0.02, z0], [b, f(t0) - 0.02, z0], [b, f(t1) - 0.02, z1], [a, f(t1) - 0.02, z1]); }
        const e = f(1); m.quad([a, e - 0.2, 1.3], [b, e - 0.2, 1.3], [b, e, 1.3], [a, e, 1.3]); m.quad([b, e - 0.2, 1.29], [a, e - 0.2, 1.29], [a, e, 1.29], [b, e, 1.29]);
      }, 0.4);
    }
    m.with('planks', 0.9, () => { m.box(0, 0.88, 0.55, 1.5, 0.04, 0.42, 0.015, true); m.box(0, 0.5, 0.92, 1.45, 0.34, 0.03, 0.01, true); m.box(0, 0.72, -0.62, 1.4, 0.04, 0.3, 0.01, true); });
    m.detail('fine', () => {
      for (let i = 0; i < 4; i++) { const X = -1.08 + i * 0.72; m.with('planks', 0.75, () => m.box(X, 1.0, 0.55, 0.3, 0.08, 0.24, 0.01)); m.with('plaster', FRUIT[(i + c) % 4], () => { for (let q = 0; q < 12; q++) m.at(X - 0.2 + (q % 4) * 0.135, 1.09 + (q % 3) * 0.015, 0.4 + Math.floor(q / 4) * 0.14, 0, () => m.lathe([[0.02, -0.02], [0.07, 0.03], [0.055, 0.09], [0.01, 0.11]], 6, { round: true })); }, 0); }
      m.with('fieldstone', [0.7, 0.5, 0.4], () => { for (let i = 0; i < 6; i++) m.at(-1.1 + i * 0.44, 0.76, -0.62, 0, () => m.lathe([[0.08, 0], [0.13, 0.12], [0.1, 0.28], [0.06, 0.32], [0.08, 0.36]], 8, { round: true })); }, 0);
    });
    m.lamp(0, 2.2, 0.3, 7, 4, { c: CANDLE, halo: 0.5 }); m.solid(0, 0.5, 0.55, 1.5, 0.5, 0.45); m.solid(0, 0.4, -0.62, 1.4, 0.4, 0.3);
  });
}
export function fence(m: Mesher, p: V2[]): void {
  m.with('timber', [0.82, 0.8, 0.78], () => {
    for (let i = 0; i < p.length - 1; i++) {
      const [ax, az] = p[i], [bx, bz] = p[i + 1], l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(l / 2.3)); let q: V3 | null = null;
      for (let k = 0; k <= n; k++) {
        const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n, r = rand2(Math.round(x * 7), Math.round(z * 7), 5), y = heightAt(x, z), c: V3 = [x + (r - 0.5) * 0.1, y, z];
        m.beam([x, y - 0.4, z], [x + (r - 0.5) * 0.12, y + 1.15 + r * 0.1, z], 0.07, 0.07, 0.015); if (q) for (const h of [0.45, 0.9]) m.beam([q[0], q[1] + h + (r - 0.5) * 0.1, q[2]], [c[0], c[1] + h - (r - 0.5) * 0.06, c[2]], 0.035, 0.06, 0.01); q = c;
      }
      const ya = heightAt(ax, az), yb = heightAt(bx, bz); m.solid((ax + bx) / 2, (ya + yb) / 2 + 0.4, (az + bz) / 2, l / 2, 0.9 + Math.abs(ya - yb) / 2, 0.1, Math.atan2(-(bz - az), bx - ax));
    }
  });
}
function windmill(m: Mesher, x: number, z: number): void {
  m.at(x, heightAt(x, z), z, 1.9, () => {
    m.with('fieldstone', [1.08, 1.05, 0.98], () => m.lathe([[3.3, -1.5], [3.1, 1.5], [2.9, 3.6]], 12, { round: true })); m.with('ashlar', 1.05, () => m.lathe([[2.9, 3.5], [3.1, 3.65], [3.1, 3.85], [2.8, 3.95]], 12, { round: true }));
    const n = 8, y0 = 3.8, y1 = 11, r0 = 2.8, r1 = 2;
    for (let i = 0; i < n; i++) { const a = (i / n) * 2 * PI, b = ((i + 1) / n) * 2 * PI, sa = Math.sin(a), ca = Math.cos(a), sb = Math.sin(b), cb = Math.cos(b); m.with('planks', [0.9, 0.86, 0.8], () => m.quad([sa * r0, y0, ca * r0], [sb * r0, y0, cb * r0], [sb * r1, y1, cb * r1], [sa * r1, y1, ca * r1])); m.with('timber', 0.8, () => m.beam([sa * (r0 + 0.03), y0, ca * (r0 + 0.03)], [sa * (r1 + 0.03), y1, ca * (r1 + 0.03)], 0.1)); }
    m.at(0, y1 - 0.1, 0, 0, () => m.spire(2.35, 3.4, 8, { mat: 'shingle', fin: 0.8 }));
    m.at(0, 9.6, 2.35, 0, () => {
      m.with('timber', 0.8, () => { m.beam([0, 0, -1], [0, 0, 1], 0.2); for (let k = 0; k < 4; k++) { const a = (k * PI) / 2 + 0.45, c = Math.cos(a), s = Math.sin(a); m.beam([0, 0, 0.8], [c * 6.2, s * 6.2, 0.8], 0.09, 0.07); for (let q = 1; q < 11; q++) { const d = 1 + q * 0.5; m.beam([c * d, s * d, 0.84], [c * d - s * 1.25, s * d + c * 1.25, 0.9], 0.03, 0.03, 0); } } });
      m.with('cloth', [0.86, 0.8, 0.66], () => { for (let k = 0; k < 4; k++) { const a = (k * PI) / 2 + 0.45, c = Math.cos(a), s = Math.sin(a), P = (d: number, e: number): V3 => [c * d - s * e, s * d + c * e, 0.93]; m.quad(P(1.5, 0.08), P(6, 0.08), P(6, 1.2), P(1.5, 1.2)); m.quad(P(1.5, 1.2), P(6, 1.2), P(6, 0.08), P(1.5, 0.08)); } }, 0.6);
    });
    m.solidCyl(0, -1, 11, 0, 3.1);
  });
}
