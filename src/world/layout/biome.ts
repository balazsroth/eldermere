/** Where things grow and what the ground is made of. Shared by terrain colours, trees, grass and surface sounds. */
import { fbm2, noise2, sat, smooth } from '../core/noise';
import { GRID, curtainDistance, roadDistAt, terrain } from '../terrain/height';
import { HALF } from './layout';

/** Keep-out raster (1 m): 0 free .. 255 no plants. Filled from the places before anything is planted. */
export const keepOut = new Uint8Array(GRID * GRID);
/** Painted ground: 0 none, 1..127 earth, 128..255 cobbles (strength in the low bits). */
export const paintDirt = new Uint8Array(GRID * GRID);
/** Points kept free of trunks and boulders, 255 at the point, 0 about 4.5 m away. */
export const clearing = new Uint8Array(GRID * GRID);
export const paintCobble = new Uint8Array(GRID * GRID);
export const paintSand = new Uint8Array(GRID * GRID);

export function stamp(A: Uint8Array, x: number, z: number, hx: number, hz: number, yaw: number, soft: number, value = 255, round = false): void {
  const c = Math.cos(yaw), s = Math.sin(yaw), R = Math.sqrt(hx * hx + hz * hz) + soft;
  for (let j = Math.max(0, Math.floor(z - R + HALF)); j <= Math.min(GRID - 1, Math.ceil(z + R + HALF)); j++)
    for (let i = Math.max(0, Math.floor(x - R + HALF)); i <= Math.min(GRID - 1, Math.ceil(x + R + HALF)); i++) {
      const dx = i - HALF - x, dz = j - HALF - z, lx = dx * c - dz * s, lz = dx * s + dz * c;
      let d: number;
      if (round) d = (Math.sqrt((lx / hx) * (lx / hx) + (lz / hz) * (lz / hz)) - 1) * Math.min(hx, hz);
      else { const ox = Math.max(0, Math.abs(lx) - hx), oz = Math.max(0, Math.abs(lz) - hz); d = Math.sqrt(ox * ox + oz * oz); }
      if (d >= soft) continue;
      const v = d <= 0 ? value : value * (1 - d / soft), k = j * GRID + i;
      if (v > A[k]) A[k] = v;
    }
}
export const rasterAt = (A: Uint8Array, x: number, z: number): number => {
  const i = Math.round(x + HALF), j = Math.round(z + HALF);
  return i < 0 || j < 0 || i >= GRID || j >= GRID ? 255 : A[j * GRID + i];
};

const disc = (x: number, z: number, cx: number, cz: number, r: number, f: number) => { const d = Math.sqrt((x - cx) * (x - cx) + (z - cz) * (z - cz)); return 1 - smooth(r - f, r + f, d); };

export interface Biome { /** old broadleaf forest */ old: number; /** conifers */ pine: number; /** open woodland and groves */ grove: number }
/** Forest density without keep-outs, 0..1 each. */
export function biomeAt(x: number, z: number, h: number, sl: number): Biome {
  const n = fbm2(x / 70, z / 70, 3, 501), n2 = noise2(x / 26, z / 26, 503);
  const ww = Math.max(disc(x + 14 * n2, z + 14 * n, -312, -92, 118, 22), 0.85 * disc(x, z, -392, -60, 80, 30));
  const old = ww * smooth(1.1, 0.7, sl);
  let pine = smooth(26, 48, h + 14 * n) * smooth(168, 105, h + 20 * n2) * smooth(1.45, 0.95, sl);
  pine = Math.max(pine * smooth(-0.35, 0.05, n + 0.25), 0.9 * disc(x, z, 205, 300, 78, 18) * smooth(-0.5, -0.1, n), 0.8 * disc(x, z, -110, -330, 70, 40), 0.85 * disc(x + 10 * n, z, 120, -300, 60, 26));
  pine = Math.max(pine, 0.75 * smooth(330, 400, Math.max(Math.abs(x), Math.abs(z))) * smooth(-0.3, 0.1, n) * smooth(1.4, 0.9, sl) * smooth(170, 120, h));
  pine *= 1 - old;
  const grove = smooth(0.12, 0.42, fbm2(x / 55, z / 55, 2, 509)) * smooth(1.5, 5, h) * smooth(60, 36, h) * smooth(0.8, 0.45, sl) * (1 - old) * (1 - pine);
  // clearings
  let open = 1;
  open *= 1 - disc(x, z, -222, 168, 92, 14) * 0.96;
  open *= 1 - disc(x, z, -345, 130, 52, 14);
  open *= 1 - disc(x, z, 290, -30, 70, 14) * 0.93;
  open *= 1 - disc(x, z, 190, 265, 44, 6);
  open *= 1 - disc(x, z, 360, 350, 56, 8);
  open *= 1 - disc(x, z, 235, -262, 26, 8);
  open *= 1 - disc(x, z, -310, -90, 15, 4);
  open *= 1 - disc(x, z, -150, -158, 22, 8);
  open *= smooth(3, 10, curtainDistance(x, z));
  return { old: old * open, pine: pine * open, grove: grove * open };
}

export function plantable(x: number, z: number, margin: number): boolean {
  return rasterAt(keepOut, x, z) < 40 && roadDistAt(x, z) > margin;
}

