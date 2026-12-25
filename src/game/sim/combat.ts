/** Who hurts whom, and by how much. All damage in the game passes through this file. */
import type { StaffId, Element, StatusApply, ActionDef } from '../../data/defs';
import { ACTIONS, CLASS_DEFS } from '../../data/classes';
import { ARENA, armorReduction, BACKSTAB_ARC, isNight, levelFactor, monsterPower, STAGGER_BONUS } from '../../data/balance';
import { BOSS_DEATH } from '../../data/story/lines';
import { monsterAttack, monsterDef } from '../../data/monsters';
import { REACTIONS, statusDef } from '../../data/statuses';
import { runEffect } from './effects';
import { addZone } from './areas';
import { actionFor, owns, statsOf, uniquesOf } from './loadout';
import { clamp, inCone, inLine, lerp, wrap, yawOf } from './math';
import { change, creditKill, gainXp, rollLoot } from './progress';
import { downPlayer } from './players';
import type { Sim } from './sim';
import { addStatus, anyOf, consume, dropStatus, getStatus, has, helpless, isPlayer, type Unit } from './status';
import type { AttackState, CastRecord, HitPart, Id, MonsterState, PlayerState, Resolve, SimCommand, SimEventOf, Status } from './types';
import { MV } from './types';

type Cmd<K extends SimCommand['t']> = Extract<SimCommand, { t: K }>;
type How = SimEventOf<'damage'>['how'];
const talent = (p: PlayerState, id: string): boolean => (p.prog.talents[id] ?? 0) > 0;
const castKey = (id: Id, seq: number): string => `${id}#${seq}`;
/** Seconds a client has to answer an announced strike after it is over; then the host decides by position. */
const GRACE = 0.34;
export const pvpOn = (S: Sim): boolean => S.s.arena.active;
export const alive = (p: PlayerState): boolean => p.life === 'alive';
export const hostile = (m: MonsterState): boolean => m.side === 0 && m.mood !== 'dead';
export const inFight = (S: Sim, p: PlayerState): boolean => p.combatUntil > S.now;

/** Hostile targets of a player within a radius: monsters, and in the arena other fighters. */
export function enemiesNear(S: Sim, p: PlayerState, x: number, z: number, r: number, y?: number): Unit[] {
  const out: Unit[] = [];
  for (const m of S.monsters) if (hostile(m) && m.inside === p.inside && Math.hypot(m.x - x, m.z - z) <= r + monsterDef(m.def).radius && (y === undefined || Math.abs(m.y - y) < 5)) out.push(m);
  if (pvpOn(S) && S.s.arena.phase === 'fight') for (const q of S.players) if (q !== p && alive(q) && foes(S, p, q) && Math.hypot(q.x - x, q.z - z) <= r + 0.4) out.push(q);
  return out;
}
export const foes = (S: Sim, a: PlayerState, b: PlayerState): boolean => S.s.arena.active && a.id !== b.id && (S.s.arena.mode === 'ffa' || a.team === 0 || a.team !== b.team);
export const alliesNear = (S: Sim, p: PlayerState, r: number, self = true): PlayerState[] =>
  S.players.filter((q) => (q === p ? self : alive(q) && q.inside === p.inside && !foes(S, p, q) && Math.hypot(q.x - p.x, q.z - p.z) <= r));

// =================================================================== casting
export function startCast(S: Sim, p: PlayerState, c: Cmd<'cast'>): void {
  const no = (why: SimEventOf<'reject'>['why']) => { p.ack = c.seq; S.emit({ t: 'reject', to: p.id, seq: c.seq, why }); };
  if (!alive(p) || helpless(p) || p.dialogue) return no('state');
  if (!ACTIONS.has(c.action) || !owns(p, c.action)) return no('locked');
  if (S.s.arena.active && S.s.arena.phase !== 'fight') return no('state');
  const a = actionFor(p, c.action), pvp = pvpOn(S), st = statsOf(p, pvp);
  if ((pvp ? ARENA.level : p.level) < a.unlock) return no('locked');
  if ((p.cds[a.id] ?? 0) > S.now + 0.2) return no('cooldown');
  const flow = has(p, 'elderFlow'), mods: Record<string, number> = {};
  let cost = a.cost;
  if (cost > 0 && (flow || has(p, 'staffRhythm'))) cost = 0;
  if (a.slot === 'heavy' && has(p, 'nightPact')) cost *= 0.5;
  if (a.slot === 'heavy' && uniquesOf(p).has('u_unspoken')) { p.mem.unspoken = ((p.mem.unspoken ?? 0) + 1) % 5; if (p.mem.unspoken === 0) { cost = 0; mods.full = 1; } }
  if (p.classId === 'cleric' && has(p, 'daybreak') && talent(p, 'c_longday')) cost = 0;
  if (cost > p.res + 0.5) {
    if (p.classId === 'warlock' && talent(p, 'o_blood') && a.slot !== 'light' && p.hp > p.hpMax * 0.15) {
      const missing = cost - p.res; p.hp = Math.max(1, p.hp - (missing / 100) * p.hpMax * 0.5); cost = p.res;
    } else return no('resource');
  }
  p.res = Math.max(0, p.res - cost); p.ack = c.seq;
  if (a.cooldown > 0) p.cds[a.id] = S.now + a.cooldown * (1 - st.cdr) * (flow && a.slot !== 'ult' ? 0.4 : 1);

  // What the character carries into this action is fixed now, so that later changes cannot alter a flying arrow.
  const offensive = a.hits.some((h) => h.kind !== 'effect' && h.kind !== 'zone') || a.slot === 'light' || a.slot === 'heavy';
  if (offensive) {
    if (has(p, 'stealth')) { mods.stealth = 1; dropStatus(S, p, 'stealth'); }
    if (consume(S, p, 'opening')) mods.opening = 1;
    if (consume(S, p, 'lucky')) mods.lucky = 1;
    if (a.slot === 'heavy' && consume(S, p, 'riposte')) mods.riposte = 1;
    if (a.slot === 'heavy' && consume(S, p, 'empower')) mods.full = 1;
    if ((a.slot === 'light' || a.slot === 'heavy') && p.classId === 'ranger') {
      consume(S, p, 'steady');
      if (uniquesOf(p).has('u_ilvane')) { p.mem.arrows = ((p.mem.arrows ?? 0) + 1) % 4; if (p.mem.arrows === 0) mods.opening = 1; }
    }
    if (a.slot === 'light' && p.mem.wardens === 1) { mods.wardens = 1; p.mem.wardens = 0; }
    if (a.slot === 'light' && p.mem.dance === 1) { mods.dance = 1; p.mem.dance = 0; }
  }
  if (a.slot[0] === 'a' && uniquesOf(p).has('u_wardens')) p.mem.wardens = 1;
  if (p.classId === 'wizard' && a.slot !== 'defense' && a.slot !== 'race') {
    if (consume(S, p, 'staffRhythm')) mods.tempo = 1;
    if (talent(p, 'w_fourwords') && p.staff) {
      const k: Record<StaffId, string> = { ember: 'fw0', frost: 'fw1', storm: 'fw2', elder: 'fw3' };
      p.mem[k[p.staff]] = S.now;
      if (['fw0', 'fw1', 'fw2', 'fw3'].filter((q) => (p.mem[q] ?? -99) > S.now - 12).length >= 3) {
        for (const q of ['fw0', 'fw1', 'fw2', 'fw3']) p.mem[q] = -99;
        p.res = p.resMax;
        for (const id of ['em_ult', 'fr_ult', 'sm_ult', 'el_ult']) if (p.cds[id]) p.cds[id]! -= 20;
        S.emit({ t: 'effect', id: p.id, effect: 'fourwords', target: null, x: p.x, y: p.y, z: p.z });
      }
    }
  }
  const charge = mods.full || mods.riposte || has(p, 'volley') ? 1 : clamp(c.charge, 0, 1);
  const rec: CastRecord = { player: p.id, seq: c.seq, action: a.id, charge, at: S.now, used: {}, mods, target: c.target, px: c.point.x, py: c.point.y, pz: c.point.z, pvp };
  S.s.casts[castKey(p.id, c.seq)] = rec;
  a.hits.forEach((h, i) => { if (h.kind === 'zone' || h.kind === 'effect') S.s.pending.push({ at: S.now + h.at, player: p.id, seq: c.seq, hit: i }); });
  const { t: _t, ...rest } = c;
  S.emit({ t: 'cast', ...rest, charge });
}

