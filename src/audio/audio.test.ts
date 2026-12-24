import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LOOP_IDS, MONSTER_SFX, SFX_IDS, VFX_SFX } from './ids';
import { BED_IDS, bedWeights, muffleHz, spotRules } from './mix';
import type { AudioManifest } from './types';
import type { PlaceId } from '../core/contracts';

const dir = 'public/assets/audio/';
const m = JSON.parse(readFileSync(dir + 'manifest.json', 'utf8')) as AudioManifest;
const places: (PlaceId | 'wild')[] = ['mereford', 'castle', 'whisperwood', 'caerVael', 'banditCamp', 'crypt', 'arena', 'lake', 'wild'];

describe('audio manifest', () => {
  it('has every one-shot and loop id', () => {
    expect([...SFX_IDS, ...LOOP_IDS].filter((id) => !m.sounds[id])).toEqual([]);
    const mapped = [...Object.values(VFX_SFX), ...Object.values(MONSTER_SFX).flatMap((v) => Object.values(v))];
    expect(mapped.filter((id) => !m.sounds[id])).toEqual([]);
  });
  it('has music for every state, every ambience bed and every random spot', () => {
    for (const s of ['menu', 'explore', 'village', 'forest', 'combat', 'boss', 'crypt', 'arena', 'victory'] as const)
      expect(m.music[s]?.length, s).toBeGreaterThan(0);
    expect(m.music.explore!.length).toBeGreaterThanOrEqual(2);
    for (const b of BED_IDS) expect(m.beds[b], b).toBeDefined();
    for (const place of places) for (const interior of [false, true]) for (const night of [0, 1])
      for (const r of spotRules({ place, night, rain: interior ? 0 : night, wind: night, interior })) expect(m.sounds[r.id], r.id).toBeDefined();
  });
  it('only refers to files that exist, within the 25 MB budget', () => {
    const files = [...Object.values(m.groups).map((g) => g!.file), ...Object.values(m.beds).map((b) => b.file), ...Object.values(m.music).flatMap((l) => l!.map((t) => t.file))];
    let bytes = 0;
    for (const f of files) { expect(existsSync(dir + f), f).toBe(true); bytes += readFileSync(dir + f).length; }
    expect(bytes).toBeLessThan(25e6);
  });
});

describe('mix rules', () => {
  it('keeps the crypt and the open air apart', () => {
    const crypt = bedWeights({ place: 'crypt', night: 0, rain: 1, wind: 1, interior: true });
    expect(crypt.crypt_drips).toBeGreaterThan(0);
    expect(crypt.rain + crypt.forest_day + crypt.storm_wind).toBe(0);
  });
  it('swaps day for night and hushes the birds in rain', () => {
    const day = bedWeights({ place: 'whisperwood', night: 0, rain: 0, wind: 0, interior: false });
    const night = bedWeights({ place: 'whisperwood', night: 1, rain: 0, wind: 0, interior: false });
    const wet = bedWeights({ place: 'whisperwood', night: 0, rain: 1, wind: 0, interior: false });
    expect(day.forest_day).toBeGreaterThan(day.forest_night);
    expect(night.forest_night).toBeGreaterThan(night.forest_day);
    expect(wet.forest_day).toBeLessThan(day.forest_day);
    expect(wet.rain).toBe(1);
  });
  it('muffles under water and, progressively, at low health', () => {
    expect(muffleHz(true, 0)).toBeLessThan(1000);
    expect(muffleHz(false, 0)).toBe(20000);
    expect(muffleHz(false, 0.5)).toBeLessThan(10000);
    expect(muffleHz(false, 1)).toBeCloseTo(1100, 0);
  });
});
