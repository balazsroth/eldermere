/** The road between two browsers. Everything above it is the same for WebRTC and for two tabs on one computer. */
import type { LText } from '../core/contracts';
import { TEXT } from './text';

export interface Wire {
  /** Arrives, complete and in order. At most `MTU` bytes. */ send(d: Uint8Array): void;
  /** May be lost or overtaken. False when there is no such road; then the caller uses `send`. */ sendFast(d: Uint8Array): boolean;
  /** Bytes that still wait to leave this computer. */ readonly backlog: number;
  readonly open: boolean;
  onData: ((d: Uint8Array) => void) | null;
  onFast: ((d: Uint8Array) => void) | null;
  /** The other side is gone (also after `close` of the other side, never after the own). */ onClose: (() => void) | null;
  /** Lets what is waiting leave first, then hangs up. */ close(): void;
}
/** Largest single message; bigger ones stop some browsers from talking to each other. */
export const MTU = 15_000;

export type NetFault = 'taken' | 'noRoom' | 'broker' | 'offline' | 'direct' | 'browser' | 'aborted';
export class NetError extends Error {
  constructor(readonly fault: NetFault, detail = '') { super(detail ? `${fault}: ${detail}` : fault); }
  get text(): LText { const f = this.fault; return f === 'taken' || f === 'aborted' ? TEXT.broker : TEXT[f]; }
}
export interface Transport {
  /** Opens a room under this code. Rejects with `taken` when somebody else has it. */
  host(code: string, onWire: (w: Wire) => void, onBroker: (up: boolean) => void): Promise<void>;
  join(code: string): Promise<Wire>;
  /** Gives up everything, also attempts that are still running. */ close(): void;
}
