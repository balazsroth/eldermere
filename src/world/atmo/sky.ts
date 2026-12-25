/** Sky: atmosphere look-up tables (after Hillaire 2020), cloud dome, sun, moon, stars, and the light it gives. */
import {
  BackSide, Color, CubeCamera, DataUtils, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, NoBlending, PMREMGenerator, RGBAFormat, RedFormat, RepeatWrapping, Scene, ShaderMaterial, SphereGeometry, UnsignedByteType, Vector2, Vector3, Vector4,
  WebGL3DRenderTarget, WebGLCubeRenderTarget, WebGLRenderTarget, type Texture, type WebGLRenderer,
} from 'three';
import { FS_VERT, renderTo, runPass } from '../core/gpu';
import { WFX } from './hooks';

const ATMO = /* glsl */ `
const float PI_ = 3.141592653589793;
const float Rg = 6360.0; const float Rt = 6460.0;
const vec3 bR = vec3( 5.802, 13.558, 33.1 ) * 1e-3;
const float bMs = 3.996e-3; const float bMa = 4.4e-3;
const vec3 bO = vec3( 0.650, 1.881, 0.085 ) * 1e-3;
uniform float uHaze;
void medium( float h, out vec3 sR, out float sM, out vec3 ext ) {
	float r = exp( - h / 8.0 ), m = exp( - h / 1.2 ) * uHaze, o = max( 0.0, 1.0 - abs( h - 25.0 ) / 15.0 );
	sR = bR * r; sM = bMs * m; ext = sR + vec3( sM + bMa * m ) + bO * o;
}
float raySphere( vec3 o, vec3 d, float R ) {
	float b = dot( o, d ), c = dot( o, o ) - R * R, q = b * b - c;
	if ( q < 0.0 ) return -1.0;
	q = sqrt( q );
	return ( - b - q > 0.0 ) ? - b - q : ( - b + q );
}
vec2 transUv( float r, float mu ) { return vec2( 0.5 + 0.5 * sign( mu ) * sqrt( abs( mu ) ), sqrt( clamp( ( r - Rg ) / ( Rt - Rg ), 0.0, 1.0 ) ) ); }
`;
const TRANS = ATMO + /* glsl */ `varying vec2 vUv;
void main() {
	float mu = vUv.x * 2.0 - 1.0; mu = sign( mu ) * mu * mu;
	float r = Rg + 0.01 + ( Rt - Rg - 0.02 ) * vUv.y * vUv.y;
	vec3 o = vec3( 0.0, r, 0.0 ), d = vec3( sqrt( max( 0.0, 1.0 - mu * mu ) ), mu, 0.0 );
	float tg = raySphere( o, d, Rg );
	float D = raySphere( o, d, Rt );
	vec3 od = vec3( 0.0 );
	for ( int i = 0; i < 48; i ++ ) {
		float t = D * ( float( i ) + 0.5 ) / 48.0;
		vec3 sR, e; float sM; medium( max( 0.0, length( o + d * t ) - Rg ), sR, sM, e ); od += e * D / 48.0;
	}
	vec3 T = exp( - od );
	if ( mu < 0.0 && tg > 0.0 ) T *= smoothstep( -0.06, 0.0, mu );
	gl_FragColor = vec4( T, 1.0 );
}`;
const MULTI = ATMO + /* glsl */ `varying vec2 vUv; uniform sampler2D tTrans;
vec3 trans( float r, float mu ) { return texture2D( tTrans, transUv( r, mu ) ).rgb; }
void main() {
	float mus = vUv.x * 2.0 - 1.0; float r = Rg + 0.01 + ( Rt - Rg ) * vUv.y;
	vec3 o = vec3( 0.0, r, 0.0 ), s = vec3( sqrt( max( 0.0, 1.0 - mus * mus ) ), mus, 0.0 );
	vec3 L2 = vec3( 0.0 ), F = vec3( 0.0 );
	for ( int a = 0; a < 8; a ++ ) for ( int b = 0; b < 8; b ++ ) {
		float ph = ( float( a ) + 0.5 ) * PI_ / 4.0, ct = 1.0 - 2.0 * ( float( b ) + 0.5 ) / 8.0, st = sqrt( 1.0 - ct * ct );
		vec3 d = vec3( cos( ph ) * st, ct, sin( ph ) * st );
		float tg = raySphere( o, d, Rg ), D = raySphere( o, d, Rt ); bool hit = ct < 0.0 && tg > 0.0; if ( hit ) D = tg;
		vec3 T = vec3( 1.0 ), L = vec3( 0.0 ), f = vec3( 0.0 );
		for ( int i = 0; i < 16; i ++ ) {
			vec3 p = o + d * D * ( float( i ) + 0.5 ) / 16.0; float rr = length( p );
			vec3 sR, e; float sM; medium( rr - Rg, sR, sM, e );
			vec3 sc = sR + sM, Ts = exp( - e * D / 16.0 );
			vec3 S = sc * trans( rr, dot( p, s ) / rr ) / ( 4.0 * PI_ );
			L += T * ( S - S * Ts ) / max( e, 1e-6 ); f += T * ( sc - sc * Ts ) / max( e, 1e-6 ); T *= Ts;
		}
		if ( hit ) { vec3 p = o + d * D; L += T * trans( Rg + 0.01, dot( normalize( p ), s ) ) * max( 0.0, dot( normalize( p ), s ) ) * 0.25 / PI_; }
		L2 += L / 64.0; F += f / 64.0;
	}
	gl_FragColor = vec4( L2 / ( 1.0 - F ), 1.0 );
}`;
const SKYLUT = ATMO + /* glsl */ `varying vec2 vUv; uniform sampler2D tTrans, tMulti;
uniform vec3 uSunDir, uMoonDir, uSunE, uMoonE, uNightSky, uTint; uniform vec4 uOvercast; uniform vec3 uGlow, uGlow2; uniform float uSat;
vec3 trans( float r, float mu ) { return texture2D( tTrans, transUv( r, mu ) ).rgb; }
vec3 scatter( vec3 d, vec3 s, float gm ) {
	vec3 o = vec3( 0.0, Rg + 0.2, 0.0 );
	float D = raySphere( o, d, Rt );
	float c = dot( d, s );
	float pr = 3.0 / ( 16.0 * PI_ ) * ( 1.0 + c * c );
	float pm = 3.0 / ( 8.0 * PI_ ) * ( 1.0 - gm * gm ) * ( 1.0 + c * c ) / ( ( 2.0 + gm * gm ) * pow( 1.0 + gm * gm - 2.0 * gm * c, 1.5 ) );
	vec3 T = vec3( 1.0 ), L = vec3( 0.0 );
	for ( int i = 0; i < 28; i ++ ) {
		float t0 = float( i ) / 28.0, t1 = float( i + 1 ) / 28.0; t0 *= t0; t1 *= t1;
		float dt = ( t1 - t0 ) * D; vec3 p = o + d * D * mix( t0, t1, 0.4 ); float r = length( p ), mu = dot( p, s ) / r;
		vec3 sR, e; float sM; medium( r - Rg, sR, sM, e );
		vec3 Tl = trans( r, mu ), M = texture2D( tMulti, vec2( mu * 0.5 + 0.5, clamp( ( r - Rg ) / ( Rt - Rg ), 0.0, 1.0 ) ) ).rgb;
		vec3 S = Tl * ( sR * pr + sM * pm ) + M * ( sR + sM );
		vec3 Ts = exp( - e * dt ); L += T * ( S - S * Ts ) / max( e, 1e-6 ); T *= Ts;
	}
	return L;
}
void main() {
	float az = ( vUv.x - 0.5 ) * 2.0 * PI_, v = vUv.y * 2.0 - 1.0, el = sign( v ) * v * v * PI_ * 0.5;
	el = max( el, 0.006 );
	vec3 d = vec3( cos( az ) * cos( el ), sin( el ), sin( az ) * cos( el ) );
	vec3 L = scatter( d, uSunDir, 0.78 ) * uSunE + scatter( d, uMoonDir, 0.7 ) * uMoonE;
	L += uNightSky * ( 0.45 + 0.8 * exp( - el * 4.0 ) );
	float l = dot( L, vec3( 0.2126, 0.7152, 0.0722 ) );
	L = max( vec3( 0.0 ), mix( vec3( l ), L, uSat ) ) * uTint;
	// art-directed twilight: a warm band on the sun side, a pink belt opposite
	{ vec2 az2 = normalize( d.xz + 1e-5 ); vec2 sz = normalize( uSunDir.xz + 1e-5 ); float side = dot( az2, sz ) * 0.5 + 0.5;
	L += uGlow * exp( - el * 5.2 ) * ( 0.035 + 0.965 * pow( side, 3.0 ) ) + uGlow2 * exp( - pow( ( el - 0.10 ) * 4.2, 2.0 ) ) * ( 0.35 + 0.65 * ( 1.0 - side ) ); }
	// overcast: even grey dome, a little brighter overhead
	L = mix( L, uOvercast.rgb * ( 0.72 + 0.5 * sin( el ) ), uOvercast.a );
	gl_FragColor = vec4( L, 1.0 );
}`;
const NOISE3 = /* glsl */ `varying vec2 vUv; uniform float uZ;
uint h3( uvec3 q ) { q = q * uvec3( 1597334673U, 3812015801U, 2798796415U ); uint n = ( q.x ^ q.y ^ q.z ) * 1597334673U; n ^= n >> 15; n *= 2246822519U; return n ^ ( n >> 13 ); }
vec3 hv( ivec3 p, int P, uint s ) { p = ( p % P + P ) % P; uint n = h3( uvec3( p ) + s ); return vec3( n & 1023U, ( n >> 10 ) & 1023U, ( n >> 20 ) & 1023U ) / 1023.0; }
float worley( vec3 x, int P, uint s ) { x *= float( P ); ivec3 i = ivec3( floor( x ) ); vec3 f = fract( x ); float m = 9.0;
	for ( int a = -1; a < 2; a ++ ) for ( int b = -1; b < 2; b ++ ) for ( int c = -1; c < 2; c ++ ) { ivec3 o = ivec3( a, b, c ); vec3 r = vec3( o ) + hv( i + o, P, s ) - f; m = min( m, dot( r, r ) ); }
	return 1.0 - clamp( sqrt( m ), 0.0, 1.0 ); }
float perlin( vec3 x, int P, uint s ) { x *= float( P ); ivec3 i = ivec3( floor( x ) ); vec3 f = fract( x ), u = f * f * f * ( f * ( f * 6.0 - 15.0 ) + 10.0 ); float r = 0.0;
	for ( int a = 0; a < 2; a ++ ) for ( int b = 0; b < 2; b ++ ) for ( int c = 0; c < 2; c ++ ) { ivec3 o = ivec3( a, b, c ); vec3 w = mix( 1.0 - u, u, vec3( o ) ); r += w.x * w.y * w.z * dot( hv( i + o, P, s ) * 2.0 - 1.0, f - vec3( o ) ); }
	return r; }
void main() { vec3 p = vec3( vUv, uZ );
	float pf = 0.0, a = 0.5; int P = 4; for ( int i = 0; i < 4; i ++ ) { pf += a * perlin( p, P, uint( i ) * 7U ); a *= 0.5; P *= 2; }
	pf = clamp( 0.5 + pf * 0.9, 0.0, 1.0 );
	float w1 = worley( p, 4, 11U ) * 0.625 + worley( p, 8, 13U ) * 0.25 + worley( p, 16, 17U ) * 0.125;
	float w2 = worley( p, 6, 19U ) * 0.62 + worley( p, 12, 23U ) * 0.38;
	float s = clamp( ( pf - ( w1 - 1.0 ) ) / ( 2.0 - w1 ), 0.0, 1.0 );
	gl_FragColor = vec4( s * 0.7 + 0.3 * w1, w2, pf, 1.0 ); }`;

