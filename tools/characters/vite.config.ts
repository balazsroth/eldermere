import { defineConfig, type Plugin } from 'vite';
import path from 'node:path';
import fs from 'node:fs';
/** Character viewer: npx vite --config tools/characters/vite.config.ts, then open /tools/characters/viewer.html */
const root = path.resolve(import.meta.dirname, '../..'), TYPES: Record<string, string> = { '.json': 'application/json', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream', '.hdr': 'application/octet-stream' };
/** Vite lists public/ only once at start; this serves files that the build scripts add later */
const assets: Plugin = { name: 'fresh-assets', configureServer(s) { s.middlewares.use((q, r, next) => { const p = path.normalize(decodeURIComponent((q.url ?? '').split('?')[0])); const f = path.join(root, 'public', p); if (!p.startsWith('/assets/') || !f.startsWith(path.join(root, 'public')) || !fs.existsSync(f)) return next(); r.setHeader('content-type', TYPES[path.extname(f)] ?? 'application/octet-stream'); r.setHeader('cache-control', 'no-store'); fs.createReadStream(f).pipe(r); }); } };
export default defineConfig({ root, base: '/', plugins: [assets], cacheDir: path.join(root, 'node_modules/.vite-characters'), optimizeDeps: { entries: ['tools/characters/viewer.html', 'tools/render/world.html'] }, server: { fs: { allow: [root, ...(process.env.CHAR_HDR ? [process.env.CHAR_HDR] : [])] }, host: '127.0.0.1', port: 4871, strictPort: true, hmr: false, watch: { ignored: ['**/public/**', '**/node_modules/**', '**/.git/**'] } } });
