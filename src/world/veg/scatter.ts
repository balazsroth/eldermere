/** Rocks, ferns, bushes, logs, reeds: deterministic scatter with solid pieces reported to physics. */
import { Euler, Quaternion, Vector3, type Material, type MeshStandardMaterial, type Scene } from 'three';
import type { QualityConfig } from '../../core/contracts';
import { hash2, noise2, rand2, sat, smooth } from '../core/noise';
import { glb, lodsOf, type Part } from '../core/models';
import { biomeAt, clearing, keepOut, rasterAt } from '../layout/biome';
import { FALL } from '../layout/layout';
import { heightAt, roadDistAt, slopeAt } from '../terrain/height';
import { Field, instancedDepth, patchInstanced, type Kind } from './field';

/** id, file, radius, height, switch distances, cascades that see its shadow, flags */
interface Def { id: string; f: string; r: number; h: number; d: number[]; cast: number; leaf?: boolean; solid?: [number, number, number] }
const D: Def[] = [
  ...(['a', 'b', 'c', 'd'] as const).map((c, i) => ({ id: `boulder_${c}`, f: 'rocks/boulder_' + c, r: 2.2, h: [1.8, 1.9, 2.8, 1.2][i], d: [22, 60, 260], cast: 4, solid: [[0.87, 0.83, 1.25], [1.19, 0.87, 1.5], [1.43, 1.3, 1.4], [1.3, 0.56, 0.65]][i] as [number, number, number] })),
  ...(['a', 'b', 'c', 'd', 'e', 'f'] as const).map((c, i) => ({ id: `rock_moss_${c}`, f: 'rocks/moss_rocks_a', r: 1.7, h: 1.4, d: [18, 50, 170], cast: 3, solid: [[0.85, 0.67, 1.27], [1, 0.57, 1.24], [0.8, 0.5, 0.79], [0.8, 0.81, 0.74], [0.68, 0.55, 1.14], [0.8, 0.57, 1.04]][i] as [number, number, number] })),
  ...(['g', 'i', 'k', 'm'] as const).map((c) => ({ id: `rock_moss_${c}`, f: 'rocks/moss_rocks_b', r: 1.1, h: 0.8, d: [14, 40, 110], cast: 2 })),
  ...(['a', 'c'] as const).map((c) => ({ id: `stone_${c}`, f: 'rocks/stones', r: 0.3, h: 0.2, d: [10, 34], cast: 0 })),
  { id: 'crag_a', f: 'rocks/crag_a', r: 4, h: 5, d: [30, 85, 420], cast: 4 }, { id: 'crag_b', f: 'rocks/crag_b', r: 2.7, h: 4, d: [30, 85, 380], cast: 4 },
  { id: 'cliff_a', f: 'rocks/cliff_a', r: 7, h: 10.5, d: [34, 100, 900], cast: 4 }, { id: 'cliff_b', f: 'rocks/cliff_b', r: 11, h: 7, d: [34, 100, 900], cast: 4 }, { id: 'cliff_c', f: 'rocks/cliff_c', r: 5, h: 5, d: [30, 90, 700], cast: 4 },
  ...(['a', 'b', 'c', 'd'] as const).map((c) => ({ id: `fern_${c}`, f: 'plants/ferns', r: 0.9, h: 0.7, d: [9, 58], cast: 2, leaf: true })),
  { id: 'bush_a', f: 'trees/elm', r: 1.7, h: 1.9, d: [16, 45, 130], cast: 3, leaf: true }, { id: 'bush_c', f: 'trees/oak', r: 2.1, h: 2.5, d: [16, 45, 140], cast: 3, leaf: true },
  { id: 'log_b', f: 'plants/deadwood_trunk', r: 2.6, h: 1.3, d: [16, 45, 120], cast: 3, solid: [2.0, 0.53, 0.52] }, { id: 'log_a', f: 'plants/deadwood_logs', r: 2.4, h: 0.45, d: [16, 45, 100], cast: 2 },
  { id: 'stump_a', f: 'plants/stump_a', r: 0.9, h: 0.55, d: [14, 40, 100], cast: 2 }, { id: 'roots_a', f: 'plants/roots_a', r: 2.6, h: 1.5, d: [16, 45, 120], cast: 3 },
  { id: 'branch_a', f: 'plants/branches', r: 1.1, h: 0.4, d: [10, 32], cast: 1 },
];
const I = Object.fromEntries(D.map((d, i) => [d.id, i])) as Record<string, number>;
export interface Item { k: number; x: number; y: number; z: number; s: number; q: Quaternion; t: number; box?: [number, number, number] }
/** Placed by hand: x, z, id, scale, yaw, sink (metres below ground), tilt. */
export const HERO_ROCKS: { id: string; x: number; z: number; s: number; yaw?: number; y?: number; sink?: number; tilt?: [number, number]; solid?: boolean }[] = [];