const CLOUD = /* glsl */ `precision highp sampler3D; varying vec2 vUv;
uniform sampler3D tN3; uniform sampler2D uWfxSkyLut, uWfxNoise; uniform vec3 uSunDir, uSunCol, uAmbTop, uAmbBot; uniform vec4 uWfxCloud; uniform float uWfxTime, uDens; uniform vec2 uWind;
vec2 skyUv( vec3 d ) { float el = asin( clamp( d.y, -1.0, 1.0 ) ) * 0.6366197723675814; return vec2( atan( d.z, d.x ) * 0.15915494309189535 + 0.5, 0.5 + 0.5 * sign( el ) * sqrt( abs( el ) ) ); }
const float R0 = 90000.0; const float H0 = 800.0; const float H1 = 2300.0;
float remap01( float v, float lo ) { return clamp( ( v - lo ) / max( 1.0 - lo, 1e-3 ), 0.0, 1.0 ); }
float density( vec3 p, float h, bool fine ) {
	vec2 q = p.xz * 0.000105 + uWfxCloud.xy;
	float w = texture2D( uWfxNoise, q ).r * 0.6 + texture2D( uWfxNoise, q * 2.7 + 0.4 ).r * 0.4;
	float c = clamp( ( w - 0.70 + uWfxCloud.z * 0.62 ) * 1.9, 0.0, 1.0 );
	if ( c < 0.01 ) return 0.0;
	// tall where the cover is thick, thin and flat at its edge
	float hh = h / mix( 0.22, 1.0, c * c );
	float g = smoothstep( 0.0, 0.10, hh ) * ( 1.0 - smoothstep( 0.25, 1.0, hh ) );
	vec3 s = ( p + vec3( uWind.x, 0.0, uWind.y ) * uWfxTime + vec3( h * 260.0, 0.0, h * 120.0 ) ) * 0.00031;
	vec4 n = texture( tN3, s );
	float shape = remap01( n.r, 0.30 ) * 0.72 + n.b * 0.28;
	float d = clamp( ( shape * ( 0.6 + 0.4 * g ) - mix( 0.82, 0.24, c ) ) * 2.6, 0.0, 1.0 ) * g;
	if ( fine && d > 0.0 ) {
		vec4 e4 = texture( tN3, s * 3.3 + vec3( 0.1, h * 0.4, 0.3 ) ), e5 = texture( tN3, s * 8.7 + 0.6 );
		float e = e4.g * 0.55 + e5.g * 0.30 + e4.r * 0.15; e = mix( 1.0 - e, e, clamp( hh * 5.0, 0.0, 1.0 ) );
		d = clamp( d - ( 1.0 - e ) * 0.80 * ( 1.0 - 0.7 * clamp( d, 0.0, 1.0 ) ), 0.0, 1.0 );
	}
	return clamp( d, 0.0, 1.0 );
}
float shell( vec3 d, float h ) { float R = R0 + h, b = R0 * d.y; return - b + sqrt( b * b + R * R - R0 * R0 ); }
float hg( float c, float g ) { return 0.0795775 * ( 1.0 - g * g ) / pow( 1.0 + g * g - 2.0 * g * c, 1.5 ); }
void main() {
	vec2 p2 = vUv * 2.0 - 1.0; float r2 = dot( p2, p2 );
	if ( r2 > 1.08 ) { gl_FragColor = vec4( 0.0, 0.0, 0.0, 1.0 ); return; }
	vec3 dir = normalize( vec3( 2.0 * p2.x, max( 0.004, 1.0 - r2 ), 2.0 * p2.y ) );
	float t0 = shell( dir, H0 ), t1 = shell( dir, H1 ); t1 = min( t1, t0 + 14000.0 );
	float dt = ( t1 - t0 ) / float( STEPS );
	float j = 0.5 + 0.7 * ( texelFetch( uWfxNoise, ivec2( gl_FragCoord.xy ) & 255, 0 ).a - 0.5 );
	float mu = dot( dir, uSunDir ); float ph = mix( hg( mu, 0.72 ), hg( mu, -0.18 ), 0.45 ) + 0.018;
	vec3 L = vec3( 0.0 ); float T = 1.0;
	for ( int i = 0; i < STEPS; i ++ ) {
		vec3 p = dir * ( t0 + dt * ( float( i ) + j ) );
		float alt = length( p + vec3( 0.0, R0, 0.0 ) ) - R0, h = clamp( ( alt - H0 ) / ( H1 - H0 ), 0.0, 1.0 );
		float d = density( p, h, FINE == 1 );
		if ( d > 0.002 ) {
			float od = 0.0, ls = 90.0; vec3 q = p;
			for ( int k = 0; k < LSTEPS; k ++ ) { q += uSunDir * ls; float a2 = length( q + vec3( 0.0, R0, 0.0 ) ) - R0; od += density( q, clamp( ( a2 - H0 ) / ( H1 - H0 ), 0.0, 1.0 ), false ) * ls; ls *= 1.9; }
			float ex = 0.017 * uDens;
			float beer = exp( - od * ex ) + 0.35 * exp( - od * ex * 0.22 ) + 0.10 * exp( - od * ex * 0.06 );
			float pow_ = 1.0 - 0.7 * exp( - d * 14.0 );
			vec3 S = uSunCol * beer * pow_ * ph * 1.9 + mix( uAmbBot, uAmbTop, h ) * ( 0.42 + 0.5 * h );
			float a = exp( - d * ex * dt * 1.6 );
			L += T * S * ( 1.0 - a ); T *= a;
			if ( T < 0.01 ) break;
		}
	}
	// high ice cloud: thin combed streaks
	{ vec2 q = dir.xz / ( dir.y + 0.12 ); vec2 w = vec2( q.x * 0.83 + q.y * 0.55, q.y * 0.83 - q.x * 0.55 ) + ( texture2D( uWfxNoise, q * 0.05 + 0.3 ).rg - 0.5 ) * 0.42; vec2 o = uWfxCloud.xy * 0.6;
		float ci = texture2D( uWfxNoise, w * vec2( 0.035, 0.16 ) + o ).r * 0.55 + texture2D( uWfxNoise, w * vec2( 0.09, 0.47 ) + o ).g * 0.30 + texture2D( uWfxNoise, w * vec2( 0.3, 1.1 ) + o ).r * 0.15;
		ci = smoothstep( 0.47, 0.80, ci ) * smoothstep( 0.35, 0.62, texture2D( uWfxNoise, q * 0.021 + o + 0.6 ).r ) * smoothstep( 0.03, 0.25, dir.y ) * 0.36; vec3 S = uSunCol * ( ph * 1.3 + 0.05 ) + uAmbTop * 0.5; L += T * S * ci; T *= 1.0 - ci; }
	// distance haze towards the sky colour
	float hz = 1.0 - exp( - t0 / 11000.0 );
	vec3 sky = textureLod( uWfxSkyLut, skyUv( normalize( vec3( dir.x, max( dir.y, 0.02 ), dir.z ) ) ), 0.0 ).rgb;
	L = mix( L, sky * ( 1.0 - T ), hz ); float fade = smoothstep( 0.0, 0.05, dir.y );
	L *= fade; T = mix( 1.0, T, fade );
	gl_FragColor = vec4( L, T );
}`;

