/** Loading helpers: base-relative URLs, manifests, bitmap textures, and texture arrays packed on the GPU. */
import {
  LinearFilter, LinearMipmapLinearFilter, NoBlending, NoColorSpace, RGBAFormat, RepeatWrapping, SRGBColorSpace, ShaderMaterial, Texture, UnsignedByteType, WebGLArrayRenderTarget, WebGLRenderTarget, type DataArrayTexture, type WebGLRenderer,
} from 'three';
import { FS_VERT, gpuIdle, runPass } from './gpu';
import { LayerArray, canCompress } from './bc';

const base = (): string => ((import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? './');
export const assetUrl = (p: string): string => `${base()}assets/${p}`;

export async function json<T>(p: string): Promise<T | null> {
  try { const r = await fetch(assetUrl(p), { cache: 'no-cache' }); return r.ok ? ((await r.json()) as T) : null; } catch { return null; }
}

export async function bitmap(p: string, srgb: boolean): Promise<Texture | null> {
  try {
    const r = await fetch(assetUrl(p)); if (!r.ok) return null;
    const b = await createImageBitmap(await r.blob(), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const t = new Texture(b as unknown as HTMLImageElement);
    t.flipY = false; t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace; t.wrapS = t.wrapT = RepeatWrapping;
    t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
    return t;
  } catch { return null; }
}
const freeBitmap = (t: Texture | null) => { if (t) { (t.image as ImageBitmap | null)?.close?.(); t.dispose(); } };

export interface LayerSource { id: string; tile: number; ah?: string; nra?: string; albedo?: string; normal?: string; arm?: string; h?: string; size?: number }
export interface LayerSet { ah: DataArrayTexture; nra: DataArrayTexture; index: Record<string, number>; tiles: number[] }

const PACK = /* glsl */ `varying vec2 vUv; uniform sampler2D a, b; uniform int mode;
void main() {
	if ( mode == 0 ) gl_FragColor = texture2D( a, vUv );
	else if ( mode == 1 ) gl_FragColor = texture2D( a, vUv ).bgar; // file: normal.xy, roughness, occlusion
	else if ( mode == 3 ) gl_FragColor = vec4( texture2D( a, vUv ).rgb, texture2D( b, vUv ).r );
	else { vec3 n = texture2D( a, vUv ).rgb, m = texture2D( b, vUv ).rgb; gl_FragColor = vec4( m.g, n.g, m.r, n.r ); }
}`;

/**
 * Packs sets into two arrays: albedo + height, and surface data as roughness, normal.y, occlusion, normal.x (read it with `.agrb`).
 * Sets larger than 1k have a 1k version in `world/tex` (tools/world/texpack.mjs). On capable machines the arrays are compressed.
 */
export async function packLayers(r: WebGLRenderer, list: LayerSource[], size: number, aniso: number, onOne?: () => void): Promise<LayerSet> {
  const rt = (srgb: boolean, layers: number, size: number) => {
    const o = { depthBuffer: false, format: RGBAFormat, type: UnsignedByteType, colorSpace: srgb ? SRGBColorSpace : NoColorSpace, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, wrapT: RepeatWrapping, anisotropy: layers ? aniso : 1 } as const;
    return layers ? new WebGLArrayRenderTarget(size, size, layers, o) : new WebGLRenderTarget(size, size, o);
  };
  const bc = canCompress(r), A = rt(true, bc ? 0 : list.length, size), N = rt(false, bc ? 0 : list.length, bc ? size : size / 2), cA = bc ? new LayerArray(r, 'colour', true, size, list.length, aniso) : null, cN = bc ? new LayerArray(r, 'nra', false, size, list.length, aniso) : null;
  const m = new ShaderMaterial({ vertexShader: FS_VERT, fragmentShader: PACK, uniforms: { a: { value: null }, b: { value: null }, mode: { value: 0 } }, depthTest: false, depthWrite: false, blending: NoBlending });
  const index: Record<string, number> = {};
  let next = 0;
  const one = async (i: number) => {
    const s = list[i], big = size > 1024 && !!s.ah, own = !s.ah && (s.size ?? 1024) <= 1024, get = (p: string | undefined, c: boolean) => (p ? bitmap('textures/' + p, c) : Promise.resolve(null));
    const [x, y, z, w] = await Promise.all(big ? [get(s.ah, true), get(s.nra, false), null, null] : own ? [get(s.albedo, true), get(s.normal, false), get(s.arm, false), get(s.h, false)] : [bitmap(`world/tex/${s.id}_c.webp`, true), bitmap(`world/tex/${s.id}_n.webp`, false), bitmap(`world/tex/${s.id}_m.webp`, false), null]);
    const last = ++next === list.length, layer = bc ? 0 : i; if (!bc) A.texture.mipmapsAutoUpdate = N.texture.mipmapsAutoUpdate = last;
    const pass = (mode: number, a: Texture | null, b: Texture | null, t: WebGLRenderTarget) => { m.uniforms.mode.value = mode; m.uniforms.a.value = a; m.uniforms.b.value = b; runPass(r, m, t, layer); };
    pass(own ? 3 : 0, x, w, A as WebGLRenderTarget); cA?.fill(i, A.texture); pass(big ? 1 : 2, y, z, N as WebGLRenderTarget); cN?.fill(i, N.texture);
    m.uniforms.a.value = m.uniforms.b.value = null; [x, y, z, w].forEach(freeBitmap); await gpuIdle(r); onOne?.();
  };
  list.forEach((s, i) => { index[s.id] = i; });
  // three at a time keeps memory low
  const q = list.map((_, i) => i); const run = async () => { for (let i = q.shift(); i !== undefined; i = q.shift()) await one(i); };
  await Promise.all([run(), run(), run()]);
  m.dispose(); if (bc) { A.dispose(); N.dispose(); }
  return { ah: (cA?.texture ?? A.texture) as DataArrayTexture, nra: (cN?.texture ?? N.texture) as DataArrayTexture, index, tiles: list.map((s) => s.tile) };
}
