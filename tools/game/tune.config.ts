import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['tools/game/tune.test.ts'], disableConsoleIntercept: true, silent: false } });
