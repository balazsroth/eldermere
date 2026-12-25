/** Groups of monsters: they appear when a player comes near and are forgotten when everybody has left. */
import { PARTY, monsterHp } from '../../data/balance';
import type { SpawnDef } from '../../data/defs';
import { monsterDef } from '../../data/monsters';
import { QUEST_SPAWNS, SPAWNS } from '../../data/realm';
import { QUESTS } from '../../data/story';
import { alive, enemiesNear, strikeUnit } from './combat';
import { check, objectiveOpen } from './cond';
import { resolveSpot, surface } from './env';
import { statsOf } from './loadout';
import { addStatus } from './status';
import type { Sim } from './sim';
import type { MonsterMind, MonsterState, PlayerState } from './types';

const NEAR = 105, FAR = 150;

export function makeMonster(S: Sim, defId: string, level: number, x: number, y: number, z: number, yaw: number, group: string, owner: PlayerState | null = null): MonsterState {
  const d = monsterDef(defId), n = Math.max(1, S.players.length), hp = Math.round(monsterHp(d.hp, level) * (owner ? 1 : PARTY.hp(n, !!d.boss)));
  const mind: MonsterMind = { home: { x, y, z }, threat: {}, cd: {}, think: 0, mx: 0, mz: 0, speed: 0, face: null, slot: S.rng.range(-1, 1), path: null, pathAt: 0, goalX: 0, goalZ: 0, commit: 0, flags: {}, patrol: null, leash: d.leash, lost: 0, stuck: 0 };
  const m: MonsterState = {
    id: S.id(owner ? 'p' : 'm'), def: defId, level, side: owner ? 1 : 0, owner: owner?.id ?? null, until: 0, group, x, y, z, yaw, vx: 0, vz: 0, hp, hpMax: hp,
    poise: d.poise * (owner ? 1 : PARTY.poise(n)), poiseMax: d.poise * (owner ? 1 : PARTY.poise(n)), poiseAt: -9, mood: 'idle', moodAt: S.now, act: null, target: null, statuses: [], phase: 1, dmg: owner ? 1 : PARTY.dmg(n), inside: y < -100, mind,
  };
  S.s.monsters[m.id] = m; S.emit({ t: 'spawn', id: m.id });
  return m;
}

export function spawnGroup(S: Sim, g: SpawnDef, rise = false): MonsterState[] {
  const c = resolveSpot(S.env, g.spot), n = Math.max(1, S.players.length), out: MonsterState[] = [];
  let i = 0;
  const total = g.units.reduce((a, u) => a + u.n + Math.floor((u.perPlayer ?? 0) * (n - 1)), 0);
  for (const u of g.units) for (let k = 0; k < u.n + Math.floor((u.perPlayer ?? 0) * (n - 1)); k++, i++) {
    const w = (i / Math.max(1, total)) * Math.PI * 2 + S.rng.range(-0.3, 0.3), big = monsterDef(u.def).scale > 1.1 && total > 1 && i === 0;
    let x = c.x, z = c.z, y = c.y;
    for (let t = 0; t < 6; t++) {
      const r = big || g.radius === 0 ? 0 : g.radius * S.rng.range(0.45, 1) * (1 - t * 0.15);
      x = c.x + Math.cos(w + t) * r; z = c.z + Math.sin(w + t) * r;
      const f = S.env.floor(x, z, c.y + 2.5);
      if (f !== null && Math.abs(f - c.y) < 7 && (f > surface(S.env, f) - 0.7 || monsterDef(u.def).swims) && S.env.clear(x, f + 0.8, z, x + 0.02, f + 0.8, z, 0.4)) { y = f; break; }
    }
    const m = makeMonster(S, u.def, g.level, x, y, z, S.rng.range(-3, 3), g.id);
    if (g.leash) m.mind.leash = g.leash;
    if (g.dmg) m.dmg *= g.dmg;
    if (rise) { m.mood = 'rise'; m.moodAt = S.now; m.mind.flags.riseUntil = S.now + (m.def === 'drowned' ? 1.6 : 0.8) + i * 0.35; }
    out.push(m);
  }
  return out;
}

