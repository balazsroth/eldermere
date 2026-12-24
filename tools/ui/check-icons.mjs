/** Lists icon ids in the game data that the set does not know.  node tools/ui/check-icons.mjs */
import fs from 'node:fs'; import path from 'node:path';
const root = path.resolve(import.meta.dirname, '../..'), ids = JSON.parse(fs.readFileSync(`${root}/src/ui/icons/data.ts`, 'utf8').match(/ICON_IDS[^=]*= (\{.*?\});/s)[1]);
const used = new Map();
const walk = d => fs.readdirSync(d, { withFileTypes: true }).forEach(e => { const f = path.join(d, e.name); if (e.isDirectory()) { if (!f.endsWith('src/ui')) walk(f); } else if (/\.tsx?$/.test(f)) for (const m of fs.readFileSync(f, 'utf8').matchAll(/\b(?:icon|portrait):\s*'([^']+)'/g)) used.set(m[1], path.relative(root, f)); });
for (const d of ['src/data', 'src/game']) if (fs.existsSync(`${root}/${d}`)) walk(`${root}/${d}`);
const miss = [...used].filter(([i]) => !(i in ids)); console.log(`${used.size} ids used, ${miss.length} unknown`); for (const [i, f] of miss) console.log(' ', i, f);
process.exitCode = miss.length ? 1 : 0;
