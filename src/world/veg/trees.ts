/** Deterministic tree placement and the tree field. Trunk positions are the same at every quality level (physics). */
import { DataTexture, LinearFilter, MeshStandardMaterial, Quaternion, RGBAFormat, Vector3, type Material, type Scene, type WebGLRenderer } from 'three';
import type { QualityConfig } from '../../core/contracts';
import { fbm2, hash2, noise2, rand2, sat, smooth } from '../core/noise';
import { glb, lodsOf, type Part } from '../core/models';
import { biomeAt, clearing, keepOut, rasterAt } from '../layout/biome';
import { HALF } from '../layout/layout';
import { GRID, heightAt, roadDistAt, slopeAt, terrain } from '../terrain/height';
import { REFLECT_LAYER } from '../water/water';
import { Field, instancedDepth, patchInstanced, type Kind } from './field';
import { Impostors } from './impostor';

/** name, file, radius and height at scale 1, trunk radius */
const KINDS = [
  { id: 'oak_a', f: 'oak', r: 6.6, h: 13.3, t: 0.55 }, { id: 'oak_b', f: 'oak2', r: 6, h: 10, t: 0.5 }, { id: 'oak_c', f: 'oak3', r: 5.6, h: 6.4, t: 0.42 }, { id: 'elm_a', f: 'elm', r: 5, h: 14.4, t: 0.4 },
  { id: 'fir_a', f: 'fir', r: 5, h: 21.8, t: 0.45 }, { id: 'fir_b', f: 'fir', r: 3.8, h: 16.7, t: 0.36 }, { id: 'pine_a', f: 'pine', r: 4.2, h: 20.6, t: 0.4 }, { id: 'pine_b', f: 'pine', r: 3.8, h: 15.9, t: 0.35 },
  { id: 'dead_a', f: 'dead1', r: 6, h: 12.9, t: 0.5 }, { id: 'fir_sapling', f: 'fir', r: 1, h: 3.7, t: 0 },
] as const;
const K = Object.fromEntries(KINDS.map((k, i) => [k.id, i])) as Record<(typeof KINDS)[number]['id'], number>;

export interface Tree { k: number; x: number; y: number; z: number; s: number; yaw: number; t: number; solid: boolean }
/** Hand-placed trees that carry a composition: x, z, kind, scale. Filled by the places. */
export const HERO_TREES: { x: number; z: number; k: keyof typeof K; s: number; yaw?: number }[] = [];

