import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
/** The real game on the port of the gameplay tools, with its own cache so that other dev servers are not disturbed. */
export default defineConfig({
  root: new URL('../..', import.meta.url).pathname, base: './', plugins: [preact()], cacheDir: 'node_modules/.vite-game',
  server: { host: '127.0.0.1', port: 4875, strictPort: true, hmr: false, watch: { ignored: ['**/docs/**', '**/tools/**', '**/tests/**', '**/public/**'] } },
});