export const SKY_FN = /* glsl */ `
uniform sampler2D tClouds; uniform float uCloudOn;
vec4 cloudAt( vec3 d ) { float k = 1.0 / ( 1.0 + max( d.y, 0.0 ) ); vec2 u = d.xz * k * 0.5 + 0.5; vec2 e = 1.1 / vec2( textureSize( tClouds, 0 ) ); vec4 c = ( textureLod( tClouds, u, 0.0 ) * 2.0 + textureLod( tClouds, u + e * vec2( 1.0, 0.4 ), 0.0 ) + textureLod( tClouds, u + e * vec2( -0.4, 1.0 ), 0.0 ) + textureLod( tClouds, u + e * vec2( -1.0, -0.4 ), 0.0 ) + textureLod( tClouds, u + e * vec2( 0.4, -1.0 ), 0.0 ) ) / 6.0; return mix( vec4( 0.0, 0.0, 0.0, 1.0 ), c, uCloudOn * step( 0.0, d.y ) ); }
`;
const DOME_V = /* glsl */ `varying vec3 vDir; void main() { vDir = ( modelMatrix * vec4( position, 0.0 ) ).xyz; vec4 p = projectionMatrix * vec4( ( viewMatrix * vec4( vDir, 0.0 ) ).xyz, 1.0 ); gl_Position = p.xyww; }`;
const DOME_F = /* glsl */ `varying vec3 vDir;
uniform sampler2D uWfxSkyLut, uWfxNoise; uniform vec3 uSunDir, uMoonDir, uSunDisk, uMoonDisk, uGround; uniform float uStars, uWfxTime, uFlash;
${SKY_FN}
vec2 skyUv( vec3 d ) { float el = asin( clamp( d.y, -1.0, 1.0 ) ) * 0.6366197723675814; return vec2( atan( d.z, d.x ) * 0.15915494309189535 + 0.5, 0.5 + 0.5 * sign( el ) * sqrt( abs( el ) ) ); }
float h31( vec3 p ) { p = fract( p * vec3( 0.1031, 0.1030, 0.0973 ) ); p += dot( p, p.yxz + 33.33 ); return fract( ( p.x + p.y ) * p.z ); }
vec3 stars( vec3 d ) {
	vec3 c = vec3( 0.0 );
	for ( int o = 0; o < 2; o ++ ) {
		float s = o == 0 ? 90.0 : 190.0; vec3 q = d * s, i = floor( q );
		float h = h31( i + float( o ) * 17.0 );
		if ( h > 0.965 ) {
			vec3 ctr = vec3( h31( i + 3.1 ), h31( i + 7.7 ), h31( i + 11.3 ) ) * 0.6 + 0.2; float r = length( fract( q ) - ctr );
			float m = pow( h31( i + 23.0 ), 6.0 ) * 2.6 + 0.16; float tw = 0.75 + 0.25 * sin( uWfxTime * ( 2.0 + 5.0 * h31( i + 5.0 ) ) + h * 900.0 );
			c += smoothstep( 0.16, 0.0, r ) * m * tw * mix( vec3( 1.0, 0.78, 0.6 ), vec3( 0.65, 0.8, 1.0 ), h31( i + 31.0 ) );
		}
	}
	float band = exp( - pow( dot( d, normalize( vec3( 0.55, 0.42, -0.72 ) ) ) * 3.4, 2.0 ) );
	float n = texture2D( uWfxNoise, d.xz * 0.9 + d.y * 0.4 ).r * texture2D( uWfxNoise, d.zy * 1.7 ).g;
	c += band * smoothstep( 0.12, 0.6, n ) * vec3( 0.07, 0.08, 0.12 );
	return c * smoothstep( 0.0, 0.22, d.y );
}
void main() {
	vec3 d = normalize( vDir );
	vec3 c = texture2D( uWfxSkyLut, skyUv( d ) ).rgb;
	#ifdef ENV
		if ( d.y < 0.0 ) c = mix( c, uGround, smoothstep( 0.0, 0.12, - d.y ) );
	#endif
	vec4 cl = cloudAt( d );
	#ifndef ENV
		if ( uStars > 0.001 ) c += stars( d ) * uStars;
		float s = dot( d, uSunDir );
		float disk = smoothstep( 0.99988, 0.99994, s );
		c += uSunDisk * ( disk + 0.0016 * pow( max( s, 0.0 ), 900.0 ) );
		float m = dot( d, uMoonDir );
		if ( m > 0.9990 ) {
			vec3 t = normalize( cross( uMoonDir, vec3( 0.0, 1.0, 0.0 ) ) ), b = cross( t, uMoonDir );
			vec2 q = vec2( dot( d, t ), dot( d, b ) ) / 0.0205; float r2 = dot( q, q );
			if ( r2 < 1.0 ) {
				vec3 n = vec3( q, sqrt( 1.0 - r2 ) );
				float mare = texture2D( uWfxNoise, q * 0.11 + 0.3 ).r * 0.75 + texture2D( uWfxNoise, q * 0.27 ).g * 0.25;
				float lit = smoothstep( -0.1, 0.5, dot( n, normalize( vec3( 0.55, 0.25, 0.75 ) ) ) );
				c = mix( c, uMoonDisk * ( 0.45 + 0.75 * smoothstep( 0.35, 0.65, mare ) ) * ( 0.04 + lit ), smoothstep( 1.0, 0.93, r2 ) );
			}
		}
		c += uMoonDisk * 0.05 * pow( max( m, 0.0 ), 700.0 );
	#endif
	c = c * cl.a + cl.rgb;
	c += uFlash * vec3( 0.5, 0.6, 0.9 ) * ( 0.25 + ( 1.0 - cl.a ) * 0.9 );
	gl_FragColor = vec4( min( c, vec3( 90.0 ) ), 1.0 );
}`;

