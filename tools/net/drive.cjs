// Real pages in a headless browser, playing together. First build: OUT=<dir> npx vite build --configLoader runner -c tools/net/vite.config.ts
// Usage: NODE_PATH=/opt/node-tools/node_modules DIST=<dir> node tools/net/drive.cjs <scenario>   (NET=local|peer, N=pages, SHOTS=<dir>)
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const DIST = process.env.DIST, PUBLIC = path.resolve(__dirname, '../../public'), SHOTS = process.env.SHOTS, PORT = 4878, NET = process.env.NET || 'local', SIM = process.env.NETSIM ? `&netsim=${process.env.NETSIM}` : '';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg' };
const server = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]), rel = u === '/' ? '/index.html' : path.posix.normalize(u); for (const root of [DIST, PUBLIC]) { const f = path.join(root, rel); if (f.startsWith(root) && fs.existsSync(f) && fs.statSync(f).isFile()) { r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'max-age=600' }); fs.createReadStream(f).pipe(r); return; } } r.writeHead(404); r.end(); });
const t0 = Date.now(), log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1), ...a), sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
class Tab {
  constructor(page, name) { this.page = page; this.name = name; const seen = new Set(); page.on('console', (m) => { const s = m.text().slice(0, 260); if (s.startsWith('[net]') || ((m.type() === 'error') && !seen.has(s))) { seen.add(s); log(`  (${name})`, s); } }); page.on('pageerror', (e) => log(`  (${name}) PAGEERROR`, e.message, (e.stack || '').split('\n')[1])); }
  async load() { await this.page.addInitScript(() => localStorage.setItem('eldermere.settings', JSON.stringify({ quality: 'low', renderScale: 0.5, showFps: true }))); await this.page.goto(`http://127.0.0.1:${PORT}/?debug&net=${NET}${SIM}`); await this.ready(); }
  async ready() { await this.page.waitForFunction(() => document.documentElement.dataset.ready === 'true' || document.querySelector('.fatal'), null, { timeout: 300000, polling: 500 }); await this.do((g) => { g.draw(false); }); log(this.name, 'ready'); }
  do(f, a) { return this.page.evaluate(`(${f})(window.__eldermere, ${JSON.stringify(a ?? null)}, window.__eldermereNet)`); }
  async until(f, a, ms = 60000, what = '') { const t = Date.now(); for (;;) { const v = await this.do(f, a); if (v) return v; if (Date.now() - t > ms) throw new Error(`${this.name}: waited in vain for ${what || f}`); await sleep(120); } }
  hero(cls, race = 'human') { return this.do((g, a) => g.game.createCharacter(...a).then(() => true), [this.name, cls, { race, body: 'm', skin: 1, face: 0, hair: 1, hairColor: 1, beard: 0, eyes: 0, dye: 0 }]); }
  /** Presses the visible button that starts with this text. */ async press(text) { const ok = await this.page.evaluate((t) => { const b = [...document.querySelectorAll('button')].filter((x) => x.getClientRects().length && !x.disabled && x.textContent.trim().startsWith(t)).pop(); b?.click(); return !!b; }, text); if (!ok) throw new Error(`${this.name}: no button ${text}`); }
  async shot(n, ms = 2500) { if (!SHOTS) return; await this.do((g) => g.draw(true)); await sleep(ms); await this.page.screenshot({ path: `${SHOTS}/${n}.png`, timeout: 90000 }); await this.do((g) => g.draw(false)); log('shot', n); }
  screen() { return this.do((g) => g.game.screen); }
}
(async () => {
  await new Promise((ok) => server.listen(PORT, '127.0.0.1', ok)); const scen = require('./scenarios.cjs'), S = scen[process.argv[2]]; let code = 0;
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], ...(process.env.HTTPS_PROXY && NET === 'peer' ? { proxy: { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } } : {}) });
  const ctx = await b.newContext({ viewport: { width: Number(process.env.W || 480), height: Number(process.env.H || 270) } }), names = ['Anna', 'Béla', 'Cili', 'Dani'], tabs = [];
  try { for (let i = 0; i < Number(process.env.N || S.pages || 2); i++) { const t = new Tab(await ctx.newPage(), names[i]); tabs.push(t); await t.load(); } await S(tabs, { log, sleep, ctx, Tab }); log('PASSED'); }
  catch (e) { code = 1; log('FAILED', e.message.slice(0, 500)); for (const t of tabs) { log(t.name, await t.do((g, _a, n) => JSON.stringify({ screen: g.game.screen, panel: g.game.panel, active: n.active, frames: g.session()?.frames, me: g.me() && [g.me().x, g.me().z, g.me().hp, g.me().life] })).catch((x) => x.message)); if (SHOTS) await t.page.screenshot({ path: `${SHOTS}/failed_${t.name}.png` }).catch(() => {}); } }
  await b.close(); server.close(); process.exit(code);
})();
