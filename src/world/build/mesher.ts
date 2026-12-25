/**
 * Procedural masonry. A Mesher collects triangles in three detail buckets, with texture layer, tint and weathering per
 * vertex, so a whole castle is a handful of draw calls. Local frames: +z faces outwards, +x runs to the right, y up.
 */
import { BufferAttribute, BufferGeometry, Matrix4, ShapeUtils, Vector2, Vector3 } from 'three';
import type { ColliderDesc } from '../../core/contracts';
import { PUFFS } from '../fx/puffs';
import { FIRE, LAMPS, type Lamp } from '../fx/lamps';

/** Order of the texture array; value = metres per repeat. */
export const MATS = {
  castle_wall: 6, castle_trim: 2.7, castle_plaster: 4, ashlar: 2.4, fieldstone: 2.5, ruin_stone: 2.2, plaster: 2.5, timber: 0.75, planks: 1.2, shingle: 3, slate: 3, slate_scale: 1.9, thatch: 0.8, elven_stone: 2.2, crypt_stone: 1.8, crypt_floor: 1.8, floor_tiles: 2, iron: 1, cloth: 0.5, stone_plain: 2.2, sand: 2.4,
} as const;
export type Mat = keyof typeof MATS;
export const MAT_IDS = Object.keys(MATS) as Mat[];
/** Special layers, drawn by the shader. */
export const GLASS = 40, STAINED = 41, GLOW = 42, COPPER = 43, GOLD = 44;
const SPECIAL: Record<string, number> = { glass: GLASS, stained: STAINED, glow: GLOW, copper: COPPER, gold: GOLD };
export type AnyMat = Mat | 'glass' | 'stained' | 'glow' | 'copper' | 'gold';
export type V3 = [number, number, number]; export type V2 = [number, number];

/** Growing vertex buffers, 32 bytes per vertex: place, normal, texture place, colour + weathering, and layer + variation (x 64) + candle light. */
export class Bucket {
  nv = 0; ni = 0; p = new Float32Array(0); n = new Int8Array(0); uv = new Float32Array(0); c = new Uint8Array(0); l = new Uint8Array(0); i = new Uint32Array(0);
  room(v: number, i: number): void {
    if (this.nv + v > this.p.length / 3) { const m = Math.max(this.nv + v, Math.ceil(this.nv * 1.6), 256), g = <T extends Float32Array | Int8Array | Uint8Array>(o: T, k: number): T => { const a = new (o.constructor as new (n: number) => T)(m * k); a.set(o as never); return a; }; this.p = g(this.p, 3); this.n = g(this.n, 4); this.uv = g(this.uv, 2); this.c = g(this.c, 4); this.l = g(this.l, 4); }
    if (this.ni + i > this.i.length) { const a = new Uint32Array(Math.max(this.ni + i, Math.ceil(this.ni * 1.6), 512)); a.set(this.i); this.i = a; }
  }
  /** Colours in bytes, normal of length 1. */
  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number, r: number, g: number, b: number, a: number, lay: number, rnd: number, spill: number): number {
    if (this.nv * 3 >= this.p.length) this.room(1, 0); const k = this.nv++, q = k * 4, P = this.p, N = this.n, C = this.c, L = this.l; P[k * 3] = x; P[k * 3 + 1] = y; P[k * 3 + 2] = z; N[q] = nx * 127; N[q + 1] = ny * 127; N[q + 2] = nz * 127; this.uv[k * 2] = u; this.uv[k * 2 + 1] = w;
    C[q] = r < 255 ? r : 255; C[q + 1] = g < 255 ? g : 255; C[q + 2] = b < 255 ? b : 255; C[q + 3] = a < 255 ? a : 255; L[q] = lay; L[q + 1] = Math.min(255, rnd * 64); L[q + 2] = Math.min(255, spill * 255); return k;
  }
  tri(a: number, b: number, c: number): void { if (this.ni + 3 > this.i.length) this.room(0, 3); this.i[this.ni++] = a; this.i[this.ni++] = b; this.i[this.ni++] = c; }
  free(): void { this.nv = this.ni = 0; this.p = new Float32Array(0); this.n = new Int8Array(0); this.uv = new Float32Array(0); this.c = new Uint8Array(0); this.l = new Uint8Array(0); this.i = new Uint32Array(0); }
  geometry(): BufferGeometry | null { return this.ni ? makeGeo(this.p.slice(0, this.nv * 3), this.n.slice(0, this.nv * 4), this.uv.slice(0, this.nv * 2), this.c.slice(0, this.nv * 4), this.l.slice(0, this.nv * 4), this.i.slice(0, this.ni)) : null; }
}
export function makeGeo(p: Float32Array, n: Int8Array, uv: Float32Array, c: Uint8Array, l: Uint8Array, i: Uint32Array): BufferGeometry {
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(p, 3)); g.setAttribute('normal', new BufferAttribute(n, 4, true)); g.setAttribute('uv', new BufferAttribute(uv, 2)); g.setAttribute('aCol', new BufferAttribute(c, 4, true)); g.setAttribute('aLay', new BufferAttribute(l, 4)); g.setIndex(new BufferAttribute(p.length / 3 < 65536 ? new Uint16Array(i) : i, 1)); g.computeBoundingSphere(); return g;
}
export interface Op { x: number; y: number; w: number; h: number; kind: 'lancet' | 'two' | 'three' | 'round' | 'rect' | 'slit' | 'oculus' | 'door' | 'gate'; /** depth of the reveal */ d?: number; glass?: AnyMat | null; /** share of lamps behind it */ lit?: number; hood?: boolean; k?: number }

