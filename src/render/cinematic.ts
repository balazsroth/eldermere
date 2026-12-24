import { CatmullRomCurve3, MathUtils, Vector3 } from 'three';
import type { Place, PlaceId, RenderApi, WorldApi } from '../core/contracts';
import type { EldermereRender } from './index';

/** Slow composed camera flights for the title screen. */
export interface Cinematic {
  /** Takes over `render.camera`. Starts with the establishing shot over the lake. */
  start(): void;
  /** Gives the camera back exactly as it was. */
  stop(): void;
  /** Jumps to a shot (0..count-1), optionally into the middle of it. */
  show(index: number, seconds?: number): void;
  /** Call before `world.update` and `render.render`. */
  update(dt: number): void;
  /** Point the camera looks at: pass it to `world.update` as the focus. */
  readonly focus: Vector3;
  readonly active: boolean; readonly shot: number; readonly count: number;
}

interface Key { /** World position; y is height above ground or water. */ p: [number, number, number]; look: [number, number, number] }
interface Shot { seconds: number; fov: [number, number]; keys: Key[]; /** Blur depth, metres; none = everything sharp. */ focus?: number }

/** Point on a circle around a place: `deg` 0 = +Z (south), 90 = +X (east). */
function ring(c: Place, deg: number, r: number, h: number): [number, number, number] { const a = MathUtils.degToRad(deg); return [c.x + Math.sin(a) * r, h, c.z + Math.cos(a) * r]; }
/** Compass angle from one place to another in the same convention. */
const bearing = (a: Place, b: Place) => MathUtils.radToDeg(Math.atan2(b.x - a.x, b.z - a.z));

function shots(world: WorldApi): Shot[] {
  const find = (id: PlaceId) => world.places.find((p) => p.id === id), list: Shot[] = [];
  const castle = find('castle'), lake = find('lake'), village = find('mereford');
  if (castle && lake) {
    const to = bearing(castle, lake), look = (h: number, x = 0): Key['look'] => [castle.x + x, h, castle.z];
    // 1. low over the water towards the castle, rising
    list.push({ seconds: 26, fov: [38, 34], keys: [
      { p: ring(castle, to + 13, 330, 3.2), look: look(26) }, { p: ring(castle, to + 9, 285, 5), look: look(27) }, { p: ring(castle, to + 4, 235, 11), look: look(28) }, { p: ring(castle, to - 1, 195, 21), look: look(28) }] });
    // 2. half circle around the towers from high up
    list.push({ seconds: 28, fov: [42, 42], keys: [0, 1, 2, 3].map((i) => ({ p: ring(castle, to + 95 - i * 19, 205 - i * 6, 58 - i * 6), look: look(20 + i) })) });
    // 3. long lens across the lake, sliding sideways: the castle over its reflection
    list.push({ seconds: 24, fov: [28, 26], keys: [0, 1, 2].map((i) => ({ p: ring(castle, to - 22 + i * 7, 345, 4.5 + i * 0.8), look: look(-8, i * 4 - 4) })) });
  }
  if (village) {
    const from = lake ? bearing(village, lake) : 0, look = (h: number): Key['look'] => [village.x, h, village.z];
    // 4. down over the roofs of the village, with the lake behind at the end
    list.push({ seconds: 26, fov: [40, 38], keys: [{ p: ring(village, from + 150, 118, 40), look: look(4) }, { p: ring(village, from + 178, 96, 30), look: look(4) }, { p: ring(village, from + 205, 84, 23), look: lake ? [village.x + (lake.x - village.x) * 0.3, 4, village.z + (lake.z - village.z) * 0.3] : look(4) }] });
  }
  if (!list.length) list.push({ seconds: 30, fov: [45, 45], keys: [{ p: [80, 30, 80], look: [0, 5, 0] }, { p: [-80, 30, 80], look: [0, 5, 0] }] });
  return list;
}

const FADE = 1.6;

export function createCinematic(renderApi: RenderApi, world: WorldApi): Cinematic {
  const render = renderApi as EldermereRender, cam = render.camera, list = shots(world), focus = new Vector3(), at = new Vector3(), look = new Vector3();
  const saved = { p: new Vector3(), q: cam.quaternion.clone(), fov: cam.fov };
  const ground = (x: number, z: number) => Math.max(world.heightAt(x, z), world.waterLevel);
  const curves = list.map((s) => {
    const abs = (v: [number, number, number]) => new Vector3(v[0], ground(v[0], v[2]) + v[1], v[2]);
    const pos = new CatmullRomCurve3(s.keys.map((k) => abs(k.p)), false, 'centripetal'), aim = new CatmullRomCurve3(s.keys.map((k) => abs(k.look)), false, 'centripetal');
    // Clearance over hills between the keys, smoothed along the path so that the camera never jerks.
    const N = 64, q = new Vector3(), lift: number[] = [];
    for (let i = 0; i <= N; i++) { pos.getPoint(i / N, q); let g = -Infinity; for (let k = 0; k < 9; k++) { const r = k ? 9 : 0, a = (k / 8) * Math.PI * 2; g = Math.max(g, ground(q.x + Math.cos(a) * r, q.z + Math.sin(a) * r)); } lift.push(Math.max(0, g + 3 - q.y)); }
    const soft = lift.map((_, i) => { let m = 0; for (let k = -10; k <= 10; k++) { const v = lift[Math.min(N, Math.max(0, i + k))]; m = Math.max(m, v * (0.5 + 0.5 * Math.cos((k / 11) * Math.PI))); } return m; });
    return { pos, aim, lift: (u: number) => { const x = MathUtils.clamp(u, 0, 1) * N, i = Math.min(N - 1, Math.floor(x)); return MathUtils.lerp(soft[i], soft[i + 1], x - i); } };
  });
  let on = false, index = 0, t = 0, time = 0, out = false;
  const place = () => {
    const s = list[index], c = curves[index], u = MathUtils.clamp(t / s.seconds, 0, 1);
    c.pos.getPoint(u, at); at.y += c.lift(u); c.aim.getPoint(u, look);
    // breath of a heavy crane, not a handheld shake
    at.y += Math.sin(time * 0.37) * 0.12; look.x += Math.sin(time * 0.23) * 0.35; look.y += Math.sin(time * 0.31 + 1) * 0.25;
    cam.position.copy(at); cam.lookAt(look); const fov = MathUtils.lerp(s.fov[0], s.fov[1], u);
    if (Math.abs(cam.fov - fov) > 1e-4) { cam.fov = fov; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld(); focus.copy(look);
  };
  const enter = (i: number, at0 = 0) => { index = ((i % list.length) + list.length) % list.length; t = at0; out = false; place(); render.cut(); };
  return {
    focus, count: list.length,
    get active() { return on; }, get shot() { return index; },
    start() { if (on) return; on = true; saved.p.copy(cam.position); saved.q.copy(cam.quaternion); saved.fov = cam.fov; render.setMood('menu', 0); enter(0); render.fade(1, 0); render.fade(0, FADE * 1.5); },
    stop() { if (!on) return; on = false; cam.position.copy(saved.p); cam.quaternion.copy(saved.q); cam.fov = saved.fov; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); render.fade(0, 0.3); render.cut(); },
    show(i, seconds = 0) { if (!on) this.start(); enter(i, seconds); render.fade(0, 0); },
    update(dt) {
      if (!on) return; time += dt; t += dt;
      if (!out && t > list[index].seconds - FADE) { out = true; render.fade(1, FADE * 0.9); }
      if (t >= list[index].seconds) { enter(index + 1); render.fade(0, FADE); } else place();
    },
  };
}
