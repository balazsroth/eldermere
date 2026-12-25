import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Lessons, type LessonLine, type LessonState } from '../src/game/client/lessons';

const store = new Map<string, string>(), heard: ((e: KeyboardEvent) => void)[] = [];
beforeEach(() => {
  store.clear(); heard.length = 0; vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
  vi.stubGlobal('addEventListener', (_: string, f: never) => heard.push(f)); vi.stubGlobal('removeEventListener', (_: string, f: never) => { const i = heard.indexOf(f); if (i >= 0) heard.splice(i, 1); });
});
const base: LessonState = { now: 0, quiet: false, walked: 0, danger: false, hit: false, dodged: false, locked: false, hurt: false, drank: false, staffs: 0, swapped: false, pad: false, keys: { forward: 'KeyW', left: 'KeyA', back: 'KeyS', right: 'KeyD', attack: 'Mouse0', dodge: 'KeyC', lock: 'Tab', potion: 'KeyQ' } };
describe('first steps', () => {
  it('names one key at a time, in the order of need, and never again', () => {
    let line: LessonLine | null = null; const s = { ...base }, l = new Lessons((x) => { line = x; }), at = (more: Partial<LessonState>) => { Object.assign(s, more); l.update(s); return line?.id ?? null; };
    expect(at({ now: 2 })).toBe('move'); expect(line!.keys).toEqual(['KeyW', 'KeyA', 'KeyS', 'KeyD']); expect(at({ now: 4, walked: 9 })).toBeNull(); expect(at({ now: 9 })).toBeNull();
    expect(at({ now: 10, danger: true })).toBe('attack'); expect(at({ now: 11, hurt: true })).toBeNull(); expect(at({ now: 11.1 })).toBe('heal'); expect(at({ now: 12, drank: true, hurt: false })).toBeNull();
    expect(at({ now: 20 })).toBe('attack'); expect(at({ now: 21, hit: true })).toBeNull(); expect(at({ now: 23 })).toBe('dodge'); expect(at({ now: 37 })).toBeNull(); expect(at({ now: 39 })).toBe('lock');
    expect(at({ now: 40, quiet: true })).toBeNull(); expect(at({ now: 41, quiet: false })).toBe('lock'); expect(at({ now: 42, locked: true })).toBeNull(); expect(at({ now: 50, danger: false })).toBeNull();
    s.keys = { ...s.keys, staff: 'KeyG' }; expect(at({ now: 60, staffs: 2 })).toBe('staff'); expect(at({ now: 62, swapped: true })).toBeNull(); expect(heard.length).toBe(0);
    const again = new Lessons((x) => { line = x; }); again.update({ ...base, now: 5 }); expect(line).toBeNull();
  });
  it('one key puts them all away', () => {
    let line: LessonLine | null = null; const l = new Lessons((x) => { line = x; }); l.update({ ...base, now: 2 }); expect(line).not.toBeNull(); heard[0]!({ code: 'KeyH', target: null } as never); expect(line).toBeNull(); l.update({ ...base, now: 9, danger: true }); expect(line).toBeNull();
  });
});
