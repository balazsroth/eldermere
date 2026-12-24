// Runs a TypeScript tool through Vite's module runner: node tools/world/run.mjs <file.ts> [args]
import { runnerImport } from 'vite';
import { resolve } from 'node:path';
const file = resolve(process.argv[2]);
const { module } = await runnerImport(file, { configFile: false, root: process.cwd(), logLevel: 'warn' });
await module.main?.(process.argv.slice(3));
