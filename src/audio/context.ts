/** The Web Audio graph: buses, muffling filters, reverbs, safety clipper. */
import { muffleHz, sliderGain } from './mix';

export interface Buses {
  ctx: AudioContext;
  /** Positional and world effects (muffled under water / at low health). */
  sfx: GainNode;
  /** Ambience beds and spots. */
  amb: GainNode;
  /** Interface sounds: never filtered or reverberated. */
  ui: GainNode;
  /** Music decks connect here. */
  music: GainNode;
  setVolumes(v: { master: number; music: number; sfx: number; ambience: number }): void;
  setMuffle(underwater: boolean, lowHealth: number): void;
  setReverb(kind: 'crypt' | 'castle', wet: number): void;
  duck(amount: number, seconds: number): void;
  /** Node that feeds the reverb for a voice. */
  readonly reverbIn: GainNode;
}

/** Ramp from wherever the parameter is now. */
export function ramp(p: AudioParam, to: number, seconds: number, ctx: BaseAudioContext): void {
  const t = ctx.currentTime;
  const from = p.value;
  p.cancelScheduledValues(t);
  p.setValueAtTime(from, t);
  p.linearRampToValueAtTime(to, t + Math.max(0.012, seconds));
}

/** Synthetic room response: a few early reflections and a darkening exponential tail. */
function impulse(ctx: BaseAudioContext, seconds: number, decay: number, damp: number, early: number[]): AudioBuffer {
  const sr = ctx.sampleRate, n = Math.floor(seconds * sr);
  const buf = ctx.createBuffer(2, n, sr);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    let z = 0;
    const pre = Math.floor(0.012 * sr);
    for (let i = pre; i < n; i++) {
      const t = i / sr;
      const a = 1 - Math.min(0.96, damp * (0.25 + t / seconds)); // one pole low-pass that closes over time
      z += a * (rnd() - z);
      d[i] = z * Math.exp(-t * decay) * Math.min(1, (i - pre) / (0.02 * sr));
    }
    for (let k = 0; k < early.length; k++) {
      const i = Math.floor((early[k] + c * 0.0017 * (k + 1)) * sr);
      if (i < n) d[i] += (k % 2 ? -1 : 1) * 0.55 * Math.pow(0.8, k);
    }
  }
  return buf;
}

export function createBuses(ctx: AudioContext): Buses {
  const master = ctx.createGain();
  // Soft clipper: transparent below 0.8, rounds off stacked peaks. (A DynamicsCompressor would add make-up gain.)
  const clip = ctx.createWaveShaper();
  const curve = new Float32Array(2049);
  for (let i = 0; i < curve.length; i++) {
    const x = (i / 1024) - 1, a = Math.abs(x);
    curve[i] = Math.sign(x) * (a < 0.8 ? a : 0.8 + 0.18 * Math.tanh((a - 0.8) / 0.18));
  }
  clip.curve = curve;
  master.connect(clip).connect(ctx.destination);

  const filter = () => {
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 20000; f.Q.value = 0.5;
    return f;
  };
  const sfxVol = ctx.createGain(), ambVol = ctx.createGain(), musicVol = ctx.createGain(), uiVol = ctx.createGain();
  const sfx = ctx.createGain(), amb = ctx.createGain(), ui = ctx.createGain(), music = ctx.createGain();
  const worldFilter = filter(), musicFilter = filter(), duckGain = ctx.createGain();
  sfx.connect(sfxVol).connect(worldFilter);
  amb.connect(ambVol).connect(worldFilter);
  worldFilter.connect(master);
  music.connect(duckGain).connect(musicFilter).connect(musicVol).connect(master);
  ui.connect(uiVol).connect(master);

  const reverbIn = ctx.createGain();
  const wetGain = ctx.createGain();
  wetGain.gain.value = 0;
  wetGain.connect(sfxVol);
  let convolver: ConvolverNode | null = null;
  let convKind = '';
  let wetTarget = 0;
  const irs: Partial<Record<'crypt' | 'castle', AudioBuffer>> = {};
  let detach: ReturnType<typeof setTimeout> | undefined;
  let duckUntil = 0;

  return {
    ctx, sfx, amb, ui, music, reverbIn,
    setVolumes(v) {
      ramp(master.gain, sliderGain(v.master), 0.08, ctx);
      ramp(musicVol.gain, sliderGain(v.music), 0.08, ctx);
      ramp(sfxVol.gain, sliderGain(v.sfx), 0.08, ctx);
      ramp(uiVol.gain, sliderGain(v.sfx), 0.08, ctx);
      ramp(ambVol.gain, sliderGain(v.ambience), 0.08, ctx);
    },
    setMuffle(underwater, lowHealth) {
      const t = ctx.currentTime;
      worldFilter.frequency.setTargetAtTime(Math.min(muffleHz(underwater, lowHealth), ctx.sampleRate / 2), t, 0.12);
      musicFilter.frequency.setTargetAtTime(Math.min(underwater ? 1300 : muffleHz(false, lowHealth * 0.75), ctx.sampleRate / 2), t, 0.25);
    },
    setReverb(kind, wet) {
      if (wet === wetTarget && (wet === 0 || kind === convKind)) return;
      wetTarget = wet;
      if (wet > 0) {
        clearTimeout(detach);
        if (kind !== convKind || !convolver) {
          irs[kind] ??= kind === 'crypt'
            ? impulse(ctx, 3.2, 2.1, 0.72, [0.019, 0.031, 0.047, 0.071, 0.102])
            : impulse(ctx, 2.0, 3.2, 0.6, [0.014, 0.027, 0.043, 0.059]);
          const old = convolver;
          const c = ctx.createConvolver();
          c.buffer = irs[kind]!;
          if (old) { reverbIn.disconnect(); old.disconnect(); }
          reverbIn.connect(c); c.connect(wetGain);
          convolver = c; convKind = kind;
        }
        ramp(wetGain.gain, wet, 1.2, ctx);
      } else {
        ramp(wetGain.gain, 0, 1.2, ctx);
        clearTimeout(detach);
        detach = setTimeout(() => {
          // Convolution is the most expensive node: take it out of the graph outdoors.
          if (wetTarget === 0 && convolver) { reverbIn.disconnect(); convolver.disconnect(); convolver = null; convKind = ''; }
        }, 1600);
      }
    },
    duck(amount, seconds) {
      const t = ctx.currentTime;
      const level = 1 - Math.min(0.85, amount);
      if (t < duckUntil && duckGain.gain.value < level) return;
      duckUntil = t + seconds;
      duckGain.gain.cancelScheduledValues(t);
      duckGain.gain.setValueAtTime(duckGain.gain.value, t);
      duckGain.gain.linearRampToValueAtTime(level, t + 0.15);
      duckGain.gain.setValueAtTime(level, t + Math.max(0.2, seconds));
      duckGain.gain.linearRampToValueAtTime(1, t + seconds + 1.4);
    },
  };
}
