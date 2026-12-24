import {
  AdditiveBlending, BackSide, BufferGeometry, CanvasTexture, CatmullRomCurve3, CircleGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide, Euler, Float32BufferAttribute, HemisphereLight,
  InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PMREMGenerator, PerspectiveCamera, PlaneGeometry, PointLight, Points, Quaternion, RepeatWrapping, SRGBColorSpace, Scene,
  ShaderMaterial, SphereGeometry, SpotLight, TubeGeometry, Vector3, type Object3D, type RenderTarget,
} from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CharacterView, RenderApi } from '../core/contracts';
import type { EldermereRender } from './index';

/** Character studio for the creator and the character list: a vaulted hall at night, three-point light, polished floor. */
export interface Preview {
  /** Puts a character on the dais (null empties it). The caller keeps ownership and disposes of it. */
  setCharacter(view: CharacterView | null): void;
  /** Turns the character; dx in pixels of a drag. Keeps some momentum. */
  rotate(dx: number): void;
  /** Positive moves closer: from the whole figure to the face. One wheel notch is about 1. */
  zoom(d: number): void;
  /**
   * Screen rectangle (CSS pixels, e.g. `ui.previewRect()`) that the figure is centred in and fitted to.
   * The hall still fills the whole canvas behind the menu. Null centres it on the screen.
   */
  setRect(rect: { left: number; top: number; width: number; height: number } | null): void;
  /** Call every frame before `render.render(dt)` while active. */
  update(dt: number): void;
  /** Switches the picture between the hall and the world. */
  active: boolean;
  readonly scene: Scene; readonly camera: PerspectiveCamera;
  dispose(): void;
}

function rnd(seed: number) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Worn stone, drawn once on a canvas: courses of blocks, or flagstones around the dais. */
function stone(kind: 'wall' | 'floor'): { map: CanvasTexture; bumpMap: CanvasTexture; roughnessMap: CanvasTexture } {
  const S = 512, r = rnd(kind === 'wall' ? 4 : 9), make = () => { const c = document.createElement('canvas'); c.width = c.height = S; return c.getContext('2d')!; };
  const a = make(), b = make(), g = make(); const n = kind === 'wall' ? 8 : 5;
  a.fillStyle = '#5a5650'; a.fillRect(0, 0, S, S); b.fillStyle = '#888'; b.fillRect(0, 0, S, S); g.fillStyle = kind === 'wall' ? '#dcdcdc' : '#7a7a7a'; g.fillRect(0, 0, S, S);
  for (let y = 0; y < n; y++) for (let x = -1; x < n / 2 + 1; x++) {
    const h = S / n, w = h * 2, X = x * w + (y % 2) * h, Y = y * h, v = 70 + r() * 40, t = r() * 10 - 5;
    a.fillStyle = `rgb(${v + 4 + t},${v},${v - 6 - t})`; b.fillStyle = `rgb(${150 + r() * 40},0,0)`; b.fillStyle = `hsl(0 0% ${56 + r() * 14}%)`; g.fillStyle = `hsl(0 0% ${kind === 'wall' ? 82 + r() * 12 : 30 + r() * 26}%)`;
    const m = 1.6; for (const c of [a, b, g]) c.fillRect(X + m, Y + m, w - m * 2, h - m * 2);
  }
  for (const c of [a, b]) { c.globalAlpha = c === a ? 0.5 : 1; c.strokeStyle = c === a ? '#1a1816' : '#222'; c.lineWidth = 3; for (let y = 0; y < n; y++) { const h = S / n; c.beginPath(); c.moveTo(0, y * h); c.lineTo(S, y * h); c.stroke(); for (let x = -1; x < n; x++) { c.beginPath(); c.moveTo(x * h * 2 + (y % 2) * h, y * h); c.lineTo(x * h * 2 + (y % 2) * h, y * h + h); c.stroke(); } } c.globalAlpha = 1; }
  for (let i = 0; i < 5200; i++) { const x = r() * S, y = r() * S, q = r() ** 3 * 9 + 0.6, k = r() < 0.5; for (const c of [a, b, g]) { c.fillStyle = k ? 'rgba(0,0,0,0.055)' : 'rgba(255,255,255,0.045)'; c.beginPath(); c.arc(x, y, q, 0, 7); c.fill(); } }
  const tex = (c: CanvasRenderingContext2D, srgb = false) => { const t = new CanvasTexture(c.canvas); t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = SRGBColorSpace; return t; };
  return { map: tex(a, true), bumpMap: tex(b), roughnessMap: tex(g) };
}