let placed: Tree[] | null = null;
export function placeTrees(): Tree[] {
  if (placed) return placed;
  const out: Tree[] = []; const grid = new Map<number, Tree[]>();
  const add = (t: Tree) => { out.push(t); const c = Math.floor(t.x / 8) * 1000 + Math.floor(t.z / 8); const a = grid.get(c); if (a) a.push(t); else grid.set(c, [t]); };
  const free = (x: number, z: number, d: number) => { const i = Math.floor(x / 8), j = Math.floor(z / 8); for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) for (const t of grid.get((i + a) * 1000 + j + b) ?? []) if ((t.x - x) ** 2 + (t.z - z) ** 2 < d * d) return false; return true; };
  for (const h of HERO_TREES) add({ k: K[h.k], x: h.x, y: heightAt(h.x, h.z) - 0.15, z: h.z, s: h.s, yaw: h.yaw ?? rand2(h.x, h.z, 3) * 6.28, t: 0.4, solid: true });
  const step = 4.6, n = Math.floor(1016 / step);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const r1 = rand2(i, j, 901), r2 = rand2(i, j, 903), r3 = rand2(i, j, 905), r4 = rand2(i, j, 907), x = -508 + (i + r1) * step, z = -508 + (j + r2) * step;
    const y = heightAt(x, z); if (y < 0.9 || y > 175) continue;
    if (rasterAt(clearing, x, z) > 150 || rasterAt(keepOut, x, z) > 10 || roadDistAt(x, z) < 1.7) continue;
    const sl = slopeAt(x, z, 1.5); if (sl > 1.35) continue;
    const b = biomeAt(x, z, y, sl); const den = b.old * 0.40 + b.pine * 0.52 + b.grove * 0.16; if (r3 > den) continue;
    let k: number, s: number, gap: number; const u = r3 / den;
    if (u < (b.old * 0.40) / den) { const q = rand2(i, j, 911); const deep = smooth(0.6, 0.95, b.old); k = q < 0.34 ? K.oak_a : q < 0.5 ? K.oak_b : q < 0.60 ? K.oak_c : q < 0.76 ? K.elm_a : q < 0.82 ? K.dead_a : q < 0.93 ? K.fir_a : K.pine_a; s = (0.95 + 0.75 * r4 * r4) * (0.9 + 0.45 * deep); if (k >= K.fir_a && k <= K.pine_b) s = 0.85 + 0.35 * r4; gap = 4.4; }
    else if (u < (b.old * 0.40 + b.pine * 0.52) / den) { const q = rand2(i, j, 913), hi = smooth(60, 150, y); k = q < 0.36 ? K.fir_a : q < 0.66 ? K.fir_b : q < 0.80 ? K.pine_a : q < 0.92 ? K.pine_b : q < 0.95 ? K.dead_a : K.fir_sapling; s = (0.62 + 0.62 * r4) * (1 - 0.42 * hi); gap = 2.9; }
    else { const q = rand2(i, j, 917); k = q < 0.42 ? K.oak_a : q < 0.66 ? K.oak_b : q < 0.86 ? K.elm_a : q < 0.95 ? K.oak_c : K.fir_b; s = 0.68 + 0.5 * r4; gap = 4.5; }
    if (!free(x, z, gap * (0.7 + 0.5 * s))) continue;
    add({ k, x, y: y - 0.12 - sl * 0.25, z, s, yaw: rand2(i, j, 919) * 6.283, t: sat(0.5 + 0.5 * noise2(x / 40, z / 40, 921) + 0.75 * (rand2(i, j, 923) - 0.5)), solid: sl < 0.95 && y < 110 && Math.max(Math.abs(x), Math.abs(z)) < 455 });
  }
  return (placed = out);
}
export function treeColliders(): { x: number; y: number; z: number; r: number; h: number }[] {
  return placeTrees().filter((t) => t.solid && KINDS[t.k].t > 0).map((t) => ({ x: t.x, y: t.y, z: t.z, r: KINDS[t.k].t * t.s, h: 5 }));
}

/** World map channels: sky visibility below the canopy, canopy height, wide ambient occlusion of the terrain. */
export function canopyMap(): DataTexture {
  const n = 512, cov = new Float32Array(n * n), top = new Float32Array(n * n).fill(-40), d = new Uint8Array(n * n * 4), H = terrain().heights;
  for (const t of placeTrees()) {
    const q = KINDS[t.k], R = q.r * t.s * (t.k === K.dead_a ? 0.25 : 0.92), cx = (t.x + HALF) / 2, cz = (t.z + HALF) / 2, rr = R / 2;
    for (let j = Math.max(0, Math.floor(cz - rr)); j <= Math.min(n - 1, cz + rr); j++) for (let i = Math.max(0, Math.floor(cx - rr)); i <= Math.min(n - 1, cx + rr); i++) {
      const e = Math.sqrt((i + 0.5 - cx) ** 2 + (j + 0.5 - cz) ** 2) / rr; if (e > 1) continue; const k = j * n + i; cov[k] = 1 - (1 - cov[k]) * (1 - 0.62 * (1 - e * e)); top[k] = Math.max(top[k], t.y + q.h * t.s * 0.78);
    }
  }
  const blur = (A: Float32Array, r: number) => { const T = new Float32Array(n * n); for (let p = 0; p < 2; p++) { for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let s = 0; for (let k = -r; k <= r; k++) s += p ? A[Math.min(n - 1, Math.max(0, j + k)) * n + i] : A[j * n + Math.min(n - 1, Math.max(0, i + k))]; T[j * n + i] = s / (2 * r + 1); } A.set(T); } };
  blur(cov, 2);
  const low = new Float32Array(n * n), wide = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) low[j * n + i] = wide[j * n + i] = H[j * 2 * GRID + i * 2]; blur(wide, 7);
  for (let k = 0; k < n * n; k++) { const c = sat(cov[k]); d[k * 4 + 1] = 255 * (1 - 0.74 * c); d[k * 4 + 2] = Math.max(0, Math.min(255, (Math.max(top[k], low[k] - 2) + 40) / 1.6)); d[k * 4 + 3] = 255 * sat(1 - Math.max(0, wide[k] - low[k]) * 0.028); }
  const t = new DataTexture(d, n, n, RGBAFormat); t.magFilter = t.minFilter = LinearFilter; t.needsUpdate = true; return t;
}

