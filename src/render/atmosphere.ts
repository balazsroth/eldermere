/**
 * Reads the light state that the world publishes every frame in `scene.userData.atmosphere`.
 * Screen effects (light shafts, grading) and particles (lit smoke) use it; nothing here writes to the scene.
 */
import { AmbientLight, Color, HemisphereLight, Vector3, type Scene } from 'three';

export interface AtmosphereData {
  /** Unit vector towards the sun, or the moon at night. */ sunDir: Vector3;
  /** Linear, including intensity. */ sunColor: Color;
  sunVisible: number; fogDensity: number; night: number; rain: number; interior: boolean | string; hour: number;
}

export class Atmosphere {
  readonly sunDir = new Vector3(0.4, 0.5, 0.3).normalize();
  readonly sunColor = new Color(1, 0.93, 0.82);
  /** Diffuse sky light for particles, in the units of the scene lights. */
  readonly ambient = new Color(0.3, 0.34, 0.4);
  readonly fogColor = new Color(0.5, 0.55, 0.6);
  sunVisible = 0; fogDensity = 0; night = 0; rain = 0; interior = false; hour = 12;

  read(scene: Scene): void {
    const a = scene.userData.atmosphere as (Partial<AtmosphereData> & { ambient?: Color }) | undefined;
    if (a) {
      if (a.sunDir) this.sunDir.copy(a.sunDir).normalize();
      if (a.sunColor) this.sunColor.copy(a.sunColor);
      this.sunVisible = a.sunVisible ?? 0;
      this.night = a.night ?? 0;
      this.rain = a.rain ?? 0;
      this.hour = a.hour ?? 12;
      this.interior = !!a.interior && a.interior !== 'none';
      this.fogDensity = a.fogDensity ?? 0;
    } else {
      this.sunVisible = 0;
    }
    const fog = scene.fog as { color?: Color; density?: number } | null;
    if (fog?.color) this.fogColor.copy(fog.color);
    if (!a && fog?.density !== undefined) this.fogDensity = fog.density;
    if (a?.ambient) { this.ambient.copy(a.ambient); return; }
    // No explicit value: hemisphere and ambient lights, plus a fog-coloured share for an image-based sky.
    let r = 0, g = 0, b = 0;
    for (const o of scene.children) {
      if (!o.visible) continue;
      if (o instanceof HemisphereLight) {
        const k = o.intensity;
        r += (o.color.r * 0.65 + o.groundColor.r * 0.35) * k;
        g += (o.color.g * 0.65 + o.groundColor.g * 0.35) * k;
        b += (o.color.b * 0.65 + o.groundColor.b * 0.35) * k;
      } else if (o instanceof AmbientLight) {
        r += o.color.r * o.intensity; g += o.color.g * o.intensity; b += o.color.b * o.intensity;
      }
    }
    if (r + g + b < 1e-3 && scene.environment) {
      const k = 1.6 * scene.environmentIntensity;
      r = this.fogColor.r * k; g = this.fogColor.g * k; b = this.fogColor.b * k;
    }
    this.ambient.setRGB(r, g, b);
  }
}
