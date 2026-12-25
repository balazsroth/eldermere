/** Octahedral impostors: every tree kind is photographed from 8 x 8 directions into one texture array, all far trees are one draw call. */
import {
  Color, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, NoBlending, OrthographicCamera, PlaneGeometry, RGBAFormat, Scene, ShaderMaterial, Sphere, UnsignedByteType, Vector3, WebGLArrayRenderTarget, WebGLRenderTarget, SRGBColorSpace, NoColorSpace,
  type Texture, type WebGLRenderer,
} from 'three';
import { WFX } from '../atmo/hooks';
import { SHADOW_LAYER } from '../atmo/sun';
import { LayerArray, canCompress } from '../core/bc';
import { FS_VERT, runPass } from '../core/gpu';
import type { Part } from '../core/models';
import type { Field } from './field';

const N = 8;
const BASIS = /* glsl */ `
void frameBasis( vec3 d, out vec3 r, out vec3 u ) { r = normalize( cross( abs( d.y ) > 0.999 ? vec3( 0.0, 0.0, -1.0 ) : vec3( 0.0, 1.0, 0.0 ), d ) ); u = cross( d, r ); }
vec3 octDecode( vec2 e ) { vec2 q = vec2( e.x + e.y, e.x - e.y ) * 0.5; return normalize( vec3( q.x, 1.0 - abs( q.x ) - abs( q.y ), q.y ) ); }
vec2 octEncode( vec3 d ) { d.xz /= abs( d.x ) + abs( d.y ) + abs( d.z ); return vec2( d.x + d.z, d.x - d.z ); }
`;

export class Impostors {
  readonly mesh: Mesh; readonly all: Mesh; private a: InstancedBufferAttribute; private b: InstancedBufferAttribute; private n = 0; private geo: InstancedBufferGeometry;
  private albedo!: Texture; private normal!: Texture; private size: number;
  private info: { r: number; h: number }[] = [];