let cached: Item[] | null = null;
export function scatter(): Item[] {
  if (cached) return cached; const out: Item[] = [], e = new Euler(), up = new Vector3(0, 1, 0), nq = new Quaternion(), n = new Vector3();
  const put = (id: string, x: number, z: number, s: number, yaw: number, sink: number, align: number, t: number, solid = true) => {
    const k = I[id], y = heightAt(x, z); n.set(heightAt(x - 0.8, z) - heightAt(x + 0.8, z), 1.6, heightAt(x, z - 0.8) - heightAt(x, z + 0.8)).normalize();
    const q = new Quaternion().setFromAxisAngle(up, yaw); nq.setFromUnitVectors(up, n); nq.slerp(new Quaternion(), 1 - align); q.premultiply(nq);
    out.push({ k, x, y: y - sink * s, z, s, q, t, box: solid ? D[k].solid : undefined });
  };
  for (const h of HERO_ROCKS) { const k = I[h.id], q = new Quaternion().setFromEuler(e.set(h.tilt?.[0] ?? 0, h.yaw ?? 0, h.tilt?.[1] ?? 0, 'YXZ')); out.push({ k, x: h.x, y: h.y ?? heightAt(h.x, h.z) - (h.sink ?? 0.3) * h.s, z: h.z, s: h.s, q, t: 0.5, box: h.solid === false ? undefined : D[k].solid }); }
  const free = (x: number, z: number, m: number) => rasterAt(keepOut, x, z) < 30 && roadDistAt(x, z) > m;
  // big rocks and thickets on a 7 m lattice
  for (let j = 0; j < 144; j++) for (let i = 0; i < 144; i++) {
    const x = -504 + (i + rand2(i, j, 31)) * 7, z = -504 + (j + rand2(i, j, 33)) * 7, y = heightAt(x, z); if (y > 170 || y < -5) continue; const sl = slopeAt(x, z, 1.2), b = biomeAt(x, z, y, sl), r = rand2(i, j, 35), u = rand2(i, j, 37), t = rand2(i, j, 39), yaw = rand2(i, j, 41) * 6.283;
    if (!free(x, z, 2.4) || rasterAt(clearing, x, z) > 35) continue;
    const rocky = smooth(0.35, 0.8, sl) * 0.5 + 0.10 + 0.25 * smooth(0.1, 0.5, noise2(x / 38, z / 38, 43)) + 0.3 * smooth(1.6, 0.2, Math.abs(y - 0.4)) * smooth(0, 0.4, noise2(x / 30, z / 30, 45));
    const wood = Math.max(b.old, b.pine * 0.7);
    if (r < rocky * 0.42) {
      if (wood > 0.35 || (y < 12 && u < 0.4)) put('rock_moss_' + 'abcdef'[Math.floor(t * 5.99)], x, z, 0.6 + 1.1 * u * u, yaw, 0.25, 0.6, t); else if (sl > 0.75 && u > 0.5) put(u > 0.8 ? 'crag_a' : 'crag_b', x, z, 0.6 + 0.7 * t, yaw, 0.9, 0.5, t, false); else put('boulder_' + 'abcd'[Math.floor(t * 3.99)], x, z, 0.45 + 1.0 * u * u, yaw, 0.35, 0.5, t);
      for (let q = 0; q < 3; q++) { const a = rand2(i * 3 + q, j, 47) * 6.28, d = 1.6 + 1.8 * rand2(i, j * 3 + q, 49), X = x + Math.cos(a) * d, Z = z + Math.sin(a) * d; if (free(X, Z, 0.8) && rasterAt(clearing, X, Z) < 80) put('rock_moss_' + 'gikm'[q], X, Z, 0.35 + 0.6 * rand2(i + q, j, 51), a * 3, 0.15, 0.7, t); }
    } else if (sl < 0.8 && y > 1.6) {
      if (r > 1 - (0.10 + 0.22 * b.grove + 0.13 * b.old) * (1 - smooth(80, 110, y))) put(u < 0.5 ? 'bush_a' : 'bush_c', x, z, 0.55 + 0.65 * t, yaw, 0.12, 0.3, u);
      else if (b.old > 0.4 && r > 0.60 && r < 0.67) put(u < 0.45 ? 'log_b' : u < 0.8 ? 'log_a' : 'roots_a', x, z, 0.8 + 0.5 * t, yaw, 0.12, 0.95, t); else if (wood > 0.35 && r > 0.67 && r < 0.70) put('stump_a', x, z, 0.9 + 0.8 * t, yaw, 0.04, 0.8, t);
    }
  }
  // ferns, branches and small stones on a 2 m lattice where they matter
  for (let j = 0; j < 500; j++) for (let i = 0; i < 500; i++) {
    const r = rand2(i, j, 61); if (r > 0.42) continue; const x = -500 + (i + rand2(i, j, 63)) * 2, z = -500 + (j + rand2(i, j, 65)) * 2, y = heightAt(x, z); if (y < 0.2 || y > 95) continue; const sl = slopeAt(x, z, 0.8); if (sl > 1) continue;
    const b = biomeAt(x, z, y, sl), wood = Math.max(b.old, 0.8 * b.pine), c = sat(0.5 + 0.9 * noise2(x / 9, z / 9, 67)), t = rand2(i, j, 69), yaw = rand2(i, j, 71) * 6.283;
    if (!free(x, z, 0.35)) continue;
    if (wood > 0.3 && r < 0.40 * wood * c) put('fern_' + 'abcd'[Math.floor(t * 3.99)], x, z, 0.7 + 0.75 * rand2(i, j, 73), yaw, 0.02, 0.8, t, false);
    else if (wood > 0.3 && r > 0.405) put('branch_a', x, z, 0.8 + 0.6 * t, yaw, 0, 1, t, false);
    else if (r < 0.035 + 0.05 * smooth(1.4, 0.3, y) + 0.03 * smooth(0.4, 0.8, sl)) put(t < 0.5 ? 'stone_a' : 'stone_c', x, z, 0.7 + 1.6 * t * t, yaw, 0.04, 1, t, false);
  }
  // the gorge of the fall is modelled ground; pale scanned shells would hang in front of it
  return (cached = out.filter((r) => !/^(cliff|crag)_/.test(D[r.k].id) || Math.hypot(r.x - FALL.x, r.z - FALL.z) > 50));
}
export class Scatter {
  field!: Field;
  constructor(private scene: Scene, private q: QualityConfig) {}
  async load(): Promise<void> {
    const files = [...new Set(D.map((d) => d.f))], sc = new Map(await Promise.all(files.map(async (f) => [f, await glb(`env/${f}.glb`)] as const)));
    const mats = new Map<string, MeshStandardMaterial>(), leafy = new Set<Material>(), wind = new Set<Material>();
    const lv = this.q.level, lo = lv === 'low', f = lo ? 0.5 : lv === 'medium' ? 0.75 : lv === 'ultra' ? 1.3 : 1;
    const conv = (d: Def) => (p: Part): Part => {
      const src = p.mat, key = src.name + (d.leaf ? 'L' : ''); let m = mats.get(key);
      if (!m) { m = src.clone(); m.name = src.name; m.vertexColors = !!p.geo.getAttribute('color'); m.metalness = 0; m.metalnessMap = null; if (!m.roughnessMap) m.roughness = 0.92; const leaf = src.alphaTest > 0 || src.transparent; if (leaf) { m.alphaTest = 0.42; m.transparent = false; m.depthWrite = true; leafy.add(m); } const w = !!d.leaf && !!p.geo.getAttribute('uv1'); if (w) wind.add(m); if (m.map) m.map.anisotropy = 4; patchInstanced(m, { foliage: leaf, wind: w, rock: !d.leaf }); mats.set(key, m); }
      return { geo: p.geo, mat: m };
    };
    const kinds: Kind[] = D.map((d) => {
      const s = sc.get(d.f); let L = (s ? lodsOf(s, d.id) : []).map((l) => l.map(conv(d))); if (!L.length) return { name: d.id, lods: [[]], dist: [0.01], radius: d.r, height: d.h, castTo: 0 };
      let ds = d.d.slice(0, L.length); if (ds.length < d.d.length) ds[ds.length - 1] = d.d[d.d.length - 1]; if (lo && L.length > 1) { L = L.slice(1); ds = ds.slice(1); }
      const big = d.h > 4; return { name: d.id, lods: L, dist: ds.map((x) => x * (big ? Math.max(0.7, f) : f)), radius: d.r, height: d.h, castTo: lo ? Math.min(1, d.cast) : d.cast, shadowLod: Math.min(1, L.length - 1) };
    });
    const dens = lo ? 0.45 : lv === 'medium' ? 0.75 : 1;
    const items = scatter().filter((t, i) => t.box || D[t.k].h > 3 || (hash2(i, 9, 3) & 255) / 255 < dens);
    this.field = new Field(this.scene, kinds, items, Math.min(4, this.q.shadowCascades), (m) => instancedDepth(m, wind.has(m), leafy.has(m)));
  }
}