/** Host-run parts of actions (areas, buffs, heals, summons) and housekeeping of old casts. */
export function stepCasts(S: Sim): void {
  if (S.s.pending.length) {
    const due = S.s.pending.filter((h) => h.at <= S.now + 1e-6);
    if (due.length) {
      S.s.pending = S.s.pending.filter((h) => h.at > S.now + 1e-6);
      for (const h of due) {
        const p = S.s.players[h.player], rec = S.s.casts[castKey(h.player, h.seq)];
        if (!p || !rec || !alive(p)) continue;
        const a = actionFor(p, rec.action), hit = a.hits[h.hit]!;
        if (hit.kind === 'effect') runEffect(S, p, hit.effect, rec);
        else if (hit.kind === 'zone') {
          let x = p.x, y = p.y, z = p.z;
          if (hit.where === 'aim') {
            const d = Math.hypot(rec.px - p.x, rec.pz - p.z), k = Math.min(1, (hit.range ?? 24) / Math.max(d, 0.01));
            x = p.x + (rec.px - p.x) * k; z = p.z + (rec.pz - p.z) * k; y = S.env.floor(x, z, rec.py + 0.5) ?? rec.py;
          } else if (hit.where === 'front') { x += Math.sin(p.yaw) * (hit.range ?? 3); z += Math.cos(p.yaw) * (hit.range ?? 3); }
          addZone(S, p, hit.zone, x, y, z, rec.mods);
        }
      }
    }
  }
  if (S.s.tick % 30 === 0) for (const [k, r] of Object.entries(S.s.casts)) if (r.at < S.now - 9) delete S.s.casts[k];
}

// =================================================================== player hits
export interface Strike {
  coef: number; element: Element; poise: number; knock?: number; status?: StatusApply[]; crit?: number; gain?: number;
  part: HitPart; action: ActionDef | null; mods: Record<string, number>; how: How; fromX: number; fromZ: number; noCrit?: boolean; full?: boolean;
}

export function applyHit(S: Sim, p: PlayerState, c: Cmd<'hit'>): void {
  const rec = S.s.casts[castKey(p.id, c.seq)];
  if (!rec) return;
  const a = actionFor(p, rec.action), h = a.hits[c.hit];
  if (!h || h.kind === 'zone' || h.kind === 'effect' || S.now - rec.at > 8) return;
  const dance = !!rec.mods.dance && h.kind === 'melee', volley = has(p, 'volley') || !!rec.mods.volley;
  const repeats = (h.kind === 'projectile' ? (h.count ?? 1) * (volley ? 3 : 1) + (h.bounce ?? 0) : 1) * (a.channel ? Math.ceil(a.channel.max / a.channel.tick) + 2 : 1);
  const range = h.kind === 'melee' ? h.range + (a.lunge?.dist ?? 0) + (a.motion?.dist ?? 0) + 5 : h.kind === 'projectile' ? h.speed * h.life * 1.3 + 12 : h.kind === 'bolt' ? h.range + (h.chain + 2) * h.hop + 6 : h.radius + (h.range ?? 0) + (a.motion?.dist ?? 0) + 8;
  const chargeMul = a.charge ? lerp(a.charge.min, a.charge.max, rec.charge) : 1;
  const max = h.kind === 'melee' ? (dance ? 6 : h.max) : 14;
  let n = 0, gained = 0;
  for (const t of c.targets) {
    if (n >= max) break;
    const u = (S.s.monsters[t.id] ?? S.s.players[t.id]) as Unit | undefined;
    if (!u || u.id === p.id || Math.hypot(u.x - p.x, u.z - p.z) > range) continue;
    if (isPlayer(u) ? !(foes(S, p, u) && alive(u) && S.s.arena.phase === 'fight') : !hostile(u)) continue;
    const uk = `${c.hit}:${t.id}`;
    if ((rec.used[uk] ?? 0) >= repeats) continue;
    rec.used[uk] = (rec.used[uk] ?? 0) + 1; n++;
    const strike: Strike = {
      coef: h.coef * chargeMul * clamp(t.scale, 0.05, 1.7), element: h.element, poise: h.poise * (a.charge ? lerp(0.7, 1.5, rec.charge) : 1) * Math.min(1, t.scale + 0.2), knock: (h.knock ?? 0) * t.scale,
      status: h.status, crit: h.crit, gain: gained < 3 ? h.gain : 0, part: t.part, action: a, mods: rec.mods, how: 'hit', fromX: h.kind === 'melee' || h.kind === 'nova' ? p.x : c.x, fromZ: h.kind === 'melee' || h.kind === 'nova' ? p.z : c.z, full: rec.charge > 0.95,
    };
    gained++;
    strikeUnit(S, p, u, strike);
  }
  if (!n) return;
  if (a.slot === 'heavy' && talent(p, 'w_thirst') && n >= 2 && !rec.mods.thirst) {
    rec.mods.thirst = 1; p.res = Math.min(p.resMax, p.res + a.cost);
    for (const id of Object.keys(p.cds)) p.cds[id]! -= 1.5;
  }
  if (a.id === 'c_heavy' && rec.charge > 0.95 && uniquesOf(p).has('u_clapper') && !rec.mods.rang) { rec.mods.rang = 1; addZone(S, p, 'bellRing', p.x, p.y, p.z, {}); }
}

export function strikeUnit(S: Sim, p: PlayerState, u: Unit, k: Strike): number { return isPlayer(u) ? strikePlayer(S, p, u, k) : strikeMonster(S, p, u, k); }