const rt = (w: number, h: number, repeatX = false) => {
  const t = new WebGLRenderTarget(w, h, { type: HalfFloatType, format: RGBAFormat, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false });
  if (repeatX) t.texture.wrapS = RepeatWrapping;
  return t;
};
const pass = (fragmentShader: string, uniforms: Record<string, { value: unknown }>, defines?: Record<string, number>) =>
  new ShaderMaterial({ vertexShader: FS_VERT, fragmentShader, uniforms, defines: defines ?? {}, depthTest: false, depthWrite: false, blending: NoBlending });

export interface SkyState {
  sunDir: Vector3; moonDir: Vector3; sunE: Color; moonE: Color; night: Color; tint: Color; sat: number; haze: number;
  overcast: Vector4; coverage: number; cloudDensity: number; stars: number; sunDisk: Color; moonDisk: Color; ground: Color; flash: number; glow: Color; glow2: Color;
  /** light that reaches the clouds */ cloudSun: Color; cloudDir: Vector3;
}

export class Sky {
  readonly dome: Mesh;
  readonly lut = rt(256, 128, true);
  readonly clouds: WebGLRenderTarget;
  private trans = rt(256, 64); private multi = rt(32, 32);
  private uHaze = { value: 1 };
  private mTrans: ShaderMaterial; private mMulti: ShaderMaterial; private mSky: ShaderMaterial; private mCloud: ShaderMaterial; private mDome: ShaderMaterial; private mEnv: ShaderMaterial;
  private cube: WebGLCubeRenderTarget; private cubeCam: CubeCamera; private envScene = new Scene(); private pmrem: PMREMGenerator; private env: WebGLCubeRenderTarget | null = null;
  private haze = -1; private tile = 0; private readonly tiles: number;
  /** Reads the sky back at 16 x 8 for the ambient estimate. */
  readonly ambient = new Color(); readonly horizon = new Color();
  private small = rt(16, 8); private mSmall: ShaderMaterial;

