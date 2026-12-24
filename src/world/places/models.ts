/**
 * Finished models (houses, props) drawn with the shared stone material. Large ones keep their own mesh per detail
 * level and share vertex data; small ones are merged per cell.
 */
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Box3, BufferAttribute, BufferGeometry, Float32BufferAttribute, Int8BufferAttribute, Matrix4, Mesh, type Material, Uint32BufferAttribute, Uint8BufferAttribute, Vector3, type PerspectiveCamera, type Scene } from 'three';
import type { ColliderDesc, QualityConfig } from '../../core/contracts';
import { json } from '../core/assets';
import { gpuOnly } from '../core/gpu';
import { glb, lodsOf, type Part } from '../core/models';
import { GLASS, GLOW, MAT_IDS, STAINED } from '../build/mesher';
import { packLay, type Statics } from '../build/stone';
import { PUFFS } from '../fx/puffs';

export interface Entry { file: string; colliders?: number[][]; collider?: { kind: string; center: number[]; half?: number[]; radius?: number; halfHeight?: number; yaw?: number }[]; footprint?: number[]; door?: number[]; min: number[]; max: number[]; enterable?: boolean }
export interface Placed { id: string; x: number; y: number; z: number; yaw: number; s?: number; /** limewash or cloth colour */ tint?: [number, number, number] }
let manifest: Record<string, Entry> = {};
export const setManifest = (m: { assets: Record<string, Entry> }): void => { manifest = m.assets; };
export const entry = (id: string): Entry | undefined => manifest[id];
export async function loadManifest(): Promise<void> { const m = await json<{ assets: Record<string, Entry> }>('env/manifest.json'); if (m) setManifest(m); }

export function modelColliders(list: readonly Placed[]): ColliderDesc[] {
  const out: ColliderDesc[] = [];
  for (const p of list) {
    const e = manifest[p.id]; if (!e) continue; const s = p.s ?? 1, c = Math.cos(p.yaw), n = Math.sin(p.yaw);
    const box = (cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, yd: number) => { const a = (p.yaw + (yd * Math.PI) / 180) / 2; out.push({ kind: 'box', x: p.x + (cx * c + cz * n) * s, y: p.y + cy * s, z: p.z + (-cx * n + cz * c) * s, hx: hx * s, hy: hy * s, hz: hz * s, qx: 0, qy: Math.sin(a), qz: 0, qw: Math.cos(a) }); };
    if (e.colliders) for (const q of e.colliders) box(q[0], q[1], q[2], q[3], q[4], q[5], q[6] ?? 0);
    else for (const q of e.collider ?? []) {
      if (q.kind === 'box') box(q.center[0], q.center[1], q.center[2], q.half![0], q.half![1], q.half![2], q.yaw ?? 0);
      else if (q.kind === 'cylinder') out.push({ kind: 'cylinder', x: p.x + (q.center[0] * c + q.center[2] * n) * s, y: p.y + q.center[1] * s, z: p.z + (-q.center[0] * n + q.center[2] * c) * s, radius: q.radius! * s, halfHeight: q.halfHeight! * s });
    }
  }
  return out;
}
const ids = MAT_IDS as string[];
/** Does the shared stone material know this material? Everything else keeps its own textures. */
const isShared = (n: string): boolean => ids.includes(n) || /window|gothic_glass|ember|stone_plain/.test(n);
/** Vertex data of one mesh in the layout of the shared material. */
export function convertGeo(geo: BufferGeometry, name: string): BufferGeometry { const p = new Pool(); p.add([{ geo, mat: { name } as Part['mat'] }], null, 0.4, [1, 1, 1]); return p.geometry()!; }
const layerOf = (name: string): number => { const i = ids.indexOf(name); if (i >= 0) return i; if (/gothic_glass/.test(name)) return STAINED; if (/window|glass/.test(name)) return GLASS;  if (/ember|flame/.test(name)) return GLOW; return ids.indexOf('timber'); };

