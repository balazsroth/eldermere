/** Quests, conversations, things to touch, travel. */
import type { PlaceId } from '../../core/contracts';
import type { GameEffect } from '../../data/defs';
import { T } from '../../data/defs';
import { INTERACT, STONE_ORDER, TRAVEL } from '../../data/realm';
import { spot } from '../../data/spots';
import { LORE, NPCS, OBJECTIVES, QUEST_LIST, QUESTS } from '../../data/story';
import { alive } from './combat';
import { check, objectiveDone, objectiveOpen, openChoices } from './cond';
import { resolveSpot } from './env';
import { change, giveItem, grantXp, openChest, removeItem, stepDrops } from './progress';
import { place } from './players';
import type { Sim } from './sim';
import type { MonsterState, PlayerState } from './types';

const bump = (p: PlayerState, quest: string, obj: string, n: number): void => change(p, (g) => { const q = g.quests[quest]!; q.obj[obj] = (q.obj[obj] ?? 0) + n; });

// ------------------------------------------------------------------ quests
export function startQuest(S: Sim, p: PlayerState, id: string): void {
  const q = QUESTS.get(id);
  if (!q || p.prog.quests[id]) return;
  change(p, (g) => { g.quests[id] = { state: 'active', obj: {} }; if (q.main || !g.tracked || g.quests[g.tracked]?.state === 'done') g.tracked = id; });
  S.emit({ t: 'quest', to: p.id, quest: id, kind: 'start' });
  for (const e of q.onStart ?? []) apply(S, p, e);
}
/** Main chapters begin by themselves as soon as their condition holds. */
export function refreshQuests(S: Sim, p: PlayerState): void {
  for (const q of QUEST_LIST) if (q.auto && !p.prog.quests[q.id] && check(q.requires, p, S.s.hours)) startQuest(S, p, q.id);
}
export function advance(S: Sim, p: PlayerState, id: string, n = 1): void {
  const o = OBJECTIVES.get(id);
  if (!o || !objectiveOpen(p, id)) return;
  bump(p, o.quest.id, id, Math.min(n, o.def.count - (p.prog.quests[o.quest.id]!.obj[id] ?? 0)));
  if (!objectiveDone(p, id)) { S.emit({ t: 'quest', to: p.id, quest: o.quest.id, kind: 'progress', obj: id }); return; }
  S.emit({ t: 'quest', to: p.id, quest: o.quest.id, kind: 'objective', obj: id });
  for (const e of o.def.onDone ?? []) apply(S, p, e);
  if (o.quest.objectives.every((x) => objectiveDone(p, x.id))) finish(S, p, o.quest.id);
}
function finish(S: Sim, p: PlayerState, id: string): void {
  const q = QUESTS.get(id)!;
  change(p, (g) => { g.quests[id]!.state = 'done'; g.gold += q.rewards.gold; });
  S.emit({ t: 'quest', to: p.id, quest: id, kind: 'done' });
  for (const r of q.rewards.items) giveItem(S, p, r.id, 1, { rarity: r.rarity, level: Math.max(q.level, p.prog.level) });
  // Late rewards are still worth something, but a quest is meant for its level.
  grantXp(S, p, q.rewards.xp);
  for (const e of q.onDone ?? []) apply(S, p, e);
  change(p, (g) => { if (g.tracked === id) g.tracked = QUEST_LIST.find((x) => g.quests[x.id]?.state === 'active' && x.main)?.id ?? QUEST_LIST.find((x) => g.quests[x.id]?.state === 'active')?.id ?? null; });
  refreshQuests(S, p);
  change(p, (g) => { const t = g.tracked; if (!t || g.quests[t]?.state !== 'active') g.tracked = QUEST_LIST.find((x) => g.quests[x.id]?.state === 'active' && x.main)?.id ?? null; });
}
/** Progress is shared: everyone in the game who has the same task open is credited. */
export function credit(S: Sim, kind: 'kill' | 'interact' | 'reach' | 'flag', target: string, group = ''): void {
  for (const p of S.players) for (const [qid, log] of Object.entries(p.prog.quests)) {
    if (log.state !== 'active') continue;
    for (const o of QUESTS.get(qid)?.objectives ?? []) if (o.kind === kind && o.target.includes(target) && (!o.group || o.group === group) && objectiveOpen(p, o.id)) advance(S, p, o.id);
  }
}
export const creditKill = (S: Sim, m: MonsterState): void => credit(S, 'kill', m.def, m.group);