  constructor(private r: WebGLRenderer, private kinds: { parts: Part[]; radius: number; height: number }[], cap: number, high: boolean, reflectLayer: number) {
    this.size = high ? 1024 : 512;
    this.bake();
    this.a = new InstancedBufferAttribute(new Float32Array(cap * 4), 4); this.b = new InstancedBufferAttribute(new Float32Array(cap * 4), 4); this.a.setUsage(DynamicDrawUsage); this.b.setUsage(DynamicDrawUsage);
    const mat = this.material(high);
    const mkGeo = (a: InstancedBufferAttribute, b: InstancedBufferAttribute) => { const g = new InstancedBufferGeometry(), p = new PlaneGeometry(2, 2); g.setAttribute('position', p.getAttribute('position')); g.setAttribute('normal', p.getAttribute('normal')); g.setAttribute('uv', p.getAttribute('uv')); g.setIndex(p.index); g.setAttribute('iA', a); g.setAttribute('iB', b); g.instanceCount = 0; g.boundingSphere = new Sphere(new Vector3(), 1e5); return g; };
    this.geo = mkGeo(this.a, this.b);
    this.mesh = new Mesh(this.geo, mat); this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; this.mesh.renderOrder = 40; this.mesh.name = 'impostors'; this.mesh.receiveShadow = true;
    // fixed list of everything, only for the lake mirror
    const a2 = new InstancedBufferAttribute(new Float32Array(cap * 4), 4), b2 = new InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    this.all = new Mesh(mkGeo(a2, b2), mat); this.all.frustumCulled = false; this.all.layers.set(reflectLayer); this.all.name = 'impostorsMirror';
  }
  private cast: { mesh: Mesh; geo: InstancedBufferGeometry; a: InstancedBufferAttribute; b: InstancedBufferAttribute; n: number }[] = [];
  /** One mesh per shadow cascade, each tree a single quad across the light. */
  casters(scene: Scene, cascades: number, cap: number): void {
    const depth = new ShaderMaterial({ side: DoubleSide, uniforms: { tIA: { value: this.albedo }, uWfxSunDir: WFX.uWfxSunDir }, vertexShader: `attribute vec4 iA, iB; uniform vec3 uWfxSunDir; varying vec2 vF; flat varying vec3 vC;\n${BASIS}
void main() { float cy = cos( iB.y ), sy = sin( iB.y ); vec3 S = uWfxSunDir, V = normalize( vec3( S.x * cy - S.z * sy, max( S.y, 0.03 ), S.x * sy + S.z * cy ) ); vec2 g = floor( clamp( ( octEncode( V ) * 0.5 + 0.5 ) * ${N - 1}.0, 0.0, ${N - 1}.0 ) + 0.5 ); vec3 D = octDecode( g / ${N - 1}.0 * 2.0 - 1.0 ), r, u; frameBasis( D, r, u ); vC = vec3( g, iB.x ); vF = position.xy * 0.5 + 0.5;
	vec3 lp = ( r * position.x + u * position.y - V * 0.35 ) * iA.w; gl_Position = projectionMatrix * viewMatrix * vec4( iA.xyz + vec3( lp.x * cy + lp.z * sy, lp.y, - lp.x * sy + lp.z * cy ), 1.0 ); }`,
      fragmentShader: `precision highp sampler2DArray; uniform sampler2DArray tIA; varying vec2 vF; flat varying vec3 vC; void main() { if ( texture( tIA, vec3( ( vC.xy + clamp( vF, 0.004, 0.996 ) ) / ${N}.0, vC.z ) ).a < 0.4 ) discard; gl_FragColor = vec4( 1.0 ); }` });
    for (let c = 1; c < cascades; c++) {
      const a = new InstancedBufferAttribute(new Float32Array(cap * 4), 4), b = new InstancedBufferAttribute(new Float32Array(cap * 4), 4), g = new InstancedBufferGeometry(), p = new PlaneGeometry(2, 2); a.setUsage(DynamicDrawUsage); b.setUsage(DynamicDrawUsage); g.setAttribute('position', p.getAttribute('position')); g.setIndex(p.index); g.setAttribute('iA', a); g.setAttribute('iB', b); g.instanceCount = 0; g.boundingSphere = new Sphere(new Vector3(), 1e5);
      const m = new Mesh(g, new MeshStandardMaterial({ side: DoubleSide, shadowSide: DoubleSide })); m.customDepthMaterial = depth as never; m.castShadow = true; m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false; m.layers.set(SHADOW_LAYER + c); m.name = 'treeShadows'; scene.add(m); this.cast[c] = { mesh: m, geo: g, a, b, n: 0 };
    }
  }
  shadow(f: Field, c: number, i: number): void { const L = this.cast[c]; if (L && L.n < L.a.count) this.write(f, i, 1, L.a.array as Float32Array, L.b.array as Float32Array, L.n++); }
  fillAll(f: Field, keep: (x: number, z: number) => boolean): void {
    const g = this.all.geometry as InstancedBufferGeometry, a = g.getAttribute('iA') as InstancedBufferAttribute, b = g.getAttribute('iB') as InstancedBufferAttribute; let n = 0;
    for (let i = 0; i < f.count && n < a.count; i++) if (keep(f.pos[i * 4], f.pos[i * 4 + 2])) this.write(f, i, 1, a.array as Float32Array, b.array as Float32Array, n++);
    g.instanceCount = n; a.needsUpdate = b.needsUpdate = true;
  }
  private write(f: Field, i: number, fade: number, A: Float32Array, B: Float32Array, n: number): void {
    const p = i * 4, k = f.kind[i], o = this.info[f.kinds[k].impostor!], s = f.pos[p + 3], yaw = 2 * Math.atan2(f.quat[p + 1], f.quat[p + 3]);
    A[n * 4] = f.pos[p]; A[n * 4 + 1] = f.pos[p + 1] + o.h * s; A[n * 4 + 2] = f.pos[p + 2]; A[n * 4 + 3] = o.r * s;
    B[n * 4] = f.kinds[k].impostor!; B[n * 4 + 1] = yaw; B[n * 4 + 2] = f.tint[i]; B[n * 4 + 3] = fade;
  }
  begin(): void { this.n = 0; for (const L of this.cast) if (L) L.n = 0; }
  put(f: Field, i: number, fade: number): void { if (this.n < this.a.count) this.write(f, i, fade, this.a.array as Float32Array, this.b.array as Float32Array, this.n++); }
  end(): void { for (const L of this.cast) if (L) { L.geo.instanceCount = L.n; L.mesh.visible = L.n > 0; if (L.n) for (const x of [L.a, L.b]) { x.clearUpdateRanges(); x.addUpdateRange(0, L.n * 4); x.needsUpdate = true; } } this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0; for (const x of [this.a, this.b]) { x.clearUpdateRanges(); x.addUpdateRange(0, this.n * 4); x.needsUpdate = true; } }

