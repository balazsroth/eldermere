/** The one material of all generated and placed buildings, and the culled static batches that use it. */
import { BufferGeometry, Float32BufferAttribute, FrontSide, Group, Int8BufferAttribute, Mesh, MeshStandardMaterial, Sphere, Uint32BufferAttribute, Uint8BufferAttribute, Vector3, type DataArrayTexture, type PerspectiveCamera, type Texture, type WebGLRenderer } from 'three';
import type { QualityConfig } from '../../core/contracts';
import { json, packLayers, type LayerSource } from '../core/assets';
import { gpuOnly } from '../core/gpu';
import { GRID } from '../terrain/height';
import { MAT_IDS, type Bucket, type Mesher } from './mesher';

export const STONE = { uLamp: { value: 0 }, tBA: { value: null as DataArrayTexture | null }, tBN: { value: null as DataArrayTexture | null }, tGround: { value: null as Texture | null } };

export async function loadStone(r: WebGLRenderer, q: QualityConfig, ground: Texture): Promise<void> {
  STONE.tGround.value = ground; const man = await json<{ materials: LayerSource[] | Record<string, LayerSource>; terrain?: Record<string, LayerSource> }>('textures/manifest.json'); if (!man) return;
  const own = Array.isArray(man.materials) ? man.materials : Object.entries(man.materials).map(([id, e]) => ({ ...e, id })), all = [...own, ...Object.entries(man.terrain ?? {}).map(([id, e]) => ({ ...e, id }))], by = new Map(all.map((m) => [m.id, m])), list = MAT_IDS.map((id) => by.get(id) ?? all[0]);
  const s = await packLayers(r, list, q.level === 'low' ? 512 : 1024, q.level === 'low' ? 4 : 8); STONE.tBA.value = s.ah; STONE.tBN.value = s.nra;
}
/** Layer number, variation and candle light of a vertex in four bytes. */
export function packLay(l: number[]): Uint8BufferAttribute { const n = l.length / 3, a = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { a[i * 4] = l[i * 3]; a[i * 4 + 1] = Math.min(255, l[i * 3 + 1] * 64); a[i * 4 + 2] = Math.min(255, l[i * 3 + 2] * 255); } return new Uint8BufferAttribute(a, 4, false); }
export function stoneMaterial(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ roughness: 1, metalness: 0, side: FrontSide }); m.name = 'stone';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, STONE);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aCol; attribute vec3 aLay; varying vec2 vQ; varying vec4 vK; varying vec3 vP, vNw; flat varying vec2 vL; varying float vSp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vSp = aLay.z / 255.0; vQ = uv; vK = aCol * vec4( 2.0, 2.0, 2.0, 1.0 ); vL = vec2( aLay.x, aLay.y / 64.0 ); vP = ( modelMatrix * vec4( position, 1.0 ) ).xyz; vNw = mat3( modelMatrix ) * normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vQ; varying vec4 vK; varying vec3 vP, vNw; flat varying vec2 vL; varying float vSp;')
      .replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>
