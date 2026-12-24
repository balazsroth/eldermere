/** Skeleton whose matrices are written directly by the pose solver, in the space of the character root. */
import { Bone, BufferGeometry, Matrix4, SkinnedMesh, Skeleton, Sphere, Vector3, type Material } from 'three';

const shared: Bone[] = [];
export class DirectSkeleton extends Skeleton {
  dirty = true;
  constructor(count: number) {
    while (shared.length < count) shared.push(new Bone());
    super(shared.slice(0, count), Array.from({ length: count }, () => new Matrix4()));
    this.boneMatrices = new Float32Array(count * 16); for (let i = 0; i < count; i++) this.boneMatrices.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], i * 16);
  }
  override update(): this { if (this.dirty && this.boneTexture) { this.boneTexture.needsUpdate = true; this.dirty = false; } return this; }
}
export function skinned(geo: BufferGeometry, mat: Material, skel: DirectSkeleton, height: number): SkinnedMesh {
  const m = new SkinnedMesh(geo, mat); m.bindMode = 'detached'; m.skeleton = skel; m.bindMatrix.identity(); m.bindMatrixInverse.identity(); m.castShadow = true; m.receiveShadow = true;
  m.boundingSphere = new Sphere(new Vector3(0, height * 0.5, 0), height * 0.95); m.matrixAutoUpdate = false; return m;
}