/** Damage before the target has its say, plus whether it was critical. */
function attackPower(S: Sim, p: PlayerState, u: Unit, k: Strike): { amount: number; crit: boolean } {
  const pvp = pvpOn(S), st = statsOf(p, pvp), a = k.action, un = uniquesOf(p);
  let m = 1 + (st.element[k.element] ?? 0), chance = st.crit + (k.crit ?? 0), sure = false;
  if (has(p, 'warcry')) m *= 1.2;
  if (!pvp && 'def' in u) m *= 1 + 0.05 * (p.mem[`known:${u.def}`] ?? 0);
  if (has(p, 'banner')) m *= 1.12;
  if (p.appearance.race === 'orc') m *= 1 + 0.3 * (1 - p.hp / p.hpMax);
  if (un.has('u_candle') && !pvp && (p.inside || isNight(S.s.hours))) m *= 1.12;
  if (has(p, 'moonsight')) chance += 0.2;
  if (k.mods.tempo) m *= 1.3;
  if (k.mods.wardens) m *= 1.4;
  if (k.mods.riposte) m *= 2;
  if (k.mods.opening || k.mods.lucky) sure = true;
  if (k.mods.stealth && talent(p, 'r_fromdark')) sure = true;
  const facing = isPlayer(u) ? u.yaw : u.yaw, behind = Math.abs(wrap(yawOf(k.fromX - u.x, k.fromZ - u.z) - facing)) > Math.PI - BACKSTAB_ARC || (!isPlayer(u) && (u.target !== p.id && u.mood !== 'attack' && !!k.mods.stealth));
  if (p.classId === 'rogue' && k.how === 'hit' && a) {
    if (a.tags?.includes('backstab')) m *= k.mods.stealth ? 4 : behind ? 3 : 1; else if (a.slot === 'light' || a.id === 'r_step') m *= k.mods.stealth ? 2.4 : behind ? 2 : 1;
    if (a.id === 'r_heavy' && talent(p, 'r_lastword') && u.hp < u.hpMax * 0.3) m *= 2;
    k.mods.behind = behind || k.mods.stealth ? 1 : 0;
  }
  if (k.part === 'head' && p.classId === 'ranger' && a) { if (a.tags?.includes('draw')) sure = true; else m *= 1.25; }
  if (has(u, 'vulnerable')) m *= 1.15;
  if (has(u, 'mark')) m *= 1.2;
  if (has(u, 'shock') && k.element === 'storm') m *= 1.15;
  if (a?.tags?.includes('smite') && !isPlayer(u) && monsterDef(u.def).undead) m *= 2;
  const crit = !k.noCrit && (sure || S.rng.chance(chance));
  if (crit) m *= st.critDmg;
  return { amount: st.power * k.coef * m * S.rng.range(0.94, 1.06), crit };
}

/** Everything a landed blow gives back to the one who struck. */
function afterHit(S: Sim, p: PlayerState, u: Unit, k: Strike, dealt: number, crit: boolean): void {
  const st = statsOf(p, pvpOn(S)), a = k.action, un = uniquesOf(p);
  p.combatUntil = Math.max(p.combatUntil, S.now + 6);
  if (k.gain) p.res = Math.min(p.resMax, p.res + k.gain);
  let leech = st.leech;
  if (has(p, 'bloodroar')) leech += 0.15;
  if (has(p, 'banner')) leech += 0.08;
  if (talent(p, 'k_blood') && p.res >= 70) leech += 0.08;
  if (a?.tags?.includes('drain')) leech += 0.7;
  if (leech > 0 && dealt > 0) heal(S, p, p, dealt * leech * (pvpOn(S) ? ARENA.lifesteal : 1), true);
  const power = st.power * (1 + (st.element[k.element] ?? 0));
  for (const s of k.status ?? []) addStatus(S, u, s.id === 'curse' && un.has('u_smallprint') ? { ...s, dur: s.dur * 1.3 } : s, p.id, (s.power ?? 0) * power);
  if (k.how !== 'hit' || !a) return;
  if (has(p, 'poisonBlades') && (a.slot === 'light' || a.slot === 'heavy' || a.tags?.includes('carriesPoison') || a.id === 'r_step')) poison(S, p, u, 1);
  if (k.mods.stealth && talent(p, 'r_fromdark')) addStatus(S, u, { id: 'stun', dur: 1.5 }, p.id);
  if (crit && un.has('u_midnight') && S.rng.chance(0.15)) addStatus(S, p, { id: 'stealth', dur: 1.5 }, p.id);
  if (k.part !== 'body' && talent(p, 'h_weak')) { p.res = Math.min(p.resMax, p.res + 15); const r = p.cds.h_burst ?? 0; if (r > S.now) p.cds.h_burst = S.now + (r - S.now) / 2; }
  if (a.id === 'r_step') p.mem[`step:${u.id}`] = S.now + 4;
  if (crit && talent(p, 'w_glass') && p.hp >= p.hpMax * 0.98 && (p.mem.woundedAt ?? -99) < S.now - 10) {
    const next = enemiesNear(S, p, u.x, u.z, 8).find((q) => q !== u);
    if (next) { S.emit({ t: 'effect', id: p.id, effect: 'arc', target: next.id, x: u.x, y: u.y + 1, z: u.z }); strikeUnit(S, p, next, { coef: k.coef * 0.5, element: k.element, poise: 6, part: 'body', action: null, mods: {}, how: 'reaction', fromX: u.x, fromZ: u.z, noCrit: true }); }
  }
  if (a.tags?.includes('smite')) {
    p.mem[`smite:${u.id}`] = S.now + 6;
    if (talent(p, 'c_docket') && !isPlayer(u) && monsterDef(u.def).undead) { p.res = Math.min(p.resMax, p.res + a.cost); if (p.cds.c_heal) p.cds.c_heal -= 2; }
  }
  if (a.id === 'c_heavy' && talent(p, 'c_verdict') && (p.mem[`smite:${u.id}`] ?? 0) > S.now) {
    delete p.mem[`smite:${u.id}`];
    S.emit({ t: 'effect', id: p.id, effect: 'smite', target: u.id, x: u.x, y: u.y, z: u.z });
    strikeUnit(S, p, u, { coef: 1.35, element: 'holy', poise: 20, part: 'body', action: ACTIONS.get('c_smite')!, mods: {}, how: 'reaction', fromX: p.x, fromZ: p.z });
  }
  if (a.tags?.includes('tearCurse')) {
    const c = getStatus(u, 'curse');
    if (c && c.src === p.id) {
      const left = Math.max(0, Math.ceil(c.until - S.now)) * c.power; dropStatus(S, u, 'curse');
      dealRaw(S, p, u, left, 'shadow', 'reaction');
    }
  }
  if (a.id.startsWith('o_l') && talent(p, 'o_fork') && has(u, 'curse')) {
    const next = enemiesNear(S, p, u.x, u.z, 11).find((q) => q !== u && has(q, 'curse'));
    if (next) { S.emit({ t: 'effect', id: p.id, effect: 'fork', target: next.id, x: u.x, y: u.y + 1, z: u.z }); strikeUnit(S, p, next, { coef: k.coef * 0.7, element: 'shadow', poise: 5, part: 'body', action: null, mods: {}, how: 'reaction', fromX: u.x, fromZ: u.z, gain: 3 }); }
  }
  react(S, p, u, k);
}

export function poison(S: Sim, p: PlayerState, u: Unit, stacks: number): void {
  const pow = statsOf(p, pvpOn(S)).power;
  addStatus(S, u, { id: 'poison', dur: 8, stacks }, p.id, pow * 0.055);
  const s = getStatus(u, 'poison');
  if (s && s.stacks >= 8 && talent(p, 'r_venom')) { const left = Math.ceil(s.until - S.now) * s.power * s.stacks; dropStatus(S, u, 'poison'); dealRaw(S, p, u, left, 'nature', 'reaction'); }
}

