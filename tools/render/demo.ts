import * as T from 'three';
import { createPreview, createRender, QUALITY, type MoodName } from '../../src/render/index';
import { createVfx } from '../../src/render/vfx/index';
import type { QualityLevel, VfxHandle, VfxId } from '../../src/core/contracts';
import { buildStage, figure } from './stage';

const p = new URLSearchParams(location.search);
const q = QUALITY[(p.get('q') ?? 'high') as QualityLevel];
const canvas = document.getElementById('c') as HTMLCanvasElement;
const log = document.getElementById('log')!;
const render = createRender(canvas, { ...q, pixelRatio: Number(p.get('pr') ?? q.pixelRatio) });
render.setTargetFps(0);
const tod = p.get('tod') ?? 'night';
buildStage(render.scene, tod);
const caster = figure(); caster.position.set(-2.6, 0, 1.2); caster.rotation.y = Math.PI / 2; render.scene.add(caster);
const foe = figure(0x3b2020); foe.position.set(3.2, 0, 0); foe.rotation.y = -Math.PI / 2; render.scene.add(foe);
render.camera.position.set(0.3, 2.3, 8.2); render.camera.lookAt(0.3, 1.2, 0);
const cam = p.get('cam')?.split(',').map(Number);
if (cam) { render.camera.position.set(cam[0], cam[1], cam[2]); render.camera.lookAt(cam[3], cam[4], cam[5]); }
render.camera.fov = Number(p.get('fov') ?? 50); render.camera.updateProjectionMatrix();
const on = render.pipeline.enable as Record<string, boolean>;
if (p.get('post') === '0') for (const k of Object.keys(on)) if (k !== 'vfx') on[k] = false;
for (const k of (p.get('off') ?? '').split(',')) if (k in on) on[k] = false;
render.setMood((p.get('mood') ?? (tod === 'night' ? 'night' : tod === 'dusk' ? 'golden' : 'day')) as MoodName, 0);
if (p.get('health')) render.setLowHealth(Number(p.get('health')));
if (p.get('focus')) render.setFocus(Number(p.get('focus')), { seconds: 0.01 });
render.resize();

const vfx = createVfx(render, q);
const V = (x: number, y: number, z: number) => new T.Vector3(x, y, z);
const tip = V(-1.95, 1.75, 1.0), chest = V(3.1, 1.2, 0), foot = V(3.2, 0, 0), mid = V(0.8, 0, 0.6), me = V(-2.6, 0, 1.2);
const color = p.get('color') ? parseInt(p.get('color')!, 16) : undefined, scale = Number(p.get('scale') ?? 1);
const base = { scale, color };
/** How each effect is staged. The returned function runs every step before the effects update. */
type Drive = (t: number) => void;
const fly = (id: VfxId, speed: number, impact?: VfxId): (() => Drive) => () => {
  const dir = chest.clone().sub(tip), L = dir.length(); dir.normalize(); const h = vfx.spawn(id, tip, { ...base, dir }); let hit = false; const T0 = L / speed;
  return (t) => { if (t < T0) h.setPosition(tip.clone().addScaledVector(dir, t * speed)); else if (!hit) { hit = true; h.setPosition(chest); h.stop(); if (impact) vfx.spawn(impact, chest, { ...base, dir: dir.clone().negate() }); } };
};
const at = (id: VfxId, pos: T.Vector3, o: object = {}): (() => Drive) => () => { vfx.spawn(id, pos, { ...base, ...o }); return () => {}; };
const STAGE: Partial<Record<string, () => Drive>> = {
  fireball: fly('fireball', 14, 'fireExplosion'), frostLance: fly('frostLance', 14), shadowBolt: fly('shadowBolt', 12), arrow: fly('arrow', 22, 'hitSpark'), arrowFire: fly('arrowFire', 20),
  chainLightning: at('chainLightning', tip, { target: chest }), soulDrain: at('soulDrain', tip, { target: chest }), blink: at('blink', me, { target: mid }), shadowStep: at('shadowStep', me, { target: mid }),
  slashTrail: at('slashTrail', V(-0.9, 1.15, 1), { dir: V(1, 0, 0.55) }), daggerTrail: at('daggerTrail', V(-0.9, 1.15, 1), { dir: V(1, 0, 0.55) }),
  shieldWave: at('shieldWave', V(-2.2, 1, 1.1), { dir: V(1, 0, -0.1) }), arcaneShield: at('arcaneShield', me, { duration: 2.2 }), heal: at('heal', me), levelUp: at('levelUp', me), warCry: at('warCry', me),
  poison: at('poison', foot, { duration: 3 }), curse: at('curse', foot, { duration: 3 }), hitSpark: at('hitSpark', chest, { dir: V(-1, 0.3, 0.3) }), hitMagic: at('hitMagic', chest), blockSpark: at('blockSpark', chest, { dir: V(-1, 0.3, 0.4) }),
  holyLight: at('holyLight', foot), smite: at('smite', foot), rootTrap: at('rootTrap', foot, { duration: 2.4 }), death: at('death', foot), pickup: at('pickup', V(0.6, 0.2, 2), { target: V(-1, 1, 2) }), dust: at('dust', V(0.6, 0, 1.4)), splash: at('splash', V(0.6, 0.02, 2)),
  telegraphCone: () => { vfx.spawn('telegraph', V(-2, 0, 1), { ...base, scale: 5 * scale, dir: V(1, 0, 0), duration: 1.2 }); return () => {}; },
  telegraphLine: () => { vfx.spawn('telegraph', V(-2.4, 0, 1), { ...base, scale: 1.6 * scale, target: V(5, 0, 0.5), duration: 1.2 }); return () => {}; },
  telegraph: at('telegraph', mid, { scale: 3 * scale, duration: 1.2 }), voidRift: at('voidRift', mid, { duration: 3 }), sanctuary: at('sanctuary', V(-0.5, 0, -0.5), { duration: 4 }),
  ambient: () => { vfx.ambient('campfire', V(0.4, 0.05, 1.5)); vfx.ambient('torch', V(-4.6, 2.1, -0.5)); vfx.ambient('brazier', V(4.6, 1.25, -3.4)); vfx.ambient('crystal', V(-2.2, 1.94, 1.6)); vfx.ambient('candle', V(2.2, 0.25, 2.6)); vfx.ambient('fireflies', V(2, 0, 0)); return () => {}; },
};
for (const s of ['ember', 'frost', 'storm', 'holy', 'shadow', 'nature', 'arcane'] as const) STAGE[`charge_${s}`] = () => { const h = vfx.charge(s, tip.clone().add(V(-0.25, 0.18, 0.2)), base); return (t) => { if (t > 1.6) h.stop(); }; };
const fx = p.get('fx') ?? 'none';
let drive: Drive = () => {};
const shakes: number[] = []; vfx.onShake = (_, k) => shakes.push(k);

