/**
 * What moves in the air: dust in the sun, fireflies at night, falling leaves under the trees, birds, rain and its
 * splashes. Everything lives in boxes that wrap around the camera, so the cost is fixed.
 */
import { AdditiveBlending, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NormalBlending, PlaneGeometry, Points, ShaderMaterial, Sphere, Vector2, Vector3, type PerspectiveCamera, type Scene, type Texture, type WebGLRenderer } from 'three';
import type { QualityConfig } from '../../core/contracts';
import { WFX } from '../atmo/hooks';
import { WIND } from '../veg/field';
import { rand2 } from '../core/noise';

const COMMON = /* glsl */ `uniform float uWfxTime, uOn, uPx; uniform vec4 uWindV; uniform vec3 uCam, uAmb, uSun, uWfxSunDir; uniform sampler2D tH, tW0; uniform vec2 uRes;
float ground( vec2 p ) { vec2 q = clamp( p + 512.0, vec2( 0.0 ), vec2( 1023.0 ) ), i = floor( q ), f = q - i; ivec2 k = ivec2( i ); return mix( mix( texelFetch( tH, k, 0 ).r, texelFetch( tH, k + ivec2( 1, 0 ), 0 ).r, f.x ), mix( texelFetch( tH, k + ivec2( 0, 1 ), 0 ).r, texelFetch( tH, k + ivec2( 1, 1 ), 0 ).r, f.x ), f.y ); }
vec3 wrap( vec3 p, vec3 box ) { return uCam + ( fract( ( p - uCam ) / box + 0.5 ) - 0.5 ) * box; }
`;
const FAR = new Sphere(new Vector3(), 1e6);
function points(n: number, seed: number): BufferGeometry { const p: number[] = []; for (let i = 0; i < n; i++) p.push(rand2(i, 1, seed), rand2(i, 2, seed), rand2(i, 3, seed)); const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(p, 3)); g.boundingSphere = FAR; return g; }

