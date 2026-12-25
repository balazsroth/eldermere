// Memory of the whole game: node tools/world/game.mjs <low|medium|high> <seconds> [WxH]
import { createRequire } from 'node:module'; import { execSync } from 'node:child_process'; import { ARGS, rss } from './proc.mjs'; import { census } from './census.mjs';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright'); const [q = 'medium', secs = '60', size = '1280x720'] = process.argv.slice(2), [w, h] = size.split('x').map(Number);
const b = await chromium.launch({ args: ARGS }); const p = await b.newPage({ viewport: { width: w, height: h } }); await census(p);
let n = 0; await p.addInitScript((q) => localStorage.setItem('eldermere.settings', JSON.stringify({ quality: q })), q); p.on('console', (m) => { if (n < 12 && (m.type() === 'error' || m.type() === 'warning') && !/ReadPixels|cloneUniforms/.test(m.text())) { n++; console.log('[console]', m.text().slice(0, 300)); } }); p.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 400)));
const T = Date.now(), at = () => String(Math.round((Date.now() - T) / 1000)).padStart(4) + ' s';
const free = () => Math.round(+execSync("awk '/MemAvailable/{print $2}' /proc/meminfo") / 1024); let stop = false; const line = (x) => console.log(at(), `renderer ${rss('renderer')} gpu ${rss('gpu-process')} MB, free ${free()} |`, x);
const guard = setInterval(() => { line(''); if (free() < 1800) { console.log('STOP: memory'); stop = true; void b.close(); } }, 8000);
try {
  await p.goto(`http://127.0.0.1:4873/?debug&quality=${q}`); await p.waitForFunction('window.__eldermere?.ready', null, { timeout: 420000, polling: 500 }); line('menu ready'); await p.evaluate((q) => { window.__eldermere.game.setQuality?.(q); }, q).catch(() => {});
  p.evaluate(() => window.__eldermere.play('wizard', 'human', 'Proba', 'm', false).then(() => { window.__in = true; })).catch((e) => console.log(String(e).slice(0, 300))); await p.waitForFunction('window.__in || window.__eldermere.state()', null, { timeout: 420000, polling: 500 }); line('in the world, quality ' + await p.evaluate(() => document.documentElement.dataset.quality ?? ''));
  const cdp = await p.context().newCDPSession(p), t1 = Date.now(); while (!stop && Date.now() - t1 < +secs * 1000) { await new Promise((r) => setTimeout(r, 9000)); const c = await p.evaluate('window.census()'), u = await cdp.send('Runtime.getHeapUsage'); line(`heap ${Math.round(u.usedSize / 1e6)}+${Math.round(u.backingStorageSize / 1e6)} GL textures ${c.textures} (${c.n}) rb ${c.renderbuffers} buffers ${c.buffers} (${c.nb}) peak ${c.peak}`); }
  const c = await p.evaluate('window.census()'); console.log(c.top.join('\n')); console.log(c.buf.join('\n')); await p.screenshot({ path: process.env.SHOT ?? '/tmp/game.png', timeout: 60000 }).catch(() => console.log('no picture'));
} catch (e) { console.log('ERR', String(e).slice(0, 400)); }
clearInterval(guard); await b.close().catch(() => {});
