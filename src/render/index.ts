import { Color, PerspectiveCamera, SRGBColorSpace, Scene, Vector4, WebGLRenderer } from 'three';
import type { QualityConfig, RenderApi } from '../core/contracts';
import { Atmosphere } from './atmosphere';
import { MOODS, approachGrade, copyGrade, type Grade, type MoodName } from './moods';
import { Pipeline, type FrameState } from './pipeline';

export { QUALITY, detectQuality, inspectGpu } from './quality';
export { MOODS, type Grade, type MoodName } from './moods';
export type { AtmosphereData } from './atmosphere';
export { createPreview, type Preview } from './preview';
export { createCinematic, type Cinematic } from './cinematic';

/** A scene that takes the place of the game world on screen, e.g. the character studio. */
export interface RenderView { scene: Scene; camera: PerspectiveCamera; mood?: MoodName }

/** `RenderApi` plus what menus, cinematics and combat need from the picture. */
export interface EldermereRender extends RenderApi {
  /** Blends to another colour grade. Pass a function result every frame or a name once; both are fine. */
  setMood(mood: MoodName | Grade, seconds?: number): void;
  /** Depth of field (high and ultra): keeps `distance` metres sharp. `null` switches it off again. */
  setFocus(distance: number | null, opts?: { range?: number; strength?: number; seconds?: number }): void;
  /** Fades the whole picture to a colour (1) or back (0). */
  fade(to: number, seconds: number, color?: number): Promise<void>;
  /** Draws another scene instead of the world until called with null. */
  setView(view: RenderView | null): void;
  /** User setting, multiplies the internal resolution (0.5 to 1.5). */
  setRenderScale(scale: number): void;
  /** Dynamic resolution keeps this frame rate; 0 switches it off. */
  setTargetFps(fps: number): void;
  /** Call after a camera cut: resets motion blur and eye adaptation. */
  cut(): void;
  /** Compiles all shaders of the scene without blocking. */
  warmup(): Promise<void>;
  /** Called after the browser gave the GPU back; regenerate render-to-texture content here (PMREM, baked maps). */
  onContextRestored(cb: () => void): void;
  readonly quality: QualityConfig;
  readonly contextLost: boolean;
  /** Current dynamic resolution factor, 0.5 to 1. */
  readonly resolutionScale: number;
  readonly atmosphere: Atmosphere;
  readonly pipeline: Pipeline;
  readonly time: number;
}

