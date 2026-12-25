/** Things that move or change: portcullis, doors, chests, bell, seals, runes, webs, the water in the crypt. */
import { AdditiveBlending, Color, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, ShaderMaterial, Vector3, type Object3D, type PerspectiveCamera, type Scene } from 'three';
import type { QualityConfig } from '../../core/contracts';
import { WFX } from '../atmo/hooks';
import { Mesher } from '../build/mesher';
import type { Statics } from '../build/stone';
import { glb } from '../core/models';
import { CASTLE_Y, place } from '../layout/layout';
import { CRYPT, allMarkers, cryptFloor } from '../layout/markers';
import { heightAt } from '../terrain/height';
import type { Lamps } from '../fx/lamps';
import { GATE } from './castle';
import { WEBS } from './sites';
import { POOL } from './crypt';
import { convertGeo, type Placed } from './models';

type State = 'open' | 'closed' | 'active' | 'idle';
interface Prop { k: number; to: number; speed: number; apply: (k: number, t: number) => void; at: Vector3; far: number; root: Object3D; inside: boolean }
const TEAL = new Color(0.18, 0.95, 0.78);
export class Props {
  private map = new Map<string, Prop>(); private t = 0; private glowing: { mat: MeshBasicMaterial; id: string; k: number }[] = []; private pending = new Map<string, State>(); private extra: { o: Object3D; inside: boolean }[] = [];
  constructor(private scene: Scene, private q: QualityConfig, private statics: Statics, private lamps: Lamps) {}

