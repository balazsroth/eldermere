/** Pose evaluation: clip sampling, blending, layering and forward kinematics on flat arrays. */
import { type Anims, type ClipInfo } from './data';
import { type Arr, qBlend, qMul, qRot } from './quat';

export const NB = 52, NT = 6;
/** Bone indices of the shared body skeleton (order of races.BONES). */
export const BI = {
  pelvis: 0, spine1: 1, spine2: 2, spine3: 3, neck: 4, head: 5, clavL: 6, upperL: 7, lowerL: 8, handL: 9, thumbL: 10, indexL: 13, middleL: 16, ringL: 19, pinkyL: 22,
  clavR: 25, upperR: 26, lowerR: 27, handR: 28, thumbR: 29, indexR: 32, middleR: 35, ringR: 38, pinkyR: 41, thighL: 44, calfL: 45, footL: 46, ballL: 47, thighR: 48, calfR: 49, footR: 50, ballR: 51,
} as const;
/** 1 where the upper-body layer applies */
export const UPPER = new Float32Array(NB).fill(1);
UPPER[0] = 0; UPPER[1] = 0.45; UPPER[2] = 0.85; for (let i = 44; i < NB; i++) UPPER[i] = 0;

export class Pose {
  /** local rotations */ readonly q: Arr = new Float32Array(NB * 4);
  /** pelvis offset from the T-pose in units of leg length, and lowest sole height */ readonly p: Arr = new Float32Array(4);
  copy(o: Pose) { this.q.set(o.q); this.p.set(o.p); return this; }
  blend(o: Pose, t: number, mask?: Arr) {
    if (t <= 0) return this;
    for (let i = 0; i < NB; i++) { const w = mask ? mask[i] * t : t; if (w > 0) qBlend(this.q, i * 4, o.q, i * 4, w); }
    const w = mask ? mask[0] * t : t; for (let k = 0; k < 4; k++) this.p[k] += (o.p[k] - this.p[k]) * w;
    return this;
  }
}

const K = 1 / 32767, KP = 1 / 8191;
/** Samples a clip at `time` seconds. Loops wrap, one-shots clamp. */
export function sample(a: Anims, c: ClipInfo, time: number, out: Pose): Pose {
  const st = a.index.stride, d = a.data, n = c.frames - 1; let f = (time / c.dur) * n;
  if (c.loop) { f %= n; if (f < 0) f += n; } else f = Math.min(Math.max(f, 0), n);
  const i = Math.min(Math.floor(f), n - 1), t = f - i, A = c.offset / 2 + i * st, B = A + st, q = out.q;
  for (let b = 0, k = 0; b < NB; b++, k += 4) {
    let bx = d[B + k], by = d[B + k + 1], bz = d[B + k + 2], bw = d[B + k + 3]; const ax = d[A + k], ay = d[A + k + 1], az = d[A + k + 2], aw = d[A + k + 3];
    if (ax * bx + ay * by + az * bz + aw * bw < 0) { bx = -bx; by = -by; bz = -bz; bw = -bw; }
    const x = (ax + (bx - ax) * t) * K, y = (ay + (by - ay) * t) * K, z = (az + (bz - az) * t) * K, w = (aw + (bw - aw) * t) * K, l = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
    q[k] = x * l; q[k + 1] = y * l; q[k + 2] = z * l; q[k + 3] = w * l;
  }
  const o = NB * 4; for (let k = 0; k < 4; k++) out.p[k] = (d[A + o + k] + (d[B + o + k] - d[A + o + k]) * t) * KP;
  return out;
}

/** Forward kinematics. off: T-pose offsets; W: world rotations, P: world positions (character space). */
export function solve(parents: number[], off: Arr, q: Arr, W: Arr, P: Arr, px: number, py: number, pz: number): void {
  for (let k = 0; k < 4; k++) W[k] = q[k];
  P[0] = px; P[1] = py; P[2] = pz;
  for (let b = 1; b < NB; b++) solveBone(parents, off, q, W, P, b);
}
export function solveBone(parents: number[], off: Arr, q: Arr, W: Arr, P: Arr, b: number): void {
  const p = parents[b]; qMul(W, b * 4, W, p * 4, q, b * 4); qRot(P, b * 3, W, p * 4, off[b * 3], off[b * 3 + 1], off[b * 3 + 2]);
  P[b * 3] += P[p * 3]; P[b * 3 + 1] += P[p * 3 + 1]; P[b * 3 + 2] += P[p * 3 + 2];
}
/** Re-solves a bone and all its descendants (children always follow their parent in the list) */
export function solveFrom(parents: number[], off: Arr, q: Arr, W: Arr, P: Arr, root: number): void {
  const hit = marks; hit.fill(0); hit[root] = 1; solveBone(parents, off, q, W, P, root);
  for (let b = root + 1; b < NB; b++) if (hit[parents[b]]) { hit[b] = 1; solveBone(parents, off, q, W, P, b); }
}
const marks = new Uint8Array(NB);