  constructor(private r: WebGLRenderer, opts: { cloudSize: number; steps: number; light: number; fine: boolean; tiles: number }) {
    const T = { value: this.trans.texture }, M = { value: this.multi.texture };
    this.tiles = opts.tiles;
    this.mTrans = pass(TRANS, { uHaze: this.uHaze });
    this.mMulti = pass(MULTI, { uHaze: this.uHaze, tTrans: T });
    const v = () => ({ value: new Vector3(0, 1, 0) }), c = () => ({ value: new Color() });
    const sun = v(), moon = v();
    this.mSky = pass(SKYLUT, { uHaze: this.uHaze, tTrans: T, tMulti: M, uSunDir: sun, uMoonDir: moon, uSunE: c(), uMoonE: c(), uNightSky: c(), uTint: c(), uSat: { value: 1 }, uGlow: c(), uGlow2: c(), uOvercast: { value: new Vector4() } });
    this.lut.texture.minFilter = LinearFilter;
    WFX.uWfxSkyLut.value = this.lut.texture;
    this.clouds = rt(opts.cloudSize, opts.cloudSize);
    this.mCloud = pass(CLOUD, { tN3: { value: this.noise3() }, uWfxSkyLut: WFX.uWfxSkyLut, uWfxNoise: WFX.uWfxNoise, uSunDir: v(), uSunCol: c(), uAmbTop: c(), uAmbBot: c(), uWfxCloud: WFX.uWfxCloud, uWfxTime: WFX.uWfxTime, uDens: { value: 1 }, uWind: { value: new Vector2(7, 3) } }, { STEPS: opts.steps, LSTEPS: opts.light, FINE: opts.fine ? 1 : 0 });
    const du = {
      uWfxSkyLut: WFX.uWfxSkyLut, uWfxNoise: WFX.uWfxNoise, tClouds: { value: this.clouds.texture }, uCloudOn: { value: 1 }, uSunDir: sun, uMoonDir: moon, uSunDisk: c(), uMoonDisk: c(), uGround: c(), uStars: { value: 0 }, uWfxTime: WFX.uWfxTime, uFlash: { value: 0 },
    };
    this.mDome = new ShaderMaterial({ vertexShader: DOME_V, fragmentShader: DOME_F, uniforms: du, side: BackSide, depthWrite: false, fog: false });
    this.mEnv = new ShaderMaterial({ vertexShader: DOME_V, fragmentShader: DOME_F, uniforms: du, side: BackSide, depthWrite: false, fog: false, defines: { ENV: 1 } });
    this.dome = new Mesh(new SphereGeometry(1, 32, 16), this.mDome);
    this.dome.frustumCulled = false; this.dome.renderOrder = 900; this.dome.name = 'sky';
    const envDome = new Mesh(this.dome.geometry, this.mEnv); envDome.frustumCulled = false; this.envScene.add(envDome);
    this.cube = new WebGLCubeRenderTarget(128, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter });
    this.cubeCam = new CubeCamera(0.1, 10, this.cube);
    this.pmrem = new PMREMGenerator(r);
    this.mSmall = pass(`varying vec2 vUv; uniform sampler2D t; void main() { vec3 s = vec3( 0.0 ); for ( int a = 0; a < 4; a ++ ) for ( int b = 0; b < 4; b ++ ) s += textureLod( t, vUv + ( vec2( a, b ) - 1.5 ) / vec2( 64.0, 32.0 ), 0.0 ).rgb; gl_FragColor = vec4( s / 16.0, 1.0 ); }`, { t: { value: this.lut.texture } });
  }

  private noise3(): Texture {
    const n = 64, t = new WebGL3DRenderTarget(n, n, n, { depthBuffer: false, format: RGBAFormat, type: UnsignedByteType, minFilter: LinearFilter, magFilter: LinearFilter });
    t.texture.wrapS = t.texture.wrapT = t.texture.wrapR = RepeatWrapping;
    const m = pass(NOISE3, { uZ: { value: 0 } });
    for (let i = 0; i < n; i++) { m.uniforms.uZ.value = (i + 0.5) / n; runPass(this.r, m, t as unknown as WebGLRenderTarget, i); }
    m.dispose();
    return t.texture;
  }

  set(s: SkyState, now = true): void {
    if (Math.abs(this.haze - s.haze) > 0.05) { this.haze = this.uHaze.value = s.haze; runPass(this.r, this.mTrans, this.trans); runPass(this.r, this.mMulti, this.multi); }
    const u = this.mSky.uniforms, d = this.mDome.uniforms, c = this.mCloud.uniforms;
    u.uSunDir.value.copy(s.sunDir); u.uMoonDir.value.copy(s.moonDir); u.uSunE.value.copy(s.sunE); u.uMoonE.value.copy(s.moonE); u.uNightSky.value.copy(s.night); u.uTint.value.copy(s.tint); u.uSat.value = s.sat; u.uOvercast.value.copy(s.overcast); u.uGlow.value.copy(s.glow); u.uGlow2.value.copy(s.glow2);
    d.uSunDisk.value.copy(s.sunDisk); d.uMoonDisk.value.copy(s.moonDisk); d.uStars.value = s.stars; d.uGround.value.copy(s.ground);
    c.uSunDir.value.copy(s.cloudDir); c.uSunCol.value.copy(s.cloudSun); c.uDens.value = s.cloudDensity;
    runPass(this.r, this.mSky, this.lut);
    this.readAmbient(now);
    c.uAmbTop.value.copy(this.ambient).multiplyScalar(0.95); c.uAmbBot.value.copy(this.ambient).multiplyScalar(0.42).add(s.ground);
  }
  set flash(v: number) { this.mDome.uniforms.uFlash.value = v; }

  private bytes = new Uint16Array(16 * 8 * 4); private reading = false;
  /** Average light of the sky. Waiting for the graphics card costs a hitch, so while the clock runs the answer may come a few frames later. */
  private readAmbient(now: boolean): void {
    if (!now && this.reading) return; runPass(this.r, this.mSmall, this.small);
    if (now) { this.r.readRenderTargetPixels(this.small, 0, 0, 16, 8, this.bytes); this.average(); return; }
    this.reading = true; void this.r.readRenderTargetPixelsAsync(this.small, 0, 0, 16, 8, this.bytes).then(() => this.average(), () => undefined).then(() => { this.reading = false; });
  }
  private average(): void {
    const b = this.bytes;
    const f = DataUtils.fromHalfFloat; let w = 0; this.ambient.setRGB(0, 0, 0); this.horizon.setRGB(0, 0, 0);
    for (let j = 4; j < 8; j++) {
      const v = ((j + 0.5) / 8) * 2 - 1, el = v * v * Math.PI * 0.5, sa = Math.cos(el) * v * (0.35 + Math.sin(el));
      for (let i = 0; i < 16; i++) {
        const k = (j * 16 + i) * 4; const R = f(b[k]), G = f(b[k + 1]), B = f(b[k + 2]);
        this.ambient.r += R * sa; this.ambient.g += G * sa; this.ambient.b += B * sa; w += sa;
        if (j === 4) { this.horizon.r += R / 16; this.horizon.g += G / 16; this.horizon.b += B / 16; }
      }
    }
    this.ambient.multiplyScalar(1 / w);
  }

  /** Refreshes a share of the cloud dome; `all` renders it completely. */
  updateClouds(all: boolean): void {
    const n = this.clouds.width, k = this.tiles;
    if (all) { this.clouds.scissorTest = false; runPass(this.r, this.mCloud, this.clouds); return; }
    const cols = 4, rows = k / 4, i = this.tile++ % k, w = n / cols, h = n / rows;
    this.clouds.scissorTest = true; this.clouds.scissor.set((i % cols) * w, Math.floor(i / cols) * h, w, h);
    runPass(this.r, this.mCloud, this.clouds);
    this.clouds.scissorTest = false; this.clouds.scissor.set(0, 0, n, n);
  }

  /** Re-filters the environment map for image-based lighting. */
  environment(): Texture {
    const r = this.r, ac = r.autoClear; r.autoClear = true;
    const t = r.getRenderTarget(), f = r.getActiveCubeFace(), m = r.getActiveMipmapLevel(), sh = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false;
    this.cubeCam.update(r, this.envScene);
    this.env = this.pmrem.fromCubemap(this.cube.texture, this.env as never) as unknown as WebGLCubeRenderTarget;
    r.setRenderTarget(t, f, m); r.autoClear = ac; r.shadowMap.autoUpdate = sh;
    return this.env.texture;
  }
}
void RedFormat; void renderTo;
