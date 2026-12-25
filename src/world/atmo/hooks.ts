/**
 * GLOBAL three.js hooks of the world module. Read this if a material looks odd.
 *
 * What: importing `src/world` calls `installWorldHooks()` once (idempotent). It
 *   1. replaces the ShaderChunks for fog, sun shadow cascades and ambient light, and
 *   2. turns `Material.prototype.onBeforeCompile` into an accessor that adds the shared world uniforms (`WFX`)
 *      after the material's own callback. `mat.onBeforeCompile = fn` keeps working, also the program cache key.
 * So every built-in lit material in the world scene (characters included) receives aerial fog, the cascaded sun
 * shadow, terrain, cloud and canopy shadows, lamp light at night and dark interiors, without any set-up.
 *
 * Safety: all effects are gated by `uWfx.x`, which is 1 only while the WORLD scene is being rendered
 *   (scene.onBeforeRender / onAfterRender). In any other scene (character preview, VFX, UI) the shaders behave
 *   exactly like stock three.js, also before `load()`: every uniform starts with a neutral value.
 * Opt out for one material: `material.userData.noWorldFx = true` before its first use.
 */
import { DataTexture, HalfFloatType, LinearFilter, Material, RGBAFormat, RepeatWrapping, ShaderChunk, UnsignedByteType, Vector2, Vector3, Vector4, Color, type IUniform, type Texture, type WebGLRenderer } from 'three';

function flat(r: number, g: number, b: number, a: number): DataTexture {
  const t = new DataTexture(new Uint8Array([r, g, b, a]), 1, 1, RGBAFormat, UnsignedByteType);
  t.magFilter = t.minFilter = LinearFilter; t.wrapS = t.wrapT = RepeatWrapping; t.needsUpdate = true;
  return t;
}
void HalfFloatType; void Vector2;

export const MAX_ROOMS = 8;
const arr = <T>(n: number, f: () => T): T[] => Array.from({ length: n }, f);

/** Uniform objects shared by reference with every material. */
export const WFX = {
  /** x: world scene active, y: crypt interior 0..1, z: night 0..1, w: wetness 0..1 */
  uWfx: { value: new Vector4(0, 0, 0, 0) },
  /** Sky radiance panorama without the sun disc: u azimuth, v elevation (square root spacing). */
  uWfxSkyLut: { value: flat(120, 140, 160, 255) as Texture },
  /** World map 1024 m: r = height below which the sun is blocked by terrain, g = sky visibility under trees, b = canopy top, a = rock ambient occlusion */
  uWfxWorldMap: { value: flat(0, 255, 0, 255) as Texture },
  /** Lamp light on the ground: rgb = light, a = lamp height. */
  uWfxLampMap: { value: flat(0, 0, 0, 0) as Texture },
  uWfxLampData: { value: flat(0, 0, 0, 0) as Texture },
  /** Lamp map placement: xz of its corner, 1 / size, intensity. */
  uWfxLampCfg: { value: new Vector4(0, 0, 0, 0) },
  uWfxNoise: { value: flat(128, 128, 128, 128) as Texture },
  /** Height fog: density at base, falloff per metre, base height, start distance. */
  uWfxFogA: { value: new Vector4(0, 0.02, 0, 0) },
  /** Ground mist: density, falloff, base height, patchiness. */
  uWfxFogB: { value: new Vector4(0, 0.3, 0, 0.5) },
  /** Fog light: multiplier of the sky colour, and a constant colour. */
  uWfxFogSky: { value: new Vector4(1, 1, 1, 1) },
  uWfxFogAdd: { value: new Color(0, 0, 0) },
  uWfxFogSun: { value: new Color(0, 0, 0) },
  uWfxSunDir: { value: new Vector3(0, 1, 0) },
  /** Cloud shadow: drift xz, coverage, strength. */
  uWfxCloud: { value: new Vector4(0, 0, 0.5, 0) },
  /** Rooms with their own ambient light: centre + cos yaw, half size + sin yaw, light colour + softness. */
  uWfxRoomA: { value: arr(MAX_ROOMS, () => new Vector4(0, -9999, 0, 1)) },
  uWfxRoomB: { value: arr(MAX_ROOMS, () => new Vector4(0, 0, 0, 0)) },
  uWfxRoomC: { value: arr(MAX_ROOMS, () => new Vector4(0, 0, 0, 1)) },
  uWfxAmbient: { value: new Vector4(0, 0, 0, 1) },
  uWfxTime: { value: 0 },
} satisfies Record<string, IUniform>;

