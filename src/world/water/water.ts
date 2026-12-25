/** The mere, the stream and the fall. Refraction copies the colour and depth that are already on screen. */
import {
  BufferAttribute, BufferGeometry, Color, DataTexture, DepthFormat, DepthTexture, DoubleSide, FloatType, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, NearestFilter, NormalBlending, PerspectiveCamera, Plane, PlaneGeometry, RGBAFormat, RepeatWrapping, ShaderMaterial, UnsignedIntType, Vector2, Vector3, Vector4, WebGLRenderTarget,
  type Scene, type Texture, type WebGLRenderer,
} from 'three';
import type { QualityConfig } from '../../core/contracts';
import { WFX, WFX_PARS } from '../atmo/hooks';
import type { Atmosphere } from '../atmo/atmosphere';
import { renderTo } from '../core/gpu';
import { noise2, rng, smooth } from '../core/noise';
import { FALL } from '../layout/layout';
import { heightAt, terrain } from '../terrain/height';

/** Objects on this layer appear in the planar reflection. */
export const REFLECT_LAYER = 30;

function waveTexture(): DataTexture {
  const n = 256, R = rng(77), H = new Float32Array(n * n), waves: [number, number, number, number][] = [];
  for (let i = 0; i < 46; i++) {
    const k = 2 + Math.floor(Math.pow(R(), 1.7) * 26), a = (R() - 0.5) * 2.3 + 0.6; const kx = Math.round(k * Math.cos(a)), ky = Math.round(k * Math.sin(a));
    waves.push([kx, ky, R() * 6.283, 1 / Math.pow(Math.max(1, Math.hypot(kx, ky)), 1.25)]);
  }
  const TAU = 6.283185 / n;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let h = 0; for (const w of waves) { const s = 0.5 + 0.5 * Math.sin((w[0] * i + w[1] * j) * TAU + w[2]); h += w[3] * (1 - Math.pow(1 - s, 1.4)); } H[j * n + i] = h; }
  const d = new Uint8Array(n * n * 4); let lo = 1e9, hi = -1e9; for (const h of H) { lo = Math.min(lo, h); hi = Math.max(hi, h); }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i, dx = H[j * n + ((i + 1) % n)] - H[j * n + ((i + n - 1) % n)], dy = H[((j + 1) % n) * n + i] - H[((j + n - 1) % n) * n + i];
    d[k * 4] = Math.max(0, Math.min(255, 127.5 - dx * 420)); d[k * 4 + 1] = Math.max(0, Math.min(255, 127.5 - dy * 420)); d[k * 4 + 2] = (255 * (H[k] - lo)) / (hi - lo); d[k * 4 + 3] = 255;
  }
  const t = new DataTexture(d, n, n, RGBAFormat); t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

