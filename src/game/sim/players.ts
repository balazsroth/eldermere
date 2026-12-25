import { CLASS_DEFS } from '../../data/classes';
import { DOWNED_TIME, HOUR_SECONDS, isNight, RESPAWN_DELAY, REVIVE_TIME } from '../../data/balance';
import { FLAG_PROPS } from '../../data/realm';
import { spot } from '../../data/spots';
import { alive, hostile, pvpOn } from './combat';
import { T } from '../../data/defs';
import { stepAuras } from './effects';
import { resolveSpot, surface } from './env';
import { statsOf, weaponModels } from './loadout';
import { giveItem, newProgress } from './progress';
import { monsterDef } from '../../data/monsters';
import { nearestWaystone, refreshQuests } from './story';
import type { Sim } from './sim';
import { dropStatus, has } from './status';
import type { Id, PlayerState, SimCommand } from './types';
import { MV } from './types';

export const MAX_PLAYERS = 4;

export function joinPlayer(S: Sim, c: Extract<SimCommand, { t: 'join' }>): void {
  const old = S.s.players[c.id];
  if (old) { old.name = c.profile.name; return; }
  if (S.players.length >= MAX_PLAYERS) return;
  const prog = c.prog ? structuredClone(c.prog) : newProgress(c.profile.classId), a = c.at ?? resolveSpot(S.env, spot('start'));
  const p: PlayerState = {
    id: c.id, name: c.profile.name, classId: c.profile.classId, appearance: c.profile.appearance,
    x: a.x, y: a.y, z: a.z, yaw: a.yaw, pitch: 0, vx: 0, vy: 0, vz: 0, mv: MV.grounded, inside: c.at?.inside ?? false,
    level: prog.level, hp: 1, hpMax: 1, res: 0, resMax: 100, absorb: 0, life: 'alive', lifeAt: S.now, statuses: [], staff: c.profile.classId === 'wizard' ? prog.staff : null, main: 'none', off: 'none',
    team: 0, combatUntil: -1, cds: {}, ack: 0, dialogue: null, shop: null, prog, rev: 1, mem: {},
  };
  Object.assign(p, apart(S, p.id, p.x, p.y, p.z, p.inside)); S.s.players[p.id] = p;
  refreshStats(S, p); p.hp = p.hpMax; p.res = CLASS_DEFS[p.classId].resource.start;
  for (const f of FLAG_PROPS) if (prog.flags[f.flag] && S.s.props[f.prop] !== f.state) { S.s.props[f.prop] = f.state; S.emit({ t: 'prop', id: f.prop, state: f.state }); }
  S.emit({ t: 'joined', id: p.id });
  refreshQuests(S, p);
}
export function leavePlayer(S: Sim, p: PlayerState): void {
  delete S.s.players[p.id];
  for (const m of S.monsters) { delete m.mind.threat[p.id]; if (m.target === p.id) m.target = null; if (m.owner === p.id) delete S.s.monsters[m.id]; }
  for (const d of Object.values(S.s.drops)) if (d.owner === p.id) delete S.s.drops[d.id];
  S.emit({ t: 'left', id: p.id, name: p.name });
}
export function movePlayer(_S: Sim | null, p: PlayerState, c: Extract<SimCommand, { t: 'move' }>): void {
  p.x = c.x; p.y = c.y; p.z = c.z; p.yaw = c.yaw; p.pitch = c.pitch; p.vx = c.vx; p.vy = c.vy; p.vz = c.vz; p.mv = c.mv;
}
/** After anything that changes numbers: level, gear, talents, staff, arena. */
export function refreshStats(S: Sim, p: PlayerState): void {
  const st = statsOf(p, pvpOn(S)), f = p.hpMax > 1 ? p.hp / p.hpMax : 1;
  p.hpMax = st.hpMax; p.hp = p.life === 'alive' ? Math.max(1, Math.round(f * p.hpMax)) : 0;
  p.resMax = CLASS_DEFS[p.classId].resource.max; p.level = p.prog.level;
  const w = weaponModels(p); p.main = w.main; p.off = w.off;
}

