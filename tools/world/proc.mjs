// Memory of this script's own browser only: other browsers may run on the same machine.
import { execSync } from 'node:child_process';
export const TAG = `--world-tag=t${process.pid}`;
export const ARGS = [TAG, '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--autoplay-policy=no-user-gesture-required'];
/** [pid, MB] of the largest process of a type. */
export function proc(type) {
  const L = execSync('ps -eo pid,ppid,rss,args', { maxBuffer: 1e8 }).toString().split('\n').map((l) => l.match(/^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/)).filter(Boolean).map((m) => ({ pid: +m[1], up: +m[2], mb: Math.round(+m[3] / 1024), args: m[4] }));
  const mine = new Set(L.filter((l) => l.args.includes(TAG)).map((l) => l.pid)); for (let k = 0; k < 6; k++) for (const l of L) if (mine.has(l.up)) mine.add(l.pid);
  const c = L.filter((l) => mine.has(l.pid) && l.args.includes(`--type=${type}`)).sort((a, b) => b.mb - a.mb)[0]; return c ? [c.pid, c.mb] : [0, 0];
}
export const rss = (type) => proc(type)[1];
