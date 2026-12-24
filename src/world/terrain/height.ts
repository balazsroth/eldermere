/**
 * The one truth about ground height: a 1 m grid (1025 x 1025) composed at start-up from the baked, eroded base,
 * small-scale rock detail, building ground and roads. Physics, rendering, placement and gameplay all read this grid.
 * Everything here is plain IEEE arithmetic, so every machine gets the same bits.
 */
import { unzlibSync } from 'three/examples/jsm/libs/fflate.module.js';
import { TERRAIN_B64, TERRAIN_N } from '../data/terrain-data';
import { clamp, fbm2, hash2, lerp, noise2, rand2, ridged2, sat, smooth } from '../core/noise';
import { samplePath, type PathPoint } from '../core/spline';
import { BRIDGE, CASTLE_Y, CURTAIN, HALF, ROADS, SIZE, STREAM, type Pad, type Road } from '../layout/layout';
import { PADS } from '../layout/pads';

export const GRID = 1025;

export interface TerrainData {
  /** Row-major: heights[j * GRID + i], x = i - 512, z = j - 512. */
  heights: Float32Array;
  /** Metres to the nearest road centre line minus its half width (negative on the road), clamped to 12. */
  roadDist: Float32Array;
  /** 0 = earth, 255 = cobbles. */
  roadPaved: Uint8Array;
  /** Eroded flow lines and sediment, 0..255, 513 grid. */
  flow: Uint8Array; sediment: Uint8Array;
  stream: StreamPoint[];
  roads: { road: Road; pts: (PathPoint & { h: number })[] }[];
}
export interface StreamPoint extends PathPoint { /** water surface */ y: number; w: number }

function decode(): { h: Float32Array; flow: Uint8Array; sed: Uint8Array } {
  const bin = typeof atob === 'function' ? atob(TERRAIN_B64) : Buffer.from(TERRAIN_B64, 'base64').toString('latin1');
  const raw = new Uint8Array(bin.length);
  for (let i = 0; i < raw.length; i++) raw[i] = bin.charCodeAt(i);
  const b = unzlibSync(raw) as Uint8Array;
  const M = TERRAIN_N, n = M * M, q = new Int32Array(n), h = new Float32Array(n), flow = new Uint8Array(n), sed = new Uint8Array(n);
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const k = j * M + i, zz = b[k] | (b[n + k] << 8), d = (zz >> 1) ^ -(zz & 1);
    const p = j === 0 ? (i ? q[k - 1] : 0) : i === 0 ? q[k - M] : q[k - 1] + q[k - M] - q[k - M - 1];
    q[k] = (p + d) & 0xffff; h[k] = q[k] / 100 - 40;
    flow[k] = (b[2 * n + k] + (i ? flow[k - 1] : 0)) & 255;
    sed[k] = ((b[3 * n + k] + (i ? sed[k - 1] >> 2 : 0)) & 63) << 2;
  }
  return { h, flow, sed };
}

const cubic = (a: number, b: number, c: number, d: number, t: number): number =>
  b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));