/** Rib along a pointed arch between two springing points. */
function rib(a: Vector3, b: Vector3, rise: number, r: number): BufferGeometry {
  const m = a.clone().add(b).multiplyScalar(0.5); m.y += rise; const side = (p: Vector3) => [0.0, 0.35, 0.7].map((t) => p.clone().lerp(m, t).setY(p.y + rise * Math.sin(t * Math.PI * 0.5) ** 0.85));
  return new TubeGeometry(new CatmullRomCurve3([...side(a), m, ...side(b).reverse()], false, 'catmullrom', 0.35), 28, r, 8);
}

function hall(): { stone: BufferGeometry; windows: { p: Vector3; yaw: number }[] } {
  const parts: BufferGeometry[] = [], put = (g: BufferGeometry, m: Matrix4) => { const n = g.index ? g.toNonIndexed() : g; n.applyMatrix4(m); parts.push(n); }, at = (x: number, y: number, z: number, s = 1) => new Matrix4().makeTranslation(x, y, z).scale(new Vector3(s, 1, s));
  const R = 7.2, H = 4.4, N = 10, col: Vector3[] = [], windows: { p: Vector3; yaw: number }[] = [];
  for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2 + Math.PI / N; col.push(new Vector3(Math.sin(a) * R, H, -Math.cos(a) * R)); }
  for (const c of col) {
    // clustered pier: core, four shafts, base and capital
    put(new CylinderGeometry(0.34, 0.34, H, 20), at(c.x, H / 2, c.z));
    for (let k = 0; k < 6; k++) { const q = (k / 6) * Math.PI * 2; put(new CylinderGeometry(0.105, 0.105, H, 10), at(c.x + Math.cos(q) * 0.35, H / 2, c.z + Math.sin(q) * 0.35)); }
    for (const [y, h, r1, r2] of [[0.09, 0.18, 0.66, 0.7], [0.25, 0.14, 0.5, 0.6], [H - 0.32, 0.1, 0.5, 0.46], [H - 0.12, 0.3, 0.68, 0.47], [H + 0.07, 0.12, 0.72, 0.7]]) put(new CylinderGeometry(r1, r2, h, 24), at(c.x, y, c.z));
  }
  const crown = new Vector3(0, H, 0), id = new Matrix4();
  col.forEach((c, i) => {
    const d = col[(i + 1) % N]; put(rib(c, d, 2.4, 0.13), id); put(rib(c.clone().multiplyScalar(1).setY(H + 0.05), crown.clone().add(new Vector3(-c.x, 0, -c.z)).setY(H + 0.05), 5.2, 0.12), id);
    // wall bay with a lancet window opening
    const m = c.clone().add(d).multiplyScalar(0.5), yaw = Math.atan2(-m.x, -m.z), out = m.clone().setY(0).normalize().multiplyScalar(R + 0.95), w = c.distanceTo(d) + 0.9, q = new Quaternion().setFromEuler(new Euler(0, yaw, 0));
    const box = (x: number, y: number, ww: number, hh: number, dd = 0.4) => { const g = new PlaneGeometry(ww, hh, 1, 1), p = new Vector3(x, y, dd / 2).applyQuaternion(q).add(out), uv = g.getAttribute('uv'); for (let k = 0; k < uv.count; k++) uv.setXY(k, (uv.getX(k) * ww + x) / 3.2, (uv.getY(k) * hh + y) / 3.2); put(g, new Matrix4().compose(p, q, new Vector3(1, 1, 1))); };
    const ow = 0.95; box(-(w + ow) / 4, 5, (w - ow) / 2, 10); box((w + ow) / 4, 5, (w - ow) / 2, 10); box(0, 0.65, ow, 1.3); box(0, 7.6, ow, 4.8);
    const l = new Vector3(-ow / 2, 1.3, 0.24), rr = new Vector3(ow / 2, 1.3, 0.24); for (const e of [l, rr]) put(new CylinderGeometry(0.07, 0.07, 3.1, 8), new Matrix4().makeTranslation(...new Vector3(e.x, 2.85, e.z).applyQuaternion(q).add(out).toArray()));
    put(rib(new Vector3(-ow / 2, 4.4, 0.24).applyQuaternion(q).add(out), new Vector3(ow / 2, 4.4, 0.24).applyQuaternion(q).add(out), 0.9, 0.07), id);
    windows.push({ p: out.clone().setY(3.3), yaw });
  });
  // vault skin behind the ribs
  const v: number[] = [], uv: number[] = [], U = 40, V = 14; const pt = (i: number, j: number) => { const a = (i / U) * Math.PI * 2, t = j / V, r = (R + 0.95) * Math.cos(t * Math.PI * 0.5) ** 0.9; const y = H + 0.4 + 5.0 * Math.sin(t * Math.PI * 0.5) ** 0.85; return [Math.sin(a) * r, y, Math.cos(a) * r, a * 3, t * 4]; };
  for (let i = 0; i < U; i++) for (let j = 0; j < V; j++) for (const [x, y] of [[0, 0], [0, 1], [1, 0], [1, 0], [0, 1], [1, 1]]) { const p = pt(i + x, j + y); v.push(p[0], p[1], p[2]); uv.push(p[3], p[4]); }
  const skin = new BufferGeometry(); skin.setAttribute('position', new Float32BufferAttribute(v, 3)); skin.setAttribute('uv', new Float32BufferAttribute(uv, 2)); skin.computeVertexNormals(); parts.push(skin);
  return { stone: mergeGeometries(parts)!, windows };
}

