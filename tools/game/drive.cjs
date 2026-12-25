// Starts the real page in a headless browser and runs one of the scenarios below. Usage: node tools/game/drive.cjs <scenario> [outdir]
const { chromium } = require('playwright'); const path = require('path');
const base = process.env.URL || 'http://127.0.0.1:4875/', out = process.argv[3] || '/tmp/claude-0/s/076306337769/scratchpad/gameplay/shots';
const scen = require(path.resolve(__dirname, 'scenarios.cjs'));
(async () => {
  // Own dev server for every run: file watching is unreliable here and would serve old modules.
  let server = null; if (!process.env.URL) { const { createServer } = await import(require.resolve('vite', { paths: [path.resolve(__dirname, '../..')] }).replace(/index\.cjs$/, 'dist/node/index.js')); server = await createServer({ configFile: path.resolve(__dirname, 'vite.config.ts'), logLevel: 'error' }); await server.listen(); }
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
  const ctx = await b.newContext({ viewport: { width: Number(process.env.W || 640), height: Number(process.env.H || 360) } }), page = await ctx.newPage(), t0 = Date.now(), log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1), ...a);
  // What really came over the line (as sent by the server).
  const net = { bytes: 0, by: {} }, cdp = await ctx.newCDPSession(page), urls = new Map(); await cdp.send('Network.enable'); cdp.on('Network.responseReceived', (e) => { urls.set(e.requestId, e.response.url); if (e.response.status >= 400) log('HTTP', e.response.status, e.response.url); }); cdp.on('Network.loadingFinished', (e) => { const u = (urls.get(e.requestId) || '').replace(/^.*\/assets\//, '').split(/[/?]/)[0]; net.bytes += e.encodedDataLength; net.by[u] = (net.by[u] || 0) + e.encodedDataLength; });
  const megabytes = () => `${(net.bytes / 1e6).toFixed(1)} MB: ` + Object.entries(net.by).sort((a, b) => b[1] - a[1]).slice(0, 9).map(([k, v]) => `${k} ${(v / 1e6).toFixed(1)}`).join(', ');
  const errors = []; page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') { const s = m.text().slice(0, 300); if (!errors.includes(s)) { errors.push(s); log(m.type(), s); } } }); page.on('pageerror', (e) => log('PAGEERROR', e.message, (e.stack || '').split('\n').slice(1, 3).join(' | ')));
  const shot = async (n) => { await page.screenshot({ path: `${out}/${n}.png`, timeout: 60000 }); log('shot', n); };
  const state = (f, a) => page.evaluate(`(${f})(window.__eldermere, ${JSON.stringify(a ?? null)})`);
  try {
    await page.addInitScript((q) => { if (!localStorage.getItem('eldermere.settings')) localStorage.setItem('eldermere.settings', JSON.stringify({ quality: q[0], showFps: true, renderScale: Number(q[1]) })); }, [process.env.Q || 'low', process.env.SCALE || 1]);
    // The physics engine keeps its memory to itself; remember it so that it can be measured.
    await page.addInitScript(() => { const o = WebAssembly.instantiate; WebAssembly.instantiate = async (...x) => { const r = await o(...x), i = r.instance || r; if (i.exports?.memory) window.__wasm = i.exports.memory; return r; }; });
    // After a change of the packages Vite rebuilds them and the first page gets a 504: load it again.
    let again = null; page.on('response', (r) => { if (r.status() === 504 && !again) again = setTimeout(() => { log('reload'); void page.reload({ waitUntil: 'commit' }); }, 4000); });
    await page.goto(base + (process.env.QUERY ?? '?debug'), { waitUntil: 'commit' });
    await page.waitForFunction(() => document.documentElement.dataset.ready === 'true' || document.querySelector('.fatal'), null, { timeout: 280000 });
    log('ready', megabytes()); await scen[process.argv[2]]({ page, shot, state, log, megabytes, base, sleep: (ms) => page.waitForTimeout(ms) });
  } catch (e) { log('FAILED', e.message.slice(0, 400)); await shot('failed').catch(() => {}); }
  await b.close(); await server?.close(); process.exit(0);
})();