export const WFX_PARS = /* glsl */ `
#ifndef WFX_PARS
#define WFX_PARS
uniform vec4 uWfx;
uniform sampler2D uWfxSkyLut;
uniform sampler2D uWfxWorldMap;
uniform sampler2D uWfxLampMap;
uniform highp sampler2D uWfxLampData;
uniform sampler2D uWfxNoise;
uniform vec4 uWfxLampCfg;
uniform vec4 uWfxFogA;
uniform vec4 uWfxFogB;
uniform vec4 uWfxFogSky;
uniform vec3 uWfxFogAdd;
uniform vec3 uWfxFogSun;
uniform vec3 uWfxSunDir;
uniform vec4 uWfxCloud;
uniform vec4 uWfxRoomA[ ${MAX_ROOMS} ];
uniform vec4 uWfxRoomB[ ${MAX_ROOMS} ];
uniform vec4 uWfxRoomC[ ${MAX_ROOMS} ];
uniform vec4 uWfxAmbient;
uniform float uWfxTime;

vec2 wfxSkyUv( vec3 d ) {
	float el = asin( clamp( d.y, -1.0, 1.0 ) ) * 0.6366197723675814;
	return vec2( atan( d.z, d.x ) * 0.15915494309189535 + 0.5, 0.5 + 0.5 * sign( el ) * sqrt( abs( el ) ) );
}
vec3 wfxSky( vec3 d ) { return textureLod( uWfxSkyLut, wfxSkyUv( d ), 0.0 ).rgb; }
vec3 wfxToWorld( vec3 viewPos ) { return ( vec4( viewPos - viewMatrix[ 3 ].xyz, 0.0 ) * viewMatrix ).xyz; }

/** Share of a room box that holds p, 0..1, with a soft border. */
float wfxRoom( vec3 p, vec4 a, vec4 b, float soft ) {
	vec3 d = p - a.xyz;
	d = abs( vec3( d.x * a.w - d.z * b.w, d.y, d.x * b.w + d.z * a.w ) ) - b.xyz;
	return 1.0 - smoothstep( -soft, 0.0, max( d.x, max( d.y, d.z ) ) );
}
/** Optical depth of an exponential layer along a ray. */
float wfxLayer( float density, float fall, float base, float camY, float dirY, float d ) {
	float a = density * exp( clamp( - ( camY - base ) * fall, -20.0, 3.0 ) );
	float k = dirY * fall * d;
	return a * d * ( abs( k ) < 1e-3 ? 1.0 - 0.5 * k : ( 1.0 - exp( - clamp( k, -12.0, 30.0 ) ) ) / k );
}
vec4 wfxFogAt( vec3 P ) {
	vec3 V = P - cameraPosition;
	float d = length( V );
	vec3 dir = V / max( d, 1e-4 );
	float od = wfxLayer( uWfxFogA.x, uWfxFogA.y, uWfxFogA.z, cameraPosition.y, dir.y, max( 0.0, d - uWfxFogA.w ) );
	float mist = 0.0;
	if ( uWfxFogB.x > 1e-5 ) {
		float n = texture2D( uWfxNoise, P.xz * 0.0043 + vec2( uWfxTime * 0.0021, uWfxTime * 0.0013 ) ).r * 0.65
			+ texture2D( uWfxNoise, P.xz * 0.0171 - vec2( uWfxTime * 0.0037, 0.0 ) ).g * 0.35;
		mist = wfxLayer( uWfxFogB.x, uWfxFogB.y, uWfxFogB.z, cameraPosition.y, dir.y, max( 0.0, d - 6.0 ) );
		mist *= mix( 1.0, smoothstep( 0.3, 0.72, n ) * 2.0, uWfxFogB.w );
	}
	if ( uWfx.y < 0.5 ) od += max( 0.0, d - 5.0 ) * ( 0.0012 + 0.0058 * uWfx.z ) * ( 1.0 - textureLod( uWfxWorldMap, P.xz / 1024.0 + 0.5, 3.0 ).g ) * smoothstep( 30.0, 4.0, P.y - textureLod( uWfxWorldMap, P.xz / 1024.0 + 0.5, 0.0 ).b ); // air between the trees
	float T = exp( - od - mist );
	vec3 sd = normalize( vec3( dir.x, max( dir.y, 0.0 ) * 0.7 + 0.055, dir.z ) );
	vec3 c = wfxSky( sd ) * uWfxFogSky.rgb * uWfxFogSky.w + uWfxFogAdd;
	float mu = dot( dir, uWfxSunDir );
	float g = 0.72;
	c += uWfxFogSun * ( 0.0795775 * ( 1.0 - g * g ) / pow( 1.0 + g * g - 2.0 * g * mu, 1.5 ) + 0.02 );
	return vec4( c, T );
}
#endif
`;

