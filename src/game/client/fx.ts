/** Turns rules into light and sound: every event of the simulation and every move of the own fighter passes here. */
import { DodecahedronGeometry, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { AudioApi, CharacterView, RenderApi, SurfaceKind, VfxApi, VfxHandle, VfxId } from '../../core/contracts';
import { ACTIONS } from '../../data/classes';
import type { ActionDef, CastFx, Element, HitDef, MonsterAttackDef } from '../../data/defs';
import { monsterAttack, monsterDef } from '../../data/monsters';
import { ZONES } from '../../data/zones';
import { footstepId, MONSTER_SFX, spellCastId, spellImpactId, spellTravelId, type SpellFamily } from '../../audio/ids';
import type { AttackState, SimEvent, SimState, ZoneState } from '../sim/types';
import type { Actor, Actors } from './actors';
import type { CameraRig } from './camera';
import type { Shot, TargetView, Vec } from './fighter';

type School = 'ember' | 'frost' | 'storm' | 'holy' | 'shadow' | 'nature' | 'arcane';
/** What the render module offers beyond the contract; everything is optional so that a plain VfxApi works too. */
export interface RichVfx extends VfxApi {
  charge?(school: School, at: Vector3, opts?: object): VfxHandle; weaponTrail?(view: CharacterView, seconds: number, style?: School | 'steel'): VfxHandle;
  ambient?(kind: 'glow', at: Vector3, opts?: object): VfxHandle;
  clear?(): void; onShake?: ((at: Vector3, s: number) => void) | null; setGround?(f: (x: number, z: number) => number): void; readonly ready?: Promise<void>;
}
/** Reach of each area effect at scale 1 (same numbers as VFX_RADIUS of the render module). */
const RADIUS: Partial<Record<VfxId, number>> = { fireExplosion: 3, frostNova: 5, meteor: 4.5, smokeBomb: 3, poison: 2.5, groundSlam: 4, shieldWave: 5, warCry: 6, arrowRain: 4, rootTrap: 2.2, sanctuary: 5, holyLight: 1.6, smite: 2, voidRift: 3.5, summon: 1.6, bossWave: 12, telegraph: 1, curse: 1.2 };
const SCHOOL: Record<Element, School | null> = { physical: null, fire: 'ember', frost: 'frost', storm: 'storm', arcane: 'arcane', holy: 'holy', shadow: 'shadow', nature: 'nature' };
const FAMILY: Record<Element, SpellFamily | null> = { physical: null, fire: 'fire', frost: 'frost', storm: 'lightning', arcane: 'arcane', holy: 'holy', shadow: 'shadow', nature: 'nature' };
export const COLOR: Record<Element, number> = { physical: 0xffe2b8, fire: 0xff7a2a, frost: 0x8fdcff, storm: 0xb9a2ff, arcane: 0x9f8cff, holy: 0xffe08a, shadow: 0x9a4dff, nature: 0x8fd05a };
const STAFF_ELEMENT = { ember: 'fire', frost: 'frost', storm: 'storm', elder: 'arcane' } as const;
const V = (v: Vec, dy = 0): Vector3 => new Vector3(v.x, v.y + dy, v.z);
type Loop = { stop(f?: number): void };
interface Live { shot: Shot; handle: VfxHandle | null; loop: Loop | null; pos: Vector3; mesh: Mesh | null; trail: number }
interface Ground { z: ZoneState; handle: VfxHandle | null; loop: Loop | null; next: number; pos: Vector3 }
export interface SelfBody { id: string; view: () => CharacterView | null; pos: () => Vec; yaw: () => number; body: 'm' | 'f' }

export class Effects {
  private queue: { at: number; f: () => void }[] = []; private shots = new Map<number, Live>(); private zones = new Map<string, Ground>();
  private tells = new Map<string, { h: VfxHandle; a: AttackState; k: MonsterAttackDef; moving: boolean }>(); private gone = new Set<string>();
  private now = 0; private charge: VfxHandle | null = null; private holdLoop: Loop | null = null; private guardFx: VfxHandle | null = null; private idle = 2;
  private rock = new DodecahedronGeometry(0.55, 1); private stone = new MeshStandardMaterial({ color: 0x77736b, roughness: 0.95 });
  constructor(private vfx: RichVfx, private audio: AudioApi, private render: RenderApi, private actors: Actors, private cam: CameraRig, private self: SelfBody) {}

  later(seconds: number, f: () => void): void { if (seconds <= 0) f(); else this.queue.push({ at: this.now + seconds, f }); }
  sfx(id: string, at?: Vec | null, volume = 1, rate?: number): void {
    if (id === 'war_cry') id = `war_cry_${this.self.body}`;
    this.audio.sfx(id, { at: at ? V(at, 1) : undefined, volume, rate });
  }
  spawn(id: VfxId, at: Vector3, o?: Parameters<VfxApi['spawn']>[2]): VfxHandle { return this.vfx.spawn(id, at, o); }
  /** Area effect that covers exactly `radius` metres. */
  area(id: VfxId, at: Vec, radius: number, o: Parameters<VfxApi['spawn']>[2] = {}): VfxHandle { return this.vfx.spawn(id, V(at, 0.05), { ...o, scale: radius / (RADIUS[id] ?? 2) }); }
  private hand(view: CharacterView | null, fallback: Vec): Vector3 {
    const p = new Vector3(); if (!view) return V(fallback, 1.4);
    view.weaponTip(p); return Number.isFinite(p.x) && Math.hypot(p.x - fallback.x, p.z - fallback.z) < 3 ? p : V(fallback, 1.4);
  }

  // ---------------------------------------------------------------- actions of anyone
  action(a: ActionDef, view: CharacterView | null, at: () => Vec, yaw: () => number, speed: number, point: Vec): void {
    const p = at(), style = SCHOOL[a.family] ?? 'steel', melee = a.hits.find((h) => h.kind === 'melee');
    if (view && melee) {
      this.later(Math.max(0, melee.at / speed - 0.16), () => { this.vfx.weaponTrail?.(view, 0.34, style); });
      if (a.slot !== 'light') this.later(melee.at / speed - 0.03, () => { const q = at(), w = yaw(); this.spawn(a.id.startsWith('r_') ? 'daggerTrail' : 'slashTrail', V(q, 1.15), { dir: new Vector3(Math.sin(w), 0, Math.cos(w)), scale: melee.range / 2.6, color: a.family === 'physical' ? undefined : COLOR[a.family] }); });
    }
    for (const s of a.sfx ?? []) this.later(s.at / speed, () => this.sfx(s.id, at()));
    if (a.slot === 'heavy' || a.slot === 'ult') this.sfx(`effort_${this.self.body}`, p, 0.6);
    for (const f of a.fx ?? []) this.later(f.at / speed, () => this.cast(f, a, view, at(), yaw(), point));
    if (a.motion?.kind === 'blink') { const o = V(p, 1); this.later(a.motion.from / speed + 0.05, () => this.spawn(a.family === 'shadow' ? 'shadowStep' : 'blink', o, { target: V(at(), 1), color: a.family === 'storm' ? COLOR.storm : undefined })); }
  }
  private cast(f: CastFx, a: ActionDef, view: CharacterView | null, p: Vec, yaw: number, point: Vec): void {
    const s = Math.sin(yaw), c = Math.cos(yaw), dir = new Vector3(s, 0, c);
    const at = f.where === 'hand' ? this.hand(view, p)
      : f.where === 'front' ? new Vector3(p.x + s * 2.4, p.y + (a.hits[0]?.kind === 'melee' ? 0.9 : 0.05), p.z + c * 2.4)
      : f.where === 'aim' ? V(point) : V(p, ['blink', 'arcaneShield', 'chainLightning'].includes(f.id) ? 1 : 0.05);
    this.spawn(f.id, at, { dir, scale: f.scale, color: f.color, duration: f.dur, follow: f.where === 'follow' ? view?.root : undefined, target: f.id === 'chainLightning' ? new Vector3(p.x + s * 4, p.y + 0.4, p.z + c * 4) : undefined });
  }
  charging(a: ActionDef | null, view: CharacterView | null, at: Vec): void {
    this.charge?.stop(); this.charge = null; this.holdLoop?.stop(0.1); this.holdLoop = null;
    if (!a) return;
    const school = SCHOOL[a.family];
    if (school && this.vfx.charge) { this.charge = this.vfx.charge(school, this.hand(view, at), { scale: 0.55 }); this.holdLoop = this.audio.loop('channel', { at: V(at, 1.2), volume: 0.35 }); }
    else if (a.tags?.includes('draw')) this.sfx('bow_draw', at);
  }
  /** The heavy attack is fully charged: a glint and a tone say "now". */
  charged(view: CharacterView | null, at: Vec, a: ActionDef | null): void {
    const f = a ? FAMILY[a.family] : null;
    this.spawn('hitSpark', this.hand(view, at), { scale: 0.7, color: a ? COLOR[a.family] : undefined }); this.sfx(f ? spellCastId(f) : 'equip_weapon', at, 0.55, 1.35);
  }
  guard(on: boolean, a: ActionDef, view: CharacterView | null, at: Vec): void {
    this.guardFx?.stop(); this.guardFx = null;
    if (on && a.family !== 'physical') this.guardFx = this.spawn('arcaneShield', V(at, 1), { follow: view?.root, color: COLOR[a.family], scale: 1, duration: 60 });
  }
  /** Feedback of the own hit, at once and without waiting for the host. */
  landed(a: ActionDef, h: HitDef, list: TargetView[], at: Vec): void {
    const heavy = a.slot !== 'light', el = 'element' in h ? h.element : 'physical', p = this.self.pos();
    for (const t of list.slice(0, 5)) {
      const dx = p.x - t.x, dz = p.z - t.z, l = Math.hypot(dx, dz) || 1, dir = new Vector3(dx / l, 0.35, dz / l);
      const q = h.kind === 'projectile' ? V(at) : new Vector3(t.x + (dx / l) * t.radius * 0.8, t.y + Math.min(t.height * 0.62, 1.5), t.z + (dz / l) * t.radius * 0.8);
      if (el === 'physical') { this.spawn('hitSpark', q, { dir, scale: heavy ? 1.35 : 0.9 }); this.sfx(this.material(t.def, a), t, heavy ? 1 : 0.8); }
      else { this.spawn('hitMagic', q, { dir, scale: heavy ? 1.3 : 0.8, color: COLOR[el] }); this.sfx(h.kind === 'melee' ? 'hit_flesh' : spellImpactId(FAMILY[el]!), t, heavy ? 1 : 0.7); }
      const actor = this.actors.map.get(t.id); if (actor) { actor.hit(heavy ? 1 : 0.65); actor.freeze = Math.max(actor.freeze, (a.stop ?? 0.03) + 0.02); }
    }
  }
  private material(def: string | null, a: ActionDef): string {
    const b = def ? monsterDef(def).brain : '';
    if (a.hits[0]?.kind === 'projectile') return b === 'golem' ? 'arrow_hit_stone' : 'arrow_hit_flesh';
    if (b === 'golem') return 'hit_stone';
    if (a.id.startsWith('r_')) return 'dagger_stab';
    return b === 'knight' || b === 'king' ? 'hit_armor' : a.id.startsWith('c_') ? 'mace_hit' : 'hit_flesh';
  }
  bolt(from: Vec, path: Vec[], el: Element, a?: ActionDef): void {
    const drain = !!a?.tags?.includes('drain'); let o = V(from);
    for (const q of path) { this.spawn(drain ? 'soulDrain' : 'chainLightning', drain ? V(from) : o, { target: V(q), color: el === 'storm' || drain ? undefined : COLOR[el], duration: drain ? 0.36 : undefined }); o = V(q); }
  }

  // ---------------------------------------------------------------- projectiles
  shot(s: Shot): void {
    const look = s.def?.look ?? (s.foe?.shape.kind === 'projectile' ? s.foe.shape.look : 'arrow'), el: Element = s.def?.element ?? s.foe?.element ?? 'physical';
    const pos = new Vector3(s.x, s.y, s.z), dir = new Vector3(s.vx, s.vy, s.vz).normalize(), live: Live = { shot: s, handle: null, loop: null, pos, mesh: null, trail: 0 }, f = FAMILY[el];
    // A thrown boulder is a real stone; the king's wave is drawn as water breaking along its path.
    if (look === 'groundSlam') { live.mesh = new Mesh(this.rock, this.stone); live.mesh.castShadow = true; live.mesh.scale.setScalar(s.radius * 1.5); this.render.scene.add(live.mesh); }
    else if (look !== 'bossWave' && look !== 'splash') live.handle = this.spawn(look, pos.clone(), { dir, scale: s.scale, color: s.def?.color ?? (look === 'poison' ? 0xdedede : undefined) });
    if (f && (s.scale > 0.6 || s.foe)) live.loop = this.audio.loop(spellTravelId(f), { at: pos, volume: 0.5 });
    if (s.ghost && s.n === 0) this.sfx(f ? spellCastId(f) : 'bow_release', pos, 0.7);
    this.shots.set(s.key, live);
  }
  shotEnd(s: Shot, at: Vec, hit: boolean): void {
    const l = this.shots.get(s.key), p = V(at), el: Element = s.def?.element ?? s.foe?.element ?? 'physical', f = FAMILY[el], boom = s.def?.explode;
    if (s.dead && l) {
      l.pos.copy(p); l.handle?.setPosition(p); l.handle?.stop(); l.loop?.stop(0.08);
      if (l.mesh) { this.render.scene.remove(l.mesh); this.spawn('groundSlam', V(at, 0.05), { scale: 0.6 }); this.sfx('hit_stone', at); }
      this.shots.delete(s.key);
    }
    if (boom) {
      const id = s.def!.impact ?? 'fireExplosion'; this.spawn(id, p, { scale: boom.radius / (RADIUS[id] ?? 3), color: s.def!.color });
      this.sfx(el === 'fire' ? 'fire_explosion' : spellImpactId(f ?? 'arcane'), at); this.near(at, 0.32 * (boom.radius / 3), 16);
    } else if (!hit) { this.sfx(f ? spellImpactId(f) : 'arrow_hit_wood', at, 0.6); if (f) this.spawn('hitMagic', p, { scale: 0.6, color: COLOR[el] }); else this.spawn('dust', p, { scale: 0.35 }); }
    else if (s.foe) this.sfx(f ? spellImpactId(f) : 'arrow_hit_flesh', at, 0.8);
  }

  // ---------------------------------------------------------------- warnings
  private warn(a: AttackState): void {
    const d = monsterDef(a.def), k = monsterAttack(d, a.atk), sh = k.shape, left = a.hitAt - this.now, actor = this.actors.map.get(a.src);
    if (k.sfx) this.later(k.tell === 'red' ? 0 : left - 0.2, () => { if (!this.gone.has(a.id)) this.sfx(k.sfx!, this.actors.map.get(a.src) ?? a, 1, d.scale > 1.2 ? 0.8 : d.id === 'direwolf' ? 0.82 : undefined); });
    if (d.brain === 'shade') return;
    const color = k.tell === 'red' ? 0xff3a22 : k.element === 'frost' ? 0x4fc3d6 : k.element === 'shadow' ? 0x9a4dff : k.element === 'nature' ? 0x9ccf4f : 0xff7a3a;
    if (sh.kind === 'pools') { for (const p of a.pts) this.area('telegraph', p, sh.radius, { color, duration: Math.max(0.2, p.t - this.now) }); return; }
    // Red: cannot be blocked, get out of the way.
    if (k.tell === 'red') { this.sfx('telegraph', actor ?? a, 0.8); if (actor) this.spawn('hitSpark', new Vector3(actor.x, actor.y + d.height * 1.02, actor.z), { color: 0xff2a1a, scale: 1.1 }); }
    if (sh.kind === 'circle' && sh.radius > 0.6 && k.tell !== 'flash') this.tells.set(a.id, { h: this.area('telegraph', this.spot(a, k), sh.radius, { color, duration: left }), a, k, moving: true });
    else if (sh.kind === 'line' && k.tell === 'red') this.tells.set(a.id, { h: this.spawn('telegraph', V(a, 0.05), { target: new Vector3(a.x + Math.sin(a.yaw) * sh.length, a.y + 0.05, a.z + Math.cos(a.yaw) * sh.length), scale: sh.width, color, duration: left }), a, k, moving: false });
    else if (sh.kind === 'ring') this.area('telegraph', a, 2.4, { color, duration: left });
  }
  private spot(a: AttackState, k: MonsterAttackDef): Vec { const r = k.shape.kind === 'circle' ? k.shape.ahead : 0; return { x: a.x + Math.sin(a.yaw) * r, y: a.y, z: a.z + Math.cos(a.yaw) * r }; }
  /** What the blow itself looks like when it lands. */
  private blow(a: AttackState): void {
    const k = monsterAttack(monsterDef(a.def), a.atk), sh = k.shape, left = a.hitAt - this.now, go = (t: number, f: () => void) => this.later(t, () => { if (!this.gone.has(a.id)) f(); });
    if (sh.kind === 'ring') go(left, () => { this.spawn('bossWave', V(a, 0.05), { scale: sh.max / 12, duration: sh.max / sh.speed }); this.sfx('boss_wave', a); this.near(a, 0.4); });
    else if (sh.kind === 'pools') for (const p of a.pts) go(p.t - this.now, () => { this.area(k.vfx ?? 'poison', p, sh.radius, { duration: 1 }); this.sfx(k.element === 'nature' ? 'nature_impact' : 'splash_big', p, 0.6); });
    else if (k.vfx) go(left, () => { const p = this.spot(this.tells.get(a.id)?.a ?? a, k); this.area(k.vfx!, p, sh.kind === 'circle' ? sh.radius * 1.2 : 2.4); this.sfx('ground_slam', p); this.near(p, 0.5); });
  }

  // ---------------------------------------------------------------- areas
  private zone(z: ZoneState): void {
    const d = ZONES[z.def]; if (!d) return;
    const pos = V(z, 0.05), left = Math.max(0.1, z.until - this.now), g: Ground = { z, handle: null, loop: null, next: z.at + d.delay, pos };
    const lasting = ['smokeBomb', 'poison', 'sanctuary', 'voidRift', 'rootTrap', 'arrowRain', 'meteor', 'arcaneShield'].includes(d.vfx);
    if (['emberRing', 'everwinter', 'static', 'hail', 'deepWater', 'slowtime'].includes(z.def)) g.handle = this.area('telegraph', pos, z.radius, { color: d.color ?? COLOR[d.element], duration: left });
    else if (z.def === 'whisperPull') g.handle = this.spawn('voidRift', pos, { scale: 1.1, color: d.color, duration: left });
    else if (lasting) g.handle = this.area(d.vfx, pos, z.radius, { color: d.color, duration: left });
    else this.later(d.delay, () => this.area(d.vfx, pos, z.radius, { color: d.color, duration: d.vfx === 'bossWave' ? 0.7 : undefined }));
    if (d.loop) g.loop = this.audio.loop(d.loop, { at: g.pos, volume: 0.6 });
    if (['groundSlam', 'shieldWave', 'bossWave'].includes(d.vfx)) this.later(d.delay, () => { this.sfx('ground_slam', pos); this.near(pos, 0.3); });
    this.zones.set(z.id, g);
  }
  private zoneTick(g: Ground, state: SimState): void {
    const z = state.zones[g.z.id] ?? g.z, d = ZONES[z.def]!, r = z.radius;
    if (d.follow || z.mods.walk) { const o = this.posOf(z.owner); if (o) { g.pos.set(o.x, o.y + 0.05, o.z); g.handle?.setPosition(g.pos); } }
    if (this.now < g.next) return;
    const a = Math.random() * 6.283, q = Math.sqrt(Math.random()) * r, at = new Vector3(g.pos.x + Math.cos(a) * q, g.pos.y, g.pos.z + Math.sin(a) * q);
    switch (z.def) {
      case 'emberRing': g.next = this.now + 0.13; this.spawn('fireExplosion', new Vector3(g.pos.x + Math.cos(a) * r * 0.92, g.pos.y + 0.1, g.pos.z + Math.sin(a) * r * 0.92), { scale: 0.2 }); break;
      case 'hail': g.next = this.now + 0.14; this.spawn('frostLance', new Vector3(at.x + 1.2, at.y + 9, at.z), { target: at, duration: 0.32, scale: 0.55 }); break;
      case 'everwinter': g.next = this.now + 0.2; this.spawn('frostNova', at, { scale: 0.22 }); break;
      case 'static': g.next = this.now + 0.4; this.spawn('chainLightning', new Vector3(at.x, at.y + 5, at.z), { target: at }); break;
      case 'caltrops': g.next = this.now + 0.6; this.spawn('dust', at, { scale: 0.3 }); break;
      case 'deepWater': g.next = this.now + 0.45; this.spawn('splash', at, { scale: 0.6 }); break;
      default: g.next = Infinity;
    }
  }

  // ---------------------------------------------------------------- events of the host
  event(e: SimEvent, s: SimState): void {
    const actor = 'id' in e && typeof e.id === 'string' ? this.actors.map.get(e.id) : undefined;
    switch (e.t) {
      case 'cast': {
        const a = ACTIONS.get(e.action); if (e.id === this.self.id || !actor || !a) break;
        this.actors.act(e.id, a); this.action(a, actor.view, () => actor, () => actor.yaw, 1, e.point);
        for (const h of a.hits) if (h.kind === 'bolt') this.later(h.at, () => { const t = e.target ? this.posOf(e.target) : null; this.bolt(V(actor, 1.4), [t ? V(t, 1) : e.point], h.element, a); });
        break;
      }
      case 'attack': this.actors.attack(e.a.src, monsterAttack(monsterDef(e.a.def), e.a.atk), e.a.hitAt - this.now); this.warn(e.a); this.blow(e.a); break;
      case 'lock': {
        const t = this.tells.get(e.id); if (t) { t.a = { ...t.a, x: e.x, y: e.y, z: e.z, yaw: e.yaw }; t.h.setPosition(V(this.spot(t.a, t.k), 0.05)); t.moving = false; }
        // A glint on the weapon: from here on the blow goes where it goes.
        const a = s.attacks[e.id], q = a && this.actors.map.get(a.src); if (q?.view && a && monsterDef(a.def).brain !== 'shade' && monsterAttack(monsterDef(a.def), a.atk).tell === 'flash') this.spawn('hitSpark', this.hand(q.view, q), { scale: 0.5, color: 0xfff2cc });
        break;
      }
      case 'cancelAttack': if (this.gone.size > 60) this.gone.clear(); this.gone.add(e.id); this.tells.get(e.id)?.h.stop(); this.tells.delete(e.id); break;
      case 'damage': this.damage(e, s); break;
      case 'avoid':
        if (e.how === 'parry') { this.spawn('blockSpark', V(e), { scale: 1.7 }); this.sfx('shield_parry', e); }
        else if (e.how === 'immune') this.spawn('hitMagic', V(e), { scale: 0.5, color: 0x9fb4c4 });
        else if (e.how === 'perfect' && e.dst === this.self.id) this.sfx('dodge', e, 1, 0.8);
        break;
      case 'heal': { const p = this.posOf(e.dst); if (p && e.amount > 3) { this.spawn('heal', V(p, 0.05), { follow: this.viewOf(e.dst)?.root }); this.sfx('heal', p, 0.6); } break; }
      case 'reaction': this.spawn(e.id === 'shatter' ? 'frostNova' : 'fireExplosion', V(e, 0.6), { scale: e.radius / (e.id === 'shatter' ? 5 : 3) }); this.sfx(e.id === 'shatter' ? 'frost_impact' : 'fire_impact', e); this.near(e, 0.25); break;
      case 'zone': this.zone(e.z); break;
      case 'zoneEnd': { const g = this.zones.get(e.id); if (g) { g.handle?.stop(); g.loop?.stop(0.4); this.zones.delete(e.id); } break; }
      case 'pulse': {
        const d = ZONES[e.def.split(':')[0]!];
        if (e.def === 'meteor:impact') { this.sfx('meteor_impact', e); this.near(e, 0.9, 30); }
        else if (e.def.endsWith(':end') && d) { this.area(d.end?.vfx ?? 'fireExplosion', V(e, 0.8), d.end?.radius ?? 5, { color: d.color }); this.sfx(spellImpactId(FAMILY[d.element] ?? 'arcane'), e); this.near(e, 0.4); }
        else if (e.def.endsWith(':snap')) { this.area('rootTrap', e, 2.4, { duration: 3 }); this.sfx('root_trap', e); }
        else if (e.at) { this.spawn('chainLightning', V(e, 5), { target: V(e.at) }); this.sfx('lightning_impact', e.at, 0.6); }
        break;
      }
      case 'effect': this.effect(e); break;
      case 'stagger': if (actor) { actor.play(e.long ? 'knockdown' : 'stagger', { fade: 0.08 }); this.spawn('shieldWave', V(actor, 0.05), { scale: 0.35 }); this.sfx('hit_armor', actor); } break;
      case 'aggro': if (actor) this.voice(actor, 'idle'); break;
      case 'howl': this.sfx('wolf_howl', actor); if (actor) this.spawn('warCry', V(actor, 0.1), { scale: 0.7, color: 0x9fb4c4 }); break;
      case 'horn': actor?.play('howl', { duration: 1.2 }); this.sfx('bandit_alert', actor, 1, 0.8); break;
      case 'death':
        if (!actor) break;
        if (actor.kind === 'monster') { const d = monsterDef(actor.def); this.voice(actor, 'death'); this.later(d.boss ? 6 : 2.5, () => this.spawn('death', V(actor, 0.3), { scale: Math.max(0.8, d.height / 1.8), color: d.undead ? 0x6fd0c8 : undefined })); }
        else { actor.play('death'); this.sfx('death_m', actor); }
        break;
      case 'phase': if (actor) { actor.play('roar', { duration: 2.4 }); this.sfx(actor.def === 'drownedKing' ? 'king_roar' : 'bandit_alert', actor); this.spawn('bossWave', V(actor, 0.05), { scale: 0.9, duration: 0.9 }); this.near(actor, 0.7, 40); } break;
      case 'level': { const p = this.posOf(e.id); if (p) this.spawn('levelUp', V(p, 0.05), { follow: this.viewOf(e.id)?.root }); if (e.id === this.self.id) this.sfx('level_up'); break; }
      case 'potion': this.sfx('potion_drink', this.posOf(e.id)); break;
      case 'swap': { const p = this.posOf(e.id), el = STAFF_ELEMENT[e.staff]; if (p) { this.spawn('hitMagic', this.hand(this.viewOf(e.id), p), { color: COLOR[el], scale: 0.9 }); this.sfx(spellCastId(FAMILY[el]!), p, 0.5, 1.2); } break; }
      case 'revived': { const p = this.posOf(e.id); actor?.stop(); if (p) { this.spawn('holyLight', V(p, 0.05), {}); this.sfx('holy_impact', p); } break; }
      case 'downed': actor?.play('knockdown'); break;
      case 'sfx': this.sfx(e.id, e.x === undefined ? null : { x: e.x, y: e.y!, z: e.z! }); break;
      case 'bell': for (let i = 0; i < 4; i++) this.later(i * 3.6, () => this.sfx('bell_drowned', null, 0.9 - i * 0.15)); break;
      case 'chest': this.sfx('chest_open'); break;
      case 'gold': this.sfx('gold', null, 0.6); break;
      case 'loot': this.sfx(e.item.rarity === 'epic' || e.item.rarity === 'legendary' ? 'loot_rare' : 'item_pickup'); break;
      case 'place': this.sfx('place_discovered'); break;
      case 'lore': this.sfx('page_turn'); break;
      case 'quest': this.sfx(e.kind === 'start' ? 'quest_accept' : e.kind === 'done' ? 'quest_complete' : 'quest_update', null, e.kind === 'progress' ? 0.5 : 0.9); break;
      case 'arena': if (e.phase === 'fight') this.sfx('arena_go'); else if (e.phase === 'countdown') this.sfx('arena_tick'); break;
    }
  }
  private damage(e: Extract<SimEvent, { t: 'damage' }>, s: SimState): void {
    const at = V(e), a = this.actors.map.get(e.dst), mine = e.src === this.self.id && e.how === 'hit';
    if (e.how === 'block') { this.spawn('blockSpark', at, { dir: new Vector3(-e.dx, 0.2, -e.dz) }); this.sfx('shield_block', at); }
    else if (!mine && e.how !== 'dot') this.spawn(e.element === 'physical' ? 'hitSpark' : 'hitMagic', at, { scale: 0.8, color: e.element === 'physical' ? undefined : COLOR[e.element] });
    if (e.dst === this.self.id && e.how === 'hit') this.sfx('hit_flesh', at);
    if (!a) return;
    a.hit(e.how === 'dot' ? 0.18 : e.crit ? 1 : 0.7);
    if (a.kind !== 'monster' || e.killed || e.how === 'dot') return;
    if (Math.random() < 0.55) this.voice(a, 'hurt');
    if (e.how === 'hit' && !s.monsters[e.dst]?.act && !monsterDef(a.def).elite && s.monsters[e.dst]?.mood !== 'stagger') a.play('hit', { layer: 'upper', fade: 0.06 });
  }
  private effect(e: Extract<SimEvent, { t: 'effect' }>): void {
    const p = this.posOf(e.id) ?? e, t = e.target ? this.posOf(e.target) : null, root = this.viewOf(e.id)?.root, o = V(e, 0.05);
    switch (e.effect) {
      case 'bolt': this.spawn('chainLightning', V(t ?? e, 9), { target: V(t ?? e, 0.8) }); this.sfx('lightning_impact', t ?? e, 0.8); break;
      case 'arc': case 'fork': if (t) this.spawn('chainLightning', V(e), { target: V(t, 1), color: e.effect === 'fork' ? COLOR.shadow : undefined }); break;
      case 'smite': this.spawn('smite', V(t ?? e, 0.05), {}); this.sfx('smite', t ?? e); this.near(t ?? e, 0.2); break;
      case 'cut': if (t) { this.spawn('daggerTrail', V(t, 1), { scale: 1.2 }); this.sfx('dagger_stab', t, 0.7); } break;
      case 'falcon': if (t) { this.spawn('arrow', V(p, 6), { target: V(t, 1), duration: 0.4 }); this.later(0.4, () => this.sfx('arrow_hit_flesh', t)); } break;
      case 'mark': if (t) this.spawn('curse', V(t, 0.1), { color: 0xffc04d, duration: 2 }); this.sfx('debuff', t); break;
      case 'warcry': this.spawn('warCry', o, { follow: root }); this.near(p, 0.3); break;
      case 'bloodroar': this.spawn('warCry', o, { color: 0xd23a2a, scale: 0.7 }); break;
      case 'banner': this.spawn('shieldWave', o, { color: 0xffc04d }); break;
      case 'stealth': this.spawn('smokeBomb', o, { scale: 0.45, duration: 0.8 }); break;
      case 'heal': case 'healed': case 'secondWind': case 'nell': case 'notoday': this.spawn('heal', o, { follow: root }); break;
      case 'daybreak': case 'purge': this.spawn('holyLight', o, { scale: 1.6 }); this.near(p, 0.2); break;
      case 'nightPact': case 'wardBurst': case 'farewell': this.spawn('voidRift', o, { scale: 0.8, duration: 0.8 }); this.sfx('shadow_impact', e); break;
      case 'tempest': this.spawn('chainLightning', V(p, 9), { target: V(p, 1) }); break;
      case 'stubborn': this.spawn('shieldWave', o, {}); this.sfx('shield_wave', p); break;
      case 'vanish': case 'appear': this.spawn('death', V(e, 0.8), { color: 0x6fa0a8, scale: 0.6 }); this.sfx('wraith_whisper', e, 0.7); break;
      case 'sink': this.spawn('splash', o, { scale: 2 }); this.sfx('splash_big', e); break;
      default: { const c: Record<string, number> = { stoneskin: 0xc8a878, luckyCoin: 0xffd257, poisonBlades: 0x8fd05a, moonsight: 0xbfd6ff, volley: 0xffc04d }; this.spawn('holyLight', o, { color: c[e.effect] ?? COLOR.arcane, scale: 0.8 }); }
    }
  }
  private posOf(id: string): Vec | null { return id === this.self.id ? this.self.pos() : this.actors.map.get(id) ?? null; }
  private viewOf(id: string): CharacterView | null { return id === this.self.id ? this.self.view() : this.actors.map.get(id)?.view ?? null; }
  private voice(a: Actor, k: 'idle' | 'hurt' | 'death'): void { const d = monsterDef(a.def); if (d.brain !== 'decoy') this.sfx(MONSTER_SFX[d.view][k], a, k === 'idle' ? 0.8 : 0.9, d.scale > 1.2 || d.id === 'direwolf' ? 0.82 : undefined); }
  /** Shakes the camera depending on how near something heavy happened. */
  near(at: Vec, strength: number, range = 18): void { const p = this.self.pos(), d = Math.hypot(at.x - p.x, at.y - p.y, at.z - p.z); if (d < range) this.cam.shake(strength * (1 - d / range)); }
  footstep(s: SurfaceKind, at: Vec, strength: number): void {
    this.sfx(footstepId(s), at, 0.25 + strength * 0.5);
    if (strength > 0.8 && (s === 'dirt' || s === 'sand' || s === 'grass')) this.spawn('dust', V(at, 0.03), { scale: 0.22 });
    if (s === 'water') this.spawn('splash', V(at, 0.05), { scale: 0.3 });
  }

  update(now: number, dt: number, s: SimState): void {
    this.now = now;
    const due = this.queue.filter((q) => q.at <= now); if (due.length) { this.queue = this.queue.filter((q) => q.at > now); for (const q of due) q.f(); }
    for (const l of this.shots.values()) {
      const q = l.shot; l.pos.set(q.x, q.y, q.z); l.handle?.setPosition(l.pos);
      if (l.mesh) { l.mesh.position.copy(l.pos); l.mesh.rotation.x += dt * 5; l.mesh.rotation.z += dt * 3; }
      if (!l.handle && !l.mesh && (l.trail += dt) > 0.09) { l.trail = 0; this.spawn('splash', V(q, -0.6), { scale: 1.1 }); }
      if (q.dead) { l.handle?.stop(); l.loop?.stop(0.1); if (l.mesh) this.render.scene.remove(l.mesh); this.shots.delete(q.key); }
    }
    for (const g of this.zones.values()) { this.zoneTick(g, s); if (!s.zones[g.z.id] && now > g.z.until + 0.5) { g.handle?.stop(); g.loop?.stop(0.3); this.zones.delete(g.z.id); } }
    for (const [id, t] of this.tells) {
      if (now > t.a.hitAt + 0.1) { this.tells.delete(id); continue; }
      const m = t.moving ? s.monsters[t.a.src] : null; if (m) { t.a = { ...t.a, x: m.x, y: m.y, z: m.z, yaw: m.yaw }; t.h.setPosition(V(this.spot(t.a, t.k), 0.05)); }
    }
    if (this.charge) this.charge.setPosition(this.hand(this.self.view(), this.self.pos()));
    // Monsters make themselves heard now and then.
    this.idle -= dt;
    if (this.idle < 0) { this.idle = 2.5 + Math.random() * 4; const o = this.self.pos(), list = [...this.actors.map.values()].filter((a) => a.kind === 'monster' && !a.dead && Math.hypot(a.x - o.x, a.z - o.z) < 28), a = list[Math.floor(Math.random() * list.length)]; if (a) this.voice(a, 'idle'); }
  }
  /** Everything off, e.g. when travelling or leaving the game. */
  clear(): void {
    this.queue = []; for (const l of this.shots.values()) { l.loop?.stop(0); if (l.mesh) this.render.scene.remove(l.mesh); } this.shots.clear();
    for (const g of this.zones.values()) g.loop?.stop(0); this.zones.clear(); this.tells.clear(); this.charging(null, null, this.self.pos()); this.guardFx?.stop(); this.guardFx = null; this.vfx.clear?.();
  }
}
