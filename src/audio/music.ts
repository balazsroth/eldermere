/**
 * Music director. Ambient states play whole pieces (streamed) with silence between them and resume where they
 * left off after a fight; combat, boss and arena are seamless decoded loops that fade in and out.
 */
import type { Bank } from './bank';
import { type Buses, ramp } from './context';
import type { MusicState, TrackDef } from './types';

type State = Exclude<MusicState, 'none'>;

const FIGHT = new Set<MusicState>(['combat', 'boss', 'arena']);
/** Seconds of silence after a piece ends: [min, max]. */
const GAP: Partial<Record<State, [number, number]>> = {
  menu: [4, 8], explore: [35, 80], forest: [25, 60], village: [8, 22], crypt: [12, 30],
};
/** How long a calm track stays resumable after being interrupted. */
const PARK_SECONDS = 150;
/** Flapping protection when the player walks along a place border. */
const SETTLE_SECONDS = 2.5;

interface Deck {
  state: State;
  track: TrackDef;
  gain: GainNode;
  el: HTMLAudioElement | null;
  node: MediaElementAudioSourceNode | null;
  src: AudioBufferSourceNode | null;
  dead: boolean;
  /** Context time when it should be paused (parked) or destroyed. */
  offAt: number;
  parkedAt: number;
}

export class Music {
  private buses: Buses | null = null;
  private wanted: MusicState = 'none';
  private shown: MusicState = 'none';
  private current: Deck | null = null;
  private fading: Deck[] = [];
  private parked = new Map<State, Deck>();
  private lastTrack = new Map<State, string>();
  private startAt = Infinity;
  private fadeInNext = 3;
  private settleAt = 0;
  private holdUntil = 0;
  private paused = false;
  private loopCache: string[] = [];
  /** The fight piece that is already decoded and waiting, so combat starts without a gap. */
  private queued = new Map<State, TrackDef>();

  constructor(private bank: Bank) {}

  attach(buses: Buses): void {
    this.buses = buses;
    const w = this.wanted;
    this.shown = 'none';
    if (w !== 'none') this.apply(w);
  }

  get state(): MusicState { return this.wanted; }
  get trackId(): string | null { return this.current?.track.id ?? null; }
  get deckCount(): number { return (this.current ? 1 : 0) + this.fading.length + this.parked.size; }
  level(): number { return this.current?.gain.gain.value ?? 0; }

  set(state: MusicState): void {
    if (state === this.wanted) return;
    this.wanted = state;
    if (!this.buses) return;
    const now = this.buses.ctx.currentTime;
    // A victory fanfare is allowed to finish before calm music takes over.
    if (this.shown === 'victory' && state !== 'none' && state !== 'menu' && !FIGHT.has(state) && (this.current || this.startAt < Infinity)) return;
    const calmToCalm = state !== 'none' && state !== 'menu' && state !== 'victory' && !FIGHT.has(state)
      && this.shown !== 'none' && this.shown !== 'menu' && !FIGHT.has(this.shown);
    if (calmToCalm) { this.settleAt = now + SETTLE_SECONDS; return; }
    this.settleAt = 0;
    this.apply(state);
  }

