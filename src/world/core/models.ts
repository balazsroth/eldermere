/** GLB loading. Building materials named like a texture set are shared; everything else is kept as authored. */
import { Mesh, MeshStandardMaterial, type BufferGeometry, type Group, type Object3D } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { assetUrl } from './assets';

let loader: GLTFLoader | null = null;
const cache = new Map<string, Promise<Group | null>>();
export function glb(path: string): Promise<Group | null> {
  loader ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  let p = cache.get(path);
  if (!p) { p = loader.loadAsync(assetUrl(path)).then((g) => { g.scene.updateMatrixWorld(true); return g.scene; }).catch((e) => { console.warn('[world] model missing', path, String(e).slice(0, 120)); return null; }); cache.set(path, p); }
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
