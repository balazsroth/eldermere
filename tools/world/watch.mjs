// Memory over time: node tools/world/watch.mjs <quality[,bc=1]> <seconds> <still|walk>   Prints process memory, GPU objects and JS memory every few seconds.
import { createRequire } from 'node:module'; import { execSync } from 'node:child_process'; import { ARGS, rss } from './proc.mjs';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const [ql, secs = '60', mode = 'walk'] = process.argv.slice(2), [q, ...ex] = ql.split(','); const W = process.env.SIZE ?? '960x540', [w, h] = W.split('x').map(Number);
const b = await chromium.launch({ args: ARGS }); const p = await b.newPage({ viewport: { width: w, height: h } });
let n = 0; p.on('console', (m) => { if (n < 6 && (m.type() === 'error' || m.type() === 'warning') && !/ReadPixels|cloneUniforms/.test(m.text())) { n++; console.log('[console]', m.text().slice(0, 500)); } }); p.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 400)));

await p.goto(`http://127.0.0.1:4873/tools/world/viewer.html?manual=1&q=${q}&w=${w}&h=${h}&${ex.join('&')}`); await p.waitForFunction('window.ready || window.fail', null, { timeout: 300000, polling: 250 }); const cdp = await p.context().newCDPSession(p); const t0 = Date.now(); console.log('loaded', Math.round(await p.evaluate('window.loadMs')), 'ms', 'renderer', rss('renderer'), 'gpu', rss('gpu-process'));
let i = 0, frames = 0; while (Date.now() - t0 < +secs * 1000) {
  const s = await p.evaluate(([i, mode]) => window.stretch(i, mode, 3500), [i++, mode]); frames += s.frames; const u = await cdp.send('Runtime.getHeapUsage');
  console.log(`${String(Math.round((Date.now() - t0) / 1000)).padStart(4)} s  renderer ${rss('renderer')} MB  gpu ${rss('gpu-process')} MB  heap ${Math.round(u.usedSize / 1e6)}+${Math.round(u.backingStorageSize / 1e6)} MB  frames ${frames}  ${JSON.stringify(s.info)}`);
}
await b.close();
