/** A small ruin to judge effects in: stone floor, walls, pillars, a stand-in figure, day, dusk and moonlight. */
import * as T from 'three';

function rng(seed: number) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function noiseTexture(size: number, base: [number, number, number], amp: number, seed: number, tiles: number, srgb = true) {
  const r = rng(seed), g: number[][] = [];
  for (let o = 0; o < 6; o++) { const n = 4 << o; g.push(Array.from({ length: n * n }, () => r())); }
  const at = (o: number, x: number, y: number) => {
    const n = 4 << o; const fx = x * n, fy = y * n; const x0 = Math.floor(fx), y0 = Math.floor(fy); const u = fx - x0, v = fy - y0;
    const s = (a: number) => a * a * (3 - 2 * a); const p = (i: number, j: number) => g[o][((j + n) % n) * n + ((i + n) % n)];
    return (p(x0, y0) * (1 - s(u)) + p(x0 + 1, y0) * s(u)) * (1 - s(v)) + (p(x0, y0 + 1) * (1 - s(u)) + p(x0 + 1, y0 + 1) * s(u)) * s(v);
  };
  const d = new Uint8Array(size * size * 4), h = new Float32Array(size * size);
  const tone = Array.from({ length: tiles * tiles }, () => 0.75 + r() * 0.4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let a = 0, w = 0; for (let o = 0; o < 6; o++) { const k = 0.6 ** o; a += at(o, x / size, y / size) * k; w += k; } a /= w;
    let k = 1 + (a - 0.5) * amp * 2, joint = 0;
    if (tiles) {
      const row = Math.floor((y / size) * tiles), px = (x / size) * tiles + (row % 2) * 0.5, py = (y / size) * tiles;
      const fx = Math.abs((px % 1) - 0.5) * 2, fy = Math.abs((py % 1) - 0.5) * 2;
      joint = Math.max(0, (Math.max(fx, fy) - 0.94 - a * 0.05) / 0.05); joint = Math.min(1, joint);
      k *= tone[row * tiles + (Math.floor(px) % tiles)] * (1 - joint * 0.65);
    }
    h[y * size + x] = a * 0.5 - joint * 0.35;
    const i = (y * size + x) * 4; for (let c = 0; c < 3; c++) d[i + c] = Math.max(0, Math.min(255, base[c] * k * 255)); d[i + 3] = 255;
  }
  const map = new T.DataTexture(d, size, size); map.wrapS = map.wrapT = T.RepeatWrapping; if (srgb) map.colorSpace = T.SRGBColorSpace;
  const nd = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const e = h[y * size + ((x + 1) % size)] - h[y * size + ((x + size - 1) % size)], f = h[((y + 1) % size) * size + x] - h[((y + size - 1) % size) * size + x];
    const v = new T.Vector3(-e * 5, -f * 5, 1).normalize(); const i = (y * size + x) * 4;
    nd[i] = (v.x * 0.5 + 0.5) * 255; nd[i + 1] = (v.y * 0.5 + 0.5) * 255; nd[i + 2] = (v.z * 0.5 + 0.5) * 255; nd[i + 3] = 255;
  }
  const normal = new T.DataTexture(nd, size, size); normal.wrapS = normal.wrapT = T.RepeatWrapping;
  for (const t of [map, normal]) { t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; }
  return { map, normal };
}