/** Someone has a task to hunt these, and the task has no encounter of its own. */
const wanted = (g: SpawnDef, players: PlayerState[]): boolean => players.some((p) => Object.entries(p.prog.quests).some(([id, log]) => log.state === 'active' && QUESTS.get(id)!.objectives.some((o) => o.kind === 'kill' && !o.spawn && !o.group && g.units.some((u) => o.target.includes(u.def)) && objectiveOpen(p, o.id))));
export function stepSpawns(S: Sim): void {
  // Fallen bodies stay for a while, summons go home.
  for (const m of S.monsters) {
    if (m.mood === 'dead' && S.now - m.moodAt > (monsterDef(m.def).boss ? 14 : 7)) delete S.s.monsters[m.id];
    else if (m.until && m.until <= S.now && m.mood !== 'dead') { S.emit({ t: 'death', id: m.id, by: null }); farewell(S, m); delete S.s.monsters[m.id]; }
  }
  if (!S.spawning || S.s.arena.active || S.s.tick % 15 !== 3) return;
  const players = S.players.filter((p) => p.life !== 'dead');
  for (const g of SPAWNS) {
    const sp = (S.s.spawners[g.id] ??= { alive: false, readyAt: 0, asked: false, ids: [] });
    const c = resolveSpot(S.env, g.spot), inside = !!g.spot.interior;
    let d = 1e9;
    for (const p of players) if (p.inside === inside) d = Math.min(d, Math.hypot(p.x - c.x, p.z - c.z));
    if (sp.alive) {
      const left = sp.ids.filter((id) => S.s.monsters[id] && S.s.monsters[id]!.mood !== 'dead');
      if (!left.length) { sp.alive = false; sp.asked = false; sp.readyAt = S.now + (g.respawn || 6); sp.ids = []; } else if (d > FAR && left.every((id) => !S.s.monsters[id]!.target)) { for (const id of left) delete S.s.monsters[id]; sp.alive = false; sp.ids = []; sp.readyAt = S.now; }
      continue;
    }
    if (d > (inside ? 60 : NEAR)) continue;
    const hunted = d < 70 && !QUEST_SPAWNS.has(g.id) && wanted(g, players);
    if (S.now < sp.readyAt - (hunted ? Math.max(0, g.respawn - 25) : 0)) continue;
    const quest = QUEST_SPAWNS.has(g.id), byObjective = quest && !g.id.startsWith('s4_') && g.id !== 'stone_wraiths';
    if (quest && !byObjective && !sp.asked) continue;
    if (!players.some((p) => check(g.show, p, S.s.hours))) continue;
    // Ordinary groups never pop up in front of someone's eyes.
    if (!quest && d < 38 && !inside && !hunted) continue;
    if (g.ambush && d > (hunted ? 24 : g.ambush)) continue;
    sp.ids = spawnGroup(S, g, !!g.ambush || (hunted && d < 38)).map((m) => m.id); sp.alive = true;
    if (quest && g.ambush) for (const id of sp.ids) { const m = S.s.monsters[id]!, near = players.filter(alive).sort((a, b) => Math.hypot(a.x - m.x, a.z - m.z) - Math.hypot(b.x - m.x, b.z - m.z))[0]; if (near) { m.mind.threat[near.id] = 1; m.target = near.id; } }
  }
}
/** A warlock's shade that is "bad at goodbyes": it bursts and scatters a curse. */
export function farewell(S: Sim, m: MonsterState): void {
  const p = m.owner ? S.s.players[m.owner] : undefined;
  if (m.def !== 'shade' || !p?.prog.talents.o_farewell) return;
  const power = statsOf(p, S.s.arena.active).power;
  S.emit({ t: 'effect', id: p.id, effect: 'farewell', target: null, x: m.x, y: m.y, z: m.z });
  for (const u of enemiesNear(S, p, m.x, m.z, 4.5, m.y)) { strikeUnit(S, p, u, { coef: 1.1, element: 'shadow', poise: 20, knock: 2, part: 'body', action: null, mods: {}, how: 'reaction', fromX: m.x, fromZ: m.z }); addStatus(S, u, { id: 'curse', dur: 12 }, p.id, power * 0.17); }
}