  private apply(state: MusicState): void {
    const buses = this.buses!;
    const ctx = buses.ctx;
    const now = ctx.currentTime;
    const prev = this.shown;
    if (state === prev) { this.holdUntil = 0; return; }
    this.shown = state;

    // Coming back before the last one has faded out: turn the same deck up again instead of starting over.
    const revive = state !== 'none' && state !== 'victory' ? this.fading.find((d) => d.state === state && !d.dead) : undefined;

    const leavingFight = FIGHT.has(prev) && !FIGHT.has(state) && state !== 'none' && state !== 'victory';
    const fadeOut = state === 'combat' || state === 'boss' ? 1.4 : state === 'victory' ? 0.6 : leavingFight ? 5 : state === 'none' ? 2 : 4;
    const hold = leavingFight ? 1.2 : 0;
    this.fadeInNext = state === 'combat' || state === 'boss' || state === 'arena' ? 0.8 : state === 'victory' ? 0.05 : state === 'menu' ? 2 : 4;

    const old = this.current;
    this.current = null;
    if (old) {
      const g = old.gain.gain;
      const t = now + hold;
      g.cancelScheduledValues(now);
      g.setValueAtTime(g.value, now);
      g.setValueAtTime(g.value, t);
      g.linearRampToValueAtTime(0, t + fadeOut);
      old.offAt = t + fadeOut + 0.1;
      this.fading.push(old);
    }

    this.startAt = Infinity;
    if (state === 'none') return;
    if (revive) {
      this.fading.splice(this.fading.indexOf(revive), 1);
      this.current = revive;
      ramp(revive.gain.gain, revive.track.gain ?? 1, 0.8, ctx);
      return;
    }
    const parked = this.parked.get(state);
    if (parked) {
      this.parked.delete(state);
      if (!parked.dead && now - parked.parkedAt < PARK_SECONDS && parked.el && !parked.el.ended) {
        this.current = parked;
        const delay = leavingFight ? 3 : 0.3;
        setTimeout(() => {
          if (this.current === parked && !this.paused) {
            void parked.el!.play().catch(() => {});
            ramp(parked.gain.gain, parked.track.gain ?? 1, this.fadeInNext, ctx);
          }
        }, delay * 1000);
        return;
      }
      this.destroy(parked);
    }
    const calmDelay = prev === 'none' ? 0.3 : leavingFight ? 6 : state === 'explore' && prev !== 'menu' ? 5 : 1;
    this.startAt = now + (FIGHT.has(state) || state === 'victory' || state === 'menu' ? 0 : calmDelay);
    this.tick();
  }

  private choose(state: State): TrackDef | null {
    const ready = this.queued.get(state);
    if (ready) { this.queued.delete(state); return ready; }
    const list = this.bank.manifest?.music[state];
    if (!list?.length) return null;
    const last = this.lastTrack.get(state);
    const pool = list.length > 1 ? list.filter((t) => t.id !== last) : list;
    const t = pool[Math.floor(Math.random() * pool.length)];
    this.lastTrack.set(state, t.id);
    return t;
  }

  private prepareFight(): void {
    if (this.queued.has('combat')) return;
    const t = this.choose('combat');
    if (!t) return;
    this.queued.set('combat', t);
    void this.bank.load(t.file).then((buf) => { if (buf) this.cacheLoop(t.file); });
  }

  private cacheLoop(file: string): void {
    this.loopCache = [...this.loopCache.filter((f) => f !== file), file];
    this.trimLoops();
  }

  private start(state: State, track: TrackDef): void {
    if (!FIGHT.has(state) && state !== 'menu' && state !== 'victory') this.prepareFight();
    const buses = this.buses!;
    const ctx = buses.ctx;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(buses.music);
    const deck: Deck = { state, track, gain, el: null, node: null, src: null, dead: false, offAt: 0, parkedAt: 0 };
    this.current = deck;
    const fadeIn = this.fadeInNext;
    if (track.loopEnd === undefined && typeof Audio !== 'undefined') {
      const el = new Audio();
      el.preload = 'auto';
      el.src = this.bank.url(track.file);
      deck.el = el;
      deck.node = ctx.createMediaElementSource(el);
      deck.node.connect(gain);
      el.addEventListener('ended', () => this.finished(deck), { once: true });
      el.addEventListener('error', () => { if (!deck.dead && this.current === deck) this.finished(deck); }, { once: true });
      el.addEventListener('playing', () => { if (this.current === deck) ramp(gain.gain, track.gain ?? 1, fadeIn, ctx); }, { once: true });
      el.play().catch((e) => {
        if (deck.dead || this.paused) return;
        console.warn('[audio] streaming refused, decoding instead:', e?.name ?? e);
        deck.node?.disconnect(); deck.node = null; deck.el = null;
        this.startBuffer(deck, fadeIn);
      });
    } else this.startBuffer(deck, fadeIn);
  }

