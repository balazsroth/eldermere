import { Color, Vector3, type IUniform, type PerspectiveCamera } from 'three';
import type { CharacterView, QualityConfig, RenderApi, VfxApi, VfxHandle, VfxId } from '../../core/contracts';
import type { EldermereRender } from '../index';
import { Fx, type Ctx, type SpawnOpts } from './core';
import { Decals } from './decals';
import { SCRIPTS } from './effects';
import { AMBIENT, charge, weaponTrail, type AmbientKind, type School, type TrailStyle } from './extras';
import { Flashes } from './lights';
import { Particles } from './particles';
import { Ribbons } from './ribbons';
import { Solids } from './solids';
import { Distortion, Surfaces } from './surfaces';
import { loadVfxTextures } from './textures';

export type { SpawnOpts } from './core';
export type { AmbientKind, School, TrailStyle } from './extras';

/**
 * Reach in metres of each area effect at `scale: 1`. To match a rule with radius r pass `scale: r / VFX_RADIUS[id]`.
 * `telegraph` is different: its scale is the radius itself (see `SpawnOpts` notes in docs of `Vfx.spawn`).
 */
export const VFX_RADIUS: Partial<Record<VfxId, number>> = {
  fireExplosion: 3, frostNova: 5, meteor: 4.5, smokeBomb: 3, poison: 2.5, groundSlam: 4, shieldWave: 5, warCry: 6, arrowRain: 4, rootTrap: 2.2,
  sanctuary: 5, holyLight: 1.6, smite: 2, voidRift: 3.5, summon: 1.6, bossWave: 12, telegraph: 1, curse: 1.2,
};

export interface Vfx extends VfxApi {
  /**
   * Conventions:
   * - Projectiles (fireball, frostLance, shadowBolt, arrow, arrowFire) follow `setPosition`; `stop()` plays their impact.
   *   With `target` and `duration` they fly there on their own.
   * - Area effects sit on the ground: pass the point on the ground. Lasting ones take `duration` or run until `stop()`.
   * - chainLightning, soulDrain, blink, shadowStep go from `at` to `target`. soulDrain flows from `target` to `at`.
   * - slashTrail, daggerTrail: `at` is the chest of the attacker, `dir` where it faces, `follow` optional.
   * - telegraph: circle of radius `scale`; with `dir` a 90 degree cone of that length; with `target` a line, `scale` wide.
   *   It fills up over `duration` and flashes when the blow lands. bossWave runs outwards linearly over `duration`.
   * - `color` recolours hitMagic, telegraph, death, pickup, slashTrail, arcaneShield, levelUp and dust.
   */
  spawn(id: VfxId, at: Vector3, opts?: SpawnOpts): VfxHandle;
  /** Gathering magic at a hand or staff tip; call `stop()` on release. Move it with `setPosition` or `follow`. */
  charge(school: School, at: Vector3, opts?: SpawnOpts): VfxHandle;
  /** A trail that follows the real blade of a character while it swings. */
  weaponTrail(view: CharacterView, seconds: number, style?: TrailStyle): VfxHandle;
  /** Lasting scenery: torches, campfires, braziers, magic crystals, fireflies. Culled by distance, cheap when far away. */
  ambient(kind: AmbientKind, at: Vector3, opts?: SpawnOpts): VfxHandle;
  /** Terrain height, so that debris lands and scorch marks lie on the ground. */
  setGround(fn: (x: number, z: number) => number): void;
  /** Called with a strength of about 0..1 when something heavy hits; the camera may shake. */
  onShake: ((at: Vector3, strength: number) => void) | null;
  /** Resolves when textures are decoded and shaders compiled. Effects before that are silent, not broken. */
  readonly ready: Promise<void>;
  /** Removes everything at once (scene change). */
  clear(): void;
  /** Fixed random seed, for reproducible pictures. */
  seed(n: number): void;
}

