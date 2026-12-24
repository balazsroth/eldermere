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
  uSkyLut: { value: flat(120, 140, 160, 255) as Texture },
  /** World map 1024 m: r = height below which the sun is blocked by terrain, g = sky visibility under trees, b = canopy top, a = rock ambient occlusion */
  uWorldMap: { value: flat(0, 255, 0, 255) as Texture },
  /** Lamp light on the ground: rgb = light, a = lamp height. */
  uLampMap: { value: flat(0, 0, 0, 0) as Texture },
  /** Lamp map placement: xz of its corner, 1 / size, intensity. */
  uLampCfg: { value: new Vector4(-512, -512, 1 / 1024, 0) },
  uNoiseTex: { value: flat(128, 128, 128, 128) as Texture },
  /** Height fog: density at base, falloff per metre, base height, start distance. */
  uFogA: { value: new Vector4(0, 0.02, 0, 0) },
  /** Ground mist: density, falloff, base height, patchiness. */
  uFogB: { value: new Vector4(0, 0.3, 0, 0.5) },
  /** Fog light: multiplier of the sky colour, and a constant colour. */
  uFogSky: { value: new Vector4(1, 1, 1, 1) },
  uFogAdd: { value: new Color(0, 0, 0) },
  uFogSun: { value: new Color(0, 0, 0) },
  uSunDirW: { value: new Vector3(0, 1, 0) },
  /** Cloud shadow: drift xz, coverage, strength. */
  uCloudSh: { value: new Vector4(0, 0, 0.5, 0) },
  /** Rooms with their own ambient light: centre + cos yaw, half size + sin yaw, light colour + softness. */
  uRoomA: { value: arr(MAX_ROOMS, () => new Vector4(0, -9999, 0, 1)) },
  uRoomB: { value: arr(MAX_ROOMS, () => new Vector4(0, 0, 0, 0)) },
  uRoomC: { value: arr(MAX_ROOMS, () => new Vector4(0, 0, 0, 1)) },
  uAmbient: { value: new Vector4(1, 1, 1, 1) },
  uTime: { value: 0 },
} satisfies Record<string, IUniform>;

export const WFX_PARS = /* glsl */ `
#ifndef WFX_PARS
#define WFX_PARS
uniform vec4 uWfx;
uniform sampler2D uSkyLut;
uniform sampler2D uWorldMap;
uniform sampler2D uLampMap;
uniform sampler2D uNoiseTex;
uniform vec4 uLampCfg;
uniform vec4 uFogA;
uniform vec4 uFogB;
uniform vec4 uFogSky;
uniform vec3 uFogAdd;
uniform vec3 uFogSun;
uniform vec3 uSunDirW;
uniform vec4 uCloudSh;
uniform vec4 uRoomA[ ${MAX_ROOMS} ];
uniform vec4 uRoomB[ ${MAX_ROOMS} ];
uniform vec4 uRoomC[ ${MAX_ROOMS} ];
uniform vec4 uAmbient;
uniform float uTime;

vec2 wfxSkyUv( vec3 d ) {
	float el = asin( clamp( d.y, -1.0, 1.0 ) ) * 0.6366197723675814;
	return vec2( atan( d.z, d.x ) * 0.15915494309189535 + 0.5, 0.5 + 0.5 * sign( el ) * sqrt( abs( el ) ) );
}
vec3 wfxSky( vec3 d ) { return textureLod( uSkyLut, wfxSkyUv( d ), 0.0 ).rgb; }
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
	float od = wfxLayer( uFogA.x, uFogA.y, uFogA.z, cameraPosition.y, dir.y, max( 0.0, d - uFogA.w ) );
	float mist = 0.0;
	if ( uFogB.x > 1e-5 ) {
		float n = texture2D( uNoiseTex, P.xz * 0.0043 + vec2( uTime * 0.0021, uTime * 0.0013 ) ).r * 0.65
			+ texture2D( uNoiseTex, P.xz * 0.0171 - vec2( uTime * 0.0037, 0.0 ) ).g * 0.35;
		mist = wfxLayer( uFogB.x, uFogB.y, uFogB.z, cameraPosition.y, dir.y, max( 0.0, d - 6.0 ) );
		mist *= mix( 1.0, smoothstep( 0.3, 0.72, n ) * 2.0, uFogB.w );
	}
	float T = exp( - od - mist );
	vec3 sd = normalize( vec3( dir.x, max( dir.y, 0.0 ) * 0.7 + 0.055, dir.z ) );
	vec3 c = wfxSky( sd ) * uFogSky.rgb * uFogSky.w + uFogAdd;
	float mu = dot( dir, uSunDirW );
	float g = 0.72;
	c += uFogSun * ( 0.0795775 * ( 1.0 - g * g ) / pow( 1.0 + g * g - 2.0 * g * mu, 1.5 ) + 0.02 );
	return vec4( c, T );
}
#endif
`;

