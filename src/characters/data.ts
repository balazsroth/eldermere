/** Loading and caching of everything under public/assets/characters. */
import { Box3, BufferAttribute, BufferGeometry, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, NoColorSpace, RepeatWrapping, SRGBColorSpace, Texture, TextureSource, type InterleavedBufferAttribute } from 'three';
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
  chains: Record<string, ChainInfo[]>; bones: string[]; emissive?: string; feet?: number; bare?: string; texel?: number; gloves?: [string, number] | null;
  /** the helmet hides the head; the figure has no body at all; boulders instead of cloth; heights between which the hem fades away */
  nohead?: boolean | null; nobody?: boolean | null; rock?: boolean; /** armour under a cloak: height below which the cloak must cover it */ plates?: number | null; hem?: number[] | null;
}
export interface Manifest {
  version: number;
  /** finished bodies (race_sex) and, per outfit, the bodies it was cut for */
  bodies: string[]; wears: Record<string, string[]>; /** bodies with beards of their own; the others borrow the human ones */ bearded?: string[];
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
export interface NpcLook { race: string; body: 'm' | 'f'; face?: number; skin?: number; hair?: number; hairColor?: number; beard?: number; eyes?: number; dye?: number; outfit: string; weapon?: string; off?: string; scale?: number; idle?: string; age?: number; eyeGlow?: number; head?: number; ghost?: number }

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

// ------------------------------------------------------------------ shared GPU data
interface Entry { p: Promise<unknown>; refs: number; idle: number; free: (v: never) => void }
const pool = new Map<string, Entry>(); let sweeper: ReturnType<typeof setTimeout> | null = null;
const KEEP = 12000;       // milliseconds an unused file stays, so that a change of clothes or a respawn costs nothing
function sweep() {
  sweeper = null; const now = Date.now(); let left = false;
  for (const [k, e] of pool) if (!e.refs) { if (now - e.idle < KEEP - 50) left = true; else { pool.delete(k); void e.p.then((v) => e.free(v as never), () => undefined); } }
  if (left) sweeper = setTimeout(sweep, KEEP / 3);
}
/** Everything one figure holds. Files are shared by all who ask for them and freed soon after the last one has gone. */
export class Lease {
  private keys: string[] = []; private over = false;
  /** near: the player's own figure and others that fill the screen */
  constructor(readonly near = false) {}
  get<T>(key: string, make: () => Promise<T> | T, free: (v: T) => void): Promise<T> {
    let e = pool.get(key); if (!e) { const n: Entry = { p: Promise.resolve().then(make), refs: 0, idle: Date.now(), free: free as (v: never) => void }; pool.set(key, n); n.p.catch(() => { if (pool.get(key) === n) pool.delete(key); }); e = n; }
    if (this.over) { e.idle = Date.now(); sweeper ??= setTimeout(sweep, KEEP); } else { e.refs++; this.keys.push(key); } return e.p as Promise<T>;
  }
  tex(p: string, srgb = false, repeat = false): Promise<Texture> { const n = texSize(p, this.near); return this.get(`tex:${p}@${n}`, () => makeTexture(p, srgb, repeat, n), (t) => { (t.image as ImageBitmap | null)?.close?.(); t.dispose(); }); }
  geo(p: string): Promise<Map<string, BufferGeometry>> { return this.get(`glb:${p}`, () => makeGeometries(p), (m) => { for (const g of m.values()) g.dispose(); }); }
  release(): void { if (this.over) return; this.over = true; const now = Date.now(); for (const k of this.keys) { const e = pool.get(k); if (e) { e.refs--; e.idle = now; } } this.keys = []; sweeper ??= setTimeout(sweep, KEEP); }
}
/** What is held right now, for tests: files, and megabytes of vertex data (main memory) and of textures (graphics memory, with mip levels) */
export async function poolStats(): Promise<{ files: number; held: number; vertexMB: number; textureMB: number }> {
  const seen = new Set<unknown>(); let v = 0, t = 0; const geo = (g: BufferGeometry | undefined | null) => { if (!g) return; for (const a of [...Object.values(g.attributes), ...Object.values(g.morphAttributes).flat(), g.index]) { const arr = (a as BufferAttribute | null)?.array; if (arr && !seen.has(arr.buffer)) { seen.add(arr.buffer); v += arr.buffer.byteLength; } } };
  for (const e of pool.values()) { const x = await e.p.catch(() => null); if (x instanceof Texture) { const [w, h] = (x.userData.size as number[]) ?? [0, 0]; t += w * h * 4 * 1.33; } else if (x instanceof Map) for (const g of x.values()) geo(g as BufferGeometry); else if (Array.isArray(x)) x.forEach((g) => geo(g as BufferGeometry)); else if (x instanceof BufferGeometry) geo(x); }
  return { files: pool.size, held: [...pool.values()].filter((e) => e.refs > 0).length, vertexMB: +(v / 1048576).toFixed(1), textureMB: +(t / 1048576).toFixed(1) };
}

const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
/** Geometries by node name with the quantisation transform applied (positions become float32). */
const makeGeometries = async (p: string) => {
  const g = await loader.loadAsync(url(p)); const out = new Map<string, BufferGeometry>(); g.scene.updateMatrixWorld(true);
  g.scene.traverse((o) => {
    const m = o as Mesh; if (!m.isMesh) return;
    const geo = m.geometry; dequantise(geo, m.matrixWorld); if (m.morphTargetDictionary) geo.userData.morphs = m.morphTargetDictionary; out.set(m.name || m.parent!.name, geo);
  });
  return out;
};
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

let maxAniso = 4, level: () => string = () => 'high', send: ((t: Texture) => void) | null = null;
/** `upload` hands a finished texture to the graphics card at once. */
export function setTextureOptions(anisotropy: number, quality: () => string, upload: ((t: Texture) => void) | null = null) { maxAniso = anisotropy; level = quality; send = upload; }
/**
 * A decoded picture of 2048 x 2048 takes 16 MB. A village that arrived at once decoded dozens of them side by side (700 MB that
 * the browser never gave back), so only two pictures are open at any time, from decoding until the graphics card has them.
 */
let open = 0; const waiting: (() => void)[] = [];
async function inTurn<T>(f: () => Promise<T>): Promise<T> { if (open >= 2) await new Promise<void>((ok) => waiting.push(ok)); else open++; try { return await f(); } finally { const next = waiting.shift(); if (next) next(); else open--; } }
const REACH: Record<string, number> = { low: 0.33, medium: 0.6, high: 1 };
/** How far away the finer models are kept, by quality preset: on low the closest one is for conversations only */
export const reach = (): number => REACH[level()] ?? 1;
/** Longest side: colour and relief are kept sharp, roughness and dye masks get half of that. Figures seen from afar get less. */
function texSize(p: string, near: boolean): number {
  const q = level(), base = q === 'low' ? (near ? 1024 : 512) : q === 'medium' ? 1024 : near ? 2048 : 1024; return /_(arm|mask)\.webp$/.test(p) ? base / 2 : base;
}
/** Textures use the glTF convention (v runs down, no flip). The decoded picture is let go as soon as the graphics card has it. */
const live = new Map<Texture, () => Promise<ImageBitmap>>();
async function file(p: string): Promise<Blob> { const r = await fetch(url(p)); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.blob(); }
async function picture(from: Blob, limit: number): Promise<ImageBitmap> {
  const o: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
  let b = await createImageBitmap(from, o); if (Math.max(b.width, b.height) > limit) { const s = b, k = limit / Math.max(s.width, s.height); b = await createImageBitmap(s, { ...o, resizeWidth: Math.round(s.width * k), resizeHeight: Math.round(s.height * k), resizeQuality: 'high' }); s.close(); }
  return b;
}
/** Gives a texture its picture and lets the decoded copy go once it is on the graphics card */
function feed(t: Texture, b: ImageBitmap): void { t.source = new TextureSource(b); t.userData.size = [b.width, b.height]; t.onUpdate = () => { b.close(); t.onUpdate = null; }; t.needsUpdate = true; }
async function makeTexture(p: string, srgb: boolean, repeat: boolean, limit: number): Promise<Texture> {
  const from = await file(p); return inTurn(async () => {
  const b = await picture(from, limit), t = new Texture(); feed(t, b); live.set(t, () => file(p).then((f) => picture(f, limit))); t.addEventListener('dispose', () => { if (!t.userData.reviving) live.delete(t); });
  t.flipY = false; t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace; t.anisotropy = maxAniso; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; if (repeat) t.wrapS = t.wrapT = RepeatWrapping; t.name = p; send?.(t); return t; });
}
/**
 * The browser may take the graphics context away (driver reset, sleep, too many tabs). The pictures were let go after their upload,
 * so they are read again. Until they arrive a grey dot stands in: drawing with a closed picture would stop the game.
 */
export function surviveContextLoss(canvas: HTMLCanvasElement): void {
  const swap = (t: Texture, put: () => void) => { t.userData.reviving = true; t.dispose(); t.userData.reviving = false; put(); };
  canvas.addEventListener('webglcontextlost', () => { const dot = document.createElement('canvas'); dot.width = dot.height = 4; const c = dot.getContext('2d'); if (c) { c.fillStyle = '#808080'; c.fillRect(0, 0, 4, 4); } for (const t of live.keys()) swap(t, () => { t.source = new TextureSource(dot); t.onUpdate = null; t.needsUpdate = true; }); });
  canvas.addEventListener('webglcontextrestored', () => { for (const [t, again] of live) void again().then((b) => { if (live.has(t)) swap(t, () => feed(t, b)); else b.close(); }, () => undefined); });
}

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
