/**
 * Two tabs of one browser, without any network: `?net=local`. `?netsim=lag:40,jitter:30,loss:5` makes the road worse on
 * purpose (milliseconds, milliseconds, percent; only the fast road loses packets), for tests of smoothness.
 */
import { address, randomText } from './code';
import { NetError, type Transport, type Wire } from './transport';

type Letter = { to: string; from: string; t: 'who' | 'here' | 'knock' | 'data' | 'fast' | 'close'; d?: Uint8Array };
/** The part of a BroadcastChannel that is needed; tests bring their own. */
export interface Bus { postMessage(m: unknown): void; onmessage: ((e: MessageEvent) => void) | null; close(): void }
export interface Weather { lag: number; jitter: number; loss: number }
export function readWeather(text: string | null): Weather | null {
  if (!text) return null; const w: Weather = { lag: 0, jitter: 0, loss: 0 };
  for (const part of text.split(',')) { const [k, v] = part.split(':'), n = Number(v); if (k && Object.hasOwn(w, k) && Number.isFinite(n)) w[k as keyof Weather] = Math.max(0, Math.min(2000, n)); } return w;
}
const HOST = 'host';

class LocalWire implements Wire {
  onData: Wire['onData'] = null; onFast: Wire['onFast'] = null; onClose: Wire['onClose'] = null; open = true; private last = 0; private held: Uint8Array[] = [];
  constructor(readonly peer: string, private post: (t: Letter['t'], d?: Uint8Array) => void, private weather: Weather | null, private gone: () => void) {}
  get backlog(): number { return 0; }
  send(d: Uint8Array): void { if (this.open) this.post('data', d); }
  sendFast(d: Uint8Array): boolean { if (this.open) this.post('fast', d); return true; }
  close(): void { if (!this.open) return; this.post('close'); this.open = false; this.gone(); }
  take(t: Letter['t'], d?: Uint8Array): void {
    const w = this.weather; if (!w) { this.hand(t, d); return; } if (t === 'fast' && Math.random() * 100 < w.loss) return;
    let at = performance.now() + w.lag + Math.random() * w.jitter; if (t !== 'fast') at = this.last = Math.max(this.last, at); setTimeout(() => this.hand(t, d), at - performance.now());
  }
  private hand(t: Letter['t'], d?: Uint8Array): void {
    if (!this.open) return; if (t === 'close') { this.open = false; this.gone(); this.onClose?.(); return; } if (!d) return;
    if (t === 'fast') this.onFast?.(d); else if (this.onData) this.onData(d); else this.held.push(d);
  }
}
export class LocalTransport implements Transport {
  private bus: Bus | null = null; private wires = new Map<string, LocalWire>(); private me = randomText(10); private timer: ReturnType<typeof setTimeout> | undefined; private fail: ((e: Error) => void) | null = null;
  constructor(private weather: Weather | null = null, private make: (name: string) => Bus = (n) => new BroadcastChannel(n)) {}
  private wire(peer: string, me: string): LocalWire { const w = new LocalWire(peer, (t, d) => this.bus?.postMessage({ to: peer, from: me, t, d } satisfies Letter), this.weather, () => this.wires.delete(peer)); this.wires.set(peer, w); return w; }

  host(code: string, onWire: (w: Wire) => void): Promise<void> {
    const bus = (this.bus = this.make(address(code)));
    return new Promise((ok, no) => {
      this.fail = no; let taken = false, up = false;
      bus.onmessage = (e: MessageEvent) => {
        const m = e.data as Letter; if (m.t === 'who') { if (up) bus.postMessage({ to: m.from, from: HOST, t: 'here' }); return; }
        if (m.t === 'here' && m.to === this.me) { taken = true; return; } if (m.to !== HOST || !up) return;
        if (m.t === 'knock') { if (!this.wires.has(m.from)) { const w = this.wire(m.from, HOST); bus.postMessage({ to: m.from, from: HOST, t: 'here' }); onWire(w); } return; }
        this.wires.get(m.from)?.take(m.t, m.d);
      };
      bus.postMessage({ to: '*', from: this.me, t: 'who' } satisfies Letter);
      this.timer = setTimeout(() => { this.fail = null; if (taken) { bus.close(); this.bus = null; no(new NetError('taken')); } else { up = true; ok(); } }, 150);
    });
  }
  join(code: string): Promise<Wire> {
    this.bus?.close(); this.me = randomText(10); const bus = (this.bus = this.make(address(code)));
    return new Promise((ok, no) => {
      this.fail = no; let w: LocalWire | null = null;
      bus.onmessage = (e: MessageEvent) => { const m = e.data as Letter; if (m.to !== this.me || m.from !== HOST) return; if (m.t === 'here') { if (!w) { clearTimeout(this.timer); this.fail = null; w = this.wire(HOST, this.me); ok(w); } return; } w?.take(m.t, m.d); };
      bus.postMessage({ to: HOST, from: this.me, t: 'knock' } satisfies Letter); this.timer = setTimeout(() => { this.fail = null; no(new NetError('noRoom')); }, 1500);
    });
  }
  close(): void { clearTimeout(this.timer); for (const w of [...this.wires.values()]) w.close(); this.bus?.close(); this.bus = null; this.fail?.(new NetError('aborted')); this.fail = null; }
}
