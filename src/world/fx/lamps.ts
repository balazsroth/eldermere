/**
 * Any number of lamps, lit per pixel. The map is a grid of 4 m cells holding the four lamps that matter most there;
 * every world material reads them in its ambient term. Flames and halos are one instanced draw call.
 */
import { AdditiveBlending, ClampToEdgeWrapping, DataTexture, DoubleSide, FloatType, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NearestFilter, PlaneGeometry, RGBAFormat, ShaderMaterial, Sphere, Vector3, type Scene } from 'three';
import { WFX } from '../atmo/hooks';

export interface Lamp { x: number; y: number; z: number; /** reach in metres */ r: number; c: [number, number, number]; p: number; /** height of the visible flame, 0 = none */ flame?: number; /** size of the halo */ halo?: number; /** burns by day too */ always?: boolean; inside?: boolean; /** lamps that can be turned up and down together */ tag?: string }
export const FIRE: [number, number, number] = [1.0, 0.50, 0.17], CANDLE: [number, number, number] = [1.0, 0.60, 0.28], GHOST: [number, number, number] = [0.20, 0.85, 0.72];
export const LAMPS: Lamp[] = [];
const G = 256;
const over255 = (L: Lamp[]) => L.filter((l) => l.inside).length > 255 || L.filter((l) => !l.inside).length > 255;
export class Lamps {
  private mat!: ShaderMaterial; readonly count: number; private data!: DataTexture; private slot = new Map<Lamp, number>(); private sprites!: { at: InstancedBufferAttribute; of: Lamp[] };
  constructor(scene: Scene, per: number) {
    const cells = new Uint8Array(G * G * 2 * 4), data = new Float32Array(256 * 4 * 4); const out = LAMPS.filter((l) => !l.inside).slice(0, 255), ins = LAMPS.filter((l) => l.inside).slice(0, 255); this.count = LAMPS.length;
    [out, ins].forEach((list, part) => {
      const best = new Float32Array(G * G * 4);
      list.forEach((l, i) => {
        const k = i + 1, q = (part * 2 * 256 + k) * 4; this.slot.set(l, q + 256 * 4); data.set([l.x, l.y, l.z, l.r], q); data.set([l.c[0] * l.p, l.c[1] * l.p, l.c[2] * l.p, l.always ? 1 : 0], q + 256 * 4);
        const i0 = Math.max(0, Math.floor((l.x - l.r + 512) / 4)), i1 = Math.min(G - 1, Math.floor((l.x + l.r + 512) / 4)), j0 = Math.max(0, Math.floor((l.z - l.r + 512) / 4)), j1 = Math.min(G - 1, Math.floor((l.z + l.r + 512) / 4));
        for (let b = j0; b <= j1; b++) for (let a = i0; a <= i1; a++) {
          const dx = Math.max(Math.abs((a + 0.5) * 4 - 512 - l.x) - 2, 0), dz = Math.max(Math.abs((b + 0.5) * 4 - 512 - l.z) - 2, 0), d = Math.hypot(dx, dz); if (d > l.r) continue;
          let v = (l.p * (1 - d / l.r)) / (d * d + 1), id = k; const c = (b * G + a) * 4, o = c + part * G * G * 4;
          for (let s = 0; s < per; s++) if (v > best[c + s]) { const bv = best[c + s], bi = cells[o + s]; best[c + s] = v; cells[o + s] = id; v = bv; id = bi; }
        }
      });
    });
    const tg = new DataTexture(cells, G, G * 2, RGBAFormat), td = new DataTexture(data, 256, 4, RGBAFormat, FloatType); for (const t of [tg, td]) { t.magFilter = t.minFilter = NearestFilter; t.wrapS = t.wrapT = ClampToEdgeWrapping; t.needsUpdate = true; }
    WFX.uWfxLampMap.value = tg; WFX.uWfxLampData.value = td; this.data = td; if (over255(LAMPS)) console.warn('[world] more than 255 lamps in one part');
    this.flames(scene);
  }
  /** Brightness of all lamps with a tag, 1 = as built. */
  tag(tag: string, k: number): void {
    const D = this.data.image.data as unknown as Float32Array; for (const [l, q] of this.slot) if (l.tag === tag) for (let i = 0; i < 3; i++) D[q + i] = l.c[i] * l.p * k; this.data.needsUpdate = true;
    const A = this.sprites.at; this.sprites.of.forEach((l, i) => { if (l.tag === tag) A.setXYZ(i, l.c[0] * k, l.c[1] * k, l.c[2] * k); }); A.needsUpdate = true;
  }
  private flames(scene: Scene): void {
    const P: number[] = [], C: number[] = [], of: Lamp[] = []; for (const l of LAMPS) { if (l.flame) { P.push(l.x, l.y, l.z, l.flame); C.push(...l.c, l.always ? 1 : 0); of.push(l); } const h = l.halo ?? 1; if (h > 0) { P.push(l.x, l.y + (l.flame ?? 0) * 0.25, l.z, -h); C.push(...l.c, l.always ? 1 : 0); of.push(l); } }
    const g = new InstancedBufferGeometry(), q = new PlaneGeometry(2, 2); g.setAttribute('position', q.getAttribute('position')); g.setIndex(q.index); g.setAttribute('iP', new InstancedBufferAttribute(new Float32Array(P), 4)); const at = new InstancedBufferAttribute(new Float32Array(C), 4); g.setAttribute('iC', at); this.sprites = { at, of }; g.instanceCount = P.length / 4; g.boundingSphere = new Sphere(new Vector3(), 1e5);
    this.mat = new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, fog: false, uniforms: { uWfxTime: WFX.uWfxTime, uWfxNoise: WFX.uWfxNoise, uWfxLampCfg: WFX.uWfxLampCfg, uWfxFogA: WFX.uWfxFogA },
      vertexShader: `attribute vec4 iP, iC; varying vec2 vU; varying vec4 vC; varying float vT, vS; uniform vec4 uWfxLampCfg, uWfxFogA;
void main() { vU = position.xy; vC = iC; vS = fract( iP.x * 3.7 + iP.z * 5.3 ); vec3 c = iP.xyz, d = cameraPosition - c; float l = length( d ); d /= l; float on = max( uWfxLampCfg.w, iC.a ); vec3 r = normalize( vec3( d.z, 0.0, - d.x ) ), u = cross( d, r );
	vC.rgb *= on * exp( - l * ( uWfxFogA.x * 1.3 + 0.0006 ) ); vec3 p;
	if ( iP.w > 0.0 ) { vT = 0.0; p = c + r * position.x * iP.w * 0.46 + vec3( 0.0, 1.0, 0.0 ) * ( position.y * 0.5 + 0.42 ) * iP.w * 1.35; }
	else { vT = 1.0; float s = - iP.w * ( 1.0 + l * 0.011 ); vC.rgb *= 1.0 / ( 1.0 + l * 0.02 ); p = c + d * 0.35 + ( r * position.x + u * position.y ) * s; }
	gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 ); if ( on < 0.01 ) gl_Position = vec4( 0.0, 0.0, 9.0, 1.0 ); }`,
      fragmentShader: `varying vec2 vU; varying vec4 vC; varying float vT, vS; uniform float uWfxTime; uniform sampler2D uWfxNoise;
void main() { if ( vT > 0.5 ) { float r = length( vU ); if ( r > 1.0 ) discard; float a = pow( 1.0 - r, 3.0 ) * 0.55 + 0.9 * exp( - r * r * 60.0 ); gl_FragColor = vec4( vC.rgb * a * ( 0.9 + 0.1 * sin( uWfxTime * 7.0 + vS * 40.0 ) ), 1.0 ); return; }
	float y = vU.y * 0.5 + 0.5, t = uWfxTime * 0.9 + vS * 9.0; float n = texture2D( uWfxNoise, vec2( vU.x * 0.16 + vS, y * 0.20 - t * 0.55 ) ).g * 0.65 + texture2D( uWfxNoise, vec2( vU.x * 0.34 - vS, y * 0.45 - t * 1.05 ) ).r * 0.35;
	float x = vU.x + ( n - 0.5 ) * 1.1 * y; float w = 0.62 * pow( 1.0 - y, 0.75 ) * smoothstep( - 0.02, 0.16, y ) + 0.02; float b = smoothstep( w, w * 0.25, abs( x ) + ( n - 0.42 ) * 0.55 * y ); b *= smoothstep( 1.0, 0.55, y + n * 0.35 );
	float core = smoothstep( 0.35, 1.0, b * ( 1.2 - y ) ); vec3 c = mix( vC.rgb * vec3( 1.0, 0.72, 0.5 ), mix( vC.rgb, vec3( length( vC.rgb ) ), 0.35 ) * 1.6, core ); gl_FragColor = vec4( c * b * 7.0, 1.0 ); }` });
    const m = new Mesh(g, this.mat); m.frustumCulled = false; m.renderOrder = 120; m.name = 'flames'; scene.add(m);
  }
}
