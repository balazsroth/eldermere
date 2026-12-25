/** Terrain rendering: one instanced draw call of quadtree patches with vertex morphing (no cracks, no popping). */
import {
  BufferAttribute, BufferGeometry, Color, DataTexture, DoubleSide, FrontSide, Frustum, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, MeshStandardMaterial, RGBAFormat, RedFormat, Sphere, Box3, Vector3, DynamicDrawUsage,
  type DataArrayTexture, type PerspectiveCamera, type Texture, type WebGLRenderer,
} from 'three';
import type { QualityConfig } from '../../core/contracts';
import { fbm2, noise2, ridged2, smooth, lerp } from '../core/noise';
import { json, packLayers, type LayerSet, type LayerSource } from '../core/assets';
import { WFX } from '../atmo/hooks';
import { buildSplat } from '../layout/biome';
import { GRID, heightAt, terrain } from './height';

export const LAYERS = ['grass', 'meadow', 'forest', 'dirt', 'cobble', 'scree', 'shore', 'moss', 'snow', 'cliff', 'mossy_rock'] as const;

export const SPLAT_PARS = /* glsl */ `
precision highp sampler2DArray;
uniform sampler2DArray tAH, tNRA; uniform sampler2D tW0, tW1, tNrm; uniform float uTiles[ ${LAYERS.length} ]; uniform vec3 uTintL[ ${LAYERS.length} ];
vec4 nraTex( vec3 u, vec2 dx, vec2 dy ) { return textureGrad( tNRA, u, dx, dy ).agrb; }
struct Tex { vec4 ah; vec4 nra; };
#if HIFI == 1
Tex tapLayer( float layer, vec2 uv, vec2 dx, vec2 dy ) {
	// two offset copies blended by low noise: hides the repeat
	float k = texture2D( uWfxNoise, uv * 0.031 ).r * 9.0; float a = floor( k ), f = k - a;
	vec2 oa = sin( vec2( 3.0, 7.0 ) * a ), ob = sin( vec2( 3.0, 7.0 ) * ( a + 1.0 ) );
	vec4 A = textureGrad( tAH, vec3( uv + oa, layer ), dx, dy ), B = textureGrad( tAH, vec3( uv + ob, layer ), dx, dy );
	float m = smoothstep( 0.2, 0.8, f - 0.12 * dot( A.rgb - B.rgb, vec3( 1.0 ) ) );
	Tex t; t.ah = mix( A, B, m );
	t.nra = m < 0.02 ? nraTex( vec3( uv + oa, layer ), dx, dy ) : m > 0.98 ? nraTex( vec3( uv + ob, layer ), dx, dy ) : mix( nraTex( vec3( uv + oa, layer ), dx, dy ), nraTex( vec3( uv + ob, layer ), dx, dy ), m );
	return t;
}
#else
Tex tapLayer( float layer, vec2 uv, vec2 dx, vec2 dy ) { Tex t; t.ah = textureGrad( tAH, vec3( uv, layer ), dx, dy ); t.nra = nraTex( vec3( uv, layer ), dx, dy ); return t; }
#endif
`;

