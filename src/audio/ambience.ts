/** Ambience: cross-blended looping beds plus random one-shots around the listener. */
import { Vector3 } from 'three';
import type { Bank } from './bank';
import type { Buses } from './context';
import { BED_IDS, type AmbienceState, type BedId, bedWeights, reverbFor, spotRules, type SpotRule } from './mix';
import type { Voices } from './voices';

interface Bed { gain: GainNode; src: AudioBufferSourceNode | null; loading: boolean; target: number; silentSince: number }

export class Ambience {
  private buses: Buses | null = null;
  private state: AmbienceState | null = null;
  private weights = bedWeights({ place: 'wild', night: 0, rain: 0, wind: 0, interior: false });
  private beds = new Map<BedId, Bed>();
  private rules: SpotRule[] = [];
  private nextSpot = new Map<string, number>();
  private at = new Vector3();

  constructor(private bank: Bank, private voices: Voices) {}

  attach(buses: Buses): void {
    this.buses = buses;
    if (this.state) this.apply();
  }

  set(s: AmbienceState): void {
    const p = this.state;
    if (p && p.place === s.place && p.interior === s.interior && Math.abs(p.night - s.night) < 0.02
      && Math.abs(p.rain - s.rain) < 0.02 && Math.abs(p.wind - s.wind) < 0.02) return;
    this.state = { ...s };
    if (this.buses) this.apply();
  }

  get interior(): boolean { return !!this.state?.interior; }

  /** Ids of beds that are audible or fading in. */
  active(): BedId[] { return BED_IDS.filter((id) => this.beds.get(id)?.target); }

  private apply(): void {
    const s = this.state;
    if (!s || !this.buses) return;
    this.weights = bedWeights(s);
    this.rules = spotRules(s);
    const r = reverbFor(s.place, s.interior);
    this.buses.setReverb(r.kind, r.wet);
    this.mix();
  }

  private mix(): void {
    const buses = this.buses!;
    const ctx = buses.ctx;
    const now = ctx.currentTime;
    for (const id of BED_IDS) {
      const def = this.bank.manifest?.beds[id];
      if (!def) continue;
      const w = this.weights[id] > 0.01 ? this.weights[id] : 0;
      let bed = this.beds.get(id);
      if (!bed) {
        if (!w) continue;
        const gain = ctx.createGain();
        gain.gain.value = 0;
        gain.connect(buses.amb);
        bed = { gain, src: null, loading: false, target: 0, silentSince: 0 };
        this.beds.set(id, bed);
      }
      const target = w * (def.gain ?? 1);
      if (bed.target && !target) bed.silentSince = now;
      bed.target = target;
      if (bed.src) bed.gain.gain.setTargetAtTime(target, now, 1.5);
      else if (target && !bed.loading) {
        bed.loading = true;
        const b = bed;
        void this.bank.load(def.file).then((buf) => {
          b.loading = false;
          if (!buf || this.beds.get(id) !== b) return;
          const src = ctx.createBufferSource();
          src.buffer = buf;
          src.loop = true;
          src.loopStart = def.loopStart ?? 0;
          src.loopEnd = def.loopEnd ?? buf.duration;
          src.connect(b.gain);
          src.start(ctx.currentTime, src.loopStart + Math.random() * (src.loopEnd - src.loopStart));
          b.src = src;
          b.gain.gain.setTargetAtTime(b.target, ctx.currentTime, 1.5);
        });
      }
    }
  }

  tick(): void {
    if (!this.buses || !this.state) return;
    if (this.bank.manifest && !this.beds.size) this.mix();
    const now = this.buses.ctx.currentTime;
    for (const [id, b] of this.beds) {
      if (b.target || b.loading || now - b.silentSince < 20) continue;
      if (b.src) { b.src.stop(); b.src.disconnect(); }
      b.gain.disconnect();
      this.beds.delete(id);
      const file = this.bank.manifest?.beds[id]?.file;
      if (file) this.bank.evict(file);
    }
    for (const r of this.rules) {
      let t = this.nextSpot.get(r.id);
      // First occurrence comes sooner than the mean so a new place announces itself.
      if (t === undefined || t < now - 30) { this.nextSpot.set(r.id, now + r.every * (0.15 + Math.random() * 0.8)); continue; }
      if (now < t) continue;
      t = now + r.every * (0.45 + Math.random() * 1.1);
      this.nextSpot.set(r.id, t);
      const a = Math.random() * Math.PI * 2, d = r.near + Math.random() * (r.far - r.near);
      const l = this.voices.listener;
      this.at.set(l.x + Math.cos(a) * d, l.y + (Math.random() - 0.3) * 5, l.z + Math.sin(a) * d);
      this.voices.play(r.id, { at: this.at, volume: r.volume * (0.7 + Math.random() * 0.3) }, this.buses.amb);
    }
  }
}
