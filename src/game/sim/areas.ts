/** Areas on the ground: fire rings, hail, sanctuaries, traps, dark water. */
import { METEOR_IMPACT, ZONES } from '../../data/zones';
import { monsterPower } from '../../data/balance';
import { monsterDef } from '../../data/monsters';
import { alive, alliesNear, enemiesNear, heal, hurtPlayer, poison, pvpOn, strikeUnit } from './combat';
import { statsOf } from './loadout';
import type { Sim } from './sim';
import { addStatus, has, isPlayer, type Unit } from './status';
import type { MonsterState, PlayerState, ZoneState } from './types';

const talent = (p: PlayerState, id: string): boolean => (p.prog.talents[id] ?? 0) > 0;

export function addZone(S: Sim, owner: Unit, id: string, x: number, y: number, z: number, mods: Record<string, number>): ZoneState {
  const d = ZONES[id];
  if (!d) throw new Error(`unknown zone ${id}`);
  const p = isPlayer(owner) ? owner : null, zo: ZoneState = {
    id: S.id('z'), def: id, owner: owner.id, side: p || (owner as MonsterState).side === 1 ? 1 : 0, x, y, z, at: S.now, until: S.now + d.dur, next: S.now + Math.max(d.delay, 0.02), radius: d.radius,
    power: p ? statsOf(p, pvpOn(S)).power * (mods.tempo ? 1.3 : 1) : monsterPower(monsterDef((owner as MonsterState).def).atk, (owner as MonsterState).level) * (owner as MonsterState).dmg, pulses: 0, mods: { ...mods }, inside: owner.inside,
  };
  if (p) {
    if (id === 'arrowRain' && talent(p, 'h_ember')) { zo.mods.burn = 1; zo.until += 2; }
    if (id === 'sanctuary' && talent(p, 'c_walk')) zo.mods.walk = 1;
    if (d.trap) { const old = S.zones.filter((q) => q.def === id && q.owner === p.id), max = talent(p, 'h_traps') ? 2 : 1; while (old.length >= max) { const o = old.shift()!; o.until = S.now; } }
  }
  S.s.zones[zo.id] = zo; S.emit({ t: 'zone', z: { ...zo } });
  return zo;
}

export function stepZones(S: Sim, dt: number): void {
  for (const z of S.zones) {
    const d = ZONES[z.def]!, p = S.s.players[z.owner], m = S.s.monsters[z.owner];
    if ((d.follow || z.mods.walk) && p && alive(p)) { z.x = p.x; z.y = p.y; z.z = p.z; }
    if (z.side === 1 && !p) { delete S.s.zones[z.id]; continue; }
    if (z.side === 0 && (!m || m.mood === 'dead') && z.until > S.now) z.until = S.now;

    if (d.pull && S.now >= z.at + d.delay && p) for (const u of enemiesNear(S, p, z.x, z.z, z.radius, z.y)) {
      const dx = z.x - u.x, dz = z.z - u.z, l = Math.hypot(dx, dz);
      if (l < 0.8) continue;
      const v = d.pull * (isPlayer(u) ? 0.45 : monsterDef(u.def).cc);
      if (isPlayer(u)) { if (S.s.tick % 3 === 0) S.emit({ t: 'pull', id: u.id, dx: dx / l, dz: dz / l, speed: v }); } else { u.mind.flags.px = (dx / l) * v; u.mind.flags.pz = (dz / l) * v; u.mind.flags.pullAt = S.now; }
    }
    if (d.pull && d.hostile && S.s.tick % 3 === 0) for (const q of S.players) if (alive(q) && q.inside === z.inside) { const dx = z.x - q.x, dz = z.z - q.z, l = Math.hypot(dx, dz); if (l < z.radius && l > 1.5) S.emit({ t: 'pull', id: q.id, dx: dx / l, dz: dz / l, speed: d.pull }); }

    while (z.next <= S.now && z.next <= z.until + 1e-6 && !(d.once && z.pulses > 0)) { z.next += d.tick; pulse(S, z, p ?? null, m ?? null, dt); z.pulses++; if (z.until <= S.now) break; }
    if (z.until <= S.now) {
      if (d.end && p) { S.emit({ t: 'pulse', id: z.id, def: `${z.def}:end`, x: z.x, y: z.y, z: z.z, at: null }); for (const u of enemiesNear(S, p, z.x, z.z, d.end.radius, z.y)) strikeUnit(S, p, u, zoneStrike(z, d.end.coef, d.element, d.end.poise, 2)); }
      if (z.def === 'voidRift' && p && talent(p, 'o_collapse')) { const list = enemiesNear(S, p, z.x, z.z, 6, z.y), n = list.filter((u) => has(u, 'curse')).length; S.emit({ t: 'pulse', id: z.id, def: 'voidRift:end', x: z.x, y: z.y, z: z.z, at: null }); for (const u of list) strikeUnit(S, p, u, zoneStrike(z, 1 + n * 0.5, 'shadow', 30, 2)); }
      delete S.s.zones[z.id]; S.emit({ t: 'zoneEnd', id: z.id, def: z.def, x: z.x, y: z.y, z: z.z });
    }
  }
}
const zoneStrike = (z: ZoneState, coef: number, element: Parameters<typeof strikeUnit>[3]['element'], poise: number, knock = 0): Parameters<typeof strikeUnit>[3] =>
  ({ coef: coef * (z.mods.tempo ? 1.3 : 1), element, poise, knock, part: 'body', action: null, mods: {}, how: 'zone', fromX: z.x, fromZ: z.z });

