/** How monsters perceive, move, wait their turn and fight. One brain per temperament. */
import { isNight, TOKENS } from '../../data/balance';
import type { MonsterAttackDef, MonsterDef } from '../../data/defs';
import { monsterAttack, monsterDef } from '../../data/monsters';
import { BOSS_INTRO, BOSS_PHASE, type Line } from '../../data/story/lines';
import { addZone } from './areas';
import { T } from '../../data/defs';
import { alive, cancelAttack, heal, hostile, startAttack, wake } from './combat';
import { statsOf } from './loadout';
import { surface } from './env';
import { clamp, damp, turnTo, wrap, yawOf } from './math';
import { spawnGroup } from './spawns';
import type { Sim } from './sim';
import { addStatus, dropStatus, has, helpless, isPlayer, rooted, type Unit } from './status';
import type { MonsterState, PlayerState } from './types';
import { MV } from './types';

const d2 = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z);

export function stepAi(S: Sim, dt: number): void {
  for (const m of S.monsters) {
    const def = monsterDef(m.def), M = m.mind;
    if (m.mood === 'dead') continue;
    M.mx = M.mz = 0; M.speed = 0;
    if (m.poise < m.poiseMax && S.now - m.poiseAt > 3.5 && m.mood !== 'stagger') m.poise = Math.min(m.poiseMax, m.poise + m.poiseMax * 0.35 * dt);
    if (helpless(m)) { if (m.act && !def.boss) cancelAttack(S, m); }
    else if (m.mood === 'stagger') { if (S.now >= (M.flags.staggerUntil ?? 0)) { m.mood = 'hunt'; m.moodAt = S.now; } }
    else if (m.mood === 'rise') { if (S.now >= (M.flags.riseUntil ?? 0)) { m.mood = m.target ? 'hunt' : 'idle'; m.moodAt = S.now; } }
    else if (m.act) attacking(S, m, def, dt);
    else think(S, m, def, dt);
    body(S, m, def, dt);
  }
}

// ------------------------------------------------------------------ movement
function face(m: MonsterState, def: MonsterDef, x: number, z: number, dt: number, k = 1): void { m.yaw = turnTo(m.yaw, yawOf(x - m.x, z - m.z), def.turn * k * dt); }
function steer(m: MonsterState, dx: number, dz: number, speed: number): void { const l = Math.hypot(dx, dz); if (l < 1e-3) return; m.mind.mx = dx / l; m.mind.mz = dz / l; m.mind.speed = speed; }

/** Walks to a point, around obstacles if needed. Returns the distance left. */
function goTo(S: Sim, m: MonsterState, def: MonsterDef, x: number, z: number, y: number, speed: number, dt: number, look = true): number {
  const M = m.mind, d = Math.hypot(x - m.x, z - m.z);
  if (d < 0.25) return d;
  if (S.now >= M.pathAt || Math.hypot(x - M.goalX, z - M.goalZ) > 3) {
    M.pathAt = S.now + 0.55 + (M.slot + 1) * 0.1; M.goalX = x; M.goalZ = z;
    M.path = S.nav.straight(m.x, m.y, m.z, x, y, z, !!def.swims, def.radius) ? null : S.nav.path(m.x, m.y, m.z, x, z, !!def.swims);
  }
  let tx = x, tz = z;
  if (M.path?.length) { while (M.path.length > 2 && Math.hypot(M.path[0]! - m.x, M.path[1]! - m.z) < 0.9) M.path.splice(0, 2); tx = M.path[0]!; tz = M.path[1]!; }
  steer(m, tx - m.x, tz - m.z, speed);
  if (look) face(m, def, tx, tz, dt);
  return d;
}

