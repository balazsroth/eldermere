import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['tools/game/tune.ts'], disableConsoleIntercept: true, silent: false } });
