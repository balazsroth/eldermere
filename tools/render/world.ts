import '../../src/world/index';
import { Vector3 } from 'three';
import type { AnimName, CharacterView, ClassId, MonsterId, QualityLevel, RaceId, VfxHandle, VfxId, Weather } from '../../src/core/contracts';
import { createCharacters } from '../../src/characters';
import { createCinematic, createPreview, createRender, QUALITY, type MoodName } from '../../src/render';
import { createVfx } from '../../src/render/vfx';
import { createWorld } from '../../src/world/index';

const p = new URLSearchParams(location.search), q = { ...QUALITY[(p.get('q') ?? 'high') as QualityLevel] };
if (p.has('pr')) q.pixelRatio = Number(p.get('pr'));
const render = createRender(document.getElementById('c') as HTMLCanvasElement, q); render.setRenderScale(1);
const world = createWorld(render, q); await world.load(() => {});
const vfx = createVfx(render, q); vfx.setGround((x, z) => world.heightAt(x, z)); await vfx.ready;
const cine = createCinematic(render, world), preview = createPreview(render);
const people = createCharacters(null); await people.preload?.();
const GEAR: Record<ClassId, [string, string]> = { wizard: ['staff_ember', 'none'], rogue: ['daggers_iron', 'none'], warrior: ['sword_iron', 'shield_kite'], ranger: ['bow_ash', 'none'], cleric: ['mace_blessed', 'shield_round'], warlock: ['staff_warlock', 'none'] } as never;
const RACE: Partial<Record<ClassId, RaceId>> = { rogue: 'halfling' as RaceId, warrior: 'dwarf' as RaceId, ranger: 'elf' as RaceId }, cast = new Map<string, CharacterView>();
async function hero(cls: ClassId): Promise<CharacterView> {
  let v = cast.get(cls); if (v) return v;
  v = await people.createPlayer({ race: RACE[cls] ?? ('human' as RaceId), body: cls === 'ranger' || cls === 'cleric' ? 'f' : 'm', skin: 1, face: 0, hair: 1, hairColor: 1, beard: cls === 'warrior' ? 1 : 0, eyes: 0, dye: 0 } as never, cls);
  v.setWeapon(GEAR[cls][0] as never, GEAR[cls][1] as never); v.setWeaponDrawn(true); await (v as unknown as { weaponsReady?(): Promise<void> }).weaponsReady?.(); cast.set(cls, v); return v;
}
async function foe(id: MonsterId): Promise<CharacterView> { let v = cast.get(id); if (!v) { v = await people.createMonster(id).catch(() => hero("warlock")); cast.set(id, v); } return v; }
const STAND = { x: Number(p.get('x') ?? -203), z: Number(p.get('z') ?? 106) };
/** Spell on real ground with a dressed caster and a real enemy: caster on the left, enemy `gap` metres to the right. */
interface Duel { cls: ClassId; mon?: MonsterId; fx?: VfxId; t: number; anim?: AnimName; animAt?: number; gap?: number; hour?: number; on?: 'self' | 'foe' | 'mid' | 'fly' | 'beam' | 'trail'; charge?: string; o?: Record<string, unknown>; dist?: number; height?: number; aimY?: number; mood?: MoodName; off?: string[] }
async function duel(d: Duel): Promise<object> {
  const on = render.pipeline.enable as Record<string, boolean>; for (const k of Object.keys(on)) on[k] = !(d.off ?? []).includes(k);
  const a = await hero(d.cls), b = await foe(d.mon ?? ('bandit' as MonsterId)), gap = d.gap ?? 5.2, y = (x: number) => world.heightAt(x, STAND.z), ax = STAND.x - gap / 2, bx = STAND.x + gap / 2;
  world.setTime(d.hour ?? 21.5); world.setWeather('clear', 0); vfx.clear(); preview.active = false; cine.stop(); for (const v of cast.values()) v.root.removeFromParent();
  a.root.position.set(ax, y(ax), STAND.z); a.root.rotation.y = Math.PI / 2; b.root.position.set(bx, y(bx), STAND.z); b.root.rotation.y = -Math.PI / 2; render.scene.add(a.root, b.root);
  const cam = render.camera, D = d.dist ?? 6.4; cam.fov = 42; cam.updateProjectionMatrix(); cam.position.set(STAND.x - 0.5, y(STAND.x) + (d.height ?? 1.9), STAND.z + D); cam.lookAt(STAND.x + 0.1, y(STAND.x) + (d.aimY ?? 1.15), STAND.z); cam.updateMatrixWorld(); render.fade(0, 0);
  render.setMood(d.mood ?? ((d.hour ?? 21.5) > 20 || (d.hour ?? 21.5) < 5 ? 'night' : 'day'), 0);
  for (const v of [a, b]) { v.setLocomotion({ forward: 0, right: 0, vertical: 0, grounded: true, combat: true } as never); for (let i = 0; i < 40; i++) v.update(1 / 60, 5); }
  const lead = d.animAt ?? 0.35; if (d.anim) { void a.play(d.anim, { fade: 0.08 }); for (let i = 0; i < lead * 60; i++) a.update(1 / 60, 5); }
  render.scene.updateMatrixWorld(true); const tip = a.weaponTip(new Vector3()), chest = b.root.position.clone().setY(b.root.position.y + b.height * 0.68), mid = new Vector3(STAND.x, y(STAND.x), STAND.z), dir = chest.clone().sub(tip).normalize(), flat = new Vector3(1, 0, 0);
  vfx.seed(3); let h: VfxHandle | null = null; const mode = d.on ?? 'foe', V = vfx as unknown as { charge(s: string, at: Vector3, o?: object): VfxHandle; weaponTrail(v: CharacterView, s: number, st: string): VfxHandle };
  const go = () => {
    if (d.charge) h = V.charge(d.charge, tip, { scale: 0.9 }); if (mode === 'trail') V.weaponTrail(a, 0.4, 'steel'); if (!d.fx) return;
    if (mode === 'fly') h = vfx.spawn(d.fx, tip, { dir, target: chest, duration: 0.4, ...d.o }); else if (mode === 'beam') h = vfx.spawn(d.fx, tip, { target: chest, ...d.o });
    else h = vfx.spawn(d.fx, mode === 'self' ? a.root.position.clone() : mode === 'mid' ? mid : d.fx.startsWith('hit') || d.fx === 'blockSpark' ? chest : b.root.position.clone(), { dir: flat, follow: mode === 'self' ? a.root : undefined, ...d.o });
  };
  for (let i = 0; i < 3; i++) world.update(0.05, cam, mid); go();
  for (let i = 0; i < Math.max(1, Math.round(d.t * 60)); i++) { a.update(1 / 60, 5); b.update(1 / 60, 5); render.scene.updateMatrixWorld(true); if (d.charge) (h as VfxHandle | null)?.setPosition(a.weaponTip(tip)); vfx.update(1 / 60, cam); }
  render.cut(); render.renderer.info.reset(); render.render(5); render.render(0.016); render.render(0.016); return { calls: render.renderer.info.render.calls };
}
interface Shoot { shot?: number; s?: number; hour?: number; weather?: Weather; mood?: MoodName; fx?: VfxId; t?: number; at?: number[]; look?: number[]; preview?: boolean; cls?: ClassId; zoom?: number; yaw?: number; rect?: number[]; off?: string[] }
async function shoot(o: Shoot): Promise<object> {
  const on = render.pipeline.enable as Record<string, boolean>; for (const k of Object.keys(on)) on[k] = !(o.off ?? []).includes(k);
  for (const v of cast.values()) v.root.removeFromParent();
  if (o.hour !== undefined) world.setTime(o.hour); world.setWeather(o.weather ?? 'clear', 0); vfx.clear(); preview.active = false;
  if (o.at) { cine.stop(); const h = (v: number[]) => new Vector3(v[0], Math.max(0, world.heightAt(v[0], v[2])) + v[1], v[2]); render.camera.position.copy(h(o.at)); render.camera.lookAt(h(o.look!)); render.camera.updateMatrixWorld(); render.fade(0, 0); }
  else cine.show(o.shot ?? 0, o.s ?? 0);
  render.setMood(o.mood ?? 'menu', 0);
  for (let i = 0; i < 3; i++) world.update(0.05, render.camera, cine.focus);
  if (o.fx) { const g = new Vector3(o.look![0], world.heightAt(o.look![0], o.look![2]), o.look![2]); vfx.seed(1); vfx.spawn(o.fx, g, { scale: 1 }); for (let i = 0; i < Math.round((o.t ?? 0.5) * 60); i++) vfx.update(1 / 60, render.camera); }
  if (o.preview) { const v = await hero(o.cls ?? 'wizard'); v.setLocomotion({ forward: 0, right: 0, vertical: 0, grounded: true, combat: false } as never); preview.setCharacter(v); const r = o.rect; preview.setRect(r ? { left: r[0] * innerWidth, top: r[1] * innerHeight, width: r[2] * innerWidth, height: r[3] * innerHeight } : null); preview.zoom(-9); preview.zoom(o.zoom ?? 0); preview.rotate((o.yaw ?? 0) / 0.009); preview.active = true; for (let i = 0; i < 20; i++) preview.update(0.05); }
  render.cut(); render.renderer.info.reset(); render.render(5); render.render(0.016); render.render(0.016);
  return { calls: render.renderer.info.render.calls, tris: render.renderer.info.render.triangles };
}
Object.assign(window, { shoot, duel, render, world, cine, ready: true });
