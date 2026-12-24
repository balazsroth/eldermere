/** Effect sprites are decoded at this rate: two thirds of the memory of 48 kHz, full range up to 16 kHz. */
const SFX_RATE = 32000;

/** Manifest and sample loading. Bytes can be fetched before the context exists; decoding waits for it. */
import type { AudioManifest, GroupId } from './types';

export class Bank {
  manifest: AudioManifest | null = null;
  private manifestPromise: Promise<AudioManifest | null> | null = null;
  private bytes = new Map<string, Promise<ArrayBuffer>>();
  private decoded = new Map<string, AudioBuffer>();
  private pending = new Map<string, Promise<AudioBuffer | null>>();
  ctx: AudioContext | null = null;

  constructor(readonly base: string) {}

  url(file: string): string { return this.base + file; }

  loadManifest(): Promise<AudioManifest | null> {
    return (this.manifestPromise ??= fetch(this.url('manifest.json'))
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<AudioManifest>; })
      .then((m) => (this.manifest = m))
      .catch((e) => {
        console.warn('[audio] manifest not available, sound is off:', e);
        this.manifestPromise = null;
        return null;
      }));
  }

  /** Start the download without decoding. */
  prefetch(file: string): Promise<ArrayBuffer> {
    let p = this.bytes.get(file);
    if (!p) {
      p = fetch(this.url(file)).then((r) => { if (!r.ok) throw new Error(`${r.status} ${file}`); return r.arrayBuffer(); });
      p.catch(() => this.bytes.delete(file));
      this.bytes.set(file, p);
    }
    return p;
  }

  get(file: string): AudioBuffer | undefined { return this.decoded.get(file); }

  load(file: string): Promise<AudioBuffer | null> {
    const have = this.decoded.get(file);
    if (have) return Promise.resolve(have);
    let p = this.pending.get(file);
    if (!p) {
      const ctx = this.ctx;
      if (!ctx) return Promise.resolve(null);
      p = this.prefetch(file)
        .then((b) => this.decoder(file, ctx).decodeAudioData(b.slice(0)))
        .then((buf) => { this.decoded.set(file, buf); return buf as AudioBuffer | null; })
        .catch((e) => { console.warn('[audio] could not load', file, e); return null; })
        .finally(() => { this.pending.delete(file); this.bytes.delete(file); });
      this.pending.set(file, p);
    }
    return p;
  }

  private small: BaseAudioContext | null = null;

  private decoder(file: string, ctx: AudioContext): BaseAudioContext {
    if (!file.startsWith('sfx/') || typeof OfflineAudioContext === 'undefined') return ctx;
    try { return (this.small ??= new OfflineAudioContext(1, 1, SFX_RATE)); } catch { return ctx; }
  }

  /** Free decoded samples (long beds and music loops). */
  evict(file: string): void { this.decoded.delete(file); }

  groupFile(g: GroupId): string | null { return this.manifest?.groups[g]?.file ?? null; }

  /** Decoded memory in bytes, for diagnostics. */
  memory(): number {
    let n = 0;
    for (const b of this.decoded.values()) n += b.length * b.numberOfChannels * 4;
    return n;
  }
}