function body(S: Sim, m: MonsterState, def: MonsterDef, dt: number): void {
  const M = m.mind, f = M.flags;
  let slow = 1;
  for (const s of m.statuses) { if (s.id === 'slow') slow *= 0.62; else if (s.id === 'chill') slow *= 1 - 0.07 * s.stacks; else if (s.id === 'haste') slow *= 1.2; else if (s.id === 'bleed') slow *= 0.92; }
  let vx = 0, vz = 0;
  if (!helpless(m) && !rooted(m) && m.mood !== 'stagger') { vx = M.mx * M.speed * slow; vz = M.mz * M.speed * slow; }
  const sharp = f.dash && f.dash > S.now ? 40 : 9;
  m.vx = damp(m.vx, vx, sharp, dt); m.vz = damp(m.vz, vz, sharp, dt);
  let dx = m.vx * dt, dz = m.vz * dt;
  if (f.kx || f.kz) { dx += (f.kx ?? 0) * dt; dz += (f.kz ?? 0) * dt; f.kx = damp(f.kx ?? 0, 0, 6, dt); f.kz = damp(f.kz ?? 0, 0, 6, dt); if (Math.abs(f.kx) + Math.abs(f.kz) < 0.1) { f.kx = 0; f.kz = 0; } }
  if ((f.pullAt ?? -9) > S.now - 0.1) { dx += (f.px ?? 0) * dt; dz += (f.pz ?? 0) * dt; }
  // Keep out of each other's way.
  if (m.mood !== 'attack') for (const q of S.monsters) if (q !== m && q.mood !== 'dead' && q.inside === m.inside) { const ex = m.x - q.x, ez = m.z - q.z, l = Math.hypot(ex, ez), min = def.radius + monsterDef(q.def).radius + 0.25; if (l < min && l > 1e-3) { const k = ((min - l) / l) * Math.min(1, 5 * dt); dx += ex * k; dz += ez * k; } }
  const l = Math.hypot(dx, dz);
  if (l < 1e-4) { if (S.s.tick % 15 === 0) { const g = S.env.floor(m.x, m.z, m.y); if (g !== null && Math.abs(g - m.y) < 3) m.y = g; } return; }
  const r = Math.min(def.radius * 0.8, 0.7), tryMove = (ax: number, az: number): boolean => {
    const nx = m.x + ax, nz = m.z + az, g = S.env.floor(nx, nz, m.y + 0.2);
    if (g === null || g - m.y > 0.6 + l * 1.6 || m.y - g > 2.2) return false;
    if (!def.swims && g < surface(S.env, g) - 0.95) return false;
    if (!S.env.clear(m.x, m.y + 0.8, m.z, nx, Math.max(m.y, g) + 0.8, nz, r)) return false;
    m.x = nx; m.z = nz; m.y = damp(m.y, def.swims ? Math.max(g, surface(S.env, g) - 1.1) : g, 18, dt); return true;
  };
  if (!tryMove(dx, dz) && !tryMove(dx, 0) && !tryMove(0, dz)) { M.stuck += dt; m.vx *= 0.5; m.vz *= 0.5; if (M.stuck > 0.4) { M.pathAt = 0; M.stuck = 0; } } else M.stuck = 0;
}

// ------------------------------------------------------------------ perception
function perceive(S: Sim, m: MonsterState, def: MonsterDef): PlayerState | null {
  let best: PlayerState | null = null, bd = 1e9;
  for (const p of S.players) {
    if (!alive(p) || p.inside !== m.inside || Math.abs(p.y - m.y) > 14 || (p.mem.untouchable ?? 0) > S.now || p.mem.away) continue;
    const d = d2(p, m); if (d > 40 || d > bd) continue;
    const noise = statsOf(p).noise * (has(p, 'stealth') ? 0.12 : 1), crouch = !!(p.mv & MV.crouching), v = Math.hypot(p.vx, p.vz);
    const sight = def.sight * noise * (crouch ? 0.55 : 1) * (isNight(S.s.hours) && !def.undead ? 0.8 : 1), hear = def.hearing * noise * (crouch ? 0.3 : v > 6 ? 1.45 : v > 0.5 ? 0.9 : 0.4);
    const seen = d < sight && Math.abs(wrap(yawOf(p.x - m.x, p.z - m.z) - m.yaw)) < 1.15;
    if ((seen || d < hear) && S.env.sight(m.x, m.y + def.height * 0.85, m.z, p.x, p.y + 1.2, p.z)) { best = p; bd = d; }
  }
  return best;
}
function currentTarget(S: Sim, m: MonsterState): Unit | null {
  const M = m.mind;
  let best: Unit | null = null, bs = -1;
  for (const [id, th] of Object.entries(M.threat)) {
    const u = (S.s.players[id] ?? S.s.monsters[id]) as Unit | undefined;
    if (!u || (isPlayer(u) ? !alive(u) || !!u.mem.away || u.inside !== m.inside : u.mood === 'dead')) { delete M.threat[id]; continue; }
    if (has(u, 'stealth')) continue;
    const s = (th + 8) * (id === m.target ? 1.25 : 1) / (4 + d2(u, m));
    if (s > bs) { bs = s; best = u; }
  }
  m.target = best?.id ?? null;
  return best;
}