export function insideCurtain(x: number, z: number, grow = 0): boolean { return curtainDistance(x, z) < grow; }
export function curtainDistance(x: number, z: number): number {
  let d = 1e12, inside = false;
  for (let i = 0, j = CURTAIN.length - 1; i < CURTAIN.length; j = i++) {
    const ax = CURTAIN[i][0], az = CURTAIN[i][1], bx = CURTAIN[j][0], bz = CURTAIN[j][1];
    const vx = bx - ax, vz = bz - az, t = sat(((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz));
    const dx = x - ax - vx * t, dz = z - az - vz * t, q = dx * dx + dz * dz;
    if (q < d) d = q;
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
  }
  d = Math.sqrt(d);
  return inside ? -d : d;
}

function compose(): TerrainData {
  const { h: B, flow, sed } = decode();
  const M = TERRAIN_N, N = GRID, H = new Float32Array(N * N);
  // bicubic upsampling, columns first
  const T = new Float32Array(N * M);
  const c = (i: number) => (i < 0 ? 0 : i > M - 1 ? M - 1 : i);
  for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
    const u = i >> 1, o = j * M;
    T[j * N + i] = i & 1 ? cubic(B[o + c(u - 1)], B[o + u], B[o + c(u + 1)], B[o + c(u + 2)], 0.5) : B[o + u];
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const v = j >> 1;
    H[j * N + i] = j & 1 ? cubic(T[c(v - 1) * N + i], T[v * N + i], T[c(v + 1) * N + i], T[c(v + 2) * N + i], 0.5) : T[v * N + i];
  }
  // steep rock: the soft pleats left by the erosion are flattened, then broken into tilted blocks along joints
  const S = blurred(H, N, 6), R0 = H.slice();
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
    const k = j * N + i, sx = (S[k + 1] - S[k - 1]) / 2, sz = (S[k + N] - S[k - N]) / 2, sl = Math.sqrt(sx * sx + sz * sz); if (sl < 0.5) continue;
    const x = i - HALF, z = j - HALF, st = smooth(0.55, 1.05, sl), hi = lerp(0.42, 1, smooth(25, 70, S[k]));
    const wx = x + 7 * noise2(x / 34, z / 34, 241), wz = z + 7 * noise2(x / 34, z / 34, 243);
    const f = 15 * facet(wx / 52, wz / 52, 251) + 7.5 * facet(wx / 23 + 0.3, wz / 23, 253) + 3.2 * facet(wx / 9.5, wz / 9.5 + 0.6, 257);
    H[k] = lerp(R0[k], S[k], 0.8 * st) + f * st * hi;
  }
  S.set(H);
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
    const k = j * N + i, x = i - HALF, z = j - HALF;
    const sx = (S[k + 1] - S[k - 1]) / 2, sz = (S[k + N] - S[k - N]) / 2, sl = Math.sqrt(sx * sx + sz * sz);
    let h = S[k];
    if (sl > 0.55) {
      const st = smooth(0.6, 1.3, sl);
      const step = 4.6 + 1.6 * noise2(x / 60, z / 60, 211);
      const lv = (h + 2.4 * noise2(x / 19, z / 19, 213)) / step, f = lv - Math.floor(lv);
      h += st * 0.5 * (smooth(0.25, 0.8, f) - f) * step;
      h += st * (1.5 * (ridged2(x / 12, z / 12, 2, 217) - 0.5) + 0.35 * (rand2(i, j, 219) - 0.5));
    }
    if (h > -30) h += (0.16 * noise2(x / 9, z / 9, 223) + 0.05 * noise2(x / 3.1, z / 3.1, 227)) * (S[k] < 0.5 ? 0.4 : 1);
    H[k] = h;
  }
  // castle ground
  for (let j = 250; j < 400; j++) for (let i = 420; i < 610; i++) {
    const x = i - HALF, z = j - HALF, d = curtainDistance(x, z);
    if (d < 4) { const k = j * N + i; H[k] = lerp(CASTLE_Y, H[k], smooth(1.5, 4, d)); }
  }

  const roadDist = new Float32Array(N * N).fill(12), roadPaved = new Uint8Array(N * N);
  const at = (x: number, z: number) => sampleGrid(H, x, z);
  const roads: TerrainData['roads'] = [];
  for (const road of ROADS) {
    const pts = samplePath(road.pts, 2) as (PathPoint & { h: number })[];
    let prof = pts.map((p) => at(p.x, p.z));
    const h0 = road.h0 ?? prof[0], h1 = road.h1 ?? prof[prof.length - 1], n = prof.length;
    for (let it = 0; it < 60; it++) {
      const q = prof.slice(); q[0] = h0; q[n - 1] = h1;
      for (let i = 1; i < n - 1; i++) q[i] = 0.25 * prof[i - 1] + 0.5 * prof[i] + 0.25 * prof[i + 1];
      prof = q;
    }
    // never steeper than 19 %
    const g = 0.38;
    for (let it = 0; it < 8; it++) {
      for (let i = 1; i < n - 1; i++) prof[i] = clamp(prof[i], prof[i - 1] - g, prof[i - 1] + g);
      for (let i = n - 2; i > 0; i--) prof[i] = clamp(prof[i], prof[i + 1] - g, prof[i + 1] + g);
    }
    pts.forEach((p, i) => { p.h = prof[i]; });
    roads.push({ road, pts });
    const R = road.w + road.shoulder, best = new Map<number, [number, number]>();
    for (let s = 0; s < n - 1; s++) {
      const a = pts[s], b = pts[s + 1], vx = b.x - a.x, vz = b.z - a.z, vv = vx * vx + vz * vz;
      const x0 = Math.floor(Math.min(a.x, b.x) - R), x1 = Math.ceil(Math.max(a.x, b.x) + R), z0 = Math.floor(Math.min(a.z, b.z) - R), z1 = Math.ceil(Math.max(a.z, b.z) + R);
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        if (x < -HALF || z < -HALF || x > HALF || z > HALF) continue;
        const t = sat(((x - a.x) * vx + (z - a.z) * vz) / vv), dx = x - a.x - vx * t, dz = z - a.z - vz * t, d = Math.sqrt(dx * dx + dz * dz);
        if (d > R) continue;
        const k = (z + HALF) * N + x + HALF, o = best.get(k);
        if (!o || d < o[0]) best.set(k, [d, lerp(a.h, b.h, t)]);
      }
    }
    for (const [k, [d, hh]] of best) {
      const x = (k % N) - HALF, z = Math.floor(k / N) - HALF;
      const w = road.w * (1 + 0.22 * noise2(x / 7, z / 7, 301));
      const crown = d < w ? 0.05 * (1 - (d / w) * (d / w)) - 0.03 : -0.03;
      H[k] = lerp(hh + crown, H[k], smooth(road.w + 0.5, R, d));
      const e = d - w;
      if (e < roadDist[k]) { roadDist[k] = e; roadPaved[k] = Math.round(255 * road.paved); }
    }
  }
  for (const p of PADS) flatten(H, p);
  // bank under both ends of the bridge stays clear of the deck
  const stream = carveStream(H);
  return { heights: H, roadDist, roadPaved, flow, sediment: sed, stream, roads };
}

