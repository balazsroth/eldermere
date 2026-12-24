/** Smoke of chimneys and fires, spray under the fall, mist over cold water: soft sprites in one instanced draw call. */
import { Color, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NormalBlending, PlaneGeometry, ShaderMaterial, Sphere, Vector3, type Scene } from 'three';
import { WFX } from '../atmo/hooks';
import { WIND } from '../veg/field';

export interface Puff { x: number; y: number; z: number; kind: 'smoke' | 'fire' | 'spray' | 'mist' | 'ghost'; k?: number }
export const PUFFS: Puff[] = [];
/** sprites, rise, first size, last size, life (s), spread, opacity, brightness, share of wind */
const KIND: Record<Puff['kind'], number[]> = {
  smoke: [12, 11, 0.45, 3.1, 15, 0.1, 0.34, 0.62, 1], fire: [9, 6, 0.3, 1.7, 7, 0.15, 0.26, 0.4, 0.6], spray: [16, 9, 2.2, 8, 7, 3.2, 0.30, 1.25, 0.5], mist: [5, 0.7, 7, 13, 26, 9, 0.13, 1.0, 0.8], ghost: [10, 2.6, 0.7, 1.9, 9, 0.8, 0.12, 0.8, 0.1],
};
export class Puffs {
  private mat: ShaderMaterial; private mesh: Mesh;
  constructor(scene: Scene, share: number) {
    const A: number[] = [], B: number[] = [], C: number[] = []; let s = 1; const rnd = () => ((s = (Math.imul(s, 48271) >>> 0) % 2147483647) / 2147483647);
    for (const p of PUFFS) { const q = KIND[p.kind], n = Math.max(3, Math.round(q[0] * share)), k = p.k ?? 1; for (let i = 0; i < n; i++) { A.push(p.x, p.y, p.z, (i + rnd() * 0.5) / n); B.push(q[1] * k, q[2] * k, q[3] * k, q[4]); C.push(q[5] * k, (q[6] * q[0]) / n, p.kind === 'ghost' ? -q[7] : q[7], q[8]); } }
    const g = new InstancedBufferGeometry(), P = new PlaneGeometry(2, 2); g.setAttribute('position', P.getAttribute('position')); g.setIndex(P.index); g.setAttribute('iA', new InstancedBufferAttribute(new Float32Array(A), 4)); g.setAttribute('iB', new InstancedBufferAttribute(new Float32Array(B), 4)); g.setAttribute('iC', new InstancedBufferAttribute(new Float32Array(C), 4)); g.instanceCount = A.length / 4; g.boundingSphere = new Sphere(new Vector3(), 1e5);
    this.mat = new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide, blending: NormalBlending, fog: false, uniforms: { uWfxTime: WFX.uWfxTime, uWfxNoise: WFX.uWfxNoise, uWindV: WIND.uWindV, uAmb: { value: new Color() }, uSun: { value: new Color() }, uSunD: WFX.uWfxSunDir, uFogD: { value: 0 } },
      vertexShader: `attribute vec4 iA, iB, iC; varying vec2 vU; varying vec4 vC; varying float vS; uniform float uWfxTime, uFogD; uniform vec4 uWindV; uniform vec3 uAmb, uSun, uSunD;
void main() { float sd = fract( iA.x * 0.37 + iA.z * 0.53 + iA.w * 7.31 ), t = fract( uWfxTime / iB.w + iA.w + sd * 0.1 ), rot = ( sd - 0.5 ) * 6.0 + ( sd > 0.5 ? 1.0 : - 1.0 ) * t * 1.3; vS = sd; vU = position.xy;
	vec2 wd = uWindV.xy * ( 0.35 + uWindV.z ) * iC.w; float rs = 1.0 - pow( 1.0 - t, 1.6 );
	vec3 c = iA.xyz + vec3( sin( sd * 40.0 ) * iC.x, iB.x * rs, cos( sd * 57.0 ) * iC.x ); c.xz += wd * pow( t, 1.35 ) * iB.x * 1.15 + vec2( sin( t * 5.0 + sd * 20.0 ), cos( t * 4.0 + sd * 31.0 ) ) * 0.25 * t * iB.z;
	vec3 d = cameraPosition - c; float l = length( d ); d /= l; vec3 r = normalize( vec3( d.z, 0.0001, - d.x ) ), u = cross( d, r ); float s = mix( iB.y, iB.z, sqrt( t ) ); vec2 q = vec2( position.x * cos( rot ) - position.y * sin( rot ), position.x * sin( rot ) + position.y * cos( rot ) ) * s;
	float mu = dot( - d, uSunD ); vec3 col = iC.z > 0.0 ? iC.z * ( uAmb * 1.15 + uSun * ( 0.10 + 0.30 * pow( max( mu, 0.0 ), 5.0 ) ) ) : vec3( 0.05, 0.30, 0.24 ) * - iC.z;
	vC = vec4( col, iC.y * smoothstep( 0.0, 0.10, t ) * pow( 1.0 - t, 1.25 ) * exp( - l * uFogD * 0.6 ) * smoothstep( 0.4, 2.0 + s, l ) ); gl_Position = projectionMatrix * viewMatrix * vec4( c + r * q.x + u * q.y, 1.0 ); }`,
      fragmentShader: `varying vec2 vU; varying vec4 vC; varying float vS; uniform sampler2D uWfxNoise; uniform float uWfxTime;
void main() { float r = length( vU ); if ( r > 1.0 ) discard; float n = texture2D( uWfxNoise, vU * 0.11 + vS * 3.7 ).r * 0.6 + texture2D( uWfxNoise, vU * 0.27 - vS * 1.9 + uWfxTime * 0.006 ).g * 0.4; float a = smoothstep( 1.0, 0.15, r + ( 0.5 - n ) * 1.1 ) * smoothstep( 1.0, 0.8, r ); gl_FragColor = vec4( vC.rgb * ( 0.80 + 0.4 * n ), vC.a * a ); }` });
    this.mesh = new Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 110; this.mesh.name = 'puffs'; scene.add(this.mesh);
  }
  update(amb: Color, sun: Color, vis: number, fog: number, on: boolean): void { const u = this.mat.uniforms; (u.uAmb.value as Color).copy(amb); (u.uSun.value as Color).copy(sun).multiplyScalar(vis); u.uFogD.value = fog; this.mesh.visible = on; }
}