/** Fire on ice, storm on flame: the wizard's elements answer each other. */
function react(S: Sim, p: PlayerState, u: Unit, k: Strike): void {
  if (p.classId !== 'wizard' || !k.action) return;
  if (k.action.slot === 'heavy' && has(u, 'frozen') && talent(p, 'w_deepfreeze')) {
    dropStatus(S, u, 'frozen');
    S.emit({ t: 'reaction', dst: u.id, id: 'shatter', name: statusDef('frozen').name, x: u.x, y: u.y, z: u.z, radius: 4 });
    for (const q of enemiesNear(S, p, u.x, u.z, 4, u.y)) {
      if (q === u) strikeUnit(S, p, q, { coef: k.coef, element: 'frost', poise: 30, part: 'body', action: null, mods: {}, how: 'reaction', fromX: p.x, fromZ: p.z });
      else addStatus(S, q, { id: 'chill', dur: 5, stacks: 3 }, p.id);
    }
  }
  const chill = getStatus(u, 'chill');
  if (chill && chill.stacks >= 5) { dropStatus(S, u, 'chill'); addStatus(S, u, { id: 'frozen', dur: 1.8 }, p.id); }
  if ((p.mem[`react:${u.id}`] ?? 0) > S.now) return;
  const r = REACTIONS.find((q) => q.by === k.element && has(u, q.on));
  if (!r) return;
  p.mem[`react:${u.id}`] = S.now + 1.2;
  dropStatus(S, u, r.on);
  const wide = talent(p, 'w_alchemy'), radius = r.radius * (wide ? 1.5 : 1);
  S.emit({ t: 'reaction', dst: u.id, id: r.id, name: r.name, x: u.x, y: u.y, z: u.z, radius });
  for (const q of enemiesNear(S, p, u.x, u.z, radius, u.y)) {
    strikeUnit(S, p, q, { coef: r.coef, element: k.element, poise: 14, part: 'body', action: null, mods: {}, how: 'reaction', fromX: u.x, fromZ: u.z });
    if (r.stun) addStatus(S, q, { id: 'stun', dur: r.stun }, p.id);
    if (r.slow) addStatus(S, q, { id: 'slow', dur: r.slow }, p.id);
    p.res = Math.min(p.resMax, p.res + (r.mana ?? 0) + (wide ? 8 : 0));
  }
}

export function strikeMonster(S: Sim, p: PlayerState, m: MonsterState, k: Strike): number {
  const def = monsterDef(m.def), dirx = m.x - k.fromX, dirz = m.z - k.fromZ, dl = Math.hypot(dirx, dirz) || 1;
  aggro(S, m, p, 6);
  const avoid = (how: SimEventOf<'avoid'>['how']) => { S.emit({ t: 'avoid', dst: m.id, src: p.id, how, x: m.x, y: m.y + def.height * 0.7, z: m.z }); return 0; };
  if (m.mood === 'phase' || (m.mood === 'talk' && def.boss && S.now - m.moodAt < 5) || m.mood === 'return') return avoid('immune');
  if (has(m, 'ethereal')) { if (k.element === 'holy') dropStatus(S, m, 'ethereal'); else return avoid('immune'); }
  let { amount, crit } = attackPower(S, p, m, k);
  amount *= (def.resist[k.element] ?? 1) * levelFactor(p.level, m.level);
  let part: HitPart = k.part === 'head' ? 'head' : 'body', poise = k.poise * (1 + statsOf(p).poise) * (def.boss ? 0.8 : 1);
  const front = Math.abs(wrap(yawOf(k.fromX - m.x, k.fromZ - m.z) - m.yaw));
  if (def.brain === 'golem' && k.how !== 'dot') {
    // The core sits on its back; while the fists are stuck in the ground the front gives way as well.
    if (front > Math.PI * 0.62) { amount *= 2; part = 'back'; poise *= 1.5; } else if (m.mind.flags.open && m.mind.flags.open > S.now) amount *= 1.15; else amount *= 0.62;
  }
  let blocked = false;
  if (has(m, 'guardUp') && k.how === 'hit' && front < 1.25) {
    if (k.action?.tags?.includes('guardbreak') && k.full) { dropStatus(S, m, 'guardUp'); poise *= 2.2; } else { amount *= 0.25; poise *= 0.35; blocked = true; }
  }
  if (def.brain === 'knight' && !m.mind.flags.broken && k.element !== 'holy' && k.how === 'hit') amount *= 0.78;
  if (has(m, 'sanctuary')) amount *= 0.75;
  if (m.mood === 'stagger') amount *= S.players.some((q) => talent(q, 'k_anvil')) ? 1.45 : STAGGER_BONUS;
  const dealt = damageMonster(S, p.id, m, amount, { crit, element: k.element, part, how: blocked ? 'block' : k.how, knock: (k.knock ?? 0) * def.cc, dx: dirx / dl, dz: dirz / dl, heavy: k.action?.slot === 'heavy' || k.action?.slot === 'ult' });
  if (!blocked) addPoise(S, m, poise, p);
  if (m.mood !== 'dead') afterHit(S, p, m, { ...k, part }, dealt, crit);
  else { afterHit(S, p, m, { ...k, part, status: undefined }, dealt, crit); onKill(S, p, m, { ...k, part }); }
  return dealt;
}

/** Fixed damage from a player (bursting poison, torn curses): no critical hits, no block. */
export function dealRaw(S: Sim, p: PlayerState, u: Unit, amount: number, element: Element, how: How): void {
  if (amount <= 0) return;
  if (isPlayer(u)) { hurtPlayer(S, u, amount * ARENA.damage, p.id, element, how, 0); return; }
  if (u.mood === 'dead') return;
  damageMonster(S, p.id, u, amount * (monsterDef(u.def).resist[element] ?? 1), { crit: false, element, part: 'body', how, knock: 0, dx: 0, dz: 0, heavy: false });
  if ((u.mood as string) === 'dead') onKill(S, p, u, { coef: 0, element, poise: 0, part: 'body', action: null, mods: {}, how, fromX: p.x, fromZ: p.z });
}

interface Blow { crit: boolean; element: Element; part: HitPart; how: How; knock: number; dx: number; dz: number; heavy: boolean }
export function damageMonster(S: Sim, src: Id, m: MonsterState, amount: number, b: Blow): number {
  if (m.mood === 'dead') return 0;
  const def = monsterDef(m.def);
  let n = Math.max(1, Math.round(amount));
  // A phase change can never be skipped by one great blow.
  // Until the change has really happened (a staggered king cannot think), nothing takes it below the line.
  if (def.boss) for (const [phase, f] of [[2, 0.66], [3, 0.33]] as const) if (m.phase < phase && m.hp - n < m.hpMax * f) { n = Math.max(1, Math.ceil(m.hp - m.hpMax * f) + 1); break; }
  n = Math.min(n, m.hp);
  m.hp -= n;
  const p = S.s.players[src];
  if (p) m.mind.threat[p.id] = (m.mind.threat[p.id] ?? 0) + n;
  const killed = m.hp <= 0;
  S.emit({ t: 'damage', src, dst: m.id, amount: n, crit: b.crit, element: b.element, x: m.x, y: m.y + def.height * 0.75, z: m.z, part: b.part, how: b.how, killed, knock: b.knock, dx: b.dx, dz: b.dz, heavy: b.heavy });
  if (b.knock > 0 && !killed) { m.mind.flags.kx = b.dx * b.knock * 5; m.mind.flags.kz = b.dz * b.knock * 5; }
  if (killed) killMonster(S, m, src);
  return n;
}

