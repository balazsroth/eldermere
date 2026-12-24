/** Hillshade of the composed terrain with roads: node tools/world/run.mjs tools/world/preview-terrain.ts [x z radius] */
import sharp from 'sharp';
import { GRID, terrain } from '../../src/world/terrain/height';
export async function main(a: string[]): Promise<void> {
  const t0 = performance.now(), T = terrain(); console.log('compose ms', (performance.now() - t0).toFixed(0));
  const [cx, cz, r] = a.length >= 3 ? a.map(Number) : [0, 0, 512];
  const S = 1000, px = Buffer.alloc(S * S * 3), H = T.heights, N = GRID;
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const u = Math.min(N - 2, Math.max(1, Math.round(cx - r + (2 * r * i) / S + 512))), v = Math.min(N - 2, Math.max(1, Math.round(cz - r + (2 * r * j) / S + 512))), k = v * N + u, h = H[k];
    const sx = H[k + 1] - H[k - 1], sy = H[k + N] - H[k - N], l = Math.max(0, (sx * 0.6 + sy * 0.6 + 2.2) / Math.sqrt(sx * sx + sy * sy + 4) / 1.4);
    let c = h < 0 ? [40, 80 + h * 2, 130 + h * 3] : h < 25 ? [90, 130, 70] : h < 70 ? [130, 130, 90] : [165, 160, 155];
    if (T.roadDist[k] < 0) c = T.roadPaved[k] > 60 ? [210, 200, 190] : [190, 140, 90];
    if (Math.floor(h / 5) !== Math.floor(H[k + 1] / 5) || Math.floor(h / 5) !== Math.floor(H[k + N] / 5)) c = c.map((q) => q * 0.75);
    for (let q = 0; q < 3; q++) px[(j * S + i) * 3 + q] = Math.max(0, Math.min(255, c[q] * (0.3 + l)));
  }
  const o = '/tmp/claude-0/s/076306337769/scratchpad/world/terrain.png';
  await sharp(px, { raw: { width: S, height: S, channels: 3 } }).png().toFile(o);
  for (const q of T.roads) { let m = 0; for (let i = 1; i < q.pts.length; i++) m = Math.max(m, Math.abs(q.pts[i].h - q.pts[i - 1].h) / 2); console.log(q.road.id, 'len', q.pts.at(-1)!.s.toFixed(0), 'max grade', m.toFixed(2), q.pts[0].h.toFixed(1), q.pts.at(-1)!.h.toFixed(1)); }
}