// ------------------------------------------------------------------ effects of story data
export function apply(S: Sim, p: PlayerState, e: GameEffect): void {
  switch (e.do) {
    case 'startQuest': startQuest(S, p, e.quest); break;
    // Talking is done together: companions with the same task open need not repeat the conversation.
    case 'objective': for (const q of S.players) advance(S, q, e.id); break;
    case 'flag': change(p, (g) => { if (e.value === false) delete g.flags[e.id]; else g.flags[e.id] = true; }); credit(S, 'flag', e.id); break;
    case 'item': giveItem(S, p, e.id, e.n ?? 1, { rarity: e.rarity, level: e.level }); break;
    case 'take': removeItem(p, e.id, e.n ?? 1); break;
    case 'gold': change(p, (g) => { g.gold = Math.max(0, g.gold + e.n); }); if (e.n > 0) S.emit({ t: 'gold', to: p.id, n: e.n }); break;
    case 'xp': grantXp(S, p, e.n); break;
    case 'shop': p.shop = e.id; p.dialogue = null; break;
    case 'heal': p.hp = p.hpMax; p.res = Math.max(p.res, p.resMax * (p.classId === 'warrior' ? 0.2 : 1)); break;
    case 'spawn': (S.s.spawners[e.group] ??= { alive: false, readyAt: 0, asked: false, ids: [] }).asked = true; break;
    case 'prop': S.s.props[e.id] = e.state; S.emit({ t: 'prop', id: e.id, state: e.state }); S.nav.reset(); break;
    case 'say': S.emit({ t: 'say', who: e.who, text: e.text, seconds: e.seconds }); break;
    // Only a lone player may move the clock; in company the world goes its own way.
    case 'time': if (S.players.length === 1 || p.id === S.players[0]?.id) S.s.hours = e.hours; break;
    case 'weather': S.s.weather = e.w; S.s.weatherUntil = S.now + 300; break;
    case 'teleport': { const a = resolveSpot(S.env, e.to); place(S, p, a.x, a.y, a.z, a.yaw, !!e.to.interior, true); break; }
    case 'cinematic': S.emit({ t: 'cinematic', id: e.id }); break;
    case 'sfx': S.emit({ t: 'sfx', id: e.id, x: p.x, y: p.y, z: p.z }); break;
  }
}

// ------------------------------------------------------------------ conversations
export function talk(S: Sim, p: PlayerState, id: string): void {
  const n = NPCS.get(id);
  if (!n || !alive(p) || !check(n.show, p, S.s.hours)) return;
  const at = resolveSpot(S.env, n.spot);
  if (Math.hypot(at.x - p.x, at.z - p.z) > 7) return;
  if (S.monsters.some((m) => m.target === p.id && m.mood !== 'dead' && Math.hypot(m.x - p.x, m.z - p.z) < 14)) { S.emit({ t: 'info', to: p.id, text: T('Előbb a kardok, aztán a szavak.', 'Swords first, words after.'), warn: true }); return; }
  const e = n.entry.find((x) => check(x.if, p, S.s.hours));
  if (!e) return;
  enter(S, p, id, e.node);
}
function enter(S: Sim, p: PlayerState, npc: string, node: string): void {
  p.dialogue = { npc, node }; p.shop = null;
  for (const e of NPCS.get(npc)!.nodes[node]!.effects ?? []) apply(S, p, e);
}
export function choose(S: Sim, p: PlayerState, choice: string): void {
  if (!p.dialogue) return;
  const { npc, node } = p.dialogue, n = NPCS.get(npc)?.nodes[node], c = n && openChoices(n, p, S.s.hours).find((x) => x.id === choice);
  if (!c) return;
  p.dialogue = null;
  for (const e of c.effects ?? []) apply(S, p, e);
  if (c.to && !p.shop) enter(S, p, npc, c.to);
}