export function addPoise(S: Sim, m: MonsterState, amount: number, p: PlayerState | null): void {
  if (m.mood === 'dead' || m.mood === 'stagger' || m.mood === 'phase' || amount <= 0) return;
  m.poise -= amount; m.poiseAt = S.now;
  if (m.poise <= 0) staggerMonster(S, m, monsterDef(m.def).boss ? 3 : monsterDef(m.def).elite ? 2.2 : 1.5, p);
}
export function staggerMonster(S: Sim, m: MonsterState, seconds: number, _by: PlayerState | null): void {
  if (m.mood === 'dead' || m.mood === 'phase') return;
  cancelAttack(S, m);
  m.poise = m.poiseMax; m.mood = 'stagger'; m.moodAt = S.now; m.mind.flags.staggerUntil = S.now + seconds; m.mind.flags.broken = 1;
  dropStatus(S, m, 'guardUp');
  S.emit({ t: 'stagger', id: m.id, long: seconds > 2 });
}
export function cancelAttack(S: Sim, m: MonsterState): void {
  if (!m.act) return;
  m.act = null;
  for (const a of Object.values(S.s.attacks)) if (a.src === m.id && !a.fired && a.hitAt > S.now) { S.emit({ t: 'cancelAttack', id: a.id }); delete S.s.attacks[a.id]; }
}

export function aggro(S: Sim, m: MonsterState, p: PlayerState, amount: number): void {
  if (m.side !== 0 || m.mood === 'dead') return;
  m.mind.threat[p.id] = (m.mind.threat[p.id] ?? 0) + amount;
  p.combatUntil = Math.max(p.combatUntil, S.now + 6);
  if (!m.target && m.mood !== 'return') wake(S, m, p);
}
/** Turns a whole group against a player. */
export function wake(S: Sim, m: MonsterState, p: PlayerState): void {
  for (const q of S.monsters) {
    if (q.side !== 0 || q.mood === 'dead' || q.target || (q !== m && (q.group !== m.group || q.mood === 'return'))) continue;
    q.target = p.id; q.mind.threat[p.id] = Math.max(q.mind.threat[p.id] ?? 0, 1);
    if (q.mood === 'idle' || q.mood === 'alert') { q.mood = 'alert'; q.moodAt = S.now + (q === m ? 0 : S.rng.range(0.1, 0.5)); }
    S.emit({ t: 'aggro', id: q.id, target: p.id });
  }
}

export function killMonster(S: Sim, m: MonsterState, by: Id | null): void {
  cancelAttack(S, m);
  m.hp = 0; m.act = null; m.mood = 'dead'; m.moodAt = S.now; m.vx = m.vz = 0;
  S.emit({ t: 'death', id: m.id, by });
  const def = monsterDef(m.def);
  if (def.boss || def.brain === 'king') { S.emit({ t: 'boss', id: m.id, on: false }); for (const z of S.zones) if (z.owner === m.id) z.until = S.now; for (const q of S.monsters) if (q.group === `${m.id}:adds` && q.mood !== 'dead') killMonster(S, q, null); }
  if (m.side !== 0 || by === null) return;
  let at = S.now + 0.7; for (const l of BOSS_DEATH[m.def] ?? []) { S.s.script.push({ at, player: null, effect: { do: 'say', who: l.who, text: l.text, seconds: l.seconds } }); at += l.seconds + 0.4; }
  creditKill(S, m); gainXp(S, m); rollLoot(S, m);
}

/** Talents and uniques that answer to a kill. Called for the player who landed the last blow. */
function onKill(S: Sim, p: PlayerState, m: MonsterState, k: Strike): void {
  const near = (r: number) => enemiesNear(S, p, m.x, m.z, r).filter((u) => u !== m);
  if (has(m, 'burn') && talent(p, 'w_embers')) { S.emit({ t: 'reaction', dst: m.id, id: 'embers', name: statusDef('burn').name, x: m.x, y: m.y, z: m.z, radius: 4 }); for (const u of near(4)) strikeUnit(S, p, u, { coef: 0.7, element: 'fire', poise: 16, status: [{ id: 'burn', dur: 4, power: 0.08 }], part: 'body', action: null, mods: {}, how: 'reaction', fromX: m.x, fromZ: m.z }); }
  const curse = getStatus(m, 'curse');
  if (curse) {
    if (talent(p, 'o_spread')) for (const u of near(9).slice(0, 2)) addStatus(S, u, { id: 'curse', dur: 12 }, p.id, curse.power);
    if (talent(p, 'o_feast')) { heal(S, p, p, p.hpMax * 0.08, true); p.res = Math.min(p.resMax, p.res + 15); }
  }
  if (p.classId === 'warlock') p.res = Math.min(p.resMax, p.res + 8);
  if (has(p, 'nightPact') && talent(p, 'o_host') && monsterDef(m.def).cc > 0.3) runEffect(S, p, 'raise', { target: m.id } as CastRecord);
  if (has(m, 'mark') && talent(p, 'h_hop')) { const u = near(20)[0]; if (u) addStatus(S, u, { id: 'mark', dur: 12 }, p.id); }
  const v = getStatus(p, 'volley'); if (v && talent(p, 'h_wild')) v.until += 1;
  const d = getStatus(p, 'daybreak'); if (d && talent(p, 'c_longday')) d.until += 1.5;
  if ((p.mem[`step:${m.id}`] ?? 0) > S.now && talent(p, 'r_chain')) p.cds.r_step = 0;
  if (k.action?.id === 'r_heavy' && talent(p, 'r_lastword')) p.res = Math.min(p.resMax, p.res + k.action.cost);
  if (k.action?.id === 'k_charge' && talent(p, 'k_ram')) p.cds.k_charge = 0;
  if (k.mods.behind) {
    if (talent(p, 'r_vanish')) addStatus(S, p, { id: 'stealth', dur: 2 }, p.id);
    if (talent(p, 'r_pockets')) { S.emit({ t: 'gold', to: p.id, n: 3 + m.level }); change(p, (g) => { g.gold += 3 + m.level; }); if (S.rng.chance(0.15)) change(p, (g) => { const it = g.items.find((i) => i.def === 'potion_health'); if (it) it.count++; }); }
  }
}

// =================================================================== healing
export function heal(S: Sim, by: PlayerState, u: PlayerState, amount: number, quiet = false): number {
  if (!alive(u)) return 0;
  amount *= (1 + statsOf(by, pvpOn(S)).heal) * (pvpOn(S) ? ARENA.heal : 1);
  const n = Math.min(amount, u.hpMax - u.hp), over = amount - n;
  u.hp += n;
  if (over > 0 && talent(by, 'c_overflow') && !quiet) { u.absorb = Math.min(u.hpMax * 0.25, u.absorb + over); addStatus(S, u, { id: 'absorb', dur: 12 }, by.id); }
  if (n >= 1 && (!quiet || n > u.hpMax * 0.03)) S.emit({ t: 'heal', src: by.id, dst: u.id, amount: Math.round(n) });
  return n;
}

