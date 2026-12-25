/**
 * World viewer. Query: x,y,z (y = height above ground unless abs=1), tx,ty,tz (same) or yaw,pitch, fov, hour, weather,
 * q (low|medium|high|ultra), w,h (size), warm (frames), crypt=1, hud=1. Free flight: WASD, mouse drag, Q/E, shift, T time.
 */
import '../../src/world/index';
import { ACESFilmicToneMapping, Frustum, Matrix4, Sphere, HalfFloatType, Mesh, MeshStandardMaterial, NoToneMapping, OrthographicCamera, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget, WebGLRenderer, DepthTexture, FloatType, CapsuleGeometry, SRGBColorSpace } from 'three';
import type { QualityConfig, QualityLevel, RenderApi, Weather } from '../../src/core/contracts';
import { createWorld } from '../../src/world/index';

const Q = new URLSearchParams(location.search), num = (k: string, d: number) => (Q.has(k) ? Number(Q.get(k)) : d);
export const PRESETS: Record<QualityLevel, QualityConfig> = {
  low: { level: 'low', pixelRatio: 0.85, shadows: true, shadowMapSize: 1024, shadowCascades: 2, shadowDistance: 70, ao: false, bloom: true, godrays: false, dof: false, motionBlur: false, smaa: false, volumetricClouds: false, reflections: 'sky', viewDistance: 700, grassDistance: 35, grassDensity: 0.35, treeDensity: 0.55, textureSize: 1024, particles: 0.3 },
  medium: { level: 'medium', pixelRatio: 1, shadows: true, shadowMapSize: 1536, shadowCascades: 3, shadowDistance: 110, ao: true, bloom: true, godrays: true, dof: false, motionBlur: false, smaa: true, volumetricClouds: false, reflections: 'sky', viewDistance: 1200, grassDistance: 55, grassDensity: 0.6, treeDensity: 0.8, textureSize: 1024, particles: 0.6 },
  high: { level: 'high', pixelRatio: 1, shadows: true, shadowMapSize: 2048, shadowCascades: 4, shadowDistance: 170, ao: true, bloom: true, godrays: true, dof: true, motionBlur: false, smaa: true, volumetricClouds: false, reflections: 'planar', viewDistance: 3000, grassDistance: 80, grassDensity: 1, treeDensity: 1, textureSize: 2048, particles: 1 },
  ultra: { level: 'ultra', pixelRatio: 1, shadows: true, shadowMapSize: 3072, shadowCascades: 4, shadowDistance: 240, ao: true, bloom: true, godrays: true, dof: true, motionBlur: true, smaa: true, volumetricClouds: true, reflections: 'planar', viewDistance: 4000, grassDistance: 110, grassDensity: 1.4, treeDensity: 1, textureSize: 2048, particles: 1.5 },
};
const W = num('w', innerWidth), H = num('h', innerHeight);
const canvas = document.createElement('canvas'); document.body.appendChild(canvas);
const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(1); renderer.setSize(W, H); renderer.toneMapping = NoToneMapping; renderer.info.autoReset = false;
const scene = new Scene(), camera = new PerspectiveCamera(num('fov', 55), W / H, 0.1, 4000);
const target = new WebGLRenderTarget(W, H, { type: HalfFloatType, samples: 0 }); target.depthTexture = new DepthTexture(W, H, FloatType);
const outCam = new OrthographicCamera(-1, 1, 1, -1, 0, 1), outScene = new Scene();
const blurA = new WebGLRenderTarget(W >> 2, H >> 2, { type: HalfFloatType, depthBuffer: false }), blurB = blurA.clone();
const FV = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy,0.,1.); }';
const down = new ShaderMaterial({ vertexShader: FV, fragmentShader: 'varying vec2 vUv; uniform sampler2D t; void main(){ vec3 c = min(texture2D(t,vUv).rgb, vec3(12.)); float l = max(c.r,max(c.g,c.b)); gl_FragColor = vec4(c*smoothstep(.9,2.5,l),1.); }', uniforms: { t: { value: target.texture } }, depthTest: false });
const blur = new ShaderMaterial({ vertexShader: FV, fragmentShader: 'varying vec2 vUv; uniform sampler2D t; uniform vec2 d; void main(){ vec3 c=vec3(0.); float w=0.; for(int i=-10;i<=10;i++){ float g=exp(-float(i*i)/36.); c+=texture2D(t,vUv+d*float(i)).rgb*g; w+=g; } gl_FragColor=vec4(c/w,1.); }', uniforms: { t: { value: null }, d: { value: new Vector2() } }, depthTest: false });
const outMat = new ShaderMaterial({ vertexShader: FV, fragmentShader: 'varying vec2 vUv; uniform sampler2D t, b; void main(){ gl_FragColor = vec4(texture2D(t, vUv).rgb + texture2D(b,vUv).rgb*.12, 1.); \n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }', uniforms: { t: { value: target.texture }, b: { value: blurA.texture } }, depthTest: false });
const quad = new Mesh(new PlaneGeometry(2, 2), outMat); quad.frustumCulled = false; outScene.add(quad);
const pass = (m: ShaderMaterial, rt: WebGLRenderTarget | null) => { quad.material = m; renderer.setRenderTarget(rt); renderer.render(outScene, outCam); };
const quality = { ...PRESETS[(Q.get('q') ?? 'high') as QualityLevel] };
for (const k of ['shadowMapSize', 'grassDistance', 'grassDensity', 'treeDensity', 'shadowDistance'] as const) if (Q.has(k)) quality[k] = num(k, 1);
if (Q.get('refl')) quality.reflections = Q.get('refl') as QualityConfig['reflections'];
const stats = { calls: 0, triangles: 0 };
const api: RenderApi = {
  renderer, scene, camera, fps: 60, setQuality() {}, resize() {}, flash() {}, setLowHealth() {},
  render() {
    renderer.info.reset();
    renderer.setRenderTarget(target); renderer.render(scene, camera);
    stats.calls = renderer.info.render.calls; stats.triangles = renderer.info.render.triangles;
    pass(down, blurA); blur.uniforms.t.value = blurA.texture; blur.uniforms.d.value.set(4 / W, 0); pass(blur, blurB); blur.uniforms.t.value = blurB.texture; blur.uniforms.d.value.set(0, 4 / H); pass(blur, blurA);
    renderer.toneMapping = ACESFilmicToneMapping; pass(outMat, null); renderer.toneMapping = NoToneMapping;
  },
};
void SRGBColorSpace;
const world = createWorld(api, quality); (window as any).world = world; (window as any).THREEcam = camera;
const label = document.getElementById('s')!;
(window as any).ready = false; (window as any).fail = null;
addEventListener('error', (e) => { (window as any).fail = String(e.message); });
addEventListener('unhandledrejection', (e) => { (window as any).fail = String((e.reason as Error)?.stack ?? e.reason); });