export function createVfx(renderApi: RenderApi, quality: QualityConfig): Vfx {
  const render = renderApi as EldermereRender, pipe = render.pipeline;
  if (!pipe) throw new Error('createVfx needs the object returned by createRender');
  let s = 1; const rand = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const lite = quality.level === 'low';
  const tex = loadVfxTextures(`${import.meta.env.BASE_URL}assets/ui/vfx/`, quality.textureSize === 2048 ? 2048 : 1024, render.renderer.capabilities.getMaxAnisotropy());
  const clock: IUniform<number> = { value: 0 };
  const shared: Record<string, IUniform> = { ...pipe.uniforms, uClock: clock };
  const fl = new Flashes(render.scene, { low: 2, medium: 3, high: 4, ultra: 6 }[quality.level], shared);
  const ps = new Particles(pipe.vfxScene, shared, tex, quality.particles, rand);
  ps.density = { low: 0.45, medium: 0.7, high: 1, ultra: 1.3 }[quality.level];
  const rib = new Ribbons(pipe.vfxScene, shared, tex), dec = new Decals(pipe.vfxScene, shared, tex, rand), surf = new Surfaces(pipe.vfxScene, shared, tex, rand);
  const sol = new Solids(render.scene, quality.shadows && !lite);
  const dist = pipe.canDistort ? new Distortion(pipe.distortScene, shared, tex) : null;
  let groundFn: ((x: number, z: number) => number) | null = null;
  let loaded = false;
  const live: Fx[] = [], camPos = new Vector3();

  const ctx: Ctx = {
    ps, rib, dec, surf, sol, fl, dist, cam: camPos, rand, now: 0, time: 0,
    ground(p) { if (!groundFn) return p.y; const h = groundFn(p.x, p.z); return p.y - h > -1 && p.y - h < 6 ? h : p.y; },
    shake(at, k) { vfx.onShake?.(at, k); },
  };
  const make = (at: Vector3, o: SpawnOpts = {}): Fx => {
    const f = new Fx(ctx); f.at.copy(at); f.prev.copy(at);
    if (o.dir && o.dir.lengthSq() > 1e-8) f.dir.copy(o.dir).normalize();
    if (o.target) { f.target.copy(o.target); f.hasTarget = true; if (!o.dir && f.target.distanceToSquared(at) > 1e-6) f.dir.subVectors(f.target, at).normalize(); }
    f.scale = o.scale ?? 1; f.color = o.color === undefined ? null : new Color(o.color); f.duration = o.duration ?? null; f.follow = o.follow ?? null;
    f.tilt = o.tilt ?? null; f.reverse = o.reverse ?? null;
    if (f.follow) { f.follow.getWorldPosition(f.at); f.prev.copy(f.at); }
    return f;
  };
  const start = (f: Fx, script: (c: Ctx, f: Fx) => (dt: number) => boolean): Fx => { if (live.length > 220) { live[0].end(); live.shift(); } f.step = script(ctx, f); live.push(f); return f; };

  const vfx: Vfx = {
    onShake: null,
    ready: tex.ready.then(async () => { loaded = true; try { await warm(); } catch (e) { console.warn('vfx warmup', e); } }),
    spawn(id, at, opts) {
      const script = SCRIPTS[id], f = make(at, opts);
      if (id === 'telegraph') f.tilt = opts?.target ? 2 : opts?.dir ? 1 : 0; // shape
      const flying = opts?.target && opts.duration && (id === 'fireball' || id === 'frostLance' || id === 'shadowBolt' || id === 'arrow' || id === 'arrowFire');
      start(f, script);
      if (flying) {
        const from = at.clone(), to = opts.target!.clone(), T = opts.duration!, inner = f.step;
        f.step = (dt) => { if (!f.stopping) { f.at.lerpVectors(from, to, Math.min(1, f.t / T)); if (f.t >= T) f.stop(); } return inner(dt); };
      }
      return f;
    },
    charge(school, at, opts) { return start(make(at, opts), charge(school)); },
    weaponTrail(view, seconds, style = 'steel') { const f = make(view.weaponTip(new Vector3())); f.duration = seconds; return start(f, weaponTrail(view, style)); },
    ambient(kind, at, opts) { return start(make(at, opts), AMBIENT[kind](camPos)); },
    setGround(fn) { groundFn = fn; },
    clear() { for (const f of live) f.end(); live.length = 0; ps.clear(); sol.clear(); fl.clear(); dec.clear(); },
    seed(n) { s = n | 0; },
    update(dt, camera: PerspectiveCamera) {
      camPos.setFromMatrixPosition(camera.matrixWorld);
      ctx.time += dt; ctx.now += dt; clock.value = ctx.now; ps.now = ctx.now;
      if (ctx.now > 3000) { ps.shift(2000); ctx.now -= 2000; clock.value = ctx.now; ps.now = ctx.now; } // float precision
      rib.begin();
      for (let i = 0; i < live.length; i++) {
        const f = live[i];
        f.t += dt; if (f.since >= 0) f.since += dt;
        if (f.follow) f.follow.getWorldPosition(f.at);
        if (dt > 0) f.vel.subVectors(f.at, f.prev).divideScalar(dt);
        let on = false; try { on = f.step(dt); } catch (e) { console.error('vfx effect failed', e); }
        f.prev.copy(f.at);
        if (!on) { f.end(); live.splice(i--, 1); }
      }
      sol.update(dt); fl.update(dt, ctx.now, camPos);
      const a = ps.update(ctx.now), b = rib.end(), c = dec.update(), d = surf.update();
      pipe.vfxActive = loaded && (a || b || c || d);
      pipe.distortionActive = !!dist?.active;
    },
  };
  // Draws every material once into the effect buffer so that the first spell does not stall.
  async function warm(): Promise<void> {
    const show: { visible: boolean }[] = [ps.body.mesh, ps.light.mesh, rib.mesh, dec.mesh], was = show.map((m) => m.visible); show.forEach((m) => (m.visible = true));
    surf.group.traverse((m) => { if (m !== surf.group && !m.visible) { show.push(m); was.push(false); m.visible = true; } });
    try { await render.renderer.compileAsync(pipe.vfxScene, render.camera); if (dist) await render.renderer.compileAsync(pipe.distortScene, render.camera); }
    finally { show.forEach((m, i) => { m.visible = was[i]; }); }
  }
  render.onContextRestored(() => { for (const t of [tex.sheets, tex.ground, tex.noise, tex.ramps]) t.needsUpdate = true; });
  return vfx;
}