/** Visible height in body heights: the whole figure with hat and staff, and the face. */
const BODY = 1.42, FACE = 0.42;

export function createPreview(renderApi: RenderApi): Preview {
  const render = renderApi as EldermereRender, renderer = render.renderer, low = () => render.quality.level === 'low';
  const scene = new Scene(); scene.name = 'studio'; scene.background = new Color(0x020305);
  const camera = new PerspectiveCamera(31, 16 / 9, 0.1, 60); scene.add(camera);
  scene.userData.atmosphere = { sunDir: new Vector3(0, 1, 0), sunColor: new Color(0.1, 0.12, 0.16), sunVisible: 0, ambient: new Color(0.05, 0.06, 0.08), fogDensity: 0, night: 1, rain: 0, interior: true, hour: 0 };

  // ---- hall
  const H = hall(), sw = stone('wall'), sf = stone('floor'); sf.map.repeat.set(5, 5); sf.bumpMap.repeat.set(5, 5); sf.roughnessMap.repeat.set(5, 5);
  const wall = new Mesh(H.stone, new MeshStandardMaterial({ map: sw.map, bumpMap: sw.bumpMap, bumpScale: 3, roughnessMap: sw.roughnessMap, roughness: 1, color: 0xb8b2a8, side: DoubleSide, envMapIntensity: 0.35 })); wall.receiveShadow = true; scene.add(wall);
  const floor = new Mesh(new CircleGeometry(9, 64).rotateX(-Math.PI / 2), new MeshStandardMaterial({ map: sf.map, bumpMap: sf.bumpMap, bumpScale: 1.6, roughnessMap: sf.roughnessMap, roughness: 0.8, color: 0x8d8a86, envMapIntensity: 0.4 })); floor.receiveShadow = true; scene.add(floor);
  const dm = sf.map.clone(), db = sf.bumpMap.clone(); for (const x of [dm, db]) { x.repeat.set(0.9, 0.9); x.offset.set(0.31, 0.27); }
  const daisMat = new MeshStandardMaterial({ map: dm, bumpMap: db, bumpScale: 1.4, roughness: 0.55, color: 0x9a948a, envMapIntensity: 0.5 }), brass = new MeshStandardMaterial({ color: 0x9c7436, metalness: 1, roughness: 0.34, envMapIntensity: 1.1 });
  const TOP = 0.16;
  for (const [r1, r2, y, h, m] of [[1.02, 1.06, 0.12, 0.08, daisMat], [1.34, 1.4, 0.04, 0.08, daisMat]] as const) { const o = new Mesh(new CylinderGeometry(r1, r2, h, 72), m); o.position.y = y; o.castShadow = o.receiveShadow = true; scene.add(o); }
  const inlay = new Mesh(mergeGeometries([0.93, 0.7].map((r) => { const p: Vector3[] = []; for (let i = 0; i < 64; i++) p.push(new Vector3(Math.cos((i / 64) * 6.2832) * r, 0, Math.sin((i / 64) * 6.2832) * r)); return new TubeGeometry(new CatmullRomCurve3(p, true), 128, r > 0.8 ? 0.014 : 0.008, 6, true); }))!, brass); inlay.scale.y = 0.35; inlay.position.y = TOP; inlay.receiveShadow = true; scene.add(inlay);

  // ---- moonlit windows with their shafts
  const glass = new ShaderMaterial({
    vertexShader: 'varying vec2 vUv; varying vec3 vP; void main(){ vUv = uv; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vUv; varying vec3 vP; float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){ vec2 c = floor(vec2(vP.x / 0.12, vP.y / 0.275)); float k = 0.55 + 0.6 * h(c); float g = 0.25 + 0.9 * smoothstep(0.1, 0.95, vUv.y); gl_FragColor = vec4(mix(vec3(0.07, 0.13, 0.27), vec3(0.16, 0.22, 0.33), h(c + 7.0)) * k * g * 1.25, 1.0); }`,
  }), shaftMat = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, uniforms: { uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vUv; uniform float uTime; void main(){ float x = abs(vUv.x - 0.5) * 2.0; float a = pow(1.0 - x, 1.5) * pow(vUv.y, 1.4) * smoothstep(1.0, 0.9, vUv.y); a *= 0.75 + 0.25 * sin(vUv.x * 23.0 + uTime * 0.12) * sin(vUv.x * 9.0 - uTime * 0.07); gl_FragColor = vec4(vec3(0.3, 0.46, 0.8) * a * 0.075, 1.0); }`,
  });
  H.windows.forEach((w, i) => {
    const g = new Mesh(new PlaneGeometry(1.1, 5), glass); g.position.copy(w.p); g.rotation.y = w.yaw; g.position.addScaledVector(new Vector3(w.p.x, 0, w.p.z).normalize(), 0.12); scene.add(g);
    if (i % 2 === 0) { const s = new Mesh(new PlaneGeometry(1.0, 6.6).translate(0, -3.3, 0), shaftMat); s.position.copy(w.p).setY(5); s.rotation.set(0, w.yaw, 0, 'YXZ'); s.rotateX(0.62); scene.add(s); }
  });
  const bars: Matrix4[] = []; H.windows.forEach((w) => { const q = new Quaternion().setFromEuler(new Euler(0, w.yaw, 0)); for (let k = -1; k <= 1; k++) bars.push(new Matrix4().compose(new Vector3(k * 0.24, 0, 0.05).applyQuaternion(q).add(w.p), q, new Vector3(1, 1, 1))); for (let k = -3; k <= 3; k++) bars.push(new Matrix4().compose(new Vector3(0, k * 0.55, 0.05).applyQuaternion(q).add(w.p), q.clone().multiply(new Quaternion().setFromEuler(new Euler(0, 0, Math.PI / 2))), new Vector3(1, 0.23, 1))); });
  const lead = new InstancedMesh(new CylinderGeometry(0.018, 0.018, 4.6, 5), new MeshBasicMaterial({ color: 0x030405 }), bars.length); bars.forEach((m, i) => lead.setMatrixAt(i, m)); scene.add(lead);

  // ---- candles between the piers: warm points far behind the figure
  const wax: Matrix4[] = [], flames: number[] = [], cr = rnd(21);
  for (const [cx, cz] of [[-4.1, -4.4], [4.5, -4.0], [-5.6, -0.6], [5.7, 0.4], [-1.7, -6.1], [1.9, -6.0]]) {
    for (let i = 0; i < 9; i++) { const h = 0.12 + cr() * 0.38, x = cx + (cr() - 0.5) * 0.95, z = cz + (cr() - 0.5) * 0.7, y = 0.02 + (i % 3) * 0.24; wax.push(new Matrix4().compose(new Vector3(x, y + h / 2, z), new Quaternion(), new Vector3(1, h, 1))); if (y > 0.05) wax.push(new Matrix4().compose(new Vector3(x, y / 2, z), new Quaternion(), new Vector3(2.6, y, 2.6))); flames.push(x, y + h + 0.045, z, cr()); }
    const l = new PointLight(0xff9a48, 9, 7, 1.7); l.position.set(cx * 0.94, 1.05, cz * 0.94); scene.add(l);
  }
  const candle = new InstancedMesh(new CylinderGeometry(0.035, 0.038, 1, 10), new MeshStandardMaterial({ color: 0xd9c6a0, roughness: 0.7, emissive: 0x7a3c10, emissiveIntensity: 0.35 }), wax.length); wax.forEach((m, i) => candle.setMatrixAt(i, m)); scene.add(candle);
  const fg = new BufferGeometry(); fg.setAttribute('position', new Float32BufferAttribute(flames.filter((_, i) => i % 4 !== 3), 3)); fg.setAttribute('seed', new Float32BufferAttribute(flames.filter((_, i) => i % 4 === 3), 1));
  const flameMat = new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { uTime: shaftMat.uniforms.uTime, uH: { value: 1 } },
    vertexShader: 'attribute float seed; uniform float uTime, uH; varying float vF; void main(){ vec4 m = modelViewMatrix * vec4(position, 1.0); vF = 0.86 + 0.14 * sin(uTime * (9.0 + seed * 6.0) + seed * 40.0) * sin(uTime * 3.1 + seed * 11.0); gl_PointSize = uH * 0.62 / -m.z; gl_Position = projectionMatrix * m; }',
    fragmentShader: 'varying float vF; void main(){ vec2 p = (gl_PointCoord - 0.5) * 2.0; p.y += 0.12; float w = 0.095 * (1.0 + p.y * 0.9); float f = exp(-pow(p.x / max(w, 0.02), 2.0)) * smoothstep(0.3, 0.12, p.y) * smoothstep(-0.42 * vF, -0.05, p.y); float g = exp(-dot(p, p) * 9.0) * (1.0 - smoothstep(0.7, 1.0, length(p))); gl_FragColor = vec4(vec3(1.0, 0.56, 0.2) * f * 9.0 + vec3(1.0, 0.42, 0.12) * g * 0.22 * vF, 1.0); }' });
  const fire = new Points(fg, flameMat); fire.frustumCulled = false; scene.add(fire);

  // ---- three-point light
  const target = new Vector3(0, 1.1, 0), spot = (c: number, power: number, x: number, y: number, z: number, angle: number, soft: number, shadow = false) => { const l = new SpotLight(c, power, 0, angle, soft, 2); l.position.set(x, y, z); l.target.position.copy(target); scene.add(l, l.target); if (shadow) { l.castShadow = true; l.shadow.mapSize.set(low() ? 1024 : 2048, low() ? 1024 : 2048); l.shadow.bias = -0.0002; l.shadow.normalBias = 0.012; l.shadow.camera.near = 1; l.shadow.camera.far = 12; l.shadow.radius = 3; } return l; };
  spot(0xffd9b0, 135, -3.5, 3.7, 2.7, 0.36, 0.85, true);         // key, warm, high on the left
  spot(0x9dbcff, 11, 3.6, 1.7, 3.4, 0.5, 1);                      // fill, cool, opposite
  spot(0xa9c6ff, 290, 2.7, 3.7, -3.5, 0.42, 0.8);                 // rim, moonlight from behind
  spot(0xffa35c, 120, -3.1, 2.5, -3.1, 0.42, 0.9);                 // kicker, firelight from behind
  spot(0xffe6cc, 9, -0.5, 1.15, 5.2, 0.4, 1);                     // low beauty light: reaches the face under hats and hoods
  scene.add(new HemisphereLight(0x39507c, 0x231a12, 0.4));
  const grazing = new DirectionalLight(0x4a68a4, 0.12); grazing.position.set(-3, 6, -5); scene.add(grazing);

  // ---- reflections in metal and eyes: a dark room with three bright cards
  let env: { texture: unknown; dispose(): void } | null = null;
  const bake = () => {
    const s = new Scene(), card = (c: number, k: number, x: number, y: number, z: number, w: number, h: number) => { const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(c).multiplyScalar(k), side: DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
    s.add(new Mesh(new SphereGeometry(20, 24, 12), new ShaderMaterial({ side: BackSide, vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec3 d; void main(){ float y = normalize(d).y; gl_FragColor = vec4(mix(vec3(0.05,0.042,0.036), vec3(0.07,0.1,0.17), smoothstep(-0.3,0.6,y)), 1.0); }' })));
    card(0xffdcb4, 9, -5, 5, 7, 3.2, 4.5); card(0xa9c6ff, 6, 8, 3, 4, 1.6, 6); card(0xa9c6ff, 11, 6, 6, -7, 3, 5); card(0xffa35c, 7, -7, 3, -6, 2, 4); for (let i = -2; i <= 2; i++) card(0x7ea4ff, 2.2, i * 4, 3, -12, 1.1, 6);
    const p = new PMREMGenerator(renderer), rt = p.fromScene(s, 0.02); env?.dispose(); env = rt as RenderTarget; scene.environment = rt.texture; scene.environmentIntensity = 0.8; p.dispose();
    s.traverse((o) => { if (o instanceof Mesh) { o.geometry.dispose(); (o.material as MeshBasicMaterial).dispose(); } });
  };
  bake(); render.onContextRestored(bake);

  // ---- mirror on the polished floor
  let mirror: Reflector | null = null;
  const addMirror = () => {
    if (mirror || low()) return;
    mirror = new Reflector(new CircleGeometry(6.5, 48), { textureWidth: 768, textureHeight: 768, clipBias: 0.002, multisample: 0, shader: {
      name: 'StudioMirror', uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, tRough: { value: sf.roughnessMap } } as never,
      vertexShader: 'uniform mat4 textureMatrix; varying vec4 vP; varying vec2 vU; varying vec3 vW; void main(){ vP = textureMatrix * vec4(position, 1.0); vU = uv; vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D tDiffuse, tRough; varying vec4 vP; varying vec2 vU; varying vec3 vW;
        void main(){ vec2 p = vP.xy / vP.w; float r = texture2D(tRough, vU * 5.0).r; float d = length(vW.xz); vec3 V = normalize(cameraPosition - vW);
          float blur = (0.003 + r * 0.012) * (0.5 + d * 0.35); vec3 c = vec3(0.0); float w = 0.0;
          for (int i = 0; i < 14; i++) { float a = float(i) * 2.4, q = sqrt((float(i) + 0.5) / 14.0); vec2 o = vec2(cos(a) * 0.55, sin(a) * 1.5) * q * blur; c += min(texture2D(tDiffuse, p + o + (r - 0.4) * 0.006).rgb, vec3(4.0)); w += 1.0; }
          float f = 0.05 + 0.6 * pow(1.0 - max(V.y, 0.0), 3.0); gl_FragColor = vec4(c / w * f * (1.0 - smoothstep(3.5, 6.4, d)) * (1.15 - r), 1.0); }`,
    } });
    mirror.rotation.x = -Math.PI / 2; mirror.position.y = 0.003; const m = mirror.material as ShaderMaterial; m.transparent = true; m.depthWrite = false; m.blending = AdditiveBlending; m.toneMapped = false; mirror.renderOrder = 1; scene.add(mirror);
  };

  // ---- slow dust in the light
  const dustGeo = new BufferGeometry(); { const r = rnd(2), p: number[] = [], s: number[] = []; for (let i = 0; i < 220; i++) { p.push((r() - 0.5) * 6, r() * 3.6, (r() - 0.5) * 5); s.push(r()); } dustGeo.setAttribute('position', new Float32BufferAttribute(p, 3)); dustGeo.setAttribute('seed', new Float32BufferAttribute(s, 1)); }
  const dustMat = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { uTime: shaftMat.uniforms.uTime, uH: { value: 1 } },
    vertexShader: `attribute float seed; uniform float uTime, uH; varying float vA; void main(){ vec3 p = position; float t = uTime * 0.05 + seed * 40.0; p += vec3(sin(t * 1.3 + seed * 9.0), sin(t * 0.7) * 0.6, cos(t + seed * 5.0)) * 0.35; vec4 m = modelViewMatrix * vec4(p, 1.0);
      vA = (0.35 + 0.65 * sin(uTime * (0.3 + seed) + seed * 30.0) * 0.5 + 0.3) * smoothstep(0.3, 1.2, -m.z) * smoothstep(3.8, 1.0, length(p.xz)); gl_PointSize = max(1.5, uH * (0.004 + 0.006 * seed * seed) / -m.z * 2.0); gl_Position = projectionMatrix * m; }`,
    fragmentShader: 'varying float vA; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(1.0, 0.86, 0.66) * vA * 0.42 * exp(-r * r * 3.0) * step(r, 1.0), 1.0); }',
  });
  const dust = new Points(dustGeo, dustMat); dust.frustumCulled = false; scene.add(dust);

  // ---- state
  let view: CharacterView | null = null, on = false, yaw = 0.12, spin = 0, near = 0, nearTo = 0, t = 0, rect: Parameters<Preview['setRect']>[0] = null; const rectNow = { x: 0, y: 0, h: 0, set: false };
  const holder = new Mesh() as Object3D; holder.position.y = TOP; scene.add(holder);
  const place = (dt: number) => {
    const c = renderer.domElement, W = c.clientWidth || 1, Hh = c.clientHeight || 1, k = 1 - Math.exp(-dt * 9), h = view?.height ?? 1.8;
    const x = rect ? rect.left + rect.width / 2 : W / 2, y = rect ? rect.top + rect.height / 2 : Hh / 2, rh = Math.max(0.35, Math.min(1, (rect ? Math.min(rect.height, rect.width * 1.9) : Hh) / Hh));
    if (!rectNow.set) Object.assign(rectNow, { x, y, h: rh, set: true }); else { rectNow.x += (x - rectNow.x) * k; rectNow.y += (y - rectNow.y) * k; rectNow.h += (rh - rectNow.h) * k; }
    const span = h * (BODY + (FACE - BODY) * near) / rectNow.h, focus = h * (0.6 + 0.32 * near), dist = span / (2 * Math.tan((camera.fov * Math.PI) / 360));
    const sway = Math.sin(t * 0.21) * 0.035; camera.position.set(Math.sin(sway) * dist, TOP + focus + dist * (0.055 - 0.03 * near), Math.cos(sway) * dist); camera.lookAt(0, TOP + focus, 0);
    camera.setViewOffset(W, Hh, Math.round(W / 2 - rectNow.x), Math.round(Hh / 2 - rectNow.y), W, Hh);
    if (on) render.setFocus(dist, { range: 0.55 + 0.3 * (1 - near), strength: 0.55, seconds: 0.05 });
    flameMat.uniforms.uH.value = dustMat.uniforms.uH.value = Hh * Math.min(2, window.devicePixelRatio || 1); return dist;
  };
  return {
    scene, camera,
    get active() { return on; },
    set active(v) { if (v === on) return; on = v; if (v) { addMirror(); if (mirror) mirror.visible = !low(); place(1); render.setView({ scene, camera, mood: 'studio' }); } else { render.setFocus(null, { seconds: 0.01 }); render.setView(null); } },
    setCharacter(v) { if (view === v) return; if (view) holder.remove(view.root); view = v; if (v) { v.root.position.set(0, 0, 0); v.root.rotation.set(0, 0, 0); holder.add(v.root); } },
    rotate(dx) { yaw += dx * 0.009; spin = dx * 0.35; },
    zoom(d) { nearTo = Math.max(0, Math.min(1, nearTo + d * 0.14)); },
    setRect(r) { rect = r; },
    update(dt) { t += dt; shaftMat.uniforms.uTime.value = t; spin *= Math.exp(-dt * 5); yaw += spin * dt; near += (nearTo - near) * (1 - Math.exp(-dt * 7)); holder.rotation.y = yaw; const d = place(dt); view?.update(dt, d); },
    dispose() { this.active = false; this.setCharacter(null); env?.dispose(); mirror?.dispose(); scene.traverse((o) => { const m = o as Mesh; m.geometry?.dispose?.(); }); },
  };
}
