/** One-shot and looping effects: variation, pitch spread, panning, distance, voice limit with priorities. */
import type { Vector3 } from 'three';
import type { Bank } from './bank';
import { type Buses, ramp } from './context';
import { distanceGain } from './mix';
import type { SoundDef } from './types';

export interface Vec3 { x: number; y: number; z: number }
export interface LoopHandle { stop(fade?: number): void; setVolume(v: number): void; setPosition(p: Vector3): void }
export interface SfxOpts { at?: Vector3; volume?: number; rate?: number }

export const MAX_VOICES = 32;
const AUDIBLE = 0.012;

interface Voice {
  id: string; pri: number; level: number; start: number; end: number;
  src: AudioBufferSourceNode; gain: GainNode; nodes: AudioNode[];
}

interface Loop {
  id: string; volume: number; pos: Vec3 | null; stopped: boolean;
  src: AudioBufferSourceNode | null; gain: GainNode | null; panner: PannerNode | null; nodes: AudioNode[];
}

export class Voices {
  private active: Voice[] = [];
  private loops = new Set<Loop>();
  private lastVariation = new Map<string, number>();
  private lastStart = new Map<string, number>();
  private warned = new Set<string>();
  buses: Buses | null = null;
  listener: Vec3 = { x: 0, y: 0, z: 0 };
  hrtf: boolean;

  constructor(private bank: Bank, hrtf: boolean) { this.hrtf = hrtf; }

  get count(): number { return this.active.length; }
  get loopCount(): number { return this.loops.size; }
  playing(): string[] { return this.active.map((v) => v.id); }

  private resolve(id: string): [string, SoundDef] | null {
    const m = this.bank.manifest;
    if (!m) return null;
    const d = m.sounds[id] ?? m.sounds['ui_' + id];
    if (d) return [m.sounds[id] ? id : 'ui_' + id, d];
    if (!this.warned.has(id)) { this.warned.add(id); console.warn(`[audio] unknown sound id "${id}"`); }
    return null;
  }

  play(id: string, opts: SfxOpts = {}, bus?: AudioNode): void {
    const buses = this.buses;
    const r = this.resolve(id);
    if (!r || !buses) return;
    const [key, def] = r;
    const file = this.bank.groupFile(def.g);
    if (!file) return;
    const buf = this.bank.get(file);
    if (!buf) {
      // First use of a group: play late rather than never, but not after the moment has passed.
      const t0 = performance.now();
      const at = opts.at ? { x: opts.at.x, y: opts.at.y, z: opts.at.z } : null;
      void this.bank.load(file).then((b) => { if (b && performance.now() - t0 < 350) this.start(key, def, b, at, opts, bus); });
      return;
    }
    this.start(key, def, buf, opts.at ?? null, opts, bus);
  }

  private start(id: string, def: SoundDef, buf: AudioBuffer, at: Vec3 | null, opts: SfxOpts, bus?: AudioNode): void {
    const buses = this.buses!;
    const ctx = buses.ctx;
    const now = ctx.currentTime;
    const ui = id.startsWith('ui_') || id === 'chat_message';
    const pri = def.pri ?? 5;
    const ref = def.ref ?? 3;
    let level = (def.gain ?? 1) * (opts.volume ?? 1);
    let dist = 0;
    if (at && !ui) dist = Math.hypot(at.x - this.listener.x, at.y - this.listener.y, at.z - this.listener.z);
    const heard = level * distanceGain(dist, ref);
    if (!(heard > AUDIBLE)) return;
    if (now - (this.lastStart.get(id) ?? -1) < 0.028) return; // same frame stacking only adds phasing

    const same = this.active.filter((v) => v.id === id);
    if (same.length >= (def.max ?? 4)) this.kill(same[0]);
    if (this.active.length >= MAX_VOICES) {
      let worst: Voice | null = null;
      for (const v of this.active) {
        if (!worst || v.pri < worst.pri || (v.pri === worst.pri && v.level < worst.level)) worst = v;
      }
      if (!worst || worst.pri > pri || (worst.pri === pri && worst.level > heard)) return;
      this.kill(worst);
    }
    this.lastStart.set(id, now);

    const n = def.v.length;
    let k = Math.floor(Math.random() * n);
    if (n > 1 && k === this.lastVariation.get(id)) k = (k + 1 + Math.floor(Math.random() * (n - 1))) % n;
    this.lastVariation.set(id, k);
    const [offset, duration] = def.v[k];
    const spread = def.pitch ?? 0.05;
    const rate = Math.max(0.25, (opts.rate ?? 1) * (1 + (Math.random() * 2 - 1) * spread));

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const gain = ctx.createGain();
    gain.gain.value = level * (ui ? 1 : 0.9 + Math.random() * 0.2);
    src.connect(gain);
    const nodes: AudioNode[] = [src, gain];
    let tail: AudioNode = gain;
    if (at && !ui) {
      const p = this.panner(ctx, ref, pri >= 6);
      place(p, at, ctx);
      tail.connect(p);
      tail = p;
      nodes.push(p);
    }
    tail.connect(bus ?? (ui ? buses.ui : buses.sfx));
    if (!ui && (def.rev ?? 1) > 0) {
      const send = ctx.createGain();
      send.gain.value = def.rev ?? 1;
      tail.connect(send).connect(buses.reverbIn);
      nodes.push(send);
    }
    const length = duration / rate;
    const voice: Voice = { id, pri, level: heard, start: now, end: now + length, src, gain, nodes };
    this.active.push(voice);
    src.onended = () => this.release(voice);
    src.start(now, offset, duration);
    if (def.duck) buses.duck(def.duck, length);
  }

