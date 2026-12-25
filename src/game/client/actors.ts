/** Bodies on screen: other players, monsters and villagers. Positions are interpolated, animations follow events. */
import { Vector3, type Camera } from 'three';
import type { AnimName, CharacterFactory, CharacterView, PlayOpts, RenderApi, WeaponModelId } from '../../core/contracts';
import { monsterDef } from '../../data/monsters';
import type { ActionDef, MonsterAttackDef, NpcDef } from '../../data/defs';
import { RACE_DEFS } from '../../data/races';
import { NPC_LIST } from '../../data/story';
import { isNight } from '../../data/balance';
import { npcVisible } from '../sim/cond';
import { resolveSpot } from '../sim/env';
import { clamp, damp, lerp, lerpAngle, turnTo, yawOf } from '../sim/math';
import type { Id, MonsterState, PlayerState, SimState } from '../sim/types';
import { MV } from '../sim/types';
import type { TargetView } from './fighter';
import type { Physics } from './physics';
import { upload } from './slim';

/** Fraction of an attack clip at which the blow lands. The clip is stretched so that this moment meets the strike. */
const STRIKE: Partial<Record<AnimName, number>> = { slash1: 0.42, slash2: 0.42, slash3: 0.5, heavy: 0.52, stab1: 0.42, stab2: 0.45, stab3: 0.5, dualSpin: 0.5, shieldBash: 0.45, castHeavy: 0.5, castUp: 0.55, cast1: 0.45, cast2: 0.45, bowRelease: 0.7, roar: 0.5, howl: 0.5, channel: 0.8 };
export const strikeAt = (a: AnimName): number => STRIKE[a] ?? 0.45;

interface Sample { t: number; x: number; y: number; z: number; yaw: number }
export class Actor {
  view: CharacterView | null = null; x = 0; y = 0; z = 0; yaw = 0; vx = 0; vz = 0; speedY = 0; gone = false; height = 1.8;
  private buf: Sample[] = []; private flash = 0; private dissolve = 0; private ghost = 0; freeze = 0; dead = false; deadAt = 0; private weapons = ''; private drawn = false; private action: AnimName | null = null; private frozen = 0; private burning = 0; looking = new Vector3(); inside = false; lastTick = -1;
  /** Strength of the white blink of a blow. The eye is used to the dark at night and under ground, so it is weaker there. */ static flashGain = 0.42;
  constructor(readonly id: Id, readonly kind: 'player' | 'monster' | 'npc', readonly def: string) {}

