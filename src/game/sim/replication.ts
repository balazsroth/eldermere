/**
 * What a guest gets to see, and as little of it as possible. One `Replicator` per guest remembers what it has sent;
 * `diff` returns only fields that changed since. Patches must arrive complete and in order (a reliable, ordered
 * channel); after a lost connection start again with a new Replicator and `emptyState`.
 */
import type { DropState, Id, MonsterState, PlayerState, SimState } from './types';

/** Fields of the state that are neither entities nor private to the host. */
const WORLD = ['hours', 'clock', 'weather', 'props', 'arena'] as const;
/** Written by the owner of a character; never sent back to it. */
const OWNED = new Set(['x', 'y', 'z', 'yaw', 'pitch', 'vx', 'vy', 'vz', 'mv']);
/** Only the owner needs these. */
const PRIVATE = new Set(['prog', 'rev', 'mem', 'cds', 'ack', 'dialogue', 'shop']);
/** Creatures farther away than this from the guest are left out. */
export const INTEREST = 190;

type Bag = Record<string, unknown>;
/** Changed fields per entity; `null` = gone. */
export type Entities = Record<Id, Bag | null>;
export interface Patch { tick: number; time: number; w?: Bag; p?: Entities; m?: Entities; z?: Entities; d?: Entities; a?: Entities }
const GROUPS = [['p', 'players'], ['m', 'monsters'], ['z', 'zones'], ['d', 'drops'], ['a', 'attacks']] as const;

const STEP: Record<string, number> = { x: 100, y: 100, z: 100, yaw: 500, pitch: 200, vx: 20, vy: 20, vz: 20, res: 10, hp: 10, absorb: 10, hours: 200 };
const round = (k: string, v: unknown): unknown => (typeof v === 'number' && STEP[k] ? Math.round(v * STEP[k]) / STEP[k] : v);

export class Replicator {
  /** Last sent value per entity and field; objects as text. */ private sent = new Map<string, Map<string, unknown>>();
  constructor(readonly id: Id) {}

  private fields(key: string, now: Bag, skip: (k: string) => boolean): Bag | null {
    let old = this.sent.get(key); const out: Bag = {}; let any = false;
    if (!old) { this.sent.set(key, (old = new Map())); any = true; }
    for (const k in now) {
      if (skip(k)) continue; const v = round(k, now[k]);
      // Large saved part of a character: its revision number tells whether it changed.
      const mark = k === 'prog' ? now.rev : v !== null && typeof v === 'object' ? JSON.stringify(v) : v;
      if (old.has(k) && old.get(k) === mark) continue; old.set(k, mark); out[k] = v; any = true;
    }
    return any ? out : null;
  }
  /** Changes since the last call. Cheap when nothing happens. */
  diff(s: SimState): Patch {
    const patch: Patch = { tick: s.tick, time: s.time }, me = s.players[this.id], alive = new Set<string>();
    const world: Bag = {}; for (const k of WORLD) world[k] = s[k]; const w = this.fields('w', world, () => false); if (w && Object.keys(w).length) patch.w = w; alive.add('w');
    for (const [short, name] of GROUPS) {
      const all = s[name] as unknown as Record<Id, Bag>, out: Entities = {};
      for (const id in all) {
        const e = all[id]!, mine = id === this.id;
        if (short === 'd' && (e as unknown as DropState).owner !== this.id) continue;
        if (short === 'm' && me && !this.near(e as unknown as MonsterState, me, this.sent.has(`m:${id}`))) continue;
        const key = `${short}:${id}`, first = !this.sent.has(key); alive.add(key);
        const f = this.fields(key, e, short === 'p' ? (k) => (mine ? !first && OWNED.has(k) : PRIVATE.has(k)) : short === 'm' ? (k) => k === 'mind' || k === 'dmg' : () => false);
        if (f) out[id] = f;
      }
      for (const key of this.sent.keys()) if (key.startsWith(`${short}:`) && !alive.has(key)) { out[key.slice(2)] = null; this.sent.delete(key); }
      if (Object.keys(out).length) patch[short] = out;
    }
    return patch;
  }
  private near(m: MonsterState, p: PlayerState, known: boolean): boolean { return m.inside === p.inside && Math.hypot(m.x - p.x, m.z - p.z) < INTEREST + (known ? 25 : 0); }
}

const BLANK_PLAYER = { prog: { level: 1, xp: 0, gold: 0, points: 0, items: [], equipped: {}, talents: {}, quests: {}, tracked: null, flags: {}, places: [], staff: 'ember', uid: 1, kills: 0, deaths: 0 }, rev: 0, mem: {}, cds: {}, ack: 0, dialogue: null, shop: null };
/** Changes `s` in place. */
export function applyPatch(s: SimState, patch: Patch): void {
  s.tick = patch.tick; s.time = patch.time; if (patch.w) Object.assign(s, patch.w);
  for (const [short, name] of GROUPS) {
    const g = patch[short]; if (!g) continue; const all = s[name] as unknown as Record<Id, Bag>;
    for (const id in g) { const f = g[id]; if (!f) delete all[id]; else if (all[id]) Object.assign(all[id]!, f); else all[id] = short === 'p' ? { ...structuredClone(BLANK_PLAYER), ...f } : { ...f }; }
  }
}