export function stepPlayers(S: Sim, dt: number): void {
  for (const p of S.players) {
    if (p.life === 'downed' && S.now - p.lifeAt > DOWNED_TIME) { p.life = 'dead'; p.lifeAt = S.now; }
    if (p.life === 'downed' && !S.players.some((q) => q !== p && alive(q))) { p.life = 'dead'; p.lifeAt = S.now; }
    if (!alive(p)) continue;
    const st = statsOf(p, pvpOn(S)), r = CLASS_DEFS[p.classId].resource, fight = p.combatUntil > S.now;
    let regen = fight ? r.regen : r.regenIdle;
    if (p.appearance.race === 'elf' && (isNight(S.s.hours) || p.y > -100 && Math.hypot(p.x + 310, p.z + 90) < 130)) regen *= 1.3;
    p.res = Math.max(0, Math.min(p.resMax, p.res + regen * (regen > 0 ? 1 + st.resRegen : 1) * dt));
    if (!fight && p.hp < p.hpMax) p.hp = Math.min(p.hpMax, p.hp + p.hpMax * 0.02 * dt);
    if (S.s.tick % 3 === 0) stepAuras(S, p);
    if (p.absorb > 0 && !has(p, 'absorb')) p.absorb = 0;
    if (S.s.tick % 900 === 0) for (const k of Object.keys(p.mem)) if (/^(react|step|smite):/.test(k) && p.mem[k]! < S.now) delete p.mem[k];
  }
  void HOUR_SECONDS;
}

