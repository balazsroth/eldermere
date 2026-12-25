/**
 * Ground cover: clumps of crossed cards, placed in the vertex shader from the height, density and biome maps.
 * Patches of clumps are culled on the CPU, three rings give three draw calls. Characters push the blades aside.
 */
import {
  BufferAttribute, Color, DataTexture, DoubleSide, DynamicDrawUsage, Frustum, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, MeshStandardMaterial, Box3, Sphere, Vector2, Vector3, Vector4, type PerspectiveCamera, type Scene, type Texture,
} from 'three';
import type { QualityConfig } from '../../core/contracts';
import { glb } from '../core/models';
import { GRID, heightAt } from '../terrain/height';
import { WIND } from './field';

/** x, y, w, h in atlas pixels (2048), then real width and height in metres. */
const CARD: [number, number, number, number, number, number][] = [
  [12, 0, 1000, 420, 0.95, 0.40], [12, 424, 1000, 420, 0.95, 0.42], [12, 848, 1000, 660, 0.95, 0.64], [12, 1512, 1000, 500, 0.95, 0.50], [1036, 0, 1000, 660, 0.95, 0.66], [1036, 664, 1000, 660, 0.95, 0.62], [1136, 1328, 800, 600, 0.8, 0.62],
  [12, 0, 1000, 600, 0.9, 0.55], [12, 604, 1000, 500, 0.85, 0.46], [12, 1108, 1000, 420, 0.85, 0.38], [1086, 0, 900, 800, 0.85, 0.9], [1236, 804, 600, 1050, 1.3, 2.2],
];
const FIRST_FLORA = 7;
export const BENDERS = Array.from({ length: 8 }, () => new Vector4(0, -999, 0, 0));

