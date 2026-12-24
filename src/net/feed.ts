/**
 * What the host sends to one guest. The `Replicator` of the simulation finds out what changed; positions of bodies the
 * guest already knows are taken out of its patch and travel on the fast road, everything else goes on the reliable one.
 */
import { Replicator, type Entities } from '../game/sim/replication';
import type { MonsterState, PlayerState, SimEvent, SimState } from '../game/sim/types';
import type { Msg } from './channel';
import { fits, NUMBERS, writeBodies } from './motion';

const POSE = { p: ['x', 'y', 'z', 'yaw', 'pitch', 'vx', 'vy', 'vz', 'mv'], m: ['x', 'y', 'z', 'yaw', 'vx', 'vz'] } as const;
/** Ticks a body is repeated after its last change, and how many resting ones are refreshed per tick. */
const REPEAT = 6, REFRESH = 2, MOST = 120;
/** Only for show: may be dropped when a guest cannot keep up. */
const SHOW = new Set<SimEvent['t']>(['damage', 'avoid', 'heal', 'status', 'pulse', 'effect', 'sfx', 'swap', 'potion', 'reaction', 'howl', 'stagger']);
/** The guest answers with this number in every movement packet, so the host knows from which side of a teleport it speaks. */
export const nextWarp = (w: number): number => (w + 1) & 255;

export class Feed {
  private rep: Replicator; private nums = new Map<string, number>(); private used = new Set<number>(); private hot = new Map<string, number>(); private next = 0; private turn = 0; private events: SimEvent[] = []; private split = false; private first = true;
  constructor(readonly id: string, public warp = 0) { this.rep = new Replicator(id); }
  /** Events of a tick, before `build`. */
  hear(events: readonly SimEvent[]): void {
    for (const e of events) { if (e.to && e.to !== this.id) continue; if (e.t === 'teleport') this.warp = nextWarp(this.warp); this.events.push(e); }
    if (this.events.length > 900) this.events = this.events.filter((e) => !SHOW.has(e.t)).slice(-900);
  }
  /** The reliable part since the last call; null when there is nothing to say. `split`: bodies go another way. */
  build(s: SimState, split: boolean): Msg | null {
    const patch = this.rep.diff(s), fresh: Record<string, number> = {}; let news = false;
    for (const g of ['p', 'm'] as const) {
      const all = (g === 'p' ? s.players : s.monsters) as Record<string, PlayerState | MonsterState>; let list: Entities | undefined = patch[g];
      if (this.split && !split) { // Back to one road: nobody may stay where a lost packet left him.
        list = patch[g] = { ...list }; for (const key of this.nums.keys()) if (key[0] === g && key !== `p:${this.id}`) { const id = key.slice(2), e = all[id]; if (e && list[id] !== null) list[id] = { ...list[id], ...Object.fromEntries(POSE[g].map((k) => [k, (e as unknown as Record<string, unknown>)[k]])) }; }
      }
      if (!list) continue;
      for (const id in list) {
        const key = `${g}:${id}`, f = list[id]; if (!f) { this.used.delete(this.nums.get(key) ?? -1); this.nums.delete(key); this.hot.delete(key); continue; }
        if (!this.nums.has(key)) { do this.next = (this.next + 1) & NUMBERS; while (this.used.has(this.next)); this.nums.set(key, this.next); this.used.add(this.next); fresh[key] = this.next; news = true; if (split) this.hot.set(key, REPEAT); continue; }
        if (!split || !fits(all[id]!)) continue;
        let moved = false; for (const k of POSE[g]) if (k in f) { delete f[k]; moved = true; }
        if (moved) { this.hot.set(key, REPEAT); if (!Object.keys(f).length) delete list[id]; }
      }
      if (!Object.keys(list).length) delete patch[g];
    }
    this.split = split; const { tick, time: _t, ...rest } = patch, any = news || this.events.length > 0 || Object.keys(rest).length > 0; if (!any && split) return null;
    const m: Msg = { k: 't', n: tick }; if (split) m.s = 1; if (Object.keys(rest).length) m.p = rest; if (news) m.i = fresh; if (this.events.length) m.e = this.events;
    if (this.first) { this.first = false; m.f = 1; m.q = this.warp; } this.events = []; return m;
  }
  /** The fast part: always something, because it also carries the time. `at`: better positions than the state has. */
  bodies(s: SimState, at: Record<string, Partial<PlayerState>> = {}): Uint8Array {
    const list: Parameters<typeof writeBodies>[1] = [], add = (key: string, n: number): void => { const id = key.slice(2), q = key[0] === 'p' ? s.players[id] : undefined, p = q && at[id] ? { ...q, ...at[id] } : q, m = p ? undefined : s.monsters[id], e = p ?? m; if (e && id !== this.id && fits(e)) list.push(p ? { n, p } : { n, m }); };
    for (const [key, left] of this.hot) { if (list.length < MOST) add(key, this.nums.get(key)!); if (left <= 1) this.hot.delete(key); else this.hot.set(key, left - 1); }
    const rest = [...this.nums.keys()]; for (let i = 0; i < REFRESH && rest.length; i++) { const key = rest[this.turn++ % rest.length]!; if (!this.hot.has(key)) add(key, this.nums.get(key)!); }
    return writeBodies(s.tick, list);
  }
}