precision highp sampler2DArray; uniform sampler2DArray tBA, tBN; uniform highp sampler2D tGround; uniform float uLamp;
float h21( vec2 p ) { p = fract( p * vec2( 0.1031, 0.1137 ) ); p += dot( p, p.yx + 33.33 ); return fract( ( p.x + p.y ) * p.x ); }
float boxy( vec2 p, vec2 b ) { vec2 d = abs( p ) - b; return max( d.x, d.y ); }
/** One roundel of a stained window, p within a unit circle: a bell, waves under the moon, or the drowned king. */
vec4 roundel( vec2 p, int k, float w ) {
	const vec3 RUBY = vec3( 0.80, 0.05, 0.04 ), COBALT = vec3( 0.045, 0.13, 0.62 ), GOLD = vec3( 1.0, 0.58, 0.12 ), PALE = vec3( 0.98, 0.86, 0.62 ), GREEN = vec3( 0.05, 0.42, 0.24 ), SKY = vec3( 0.16, 0.42, 0.85 );
	float r = length( p ), a = atan( p.y, p.x ) * 2.5465; vec3 c = mix( COBALT, SKY, step( 0.5, fract( a * 0.5 ) ) * 0.45 ); float e = abs( fract( a ) - 0.5 ); float l = smoothstep( w * 1.6, 0.0, ( 0.5 - e ) * max( r, 0.12 ) * 0.785 - 0.004 ) * step( 0.34, r );
	float d;
	if ( k == 0 ) { float t = clamp( ( 0.46 - p.y ) / 0.95, 0.0, 1.0 ), wd = 0.16 + 0.24 * sqrt( t ) + 0.17 * smoothstep( 0.72, 1.0, t ); d = max( abs( p.x ) - wd, max( - 0.49 - p.y, p.y - 0.46 ) ); if ( d < 0.0 ) c = abs( p.y + 0.30 ) < 0.045 || abs( p.y - 0.22 ) < 0.035 ? RUBY : GOLD * ( 0.80 + 0.35 * step( p.x, 0.0 ) ); l = d < 0.0 ? smoothstep( w, 0.0, abs( abs( p.y + 0.30 ) - 0.05 ) ) : l; float q = length( p - vec2( 0.0, - 0.60 ) ) - 0.12; if ( d > 0.0 && q < 0.0 ) { c = PALE; l = 0.0; } d = min( abs( d ), abs( q ) + step( d, 0.0 ) ); float g = abs( length( p - vec2( 0.0, 0.58 ) ) - 0.11 ); if ( g < 0.035 ) { c = GOLD; l = 0.0; } d = min( d, abs( g - 0.035 ) ); l = max( l, smoothstep( w * 1.5, 0.0, d ) ); }
	else if ( k == 1 ) { float m = length( p - vec2( 0.26, 0.42 ) ) - 0.24; if ( m < 0.0 ) { c = PALE; l = 0.0; } l = max( l, smoothstep( w * 1.5, 0.0, abs( m ) ) ); for ( int i = 0; i < 4; i ++ ) { float f = float( i ), y = 0.10 - 0.27 * f + 0.13 * pow( abs( sin( p.x * 4.4 + f * 1.3 ) ), 0.6 ) - p.y; if ( y > 0.0 ) { c = i == 0 ? SKY * 1.1 : i == 1 ? GREEN : i == 2 ? COBALT * 1.3 : vec3( 0.03, 0.22, 0.30 ); l = 0.0; if ( y < 0.06 ) c = PALE; } l = max( l, smoothstep( w * 1.4, 0.0, min( abs( y ), abs( y - 0.06 ) ) ) * step( - w * 2.0, y ) ); } }
	else { float rb = max( p.y + 0.06, abs( p.x ) - 0.26 - 0.62 * clamp( - p.y - 0.06, 0.0, 1.0 ) ); if ( rb < 0.0 ) { c = abs( p.x ) < 0.10 ? PALE : ( fract( ( p.y + abs( p.x ) * 0.6 ) * 3.2 ) < 0.5 ? RUBY : RUBY * 0.62 ); l = smoothstep( w, 0.0, abs( abs( p.x ) - 0.10 ) ); } l = max( l, smoothstep( w * 1.5, 0.0, abs( rb ) ) );
		float hd = length( ( p - vec2( 0.0, 0.17 ) ) * vec2( 1.12, 1.0 ) ) - 0.235; if ( hd < 0.0 ) { c = PALE * vec3( 0.9, 0.84, 0.72 ); l = 0.0; } float bd = max( abs( p.x ) - 0.20 * clamp( ( p.y + 0.42 ) / 0.45, 0.0, 1.0 ), p.y - 0.10 ); if ( bd < 0.0 ) { c = vec3( 0.55, 0.72, 0.74 ); l = 0.0; } float cr = max( abs( p.x ) - 0.27, max( 0.33 - p.y, p.y - 0.44 - 0.20 * abs( fract( p.x * 5.6 + 0.5 ) * 2.0 - 1.0 ) ) ); if ( cr < 0.0 ) { c = GOLD; l = 0.0; }
		l = max( l, smoothstep( w * 1.5, 0.0, min( min( abs( hd ) + 9.0 * step( bd, 0.0 ), abs( bd ) ), abs( cr ) ) ) ); if ( length( vec2( abs( p.x ) - 0.085, p.y - 0.21 ) ) < 0.022 ) l = 1.0; float s = boxy( p - vec2( 0.46, - 0.12 ), vec2( 0.028, 0.62 ) ); s = min( s, boxy( p - vec2( 0.46, 0.22 ), vec2( 0.13, 0.03 ) ) ); if ( s < 0.0 ) { c = GOLD; l = 0.0; } l = max( l, smoothstep( w, 0.0, abs( s ) ) ); }
	return vec4( c, l );
}
/** Whole window: x -0.5..0.5, y 0..A in window widths. */
vec4 stained( vec2 p, float A, float set, float fw ) {
	vec2 g = vec2( p.x + p.y, p.x - p.y ) * 5.5, id = floor( g ), f = abs( fract( g ) - 0.5 ); float h = h21( id + set * 7.0 ), w = 0.011 + fw * 0.8; vec3 c = h < 0.42 ? vec3( 0.05, 0.12, 0.55 ) : h < 0.62 ? vec3( 0.72, 0.05, 0.05 ) : h < 0.80 ? vec3( 0.06, 0.40, 0.24 ) : vec3( 0.95, 0.62, 0.20 ); float l = smoothstep( w * 5.5, 0.0, 0.5 - max( f.x, f.y ) );
	float b = 0.5 - abs( p.x ); b = min( b, p.y ); if ( b < 0.075 ) { float s = floor( ( p.y + step( p.x, 0.0 ) * 0.1 ) * 5.0 ); c = mod( s, 2.0 ) < 0.5 ? vec3( 0.98, 0.84, 0.58 ) : vec3( 0.70, 0.06, 0.05 ); l = smoothstep( w, 0.0, abs( fract( ( p.y + step( p.x, 0.0 ) * 0.1 ) * 5.0 + 0.5 ) - 0.5 ) * 0.2 ); } l = max( l, smoothstep( w, 0.0, abs( b - 0.075 ) ) );
	int k0 = int( set );
	if ( A > 2.7 ) { float n = floor( clamp( ( p.y - 0.10 ) / 0.98, 0.0, 2.0 ) ); vec2 q = ( p - vec2( 0.0, 0.60 + n * 0.98 ) ) / 0.40; float r = length( q ); if ( r < 1.13 ) { if ( r < 1.0 ) { vec4 s = roundel( q, ( k0 + int( n ) ) % 3, w * 2.2 ); c = s.rgb; l = s.a; } else { c = vec3( 1.0, 0.60, 0.14 ); l = 0.0; } l = max( l, smoothstep( w * 2.4, 0.0, min( abs( r - 1.0 ), abs( r - 1.13 ) ) ) ); } }
	else { vec2 q = ( p - vec2( 0.0, A * 0.44 ) ) / 0.41; float r = length( q ); if ( r < 1.10 ) { if ( r < 1.0 ) { vec4 s = roundel( q, A > 1.5 ? 2 : k0, w * 2.0 ); c = s.rgb; l = s.a; } else { c = vec3( 1.0, 0.60, 0.14 ); l = 0.0; } l = max( l, smoothstep( w * 2.4, 0.0, min( abs( r - 1.0 ), abs( r - 1.10 ) ) ) ); } for ( int i = - 1; i <= 1; i ++ ) { vec2 q2 = ( p - vec2( float( i ) * 0.29, A * 0.44 + ( i == 0 ? 0.66 : 0.52 ) ) ) / 0.15; float r2 = length( q2 ); if ( r2 < 1.0 && r > 1.10 ) { vec4 s = roundel( q2, i == 0 ? 0 : 1, w * 5.0 ); c = s.rgb; l = s.a; } if ( r > 1.10 ) l = max( l, smoothstep( w * 6.0, 0.0, abs( r2 - 1.0 ) ) ); } }
	return vec4( c, l );
}`)
      .replace('#include <map_fragment>', `
	vec3 gN = normalize( vNw ), dpx = dFdx( vP ), dpy = dFdy( vP ); vec2 dux = dFdx( vQ ), duy = dFdy( vQ ); vec3 glow = vec3( 0.0 ); float rough = 0.8, ao = 1.0, metal = 0.0; vec2 tn = vec2( 0.0 ); vec3 col = vec3( 0.5 ); float lay = floor( vL.x + 0.5 );
	float mac = texture2D( uWfxNoise, vec2( vP.x + vP.z * 0.7, vP.y ) * 0.013 ).r, mac2 = texture2D( uWfxNoise, vec2( vP.x - vP.z, vP.y * 1.3 ) * 0.047 + 0.3 ).g;
	if ( lay < 39.5 ) {
		vec4 a = textureGrad( tBA, vec3( vQ, lay ), dux, duy ), b = textureGrad( tBN, vec3( vQ, lay ), dux, duy ).agrb;
		col = a.rgb * vK.rgb; tn = b.xy * 2.0 - 1.0; rough = b.z; ao = b.w; if ( lay > 16.5 && lay < 17.5 ) metal = 0.8;
		float wth = vK.a; bool wood = ( lay > 6.5 && lay < 9.5 ) || ( lay > 17.5 && lay < 18.5 ); bool slate = lay > 9.5 && lay < 11.5;
		if ( lay > 19.5 ) { // trodden sand: raked arcs, scuffed hollows, damp and dark patches
			vec2 q = vP.xz; float n1 = texture2D( uWfxNoise, q * 0.11 ).r, n2 = texture2D( uWfxNoise, q * 0.37 + 0.2 ).g, n3 = texture2D( uWfxNoise, q * 0.93 + 0.6 ).r, e = 0.02; float s2 = texture2D( uWfxNoise, ( q + vec2( e, 0.0 ) ) * 0.93 + 0.6 ).r, s3 = texture2D( uWfxNoise, ( q + vec2( 0.0, e ) ) * 0.93 + 0.6 ).r;
			tn += vec2( n3 - s2, n3 - s3 ) * 6.0 * smoothstep( 0.35, 0.6, n2 ); col *= mix( vec3( 0.60, 0.56, 0.52 ), vec3( 1.12, 1.08, 1.0 ), smoothstep( 0.30, 0.62, n1 * 0.6 + n2 * 0.4 ) ) * ( 0.80 + 0.36 * n3 ); col *= 1.0 - 0.35 * uWfx.w;
		}
		if ( wth > 0.01 ) {
			// broad staining, rain streaks, lichen, and damp at the foot of the wall
			float steep = 1.0 - abs( gN.y ); float gd = vP.y - texelFetch( tGround, ivec2( clamp( vP.xz + 512.5, vec2( 0.0 ), vec2( ${GRID - 1}.0 ) ) ), 0 ).r;
			col *= mix( vec3( 0.74, 0.75, 0.74 ), vec3( 1.22, 1.17, 1.06 ), smoothstep( 0.28, 0.72, mac ) ) * ( 0.84 + 0.32 * mac2 );
			float st = texture2D( uWfxNoise, vec2( ( vP.x + vP.z ) * 0.21, vP.y * 0.012 + mac * 0.3 ) ).g, st2 = texture2D( uWfxNoise, vec2( ( vP.x - vP.z ) * 0.061, vP.y * 0.006 + 0.4 ) ).r;
			col *= mix( 1.0, 0.56 + 0.62 * smoothstep( 0.30, 0.62, st * 0.6 + st2 * 0.4 ), steep * wth * ( slate ? 0.35 : 0.85 ) );
			float foot = smoothstep( 3.4, 0.0, gd + ( mac2 - 0.5 ) * 3.0 ) * step( - 4.0, gd ); col = mix( col, col * vec3( 0.52, 0.55, 0.42 ), foot * 0.75 * wth );
			float mo = smoothstep( 0.52, 0.70, mac2 * 0.55 + mac * 0.30 + a.a * 0.12 + 0.20 * max( gN.y, 0.0 ) + 0.16 * foot + ( slate ? - 0.09 : wood ? - 0.13 : 0.0 ) ) * wth;
			vec3 mc = mix( vec3( 0.075, 0.088, 0.030 ), vec3( 0.19, 0.18, 0.085 ), mac ); col = mix( col, mc * ( 0.5 + a.a ), mo * ( slate ? 0.55 : 0.72 ) ); rough = mix( rough, 0.95, mo ); tn *= 1.0 - 0.4 * mo;
			if ( lay > 6.5 && lay < 8.5 ) { float g0 = dot( col, vec3( 0.33 ) ); col = mix( col, g0 * vec3( 1.06, 1.0, 0.92 ), 0.42 * smoothstep( 0.35, 0.7, mac2 * 0.6 + mac * 0.4 ) ); }
			float wet = uWfx.w * ( 0.55 + 0.45 * max( gN.y, 0.0 ) ); col *= 1.0 - 0.42 * wet; rough = mix( rough, rough * 0.42, wet );
			if ( slate ) rough = max( 0.42, rough * 0.92 );
		}
	} else if ( lay < 41.5 ) {
		// leaded glass: diamond panes, each at its own slight angle, with candle light behind
		vec2 g = vec2( vQ.x + vQ.y * 0.62, vQ.x - vQ.y * 0.62 ) * 5.2; vec2 id = floor( g ), f = fract( g ); float fw = max( fwidth( g.x ), fwidth( g.y ) ); vec2 e = min( f, 1.0 - f );
		float line = 1.0 - smoothstep( 0.05, 0.05 + fw * 1.4, min( e.x, e.y ) ); line *= 1.0 - smoothstep( 0.35, 1.1, fw ); float r1 = h21( id + vL.y * 37.0 ), r2 = h21( id * 1.7 + 9.0 );
		tn = ( vec2( r1, r2 ) - 0.5 ) * 0.10 * ( 1.0 - smoothstep( 0.2, 0.8, fw ) ); vec3 tint = vec3( 1.0, 0.53, 0.19 );
		if ( lay > 40.5 ) { float q = h21( floor( g * 0.5 ) + 3.0 ); tint = q < 0.30 ? vec3( 1.0, 0.52, 0.14 ) : q < 0.52 ? vec3( 0.85, 0.12, 0.07 ) : q < 0.74 ? vec3( 0.10, 0.28, 0.85 ) : q < 0.88 ? vec3( 0.12, 0.60, 0.30 ) : vec3( 0.95, 0.80, 0.50 ); tint = mix( tint, vec3( 0.95, 0.55, 0.24 ), smoothstep( 0.3, 1.2, fw ) * 0.6 ); }
		float vary = 0.5 + 0.6 * vL.y, day = 0.0;
		if ( lay > 40.5 && vL.y >= 1.0 ) { float A = vK.b * 4.0; vec2 q = vec2( vQ.x - 0.5, vQ.y * A ); vec4 s = stained( q, A, floor( vL.y ) - 1.0, max( fwidth( q.x ), fwidth( q.y ) ) ); tint = s.rgb * ( 0.82 + 0.36 * r1 ); line = s.a; vary = 0.8; }
		if ( vK.r > 1.5 ) { vec3 sk = wfxSky( normalize( vec3( - gN.x, 0.22, - gN.z ) ) ); day = dot( sk, vec3( 0.33 ) ); }
		float on = uLamp * step( 0.5, vK.g ) * ( 0.95 + 0.05 * sin( uWfxTime * ( 1.3 + vL.y ) + vL.y * 30.0 ) );
		glow = tint * ( 0.75 + 0.6 * r1 ) * vary * ( 0.55 + 0.45 * smoothstep( 0.0, 1.0, texture2D( uWfxNoise, vQ * 0.09 + vL.y ).r * 1.4 ) ) * 1.75 * on * ( 1.0 - line ); if ( vK.r > 1.5 ) glow = tint * ( day * 1.5 + 0.10 * uLamp ) * ( 0.8 + 0.4 * r1 ) * ( 1.0 - line );
		col = mix( lay > 40.5 ? tint * 0.10 + 0.015 : vec3( 0.045, 0.055, 0.060 ), vec3( 0.05 ), line ); rough = mix( 0.10 + 0.1 * r2, 0.6, line ); ao = 1.0;
	} else if ( lay < 42.5 ) { col = vK.rgb; glow = vK.rgb * vK.a * 8.0; rough = 0.6; }
	else if ( lay < 43.5 ) { // weathered copper
		float v = texture2D( uWfxNoise, vQ * vec2( 0.35, 0.06 ) ).g; col = mix( vec3( 0.13, 0.30, 0.25 ), vec3( 0.26, 0.45, 0.37 ), smoothstep( 0.3, 0.7, v * 0.6 + mac2 * 0.4 ) ); col = mix( col, vec3( 0.10, 0.075, 0.055 ), smoothstep( 0.60, 0.80, mac2 * 0.7 + v * 0.3 ) * 0.7 ); float q = abs( fract( vQ.x * 1.2 ) - 0.5 ); col *= 0.72 + 0.28 * smoothstep( 0.0, 0.06, 0.5 - q ); rough = 0.62; metal = 0.25; }
	else { col = vec3( 0.83, 0.57, 0.22 ) * ( 0.6 + 0.5 * mac2 ); rough = 0.34; metal = 1.0; }
	if ( vSp > 0.001 ) glow += col * vec3( 1.0, 0.52, 0.2 ) * vSp * uLamp * 3.0;
	diffuseColor.rgb = col;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( rough, 0.04, 1.0 );').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metal;')
      .replace('#include <normal_fragment_begin>', `float faceDirection = 1.0;
	vec3 wN = gN; { vec3 R1 = cross( dpy, gN ), R2 = cross( gN, dpx ); vec3 T = R1 * dux.x + R2 * duy.x, Bt = R1 * dux.y + R2 * duy.y; float dl = max( dot( T, T ), dot( Bt, Bt ) ); if ( dl > 0.0 ) { float im = inversesqrt( dl ) * sign( dot( dpx, R1 ) ); wN = normalize( gN + ( T * tn.x + Bt * tn.y ) * im * 1.15 ); } }
	vec3 normal = normalize( ( viewMatrix * vec4( wN, 0.0 ) ).xyz ); vec3 nonPerturbedNormal = normal;`)
      .replace('#include <normal_fragment_maps>', '').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += glow;')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= ao; reflectedLight.indirectSpecular *= ao; reflectedLight.directDiffuse *= 0.6 + 0.4 * ao;');
  };
  return m;
}