/** Computes albedo, normal, roughness and AO of the ground at vW with surface normal gN. */
const SPLAT_MAIN = /* glsl */ `
	vec3 wp = vW; vec2 gu = wp.xz / 1024.0 + 0.5; vec2 huv = ( wp.xz + 512.5 ) / 1025.0;
	#ifdef BACKDROP
		vec3 gN = normalize( vN ); float gAO = 1.0, curv = 0.5; float sl0 = 1.0 - gN.y;
		vec4 w0 = vec4( 0.25, smoothstep( 0.55, 0.2, sl0 ) * smoothstep( 190.0, 120.0, wp.y ), 0.0, 0.0 );
		float bn = texture2D( uWfxNoise, wp.xz * 0.0011 ).r - 0.5;
		vec4 w1 = vec4( 0.35, 0.0, 0.0, smoothstep( 150.0, 230.0, wp.y + bn * 130.0 ) * smoothstep( 0.62, 0.3, sl0 ) );
		w0 *= 1.0 - w1.a;
	#else
		vec4 nt = texture2D( tNrm, huv );
		vec3 gN = vec3( nt.xy * 2.0 - 1.0, 0.0 ).xzy; gN.y = sqrt( max( 0.0, 1.0 - gN.x * gN.x - gN.z * gN.z ) ); gN = normalize( gN );
		float gAO = nt.z, curv = nt.w;
		vec2 jit = ( vec2( texture2D( uWfxNoise, wp.xz * 0.09 ).r, texture2D( uWfxNoise, wp.zx * 0.09 + 0.5 ).r ) - 0.5 ) * 2.6 / 1025.0;
		jit += ( vec2( texture2D( uWfxNoise, wp.xz * 0.37 ).g, texture2D( uWfxNoise, wp.zx * 0.37 + 0.3 ).g ) - 0.5 ) * 2.4 / 1025.0; // frayed edges
		vec4 w0 = texture2D( tW0, huv + jit ), w1 = texture2D( tW1, huv + jit );
	#endif
	float macro = texture2D( uWfxNoise, wp.xz * 0.0047 ).r, macro2 = texture2D( uWfxNoise, wp.xz * 0.021 + 0.3 ).g, macro3 = texture2D( uWfxNoise, wp.xz * 0.00131 + 0.7 ).r;
	float W[ 9 ]; W[ 1 ] = w0.r; W[ 2 ] = w0.g; W[ 3 ] = w0.b; W[ 4 ] = w0.a; W[ 5 ] = w1.r; W[ 6 ] = w1.g; W[ 7 ] = w1.b; W[ 8 ] = w1.a;
	W[ 0 ] = max( 0.0, 1.0 - dot( w0, vec4( 1.0 ) ) - dot( w1, vec4( 1.0 ) ) );
	int i0 = 0, i1 = 0, i2 = 0; float a0 = -1.0, a1 = -1.0, a2 = -1.0;
	for ( int i = 0; i < 9; i ++ ) { float w = W[ i ];
		if ( w > a0 ) { a2 = a1; i2 = i1; a1 = a0; i1 = i0; a0 = w; i0 = i; } else if ( w > a1 ) { a2 = a1; i2 = i1; a1 = w; i1 = i; } else if ( w > a2 ) { a2 = w; i2 = i; } }
	vec3 wdx = dFdx( wp ), wdy = dFdy( wp ); vec2 gx = wdx.xz, gy = wdy.xz;
	vec3 albedo = vec3( 0.0 ); vec2 nxy = vec2( 0.0 ); float rough = 0.0, ao = 0.0, hh = 0.0;
	{
		float t0 = 1.0 / uTiles[ i0 ]; Tex A = tapLayer( float( i0 ), wp.xz * t0, gx * t0, gy * t0 );
		float h0 = a0 + A.ah.a * 0.55, h1 = -1.0, h2 = -1.0; Tex B = A, C = A;
		if ( a1 > 0.02 ) { float t1 = 1.0 / uTiles[ i1 ]; B = tapLayer( float( i1 ), wp.xz * t1, gx * t1, gy * t1 ); h1 = a1 + B.ah.a * 0.55; }
		#if HIFI == 1
		if ( a2 > 0.04 ) { float t2 = 1.0 / uTiles[ i2 ]; C = tapLayer( float( i2 ), wp.xz * t2, gx * t2, gy * t2 ); h2 = a2 + C.ah.a * 0.55; }
		#endif
		float top = max( h0, max( h1, h2 ) ) - 0.22;
		h0 = max( h0 - top, 0.0 ); h1 = a1 > 0.02 ? max( h1 - top, 0.0 ) : 0.0; h2 = a2 > 0.04 ? max( h2 - top, 0.0 ) : 0.0; float s = 1.0 / ( h0 + h1 + h2 );
		#if HIFI == 0
			s = 1.0 / ( h0 + h1 ); h2 = 0.0;
		#endif
		albedo = ( A.ah.rgb * uTintL[ i0 ] * h0 + B.ah.rgb * uTintL[ i1 ] * h1 + C.ah.rgb * uTintL[ i2 ] * h2 ) * s;
		vec4 n = ( A.nra * h0 + B.nra * h1 + C.nra * h2 ) * s; nxy = n.xy * 2.0 - 1.0; rough = n.z; ao = n.w; hh = ( A.ah.a * h0 + B.ah.a * h1 + C.ah.a * h2 ) * s;
	}
	// living ground: greens drift between fresh, olive and dry
	float green = clamp( W[ 0 ] + W[ 1 ] + W[ 7 ] * 0.6, 0.0, 1.0 );
	vec3 gcol = mix( vec3( 0.86, 1.0, 0.80 ), vec3( 1.22, 1.06, 0.72 ), smoothstep( 0.38, 0.68, macro * 0.7 + macro3 * 0.3 ) ); gcol *= 0.84 + 0.34 * macro2;
	albedo *= mix( vec3( 0.80 + 0.42 * macro ), gcol, green );
	// beyond the drawn blades the turf keeps their tone: seed heads, tufts, drifts of flowers
	{ float fg = clamp( W[ 0 ] + W[ 1 ], 0.0, 1.0 ) * smoothstep( 14.0, 85.0, distance( wp, cameraPosition ) ), tf = texture2D( uWfxNoise, wp.xz * 0.13 ).g, tf2 = texture2D( uWfxNoise, wp.zx * 0.043 + 0.2 ).r;
		vec3 ft = albedo * mix( vec3( 0.88, 1.0, 0.72 ), vec3( 1.62, 1.36, 0.86 ), smoothstep( 0.30, 0.72, tf * 0.6 + tf2 * 0.4 ) ) * ( 0.72 + 0.56 * tf ); ft += vec3( 0.20, 0.19, 0.13 ) * smoothstep( 0.60, 0.74, tf ) * smoothstep( 0.50, 0.66, tf2 ); albedo = mix( albedo, ft, fg ); }
	rough = max( rough, 0.78 * clamp( green + w0.g, 0.0, 1.0 ) );
	vec3 N = normalize( gN + ( vec3( 1.0, 0.0, 0.0 ) * nxy.x + vec3( 0.0, 0.0, 1.0 ) * nxy.y ) * 1.0 );
	// rock on steep faces, projected from the sides
	float sl = 1.0 - gN.y;
	#ifdef BACKDROP
		float ck = smoothstep( 0.20, 0.36, sl + ( macro2 - 0.5 ) * 0.2 );
		const float cs = 0.22;
	#else
		float ck = smoothstep( 0.24, 0.36, sl + ( macro2 - 0.5 ) * 0.14 + ( hh - 0.5 ) * 0.05 ) * ( 1.0 - w0.a );
		const float cs = 1.0;
	#endif
	if ( ck > 0.004 ) {
		float ml = clamp( smoothstep( 0.52, 0.30, sl ) * smoothstep( 90.0, 40.0, wp.y ) * smoothstep( 0.35, 0.6, macro ) + smoothstep( 14.0, 2.0, wp.y ) * 0.5, 0.0, 1.0 );
		vec3 q = pow( abs( gN ), vec3( 5.0 ) ); q.y *= 0.8; q /= q.x + q.y + q.z + 1e-5; float near = 1.0 - smoothstep( 14.0, 42.0, length( vW - cameraPosition ) );
		vec4 ca = vec4( 0.0 ), cn = vec4( 0.0 ); vec3 rn = vec3( 0.0 );
		float ti = cs / uTiles[ 9 ];
		vec2 warp = ( vec2( macro, macro3 ) - 0.5 ) * 0.35;
		#define ROCK( uvw, dX, dY, k, T_, B_ ) { vec2 uv = uvw * ti + warp, dx = dX * ti, dy = dY * ti; vec4 c = textureGrad( tAH, vec3( uv, 9.0 ), dx, dy ), n = nraTex( vec3( uv, 9.0 ), dx, dy ); \
			vec4 c2 = textureGrad( tAH, vec3( uv.yx * 0.23 + 0.4, 9.0 ), dx.yx * 0.23, dy.yx * 0.23 ); vec4 n2 = nraTex( vec3( uv.yx * 0.23 + 0.4, 9.0 ), dx.yx * 0.23, dy.yx * 0.23 ).yxzw; \
			c.rgb = c.rgb * ( 0.45 + 1.1 * dot( c2.rgb, vec3( 0.6 ) ) * 1.6 ); n.xy = n.xy + ( n2.xy - 0.5 ) * 1.1; \
			if ( near > 0.01 ) { vec4 c3 = textureGrad( tAH, vec3( uv.yx * 3.7 + 0.2, 10.0 ), dx.yx * 3.7, dy.yx * 3.7 ), n3 = nraTex( vec3( uv * 5.3 + 0.7, 9.0 ), dx * 5.3, dy * 5.3 ); c.rgb *= mix( 1.0, 0.42 + 1.35 * dot( c3.rgb, vec3( 0.95 ) ), near * 0.75 ); n.xy += ( n3.xy - 0.5 ) * 0.95 * near; n.w *= mix( 1.0, n3.w, near ); } \
			if ( ml > 0.02 ) { vec4 mc = textureGrad( tAH, vec3( uv * 1.5, 10.0 ), dx * 1.5, dy * 1.5 ), mn = nraTex( vec3( uv * 1.5, 10.0 ), dx * 1.5, dy * 1.5 ); c = mix( c, mc, ml ); n = mix( n, mn, ml ); } \
			ca += c * k; cn += n * k; vec2 t = n.xy * 2.0 - 1.0; rn += ( T_ * t.x + B_ * t.y ) * k; }
		if ( q.x > 0.02 ) ROCK( vec2( wp.z, wp.y ), wdx.zy, wdy.zy, q.x, vec3( 0.0, 0.0, 1.0 ), vec3( 0.0, 1.0, 0.0 ) )
		if ( q.y > 0.02 ) ROCK( vec2( wp.x, - wp.z ), vec2( wdx.x, - wdx.z ), vec2( wdy.x, - wdy.z ), q.y, vec3( 1.0, 0.0, 0.0 ), vec3( 0.0, 0.0, - 1.0 ) )
		if ( q.z > 0.02 ) ROCK( vec2( wp.x, wp.y ), wdx.xy, wdy.xy, q.z, vec3( 1.0, 0.0, 0.0 ), vec3( 0.0, 1.0, 0.0 ) )
		vec3 rc = ca.rgb * ( 0.62 + 0.5 * macro );
		rc *= mix( vec3( 1.0 ), vec3( 1.10, 1.02, 0.90 ), smoothstep( 0.4, 0.7, macro3 ) );
		// dark streaks under ledges
		rc *= 0.72 + 0.28 * smoothstep( 0.3, 0.55, texture2D( uWfxNoise, vec2( wp.x + wp.z, wp.y * 0.09 ) * 0.045 ).g );
		float k = smoothstep( 0.0, 1.0, clamp( ck * 1.6 - 0.3 + ( ca.a - hh ) * 0.5, 0.0, 1.0 ) );
		albedo = mix( albedo, rc, k ); rough = mix( rough, cn.z, k ); ao = mix( ao, cn.w, k );
		N = normalize( mix( N, gN + rn * 1.25, k ) );
	}
	ao *= gAO; albedo *= 0.80 + 0.40 * smoothstep( 0.25, 0.75, curv );
	// shoreline: wet sand, then the bed under water
	#ifndef BACKDROP
	float wetEdge = smoothstep( 0.55 + 0.25 * macro2, 0.02, wp.y );
	float wet = max( wetEdge, uWfx.w * ( 0.75 + 0.25 * gN.y ) );
	float pud = uWfx.w * smoothstep( 0.965, 0.995, gN.y ) * smoothstep( 0.55, 0.62, macro2 * 0.55 + ( 1.0 - hh ) * 0.45 + 0.06 * uWfx.w ) * ( 1.0 - green * 0.6 );
	albedo *= mix( 1.0, 0.50, wet * 0.9 ); rough = mix( rough, rough * 0.45, wet * 0.8 );
	albedo = mix( albedo, albedo * 0.6, pud ); rough = mix( rough, 0.04, pud ); N = normalize( mix( N, vec3( 0.0, 1.0, 0.0 ), pud * 0.96 ) );
	if ( wp.y < 0.0 ) {
		vec2 cq = wp.xz * 0.11; float c1 = texture2D( uWfxNoise, cq + uWfxTime * 0.013 ).r, c2 = texture2D( uWfxNoise, cq * 1.13 - uWfxTime * 0.011 ).r;
		float ca = pow( 1.0 - abs( c1 - c2 ) * 2.4, 10.0 );
		albedo *= 0.75 + 1.5 * ca * exp( wp.y * 0.28 ) * smoothstep( 0.0, -0.4, wp.y );
	}
	#endif
	diffuseColor.rgb = albedo;
`;

