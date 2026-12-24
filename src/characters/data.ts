/** Loading and caching of everything under public/assets/characters. */
import { Box3, BufferAttribute, BufferGeometry, ImageBitmapLoader, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, NoColorSpace, RepeatWrapping, SRGBColorSpace, Texture, TextureLoader, type InterleavedBufferAttribute } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export interface Rig {
  joints: number[][]; align: number[][]; offsets: number[][]; leg: number; ankle: number; height: number;
  /** per face: left and right eye as [x, y, z, radius] */
  eyes: number[][][]; faceY: number;
  /** 3x4 row-major affine that carries hair from the reference head to this one */
  hair?: number[]; feet?: number;
}
export interface ClipInfo { frames: number; dur: number; loop: boolean; offset: number; speed?: number; cycles?: number }
export interface AnimIndex { bones: string[]; parents: number[]; stride: number; clips: Record<string, ClipInfo> }
export interface ChainInfo { name: string; parent: string; closed: boolean; segs: number; stiff: number; radius: number; collide: string; dev?: number; joints: number[][][] }
export interface OutfitInfo {
  id: string; tex: string; show: string[]; dyes: string[][];
  headgear?: 'hat' | 'hood' | 'helm' | null; crush?: Record<string, number[]>; tint?: string;
  chains: Record<string, ChainInfo[]>; bones: string[]; emissive?: string; feet?: number; bare?: string; texel?: number; gloves?: [string, number];
}
export interface Manifest {
  version: number;
  /** finished bodies (race_sex) and, per outfit, the bodies it was cut for */
  bodies: string[]; wears: Record<string, string[]>;
  appearance: Record<string, unknown>;
  skins: Record<string, { color: string; tone: number[]; gamma: number }[]>;
  skinSet: Record<string, string[]>;
  hairColors: { color: string }[]; eyes: { color: string }[];
  hair: Record<string, string[]>; beards: Record<string, string[]>;
  outfits: Record<string, OutfitInfo>;
  weapons: Record<string, WeaponInfo>;
  npcs: Record<string, NpcLook>;
  monsters?: Record<string, unknown>;
}
export interface WeaponInfo { file: string; tip: number[]; grip: 'staff' | 'sword' | 'dagger' | 'mace' | 'bow' | 'shield' | 'book' | 'axe'; pair?: boolean; light?: { color: string; at: number[]; size: number }; length: number }
export interface NpcLook { race: string; body: 'm' | 'f'; face?: number; skin?: number; hair?: number; hairColor?: number; beard?: number; eyes?: number; dye?: number; outfit: string; weapon?: string; off?: string; scale?: number; idle?: string; age?: number }

const BASE = `${(import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/'}assets/characters/`;
export const url = (p: string) => BASE + p;

const json = <T>(p: string): Promise<T> => fetch(url(p)).then((r) => { if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.json() as Promise<T>; });
const once = new Map<string, Promise<unknown>>();
export function cached<T>(key: string, make: () => Promise<T>): Promise<T> {
  let p = once.get(key) as Promise<T> | undefined;
  if (!p) { p = make().catch((e) => { once.delete(key); throw e; }); once.set(key, p); }
  return p;
}

export class Anims {
  constructor(readonly index: AnimIndex, readonly data: Int16Array) {}
  has(n: string) { return n in this.index.clips; }
  clip(n: string): ClipInfo { return this.index.clips[n]; }
}
export const loadManifest = () => cached('manifest', () => json<Manifest>('manifest.json'));
export const loadRigs = () => cached('rigs', () => json<Record<string, Rig>>('rigs.json'));
export const loadAnims = () => cached('anims', async () => {
  const [i, d] = await Promise.all([json<AnimIndex>('anims.json'), fetch(url('anims.bin')).then((r) => r.arrayBuffer())]); return new Anims(i, new Int16Array(d));
});

