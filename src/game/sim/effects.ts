/** Host rules of abilities that are more than "hit something": buffs, heals, summons, finishers. */
import { monsterDef } from '../../data/monsters';
import { addZone } from './areas';
import { alive, alliesNear, enemiesNear, foes, heal, poison, pvpOn, staggerMonster, strikeUnit } from './combat';
import { statsOf } from './loadout';
import { makeMonster } from './spawns';
import { revivePlayer } from './players';
import type { Sim } from './sim';
import { addStatus, cleanse, has, isPlayer } from './status';
import type { CastRecord, PlayerState } from './types';

const talent = (p: PlayerState, id: string): boolean => (p.prog.talents[id] ?? 0) > 0;

export function runEffect(S: Sim, p: PlayerState, id: string, rec: CastRecord | null): void {
  const st = statsOf(p, pvpOn(S)), show = (target: string | null = null) => S.emit({ t: 'effect', id: p.id, effect: id, target, x: p.x, y: p.y, z: p.z });
  const self = (sid: Parameters<typeof addStatus>[2]['id'], dur: number, more: { stacks?: number; power?: number } = {}) => addStatus(S, p, { id: sid, dur, stacks: more.stacks }, p.id, more.power ?? 0);
  switch (id) {
    // ---------------------------------------------------------------- wizard
    case 'tempest': self('tempest', 9); show(); break;
    case 'elderFlow': self('elderFlow', 10); show(); break;
    case 'blinkEcho': if (talent(p, 'w_echo')) { addZone(S, p, 'blinkEcho', p.x, p.y, p.z, {}); self('empower', 6); } break;
    // ---------------------------------------------------------------- rogue
    case 'stealth': self('stealth', 5); for (const m of S.monsters) if (m.target === p.id) { m.mind.threat[p.id] = 0; m.target = null; } show(); break;
    case 'poisonBlades': self('poisonBlades', 10); show(); break;
    case 'thousandCuts': self('unstoppable', 1.9); p.mem.untouchable = S.now + 1.9; p.mem.cuts = talent(p, 'r_thousandone') ? 12 : 8; p.mem.cutAt = S.now; show(); break;
    case 'decoy': { const d = makeMonster(S, 'decoy', p.level, p.x, p.y, p.z, p.yaw, `${p.id}:pet`, p); d.until = S.now + 4; for (const m of S.monsters) if (m.side === 0 && m.target === p.id) m.mind.threat[d.id] = 9999; break; }
    // ---------------------------------------------------------------- warrior
    case 'warcry':
      for (const q of alliesNear(S, p, 20)) addStatus(S, q, { id: 'warcry', dur: 10 }, p.id);
      for (const u of enemiesNear(S, p, p.x, p.z, 16)) if (!isPlayer(u)) { const top = Math.max(0, ...Object.values(u.mind.threat)); u.mind.threat[p.id] = top * 1.5 + 40; u.target = p.id; if (talent(p, 'k_voice') && Math.hypot(u.x - p.x, u.z - p.z) < 8 && !monsterDef(u.def).boss) staggerMonster(S, u, 1.2, p); }
      if (talent(p, 'k_voice')) { cleanse(S, p); p.res = Math.min(p.resMax, p.res + 25); }
      show(); break;
    case 'banner': {
      const mates = talent(p, 'k_banner') ? alliesNear(S, p, 15) : [p], dur = 12 + (talent(p, 'k_banner') && mates.length === 1 ? 4 : 0);
      for (const q of mates) { addStatus(S, q, { id: 'banner', dur }, p.id); addStatus(S, q, { id: 'unstoppable', dur }, p.id); }
      show(); break;
    }
    // ---------------------------------------------------------------- ranger
    case 'mark': { const u = rec?.target ? S.s.monsters[rec.target] ?? S.s.players[rec.target] : undefined; if (u && (!isPlayer(u) || foes(S, p, u))) { addStatus(S, u, { id: 'mark', dur: 12 }, p.id); show(u.id); } break; }
    case 'volley': self('volley', 8); show(); break;
    // ---------------------------------------------------------------- cleric
    case 'glimmer': for (const q of alliesNear(S, p, 7)) heal(S, p, q, st.power * 0.35, true); break;
    case 'heal': {
      const list = alliesNear(S, p, 10), worst = [...list].sort((a, b) => a.hp / a.hpMax - b.hp / b.hpMax)[0];
      let sum = 0;
      for (const q of list) { sum += heal(S, p, q, (st.power * 1.3 + q.hpMax * 0.13) * (q === worst ? 1.6 : 0.8)); if (q !== p) S.emit({ t: 'effect', id: q.id, effect: 'healed', target: null, x: q.x, y: q.y, z: q.z }); }
      if (talent(p, 'c_link') && sum > 1) { const u = enemiesNear(S, p, p.x, p.z, 14)[0]; if (u) { S.emit({ t: 'effect', id: p.id, effect: 'smite', target: u.id, x: u.x, y: u.y, z: u.z }); strikeUnit(S, p, u, { coef: Math.min(3, sum / st.power), element: 'holy', poise: 20, part: 'body', action: null, mods: {}, how: 'reaction', fromX: p.x, fromZ: p.z, noCrit: true }); } }
      break;
    }
    case 'purge': for (const q of alliesNear(S, p, 10)) cleanse(S, q); for (const u of enemiesNear(S, p, p.x, p.z, 6.5)) if (!isPlayer(u) && monsterDef(u.def).undead) addStatus(S, u, { id: 'stun', dur: 1.6 }, p.id); if (talent(p, 'c_bell')) addZone(S, p, 'purgeEcho', p.x, p.y, p.z, {}); show(); break;
    case 'daybreak': self('daybreak', 10); for (const q of S.players) if (q.life === 'downed' && q.inside === p.inside && Math.hypot(q.x - p.x, q.z - p.z) < 30) revivePlayer(S, q, 0.6, p.id); show(); break;
    // ---------------------------------------------------------------- warlock
    case 'summonShade': { const n = talent(p, 'o_twins') ? 2 : 1; for (let i = 0; i < n; i++) shade(S, p, p.x + Math.sin(p.yaw + (i - (n - 1) / 2) * 1.2) * 2, p.y, p.z + Math.cos(p.yaw + (i - (n - 1) / 2) * 1.2) * 2, 20, n > 1 ? 0.75 : 1); break; }
    case 'raise': { const m = rec?.target ? S.s.monsters[rec.target] : undefined; if (m && S.monsters.filter((q) => q.owner === p.id && q.mood !== 'dead').length < 5) shade(S, p, m.x, m.y, m.z, 10, 0.7); break; }
    case 'nightPact': self('nightPact', 12); show(); break;
    // ---------------------------------------------------------------- races
    case 'secondWind': heal(S, p, p, p.hpMax / 3); for (const s of ['slow', 'root', 'webbed', 'chill'] as const) if (has(p, s)) p.statuses = p.statuses.filter((x) => x.id !== s); self('secondWind', 4); show(); break;
    case 'moonsight': self('moonsight', 10); show(); break;
    case 'stoneskin': self('stoneskin', 6); self('unstoppable', 6); show(); break;
    case 'luckyCoin': self('lucky', 12, { stacks: 3 }); show(); break;
    case 'bloodroar': self('bloodroar', 8); show(); break;
    default: throw new Error(`unknown effect ${id}`);
  }
}