  push(t: number, x: number, y: number, z: number, yaw: number): void {
    const last = this.buf[this.buf.length - 1];
    if (last && Math.hypot(x - last.x, z - last.z) + Math.abs(y - last.y) > 6) this.buf = []; // teleported
    this.buf.push({ t, x, y, z, yaw }); if (this.buf.length > 24) this.buf.shift();
    if (this.buf.length === 1) { this.x = x; this.y = y; this.z = z; this.yaw = yaw; }
  }
  sample(t: number, dt: number): void {
    const b = this.buf; if (!b.length) return;
    let i = b.length - 1; while (i > 0 && b[i - 1]!.t > t) i--;
    const q = b[i]!, p = b[Math.max(0, i - 1)]!, k = q.t > p.t ? clamp((t - p.t) / (q.t - p.t), 0, 1.4) : 1, ox = this.x, oz = this.z, oy = this.y;
    this.x = lerp(p.x, q.x, k); this.y = lerp(p.y, q.y, k); this.z = lerp(p.z, q.z, k); this.yaw = lerpAngle(p.yaw, q.yaw, clamp(k, 0, 1));
    if (dt > 0) { this.vx = damp(this.vx, (this.x - ox) / dt, 14, dt); this.vz = damp(this.vz, (this.z - oz) / dt, 14, dt); this.speedY = damp(this.speedY, (this.y - oy) / dt, 14, dt); if (Math.hypot(this.vx, this.vz) > 25) this.vx = this.vz = 0; }
  }
  play(name: AnimName, o?: PlayOpts): void { this.action = name; void this.view?.play(name, o); }
  stop(fade = 0.15): void { this.action = null; this.view?.stopAction(fade); }
  /** Plays an attack so that its blow lands after `windup` seconds. */
  strike(name: AnimName, windup: number, recover: number): void { const f = strikeAt(name); this.play(name, { duration: Math.min(windup / f, windup + recover * 1.1 + 0.15), fade: 0.12 }); }
  hit(strength: number): void { this.flash = Math.max(this.flash, strength); }
  arm(main: WeaponModelId, off: WeaponModelId, drawn: boolean): void { const k = `${main}|${off}`; if (!this.view) return; if (k !== this.weapons) { this.weapons = k; this.view.setWeapon(main, off); } if (drawn !== this.drawn) { this.drawn = drawn; this.view.setWeaponDrawn(drawn); } }
  locomotion(o: { grounded: boolean; swimming: boolean; crouching: boolean; combat: boolean }): void {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    this.view?.setLocomotion({ forward: this.vx * s + this.vz * c, right: -this.vx * c + this.vz * s, vertical: this.speedY, ...o });
  }
  effects(dt: number, st: { stealth: number; frozen: boolean; burning: boolean; dissolve: number; /** Cold sheen that is always there, 0..1. */ cold?: number }): void {
    const v = this.view; if (!v) return;
    if (this.flash > 0) { this.flash = Math.max(0, this.flash - dt * 7); v.setEffect('flash', this.flash * Actor.flashGain * (this.height > 2.5 ? 0.45 : 1)); }
    const g = damp(this.ghost, st.stealth, 6, dt); if (Math.abs(g - this.ghost) > 1e-3) { this.ghost = g; v.setEffect('stealth', g < 0.01 ? 0 : g); }
    const f = damp(this.frozen, st.frozen ? 1 : st.cold ?? 0, 9, dt); if (Math.abs(f - this.frozen) > 1e-3) { this.frozen = f; v.setEffect('frozen', f < 0.01 ? 0 : f); }
    const b = damp(this.burning, st.burning ? 1 : 0, 5, dt); if (Math.abs(b - this.burning) > 1e-3) { this.burning = b; v.setEffect('burning', b < 0.01 ? 0 : b); }
    if (st.dissolve !== this.dissolve) { this.dissolve = st.dissolve; v.setEffect('dissolve', st.dissolve); }
  }
  show(dt: number, cam: Camera): void {
    const v = this.view; if (!v) return;
    v.root.position.set(this.x, this.y, this.z); v.root.rotation.y = this.yaw;
    const d = Math.hypot(cam.position.x - this.x, cam.position.y - this.y, cam.position.z - this.z); v.root.visible = d < 170 && this.dissolve < 0.995;
    this.freeze = Math.max(0, this.freeze - dt);
    // Who stands outside the picture gets the cheap body and few poses; only the shadow can be seen.
    const e = cam.matrixWorld.elements, ahead = -((this.x - cam.position.x) * e[8]! + (this.y + 1 - cam.position.y) * e[9]! + (this.z - cam.position.z) * e[10]!) / (d || 1);
    if (v.root.visible) v.update(this.freeze > 0 ? dt * 0.06 : dt, d > 7 && ahead < 0.35 ? Math.max(d, 85) : d);
  }
  get current(): AnimName | null { return this.action; }
  targetView(): TargetView { const d = this.kind === 'monster' ? monsterDef(this.def) : null; return { id: this.id, x: this.x, y: this.y, z: this.z, yaw: this.yaw, radius: d?.radius ?? 0.35, height: d?.height ?? this.height, def: d ? this.def : null }; }
}

/** The drowned carry the cold of the lake: in the dark a faint wet sheen and a rim of light make them readable. */
const COLD: Record<string, number> = { drowned: 0.34, drownedKnight: 0.26 };
/** Metres at which a creature gets its body and loses it again. */
const BODY_IN = 125, BODY_OUT = 150;
export class Actors {
  readonly map = new Map<Id, Actor>(); readonly npcs = new Map<string, Actor>();
  private pending = 0; private npcFail = new Set<string>(); private npcCheck = 0;
  /** Told when a body appears or leaves, so that effects can follow. */ onBody: ((a: Actor, on: boolean) => void) | null = null;
  constructor(private factory: CharacterFactory, private render: RenderApi, private ph: Physics, private self: Id) {}

  private make(a: Actor, build: () => Promise<CharacterView>, scale: number): void {
    this.pending++;
    // Shaders are compiled before the body appears: nobody pops into the picture with a stutter.
    const ready = async () => { const v = await build(), r = this.render; if (!a.gone) await upload(r.renderer, v.root); if (!a.gone) await Promise.race([r.renderer.compileAsync(v.root, r.camera, r.scene).catch(() => undefined), new Promise((ok) => setTimeout(ok, 2500))]); return v; };
    ready().then((v) => { if (a.gone) { v.dispose(); return; } a.view = v; a.height = v.height * scale; if (scale !== 1) v.root.scale.multiplyScalar(scale); this.render.scene.add(v.root); this.onBody?.(a, true); }, (e) => { console.warn('[actors]', a.def, e); this.again(a); }).finally(() => { this.pending--; });
  }
  /** A body that failed to load (lost connection) is tried again a little later, so that nobody fights against nothing. */
  private again(a: Actor): void { setTimeout(() => { if (a.gone) return; a.gone = true; if (this.map.get(a.id) === a) this.map.delete(a.id); if (this.npcs.get(a.id) === a) this.npcs.delete(a.id); }, 4000); }
  get loading(): boolean { return this.pending > 0; }
  private drop(a: Actor): void { a.gone = true; if (a.view) { this.onBody?.(a, false); this.render.scene.remove(a.view.root); a.view.dispose(); a.view = null; } }