const VERT = /* glsl */ `
varying vec3 vW; varying vec4 vClip;
#ifdef STREAM
attribute vec2 aFlow; varying vec2 vUv2; varying vec2 vFlow; varying vec3 vNg;
#endif
void main() {
	vec4 w = modelMatrix * vec4( position, 1.0 ); vW = w.xyz;
	#ifdef STREAM
		vUv2 = uv; vFlow = aFlow; vNg = normal;
	#endif
	vClip = projectionMatrix * viewMatrix * w; gl_Position = vClip;
}`;
const FRAG = /* glsl */ `
${WFX_PARS}
varying vec3 vW; varying vec4 vClip;
uniform sampler2D tWave, tScene, tDepth, tRefl, tH, tClouds; uniform mat4 uReflM; uniform vec4 uHas; // refraction, planar, march, clouds
uniform vec2 uNF; uniform vec3 uLight, uAmb; uniform float uRain, uWind, uSparkle; uniform vec3 uGlow; uniform float uFlash;
#ifdef STREAM
varying vec2 vUv2; varying vec2 vFlow; varying vec3 vNg;
#endif
float viewZ( float d ) { return uNF.x * uNF.y / ( uNF.y - d * ( uNF.y - uNF.x ) ); }
vec4 cloudAt( vec3 d ) { float k = 1.0 / ( 1.0 + max( d.y, 0.0 ) ); return textureLod( tClouds, d.xz * k * 0.5 + 0.5, 0.0 ); }
float hash12( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
vec2 ripples( vec2 p ) {
	vec2 g = vec2( 0.0 );
	for ( int o = 0; o < 2; o ++ ) {
		vec2 q = p * ( o == 0 ? 1.7 : 2.9 ) + float( o ) * 7.3, c = floor( q );
		float h = hash12( c ), t = fract( uWfxTime * ( 0.9 + 0.5 * h ) + h * 9.0 );
		vec2 r = fract( q ) - 0.5 - ( vec2( hash12( c + 3.0 ), hash12( c + 5.0 ) ) - 0.5 ) * 0.5; float l = length( r );
		float w = sin( ( l - t * 0.42 ) * 62.0 ) * smoothstep( 0.075, 0.0, abs( l - t * 0.42 ) ) * ( 1.0 - t ) * step( h, uRain * 0.95 );
		g += r / max( l, 1e-3 ) * w;
	}
	return g;
}
vec3 skyRefl( vec3 R ) {
	R.y = max( R.y, 0.012 ); vec3 c = wfxSky( normalize( R ) );
	vec4 cl = cloudAt( normalize( R ) ); c = mix( c, c * cl.a + cl.rgb, uHas.w );
	#if MARCH > 0
	// hills and mountains by marching the height map
	float t = 6.0; bool hit = false; vec3 p = vW;
	for ( int i = 0; i < MARCH; i ++ ) { p = vW + R * t; vec2 u = ( p.xz + 512.5 ) / 1025.0; if ( u.x < 0.0 || u.y < 0.0 || u.x > 1.0 || u.y > 1.0 ) break; if ( texture2D( tH, u ).r + 5.0 * step( 1.5, texture2D( tH, u ).r ) > p.y ) { hit = true; break; } t *= 1.26; }
	if ( hit ) { float up = smoothstep( 40.0, 130.0, p.y ); vec3 g = mix( vec3( 0.045, 0.062, 0.030 ), vec3( 0.16, 0.155, 0.15 ), up ) * ( uAmb * 2.4 + uLight * 0.22 ); float d = distance( p, cameraPosition ); vec4 f = wfxFogAt( p ); c = mix( f.rgb, g, f.a ); }
	#endif
	return c;
}
void main() {
	vec3 V = cameraPosition - vW; float dist = length( V ); V /= dist;
	float bed = texture2D( tH, ( vW.xz + 512.5 ) / 1025.0 ).r; float vd = vW.y - bed;
	vec2 n = vec2( 0.0 ); float crest;
	#ifdef STREAM
		if ( vd < -0.25 ) discard;
		vec2 f = vec2( vUv2.x * vFlow.y, vUv2.y ); float sp = vFlow.x;
		vec3 a = texture2D( tWave, f * vec2( 0.30, 0.16 ) - vec2( 0.0, uWfxTime * sp * 0.16 ) ).xyz, b = texture2D( tWave, f * vec2( 0.62, 0.35 ) - vec2( 0.03 * uWfxTime, uWfxTime * sp * 0.35 ) ).xyz;
		n = ( a.xy + b.xy - 1.0 ) * ( 0.35 + 0.22 * sp ); crest = a.z * 0.6 + b.z * 0.4;
	#else
		float wnd = 0.35 + 0.85 * uWind; vec2 p = vW.xz;
		vec3 a = texture2D( tWave, p * 0.0151 + uWfxTime * vec2( 0.0062, 0.0031 ) ).xyz, b = texture2D( tWave, p.yx * 0.0463 + uWfxTime * vec2( -0.0101, 0.0127 ) ).xyz, c = texture2D( tWave, p * 0.171 + uWfxTime * vec2( 0.031, -0.022 ) ).xyz, d = texture2D( tWave, p.yx * 0.53 - uWfxTime * vec2( 0.052, 0.047 ) ).xyz;
		float nearK = exp( - dist * 0.03 ), midK = exp( - dist * 0.008 );
		// calm streaks and rough patches
		float patchy = 0.45 + 0.9 * smoothstep( 0.35, 0.7, texture2D( uWfxNoise, p * 0.0032 + uWfxTime * 0.0011 ).r );
		n = ( ( a.xy - 0.5 ) * 0.42 + ( b.xy - 0.5 ) * 0.42 * midK + ( c.xy - 0.5 ) * 0.40 * midK + ( d.xy - 0.5 ) * 0.34 * nearK ) * wnd * patchy; crest = a.z * 0.4 + b.z * 0.35 + c.z * 0.25;
		n *= smoothstep( -0.05, 0.9, vd ) * 0.75 + 0.25;
	#endif
	if ( uRain > 0.01 ) n += ripples( vW.xz ) * 0.22 * exp( - dist * 0.045 );
	vec3 N = normalize( vec3( n.x, 1.0, n.y ) );
	#ifdef STREAM
		N = normalize( vNg + vec3( n.x, 0.0, n.y ) );
	#endif
	if ( ! gl_FrontFacing ) N = - N;
	float NV = max( dot( N, V ), 0.02 );
	float F = 0.02 + 0.98 * pow( 1.0 - NV, 5.0 ); F = min( F, 0.94 );
	vec2 suv = vClip.xy / vClip.w * 0.5 + 0.5;
	// what lies below
	float path = vd / max( V.y, 0.14 ); vec3 below = vec3( 0.0 ); float edge = vd;
	if ( uHas.x > 0.5 ) {
		float z0 = viewZ( gl_FragCoord.z ); vec2 off = n * ( 0.16 * clamp( vd * 0.9, 0.0, 1.0 ) ) * min( 1.0, 9.0 / z0 + 0.10 );
		float z1 = viewZ( texture2D( tDepth, clamp( suv + off, 0.001, 0.999 ) ).r );
		if ( z1 < z0 ) { off = vec2( 0.0 ); z1 = viewZ( texture2D( tDepth, suv ).r ); }
		vec2 ru = clamp( suv + off, 0.001, 0.999 ); below = texture2D( tScene, ru ).rgb; path = max( 0.0, ( z1 - z0 ) * dist / z0 );
		edge = min( vd, max( 0.0, viewZ( texture2D( tDepth, suv ).r ) - z0 ) * dist / z0 * max( V.y, 0.25 ) * 1.4 );
	}
	vec3 T = exp( - vec3( 0.34, 0.098, 0.088 ) * path * WATERK );
	float sunUp = max( uWfxSunDir.y, 0.0 );
	vec3 scat = ( uAmb * 2.2 + uLight * sunUp * 0.30 ) * vec3( 0.010, 0.040, 0.043 );
	// light through wave crests against the sun
	scat += uLight * vec3( 0.006, 0.040, 0.030 ) * pow( clamp( dot( - V, uWfxSunDir ) * 0.5 + 0.5, 0.0, 1.0 ), 3.0 ) * smoothstep( 0.45, 0.95, crest );
	scat += uGlow * exp( - 0.0011 * dot( vW.xz - vec2( 8.0, 70.0 ), vW.xz - vec2( 8.0, 70.0 ) ) );
	vec3 col = below * T + scat * ( 1.0 - T );
	// mirror
	vec3 R = reflect( - V, N ); vec3 refl;
	if ( uHas.y > 0.5 ) {
		vec4 rc = uReflM * vec4( vW, 1.0 ); vec2 ru = rc.xy / rc.w + n * 0.075 * min( 1.0, 14.0 / dist + 0.14 ); vec4 q = texture2D( tRefl, clamp( ru, 0.002, 0.998 ) ); refl = q.rgb;
	} else refl = skyRefl( R );
	col = mix( col, refl, F );
	// sun glitter
	vec3 H = normalize( V + uWfxSunDir ); float nh = max( dot( N, H ), 0.0 ); float rough = 0.045 + 0.05 * uWind + dist * 0.00010; float a2 = rough * rough; a2 *= a2 * 40.0; a2 = clamp( a2, 2e-5, 0.02 );
	float D = a2 / ( 3.14159 * pow( nh * nh * ( a2 - 1.0 ) + 1.0, 2.0 ) ); float so = 1.0;
	{ vec4 m = textureLod( uWfxWorldMap, vW.xz / 1024.0 + 0.5, 0.0 ); so = smoothstep( -4.0, 0.3, vW.y - m.r ); }
	col += uLight * so * min( D * ( 0.02 + 0.98 * pow( 1.0 - max( dot( V, H ), 0.0 ), 5.0 ) ) * 0.25 / max( NV, 0.25 ), 14.0 );
	// foam
	float foam = 0.0; float fn = texture2D( uWfxNoise, vW.xz * 0.23 + n * 0.2 ).g, fn2 = texture2D( uWfxNoise, vW.xz * 0.61 - uWfxTime * 0.01 ).r;
	#ifdef STREAM
		foam = smoothstep( 0.60, 0.95, crest * 0.55 + fn * 0.35 + 0.18 * vFlow.x * 0.5 - 0.10 ) * smoothstep( 0.6, 2.4, vFlow.x ) + smoothstep( 0.22, 0.0, edge ) * 0.5 * smoothstep( 0.35, 0.6, fn2 );
		foam += smoothstep( 7.5, 1.0, distance( vW.xz, vec2( ${FALL.x.toFixed(1)}, ${(FALL.z + 7).toFixed(1)} ) ) ) * smoothstep( 0.25, 0.65, fn2 + 0.3 * crest );
	#else
		float w1 = sin( edge * 9.0 + uWfxTime * 1.1 + fn * 5.0 + texture2D( uWfxNoise, vW.xz * 0.02 ).r * 9.0 );
		foam = smoothstep( 0.55, 0.0, edge ) * smoothstep( 0.25, 0.95, w1 * 0.5 + 0.5 ) * smoothstep( 0.42, 0.62, fn2 ) * 0.75 + smoothstep( 0.10, 0.0, edge ) * smoothstep( 0.3, 0.5, fn ) * 0.7;
		foam += smoothstep( 0.72, 0.95, crest ) * smoothstep( 0.6, 1.0, uWind ) * smoothstep( 0.5, 0.7, fn2 ) * 0.4;
	#endif
	foam = clamp( foam, 0.0, 1.0 );
	col = mix( col, ( uAmb * 3.0 + uLight * ( 0.2 + 0.8 * sunUp ) * so ) * 0.24, foam * 0.8 );
	col += uFlash * vec3( 0.05, 0.06, 0.09 );
	vec4 fg = wfxFogAt( vW ); col = mix( fg.rgb, col, fg.a );
	float alpha = 1.0;
	if ( uHas.x < 0.5 ) { float k = 1.0 - dot( T, vec3( 0.2, 0.45, 0.35 ) ); alpha = clamp( max( max( k, F ), foam ), 0.0, 1.0 ); }
	else alpha = smoothstep( 0.0, 0.05, edge );
	gl_FragColor = vec4( col, alpha );
}`;