const UP = new Vector3(0, 1, 0);
export class Mesher {
  readonly main = new Bucket(); readonly fine = new Bucket(); readonly tiny = new Bucket();
  readonly colliders: ColliderDesc[] = [];
  private B = this.main; private m = new Matrix4(); private yaw = 0;
  private layer = 3; private tile = 2.4; private tint: V3 = [1, 1, 1]; private weather = 1; private rnd = 0.5; /** candle light spilling onto the stone around a window */ private spill = 0; private seed = 1;
  /** Drops the triangles once they are uploaded; colliders stay. */
  release(): void { for (const b of [this.main, this.fine, this.tiny]) b.free(); }
  rand(): number { this.seed = (Math.imul(this.seed, 1103515245) + 12345) & 0x7fffffff; return this.seed / 0x7fffffff; }

  // ------------------------------------------------------------------ state
  use(mat: AnyMat, tint: V3 | number = 1, weather = 1): this {
    const s = SPECIAL[mat]; this.layer = s ?? MAT_IDS.indexOf(mat as Mat); this.tile = s ? 1 : MATS[mat as Mat]; this.tint = typeof tint === 'number' ? [tint, tint, tint] : tint; this.weather = weather; return this;
  }
  private save(): () => void { const a = this.layer, b = this.tile, c = this.tint, d = this.weather, e = this.rnd; return () => { this.layer = a; this.tile = b; this.tint = c; this.weather = d; this.rnd = e; }; }
  with(mat: AnyMat, tint: V3 | number, f: () => void, weather = 1): void { const r = this.save(); this.use(mat, tint, weather); f(); r(); }
  detail(level: 'fine' | 'tiny', f: () => void): void { const o = this.B; if (level === 'fine' && o === this.main) this.B = this.fine; else if (level === 'tiny') this.B = this.tiny; f(); this.B = o; }
  at(x: number, y: number, z: number, yaw: number, f: () => void): void {
    const o = this.m, oy = this.yaw; this.m = o.clone().multiply(new Matrix4().makeRotationY(yaw).setPosition(x, y, z)); this.yaw = oy + yaw; f(); this.m = o; this.yaw = oy;
  }
  xf(M: Matrix4, f: () => void): void { const o = this.m; this.m = o.clone().multiply(M); f(); this.m = o; }
  world(x: number, y: number, z: number): Vector3 { return new Vector3(x, y, z).applyMatrix4(this.m); }

