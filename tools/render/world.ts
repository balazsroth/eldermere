import '../../src/world/index';
import { CapsuleGeometry, Mesh, MeshStandardMaterial, Object3D, Vector3 } from 'three';
import type { QualityLevel, VfxId, Weather } from '../../src/core/contracts';
import { createCinematic, createPreview, createRender, QUALITY, type MoodName } from '../../src/render';
import { createVfx } from '../../src/render/vfx';
import { createWorld } from '../../src/world/index';

const p = new URLSearchParams(location.search), q = { ...QUALITY[(p.get('q') ?? 'high') as QualityLevel] };
q.shadowCascades = Number(p.get('cascades') ?? 4); // src/world needs 4 at the moment
if (p.has('pr')) q.pixelRatio = Number(p.get('pr'));
const render = createRender(document.getElementById('c') as HTMLCanvasElement, q); render.setRenderScale(1);
const world = createWorld(render, q); await world.load(() => {});
const vfx = createVfx(render, q); vfx.setGround((x, z) => world.heightAt(x, z)); await vfx.ready;
const cine = createCinematic(render, world), preview = createPreview(render), hero = new Object3D(), body = new Mesh(new CapsuleGeometry(0.3, 1.2, 8, 24), new MeshStandardMaterial({ color: 0x6b4a33, roughness: 0.7 }));
body.position.y = 0.9; body.castShadow = body.receiveShadow = true; hero.add(body);
interface Shoot { shot?: number; s?: number; hour?: number; weather?: Weather; mood?: MoodName; fx?: VfxId; t?: number; at?: number[]; look?: number[]; preview?: boolean; off?: string[] }
async function shoot(o: Shoot): Promise<object> {
  const on = render.pipeline.enable as Record<string, boolean>; for (const k of Object.keys(on)) on[k] = !(o.off ?? []).includes(k);
  if (o.hour !== undefined) world.setTime(o.hour); world.setWeather(o.weather ?? 'clear', 0); vfx.clear(); preview.active = false;
  if (o.at) { cine.stop(); const h = (v: number[]) => new Vector3(v[0], Math.max(0, world.heightAt(v[0], v[2])) + v[1], v[2]); render.camera.position.copy(h(o.at)); render.camera.lookAt(h(o.look!)); render.camera.updateMatrixWorld(); render.fade(0, 0); }
  else cine.show(o.shot ?? 0, o.s ?? 0);
  render.setMood(o.mood ?? 'menu', 0);
  for (let i = 0; i < 3; i++) world.update(0.05, render.camera, cine.focus);
  if (o.fx) { const g = new Vector3(o.look![0], world.heightAt(o.look![0], o.look![2]), o.look![2]); vfx.seed(1); vfx.spawn(o.fx, g, { scale: 1 }); for (let i = 0; i < Math.round((o.t ?? 0.5) * 60); i++) vfx.update(1 / 60, render.camera); }
  if (o.preview) { preview.setCharacter({ root: hero, height: 1.8, update() {} } as never); preview.active = true; for (let i = 0; i < 20; i++) preview.update(0.05); }
  render.cut(); render.renderer.info.reset(); render.render(5); render.render(0.016); render.render(0.016);
  return { calls: render.renderer.info.render.calls, tris: render.renderer.info.render.triangles };
}
Object.assign(window, { shoot, render, world, cine, ready: true });