const FALL_F = /* glsl */ `
${WFX_PARS}
varying vec3 vW; varying vec4 vClip; varying vec2 vUv2; varying vec2 vFlow; varying vec3 vNg;
uniform vec3 uLight, uAmb; uniform float uLayer;
void main() {
	float y = vUv2.y; float t = uWfxTime * ( 0.55 + 0.1 * uLayer );
	vec2 q = vec2( vUv2.x * 1.25 + uLayer * 0.37, sqrt( y + 0.02 ) * 1.9 - t );
	float a = texture2D( uWfxNoise, q * vec2( 1.0, 0.33 ) ).r, b = texture2D( uWfxNoise, q * vec2( 3.1, 0.55 ) + 0.3 ).g, c = texture2D( uWfxNoise, q * vec2( 6.5, 1.6 ) - 0.2 ).g;
	float s = a * 0.45 + b * 0.35 + c * 0.2;
	float rim = abs( vUv2.x * 2.0 - 1.0 ) + ( a - 0.5 ) * 0.55 + ( b - 0.5 ) * 0.40 + 0.10 * sin( y * 9.0 + uLayer * 2.0 ); float edge = smoothstep( 1.02, 0.34, rim );
	float al = smoothstep( 0.36 + 0.20 * y, 0.66, s + 0.17 * edge ) * smoothstep( 0.0, 0.50, edge ) * smoothstep( 1.0, 0.90, abs( vUv2.x * 2.0 - 1.0 ) ) * smoothstep( 0.0, 0.02, y );
	al *= 1.0 - 0.35 * smoothstep( 0.85, 1.0, y );
	vec4 m = textureLod( uWfxWorldMap, vW.xz / 1024.0 + 0.5, 0.0 ); float so = smoothstep( -4.0, 0.3, vW.y - m.r );
	vec3 V = normalize( cameraPosition - vW ); float back = pow( clamp( dot( - V, uWfxSunDir ), 0.0, 1.0 ), 4.0 );
	vec3 col = mix( vec3( 0.20, 0.31, 0.35 ), vec3( 0.88, 0.92, 0.94 ), smoothstep( 0.40, 0.80, s + y * 0.12 + 0.25 * ( c - 0.5 ) ) ) * ( uAmb * 2.3 + uLight * so * ( 0.22 + 0.9 * back ) ) * 0.40;
	vec4 fg = wfxFogAt( vW ); col = mix( fg.rgb, col, fg.a );
	gl_FragColor = vec4( col, al * 0.93 );
}`;

