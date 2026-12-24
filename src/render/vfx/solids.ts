import {
  BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, ConeGeometry, CylinderGeometry, DynamicDrawUsage, IcosahedronGeometry, InstancedMesh, Matrix4, MeshStandardMaterial,
  PlaneGeometry, Quaternion, TubeGeometry, Vector3, type Scene,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type SolidKind = 'crystal' | 'rock' | 'arrow' | 'root' | 'shard' | 'plank';

const m4 = new Matrix4(), q0 = new Quaternion(), v0 = new Vector3(), UP = new Vector3(0, 1, 0), dq = new Quaternion();

/** One lit piece in the world: grows, flies, lands, sinks. */
export interface Solid {
  kind: SolidKind; pos: Vector3; quat: Quaternion; scale: Vector3; vel?: Vector3; spin?: Vector3; gravity: number; floor: number;
  age: number; life: number; /** Seconds to grow in and to shrink out. */ grow: number; shrink: number; sink: number; delay: number; glow: number; bounce: number; dead: boolean;
}

function crystalGeometry(): BufferGeometry {
  // A leaning hexagonal prism with an off-centre point and uneven faces; base at the origin, 1 m tall.
  const n = 6, r = [1, 0.82, 1.1, 0.9, 1.06, 0.8], p: number[] = [], col: number[] = [];
  const ring = (y: number, k: number, ox: number, oz: number) => Array.from({ length: n }, (_, i) => [Math.cos((i / n) * 6.283) * 0.13 * r[i] * k + ox, y, Math.sin((i / n) * 6.283) * 0.13 * r[(i + 2) % n] * k + oz]);
  const a = ring(-0.12, 1.12, 0, 0), b = ring(0.34, 1, 0.01, 0), c = ring(0.72, 0.72, 0.03, 0.01), tip = [0.075, 1, 0.03];
  const tri = (x: number[], y: number[], z: number[]) => { p.push(...x, ...y, ...z); for (const q of [x, y, z]) { const h = Math.max(0, q[1]); col.push(0.62 + 0.38 * h, 0.72 + 0.28 * h, 0.8 + 0.2 * h); } };
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; tri(a[i], b[i], a[j]); tri(b[i], b[j], a[j]); tri(b[i], c[i], b[j]); tri(c[i], c[j], b[j]); tri(c[i], tip, c[j]); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3)); g.computeVertexNormals();
  return g;
}
function rockGeometry(): BufferGeometry {
  const g = new IcosahedronGeometry(0.5, 2), p = g.getAttribute('position') as BufferAttribute;
  const h = (x: number, y: number, z: number) => Math.sin(x * 5.1 + y * 3.3) * 0.5 + Math.sin(y * 7.7 - z * 4.1) * 0.3 + Math.sin(z * 9.3 + x * 6.1) * 0.2;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const k = 1 + h(x * 2, y * 2, z * 2) * 0.24; x *= k; y *= k * 0.86; z *= k;
    // flat broken faces
    for (const [a, b, c, d] of [[0.7, 0.5, 0.5, 0.4], [-0.8, 0.2, 0.55, 0.42], [0.1, -0.6, -0.79, 0.41], [-0.3, 0.75, -0.6, 0.4]]) { const s = x * a + y * b + z * c - d; if (s > 0) { x -= a * s; y -= b * s; z -= c * s; } }
    p.setXYZ(i, x, y, z);
  }
  g.deleteAttribute('uv'); g.computeVertexNormals(); return g;
}
function paint(g: BufferGeometry, r: number, gr: number, b: number): BufferGeometry {
  const f = g.index ? g.toNonIndexed() : g; f.deleteAttribute('uv'); const n = f.getAttribute('position').count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c[i * 3] = r; c[i * 3 + 1] = gr; c[i * 3 + 2] = b; } f.setAttribute('color', new BufferAttribute(c, 3)); return f;
}
/** Points along +Z, 0.8 m long, tip at the origin. */
function arrowGeometry(): BufferGeometry {
  const shaft = paint(new CylinderGeometry(0.0065, 0.0065, 0.72, 6).rotateX(Math.PI / 2).translate(0, 0, -0.42), 0.36, 0.23, 0.12);
  const head = paint(new ConeGeometry(0.017, 0.075, 4).scale(1, 1, 0.45).rotateX(Math.PI / 2).translate(0, 0, -0.03), 0.5, 0.5, 0.52);
  const parts = [shaft, head];
  for (let i = 0; i < 3; i++) for (const s of [1, -1]) { const f = new PlaneGeometry(0.036, 0.13).translate(0.022, 0, 0); if (s < 0) f.rotateY(Math.PI); if (s < 0) f.scale(-1, 1, 1); parts.push(paint(f.rotateX(Math.PI / 2).rotateZ((i * 2 * Math.PI) / 3).translate(0, 0, -0.7), 0.62, 0.56, 0.46)); }
  return mergeGeometries(parts)!;
}
/** A claw-like root: rises from the ground and bends inwards over the origin side (-Z). */
function rootGeometry(): BufferGeometry {
  const branch = (pts: number[][], r: number) => {
    const c = new CatmullRomCurve3(pts.map((p) => new Vector3(p[0], p[1], p[2]))), g = new TubeGeometry(c, 20, r, 7), p = g.getAttribute('position') as BufferAttribute;
    for (let i = 0; i < p.count; i++) { const u = Math.floor(i / 8) / 20, o = c.getPointAt(u), k = (1 - u) ** 0.75 * (1 + 0.16 * Math.sin(i * 3.7 + u * 31)) + 0.04; p.setXYZ(i, o.x + (p.getX(i) - o.x) * k, o.y + (p.getY(i) - o.y) * k, o.z + (p.getZ(i) - o.z) * k); }
    g.computeVertexNormals(); return paint(g, 0.27, 0.19, 0.11);
  };
  return mergeGeometries([
    branch([[0, -0.25, 0.1], [0.02, 0.25, 0.16], [-0.05, 0.62, 0.05], [0.04, 0.92, -0.2], [0, 1, -0.5]], 0.085),
    branch([[0.0, -0.1, 0.12], [0.16, 0.2, 0.2], [0.22, 0.5, 0.08], [0.12, 0.66, -0.16]], 0.05),
    branch([[-0.02, -0.1, 0.08], [-0.17, 0.12, 0.14], [-0.26, 0.36, -0.02], [-0.18, 0.44, -0.2]], 0.045),
  ])!;
}