const FOG_FRAGMENT = /* glsl */ `
#ifdef USE_FOG
	#ifndef NO_WORLD_FX
	if ( uWfx.x > 0.5 ) {
		vec4 wf = wfxFogAt( vWfxWorld );
		gl_FragColor.rgb = mix( wf.rgb, gl_FragColor.rgb, wf.a );
	} else
	#endif
	{
		#ifdef FOG_EXP2
			float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
		#else
			float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
		#endif
		gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
	}
#endif
`;

const LIGHT_PARS = /* glsl */ `
#ifndef NO_WORLD_FX
${WFX_PARS}
#ifndef WFX_LIGHT
#define WFX_LIGHT
/** Shadow of mountains and clouds on the sun, 0..1. */
float wfxSunOcclusion( vec3 P ) {
	if ( uWfx.y > 0.5 ) return 0.0;
	vec4 m = textureLod( uWfxWorldMap, P.xz / 1024.0 + 0.5, 0.0 );
	float s = smoothstep( -4.0, 0.3, P.y - m.r );
	vec2 q = ( P.xz + uWfxSunDir.xz / max( uWfxSunDir.y, 0.2 ) * ( 420.0 - P.y ) ) * 0.00062 + uWfxCloud.xy;
	float c = texture2D( uWfxNoise, q ).b * 0.7 + texture2D( uWfxNoise, q * 3.1 + 0.37 ).g * 0.3;
	return s * ( 1.0 - uWfxCloud.w * smoothstep( 1.0 - uWfxCloud.z, 1.22 - uWfxCloud.z, c + 0.1 ) );
}
/** Occlusion of sky light by trees and terrain, room light, lamp light. */
void wfxAmbient( vec3 P, vec3 N, out float occ, out vec3 add ) {
	vec4 m = textureLod( uWfxWorldMap, P.xz / 1024.0 + 0.5, 0.0 );
	float under = 1.0 - smoothstep( -5.0, 1.0, P.y - m.b );
	occ = mix( 1.0, m.g, under ) * m.a;
	add = vec3( 0.0 );
	#ifndef WFX_NO_LAMPS
	if ( uWfxLampCfg.w > 0.0 ) { // up to four lamps per 4 m cell; x: 1 once the grid exists, y: first row of the crypt half
		ivec2 c = ivec2( floor( ( P.xz + N.xz * 0.1 + 512.0 ) * 0.25 ) ); int row = uWfx.y > 0.5 ? 2 : 0;
		if ( uWfxLampCfg.x > 0.5 && c.x >= 0 && c.y >= 0 && c.x < 256 && c.y < 256 ) {
			vec4 ids = texelFetch( uWfxLampMap, ivec2( c.x, c.y + row * 128 ), 0 ) * 255.0;
			for ( int i = 0; i < 4; i ++ ) {
				int k = int( ids[ i ] + 0.5 ); if ( k == 0 ) break;
				vec4 a = texelFetch( uWfxLampData, ivec2( k, row ), 0 ), b = texelFetch( uWfxLampData, ivec2( k, row + 1 ), 0 );
				vec3 L = a.xyz - P; float d2 = dot( L, L ), w = max( 0.0, 1.0 - d2 / ( a.w * a.w ) );
				add += b.rgb * max( uWfxLampCfg.w, b.a ) * w * w / ( d2 + 0.5 ) * max( 0.0, dot( N, L ) / sqrt( d2 + 0.01 ) * 0.85 + 0.15 ) * ( 0.93 + 0.07 * sin( uWfxTime * 9.0 + float( k ) * 2.4 ) * sin( uWfxTime * 5.3 + float( k ) ) );
			}
		}
	}
	#endif
	for ( int i = 0; i < ${MAX_ROOMS}; i ++ ) {
		if ( uWfxRoomB[ i ].x <= 0.0 ) break;
		float r = wfxRoom( P, uWfxRoomA[ i ], uWfxRoomB[ i ], uWfxRoomC[ i ].w );
		if ( r > 0.0 ) {
			occ *= 1.0 - 0.80 * r;
			add += uWfxRoomC[ i ].rgb * r * ( 0.75 + 0.25 * N.y ) * ( 1.9 - 0.9 * uWfx.z ); // by day the windows help
		}
	}
	vec3 near = P - cameraPosition; float eye = exp( - dot( near, near ) / 520.0 ); // used to the dark: what stands close reads better
	if ( uWfx.y > 0.5 ) { occ = 0.0; add = add * 1.9 + uWfxAmbient.rgb * ( 0.7 + 0.3 * N.y ) * ( 0.75 + 0.85 * eye ); }
	else add += uWfxAmbient.rgb * mix( occ, max( occ, 0.86 ), uWfx.z * step( 0.1, occ ) ) * ( 0.62 + 0.38 * N.y ) * ( 1.0 + uWfx.z * eye ); // cool fill of the open sky at dusk
}
#endif
#endif
`;

