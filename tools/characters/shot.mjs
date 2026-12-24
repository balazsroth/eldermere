// usage: node shot.mjs out.png WxH "query"  [out2.png WxH "query" ...]   (viewer must be served on port 4871)
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const a = process.argv.slice(2), b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (let i = 0; i < a.length; i += 3) {
  const [w, h] = a[i + 1].split('x').map(Number), p = await b.newPage({ viewport: { width: w, height: h } }), log = [];
  p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) log.push(m.text().slice(0, 700)); });
  await p.goto(`http://127.0.0.1:4871/tools/characters/viewer.html?${a[i + 2]}`); const t = Date.now();
  try { await p.waitForFunction(() => window.ready || window.error, null, { timeout: 240000 }); } catch { log.push('timeout'); }
  const st = await p.evaluate(() => ({ e: window.error, i: window.info })); if (st.e) log.push(st.e.slice(0, 900));
  await p.screenshot({ path: a[i], timeout: 120000 }); console.log(a[i].split('/').pop(), ((Date.now() - t) / 1000).toFixed(1) + 's', JSON.stringify(st.i ?? null), [...new Set(log)].filter((l) => !/GPU stall|swiftshader|GL Driver/i.test(l)).slice(0, 4).join('\n')); await p.close();
}
await b.close();