export function figure(color = 0x4a3b30): T.Group {
  const g = new T.Group(); const m = new T.MeshStandardMaterial({ color, roughness: 0.8 }); const skin = new T.MeshStandardMaterial({ color: 0xb98a6a, roughness: 0.6 });
  const add = (geo: T.BufferGeometry, x: number, y: number, z: number, mat = m, rx = 0, rz = 0) => { const o = new T.Mesh(geo, mat); o.position.set(x, y, z); o.rotation.set(rx, 0, rz); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  add(new T.CapsuleGeometry(0.2, 0.42, 6, 16), 0, 1.2, 0); add(new T.ConeGeometry(0.38, 1.0, 20, 1, true), 0, 0.55, 0);
  add(new T.SphereGeometry(0.125, 20, 14), 0, 1.72, 0, skin);
  add(new T.CapsuleGeometry(0.065, 0.45, 4, 10), 0.3, 1.25, 0.12, m, -0.7, 0.25); add(new T.CapsuleGeometry(0.065, 0.45, 4, 10), -0.3, 1.2, 0.06, m, -0.2, -0.25);
  const wood = new T.MeshStandardMaterial({ color: 0x3a2413, roughness: 0.7 });
  add(new T.CylinderGeometry(0.022, 0.028, 1.75, 8), 0.4, 1.0, 0.36, wood);
  const tip = add(new T.OctahedronGeometry(0.07), 0.4, 1.94, 0.36, new T.MeshStandardMaterial({ color: 0x999999, roughness: 0.2 })); tip.name = 'tip';
  return g;
}

export function buildStage(scene: T.Scene, tod: string): void {
  const night = tod === 'night', dusk = tod === 'dusk';
  const floor = noiseTexture(512, [0.42, 0.4, 0.37], 0.5, 3, 6), wall = noiseTexture(512, [0.4, 0.37, 0.33], 0.5, 9, 5);
  floor.map.repeat.set(8, 8); floor.normal.repeat.set(8, 8);
  const ground = new T.Mesh(new T.PlaneGeometry(60, 60, 60, 60), new T.MeshStandardMaterial({ map: floor.map, normalMap: floor.normal, roughness: 0.86 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const wm = new T.MeshStandardMaterial({ map: wall.map, normalMap: wall.normal, roughness: 0.92 });
  const r = rng(5);
  const block = (x: number, y: number, z: number, w: number, h: number, d: number, ry = 0) => { const m = new T.Mesh(new T.BoxGeometry(w, h, d), wm); m.position.set(x, y + h / 2, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; scene.add(m); };
  for (let i = 0; i < 9; i++) block(-12 + i * 3, 0, -11 - r(), 2.9, 2.2 + r() * 3.4, 1.1, (r() - 0.5) * 0.06);
  for (let i = 0; i < 5; i++) { block(-9.5, 0, -8 + i * 4, 1, 3.5 + r() * 1.5, 1); block(9.5, 0, -8 + i * 4, 1, 3.5 + r() * 1.5, 1); }
  block(-3.4, 0, -4.2, 1.3, 0.8, 1, 0.5); block(4.6, 0, -3.4, 1, 1.2, 0.9, -0.3); block(5.4, 0, -2.4, 0.7, 0.45, 0.6, 0.9);
  const sunDir = new T.Vector3(...(night ? [-0.45, 0.62, -0.5] : dusk ? [-0.42, 0.2, -0.8] : [0.5, 0.7, 0.42]) as [number, number, number]).normalize();
  const sunColor = new T.Color(...(night ? [0.55, 0.72, 1.0] : dusk ? [1, 0.58, 0.27] : [1, 0.95, 0.86]) as [number, number, number]).multiplyScalar(night ? 0.95 : dusk ? 3.2 : 3.6);
  const sun = new T.DirectionalLight(0xffffff, 1); sun.color.copy(sunColor); sun.position.copy(sunDir).multiplyScalar(30); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 70 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
  scene.add(sun);
  const zen = night ? 0x0b1530 : dusk ? 0x3a4a78 : 0x4a7fc4, hor = night ? 0x1b2a48 : dusk ? 0xd08a58 : 0xa8c4da;
  scene.add(new T.HemisphereLight(night ? 0x3a5488 : dusk ? 0x9a9ab8 : 0xbcd4f2, night ? 0x10131c : 0x54493c, night ? 0.85 : dusk ? 0.9 : 1.3));
  const sky = new T.Mesh(new T.SphereGeometry(400, 32, 16), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, uniforms: { z: { value: new T.Color(zen) }, h: { value: new T.Color(hor) }, s: { value: sunDir }, c: { value: sunColor } },
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `varying vec3 d; uniform vec3 z,h,s,c; float n(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); float r=0.; for(int k=0;k<8;k++){ vec3 o=vec3(k&1,(k>>1)&1,k>>2); r+=fract(sin(dot(i+o,vec3(127.1,311.7,74.7)))*43758.5453)*mix(1.-f.x,f.x,o.x)*mix(1.-f.y,f.y,o.y)*mix(1.-f.z,f.z,o.z);} return r; }
      void main(){ vec3 v=normalize(d); float y=max(v.y,0.); vec3 k=mix(h,z,pow(y,.55)); float a=max(dot(v,s),0.); vec3 q=v/(v.y+.25)*3.; float cl=smoothstep(.5,.8,n(q)*.6+n(q*2.3)*.3+n(q*5.)*.15); k=mix(k,h*1.1+c*.12,cl*.7*smoothstep(0.,.15,y)); k+=c*(pow(a,900.)*20.*(1.-cl*.8)+pow(a,24.)*.18); gl_FragColor=vec4(k*${night ? '1.' : '1.1'},1.); }`,
  }));
  sky.frustumCulled = false; scene.add(sky);
  scene.fog = new T.FogExp2(hor, night ? 0.006 : 0.004);
  scene.userData.atmosphere = { sunDir, sunColor, sunVisible: night ? 0.5 : 1, fogDensity: night ? 0.006 : 0.004, night: night ? 1 : 0, rain: 0, interior: false, hour: night ? 0 : dusk ? 18 : 12 };
}