  /** Reads the state once per simulation tick and moves the bodies every frame. */
  update(s: SimState, now: number, delay: number, dt: number, cam: Camera, focus: { x: number; y: number; z: number; inside: boolean }): void {
    const t = now - delay;
    // Bodies exist only near the player; when several are missing the nearest is made first.
    let first: MonsterState | null = null, fd = BODY_IN;
    if (this.pending <= 2) for (const m of Object.values(s.monsters)) if (!this.map.has(m.id) && m.inside === focus.inside) { const d = Math.hypot(m.x - focus.x, m.z - focus.z); if (d < fd) { fd = d; first = m; } }
    for (const m of Object.values(s.monsters)) {
      let a = this.map.get(m.id);
      if (a && (m.inside !== focus.inside || Math.hypot(m.x - focus.x, m.z - focus.z) > BODY_OUT)) { this.drop(a); this.map.delete(m.id); continue; }
      if (!a) {
        if (m !== first) continue;
        a = new Actor(m.id, 'monster', m.def); this.map.set(m.id, a); const d = monsterDef(m.def), o = m.def === 'decoy' && m.owner ? s.players[m.owner] : undefined;
        this.make(a, () => (o ? this.factory.createPlayer(o.appearance, o.classId) : d.look ? this.factory.createNpc(d.look) : this.factory.createMonster(d.view)), o ? 1 : d.scale); if (d.weapon) { const w = d.weapon; void Promise.resolve().then(() => a!.arm(w[0], w[1], true)); }
      }
      if (a.lastTick !== s.tick) { a.lastTick = s.tick; a.push(s.time, m.x, m.y, m.z, m.yaw); }
      this.monster(a, m, t, dt, now, cam, s);
    }
    for (const p of Object.values(s.players)) {
      if (p.id === this.self) continue;
      let a = this.map.get(p.id);
      if (!a) { a = new Actor(p.id, 'player', p.classId); this.map.set(p.id, a); this.make(a, () => this.factory.createPlayer(p.appearance, p.classId), 1); }
      if (a.lastTick !== s.tick) { a.lastTick = s.tick; a.push(s.time, p.x, p.y, p.z, p.yaw); }
      a.inside = p.inside; a.sample(t, dt); a.arm(p.main, p.off, !!(p.mv & MV.drawn));
      a.locomotion({ grounded: !!(p.mv & MV.grounded), swimming: !!(p.mv & MV.swimming), crouching: !!(p.mv & MV.crouching), combat: !!(p.mv & MV.drawn) });
      a.effects(dt, look(p)); a.show(dt, cam);
    }
    for (const [id, a] of this.map) if (!s.monsters[id] && !s.players[id]) { this.drop(a); this.map.delete(id); }
    if (now >= this.npcCheck || now < this.npcCheck - 2) { this.npcCheck = now + 0.5; this.villagers(s, focus); }
    for (const a of this.npcs.values()) this.villager(a, dt, cam, focus);
  }
  private monster(a: Actor, m: MonsterState, t: number, dt: number, now: number, cam: Camera, s: SimState): void {
    const d = monsterDef(m.def); a.inside = m.inside;
    if (d.weapon) a.arm(d.weapon[0], d.weapon[1], true);
    if (m.mood === 'dead' && !a.dead) { a.dead = true; a.deadAt = now; a.play('death', { fade: 0.12 }); }
    a.sample(t, dt); const hunting = m.mood !== 'idle' && m.mood !== 'return';
    a.locomotion({ grounded: !a.dead, swimming: false, crouching: false, combat: hunting });
    // Rising from water or earth: comes up from below with its first step.
    if (m.mood === 'rise') { const k = clamp(((m.mind?.flags.riseUntil ?? m.moodAt + 1.5) - now) / 1.5, 0, 1); a.y -= k * d.height; }
    const st = m.statuses, has = (id: string) => st.some((q) => q.id === id);
    if (has('lifted')) a.y += 0.9 + Math.sin(now * 3) * 0.08;
    a.effects(dt, { stealth: has('ethereal') ? 0.82 : m.def === 'shade' ? 0.45 : m.def === 'decoy' ? 0.3 : 0, frozen: has('frozen'), burning: has('burn'), cold: COLD[m.def] && (m.inside || isNight(s.hours)) ? COLD[m.def] : 0, dissolve: a.dead ? clamp((now - a.deadAt - (d.boss ? 6 : 2.6)) / 1.9, 0, 1) : 0 });
    if (m.def === 'drownedKing' && a.current === null) { /* resting pose of the factory */ }
    a.show(dt, cam);
  }
  /** The monster announced a blow. */
  attack(id: Id, k: MonsterAttackDef, windup: number): void { this.map.get(id)?.strike(k.anim, windup, k.recover); }
  /** Another player acts. */
  act(id: Id, a: ActionDef): void { const q = this.map.get(id); if (!q) return; q.play(a.anim, { layer: a.layer, duration: a.anim === 'blockIdle' ? undefined : a.dur, fade: 0.08 }); }