const VERT = /* glsl */ `
uniform highp sampler2D tH; uniform sampler2D tGrass, tNrmG, tWA, tWB; uniform vec4 uCard[ ${CARD.length} ]; uniform vec2 uDim[ ${CARD.length} ]; uniform vec4 uBend[ 8 ]; uniform vec4 uWindV; uniform vec4 uRing; uniform vec2 uDens;
attribute vec2 iP; attribute vec4 aC;
varying vec2 vGuv; varying float vFlora, vTip, vGust; varying vec3 vGcol; flat varying vec3 vGn;
float gh( ivec2 p ) { return texelFetch( tH, clamp( p, ivec2( 0 ), ivec2( ${GRID - 1} ) ), 0 ).r; }
float groundH( vec2 w ) { vec2 u = w + 512.0; ivec2 i = ivec2( floor( u ) ); vec2 f = u - vec2( i ); float a = gh( i ), d = gh( i + 1 ); return f.x > f.y ? a + ( gh( i + ivec2( 1, 0 ) ) - a ) * f.x + ( d - gh( i + ivec2( 1, 0 ) ) ) * f.y : a + ( gh( i + ivec2( 0, 1 ) ) - a ) * f.y + ( d - gh( i + ivec2( 0, 1 ) ) ) * f.x; }
vec4 h42( vec2 p ) { vec4 q = fract( p.xyxy * vec4( 0.1031, 0.1030, 0.0973, 0.1099 ) ); q += dot( q, q.wzxy + 33.33 ); return fract( ( q.xxyz + q.yzzw ) * q.zywx ); }
`;
const VMAIN = /* glsl */ `
	// aC: clump centre in the patch, card angle, random. position: x across -1..1, y up 0..1, z = card index
	vec2 cc = iP + aC.xy; vec4 R = h42( floor( cc * 8.0 ) + 0.5 ), Q = h42( floor( cc * 8.0 ) + 71.5 ); vec2 huv = ( cc + 512.5 ) / 1025.0;
	float den = texture2D( tGrass, huv + ( Q.xy - 0.5 ) * 1.7 / 1025.0 ).r * step( 0.01, texture2D( tGrass, huv ).r ), dist = distance( cc, cameraPosition.xz );
	vec4 wa = texture2D( tWA, huv ), wb = texture2D( tWB, huv ); vec3 gn = vec3( texture2D( tNrmG, huv ).xy * 2.0 - 1.0, 0.0 ).xzy; gn.y = sqrt( max( 0.05, 1.0 - dot( gn.xz, gn.xz ) ) );
	float mA = texture2D( uWfxNoise, cc * 0.0047 ).r, mB = texture2D( uWfxNoise, cc * 0.021 + 0.3 ).g, mC = texture2D( uWfxNoise, cc * 0.00131 + 0.7 ).r, mD = texture2D( uWfxNoise, cc * 0.052 + 0.1 ).r, mE = texture2D( uWfxNoise, cc * 0.012 + 0.55 ).g;
	float gy = groundH( cc );
	// species by ground and by drifting noise
	float meadow = clamp( wa.r * 1.4 + 0.35 * smoothstep( 0.45, 0.7, mC ), 0.0, 1.0 ), forest = wa.g; float tall = smoothstep( 0.42, 0.62, mE + 0.25 * ( meadow - 0.5 ) );
	int k; float s = 1.0;
	if ( R.x < 0.60 - 0.34 * tall ) { k = R.y < 0.5 ? 0 : 1; s = 0.78 + 0.35 * tall; }
	else if ( R.x < 0.92 ) { k = meadow > R.y ? ( R.z < 0.5 ? 3 : 5 ) : ( R.z < 0.5 ? 2 : 4 ); s = 0.62 + 0.5 * tall; }
	else k = 6;
	float fl = texture2D( uWfxNoise, cc * 0.017 + 0.8 ).r, fk = texture2D( uWfxNoise, cc * 0.009 + 0.15 ).g;
	if ( forest < 0.4 && Q.x < 0.55 * smoothstep( 0.55, 0.70, fl ) * ( 0.35 + meadow ) ) { k = fk < 0.46 ? 9 : fk < 0.56 ? 7 : 8; s = 0.9; }
	if ( forest > 0.25 && Q.x > 0.86 ) { k = 10; s = 0.55; }
	if ( gy < 0.95 && gy > 0.12 && Q.y < smoothstep( 0.45, 0.62, mD ) * 0.9 ) { k = 11; s = 0.75 + 0.3 * Q.z; den = 1.0; }
	den *= mix( 1.0, 0.55 + 0.6 * smoothstep( 0.35, 0.6, mD ), 0.6 );
	float show = step( Q.w, den * uDens.x ) * step( 0.03, den ); s *= ( 0.72 + 0.5 * R.w ) * ( 0.55 + 0.45 * smoothstep( 0.0, 0.7, den ) );
	float fadeIn = uRing.x > 0.0 ? smoothstep( uRing.x - uRing.y, uRing.x, dist + ( Q.z - 0.5 ) * uRing.y ) : 1.0, fadeOut = 1.0 - smoothstep( uRing.z - uRing.w, uRing.z, dist + ( Q.z - 0.5 ) * uRing.w * 0.6 );
	s *= show * ( uRing.x > 0.0 ? step( 0.5, fadeIn ) : 1.0 ) * ( uDens.y > 0.5 ? fadeOut : step( 0.02, fadeOut ) );
	vec2 dim = uDim[ k ] * s; if ( uDens.y > 0.5 ) dim.x *= 1.35;
	float an = aC.z + R.z * 6.283; vec2 ax = vec2( cos( an ), sin( an ) ), az = vec2( - ax.y, ax.x ); float up = position.y, up2 = up * up;
	vec2 off = ax * position.x * 0.5 * dim.x + az * ( aC.w - 0.5 ) * 0.34 * dim.x + az * ( Q.z - 0.5 ) * 0.5 * up2 * dim.y;
	// wind: a wave of gusts rolls over the field
	float wave = texture2D( uWfxNoise, cc * 0.011 - uWindV.xy * uWindV.w * 0.045 ).r, gust = smoothstep( 0.35, 0.75, wave ) * uWindV.z;
	vec2 bend = uWindV.xy * ( 0.10 * uWindV.z + 0.42 * gust ) + vec2( sin( uWindV.w * 2.7 + R.x * 40.0 ), cos( uWindV.w * 2.3 + R.y * 40.0 ) ) * ( 0.02 + 0.05 * gust );
	float press = 1.0;
	for ( int i = 0; i < 8; i ++ ) { vec2 d = cc + off - uBend[ i ].xy; float l = length( d ), p = uBend[ i ].w * ( 1.0 - smoothstep( uBend[ i ].z * 0.35, uBend[ i ].z, l ) ); bend += d / max( l, 0.05 ) * p * 0.75; press *= 1.0 - 0.55 * p; }
	bend *= up2 * dim.y * 1.25; off += bend;
	vec3 transformed = vec3( cc.x + off.x, gy - 0.03 + up * dim.y * press - dot( bend, bend ) * 0.6 / max( dim.y, 0.05 ), cc.y + off.y );
	transformed.y -= dot( off - bend, gn.xz ) / max( gn.y, 0.4 );
	vec4 cr = uCard[ k ]; vGuv = vec2( cr.x + cr.z * ( ( R.w < 0.5 ? position.x : - position.x ) * 0.5 + 0.5 ), cr.y + cr.w * ( 1.0 - up ) ); vFlora = k >= ${FIRST_FLORA} ? 1.0 : 0.0;
	vTip = up; vGust = gust;
	vec3 g = mix( vec3( 0.86, 1.0, 0.80 ), vec3( 1.22, 1.06, 0.72 ), smoothstep( 0.38, 0.68, mA * 0.7 + mC * 0.3 ) ) * ( 0.84 + 0.34 * mB );
	vGcol = mix( g, vec3( 1.0 ), vFlora * 0.7 ) * ( 0.86 + 0.28 * R.y ) * mix( vec3( 1.0 ), vec3( 0.72, 0.80, 0.62 ), forest * 0.7 );
	vGn = normalize( gn + vec3( ax.y, 0.0, - ax.x ) * ( R.z - 0.5 ) * 0.5 + vec3( bend.x, 0.0, bend.y ) * 0.6 );
	vec3 objectNormal = vGn;
`;