export class Water {
  readonly group: Mesh[] = [];
  readonly lake: Mesh; private uniforms: Record<string, { value: any }>;
  private copy: WebGLRenderTarget | null = null; private copyBad = false; private copyFrame = -1; private frame = 0;
  private refl: WebGLRenderTarget | null = null; private mirror = new PerspectiveCamera();
  reflectionsOn: boolean; onReflect: ((cam: PerspectiveCamera) => void) | null = null; onReflectDone: (() => void) | null = null;

  constructor(private r: WebGLRenderer, private scene: Scene, private q: QualityConfig, private at: Atmosphere) {
    const blank = new DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); blank.needsUpdate = true;
    this.reflectionsOn = q.reflections === 'planar';
    this.uniforms = {
      ...WFX, tWave: { value: waveTexture() }, tScene: { value: blank }, tDepth: { value: blank }, tRefl: { value: blank }, tH: { value: at.heightTex }, tClouds: { value: at.sky.clouds.texture },
      uReflM: { value: new Matrix4() }, uHas: { value: new Vector4(0, 0, 0, 1) }, uNF: { value: new Vector2(0.1, 4000) }, uLight: { value: at.info.sunColor }, uAmb: { value: at.info.ambient },
      uRain: { value: 0 }, uWind: { value: 0.3 }, uSparkle: { value: 1 }, uGlow: { value: new Color(0, 0, 0) }, uFlash: { value: 0 },
    };
    const mat = new ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: this.uniforms, defines: { MARCH: q.reflections === 'none' ? 0 : q.level === 'low' ? 9 : 16, WATERK: '1.0' }, transparent: true, blending: NormalBlending, depthWrite: true, fog: false, side: DoubleSide });
    const g = new PlaneGeometry(420, 420, 12, 12); g.rotateX(-Math.PI / 2);
    this.lake = new Mesh(g, mat); this.lake.position.set(0, 0, 60); this.lake.updateMatrixWorld(); this.lake.renderOrder = -10; this.lake.name = 'lake';
    this.lake.onBeforeRender = (rr, _s, cam) => { this.grab(rr, cam as PerspectiveCamera); };
    this.group.push(this.lake);
    const st = new ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...this.uniforms }, defines: { STREAM: 1, MARCH: 0, WATERK: '1.6' }, transparent: true, depthWrite: false, fog: false, side: DoubleSide });
    st.uniforms.uHas = { value: new Vector4(0, 0, 0, 0.6) }; this.streamHas = st.uniforms.uHas.value;
    for (const s of streamMeshes()) { const m = new Mesh(s, st); m.renderOrder = -9; m.name = 'stream'; m.onBeforeRender = this.lake.onBeforeRender; this.group.push(m); }
    for (let i = 0; i < 3; i++) {
      const fm = new ShaderMaterial({ vertexShader: '#define STREAM\n' + VERT, fragmentShader: FALL_F, uniforms: { ...this.uniforms, uLayer: { value: i } }, transparent: true, depthWrite: false, side: DoubleSide, fog: false });
      const m = new Mesh(fallMesh(i), fm); m.renderOrder = -8 + i; m.name = 'fall'; this.group.push(m);
    }
    for (const m of this.group) { m.matrixAutoUpdate = false; scene.add(m); }
  }
  private streamHas!: Vector4;

  /** Copies the colour and depth that are bound right now. Falls back to plain blending if the target does not allow it. */
  private grab(r: WebGLRenderer, cam: PerspectiveCamera): void {
    const U = this.uniforms; U.uNF.value.set(cam.near, cam.far);
    if (cam === this.mirror) return;
    if (this.copyFrame === this.frame) return; this.copyFrame = this.frame;
    const rt = r.getRenderTarget() as WebGLRenderTarget | null;
    const set = (v: number) => { U.uHas.value.x = v; this.streamHas.x = v; };
    if (this.copyBad || !rt || rt.samples > 0 || this.q.level === 'low') { set(0); return; }
    if (!this.copy || this.copy.width !== rt.width || this.copy.height !== rt.height) {
      this.copy?.dispose(); const dt = new DepthTexture(rt.width, rt.height, rt.depthTexture?.type ?? UnsignedIntType); dt.format = rt.depthTexture?.format ?? DepthFormat; dt.minFilter = dt.magFilter = NearestFilter;
      if (!rt.depthTexture) { this.copyBad = true; set(0); return; }
      this.copy = new WebGLRenderTarget(rt.width, rt.height, { type: rt.texture.type, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthTexture: dt });
      r.initRenderTarget(this.copy);
    }
    const gl = r.getContext() as WebGL2RenderingContext, P = r.properties as unknown as { get(o: object): { __webglFramebuffer: WebGLFramebuffer } };
    const src = P.get(rt).__webglFramebuffer, dst = P.get(this.copy).__webglFramebuffer;
    if (this.frame < 3) gl.getError();
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, src); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dst);
    gl.disable(gl.SCISSOR_TEST);
    gl.blitFramebuffer(0, 0, rt.width, rt.height, 0, 0, rt.width, rt.height, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    const bad = this.frame < 3 && gl.getError() !== gl.NO_ERROR;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, src);
    (r.state as unknown as { bindFramebuffer(t: number, f: WebGLFramebuffer | null): void }).bindFramebuffer(gl.FRAMEBUFFER, src);
    if (bad) { this.copyBad = true; console.warn('[world] water: framebuffer copy not possible, using plain blending'); set(0); return; }
    U.tScene.value = this.copy.texture; U.tDepth.value = this.copy.depthTexture; set(1);
  }

  private plane = new Plane(); private tmp = new Vector4(); private q4 = new Vector4();
  update(cam: PerspectiveCamera, open = true): void {
    this.frame++;
    const U = this.uniforms, a = this.at; U.uRain.value = a.info.rain; U.uWind.value = a.wind; U.uFlash.value = a.flash;
    U.uGlow.value.setRGB(0.004, 0.022, 0.017).multiplyScalar(a.night * (0.8 + 0.2 * Math.sin(WFX.uWfxTime.value * 0.7)));
    const vis = open && !a.info.interior; for (const m of this.group) m.visible = vis;
    U.uHas.value.y = 0;
    if (!vis || !this.reflectionsOn || cam.position.y < 0.1) return;
    // only when the lake can fill a worthwhile part of the view
    const dx = Math.max(0, Math.abs(cam.position.x) - 200), dz = Math.max(0, Math.abs(cam.position.z - 60) - 200); if (dx * dx + dz * dz > 260 * 260) return;
    this.reflect(cam); U.uHas.value.y = 1;
  }
  private reflect(cam: PerspectiveCamera): void {
    const size = this.r.getDrawingBufferSize(new Vector2()), k = this.q.level === 'ultra' ? 0.66 : 0.5, w = Math.max(64, Math.round(size.x * k)), h = Math.max(64, Math.round(size.y * k));
    if (!this.refl) this.refl = new WebGLRenderTarget(w, h, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter }); else if (this.refl.width !== w || this.refl.height !== h) this.refl.setSize(w, h);
    const m = this.mirror; m.fov = cam.fov; m.aspect = cam.aspect; m.near = cam.near; m.far = cam.far; m.zoom = cam.zoom; m.updateProjectionMatrix();
    const p = new Vector3().copy(cam.position), f = new Vector3(0, 0, -1).applyQuaternion(cam.quaternion), up = new Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    p.y = -p.y; f.y = -f.y; up.y = -up.y; m.position.copy(p); m.up.copy(up); m.lookAt(f.add(p)); m.updateMatrixWorld(); m.layers.set(REFLECT_LAYER);
    (this.uniforms.uReflM.value as Matrix4).set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(m.projectionMatrix).multiply(m.matrixWorldInverse);
    this.onReflect?.(m);
    // clip at the water line (Lengyel)
    this.plane.set(new Vector3(0, 1, 0), 0.06).applyMatrix4(m.matrixWorldInverse); const c = this.tmp.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant), e = m.projectionMatrix.elements, s = this.q4;
    s.set((Math.sign(c.x) + e[8]) / e[0], (Math.sign(c.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); c.multiplyScalar(2 / c.dot(s)); e[2] = c.x; e[6] = c.y; e[10] = c.z + 1; e[14] = c.w;
    renderTo(this.r, this.scene, m, this.refl); this.uniforms.tRefl.value = this.refl.texture; this.onReflectDone?.();
  }
}

