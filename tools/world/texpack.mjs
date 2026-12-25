// Builds 1k versions of the texture sets that are packed or larger than 1k: node tools/world/texpack.mjs
// <id>_c.webp colour + height in alpha, <id>_n.webp normal, <id>_m.webp occlusion, roughness at half size.
import sharp from 'sharp'; import { readFileSync, mkdirSync, statSync, readdirSync } from 'node:fs';
const T = 'public/assets/textures/', O = 'public/assets/world/tex/'; mkdirSync(O, { recursive: true }); const man = JSON.parse(readFileSync(T + 'manifest.json')); const N = 1024;
const ent = (x) => (Array.isArray(x) ? x : Object.entries(x).map(([id, e]) => ({ ...e, id }))); const raw = (s, n) => s.resize(n, n, { kernel: 'lanczos3' }).raw().toBuffer({ resolveWithObject: true });
const out = (d, n, ch, f, o) => sharp(d, { raw: { width: n, height: n, channels: ch } }).webp({ effort: 6, smartSubsample: true, ...o }).toFile(O + f);
for (const e of [...ent(man.materials), ...ent(man.terrain)]) {
  if (e.id === 'mud' || (!e.ah && e.size <= 1024)) continue;
  const C = Buffer.alloc(N * N * 4), M = Buffer.alloc((N / 2) ** 2 * 3); let nrm;
  if (e.ah) {
    C.set((await raw(sharp(T + e.ah).ensureAlpha(), N)).data); const q = (await raw(sharp(T + e.nra).ensureAlpha(), N)).data, h = (await raw(sharp(T + e.nra).ensureAlpha(), N / 2)).data; nrm = Buffer.alloc(N * N * 3);
    for (let i = 0; i < N * N; i++) { const x = q[i * 4] / 127.5 - 1, y = q[i * 4 + 1] / 127.5 - 1; nrm[i * 3] = q[i * 4]; nrm[i * 3 + 1] = q[i * 4 + 1]; nrm[i * 3 + 2] = 127.5 + 127.5 * Math.sqrt(Math.max(0, 1 - x * x - y * y)); } for (let i = 0; i < (N / 2) ** 2; i++) { M[i * 3] = h[i * 4 + 3]; M[i * 3 + 1] = h[i * 4 + 2]; }
  } else {
    const a = (await raw(sharp(T + e.albedo).removeAlpha(), N)).data, h = e.h ? await raw(sharp(T + e.h), N) : null; for (let i = 0; i < N * N; i++) { C[i * 4] = a[i * 3]; C[i * 4 + 1] = a[i * 3 + 1]; C[i * 4 + 2] = a[i * 3 + 2]; C[i * 4 + 3] = h ? h.data[i * h.info.channels] : 128; }
    nrm = (await raw(sharp(T + e.normal).removeAlpha(), N)).data; const m = (await raw(sharp(T + e.arm).removeAlpha(), N / 2)).data; for (let i = 0; i < (N / 2) ** 2; i++) { M[i * 3] = m[i * 3]; M[i * 3 + 1] = m[i * 3 + 1]; }
  }
  for (let i = 3; i < C.length; i += 4) if (C[i] < 6) C[i] = 6; // the encoder throws away colour below alpha 0
  await out(C, N, 4, e.id + '_c.webp', { quality: 84, alphaQuality: 70 }); await out(nrm, N, 3, e.id + '_n.webp', { quality: 86 }); await out(M, N / 2, 3, e.id + '_m.webp', { quality: 78 });
}
console.log((readdirSync(O).reduce((s, f) => s + statSync(O + f).size, 0) / 1e6).toFixed(1), 'MB');