/** Visible distance of the three detail buckets. */
const VIS = { low: [900, 55, 22], medium: [1200, 90, 32], high: [2000, 150, 48], ultra: [2000, 230, 75] } as const;
interface Chunk { mesh: Mesh; d: number; c: Vector3; r: number; inside: boolean }
export class Statics {
  readonly group = new Group(); private chunks: Chunk[] = []; readonly material = stoneMaterial(); tris = 0;
  constructor(private q: QualityConfig, private mirror: number) {}
  /** Splits the buckets into cells so that culling works. */
  add(m: Mesher, cell = 48, inside = false): void {
    ([m.main, m.fine, m.tiny] as Bucket[]).forEach((b, lv) => {
      const cells = new Map<string, number[]>(); for (let i = 0; i < b.i.length; i += 3) { const a = b.i[i] * 3; const k = `${Math.floor(b.p[a] / cell)},${Math.floor(b.p[a + 2] / cell)}`; let l = cells.get(k); if (!l) cells.set(k, (l = [])); l.push(b.i[i], b.i[i + 1], b.i[i + 2]); }
      for (const idx of cells.values()) {
        const map = new Map<number, number>(), I: number[] = [], P: number[] = [], N: number[] = [], U: number[] = [], C: number[] = [], L: number[] = [];
        for (const v of idx) {
          let k = map.get(v);
          if (k === undefined) { k = map.size; map.set(v, k); P.push(b.p[v * 3], b.p[v * 3 + 1], b.p[v * 3 + 2]); N.push(b.n[v * 3] * 127, b.n[v * 3 + 1] * 127, b.n[v * 3 + 2] * 127, 0); U.push(b.uv[v * 2], b.uv[v * 2 + 1]); for (let q = 0; q < 3; q++) C.push(Math.min(255, b.c[v * 4 + q] * 127.5)); C.push(Math.min(255, b.c[v * 4 + 3] * 255)); L.push(b.l[v * 3], b.l[v * 3 + 1], b.l[v * 3 + 2]); }
          I.push(k);
        }
        const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(P, 3)); g.setAttribute('normal', new Int8BufferAttribute(N, 4, true)); g.setAttribute('uv', new Float32BufferAttribute(U, 2)); g.setAttribute('aCol', new Uint8BufferAttribute(C, 4, true)); g.setAttribute('aLay', packLay(L)); g.setIndex(new Uint32BufferAttribute(I, 1)); g.computeBoundingSphere(); this.tris += I.length / 3;
        gpuOnly(g); const mesh = new Mesh(g, this.material); mesh.castShadow = lv < 2; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.renderOrder = 5; mesh.name = `static${lv}`; if (lv === 0 && this.mirror >= 0 && !inside) mesh.layers.enable(this.mirror);
        const S = g.boundingSphere as Sphere; this.chunks.push({ mesh, d: VIS[this.q.level][lv], c: S.center, r: S.radius, inside }); this.group.add(mesh);
      }
    });
  }
  /** Meshes of a small mesher that is moved as a whole. */
  meshes(m: Mesher): Mesh[] {
    const out: Mesh[] = [];
    for (const b of [m.main, m.fine, m.tiny]) {
      if (!b.i.length) continue; const g = new BufferGeometry(), n = b.p.length / 3, C = new Uint8Array(n * 4), N = new Int8Array(n * 4); for (let i = 0; i < n; i++) { for (let q = 0; q < 3; q++) { C[i * 4 + q] = Math.min(255, b.c[i * 4 + q] * 127.5); N[i * 4 + q] = b.n[i * 3 + q] * 127; } C[i * 4 + 3] = Math.min(255, b.c[i * 4 + 3] * 255); }
      g.setAttribute('position', new Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new Int8BufferAttribute(N, 4, true)); g.setAttribute('uv', new Float32BufferAttribute(b.uv, 2)); g.setAttribute('aCol', new Uint8BufferAttribute(C, 4, true)); g.setAttribute('aLay', packLay(b.l)); g.setIndex(new Uint32BufferAttribute(b.i, 1)); g.computeBoundingSphere(); out.push(new Mesh(g, this.material));
    }
    return out;
  }
  update(cam: PerspectiveCamera, interior: boolean): void { for (const c of this.chunks) c.mesh.visible = c.inside === interior && cam.position.distanceTo(c.c) - c.r < c.d; }
}