  // ------------------------------------------------------------------ primitives
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number): number {
    const e = this.m.elements;
    let X = e[0] * nx + e[4] * ny + e[8] * nz, Y = e[1] * nx + e[5] * ny + e[9] * nz, Z = e[2] * nx + e[6] * ny + e[10] * nz; const l = 1 / (Math.sqrt(X * X + Y * Y + Z * Z) || 1); X *= l; Y *= l; Z *= l;
    return this.B.vert(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14], X, Y, Z, u, w, this.tint[0] * 127.5, this.tint[1] * 127.5, this.tint[2] * 127.5, this.weather * 255, this.layer, this.rnd, this.spill);
  }
  tri(a: number, b: number, c: number): void { this.B.tri(a, b, c); }
  /** Corners counter-clockwise seen from outside. Texture runs level around walls and along slopes. */
  quad(a: V3, b: V3, c: V3, d: V3): void {
    const n = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).cross(new Vector3(d[0] - a[0], d[1] - a[1], d[2] - a[2])); if (n.lengthSq() < 1e-12) n.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).cross(new Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2])); if (n.lengthSq() < 1e-14) return; n.normalize();
    const U = Math.abs(n.y) > 0.985 ? new Vector3(1, 0, 0) : new Vector3().crossVectors(UP, n).normalize(), W = new Vector3().crossVectors(n, U), t = 1 / this.tile;
    const q = [a, b, c, d].map((p) => this.v(p[0], p[1], p[2], n.x, n.y, n.z, (p[0] * U.x + p[1] * U.y + p[2] * U.z) * t, (p[0] * W.x + p[1] * W.y + p[2] * W.z) * t));
    this.B.tri(q[0], q[1], q[2]); this.B.tri(q[0], q[2], q[3]);
  }
  /** Flat face in the local xy plane at depth z, facing +z (or -z), with holes. */
  face(contour: V2[], holes: V2[][], z = 0, back = false, bulge = 0, halfW = 1): void {
    const C = contour.map((p) => new Vector2(p[0], p[1])), H = holes.map((h) => h.map((p) => new Vector2(p[0], p[1]))), T = ShapeUtils.triangulateShape(C, H), all = [...contour, ...holes.flat()], t = 1 / this.tile, s = back ? -1 : 1;
    const k = all.map(([x, y]) => { const a = bulge * (x / halfW); return this.v(x, y, z, Math.sin(a) * s, 0, Math.cos(a) * s, x * t * s, y * t); });
    for (const [a, b, c] of T) { const A = all[a], Bb = all[b], D = all[c], o = (Bb[0] - A[0]) * (D[1] - A[1]) - (Bb[1] - A[1]) * (D[0] - A[0]); if (Math.abs(o) < 1e-9) continue; if ((o > 0) !== back) this.tri(k[a], k[b], k[c]); else this.tri(k[a], k[c], k[b]); }
  }
  /** Extruded footprint [x, z]. `cap` chamfers the top edge. */
  prism(pts: V2[], y0: number, y1: number, o: { top?: boolean; bottom?: boolean; cap?: number; grow?: number } = {}): void {
    let A = 0; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; A += a[0] * b[1] - b[0] * a[1]; } const P = A > 0 ? pts : pts.slice().reverse(), n = P.length;
    const cx = P.reduce((s, p) => s + p[0], 0) / n, cz = P.reduce((s, p) => s + p[1], 0) / n, cap = o.cap ?? 0, yt = y1 - cap; const off = (p: V2, d: number): V2 => { const l = Math.hypot(p[0] - cx, p[1] - cz) || 1; return [p[0] + ((p[0] - cx) / l) * d, p[1] + ((p[1] - cz) / l) * d]; };
    const Bt = o.grow ? P.map((p) => off(p, o.grow!)) : P; let u = 0; const t = 1 / this.tile;
    for (let i = 0; i < n; i++) {
      const a = P[i], b = P[(i + 1) % n], a0 = Bt[i], b0 = Bt[(i + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, N: V3 = [dz / l, 0, -dx / l];
      const k = [this.v(b0[0], y0, b0[1], ...N, (u - l) * t, y0 * t), this.v(a0[0], y0, a0[1], ...N, u * t, y0 * t), this.v(a[0], yt, a[1], ...N, u * t, yt * t), this.v(b[0], yt, b[1], ...N, (u - l) * t, yt * t)]; u -= l;
      this.B.tri(k[0], k[1], k[2]); this.B.tri(k[0], k[2], k[3]);
      if (cap) { const a2 = off(a, -cap), b2 = off(b, -cap); this.quad([b[0], yt, b[1]], [a[0], yt, a[1]], [a2[0], y1, a2[1]], [b2[0], y1, b2[1]]); }
    }
    const flat = (y: number, up: boolean) => { const Q = up && cap ? P.map((p) => off(p, -cap)) : up ? P : Bt, k = Q.map((p) => this.v(p[0], y, p[1], 0, up ? 1 : -1, 0, p[0] * t, -p[1] * t)); for (let i = 1; i < n - 1; i++) if (up) this.tri(k[0], k[i + 1], k[i]); else this.tri(k[0], k[i], k[i + 1]); };
    if (o.top !== false) flat(y1, true); if (o.bottom) flat(y0, false);
  }
  /** Box from its centre, with chamfered vertical and top edges when `bevel` is set. */
  box(x: number, y: number, z: number, hx: number, hy: number, hz: number, bevel = 0, bottom = false, yaw = 0): void {
    this.at(x, y, z, yaw, () => { const b = Math.min(bevel, hx * 0.6, hz * 0.6); const P: V2[] = b ? [[-hx + b, -hz], [hx - b, -hz], [hx, -hz + b], [hx, hz - b], [hx - b, hz], [-hx + b, hz], [-hx, hz - b], [-hx, -hz + b]] : [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]]; this.prism(P, -hy, hy, { cap: Math.min(b, hy), bottom }); });
  }
  /** Beam between two points with a rectangular section. */
  beam(a: V3, b: V3, hw: number, hh = hw, bevel = 0.02): void {
    const A = new Vector3(...a), D = new Vector3(...b).sub(A), l = D.length(); D.divideScalar(l); let S = new Vector3().crossVectors(UP, D); if (S.lengthSq() < 1e-4) S = new Vector3(1, 0, 0); S.normalize(); const T = new Vector3().crossVectors(S, D);
    this.xf(new Matrix4().makeBasis(S, D, T).setPosition(A), () => { const e = Math.min(bevel, hw * 0.5, hh * 0.5); this.prism(e ? [[-hw + e, -hh], [hw - e, -hh], [hw, -hh + e], [hw, hh - e], [hw - e, hh], [-hw + e, hh], [-hw, hh - e], [-hw, -hh + e]] : [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]], 0, l, { bottom: true }); });
  }
  /** Surface of revolution from [radius, y] points, bottom to top. */
  lathe(prof: V2[], n: number, o: { round?: boolean; phase?: number; a0?: number; a1?: number; inside?: boolean } = {}): void {
    const ph = o.phase ?? 0, a0 = o.a0 ?? 0, a1 = o.a1 ?? Math.PI * 2, t = 1 / this.tile;
    for (let s = 0; s < prof.length - 1; s++) {
      const [r0, y0] = prof[s], [r1, y1] = prof[s + 1], len = Math.hypot(r1 - r0, y1 - y0); if (len < 1e-5) continue;
      const nr = (y1 - y0) / len, ny = (r0 - r1) / len, k = Math.max(1, Math.round((a1 - a0) * Math.max(0.12, (r0 + r1) / 2) * t)), vert = Math.abs(ny) < 0.3, v0 = vert ? y0 * t : 0, v1 = vert ? y1 * t : len * t, sg = o.inside ? -1 : 1;
      for (let i = 0; i < n; i++) {
        const A = ph + a0 + ((a1 - a0) * i) / n, C = ph + a0 + ((a1 - a0) * (i + 1)) / n, M = (A + C) / 2, ca = Math.sin(A), sa = Math.cos(A), cb = Math.sin(C), sb = Math.cos(C), na = o.round ? A : M, nb = o.round ? C : M;
        const q = [this.v(ca * r0, y0, sa * r0, Math.sin(na) * nr * sg, ny * sg, Math.cos(na) * nr * sg, (i / n) * k, v0), this.v(cb * r0, y0, sb * r0, Math.sin(nb) * nr * sg, ny * sg, Math.cos(nb) * nr * sg, ((i + 1) / n) * k, v0), this.v(cb * r1, y1, sb * r1, Math.sin(nb) * nr * sg, ny * sg, Math.cos(nb) * nr * sg, ((i + 1) / n) * k, v1), this.v(ca * r1, y1, sa * r1, Math.sin(na) * nr * sg, ny * sg, Math.cos(na) * nr * sg, (i / n) * k, v1)];
        const f = (a: number, b: number, c: number) => (o.inside ? this.tri(q[a], q[c], q[b]) : this.tri(q[a], q[b], q[c])); if (r0 > 1e-3) f(0, 1, 2); if (r1 > 1e-3) f(0, 2, 3);
      }
    }
  }
  /** Rectangular bar along a 2D line in the local xy plane, front at zf, back at zb. */
  sweep(pts: V2[], hw: number, zf: number, zb: number, closed = false): void {
    const n = pts.length, L: V2[] = [], R: V2[] = [];
    for (let i = 0; i < n; i++) {
      const p = pts[closed ? (i + n - 1) % n : Math.max(0, i - 1)], q = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], c = pts[i]; let ax = c[0] - p[0], ay = c[1] - p[1], bx = q[0] - c[0], by = q[1] - c[1]; const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
      if (la < 1e-6) { ax = bx / lb; ay = by / lb; } else { ax /= la; ay /= la; } if (lb < 1e-6) { bx = ax; by = ay; } else { bx /= lb; by /= lb; }
      let mx = -(ay + by), my = ax + bx; const l = Math.hypot(mx, my) || 1; mx /= l; my /= l; const m = hw / Math.max(0.35, mx * -ay + my * ax); L.push([c[0] + mx * m, c[1] + my * m]); R.push([c[0] - mx * m, c[1] - my * m]);
    }
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const j = (i + 1) % n, a = L[i], b = L[j], c = R[i], d = R[j];
      this.quad([c[0], c[1], zf], [d[0], d[1], zf], [b[0], b[1], zf], [a[0], a[1], zf]); this.quad([a[0], a[1], zf], [b[0], b[1], zf], [b[0], b[1], zb], [a[0], a[1], zb]); this.quad([d[0], d[1], zf], [c[0], c[1], zf], [c[0], c[1], zb], [d[0], d[1], zb]);
    }
    if (!closed) { const a = L[0], c = R[0], b = L[n - 1], d = R[n - 1]; this.quad([a[0], a[1], zf], [a[0], a[1], zb], [c[0], c[1], zb], [c[0], c[1], zf]); this.quad([d[0], d[1], zf], [d[0], d[1], zb], [b[0], b[1], zb], [b[0], b[1], zf]); }
  }

  /** Ring in the local xy plane. */
  xfRing(r: number, t: number): void { const P: V2[] = []; for (let i = 0; i < 24; i++) P.push([Math.cos((i / 12) * Math.PI) * r, Math.sin((i / 12) * Math.PI) * r]); this.sweep(P, t, 0.05, 0, true); }
  /** Square moulding along z at [x, y]. */
  sweepZ(p: V2, hw: number, z0: number, z1: number): void { this.beam([p[0], p[1], z0], [p[0], p[1], z1], hw, hw, 0.03); }

  // ------------------------------------------------------------------ openings
  /** Outline from bottom left, counter-clockwise; the same kind always has the same point count. */
  static outline(o: Op, inset = 0): V2[] {
    const w = o.w / 2 - inset, x = o.x, y = o.y + (o.kind === 'door' || o.kind === 'gate' ? 0 : inset), h = o.y + o.h - inset * 1.4; const P: V2[] = [];
    if (o.kind === 'oculus') { const cy = o.y + o.h / 2; for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2 - Math.PI / 2; P.push([x + Math.cos(a) * w, cy + Math.sin(a) * w]); } return P; }
    P.push([x - w, y], [x + w, y]); if (o.kind === 'rect' || o.kind === 'slit') { P.push([x + w, h], [x - w, h]); return P; }
    const k = o.k ?? (o.kind === 'round' || o.kind === 'gate' ? 0.5 : o.kind === 'door' ? 0.72 : 1.05), R = 2 * w * k, A = Math.acos(Math.min(1, Math.max(-1, (R - w) / R))), s = h - Math.sin(A) * R, n = 6;
    for (let i = 0; i <= n; i++) { const a = (A * i) / n; P.push([x + w - R + Math.cos(a) * R, s + Math.sin(a) * R]); }
    for (let i = n - 1; i >= 0; i--) { const a = (A * i) / n; P.push([x - w + R - Math.cos(a) * R, s + Math.sin(a) * R]); }
    return P;
  }
  /** Stone surround, reveal, tracery and glass of an opening that was left out of a face at z = 0. */
  opening(o: Op, trim: V3 = [1.16, 1.12, 1.03]): void {
    const F = Mesher.outline(o), d = o.d ?? 0.55, ground = o.kind === 'door' || o.kind === 'gate', sp = o.kind === 'slit' || o.kind === 'gate' ? 0 : Math.min(0.16, o.w * 0.12), I = Mesher.outline(o, sp), n = F.length, open = o.glass === null;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; if (i === 0 && ground) continue; this.quad([F[i][0], F[i][1], 0], [F[j][0], F[j][1], 0], [I[j][0], I[j][1], -d], [I[i][0], I[i][1], -d]); if (!open && o.kind !== 'slit') { const l = this.B.l, e = this.B.nv * 4; l[e - 14] = l[e - 10] = 41; l[e - 6] = l[e - 2] = 191; } }
    if (o.kind === 'slit') { if (!open) this.with('iron', 0.12, () => this.face(I, [], -d)); return; }
    const arch = F.length > 4 && o.kind !== 'oculus'; if (!open) this.spill = 0.07;
    this.with('ashlar', trim, () => {
      const big = Math.min(0.17, 0.07 + o.w * 0.045), G = Mesher.outline({ ...o, w: o.w + big * 2, h: o.h + big * 1.4 }), jamb = o.kind === 'oculus' ? G : [...G.slice(1), G[0]];
      this.sweep(jamb, big, 0.05, -0.02, o.kind === 'oculus');
      if (o.kind !== 'oculus' && !ground) this.box(o.x, o.y - 0.09, 0.03, o.w / 2 + big * 2 + 0.08, 0.11, 0.17, 0.05, true);
      if (arch && o.hood !== false) this.detail('fine', () => { const q = big * 2 + 0.1, H = Mesher.outline({ ...o, w: o.w + q * 2, h: o.h + q * 1.4 }).slice(2); this.sweep(H, 0.085, 0.17, 0); for (const e of [H[0], H[H.length - 1]]) this.box(e[0], e[1] - 0.05, 0.1, 0.14, 0.12, 0.12, 0.04, true); });
      if (open) return;
      const zf = -d + 0.17, zb = -d, y = o.y + sp, W = o.w - sp * 2, H = o.h - sp * 2.4;
      if (o.kind === 'two' || o.kind === 'three') {
        const c = o.kind === 'two' ? 2 : 3, w = W / c, hw = Math.min(0.09, 0.05 + o.w * 0.014), rise = W * 0.9, sh = H - rise * (c === 2 ? 0.7 : 0.62);
        for (let i = 1; i < c; i++) this.sweep([[o.x - W / 2 + w * i, y], [o.x - W / 2 + w * i, y + sh - w * 0.8]], hw, zf, zb);
        this.detail('fine', () => {
          for (let i = 0; i < c; i++) this.sweep(Mesher.outline({ ...o, x: o.x - W / 2 + w * (i + 0.5), y, w, h: sh + (c === 3 && i === 1 ? w * 0.35 : 0), kind: 'lancet', k: 0.95 }).slice(2), hw * 0.85, zf - 0.02, zb);
          const ring = (cx: number, cy: number, r: number) => { const P: V2[] = []; for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; P.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } this.sweep(P, hw * 0.8, zf - 0.02, zb, true); };
          if (c === 2) ring(o.x, y + sh + w * 0.3, w * 0.36); else { ring(o.x - w * 0.52, y + sh + w * 0.42, w * 0.36); ring(o.x + w * 0.52, y + sh + w * 0.42, w * 0.36); ring(o.x, y + sh + w * 1.12, w * 0.36); }
          for (let t = 2.2; t < sh - w; t += 2.2) this.sweep([[o.x - W / 2, y + t], [o.x + W / 2, y + t]], 0.05, zf - 0.05, zb);
        });
      } else if (o.kind === 'oculus') this.detail('fine', () => { for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 4, r = W / 2; this.sweep([[o.x - Math.cos(a) * r, o.y + o.h / 2 - Math.sin(a) * r], [o.x + Math.cos(a) * r, o.y + o.h / 2 + Math.sin(a) * r]], 0.055, zf, zb); } });
      else if (o.kind === 'rect') this.with('timber', 0.8, () => { this.sweep([[o.x, y], [o.x, y + H]], 0.045, zf, zb); this.sweep([[o.x - W / 2, y + H * 0.58], [o.x + W / 2, y + H * 0.58]], 0.045, zf, zb); });
    });
    this.spill = 0; if (open) return; this.pane(o, I, -d + 0.03, false);
  }
  /** Glass of an opening. Stained windows get coordinates of their own, 0..1 across and up, and one of three picture sets. */
  private motif = 0;
  private pane(o: Op, I: V2[], z: number, inner: boolean): void {
    const r = this.save(), art = o.glass === 'stained' && o.w > 1.6, B = this.B, k = B.nv; this.use(o.glass ?? 'glass', [inner ? 2 : 0.5, inner || this.rand() < (o.lit ?? 0.75) ? 1 : 0, art ? Math.min(1.98, o.h / o.w / 4) : 0.5], 0); this.rnd = art ? 1 + (inner ? this.motif : (this.motif = (this.motif + 1) % 3)) + this.rand() * 0.98 : this.rand() * 0.98;
    this.face(I, [], z, inner); if (art) for (let i = 0; i < I.length; i++) { B.uv[(k + i) * 2] = (I[i][0] - o.x) / o.w + 0.5; B.uv[(k + i) * 2 + 1] = (I[i][1] - o.y) / o.h; } r();
  }
  /** Wall panel of width w centred on x = 0 with openings; `th` adds the inner face. */
  panel(w: number, y0: number, y1: number, ops: Op[] = [], o: { bulge?: number; th?: number; trim?: V3; inner?: () => void } = {}): void { const h = w / 2; this.wall([[-h, y0], [h, y0], [h, y1], [-h, y1]], ops, { ...o, half: h }); }
  wall(C: V2[], ops: Op[], o: { bulge?: number; half?: number; th?: number; trim?: V3; inner?: () => void } = {}): void {
    this.face(C, ops.map((q) => Mesher.outline(q)), 0, false, o.bulge ?? 0, o.half ?? 1); for (const q of ops) this.opening(o.th && !q.d ? { ...q, d: q.glass === null ? o.th : o.th * 0.55 } : q, o.trim);
    if (!o.th) return;
    const r = this.save(), sp = (q: Op) => (q.kind === 'gate' || q.kind === 'slit' ? 0 : Math.min(0.16, q.w * 0.12)); o.inner?.(); this.face(C, ops.map((q) => Mesher.outline(q, sp(q))), -o.th, true);
    for (const q of ops) if (q.glass !== null) { const I = Mesher.outline(q, sp(q)), z = -(q.d ?? o.th * 0.55); for (let i = 0; i < I.length; i++) { const j = (i + 1) % I.length; this.quad([I[i][0], I[i][1], z], [I[j][0], I[j][1], z], [I[j][0], I[j][1], -o.th], [I[i][0], I[i][1], -o.th]); } this.pane(q, I, z - 0.01, true); }
    r();
  }

  // ------------------------------------------------------------------ castle vocabulary
  /** Level moulding along x from -w/2 to w/2 on the wall plane. */
  course(w: number, y: number, out = 0.16, h = 0.3, ends = 0): void { const e = w / 2 + ends; this.quad([-e, y - h * 0.6, 0], [e, y - h * 0.6, 0], [e, y - h * 0.15, out], [-e, y - h * 0.15, out]); this.quad([-e, y - h * 0.15, out], [e, y - h * 0.15, out], [e, y, out * 0.9], [-e, y, out * 0.9]); this.quad([-e, y, out * 0.9], [e, y, out * 0.9], [e, y + h * 0.35, 0], [-e, y + h * 0.35, 0]); }
  /** Parapet with merlons along x from -w/2 to w/2, standing `out` in front of the wall plane, on corbels. */
  battlement(w: number, y: number, o: { out?: number; ph?: number; mh?: number; th?: number; pitch?: number; mw?: number; corbels?: boolean } = {}): void {
    const out = o.out ?? 0.45, ph = o.ph ?? 0.95, mh = o.mh ?? 0.95, th = o.th ?? 0.42, n = Math.max(1, Math.round(w / (o.pitch ?? 1.9))), p = w / n, mw = (o.mw ?? 0.6) * p;
    this.box(0, y + ph / 2, out - th / 2, w / 2, ph / 2, th / 2, 0, true);
    for (let i = 0; i < n; i++) { const x = -w / 2 + p * (i + 0.5); this.box(x, y + ph + mh / 2 - 0.02, out - th / 2, mw / 2, mh / 2, th / 2, 0.05); this.detail('fine', () => this.with('ashlar', [1.12, 1.08, 1], () => this.box(x, y + ph + mh + 0.05, out - th / 2, mw / 2 + 0.07, 0.09, th / 2 + 0.07, 0.06, true))); }
    if (o.corbels !== false) this.with('ashlar', [1.05, 1.02, 0.95], () => {
      this.quad([-w / 2, y - 0.28, 0], [w / 2, y - 0.28, 0], [w / 2, y, out], [-w / 2, y, out]); const c = Math.max(1, Math.round(w / 0.95));
      this.detail('fine', () => { for (let i = 0; i < c; i++) { const x = -w / 2 + (w / c) * (i + 0.5); this.box(x, y - 0.2, out * 0.5, 0.17, 0.2, out * 0.52, 0, true); this.box(x, y - 0.55, out * 0.3, 0.15, 0.2, out * 0.32, 0, true); this.box(x, y - 0.85, out * 0.14, 0.13, 0.14, out * 0.16, 0, true); } });
    });
  }
  /** Stepped buttress against the wall plane, foot at y0, optional pinnacle of height `pin`. */
  buttress(y0: number, y1: number, w = 1.2, d = 2, pin = 0): void {
    const H = y1 - y0, S = [[0, 0.42, 1], [0.42, 0.76, 0.72], [0.76, 1, 0.42]];
    S.forEach(([a, b, k], i) => {
      const D = d * k, D2 = i < 2 ? d * S[i + 1][2] : pin ? D : 0.05, ya = y0 + H * a, yb = y0 + H * b, sl = (D - D2) * 1.5; this.box(0, (ya + yb) / 2, D / 2, w / 2, (yb - ya) / 2, D / 2, 0);
      if (sl > 0.05) this.with('ashlar', [1.12, 1.08, 1], () => { const e = w / 2 + 0.07, f = D + 0.09, g = yb - 0.16; this.quad([-e, yb, f], [e, yb, f], [e, yb + sl, D2], [-e, yb + sl, D2]); this.quad([e, yb, f], [e, yb, D2], [e, yb + sl, D2], [e, yb + sl, D2]); this.quad([-e, yb, D2], [-e, yb, f], [-e, yb + sl, D2], [-e, yb + sl, D2]); this.quad([-e, g, f], [e, g, f], [e, yb, f], [-e, yb, f]); this.quad([e, g, f], [e, g, D2], [e, yb, D2], [e, yb, f]); this.quad([-e, g, D2], [-e, g, f], [-e, yb, f], [-e, yb, D2]); });
    });
    if (pin) this.at(0, y1, d * 0.21, 0, () => this.pinnacle(w * 0.42, pin));
  }
  /** Square shaft with gablets and a crocketed spirelet, foot at y = 0. */
  pinnacle(r: number, h: number): void {
    const s = h * 0.4; this.box(0, s / 2, 0, r, s / 2, r, 0.03);
    this.with('ashlar', [1.14, 1.1, 1.02], () => {
      const q = r * 1.15, g = s + r * 2.4; for (let i = 0; i < 4; i++) this.at(0, 0, 0, (i * Math.PI) / 2, () => { this.quad([-q, s, q], [q, s, q], [0, g, q], [0, g, q]); this.quad([q, s, q], [q, s, 0], [0, g, 0], [0, g, q]); this.quad([-q, s, 0], [-q, s, q], [0, g, q], [0, g, 0]); });
      this.lathe([[r * 1.25, s], [0.06, h * 0.93], [0.11, h * 0.945], [0.13, h * 0.965], [0.02, h]], 4, { phase: Math.PI / 4 });
      this.detail('fine', () => { for (let e = 0; e < 4; e++) for (let k = 1; k < 5; k++) { const a = (e * Math.PI) / 2 + Math.PI / 4, t = k / 5.2, c = r * 1.25 * (1 - t) + 0.08; this.box(Math.sin(a) * c, s + (h * 0.93 - s) * t, Math.cos(a) * c, 0.07 + r * 0.06, 0.08, 0.07 + r * 0.06, 0.03, true, a); } });
    });
  }
  /** Tall pointed roof with a bell-cast foot, optional lucarnes and a finial. Foot at y = 0. */
  spire(r: number, h: number, n: number, o: { round?: boolean; mat?: AnyMat; tint?: V3 | number; luc?: number[]; lucN?: number; phase?: number; fin?: number } = {}): void {
    const at = (t: number) => r * (1 - t + 0.16 * Math.exp(-t * 11)), P: V2[] = []; for (const t of [0, 0.035, 0.08, 0.15, 0.28, 0.45, 0.65, 0.84, 0.985]) P.push([Math.max(0.05, at(t)), h * t]);
    this.with(o.mat ?? 'slate_scale', o.tint ?? 1, () => this.lathe(P, n, { round: o.round, phase: o.phase }));
    this.with('timber', 0.55, () => this.lathe([[r * 0.9, -0.16], [r * 1.15, -0.14], [r * 1.165, 0.02]], n, { round: o.round, phase: o.phase }));
    this.with('gold', 1, () => { const f = o.fin ?? 1.8; this.lathe([[0.16, h * 0.97], [0.05, h + 0.1], [0.05, h + f * 0.35], [0.2, h + f * 0.42], [0.2, h + f * 0.5], [0.05, h + f * 0.57], [0.015, h + f]], 8, { round: true }); }, 0);
    if (!o.round && n <= 8) this.detail('fine', () => this.with('iron', 0.8, () => { for (let i = 0; i < n; i++) { const a = (o.phase ?? 0) + (i / n) * Math.PI * 2; for (let s = 0; s < P.length - 2; s++) this.beam([Math.sin(a) * P[s][0], P[s][1], Math.cos(a) * P[s][0]], [Math.sin(a) * P[s + 1][0], P[s + 1][1], Math.cos(a) * P[s + 1][0]], 0.07, 0.07, 0); } }));
    (o.luc ?? []).forEach((t, k) => { const c = o.lucN ?? 4; for (let i = 0; i < c; i++) { const a = (o.phase ?? 0) + ((i + (k % 2 ? 0.5 : 0)) / c) * Math.PI * 2 + (n <= 8 ? Math.PI / n : 0), q = at(t) * (n <= 8 ? Math.cos(Math.PI / n) : 1), s = Math.min(1, 0.45 + r * 0.09) * (1 - t * 0.45); this.at(Math.sin(a) * q, h * t, Math.cos(a) * q, a, () => this.lucarne(s, (r / h) * 1.2)); } });
  }
  /** Small gabled roof window; the roof slopes back with `run` metres per metre of height. */
  lucarne(s: number, run: number): void {
    const w = 0.75 * s, h = 1.5 * s, g = 1.2 * s, zf = 0.35 * s, b = -(h + g) * run - 0.3;
    this.with('ashlar', 1.05, () => { this.at(0, 0, zf, 0, () => this.wall([[-w, -0.3], [w, -0.3], [w, h], [0, h + g], [-w, h]], [{ x: 0, y: 0.15, w: w * 1.05, h: h * 1.08, kind: 'lancet', d: 0.2, lit: 0.85, hood: false }])); this.quad([w, -0.3, zf], [w, -0.3, b], [w, h, b], [w, h, zf]); this.quad([-w, -0.3, b], [-w, -0.3, zf], [-w, h, zf], [-w, h, b]); });
    this.with('slate_scale', 0.95, () => { const e = w + 0.14 * s, y = h - 0.17 * s, z = zf + 0.16 * s, t = h + g + 0.08; this.quad([e, y, z], [e, y, b], [0, t, b], [0, t, z]); this.quad([-e, y, b], [-e, y, z], [0, t, z], [0, t, b]); });
  }
  /** Gabled roof: ridge along x, centred, eaves line at y = 0; `hip` slopes the ends in. */
  roof(len: number, w: number, h: number, o: { mat?: AnyMat; tint?: V3 | number; over?: number; crest?: boolean; hip?: number; ends?: number } = {}): void {
    const ov = o.over ?? 0.5, hw = w / 2, sl = h / hw, e = hw + ov, y = -ov * sl * 0.55, L = len / 2 + (o.ends ?? 0), hip = o.hip ?? 0, th = 0.22, kz = hw * 0.8, ky = h * 0.2;
    this.with(o.mat ?? 'slate', o.tint ?? 1, () => {
      const n = Math.max(1, Math.round(len / 9));
      for (const s of [0, Math.PI]) this.at(0, 0, 0, s, () => {
        for (let i = 0; i < n; i++) { const a = -L + (2 * L * i) / n, b = -L + (2 * L * (i + 1)) / n, lim = (x: number, d: number) => Math.min(L - d, Math.max(-L + d, x)); this.quad([a, y, e], [b, y, e], [lim(b, hip * 0.2), ky, kz], [lim(a, hip * 0.2), ky, kz]); this.quad([lim(a, hip * 0.2), ky, kz], [lim(b, hip * 0.2), ky, kz], [lim(b, hip), h, 0], [lim(a, hip), h, 0]); }
        if (hip) { this.quad([L, y, e], [L, y, -e], [L - hip * 0.2, ky, -kz], [L - hip * 0.2, ky, kz]); this.quad([L - hip * 0.2, ky, kz], [L - hip * 0.2, ky, -kz], [L - hip, h, 0], [L - hip, h, 0]); }
      });
    });
    this.with('timber', 0.5, () => { for (const s of [0, Math.PI]) this.at(0, 0, 0, s, () => { this.quad([-L, y - th, e], [L, y - th, e], [L, y, e], [-L, y, e]); this.quad([-L, y - th + ov * sl * 0.5, hw], [L, y - th + ov * sl * 0.5, hw], [L, y - th, e], [-L, y - th, e]); }); });
    this.with('ashlar', [0.7, 0.72, 0.76], () => this.box(0, h + 0.02, 0, L - hip, 0.16, 0.17, 0.06, true));
    if (o.crest) this.detail('fine', () => this.with('iron', 0.9, () => { const m = Math.round((2 * (L - hip)) / 0.8); for (let i = 0; i <= m; i++) { const q = i % 4 ? 0.42 : 0.8; this.at(-L + hip + (i / m) * 2 * (L - hip), h + 0.12, 0, 0, () => this.lathe([[0.05, 0], [0.03, q * 0.6], [0.09, q * 0.7], [0.01, q]], 4)); } }));
  }
  chimney(h: number, w = 0.75, d = 0.55, smoke = false): void { if (smoke) { const p = this.world(0, h + 0.9, 0); PUFFS.push({ x: p.x, y: p.y, z: p.z, kind: 'smoke' }); } this.box(0, h / 2, 0, w, h / 2, d, 0.05); this.with('ashlar', 1.05, () => { this.box(0, h - 0.35, 0, w + 0.1, 0.1, d + 0.1, 0.04, true); this.box(0, h + 0.05, 0, w + 0.14, 0.1, d + 0.14, 0.05, true); }); this.with('fieldstone', [0.75, 0.55, 0.45], () => { for (const s of [-1, 1]) this.at(s * w * 0.48, h + 0.12, 0, 0, () => this.lathe([[0.2, 0], [0.17, 0.75], [0.12, 0.76], [0.12, 0.5]], 8, { round: true })); }); }

  /** Registers a lamp at a point of the current frame. */
  lamp(x: number, y: number, z: number, r: number, p: number, o: Partial<Lamp> = {}): void { const w = this.world(x, y, z); LAMPS.push({ x: w.x, y: w.y, z: w.z, r, p, c: FIRE, ...o }); }
  /** Iron torch on a wall plane, facing +z, flame about 0.6 m above the foot of the bracket. */
  torch(y: number, x = 0, p = 14, r = 13): void { this.detail('fine', () => this.with('iron', 0.8, () => { this.box(x, y, 0.04, 0.09, 0.2, 0.04, 0.02, true); this.beam([x, y - 0.1, 0.05], [x, y + 0.12, 0.34], 0.025, 0.025, 0); this.at(x, y + 0.05, 0.36, 0, () => this.lathe([[0.03, 0], [0.05, 0.2], [0.14, 0.34], [0.15, 0.46]], 7)); })); this.lamp(x, y + 0.5, 0.36, r, p, { flame: 0.62, halo: 1.5 }); }

  // ------------------------------------------------------------------ colliders, in the current frame (turned by yaw only)
  solid(x: number, y: number, z: number, hx: number, hy: number, hz: number, yaw = 0, pitch = 0): void {
    const p = this.world(x, y, z), a = (this.yaw + yaw) / 2, b = pitch / 2, sy = Math.sin(a), cy = Math.cos(a), sx = Math.sin(b), cx = Math.cos(b);
    this.colliders.push({ kind: 'box', x: p.x, y: p.y, z: p.z, hx, hy, hz, qx: cy * sx, qy: sy * cx, qz: -sy * sx, qw: cy * cx });
  }
  solidCyl(x: number, y0: number, y1: number, z: number, r: number): void { const p = this.world(x, (y0 + y1) / 2, z); this.colliders.push({ kind: 'cylinder', x: p.x, y: p.y, z: p.z, radius: r, halfHeight: (y1 - y0) / 2 }); }
}