function streamMeshes(): BufferGeometry[] {
  const S = terrain().stream, fall = S.reduce((b, p, i) => (Math.abs(p.z - FALL.z) < Math.abs(S[b].z - FALL.z) ? i : b), 0);
  const make = (from: number, to: number): BufferGeometry => {
    const pos: number[] = [], nor: number[] = [], uv: number[] = [], fl: number[] = [], idx: number[] = [], A = 6;
    let v = 0;
    for (let i = from; i <= to; i++) {
      const p = S[i], a = S[Math.max(from, i - 1)], b = S[Math.min(to, i + 1)], w = p.w + 1.7, sl = Math.max(0, (a.y - b.y) / Math.max(1, b.s - a.s)); v += i > from ? p.s - S[i - 1].s : 0;
      for (let k = 0; k <= A; k++) { const u = k / A, o = (u * 2 - 1) * w; pos.push(p.x - p.tz * o, p.y + 0.02, p.z + p.tx * o); const l = Math.hypot(sl, 1); nor.push((p.tx * sl) / l, 1 / l, (p.tz * sl) / l); uv.push(u, v); fl.push(1.0 + 7 * Math.min(0.5, sl), w * 2); }
      if (i < to) for (let k = 0; k < A; k++) { const q = (i - from) * (A + 1) + k; idx.push(q, q + 1, q + A + 1, q + 1, q + A + 2, q + A + 1); }
    }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setAttribute('aFlow', new BufferAttribute(new Float32Array(fl), 2)); g.setIndex(idx); return g;
  };
  let end = S.length - 1; for (let i = fall + 2; i < S.length; i++) if (S[i].y < 0.06) { end = Math.min(S.length - 1, i + 1); break; }
  return [make(4, S[fall].y > FALL.bottom + 10 ? fall : fall - 1), make(fall + 1, end)]; // the strip ends at the lip, the fall has its own mesh
}