/** Tilted plane per Worley cell, about -0.5..0.5. */
function facet(x: number, y: number, seed: number): number {
  const xi = Math.floor(x), yi = Math.floor(y); let f1 = 9, v = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const h = hash2(xi + i, yi + j, seed), dx = x - xi - i - (h & 0xffff) / 65536, dy = y - yi - j - (h >>> 16) / 65536, d = dx * dx + dy * dy;
    if (d < f1) { f1 = d; const q = hash2(xi + i, yi + j, seed + 1); v = ((q & 255) / 255 - 0.5) * 0.9 + dx * (((q >>> 8) & 255) / 255 - 0.5) * 1.5 + dy * (((q >>> 16) & 255) / 255 - 0.5) * 1.5; }
  }
  return v;
}
function blurred(A: Float32Array, n: number, r: number): Float32Array {
  const T = new Float32Array(n * n), O = new Float32Array(n * n), w = 1 / (2 * r + 1);
  for (let j = 0; j < n; j++) { let s = 0; for (let i = -r; i <= r; i++) s += A[j * n + clamp(i, 0, n - 1)]; for (let i = 0; i < n; i++) { T[j * n + i] = s * w; s += A[j * n + Math.min(n - 1, i + r + 1)] - A[j * n + Math.max(0, i - r)]; } }
  for (let i = 0; i < n; i++) { let s = 0; for (let j = -r; j <= r; j++) s += T[clamp(j, 0, n - 1) * n + i]; for (let j = 0; j < n; j++) { O[j * n + i] = s * w; s += T[Math.min(n - 1, j + r + 1) * n + i] - T[Math.max(0, j - r) * n + i]; } }
  return O;
}

function flatten(H: Float32Array, p: Pad): void {
  const N = GRID, ext = (p.r ?? Math.sqrt(p.hx! * p.hx! + p.hz! * p.hz!)) + p.fade;
  const h = p.h === 'auto' ? sampleGrid(H, p.x, p.z) : p.h, yaw = p.yaw ?? 0;
  // rotation through a rational approximation keeps this deterministic
  const [s, c] = sincos(yaw);
  for (let z = Math.max(-HALF, Math.floor(p.z - ext)); z <= Math.min(HALF, Math.ceil(p.z + ext)); z++)
    for (let x = Math.max(-HALF, Math.floor(p.x - ext)); x <= Math.min(HALF, Math.ceil(p.x + ext)); x++) {
      const dx = x - p.x, dz = z - p.z; let d: number;
      if (p.r !== undefined) d = Math.sqrt(dx * dx + dz * dz) - p.r;
      else {
        const lx = Math.abs(dx * c - dz * s) - p.hx!, lz = Math.abs(dx * s + dz * c) - p.hz!;
        const ox = lx > 0 ? lx : 0, oz = lz > 0 ? lz : 0; d = Math.sqrt(ox * ox + oz * oz);
      }
      if (d < p.fade) { const k = (z + HALF) * N + x + HALF; H[k] = lerp(h, H[k], smooth(0, p.fade, d)); }
    }
}

