/** Large-scale shape of the region before erosion. Only the bake tool runs this. */
import { fbm2, lerp, noise2, ridged2, sat, smax, smin, smooth } from '../core/noise';
import { CASTLE_Y, CURTAIN, STREAM } from '../layout/layout';
import { samplePath, type PathPoint } from '../core/spline';

const segDist = (x: number, z: number, ax: number, az: number, bx: number, bz: number): number => {
  const vx = bx - ax, vz = bz - az, t = sat(((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz));
  const dx = x - ax - vx * t, dz = z - az - vz * t;
  return Math.sqrt(dx * dx + dz * dz);
};

/** Signed distance to the castle wall polygon (negative inside). */
export function curtainDist(x: number, z: number): number {
  let d = 1e9, inside = false;
  for (let i = 0, j = CURTAIN.length - 1; i < CURTAIN.length; j = i++) {
    const [ax, az] = CURTAIN[i], [bx, bz] = CURTAIN[j];
    d = Math.min(d, segDist(x, z, ax, az, bx, bz));
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
  }
  return inside ? -d : d;
}

let stream: PathPoint[] | null = null;
export function streamNear(x: number, z: number): { d: number; s: number; total: number } {
  stream ??= samplePath(STREAM, 4);
  let best = 1e9, s = 0;
  for (const p of stream) { const dx = x - p.x, dz = z - p.z, d = dx * dx + dz * dz; if (d < best) { best = d; s = p.s; } }
  return { d: Math.sqrt(best), s, total: stream[stream.length - 1].s };
}

const hill = (x: number, z: number, cx: number, cz: number, r: number): number => {
  const dx = x - cx, dz = z - cz; const t = sat(1 - Math.sqrt(dx * dx + dz * dz) / r); return t * t * (3 - 2 * t);
};

export function macroHeight(x: number, z: number): number {
  const wx = x + 14 * fbm2(x / 90, z / 90, 3, 11), wz = z + 14 * fbm2(x / 90, z / 90, 3, 23);
  // bays and headlands, calmer in front of the village and the castle rock
  const calm = Math.max(hill(x, z, -170, 135, 120), hill(x, z, 0, -130, 120));
  const wild = 1 - 0.8 * smooth(0.2, 0.8, calm);
  const lx = x + (wx - x) * (0.3 + 0.7 * wild), lz = z + (wz - z) * (0.3 + 0.7 * wild) - 50;
  const dl = Math.sqrt(lx * lx + lz * lz);
  const s = dl - 170 + wild * (33 * noise2(x / 105 + 3.1, z / 105 - 1.7, 13) + 9 * noise2(x / 38, z / 38, 19));
  let h: number;
  if (s < 0) {
    const t = -s;
    h = -(0.9 * smooth(0, 10, t) + 8.5 * smooth(6, 60, t) + 8 * smooth(60, 130, t)) + 0.8 * fbm2(x / 30, z / 30, 3, 5) * smooth(5, 40, t);
    // shelf that carries the drowned town
    const shelf = smooth(78, 46, Math.sqrt((x - 8) * (x - 8) + (z - 70) * (z - 70)));
    h = lerp(h, -9.2 + 0.7 * noise2(x / 22, z / 22, 3), shelf);
    // rocky islet
    const id = Math.sqrt((x - 92) * (x - 92) + (z - 118) * (z - 118)) + 4 * noise2(x / 9, z / 9, 29);
    h = smax(h, 5.2 - 0.028 * id * id, 2);
  } else {
    h = 0.075 * s + 1.4 * smooth(0, 12, s);
    h += (fbm2(x / 160, z / 160, 4, 41) * 19 + 4) * smooth(6, 120, s);
    h += fbm2(x / 48, z / 48, 3, 47) * 3.4 * smooth(10, 70, s);
  }
  // the ground climbs towards the north
  h += 15 * smooth(-90, -330, z) * smooth(0, 40, s) * smooth(-420, -100, x);
  // Whisperwood: hummocky ground around a hollow
  const ww = hill(x, z, -310, -90, 165);
  h += ww * (9 + 4.5 * fbm2(x / 34, z / 34, 3, 61)) - 5 * hill(x, z, -310, -90, 45);
  // Mereford keeps to a gentle slope
  const mf = hill(x, z, -222, 168, 135);
  if (s > 0) h = lerp(h, 1.6 + 0.062 * s + 0.6 * noise2(x / 40, z / 40, 71), sat(mf * 1.7));
  // west plateau before the bridge
  const pd = segDist(wx, wz, -148, -160, -168, -238) - 28;
  h = smax(h, 45.5 - Math.max(0, pd) * 0.4 + 2.5 * fbm2(x / 40, z / 40, 3, 81), 8);
  // high shelf that carries the stream to the fall
  const sd = segDist(wx, wz, -112, -296, -128, -420) - 26;
  h = smax(h, 55 - 0.02 * (z + 290) - Math.max(0, sd) * 0.62 + 3 * fbm2(x / 32, z / 32, 3, 83), 8);
  // Caer Vael hill
  const cd = Math.sqrt((wx - 290) * (wx - 290) + (wz + 30) * (wz + 30));
  h = smax(h, 39 - 1.2 * smooth(0, 55, cd) - Math.max(0, cd - 58) * 0.5, 9);
  // northern cliffs above the crypt
  const kd = Math.min(segDist(wx, z + 6 * noise2(x / 26, z / 26, 91), 178, -330, 300, -336), segDist(wx, wz, 240, -350, 250, -480)) - 40;
  h = smax(h, 26 + 62 * smooth(16, -10, kd) + 18 * smooth(-8, -40, kd) - Math.max(0, kd - 16) * 0.5, 4);
  // bandit hollow with a rocky back
  const bd = Math.sqrt((x - 190) * (x - 190) + (z - 265) * (z - 265));
  h = lerp(h, 15.5, smooth(74, 40, bd));
  h += 13 * smooth(40, 62, bd) * smooth(100, 70, bd) * smooth(-10, 26, z - 262) * smooth(-60, 20, x - 190);
  // arena bowl
  const ad = Math.sqrt((x - 360) * (x - 360) + (z - 350) * (z - 350));
  h = lerp(h, 15, smooth(88, 50, ad));
  // farm shelf
  h = lerp(h, 17 + 0.03 * (-(x + 340)), smooth(66, 34, Math.sqrt((x + 345) * (x + 345) + (z - 130) * (z - 130))));

  // castle rock: a freestanding crag
  const rd = curtainDist(x, z) - 6 + 7 * fbm2(x / 24, z / 24, 3, 101) + 3 * (ridged2(x / 15, z / 15, 3, 107) - 0.5);
  const north = smooth(-226, -262, z), east = smooth(58, 86, x) * smooth(-150, -170, z);
  const steep = lerp(2.9, 0.75, Math.max(north * 0.8, east));
  const crag = CASTLE_Y - Math.max(0, rd) * steep - 1.4 * smooth(-4, 2, rd);
  h = smax(h, crag, 3);
  h = lerp(h, CASTLE_Y, smooth(1, -5, curtainDist(x, z)));

  // mountain border: low passes east and west let the low sun in, high peaks stand in the north
  const bx = Math.max(0, Math.abs(x) - 290), bz = Math.max(0, Math.abs(z) - 290);
  const rr = Math.max(Math.sqrt(bx * bx + bz * bz), Math.max(bx, bz));
  const keep = Math.max(hill(x, z, 360, 350, 130), hill(x, z, -345, 130, 90));
  const e = 222 - rr + (1 - keep) * (50 * noise2(x / 150, z / 150, 131) + 20 * noise2(x / 52, z / 52, 133));
  const m = sat(1 - e / 205);
  if (m > 0) {
    const northness = smooth(60, -400, z);
    const top = 66 + 24 * noise2(x / 190, z / 190, 137) + 96 * northness + 26 * smooth(300, 480, z);
    const wx2 = x + 34 * noise2(x / 120, z / 120, 9), wz2 = z + 34 * noise2(x / 120, z / 120, 10);
    const rid = ridged2(wx2 / 260, wz2 / 260, 6, 141, 0.5) * 0.72 + 0.28 * ridged2(wx2 / 105 + 0.4 * noise2(x / 45, z / 45, 12), wz2 / 105, 4, 143);
    const mm = m * m * (0.55 + 0.45 * m);
    h += mm * top * (0.42 + 1.1 * rid) + 11 * smooth(0.1, 0.5, m) * ridged2(x / 64, z / 64, 4, 151);
  }
  // long spurs reaching from the mountains into the valley
  const spur = smooth(260, 110, e) * (1 - keep) * smooth(60, 160, s);
  if (spur > 0) h += spur * 26 * smooth(0.35, 0.85, ridged2(x / 210, z / 210, 3, 171)) * (0.5 + 0.7 * smooth(100, -300, z));

  // stream valley and gorge
  const st = streamNear(x, z);
  const t = st.s / st.total;
  const lip = 0.546; // share of the length where the fall is
  if (st.d < 90) {
    if (t < lip) {
      const bed = lerp(150, 51, smooth(0.0, lip, t) * 0.35 + 0.65 * sat(t / lip));
      const cut = bed + Math.max(0, st.d - 4) * (0.35 + 0.02 * st.d);
      h = smin(h, cut, 6);
    } else {
      const g = (t - lip) / (1 - lip);
      const bed = lerp(10.5, -3, sat(g * 1.12));
      const wall = Math.max(0, st.d - 7 - 3 * noise2(x / 14, z / 14, 161));
      const cut = bed + 1.2 * smooth(3, 8, st.d) + wall * (2.1 + 1.6 * smooth(0.95, 0.6, g));
      h = smin(h, cut, 3);
    }
  }
  return h;
}

/** How freely erosion may work: 0 protects built-up ground. */
export function erodibility(x: number, z: number): number {
  let k = 1;
  k *= 1 - 0.9 * smooth(120, 70, Math.sqrt((x + 218) * (x + 218) + (z - 166) * (z - 166)));
  k *= smooth(-2, 9, curtainDist(x, z));
  k *= 1 - 0.85 * smooth(90, 45, Math.sqrt((x - 290) * (x - 290) + (z + 30) * (z + 30)));
  k *= 1 - 0.9 * smooth(80, 45, Math.sqrt((x - 190) * (x - 190) + (z - 265) * (z - 265)));
  k *= 1 - 0.9 * smooth(90, 52, Math.sqrt((x - 360) * (x - 360) + (z - 350) * (z - 350)));
  k *= 1 - 0.7 * smooth(60, 25, Math.sqrt((x - 235) * (x - 235) + (z + 262) * (z + 262)));
  k *= 1 - 0.8 * smooth(90, 60, Math.sqrt((x - 8) * (x - 8) + (z - 70) * (z - 70)));
  return k;
}