/** Ground weights at grid resolution, plus normals. See the terrain shader for the channel order. */
export function buildSplat(): { w0: Uint8Array; w1: Uint8Array; nrm: Uint8Array; grass: Uint8Array } {
  const T = terrain(), H = T.heights, N = GRID, M = 513, w0 = new Uint8Array(N * N * 4), w1 = new Uint8Array(N * N * 4), nrm = new Uint8Array(N * N * 4), grass = new Uint8Array(N * N);
  // blurred height for ambient occlusion
  const blur = boxBlur(H, N, 5);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, k4 = k * 4, x = i - HALF, z = j - HALF, h = H[k];
    const il = i ? k - 1 : k, ir = i < N - 1 ? k + 1 : k, ju = j ? k - N : k, jd = j < N - 1 ? k + N : k;
    const sx = (H[ir] - H[il]) / 2, sz = (H[jd] - H[ju]) / 2, sl = Math.sqrt(sx * sx + sz * sz), l = 1 / Math.sqrt(sx * sx + sz * sz + 1);
    nrm[k4] = 127.5 * (1 - sx * l); nrm[k4 + 1] = 127.5 * (1 - sz * l);
    const ao = sat(1 - Math.max(0, blur[k] - h) * 0.17); nrm[k4 + 2] = 255 * ao;
    nrm[k4 + 3] = 255 * sat(0.5 + (h - blur[k]) * 0.12);
    const fk = Math.min(M - 1, j >> 1) * M + Math.min(M - 1, i >> 1), flow = T.flow[fk] / 255;
    const n1 = noise2(x / 21, z / 21, 601), n2 = noise2(x / 6.5, z / 6.5, 603), n3 = fbm2(x / 75, z / 75, 2, 607), n4 = noise2(x / 2.4, z / 2.4, 609);
    const b = biomeAt(x, z, h, sl);
    const rd = T.roadDist[k], onRoad = smooth(1.3, -0.7, rd + 0.95 * n2 + 1.0 * n4), paved = T.roadPaved[k] / 255;
    let forest = sat(b.old * 1.35 + b.pine * 1.05 + b.grove * 0.45 * (0.5 + n1));
    let dirt = onRoad, cobble = 0;
    if (paved > 0.02) { cobble = onRoad * smooth(0.55 - paved, 0.95 - paved, 0.5 + 0.5 * n1 + 0.2 * n2) ; dirt *= 1 - cobble; }
    cobble = Math.max(cobble, paintCobble[k] / 255 * smooth(-0.45, 0.10, 0.8 * n2 + 0.4 * n1 + 0.5 * n4 + 1.75 * paintCobble[k] / 255 - 0.85)); dirt = Math.max(dirt, sat(paintDirt[k] / 255 * (0.85 + 0.35 * n2 + 0.35 * n4))) * (1 - cobble);
    dirt = Math.max(dirt, 0.55 * smooth(0.55, 0.85, flow) * smooth(0.25, 0.6, sl) * (1 - forest));
    let shore = smooth(1.5 + 0.8 * n1, 0.35, h) * (1 - cobble); { const s = paintSand[k] / 255; if (s > shore) { shore = s; dirt *= 1 - s; } }
    let scree = smooth(0.62, 0.95, sl + 0.12 * n2) * 0.85 + 0.35 * smooth(0.25, 0.6, n3) * smooth(60, 110, h);
    const snow = smooth(96, 138, h + 22 * n3 + 10 * n1 - 14 * smooth(-300, 100, z)) * smooth(2.0, 1.0, sl + 0.3 * n2);
    let moss = 0.8 * sat(b.old * smooth(0.1, 0.5, n1)) + 0.5 * smooth(0.7, 0.95, flow) * smooth(0.5, 0.2, sl) * smooth(20, 4, h);
    let meadow = smooth(-0.05, 0.35, n3 + 0.35 * n1) * (1 - 0.8 * forest);
    // stronger layers push weaker ones away
    const strong = (v: number) => sat(1 - v);
    scree *= strong(onRoad + cobble); moss *= strong(dirt + cobble + scree);
    forest *= strong(cobble + dirt * 0.95 + shore + snow) * strong(moss * 0.8) * strong(scree * 0.7);
    meadow *= strong(cobble + dirt + shore + snow + forest + moss) * strong(scree); shore *= strong(scree * 0.6);
    const f = (v: number) => Math.round(255 * sat(v));
    w0[k4] = f(meadow); w0[k4 + 1] = f(forest); w0[k4 + 2] = f(dirt); w0[k4 + 3] = f(cobble);
    w1[k4] = f(scree); w1[k4 + 1] = f(shore); w1[k4 + 2] = f(moss); w1[k4 + 3] = f(snow);
    // grass cover, 0..255
    let g = strong(dirt * 1.3) * strong(cobble * 1.6) * strong(shore * 1.15) * strong(scree * 1.3) * strong(snow * 1.5) * smooth(1.0, 0.62, sl) * (1 - 0.72 * forest);
    g *= 1 - keepOut[k] / 255; g *= 0.12 + 0.88 * smooth(-0.3, 3.0, rd + 1.1 * n4 + 0.6 * n2); if (h < 0.35) g = 0; // short, thin turf along the verge
    grass[k] = f(g * (0.72 + 0.4 * n1));
  }
  return { w0, w1, nrm, grass };
}

function boxBlur(A: Float32Array, n: number, r: number): Float32Array {
  const T = new Float32Array(n * n), O = new Float32Array(n * n), w = 1 / (2 * r + 1);
  for (let j = 0; j < n; j++) { let s = 0; for (let i = -r; i <= r; i++) s += A[j * n + Math.min(n - 1, Math.max(0, i))]; for (let i = 0; i < n; i++) { T[j * n + i] = s * w; s += A[j * n + Math.min(n - 1, i + r + 1)] - A[j * n + Math.max(0, i - r)]; } }
  for (let i = 0; i < n; i++) { let s = 0; for (let j = -r; j <= r; j++) s += T[Math.min(n - 1, Math.max(0, j)) * n + i]; for (let j = 0; j < n; j++) { O[j * n + i] = s * w; s += T[Math.min(n - 1, j + r + 1) * n + i] - T[Math.max(0, j - r) * n + i]; } }
  return O;
}