// ------------------------------------------------------------------ taking turns
const isRanged = (m: MonsterState): boolean => { const b = monsterDef(m.def).brain; return b === 'archer' || (m.act !== null && !!monsterAttack(monsterDef(m.def), m.act.id).ranged); };
function mayStrike(S: Sim, m: MonsterState, t: Unit, ranged: boolean): boolean {
  if ((m.mind.flags.rest ?? 0) > S.now) return false;
  if (m.mind.commit > S.now) return true;
  let n = 0;
  for (const q of S.monsters) if (q !== m && hostile(q) && q.target === t.id && isRanged(q) === ranged && (q.act || q.mind.commit > S.now)) n += monsterDef(q.def).elite ? 1.5 : 1;
  return n < (ranged ? TOKENS.ranged : TOKENS.melee);
}
function pick(S: Sim, m: MonsterState, def: MonsterDef, d: number, filter?: (a: MonsterAttackDef) => boolean): MonsterAttackDef | null {
  const list = def.attacks.filter((a) => a.weight > 0 && (m.mind.cd[a.id] ?? 0) <= S.now && d >= a.min && d <= a.max && (!a.phases || a.phases.includes(m.phase)) && (!filter || filter(a)));
  return list.length ? S.rng.weighted(list, (a) => a.weight) : null;
}
const facing = (m: MonsterState, t: Unit): number => Math.abs(wrap(yawOf(t.x - m.x, t.z - m.z) - m.yaw));
const reach = (def: MonsterDef): number => Math.max(...def.attacks.filter((a) => a.weight > 0 && !a.ranged && a.shape.kind !== 'pools' && a.shape.kind !== 'ring').map((a) => Math.min(a.max, 4.6)), 2) * 0.86;
const sees = (S: Sim, m: MonsterState, def: MonsterDef, t: Unit): boolean => S.env.sight(m.x, m.y + def.height * 0.8, m.z, t.x, t.y + 1.1, t.z);

/** Circles the target at a distance, looking for an opening. */
function circle(S: Sim, m: MonsterState, def: MonsterDef, t: Unit, r: number, angle: number | null, dt: number): void {
  const now = yawOf(m.x - t.x, m.z - t.z), a = angle ?? now + (m.mind.slot > 0 ? 0.55 : -0.55), d = d2(m, t);
  const gx = t.x + Math.sin(a) * r, gz = t.z + Math.cos(a) * r;
  if (Math.hypot(gx - m.x, gz - m.z) > 0.7) goTo(S, m, def, gx, gz, t.y, d > r + 5 ? def.run : def.speed * 1.45, dt, false);
  if (S.s.tick % 90 === Math.floor((m.mind.slot + 1) * 40)) m.mind.slot = -m.mind.slot;
  if (d > r + 6) { if (m.mind.speed) face(m, def, m.x + m.mind.mx, m.z + m.mind.mz, dt); } else face(m, def, t.x, t.z, dt);
}
/** Closes in and strikes when allowed; otherwise keeps moving around. */
function brawl(S: Sim, m: MonsterState, def: MonsterDef, t: Unit, o: { ring: number; angle?: number | null; run?: number; filter?: (a: MonsterAttackDef) => boolean }, dt: number): boolean {
  const d = d2(m, t);
  if (!mayStrike(S, m, t, false)) { circle(S, m, def, t, o.ring, o.angle ?? null, dt); return false; }
  if (m.mind.commit <= S.now) m.mind.commit = S.now + 2.6;
  const a = facing(m, t) < 0.75 ? pick(S, m, def, d, o.filter) : null;
  if (a && (!a.ranged || sees(S, m, def, t))) { startAttack(S, m, a.id, t); m.mind.commit = 0; return true; }
  if (d > reach(def)) goTo(S, m, def, t.x, t.z, t.y, o.run ?? def.run, dt); else face(m, def, t.x, t.z, dt, 1.4);
  return false;
}

