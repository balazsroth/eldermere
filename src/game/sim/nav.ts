/** Path finding for monsters on a one metre grid that is filled in lazily from the world queries. */
import { surface, type SimEnv } from './env';

interface Cell { y: number; ok: boolean }
const key = (ix: number, iz: number, layer: number): number => ((ix + 2048) * 4096 + (iz + 2048)) * 64 + layer;
const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]] as const;

export class Nav {
  private cells = new Map<number, Cell>();
  constructor(private env: SimEnv) {}
  /** Forget what is known, e.g. after a gate opened. */
  reset(): void { this.cells.clear(); }

  /** Walkable floor of a cell seen from height y, or null. */
  private cell(ix: number, iz: number, y: number, swims: boolean): Cell | null {
    const layer = (Math.round(y / 3) + 128) & 63;
    const k = key(ix, iz, layer);
    let c = this.cells.get(k);
    if (!c) {
      const f = this.env.floor(ix, iz, y + 0.4);
      c = f === null ? { y: 0, ok: false } : { y: f, ok: this.env.clear(ix, f + 0.7, iz, ix + 0.01, f + 0.7, iz, 0.34) };
      this.cells.set(k, c);
      if (this.cells.size > 60000) this.cells.clear();
    }
    if (!c.ok || Math.abs(c.y - y) > 1.15) return null;
    if (!swims && c.y < surface(this.env, c.y) - 0.9) return null;
    return c;
  }

  /** Can one walk from a to b in a straight line, over ground that never rises too steeply? */
  straight(ax: number, ay: number, az: number, bx: number, by: number, bz: number, swims: boolean, radius: number): boolean {
    const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 1.2);
    if (!this.env.clear(ax, ay + 0.75, az, bx, by + 0.75, bz, Math.min(radius, 0.6))) return false;
    let y = ay;
    for (let i = 1; i <= n; i++) {
      const t = i / n, f = this.env.floor(ax + (bx - ax) * t, az + (bz - az) * t, y + 0.6);
      if (f === null || Math.abs(f - y) > 1.25 || (!swims && f < surface(this.env, f) - 0.9)) return false;
      y = f;
    }
    return Math.abs(y - by) < 2;
  }

  /** Waypoints [x, z, x, z, ...] or null. */
  path(ax: number, ay: number, az: number, bx: number, bz: number, swims: boolean, limit = 1100): number[] | null {
    const sx = Math.round(ax), sz = Math.round(az), gx = Math.round(bx), gz = Math.round(bz);
    interface N { x: number; z: number; y: number; g: number; f: number; from: N | null; done: boolean }
    const h = (x: number, z: number) => { const dx = Math.abs(x - gx), dz = Math.abs(z - gz); return dx + dz - 0.586 * Math.min(dx, dz); };
    const open: N[] = [], seen = new Map<number, N>();
    const push = (n: N) => { let i = open.push(n) - 1; while (i > 0) { const p = (i - 1) >> 1; if (open[p]!.f <= n.f) break; open[i] = open[p]!; i = p; } open[i] = n; };
    const pop = (): N => {
      const top = open[0]!, last = open.pop()!;
      if (open.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= open.length) break; if (c + 1 < open.length && open[c + 1]!.f < open[c]!.f) c++; if (open[c]!.f >= last.f) break; open[i] = open[c]!; i = c; } open[i] = last; }
      return top;
    };
    const start: N = { x: sx, z: sz, y: ay, g: 0, f: h(sx, sz), from: null, done: false };
    push(start); seen.set(key(sx, sz, 0), start);
    let best = start, bestH = h(sx, sz), count = 0;
    while (open.length && count++ < limit) {
      const n = pop();
      if (n.done) continue;
      n.done = true;
      const nh = h(n.x, n.z);
      if (nh < bestH) { bestH = nh; best = n; }
      if (nh < 1.2) break;
      for (const [dx, dz, w] of DIRS) {
        const x = n.x + dx, z = n.z + dz, c = this.cell(x, z, n.y, swims);
        if (!c) continue;
        if (dx && dz && (!this.cell(n.x + dx, n.z, n.y, swims) || !this.cell(n.x, n.z + dz, n.y, swims))) continue;
        const g = n.g + w + Math.abs(c.y - n.y) * 0.8, k = key(x, z, 0), old = seen.get(k);
        if (old && old.g <= g) continue;
        const m: N = { x, z, y: c.y, g, f: g + h(x, z), from: n, done: false };
        seen.set(k, m); push(m);
      }
    }
    if (best === start) return null;
    const out: number[] = [];
    let last: N | null = null;
    for (let n: N | null = best; n && n !== start; n = n.from) {
      // Keep corners only.
      const next: N | null = n.from;
      if (last && next && last.x - n.x === n.x - next.x && last.z - n.z === n.z - next.z) { last = n; continue; }
      out.unshift(n.x, n.z); last = n;
    }
    return out;
  }
}
