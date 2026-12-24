/** Loading helpers: base-relative URLs, manifests, bitmap textures, and texture arrays packed on the GPU. */
import {
  LinearFilter, LinearMipmapLinearFilter, NoBlending, NoColorSpace, RGBAFormat, RepeatWrapping, SRGBColorSpace, ShaderMaterial, Texture, UnsignedByteType, WebGLArrayRenderTarget, type DataArrayTexture, type WebGLRenderTarget, type WebGLRenderer,
} from 'three';
import { FS_VERT, runPass } from './gpu';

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

export interface LayerSource { id: string; tile: number; ah?: string; nra?: string; albedo?: string; normal?: string; arm?: string; h?: string }
export interface LayerSet { ah: DataArrayTexture; nra: DataArrayTexture; index: Record<string, number>; tiles: number[] }

const PACK = /* glsl */ `varying vec2 vUv; uniform sampler2D a, b, c; uniform int mode; uniform vec2 has;
void main() {
	if ( mode == 0 ) gl_FragColor = texture2D( a, vUv );
	else if ( mode == 1 ) gl_FragColor = vec4( texture2D( a, vUv ).rgb, has.x > 0.5 ? texture2D( b, vUv ).r : 0.5 );
	else { vec3 n = texture2D( a, vUv ).rgb, m = texture2D( b, vUv ).rgb; gl_FragColor = vec4( n.rg, m.g, m.r ); }
}`;

/** Packs sets into two arrays: albedo + height, and normal.xy + roughness + AO. */
export async function packLayers(r: WebGLRenderer, list: LayerSource[], size: number, aniso: number, onOne?: () => void): Promise<LayerSet> {
  const mk = (srgb: boolean) => {
    const t = new WebGLArrayRenderTarget(size, size, list.length, { depthBuffer: false, format: RGBAFormat, type: UnsignedByteType, colorSpace: srgb ? SRGBColorSpace : NoColorSpace, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, wrapT: RepeatWrapping, anisotropy: aniso });
    t.texture.mipmapsAutoUpdate = false;
    return t;
  };
  const A = mk(true), N = mk(false);
  const m = new ShaderMaterial({ vertexShader: FS_VERT, fragmentShader: PACK, uniforms: { a: { value: null }, b: { value: null }, c: { value: null }, mode: { value: 0 }, has: { value: [0, 0] } }, depthTest: false, depthWrite: false, blending: NoBlending });
  const index: Record<string, number> = {};
  let next = 0;
  const one = async (i: number) => {
    const s = list[i];
    const get = (p: string | undefined, c: boolean) => (p ? bitmap('textures/' + p, c) : Promise.resolve(null));
    const [x, y, z, w] = await Promise.all(s.ah ? [get(s.ah, true), get(s.nra, false), null, null] : [get(s.albedo, true), get(s.h, false), get(s.normal, false), get(s.arm, false)]);
    const last = ++next === list.length;
    A.texture.mipmapsAutoUpdate = N.texture.mipmapsAutoUpdate = last;
    if (s.ah) {
      m.uniforms.mode.value = 0;
      m.uniforms.a.value = x; runPass(r, m, A as unknown as WebGLRenderTarget, i);
      m.uniforms.a.value = y; runPass(r, m, N as unknown as WebGLRenderTarget, i);
    } else {
      m.uniforms.mode.value = 1; m.uniforms.a.value = x; m.uniforms.b.value = y; m.uniforms.has.value = [y ? 1 : 0, 0]; runPass(r, m, A as unknown as WebGLRenderTarget, i);
      m.uniforms.mode.value = 2; m.uniforms.a.value = z; m.uniforms.b.value = w; runPass(r, m, N as unknown as WebGLRenderTarget, i);
    }
    [x, y, z, w].forEach(freeBitmap); onOne?.();
  };
  list.forEach((s, i) => { index[s.id] = i; });
  // four at a time keeps memory low
  const q = list.map((_, i) => i); const run = async () => { for (let i = q.shift(); i !== undefined; i = q.shift()) await one(i); };
  await Promise.all([run(), run(), run(), run()]);
  m.dispose();
  return { ah: A.texture as unknown as DataArrayTexture, nra: N.texture as unknown as DataArrayTexture, index, tiles: list.map((s) => s.tile) };
}