// ------------------------------------------------------------------ while a strike runs
function attacking(S: Sim, m: MonsterState, def: MonsterDef, dt: number): void {
  const act = m.act!, k = monsterAttack(def, act.id), t: Unit | undefined = m.target ? S.s.players[m.target] ?? S.s.monsters[m.target] : undefined, lockAt = act.at + (act.hit - act.at) * k.lock, f = m.mind.flags;
  if (S.now < lockAt) { if (t) face(m, def, t.x, t.z, dt, 1.3); f.lunge = 0; f.lungeLine = 0; return; }
  const go = f.lunge || f.lungeLine || 0, until = act.hit + (f.lungeLine ? 0.12 : 0);
  if (go > 0 && S.now <= until) { const v = go / Math.max(0.05, until - lockAt); f.dash = S.now + 0.05; steer(m, Math.sin(m.yaw), Math.cos(m.yaw), v); }
  if (def.brain === 'golem' && act.id === 'slam' && S.now >= act.hit) f.open = act.end;
  if (S.now < act.end) return;
  m.act = null; m.mood = 'hunt'; m.moodAt = S.now;
  if (k.then && t && S.rng.chance(k.thenChance ?? 1)) { const next = monsterAttack(def, k.then); if (d2(m, t) <= next.max + 2 && (!next.phases || next.phases.includes(m.phase))) { startAttack(S, m, next.id, t); return; } }
  f.rest = S.now + (def.boss ? 0.35 : S.rng.range(0.7, 1.7)) * (has(m, 'howl') || has(m, 'enraged') ? 0.6 : 1); f.after = S.now;
}

function say(S: Sim, lines: Line[] | undefined, gap = 0.4): number { let at = S.now + 0.1; for (const l of lines ?? []) { S.s.script.push({ at, player: null, effect: { do: 'say', who: l.who, text: l.text, seconds: l.seconds } }); at += l.seconds + gap; } return at - S.now; }

// ------------------------------------------------------------------ thinking
function think(S: Sim, m: MonsterState, def: MonsterDef, dt: number): void {
  const M = m.mind, f = M.flags;
  if (def.brain === 'shade' || def.brain === 'decoy') { pet(S, m, def, dt); return; }
  if (m.mood === 'phase') { if (S.now >= (f.phaseUntil ?? 0)) { m.mood = 'hunt'; m.moodAt = S.now; } return; }
  if (m.mood === 'return') {
    const d = goTo(S, m, def, M.home.x, M.home.z, M.home.y, def.run, dt);
    m.hp = Math.min(m.hpMax, m.hp + m.hpMax * 0.25 * dt);
    if (d < 1.5 || S.now - m.moodAt > 14) { if (d > 3) { m.x = M.home.x; m.y = M.home.y; m.z = M.home.z; } m.mood = 'idle'; m.moodAt = S.now; m.hp = m.hpMax; m.phase = 1; f.broken = 0; f.introduced = f.introduced ?? 0; M.threat = {}; m.target = null; }
    return;
  }
  if (!m.target && Object.keys(M.threat).length === 0 && m.mood !== 'hunt') {
    if (S.s.tick % 8 === Math.floor((M.slot + 1) * 3.9)) { const p = perceive(S, m, def); if (p) wake(S, m, p); }
    if (!m.target) { idle(S, m, def, dt); return; }
  }
  const t = currentTarget(S, m);
  if (!t) {
    M.lost += dt;
    if (M.lost > 2.4) { M.lost = 0; m.mood = 'return'; m.moodAt = S.now; m.statuses = m.statuses.filter((s) => s.until > S.now && s.power > 0); M.threat = {}; if (def.boss) S.emit({ t: 'boss', id: m.id, on: false }); }
    return;
  }
  M.lost = 0;
  if (!def.boss && Math.hypot(m.x - M.home.x, m.z - M.home.z) > M.leash && d2(m, t) > 7) { m.mood = 'return'; m.moodAt = S.now; m.target = null; M.threat = {}; return; }
  if (m.mood === 'alert') {
    face(m, def, t.x, t.z, dt, 1.5);
    if (!f.introduced) {
      f.introduced = 1;
      const secs = say(S, BOSS_INTRO[m.def]);
      if (def.boss) { m.mood = 'talk'; m.moodAt = S.now; f.talkUntil = S.now + secs; return; }
      if (BOSS_INTRO[m.def]) S.emit({ t: 'boss', id: m.id, on: true });
    }
    if (S.now - m.moodAt > (def.elite ? 0.7 : 0.45)) { m.mood = 'hunt'; m.moodAt = S.now; }
    return;
  }
  if (m.mood === 'talk') { face(m, def, t.x, t.z, dt); if (S.now >= (f.talkUntil ?? 0) || (S.now - m.moodAt > 5 && (d2(m, t) < 8 || m.hp < m.hpMax))) { m.mood = 'hunt'; m.moodAt = S.now; S.emit({ t: 'boss', id: m.id, on: true }); } return; }
  if (has(m, 'fear') || m.mood === 'flee') {
    if (m.mood === 'flee' && S.now > (f.fleeUntil ?? 0)) { m.mood = 'hunt'; m.moodAt = S.now; }
    const a = yawOf(m.x - t.x, m.z - t.z) + Math.sin(S.now * 2 + M.slot * 5) * 0.5; goTo(S, m, def, m.x + Math.sin(a) * 6, m.z + Math.cos(a) * 6, m.y, def.run, dt); return;
  }
  if (m.mood !== 'hunt') { m.mood = 'hunt'; m.moodAt = S.now; }
  BRAINS[def.brain]!(S, m, def, t, dt);
}

