/** Eldermere audio: `createAudio()` implements AudioApi. See README.md. */
import type { Vector3 } from 'three';
import type { AudioApi } from '../core/contracts';
import { Ambience } from './ambience';
import { Bank } from './bank';
import { type Buses, createBuses } from './context';
import { Music } from './music';
import type { GroupId } from './types';
import { Voices, type LoopHandle } from './voices';

export * from './ids';
export type { LoopHandle, SfxOpts } from './voices';

export interface EldermereAudio extends AudioApi {
  loop(id: string, opts?: { at?: Vector3; volume?: number }): LoopHandle;
  /** Optional explicit muffling; being under water is already detected from the listener height. */
  setMuffle(m: { underwater?: boolean; lowHealth?: number }): void;
  /** true = head-related panning for important sounds (costs CPU), false = stereo panning. */
  setHrtf(on: boolean): void;
  /** Load sample groups ahead of time (all of them when omitted). */
  preload(groups?: GroupId[]): Promise<void>;
  /** Diagnostics for tests and debug overlays. */
  stats(): {
    state: string; voices: number; loops: number; playing: string[]; music: string; track: string | null;
    musicLevel: number; decks: number; beds: string[]; decodedMB: number;
  };
  /** Master output node and context, for tests. */
  readonly context: AudioContext | null;
  dispose(): void;
}

const ALL_GROUPS: GroupId[] = ['core', 'combat', 'magic', 'world', 'monsters'];

export function createAudio(options: { base?: string; hrtf?: boolean } = {}): EldermereAudio {
  const env = (import.meta as unknown as { env?: { BASE_URL?: string } }).env;
  const base = options.base ?? `${env?.BASE_URL ?? './'}assets/audio/`;
  const bank = new Bank(base);
  const voices = new Voices(bank, options.hrtf ?? (typeof navigator !== 'undefined' && (navigator.hardwareConcurrency ?? 4) >= 8));
  const music = new Music(bank);
  const ambience = new Ambience(bank, voices);

  let ctx: AudioContext | null = null;
  let buses: Buses | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;
  let volumes = { master: 0.8, music: 0.7, sfx: 0.9, ambience: 0.8 };
  let explicitUnder = false, explicitLow = 0, listenerY = 10;
  let loading: Promise<void> | null = null;
  let disposed = false;

  // The first download is small: the manifest and the core group (interface, footsteps, movement).
  if (typeof fetch === 'function') {
    void bank.loadManifest().then((m) => { const f = m?.groups.core?.file; if (f) void bank.prefetch(f).catch(() => {}); });
  }

  const muffle = () => {
    if (!buses) return;
    const under = explicitUnder || (!ambience.interior && listenerY < -0.15 && listenerY > -60);
    buses.setMuffle(under, Math.max(explicitLow, voices.loopLevel('heartbeat')));
  };

  const tick = () => {
    if (!ctx || ctx.state !== 'running') return;
    music.tick();
    ambience.tick();
    muffle();
  };

  async function preload(groups: GroupId[] = ALL_GROUPS): Promise<void> {
    await bank.loadManifest();
    for (const g of groups) {
      const f = bank.groupFile(g);
      if (f) await bank.load(f);
    }
  }

  function setup(): void {
    if (ctx || disposed) return;
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC({ latencyHint: 'interactive' });
    bank.ctx = ctx;
    buses = createBuses(ctx);
    buses.setVolumes(volumes);
    voices.buses = buses;
    music.attach(buses);
    ambience.attach(buses);
    voices.flush();
    timer = setInterval(tick, 200);
    loading = preload(['core']).then(() => {
      tick();
      // The rest follows in the background so the first fight does not wait for it.
      setTimeout(() => { void preload(); }, 1500);
    });
  }

  async function unlock(): Promise<void> {
    setup();
    if (!ctx || document.hidden) return;
    if (ctx.state !== 'running') {
      // Without a user gesture resume() stays pending; do not leave the caller hanging.
      await Promise.race([ctx.resume().catch(() => {}), new Promise((r) => setTimeout(r, 400))]);
    }
    music.resume();
    tick();
  }

  const gesture = () => {
    if (ctx?.state === 'running') return;
    void unlock();
  };
  const visibility = () => {
    if (!ctx) return;
    if (document.hidden) { music.pause(); void ctx.suspend(); }
    else void unlock();
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('pointerdown', gesture);
    window.addEventListener('keydown', gesture);
    document.addEventListener('visibilitychange', visibility);
  }

  return {
    unlock,
    sfx(id, opts) { if (ctx?.state === 'running') voices.play(id, opts); },
    loop(id, opts) { return voices.loop(id, opts); },
    music(state) { music.set(state); },
    ambience(state) { ambience.set(state); },
    setVolumes(v) { volumes = { ...v }; buses?.setVolumes(volumes); },
    setListener(position, forward) {
      voices.listener = { x: position.x, y: position.y, z: position.z };
      listenerY = position.y;
      if (!ctx) return;
      const l = ctx.listener, t = ctx.currentTime;
      // A forward vector parallel to "up" would be degenerate.
      const fx = forward.x, fy = forward.y, fz = Math.abs(forward.y) > 0.995 ? forward.z || 0.1 : forward.z;
      if (l.positionX) {
        l.positionX.setValueAtTime(position.x, t); l.positionY.setValueAtTime(position.y, t); l.positionZ.setValueAtTime(position.z, t);
        l.forwardX.setValueAtTime(fx, t); l.forwardY.setValueAtTime(fy, t); l.forwardZ.setValueAtTime(fz, t);
        l.upX.setValueAtTime(0, t); l.upY.setValueAtTime(1, t); l.upZ.setValueAtTime(0, t);
      } else {
        const old = l as unknown as { setPosition(x: number, y: number, z: number): void; setOrientation(...n: number[]): void };
        old.setPosition(position.x, position.y, position.z);
        old.setOrientation(fx, fy, fz, 0, 1, 0);
      }
      voices.follow();
    },
    setMuffle(m) {
      if (m.underwater !== undefined) explicitUnder = m.underwater;
      if (m.lowHealth !== undefined) explicitLow = m.lowHealth;
      muffle();
    },
    setHrtf(on) { voices.hrtf = on; },
    preload: async (g) => { await loading; await preload(g); },
    stats() {
      return {
        state: ctx?.state ?? 'locked', voices: voices.count, loops: voices.loopCount, playing: voices.playing(),
        music: music.state, track: music.trackId, musicLevel: music.level(), decks: music.deckCount,
        beds: ambience.active(), decodedMB: bank.memory() / 1048576,
      };
    },
    get context() { return ctx; },
    dispose() {
      disposed = true;
      clearInterval(timer);
      window.removeEventListener('pointerdown', gesture);
      window.removeEventListener('keydown', gesture);
      document.removeEventListener('visibilitychange', visibility);
      music.set('none');
      void ctx?.close();
      ctx = null; buses = null; voices.buses = null;
    },
  };
}