/** Taylor sine and cosine: same bits everywhere, unlike Math.sin. */
export function sincos(a: number): [number, number] {
  const P = 6.283185307179586; a -= Math.floor(a / P + 0.5) * P;
  let s = 0, c = 0, t = 1;
  for (let i = 0; i < 24; i++) { if (i & 1) s += (i & 2 ? -1 : 1) * t; else c += (i & 2 ? -1 : 1) * t; t = (t * a) / (i + 1); }
  return [s, c];
}

function carveStream(H: Float32Array): StreamPoint[] {
  const N = GRID, pts = samplePath(STREAM, 2) as StreamPoint[];
  const fall = pts.reduce((b, p, i) => (Math.abs(p.z + 264) < Math.abs(pts[b].z + 264) ? i : b), 0);
  // bed follows the ground but only ever falls
  let y = 1e9;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], g = sampleGrid(H, p.x, p.z);
    if (i === fall + 1) y = Math.min(y, 11.4);
    y = Math.min(y, g - 0.1); if (i <= fall) y = Math.max(y, 50.6); else if (i > fall + 8) y = Math.max(-0.4, Math.min(y, pts[i - 1].y - 0.012));
    p.y = i > fall && y < 0.05 ? 0.02 : y;
    p.w = i <= fall ? 2.6 + 0.8 * noise2(i / 9, 3, 5) : i < fall + 9 ? 8.5 - Math.abs(i - fall - 4) * 0.7 : 4.4 + 1.2 * noise2(i / 7, 9, 5) + 0.035 * (i - fall);
  }
  const best = new Map<number, [number, number, number]>();
  for (let s = 0; s < pts.length; s++) {
    const p = pts[s], R = p.w + 7;
    if (p.z > -92) break;
    for (let z = Math.floor(p.z - R); z <= p.z + R; z++) for (let x = Math.floor(p.x - R); x <= p.x + R; x++) {
      if (x < -HALF || z < -HALF || x > HALF || z > HALF) continue;
      const dx = x - p.x, dz = z - p.z, d = Math.sqrt(dx * dx + dz * dz) - p.w;
      if (d > 7) continue;
      const k = (z + HALF) * N + x + HALF, o = best.get(k);
      if (!o || d < o[0]) best.set(k, [d, p.y, s]);
    }
  }
  for (const [k, [d, y0, s]] of best) {
    const deep = s > fall && s < fall + 9 ? 2.2 : 0.75;
    const bed = y0 - deep * smooth(1.0, -2.2, d);
    if (s <= fall && s > fall - 2 && d > 0) continue;
    const bank = y0 + 0.28 + Math.max(0, d) * 0.9;
    H[k] = d < 0.6 ? Math.min(H[k], bed) : Math.min(Math.max(H[k], y0 + 0.12), Math.max(bank, lerp(bank, H[k], smooth(0.6, 7, d))));
  }
  return pts;
}

/** Height on the triangulated grid, split along the same diagonal as the render mesh and Rapier's heightfield. */
export function sampleGrid(H: Float32Array, x: number, z: number): number {
  const N = GRID;
  let u = x + HALF, v = z + HALF;
  u = u < 0 ? 0 : u > N - 1.0001 ? N - 1.0001 : u; v = v < 0 ? 0 : v > N - 1.0001 ? N - 1.0001 : v;
  const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * N + i;
  const h00 = H[k], h11 = H[k + N + 1];
  return a > b ? h00 + (H[k + 1] - h00) * a + (h11 - H[k + 1]) * b : h00 + (H[k + N] - h00) * b + (h11 - H[k + N]) * a;
}

let cached: TerrainData | null = null;
export function terrain(): TerrainData { return (cached ??= compose()); }
export const heightAt = (x: number, z: number): number => sampleGrid(terrain().heights, x, z);
/** Slope as rise over run. */
export function slopeAt(x: number, z: number, e = 0.8): number {
  const H = terrain().heights;
  const a = (sampleGrid(H, x + e, z) - sampleGrid(H, x - e, z)) / (2 * e), b = (sampleGrid(H, x, z + e) - sampleGrid(H, x, z - e)) / (2 * e);
  return Math.sqrt(a * a + b * b);
}
export const roadDistAt = (x: number, z: number): number => {
  const i = clamp(Math.round(x + HALF), 0, GRID - 1), j = clamp(Math.round(z + HALF), 0, GRID - 1);
  return terrain().roadDist[j * GRID + i];
};
void SIZE; void BRIDGE; void fbm2;