export class Trees {
  field!: Field; impostors!: Impostors;
  constructor(private r: WebGLRenderer, private scene: Scene, private q: QualityConfig) {}
  async load(): Promise<void> {
    const files = [...new Set(KINDS.map((k) => k.f))], scenes = new Map(await Promise.all(files.map(async (f) => [f, await glb(`env/trees/${f}.glb`)] as const)));
    const mats = new Map<string, MeshStandardMaterial>(), wind = new Set<Material>(), leafy = new Set<Material>();
    const conv = (p: Part): Part => {
      const src = p.mat; let m = mats.get(src.name);
      if (!m) {
        m = src.clone(); m.name = src.name; m.vertexColors = !!p.geo.getAttribute('color'); m.roughness = 1; m.metalness = 0; m.metalnessMap = null; m.roughnessMap = null; m.aoMap = null; mats.set(src.name, m);
        const leaf = src.alphaTest > 0 || src.transparent; if (leaf) { m.alphaTest = 0.42; m.transparent = false; m.depthWrite = true; leafy.add(m); } wind.add(m);
        if (m.map) m.map.anisotropy = 4;
        patchInstanced(m, { foliage: leaf, wind: true });
      }
      return { geo: p.geo, mat: m };
    };
    const hi = this.q.level === 'high' || this.q.level === 'ultra', lo = this.q.level === 'low', f = lo ? 0.62 : this.q.level === 'medium' ? 0.8 : hi && this.q.level === 'ultra' ? 1.35 : 1;
    const kinds: Kind[] = []; const imp: { parts: Part[]; radius: number; height: number }[] = [];
    KINDS.forEach((k, i) => {
      const sc = scenes.get(k.f); const L = (sc ? lodsOf(sc, k.id) : []).map((l) => l.map(conv).filter((p) => (p.geo.index?.count ?? 0) < 60000));
      if (!L.length) { kinds.push({ name: k.id, lods: [[]], dist: [1], radius: k.r, height: k.h, castTo: 0 }); return; }
      imp.push({ parts: L[0], radius: k.r, height: k.h });
      const D = i === K.fir_sapling ? [12, 26, 48] : [22, 48, 92]; const lods = lo ? L.slice(1) : L;
      kinds.push({ name: k.id, lods, dist: (lo ? D.slice(1) : D).slice(0, lods.length).map((d) => d * f), radius: k.r, height: k.h, castTo: i === K.fir_sapling ? 2 : 4, impostor: imp.length - 1, shadowLod: lo ? 1 : 1 });
    });
    const up = new Vector3(0, 1, 0), ax = new Vector3(), dens = this.q.treeDensity;
    const items = placeTrees().filter((t, i) => t.solid || (hash2(i, 5, 7) & 255) / 255 < dens).map((t) => ({ k: t.k, x: t.x, y: t.y, z: t.z, s: t.s, q: new Quaternion().setFromAxisAngle(ax.set(Math.cos(t.yaw * 7), 0, Math.sin(t.yaw * 7)), 0.075 * Math.abs(Math.sin(t.yaw * 13))).multiply(new Quaternion().setFromAxisAngle(up, t.yaw)), t: t.t }));
    this.field = new Field(this.scene, kinds, items, Math.min(4, this.q.shadowCascades), (m) => instancedDepth(m, wind.has(m), leafy.has(m)));
    this.impostors = new Impostors(this.r, imp, items.length + 8, hi, REFLECT_LAYER);
    this.scene.add(this.impostors.mesh); if (this.q.shadows && this.q.shadowCascades > 1) { this.impostors.casters(this.scene, Math.min(4, this.q.shadowCascades), 1500); this.field.onShadow = (c, i) => this.impostors.shadow(this.field, c, i); }
    if (this.q.reflections === 'planar') { this.scene.add(this.impostors.all); this.impostors.fillAll(this.field, (x, z) => Math.hypot(x, z - 50) < 420); }
    this.field.beginImpostor = () => this.impostors.begin(); this.field.onImpostor = (i, fade) => this.impostors.put(this.field, i, fade); this.field.endImpostor = () => this.impostors.end();
  }
}
void fbm2;
