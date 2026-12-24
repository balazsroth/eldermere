import { defineConfig } from 'vite';
import { resolve } from 'node:path';
const root = resolve(import.meta.dirname, '../..');
export default defineConfig({ plugins: [{ name: 'fresh', configureServer(sv) { sv.middlewares.use((q, _r, n) => { if (q.url?.includes('viewer.html')) { sv.moduleGraph.invalidateAll(); for (const e of Object.values(sv.environments)) e.moduleGraph.invalidateAll(); } n(); }); } }], root, base: '/', publicDir: resolve(root, 'public'), cacheDir: '/tmp/claude-0/s/076306337769/scratchpad/world/.vite', server: { host: '127.0.0.1', port: 4873, strictPort: true, hmr: false, watch: null }, optimizeDeps: { include: ['three', 'three/examples/jsm/libs/fflate.module.js'], noDiscovery: false } });
