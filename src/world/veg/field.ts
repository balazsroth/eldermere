/** Instanced field of models with level of detail, dithered cross-fade, wind, one shadow list per cascade, and impostors. */
import {
  BufferAttribute, DynamicDrawUsage, Frustum, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, MeshDepthMaterial, Quaternion, RGBADepthPacking, Sphere, Vector3, Vector4, type BufferGeometry, type Material, type MeshStandardMaterial, type PerspectiveCamera, type Scene,
} from 'three';
import type { WorldSun } from '../atmo/sun';
import { SHADOW_LAYER } from '../atmo/sun';
import { WFX } from '../atmo/hooks';
import { gpuOnly } from '../core/gpu';
import type { Part } from '../core/models';

export const WIND = { uWindV: { value: new Vector4(0.8, 0.6, 0.4, 0) } };

export const INST_PARS = /* glsl */ `
attribute vec4 iA; attribute vec4 iQ; attribute vec2 iT; varying vec2 vInst;
uniform vec4 uWindV;
vec3 qrot( vec4 q, vec3 v ) { return v + 2.0 * cross( q.xyz, cross( q.xyz, v ) + q.w * v ); }
`;
const WIND_BODY = /* glsl */ `
	#ifdef FOLIAGE_WIND
	{ // whole tree sways, branches follow, leaves flutter
		float ph = dot( iA.xz, vec2( 0.071, 0.053 ) ) + iT.x * 6.28, s = uWindV.z;
		float gust = 0.55 + 0.45 * sin( uWindV.w * 0.55 + dot( iA.xz, uWindV.xy ) * -0.035 );
		float sway = ( sin( uWindV.w * 1.1 + ph ) * 0.6 + 0.7 ) * gust * s;
		transformed.xz += uWindV.xy * sway * WINDX.x * 0.55;
		transformed += vec3( sin( uWindV.w * 3.1 + position.x * 1.7 + ph ), sin( uWindV.w * 3.7 + position.z * 1.9 + ph ) * 0.7, cos( uWindV.w * 2.8 + position.y * 1.3 + ph ) ) * WINDX.y * 0.10 * ( 0.25 + s * gust );
	}
	#endif
`;
export function patchInstanced(m: Material, opts: { foliage?: boolean; wind?: boolean; windAttr?: string; depth?: boolean; rock?: boolean; after?: (s: any) => void }): void {
  const wind = opts.windAttr ?? 'uv1';
  m.onBeforeCompile = (s: any) => {
    Object.assign(s.uniforms, WIND);
    if (opts.wind) s.vertexShader = `#define FOLIAGE_WIND\n#define WINDX ${wind}\n` + s.vertexShader;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${INST_PARS}${opts.wind && wind === 'uv1' ? '\n#ifndef USE_UV1\nattribute vec2 uv1;\n#endif\n' : ''}`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n objectNormal = qrot( iQ, objectNormal );')
      .replace('#include <begin_vertex>', `vec3 transformed = qrot( iQ, position * iA.w );\n vInst = iT;\n${WIND_BODY}\n transformed += iA.xyz;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vInst;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
	{ float dn = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ); if ( vInst.y >= 0.0 ? dn > vInst.y : dn < 1.0 + vInst.y ) discard; }`);
    if (opts.foliage) {
      s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `
	#ifdef USE_MAP
		vec4 leaf = texture2D( map, vMapUv );
		{ vec2 ts = vec2( textureSize( map, 0 ) ); vec2 a = dFdx( vMapUv ) * ts, b = dFdy( vMapUv ) * ts; float lod = 0.5 * log2( max( max( dot( a, a ), dot( b, b ) ), 1.0 ) ); leaf.a *= 1.0 + 0.17 * min( lod, 4.0 ); }
		diffuseColor *= leaf;
	#endif`);
      if (!opts.depth) s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
	{ float t = vInst.x; diffuseColor.rgb *= mix( vec3( 0.72, 0.92, 0.78 ), vec3( 1.30, 1.10, 0.66 ), t * t ) * ( 0.74 + 0.50 * fract( t * 7.13 ) ); }`)
        .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
	#if NUM_SUN_LIGHTS > 0
	{ float back = saturate( dot( - geometryViewDir, directLight.direction ) ), nl = dot( geometryNormal, directLight.direction );
		reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * vec3( 1.25, 1.25, 0.55 ) * RECIPROCAL_PI * ( 0.30 * saturate( - nl * 0.8 + 0.25 ) + 0.95 * pow( back, 5.0 ) * vColor.g ); }
	#endif`)
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n material.specularColor *= 0.4; material.specularColorBlended *= 0.4; material.specularF90 *= 0.3;');
    }
    if (opts.rock && !opts.depth) s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= 0.78 + 0.34 * vInst.x;');
    opts.after?.(s);
  };
}

