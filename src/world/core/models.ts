/** GLB loading. Building materials named like a texture set are shared; everything else is kept as authored. */
import { DoubleSide, Mesh, MeshStandardMaterial, type BufferGeometry, type Group, type Object3D, type Texture, type WebGLRenderer } from 'three';
import { GLTFLoader, type GLTFParser } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { assetUrl } from './assets';
import { compact, type TexRole } from './bc';
import { gpuIdle } from './gpu';

let loader: GLTFLoader | null = null;
/** Materials drawn with the shared stone material: their textures already sit in the texture arrays, so the files must not load them again. */
const SHARED = new Set(['castle_wall', 'castle_trim', 'castle_plaster', 'ashlar', 'fieldstone', 'ruin_stone', 'plaster', 'timber', 'planks', 'shingle', 'slate', 'slate_scale', 'thatch', 'elven_stone', 'crypt_stone', 'crypt_floor', 'floor_tiles', 'stone_plain', 'iron', 'cloth', 'window_lit', 'window_dark', 'gothic_glass', 'ember']);
const textures = new Map<string, Promise<Texture>>();
let gpu: { r: WebGLRenderer; max: number } | null = null;
/** Model textures are compressed on this renderer; `max` limits their size. */
export const setModelGpu = (r: WebGLRenderer, max: number): void => { if (gpu && gpu.r !== r) freeModels(true); gpu = { r, max }; };
/** Forgets the loaded files: what is on screen lives on the graphics card. */
export function freeModels(all = false): void { cache.clear(); if (all) textures.clear(); }
const lean = (parser: GLTFParser) => ({
  name: 'EXT_texture_webp', // takes the place of three's own plugin of this name
  loadMaterial(i: number): Promise<MeshStandardMaterial> | null {
    const d = parser.json.materials[i] as { name?: string; doubleSided?: boolean }; if (!d.name || !SHARED.has(d.name)) return null;
    const m = new MeshStandardMaterial(); m.name = d.name; if (d.doubleSided) m.side = DoubleSide; return Promise.resolve(m);
  },
  /** One texture per image file, however many models use it. */
  loadTexture(i: number): Promise<Texture> | null {
    const t = parser.json.textures[i], n = t.extensions?.EXT_texture_webp?.source ?? t.source, uri = (parser.json.images[n]?.uri ?? '') as string, key = uri.startsWith('data:') ? '' : (uri.split('/').pop() as string); const old = key ? textures.get(key) : undefined; if (old) return old;
    let role: TexRole = 'data'; for (const m of parser.json.materials ?? []) { const p = m.pbrMetallicRoughness ?? {}; if (p.baseColorTexture?.index === i || m.emissiveTexture?.index === i) role = 'colour'; else if (m.normalTexture?.index === i) role = 'normal'; }
    const p = parser.loadTextureImage(i, n, (parser as unknown as { textureLoader: Parameters<GLTFParser['loadTextureImage']>[2] }).textureLoader).then((x) => (gpu && x ? compact(gpu.r, x, role, role === 'data' ? gpu.max / 2 : gpu.max) : x)) as Promise<Texture>; if (key) textures.set(key, p); return p;
    
  },
});
const cache = new Map<string, Promise<Group | null>>();
let running = 0; const waiting: (() => void)[] = [];
/** Decoded pictures are large: unpacking everything at once would cost hundreds of megabytes for a moment. */
async function gate<T>(f: () => Promise<T>): Promise<T> { if (running >= 2) await new Promise<void>((r) => waiting.push(r)); running++; try { const v = await f(); if (gpu) await gpuIdle(gpu.r); return v; } finally { running--; waiting.shift()?.(); } }
export function glb(path: string): Promise<Group | null> {
  loader ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).register(lean as never);
  let p = cache.get(path);
  if (!p) { const L = loader, url = assetUrl(path); p = fetch(url).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); }).then((d) => gate(() => L.parseAsync(d, url.slice(0, url.lastIndexOf('/') + 1)))).then((g) => { g.scene.updateMatrixWorld(true); return g.scene; }).catch((e) => { console.warn('[world] model missing', path, String(e).slice(0, 120)); return null; }); cache.set(path, p); }
  return p;
}
export interface Part { geo: BufferGeometry; mat: MeshStandardMaterial }
/** All meshes below a node with their transforms baked in (relative to that node). */
export function partsOf(root: Object3D): Part[] {
  const out: Part[] = []; root.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert();
  root.traverse((o) => { if ((o as Mesh).isMesh) { const m = o as Mesh, rel = inv.clone().multiply(m.matrixWorld); const geo = m.geometry.clone(); geo.applyMatrix4(rel); out.push({ geo, mat: m.material as MeshStandardMaterial }); } });
  return out;
}
/** `<name>_LOD0..n` below a scene, or the scene itself as a single level. */
export function lodsOf(scene: Object3D, name: string): Part[][] {
  const L: Part[][] = [];
  for (let i = 0; i < 4; i++) { const n = scene.getObjectByName(`${name}_LOD${i}`); if (n) L.push(partsOf(n)); }
  if (!L.length) { const n = scene.getObjectByName(name); if (n) L.push(partsOf(n)); }
  return L;
}
