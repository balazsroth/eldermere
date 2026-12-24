/** Catmull-Rom polylines in the ground plane, resampled at even spacing. Pure arithmetic (deterministic). */
export interface PathPoint { x: number; z: number; /** arc length */ s: number; tx: number; tz: number }

export function samplePath(pts: readonly (readonly [number, number])[], step: number): PathPoint[] {
  const dense: { x: number; z: number }[] = [];
  const n = pts.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[i > 0 ? i - 1 : 0], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2 < n ? i + 2 : n - 1];
    const seg = Math.sqrt((p2[0] - p1[0]) * (p2[0] - p1[0]) + (p2[1] - p1[1]) * (p2[1] - p1[1]));
    const m = Math.max(4, Math.ceil(seg));
    for (let k = 0; k < m; k++) {
      const t = k / m, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
      dense.push({ x: f(p0[0], p1[0], p2[0], p3[0]), z: f(p0[1], p1[1], p2[1], p3[1]) });
    }
  }
  dense.push({ x: pts[n - 1][0], z: pts[n - 1][1] });
  const acc = [0];
  for (let i = 1; i < dense.length; i++) {
    const dx = dense[i].x - dense[i - 1].x, dz = dense[i].z - dense[i - 1].z;
    acc.push(acc[i - 1] + Math.sqrt(dx * dx + dz * dz));
  }
  const total = acc[acc.length - 1], count = Math.max(2, Math.round(total / step) + 1);
  const out: PathPoint[] = [];
  let j = 0;
  for (let i = 0; i < count; i++) {
    const s = (total * i) / (count - 1);
    while (j < acc.length - 2 && acc[j + 1] < s) j++;
    const d = acc[j + 1] - acc[j], t = d > 0 ? (s - acc[j]) / d : 0;
    const a = dense[j], b = dense[j + 1];
    const l = Math.sqrt((b.x - a.x) * (b.x - a.x) + (b.z - a.z) * (b.z - a.z)) || 1;
    out.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, s, tx: (b.x - a.x) / l, tz: (b.z - a.z) / l });
  }
  return out;
}
