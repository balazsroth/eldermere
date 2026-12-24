/** Pure mixing rules (no Web Audio here, so they can be unit tested). */
import type { PlaceId } from '../core/contracts';

export const clamp01 = (v: number): number => (v > 0 ? (v < 1 ? v : 1) : 0);

/** Slider position 0..1 to linear gain: roughly even loudness steps. */
export const sliderGain = (v: number): number => Math.pow(clamp01(v), 1.7);

/** Web Audio 'inverse' distance model with rolloff 1. */
export const distanceGain = (d: number, ref: number): number => ref / Math.max(ref, d);

export interface AmbienceState { place: PlaceId | 'wild'; night: number; rain: number; wind: number; interior: boolean }

export const BED_IDS = [
  'lake', 'forest_day', 'forest_night', 'village', 'ruins_wind', 'crypt_drips', 'crypt_drone', 'rain', 'storm_wind', 'castle',
] as const;
export type BedId = (typeof BED_IDS)[number];

type PlaceKey = PlaceId | 'wild';
type Table = Partial<Record<PlaceKey, number>>;

const DAY_LIFE: Table = { whisperwood: 1, wild: 0.7, banditCamp: 0.55, arena: 0.35, caerVael: 0.25, mereford: 0.3, lake: 0.25, castle: 0.12, crypt: 0.2 };
const NIGHT_LIFE: Table = { whisperwood: 1, wild: 0.85, banditCamp: 0.7, arena: 0.55, caerVael: 0.45, mereford: 0.5, lake: 0.55, castle: 0.25, crypt: 0.4 };
const SHORE: Table = { lake: 1, mereford: 0.6, castle: 0.2, wild: 0.08 };
const RUINS: Table = { caerVael: 1, arena: 0.6, castle: 0.35, crypt: 0.45, banditCamp: 0.15, wild: 0.18, lake: 0.12 };

export function bedWeights(s: AmbienceState): Record<BedId, number> {
  const w: Record<BedId, number> = {
    lake: 0, forest_day: 0, forest_night: 0, village: 0, ruins_wind: 0,
    crypt_drips: 0, crypt_drone: 0, rain: 0, storm_wind: 0, castle: 0,
  };
  const night = clamp01(s.night), rain = clamp01(s.rain), wind = clamp01(s.wind);
  if (s.interior) {
    if (s.place === 'castle') {
      w.castle = 1;
      w.rain = rain * 0.18;
      w.storm_wind = clamp01((wind - 0.5) * 2) * 0.2;
    } else {
      w.crypt_drips = 1;
      w.crypt_drone = 1;
    }
    return w;
  }
  const at = (t: Table) => t[s.place] ?? 0;
  const quiet = 1 - rain * 0.8;
  w.forest_day = at(DAY_LIFE) * (1 - night) * quiet;
  w.forest_night = at(NIGHT_LIFE) * night * quiet;
  w.lake = at(SHORE);
  w.village = s.place === 'mereford' ? (1 - night * 0.75) * (1 - rain * 0.6) : 0;
  w.castle = s.place === 'castle' ? 0.55 : 0;
  w.ruins_wind = clamp01(at(RUINS) * (0.55 + wind * 0.7));
  w.rain = rain;
  w.storm_wind = clamp01((wind - 0.3) / 0.6);
  return w;
}

export interface SpotRule {
  id: string;
  /** Mean seconds between occurrences. */
  every: number;
  /** Metres from the listener. */
  near: number; far: number;
  volume: number;
}

/** Random one-shots that belong to the current surroundings. */
export function spotRules(s: AmbienceState): SpotRule[] {
  const out: SpotRule[] = [];
  const add = (id: string, every: number, near: number, far: number, volume = 1) => out.push({ id, every, near, far, volume });
  const night = clamp01(s.night), day = 1 - night, dry = 1 - clamp01(s.rain);
  if (s.interior) {
    if (s.place === 'castle') add('amb_creak', 16, 6, 20, 0.6);
    else { add('amb_drip', 3.5, 2, 14, 0.8); add('amb_rumble', 28, 10, 30); add('amb_moan', 45, 14, 30, 0.6); add('amb_chain', 55, 8, 24, 0.5); }
    return out;
  }
  const woods = s.place === 'whisperwood' ? 1 : s.place === 'wild' || s.place === 'banditCamp' ? 0.6 : 0.3;
  if (day > 0.5 && dry > 0.6) add('amb_bird', 5 / woods, 8, 30, 0.8);
  if (night > 0.5 && dry > 0.6 && s.place !== 'mereford') add('amb_owl', 30 / woods, 18, 45);
  if (night > 0.6 && (s.place === 'whisperwood' || s.place === 'wild' || s.place === 'banditCamp')) add('amb_wolf_far', 70, 60, 90);
  if (s.place === 'caerVael' || s.place === 'castle' || s.place === 'banditCamp' || s.place === 'arena') add('amb_crow', day > 0.5 ? 18 : 60, 10, 35, 0.8);
  if (s.place === 'caerVael' && night > 0.5) add('amb_whisper', 35, 4, 15, 0.5);
  if (s.place === 'mereford') {
    if (day > 0.5) { add('amb_dog', 40, 25, 60, 0.7); add('amb_chicken', 14, 8, 28, 0.6); add('amb_hammer', 22, 20, 40, 0.7); }
    else add('amb_creak', 18, 6, 18, 0.7);
  }
  if (s.place === 'lake' || s.place === 'mereford') add('amb_plop', 14, 6, 25, 0.7);
  if (night > 0.7 && (s.place === 'lake' || s.place === 'mereford' || s.place === 'castle')) add('amb_drowned_bell', 75, 70, 110);
  if (s.rain > 0.5 && s.wind > 0.45) add('amb_thunder', 22, 30, 80);
  return out;
}

export function reverbFor(place: PlaceId | 'wild', interior: boolean): { kind: 'crypt' | 'castle'; wet: number } {
  if (interior) return place === 'castle' ? { kind: 'castle', wet: 0.42 } : { kind: 'crypt', wet: 0.6 };
  if (place === 'castle') return { kind: 'castle', wet: 0.14 };
  if (place === 'arena') return { kind: 'castle', wet: 0.16 };
  if (place === 'caerVael') return { kind: 'castle', wet: 0.08 };
  return { kind: 'castle', wet: 0 };
}

/** Low-pass cut-off for world sounds. 0 = no filtering needed. */
export function muffleHz(underwater: boolean, lowHealth: number, base = 20000): number {
  if (underwater) return 650;
  const k = clamp01(lowHealth);
  return k <= 0 ? base : base * Math.pow(1100 / base, k);
}
