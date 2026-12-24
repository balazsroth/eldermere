/**
 * The real game (rules, session, interface, network) in an empty valley with bodies made of capsules. A full page takes
 * three gigabytes in a browser without a graphics card; four of these fit into two. Only for tools/net/drive.cjs.
 */
import { BoxGeometry, CapsuleGeometry, Color, CylinderGeometry, DirectionalLight, Group, HemisphereLight, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Object3D, PerspectiveCamera, PlaneGeometry, Scene, Vector3, WebGLRenderer } from 'three';
import type { CharacterFactory, CharacterView, ColliderDesc, RaceId, WorldApi } from '../../../src/core/contracts';
import { boot, type Modules } from '../../../src/game';
import { RACE_DEFS } from '../../../src/data/races';
import { createNet } from '../../../src/net';
import { QUALITY } from '../../../src/render';
import { createUi, defaultUiState, showFatalError } from '../../../src/ui';
import { PLACES } from '../../game/flat';

const flat = (x: number, z: number): number => PLACES.reduce((k, p) => Math.min(k, Math.max(0, Math.min(1, (Math.hypot(x - p.x, z - p.z) - p.radius) / 40))), 1), height = (x: number, z: number): number => 4 + flat(x, z) * (Math.sin(x * 0.021) * Math.cos(z * 0.017) * 5 + Math.sin(x * 0.07 + z * 0.05) * 0.8);
let scene: Scene;
const render = (canvas: HTMLCanvasElement) => {
  const renderer = new WebGLRenderer({ canvas, antialias: false }), camera = new PerspectiveCamera(60, 1, 0.1, 600); scene = new Scene(); scene.background = new Color(0x9db4c8); scene.add(new HemisphereLight(0xdfe9f2, 0x52604a, 2.2)); const sun = new DirectionalLight(0xfff0d8, 2.4); sun.position.set(80, 120, 40); scene.add(sun); let fps = 60, at = 0;
  const resize = (): void => { renderer.setPixelRatio(1); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }; resize();
  /** Whatever the real renderer can do besides: here it does nothing. */ const quiet = <T extends object>(o: T): T => new Proxy(o, { get: (t, k) => (k in t ? Reflect.get(t, k) : k === 'then' ? undefined : () => undefined) });
  return quiet({ renderer, scene, camera, fade: async () => undefined, warmup: async () => undefined, resize, render(dt: number) { fps += (1 / Math.max(dt, 1e-3) - fps) * 0.05; renderer.render(scene, camera); at++; void at; }, get fps() { return fps; } });
};
const world = (): WorldApi => {
  const trunks: ColliderDesc[] = []; for (let i = 0; i < 260; i++) { const x = Math.sin(i * 12.9898) * 480, z = Math.sin(i * 78.233 + 2) * 480; if (flat(x, z) > 0.9) trunks.push({ kind: 'cylinder', x, y: height(x, z) + 3, z, radius: 0.4, halfHeight: 3.5 }); }
  return {
    size: 1024, waterLevel: 0, places: PLACES, heightAt: height, normalAt: (_x: number, _z: number, o: Vector3) => o.set(0, 1, 0), surfaceAt: () => 'grass', marker: () => { throw new Error('no markers here'); }, markers: () => [], colliders: () => trunks, heightfield: () => ({ n: 2, size: 1024, heights: new Float32Array(4) }), setTime() {}, setWeather() {}, setInterior() {}, setProp() {}, update() {},
    async load() {
      const g = new PlaneGeometry(1024, 1024, 160, 160).rotateX(-Math.PI / 2), p = g.attributes.position!; for (let i = 0; i < p.count; i++) p.setY(i, height(p.getX(i), p.getZ(i))); g.computeVertexNormals(); scene.add(new Mesh(g, new MeshStandardMaterial({ color: 0x6f8455, roughness: 1 })));
      const wood = new InstancedMesh(new CylinderGeometry(0.3, 0.42, 7, 7), new MeshStandardMaterial({ color: 0x5d4a38, roughness: 1 }), trunks.length), m = new Matrix4(); trunks.forEach((t, i) => { if (t.kind === 'cylinder') wood.setMatrixAt(i, m.makeTranslation(t.x, t.y, t.z)); }); scene.add(wood);
    },
  } as unknown as WorldApi;
};
const COLORS: Record<string, number> = { wizard: 0x3d5fb0, rogue: 0x444a50, warrior: 0xa03c30, ranger: 0x3f7a45, cleric: 0xd8c27a, warlock: 0x6b3f94 };
class Body implements CharacterView {
  readonly root = new Group(); readonly height: number; private act: { name: string; end: number; done: () => void } | null = null; private arm: Mesh; private t = 0; private body: Mesh;
  constructor(race: RaceId, color: number) { const k = RACE_DEFS[race].scale, h = (this.height = 1.8 * k); const mat = new MeshStandardMaterial({ color, roughness: 0.8 }); this.body = new Mesh(new CapsuleGeometry(0.26, h - 0.55, 4, 10), mat); this.body.position.y = h / 2; const nose = new Mesh(new BoxGeometry(0.12, 0.1, 0.25), mat); nose.position.set(0, h * 0.88, 0.25); this.arm = new Mesh(new BoxGeometry(0.06, 0.06, 0.95), new MeshStandardMaterial({ color: 0xcfd6dd, metalness: 0.6, roughness: 0.4 })); this.arm.position.set(-0.32, h * 0.6, 0.4); this.root.add(this.body, nose, this.arm); }
  setLocomotion(): void {} setWeapon(): void {} setWeaponDrawn(): void {} lookAt(): void {} setEffect(): void {}
  play(name: string, o: { duration?: number; loop?: boolean } = {}): Promise<void> { this.act?.done(); return new Promise((done) => { this.act = { name, end: o.loop ? Infinity : this.t + (o.duration ?? 0.7), done }; }); }
  stopAction(): void { this.act?.done(); this.act = null; } isPlaying(n?: string): boolean { return !!this.act && (!n || this.act.name === n); } socket(): Object3D { return this.arm; } weaponTip(o: Vector3): Vector3 { return this.arm.getWorldPosition(o); }
  update(dt: number): void { this.t += dt; const a = this.act; if (a && this.t > a.end) { this.act = null; a.done(); } this.arm.rotation.x = a ? Math.sin(this.t * 18) * 0.8 : 0; const lie = a?.name === 'death' || a?.name === 'knockdown'; this.body.rotation.x = lie ? 1.4 : 0; this.body.position.y = lie ? 0.3 : this.height / 2; }
  dispose(): void { this.root.removeFromParent(); }
}
const people = (): CharacterFactory => ({ preload: async () => undefined, createPlayer: async (a, c) => new Body(a.race, COLORS[c]!), createNpc: async () => new Body('human', 0xb9a98a), createMonster: async (id) => { if (['wolf', 'direwolf', 'spider', 'golem', 'wraith'].includes(id)) throw new Error('beast'); return new Body('human', 0x55706a); } });
const nothing = new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : () => nothing) }) as never;
const modules = { createAudio: () => new Proxy({}, { get: (_t, k) => (k === 'unlock' || k === 'preload' ? async () => undefined : k === 'then' ? undefined : () => nothing) }), createCharacters: people, createCinematic: () => ({ active: false, focus: new Vector3(), start() { this.active = true; }, stop() { this.active = false; }, update() {}, show() {}, play() {} }), createPreview: () => ({ active: false, setRect() {}, setCharacter() {}, update() {}, rotate() {}, zoom() {} }), createRender: render, detectQuality: () => 'low', QUALITY, createVfx: () => nothing, createUi, defaultUiState, showFatalError, createWorld: world, createNet } as unknown as Modules;
void boot(document.querySelector<HTMLCanvasElement>('#view')!, document.querySelector<HTMLElement>('#app')!, modules);