// =================================================================== damage over time
export function dotTick(S: Sim, u: Unit, s: Status): void {
  const def = statusDef(s.id), src = S.s.players[s.src];
  if (s.id === 'regen') { if (isPlayer(u) && alive(u)) heal(S, u, u, s.power * u.hpMax, true); return; }
  const amount = s.power * s.stacks;
  if (isPlayer(u)) { hurtPlayer(S, u, amount * (pvpOn(S) ? ARENA.damage : 1), s.src, def.element ?? 'physical', 'dot', 0); return; }
  const m = u as MonsterState;
  if (has(m, 'ethereal') || m.mood === 'phase') return;
  const before = m.hp;
  if (s.id === 'curse' && src && talent(src, 'o_doom') && m.hp < m.hpMax * 0.2) { const left = Math.max(1, Math.ceil(s.until - S.now)) * s.power * 3; dropStatus(S, m, 'curse'); dealRaw(S, src, m, left, 'shadow', 'reaction'); return; }
  damageMonster(S, s.src, m, amount * (monsterDef(m.def).resist[def.element ?? 'physical'] ?? 1), { crit: false, element: def.element ?? 'physical', part: 'body', how: 'dot', knock: 0, dx: 0, dz: 0, heavy: false });
  if (!src) return;
  if (s.id === 'curse') { src.res = Math.min(src.resMax, src.res + 2); if (uniquesOf(src).has('u_smallprint')) heal(S, src, src, (before - m.hp) / 3, true); }
  if (s.id === 'bleed' && talent(src, 'r_deepcut')) src.res = Math.min(src.resMax, src.res + 2);
  if ((m.mood as string) === 'dead') onKill(S, src, m, { coef: 0, element: def.element ?? 'physical', poise: 0, part: 'body', action: null, mods: {}, how: 'dot', fromX: src.x, fromZ: src.z });
}

// =================================================================== arena
function strikePlayer(S: Sim, p: PlayerState, v: PlayerState, k: Strike): number {
  const ev = (how: SimEventOf<'avoid'>['how']) => { S.emit({ t: 'avoid', dst: v.id, src: p.id, how, x: v.x, y: v.y + 1.3, z: v.z }); return 0; };
  if (v.mv & MV.dodging) return ev('dodge');
  if (consume(S, v, 'lucky')) return ev('lucky');
  let { amount, crit } = attackPower(S, p, v, k);
  amount *= ARENA.damage * (k.action?.pvp ?? 1);
  const guard = actionFor(v, CLASS_DEFS[v.classId].defense).guard, at = v.mem.guardAt ?? -1;
  let how: How = k.how;
  if (guard && v.mv & MV.guarding && at >= 0 && k.how === 'hit' && inCone(v.x, v.z, v.yaw, 99, guard.arc, k.fromX, k.fromZ, 0.3)) {
    if (S.now - at < guard.parry * 0.8) { ev('parry'); addStatus(S, p, { id: 'stun', dur: 1.2 }, v.id); perfectBlock(S, v, null); return 0; }
    amount *= 1 - guard.reduce * 0.85; how = 'block';
    if (guard.drainKind === 'resource') v.res = Math.max(0, v.res - k.poise * 0.6);
  }
  const st = statsOf(v, true);
  amount *= 1 - armorReduction(st.armor, ARENA.level);
  const dl = Math.hypot(v.x - k.fromX, v.z - k.fromZ) || 1;
  const dealt = hurtPlayer(S, v, amount, p.id, k.element, how, how === 'block' ? 0 : (k.knock ?? 0) * 0.6, (v.x - k.fromX) / dl, (v.z - k.fromZ) / dl, crit);
  if (how !== 'block' && alive(v)) afterHit(S, p, v, k, dealt, crit); else p.combatUntil = S.now + 6;
  return dealt;
}

// =================================================================== harm to players
/** Final step of every wound. Returns the health lost. */
export function hurtPlayer(S: Sim, p: PlayerState, amount: number, src: Id, element: Element, how: How, knock: number, dx = 0, dz = 0, crit = false): number {
  if (!alive(p) || p.mem.god || p.mem.away || (p.mem.untouchable ?? 0) > S.now || amount <= 0) return 0;
  const pvp = pvpOn(S);
  if (has(p, 'stoneskin')) amount *= 0.5;
  const sanct = getStatus(p, 'sanctuary'); if (sanct) amount *= 1 - (sanct.power > 0 ? sanct.power : 0.25);
  if (has(p, 'banner')) amount *= 0.8;
  const foe = S.s.monsters[src]?.def; if (foe) amount *= 1 - 0.1 * (p.mem[`known:${foe}`] ?? 0);
  for (const q of S.players) if (q !== p && alive(q) && !foes(S, p, q)) {
    const d = Math.hypot(q.x - p.x, q.z - p.z);
    if (talent(q, 'k_wall') && q.mv & MV.guarding && d < 5) amount *= 0.5;
    if (talent(q, 'c_martyr') && d < 12 && how !== 'dot') { const share = amount * 0.2; amount -= share; q.hp = Math.max(1, q.hp - share); q.res = Math.min(q.resMax, q.res + 4); }
  }
  if (talent(p, 'c_martyr') && how === 'hit') p.res = Math.min(p.resMax, p.res + 6);
  let n = Math.max(1, Math.round(amount));
  if (p.absorb > 0) { const a = Math.min(p.absorb, n); p.absorb -= a; n -= a; if (p.absorb <= 0) dropStatus(S, p, 'absorb'); }
  const m = S.s.monsters[src];
  if (n >= p.hp) n = saveFromDeath(S, p, n);
  p.hp = Math.max(0, p.hp - n);
  p.mem.woundedAt = S.now; p.combatUntil = Math.max(p.combatUntil, S.now + 6);
  if (p.classId === 'warrior' && how === 'hit') p.res = Math.min(p.resMax, p.res + 5);
  const y = p.y + 1.2;
  S.emit({ t: 'damage', src, dst: p.id, amount: n, crit, element, x: p.x, y, z: p.z, part: 'body', how, killed: p.hp <= 0, knock, dx, dz, heavy: n > p.hpMax * 0.16 });
  if (how === 'hit' && n > p.hpMax * 0.01 && has(p, 'stealth')) dropStatus(S, p, 'stealth');
  if (p.hp <= 0) { downPlayer(S, p, src); return n; }
  if (!pvp && p.hp < p.hpMax * 0.25 && uniquesOf(p).has('u_nell') && (p.mem.nellAt ?? -999) < S.now - 120) { p.mem.nellAt = S.now; p.mem.untouchable = S.now + 3; addStatus(S, p, { id: 'unstoppable', dur: 3 }, p.id); S.emit({ t: 'effect', id: p.id, effect: 'nell', target: null, x: p.x, y: p.y, z: p.z }); }
  if (p.hp < p.hpMax * 0.3 && talent(p, 'c_vigil') && (p.mem.vigilAt ?? -999) < S.now - 90) { p.mem.vigilAt = S.now; addZone(S, p, 'sanctuary', p.x, p.y, p.z, {}); }
  if (m && how === 'hit') { const t = statsOf(p, pvp).thorns; if (t > 0) dealRaw(S, p, m, n * t * 2, 'physical', 'thorns'); }
  return n;
}
/** Second chances: they turn a killing blow into a smaller one. */
function saveFromDeath(S: Sim, p: PlayerState, n: number): number {
  if (pvpOn(S)) return n;
  if (talent(p, 'k_stubborn') && p.res >= 50 && (p.mem.stubbornAt ?? -999) < S.now - 120) { p.mem.stubbornAt = S.now; p.res = 0; p.mem.untouchable = S.now + 1.2; S.emit({ t: 'effect', id: p.id, effect: 'stubborn', target: null, x: p.x, y: p.y, z: p.z }); p.hp = Math.max(p.hp, Math.round(p.hpMax * 0.2)); return p.hp - Math.round(p.hpMax * 0.2); }
  if (talent(p, 'c_notoday') && (p.mem.notodayAt ?? -999) < S.now - 180) { p.mem.notodayAt = S.now; p.hp = Math.max(p.hp, Math.round(p.hpMax * 0.4)); p.mem.untouchable = S.now + 1.5; S.emit({ t: 'effect', id: p.id, effect: 'notoday', target: null, x: p.x, y: p.y, z: p.z }); return 0; }
  return n;
}

