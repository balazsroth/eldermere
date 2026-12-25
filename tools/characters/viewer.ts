/**
 * Character viewer. Query parameters:
 *  race, body, cls, face, skin, hair, hairColor, beard, eyes, dye   one character (comma lists make a row; the longest list wins)
 *  npc=name[,name]   mon=id[,id]   weapon=id  off=id  drawn=0
 *  clip=AnimName, times=0.1,0.5 (fractions of the action; makes a row), layer=upper, fwd/right (m/s), combat=1, t (settle seconds)
 *  hooks=1  loads the world's shader hooks first, as the game does
 *  lose=1  loses and restores the graphics context, then draws again
 *  raw=clip:seconds,...  shows raw library clips side by side
 *  cam=full|face|bust|back|side|hand, az, el, dist, tx, ty, tz, gap, light=day|dusk|crypt, lod=0..2, dt, fx=dissolve:0.5
 * window.ready is set when the picture is complete.
 */
import { ACESFilmicToneMapping, Fog, AmbientLight, Color, DirectionalLight, EquirectangularReflectionMapping, Mesh, MeshStandardMaterial, PCFShadowMap, PMREMGenerator, PerspectiveCamera, PlaneGeometry, Scene, Vector3, WebGLRenderer } from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { AnimName, CharacterView, ClassId, MonsterId, WeaponModelId } from '../../src/core/contracts';
import { createCharacters } from '../../src/characters';
import { Weapon } from '../../src/characters/weapons';
import { loadManifest } from '../../src/characters/data';
import { makeFx } from '../../src/characters/materials';

const q = new URLSearchParams(location.search), s = (k: string, d = '') => q.get(k) ?? d, n = (k: string, d: number) => (q.has(k) ? +q.get(k)! : d), list = (k: string, d = '') => s(k, d).split(',');
declare global { interface Window { ready?: boolean; error?: string; views: CharacterView[]; info?: unknown } }
window.addEventListener('error', (e) => { window.error = String(e.message); }); window.addEventListener('unhandledrejection', (e) => { window.error = String((e.reason as Error)?.stack ?? e.reason); });