function pulse(S: Sim, z: ZoneState, p: PlayerState | null, m: MonsterState | null, _dt: number): void {
  const d = ZONES[z.def]!;
  if (z.side === 0) {
    // Dark water, venom, webs: hurts whoever stands in it; a jump or a roll helps.
    for (const q of S.players) if (alive(q) && q.inside === z.inside && Math.hypot(q.x - z.x, q.z - z.z) < z.radius && q.y < z.y + 0.7 && !(q.mv & 128)) {
      if (d.coef) hurtPlayer(S, q, z.power * d.coef, z.owner, d.element, 'zone', 0);
      for (const s of d.status ?? []) addStatus(S, q, s, z.owner, (s.power ?? 0) * z.power);
    }
    void m; return;
  }
  if (!p) return;
  if (z.def === 'meteor' && z.pulses === 0) {
    S.emit({ t: 'pulse', id: z.id, def: 'meteor:impact', x: z.x, y: z.y, z: z.z, at: null });
    for (const u of enemiesNear(S, p, z.x, z.z, METEOR_IMPACT.radius, z.y)) strikeUnit(S, p, u, zoneStrike(z, METEOR_IMPACT.coef, 'fire', METEOR_IMPACT.poise, METEOR_IMPACT.knock));
    return;
  }
  if (d.heal || d.allyStatus) for (const q of S.players) if (alive(q) && (q === p || alliesNear(S, p, 999, false).includes(q)) && Math.hypot(q.x - z.x, q.z - z.z) < z.radius) {
    if (d.heal) heal(S, p, q, q.hpMax * d.heal, true);
    for (const s of d.allyStatus ?? []) addStatus(S, q, s, p.id);
  }
  if (z.def === 'smoke' && talent(p, 'r_fog')) for (const q of alliesNear(S, p, 60, false)) if (Math.hypot(q.x - z.x, q.z - z.z) < z.radius) addStatus(S, q, { id: 'stealth', dur: 0.8 }, p.id);
  let list = enemiesNear(S, p, z.x, z.z, z.radius, z.y);
  if (d.trap) {
    if (!list.length) return;
    list = enemiesNear(S, p, z.x, z.z, z.radius + 1, z.y); z.until = S.now;
    S.emit({ t: 'pulse', id: z.id, def: `${z.def}:snap`, x: z.x, y: z.y, z: z.z, at: null });
    if (talent(p, 'h_traps')) addZone(S, p, 'poisonCloud', z.x, z.y, z.z, {});
  }
  if (d.single && list.length) list = [S.rng.pick(list)];
  if (d.once || d.tick >= 0.7) S.emit({ t: 'pulse', id: z.id, def: z.def, x: z.x, y: z.y, z: z.z, at: null });
  const burnWalk = z.def === 'sanctuary' && z.mods.walk;
  for (const u of list) {
    if (d.single) S.emit({ t: 'pulse', id: z.id, def: z.def, x: z.x, y: z.y, z: z.z, at: { x: u.x, y: u.y + 1, z: u.z } });
    if (d.coef) strikeUnit(S, p, u, { ...zoneStrike(z, d.coef, d.element, d.poise, d.knock ?? 0), status: d.status, noCrit: d.tick < 0.4 });
    else for (const s of d.status ?? []) addStatus(S, u, s, p.id, (s.power ?? 0) * z.power);
    if (burnWalk) strikeUnit(S, p, u, zoneStrike(z, 0.35, 'holy', 6));
    if (z.mods.burn) addStatus(S, u, { id: 'burn', dur: 3 }, p.id, z.power * 0.06);
    if (z.def === 'poisonCloud') poison(S, p, u, 1);
    if (z.def === 'smoke') { if (!isPlayer(u)) { u.mind.threat[p.id] = 0; if (u.target === p.id && has(p, 'stealth')) u.target = null; } if (talent(p, 'r_fog')) addStatus(S, u, { id: 'blind', dur: 1 }, p.id); }
  }
}