  private panner(ctx: AudioContext, ref: number, important: boolean): PannerNode {
    const p = ctx.createPanner();
    p.panningModel = this.hrtf && important ? 'HRTF' : 'equalpower';
    p.distanceModel = 'inverse';
    p.refDistance = ref;
    p.rolloffFactor = 1;
    return p;
  }

  private release(v: Voice): void {
    const i = this.active.indexOf(v);
    if (i >= 0) this.active.splice(i, 1);
    for (const n of v.nodes) n.disconnect();
  }

  private kill(v: Voice): void {
    const ctx = this.buses!.ctx;
    const i = this.active.indexOf(v);
    if (i >= 0) this.active.splice(i, 1);
    ramp(v.gain.gain, 0, 0.03, ctx);
    v.src.onended = () => { for (const n of v.nodes) n.disconnect(); };
    v.src.stop(ctx.currentTime + 0.04);
  }

  loop(id: string, opts: { at?: Vector3; volume?: number } = {}, bus?: AudioNode): LoopHandle {
    const l: Loop = { id, volume: opts.volume ?? 1, pos: opts.at ?? null, stopped: false, src: null, gain: null, panner: null, nodes: [] };
    this.loops.add(l);
    const begin = () => {
      const r = this.resolve(id);
      if (!r) return;
      const def = r[1];
      const file = this.bank.groupFile(def.g);
      if (!file) return;
      void this.bank.load(file).then((buf) => { if (buf && !l.stopped && this.buses) this.startLoop(l, def, buf, bus); });
    };
    void this.bank.loadManifest().then(() => { if (!l.stopped) { if (this.buses) begin(); else this.waiting.push(begin); } });
    return {
      stop: (fade = 0.25) => this.stopLoop(l, fade),
      setVolume: (v: number) => {
        l.volume = v;
        if (l.gain && this.buses) ramp(l.gain.gain, v * (this.bank.manifest?.sounds[id]?.gain ?? 1), 0.1, this.buses.ctx);
      },
      setPosition: (p: Vector3) => { l.pos = p; if (l.panner && this.buses) place(l.panner, p, this.buses.ctx); },
    };
  }

  private waiting: (() => void)[] = [];
  /** Called once the context exists. */
  flush(): void { for (const f of this.waiting.splice(0)) f(); }

  private startLoop(l: Loop, def: SoundDef, buf: AudioBuffer, bus?: AudioNode): void {
    const buses = this.buses!;
    const ctx = buses.ctx;
    const [offset, duration] = def.v[0];
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.loopStart = offset;
    src.loopEnd = offset + duration;
    const spread = def.pitch ?? 0.02;
    src.playbackRate.value = 1 + (Math.random() * 2 - 1) * spread;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(gain);
    const nodes: AudioNode[] = [src, gain];
    let tail: AudioNode = gain;
    if (l.pos) {
      const p = this.panner(ctx, def.ref ?? 3, false);
      place(p, l.pos, ctx);
      tail.connect(p);
      tail = p;
      l.panner = p;
      nodes.push(p);
    }
    tail.connect(bus ?? buses.sfx);
    if ((def.rev ?? 1) > 0) {
      const send = ctx.createGain();
      send.gain.value = (def.rev ?? 1) * 0.6;
      tail.connect(send).connect(buses.reverbIn);
      nodes.push(send);
    }
    l.src = src; l.gain = gain; l.nodes = nodes;
    src.start(ctx.currentTime, offset + Math.random() * duration);
    ramp(gain.gain, l.volume * (def.gain ?? 1), 0.12, ctx);
  }

  private stopLoop(l: Loop, fade: number): void {
    if (l.stopped) return;
    l.stopped = true;
    this.loops.delete(l);
    const { src, gain, nodes } = l;
    if (!src || !gain || !this.buses) return;
    const ctx = this.buses.ctx;
    ramp(gain.gain, 0, fade, ctx);
    src.onended = () => { for (const n of nodes) n.disconnect(); };
    src.stop(ctx.currentTime + Math.max(0.012, fade) + 0.02);
  }

  /** Loudest request volume of a running loop id (0 if none). */
  loopLevel(id: string): number {
    let v = 0;
    for (const l of this.loops) if (l.id === id) v = Math.max(v, l.volume);
    return v;
  }

  /** Follow moving sources; call once per frame. */
  follow(): void {
    if (!this.buses) return;
    for (const l of this.loops) if (l.panner && l.pos) place(l.panner, l.pos, this.buses.ctx);
  }
}

function place(p: PannerNode, at: Vec3, ctx: BaseAudioContext): void {
  if (p.positionX) {
    const t = ctx.currentTime;
    p.positionX.setValueAtTime(at.x, t);
    p.positionY.setValueAtTime(at.y, t);
    p.positionZ.setValueAtTime(at.z, t);
  } else (p as unknown as { setPosition(x: number, y: number, z: number): void }).setPosition(at.x, at.y, at.z);
}
