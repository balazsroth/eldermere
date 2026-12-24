import { Color, PointLight, Vector3, type IUniform, type Scene, Vector4 } from 'three';
import { MAX_LIGHTS } from './particles';

export interface FlashOpts { color: Color | number; /** Candela-like peak of the point light. */ power: number; radius: number; attack?: number; life: number; flicker?: number }
interface Flash { at: Vector3; color: Color; power: number; radius: number; attack: number; life: number; age: number; held: boolean; flicker: number; seed: number; dead: boolean; level: number }

/** Many short lights compete for a few real ones: the pool never grows, so materials never recompile. */
export class Flashes {
  private real: PointLight[] = [];
  private list: Flash[] = [];
  constructor(scene: Scene, n: number, private uniforms: Record<string, IUniform>) {
    for (let i = 0; i < n; i++) { const l = new PointLight(0xffffff, 0, 1, 1.8); l.name = `vfx.light${i}`; l.castShadow = false; scene.add(l); this.real.push(l); }
    uniforms.uLightPos = { value: Array.from({ length: MAX_LIGHTS }, () => new Vector4(0, 0, 0, 1)) };
    uniforms.uLightColor = { value: Array.from({ length: MAX_LIGHTS }, () => new Color(0, 0, 0)) };
  }
  add(at: Vector3, o: FlashOpts, held = false): Flash {
    const f: Flash = { at: at.clone(), color: new Color(o.color as number), power: o.power, radius: o.radius, attack: o.attack ?? 0.02, life: o.life, age: 0, held, flicker: o.flicker ?? 0, seed: this.list.length * 7.3, dead: false, level: 1 };
    this.list.push(f); return f;
  }
  clear(): void { this.list.length = 0; }
  /** Lets a held light die away over `seconds`. */
  release(f: Flash, seconds: number): void { f.held = false; f.life = seconds; f.age = 0; f.attack = 0; }
  update(dt: number, clock: number, camera: Vector3): void {
    for (const f of this.list) {
      f.age += dt; if (!f.held && f.age >= f.life) { f.dead = true; continue; }
      const x = f.held ? Math.min(1, f.age / Math.max(1e-3, f.attack)) : f.age < f.attack ? f.age / f.attack : (1 - (f.age - f.attack) / Math.max(1e-3, f.life - f.attack)) ** 2;
      f.level = x * (1 + f.flicker * (Math.sin(clock * 23 + f.seed) * 0.4 + Math.sin(clock * 37.7 + f.seed * 2) * 0.35 + Math.sin(clock * 11.3) * 0.25));
    }
    if (this.list.some((f) => f.dead)) this.list = this.list.filter((f) => !f.dead);
    const near = this.list.map((f) => ({ f, k: (f.power * f.level * f.radius) / (40 + f.at.distanceToSquared(camera)) })).sort((a, b) => b.k - a.k);
    const P = this.uniforms.uLightPos.value as Vector4[], C = this.uniforms.uLightColor.value as Color[];
    for (let i = 0; i < MAX_LIGHTS; i++) {
      const e = near[i], l = this.real[i];
      if (e) { const p = Math.max(0, e.f.power * e.f.level); P[i].set(e.f.at.x, e.f.at.y, e.f.at.z, e.f.radius * 1.3); C[i].copy(e.f.color).multiplyScalar(p); } else C[i].setRGB(0, 0, 0);
      if (l) { if (e) { l.position.copy(e.f.at); l.color.copy(e.f.color); l.intensity = Math.max(0, e.f.power * e.f.level); l.distance = e.f.radius; } else l.intensity = 0; }
    }
  }
}
export type HeldFlash = ReturnType<Flashes['add']>;