const STEP = 1 / 60;
function begin(id: string): void {
  vfx.clear(); vfx.seed(Number(p.get('seed') ?? 1)); caster.visible = foe.visible = p.get('figures') !== '0';
  drive = id === 'none' ? () => {} : STAGE[id]?.() ?? at(id as VfxId, mid)();
}
let clock = 0;
function step(dt: number): void { clock += dt; drive(clock); vfx.update(dt, render.camera); }

/** Renders effect `id` exactly `t` seconds after its spawn. The same arguments always give the same picture. */
async function shoot(id: string, t: number): Promise<void> {
  begin(id); clock = 0; for (let i = 0; i < Math.max(1, Math.round(t / STEP)); i++) step(STEP);
  render.cut(); render.render(STEP); render.render(0);
}
const api = window as unknown as { ready: boolean; shoot: typeof shoot; vfx: typeof vfx; render: typeof render };
api.shoot = shoot; api.vfx = vfx; api.render = render;
await vfx.ready;
render.render(5);
if (p.has('preview')) {
  // ?preview=x,y,w,h (fractions of the window)&yaw=&zoom=
  const pv = createPreview(render), f = figure(0x54402f); let r = 0;
  pv.setCharacter({ root: f, height: 1.82, update() {} } as never);
  const v = p.get('preview')!.split(',').map(Number); if (v.length === 4) pv.setRect({ left: v[0] * innerWidth, top: v[1] * innerHeight, width: v[2] * innerWidth, height: v[3] * innerHeight });
  pv.rotate(Number(p.get('yaw') ?? 0) / 0.009); pv.zoom(Number(p.get('zoom') ?? 0)); pv.active = true; pv.update(3); for (r = 0; r < 30; r++) pv.update(0.1); render.render(0.5); render.render(0.5); render.render(0);
  api.ready = true; await new Promise(() => {});
}
if (p.has('t') || fx === 'none') { await shoot(fx, Number(p.get('t') ?? 0)); api.ready = true; }
else {
  let last = performance.now(), repeat = 0; begin(fx); api.ready = true;
  const loop = (now: number) => { const dt = Math.min(0.05, (now - last) / 1000); last = now; repeat += dt; if (repeat > Number(p.get('loop') ?? 5)) { repeat = 0; begin(fx); clock = 0; } step(dt); render.render(dt); log.textContent = `${fx}  ${render.fps.toFixed(0)} fps  x${render.resolutionScale.toFixed(2)}  ${render.renderer.info.render.calls} calls`; requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
}