/** One buffer for all materials of a model, in its own frame. */
class Pool { p: number[] = []; n: number[] = []; u: number[] = []; c: number[] = []; l: number[] = []; i: number[] = [];
  add(parts: Part[], M: Matrix4 | null, salt: number, tint: [number, number, number]): void {
    const v = new Vector3(), n = new Vector3();
    for (const q of parts) {
      const g = q.geo, a = g.getAttribute('position'), b = g.getAttribute('normal'), u = g.getAttribute('uv'), c = g.getAttribute('color'), lay = layerOf(q.mat.name), base = this.p.length / 3, dark = /dark/.test(q.mat.name), glass = lay === GLASS || lay === STAINED, lime = q.mat.name === 'plaster' || q.mat.name === 'cloth', t = 0.94 + salt * 0.14;
      for (let i = 0; i < a.count; i++) {
        v.fromBufferAttribute(a, i); const lx = v.x, ly = v.y, lz = v.z; n.fromBufferAttribute(b, i); if (M) { v.applyMatrix4(M); n.transformDirection(M); }
        this.p.push(v.x, v.y, v.z); this.n.push(n.x * 127, n.y * 127, n.z * 127, 0);
        if (glass) this.u.push(lx + lz, ly); else this.u.push(u ? u.getX(i) : 0, u ? 1 - u.getY(i) : 0);
        if (glass) this.c.push(32, dark ? 0 : 128, 64, 0); else if (lay === GLOW) this.c.push(128, 50, 12, 255);
        else { const k = 127 * t; this.c.push(Math.min(255, (c ? c.getX(i) : 1) * k * (lime ? tint[0] : 1)), Math.min(255, (c ? c.getY(i) : 1) * k * (lime ? tint[1] : 1)), Math.min(255, (c ? c.getZ(i) : 1) * k * (lime ? tint[2] : 1)), 90); }
        this.l.push(lay, salt, 0);
      }
      const x = g.index; if (x) for (let i = 0; i < x.count; i++) this.i.push(base + x.getX(i)); else for (let i = 0; i < a.count; i++) this.i.push(base + i);
    }
  }
  colours(): Uint8BufferAttribute { return new Uint8BufferAttribute(this.c, 4, true); }
  geometry(): BufferGeometry | null {
    if (!this.i.length) return null; const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new Int8BufferAttribute(this.n, 4, true)); g.setAttribute('uv', new Float32BufferAttribute(this.u, 2)); g.setAttribute('aCol', this.colours()); g.setAttribute('aLay', packLay(this.l)); g.setIndex(new Uint32BufferAttribute(this.i, 1)); g.computeBoundingSphere(); return g;
  }
}
interface Cell { lods: Mesh[][]; c: Vector3; r: number; d: number[]; inside: boolean }
export class Models {
  private cells: Cell[] = []; readonly missing: string[] = []; tris = 0;
  constructor(private scene: Scene, private q: QualityConfig, private statics: Statics, private mirror: number) {}
  /** Top of the tallest chimney of a house. */
  private stack(id: string, L?: Part[][]): Vector3 | null {
    if (!L?.length || !/house|inn|smithy/.test(id)) return null; let top = -1e9; const v = new Vector3(), sum = new Vector3(); let k = 0; const P = L[L.length - 1].filter((q) => /fieldstone|castle_trim|ashlar/.test(q.mat.name));
    for (const q of P) { const a = q.geo.getAttribute('position'); for (let i = 0; i < a.count; i++) top = Math.max(top, a.getY(i)); }
    for (const q of P) { const a = q.geo.getAttribute('position'); for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i); if (v.y > top - 0.4 && (!k || Math.hypot(v.x - sum.x / k, v.z - sum.z / k) < 1.5)) { sum.add(v); k++; } } }
    return k ? sum.divideScalar(k).setY(top + 0.15) : null;
  }
  private mesh(g: BufferGeometry, M: Matrix4 | null, mirror: boolean): Mesh {
    gpuOnly(g); const m = new Mesh(g, this.statics.material); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; if (M) { m.matrix.copy(M); m.matrixWorldNeedsUpdate = true; } m.renderOrder = 5; m.name = 'model'; m.visible = false; if (mirror && this.mirror >= 0) m.layers.enable(this.mirror); this.scene.add(m); return m;
  }
  async load(list: readonly Placed[]): Promise<void> {
    const have = list.filter((p) => { if (manifest[p.id]) return true; if (!this.missing.includes(p.id)) this.missing.push(p.id); return false; }), src = new Map<string, Part[][]>();
    await Promise.all([...new Set(have.map((p) => p.id))].map(async (id) => { const s = await glb('env/' + manifest[id].file); if (s) src.set(id, lodsOf(s, id)); }));
    const lv = this.q.level, f = lv === 'low' ? 0.5 : lv === 'medium' ? 0.75 : lv === 'ultra' ? 1.5 : 1, small = new Map<string, Placed[]>(), shared = new Map<string, BufferGeometry>();
    for (const p of have) {
      const L = src.get(p.id); if (!L?.length) continue; const e = manifest[p.id];
      if (e.max[1] - e.min[1] < 3.5) { const S = 32, k = `${Math.floor(p.x / S)},${Math.floor(p.z / S)},${p.y < -100}`; let l = small.get(k); if (!l) small.set(k, (l = [])); l.push(p); continue; }
      const s = p.s ?? 1, M = new Matrix4().makeRotationY(p.yaw).scale(new Vector3(s, s, s)).setPosition(p.x, p.y, p.z), salt = Math.abs(p.x * 13.7 + p.z * 7.3) % 1, tint = p.tint ?? [1, 1, 1], lods: Mesh[][] = [];
      for (let i = 0; i < Math.min(3, L.length); i++) {
        const key = `${p.id}/${i}`, base = shared.get(key), pool = new Pool(); pool.add(L[i], null, salt, tint); let g: BufferGeometry;
        if (base) { g = new BufferGeometry(); for (const n of ['position', 'normal', 'uv', 'aLay']) g.setAttribute(n, base.getAttribute(n) as BufferAttribute); g.setAttribute('aCol', pool.colours()); g.setIndex(base.index); g.boundingSphere = base.boundingSphere!.clone(); } else { g = pool.geometry()!; shared.set(key, g); }
        lods.push([this.mesh(g, M, i === Math.min(2, L.length - 1))]); this.tris += g.index!.count / 3;
      }
      const B = lods[0][0].geometry.boundingSphere!, c = B.center.clone().applyMatrix4(M), r = B.radius * s;
      this.cells.push({ lods, c, r, inside: p.y < -100, d: lods.length === 1 ? [1e5] : lods.length === 2 ? [70 * f, 1e5] : [lv === 'low' ? 1.5 : 24 * f, 88 * f, 1e5] });
    }
    for (const p of have) { const q = this.stack(p.id, src.get(p.id)); if (!q) continue; const s = p.s ?? 1, c = Math.cos(p.yaw), n = Math.sin(p.yaw); PUFFS.push({ x: p.x + (q.x * c + q.z * n) * s, y: p.y + q.y * s, z: p.z + (-q.x * n + q.z * c) * s, kind: 'smoke' }); }
    for (const ps of small.values()) {
      const lods: Mesh[][] = [];
      for (let i = 0; i < 3; i++) {
        if (i && !ps.some((p) => (src.get(p.id)?.length ?? 0) > i)) continue; const pool = new Pool(), own = new Map<Material, BufferGeometry[]>();
        for (const p of ps) {
          const L = src.get(p.id); if (!L?.length) continue; const s = p.s ?? 1, M = new Matrix4().makeRotationY(p.yaw).scale(new Vector3(s, s, s)).setPosition(p.x, p.y, p.z), parts = L[Math.min(i, L.length - 1)].filter((q) => !/rune/.test(q.mat.name));
          pool.add(parts.filter((q) => isShared(q.mat.name)), M, Math.abs(p.x * 13.7 + p.z * 7.3) % 1, p.tint ?? [1, 1, 1]);
          for (const q of parts) if (!isShared(q.mat.name)) { const g = q.geo.clone().applyMatrix4(M); q.mat.vertexColors = false; for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(n)) g.deleteAttribute(n); let l = own.get(q.mat); if (!l) own.set(q.mat, (l = [])); l.push(g); }
        }
        const out: Mesh[] = [], g = pool.geometry(); if (g) out.push(this.mesh(g, null, false));
        for (const [mat, G] of own) { const g2 = mergeGeometries(G); if (!g2) continue; g2.computeBoundingSphere(); const m = this.mesh(g2, null, false); m.material = mat; if (mat.transparent) { m.castShadow = false; m.renderOrder = 70; } out.push(m); }
        if (out.length) lods.push(out);
      }
      if (!lods.length) continue; const box = new Box3(); for (const m of lods[0]) { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox!); } const c = box.getCenter(new Vector3()), r = box.getSize(new Vector3()).length() / 2;
      this.cells.push({ lods, c, r, inside: c.y < -100, d: lods.length === 1 ? [90 * f] : lods.length === 2 ? [10 * f, 110 * f] : [7 * f, 32 * f, 140 * f] });
    }
  }
  update(cam: PerspectiveCamera, interior: boolean): void {
    for (const c of this.cells) { const d = cam.position.distanceTo(c.c) - c.r; let on = -1; if (interior === c.inside) for (let i = 0; i < c.lods.length; i++) if (d < c.d[i]) { on = i; break; } for (let i = 0; i < c.lods.length; i++) for (const m of c.lods[i]) m.visible = i === on; }
  }
}