/** Curved sheet of falling water, broken where it hits ledges. */
function fallMesh(layer: number): BufferGeometry {
  const S = terrain().stream, fi = S.reduce((b, p, i) => (Math.abs(p.z - FALL.z) < Math.abs(S[b].z - FALL.z) ? i : b), 0), top = S[fi].y + 0.05, bot = S[fi + 3].y - 0.3;
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], fl: number[] = [], idx: number[] = [], A = 12, B = 34, W = [6.2, 4.6, 7.4][layer], off = [0, 0.9, -0.35][layer];
  for (let j = 0; j <= B; j++) for (let i = 0; i <= A; i++) {
    const v = j / B, u = i / A, y = top - (top - bot) * v, fallT = Math.sqrt(v), side = u < 0.5 ? 0 : 9, spread = (1 + 0.4 * v) * (1 + 0.55 * noise2(v * 4.3 + layer * 3.7, side + 0.5, 5) + 0.30 * noise2(v * 12.7 + layer * 2.3, side + 4.5, 5));
    const x = FALL.x + (u - 0.5) * W * spread + 0.4 * noise2(u * 3 + layer * 7, v * 5, 3), z = FALL.z - 0.4 + off + 6.2 * fallT * (1 - 0.18 * v) + 0.7 * noise2(u * 5, v * 6 + layer * 3, 9) + 1.0 * smooth(0.55, 0.6, v) * noise2(u * 4, 2, 11);
    pos.push(x, y, z); nor.push(0, 0.2, 1); uv.push(u, v); fl.push(3, W);
    if (j < B && i < A) { const q = j * (A + 1) + i; idx.push(q, q + A + 1, q + 1, q + 1, q + A + 1, q + A + 2); }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setAttribute('aFlow', new BufferAttribute(new Float32Array(fl), 2)); g.setIndex(idx); return g;
}
void FloatType; void heightAt; export type { Texture };
