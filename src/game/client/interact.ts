/** What the character could use right now: people, chests, notes, waystones, a fallen friend. */
import type { LText } from '../../core/contracts';
import { INTERACTS } from '../../data/realm';
import { NPC_LIST } from '../../data/story';
import { T } from '../../data/defs';
import { check, npcVisible } from '../sim/cond';
import { resolveSpot, type SimEnv } from '../sim/env';
import { wrap, yawOf } from '../sim/math';
import { used } from '../sim/story';
import type { PlayerState, SimState } from '../sim/types';

export interface Offer { kind: 'npc' | 'object' | 'revive'; id: string; text: LText; hold: number; x: number; y: number; z: number; height: number }

export function findOffer(s: SimState, p: PlayerState, env: SimEnv, camYaw: number): Offer | null {
  if (p.life !== 'alive' || p.dialogue || p.shop) return null;
  let best: Offer | null = null, bs = Infinity;
  const consider = (o: Offer, r: number) => {
    const dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz); if (d > r || Math.abs(o.y - p.y) > 2.6) return;
    const a = Math.min(Math.abs(wrap(yawOf(dx, dz) - p.yaw)), Math.abs(wrap(yawOf(dx, dz) - camYaw))); if (d > 1 && a > 1.5) return;
    const score = d + a * 1.2 - (o.kind === 'revive' ? 5 : 0); if (score < bs) { bs = score; best = o; }
  };
  for (const q of Object.values(s.players)) if (q.id !== p.id && q.life === 'downed') consider({ kind: 'revive', id: q.id, text: T(`${q.name} felsegítése`, `Help ${q.name} up`), hold: 3, x: q.x, y: q.y, z: q.z, height: 0.6 }, 3);
  if (s.arena.active) return best;
  for (const n of NPC_LIST) {
    if (!!n.spot.interior !== p.inside) continue; const at = resolveSpot(env, n.spot);
    if (Math.abs(at.x - p.x) > 4 || Math.abs(at.z - p.z) > 4 || !npcVisible(n, p, s.hours) || !n.entry.some((e) => check(e.if, p, s.hours))) continue;
    consider({ kind: 'npc', id: n.id, text: T(`Beszélgetés: ${n.name.hu}`, `Talk to ${n.name.en}`), hold: 0, x: at.x, y: at.y, z: at.z, height: 1.7 }, 2.9);
  }
  for (const i of INTERACTS) {
    if (!!i.spot.interior !== p.inside) continue; const at = resolveSpot(env, i.spot), r = i.radius ?? 2.4;
    if (Math.abs(at.x - p.x) > r + 1 || Math.abs(at.z - p.z) > r + 1 || (!i.repeat && used(p, i.id)) || !check(i.show, p, s.hours)) continue;
    consider({ kind: 'object', id: i.id, text: i.text, hold: i.hold ?? 0, x: at.x, y: at.y, z: at.z, height: 1 }, r + 0.4);
  }
  return best;
}
