import {
  Color, DepthTexture, HalfFloatType, LinearFilter, Matrix4, NearestFilter, NoToneMapping, RedFormat, RGBAFormat, Scene,
  UnsignedByteType, UnsignedIntType, Vector2, Vector3, Vector4, WebGLRenderTarget, DataTexture,
  type IUniform, type PerspectiveCamera, type Texture, type WebGLRenderer,
} from 'three';
import { EffectPass, SMAAEffect, SMAAPreset } from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import type { QualityConfig } from '../core/contracts';
import { ScreenPass } from './fullscreen';
import * as S from './shaders';
import type { Atmosphere } from './atmosphere';
import type { Grade } from './moods';

/** Uniforms shared by every effect material (soft particles, decals, lit smoke). */
export interface VfxUniforms extends Record<string, IUniform> {
  tDepth: IUniform<Texture | null>;
  uNearFar: IUniform<Vector2>;
  uVfxResolution: IUniform<Vector2>;
  uInvViewProj: IUniform<Matrix4>;
  uCamPos: IUniform<Vector3>;
  uSunDir: IUniform<Vector3>; uSunColor: IUniform<Color>; uAmbient: IUniform<Color>;
  uFog: IUniform<Vector4>;
  uTime: IUniform<number>;
}

export interface FrameState {
  grade: Grade;
  flash: Vector4;
  health: number;
  fade: number; fadeColor: Color;
  focus: { distance: number; range: number; strength: number };
  time: number;
  dt: number;
  exposure: number;
}

const BLOOM_LEVELS = 6;
const target = (w: number, h: number, type: typeof HalfFloatType | typeof UnsignedByteType, name: string, linear = true) => {
  const t = new WebGLRenderTarget(w, h, {
    type, format: RGBAFormat, depthBuffer: false, stencilBuffer: false, generateMipmaps: false,
    minFilter: linear ? LinearFilter : NearestFilter, magFilter: linear ? LinearFilter : NearestFilter,
  });
  t.texture.name = name;
  return t;
};

/**
 * The frame, in order: scene (HDR) → ambient occlusion → focus and motion blur → effects → bloom, light shafts, exposure
 * → composite and tone map → SMAA → upscale, sharpen, grain. Passes that a quality level does not use cost nothing.
 */
export class Pipeline {
  /** Effects: drawn after the scene into their own buffer with premultiplied alpha. */
  readonly vfxScene = new Scene();
  /** Screen-space offsets for heat and shock waves; drawn only when something in it is visible. */
  readonly distortScene = new Scene();
  distortionActive = false;
  vfxActive = false;
  readonly uniforms: VfxUniforms = {
    tDepth: { value: null }, uNearFar: { value: new Vector2(0.1, 1000) }, uVfxResolution: { value: new Vector2(1, 1) },
    uInvViewProj: { value: new Matrix4() }, uCamPos: { value: new Vector3() },
    uSunDir: { value: new Vector3(0, 1, 0) }, uSunColor: { value: new Color() }, uAmbient: { value: new Color() },
    uFog: { value: new Vector4() }, uTime: { value: 0 },
  };
  /** Debug and comparison switches; all true in the game. */
  readonly enable = { ao: true, bloom: true, rays: true, smaa: true, grade: true, adapt: true, grain: true, sharpen: true, vfx: true };

  private sceneRT: WebGLRenderTarget;
  private hdrA = target(1, 1, HalfFloatType, 'hdrA');
  private hdrB = target(1, 1, HalfFloatType, 'hdrB');
  private vfxRT = target(1, 1, HalfFloatType, 'vfx');
  private distortRT = target(1, 1, HalfFloatType, 'distort');
  private ldrA = target(1, 1, UnsignedByteType, 'ldrA');
  private ldrB = target(1, 1, UnsignedByteType, 'ldrB');
  private down: WebGLRenderTarget[] = [];
  private up: WebGLRenderTarget[] = [];
  private raysA = target(1, 1, HalfFloatType, 'raysA');
  private raysB = target(1, 1, HalfFloatType, 'raysB');
  private dofA = target(1, 1, HalfFloatType, 'dofA');
  private dofB = target(1, 1, HalfFloatType, 'dofB');
  private exposure = [target(1, 1, HalfFloatType, 'exposure0', false), target(1, 1, HalfFloatType, 'exposure1', false)];
  private exposureReady = false;
  private n8ao: N8AOPostPass | null = null;
  private smaa: EffectPass | null = null;
  private smaaPreset = -1;