// ------------------------------------------------------------------ things to touch
export const used = (p: Pick<PlayerState, 'prog'>, id: string): boolean => !!p.prog.flags[`i:${id}`];
export function interact(S: Sim, p: PlayerState, id: string): void {
  const d = INTERACT.get(id);
  if (!d || !alive(p) || !check(d.show, p, S.s.hours) || (!d.repeat && used(p, id))) return;
  const at = resolveSpot(S.env, d.spot);
  if (Math.hypot(at.x - p.x, at.z - p.z) > (d.radius ?? 2.4) + 2.5) return;
  if (!check(d.if, p, S.s.hours)) { if (d.deny) S.emit({ t: 'info', to: p.id, text: d.deny }); return; }
  if (!d.repeat) change(p, (g) => { g.flags[`i:${id}`] = true; });
  if (d.prop && (d.kind === 'object' || d.kind === 'chest')) { const state = d.kind === 'chest' ? 'open' as const : 'active' as const; S.s.props[d.prop] = state; S.emit({ t: 'prop', id: d.prop, state }); }
  if (d.kind === 'chest') { openChest(S, p, d.tier ?? 1); S.emit({ t: 'chest', to: p.id, id }); }
  if (d.kind === 'lore' && d.lore && LORE.has(d.lore)) { if (!p.prog.flags[d.lore]) { change(p, (g) => { g.flags[d.lore!] = true; }); grantXp(S, p, 12 + p.prog.level * 4); } S.emit({ t: 'lore', to: p.id, id: d.lore }); }
  if (d.kind === 'travel') discover(S, p, TRAVEL.find((t) => t.id === id)!.place);
  if (STONE_ORDER.includes(id)) stone(S, p, id);
  // Shared tasks: a lamp lit by one is lit for all.
  if (d.kind === 'object' && !d.repeat) for (const q of S.players) if (q !== p && !used(q, id) && check(d.if, q, S.s.hours)) change(q, (g) => { g.flags[`i:${id}`] = true; });
  credit(S, 'interact', id);
  for (const e of d.effects ?? []) apply(S, p, e);
}
/** The four standing stones: right order opens the way, wrong order wakes the wraiths. */
function stone(S: Sim, p: PlayerState, id: string): void {
  const next = p.mem.stone ?? 0;
  S.emit({ t: 'sfx', id: 'shrine_activate', x: p.x, y: p.y, z: p.z });
  if (STONE_ORDER[next] === id) {
    p.mem.stone = next + 1;
    if (next + 1 === STONE_ORDER.length) { p.mem.stone = 0; apply(S, p, { do: 'flag', id: 'stones_solved' }); S.emit({ t: 'sfx', id: 'seal_obtain', x: p.x, y: p.y, z: p.z }); }
    return;
  }
  p.mem.stone = 0;
  for (const s of STONE_ORDER) { S.s.props[s] = 'idle'; S.emit({ t: 'prop', id: s, state: 'idle' }); }
  S.emit({ t: 'info', to: p.id, text: T('A kövek elfordulnak. Valami más viszont odafigyel.', 'The stones turn away. Something else, however, is paying attention.'), warn: true });
  apply(S, p, { do: 'spawn', group: 'stone_wraiths' });
}

// ------------------------------------------------------------------ travel
export function discover(S: Sim, p: PlayerState, id: PlaceId): void {
  if (p.prog.places.includes(id)) return;
  change(p, (g) => { g.places.push(id); });
  S.emit({ t: 'place', to: p.id, place: id });
  grantXp(S, p, 20 + p.prog.level * 5);
}
export function travel(S: Sim, p: PlayerState, id: PlaceId): void {
  const t = TRAVEL.find((x) => x.place === id);
  if (!t || !alive(p) || !p.prog.places.includes(id) || S.s.arena.active) return;
  if (p.combatUntil > S.now) { S.emit({ t: 'info', to: p.id, text: T('Harc közben nem lehet utazni.', 'You cannot travel while fighting.'), warn: true }); return; }
  const w = resolveSpot(S.env, spot(t.spot));
  place(S, p, w.x + 1.2, w.y, w.z + 1.2, w.yaw, false, true);
}
export function nearestWaystone(S: Sim, p: PlayerState): { x: number; y: number; z: number; yaw: number; inside: boolean } {
  if (p.inside) { const w = resolveSpot(S.env, spot(objectiveOpen(p, 'm8_king') ? 'king_entry' : 'crypt_in')); return { ...w, inside: true }; }
  let best = resolveSpot(S.env, spot('respawn_mereford')), bd = 1e9;
  for (const t of TRAVEL) if (p.prog.places.includes(t.place) || t.place === 'mereford') { const w = resolveSpot(S.env, spot(t.spot)), d = Math.hypot(w.x - p.x, w.z - p.z); if (d < bd) { bd = d; best = w; } }
  return { x: best.x + 1, y: best.y, z: best.z + 1, yaw: best.yaw, inside: false };
}

export function stepStory(S: Sim): void {
  if (S.s.tick % 6 === 0) stepDrops(S);
  if (S.s.tick % 10 !== 0 || S.s.arena.active) return;
  for (const p of S.players) {
    if (!alive(p)) continue;
    if (!p.inside) for (const pl of S.env.places) if (!p.prog.places.includes(pl.id) && Math.hypot(pl.x - p.x, pl.z - p.z) < pl.radius * (pl.id === 'lake' ? 0.92 : 0.8)) discover(S, p, pl.id);
    for (const [qid, log] of Object.entries(p.prog.quests)) if (log.state === 'active') for (const o of QUESTS.get(qid)?.objectives ?? []) if (o.kind === 'reach' && o.at && objectiveOpen(p, o.id)) {
      const a = resolveSpot(S.env, o.at); if (Math.hypot(a.x - p.x, a.z - p.z) < (o.radius ?? 10) && Math.abs(a.y - p.y) < 30) credit(S, 'reach', o.target[0]!);
    }
    if (p.dialogue) { const n = NPCS.get(p.dialogue.npc)!, a = resolveSpot(S.env, n.spot); if (Math.hypot(a.x - p.x, a.z - p.z) > 9) p.dialogue = null; }
  }
  const due = S.s.script.filter((x) => x.at <= S.now);
  if (due.length) { S.s.script = S.s.script.filter((x) => x.at > S.now); for (const x of due) { const p = x.player ? S.s.players[x.player] : S.players[0]; if (p) apply(S, p, x.effect); } }
}

