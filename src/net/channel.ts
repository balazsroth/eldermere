/** Messages on a wire: packing, cutting big ones into pieces, counting, and refusing nonsense. */
import { BadData, Packer, Unpacker } from './pack';
import { MTU, type Wire } from './transport';

/** Simulation events and patches are plain objects; `k` names the kind of message. */
export type Msg = { k: string } & Record<string, unknown>;
/** First byte of everything on the reliable road. */
const WHOLE = 0, PART = 1, LAST = 2, FAST = 3;

export interface Limits { /** Largest message in bytes. */ size: number; /** Values in one message. */ nodes: number }
export class Channel {
  sent = 0; received = 0; packets = 0; /** Time of the last sign of life, by the owner's clock. */ heard = 0;
  private out = new Packer(); private in: Unpacker; private parts: Uint8Array[] = []; private size = 0; private dead = false;
  constructor(readonly wire: Wire, private clock: () => number, private limits: Limits, private on: { msg(m: Msg): void; fast(d: Uint8Array): void; close(): void; bad(e: Error): void }) {
    this.in = new Unpacker(limits.nodes); this.heard = clock();
    wire.onData = (d) => this.data(d); wire.onFast = (d) => { this.count(d); if (!this.dead && d.length) this.on.fast(d); }; wire.onClose = () => { if (!this.dead) { this.dead = true; this.on.close(); } };
  }
  get open(): boolean { return !this.dead && this.wire.open; }
  get backlog(): number { return this.wire.backlog; }
  private count(d: Uint8Array): void { this.heard = this.clock(); this.received += d.length; }
  private put(d: Uint8Array): void { this.sent += d.length; this.packets++; this.wire.send(d); }
  send(m: Msg): void {
    if (!this.open) return; const b = this.out.pack(m);
    for (let i = 0; i < b.length; i += MTU) { const c = b.subarray(i, i + MTU), f = new Uint8Array(c.length + 1); f[0] = b.length <= MTU ? WHOLE : i + MTU < b.length ? PART : LAST; f.set(c, 1); this.put(f); }
  }
  /** For things that are outdated a moment later. Uses the reliable road when `allow` is false or there is no other. */
  fast(d: Uint8Array, allow = true): void {
    if (!this.open) return; if (allow && this.wire.sendFast(d)) { this.sent += d.length; this.packets++; return; }
    const f = new Uint8Array(d.length + 1); f[0] = FAST; f.set(d, 1); this.put(f);
  }
  private data(d: Uint8Array): void {
    if (this.dead) return; this.count(d);
    try {
      const kind = d[0]; if (kind === undefined) throw new BadData('empty'); const body = d.subarray(1);
      if (kind === FAST) { if (body.length) this.on.fast(body); return; }
      if (kind === PART || kind === LAST) {
        this.size += body.length; if (this.size > this.limits.size) throw new BadData('message too big'); this.parts.push(body.slice()); if (kind === PART) return;
        const all = new Uint8Array(this.size); let at = 0; for (const p of this.parts) { all.set(p, at); at += p.length; } this.parts = []; this.size = 0; this.deliver(all); return;
      }
      if (kind !== WHOLE || this.parts.length) throw new BadData('broken frame'); this.deliver(body);
    } catch (e) { if (!(e instanceof BadData)) { console.warn('[net]', e); return; } this.on.bad(e); }
  }
  private deliver(b: Uint8Array): void {
    const m = this.in.unpack(b); if (!m || typeof m !== 'object' || Array.isArray(m) || typeof (m as Msg).k !== 'string') throw new BadData('not a message'); this.on.msg(m as Msg);
  }
  /** Hangs up without telling the owner. */
  close(): void { if (this.dead) return; this.dead = true; this.wire.close(); }
}