/** Lit pieces drawn in the main scene, so they get the world's shadows, fog and ambient occlusion. */
export class Solids {
  private meshes = {} as Record<SolidKind, InstancedMesh>;
  private list: Solid[] = [];
  readonly iceGlow = { value: 0 };
  constructor(scene: Scene, shadows: boolean) {
    const ice = new MeshStandardMaterial({ color: 0xa9d2ee, roughness: 0.16, metalness: 0.0, vertexColors: true, emissive: 0x3f95dc, emissiveIntensity: 0.42, envMapIntensity: 1.6, flatShading: true, name: 'VfxIce' });
    ice.onBeforeCompile = (s) => {
      // Light gathers in the edges and towards the tip.
      s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { float rim = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 2.0); totalEmissiveRadiance *= vColor.r * vColor.r * (0.35 + 2.4 * rim); }`);
    };
    const stone = new MeshStandardMaterial({ color: 0x6d665d, roughness: 0.95, flatShading: true, name: 'VfxStone' });
    const wood = new MeshStandardMaterial({ vertexColors: true, roughness: 0.85, name: 'VfxWood' });
    const make = (k: SolidKind, g: BufferGeometry, m: MeshStandardMaterial, n: number) => {
      const o = new InstancedMesh(g, m, n); o.name = `vfx.${k}`; o.instanceMatrix.setUsage(DynamicDrawUsage); o.count = 0; o.visible = false; o.frustumCulled = false; o.castShadow = shadows; o.receiveShadow = true;
      o.setColorAt(0, new Color(1, 1, 1)); (o.instanceColor!.array as Float32Array).fill(1); o.instanceColor!.setUsage(DynamicDrawUsage);
      this.meshes[k] = o; scene.add(o);
    };
    const crystal = crystalGeometry();
    make('crystal', crystal, ice, 72); make('shard', crystal, ice, 64); make('rock', rockGeometry(), stone, 72); make('arrow', arrowGeometry(), wood, 160); make('root', rootGeometry(), wood, 24);
    this.meshes.plank = this.meshes.rock;
  }
  add(kind: SolidKind, pos: Vector3, set: Partial<Solid> = {}): Solid {
    const s: Solid = { kind, pos: pos.clone(), quat: new Quaternion(), scale: new Vector3(1, 1, 1), gravity: 0, floor: -1e6, age: 0, life: 2, grow: 0, shrink: 0.3, sink: 0, delay: 0, glow: 0, bounce: 0.35, dead: false, ...set };
    this.list.push(s); return s;
  }
  update(dt: number): void {
    if (!this.list.length && !this.dirty) return;
    const n: Partial<Record<SolidKind, number>> = {};
    for (const s of this.list) {
      s.age += dt; const t = s.age - s.delay; if (t < 0) continue;
      if (t > s.life) { s.dead = true; continue; }
      if (s.vel) {
        s.vel.y -= s.gravity * dt; s.pos.addScaledVector(s.vel, dt);
        const f = s.floor + s.scale.y * 0.1;
        if (s.pos.y < f && s.vel.y < 0) { s.pos.y = f; s.vel.y *= -s.bounce; s.vel.x *= 0.6; s.vel.z *= 0.6; s.spin?.multiplyScalar(0.45); if (Math.abs(s.vel.y) < 0.5) s.vel.y = 0; }
      }
      if (s.spin) { const w = s.spin.length(); if (w > 0.05) s.quat.premultiply(dq.setFromAxisAngle(v0.copy(s.spin).divideScalar(w), w * dt)); }
      const mesh = this.meshes[s.kind], i = n[s.kind] ?? 0; if (i >= mesh.instanceMatrix.count) continue;
      // Growth overshoots slightly and settles, like something breaking through.
      const g = s.grow > 0 ? Math.min(1, t / s.grow) : 1, up = g < 1 ? 1 - (1 - g) ** 3 * (1 - g * 0.6) : 1, out = Math.min(1, (s.life - t) / Math.max(0.01, s.shrink)), k = out * out * (3 - 2 * out);
      v0.copy(s.scale); v0.x *= (0.35 + 0.65 * up) * (0.4 + 0.6 * k); v0.z *= (0.35 + 0.65 * up) * (0.4 + 0.6 * k); v0.y *= Math.max(0.001, up * (s.sink ? 1 : k));
      m4.compose(s.pos, s.quat, v0); if (s.sink && out < 1) m4.elements[13] -= s.sink * (1 - k);
      mesh.setMatrixAt(i, m4); n[s.kind] = i + 1;
    }
    this.list = this.list.filter((s) => !s.dead);
    for (const k of ['crystal', 'shard', 'rock', 'arrow', 'root'] as SolidKind[]) { const o = this.meshes[k]; o.count = n[k] ?? 0; o.visible = o.count > 0; if (o.count) o.instanceMatrix.needsUpdate = true; }
    this.dirty = this.list.length > 0;
  }
  clear(): void { this.list.length = 0; this.dirty = true; }
  private dirty = false;
}

/** Orientation that takes +Y to `dir`, turned by `roll` around it. */
export function growAlong(dir: Vector3, roll: number): Quaternion { return new Quaternion().setFromUnitVectors(UP, v0.copy(dir).normalize()).multiply(q0.setFromAxisAngle(UP, roll)); }
const FWD = new Vector3(0, 0, 1);
/** Orientation that takes +Z to `dir`. */
export function pointAlong(dir: Vector3, out = new Quaternion()): Quaternion { return out.setFromUnitVectors(FWD, v0.copy(dir).normalize()); }