function idle(S: Sim, m: MonsterState, def: MonsterDef, dt: number): void {
  const M = m.mind;
  if (def.boss || def.brain === 'golem' || def.run === 0) return;
  if (!M.patrol || S.now > M.patrol.until) {
    const w = S.rng.range(0, Math.PI * 2), r = S.rng.range(1.5, def.brain === 'wolf' ? 11 : 5), x = M.home.x + Math.cos(w) * r, z = M.home.z + Math.sin(w) * r, y = S.env.floor(x, z, M.home.y + 1.5);
    M.patrol = { x, z, until: S.now + S.rng.range(5, 13) };
    if (y === null || (!def.swims && y < surface(S.env, y) - 0.3)) { M.patrol.x = M.home.x; M.patrol.z = M.home.z; }
  }
  if (Math.hypot(M.patrol.x - m.x, M.patrol.z - m.z) > 0.8) goTo(S, m, def, M.patrol.x, M.patrol.z, M.home.y, def.speed * 0.8, dt);
}

type Brain = (S: Sim, m: MonsterState, def: MonsterDef, t: Unit, dt: number) => void;
const pack = (S: Sim, m: MonsterState): MonsterState[] => S.monsters.filter((q) => q.group === m.group && hostile(q));

const BRAINS: Record<string, Brain> = {
  /** Two hold the prey's eye while the rest slip behind it. After a bite they give way to the next. */
  wolf(S, m, def, t, dt) {
    const f = m.mind.flags, p = pack(S, m), i = p.indexOf(m);
    if (!def.elite && p.length === 1 && m.hp < m.hpMax * 0.35 && !f.fled) { f.fled = 1; m.mood = 'flee'; m.moodAt = S.now; f.fleeUntil = S.now + 3.5; return; }
    if ((f.after ?? -9) > S.now - 0.9 && !def.elite) { const a = yawOf(m.x - t.x, m.z - t.z) + m.mind.slot * 0.6; goTo(S, m, def, t.x + Math.sin(a) * 6, t.z + Math.cos(a) * 6, t.y, def.run * 0.9, dt); return; }
    if (def.elite && p.length < 2 && f.howled === undefined) f.howled = 1;
    const spread = (i - (p.length - 1) / 2) * 0.95;
    brawl(S, m, def, t, { ring: 5 + (i % 2) * 1.2, angle: p.length > 1 ? t.yaw + Math.PI + spread : null, filter: (a) => a.id !== 'howl' || p.length > 1 }, dt);
  },
  /** Webs from afar, pounces on whoever is caught, bites and withdraws. */
  spider(S, m, def, t, dt) {
    const f = m.mind.flags, d = d2(m, t), caught = has(t, 'webbed') || has(t, 'slow');
    if ((f.after ?? -9) > S.now - 1.1 && !def.elite && d < 5) { const a = yawOf(m.x - t.x, m.z - t.z) + m.mind.slot * 0.5; goTo(S, m, def, t.x + Math.sin(a) * 8, t.z + Math.cos(a) * 8, t.y, def.run, dt, false); face(m, def, t.x, t.z, dt); return; }
    if (d > 5 && d < 15 && !caught && facing(m, t) < 0.6 && mayStrike(S, m, t, true)) { const w = pick(S, m, def, d, (a) => !!a.ranged); if (w && sees(S, m, def, t)) { startAttack(S, m, w.id, t); return; } }
    brawl(S, m, def, t, { ring: 6.5, filter: (a) => !a.ranged }, dt);
  },
  /** Guards against careless swings, kicks shields aside, calls for help when it goes badly. */
  bandit(S, m, def, t, dt) {
    const f = m.mind.flags, d = d2(m, t), captain = m.def === 'maren';
    if (captain && m.phase === 1 && m.hp < m.hpMax * 0.5) {
      m.phase = 2; say(S, BOSS_PHASE['maren:2']); S.emit({ t: 'phase', id: m.id, phase: 2 }); addStatus(S, m, { id: 'enraged', dur: 999 }, m.id);
      for (const q of spawnGroup(S, { id: 'm5_maren', spot: { place: 'banditCamp', dx: 0, dz: 0 }, radius: 8, level: Math.max(1, m.level - 1), units: [{ def: 'bandit', n: 2, perPlayer: 1 }], respawn: 0 })) { q.x = m.x + (q.id < m.id ? 3 : -3); q.z = m.z + 3; q.y = S.env.floor(q.x, q.z, m.y + 1) ?? m.y; q.mind.home = { ...m.mind.home }; q.target = t.id; q.mind.threat[t.id] = 5; }
      return;
    }
    if (!captain && m.hp < m.hpMax * 0.5 && !f.called && d > 3) { f.called = 1; f.callAt = S.now + 1.2; S.emit({ t: 'horn', id: m.id }); }
    if (f.callAt && S.now < f.callAt) { face(m, def, t.x, t.z, dt); return; }
    if (f.callAt && !f.rang) { f.rang = 1; if (isPlayer(t)) for (const q of S.monsters) if (hostile(q) && !q.target && monsterDef(q.def).brain !== 'wolf' && d2(q, m) < 45 && ['bandit', 'banditArcher'].includes(q.def)) wake(S, q, t); }
    if (has(m, 'guardUp')) { face(m, def, t.x, t.z, dt, 1.2); if (d > 3.2) goTo(S, m, def, t.x, t.z, t.y, def.speed, dt, false); if (d < 2 && S.rng.chance(0.03)) { dropStatus(S, m, 'guardUp'); f.guardAt = S.now; } return; }
    if (d < 5 && (f.guardAt ?? -9) < S.now - (captain ? 7 : 4.5) && isPlayer(t) && t.mv & MV.busy && S.rng.chance(captain ? 0.05 : 0.035)) { f.guardAt = S.now; if (captain && S.rng.chance(0.6)) { const s = S.rng.chance(0.5) ? 1.4 : -1.4, a = yawOf(m.x - t.x, m.z - t.z) + s; f.kx = Math.sin(a) * 14; f.kz = Math.cos(a) * 14; f.rest = 0; } else addStatus(S, m, { id: 'guardUp', dur: S.rng.range(1, 1.9) }, m.id); return; }
    brawl(S, m, def, t, { ring: 4.6, filter: (a) => a.id !== 'kick' || (isPlayer(t) && !!(t.mv & MV.guarding)) || S.rng.chance(0.15) }, dt);
  },
  /** Keeps ten to eighteen metres away and does not stand still for long. */
  archer(S, m, def, t, dt) {
    const f = m.mind.flags, d = d2(m, t), clear = sees(S, m, def, t);
    if (d < 2.4) { const k = pick(S, m, def, d, (a) => a.id === 'kick'); if (k && facing(m, t) < 0.9) { startAttack(S, m, k.id, t); return; } }
    if (d < 8.5 && (f.backAt ?? -9) < S.now - 5) { f.backAt = S.now; f.back = S.now + 1.8; }
    if ((f.back ?? 0) > S.now) { const a = yawOf(m.x - t.x, m.z - t.z) + m.mind.slot * 0.7; goTo(S, m, def, m.x + Math.sin(a) * 6, m.z + Math.cos(a) * 6, m.y, def.run, dt); return; }
    if (d > 22 || !clear) { goTo(S, m, def, t.x, t.z, t.y, def.run, dt); return; }
    face(m, def, t.x, t.z, dt, 1.4);
    if (facing(m, t) < 0.25 && mayStrike(S, m, t, true)) { const a = pick(S, m, def, d, (x) => !!x.ranged); if (a) { startAttack(S, m, a.id, t); return; } }
    const a = yawOf(m.x - t.x, m.z - t.z) + (m.mind.slot > 0 ? 0.25 : -0.25); steer(m, t.x + Math.sin(a) * Math.max(d, 11) - m.x, t.z + Math.cos(a) * Math.max(d, 11) - m.z, def.speed);
    if (S.s.tick % 120 === 7) m.mind.slot = -m.mind.slot;
  },
  /** Never hurries, never stops. What it catches it holds. */
  drowned(S, m, def, t, dt) {
    if ((m.mind.flags.holds ?? 0) > S.now && has(t, 'grabbed')) { face(m, def, t.x, t.z, dt); return; }
    const wet = m.y < surface(S.env, m.y) - 0.2;
    brawl(S, m, def, t, { ring: 3.6, run: (d2(m, t) > 9 ? def.run : def.run * 0.72) * (wet ? 1.35 : 1) }, dt);
  },
  /** Advances behind the shield; the armour gives way once its balance is broken. */
  knight(S, m, def, t, dt) {
    const d = d2(m, t), f = m.mind.flags;
    if (d > 4 && !has(m, 'guardUp') && (f.guardAt ?? -9) < S.now - 6) { f.guardAt = S.now; addStatus(S, m, { id: 'guardUp', dur: 2.6 }, m.id); }
    if (brawl(S, m, def, t, { ring: 4.4, run: d > 10 ? def.run : def.speed * 1.7 }, dt)) dropStatus(S, m, 'guardUp');
  },
  /** Slips out of the world, comes back behind you, and is only solid when it strikes. Light holds it here. */
  wraith(S, m, def, t, dt) {
    const f = m.mind.flags, d = d2(m, t), lit = isPlayer(t) && (has(t, 'daybreak') || has(t, 'sanctuary') || t.prog.equipped.amulet && t.prog.items.some((i) => i.uid === t.prog.equipped.amulet && i.def === 'u_lastcandle') && d < 9);
    if (lit) { dropStatus(S, m, 'ethereal'); f.next = S.now + 2; }
    if (has(m, 'ethereal')) {
      const a = t.yaw + Math.PI + m.mind.slot * 0.8, r = f.far ? 11 : 2.3, gx = t.x + Math.sin(a) * r, gz = t.z + Math.cos(a) * r;
      if (S.now >= (f.appear ?? 0)) { const y = S.env.floor(gx, gz, t.y + 1); if (y !== null && Math.abs(y - t.y) < 3) { m.x = gx; m.z = gz; m.y = y; S.emit({ t: 'effect', id: m.id, effect: 'appear', target: null, x: gx, y, z: gz }); } m.yaw = yawOf(t.x - m.x, t.z - m.z); dropStatus(S, m, 'ethereal'); f.rest = 0; m.mind.commit = S.now + 1.5; f.next = S.now + S.rng.range(4.5, 7); return; }
      steer(m, gx - m.x, gz - m.z, def.run); face(m, def, t.x, t.z, dt); return;
    }
    if ((f.next ?? 0) <= S.now && S.now - m.moodAt > 0.7) { f.next = S.now + 6; f.far = S.rng.chance(0.4) ? 1 : 0; f.appear = S.now + 1.3; m.mind.slot = S.rng.range(-1, 1); addStatus(S, m, { id: 'ethereal', dur: 2 }, m.id); S.emit({ t: 'effect', id: m.id, effect: 'vanish', target: null, x: m.x, y: m.y, z: m.z }); return; }
    if (d > 6 && mayStrike(S, m, t, true) && facing(m, t) < 0.4) { const b = pick(S, m, def, d, (a) => !!a.ranged); if (b && sees(S, m, def, t)) { startAttack(S, m, b.id, t); return; } }
    brawl(S, m, def, t, { ring: 7, run: def.speed * 1.8, filter: (a) => !a.ranged }, dt);
  },
  golem(S, m, def, t, dt) {
    const d = d2(m, t);
    if (facing(m, t) < 0.5 && (m.mind.flags.rest ?? 0) < S.now) { const a = pick(S, m, def, d); if (a && (!a.ranged || sees(S, m, def, t))) { startAttack(S, m, a.id, t); return; } }
    if (d > reach(def) * 0.9) goTo(S, m, def, t.x, t.z, t.y, d > 12 ? def.run : def.speed * 1.5, dt); else face(m, def, t.x, t.z, dt);
  },
  king(S, m, def, t, dt) {
    const f = m.mind.flags, d = d2(m, t);
    const next = m.hp <= m.hpMax * 0.33 + 2 ? 3 : m.hp <= m.hpMax * 0.66 + 2 ? 2 : 1;
    if (next > m.phase) {
      m.phase = next; m.mood = 'phase'; m.moodAt = S.now; f.phaseUntil = S.now + 4.2; f.rest = S.now + 4.6; m.poise = m.poiseMax; m.statuses = [];
      say(S, BOSS_PHASE[`drownedKing:${next}`]); S.emit({ t: 'phase', id: m.id, phase: next });
      const home = m.mind.home;
      for (const q of spawnGroup(S, { id: `${m.id}:adds`, spot: { place: 'crypt', dx: 0, dz: 0, marker: 'boss_king', alt: ['crypt_boss', 'boss_arena'], interior: true }, radius: 9, level: Math.max(1, m.level - 1), units: [{ def: next === 2 ? 'drowned' : 'drowned', n: 2, perPlayer: 1 }], respawn: 0 }, true)) { q.target = t.id; q.mind.threat[t.id] = 5; if (Math.hypot(q.x - home.x, q.z - home.z) > 25) { q.x = home.x + S.rng.range(-8, 8); q.z = home.z + S.rng.range(-8, 8); q.y = home.y; } }
      m.mind.cd.hands = S.now + 6; m.mind.cd.undertow = S.now + 9;
      // The candles from the hall outside keep their promise: with every turn of the fight one of them flares up.
      for (const q of S.players) if (alive(q) && q.inside === m.inside) { heal(S, q, q, q.hpMax * 0.45); S.emit({ t: 'info', to: q.id, text: next === 2 ? T('Odakint az egyik gyertyád fellobban. Valaki melletted áll.', 'Outside, one of your candles flares up. Someone stands beside you.') : T('Fellobban a második gyertya is. Az utolsó a tiéd.', 'The second candle flares up as well. The last one is yours.') }); }
      return;
    }
    // From the second phase on the hall itself is against you.
    if (m.phase >= 2 && (f.floodAt ?? 0) <= S.now) {
      f.floodAt = S.now + (m.phase === 3 ? 9 : 12);
      for (let i = 0; i < 1 + S.players.length; i++) { const w = S.rng.range(0, Math.PI * 2), r = S.rng.range(3, 13), x = m.mind.home.x + Math.cos(w) * r, z = m.mind.home.z + Math.sin(w) * r; addZone(S, m, 'deepWater', x, S.env.floor(x, z, m.mind.home.y + 1) ?? m.mind.home.y, z, {}); }
    }
    if (facing(m, t) < 0.6 && (f.rest ?? 0) < S.now) { const a = pick(S, m, def, d); if (a && (!a.ranged || sees(S, m, def, t))) { startAttack(S, m, a.id, t); if (a.id === 'rise') S.emit({ t: 'effect', id: m.id, effect: 'sink', target: null, x: m.x, y: m.y, z: m.z }); return; } }
    if (d > 4.2) goTo(S, m, def, t.x, t.z, t.y, d > 9 ? def.run : def.speed * 1.35, dt); else face(m, def, t.x, t.z, dt);
  },
};

