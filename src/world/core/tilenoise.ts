/** 256 x 256 tiling noise used by fog, clouds, terrain, water and grass. */
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, RepeatWrapping, UnsignedByteType } from 'three';
import { hash2, sat, smooth } from './noise';

const wrap = (a: number, p: number) => ((a % p) + p) % p;
function pnoise(x: number, y: number, p: number, seed: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const g = (i: number, j: number, dx: number, dy: number) => { const a = (hash2(wrap(i, p), wrap(j, p), seed) & 255) * 0.02454369; return Math.cos(a) * dx + Math.sin(a) * dy; };
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const a = g(xi, yi, fx, fy), b = g(xi + 1, yi, fx - 1, fy), c = g(xi, yi + 1, fx, fy - 1), d = g(xi + 1, yi + 1, fx - 1, fy - 1);
  return (a + (b - a) * u + (c + (d - c) * u - a - (b - a) * u) * v) * 1.5;
}
function pworley(x: number, y: number, p: number, seed: number): number {
  const xi = Math.floor(x), yi = Math.floor(y); let m = 9;
  for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
    const h = hash2(wrap(xi + i, p), wrap(yi + j, p), seed), dx = xi + i + (h & 0xffff) / 65536 - x, dy = yi + j + (h >>> 16) / 65536 - y;
    m = Math.min(m, dx * dx + dy * dy);
  }
  return Math.sqrt(m);
}
export function tileNoise(): DataTexture {
  const n = 256, d = new Uint8Array(n * n * 4);
  const f = (x: number, y: number, p: number, o: number, s: number) => { let a = 1, r = 0, w = 0; for (let i = 0; i < o; i++) { r += a * pnoise(x * p, y * p, p, s + i); w += a; a *= 0.5; p *= 2; } return r / w; };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = i / n, y = j / n, k = (j * n + i) * 4;
    d[k] = 255 * sat(0.5 + 0.75 * f(x, y, 4, 5, 1));
    d[k + 1] = 255 * sat(0.5 + 0.8 * f(x, y, 12, 4, 21));
    const w = 1 - (0.6 * pworley(x * 5, y * 5, 5, 41) + 0.28 * pworley(x * 11, y * 11, 11, 43) + 0.12 * pworley(x * 23, y * 23, 23, 45));
    d[k + 2] = 255 * sat(0.5 + (smooth(0.2, 0.95, w) - 0.5) * 0.9 + 0.55 * f(x, y, 3, 5, 47));
    d[k + 3] = hash2(i, j, 99) & 255;
  }
  const t = new DataTexture(d, n, n, RGBAFormat, UnsignedByteType);
  t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