export interface Kind { name: string; lods: Part[][]; /** switch distances; the last one ends the kind or hands over to the impostor */ dist: number[]; radius: number; height: number; castTo: number; impostor?: number; shadowLod?: number }
interface List { meshes: Mesh[]; attr: InstancedBufferAttribute[]; geos: InstancedBufferGeometry[]; n: number; cap: number; max: number }

export class Field {
  readonly kinds: Kind[]; readonly count: number;
  readonly pos: Float32Array; readonly quat: Float32Array; readonly kind: Uint8Array; readonly tint: Float32Array;
  private lists: List[][] = []; private shadowLists: List[][] = [];
  private cells = new Map<number, number[]>(); private cellBox: { s: Sphere; ids: Int32Array }[] = [];
  /** Takes over tree shadows from the second cascade on: a flat picture facing the light instead of thousands of leaves. */
  onShadow: ((c: number, i: number) => void) | null = null;
  onImpostor: ((i: number, fade: number) => void) | null = null; beginImpostor: (() => void) | null = null; endImpostor: (() => void) | null = null;
  range = 1;
  private cur: Uint8Array; private prev: Uint8Array; private mixT: Float32Array; private seen: Uint32Array; private frame = 9;

  constructor(private scene: Scene, kinds: Kind[], items: { k: number; x: number; y: number; z: number; s: number; q: Quaternion; t: number }[], private cascades: number, private depthOf: (m: Material) => Material | undefined, private onLayer?: number) {
    this.kinds = kinds; const n = (this.count = items.length);
    this.pos = new Float32Array(n * 4); this.quat = new Float32Array(n * 4); this.kind = new Uint8Array(n); this.tint = new Float32Array(n);
    this.cur = new Uint8Array(n); this.prev = new Uint8Array(n); this.mixT = new Float32Array(n).fill(1); this.seen = new Uint32Array(n);
    const per = kinds.map(() => 0);
    items.forEach((o, i) => {
      this.pos.set([o.x, o.y, o.z, o.s], i * 4); this.quat.set([o.q.x, o.q.y, o.q.z, o.q.w], i * 4); this.kind[i] = o.k; this.tint[i] = o.t; per[o.k]++;
      const c = Math.floor((o.x + 1024) / 32) * 128 + Math.floor((o.z + 1024) / 32); let a = this.cells.get(c); if (!a) this.cells.set(c, (a = [])); a.push(i);
    });
    for (const ids of this.cells.values()) {
      const lo = new Vector3(1e9, 1e9, 1e9), hi = new Vector3(-1e9, -1e9, -1e9);
      for (const i of ids) { const k = kinds[this.kind[i]], s = this.pos[i * 4 + 3], x = this.pos[i * 4], y = this.pos[i * 4 + 1], z = this.pos[i * 4 + 2]; lo.min(new Vector3(x - k.radius * s, y - 1, z - k.radius * s)); hi.max(new Vector3(x + k.radius * s, y + k.height * s, z + k.radius * s)); }
      const c = lo.clone().add(hi).multiplyScalar(0.5); this.cellBox.push({ s: new Sphere(c, c.distanceTo(hi)), ids: Int32Array.from(ids) });
    }
    kinds.forEach((k, ki) => {
      this.lists.push(k.lods.map((parts) => this.makeList(parts, per[ki], false, 0)));
      const sl = k.lods[Math.min(k.lods.length - 1, k.shadowLod ?? 1)], far = k.lods[k.lods.length - 1];
      this.shadowLists.push(k.castTo > 0 ? Array.from({ length: cascades }, (_, c) => this.makeList(c < 1 ? sl : far, per[ki], true, c)) : []);
    });
  }
  private makeList(parts: Part[], cap: number, shadow: boolean, c: number): List {
    const max = Math.max(1, Math.min(cap, 6000)); cap = Math.min(max, 64); // grows on demand: most lists stay short
    const a = new InstancedBufferAttribute(new Float32Array(cap * 4), 4), q = new InstancedBufferAttribute(new Float32Array(cap * 4), 4), t = new InstancedBufferAttribute(new Float32Array(cap * 2), 2);
    for (const x of [a, q, t]) x.setUsage(DynamicDrawUsage);
    const geos: InstancedBufferGeometry[] = [], meshes: Mesh[] = [];
    for (const p of parts) {
      const g = new InstancedBufferGeometry(); for (const n in p.geo.attributes) g.setAttribute(n, p.geo.attributes[n]); g.setIndex(p.geo.index);
      g.setAttribute('iA', a); g.setAttribute('iQ', q); g.setAttribute('iT', t); g.instanceCount = 0; g.boundingSphere = new Sphere(new Vector3(), 1e5);
      gpuOnly(g); const m = new Mesh(g, p.mat); m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false; m.renderOrder = shadow ? 0 : 10;
      if (shadow) { m.layers.set(SHADOW_LAYER + c); m.castShadow = true; } else m.receiveShadow = true;
      const d = this.depthOf(p.mat); if (d) m.customDepthMaterial = d as MeshDepthMaterial;
      if (!shadow && this.onLayer !== undefined) m.layers.enable(this.onLayer);
      this.scene.add(m); geos.push(g); meshes.push(m);
    }
    return { meshes, geos, attr: [a, q, t], n: 0, cap, max };
  }
  private grow(L: List): void {
    L.cap = Math.min(L.max, L.cap * 2); L.attr = L.attr.map((o, k) => { const d = new Float32Array(L.cap * o.itemSize); d.set(o.array as Float32Array); const a = new InstancedBufferAttribute(d, o.itemSize); a.setUsage(DynamicDrawUsage); for (const g of L.geos) { g.setAttribute(['iA', 'iQ', 'iT'][k], a); (g as { _maxInstanceCount?: number })._maxInstanceCount = undefined; /* three keeps the first capacity otherwise */ } return a; });
  }
  private put(L: List, i: number, fade: number): void {
    if (L.n >= L.cap) { if (L.cap >= L.max) return; this.grow(L); } const n = L.n++, a = L.attr[0].array as Float32Array, q = L.attr[1].array as Float32Array, t = L.attr[2].array as Float32Array, k = i * 4, j = n * 4;
    a[j] = this.pos[k]; a[j + 1] = this.pos[k + 1]; a[j + 2] = this.pos[k + 2]; a[j + 3] = this.pos[k + 3];
    q[j] = this.quat[k]; q[j + 1] = this.quat[k + 1]; q[j + 2] = this.quat[k + 2]; q[j + 3] = this.quat[k + 3]; t[n * 2] = this.tint[i]; t[n * 2 + 1] = fade;
  }
  private show(i: number, l: number, n: number, k: Kind, fade: number): void { if (l < n) this.put(this.lists[this.kind[i]][l], i, fade); else if (k.impostor !== undefined) this.onImpostor?.(i, fade); }
  private flush(L: List): void { for (let i = 0; i < 3; i++) { const a = L.attr[i]; a.clearUpdateRanges(); if (L.n) { a.addUpdateRange(0, L.n * a.itemSize); a.needsUpdate = true; } } for (let i = 0; i < L.meshes.length; i++) { L.geos[i].instanceCount = L.n; L.meshes[i].visible = L.n > 0; } }