export function createRender(canvas: HTMLCanvasElement, quality: QualityConfig): EldermereRender {
  const renderer = new WebGLRenderer({
    canvas, antialias: false, alpha: false, depth: false, stencil: false,
    powerPreference: 'high-performance', failIfMajorPerformanceCaveat: false,
  });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.shadowMap.enabled = quality.shadows;
  const scene = new Scene();
  scene.name = 'world';
  const camera = new PerspectiveCamera(55, 16 / 9, 0.12, quality.viewDistance);
  camera.position.set(0, 2, 5);
  scene.add(camera);

  let q = quality;
  const pipeline = new Pipeline(renderer, scene, camera, q);
  const air = new Atmosphere();
  const grade = copyGrade(MOODS.neutral);
  let target: Grade = MOODS.neutral, gradeRate = 4;
  let view: RenderView | null = null;
  let savedGrade: Grade | null = null;
  const state: FrameState = {
    grade, flash: new Vector4(), health: 0, fade: 0, fadeColor: new Color(0),
    focus: { distance: 5, range: 1.5, strength: 0 }, time: 0, dt: 0, exposure: 1,
  };
  let flashLeft = 0, flashTotal = 1, flashStrength = 0;
  let healthTarget = 0;
  const focusTarget = { distance: 5, range: 1.5, strength: 0, rate: 5 };
  let fade: { from: number; to: number; t: number; seconds: number; done: () => void } | null = null;
  let lost = false;
  const restored: (() => void)[] = [];

  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; }, false);
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false; pipeline.setQuality(q); pipeline.cut();
    for (const cb of restored) cb();
  }, false);

  // ---------------------------------------------------------------- size and dynamic resolution
  let cssW = 0, cssH = 0, userScale = 1, dyn = 1, targetFps = 55;
  const minDyn = () => (q.level === 'high' || q.level === 'ultra' ? 0.7 : 0.65);
  const applySize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    // The canvas has the sharpness of the screen (capped); the scene inside is drawn at `internal` and upscaled.
    const canvasRatio = Math.min(dpr, Math.max(1, q.pixelRatio));
    renderer.setPixelRatio(canvasRatio);
    renderer.setSize(cssW, cssH, false);
    const internal = Math.min(dpr, q.pixelRatio) * userScale * dyn;
    pipeline.setSize(cssW * internal, cssH * internal);
    camera.aspect = cssW / cssH;
    camera.updateProjectionMatrix();
    if (view) { view.camera.aspect = cssW / cssH; view.camera.updateProjectionMatrix(); }
  };
  const resize = () => {
    const w = canvas.clientWidth || canvas.width || window.innerWidth, h = canvas.clientHeight || canvas.height || window.innerHeight;
    if (w < 1 || h < 1) return;
    cssW = w; cssH = h;
    applySize();
  };

  let fps = 60, slow = 0, calm = 0, wait = 4, raisedAt = -1e9, ema = 1 / 60, frames = 0;
  const governResolution = (dt: number) => {
    if (dt > 0.25 || document.hidden) return; // tab switch, loading hitch
    ema += (dt - ema) * 0.08;
    fps = 1 / ema;
    if (targetFps <= 0 || ++frames < 90) return;
    if (fps < targetFps * 0.92) { slow += dt; calm = 0; } else if (fps > targetFps * 0.985) { calm += dt; slow = 0; } else { slow = 0; calm = 0; }
    if (slow > 0.7 && dyn > minDyn()) {
      // A recent increase was too much: wait longer before the next attempt.
      if (state.time - raisedAt < 6) wait = Math.min(wait * 2, 60);
      dyn = Math.max(minDyn(), dyn - Math.min(0.16, Math.max(0.07, (1 - fps / targetFps) * 0.5)));
      slow = 0; frames = 60; applySize();
    } else if (calm > wait && dyn < 1) {
      dyn = Math.min(1, dyn + 0.07); raisedAt = state.time; calm = 0; frames = 60; applySize();
    }
  };

  const api: EldermereRender = {
    renderer, scene, camera, pipeline, atmosphere: air,
    get fps() { return fps; },
    get quality() { return q; },
    get contextLost() { return lost; },
    get resolutionScale() { return dyn; },
    get time() { return state.time; },
    setQuality(next) {
      q = next;
      renderer.shadowMap.enabled = q.shadows;
      dyn = 1; wait = 4; slow = calm = frames = 0;
      pipeline.setQuality(q);
      camera.far = q.viewDistance;
      if (cssW) applySize();
    },
    render(dt) {
      if (lost) return;
      if (!cssW) resize();
      state.dt = dt; state.time += dt;
      if (dt > 0) governResolution(dt);
      if (flashLeft > 0) {
        flashLeft = Math.max(0, flashLeft - dt);
        const k = flashLeft / flashTotal;
        state.flash.w = flashStrength * k * k;
      }
      state.health += (healthTarget - state.health) * (1 - Math.exp(-dt * 4));
      const k = 1 - Math.exp(-dt * focusTarget.rate), f = state.focus;
      f.strength += (focusTarget.strength - f.strength) * k;
      f.distance += (focusTarget.distance - f.distance) * k;
      f.range += (focusTarget.range - f.range) * k;
      approachGrade(grade, target, 1 - Math.exp(-dt * gradeRate));
      if (fade) {
        fade.t += dt;
        const x = fade.seconds > 0 ? Math.min(1, fade.t / fade.seconds) : 1;
        state.fade = fade.from + (fade.to - fade.from) * x * x * (3 - 2 * x);
        if (x >= 1) { const done = fade.done; fade = null; done(); }
      }
      const s = view?.scene ?? scene, c = view?.camera ?? camera;
      if (s.matrixWorldAutoUpdate) s.updateMatrixWorld();
      air.read(s);
      pipeline.render(s, c, air, state);
    },
    resize,
    flash(color, strength, seconds) {
      const c = new Color(color).convertLinearToSRGB();
      state.flash.set(c.r, c.g, c.b, strength);
      flashStrength = strength; flashLeft = flashTotal = Math.max(0.01, seconds);
    },
    setLowHealth(amount) { healthTarget = Math.max(0, Math.min(1, amount)); },
    setMood(mood, seconds = 1.5) {
      target = typeof mood === 'string' ? MOODS[mood] : mood;
      gradeRate = 3 / Math.max(0.01, seconds);
      if (seconds <= 0) approachGrade(grade, target, 1);
    },
    setFocus(distance, o = {}) {
      focusTarget.rate = 3 / Math.max(0.01, o.seconds ?? 0.6);
      if (distance === null) { focusTarget.strength = 0; return; }
      if (state.focus.strength < 0.02) { state.focus.distance = distance; state.focus.range = o.range ?? 1.2; }
      focusTarget.distance = distance; focusTarget.range = o.range ?? 1.2; focusTarget.strength = o.strength ?? 1;
    },
    fade(to, seconds, color) {
      if (color !== undefined) state.fadeColor.copy(new Color(color).convertLinearToSRGB());
      fade?.done();
      if (seconds <= 0) { state.fade = to; fade = null; return Promise.resolve(); }
      return new Promise((done) => { fade = { from: state.fade, to, t: 0, seconds, done }; });
    },
    setView(next) {
      if (next && !view) savedGrade = target;
      view = next;
      if (view) {
        if (cssW) { view.camera.aspect = cssW / cssH; view.camera.updateProjectionMatrix(); }
        approachGrade(grade, (target = MOODS[view.mood ?? 'neutral']), 1);
      } else if (savedGrade) { target = savedGrade; approachGrade(grade, target, 1); savedGrade = null; }
      pipeline.cut();
    },
    setRenderScale(s) { userScale = Math.max(0.5, Math.min(1.5, s)); if (cssW) applySize(); },
    setTargetFps(v) { targetFps = v; if (v <= 0 && dyn !== 1) { dyn = 1; if (cssW) applySize(); } },
    cut() { pipeline.cut(); },
    async warmup() { await renderer.compileAsync(scene, camera); await renderer.compileAsync(pipeline.vfxScene, camera); },
    onContextRestored(cb) { restored.push(cb); },
  };
  return api;
}