/** Shades follow their owner and pick their own fights; doubles just stand there and are hated. */
function pet(S: Sim, m: MonsterState, def: MonsterDef, dt: number): void {
  const o = m.owner ? S.s.players[m.owner] : undefined;
  if (!o) { m.until = S.now; return; }
  if (def.brain === 'decoy') return;
  let best: MonsterState | null = null, bd = 1e9;
  for (const q of S.monsters) if (hostile(q) && q.inside === m.inside && !has(q, 'ethereal') && q.mood !== 'return') { const d = d2(q, m) + (q.target ? 0 : 12); if (d2(q, o) < 20 && d < bd) { bd = d; best = q; } }
  if (best) {
    m.target = best.id; const d = d2(m, best), r = 2 + monsterDef(best.def).radius;
    if (d < r + 0.6 && facing(m, best) < 0.7 && (m.mind.flags.rest ?? 0) < S.now) { startAttack(S, m, 'claw', best); return; }
    if (d > r) goTo(S, m, def, best.x, best.z, best.y, def.run, dt); else face(m, def, best.x, best.z, dt, 2);
    return;
  }
  m.target = null; const d = d2(m, o);
  if (d > 25) { m.x = o.x - Math.sin(o.yaw) * 2; m.z = o.z - Math.cos(o.yaw) * 2; m.y = o.y; } else if (d > 3.2) goTo(S, m, def, o.x, o.z, o.y, clamp(d * 1.5, 2, def.run), dt);
}