  private startBuffer(deck: Deck, fadeIn: number): void {
    const { track } = deck;
    void this.bank.load(track.file).then((buf) => {
      if (!buf || deck.dead || !this.buses) return;
      const ctx = this.buses.ctx;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const loop = track.loopEnd !== undefined;
      if (loop) { src.loop = true; src.loopStart = track.loopStart ?? 0; src.loopEnd = track.loopEnd!; }
      src.connect(deck.gain);
      if (!loop) src.onended = () => this.finished(deck);
      deck.src = src;
      src.start(ctx.currentTime, loop ? track.loopStart ?? 0 : 0);
      if (this.current === deck) ramp(deck.gain.gain, track.gain ?? 1, fadeIn, ctx);
      if (loop) this.cacheLoop(track.file);
    });
  }

  /** Decoded loops are large: keep only the ones in use plus the latest other one. */
  private trimLoops(): void {
    const used = new Set([this.current, ...this.fading].filter(Boolean).map((d) => d!.track.file));
    for (const t of this.queued.values()) used.add(t.file);
    const idle = this.loopCache.filter((f) => !used.has(f));
    for (const f of idle.slice(0, Math.max(0, idle.length - 1))) {
      this.bank.evict(f);
      this.loopCache.splice(this.loopCache.indexOf(f), 1);
    }
  }

  private finished(deck: Deck): void {
    if (deck.dead || this.current !== deck || !this.buses) return;
    this.current = null;
    this.destroy(deck);
    const now = this.buses.ctx.currentTime;
    if (this.shown === 'victory') {
      this.shown = 'none';
      const next = this.wanted;
      if (next !== 'victory' && next !== 'none') this.apply(next);
      return;
    }
    const gap = GAP[deck.state] ?? [2, 4];
    this.startAt = now + gap[0] + Math.random() * (gap[1] - gap[0]);
    this.fadeInNext = 2.5;
  }

  private destroy(d: Deck): void {
    if (d.dead) return;
    d.dead = true;
    if (d.el) { d.el.pause(); d.el.removeAttribute('src'); d.el.load(); }
    d.node?.disconnect();
    if (d.src) { d.src.onended = null; try { d.src.stop(); } catch { /* not started */ } d.src.disconnect(); }
    d.gain.disconnect();
  }

  tick(): void {
    if (!this.buses || this.paused) return;
    const now = this.buses.ctx.currentTime;
    if (this.settleAt && now >= this.settleAt) { this.settleAt = 0; if (this.wanted !== this.shown) this.apply(this.wanted); }
    for (let i = this.fading.length - 1; i >= 0; i--) {
      const d = this.fading[i];
      if (now < d.offAt) continue;
      this.fading.splice(i, 1);
      if (d.el && !d.el.ended && !FIGHT.has(d.state) && d.state !== 'victory' && d.state !== 'menu') {
        d.el.pause();
        d.parkedAt = now;
        const before = this.parked.get(d.state);
        if (before) this.destroy(before);
        this.parked.set(d.state, d);
      } else this.destroy(d);
      this.trimLoops();
    }
    for (const [s, d] of this.parked) if (now - d.parkedAt > PARK_SECONDS) { this.parked.delete(s); this.destroy(d); }
    const state = this.shown;
    if (state !== 'none' && !this.current && now >= this.startAt) {
      const t = this.choose(state);
      if (t) { this.startAt = Infinity; this.start(state, t); }
    }
  }

  pause(): void {
    this.paused = true;
    for (const d of [this.current, ...this.fading]) d?.el?.pause();
  }

  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    const d = this.current;
    if (d?.el && !d.el.ended) void d.el.play().catch(() => {});
  }
}