  private villagers(s: SimState, f: { x: number; z: number; inside: boolean }): void {
    const p = s.players[this.self]; if (!p) return;
    for (const n of NPC_LIST) {
      const at = resolveSpot(this.ph, n.spot), near = Math.hypot(at.x - f.x, at.z - f.z) < (this.npcs.has(n.id) ? 95 : 75) && !!n.spot.interior === f.inside && npcVisible(n, p, s.hours);
      let a = this.npcs.get(n.id);
      if (near && !a && this.pending < 2 && !this.npcFail.has(n.id)) { a = new Actor(n.id, 'npc', n.id); a.push(0, at.x, at.y, at.z, at.yaw); this.npcs.set(n.id, a); this.make(a, () => this.factory.createNpc(n.look).then((v) => { if (n.anim) void v.play(n.anim, { loop: true }); return v; }, (e) => { this.npcFail.add(n.id); throw e; }), 1); }
      if (!near && a) { this.drop(a); this.npcs.delete(n.id); }
    }
  }
  private villager(a: Actor, dt: number, cam: Camera, f: { x: number; y: number; z: number }): void {
    const n = NPC_LIST.find((q) => q.id === a.def)! as NpcDef, at = resolveSpot(this.ph, n.spot), d = Math.hypot(f.x - at.x, f.z - at.z);
    a.x = at.x; a.y = at.y; a.z = at.z; if (a.view && a.speedY === 0) a.yaw = a.speedY = at.yaw || 1e-6;
    // People turn toward someone who comes close, unless they are sitting.
    if (d < 4.5 && n.anim !== 'sit') a.yaw = turnTo(a.yaw, yawOf(f.x - at.x, f.z - at.z), dt * 2.2); else a.yaw = turnTo(a.yaw, at.yaw, dt * 1.2);
    if (a.view) { a.looking.set(f.x, f.y + 1.6, f.z); a.view.lookAt(d < 7 ? a.looking : null); a.view.setLocomotion({ forward: 0, right: 0, vertical: 0, grounded: true, swimming: false, crouching: false, combat: false }); }
    a.show(dt, cam);
  }
  /** Everything that can be struck by the own player. */
  *hostile(s: SimState): Generator<TargetView> {
    const p = s.players[this.self]; if (!p) return;
    for (const m of Object.values(s.monsters)) { if (m.side !== 0 || m.mood === 'dead' || m.inside !== p.inside || m.statuses.some((q) => q.id === 'ethereal')) continue; const a = this.map.get(m.id); if (a) yield a.targetView(); }
    if (s.arena.active) for (const q of Object.values(s.players)) if (q.id !== p.id && q.life === 'alive' && !(s.arena.mode === 'teams' && q.team === p.team)) { const a = this.map.get(q.id); if (a) yield a.targetView(); }
  }
  dispose(): void { for (const a of [...this.map.values(), ...this.npcs.values()]) this.drop(a); this.map.clear(); this.npcs.clear(); }
}
export const look = (p: PlayerState): { stealth: number; frozen: boolean; burning: boolean; dissolve: number } => ({ stealth: p.statuses.some((s) => s.id === 'stealth') ? 0.75 : 0, frozen: p.statuses.some((s) => s.id === 'frozen'), burning: p.statuses.some((s) => s.id === 'burn'), dissolve: 0 });
export const raceHeight = (race: keyof typeof RACE_DEFS): number => 1.8 * RACE_DEFS[race].scale;
