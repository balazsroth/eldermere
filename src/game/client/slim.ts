import type { Material, Mesh, Object3D, Texture, WebGLRenderer } from 'three';

/**
 * Frees the copy of a picture in main memory once the graphics card has it: several hundred megabytes in this world.
 * Afterwards the picture exists only on the card, so a lost graphics context needs a reload of the page.
 */
export function slim(renderer: WebGLRenderer, scene: Object3D): number {
  const props = (renderer as unknown as { properties: { get(o: object): { __version?: number } } }).properties, by = new Map<ImageBitmap, Texture[]>(), seen = new Set<unknown>();
  const take = (v: unknown): void => { const t = v as Texture | null; if (!t?.isTexture || seen.has(t)) return; seen.add(t); const i = t.image as unknown; if (typeof ImageBitmap !== 'undefined' && i instanceof ImageBitmap && i.width > 0) { const l = by.get(i); if (l) l.push(t); else by.set(i, [t]); } };
  scene.traverse((o) => { for (const m of ([] as Material[]).concat((o as Mesh).material ?? [])) { if (seen.has(m)) continue; seen.add(m); for (const v of Object.values(m)) take(v); for (const u of Object.values((m as { uniforms?: Record<string, { value: unknown }> }).uniforms ?? {})) take(u?.value); } });
  let n = 0; for (const [image, list] of by) if (list.every((t) => t.version > 0 && props.get(t).__version === t.version)) { n += image.width * image.height * 4; image.close(); }
  return n;
}