const FOG_FRAGMENT = /* glsl */ `
#ifdef USE_FOG
	#ifndef NO_WORLD_FX
	if ( uWfx.x > 0.5 ) {
		vec4 wf = wfxFogAt( vFogWorld );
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
	vec4 m = textureLod( uWorldMap, P.xz / 1024.0 + 0.5, 0.0 );
	float s = smoothstep( -4.0, 0.3, P.y - m.r );
	vec2 q = ( P.xz + uSunDirW.xz / max( uSunDirW.y, 0.2 ) * ( 420.0 - P.y ) ) * 0.00062 + uCloudSh.xy;
	float c = texture2D( uNoiseTex, q ).b * 0.7 + texture2D( uNoiseTex, q * 3.1 + 0.37 ).g * 0.3;
	return s * ( 1.0 - uCloudSh.w * smoothstep( 1.0 - uCloudSh.z, 1.22 - uCloudSh.z, c + 0.1 ) );
}
/** Occlusion of sky light by trees and terrain, room light, lamp light. */
void wfxAmbient( vec3 P, vec3 N, out float occ, out vec3 add ) {
	vec4 m = textureLod( uWorldMap, P.xz / 1024.0 + 0.5, 0.0 );
	float under = 1.0 - smoothstep( -5.0, 1.0, P.y - m.b );
	occ = mix( 1.0, m.g, under ) * m.a;
	add = vec3( 0.0 );
	if ( uLampCfg.w > 0.0 ) {
		vec2 uv = ( P.xz + N.xz * 0.7 - uLampCfg.xy ) * uLampCfg.z;
		if ( uv.x > 0.0 && uv.y > 0.0 && uv.x < 1.0 && uv.y < 1.0 ) {
			vec4 l = textureLod( uLampMap, uv, 0.0 );
			float h = P.y - l.a;
			float v = h > 0.0 ? exp( - h * h * 0.16 ) : exp( - h * h * 0.018 );
			add += l.rgb * v * uLampCfg.w * ( 0.55 + 0.45 * clamp( h > -0.3 ? 0.4 - N.y : 0.4 + N.y, 0.0, 1.0 ) );
		}
	}
	for ( int i = 0; i < ${MAX_ROOMS}; i ++ ) {
		if ( uRoomB[ i ].x <= 0.0 ) break;
		float r = wfxRoom( P, uRoomA[ i ], uRoomB[ i ], uRoomC[ i ].w );
		if ( r > 0.0 ) {
			occ *= 1.0 - 0.93 * r;
			add += uRoomC[ i ].rgb * r * ( 0.75 + 0.25 * N.y );
		}
	}
	if ( uWfx.y > 0.5 ) { occ = 0.0; add += uAmbient.rgb * ( 0.7 + 0.3 * N.y ); }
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
  C.fog_pars_vertex = `#ifdef USE_FOG\n varying float vFogDepth;\n varying vec3 vFogWorld;\n#endif\n`;
  C.fog_vertex = `#ifdef USE_FOG\n vFogDepth = - mvPosition.z;\n vFogWorld = ( vec4( mvPosition.xyz - viewMatrix[ 3 ].xyz, 0.0 ) * viewMatrix ).xyz;\n#endif\n`;
  C.fog_pars_fragment = `${C.fog_pars_fragment.replace('varying float vFogDepth;', 'varying float vFogDepth;\n varying vec3 vFogWorld;')}\n#if defined( USE_FOG ) && ! defined( NO_WORLD_FX )\n${WFX_PARS}\n#endif\n`;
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
