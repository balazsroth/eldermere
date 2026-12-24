/**
 * Deterministic noise. Only + - * / and integer maths are used, so results are bit-identical in every
 * browser (Math.sin / exp / pow are not). The terrain depends on this for physics and multiplayer.
 */
export function hash2(x: number, y: number, seed = 0): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}
export const rand2 = (x: number, y: number, seed = 0): number => hash2(x, y, seed) / 4294967296;

const G: readonly number[] = [
  1, 0, -1, 0, 0, 1, 0, -1, 0.7071067811865476, 0.7071067811865476, -0.7071067811865476, 0.7071067811865476,
  0.7071067811865476, -0.7071067811865476, -0.7071067811865476, -0.7071067811865476,
  0.9238795325112867, 0.3826834323650898, -0.9238795325112867, 0.3826834323650898,
  0.9238795325112867, -0.3826834323650898, -0.9238795325112867, -0.3826834323650898,
  0.3826834323650898, 0.9238795325112867, -0.3826834323650898, 0.9238795325112867,
  0.3826834323650898, -0.9238795325112867, -0.3826834323650898, -0.9238795325112867,
];

/** Gradient noise, roughly -1..1. */
export function noise2(x: number, y: number, seed = 0): number {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  let k = (hash2(xi, yi, seed) & 15) * 2;
  const a = G[k] * fx + G[k + 1] * fy;
  k = (hash2(xi + 1, yi, seed) & 15) * 2;
  const b = G[k] * (fx - 1) + G[k + 1] * fy;
  k = (hash2(xi, yi + 1, seed) & 15) * 2;
  const c = G[k] * fx + G[k + 1] * (fy - 1);
  k = (hash2(xi + 1, yi + 1, seed) & 15) * 2;
  const d = G[k] * (fx - 1) + G[k + 1] * (fy - 1);
  const p = a + (b - a) * u, q = c + (d - c) * u;
  return (p + (q - p) * v) * 1.5;
}

export function fbm2(x: number, y: number, oct: number, seed = 0, gain = 0.5, lac = 2.03): number {
  let a = 1, s = 0, n = 0;
  for (let i = 0; i < oct; i++) {
    s += a * noise2(x, y, seed + i * 17);
    n += a; a *= gain; const t = x * lac + 13.7; y = y * lac - 7.3; x = t;
  }
  return s / n;
}

/** Ridged multifractal, 0..1. */
export function ridged2(x: number, y: number, oct: number, seed = 0, gain = 0.5, lac = 2.07): number {
  let a = 1, s = 0, n = 0, w = 1;
  for (let i = 0; i < oct; i++) {
    let r = 1 - Math.abs(noise2(x, y, seed + i * 31));
    r *= r; r *= w; w = r * 1.6; if (w > 1) w = 1;
    s += a * r; n += a; a *= gain; const t = x * lac + 5.1; y = y * lac + 9.2; x = t;
  }
  return s / n;
}

/** Distance to nearest / second nearest jittered cell point, plus the cell id. */
export function worley2(x: number, y: number, seed = 0): { f1: number; f2: number; id: number } {
  const xi = Math.floor(x), yi = Math.floor(y);
  let f1 = 9, f2 = 9, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const h = hash2(xi + i, yi + j, seed);
    const dx = xi + i + (h & 0xffff) / 65536 - x, dy = yi + j + (h >>> 16) / 65536 - y;
    const d = dx * dx + dy * dy;
    if (d < f1) { f2 = f1; f1 = d; id = h; } else if (d < f2) f2 = d;
  }
  return { f1: Math.sqrt(f1), f2: Math.sqrt(f2), id };
}

export const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
export const sat = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (e0: number, e1: number, v: number): number => { const t = sat((v - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };
/** Polynomial smooth minimum / maximum. */
export const smin = (a: number, b: number, k: number): number => { const h = sat(0.5 + (0.5 * (b - a)) / k); return lerp(b, a, h) - k * h * (1 - h); };
export const smax = (a: number, b: number, k: number): number => -smin(-a, -b, k);

/** Small seeded generator for placement (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
