/** Hanging cloth (skirts, cloaks, sleeves): chains of particles that drive skin bones. World space, so running and turning swing it. */
import type { Matrix4 } from 'three';
import type { ChainInfo } from './data';
import { BI, NB, NT } from './pose';
import { type Arr, compose, qBetween, qMul, qMulInvA, qRot, smooth } from './quat';

export interface Capsule { a: number; b: number; r: number }
const q = new Float32Array(16), t3 = new Float32Array(3), tmp = new Float32Array(64);

export class ClothSet {
  readonly bones: number; private readonly n: number; private readonly s: number; private readonly bind: Arr; private readonly len: Arr; private readonly pos: Arr; private readonly prev: Arr; private readonly rest: Arr; private fresh = true;
  private readonly side: Arr; private readonly out: Arr;
  constructor(readonly info: ChainInfo, readonly parent: number, readonly first: number) {
    this.n = info.joints.length; this.s = info.segs + 1; this.bones = this.n * info.segs; const N = this.n * this.s;
    this.bind = new Float32Array(N * 3); this.len = new Float32Array(N); this.pos = new Float32Array(N * 3); this.prev = new Float32Array(N * 3); this.rest = new Float32Array(N * 3); this.side = new Float32Array(N); this.out = new Float32Array(N * 2);
    info.joints.forEach((c, i) => c.forEach((j, k) => this.bind.set(j, (i * this.s + k) * 3)));
    for (let c = 0; c < this.n; c++) for (let k = 0; k < this.s; k++) {
      const i = c * this.s + k, d = (a: number, b: number) => Math.hypot(this.bind[a * 3] - this.bind[b * 3], this.bind[a * 3 + 1] - this.bind[b * 3 + 1], this.bind[a * 3 + 2] - this.bind[b * 3 + 2]);
      if (k) this.len[i] = d(i, i - 1); this.side[i] = d(i, ((c + 1) % this.n) * this.s + k);
    }
  }
  reset() { this.fresh = true; }
  /** S: skin rotations, P: joint positions, bind: bind joints, m: root world matrix, caps: collision capsules (character space joints) */
  update(dt: number, S: Arr, P: Arr, bindJ: Arr, m: Matrix4, caps: Capsule[], wind: number, simulate: boolean, height: number): void {
    const e = m.elements, { pos, prev, rest, bind, s, n, out, info } = this, pb = this.parent, N = n * s;
    // rest shape carried by the parent bone, in world space
    for (let i = 0; i < N; i++) {
      qRot(t3, 0, S, pb * 4, bind[i * 3] - bindJ[pb * 3], bind[i * 3 + 1] - bindJ[pb * 3 + 1], bind[i * 3 + 2] - bindJ[pb * 3 + 2]); const x = t3[0] + P[pb * 3], y = t3[1] + P[pb * 3 + 1], z = t3[2] + P[pb * 3 + 2];
      rest[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; rest[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; rest[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    }
    if (info.closed && pb === 0) this.lap(S, P, bindJ, m);
    // outward direction of every particle: cloth is always pushed away from the middle of the garment, never through a leg
    if (info.closed && simulate) for (let k = 0; k < s; k++) {
      let cx = 0, cz = 0; for (let c = 0; c < n; c++) { cx += rest[(c * s + k) * 3] / n; cz += rest[(c * s + k) * 3 + 2] / n; }
      for (let c = 0; c < n; c++) { const i = c * s + k, x = rest[i * 3] - cx, z = rest[i * 3 + 2] - cz, l = Math.hypot(x, z) || 1; out[i * 2] = x / l; out[i * 2 + 1] = z / l; }
    }
    if (this.fresh || !simulate || Math.hypot(rest[0] - pos[0], rest[1] - pos[1], rest[2] - pos[2]) > 1.5) { pos.set(rest); prev.set(rest); this.fresh = !simulate; }
    if (simulate) {
      const dev = (this.info.dev ?? 0.5) * height / 1.8, steps = dt > 0.024 ? 2 : 1, h = Math.min(dt, 0.05) / steps, drag = Math.pow(0.12, h), g = -9.8 * h * h, k0 = 1 - Math.exp(-this.info.stiff * 60 * h);
      for (let st = 0; st < steps; st++) {
        for (let c = 0; c < n; c++) for (let k = 0; k < s; k++) {
          const i = (c * s + k) * 3;
          if (k === 0) { for (let a = 0; a < 3; a++) { prev[i + a] = pos[i + a]; pos[i + a] = rest[i + a]; } continue; }
          const soft = k0 * (1.15 - 0.75 * (k / (s - 1)));
          for (let a = 0; a < 3; a++) { const x = pos[i + a], v = (x - prev[i + a]) * drag; prev[i + a] = x; pos[i + a] = x + v + (a === 1 ? g : 0) + (a === 0 ? wind * h * h * (0.6 + 0.4 * Math.sin(c * 1.7 + k)) : 0); pos[i + a] += (rest[i + a] - pos[i + a]) * soft; }
        }
        for (let it = 0; it < 3; it++) {
          if (it === 2) this.lengths(e[13] + 0.012 * height, dev);
          if (info.collide !== 'none') for (const cp of caps) {
            const A = cp.a * 3, B = cp.b * 3, ax = e[0] * P[A] + e[4] * P[A + 1] + e[8] * P[A + 2] + e[12], ay = e[1] * P[A] + e[5] * P[A + 1] + e[9] * P[A + 2] + e[13], az = e[2] * P[A] + e[6] * P[A + 1] + e[10] * P[A + 2] + e[14];
            const bx = e[0] * P[B] + e[4] * P[B + 1] + e[8] * P[B + 2] + e[12] - ax, by = e[1] * P[B] + e[5] * P[B + 1] + e[9] * P[B + 2] + e[13] - ay, bz = e[2] * P[B] + e[6] * P[B + 1] + e[10] * P[B + 2] + e[14] - az, L = bx * bx + by * by + bz * bz, R = cp.r + this.info.radius;
            for (let c = 0; c < n; c++) for (let k = 1; k < s; k++) {
              const i = (c * s + k) * 3; let t = ((pos[i] - ax) * bx + (pos[i + 1] - ay) * by + (pos[i + 2] - az) * bz) / L; t = t < 0 ? 0 : t > 1.12 ? 1.12 : t; const dx = pos[i] - ax - bx * t, dy = pos[i + 1] - ay - by * t, dz = pos[i + 2] - az - bz * t, d = Math.hypot(dx, dy, dz);
              if (d >= R) continue;
              if (info.closed) { const o = (c * s + k) * 2, ox = out[o], oz = out[o + 1], b = dx * ox + dz * oz, q = b * b - (dx * dx + dy * dy + dz * dz) + R * R, m2 = q > 0 ? Math.min(-b + Math.sqrt(q), R * 2) : 0; pos[i] += ox * m2; pos[i + 2] += oz * m2; }
              else if (d > 1e-5) { const f = (R - d) / d; pos[i] += dx * f; pos[i + 1] += dy * f * 0.3; pos[i + 2] += dz * f; }
            }
          }
          // neighbouring chains keep their distance so the cloth neither tears nor bunches
          if (n > 2) for (let c = 0; c < (this.info.closed ? n : n - 1); c++) for (let k = 1; k < s; k++) {
            const i = (c * s + k) * 3, j = (((c + 1) % n) * s + k) * 3, dx = pos[j] - pos[i], dy = pos[j + 1] - pos[i + 1], dz = pos[j + 2] - pos[i + 2], d = Math.hypot(dx, dy, dz) || 1e-6, r = this.side[c * s + k], f = d > r * 1.35 ? (d - r * 1.35) / d * 0.5 : d < r * 0.6 ? (d - r * 0.6) / d * 0.5 : 0;
            if (f) { pos[i] += dx * f; pos[i + 1] += dy * f; pos[i + 2] += dz * f; pos[j] -= dx * f; pos[j + 1] -= dy * f; pos[j + 2] -= dz * f; }
          }
          if (it < 2) this.lengths(e[13] + 0.012 * height, dev);
        }
        // spreads a push from a knee over the neighbouring folds
        if (n > 2 && info.closed) for (let k = 1; k < s; k++) for (let a = 0; a < 3; a++) {
          const D = tmp; for (let c = 0; c < n; c++) D[c] = pos[(c * s + k) * 3 + a] - rest[(c * s + k) * 3 + a];
          for (let c = 0; c < n; c++) pos[(c * s + k) * 3 + a] += ((D[(c + 1) % n] + D[(c + n - 1) % n]) / 2 - D[c]) * 0.22;
        }
      }
    }
  }
  /** Sitting, climbing, rolling: the front of a skirt lies on raised thighs and hangs from the knees */
  private lap(S: Arr, P: Arr, bindJ: Arr, m: Matrix4): void {
    const e = m.elements, { rest, bind, s, n } = this;
    for (const [th, ca, side] of [[BI.thighL, BI.calfL, 1], [BI.thighR, BI.calfR, -1]] as const) {
      qMulInvA(q, 0, S, 0, S, th * 4); qRot(t3, 0, q, 0, 0, -1, 0); const flex = Math.atan2(t3[2], -t3[1]); if (flex < 0.55) continue; const w0 = smooth(0.55, 1.25, flex), hx = bindJ[th * 3], hz = bindJ[th * 3 + 2], ky = bindJ[ca * 3 + 1];
      for (let c = 0; c < n; c++) {
        const b0 = (c * s + s - 1) * 3, front = smooth(-0.35, 0.35, (bind[b0 + 2] - hz) / (Math.hypot(bind[b0], bind[b0 + 2] - hz) || 1)), half = smooth(-0.35 * hx * side, 0.35 * hx * side, bind[b0] * side), w = w0 * front * half; if (w < 0.01) continue;
        for (let k = 1; k < s; k++) {
          const i = (c * s + k) * 3, low = smooth(ky + 0.06, ky - 0.04, bind[i + 1]); let x = 0, y = 0, z = 0;
          for (const [b, f] of [[th, 1 - low], [ca, low]] as const) { if (f < 1e-3) continue; qRot(t3, 0, S, b * 4, bind[i] - bindJ[b * 3], bind[i + 1] - bindJ[b * 3 + 1], bind[i + 2] - bindJ[b * 3 + 2]); x += (t3[0] + P[b * 3]) * f; y += (t3[1] + P[b * 3 + 1]) * f; z += (t3[2] + P[b * 3 + 2]) * f; }
          const X = e[0] * x + e[4] * y + e[8] * z + e[12], Y = e[1] * x + e[5] * y + e[9] * z + e[13], Z = e[2] * x + e[6] * y + e[10] * z + e[14]; rest[i] += (X - rest[i]) * w; rest[i + 1] += (Y - rest[i + 1]) * w; rest[i + 2] += (Z - rest[i + 2]) * w;
        }
      }
    }
  }
  /** Keeps every segment at its length, above the ground, and near the cut of the garment */
  private lengths(floor: number, dev: number): void {
    const { pos, rest, n, s, len } = this, closed = this.info.closed;
    for (let c = 0; c < n; c++) for (let k = 1; k < s; k++) {
      const i = (c * s + k) * 3, j = i - 3, up = rest[i + 1] + dev * 0.36 * (k / (s - 1)); if (closed && pos[i + 1] > up) pos[i + 1] = up;      // a skirt neither folds up nor stands on its hem
      const dx = pos[i] - pos[j], dy = closed ? Math.min(pos[i + 1] - pos[j + 1], Math.max(-0.12 * len[c * s + k], rest[i + 1] - rest[j + 1] + 0.1 * len[c * s + k])) : pos[i + 1] - pos[j + 1], dz = pos[i + 2] - pos[j + 2], d = Math.hypot(dx, dy, dz) || 1e-6, l = len[c * s + k], g = d > l ? l / d : d < l * 0.8 ? (l * 0.8) / d : 1;
      pos[i] = pos[j] + dx * g; pos[i + 1] = Math.max(pos[j + 1] + dy * g, floor); pos[i + 2] = pos[j + 2] + dz * g;
      const lim = dev * Math.pow(k / (s - 1), 0.6), ex = pos[i] - rest[i], ey = pos[i + 1] - rest[i + 1], ez = pos[i + 2] - rest[i + 2], el = Math.hypot(ex, ey, ez); if (el > lim) { const w = lim / el; pos[i] = rest[i] + ex * w; pos[i + 1] = rest[i + 1] + ey * w; pos[i + 2] = rest[i + 2] + ez * w; }
    }
  }
  /** Writes the bone matrices (character space) */
  write(M: Arr, S: Arr, inv: Matrix4): void {
    const { pos, bind, s, n } = this, e = inv.elements, seg = this.info.segs, pb = this.parent;
    for (let c = 0; c < n; c++) {
      let px = 0, py = 0, pz = 0;
      for (let k = 0; k < s; k++) {
        const i = (c * s + k) * 3, x = e[0] * pos[i] + e[4] * pos[i + 1] + e[8] * pos[i + 2] + e[12], y = e[1] * pos[i] + e[5] * pos[i + 1] + e[9] * pos[i + 2] + e[13], z = e[2] * pos[i] + e[6] * pos[i + 1] + e[10] * pos[i + 2] + e[14];
        if (k) {
          const j = i - 3; qRot(t3, 0, S, pb * 4, bind[i] - bind[j], bind[i + 1] - bind[j + 1], bind[i + 2] - bind[j + 2]); qBetween(q, 0, t3[0], t3[1], t3[2], x - px, y - py, z - pz); qMul(q, 4, q, 0, S, pb * 4);
          compose(M, (NB + NT + this.first + c * seg + k - 1) * 16, px, py, pz, q, 4, bind[j], bind[j + 1], bind[j + 2]);
        }
        px = x; py = y; pz = z;
      }
    }
  }
}
