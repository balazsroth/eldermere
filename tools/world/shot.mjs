// Screenshots: node tools/world/shot.mjs <out dir> <w>x<h> <quality[,extra=query]> "name|query" ["name|query" ...]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
import { mkdirSync } from 'node:fs';
const [out, size, q, ...shots] = process.argv.slice(2); const [w, h] = size.split('x').map(Number); mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const p = await b.newPage({ viewport: { width: w, height: h } });
let logs = 0; p.on('console', (m) => { if (logs < 14 && (m.type() === 'error' || m.type() === 'warning')) { logs++; console.log('[console]', m.text().slice(0, 1800)); } });
p.on('pageerror', (e) => console.log('[pageerror]', String(e.stack ?? e).slice(0, 900)));
const [ql, ...extra] = q.split(',');
const t = Date.now(); await p.goto(`http://127.0.0.1:4873/tools/world/viewer.html?manual=1&q=${ql}&w=${w}&h=${h}&${extra.join('&')}`);
await p.waitForFunction('window.ready || window.fail', null, { timeout: 560000, polling: 250 }); const f = await p.evaluate('window.fail'); if (f) { console.log('FAIL', f); }
console.log('loaded in', Date.now() - t, 'ms (page', Math.round(await p.evaluate('window.loadMs')), ')');
for (const s of shots) {
  const [name, query] = s.split('|');
  try { const r = await p.evaluate((q) => window.shoot(q), query); await p.screenshot({ path: `${out}/${name}.png`, timeout: 120000 }); console.log(name, JSON.stringify(r)); } catch (e) { console.log(name, 'ERR', String(e).slice(0, 500)); }
}
await b.close();
