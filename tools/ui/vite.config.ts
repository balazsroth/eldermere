/** Dev server for the gallery only. Its own dependency cache, so it can run next to the game's server: npx vite --config tools/ui/vite.config.ts */
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { mergeConfig } from 'vite';
import base from '../../vite.config.ts';

export default mergeConfig(base, {
  root: resolve(import.meta.dirname, '../..'), cacheDir: process.env.UI_CACHE ?? join(tmpdir(), 'eldermere-ui-vite'),
  server: { port: 4876, hmr: false },
});