/** Rewards of a perfectly timed block. `m` is null when the attacker was a player. */
function perfectBlock(S: Sim, p: PlayerState, m: MonsterState | null, a?: AttackState): void {
  const un = uniquesOf(p);
  if (p.classId === 'warrior') p.res = Math.min(p.resMax, p.res + 22);
  if (talent(p, 'k_riposte')) addStatus(S, p, { id: 'riposte', dur: 5 }, p.id);
  if (un.has('u_promise')) addZone(S, p, 'promiseWave', p.x, p.y, p.z, {});
  if (p.classId === 'cleric') { if (m) addStatus(S, m, { id: 'blind', dur: 3 }, p.id); if (talent(p, 'c_flash')) for (const q of alliesNear(S, p, 10)) heal(S, p, q, q.hpMax * 0.08); }
  if (p.classId === 'warlock' && m) addStatus(S, m, { id: 'curse', dur: 12 }, p.id, statsOf(p).power * 0.17);
  if (p.classId === 'wizard' && talent(p, 'w_mirror')) { p.res = Math.min(p.resMax, p.res + 20); if (m && a) strikeMonster(S, p, m, { coef: 1.6, element: 'arcane', poise: 30, part: 'body', action: null, mods: {}, how: 'reaction', fromX: p.x, fromZ: p.z }); }
  if (p.classId === 'rogue') {
    addStatus(S, p, { id: 'opening', dur: 4 }, p.id);
    if (m) {
      const d = monsterDef(m.def), bx = m.x - Math.sin(m.yaw) * (d.radius + 1.1), bz = m.z - Math.cos(m.yaw) * (d.radius + 1.1), y = S.env.floor(bx, bz, m.y + 1);
      if (talent(p, 'r_decoy')) runEffect(S, p, 'decoy', null);
      if (y !== null && S.env.clear(m.x, m.y + 0.8, m.z, bx, m.y + 0.8, bz, 0.3)) S.emit({ t: 'teleport', to: p.id, x: bx, y, z: bz, yaw: m.yaw, inside: p.inside, fade: false });
    }
  }
}

// =================================================================== monster strikes
export function startAttack(S: Sim, m: MonsterState, atkId: string, target: Unit | null): AttackState | null {
  const def = monsterDef(m.def), k = monsterAttack(def, atkId), speed = (def.brain === 'king' && m.phase === 3 ? 0.85 : 1) * (has(m, 'enraged') ? 0.88 : 1) * (has(m, 'slow') ? 1.25 : 1) * (1 + 0.05 * (getStatus(m, 'chill')?.stacks ?? 0));
  const windup = k.windup * speed, hitAt = S.now + windup;
  m.act = { id: atkId, at: S.now, hit: hitAt, end: hitAt + k.recover * speed };
  m.mood = 'attack'; m.moodAt = S.now; m.mind.cd[atkId] = S.now + windup + k.cooldown * S.rng.range(0.85, 1.25);
  const a: AttackState = {
    id: S.id('a'), src: m.id, def: m.def, atk: atkId, x: m.x, y: m.y, z: m.z, yaw: m.yaw, at: S.now, lockAt: S.now + windup * k.lock, hitAt, endAt: hitAt, locked: false, fired: false, pts: [], done: {},
    miss: has(m, 'blind') && S.rng.chance(0.5), target: target?.id ?? null, dmg: 0,
  };
  const sh = k.shape;
  if (sh.kind === 'ring') a.endAt = hitAt + sh.max / sh.speed;
  if (sh.kind === 'projectile') a.endAt = hitAt + sh.life;
  if (sh.kind === 'pools') {
    const victims = S.players.filter((q) => alive(q) && q.inside === m.inside && Math.hypot(q.x - m.x, q.z - m.z) < k.max + 8);
    let i = 0;
    for (const q of victims) for (let n = 0; n < Math.max(2, Math.round(sh.count / victims.length)); n++) {
      const r = n === 0 ? 0 : S.rng.range(1.5, sh.spread), w = S.rng.range(0, Math.PI * 2), x = q.x + q.vx * 0.35 + Math.cos(w) * r, z = q.z + q.vz * 0.35 + Math.sin(w) * r;
      a.pts.push({ x, z, y: S.env.floor(x, z, q.y + 0.5) ?? q.y, t: hitAt + i++ * sh.stagger });
    }
    a.endAt = hitAt + i * sh.stagger; a.locked = true;
  }
  let mul = m.dmg;
  if (has(m, 'howl') || has(m, 'enraged')) mul *= 1.2;
  if (has(m, 'weak')) mul *= 0.8;
  const curse = getStatus(m, 'curse'), cp = curse && S.s.players[curse.src]; if (cp && talent(cp, 'o_whisper')) mul *= 0.8;
  a.dmg = monsterPower(def.atk, m.level) * k.coef * mul;
  S.s.attacks[a.id] = a;
  S.emit({ t: 'attack', a: { ...a, pts: a.pts.map((q) => ({ ...q })) } });
  return a;
}

