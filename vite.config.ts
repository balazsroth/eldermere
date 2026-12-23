import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

// Relative base: the same build works on GitHub Pages under any repository name.
export default defineConfig({
  base: './',
  plugins: [preact()],
  server: { host: '127.0.0.1', port: 4870, strictPort: true },
  preview: { host: '127.0.0.1', port: 4870, strictPort: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 4000, assetsInlineLimit: 0 },
});