let fogged = false;
async function main() {
  if (s('hooks') === '1') { const { installWorldHooks } = await import('../../src/world/atmo/hooks'); installWorldHooks(); fogged = true; }
  const r = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setPixelRatio(1); r.setSize(innerWidth, innerHeight); r.toneMapping = ACESFilmicToneMapping; r.toneMappingExposure = n('exp', 0.8); r.shadowMap.enabled = true; r.shadowMap.type = PCFShadowMap; document.body.append(r.domElement);
  const scene = new Scene(); if (fogged) scene.fog = new Fog(0x7d8890, 50, 900); const light = s('light', 'day'); const pm = new PMREMGenerator(r);
  scene.background = new Color(light === 'crypt' ? '#15191c' : light === 'dusk' ? '#4d4a55' : '#7d8890');
  const hdr = s('hdr'); if (hdr) { const t = await new HDRLoader().loadAsync(hdr); t.mapping = EquirectangularReflectionMapping; scene.environment = pm.fromEquirectangular(t).texture; } else scene.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture;
  scene.environmentIntensity = n('env', light === 'crypt' ? 0.18 : light === 'dusk' ? 0.35 : hdr ? 0.9 : 0.55); scene.add(new AmbientLight(0x8d8a80, 0.18));
  const sun = new DirectionalLight(light === 'crypt' ? 0x9fc4d8 : 0xfff0dc, light === 'crypt' ? 1.6 : n('sun', 2.6)); sun.position.set(2.4, 4.2, 3.6).multiplyScalar(2); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = 0.012; sun.shadow.bias = -0.0002; scene.add(sun, sun.target);
  const rim = new DirectionalLight(0xbfd4ff, 0.7); rim.position.set(-3, 3.5, -4); scene.add(rim);
  const ground = new Mesh(new PlaneGeometry(60, 60), new MeshStandardMaterial({ color: light === 'crypt' ? 0x2a2e30 : 0x6d6a63, roughness: 0.95 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  if (q.has('weapons')) {          // weapons on their own, side by side
    const m = await loadManifest(), ids = s('weapons') === 'all' ? Object.keys(m.weapons) : list('weapons'), gap = n('gap', 0.42), cam = new PerspectiveCamera(20, innerWidth / innerHeight, 0.02, 100), W = (ids.length - 1) * gap;
    for (const [i, id] of ids.entries()) { const w = await Weapon.create(id as WeaponModelId, m, makeFx()); if (!w) continue; w.group.position.set(i * gap - W / 2, n('y', 1.05), 0); w.group.rotation.y = n('yaw', 25) * Math.PI / 180; w.setLod(n('lod', 0)); scene.add(w.group); }
    const vh = n('vh', Math.max(2.2, (W + 0.6) / cam.aspect)), d = vh / 2 / Math.tan(Math.PI / 18), ty = n('ty', 1.05), tx = n('tx', 0); cam.position.set(tx, ty + n('up', 0.3), d); cam.lookAt(tx, ty, 0); Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 0.5, far: 30 }); r.render(scene, cam); window.ready = true; return;
  }
  const f = createCharacters(null), views: CharacterView[] = []; window.views = views;
  const npc = q.has('npc') ? list('npc') : [], mon = q.has('mon') ? list('mon') : [], keys = ['race', 'body', 'cls', 'face', 'skin', 'hair', 'hairColor', 'beard', 'eyes', 'dye', 'weapon', 'off'] as const, def: Record<string, string> = { race: 'human', body: 'm', cls: 'wizard', face: '0', skin: '0', hair: '1', hairColor: '2', beard: '0', eyes: '0', dye: '0', weapon: '', off: '' };
  const L = Object.fromEntries(keys.map((k) => [k, list(k, def[k])])) as Record<(typeof keys)[number], string[]>, times = q.has('times') ? list('times').map(Number) : [], clips = q.has('clip') ? list('clip') : [];
  const count = Math.max(npc.length + mon.length, ...(npc.length + mon.length ? [0] : keys.map((k) => L[k].length)), 1), raw = q.has('raw') ? list('raw') : [], reps = raw.length || Math.max(1, times.length) * Math.max(1, clips.length), at = (k: (typeof keys)[number], i: number) => L[k][i % L[k].length];
  const DW: Record<string, [string, string]> = { wizard: ['staff_ember', 'none'], rogue: ['daggers_iron', 'none'], warrior: ['sword_iron', 'shield_kite'], ranger: ['bow_ash', 'none'], cleric: ['mace_blessed', 'shield_round'], warlock: ['staff_warlock', 'wand_grimoire'] };
  for (let i = 0; i < count; i++) for (let k = 0; k < reps; k++) {
    let v: CharacterView;
    if (i < npc.length) v = await f.createNpc(npc[i]); else if (i < npc.length + mon.length) v = await f.createMonster(mon[i - npc.length] as MonsterId);
    else { v = await f.createPlayer({ race: at('race', i) as never, body: at('body', i) as never, face: +at('face', i), skin: +at('skin', i), hair: +at('hair', i), hairColor: +at('hairColor', i), beard: +at('beard', i), eyes: +at('eyes', i), dye: +at('dye', i) }, at('cls', i) as ClassId); const w = DW[at('cls', i)] ?? ['none', 'none']; v.setWeapon((at('weapon', i) || w[0]) as WeaponModelId, (at('off', i) || (at('weapon', i) ? 'none' : w[1])) as WeaponModelId); }
    if (s('drawn') === '0') v.setWeaponDrawn(false); await (v as unknown as { weaponsReady?: () => Promise<void> }).weaponsReady?.(); views.push(v); scene.add(v.root);
  }
  const rows = n('rows', 1), per = Math.ceil(views.length / rows), hgt = Math.max(...views.map((v) => v.height)), gap = n('gap', hgt * 0.62), rowGap = n('rowgap', hgt * 1.15), settle = n('t', 0.7), dt = n('dt', 1 / 60);
  views.forEach((v, i) => {
    v.root.position.set(((i % per) - (per - 1) / 2) * gap, 0, -Math.floor(i / per) * rowGap); v.root.rotation.y = n('yaw', 0) * Math.PI / 180; v.setLocomotion({ forward: n('fwd', 0), right: n('right', 0), vertical: 0, grounded: s('air') !== '1', swimming: s('swim') === '1', crouching: s('crouch') === '1', combat: s('combat') === '1' });
    if (q.has('look')) v.lookAt(new Vector3(...(list('look').map(Number) as [number, number, number])).add(v.root.position)); const run = (sec: number) => { const h = v as unknown as { settle?: (a: number, b: number) => void }; if (h.settle) h.settle(sec, dt); else for (let t = 0; t < sec; t += dt) v.update(dt, n('lodd', 1)); };
    if (raw.length) { const a = (v as unknown as { anim: { idleClip: string; time: number; stance: string } }).anim, [c, f] = raw[i % reps].split(':'); a.stance = 'none'; a.idleClip = c; a.time = +(f ?? 0.4) * 2; }
    run(settle); if (clips.length) { const k = i % reps, name = clips[Math.floor(k / Math.max(1, times.length))] as AnimName; void v.play(name, { fade: 0.08, layer: s('layer') as never || undefined, duration: 1 }); run(Math.max(dt, times.length ? times[k % times.length] : 0.5)); }
    if (q.has('fx')) { const [k, a] = s('fx').split(':'); v.setEffect(k as never, +a); } v.update(1e-4, [1, 20, 60][n('lod', 0)]);
  });
  const cam = new PerspectiveCamera(n('fov', 28), innerWidth / innerHeight, 0.02, 200), mode = s('cam', 'full'), H = views[0].height, eye = H * 0.935, W = (per - 1) * gap;
  const pre: Record<string, [number, number, number, number]> = { full: [H * 0.5, 0, 0, Math.max(H * 1.12, (W + H * 0.7) / cam.aspect)], face: [eye - H * 0.005, 12, 2, Math.max(H * 0.20, (W + H * 0.12) / cam.aspect)], bust: [H * 0.82, 14, 3, Math.max(H * 0.42, (W + H * 0.4) / cam.aspect)], back: [H * 0.5, 180, 4, Math.max(H * 1.12, (W + H * 0.7) / cam.aspect)], side: [H * 0.5, 90, 2, H * 1.12] };
  const [ty0, az0, el0, vh] = pre[mode] ?? pre.full, az = n('az', az0) * Math.PI / 180, el = n('el', el0) * Math.PI / 180, dist = n('dist', vh / 2 / Math.tan(cam.fov * Math.PI / 360)), T = new Vector3(n('tx', 0), n('ty', ty0), n('tz', mode === 'face' ? 0.05 : 0));
  cam.position.set(T.x + Math.sin(az) * Math.cos(el) * dist, T.y + Math.sin(el) * dist, T.z + Math.cos(az) * Math.cos(el) * dist); cam.lookAt(T); const e = Math.max(W / 2 + H, H * (rows + 0.3)); Object.assign(sun.shadow.camera, { left: -e, right: e, top: e, bottom: -e, near: 0.5, far: 30 });
  if (mode === 'face' || mode === 'bust') { const k = W / 2 + H * 0.35; sun.target.position.copy(T); sun.position.add(T); Object.assign(sun.shadow.camera, { left: -k, right: k, top: k, bottom: -k }); }
  scene.updateMatrixWorld(true); r.render(scene, cam); window.info = { tris: r.info.render.triangles, calls: r.info.render.calls, programs: r.info.programs?.length };
  if (s('lose') === '1') {          // takes the graphics context away and gives it back
    const { surviveContextLoss } = await import('../../src/characters/data'); surviveContextLoss(r.domElement); const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms)); r.forceContextLoss(); await wait(400); r.forceContextRestore(); await wait(200); r.render(scene, cam); await wait(9000); r.render(scene, cam); r.render(scene, cam); const gone = new Set<string>(); scene.traverse((o) => { const me = o as Mesh, l = [me.material].flat() as MeshStandardMaterial[]; for (const m of l) for (const x of Object.values({ ...m, ...(m?.userData?.u ? Object.fromEntries(Object.entries(m.userData.u as Record<string, { value: unknown }>).map(([k, v]) => [k, v.value])) : {}) })) { const t = x as { isTexture?: boolean; image?: { width: number }; name: string }; if (t?.isTexture && t.image && t.image.width === 4) gone.add(t.name); } }); console.warn("still grey:", [...gone].join());
  }
  if (s('live') === '1') { let last = performance.now(); r.setAnimationLoop((t) => { const d = Math.min(0.05, (t - last) / 1000); last = t; for (const v of views) v.update(d, 2); r.render(scene, cam); }); }
  window.ready = true;
}
void main();
