// node encode_textures.mjs <png-dir> <out-root> [prefix...]: writes terrain/*.webp and materials/*.webp
import sharp from 'sharp'; import fs from 'node:fs'; import path from 'node:path';
const [,, src, out, ...only] = process.argv;
for (const d of ['terrain', 'materials']) fs.mkdirSync(path.join(out, d), { recursive: true });
let total = 0;
for (const f of fs.readdirSync(src).filter(f => f.endsWith('.png')).sort()) {
  const b = f.slice(0, -4); if (only.length && !only.some(o => b.startsWith(o))) continue;
  const terrain = /_(ah|nra)$/.test(b), nrm = /_(nra|normal)$/.test(b), arm = /_(arm|h)$/.test(b);
  const o = path.join(out, terrain ? 'terrain' : 'materials', b + '.webp');
  const { width } = await sharp(path.join(src, f)).metadata();
  await sharp(path.join(src, f)).webp({ quality: terrain ? (nrm ? 74 : 76) : nrm ? 78 : arm ? 68 : 78, alphaQuality: 25, smartSubsample: true, effort: 5, exact: true }).toFile(o);
  const s = fs.statSync(o).size; total += s; console.log(b, width, (s / 1e6).toFixed(2));
}
console.log('total MB', (total / 1e6).toFixed(1));