  private readonly uTexel = () => ({ value: new Vector2(1, 1) });
  private readonly black: DataTexture;
  private prefilter = new ScreenPass('BloomPrefilter', S.BLOOM_PREFILTER, {
    tScene: { value: null }, tVfx: { value: null }, uTexel: this.uTexel(), uExposure: { value: 1 },
    uSceneThreshold: { value: 1.6 }, uVfxThreshold: { value: 0.75 }, uVfxGain: { value: 0.9 },
  });
  private downPass = new ScreenPass('BloomDown', S.BLOOM_DOWN, { tSrc: { value: null }, uTexel: this.uTexel() });
  private upPass = new ScreenPass('BloomUp', S.BLOOM_UP, { tSrc: { value: null }, tBase: { value: null }, uTexel: this.uTexel(), uScatter: { value: 0.62 } });
  private raysMask = new ScreenPass('RaysMask', S.RAYS_MASK, {
    tScene: { value: null }, tDepth: this.uniforms.tDepth, uNearFar: this.uniforms.uNearFar, uSun: { value: new Vector2() },
    uTexel: this.uTexel(), uAspect: { value: 1 }, uColor: { value: new Color() },
  });
  private raysBlur = new ScreenPass('RaysBlur', S.RAYS_BLUR, { tSrc: { value: null }, uSun: { value: new Vector2() }, uStep: { value: 0.1 } });
  private exposurePass = new ScreenPass('Exposure', S.EXPOSURE, { tScene: { value: null }, tPrev: { value: null }, uBlend: { value: 1 } });
  private dofDown = new ScreenPass('DofDown', S.DOF_DOWN, {
    tScene: { value: null }, tDepth: this.uniforms.tDepth, uNearFar: this.uniforms.uNearFar, uTexel: this.uTexel(), uFocus: { value: new Vector3() },
  });
  private dofGather = new ScreenPass('DofGather', S.DOF_GATHER, { tSrc: { value: null }, uTexel: this.uTexel(), uRadius: { value: 12 } });
  private dofCompose = new ScreenPass('DofCompose', S.DOF_COMPOSE, { tScene: { value: null }, tDof: { value: null } });
  private motion = new ScreenPass('MotionBlur', S.MOTION, {
    tScene: { value: null }, tDepth: this.uniforms.tDepth, uNearFar: this.uniforms.uNearFar,
    uReproject: { value: new Matrix4() }, uAmount: { value: 0.35 }, uNear: { value: 7 },
  });
  private composite = new ScreenPass('Composite', S.COMPOSITE, {
    tScene: { value: null }, tVfx: { value: null }, tBloom: { value: null }, tRays: { value: null }, tExposure: { value: null },
    tDistort: { value: null }, tDepth: this.uniforms.tDepth, uNearFar: this.uniforms.uNearFar,
    uVfxTexel: this.uTexel(), uResolution: { value: new Vector2() }, uExposure: { value: 1 }, uAdapt: { value: 0.35 },
    uBloom: { value: 0.5 }, uRays: { value: 0 }, uContrast: { value: 1 }, uSaturation: { value: 1 }, uVignette: { value: 0.2 },
    uHealth: { value: 0 }, uTime: this.uniforms.uTime, uAspect: { value: 1 }, uFade: { value: 0 }, uFadeColor: { value: new Color(0) },
    uBalance: { value: new Vector3(1, 1, 1) }, uShadows: { value: new Vector3() }, uHighlights: { value: new Vector3(1, 1, 1) },
    uFlash: { value: new Vector4() },
  });
  private final = new ScreenPass('Final', S.FINAL, {
    tSrc: { value: null }, uTexel: this.uTexel(), uSharpen: { value: 0.12 }, uGrain: { value: 0.022 }, uTime: this.uniforms.uTime,
  });