function shade(S: Sim, p: PlayerState, x: number, y: number, z: number, seconds: number, k: number): void {
  const m = makeMonster(S, 'shade', p.level, x, S.env.floor(x, z, y + 0.6) ?? y, z, p.yaw, `${p.id}:pet`, p);
  m.until = S.now + seconds; m.dmg = (statsOf(p, pvpOn(S)).power / (11 + 3.6 * p.level)) * k; m.hp = m.hpMax = Math.round(m.hpMax * k);
}

/** Buffs that act on their own while they last. Called ten times a second. */
export function stepAuras(S: Sim, p: PlayerState): void {
  if (!alive(p)) return;
  const near = (r: number) => enemiesNear(S, p, p.x, p.z, r, p.y);
  if (has(p, 'tempest') && (p.mem.tempestAt ?? 0) <= S.now) {
    p.mem.tempestAt = S.now + 0.7;
    const list = near(14); for (let i = 0; i < 3 && list.length; i++) { const u = list.splice(S.rng.int(0, list.length - 1), 1)[0]!; S.emit({ t: 'effect', id: p.id, effect: 'bolt', target: u.id, x: u.x, y: u.y, z: u.z }); strikeUnit(S, p, u, { coef: 0.62, element: 'storm', poise: 10, status: [{ id: 'shock', dur: 3 }], part: 'body', action: null, mods: {}, how: 'zone', fromX: p.x, fromZ: p.z }); }
  }
  if ((p.mem.cuts ?? 0) > 0 && p.mem.cutAt! <= S.now) {
    p.mem.cuts!--; p.mem.cutAt = S.now + (talent(p, 'r_thousandone') ? 0.14 : 0.2);
    const list = near(12), u = list.length ? S.rng.pick(list) : null;
    if (u) { S.emit({ t: 'effect', id: p.id, effect: 'cut', target: u.id, x: u.x, y: u.y, z: u.z }); strikeUnit(S, p, u, { coef: 0.78, element: 'shadow', poise: 14, crit: 0.25, part: 'body', action: null, mods: {}, how: 'zone', fromX: p.x, fromZ: p.z }); if (talent(p, 'r_thousandone')) poison(S, p, u, 1); }
  }
  if (has(p, 'daybreak') && (p.mem.dawnAt ?? 0) <= S.now) {
    p.mem.dawnAt = S.now + 1;
    for (const q of alliesNear(S, p, 12)) heal(S, p, q, q.hpMax * 0.06, true);
    for (const u of near(9)) strikeUnit(S, p, u, { coef: 0.7, element: 'holy', poise: 10, part: 'body', action: null, mods: {}, how: 'zone', fromX: p.x, fromZ: p.z });
  }
  if (has(p, 'nightPact') && (p.mem.pactAt ?? 0) <= S.now) {
    p.mem.pactAt = S.now + 0.5;
    const list = near(9); for (const u of list) { const d = strikeUnit(S, p, u, { coef: 0.3, element: 'shadow', poise: 4, part: 'body', action: null, mods: {}, how: 'zone', fromX: p.x, fromZ: p.z, noCrit: true }); heal(S, p, p, d * 0.25, true); }
  }
  if (talent(p, 'h_falcon') && p.combatUntil > S.now && (p.mem.falconAt ?? 0) <= S.now) {
    const list = near(24), u = list.find((q) => has(q, 'mark')) ?? list[0];
    if (u) { p.mem.falconAt = S.now + 6; S.emit({ t: 'effect', id: p.id, effect: 'falcon', target: u.id, x: u.x, y: u.y, z: u.z }); strikeUnit(S, p, u, { coef: 0.9, element: 'physical', poise: 12, status: [{ id: 'bleed', dur: 5, power: 0.07 }], part: 'body', action: null, mods: {}, how: 'zone', fromX: p.x, fromZ: p.z }); }
  }
}
