/** Weapon models on the hand, hip and back sockets. */
import { Color, Group, Mesh, Vector3 } from 'three';
import type { WeaponModelId } from '../core/contracts';
import { type Manifest, type WeaponInfo, Lease } from './data';
import { type FxUniforms, depthFor, propMaterial } from './materials';

export class Weapon {
  readonly group = new Group(); readonly tip = new Vector3(); readonly meshes: Mesh[] = []; /** distance from the grip to the nearest part, along the back of the hand */ inner = 0;
  constructor(readonly id: WeaponModelId, readonly info: WeaponInfo, private readonly use: Lease) { this.tip.fromArray(info.tip); this.group.name = `weapon:${id}`; }
  static async create(id: WeaponModelId, m: Manifest, fx: FxUniforms, near = false): Promise<Weapon | null> {
    const info = m.weapons[id]; if (!info) return null; const use = new Lease(near);
    const [geos, albedo, normal, arm, mask] = await Promise.all([use.geo(`weapons/${info.file}.glb`), use.tex(`weapons/${info.file}_albedo.webp`, true), use.tex(`weapons/${info.file}_normal.webp`), use.tex(`weapons/${info.file}_arm.webp`), use.tex(`weapons/${info.file}_mask.webp`)]).catch((e) => { use.release(); throw e; });
    const w = new Weapon(id, info, use), mat = propMaterial({ albedo, normal, arm, mask }, new Color(info.light?.color ?? '#000000').multiplyScalar(info.light ? 5 : 0), fx), depth = depthFor(fx, null, 0);
    for (let l = 0; l < 3; l++) { const g = [...geos.entries()].find(([n]) => n.endsWith(`_LOD${l}`))?.[1]; if (!g) continue; const me = new Mesh(g, mat); me.castShadow = me.receiveShadow = true; me.customDepthMaterial = depth; me.visible = l === 0; if (l === 0) w.inner = g.boundingBox?.min.z ?? 0; w.meshes[l] = me; w.group.add(me); }
    return w;
  }
  setLod(l: number) { const k = Math.min(l, this.meshes.length - 1); this.meshes.forEach((m, i) => { m.visible = i === k; }); }
  dispose() { const m = this.meshes[0]; if (m) { (m.material as { dispose(): void }).dispose(); m.customDepthMaterial?.dispose(); } this.group.removeFromParent(); this.use.release(); }
}
/** Which stance and which resting place a grip type uses */
export const REST: Record<WeaponInfo['grip'], { socket: 'back' | 'hip'; pos: [number, number, number]; rot: [number, number, number] }> = {
  staff: { socket: 'back', pos: [-0.02, 0.05, -0.165], rot: [0, 0, 0.42] }, bow: { socket: 'back', pos: [0.02, -0.02, -0.17], rot: [0, 1.57, 0.5] }, shield: { socket: 'back', pos: [0, -0.06, -0.19], rot: [0, Math.PI, 0] }, axe: { socket: 'back', pos: [0.05, 0.05, -0.16], rot: [0, 0, 2.6] },
  sword: { socket: 'hip', pos: [0.185, 0.05, 0.04], rot: [2.62, 0, -0.12] }, mace: { socket: 'hip', pos: [0.2, 0.02, 0.02], rot: [2.95, 0, -0.14] }, dagger: { socket: 'hip', pos: [0.17, 0.03, 0.0], rot: [2.75, 0, -0.1] }, book: { socket: 'hip', pos: [0.2, -0.05, 0.02], rot: [0, 1.5, 0] },
};