  private width = 1; private height = 1;
  private prevViewProj = new Matrix4();
  private viewProj = new Matrix4();
  private lastCamera: PerspectiveCamera | null = null;
  private sunScreen = new Vector3();
  private forward = new Vector3();

  constructor(private readonly renderer: WebGLRenderer, scene: Scene, private camera: PerspectiveCamera, private q: QualityConfig) {
    renderer.toneMapping = NoToneMapping;
    renderer.autoClear = true;
    renderer.info.autoReset = false;
    this.black = new DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); this.black.needsUpdate = true;
    this.sceneRT = target(1, 1, HalfFloatType, 'scene');
    this.sceneRT.depthBuffer = true;
    this.sceneRT.depthTexture = new DepthTexture(1, 1, UnsignedIntType);
    this.uniforms.tDepth.value = this.sceneRT.depthTexture;
    for (const s of [this.vfxScene, this.distortScene]) s.matrixWorldAutoUpdate = true;
    this.mainScene = scene;
    this.setQuality(q);
  }
  private mainScene: Scene;

  setQuality(q: QualityConfig): void {
    this.q = q;
    if (q.ao && !this.n8ao) {
      this.n8ao = new N8AOPostPass(this.mainScene, this.camera, this.width, this.height);
      this.n8ao.autoDetectTransparency = false;
      this.n8ao.configuration.transparencyAware = false;
      this.n8ao.configuration.gammaCorrection = false;
      this.n8ao.renderToScreen = false;
      this.n8ao.setDepthTexture(this.sceneRT.depthTexture!);
    }
    if (this.n8ao) {
      const c = this.n8ao.configuration;
      const best = q.level === 'ultra', good = q.level === 'high';
      c.halfRes = !best;
      c.aoSamples = best ? 24 : good ? 16 : 8;
      c.denoiseSamples = best ? 12 : good ? 8 : 4;
      c.denoiseRadius = 12;
      c.aoRadius = 1.9; c.distanceFalloff = 0.9; c.intensity = 2.6;
      c.color.set(0x05070c);
    }
    const preset = q.level === 'ultra' ? SMAAPreset.ULTRA : q.level === 'high' ? SMAAPreset.HIGH : SMAAPreset.MEDIUM;
    if (q.smaa && this.smaaPreset !== preset) {
      this.smaa?.dispose();
      this.smaa = new EffectPass(this.camera, new SMAAEffect({ preset }));
      this.smaa.renderToScreen = false;
      this.smaa.initialize(this.renderer, false, UnsignedByteType);
      this.smaaPreset = preset;
    }
    this.vfxHalf = q.level === 'low' || q.level === 'medium';
    this.composite.setDefine('VFX_HALF', this.vfxHalf);
    this.setSize(this.width, this.height, true);
  }
  private vfxHalf = false;

  /** Size of the internal picture in pixels; the canvas itself can be larger. */
  setSize(w: number, h: number, force = false): void {
    w = Math.max(16, Math.round(w)); h = Math.max(16, Math.round(h));
    if (!force && w === this.width && h === this.height) return;
    this.width = w; this.height = h;
    const q = this.q, off = (t: WebGLRenderTarget, on: boolean, tw: number, th: number) => t.setSize(on ? Math.max(1, tw) : 1, on ? Math.max(1, th) : 1);
    const w2 = Math.ceil(w / 2), h2 = Math.ceil(h / 2), w4 = Math.ceil(w / 4), h4 = Math.ceil(h / 4);
    this.sceneRT.setSize(w, h);
    this.hdrA.setSize(w, h);
    off(this.hdrB, q.dof || q.motionBlur, w, h);
    this.vfxRT.setSize(this.vfxHalf ? w2 : w, this.vfxHalf ? h2 : h);
    off(this.distortRT, this.canDistort, w2, h2);
    this.ldrA.setSize(w, h);
    off(this.ldrB, q.smaa, w, h);
    off(this.raysA, q.godrays, w4, h4); off(this.raysB, q.godrays, w4, h4);
    off(this.dofA, q.dof, w2, h2); off(this.dofB, q.dof, w2, h2);
    for (const t of [...this.down, ...this.up]) t.dispose();
    this.down = []; this.up = [];
    if (q.bloom) {
      let bw = w2, bh = h2;
      for (let i = 0; i < BLOOM_LEVELS && Math.min(bw, bh) > 3; i++) {
        this.down.push(target(bw, bh, HalfFloatType, `bloomDown${i}`));
        this.up.push(target(bw, bh, HalfFloatType, `bloomUp${i}`));
        bw = Math.ceil(bw / 2); bh = Math.ceil(bh / 2);
      }
    }
    this.n8ao?.setSize(w, h);
    this.smaa?.setSize(w, h);
    this.lastCamera = null;
  }

  get size(): { width: number; height: number } { return { width: this.width, height: this.height }; }
  get canDistort(): boolean { return this.q.level === 'high' || this.q.level === 'ultra'; }

  /** Forget the previous frame: use after a camera cut so that motion blur and eye adaptation do not smear across it. */
  cut(): void { this.lastCamera = null; this.exposureReady = false; }

  render(scene: Scene, camera: PerspectiveCamera, air: Atmosphere, f: FrameState): void {
    const r = this.renderer, q = this.q, u = this.uniforms, on = this.enable;
    r.info.reset();
    this.camera = camera;
    camera.updateMatrixWorld();

    // ---- scene
    r.setRenderTarget(this.sceneRT);
    r.autoClear = true;
    r.render(scene, camera);

    // ---- values shared with the effects
    u.uNearFar.value.set(camera.near, camera.far);
    u.uVfxResolution.value.set(this.vfxRT.width, this.vfxRT.height);
    this.viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    u.uInvViewProj.value.copy(this.viewProj).invert();
    u.uCamPos.value.setFromMatrixPosition(camera.matrixWorld);
    u.uSunDir.value.copy(air.sunDir); u.uSunColor.value.copy(air.sunColor); u.uAmbient.value.copy(air.ambient);
    u.uFog.value.set(air.fogColor.r, air.fogColor.g, air.fogColor.b, air.fogDensity);
    u.uTime.value = f.time;

    let hdr = this.sceneRT;
    // ---- ambient occlusion
    if (q.ao && on.ao && this.n8ao) {
      this.n8ao.scene = scene; this.n8ao.camera = camera;
      this.n8ao.render(r, hdr, this.hdrA);
      hdr = this.hdrA;
    }
    // ---- focus blur (menus, dialogue)
    if (q.dof && f.focus.strength > 0.01) {
      const out = hdr === this.hdrA ? this.hdrB : this.hdrA;
      this.dofDown.u.tScene.value = hdr.texture;
      this.dofDown.u.uTexel.value.set(1 / this.width, 1 / this.height);
      this.dofDown.u.uFocus.value.set(f.focus.distance, f.focus.range, f.focus.strength * 2.2);
      this.dofDown.render(r, this.dofA);
      this.dofGather.u.tSrc.value = this.dofA.texture;
      this.dofGather.u.uTexel.value.set(1 / this.dofA.width, 1 / this.dofA.height);
      this.dofGather.u.uRadius.value = this.dofA.height * 0.024;
      this.dofGather.render(r, this.dofB);
      this.dofCompose.u.tScene.value = hdr.texture; this.dofCompose.u.tDof.value = this.dofB.texture;
      this.dofCompose.render(r, out);
      hdr = out;
    }
    // ---- camera motion blur
    if (q.motionBlur && this.lastCamera === camera && f.dt > 0) {
      const out = hdr === this.hdrA ? this.hdrB : this.hdrA;
      this.motion.u.tScene.value = hdr.texture;
      this.motion.u.uReproject.value.multiplyMatrices(this.prevViewProj, u.uInvViewProj.value);
      this.motion.u.uAmount.value = 0.4 * Math.min(2, 1 / 60 / f.dt);
      this.motion.render(r, out);
      hdr = out;
    }
    this.prevViewProj.copy(this.viewProj);
    this.lastCamera = camera;

    // ---- effects
    const vfx = this.vfxActive && on.vfx && scene === this.mainScene;
    if (vfx) {
      r.setRenderTarget(this.vfxRT);
      r.setClearColor(0x000000, 0);
      r.render(this.vfxScene, camera);
    }
    const distort = vfx && this.distortionActive && this.canDistort;
    if (distort) {
      r.setRenderTarget(this.distortRT);
      r.setClearColor(0x000000, 0);
      r.render(this.distortScene, camera);
    }

    // ---- eye adaptation
    const adapt = q.level !== 'low' && on.adapt;
    if (adapt) {
      const [cur, prev] = this.exposure;
      this.exposurePass.u.tScene.value = hdr.texture;
      this.exposurePass.u.tPrev.value = prev.texture;
      this.exposurePass.u.uBlend.value = this.exposureReady ? 1 - Math.exp(-f.dt * 1.4) : 1;
      this.exposurePass.render(r, cur);
      this.exposure = [prev, cur];
      this.exposureReady = true;
    }
    const ev = f.exposure * f.grade.exposure;

    // ---- bloom
    const bloom = q.bloom && on.bloom && this.down.length > 1;
    if (bloom) {
      const p = this.prefilter.u;
      p.tScene.value = hdr.texture; p.tVfx.value = vfx ? this.vfxRT.texture : this.black;
      p.uTexel.value.set(1 / this.width, 1 / this.height); p.uExposure.value = ev;
      this.prefilter.render(r, this.down[0]);
      for (let i = 1; i < this.down.length; i++) {
        const src = this.down[i - 1];
        this.downPass.u.tSrc.value = src.texture; this.downPass.u.uTexel.value.set(1 / src.width, 1 / src.height);
        this.downPass.render(r, this.down[i]);
      }
      let src = this.down[this.down.length - 1];
      for (let i = this.down.length - 2; i >= 0; i--) {
        this.upPass.u.tSrc.value = src.texture; this.upPass.u.tBase.value = this.down[i].texture;
        this.upPass.u.uTexel.value.set(1 / src.width, 1 / src.height);
        this.upPass.render(r, this.up[i]);
        src = this.up[i];
      }
    }

    // ---- light shafts
    let rays = 0;
    if (q.godrays && on.rays && air.sunVisible > 0.02 && !air.interior) {
      camera.getWorldDirection(this.forward);
      const facing = this.forward.dot(air.sunDir);
      if (facing > 0.05) {
        this.sunScreen.copy(air.sunDir).multiplyScalar(1000).add(u.uCamPos.value).project(camera);
        const sx = this.sunScreen.x * 0.5 + 0.5, sy = this.sunScreen.y * 0.5 + 0.5;
        const out = Math.max(Math.abs(this.sunScreen.x), Math.abs(this.sunScreen.y));
        rays = air.sunVisible * Math.min(1, facing * 3) * Math.max(0, 1 - Math.max(0, out - 0.9) / 0.7);
        if (rays > 0.01) {
          const peak = Math.max(air.sunColor.r, air.sunColor.g, air.sunColor.b, 1e-3);
          const m = this.raysMask.u;
          m.tScene.value = hdr.texture; m.uSun.value.set(sx, sy); m.uTexel.value.set(1 / this.raysA.width, 1 / this.raysA.height);
          m.uAspect.value = this.width / this.height;
          m.uColor.value.copy(air.sunColor).multiplyScalar(Math.min(1.4, 0.35 + peak * 0.25) / peak);
          this.raysMask.render(r, this.raysA);
          this.raysBlur.u.uSun.value.set(sx, sy);
          let a = this.raysA, b = this.raysB;
          for (const step of [0.105, 0.0135, 0.0018]) {
            this.raysBlur.u.tSrc.value = a.texture; this.raysBlur.u.uStep.value = step;
            this.raysBlur.render(r, b);
            [a, b] = [b, a];
          }
          this.composite.u.tRays.value = a.texture;
        }
      }
    }

    // ---- composite and tone map
    const c = this.composite, g = on.grade ? f.grade : NEUTRAL;
    c.setDefine('VFX', vfx); c.setDefine('DISTORT', distort); c.setDefine('BLOOM', bloom);
    c.setDefine('RAYS', rays > 0.01); c.setDefine('ADAPT', adapt);
    c.u.tScene.value = hdr.texture; c.u.tVfx.value = this.vfxRT.texture; c.u.tDistort.value = this.distortRT.texture;
    c.u.tBloom.value = bloom ? this.up[0].texture : this.black; c.u.tExposure.value = this.exposure[1].texture;
    c.u.uVfxTexel.value.set(1 / this.vfxRT.width, 1 / this.vfxRT.height);
    c.u.uExposure.value = ev; c.u.uBloom.value = 0.42 * g.bloom; c.u.uRays.value = rays * 0.42;
    c.u.uContrast.value = g.contrast; c.u.uSaturation.value = g.saturation; c.u.uVignette.value = g.vignette;
    c.u.uHealth.value = f.health; c.u.uAspect.value = this.width / this.height;
    c.u.uFade.value = f.fade; c.u.uFadeColor.value.copy(f.fadeColor);
    c.u.uBalance.value.fromArray(g.balance); c.u.uShadows.value.fromArray(g.shadows); c.u.uHighlights.value.fromArray(g.highlights);
    c.u.uFlash.value.copy(f.flash);
    c.render(r, this.ldrA);

    // ---- anti-aliasing, upscale, sharpen, grain
    let ldr = this.ldrA;
    const smaa = q.smaa && on.smaa && this.smaa;
    if (smaa) { this.smaa!.render(r, this.ldrA, this.ldrB, f.dt); ldr = this.ldrB; }
    this.final.setDefine('FXAA', !smaa && on.smaa);
    this.final.u.tSrc.value = ldr.texture; this.final.u.uTexel.value.set(1 / this.width, 1 / this.height);
    this.final.u.uSharpen.value = on.sharpen ? 0.11 : 0;
    this.final.u.uGrain.value = on.grain ? (q.level === 'low' ? 0.012 : 0.02) : 0;
    this.final.render(r, null);
  }

  dispose(): void {
    for (const t of [this.sceneRT, this.hdrA, this.hdrB, this.vfxRT, this.distortRT, this.ldrA, this.ldrB, this.raysA, this.raysB, this.dofA, this.dofB, ...this.exposure, ...this.down, ...this.up]) t.dispose();
    for (const p of [this.prefilter, this.downPass, this.upPass, this.raysMask, this.raysBlur, this.exposurePass, this.dofDown, this.dofGather, this.dofCompose, this.motion, this.composite, this.final]) p.dispose();
    this.n8ao?.dispose(); this.smaa?.dispose(); this.black.dispose();
  }
}

const NEUTRAL: Grade = { exposure: 1, balance: [1, 1, 1], contrast: 1, saturation: 1, shadows: [0, 0, 0], highlights: [1, 1, 1], vignette: 0, bloom: 1 };