/** Aim freezes, strikes go off, and strikes that a client never answered are decided here. */
export function stepAttacks(S: Sim): void {
  for (const a of Object.values(S.s.attacks)) {
    const m = S.s.monsters[a.src], k = monsterAttack(monsterDef(a.def), a.atk), sh = k.shape;
    if (!a.locked && S.now >= a.lockAt - 1e-6 && m) {
      a.locked = true;
      const t: Unit | undefined = a.target ? S.s.players[a.target] ?? S.s.monsters[a.target] : undefined;
      let lunge = k.lunge ?? 0;
      if (t && lunge > 0) lunge = clamp(Math.hypot(t.x - m.x, t.z - m.z) - (isPlayer(t) ? 0.9 : 1.2) - (sh.kind === 'circle' ? sh.ahead : 0.4), 0, lunge);
      const s = Math.sin(m.yaw), c = Math.cos(m.yaw);
      while (lunge > 0.2 && !S.env.clear(m.x, m.y + 0.8, m.z, m.x + s * lunge, m.y + 0.8, m.z + c * lunge, 0.35)) lunge *= 0.6;
      m.mind.flags.lunge = sh.kind === 'line' ? 0 : lunge; m.mind.flags.lungeLine = sh.kind === 'line' ? lunge : 0;
      a.yaw = m.yaw; a.x = m.x + (sh.kind === 'line' ? 0 : s * lunge); a.z = m.z + (sh.kind === 'line' ? 0 : c * lunge); a.y = m.y;
      if (a.atk === 'rise' && t) { a.x = t.x; a.z = t.z; a.y = t.y; }
      S.emit({ t: 'lock', id: a.id, x: a.x, y: a.y, z: a.z, yaw: a.yaw, hitAt: a.hitAt });
    }
    if (!a.fired && S.now >= a.hitAt - 1e-6) {
      a.fired = true;
      if (sh.kind === 'projectile' && m) {
        const t: Unit | undefined = a.target ? S.s.players[a.target] ?? S.s.monsters[a.target] : undefined, d = monsterDef(a.def), n = sh.count ?? 1, shots = [];
        const ox = m.x + Math.sin(a.yaw) * (d.radius + 0.3), oz = m.z + Math.cos(a.yaw) * (d.radius + 0.3), oy = m.y + d.height * 0.72;
        const dist = t ? Math.hypot(t.x - ox, t.z - oz) : 10, fly = dist / sh.speed, ty = t ? t.y + (sh.radius > 0.7 ? 0.7 : 1.05) : oy;
        const up = (ty - oy) / Math.max(fly, 0.05) + 0.5 * sh.gravity * fly;
        for (let i = 0; i < n; i++) { const y = a.yaw + (n > 1 ? (i / (n - 1) - 0.5) * (sh.spread ?? 0) : 0), l = Math.hypot(sh.speed, up); shots.push({ x: ox, y: oy, z: oz, dx: (Math.sin(y) * sh.speed) / l, dy: up / l, dz: (Math.cos(y) * sh.speed) / l }); }
        S.emit({ t: 'fire', id: a.id, shots });
      } else if (m) strikeBystanders(S, m, a);
      if (a.atk === 'howl' && m) { S.emit({ t: 'howl', id: m.id }); for (const q of S.monsters) if (hostile(q) && q.group === m.group) addStatus(S, q, { id: 'howl', dur: 9 }, m.id); }
      if (a.atk === 'undertow' && m) addZone(S, m, 'whisperPull', m.x, m.y, m.z, {});
    }
    // Clients have a third of a second to answer; after that the last known position counts.
    if (S.now > a.endAt + GRACE) {
      if (sh.kind !== 'projectile' && sh.kind !== 'ring' && !a.miss) for (const p of S.players) {
        const n = strikesAt(a, p.x, p.z);
        if (n >= 0 && !a.done[`${p.id}:${n}`] && p.inside === (m?.inside ?? p.inside) && Math.abs(p.y - a.y) < 3) resolveAttack(S, p, a.id, n, p.mv & MV.dodging ? 'dodge' : 'hit');
      }
      if (S.now > a.endAt + 0.6) delete S.s.attacks[a.id];
    }
  }
}
/** Index of the pool (or 0) that covers a point, or -1. */
export function strikesAt(a: AttackState, x: number, z: number, r = 0.35): number {
  const sh = monsterAttack(monsterDef(a.def), a.atk).shape;
  if (sh.kind === 'cone') return inCone(a.x, a.z, a.yaw, sh.range, sh.arc, x, z, r) ? 0 : -1;
  if (sh.kind === 'line') return inLine(a.x, a.z, a.yaw, sh.length, sh.width, x, z, r) ? 0 : -1;
  if (sh.kind === 'circle') return Math.hypot(a.x + Math.sin(a.yaw) * sh.ahead - x, a.z + Math.cos(a.yaw) * sh.ahead - z) < sh.radius + r ? 0 : -1;
  if (sh.kind === 'pools') return a.pts.findIndex((p) => Math.hypot(p.x - x, p.z - z) < sh.radius + r * 0.5);
  return -1;
}
/** Shades, decoys and, under a whispering curse, the monster's own friends. */
function strikeBystanders(S: Sim, m: MonsterState, a: AttackState): void {
  for (const q of S.monsters) if (q !== m && q.mood !== 'dead' && (q.side !== m.side || q.id === a.target) && q.inside === m.inside && strikesAt(a, q.x, q.z, monsterDef(q.def).radius) >= 0 && Math.abs(q.y - m.y) < 3) {
    damageMonster(S, m.owner ?? m.id, q, a.dmg * (q.side === 0 && m.side === 0 ? 1.5 : 0.8), { crit: false, element: 'physical', part: 'body', how: 'hit', knock: 0, dx: 0, dz: 0, heavy: false });
    if (m.side === 1 && m.owner) { const o = S.s.players[m.owner]; if (o && hostile(q)) aggro(S, q, o, 1); q.mind.threat[m.id] = (q.mind.threat[m.id] ?? 0) + a.dmg * 1.3; }
  }
}

export function resolveAttack(S: Sim, p: PlayerState, id: Id, n: number, result: Resolve): void {
  const a = S.s.attacks[id];
  if (!a || a.done[`${p.id}:${n}`] || !alive(p) || !a.fired && a.hitAt > S.now + 0.25) return;
  a.done[`${p.id}:${n}`] = true;
  const m = S.s.monsters[a.src], def = monsterDef(a.def), k = monsterAttack(def, a.atk);
  if (a.miss || a.reflected) return;
  const ev = (how: SimEventOf<'avoid'>['how']) => S.emit({ t: 'avoid', dst: p.id, src: a.src, how, x: p.x, y: p.y + 1.3, z: p.z });
  if (result === 'dodge' || result === 'perfect') {
    ev(result);
    if (result === 'perfect') {
      p.combatUntil = S.now + 6;
      if (talent(p, 'r_dance')) { p.res = Math.min(p.resMax, p.res + 35); p.mem.dance = 1; }
      if (talent(p, 'h_steady')) addStatus(S, p, { id: 'steady', dur: 8, stacks: 3 }, p.id);
      if (p.classId === 'rogue') addStatus(S, p, { id: 'opening', dur: 3 }, p.id);
    }
    return;
  }
  if (consume(S, p, 'lucky')) { ev('lucky'); return; }
  if (S.rng.chance(statsOf(p).dodge)) { ev('lucky'); return; }
  const guard = actionFor(p, CLASS_DEFS[p.classId].defense).guard;
  if (result === 'parry' && guard && k.parryable) {
    ev('parry');
    if (m && !k.ranged) addPoise(S, m, 38 + monsterDef(m.def).poise * 0.45, p);
    perfectBlock(S, p, m ?? null, a); return;
  }
  const st = statsOf(p);
  let amount = a.dmg * (1 - armorReduction(st.armor, m?.level ?? p.level)) * levelFactor(m?.level ?? p.level, p.level) * S.rng.range(0.93, 1.07), how: How = 'hit';
  if (result === 'block' && guard && k.blockable) {
    how = 'block'; p.mem.absorbed = (p.mem.absorbed ?? 0) + amount * guard.reduce; amount *= 1 - guard.reduce;
    if (guard.drainKind === 'resource') p.res = Math.max(0, p.res - k.poise * guard.drain);
    if (talent(p, 'k_thorns') && m) dealRaw(S, p, m, a.dmg * 0.9, 'physical', 'thorns');
  }
  const dx = p.x - a.x, dz = p.z - a.z, l = Math.hypot(dx, dz) || 1, heavy = p.appearance.race === 'dwarf' || anyOf(p, 'stoneskin', 'unstoppable');
  hurtPlayer(S, p, amount, a.src, k.element, how, how === 'hit' && !heavy ? k.knock ?? 0 : 0, dx / l, dz / l);
  if (how === 'hit' && alive(p)) {
    for (const s of k.status ?? []) if (addStatus(S, p, s, a.src, (s.power ?? 0) * (a.dmg / Math.max(k.coef, 0.2)) * 0.6) && s.id === 'grabbed' && m) m.mind.flags.holds = S.now + s.dur;
    if (result === 'guardbreak') addStatus(S, p, { id: 'stun', dur: 0.9 }, a.src);
  }
}
