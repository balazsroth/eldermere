import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
/** A real build for the browser sessions: the names of its files carry the hash that rooms compare. Assets are served from public/. LITE=1: tools/net/lite. */
export default defineConfig({ root: new URL(process.env.LITE ? './lite' : '../..', import.meta.url).pathname, base: './', plugins: [preact()], publicDir: false, cacheDir: new URL('../../node_modules/.vite-net', import.meta.url).pathname, build: { target: 'es2022', chunkSizeWarningLimit: 9000, assetsInlineLimit: 0, emptyOutDir: true, outDir: process.env.OUT!, minify: false } });
