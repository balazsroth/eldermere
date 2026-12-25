import { Frustum, Matrix4, Sphere, Vector3, type PerspectiveCamera } from 'three';
import type { ColliderDesc, LText, Place, QualityConfig, RenderApi, SurfaceKind, Weather, WorldApi, WorldMarker } from '../core/contracts';
import { Atmosphere } from './atmo/atmosphere';
import { MAX_ROOMS, WFX } from './atmo/hooks';
import { PLACES, SIZE, WATER } from './layout/layout';
import { GRID, heightAt, terrain } from './terrain/height';
import { Terrain } from './terrain/mesh';
import { Trees, canopyMap, treeColliders } from './veg/trees';
import { WIND } from './veg/field';
import { BENDERS, Grass } from './veg/grass';
import { Scatter, scatter } from './veg/scatter';
import { STONE, Statics, loadStone } from './build/stone';
import { Lamps } from './fx/lamps';
import { Puffs } from './fx/puffs';
import { Air } from './fx/air';
import { interior, outdoor, placeColliders, placed, prepareGround, rooms, type Room } from './places';
import { Props } from './places/props';
import { Models, loadManifest } from './places/models';
import { canCompress } from './core/bc';
import { freeModels, setModelGpu } from './core/models';
import { allMarkers } from './layout/markers';
import { keepOut, paintCobble, rasterAt } from './layout/biome';
import { roadDistAt, slopeAt } from './terrain/height';
import { REFLECT_LAYER, Water } from './water/water';

const L = (hu: string, en: string): LText => ({ hu, en });

export class World implements WorldApi {
  readonly size = SIZE; readonly waterLevel = WATER; readonly places: readonly Place[] = PLACES;
  atmosphere!: Atmosphere; terrain!: Terrain; water!: Water; trees!: Trees; scatter!: Scatter; grass!: Grass; statics!: Statics; lamps!: Lamps; models!: Models; puffs!: Puffs; air!: Air; props?: Props;
  private time = 0; private loaded = false; /** Milliseconds spent per loading step. */ readonly stages: Record<string, number> = {};

  constructor(readonly render: RenderApi, readonly quality: QualityConfig) {}