export function downPlayer(S: Sim, p: PlayerState, by: Id): void {
  p.hp = 0; p.statuses = []; p.dialogue = null; p.shop = null; p.lifeAt = S.now;
  const mates = S.players.some((q) => q !== p && alive(q)) && !S.s.arena.active;
  // Nobody has to face the same great foe for ever: after each defeat its blows weigh a tenth less
  // (down to four tenths) and it takes 5% more damage.
  // For the King the village lights candles; the others one simply begins to know.
  for (const id of new Set(S.monsters.filter((m) => hostile(m) && m.target && m.inside === p.inside && Math.hypot(m.x - p.x, m.z - p.z) < 60 && (monsterDef(m.def).elite || monsterDef(m.def).boss)).map((m) => m.def))) { p.mem[`known:${id}`] = Math.min(6, (p.mem[`known:${id}`] ?? 0) + 1); if (id === 'drownedKing') p.mem.candles = p.mem[`known:${id}`]!; else p.mem.lesson = 1; }
  p.life = mates ? 'downed' : 'dead';
  if (!S.s.arena.active) { p.prog = { ...p.prog, deaths: p.prog.deaths + 1 }; p.rev++; }
  S.emit(p.life === 'downed' ? { t: 'downed', id: p.id } : { t: 'death', id: p.id, by });
  for (const m of S.monsters) { delete m.mind.threat[p.id]; if (m.target === p.id) m.target = null; }
}
export function revivePlayer(S: Sim, p: PlayerState, part: number, by: Id | null): void {
  p.life = 'alive'; p.lifeAt = S.now; p.hp = Math.round(p.hpMax * part); p.mem.untouchable = S.now + 2; delete p.mem.reviving;
  S.emit({ t: 'revived', id: p.id, by });
}
/** Sent repeatedly while the helper holds the key; every call adds a little. */
export function revive(S: Sim, p: PlayerState, target: Id): void {
  const q = S.s.players[target];
  if (!alive(p) || !q || q.life !== 'downed' || Math.hypot(q.x - p.x, q.z - p.z) > 3.5) return;
  const last = q.mem.reviveAt ?? -9, dt = Math.min(0.25, S.now - last);
  q.mem.reviving = (last < S.now - 0.6 ? 0 : q.mem.reviving ?? 0) + dt * (p.prog.talents.c_notoday ? 2 : 1); q.mem.reviveAt = S.now; q.lifeAt += dt;
  if (q.mem.reviving >= REVIVE_TIME) revivePlayer(S, q, 0.45, p.id);
}
const CANDLE = [
  T('Amíg nem voltál magadnál, valaki gyertyát gyújtott érted. A Király ütései ezután könnyebbek.', 'While you were out, someone lit a candle for you. The King’s blows will weigh less now.'),
  T('Két gyertya ég érted odafent. Pipkin esküszik, hogy önköltségi áron adta őket.', 'Two candles burn for you up there. Pipkin swears he sold them at cost.'),
  T('Három gyertya. Odile sosem imádkozik, ő állítólag csak a meleg miatt ül mellettük.', 'Three candles. Odile never prays; she claims to sit beside them for the warmth.'),
  T('Négy gyertya, és több már nem fér az ablakba. Eldermere veled tart.', 'Four candles, and the window holds no more. Eldermere is with you.'),
];
export function respawnPlayer(S: Sim, p: PlayerState): void {
  if (alive(p) || S.s.arena.active || (p.life === 'dead' && S.now - p.lifeAt < RESPAWN_DELAY - 0.5)) return;
  p.life = 'alive'; p.lifeAt = S.now; p.hp = p.hpMax; p.res = CLASS_DEFS[p.classId].resource.start; p.combatUntil = -1; p.mem.untouchable = S.now + 3;
  const w = nearestWaystone(S, p);
  place(S, p, w.x, w.y, w.z, w.yaw, w.inside, true);
  // Sister Amabel does not let anyone go back with empty flasks.
  const have = p.prog.items.reduce((n, i) => n + (i.def === 'potion_health' ? i.count : 0), 0); if (have < 3) { giveItem(S, p, 'potion_health', 3 - have, {}, true); S.emit({ t: 'info', to: p.id, text: T('Amabel nővér újratöltötte a gyógyitalaidat. Nem kérdezett semmit.', 'Sister Amabel has refilled your healing potions. She asked no questions.') }); }
  if (p.mem.lesson) { delete p.mem.lesson; S.emit({ t: 'info', to: p.id, text: T('Most már ismered a mozdulatait. Legközelebb kevésbé fáj.', 'You know its moves now. Next time it will hurt less.') }); }
  if ((p.mem.candles ?? 0) > (p.mem.candlesTold ?? 0)) { p.mem.candlesTold = p.mem.candles!; if (p.mem.candles! <= CANDLE.length) S.emit({ t: 'info', to: p.id, text: CANDLE[Math.min(CANDLE.length, p.mem.candles!) - 1]! }); }
  S.emit({ t: 'revived', id: p.id, by: null });
}
/** The nearest free standing place around a point, so that companions who arrive together do not stand inside each other. */
export function apart(S: Sim, id: Id, x: number, y: number, z: number, inside: boolean): { x: number; y: number; z: number } {
  const free = (ax: number, az: number) => !S.players.some((q) => q.id !== id && q.inside === inside && Math.abs(q.y - y) < 3 && Math.hypot(q.x - ax, q.z - az) < 0.95);
  if (free(x, z)) return { x, y, z };
  for (const r of [1.2, 1.9, 2.8]) for (let i = 0; i < 8; i++) {
    const a = (i * 3 * Math.PI) / 4 + r, ax = x + Math.sin(a) * r, az = z + Math.cos(a) * r; if (!free(ax, az) || !S.env.clear(x, y + 0.8, z, ax, y + 0.8, az, 0.35)) continue;
    const f = S.env.floor(ax, az, y + 0.6); if (f !== null && Math.abs(f - y) < 0.7 && f > surface(S.env, f) - 0.6) return { x: ax, y: f, z: az };
  }
  return { x, y, z };
}
export function place(S: Sim, p: PlayerState, x: number, y: number, z: number, yaw: number, inside: boolean, fade: boolean): void {
  if (!S.s.arena.active) ({ x, y, z } = apart(S, p.id, x, y, z, inside));
  p.x = x; p.y = y; p.z = z; p.yaw = yaw; p.inside = inside; p.vx = p.vy = p.vz = 0;
  for (const m of S.monsters) if (m.target === p.id && Math.hypot(m.x - x, m.z - z) + Math.abs(m.y - y) > 60) { delete m.mind.threat[p.id]; m.target = null; }
  S.emit({ t: 'teleport', to: p.id, x, y, z, yaw, inside, fade });
  dropStatus(S, p, 'grabbed');
}