export class Air {
  private u: Record<string, { value: unknown }>; private cam = new Vector3(); private amb = new Color(); private sun = new Color();
  private motes: Points; private flies: Points; private leaves: Points; private birds: Mesh; private rain: Mesh; private drops: Points;
  private on(m: Mesh | Points, v: number): void { m.visible = v > 0.01; ((m.material as ShaderMaterial).uniforms.uOn.value as number) = v; }
  constructor(scene: Scene, q: QualityConfig, private r: WebGLRenderer, height: Texture, weight0: Texture) {
    const k = q.level === 'low' ? 0.3 : q.level === 'medium' ? 0.6 : q.level === 'ultra' ? 1.6 : 1;
    this.u = { uWfxTime: WFX.uWfxTime, uWindV: WIND.uWindV, uWfxSunDir: WFX.uWfxSunDir, uCam: { value: this.cam }, uAmb: { value: this.amb }, uSun: { value: this.sun }, tH: { value: height }, tW0: { value: weight0 }, uRes: { value: new Vector2(1280, 720) }, uPx: { value: 800 } };
    const mat = (vs: string, fs: string, add: boolean, tr = true) => new ShaderMaterial({ vertexShader: COMMON + vs, fragmentShader: `uniform float uOn; uniform vec3 uAmb, uSun;\n` + fs, uniforms: { ...this.u, uOn: { value: 0 } }, transparent: tr, depthWrite: !tr, blending: add ? AdditiveBlending : NormalBlending, side: DoubleSide, fog: false });
    const put = <T extends Mesh | Points>(m: T, name: string, order = 115): T => { m.frustumCulled = false; m.renderOrder = order; m.name = name; m.visible = false; scene.add(m); return m; };

    this.motes = put(new Points(points(Math.round(420 * k), 11), mat(/* glsl */ `varying float vA;
void main() { vec3 p = position * 26.0 + vec3( uWindV.x, 0.0, uWindV.y ) * uWfxTime * 0.35 + vec3( sin( uWfxTime * 0.31 + position.y * 40.0 ), sin( uWfxTime * 0.23 + position.x * 50.0 ) * 0.6, cos( uWfxTime * 0.27 + position.z * 30.0 ) ) * 0.5; p = wrap( p, vec3( 26.0, 12.0, 26.0 ) );
	vec4 v = viewMatrix * vec4( p, 1.0 ); float l = - v.z, mu = dot( normalize( p - uCam ), uWfxSunDir ); vA = ( 0.05 + 0.55 * pow( max( mu, 0.0 ), 6.0 ) ) * smoothstep( 13.0, 7.0, l ) * smoothstep( 0.4, 1.4, l ) * step( 0.0, p.y - ground( p.xz ) ) * ( 0.6 + 0.4 * sin( uWfxTime * 1.7 + position.x * 90.0 ) ); gl_PointSize = clamp( uPx * 0.010 * ( 0.5 + position.z ) / l, 1.0, 7.0 ); gl_Position = projectionMatrix * v; }`,
    /* glsl */ `varying float vA; void main() { float r = length( gl_PointCoord - 0.5 ) * 2.0; gl_FragColor = vec4( uSun * vA * smoothstep( 1.0, 0.1, r ) * uOn, 1.0 ); }`, true)), 'motes');

    this.flies = put(new Points(points(Math.round(300 * k), 23), mat(/* glsl */ `varying vec3 vC;
void main() { float s = position.x * 40.0; vec3 p = position * 70.0 + vec3( sin( uWfxTime * 0.37 + s ) * 1.6 + sin( uWfxTime * 0.9 + s * 2.0 ) * 0.4, 0.0, cos( uWfxTime * 0.31 + s * 1.7 ) * 1.6 ); p = wrap( p, vec3( 70.0 ) ); float g = ground( p.xz );
	p.y = max( g, 0.0 ) + 0.35 + position.y * 2.1 + 0.35 * sin( uWfxTime * 0.7 + s * 3.0 ); vec4 v = viewMatrix * vec4( p, 1.0 ); float l = - v.z, ph = fract( uWfxTime * ( 0.10 + 0.07 * position.z ) + position.y * 7.0 ), b = smoothstep( 0.0, 0.10, ph ) * smoothstep( 0.55, 0.18, ph );
	float ok = smoothstep( 52.0, 40.0, g ) * smoothstep( - 1.2, - 0.2, g ); vC = mix( vec3( 0.62, 1.0, 0.22 ), vec3( 1.0, 0.86, 0.30 ), position.z ) * b * ok * smoothstep( 36.0, 26.0, l ) * 1.5; gl_PointSize = b * ok < 0.01 ? 0.0 : clamp( uPx * 0.16 / l, 2.0, 46.0 ); gl_Position = projectionMatrix * v; }`,
    /* glsl */ `varying vec3 vC; void main() { float r = length( gl_PointCoord - 0.5 ) * 2.0; if ( r > 1.0 ) discard; gl_FragColor = vec4( vC * ( pow( 1.0 - r, 3.0 ) * 0.35 + 2.4 * exp( - r * r * 90.0 ) ) * uOn, 1.0 ); }`, true)), 'fireflies');

    this.leaves = put(new Points(points(Math.round(420 * k), 37), mat(/* glsl */ `varying vec3 vC; varying float vR, vN;
void main() { float s = position.z * 60.0, fall = uWfxTime * ( 0.45 + 0.35 * position.x ); vec3 p = position * vec3( 48.0, 20.0, 48.0 ) - vec3( 0.0, fall, 0.0 ) + vec3( uWindV.x, 0.0, uWindV.y ) * uWfxTime * ( 0.3 + uWindV.z ) + vec3( sin( uWfxTime * 0.9 + s ), 0.0, cos( uWfxTime * 0.8 + s * 1.3 ) ) * 0.7; p = wrap( p, vec3( 48.0, 20.0, 48.0 ) );
	float g = ground( p.xz ), f = texelFetch( tW0, ivec2( clamp( p.xz + 512.5, vec2( 0.0 ), vec2( 1024.0 ) ) ), 0 ).g; vec4 v = viewMatrix * vec4( p, 1.0 ); float l = - v.z, ok = smoothstep( 0.25, 0.6, f ) * step( g, p.y ) * smoothstep( 24.0, 18.0, l ) * step( position.x, 0.25 + f * 0.75 );
	vC = mix( vec3( 0.30, 0.24, 0.05 ), mix( vec3( 0.34, 0.13, 0.03 ), vec3( 0.13, 0.17, 0.04 ), step( 0.6, position.y ) ), step( 0.35, position.z ) ); vR = uWfxTime * ( position.x - 0.5 ) * 4.0 + s; vN = 0.35 + 0.65 * abs( sin( uWfxTime * 2.3 * ( 0.5 + position.z ) + s ) ); gl_PointSize = ok < 0.05 ? 0.0 : clamp( uPx * 0.085 / l, 1.5, 40.0 ); gl_Position = projectionMatrix * v; }`,
    /* glsl */ `varying vec3 vC; varying float vR, vN; void main() { vec2 p = ( gl_PointCoord - 0.5 ) * 2.0; p = vec2( p.x * cos( vR ) - p.y * sin( vR ), p.x * sin( vR ) + p.y * cos( vR ) ); p.y /= vN; float w = 0.42 * ( 1.0 - p.x * p.x ) * ( 1.0 - 0.3 * p.x ); if ( abs( p.y ) > w || abs( p.x ) > 0.95 ) discard; gl_FragColor = vec4( vC * ( uAmb * 1.1 + uSun * 0.16 * vN ) * ( abs( p.y ) < 0.04 ? 0.7 : 1.0 ), uOn ); }`, false, false)), 'leaves', 6);

    this.birds = put(new Mesh(this.birdGeometry(), mat(/* glsl */ `attribute vec4 iA, iB; varying float vL;
void main() { float t = uWfxTime * iB.x + iA.w, a = t, sp = uWfxTime * 0.05 + iB.w; vec3 c = iA.xyz + vec3( cos( a ) * iB.y, sin( t * 1.7 ) * 3.0, sin( a * ( 1.0 + 0.0 ) ) * iB.y * 0.7 ) + vec3( cos( sp ), 0.0, sin( sp ) ) * 30.0; vec3 fw = normalize( vec3( - sin( a ), 0.10 * cos( t * 1.7 ), cos( a ) * 0.7 ) * sign( iB.x ) ), rt = normalize( cross( fw, vec3( 0.0, 1.0, 0.0 ) ) ), up = cross( rt, fw );
	float bank = - 0.45 * sign( iB.x ); vec3 r2 = rt * cos( bank ) + up * sin( bank ), u2 = up * cos( bank ) - rt * sin( bank ); float glide = smoothstep( 0.1, 0.5, sin( uWfxTime * 0.33 + iA.w * 3.0 ) ), fl = sin( uWfxTime * ( 6.5 + iB.z * 3.0 ) + iA.w * 9.0 ) * ( 1.0 - glide ) * 0.9 + 0.12, w = abs( position.x );
	vec3 q = position * iB.z; vec3 p = c + r2 * q.x * ( 1.0 - 0.25 * abs( fl ) * w ) + fw * q.z + u2 * ( q.y + fl * w * w * 0.55 * iB.z ); vL = 0.55 + 0.45 * u2.y; gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 ); }`,
    /* glsl */ `varying float vL; void main() { gl_FragColor = vec4( vec3( 0.045, 0.048, 0.055 ) * ( uAmb * 1.2 + uSun * 0.12 ) * vL * 2.0, 1.0 ); }`, false, false)), 'birds', 6);

    // rain: long thin quads, seen against the light
    const rg = new InstancedBufferGeometry(), rn = Math.round(3200 * k), R: number[] = []; { const P = new PlaneGeometry(1, 1); rg.setAttribute('position', P.getAttribute('position')); rg.setIndex(P.index); for (let i = 0; i < rn; i++) R.push(rand2(i, 5, 7), rand2(i, 6, 7), rand2(i, 7, 7)); rg.setAttribute('iR', new InstancedBufferAttribute(new Float32Array(R), 3)); rg.instanceCount = rn; rg.boundingSphere = FAR; }
    this.rain = put(new Mesh(rg, mat(/* glsl */ `attribute vec3 iR; varying vec2 vU; varying float vA;
void main() { vec3 box = vec3( 26.0, 18.0, 26.0 ), wd = vec3( uWindV.x, 0.0, uWindV.y ) * uWindV.z * 5.0, vel = vec3( wd.x, - 15.0 - 4.0 * iR.x, wd.z ); vec3 p = wrap( iR * box + vel * uWfxTime, box ); vec3 ax = normalize( vel ), to = p - uCam; float l = length( to ); vec3 sd = normalize( cross( ax, to ) );
	float len = 0.55 + 0.35 * iR.y, wdth = max( 0.0045, l * 1.1 / uRes.y ); vec3 q = p + ax * position.y * len + sd * position.x * wdth; vU = position.xy + 0.5; vA = smoothstep( 13.0, 7.0, l ) * smoothstep( 0.5, 1.6, l ) * step( iR.z, uOn ) * step( ground( p.xz ), p.y ) * min( 1.0, 0.012 / wdth + 0.35 ); gl_Position = projectionMatrix * viewMatrix * vec4( q, 1.0 ); }`,
    /* glsl */ `varying vec2 vU; varying float vA; void main() { float a = ( 1.0 - abs( vU.x * 2.0 - 1.0 ) ) * smoothstep( 0.0, 0.3, vU.y ) * smoothstep( 1.0, 0.7, vU.y ) * vA * 0.34; gl_FragColor = vec4( ( uAmb * 1.5 + 0.02 ) * 0.85, a ); }`, false)), 'rain', 125);
    this.drops = put(new Points(points(Math.round(900 * k), 53), mat(/* glsl */ `varying float vT; varying float vA;
void main() { float id = floor( uWfxTime * 2.6 + position.z * 9.0 ); vT = fract( uWfxTime * 2.6 + position.z * 9.0 ); vec2 j = fract( position.xy + vec2( id * 0.754877, id * 0.569840 ) ); vec3 p = wrap( vec3( j.x, 0.0, j.y ) * 20.0, vec3( 20.0 ) ); float g = ground( p.xz ); p.y = max( g, 0.0 ) + 0.03; vec4 v = viewMatrix * vec4( p, 1.0 ); float l = - v.z; vA = smoothstep( 10.0, 6.0, l ) * step( position.y, uOn ); gl_PointSize = clamp( uPx * 0.12 / l, 1.0, 34.0 ) * step( 0.01, vA ); gl_Position = projectionMatrix * v; }`,
    /* glsl */ `varying float vT, vA; void main() { vec2 p = gl_PointCoord * 2.0 - 1.0; p.y *= 2.4; float r = length( p ), w = 0.10 + vT * 0.75; float a = smoothstep( 0.14, 0.02, abs( r - w ) ) * ( 1.0 - vT ); vec2 q = gl_PointCoord * 2.0 - 1.0; a += smoothstep( 0.12, 0.0, abs( q.x ) ) * smoothstep( 0.9 * ( 1.0 - vT ), 0.0, - q.y ) * step( q.y, 0.0 ) * ( 1.0 - vT ) * 0.7; if ( a < 0.02 ) discard; gl_FragColor = vec4( uAmb * 1.7, a * vA * 0.42 ); }`, false)), 'splashes', 124);
  }
  private birdGeometry(): InstancedBufferGeometry {
    const g = new InstancedBufferGeometry(), P = [0, 0, 0.55, 0.09, 0, 0, 0, 0, -0.5, -0.09, 0, 0, 0.55, 0, 0.12, 0.5, 0, -0.16, 1, 0, -0.18, -0.55, 0, 0.12, -0.5, 0, -0.16, -1, 0, -0.18, 0.05, 0, 0.2, 0.05, 0, -0.2, -0.05, 0, 0.2, -0.05, 0, -0.2, 0.13, 0, -0.68, -0.13, 0, -0.68]; g.setAttribute('position', new Float32BufferAttribute(P, 3)); g.setIndex([0, 1, 2, 0, 2, 3, 10, 4, 5, 10, 5, 11, 4, 6, 5, 12, 8, 7, 12, 13, 8, 7, 8, 9, 2, 14, 15]);
    // flocks: [x, y, z, birds, radius, size]
    const F: [number, number, number, number, number, number][] = [[-60, 26, 60, 9, 34, 0.75], [30, 118, -190, 11, 46, 0.8], [290, 74, -30, 8, 28, 0.7], [-225, 42, 160, 6, 30, 0.45], [-330, 74, -110, 7, 44, 0.7], [140, 30, 110, 6, 36, 0.7], [0, 150, -40, 2, 80, 1.5]], A: number[] = [], B: number[] = [];
    F.forEach(([x, y, z, n, r, s], f) => { for (let i = 0; i < n; i++) { const a = rand2(i, f, 3), b = rand2(i, f, 4), d = f % 2 ? -1 : 1; A.push(x + (a - 0.5) * 14, y + (b - 0.5) * 12, z + (rand2(i, f, 5) - 0.5) * 14, i * 0.33 + a * 1.4); B.push((d * (6.5 + b * 1.6)) / r, r * (0.8 + 0.4 * a), s * (0.85 + 0.3 * b), f * 1.7); } });
    g.setAttribute('iA', new InstancedBufferAttribute(new Float32Array(A), 4)); g.setAttribute('iB', new InstancedBufferAttribute(new Float32Array(B), 4)); g.instanceCount = A.length / 4; g.boundingSphere = FAR; return g;
  }
  update(cam: PerspectiveCamera, s: { amb: Color; sun: Color; sunVis: number; night: number; hour: number; rain: number; interior: boolean }): void {
    this.cam.copy(cam.position); this.amb.copy(s.amb); this.sun.copy(s.sun).multiplyScalar(s.sunVis); const t = this.r.getRenderTarget(), v = this.u.uRes.value as Vector2; if (t) v.set(t.width, t.height); else this.r.getDrawingBufferSize(v); this.u.uPx.value = (v.y * cam.projectionMatrix.elements[5]) / 2;
    const out = s.interior ? 0 : 1, dry = Math.max(0, 1 - s.rain * 3); this.on(this.motes, s.interior ? 0 : s.sunVis * dry * (1 - s.night)); this.on(this.flies, out * dry * Math.min(1, Math.max(0, s.night * 1.4 - 0.2))); this.on(this.leaves, out); this.on(this.birds, out * (s.night < 0.6 && s.rain < 0.5 ? 1 : 0)); this.on(this.rain, out * s.rain); this.on(this.drops, out * s.rain);
  }
}