  private add(id: string, root: Object3D, at: Vector3, speed: number, apply: Prop['apply'], far = 90): void { root.traverse((o) => { if ((o as Mesh).isMesh) { o.castShadow = o.receiveShadow = true; o.renderOrder = 5; } }); this.scene.add(root); const p: Prop = { k: 0, to: 0, speed, apply, at, far, root, inside: at.y < -100 }; apply(0, 0); this.map.set(id, p); const s = this.pending.get(id); if (s) this.set(id, s, true); }
  private built(f: (m: Mesher) => void): Group { const m = new Mesher(); f(m); const g = new Group(); for (const q of this.statics.meshes(m)) g.add(q); return g; }
  async load(placed: readonly Placed[]): Promise<void> {
    // portcullis of the castle: hangs in the gateway, drawn up when open
    { const g = this.built((m) => { m.with('timber', 0.55, () => { for (let i = -4; i <= 4; i++) m.beam([i * 0.52, 0.18, 0], [i * 0.52, 6.2, 0], 0.075, 0.075, 0.01); for (let i = 0; i < 9; i++) m.box(0, 0.7 + i * 0.68, 0.02, 2.32, 0.07, 0.06, 0.01, true); }); m.with('iron', 0.9, () => { for (let i = -4; i <= 4; i++) { m.at(i * 0.52, 0, 0, 0, () => m.lathe([[0.005, -0.12], [0.09, 0.2], [0.09, 0.42]], 6)); m.detail('fine', () => { for (let j = 0; j < 9; j++) m.box(i * 0.52, 0.7 + j * 0.68, 0.09, 0.035, 0.035, 0.03, 0.01); }); } }); }); const c = Math.cos(GATE.yaw), n = Math.sin(GATE.yaw), at = new Vector3(GATE.x + n * 3.4, CASTLE_Y - 1.4, GATE.z + c * 3.4); g.position.copy(at); g.rotation.y = GATE.yaw; this.add('castle_gate', g, at, 0.32, (k) => { g.position.y = at.y + k * 5.1; }, 400); }
    // the back door of the castle has a grate of its own; it moves together with the great one
    { const p = allMarkers().get('castle_postern')!, g = this.built((m) => { m.with('iron', 0.9, () => { for (let i = -3; i <= 3; i++) { m.beam([i * 0.44, 0.12, 0], [i * 0.44, 4.1, 0], 0.045, 0.045, 0.01); m.at(i * 0.44, 0, 0, 0, () => m.lathe([[0.005, -0.1], [0.07, 0.14], [0.05, 0.3]], 6)); } for (let j = 0; j < 7; j++) m.box(0, 0.5 + j * 0.56, 0.02, 1.52, 0.04, 0.035, 0.01, true); }); }), at = new Vector3(p.x, p.y, p.z); g.position.copy(at); g.rotation.y = p.yaw; this.add('castle_postern', g, at, 0.4, (k) => { g.position.y = at.y + k * 3.7; }, 200); }
    // doors of the crypt, above and below
    const crypt = await glb('env/crypt/crypt.glb'), door = (id: string, x: number, y: number, z: number, s: number) => { const src = crypt?.getObjectByName('crypt_door_LOD0'); if (!src) return; const o = src.clone(true); this.dressMaterials(o, id); const g = new Group(); g.add(o); o.position.set(0, 0, 0); g.position.set(x, y, z); g.scale.setScalar(s); const slab = o.getObjectByName('slab'); this.add(id, g, new Vector3(x, y, z), 0.45, (k) => { if (slab) slab.rotation.y = -1.75 * k * k * (3 - 2 * k); }, 120); };
    door('crypt_door', 235, 41, -266.9, 1.12); door('boss_door', CRYPT.x, CRYPT.y + cryptFloor(-75), CRYPT.z - 76.4, 1.5);
    // chests
    const cs = await glb('env/props/chest.glb'), src = cs?.getObjectByName('chest_LOD0'); if (src) for (let i = 1; i <= 14; i++) { const id = `chest_${String(i).padStart(2, '0')}`, m = allMarkers().get(id); if (!m) continue; const g = new Group(), o = src.clone(true); o.position.set(0, 0, 0); g.add(o); g.position.set(m.x, m.y - 0.02, m.z); g.rotation.y = m.yaw; g.scale.setScalar(1.25); const lid = o.getObjectByName('lid'); this.add(id, g, new Vector3(m.x, m.y, m.z), 1.4, (k) => { if (lid) lid.rotation.x = -1.95 * (1 - (1 - k) ** 3); }, 70); }
    // seals: low pillars with a ring of runes
    for (const id of ['seal_forest', 'seal_ruins', 'seal_camp']) {
      const m = allMarkers().get(id)!, n = id === 'seal_forest' ? { ...m, z: m.z - 3.6 } : id === 'seal_ruins' ? { ...m, z: m.z - 2.8 } : m, y = id === 'seal_camp' ? heightAt(n.x, n.z) : heightAt(n.x, n.z) + (id === 'seal_forest' ? 1.3 : 1.42); const g = this.built((b) => { if (id === 'seal_camp') b.with('elven_stone', 1.05, () => { b.box(0, 0.1, 0, 0.75, 0.14, 0.75, 0.05); b.lathe([[0.5, 0.2], [0.36, 0.45], [0.34, 1.0], [0.56, 1.2], [0.56, 1.32], [0.01, 1.32]], 8); }); }); const base = id === 'seal_camp' ? 1.36 : 0.1;
      const mat = this.glowMat(id), ring = new Mesh(new PlaneGeometry(1.3, 1.3), new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, uniforms: { uWfxTime: WFX.uWfxTime, uC: { value: mat.color } }, vertexShader: 'varying vec2 vU; void main() { vU = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }', fragmentShader: `varying vec2 vU; uniform vec3 uC; uniform float uWfxTime; void main() { float r = length( vU ), a = atan( vU.y, vU.x ) + uWfxTime * 0.15; float l = smoothstep( 0.03, 0.0, abs( r - 0.92 ) ) + smoothstep( 0.02, 0.0, abs( r - 0.66 ) ); float s = floor( a * 2.5465 ), f = fract( a * 2.5465 ); vec2 q = vec2( f - 0.5, ( r - 0.79 ) * 7.0 ); float h = fract( sin( s * 91.7 ) * 437.5 ); l += smoothstep( 0.07, 0.02, abs( q.x + ( h - 0.5 ) * q.y * 0.6 ) ) * step( abs( q.y ), 0.62 ) + smoothstep( 0.10, 0.03, abs( abs( q.y - h * 0.3 ) - abs( q.x ) * 1.6 ) ) * step( abs( q.x ), 0.3 ) * step( abs( q.y ), 0.6 ); l += 0.25 * exp( - r * r * 4.0 ); if ( r > 1.0 ) discard; gl_FragColor = vec4( uC * l * 1.6, 1.0 ); }` }));
      ring.rotation.x = -PI2; ring.position.y = base; ring.renderOrder = 112; const o = new Group(); o.add(g, ring); o.position.set(n.x, y, n.z); this.add(id, o, new Vector3(n.x, y, n.z), 0.8, () => { /* glow only */ }, 120); ring.castShadow = false;
    }
    // the drowned bell
    { const y = cryptFloor(-112), g = this.built((m) => { m.with('copper', 1, () => m.lathe([[1.15, -2.6], [1.2, -2.5], [1.02, -2.15], [0.82, -1.5], [0.74, -0.8], [0.66, -0.35], [0.42, -0.08], [0.01, 0]], 24, { round: true })); m.with('copper', 0.6, () => m.lathe([[0.01, -0.2], [0.6, -0.5], [0.76, -1.5], [1.12, -2.58]], 24, { round: true, inside: false })); m.with('gold', 1, () => { m.lathe([[0.86, -1.72], [0.9, -1.66], [0.83, -1.6]], 24, { round: true }); m.lathe([[1.06, -2.24], [1.1, -2.17], [1.02, -2.1]], 24, { round: true }); }); m.with('iron', 0.8, () => { m.beam([0, 0, 0], [0, 0.5, 0], 0.1); m.beam([0, -0.2, 0], [0, -2.5, 0], 0.05); m.at(0, -2.6, 0, 0, () => m.lathe([[0.02, -0.22], [0.19, -0.08], [0.19, 0.08], [0.02, 0.2]], 10, { round: true })); }); }); g.position.set(CRYPT.x, CRYPT.y + y + 5.9, CRYPT.z - 112); this.add('bell', g, g.position.clone(), 0.35, (k, t) => { g.rotation.z = Math.sin(t * 2.1) * 0.42 * k; }, 120); }
    this.runes(placed, await glb('env/ruins/stones.glb')); this.webs(); this.pool(); this.inlay();
    if (this.lamps) this.lamps.tag('standing_stones', 0.25);
  }
  private glowMat(id: string): MeshBasicMaterial { const mat = new MeshBasicMaterial({ color: TEAL.clone().multiplyScalar(0.25) }); this.glowing.push({ mat, id, k: 0 }); return mat; }
  /** Stone parts use the shared material, runes a light of their own. */
  private dressMaterials(o: Object3D, id: string): void { const mat = this.statics.material; o.traverse((c) => { const m = c as Mesh; if (!m.isMesh) return; const n = (m.material as MeshStandardMaterial).name; if (/rune/.test(n)) m.material = this.glowMat(id); else { m.geometry = convertGeo(m.geometry, n); m.material = mat; } }); }
  private runes(placed: readonly Placed[], src: Group | null): void {
    if (!src) return; let named = 0; for (const p of placed) { if (!p.id.startsWith('standing_stone')) continue; const r = src.getObjectByName(`${p.id}_LOD0`)?.getObjectByName('runes'); if (!r) continue; const V = place('caerVael'), near = Math.hypot(p.x - V.x, p.z - V.z) < 20, id = near && p.id !== 'standing_stone_d' && named < 4 ? `stone_${++named}` : near ? 'standing_stones' : 'shrine'; const o = r.clone(true), mat = this.glowMat(id); o.traverse((c) => { if ((c as Mesh).isMesh) (c as Mesh).material = mat; }); const g = new Group(); g.add(o); g.position.set(p.x, p.y, p.z); g.rotation.y = p.yaw; g.scale.setScalar(p.s ?? 1); this.scene.add(g); this.extra.push({ o: g, inside: p.y < -100 }); }
    for (const g of this.glowing) if (g.id === 'shrine') g.k = 1;
  }
  private webs(): void {
    const mat = new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide, uniforms: { uWfxSunDir: WFX.uWfxSunDir, uL: { value: new Color(0.5, 0.52, 0.55) } }, vertexShader: 'varying vec2 vU; varying float vS, vD; void main() { vU = uv * 2.0 - 1.0; vec4 w = modelMatrix * vec4( position, 1.0 ); vS = fract( modelMatrix[ 3 ].x * 1.37 ); vD = distance( w.xyz, cameraPosition ); gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `varying vec2 vU; varying float vS, vD; uniform vec3 uL; void main() { float r = length( vU ), a = atan( vU.y, vU.x ) + vS * 6.0; float n = 17.0, s = a / 6.28318 * n, id = floor( s + 0.5 ), f = abs( s - id ) * 6.28318 / n * r; float edge = 0.86 + 0.12 * sin( id * 3.7 + vS * 9.0 ); if ( r > edge ) discard; float w = 0.0035 + vD * 0.0006; float l = smoothstep( w * 1.6, 0.0, f ); float sag = 1.0 - 0.085 * cos( ( s - id ) * 6.28318 ); float q = r * sag * 15.0 + s / n * 1.0; float g = abs( fract( q ) - 0.5 ) / 15.0; l = max( l, smoothstep( w, 0.0, 0.5 / 15.0 - g ) * step( 0.09, r ) * 0.8 ); l = mix( l, 0.16, clamp( vD * 0.02, 0.0, 0.8 ) ); gl_FragColor = vec4( uL, l * 0.62 ); }` });
    const geo = new PlaneGeometry(2, 2); this.webMat = mat; for (const w of WEBS) { const m = new Mesh(geo, mat); m.position.set(w.x, w.y, w.z); m.rotation.set(0.12, w.yaw, 0); m.scale.setScalar(w.s); m.renderOrder = 108; m.name = 'web'; this.scene.add(m); this.extra.push({ o: m, inside: false }); }
  }
  private webMat!: ShaderMaterial;
  /** Carved floor before the throne: grooves cut into the slabs, cold light in the deepest cuts. */
  private inlay(): void {
    const mat = new ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, uniforms: { uWfxTime: WFX.uWfxTime, uWfxNoise: WFX.uWfxNoise }, vertexShader: 'varying vec2 vU; void main() { vU = ( uv * 2.0 - 1.0 ) * 8.6; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: `varying vec2 vU; uniform float uWfxTime; uniform sampler2D uWfxNoise;
float ln( float d, float w ) { float f = fwidth( d ) + 1e-4; return 1.0 - smoothstep( w - f, w + f, abs( d ) ); }
float seg( vec2 p, vec2 a, vec2 b ) { vec2 q = p - a, d = b - a; return length( q - d * clamp( dot( q, d ) / dot( d, d ), 0.0, 1.0 ) ); }
void main() { float r = length( vU ), a = atan( vU.y, vU.x ); if ( r > 8.5 ) discard; float n = texture2D( uWfxNoise, vU * 0.07 ).r, n2 = texture2D( uWfxNoise, vU * 0.31 + 0.4 ).g; float g = 0.0, c = 0.0;
	for ( int i = 0; i < 5; i ++ ) { float R = i == 0 ? 8.2 : i == 1 ? 6.9 : i == 2 ? 6.6 : i == 3 ? 3.1 : 2.0; g = max( g, ln( r - R, i == 0 || i == 3 ? 0.13 : 0.055 ) ); c = max( c, ln( r - R, i == 0 || i == 3 ? 0.045 : 0.015 ) ); }
	// two interlocked four-pointed stars between the inner rings
	for ( int k = 0; k < 2; k ++ ) { float s = 6.6, o = float( k ) * 0.7854; float q = mod( a + o + 0.7854, 1.5708 ) - 0.7854; vec2 p = vec2( cos( q ), abs( sin( q ) ) ) * r; float d = seg( p, vec2( s, 0.0 ), vec2( 2.35, 2.35 ) * ( k == 0 ? 1.0 : 0.82 ) ); g = max( g, ln( d, 0.075 ) ); c = max( c, ln( d, 0.022 ) ); }
	// runes in the outer band, one per sector
	if ( r > 6.95 && r < 8.05 ) { float N = 32.0, t = a / 6.28318 * N, id = floor( t ); vec2 p = vec2( ( fract( t ) - 0.5 ) * 6.28318 / N * r, r - 7.55 ); float h = fract( sin( id * 91.7 ) * 437.5 ), h2 = fract( h * 17.3 ), h3 = fract( h * 71.9 ); float d = seg( p, vec2( - 0.12, - 0.36 ), vec2( - 0.12 + 0.05 * h, 0.36 ) ); d = min( d, seg( p, vec2( - 0.12, 0.34 - 0.5 * h2 ), vec2( 0.26, 0.30 - 0.7 * h3 ) ) ); d = min( d, h > 0.4 ? seg( p, vec2( 0.26, 0.30 - 0.7 * h3 ), vec2( - 0.10, - 0.30 + 0.3 * h ) ) : seg( p, vec2( 0.24, - 0.34 ), vec2( 0.24, 0.34 ) ) ); g = max( g, ln( d, 0.055 ) ); c = max( c, ln( d, 0.016 ) ); }
	// bell in the middle
	{ vec2 p = vU / 1.55; float t = clamp( ( 0.62 - p.y ) / 1.15, 0.0, 1.0 ), w = 0.12 + 0.36 * sqrt( t ) + 0.24 * smoothstep( 0.7, 1.0, t ), d = max( abs( p.x ) - w, max( - 0.53 - p.y, p.y - 0.62 ) ); g = max( g, ln( d, 0.055 ) ); c = max( c, ln( d, 0.018 ) ); float q = length( p - vec2( 0.0, - 0.74 ) ) - 0.13; g = max( g, ln( q, 0.045 ) ); }
	float wear = smoothstep( 0.20, 0.42, n * 0.6 + n2 * 0.4 ), run = 0.55 + 0.45 * sin( a * 3.0 - uWfxTime * 0.8 + r * 0.7 ); g *= 0.35 + 0.65 * wear; vec3 L = vec3( 0.10, 0.95, 0.75 ) * c * wear * ( 0.65 + 0.9 * run ) + vec3( 0.02, 0.22, 0.17 ) * g * run * 0.5; float al = max( g * 0.86, c ); if ( al < 0.01 ) discard; gl_FragColor = vec4( mix( vec3( 0.004, 0.008, 0.009 ), L, 1.0 ), al ); }` });
    const m = new Mesh(new PlaneGeometry(17.2, 17.2), mat); m.rotation.x = -PI2; m.position.set(CRYPT.x, CRYPT.y + cryptFloor(-96) + 0.012, CRYPT.z - 96); m.renderOrder = 62; m.name = 'inlay'; this.scene.add(m); this.extra.push({ o: m, inside: true });
  }
  /** Black water between the pillars. */
  private pool(): void {
    const mat = new MeshStandardMaterial({ color: 0x0b2a2a, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.86 }); mat.name = 'crypt_water';
    mat.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPw;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vPw = ( modelMatrix * vec4( position, 1.0 ) ).xyz;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPw;').replace('#include <normal_fragment_maps>', `vec2 pq = vPw.xz; float pt = uWfxTime * 0.02; vec2 pn = ( texture2D( uWfxNoise, pq * 0.09 + pt ).rg + texture2D( uWfxNoise, pq * 0.21 - pt * 1.4 ).gr - 1.0 ) * 0.22; normal = normalize( ( viewMatrix * vec4( normalize( vec3( pn.x, 1.0, pn.y ) ), 0.0 ) ).xyz );`); };
    const m = new Mesh(new PlaneGeometry(POOL.hw * 2, POOL.z0 - POOL.z1 + 1.6), mat); m.rotation.x = -PI2; m.position.set(CRYPT.x, CRYPT.y + POOL.y, CRYPT.z + (POOL.z0 + POOL.z1) / 2 + 0.6); m.renderOrder = 60; this.scene.add(m); this.extra.push({ o: m, inside: true });
  }
  set(id: string, state: State, now = false): void {
    if (id === 'castle_gate') this.set('castle_postern', state, now);
    const on = state === 'open' || state === 'active' ? 1 : 0; if (id === 'standing_stones') { for (const g of this.glowing) if (/^stone_|^standing_stones/.test(g.id)) g.k = on; this.lamps.tag('standing_stones', 0.25 + 0.75 * on); return; }
    let hit = false; for (const g of this.glowing) if (g.id === id || (id.startsWith('standing_stone_') && g.id === id.replace('standing_stone_', 'stone_'))) { g.k = on; hit = true; } const p = this.map.get(id); if (!p) { if (!hit) this.pending.set(id, state); return; } p.to = on; if (now) { p.k = on; p.apply(on, this.t); }
  }
  update(dt: number, cam: PerspectiveCamera, interior: boolean, light: Color): void {
    this.t += dt; const f = this.q.level === 'low' ? 0.6 : 1; for (const p of this.map.values()) { if (p.k !== p.to || (p.k > 0 && p.root === this.map.get('bell')?.root)) { const d = p.speed * dt; p.k = p.to > p.k ? Math.min(p.to, p.k + d) : Math.max(p.to, p.k - d); p.apply(p.k, this.t); } p.root.visible = p.inside === interior && cam.position.distanceTo(p.at) < p.far * f; }
    for (const e of this.extra) e.o.visible = e.inside === interior && cam.position.distanceTo(e.o.position) < 160 * f; const b = 0.9 + 0.1 * Math.sin(this.t * 2.3); for (const g of this.glowing) { const w = g.k ? 2.6 * b : 0.55, c = g.mat.color; c.lerp(new Color(TEAL.r * w, TEAL.g * w, TEAL.b * w), Math.min(1, dt * 2.5)); } (this.webMat.uniforms.uL.value as Color).copy(light).multiplyScalar(1.3).addScalar(0.01);
  }
}
const PI2 = Math.PI / 2;