  private bake(): void {
    const S = this.size, r = this.r, bc = canCompress(r), n = this.kinds.length, o = (srgb: boolean) => ({ depthBuffer: false, format: RGBAFormat, type: UnsignedByteType, colorSpace: srgb ? SRGBColorSpace : NoColorSpace, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, anisotropy: 2 } as const);
    const mk = (srgb: boolean) => (bc ? new WebGLRenderTarget(S, S, o(srgb)) : new WebGLArrayRenderTarget(S, S, n, o(srgb))), A = mk(true), B = mk(false), cA = bc ? new LayerArray(r, 'colour', true, S, n, 2) : null, cB = bc ? new LayerArray(r, 'data', false, S, n, 2) : null; this.albedo = cA?.texture ?? A.texture; this.normal = cB?.texture ?? B.texture; const cam = new OrthographicCamera(-1, 1, 1, -1, 0.01, 100), scene = new Scene();
    const T = () => new WebGLRenderTarget(S, S, { depthBuffer: true, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false }); const ta = T(), tn = T(); ta.texture.colorSpace = SRGBColorSpace;
    const V = `attribute vec3 color; varying vec2 vU; varying vec3 vN, vC; varying float vD; uniform float uHasC; void main() { vU = uv; vN = normal; vC = uHasC > 0.5 ? color : vec3( 1.0 ); vec4 p = modelViewMatrix * vec4( position, 1.0 ); vD = - p.z; gl_Position = projectionMatrix * p; }`;
    const FA = `varying vec2 vU; varying vec3 vC; uniform sampler2D map; uniform float uCut; uniform vec3 uCol; void main() { vec4 c = texture2D( map, vU ); if ( uCut > 0.0 && c.a < 0.35 ) discard; gl_FragColor = vec4( c.rgb * vC * uCol, 1.0 ); }`;
    const FN = `varying vec2 vU; varying vec3 vN, vC; varying float vD; uniform sampler2D map; uniform float uCut, uR; void main() { vec4 c = texture2D( map, vU ); if ( uCut > 0.0 && c.a < 0.35 ) discard; vec3 n = normalize( vN ); if ( uCut <= 0.0 && ! gl_FrontFacing ) n = - n; gl_FragColor = vec4( n * 0.5 + 0.5, clamp( vC.g, 0.0, 1.0 ) ); }`;
    const pad = new ShaderMaterial({ vertexShader: FS_VERT, fragmentShader: `varying vec2 vUv; uniform sampler2D t, m; uniform float px; void main() { vec4 c = texture2D( t, vUv ); float a = texture2D( m, vUv ).a; if ( a < 0.5 ) { vec3 s = vec3( 0.0 ); float w = 0.0; vec2 cell = floor( vUv * ${N}.0 ); for ( int r = 1; r <= 5; r ++ ) for ( int k = 0; k < 8; k ++ ) { float f = float( k ) * 0.7854; vec2 q = vUv + vec2( cos( f ), sin( f ) ) * px * float( r * r ); if ( floor( q * ${N}.0 ) != cell ) continue; vec4 d = texture2D( t, q ); float b = texture2D( m, q ).a / float( r * r ); s += d.rgb * b; w += b; } c.rgb = w > 0.0 ? s / w : vec3( 0.18, 0.2, 0.1 ); } gl_FragColor = vec4( c.rgb, MODE == 0 ? a : c.a ); }`, uniforms: { t: { value: null }, m: { value: ta.texture }, px: { value: 1 / S } }, defines: { MODE: 0 }, depthTest: false, blending: NoBlending });
    const pad2 = pad.clone(); pad2.defines.MODE = 1; pad2.uniforms.m.value = ta.texture;
    const old = r.getRenderTarget(), cc = new Color(), ca = r.getClearAlpha(); r.getClearColor(cc); const ac = r.autoClear, sh = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false;
    this.kinds.forEach((k, ki) => {
      scene.clear(); let lo = 1e9, hi = -1e9, rad = 0; for (const p of k.parts) { p.geo.computeBoundingBox(); const b = p.geo.boundingBox!; lo = Math.min(lo, b.min.y); hi = Math.max(hi, b.max.y); rad = Math.max(rad, Math.abs(b.min.x), Math.abs(b.max.x), Math.abs(b.min.z), Math.abs(b.max.z)); }
      lo = Math.max(lo, -0.3); const h = (lo + hi) / 2, R = Math.sqrt(((hi - lo) / 2) ** 2 + rad * rad * 0.8) * 1.01; this.info.push({ r: R, h });
      const ms: { m: Mesh; a: ShaderMaterial; n: ShaderMaterial }[] = k.parts.map((p) => { const u = { map: { value: p.mat.map }, uCut: { value: p.mat.alphaTest }, uCol: { value: p.mat.color }, uR: { value: R }, uHasC: { value: p.geo.getAttribute('color') ? 1 : 0 } }; const a = new ShaderMaterial({ vertexShader: V, fragmentShader: FA, uniforms: u, side: p.mat.side, blending: NoBlending }), n = new ShaderMaterial({ vertexShader: V, fragmentShader: FN, uniforms: u, side: p.mat.side, blending: NoBlending }); const m = new Mesh(p.geo, a); m.frustumCulled = false; scene.add(m); return { m, a, n }; });
      for (const [t, which] of [[ta, 'a'], [tn, 'n']] as const) {
        for (const x of ms) x.m.material = x[which];
        t.scissorTest = false; t.viewport.set(0, 0, S, S); r.setClearColor(0x000000, 0); r.setRenderTarget(t); r.clear(true, true, false); r.autoClear = false;
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
          const ex = (i / (N - 1)) * 2 - 1, ey = (j / (N - 1)) * 2 - 1, qx = (ex + ey) / 2, qz = (ex - ey) / 2, d = new Vector3(qx, 1 - Math.abs(qx) - Math.abs(qz), qz).normalize();
          cam.left = cam.bottom = -R; cam.right = cam.top = R; cam.near = 0.01; cam.far = R * 4; cam.updateProjectionMatrix(); cam.position.copy(d).multiplyScalar(R * 2).add(new Vector3(0, h, 0)); cam.up.set(0, d.y > 0.999 ? 0 : 1, d.y > 0.999 ? -1 : 0); cam.lookAt(0, h, 0); cam.updateMatrixWorld();
          const c = S / N; t.viewport.set(i * c, j * c, c, c); r.setRenderTarget(t); r.render(scene, cam);
        }
        t.viewport.set(0, 0, S, S);
      }
      const at = bc ? 0 : ki; if (!bc) A.texture.mipmapsAutoUpdate = B.texture.mipmapsAutoUpdate = ki === n - 1;
      pad.uniforms.t.value = ta.texture; runPass(r, pad, A as WebGLRenderTarget, at); cA?.fill(ki, A.texture); pad2.uniforms.t.value = tn.texture; runPass(r, pad2, B as WebGLRenderTarget, at); cB?.fill(ki, B.texture);
      for (const x of ms) { x.a.dispose(); x.n.dispose(); }
    });
    r.autoClear = ac; r.shadowMap.autoUpdate = sh; r.setClearColor(cc, ca); r.setRenderTarget(old); ta.dispose(); tn.dispose(); pad.dispose(); pad2.dispose(); if (bc) { A.dispose(); B.dispose(); }
  }

  private material(high: boolean): MeshStandardMaterial {
    const m = new MeshStandardMaterial({ roughness: 0.9, side: DoubleSide });
    m.defines = { ...m.defines, TAPS: high ? 3 : 1 };
    m.onBeforeCompile = (s) => {
      s.uniforms.uWfxSunDir = WFX.uWfxSunDir; s.uniforms.tIA = { value: this.albedo }; s.uniforms.tIN = { value: this.normal };
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform vec3 uWfxSunDir; attribute vec4 iA, iB; varying vec2 vF0, vF1, vF2; varying vec3 vWt; varying vec4 vB; flat varying vec4 vC01; flat varying vec2 vC2;\n${BASIS}`)
        .replace('#include <begin_vertex>', `
	vec3 toCam = cameraPosition - iA.xyz; float cy = cos( iB.y ), sy = sin( iB.y );
	vec3 V = normalize( vec3( toCam.x * cy - toCam.z * sy, max( toCam.y, 0.02 * length( toCam.xz ) ), toCam.x * sy + toCam.z * cy ) );
	vec2 g = clamp( ( octEncode( V ) * 0.5 + 0.5 ) * ${N - 1}.0, 0.0, ${N - 1}.0 - 0.001 ), f0 = floor( g ), fr = g - f0;
	vec2 c1 = fr.x > fr.y ? vec2( 1.0, 0.0 ) : vec2( 0.0, 1.0 ); vWt = fr.x > fr.y ? vec3( 1.0 - fr.x, fr.x - fr.y, fr.y ) : vec3( 1.0 - fr.y, fr.y - fr.x, fr.x );
	vec3 br, bu; frameBasis( V, br, bu ); vec3 P = ( br * position.x + bu * position.y );
	vC01 = vec4( f0, f0 + c1 ); vC2 = f0 + 1.0;
	#define FRAME( cell, o ) { vec3 D = octDecode( cell / ${N - 1}.0 * 2.0 - 1.0 ), R_, U_; frameBasis( D, R_, U_ ); vec3 Q = P - V * ( dot( P, D ) / max( dot( V, D ), 0.2 ) ); o = vec2( dot( Q, R_ ), dot( Q, U_ ) ) * 0.5 + 0.5; }
	FRAME( f0, vF0 ) FRAME( ( f0 + c1 ), vF1 ) FRAME( ( f0 + 1.0 ), vF2 )
	vB = iB; vec3 lp = P * iA.w;
	vec3 transformed = iA.xyz + vec3( lp.x * cy + lp.z * sy, lp.y, - lp.x * sy + lp.z * cy );`)
        .replace('#include <shadowmap_vertex>', '#ifdef USE_SHADOWMAP\n worldPosition.xyz += uWfxSunDir * iA.w * 1.25;\n#endif\n#include <shadowmap_vertex>');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nprecision highp sampler2DArray; uniform sampler2DArray tIA, tIN; varying vec2 vF0, vF1, vF2; varying vec3 vWt; varying vec4 vB; flat varying vec4 vC01; flat varying vec2 vC2; float gImpAo;
vec4 imp( sampler2DArray t, vec2 cell, vec2 uv ) { return texture( t, vec3( ( cell + clamp( uv, 0.004, 0.996 ) ) / ${N}.0, vB.x ) ); }`)
        .replace('#include <map_fragment>', `
	{ float dn = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ); if ( vB.w >= 0.0 ? dn > vB.w : dn < 1.0 + vB.w ) discard; }
	vec4 ia, in_;
	#if TAPS == 3
		vec4 a0 = imp( tIA, vC01.xy, vF0 ), a1 = imp( tIA, vC01.zw, vF1 ), a2 = imp( tIA, vC2, vF2 ); vec3 w = vWt * vec3( a0.a, a1.a, a2.a ); float ws = w.x + w.y + w.z; if ( ws < 0.42 ) discard;
		ia.rgb = ( a0.rgb * w.x + a1.rgb * w.y + a2.rgb * w.z ) / ws; in_ = ( imp( tIN, vC01.xy, vF0 ) * w.x + imp( tIN, vC01.zw, vF1 ) * w.y + imp( tIN, vC2, vF2 ) * w.z ) / ws;
	#else
		vec2 cc = vC01.xy, cu = vF0; if ( vWt.y > vWt.x && vWt.y > vWt.z ) { cc = vC01.zw; cu = vF1; } else if ( vWt.z > vWt.x ) { cc = vC2; cu = vF2; }
		ia = imp( tIA, cc, cu ); if ( ia.a < 0.42 ) discard; in_ = imp( tIN, cc, cu );
	#endif
	diffuseColor.rgb = ia.rgb * mix( vec3( 0.72, 0.92, 0.78 ), vec3( 1.30, 1.10, 0.66 ), vB.z * vB.z ) * ( 0.74 + 0.50 * fract( vB.z * 7.13 ) ); gImpAo = in_.a;`)
        .replace('#include <normal_fragment_begin>', `float faceDirection = 1.0; vec3 on = normalize( in_.xyz * 2.0 - 1.0 + vec3( 0.0, 0.12, 0.0 ) ); float cy = cos( vB.y ), sy = sin( vB.y ); vec3 normal = normalize( ( viewMatrix * vec4( on.x * cy + on.z * sy, on.y, - on.x * sy + on.z * cy, 0.0 ) ).xyz ); vec3 nonPerturbedNormal = normal;`)
        .replace('#include <normal_fragment_maps>', '')
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n material.specularColor *= 0.3; material.specularColorBlended *= 0.3; material.specularF90 *= 0.2;')
        .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
	#if NUM_SUN_LIGHTS > 0
	{ float back = saturate( dot( - geometryViewDir, directLight.direction ) ), nl = dot( geometryNormal, directLight.direction ); reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * vec3( 1.25, 1.25, 0.55 ) * RECIPROCAL_PI * ( 0.24 * saturate( - nl * 0.8 + 0.25 ) + 0.7 * pow( back, 5.0 ) * gImpAo ); }
	#endif`)
        .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= 0.45 + 0.55 * gImpAo;');
    };
    return m;
  }
}