const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
/** Geometries by node name with the quantisation transform applied (positions become float32). */
export const loadGeometries = (p: string) => cached(`glb:${p}`, async () => {
  const g = await loader.loadAsync(url(p)); const out = new Map<string, BufferGeometry>(); g.scene.updateMatrixWorld(true);
  g.scene.traverse((o) => {
    const m = o as Mesh; if (!m.isMesh) return;
    const geo = m.geometry; dequantise(geo, m.matrixWorld); if (m.morphTargetDictionary) geo.userData.morphs = m.morphTargetDictionary; out.set(m.name || m.parent!.name, geo);
  });
  return out;
});
function floats(a: BufferAttribute | InterleavedBufferAttribute, k: number, delta: boolean, m: Matrix4): BufferAttribute {
  const n = a.count, f = new Float32Array(n * k), e = m.elements;
  for (let i = 0; i < n; i++) {
    const x = a.getX(i), y = a.getY(i), z = a.getZ(i);
    f[i * 3] = e[0] * x + e[4] * y + e[8] * z + (delta ? 0 : e[12]); f[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + (delta ? 0 : e[13]); f[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + (delta ? 0 : e[14]);
  }
  return new BufferAttribute(f, k);
}
function dequantise(g: BufferGeometry, m: Matrix4): void {
  g.setAttribute('position', floats(g.getAttribute('position'), 3, false, m));
  if (g.morphAttributes.position) { g.morphAttributes.position = g.morphAttributes.position.map((a) => floats(a, 3, true, m)); g.morphTargetsRelative = true; }
  g.boundingBox = new Box3().setFromBufferAttribute(g.getAttribute('position') as BufferAttribute); g.computeBoundingSphere();
}

let maxAniso = 4, texLimit = 2048;
export function setTextureOptions(anisotropy: number, limit: number) { maxAniso = anisotropy; texLimit = limit; }
const bitmaps = typeof createImageBitmap !== 'undefined' ? new ImageBitmapLoader().setOptions({ premultiplyAlpha: 'none', colorSpaceConversion: 'none' }) : null;
/** Textures use the glTF convention (v runs down, no flip). */
export const loadTexture = (p: string, srgb = false, repeat = false) => cached(`tex:${p}`, async () => {
  let t: Texture;
  if (bitmaps) {
    let b = await bitmaps.loadAsync(url(p));
    if (b.width > texLimit) { const s = b; b = await createImageBitmap(s, { resizeWidth: texLimit, resizeHeight: Math.round(s.height * texLimit / s.width), resizeQuality: 'high', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); s.close(); }
    t = new Texture(b as unknown as HTMLImageElement);
  } else t = await new TextureLoader().loadAsync(url(p));
  t.flipY = false; t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace; t.anisotropy = maxAniso; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; if (repeat) t.wrapS = t.wrapT = RepeatWrapping; t.needsUpdate = true; t.name = p;
  return t;
});

/** Joins geometries with the same attribute set into one. Missing morph targets are filled with zeros. */
export function mergeGeometries(list: BufferGeometry[]): BufferGeometry {
  if (list.length === 1) return list[0];
  const out = new BufferGeometry(); let nv = 0, ni = 0; for (const g of list) { nv += g.getAttribute('position').count; ni += g.index!.count; }
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['skinIndex', 4], ['skinWeight', 4]] as const) {
    const arr = name === 'skinIndex' ? new Uint8Array(nv * size) : new Float32Array(nv * size); let o = 0;
    for (const g of list) { const a = g.getAttribute(name); if (a) for (let i = 0; i < a.count; i++) for (let k = 0; k < size; k++) arr[(o + i) * size + k] = a.getComponent(i, k); o += g.getAttribute('position').count; }
    out.setAttribute(name, new BufferAttribute(arr, size));
  }
  const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni); let o = 0, k = 0;
  for (const g of list) { const a = g.index!; for (let i = 0; i < a.count; i++) idx[k++] = a.getX(i) + o; o += g.getAttribute('position').count; }
  out.setIndex(new BufferAttribute(idx, 1));
  const names = list.find((g) => g.userData.morphs)?.userData.morphs as Record<string, number> | undefined;
  if (names) {
    out.morphTargetsRelative = true; out.userData.morphs = names; out.morphAttributes.position = Object.values(names).map((m) => {
      const f = new Float32Array(nv * 3); let q = 0; for (const g of list) { const a = g.morphAttributes.position?.[m]; const n = g.getAttribute('position').count; if (a) for (let i = 0; i < n; i++) { f[(q + i) * 3] = a.getX(i); f[(q + i) * 3 + 1] = a.getY(i); f[(q + i) * 3 + 2] = a.getZ(i); } q += n; } return new BufferAttribute(f, 3);
    });
  }
  out.computeBoundingSphere(); return out;
}
