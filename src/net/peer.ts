/**
 * WebRTC between two browsers, introduced by the public PeerJS broker. After the introduction the broker sees nothing.
 * Every connection has PeerJS's reliable channel and a second one that never repeats a lost packet, on the same path.
 */
import type { DataConnection, Peer as PeerType, PeerOptions } from 'peerjs';
import { address, randomText } from './code';
import { NetError, type Transport, type Wire } from './transport';

/** Finds the public address of a player; on one network the local addresses win. There is no relay: see docs/NET.md. */
const ICE: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }, { urls: 'stun:stun.cloudflare.com:3478' }];
const OPTIONS: PeerOptions = { host: '0.peerjs.com', port: 443, path: '/', secure: true, debug: 0, config: { iceServers: ICE } };
const BROKER_WAIT = 12_000, DIRECT_WAIT = 20_000, FAST_ID = 77, FAST_FULL = 24_000;

class PeerWire implements Wire {
  private data: Wire['onData'] = null; private held: Uint8Array[] = []; private fast: RTCDataChannel | null = null; private ended = false;
  onFast: Wire['onFast'] = null; onClose: Wire['onClose'] = null;
  constructor(private c: DataConnection) {
    c.on('data', (d) => { const b = d instanceof ArrayBuffer ? new Uint8Array(d) : ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : null; if (!b) return; if (this.data) this.data(b); else this.held.push(b); });
    c.on('close', () => this.end()); c.on('error', () => { if (!c.open) this.end(); });
    try {
      // Agreed on both sides in advance, so it needs no further introduction.
      const f = (this.fast = c.peerConnection.createDataChannel('fast', { negotiated: true, id: FAST_ID, ordered: false, maxRetransmits: 0 })); f.binaryType = 'arraybuffer'; f.onmessage = (e: MessageEvent) => { if (e.data instanceof ArrayBuffer) this.onFast?.(new Uint8Array(e.data)); };
    } catch (e) { console.warn('[net] no fast channel', e); }
  }
  set onData(f: Wire['onData']) { this.data = f; if (f) for (const b of this.held.splice(0)) f(b); }
  get onData(): Wire['onData'] { return this.data; }
  private end(): void { if (this.ended) return; this.ended = true; this.onClose?.(); }
  get open(): boolean { return !this.ended && this.c.open; }
  get backlog(): number { return this.c.dataChannel?.bufferedAmount ?? 0; }
  send(d: Uint8Array): void { if (this.open) try { this.c.send(d); } catch (e) { console.warn('[net]', e); } }
  sendFast(d: Uint8Array): boolean {
    const f = this.fast; if (!this.open || f?.readyState !== 'open') return false;
    if (f.bufferedAmount < FAST_FULL) try { f.send(d as Uint8Array<ArrayBuffer>); } catch { return false; } return true;
  }
  close(): void { if (this.ended) return; this.ended = true; const until = Date.now() + 600, wait = (): void => { if (this.backlog > 0 && Date.now() < until && this.c.dataChannel?.readyState === 'open') setTimeout(wait, 30); else setTimeout(() => this.c.close(), 60); }; wait(); }
}

export class PeerTransport implements Transport {
  private peer: PeerType | null = null; private wires = new Set<PeerWire>(); private closed = false; private fail: ((e: Error) => void) | null = null; private timers = new Set<ReturnType<typeof setTimeout>>();
  private later(f: () => void, ms: number): ReturnType<typeof setTimeout> { const id = setTimeout(() => { this.timers.delete(id); f(); }, ms); this.timers.add(id); return id; }
  private async open(id: string): Promise<PeerType> {
    if (typeof RTCPeerConnection === 'undefined') throw new NetError('browser'); if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new NetError('offline');
    let lib: typeof import('peerjs'); try { lib = await import('peerjs'); } catch (e) { throw new NetError('broker', String(e)); } if (this.closed) throw new NetError('aborted');
    const p = new lib.Peer(id, OPTIONS); this.peer = p;
    return new Promise((ok, no) => {
      const stop = (e: NetError): void => { clearTimeout(t); this.fail = null; no(e); p.destroy(); if (this.peer === p) this.peer = null; }, t = this.later(() => stop(new NetError('broker', 'timeout')), BROKER_WAIT); this.fail = (e) => stop(e as NetError);
      const failed = (e: { type: string; message: string }): void => stop(new NetError(e.type === 'unavailable-id' ? 'taken' : e.type === 'browser-incompatible' ? 'browser' : 'broker', e.message)); p.once('error', failed);
      // From here on trouble with the broker must not touch connections that already stand.
      p.once('open', () => { clearTimeout(t); this.fail = null; p.off('error', failed); p.on('error', () => undefined); ok(p); });
    });
  }
  async host(code: string, onWire: (w: Wire) => void, onBroker: (up: boolean) => void): Promise<void> {
    const p = await this.open(address(code)); let down = false, tries = 0;
    p.on('connection', (c) => { if (this.closed) { c.close(); return; } c.on('open', () => { const w = this.wrap(c); onWire(w); }); });
    // The broker is only needed for newcomers: come back quietly, and speak up when it takes longer.
    const again = (): void => { if (this.closed || p.destroyed || !p.disconnected) return; if (++tries === 3) { down = true; onBroker(false); } try { p.reconnect(); } catch { /* next time */ } this.later(again, Math.min(20_000, 1500 * tries)); };
    p.on('disconnected', () => { if (!this.closed) this.later(again, 800); }); p.on('open', () => { tries = 0; if (down) { down = false; onBroker(true); } }); p.on('error', (e) => { console.warn('[net]', e.type, e.message); });
  }
  async join(code: string): Promise<Wire> {
    let p = this.peer; if (!p || p.destroyed || p.disconnected) { p?.destroy(); p = await this.open(`eldermere-g-${randomText(16)}`); } if (this.closed) throw new NetError('aborted');
    const peer = p, c = peer.connect(address(code), { reliable: true, serialization: 'raw', label: 'eldermere' });
    return new Promise((ok, no) => {
      const done = (): void => { clearTimeout(t); peer.off('error', onError); this.fail = null; }, stop = (e: NetError): void => { done(); c.close(); no(e); }, t = this.later(() => stop(new NetError('direct', 'timeout')), DIRECT_WAIT);
      const onError = (e: { type: string; message: string }): void => { if (e.type === 'peer-unavailable') stop(new NetError('noRoom')); else if (e.type === 'webrtc') stop(new NetError('direct', e.message)); else if (e.type !== 'disconnected') stop(new NetError('broker', e.message)); };
      this.fail = (e) => stop(e as NetError); peer.on('error', onError); peer.on('disconnected', () => undefined);
      c.on('open', () => { done(); ok(this.wrap(c)); }); c.on('error', (e) => stop(new NetError('direct', e.message))); c.on('close', () => stop(new NetError('direct', 'closed')));
    });
  }
  private wrap(c: DataConnection): PeerWire { const w = new PeerWire(c); this.wires.add(w); return w; }
  close(): void {
    if (this.closed) return; this.closed = true; for (const t of this.timers) clearTimeout(t); this.fail?.(new NetError('aborted')); this.fail = null;
    // Last words need a moment to leave.
    for (const w of this.wires) w.close(); const p = this.peer; this.peer = null; if (p) setTimeout(() => p.destroy(), this.wires.size ? 900 : 0);
  }
}