  /** Resolves when everything that belongs to the distance and to the ground under the feet is there. Small things follow, nearest first (`settled`). */
  async load(onProgress: (f: number, label: LText) => void): Promise<void> {
    const r = this.render.renderer, scene = this.render.scene, q = this.quality; let t0 = performance.now(); const mark = (k: string) => { const n = performance.now(); this.stages[k] = Math.round(n - t0); t0 = n; };
    const start = t0, pause = () => new Promise<void>((f) => setTimeout(f, 0)); prepareGround(); const T = terrain(); setModelGpu(r, (q.level === 'low' ? 512 : q.level === 'medium' ? 1024 : 2048) / (canCompress(r) || q.level === 'low' ? 1 : 2)); const man = loadManifest();
    onProgress(0.02, L('A tó medre mélyül', 'The lake bed deepens')); await pause();
    this.atmosphere = new Atmosphere(r, scene, q, T.heights, GRID); mark('ground, sky'); onProgress(0.08, L('A hegyek felállnak', 'The mountains rise')); await pause();
    this.terrain = new Terrain(q, this.atmosphere.heightTex); scene.add(this.terrain.mesh, this.terrain.makeBackdrop()); mark('terrain mesh'); onProgress(0.14, L('Megtelik a tó', 'The lake fills')); await pause();
    this.water = new Water(r, scene, q, this.atmosphere); const mirror = this.water.reflectionsOn ? REFLECT_LAYER : -1;
    if (this.water.reflectionsOn) { const m = this.terrain.makeReflection(); m.layers.set(REFLECT_LAYER); scene.add(m); this.atmosphere.sky.dome.layers.enable(REFLECT_LAYER); this.terrain.backdrop!.layers.enable(REFLECT_LAYER); this.water.onReflect = (c) => this.terrain.updateReflection(c); }
    this.atmosphere.setStatic(canopyMap()); this.trees = new Trees(r, scene, q); this.scatter = new Scatter(scene, q); this.statics = new Statics(q, mirror); this.models = new Models(scene, q, this.statics, mirror); mark('water, canopy'); await pause();
    const t = this.terrain; this.grass = new Grass(scene, q, { height: this.atmosphere.heightTex, grass: t.grassTex, normal: t.normalTex, w0: t.weight0, w1: t.weight1 });
    // files arrive side by side; every finished part moves the bar
    let done = 0; const LINES = [L('Kövek gördülnek a lejtőkre', 'Stones roll down the slopes'), L('Fű és virág nő a réteken', 'Grass and flowers cover the meadows'), L('Az erdő suttogni kezd', 'The forest begins to whisper'), L('A vár falai kiemelkednek a ködből', 'Castle walls rise from the mist'), L('Mereford ablakaiban fény gyúl', 'Lights appear in the windows of Mereford')];
    const part = async (k: string, p: Promise<unknown>) => { await p; this.stages[k] = Math.round(performance.now() - start); onProgress(0.2 + 0.16 * ++done, LINES[Math.min(done, LINES.length) - 1]); };
    const walls = async () => { await loadStone(r, q, this.atmosphere.heightTex); await pause(); this.statics.add(outdoor()); outdoor().release(); await pause(); this.statics.add(interior(), 40, true); interior().release(); scene.add(this.statics.group); };
    this.halls = rooms().filter((c) => c.doors); this.small = rooms().filter((c) => !c.doors);
    rooms().slice(0, MAX_ROOMS).forEach((c, i) => { WFX.uWfxRoomA.value[i].set(c.x, c.y, c.z, Math.cos(c.yaw)); WFX.uWfxRoomB.value[i].set(c.hx, c.hy, c.hz, Math.sin(c.yaw)); WFX.uWfxRoomC.value[i].set(...c.c, c.soft); });
    await Promise.all([part('until terrain textures', this.terrain.load(r)), part('until trees', this.trees.load()), part('until rocks, plants, grass', this.scatter.load().then(() => this.grass.load())), part('until walls', walls()), part('until houses', man.then(() => this.models.load(placed())))]);
    t0 = performance.now(); this.lamps = new Lamps(scene, q.level === 'low' ? 2 : 4); this.puffs = new Puffs(scene, q.level === 'low' ? 0.4 : q.level === 'medium' ? 0.7 : 1); this.air = new Air(scene, q, r, this.atmosphere.heightTex, t.weight0); mark('lamps, air'); this.stages.playable = Math.round(performance.now() - start);
    this.loaded = true; onProgress(1, L('Kész', 'Ready'));
    this.settled = (async () => {
      await pause(); const props = new Props(scene, q, this.statics, this.lamps); await props.load(placed()); this.props = props; for (const [id, st] of this.early) props.set(id, st, true);
      await this.models.rest(); freeModels(); this.stages.settled = Math.round(performance.now() - start);
    })().catch((e) => console.warn('[world] late loading', e));
  }
  /** Fulfilled once furniture, crates, doors and the like have arrived as well. */
  settled: Promise<void> = Promise.resolve();
  heightAt(x: number, z: number): number { return heightAt(x, z); }
  normalAt(x: number, z: number, out: Vector3): Vector3 { const e = 0.6; return out.set(heightAt(x - e, z) - heightAt(x + e, z), 2 * e, heightAt(x, z - e) - heightAt(x, z + e)).normalize(); }
  surfaceAt(x: number, z: number): SurfaceKind {
    const h = heightAt(x, z); if (h < -0.05) return 'water'; if (rasterAt(paintCobble, x, z) > 110) return 'stone';
    const i = Math.max(0, Math.min(GRID - 1, Math.round(x + 512))), j = Math.max(0, Math.min(GRID - 1, Math.round(z + 512)));
    if (roadDistAt(x, z) < 0.2) return terrain().roadPaved[j * GRID + i] > 80 ? 'stone' : 'dirt';
    if (Math.hypot(x - 360, z - 350) < 21 || h < 0.9) return 'sand'; if (slopeAt(x, z) > 0.75) return 'stone';
    return h > 118 ? 'snow' : rasterAt(keepOut, x, z) > 200 ? 'dirt' : 'grass';
  }
  marker(id: string): WorldMarker { prepareGround(); const m = allMarkers().get(id); if (!m) throw new Error(`Unknown marker ${id}`); return m; }
  markers(prefix: string): WorldMarker[] { prepareGround(); return [...allMarkers().values()].filter((m) => m.id.startsWith(prefix)); }
  private solids: ColliderDesc[] | null = null;
  /** Complete after load(): the houses need their manifest. */
  colliders(): readonly ColliderDesc[] {
    return (this.solids ??= [...placeColliders(), ...treeColliders().map((t): ColliderDesc => ({ kind: 'cylinder', x: t.x, y: t.y + t.h / 2, z: t.z, radius: t.r, halfHeight: t.h / 2 })),
      ...scatter().filter((r) => r.box).map((r): ColliderDesc => ({ kind: 'box', x: r.x, y: r.y + r.box![1] * r.s * 0.85, z: r.z, hx: r.box![0] * r.s, hy: r.box![1] * r.s, hz: r.box![2] * r.s, qx: r.q.x, qy: r.q.y, qz: r.q.z, qw: r.q.w }))]);
  }
  heightfield(): { n: number; size: number; heights: Float32Array } { return { n: GRID, size: SIZE, heights: terrain().heights }; }
  setTime(h: number): void { this.atmosphere?.setTime(h); }
  setWeather(w: Weather, s?: number): void { this.atmosphere?.setWeather(w, s); }
  setInterior(k: 'none' | 'crypt'): void { this.atmosphere?.setInterior(k); }
  /** Characters that push the grass aside: up to 8, position and radius. */
  setBenders(list: readonly { x: number; z: number; r?: number }[]): void { for (let i = 0; i < 8; i++) { const b = list[i]; if (b) BENDERS[i].set(b.x, b.z, b.r ?? 0.9, 1); else BENDERS[i].set(0, -9999, 0.5, 0); } }
  private early = new Map<string, 'open' | 'closed' | 'active' | 'idle'>();
  setProp(id: string, state: 'open' | 'closed' | 'active' | 'idle'): void { if (this.props) this.props.set(id, state); else this.early.set(id, state); }
  private fr = new Frustum(); private fm = new Matrix4(); private fs = new Sphere();
  /** In the great hall or the archive with no doorway in view: the glass shows nothing of the land, so it need not be drawn. */
  private enclosed(cam: PerspectiveCamera): boolean {
    for (const r of this.halls) {
      if (!this.within(r, cam)) continue;
      this.fr.setFromProjectionMatrix(this.fm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); return !r.doors!.some((d) => this.fr.intersectsSphere(this.fs.set(d, 3.2)));
    }
    return false;
  }
  private within(r: Room, cam: PerspectiveCamera): boolean { const dx = cam.position.x - r.x, dz = cam.position.z - r.z, c = Math.cos(r.yaw), s = Math.sin(r.yaw); return Math.abs(dx * c - dz * s) < r.hx && Math.abs(dx * s + dz * c) < r.hz && Math.abs(cam.position.y - r.y) < r.hy; }
  private halls: Room[] = []; private small: Room[] = [];
  update(dt: number, camera: PerspectiveCamera, _focus: Vector3): void {
    if (!this.loaded) return;
    this.time += dt; WFX.uWfxTime.value = this.time;
    camera.updateMatrixWorld();
    this.atmosphere.update(dt, camera);
    this.terrain.update(camera);
    const w = WIND.uWindV.value, a = this.atmosphere; w.z = 0.25 + a.wind; w.w = this.time; const wa = 0.7 + 0.25 * Math.sin(this.time * 0.03); w.x = Math.cos(wa); w.y = Math.sin(wa);
    const out = !a.info.interior && !this.enclosed(camera); this.trees.field.update(camera, a.sun, out, dt);
    STONE.uLamp.value = a.lampOn; STONE.uInside.value = this.small.some((q) => this.within(q, camera)) ? 1 : 0; WFX.uWfxLampCfg.value.set(1, 0, 0, Math.max(a.lampOn, 0.0001)); this.statics.update(camera, a.info.interior); this.models.update(camera, a.info.interior);
    this.scatter.field.update(camera, a.sun, out, dt); this.grass.update(camera, out); this.terrain.mesh.visible = this.terrain.backdrop!.visible = out;
    this.water.update(camera, out);
    const f = a.info; this.props?.update(dt, camera, f.interior, f.ambient); this.puffs.update(f.ambient, f.sunColor, f.sunVisible, f.fogDensity, !f.interior); this.air.update(camera, { amb: f.ambient, sun: f.sunColor, sunVis: f.sunVisible, night: f.night, hour: f.hour, rain: f.rain, interior: f.interior });
  }
}
export function createWorld(render: RenderApi, quality: QualityConfig): World { return new World(render, quality); }