export interface TerrainOpts { quality: QualityConfig }

export class Terrain {
  readonly mesh: Mesh; readonly material: MeshStandardMaterial; backdrop: Mesh | null = null;
  layers: LayerSet | null = null;
  private node: InstancedBufferAttribute; private geo: InstancedBufferGeometry;
  private range: Float32Array[]; private S: number;
  private uniforms: Record<string, { value: unknown }>;
  readonly weight0: DataTexture; readonly weight1: DataTexture; readonly normalTex: DataTexture; readonly grassTex: DataTexture;

  constructor(private q: QualityConfig, readonly heightTex: Texture) {
    const splat = buildSplat(), mk = (d: Uint8Array, mip = true, red = false) => { const t = new DataTexture(d as Uint8Array<ArrayBuffer>, GRID, GRID, red ? RedFormat : RGBAFormat); t.magFilter = LinearFilter; t.minFilter = mip ? LinearMipmapLinearFilter : LinearFilter; t.generateMipmaps = mip; t.anisotropy = 4; t.unpackAlignment = 1; t.needsUpdate = true; t.onUpdate = () => { (t.image as { data: Uint8Array | null }).data = null; t.onUpdate = null; }; return t; };
    this.weight0 = mk(splat.w0); this.weight1 = mk(splat.w1); this.normalTex = mk(splat.nrm); this.grassTex = mk(splat.grass, false, true);
    this.S = q.level === 'low' ? 1.55 : q.level === 'medium' ? 1.8 : q.level === 'high' ? 2.15 : 2.7;
    const P = 32, g = (this.geo = new InstancedBufferGeometry()), pos: number[] = [], idx: number[] = [];
    for (let j = 0; j <= P; j++) for (let i = 0; i <= P; i++) pos.push(i, 0, j);
    for (let j = 0; j < P; j++) for (let i = 0; i < P; i++) { const a = j * (P + 1) + i, b = a + 1, c = a + P + 1, d = c + 1; idx.push(a, c, d, a, d, b); }
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx);
    this.node = new InstancedBufferAttribute(new Float32Array(700 * 4), 4); this.node.setUsage(DynamicDrawUsage); g.setAttribute('aNode', this.node); g.instanceCount = 0;
    g.boundingSphere = new Sphere(new Vector3(), 2000);
    this.uniforms = { tH: { value: heightTex }, tW0: { value: this.weight0 }, tW1: { value: this.weight1 }, tNrm: { value: this.normalTex }, tAH: { value: null }, tNRA: { value: null }, uTiles: { value: new Array(LAYERS.length).fill(2) }, uS: { value: this.S }, uTintL: { value: LAYERS.map(() => new Color(1, 1, 1)) } };
    this.material = this.makeMaterial(false);
    this.mesh = new Mesh(g, this.material); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.name = 'terrain'; this.mesh.renderOrder = 50;
    this.range = this.heightRanges();
  }

  private makeMaterial(backdrop: boolean, cheap = false): MeshStandardMaterial {
    const m = new MeshStandardMaterial({ roughness: 1, metalness: 0, side: FrontSide });
    m.defines = { ...m.defines, HIFI: this.q.level === 'low' || cheap ? 0 : 1, ...(backdrop ? { BACKDROP: 1 } : {}) };
    const U = cheap ? { ...this.uniforms, uS: { value: 1.5 } } : this.uniforms;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader.replace('#include <common>', backdrop ? '#include <common>\nvarying vec3 vW; varying vec3 vN;' : `#include <common>
attribute vec4 aNode; uniform highp sampler2D tH; uniform float uS; varying vec3 vW;
float hAt( ivec2 p ) { return texelFetch( tH, clamp( p, ivec2( 0 ), ivec2( ${GRID - 1} ) ), 0 ).r; }`)
        .replace('#include <begin_vertex>', backdrop ? '#include <begin_vertex>\n vW = position; vN = normal;' : `
	float cell = aNode.z / 32.0; vec2 g = position.xz; vec2 odd = mod( g, 2.0 );
	vec2 wxz = aNode.xy + g * cell; float cd = distance( wxz, cameraPosition.xz ) + abs( cameraPosition.y - hAt( ivec2( wxz + 512.0 ) ) ) * 0.0;
	float mo = clamp( ( cd / aNode.z - ( uS + 1.42 ) ) / max( uS - 1.42, 0.12 ), 0.0, 1.0 ); if ( aNode.w > 4.5 ) mo = 0.0;
	vec2 even = wxz - odd * cell;
	float hy = mix( hAt( ivec2( round( wxz + 512.0 ) ) ), hAt( ivec2( round( even + 512.0 ) ) ), mo );
	wxz -= odd * cell * mo;
	vec3 transformed = vec3( wxz.x, hy, wxz.y ); vW = transformed;`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${/* world pars come with fog_pars; noise is needed earlier */ ''}varying vec3 vW;${backdrop ? ' varying vec3 vN;' : ''}`)
        .replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\n${SPLAT_PARS}`)
        .replace('#include <map_fragment>', SPLAT_MAIN)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( rough, 0.03, 1.0 );')
        .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize( ( viewMatrix * vec4( N, 0.0 ) ).xyz ); vec3 nonPerturbedNormal = normal;')
        .replace('#include <normal_fragment_maps>', '')
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n material.specularColor *= 0.45; material.specularColorBlended *= 0.45; material.specularF90 *= 0.35;')
        .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= ao; reflectedLight.indirectSpecular *= ao * ao; reflectedLight.directDiffuse *= 0.55 + 0.45 * ao;');
    };
    return m;
  }

  async load(r: WebGLRenderer): Promise<void> {
    const man = await json<{ terrain: Record<string, LayerSource> | LayerSource[] }>('textures/manifest.json');
    if (!man) return;
    const all = Array.isArray(man.terrain) ? man.terrain : Object.entries(man.terrain).map(([id, e]) => ({ ...e, id }));
    const list = LAYERS.map((id) => all.find((e) => e.id === id) ?? all[0]);
    const size = this.q.level === 'low' ? 512 : this.q.level === 'ultra' && this.q.textureSize >= 2048 ? 2048 : 1024;
    this.layers = await packLayers(r, list, size, this.q.level === 'low' ? 4 : 8);
    this.uniforms.tAH.value = this.layers.ah; this.uniforms.tNRA.value = this.layers.nra; this.uniforms.uTiles.value = this.layers.tiles;
    const t = this.uniforms.uTintL.value as Color[];
    t[0].setRGB(0.92, 0.98, 0.72); t[1].setRGB(0.92, 0.95, 0.72); t[2].setRGB(0.86, 0.84, 0.76); t[3].setRGB(0.86, 0.84, 0.80); t[7].setRGB(0.62, 0.66, 0.50); t[8].setRGB(0.92, 0.94, 0.98); t[4].setRGB(0.92, 0.90, 0.88); t[6].setRGB(0.92, 0.92, 0.90);
  }

  /** Mountains beyond the border: three layers of ridges out to 3.4 km. */
  makeBackdrop(): Mesh {
    const ring: number[] = [], pos: number[] = [], idx: number[] = [];
    // square rings growing outwards
    let e = 500; const steps = [0, 14, 30, 50, 76, 108, 148, 196, 256, 330, 420, 530, 660, 820, 1010, 1240, 1520, 1860, 2260, 2740];
    const seg = 168;
    for (const s of steps) ring.push(e + s);
    for (const E of ring) for (let k = 0; k < seg * 4; k++) {
      const side = Math.floor(k / seg), t = ((k % seg) / seg) * 2 - 1; let x = 0, z = 0;
      if (side === 0) { x = t; z = -1; } else if (side === 1) { x = 1; z = t; } else if (side === 2) { x = -t; z = 1; } else { x = -1; z = -t; }
      const round = smooth(520, 1400, E), l = Math.sqrt(x * x + z * z), f = lerp(1, 1.22 / l, round) * E; x *= f; z *= f;
      const d = Math.max(Math.abs(x), Math.abs(z)) - 512, cx = Math.max(-511, Math.min(511, x)), cz = Math.max(-511, Math.min(511, z));
      let y: number;
      if (d <= 0) y = heightAt(cx, cz) - 1.5;
      else {
        const north = smooth(500, -1500, z), n = ridged2(x / 620 + 0.15 * noise2(x / 300, z / 300, 7), z / 620, 5, 701), n2 = fbm2(x / 1300, z / 1300, 3, 707);
        const far = (90 + 210 * north + 150 * smooth(300, 1900, d)) * (0.25 + 1.15 * n) * (0.8 + 0.5 * n2) + 30;
        y = lerp(heightAt(cx, cz) * (1 - 0.35 * smooth(0, 200, d)), far, smooth(10, 330, d));
        if (E > 3000) y = Math.min(y, 40);
      }
      pos.push(x, y, z);
    }
    const n = seg * 4;
    for (let j = 0; j < ring.length - 1; j++) for (let k = 0; k < n; k++) { const a = j * n + k, b = j * n + ((k + 1) % n), c = a + n, d = b + n; idx.push(a, d, c, a, b, d); }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx); g.computeVertexNormals();
    const nn = g.getAttribute('normal'); if (nn.getY(n * 5) < 0) { for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; } g.setIndex(idx); g.computeVertexNormals(); }
    this.backdrop = new Mesh(g, this.makeMaterial(true)); this.backdrop.receiveShadow = false; this.backdrop.frustumCulled = false; this.backdrop.name = 'backdrop'; this.backdrop.renderOrder = 60;
    return this.backdrop;
  }

  /** Min and max height per quadtree node and level, for culling. Level 0 = 32 m. */
  private heightRanges(): Float32Array[] {
    const H = terrain().heights, out: Float32Array[] = []; let n = 32; const A = new Float32Array(n * n * 2);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      let lo = 1e9, hi = -1e9; for (let b = 0; b <= 32; b += 2) for (let a = 0; a <= 32; a += 2) { const h = H[(j * 32 + b) * GRID + i * 32 + a]; if (h < lo) lo = h; if (h > hi) hi = h; }
      A[(j * n + i) * 2] = lo - 1; A[(j * n + i) * 2 + 1] = hi + 1;
    }
    out.push(A);
    while (n > 2) { const p = out[out.length - 1], m = n / 2, B = new Float32Array(m * m * 2); for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { let lo = 1e9, hi = -1e9; for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) { const k = ((j * 2 + b) * n + i * 2 + a) * 2; lo = Math.min(lo, p[k]); hi = Math.max(hi, p[k + 1]); } B[(j * m + i) * 2] = lo; B[(j * m + i) * 2 + 1] = hi; } out.push(B); n = m; }
    return out;
  }

  private fr = new Frustum(); private pm = new Matrix4(); private box = new Box3();
  private refl: { node: InstancedBufferAttribute; geo: InstancedBufferGeometry } | null = null;
  /** Coarse copy with its own patch list for the planar reflection. */
  makeReflection(): Mesh {
    const g = new InstancedBufferGeometry(), node = new InstancedBufferAttribute(new Float32Array(400 * 4), 4); node.setUsage(DynamicDrawUsage);
    g.setAttribute('position', this.geo.getAttribute('position')); g.setIndex(this.geo.index); g.setAttribute('aNode', node); g.instanceCount = 0; g.boundingSphere = this.geo.boundingSphere;
    this.refl = { node, geo: g }; const m = new Mesh(g, this.makeMaterial(false, true)); m.frustumCulled = false; m.name = 'terrainReflection'; return m;
  }
  updateReflection(cam: PerspectiveCamera): void { if (this.refl) this.refl.geo.instanceCount = this.select(cam, this.refl.node, 400, 1.5, 0.3); }
  /** Chooses patches for the main camera. */
  update(cam: PerspectiveCamera): void { this.geo.instanceCount = this.select(cam, this.node, 700, this.S, -1e9); }
  private select(cam: PerspectiveCamera, node: InstancedBufferAttribute, max: number, S: number, above: number): number {
    this.fr.setFromProjectionMatrix(this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const A = node.array as Float32Array, cx = cam.position.x, cz = cam.position.z; let c = 0;
    const visit = (lv: number, i: number, j: number) => {
      const s = 32 << lv, n = 32 >> lv, x = -512 + i * s, z = -512 + j * s, k = (j * n + i) * 2, lo = this.range[lv][k], hi = this.range[lv][k + 1];
      if (hi < above) return;
      this.box.min.set(x, lo, z); this.box.max.set(x + s, hi, z + s);
      if (!this.fr.intersectsBox(this.box)) return;
      const dx = Math.max(x - cx, 0, cx - x - s), dz = Math.max(z - cz, 0, cz - z - s), d = Math.sqrt(dx * dx + dz * dz);
      if (lv > 0 && d < S * s) { visit(lv - 1, i * 2, j * 2); visit(lv - 1, i * 2 + 1, j * 2); visit(lv - 1, i * 2, j * 2 + 1); visit(lv - 1, i * 2 + 1, j * 2 + 1); return; }
      if (c < max) { A[c * 4] = x; A[c * 4 + 1] = z; A[c * 4 + 2] = s; A[c * 4 + 3] = lv; c++; }
    };
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) visit(4, i, j);
    node.clearUpdateRanges(); node.addUpdateRange(0, c * 4); node.needsUpdate = true;
    return c;
  }
}
void DoubleSide; void WFX; export type { DataArrayTexture };