const AMBIENT = /* glsl */ `
#if defined( RE_IndirectDiffuse ) && ! defined( NO_WORLD_FX )
	if ( uWfx.x > 0.5 ) {
		float wfxOcc; vec3 wfxAdd;
		vec3 wfxP = wfxToWorld( geometryPosition );
		wfxAmbient( wfxP, normalize( ( vec4( geometryNormal, 0.0 ) * viewMatrix ).xyz ), wfxOcc, wfxAdd );
		#if defined( USE_ENVMAP )
			iblIrradiance *= wfxOcc;
		#endif
		#if defined( RE_IndirectSpecular )
			radiance *= wfxOcc;
			radiance += wfxAdd * 0.12;
		#endif
		irradiance = irradiance * wfxOcc + wfxAdd;
	}
#endif
`;

function must(src: string, find: string, to: string): string {
  if (!src.includes(find)) { console.warn('[world] three.js shader chunk changed, hook skipped:', find.slice(0, 60)); return src; }
  return src.replace(find, to);
}

const KEY = Symbol.for('eldermere.worldHooks');

export function installWorldHooks(): void {
  const g = globalThis as unknown as Record<symbol, boolean>;
  if (g[KEY]) return;
  g[KEY] = true;

  const C = ShaderChunk as unknown as Record<string, string>;
  C.fog_pars_vertex = `#ifdef USE_FOG\n varying float vFogDepth;\n varying vec3 vWfxWorld;\n#endif\n`;
  C.fog_vertex = `#ifdef USE_FOG\n vFogDepth = - mvPosition.z;\n vWfxWorld = ( vec4( mvPosition.xyz - viewMatrix[ 3 ].xyz, 0.0 ) * viewMatrix ).xyz;\n#endif\n`;
  C.fog_pars_fragment = `${C.fog_pars_fragment.replace('varying float vFogDepth;', 'varying float vFogDepth;\n varying vec3 vWfxWorld;')}\n#if defined( USE_FOG ) && ! defined( NO_WORLD_FX )\n${WFX_PARS}\n#endif\n`;
  C.fog_fragment = FOG_FRAGMENT;
  C.lights_pars_begin = LIGHT_PARS + C.lights_pars_begin;
  C.lights_fragment_maps += AMBIENT;

  // four cascades in one atlas, normal offset in proportion to the texel size of the cascade
  let s = C.shadowmap_pars_fragment;
  s = must(s, '#define SUN_LIGHT_CASCADES 2', '#define SUN_LIGHT_CASCADES 4');
  s = must(s, 'vec4 shadowWorldPosition = vec4( vSunShadowWorldPosition.xyz + vSunShadowWorldNormal * sunLightShadow.shadowNormalBias, 1.0 );', '');
  s = must(s, 'sunShadowMatrix[ cascadeOffset + i ] * shadowWorldPosition', 'sunShadowMatrix[ cascadeOffset + i ] * vec4( vSunShadowWorldPosition.xyz + vSunShadowWorldNormal * ( sunLightShadow.shadowNormalBias * cascade.w ), 1.0 )');
  C.shadowmap_pars_fragment = s;
  C.lights_fragment_begin = must(C.lights_fragment_begin, 'getSunLightInfo( sunLight, directLight );',
    `getSunLightInfo( sunLight, directLight );
		#ifndef NO_WORLD_FX
		if ( uWfx.x > 0.5 ) directLight.color *= wfxSunOcclusion( wfxToWorld( geometryPosition ) );
		#endif`);

  // accessor on the prototype: own callbacks run first, then the shared uniforms are added
  const own = new WeakMap<Material, (shader: any, renderer: WebGLRenderer) => void>();
  const wrapped = new WeakMap<Material, (shader: any, renderer: WebGLRenderer) => void>();
  Object.defineProperty(Material.prototype, 'onBeforeCompile', {
    configurable: true,
    get(this: Material) {
      let w = wrapped.get(this);
      if (!w) {
        w = (shader, renderer) => {
          own.get(this)?.call(this, shader, renderer);
          if (this.userData?.noWorldFx) {
            shader.fragmentShader = '#define NO_WORLD_FX\n' + shader.fragmentShader;
            shader.vertexShader = '#define NO_WORLD_FX\n' + shader.vertexShader;
          } else for (const k in WFX) shader.uniforms[k] = (WFX as Record<string, IUniform>)[k];
        };
        wrapped.set(this, w);
      }
      return w;
    },
    set(this: Material, fn: (shader: any, renderer: WebGLRenderer) => void) { own.set(this, fn); },
  });
  Material.prototype.customProgramCacheKey = function (this: Material) {
    return (own.get(this)?.toString() ?? '') + (this.userData?.noWorldFx ? '|plain' : '');
  };
}
installWorldHooks();
