import { Vector3, type PerspectiveCamera } from 'three';
import type { ColliderDesc, LText, Place, QualityConfig, RenderApi, SurfaceKind, Weather, WorldApi, WorldMarker } from '../core/contracts';
import { Atmosphere } from './atmo/atmosphere';
import { WFX } from './atmo/hooks';
import { PLACES, SIZE, WATER } from './layout/layout';
import { GRID, heightAt, terrain } from './terrain/height';
import { Terrain } from './terrain/mesh';
import { Trees, canopyMap } from './veg/trees';
import { WIND } from './veg/field';
import { BENDERS, Grass } from './veg/grass';
import { Scatter } from './veg/scatter';
import { STONE, Statics, loadStone } from './build/stone';
import { outdoor, prepareGround } from './places';
import { REFLECT_LAYER, Water } from './water/water';

const L = (hu: string, en: string): LText => ({ hu, en });

export class World implements WorldApi {
  readonly size = SIZE; readonly waterLevel = WATER; readonly places: readonly Place[] = PLACES;
  atmosphere!: Atmosphere; terrain!: Terrain; water!: Water; trees!: Trees; scatter!: Scatter; grass!: Grass; statics!: Statics;
  private time = 0; private loaded = false;

  constructor(readonly render: RenderApi, readonly quality: QualityConfig) {}

  async load(onProgress: (f: number, label: LText) => void): Promise<void> {
    const r = this.render.renderer, scene = this.render.scene; prepareGround(); const T = terrain();
    onProgress(0.02, L('A tó medre mélyül', 'The lake bed deepens'));
    this.atmosphere = new Atmosphere(r, scene, this.quality, T.heights, GRID);
    this.terrain = new Terrain(this.quality, this.atmosphere.heightTex);
    onProgress(0.1, L('A hegyek felállnak', 'The mountains rise'));
    await this.terrain.load(r);
    scene.add(this.terrain.mesh, this.terrain.makeBackdrop());
    this.water = new Water(r, scene, this.quality, this.atmosphere);
    if (this.water.reflectionsOn) { const m = this.terrain.makeReflection(); m.layers.set(REFLECT_LAYER); scene.add(m); this.atmosphere.sky.dome.layers.enable(REFLECT_LAYER); this.terrain.backdrop!.layers.enable(REFLECT_LAYER); this.water.onReflect = (c) => this.terrain.updateReflection(c); }
    onProgress(0.4, L('Az erdő suttogni kezd', 'The forest begins to whisper'));
    this.atmosphere.setStatic(canopyMap());
    this.trees = new Trees(r, scene, this.quality); await this.trees.load();
    this.scatter = new Scatter(scene, this.quality); await this.scatter.load();
    onProgress(0.6, L('Fű és virág nő a réteken', 'Grass and flowers cover the meadows'));
    const t = this.terrain; this.grass = new Grass(scene, this.quality, { height: this.atmosphere.heightTex, grass: t.grassTex, normal: t.normalTex, w0: t.weight0, w1: t.weight1 }); await this.grass.load();
    onProgress(0.75, L('A vár falai kiemelkednek a ködből', 'Castle walls rise from the mist'));
    this.statics = new Statics(this.quality, this.water.reflectionsOn ? REFLECT_LAYER : -1); await loadStone(r, this.quality, this.atmosphere.heightTex); this.statics.add(outdoor()); scene.add(this.statics.group);
    onProgress(1, L('Kész', 'Ready'));
    this.loaded = true;
  }
  heightAt(x: number, z: number): number { return heightAt(x, z); }
  normalAt(x: number, z: number, out: Vector3): Vector3 { const e = 0.6; return out.set(heightAt(x - e, z) - heightAt(x + e, z), 2 * e, heightAt(x, z - e) - heightAt(x, z + e)).normalize(); }
  surfaceAt(_x: number, _z: number): SurfaceKind { return 'grass'; }
  marker(id: string): WorldMarker { throw new Error(`Unknown marker ${id}`); }
  markers(_prefix: string): WorldMarker[] { return []; }
  colliders(): readonly ColliderDesc[] { return []; }
  heightfield(): { n: number; size: number; heights: Float32Array } { return { n: GRID, size: SIZE, heights: terrain().heights }; }
  setTime(h: number): void { this.atmosphere?.setTime(h); }
  setWeather(w: Weather, s?: number): void { this.atmosphere?.setWeather(w, s); }
  setInterior(k: 'none' | 'crypt'): void { this.atmosphere?.setInterior(k); }
  /** Characters that push the grass aside: up to 8, position and radius. */
  setBenders(list: readonly { x: number; z: number; r?: number }[]): void { for (let i = 0; i < 8; i++) { const b = list[i]; if (b) BENDERS[i].set(b.x, b.z, b.r ?? 0.9, 1); else BENDERS[i].set(0, -9999, 0.5, 0); } }
  setProp(_id: string, _state: 'open' | 'closed' | 'active' | 'idle'): void { /* */ }
  update(dt: number, camera: PerspectiveCamera, _focus: Vector3): void {
    if (!this.loaded) return;
    this.time += dt; WFX.uTime.value = this.time;
    camera.updateMatrixWorld();
    this.atmosphere.update(dt, camera);
    this.terrain.update(camera);
    const w = WIND.uWindV.value, a = this.atmosphere; w.z = 0.25 + a.wind; w.w = this.time; const wa = 0.7 + 0.25 * Math.sin(this.time * 0.03); w.x = Math.cos(wa); w.y = Math.sin(wa);
    this.trees.field.update(camera, a.sun, !a.info.interior);
    STONE.uLamp.value = a.lampOn; this.statics.update(camera, a.info.interior);
    this.scatter.field.update(camera, a.sun, !a.info.interior); this.grass.update(camera, !a.info.interior);
    this.water.update(camera);
  }
}
export function createWorld(render: RenderApi, quality: QualityConfig): World { return new World(render, quality); }