  private fr = new Frustum(); private pm = new Matrix4(); private sp = new Sphere();
  update(cam: PerspectiveCamera, sun: WorldSun | null, visible: boolean, dt = 0.016): void {
    const fr = ++this.frame, step = Math.min(dt, 0.1) / 0.45;
    for (const a of this.lists) for (const L of a) L.n = 0;
    for (const a of this.shadowLists) for (const L of a) L.n = 0;
    this.beginImpostor?.();
    if (visible) {
      this.fr.setFromProjectionMatrix(this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
      const cx = cam.position.x, cy = cam.position.y, cz = cam.position.z, zoom = this.range * Math.min(1.6, 0.52 / Math.tan((cam.fov * Math.PI) / 360));
      let far = 0; for (const k of this.kinds) far = Math.max(far, k.impostor !== undefined ? 1e5 : k.dist[k.dist.length - 1] * 1.5);
      for (const c of this.cellBox) {
        const dc = Math.hypot(c.s.center.x - cx, c.s.center.y - cy, c.s.center.z - cz) - c.s.radius; if (dc > far * zoom) continue;
        if (!this.fr.intersectsSphere(c.s)) continue;
        const near = dc < 60;
        for (let q = 0; q < c.ids.length; q++) {
          const i = c.ids[q], k = this.kinds[this.kind[i]], p = i * 4, s = this.pos[p + 3], dx = this.pos[p] - cx, dy = this.pos[p + 1] + k.height * s * 0.5 - cy, dz = this.pos[p + 2] - cz, d = Math.sqrt(dx * dx + dy * dy + dz * dz) / (s * zoom);
          if (near) { this.sp.center.set(this.pos[p], this.pos[p + 1] + k.height * s * 0.5, this.pos[p + 2]); this.sp.radius = s * Math.max(k.radius, k.height * 0.5) * 1.25; if (!this.fr.intersectsSphere(this.sp)) continue; }
          const D = k.dist, n = D.length; let l = 0; while (l < n && d > D[l]) l++;
          // levels change over time, never by distance alone, so nothing is dithered at a standstill
          if (this.seen[i] < fr - 2) { this.cur[i] = l; this.mixT[i] = 1; }
          else if (l !== this.cur[i] && this.mixT[i] >= 1) { const c = this.cur[i], edge = D[Math.min(l, c)] ?? D[n - 1]; if (Math.abs(l - c) > 1 || (l > c ? d > edge * 1.03 : d < edge * 0.97)) { this.prev[i] = c; this.cur[i] = l; this.mixT[i] = 0; } }
          this.seen[i] = fr; let t = this.mixT[i]; if (t < 1) this.mixT[i] = t = Math.min(1, t + step);
          this.show(i, this.cur[i], n, k, t); if (t < 1) this.show(i, this.prev[i], n, k, t - 1);
        }
      }
      if (sun && sun.castShadow && sun.intensity > 0.001) this.shadows(sun);
    }
    for (const a of this.lists) for (const L of a) this.flush(L);
    for (const a of this.shadowLists) for (const L of a) this.flush(L);
    this.endImpostor?.();
  }
  private shadows(sun: WorldSun): void {
    const S = sun.shadow, dir = S.lightDir;
    for (let c = 0; c < this.cascades && c < S.cascades; c++) {
      const sp = S.spheres[c], r = sp.r;
      for (const b of this.cellBox) {
        const ox = b.s.center.x - sp.c.x, oy = b.s.center.y - sp.c.y, oz = b.s.center.z - sp.c.z, t = ox * dir.x + oy * dir.y + oz * dir.z;
        const px = ox - dir.x * t, py = oy - dir.y * t, pz = oz - dir.z * t; if (Math.sqrt(px * px + py * py + pz * pz) > r + b.s.radius || t < -r - b.s.radius || t > r + 240) continue;
        for (let q = 0; q < b.ids.length; q++) {
          const i = b.ids[q], ki = this.kind[i], k = this.kinds[ki]; if (k.castTo <= c) continue;
          const p = i * 4, s = this.pos[p + 3], R = s * Math.max(k.radius, k.height * 0.5); const ax = this.pos[p] - sp.c.x, ay = this.pos[p + 1] + k.height * s * 0.5 - sp.c.y, az = this.pos[p + 2] - sp.c.z, u = ax * dir.x + ay * dir.y + az * dir.z;
          const vx = ax - dir.x * u, vy = ay - dir.y * u, vz = az - dir.z * u; if (vx * vx + vy * vy + vz * vz > (r + R) * (r + R) || u < -r - R) continue;
          if (c > 0 && k.impostor !== undefined && this.onShadow) this.onShadow(c, i); else this.put(this.shadowLists[ki][c], i, 1);
        }
      }
    }
  }
}

const depthCache = new Map<Material, MeshDepthMaterial>();
/** Depth material with the same instancing and wind as the lit one. */
export function instancedDepth(src: Material, wind: boolean, foliage: boolean): MeshDepthMaterial {
  let d = depthCache.get(src);
  if (!d) { const s = src as MeshStandardMaterial; d = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, map: foliage ? s.map : null, alphaTest: foliage ? s.alphaTest : 0, side: s.side }); patchInstanced(d, { foliage, wind, depth: true }); d.userData.noWorldFx = true; depthCache.set(src, d); }
  return d;
}
void BufferAttribute; void WFX; export type { BufferGeometry };