function place(p: URLSearchParams): Vector3 {
  const g = (k: string, d: number) => (p.has(k) ? Number(p.get(k)) : d), abs = p.has('abs');
  const base = (x: number, z: number) => (abs ? 0 : Math.max(0, world.heightAt(x, z)));
  const x = g('x', -150), z = g('z', 130); camera.position.set(x, base(x, z) + g('y', 1.7), z);
  camera.fov = g('fov', 55); camera.updateProjectionMatrix(); const t = new Vector3();
  if (p.has('tx')) { const tx = g('tx', 0), tz = g('tz', 0); t.set(tx, base(tx, tz) + g('ty', 2), tz); }
  else { const yaw = g('yaw', 0), pi = g('pitch', 0); t.set(Math.sin(yaw) * Math.cos(pi), Math.sin(pi), Math.cos(yaw) * Math.cos(pi)).add(camera.position); }
  camera.lookAt(t); camera.updateMatrixWorld(); return t;
}
/** Renders one view: the screenshot script calls this repeatedly without reloading. */
async function shoot(query: string): Promise<object> {
  const p = new URLSearchParams(query); place(p);
  if (p.has('hour')) world.setTime(Number(p.get('hour')));
  if (p.has('weather')) world.setWeather(p.get('weather') as Weather, 0);
  world.setInterior(p.get('crypt') === '1' ? 'crypt' : 'none');
  for (const k of (p.get('props') ?? '').split(',').filter(Boolean)) { const [id, st] = k.split(':'); world.setProp(id, (st ?? 'open') as 'open'); }
  const f = camera.position.clone(); const n = Number(p.get('warm') ?? 3), dt = Number(p.get('dt') ?? 0.05); const t0 = performance.now();
  for (let i = 0; i < n; i++) { world.update(i < n - 1 ? dt : 0.016, camera, f); if (i === n - 1) api.render(0.016); }
  renderer.getContext().finish();
  return { ...stats, ms: Math.round(performance.now() - t0), geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, programs: renderer.info.programs?.length, ...(p.has('where') ? { where: (window as any).where() } : {}) };
}
(window as any).shoot = shoot;
/** Runs frames for `ms` milliseconds along a walk from the village to the bridge, or standing in the square. */
(window as any).stretch = async (i: number, mode: string, ms: number) => {
  const A = [[-200, 160], [-206, 90], [-190, 20], [-150, -60], [-120, -140], [-90, -160]], t0 = performance.now(); let frames = 0;
  while (performance.now() - t0 < ms) { const t = mode === 'walk' ? ((i + (performance.now() - t0) / ms) * 0.12) % (A.length - 1) : 0.2, k = Math.floor(t), f = t - k, x = A[k][0] + (A[k + 1][0] - A[k][0]) * f, z = A[k][1] + (A[k + 1][1] - A[k][1]) * f; camera.position.set(x, world.heightAt(x, z) + 1.8, z); camera.lookAt(A[k + 1][0], world.heightAt(A[k + 1][0], A[k + 1][1]) + 4, A[k + 1][1]); world.update(0.05, camera, camera.position); api.render(0.05); renderer.getContext().finish(); frames++; await new Promise((r) => requestAnimationFrame(r)); }
  return { frames, info: { tex: renderer.info.memory.textures, geo: renderer.info.memory.geometries, prog: renderer.info.programs?.length, calls: stats.calls, mtris: Math.round(stats.triangles / 1e4) / 100 } };
};
const t0 = performance.now();
world.load((f, l) => { label.textContent = `${Math.round(f * 100)} % ${l.en}`; }).then(async () => {
  (window as any).playableMs = performance.now() - t0; await world.settled; label.textContent = ''; (window as any).loadMs = performance.now() - t0; console.warn('stages ' + JSON.stringify((world as any).stages));
  if (Q.has('manual')) { (window as any).ready = true; return; }
  if (Q.has('human')) { const m = new Mesh(new CapsuleGeometry(0.28, 1.24), new MeshStandardMaterial({ color: 0x884422 })); m.castShadow = true; scene.add(m); (window as any).human = m; }
  const s = await shoot(location.search); (window as any).ready = true; if (Q.has('hud')) label.textContent = JSON.stringify(s);
  if (Q.has('fly')) fly();
});
function fly(): void {
  const keys = new Set<string>(); let yaw = 0, pitch = 0, hour = num('hour', 9), last = performance.now(); const d = new Vector3(); camera.getWorldDirection(d); yaw = Math.atan2(d.x, d.z); pitch = Math.asin(d.y);
  addEventListener('keydown', (e) => keys.add(e.code)); addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('mousemove', (e) => { if (e.buttons) { yaw -= e.movementX * 0.003; pitch = Math.max(-1.5, Math.min(1.5, pitch - e.movementY * 0.003)); } });
  const loop = () => {
    const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now; const s = (keys.has('ShiftLeft') ? 60 : 10) * dt, f = new Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)), r = new Vector3(-Math.cos(yaw), 0, Math.sin(yaw));
    if (keys.has('KeyW')) camera.position.addScaledVector(f, s); if (keys.has('KeyS')) camera.position.addScaledVector(f, -s); if (keys.has('KeyD')) camera.position.addScaledVector(r, s); if (keys.has('KeyA')) camera.position.addScaledVector(r, -s);
    if (keys.has('KeyE')) camera.position.y += s; if (keys.has('KeyQ')) camera.position.y -= s; if (keys.has('KeyT')) { hour += dt; world.setTime(hour); }
    camera.lookAt(f.add(camera.position)); world.update(dt, camera, camera.position); api.render(dt);
    label.textContent = `${(1 / Math.max(dt, 1e-3)).toFixed(0)} fps  ${stats.calls} calls  ${(stats.triangles / 1e6).toFixed(2)} M tris  ${camera.position.toArray().map((v) => v.toFixed(1))}  ${hour.toFixed(1)} h`; requestAnimationFrame(loop);
  }; loop();
}
/** Bytes of geometry per kind of mesh, everything that exists whether drawn yet or not. */
(window as any).geoBytes = () => {
  const seen = new Set<object>(), by: Record<string, number[]> = {}; const B = (a: any) => { if (!a || seen.has(a)) return 0; seen.add(a); return a.count * a.itemSize * ({ Float32BufferAttribute: 4, Uint32BufferAttribute: 4, Uint16BufferAttribute: 2, Int8BufferAttribute: 1, Uint8BufferAttribute: 1 } as any)[a.constructor.name] || a.count * a.itemSize * (a.array?.BYTES_PER_ELEMENT ?? 4); };
  scene.traverse((o) => { const m = o as Mesh; if (!m.isMesh) return; const g = m.geometry; let s = B(g.index); for (const k in g.attributes) s += B((g.attributes as any)[k].data ?? g.attributes[k]); const n = (o.name || (m.material as any).name || o.type) + (o.position.y < -100 ? ' in' : ''); (by[n] ??= [0, 0]); by[n][0]++; by[n][1] += s; });
  return Object.entries(by).map(([k, v]) => [k, v[0], Math.round(v[1] / 1e5) / 10]).sort((a, b) => (b[2] as number) - (a[2] as number)).slice(0, 24);
};
/** Triangles of what is switched on right now, by kind; `cast` is what the shadow passes draw on top. Frustum culling is applied. */
(window as any).where = () => {
  const by: Record<string, number[]> = {}, fr = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); const S = new Sphere();
  scene.traverseVisible((o) => { const m = o as Mesh; if (!m.isMesh) return; const g = m.geometry as any, n = ((g.index ? g.index.count : g.attributes.position?.count ?? 0) / 3) * (g.isInstancedBufferGeometry ? Math.min(g.instanceCount, 1e6) : 1); if (!n) return; const main = (m.layers.mask & 1) !== 0, k = (m.name || (m.material as any).name || 'other').replace(/\d+$/, ''); (by[k] ??= [0, 0, 0, 0]);
    let seen = main; if (seen && m.frustumCulled && g.boundingSphere) seen = fr.intersectsSphere(S.copy(g.boundingSphere).applyMatrix4(m.matrixWorld)); if (seen) { by[k][0]++; by[k][1] += n; } if (m.castShadow) { by[k][2]++; by[k][3] += n; } });
  return Object.entries(by).map(([k, v]) => `${k}: ${v[0]} meshes ${Math.round(v[1] / 1e3)}k, casting ${v[2]} ${Math.round(v[3] / 1e3)}k`).sort((a, b) => +b.match(/ (\d+)k,/)![1] - +a.match(/ (\d+)k,/)![1]).slice(0, 14);
};
