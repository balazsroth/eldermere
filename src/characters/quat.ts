/** Quaternion and vector helpers on flat arrays (x, y, z, w). No allocation in the hot path. */
export type Arr = Float32Array;

export function qMul(o: Arr, oi: number, a: Arr, ai: number, b: Arr, bi: number): void {
  const ax = a[ai], ay = a[ai + 1], az = a[ai + 2], aw = a[ai + 3], bx = b[bi], by = b[bi + 1], bz = b[bi + 2], bw = b[bi + 3];
  o[oi] = aw * bx + ax * bw + ay * bz - az * by; o[oi + 1] = aw * by - ax * bz + ay * bw + az * bx;
  o[oi + 2] = aw * bz + ax * by - ay * bx + az * bw; o[oi + 3] = aw * bw - ax * bx - ay * by - az * bz;
}
/** o = conj(a) * b */
export function qMulInvA(o: Arr, oi: number, a: Arr, ai: number, b: Arr, bi: number): void {
  const ax = -a[ai], ay = -a[ai + 1], az = -a[ai + 2], aw = a[ai + 3], bx = b[bi], by = b[bi + 1], bz = b[bi + 2], bw = b[bi + 3];
  o[oi] = aw * bx + ax * bw + ay * bz - az * by; o[oi + 1] = aw * by - ax * bz + ay * bw + az * bx;
  o[oi + 2] = aw * bz + ax * by - ay * bx + az * bw; o[oi + 3] = aw * bw - ax * bx - ay * by - az * bz;
}
export function qRot(o: Arr, oi: number, q: Arr, qi: number, x: number, y: number, z: number): void {
  const a = q[qi], b = q[qi + 1], c = q[qi + 2], w = q[qi + 3], tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x);
  o[oi] = x + w * tx + b * tz - c * ty; o[oi + 1] = y + w * ty + c * tx - a * tz; o[oi + 2] = z + w * tz + a * ty - b * tx;
}
export function qAxis(o: Arr, oi: number, x: number, y: number, z: number, angle: number): void {
  const s = Math.sin(angle / 2); o[oi] = x * s; o[oi + 1] = y * s; o[oi + 2] = z * s; o[oi + 3] = Math.cos(angle / 2);
}
export function qNorm(o: Arr, i: number): void {
  const l = 1 / Math.max(1e-9, Math.hypot(o[i], o[i + 1], o[i + 2], o[i + 3])); o[i] *= l; o[i + 1] *= l; o[i + 2] *= l; o[i + 3] *= l;
}
/** Normalised lerp of o towards b by t, shortest way */
export function qBlend(o: Arr, oi: number, b: Arr, bi: number, t: number): void {
  const d = o[oi] * b[bi] + o[oi + 1] * b[bi + 1] + o[oi + 2] * b[bi + 2] + o[oi + 3] * b[bi + 3], s = d < 0 ? -t : t, k = 1 - t;
  o[oi] = o[oi] * k + b[bi] * s; o[oi + 1] = o[oi + 1] * k + b[bi + 1] * s; o[oi + 2] = o[oi + 2] * k + b[bi + 2] * s; o[oi + 3] = o[oi + 3] * k + b[bi + 3] * s; qNorm(o, oi);
}
/** Shortest rotation between two directions (need not be normalised) */
export function qBetween(o: Arr, oi: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number): void {
  const la = Math.hypot(ax, ay, az) || 1, lb = Math.hypot(bx, by, bz) || 1, d = (ax * bx + ay * by + az * bz) / (la * lb);
  if (d < -0.9999) { const x = Math.abs(ax / la) < 0.8 ? 1 : 0; o[oi] = 0; o[oi + 1] = x ? -az / la : az / la; o[oi + 2] = x ? ay / la : -ax / la; o[oi + 3] = 0; if (!x) { o[oi] = -az / la * 0 + 0; } qNorm(o, oi); return; }
  o[oi] = (ay * bz - az * by) / (la * lb); o[oi + 1] = (az * bx - ax * bz) / (la * lb); o[oi + 2] = (ax * by - ay * bx) / (la * lb); o[oi + 3] = 1 + d; qNorm(o, oi);
}
/** Writes T(p) R(q) T(-c) as a column-major 4x4 matrix, with uniform scale s */
export function compose(m: Arr, mi: number, px: number, py: number, pz: number, q: Arr, qi: number, cx: number, cy: number, cz: number, s = 1): void {
  const x = q[qi], y = q[qi + 1], z = q[qi + 2], w = q[qi + 3];
  const a = (1 - 2 * (y * y + z * z)) * s, b = 2 * (x * y + z * w) * s, c = 2 * (x * z - y * w) * s, d = 2 * (x * y - z * w) * s, e = (1 - 2 * (x * x + z * z)) * s, f = 2 * (y * z + x * w) * s;
  const g = 2 * (x * z + y * w) * s, h = 2 * (y * z - x * w) * s, i = (1 - 2 * (x * x + y * y)) * s;
  m[mi] = a; m[mi + 1] = b; m[mi + 2] = c; m[mi + 3] = 0; m[mi + 4] = d; m[mi + 5] = e; m[mi + 6] = f; m[mi + 7] = 0; m[mi + 8] = g; m[mi + 9] = h; m[mi + 10] = i; m[mi + 11] = 0;
  m[mi + 12] = px - (a * cx + d * cy + g * cz); m[mi + 13] = py - (b * cx + e * cy + h * cz); m[mi + 14] = pz - (c * cx + f * cy + i * cz); m[mi + 15] = 1;
}
export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** Frame-rate independent approach factor */
export const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