interface Ring { mesh: Mesh; geo: InstancedBufferGeometry; attr: InstancedBufferAttribute; r0: number; r1: number; patch: number }
export class Grass {
  private rings: Ring[] = []; private fr = new Frustum(); private pm = new Matrix4(); private box = new Box3();
  constructor(private scene: Scene, private q: QualityConfig, private maps: { height: Texture; grass: DataTexture; normal: DataTexture; w0: DataTexture; w1: DataTexture }) {}
  async load(): Promise<void> {
    if (this.q.grassDensity <= 0 || this.q.grassDistance <= 0) return;
    const sc = await glb('env/plants/cover.glb'); if (!sc) return;
    let grass: Texture | null = null, flora: Texture | null = null;
    sc.traverse((o) => { const m = (o as Mesh).material as MeshStandardMaterial | undefined; if (m?.name === 'grass_foliage') grass = m.map; if (m?.name === 'flora_foliage') flora = m.map; });
    if (!grass || !flora) return; for (const t of [grass, flora] as Texture[]) t.anisotropy = 4;
    const D = this.q.grassDistance, d = this.q.grassDensity, lo = this.q.level === 'low', near = Math.min(16, D * 0.3), mid = Math.min(46, D * 0.62);
    // per square metre: near, mid, far
    this.ring(grass, flora, 0, near, 4, Math.round(11 * d * 16), 3, 3, 4, false, d);
    this.ring(grass, flora, near, mid, 8, Math.round(4.6 * d * 64), 2, 1, 5, false, d);
    if (!lo && D > 50) this.ring(grass, flora, mid, D, 16, Math.round(1.5 * d * 256), 2, 1, 22, true, d);
  }
  private ring(grass: Texture, flora: Texture, r0: number, r1: number, patch: number, clumps: number, cards: number, segs: number, soft: number, last: boolean, dens: number): void {
    const pos: number[] = [], c: number[] = [], idx: number[] = []; const g = new InstancedBufferGeometry(); const side = Math.ceil(Math.sqrt(clumps)), cell = patch / side; let v = 0;
    const rnd = (a: number, b: number) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
    for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
      const x = (i + 0.08 + 0.84 * rnd(i + 0.5, j + 1.5)) * cell, z = (j + 0.08 + 0.84 * rnd(i + 7.5, j + 3.5)) * cell;
      for (let k = 0; k < cards; k++) { const a = (k * Math.PI) / cards + (rnd(i, j * 3 + k) - 0.5) * 0.5, w = rnd(i * 3 + k, j + 9); for (let s = 0; s <= segs; s++) for (const t of [-1, 1]) { pos.push(t, s / segs, k); c.push(x, z, a, w); } for (let s = 0; s < segs; s++) { const o = v + s * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); } v += (segs + 1) * 2; }
    }
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('aC', new BufferAttribute(new Float32Array(c), 4)); g.setIndex(idx);
    const max = Math.ceil(((r1 * 2) / patch + 3) ** 2), attr = new InstancedBufferAttribute(new Float32Array(max * 2), 2); attr.setUsage(DynamicDrawUsage); g.setAttribute('iP', attr); g.instanceCount = 0; g.boundingSphere = new Sphere(new Vector3(), 1e5);
    const mat = new MeshStandardMaterial({ roughness: 0.82, side: DoubleSide, color: new Color(1, 1, 1) }), ring = new Vector4(r0, soft * 0.6, r1, last ? soft : soft * 0.6);
    const M = this.maps, S = 2048;
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, WIND, { tH: { value: M.height }, tGrass: { value: M.grass }, tNrmG: { value: M.normal }, tWA: { value: M.w0 }, tWB: { value: M.w1 }, tG: { value: grass }, tF: { value: flora }, uCard: { value: CARD.map((q) => new Vector4(q[0] / S, (q[1] + 1) / S, q[2] / S, (q[3] - 3) / S)) }, uDim: { value: CARD.map((q) => new Vector2(q[4], q[5])) }, uBend: { value: BENDERS }, uRing: { value: ring }, uDens: { value: new Vector2(Math.min(1, 0.55 + 0.45 * dens) * 1.12, last ? 1 : 0) } });
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform sampler2D uWfxNoise;\n${VERT}`).replace('#include <beginnormal_vertex>', VMAIN).replace('#include <begin_vertex>', '');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tG, tF; varying vec2 vGuv; varying float vFlora, vTip, vGust; varying vec3 vGcol; flat varying vec3 vGn;')
        .replace('#include <map_fragment>', `
	vec4 leaf = vFlora > 0.5 ? texture2D( tF, vGuv ) : texture2D( tG, vGuv );
	{ vec2 a = dFdx( vGuv ) * 2048.0, b = dFdy( vGuv ) * 2048.0; float lod = 0.5 * log2( max( max( dot( a, a ), dot( b, b ) ), 1.0 ) ); leaf.a *= 1.0 + 0.30 * min( lod, 5.0 ); }
	if ( leaf.a < 0.42 ) discard;
	diffuseColor.rgb = leaf.rgb * vGcol * ( 0.42 + 0.62 * pow( vTip, 0.8 ) ) * ( 1.0 + 0.22 * vGust * vTip );`)
        .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize( ( viewMatrix * vec4( vGn, 0.0 ) ).xyz ); vec3 nonPerturbedNormal = normal;')
        .replace('#include <normal_fragment_maps>', '')
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n material.specularColor *= 0.35; material.specularColorBlended *= 0.35; material.specularF90 *= 0.2;')
        .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
	#if NUM_SUN_LIGHTS > 0
	{ float back = saturate( dot( - geometryViewDir, directLight.direction ) ); reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * vec3( 1.2, 1.25, 0.5 ) * RECIPROCAL_PI * vTip * ( 0.16 + 0.75 * pow( back, 4.0 ) ); }
	#endif`)
        .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= 0.5 + 0.5 * vTip;');
    };
    const mesh = new Mesh(g, mat); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.name = `grass${this.rings.length}`; mesh.renderOrder = 45; this.scene.add(mesh);
    this.rings.push({ mesh, geo: g, attr, r0, r1, patch });
  }
  update(cam: PerspectiveCamera, visible: boolean): void {
    this.fr.setFromProjectionMatrix(this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); const cx = cam.position.x, cz = cam.position.z;
    for (const R of this.rings) {
      let n = 0; const A = R.attr.array as Float32Array, P = R.patch;
      if (visible) for (let j = Math.floor((cz - R.r1) / P); j * P <= cz + R.r1; j++) for (let i = Math.floor((cx - R.r1) / P); i * P <= cx + R.r1; i++) {
        const x = i * P, z = j * P, mx = x + P / 2, mz = z + P / 2, d = Math.hypot(mx - cx, mz - cz), h = P * 0.71; if (d - h > R.r1 || d + h < R.r0 - 3 || Math.abs(mx) > 505 || Math.abs(mz) > 505) continue;
        const y = heightAt(mx, mz), v = 1.4 + P * 0.75; if (y < -v) continue; this.box.min.set(x - 0.6, y - v, z - 0.6); this.box.max.set(x + P + 0.6, y + v + 1, z + P + 0.6); if (!this.fr.intersectsBox(this.box)) continue;
        if (n * 2 + 1 < A.length) { A[n * 2] = x; A[n * 2 + 1] = z; n++; }
      }
      R.geo.instanceCount = n; R.mesh.visible = n > 0; R.attr.clearUpdateRanges(); if (n) { R.attr.addUpdateRange(0, n * 2); R.attr.needsUpdate = true; }
    }
  }
}
