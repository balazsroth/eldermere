import { Vector3, type PerspectiveCamera } from 'three';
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
import { interior, outdoor, placeColliders, placed, prepareGround, rooms } from './places';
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
  atmosphere!: Atmosphere; terrain!: Terrain; water!: Water; trees!: Trees; scatter!: Scatter; grass!: Grass; statics!: Statics; lamps!: Lamps; models!: Models; puffs!: Puffs; air!: Air; props!: Props;
  private time = 0; private loaded = false; /** Milliseconds spent per loading step. */ readonly stages: Record<string, number> = {};

  constructor(readonly render: RenderApi, readonly quality: QualityConfig) {}

  async load(onProgress: (f: number, label: LText) => void): Promise<void> {
    const r = this.render.renderer, scene = this.render.scene; let t0 = performance.now(); const mark = (k: string) => { const n = performance.now(); this.stages[k] = Math.round(n - t0); t0 = n; }; prepareGround(); const T = terrain(); const man = loadManifest(); setModelGpu(r, this.quality.level === 'low' ? 512 : this.quality.level === 'medium' || !canCompress(r) ? 1024 : 2048);
    onProgress(0.02, L('A tó medre mélyül', 'The lake bed deepens'));
    this.atmosphere = new Atmosphere(r, scene, this.quality, T.heights, GRID);
    mark('ground, sky'); this.terrain = new Terrain(this.quality, this.atmosphere.heightTex); mark('terrain mesh');
    onProgress(0.1, L('A hegyek felállnak', 'The mountains rise'));
    await this.terrain.load(r); mark('terrain textures');
    scene.add(this.terrain.mesh, this.terrain.makeBackdrop());
    this.water = new Water(r, scene, this.quality, this.atmosphere);
    if (this.water.reflectionsOn) { const m = this.terrain.makeReflection(); m.layers.set(REFLECT_LAYER); scene.add(m); this.atmosphere.sky.dome.layers.enable(REFLECT_LAYER); this.terrain.backdrop!.layers.enable(REFLECT_LAYER); this.water.onReflect = (c) => this.terrain.updateReflection(c); }
    onProgress(0.4, L('Az erdő suttogni kezd', 'The forest begins to whisper'));
    mark('water'); this.atmosphere.setStatic(canopyMap()); mark('canopy');
    this.trees = new Trees(r, scene, this.quality); await this.trees.load(); mark('trees');
    this.scatter = new Scatter(scene, this.quality); await this.scatter.load(); mark('scatter');
    onProgress(0.6, L('Fű és virág nő a réteken', 'Grass and flowers cover the meadows'));
    const t = this.terrain; this.grass = new Grass(scene, this.quality, { height: this.atmosphere.heightTex, grass: t.grassTex, normal: t.normalTex, w0: t.weight0, w1: t.weight1 }); await this.grass.load(); mark('grass');
    onProgress(0.75, L('A vár falai kiemelkednek a ködből', 'Castle walls rise from the mist'));
    this.statics = new Statics(this.quality, this.water.reflectionsOn ? REFLECT_LAYER : -1); await loadStone(r, this.quality, this.atmosphere.heightTex); mark('stone textures'); this.statics.add(outdoor()); outdoor().release(); mark('buildings'); this.statics.add(interior(), 40, true); interior().release(); mark('interiors'); rooms().slice(0, MAX_ROOMS).forEach((q, i) => { WFX.uWfxRoomA.value[i].set(q.x, q.y, q.z, Math.cos(q.yaw)); WFX.uWfxRoomB.value[i].set(q.hx, q.hy, q.hz, Math.sin(q.yaw)); WFX.uWfxRoomC.value[i].set(...q.c, q.soft); }); scene.add(this.statics.group); this.models = new Models(scene, this.quality, this.statics, this.water.reflectionsOn ? REFLECT_LAYER : -1); await man; await this.models.load(placed()); mark('models'); this.lamps = new Lamps(scene, this.quality.level === 'low' ? 2 : 4);
    this.props = new Props(scene, this.quality, this.statics, this.lamps); await this.props.load(placed()); for (const [id, st] of this.early) this.props.set(id, st, true);
    this.puffs = new Puffs(scene, this.quality.level === 'low' ? 0.4 : this.quality.level === 'medium' ? 0.7 : 1); this.air = new Air(scene, this.quality, r, this.atmosphere.heightTex, t.weight0);
    freeModels(); mark('props, effects'); onProgress(1, L('Kész', 'Ready'));
    this.loaded = true;
  }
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
  update(dt: number, camera: PerspectiveCamera, _focus: Vector3): void {
    if (!this.loaded) return;
    this.time += dt; WFX.uWfxTime.value = this.time;
    camera.updateMatrixWorld();
    this.atmosphere.update(dt, camera);
    this.terrain.update(camera);
    const w = WIND.uWindV.value, a = this.atmosphere; w.z = 0.25 + a.wind; w.w = this.time; const wa = 0.7 + 0.25 * Math.sin(this.time * 0.03); w.x = Math.cos(wa); w.y = Math.sin(wa);
    this.trees.field.update(camera, a.sun, !a.info.interior, dt);
    STONE.uLamp.value = a.lampOn; WFX.uWfxLampCfg.value.set(1, 0, 0, Math.max(a.lampOn, 0.0001)); this.statics.update(camera, a.info.interior); this.models.update(camera, a.info.interior);
    this.scatter.field.update(camera, a.sun, !a.info.interior, dt); this.grass.update(camera, !a.info.interior);
    this.water.update(camera);
    const f = a.info; this.props.update(dt, camera, f.interior, f.ambient); this.puffs.update(f.ambient, f.sunColor, f.sunVisible, f.fogDensity, !f.interior); this.air.update(camera, { amb: f.ambient, sun: f.sunColor, sunVis: f.sunVisible, night: f.night, hour: f.hour, rain: f.rain, interior: f.interior });
  }
}
export function createWorld(render: RenderApi, quality: QualityConfig): World { return new World(render, quality); }
