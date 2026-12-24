import { statusDef } from '../../data/statuses';
import type { StatusApply, StatusId } from '../../data/defs';
import { monsterDef } from '../../data/monsters';
import { dotTick } from './combat';
import type { Sim } from './sim';
import type { Id, MonsterState, PlayerState, Status } from './types';

export type Unit = PlayerState | MonsterState;
export const isPlayer = (u: Unit): u is PlayerState => 'classId' in u;
export const getStatus = (u: Unit, id: StatusId): Status | undefined => u.statuses.find((s) => s.id === id);
export const has = (u: Unit, id: StatusId): boolean => u.statuses.some((s) => s.id === id);
export const anyOf = (u: Unit, ...ids: StatusId[]): boolean => u.statuses.some((s) => ids.includes(s.id));
/** Unable to act: frozen, stunned or lifted. */
export const helpless = (u: Unit): boolean => anyOf(u, 'frozen', 'stun', 'lifted');
export const rooted = (u: Unit): boolean => anyOf(u, 'root', 'webbed', 'grabbed');

/** Adds or refreshes a status. `power` is damage or healing per tick and stack. Returns false when resisted. */
export function addStatus(S: Sim, u: Unit, a: StatusApply, src: Id, power = 0): boolean {
  if (a.chance !== undefined && !S.rng.chance(a.chance)) return false;
  const def = statusDef(a.id);
  let dur = a.dur;
  if (def.bad) {
    if (isPlayer(u)) {
      if (def.cc && has(u, 'unstoppable')) return false;
      if (S.s.arena.active && def.cc) { dur *= 0.5; if ((u.mem.ccUntil ?? 0) > S.now) return false; u.mem.ccUntil = S.now + dur + 2.5; }
      if (a.id === 'grabbed' && u.prog.equipped.feet && u.prog.items.some((i) => i.uid === u.prog.equipped.feet && i.def === 'u_dryboot')) return false;
    } else {
      const m = monsterDef(u.def);
      if (def.cc) {
        const f = u.mind.flags;
        if (m.cc <= 0.15) return false;
        // Every further lock on the same enemy within a short time is weaker.
        const fresh = (f.ccAt ?? -99) < S.now - 12; const k = fresh ? 1 : Math.max(0.25, (f.ccMul ?? 1) * 0.6);
        f.ccMul = k; f.ccAt = S.now; dur *= m.cc * k;
      }
      if (a.id === 'slow' && m.cc < 0.5) dur *= 0.6;
    }
  }
  const max = a.id === 'poison' && !isPlayer(u) && S.s.players[src]?.prog.talents.r_venom ? 8 : def.maxStacks;
  const old = getStatus(u, a.id);
  if (old) {
    old.stacks = Math.min(max, old.stacks + (a.stacks ?? 1)); old.until = Math.max(old.until, S.now + dur); old.power = Math.max(old.power, power); old.src = src;
  } else {
    u.statuses.push({ id: a.id, until: S.now + dur, stacks: Math.min(max, a.stacks ?? 1), src, power, next: S.now + (def.tick ?? 1) });
    S.emit({ t: 'status', dst: u.id, id: a.id, on: true, dur });
  }
  return true;
}
export function dropStatus(S: Sim, u: Unit, id: StatusId): boolean {
  const n = u.statuses.length;
  u.statuses = u.statuses.filter((s) => s.id !== id);
  if (u.statuses.length === n) return false;
  S.emit({ t: 'status', dst: u.id, id, on: false, dur: 0 });
  return true;
}
/** Uses up one stack; true when there was one. */
export function consume(S: Sim, u: Unit, id: StatusId): boolean {
  const s = getStatus(u, id);
  if (!s) return false;
  if (--s.stacks <= 0) dropStatus(S, u, id);
  return true;
}
export function cleanse(S: Sim, u: Unit): void { for (const s of [...u.statuses]) if (statusDef(s.id).bad) dropStatus(S, u, s.id); }

export function stepStatuses(S: Sim): void {
  for (const u of [...S.players, ...S.monsters]) {
    if (!u.statuses.length) continue;
    if (!isPlayer(u) && u.mood === 'dead') { u.statuses = []; continue; }
    for (const s of [...u.statuses]) {
      const def = statusDef(s.id);
      if (def.tick && s.power > 0) {
        let guard = 0;
        while (s.next <= S.now + 1e-6 && s.next <= s.until + 1e-6 && guard++ < 4 && u.statuses.includes(s)) {
          const src = S.s.players[s.src];
          s.next += s.id === 'curse' && src && has(src, 'nightPact') ? def.tick / 2 : def.tick;
          dotTick(S, u, s);
        }
      }
      if (s.until <= S.now && u.statuses.includes(s)) dropStatus(S, u, s.id);
    }
  }
}
