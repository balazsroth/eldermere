/** Fights between players: best of five, the same body and gear for everyone, its own damage numbers. */
import { ARENA } from '../../data/balance';
import { CLASS_DEFS } from '../../data/classes';
import { spot, type SpotId } from '../../data/spots';
import { alive } from './combat';
import { resolveSpot } from './env';
import { place, refreshStats } from './players';
import type { Sim } from './sim';
import type { ArenaState, Id, PlayerState } from './types';

const CORNERS: SpotId[] = ['arena_a', 'arena_b', 'arena_c', 'arena_d'];
export function setTeam(S: Sim, p: PlayerState, team: 0 | 1 | 2): void { if (!S.s.arena.active) p.team = team; }
const announce = (S: Sim): void => { const a = S.s.arena; S.emit({ t: 'arena', phase: a.phase, round: a.round, winner: a.winner, winnerId: a.winnerId }); };

export function arenaCommand(S: Sim, op: 'start' | 'stop', mode: 'teams' | 'ffa'): void {
  const a = S.s.arena;
  if (op === 'stop') { if (a.active) leave(S); return; }
  if (a.active || S.players.length < 2) return;
  Object.assign(a, { active: true, mode, round: 0, scores: [0, 0], wins: {}, winner: 0, winnerId: null, back: {} });
  S.s.monsters = {}; S.s.attacks = {}; S.s.zones = {}; S.s.pending = []; for (const s of Object.values(S.s.spawners)) { s.alive = false; s.ids = []; }
  S.players.forEach((p, i) => {
    a.back[p.id] = { x: p.x, y: p.y, z: p.z, hp: p.life === 'alive' ? p.hp / p.hpMax : 1, res: p.res }; a.wins[p.id] = 0;
    if (mode === 'teams' && p.team === 0) p.team = ((i % 2) + 1) as 1 | 2;
    if (mode === 'ffa') p.team = 0;
  });
  // Everyone on one side is no fight.
  if (mode === 'teams' && new Set(S.players.map((p) => p.team)).size < 2) S.players.forEach((p, i) => { p.team = ((i % 2) + 1) as 1 | 2; });
  round(S);
}
function round(S: Sim): void {
  const a = S.s.arena; a.round++; a.phase = 'countdown'; a.until = S.now + ARENA.countdown; a.winner = 0; a.winnerId = null;
  S.s.zones = {}; S.s.pending = []; S.s.casts = {}; S.s.monsters = {};
  const seat = { 1: 0, 2: 0 } as Record<number, number>;
  S.players.forEach((p, i) => {
    const s = resolveSpot(S.env, spot(CORNERS[a.mode === 'teams' ? p.team - 1 : i % 4]!)), n = a.mode === 'teams' ? seat[p.team]!++ : 0;
    p.life = 'alive'; p.statuses = []; p.cds = {}; p.absorb = 0; p.mem = p.mem.away ? { guardAt: -1, away: 1 } : { guardAt: -1 }; p.dialogue = null; p.shop = null;
    refreshStats(S, p); p.hp = p.hpMax; p.res = CLASS_DEFS[p.classId].resource.start;
    place(S, p, s.x + n * 2.5 * Math.cos(s.yaw), s.y, s.z + n * 2.5 * Math.sin(s.yaw), s.yaw, false, a.round === 1);
  });
  announce(S);
}
/** Best of five is decided (or the rounds are used up). */
export const matchOver = (a: Pick<ArenaState, 'scores' | 'round'>): boolean => Math.max(...a.scores) >= Math.ceil(ARENA.rounds / 2) || a.round >= ARENA.rounds + 2;
export function stepArena(S: Sim): void {
  const a = S.s.arena;
  if (!a.active) return;
  if (S.players.length < 2) { leave(S); return; }
  if (a.phase === 'countdown') { if (S.now >= a.until) { a.phase = 'fight'; a.until = S.now + ARENA.roundTime; announce(S); } return; }
  if (a.phase === 'fight') {
    const up = S.players.filter((p) => alive(p) && !p.mem.away), sides = new Set(up.map((p) => (a.mode === 'teams' ? String(p.team) : p.id)));
    // Nobody may leave the sand.
    if (sides.size > 1 && S.now < a.until) return;
    let side: string | null = sides.size === 1 ? [...sides][0]! : null;
    if (sides.size > 1) { const sum: Record<string, number> = {}; for (const p of up) { const k = a.mode === 'teams' ? String(p.team) : p.id; sum[k] = (sum[k] ?? 0) + p.hp / p.hpMax; } side = Object.entries(sum).sort((x, y) => y[1] - x[1])[0]![0]; }
    if (side !== null) {
      if (a.mode === 'teams') { const t = Number(side) as 1 | 2; a.scores[t - 1]++; a.winner = t; } else { a.wins[side] = (a.wins[side] ?? 0) + 1; a.winnerId = side; const order = Object.values(a.wins).sort((x, y) => y - x); a.scores = [order[0] ?? 0, order[1] ?? 0]; }
    }
    a.phase = 'end'; a.until = S.now + (matchOver(a) ? ARENA.resultTime : ARENA.breakTime); announce(S); return;
  }
  if (a.phase === 'end' && S.now >= a.until) { if (matchOver(a)) leave(S); else round(S); }
}
function leave(S: Sim): void {
  const a = S.s.arena; a.active = false; a.phase = 'lobby'; S.s.zones = {}; S.s.monsters = {}; S.s.pending = [];
  for (const p of S.players) {
    const b = a.back[p.id]; p.life = 'alive'; p.statuses = []; p.cds = {}; p.absorb = 0; p.mem = p.mem.away ? { away: 1 } : {}; p.combatUntil = -1; p.team = 0;
    refreshStats(S, p); p.hp = Math.max(1, Math.round(p.hpMax * (b?.hp ?? 1))); p.res = b?.res ?? p.resMax;
    if (b) place(S, p, b.x, b.y, b.z, p.yaw, false, true);
  }
  announce(S);
}
export const arenaWinner = (S: Sim): Id | null => S.s.arena.winnerId;
