/**
 * One running game on this screen: reads the input, moves the own character, shows everybody else and keeps the
 * interface up to date. Knows the simulation only through its link, so it is the same for hosts and guests.
 */
import { Mesh, MeshBasicMaterial, MeshStandardMaterial, OctahedronGeometry, SphereGeometry, Vector3 } from 'three';
import type { AnimName, AudioApi, CharacterFactory, CharacterView, LText, PlaceId, RenderApi, VfxHandle, WorldApi } from '../../core/contracts';
import type { Panel, UiApi, UiPlayer, UiSettings } from '../../core/ui-contracts';
import type { ActionSlot, StaffId } from '../../data/defs';
import { STAFFS, T } from '../../data/defs';
import { ACTIONS, CLASS_DEFS } from '../../data/classes';
import { isNight } from '../../data/balance';
import { itemDef } from '../../data/items';
import { monsterDef } from '../../data/monsters';
import { FLAG_PROPS, GATES } from '../../data/realm';
import { BOSS_INTRO } from '../../data/story/lines';
import { LORE, OBJECTIVES, QUESTS } from '../../data/story';
import { matchOver } from '../sim/arena';
import { describe } from '../sim/gear';
import { staffUnlocked, statsOf } from '../sim/loadout';
import { yawOf } from '../sim/math';
import { helpless } from '../sim/status';
import type { PlayerState, SimEvent, SimState } from '../sim/types';
import { MV } from '../sim/types';
import { Actor, Actors, look, raceHeight, strikeAt } from './actors';
import { CameraRig } from './camera';
import { Controller } from './controller';
import { Fighter, type Intent, type TargetView } from './fighter';
import { Effects, type RichVfx } from './fx';
import * as H from './hud';
import type { Input } from './input';
import { findOffer, type Offer } from './interact';
import { LocalHost, me, type SimLink } from './link';
import type { Physics } from './physics';
import { Lessons } from './lessons';
import { Targeting } from './targeting';

export interface SessionDeps {
  render: RenderApi; world: WorldApi; physics: Physics; vfx: RichVfx; audio: AudioApi; ui: UiApi; factory: CharacterFactory; input: Input; link: SimLink; view: CharacterView;
  settings: () => UiSettings; /** Data about people in the room, from the net module. */ meta: (id: string) => Partial<UiPlayer>; /** Nobody else can join: menus stop the world. */ solo: () => boolean;
  /** Asked to write the character to disk. */ save: (reason: 'auto' | 'event') => void; panel: (p: Panel) => void; currentPanel: () => Panel;
}
const RARITY_COLOR = { common: 0xc9c4b8, fine: 0x7fbf7a, rare: 0x5b9be0, epic: 0xb27be8, legendary: 0xffb14a } as const;
const SURFACE_MOOD: Partial<Record<PlaceId, string>> = { mereford: 'village', whisperwood: 'forest', caerVael: 'ruins', arena: 'arena' };
const WILD = T('Eldermere vidéke', 'The lands of Eldermere');

export class Session {
  readonly cam: CameraRig; readonly actors: Actors; readonly fx: Effects; readonly body: Controller; readonly fighter: Fighter; readonly aim: Targeting; readonly self: Actor;
  /** Slow motion of a perfect dodge; only when nobody else shares the time. */ private slow = 0;
  private list: TargetView[] = []; private moveAt = 0; private hudAt = 0; private slowHud = 0; private rev = -1; private lang = ''; private offer: Offer | null = null; private held = 0; private stun = 0; private boss: string | null = null; private place: LText = WILD; private placeId: PlaceId | null = null; private hold: AnimName | null = null; private drawnUntil = -1; private weather = ''; private interior: boolean | null = null; private drops = new Map<string, { m: Mesh; t: number }>(); private saveAt = 25; private music = ''; private combat = 0; private lastLife = 'alive'; private dlg = ''; private shopKey = ''; private ended = false; private tapSprint = -9; private shiftDodged = false; private point = new Vector3(); private focus = new Vector3(); private revivePulse = 0; private timeAt = -9; private arenaKey = '';
  private gem = new OctahedronGeometry(0.12); private coin = new SphereGeometry(0.1, 10, 8);
  /** Arena: whom the fallen watch. */ private watch: string | null = null;
  /** For tests and the debug tool: an intent that replaces the keys. */ autopilot: ((i: Intent) => void) | null = null;
  /** First steps: a hint for each key that matters, once. */ private lessons = new Lessons((l) => dispatchEvent(new CustomEvent('eldermere:lesson', { detail: l }))); private did = { walked: 0, hit: false, dodged: false, locked: false, drank: false, swapped: false }; private firstStaff: string | null = null;
  frames = 0; /** Steps nobody will see (fast debug runs): no scenery, no particles. */ blind = false;

  constructor(readonly d: SessionDeps) {
    const p = me(d.link)!, h = d.view.height || raceHeight(p.appearance.race), s = d.settings();
    this.cam = new CameraRig(d.render.camera, d.physics, { fov: s.fov, mouse: s.mouse, invertY: s.invertY, shake: s.cameraShake, reducedMotion: s.reducedMotion });
    this.actors = new Actors(d.factory, d.render, d.physics, p.id);
    this.fx = new Effects(d.vfx, d.audio, d.render, this.actors, this.cam, { id: p.id, view: () => this.d.view, pos: () => this.spot, yaw: () => this.body.yaw, body: p.appearance.body });
    this.body = new Controller(d.physics, d.world, h, {
      step: (surf, k) => this.fx.footstep(surf, this.spot, k), jump: () => this.fx.sfx('jump', this.spot, 0.6),
      land: (v, surf) => { this.fx.sfx(v > 9 ? 'land_heavy' : 'land', this.spot, Math.min(1, 0.3 + v / 14)); if (v > 7) { this.d.view.play('land', { fade: 0.05 }); this.cam.shake(Math.min(0.5, (v - 6) / 20)); this.fx.spawn('dust', new Vector3(this.body.x, this.body.y + 0.05, this.body.z), { scale: Math.min(1.2, v / 12) }); } void surf; if (v > 15) this.d.link.send({ t: 'fall', id: p.id, speed: v }); },
      splash: (big) => { this.fx.sfx(big ? 'splash_big' : 'splash_small', this.spot); this.fx.spawn('splash', new Vector3(this.body.x, d.world.waterLevel + 0.03, this.body.z), { scale: big ? 1.6 : 0.8 }); }, stroke: () => { this.fx.sfx('swim_stroke', this.spot, 0.6); this.fx.spawn('splash', new Vector3(this.body.x, d.world.waterLevel + 0.03, this.body.z), { scale: 0.3 }); },
    });
    this.self = new Actor(p.id, 'player', p.classId); this.self.view = d.view; this.self.height = h; d.render.scene.add(d.view.root);
    this.aim = new Targeting(d.physics);
    this.fighter = new Fighter(d.link, d.physics, this.hooks(), () => this.list);
    d.vfx.setGround?.((x, z) => d.world.heightAt(x, z)); if ('onShake' in d.vfx) d.vfx.onShake = (at, k) => this.fx.near(at, k * 0.6, 22);
    d.input.setKeys(s.keys); this.applyPlace(p.x, p.y, p.z, p.yaw, p.inside);
    // The world shows what the host remembers: open doors, lit lamps, looted chests.
    for (const g of GATES) d.physics.gate(g.prop, d.link.state.props[g.after ?? g.prop] !== 'open');
    for (const [id, st] of Object.entries(d.link.state.props)) d.world.setProp(id, st); void FLAG_PROPS;
  }
  private get spot(): { x: number; y: number; z: number } { return { x: this.body.x, y: this.body.showY, z: this.body.z }; }
  get p(): PlayerState | undefined { return me(this.d.link); }
  applyPlace(x: number, y: number, z: number, yaw: number, inside: boolean): void { this.body.place(x, y, z, yaw, inside); this.self.x = x; this.self.y = this.body.y; this.self.z = z; this.cam.snap(yaw); this.aim.hard = null; this.setInterior(inside); }
  private setInterior(on: boolean): void { if (this.interior === on) return; this.interior = on; this.d.world.setInterior(on ? 'crypt' : 'none'); }
  settingsChanged(): void { const s = this.d.settings(); Object.assign(this.cam.set, { fov: s.fov, mouse: s.mouse, invertY: s.invertY, shake: s.cameraShake, reducedMotion: s.reducedMotion }); this.d.input.setKeys(s.keys); }

  // ---------------------------------------------------------------- the own body answers to the fighter
  private hooks(): ConstructorParameters<typeof Fighter>[2] {
    const d = this.d, v = () => this.d.view;
    return {
      action: (a, _seq, _c) => {
        if (a.slot === 'dodge') this.did.dodged = true;
        const p = this.p; if (!p) return; const st = this.fighter.cur?.speed ?? 1; this.drawnUntil = d.link.now + 8; this.hold = null;
        const dur = a.dur / st, hit = a.hits.find((h) => h.kind !== 'effect' && h.kind !== 'zone');
        // The clip is stretched so that its blow and the rule's blow are the same moment.
        const fit = hit && a.layer === 'full' ? Math.min(dur * 1.25, Math.max(dur * 0.8, hit.at / st / strikeAt(a.anim))) : dur;
        if (!a.channel) void v().play(a.anim, { layer: a.layer, duration: fit, fade: a.slot === 'dodge' ? 0.05 : 0.08 }); else { this.hold = a.anim; void v().play(a.anim, { layer: a.layer, loop: true, fade: 0.1 }); }
        this.fx.action(a, v(), () => this.spot, () => this.body.yaw, st, this.aim.point);
        if (a.slot === 'heavy') this.cam.punch(-1.6);
      },
      charging: (a) => { this.fx.charging(a, v(), this.spot); if (a) { this.drawnUntil = d.link.now + 8; this.hold = a.charge!.hold; void v().play(a.charge!.hold, { layer: 'upper', loop: true, fade: 0.12 }); } else if (this.hold) { this.hold = null; v().stopAction(0.1); } },
      charged: () => this.fx.charged(v(), this.spot, this.fighter.charging?.a ?? null),
      landed: (a, h, list, at) => { this.fx.landed(a, h, list, at); this.cam.shake((a.shake ?? 0.08) * 0.9); const stop = a.stop ?? 0; if (stop > 0.025 && h.kind === 'melee') { this.stun = Math.max(this.stun, stop); this.self.freeze = Math.max(this.self.freeze, stop); } if (a.slot !== 'light') this.cam.punch(2.2); },
      whiff: () => undefined,
      shot: (s) => this.fx.shot(s), shotEnd: (s, at, hit) => this.fx.shotEnd(s, at, hit),
      bolt: (a, from, path) => { const el = a.hits.find((h) => h.kind === 'bolt'); this.fx.bolt(from, path, el && 'element' in el ? el.element : 'storm', a); },
      guard: (on, a) => { this.fx.guard(on, a, v(), this.spot); if (on) { this.drawnUntil = d.link.now + 8; this.hold = a.anim; void v().play(a.anim, { layer: 'upper', loop: true, fade: 0.08 }); } else if (this.hold) { this.hold = null; v().stopAction(0.14); } },
      verdict: (r) => {
        if (r === 'parry') { this.cam.shake(0.35); this.cam.punch(-3); this.self.freeze = 0.09; this.slowmo(0.28); } else if (r === 'block') { this.cam.shake(0.22); void v().play('blockHit', { layer: 'upper', fade: 0.04 }); this.fx.later(0.3, () => { if (this.fighter.guard && this.hold) void v().play(this.hold, { layer: 'upper', loop: true, fade: 0.1 }); }); } else if (r === 'guardbreak') { this.cam.shake(0.6); this.d.ui.toast({ kind: 'warn', text: T('Áttörték a védelmedet!', 'Your guard is broken!') }); }
      },
      dodge: (perfect) => { if (perfect) { this.slowmo(0.45); d.render.flash(0x9fd8ff, 0.12, 0.35); } },
      refused: (why) => { this.fx.sfx('spell_fizzle', null, 0.45); if (why === 'locked') return; if (why === 'target') this.d.ui.toast({ kind: 'info', text: T('Ehhez célpont kell.', 'This needs a target.') }); },
      interrupted: () => { this.hold = null; v().stopAction(0.08); },
    };
  }
  /** Hidden tab of a host: the rules go on, nothing is drawn. */
  background(dt: number): void { this.d.link.update(dt); for (const e of this.d.link.poll()) this.event(e, this.d.link.state); }
  /** A staged scene takes the picture: let go of the keys and of everything held. */
  quiet(): void { this.d.input.release(); this.press = []; this.crouch = false; this.hold = null; this.d.view.stopAction(0.1); }
  /** The picture comes back: place, light, weather and music are set again at once. */
  resume(): void { this.interior = null; this.weather = ''; this.timeAt = -9; this.music = ''; this.d.world.setTime(this.d.link.state.hours); this.cam.snap(this.body.yaw); }
  private slowmo(seconds: number): void { if (this.d.link.host && this.d.solo() && Object.keys(this.d.link.state.players).length === 1) this.slow = Math.max(this.slow, seconds); }
  private body2D(p: PlayerState): { mx: number; mz: number } { const i = this.d.input, s = Math.sin(this.cam.yaw), c = Math.cos(this.cam.yaw); void p; return { mx: s * i.my - c * i.mx, mz: c * i.my + s * i.mx }; }

  // ---------------------------------------------------------------- one frame
  update(raw: number): void {
    const d = this.d, s = d.link.state, dt = Math.min(raw, 0.05); this.frames++;
    this.slow = Math.max(0, this.slow - raw); const k = this.slow > 0 ? 0.32 : 1, gdt = dt * k;
    const panel = d.currentPanel(), alone = d.link.host && d.solo() && Object.keys(s.players).length === 1, paused = alone && !['none', 'dialogue', 'shop', 'death', 'arenaResult'].includes(panel);
    if (d.link instanceof LocalHost) d.link.paused = paused;
    d.link.update(raw * k);
    for (const e of d.link.poll()) this.event(e, s);
    const p = this.p; if (!p || this.ended) return;
    const now = d.link.now, inp = d.input, free = !d.ui.wantsCursor(); inp.begin(dt);
    if (free) this.keys(p, now); else inp.release();
    const st = statsOf(p, s.arena.active), combat = p.combatUntil > now, alive = p.life === 'alive', { mx, mz } = free && alive ? this.body2D(p) : { mx: 0, mz: 0 };

    this.list = [...this.actors.hostile(s)];
    const ranged = CLASS_DEFS[p.classId].crosshair !== 'dot';
    const lookDx = free && inp.locked || inp.pad ? inp.dx : 0; if (free) this.cam.look(inp.dx, inp.dy, this.fighter.aiming);
    this.aim.update(now, this.body, this.cam, this.list, { ranged, reach: ranged ? 26 : 5.5, aiming: this.fighter.aiming, mx, mz, lookDx: this.aim.hard ? lookDx : 0 });

    const it: Intent = { mx, mz, attack: free && (inp.is('attack') || inp.is('heavy')), guard: free && inp.is('aim'), sprint: free && inp.is('sprint') && !this.shiftDodged, crouch: this.crouch, press: this.press, aim: this.aim.aim, point: this.aim.point, target: this.aim.target };
    this.press = []; this.fighter.heldHeavy = free && inp.is('heavy'); this.autopilot?.(it);
    if (paused) { this.finish(dt, 0, now, s, p); inp.end(); return; }
    // ---- fight, then move
    this.stun = Math.max(0, this.stun - dt); const step = this.stun > 0 ? gdt * 0.08 : gdt, drive = this.fighter.update(gdt, it, this.body);
    if (drive.face === null && this.aim.hard && alive && !it.sprint) { const t = this.fighter.view(this.aim.hard); if (t) { drive.face = yawOf(t.x - this.body.x, t.z - this.body.z); drive.turn = 9; } }
    this.body.speedMul = st.speed * (helpless(p) ? 0 : 1);
    this.body.update(step, { mx: it.mx, mz: it.mz, sprint: it.sprint && (this.fighter.stamina > 1 || !combat), crouch: this.crouch, jump: free && inp.pressed('jump') && !this.fighter.busy, jumpHeld: inp.is('jump'), walk: inp.is('walk'), combat }, drive);
    if (this.crouch && (it.sprint || this.body.swimming || this.fighter.busy)) this.crouch = false;
    this.moveAt -= dt;
    if (this.moveAt <= 0) { this.moveAt = 1 / 30; const b = this.body, drawn = this.isDrawn(p, now); d.link.send({ t: 'move', id: p.id, x: b.x, y: b.y, z: b.z, yaw: b.yaw, pitch: this.cam.pitch, vx: b.vx, vy: b.vy, vz: b.vz, mv: (b.grounded ? MV.grounded : 0) | (b.swimming ? MV.swimming : 0) | (b.crouching ? MV.crouching : 0) | (b.sprinting ? MV.sprinting : 0) | (drawn ? MV.drawn : 0) | this.fighter.flags() }); }
    this.finish(dt, gdt, now, s, p); inp.end();
  }
  private press: ActionSlot[] = []; private crouch = false;
  private isDrawn(p: PlayerState, now: number): boolean { return !this.body.swimming && (p.combatUntil > now || this.drawnUntil > now || p.classId === 'wizard' || p.classId === 'warlock'); }

  private keys(p: PlayerState, now: number): void {
    const i = this.d.input, d = this.d, id = p.id; i.capture();
    if (i.pressed('pause')) { d.panel('pause'); return; }
    if (this.watch && (i.pressed('attack') || i.pressed('aim'))) this.spectate(p, i.pressed('aim') ? -1 : 1);
    if (p.life !== 'alive') return;
    for (const [a, pn] of [['inventory', 'inventory'], ['skills', 'skills'], ['journal', 'journal'], ['map', 'map']] as const) if (i.pressed(a)) { d.panel(pn); return; }
    (['ability1', 'ability2', 'ability3', 'ability4', 'ability5', 'ability6'] as const).forEach((a, n) => { if (i.pressed(a)) this.press.push((['a1', 'a2', 'a3', 'a4', 'ult', 'race'] as const)[n]!); });
    this.fighter.channelHeld = i.is('ability1') || i.is('ability2') || i.is('ability3') || i.is('ability4');
    if (i.pressed('dodge')) this.press.push('dodge');
    // Shift: a tap rolls when enemies are near, holding it runs.
    const threat = p.combatUntil > now && this.list.some((t) => Math.hypot(t.x - this.body.x, t.z - this.body.z) < 14);
    if (i.pressed('sprint')) this.tapSprint = now;
    if (threat && !i.is('sprint') && this.tapSprint > 0) { if (now - this.tapSprint < 0.2) this.press.push('dodge'); this.tapSprint = -9; } else if (!i.is('sprint')) this.tapSprint = -9;
    this.shiftDodged = false;
    if (p.classId === 'ranger' || CLASS_DEFS[p.classId].actions.find((a) => a.id === CLASS_DEFS[p.classId].defense)?.guard?.maxTime) if (i.pressed('aim')) this.press.push('defense');
    if (i.pressed('crouch')) this.crouch = !this.crouch;
    if (i.pressed('lock')) { if (this.aim.toggle(now, this.body, this.cam, this.list)) this.fx.sfx('ui_click', null, 0.4); }
    if (i.pressed('shoulder')) this.cam.swap();
    if (i.pressed('potion')) d.link.send({ t: 'quick', id, item: 'potion_health' });
    const w = i.scrolled(), dir = w || (i.pressed('staff') ? 1 : i.pressed('staffBack') ? -1 : 0);
    if (dir && p.classId === 'wizard' && p.staff) { const own = STAFFS.filter((q) => staffUnlocked(this.d.link.state.arena.active ? 10 : p.level, q)), n = own[(own.indexOf(p.staff) + (dir > 0 ? 1 : own.length - 1)) % own.length] as StaffId; if (n !== p.staff) d.link.send({ t: 'staff', id, staff: n }); }
    this.use(p, now);
  }
  /** Picks a living fighter to follow, companions first; `dir` moves on to the next one. */
  private spectate(p: PlayerState, dir: 0 | 1 | -1): void {
    const s = this.d.link.state, list = Object.values(s.players).filter((q) => q.id !== p.id && q.life === 'alive' && this.actors.map.has(q.id)).sort((a, b) => Number(b.team === p.team && p.team !== 0) - Number(a.team === p.team && p.team !== 0) || a.id.localeCompare(b.id)), at = list.findIndex((q) => q.id === this.watch);
    if (dir === 0 && at >= 0) return; const q = list.length ? list[at < 0 ? 0 : (at + dir + list.length) % list.length]! : null; if (q?.id === this.watch) return;
    this.watch = q?.id ?? null; if (q) this.d.ui.toast({ kind: 'info', text: T(`Nézed: ${q.name}`, `Watching: ${q.name}`) });
  }
  /** Interaction key: a tap for most things, held for reviving and resting. */
  private use(p: PlayerState, now: number): void {
    const i = this.d.input, o = this.offer; if (!o) { this.held = 0; return; }
    const go = () => {
      if (o.kind === 'npc') this.d.link.send({ t: 'talk', id: p.id, npc: o.id }); else if (o.kind === 'object') { this.d.link.send({ t: 'interact', id: p.id, target: o.id }); void this.d.view.play(o.hold ? 'interact' : 'pickup', { fade: 0.12 }); }
    };
    if (o.kind === 'revive') { if (i.is('interact')) { if (now - this.revivePulse > 0.12) { this.revivePulse = now; this.d.link.send({ t: 'revive', id: p.id, target: o.id }); } } return; }
    if (!o.hold) { if (i.pressed('interact')) go(); return; }
    if (i.is('interact')) { this.held += 1 / 60; if (this.held >= o.hold) { this.held = -9; go(); } } else this.held = 0;
  }

  // ---------------------------------------------------------------- picture
  private finish(dt: number, gdt: number, now: number, s: SimState, p: PlayerState): void {
    const b = this.body, d = this.d, v = d.view, a = this.self;
    a.x = b.x; a.y = b.showY; a.z = b.z; a.yaw = b.yaw; a.inside = p.inside;
    const c = Math.cos(b.yaw), sn = Math.sin(b.yaw);
    v.setLocomotion({ forward: b.vx * sn + b.vz * c, right: -b.vx * c + b.vz * sn, vertical: b.grounded ? 0 : b.vy, grounded: b.grounded || p.life !== 'alive', swimming: b.swimming, crouching: b.crouching, combat: p.combatUntil > now || !!this.aim.hard });
    a.arm(p.main, p.off, this.isDrawn(p, now)); a.effects(gdt, look(p));
    const t = this.aim.target ? this.fighter.view(this.aim.target) : null; if (t) { this.point.set(t.x, t.y + t.height * 0.7, t.z); v.lookAt(this.point); } else if (this.offer) { this.point.set(this.offer.x, this.offer.y + this.offer.height, this.offer.z); v.lookAt(this.point); } else v.lookAt(null);

    if (s.arena.active && p.life !== 'alive' && now - p.lifeAt > 1.5 && s.arena.phase !== 'countdown') this.spectate(p, 0); else if (this.watch) { this.watch = null; this.cam.snap(b.yaw); }
    const seen = this.watch ? this.actors.map.get(this.watch) : undefined;
    const lock = this.aim.hard ? this.fighter.view(this.aim.hard) : null, talk = p.dialogue ? this.actors.npcs.get(p.dialogue.npc) : null; this.portrait(talk ?? null, s); this.spotlight(s, p);
    if (seen) this.cam.update(dt, { x: seen.x, y: seen.y, z: seen.z, height: seen.height, vx: seen.vx, vz: seen.vz, yaw: seen.yaw, aiming: false, charge: 0, sprinting: false, combat: true, swimming: false, dead: false, lock: null, boss: false, talk: null });
    else this.cam.update(dt, { x: b.x, y: b.showY, z: b.z, height: b.height, vx: b.vx, vz: b.vz, yaw: b.yaw, aiming: this.fighter.aiming, charge: this.fighter.chargePart(), sprinting: b.sprinting && Math.hypot(b.vx, b.vz) > 5, combat: p.combatUntil > now || !!lock, swimming: b.swimming, dead: p.life !== 'alive', lock, boss: !!this.boss, talk: talk ? { x: talk.x, y: talk.y, z: talk.z, height: talk.height * 0.955, yaw: talk.yaw } : null });
    a.show(gdt, d.render.camera);
    // The own body fades when a wall presses the camera into it.
    v.root.visible = !(talk && Math.hypot(talk.x - b.x, talk.z - b.z) < 1.9) && d.render.camera.position.distanceTo(this.point.set(b.x, b.showY + b.height * 0.75, b.z)) > 0.62;
    this.actors.update(s, now, d.link.delay, gdt, d.render.camera, { x: b.x, y: b.showY, z: b.z, inside: p.inside });
    this.fx.update(now, gdt, s); this.loot(s, dt);
    if (this.blind) { if (this.frames % 50 === 0) d.vfx.clear?.(); return; } d.vfx.update(gdt, d.render.camera);
    if (seen) this.focus.set(seen.x, seen.y + 1, seen.z); else this.focus.set(b.x, b.showY + 1, b.z);
    if (Math.abs(now - this.timeAt) > 0.2) { this.timeAt = now; d.world.setTime(s.hours); }
    if (s.weather !== this.weather) { d.world.setWeather(s.weather, this.weather ? 25 : 0); this.weather = s.weather; }
    (d.world as { setBenders?(l: { x: number; z: number; r?: number }[]): void }).setBenders?.([{ x: b.x, z: b.z }, ...this.list.slice(0, 7).map((q) => ({ x: q.x, z: q.z, r: q.radius + 0.5 }))]);
    d.world.update(dt, d.render.camera, this.focus);
    d.audio.setListener(d.render.camera.position, this.cam.forward);
    this.hud(dt, now, s, p); this.teach(dt, now, p);
  }
  private teach(dt: number, now: number, p: PlayerState): void {
    const b = this.body, d = this.did; d.walked += Math.hypot(b.vx, b.vz) * dt; if (this.aim.hard) d.locked = true; this.firstStaff ??= p.staff; if (p.staff !== this.firstStaff) d.swapped = true;
    const danger = this.list.some((t) => Math.hypot(t.x - b.x, t.z - b.z) < 15);
    this.lessons.update({ now, quiet: p.life !== 'alive' || !!p.dialogue || this.d.ui.wantsCursor(), danger, hurt: p.hp < p.hpMax * 0.55 && H.potions(p) > 0, pad: this.d.input.pad, keys: { staff: 'KeyG', ...this.d.settings().keys }, staffs: p.classId === 'wizard' ? STAFFS.filter((q) => staffUnlocked(p.level, q)).length : 0, ...d });
  }
  private loot(s: SimState, dt: number): void {
    for (const q of Object.values(s.drops)) {
      if (q.owner !== this.d.link.id || this.drops.has(q.id)) continue;
      const color = q.item ? RARITY_COLOR[q.item.rarity] : 0xffcf5a, m = new Mesh(q.item ? this.gem : this.coin, new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: q.item && q.item.rarity !== 'common' ? 1.4 : 0.5, roughness: 0.35, metalness: q.item ? 0.1 : 0.9 }));
      m.position.set(q.x, q.y + 0.35, q.z); this.d.render.scene.add(m); this.drops.set(q.id, { m, t: Math.random() * 6 });
    }
    for (const [id, o] of this.drops) { o.t += dt; o.m.rotation.y += dt * 1.6; const q = s.drops[id]; if (!q) { this.fx.spawn('pickup', o.m.position.clone(), { color: (o.m.material as MeshStandardMaterial).color.getHex() }); this.d.render.scene.remove(o.m); (o.m.material as MeshBasicMaterial).dispose(); this.drops.delete(id); } else o.m.position.y = q.y + 0.35 + Math.sin(o.t * 2.2) * 0.06; }
  }

  // ---------------------------------------------------------------- interface
  private lit: { who: string; h: VfxHandle } | null = null;
  /** At night and under ground a soft light from beside the camera falls on the face one talks to. */
  private portrait(n: Actor | null, s: SimState): void {
    if (this.lit && this.lit.who !== n?.id) { this.lit.h.stop(); this.lit = null; } if (!n || this.lit) return;
    const dark = this.interior || isNight(s.hours) ? 0.5 : 0.2, dx = this.body.x - n.x, dz = this.body.z - n.z, l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l;
    const h = this.d.vfx.ambient?.('glow', new Vector3(n.x + ux * 1.1 - uz * 0.9, n.y + n.height * 1.12, n.z + uz * 1.1 + ux * 0.9), { scale: dark }); if (h) this.lit = { who: n.id, h };
  }
  private bossLit: { id: string; h: VfxHandle } | null = null;
  /** A great foe in the dark carries a light with him that always stands on the side of the camera: one must read his blows. */
  private spotlight(s: SimState, p: PlayerState): void {
    const a = this.boss ? this.actors.map.get(this.boss) : undefined, on = a && !a.dead && (p.inside || isNight(s.hours)) ? a : null;
    if (this.bossLit && this.bossLit.id !== on?.id) { this.bossLit.h.stop(); this.bossLit = null; } if (!on) return;
    const c = this.d.render.camera.position, dx = c.x - on.x, dz = c.z - on.z, l = Math.hypot(dx, dz) || 1, at = this.point.set(on.x + (dx / l) * 1.9, on.y + on.height * 1.15, on.z + (dz / l) * 1.9);
    if (!this.bossLit) { const h = this.d.vfx.ambient?.('glow', at.clone(), { scale: 2.3, color: on.def === 'drownedKing' ? 0xc4e6d6 : 0xd8d2c0 }); if (h) this.bossLit = { id: on.id, h }; } else this.bossLit.h.setPosition(at);
  }
  private heart: ReturnType<AudioApi['loop']> | null = null; private warmed = new Set<string>();
  /** The heart is heard before the bar is read: from a third of the life downward, louder the closer it gets. */
  private heartbeat(p: PlayerState): void {
    const need = p.life === 'alive' ? Math.max(0, 1 - p.hp / p.hpMax / 0.32) : 0;
    if (need > 0) { if (!this.heart) this.heart = this.d.audio.loop('heartbeat', { volume: 0.3 + need * 0.7 }); else this.heart.setVolume(0.3 + need * 0.7); } else if (this.heart) { this.heart.stop(0.6); this.heart = null; }
  }
  /** Fetches a piece of music before the fight that needs it, so that it starts on the first blow. */
  private warm(state: 'boss' | 'arena'): void {
    if (this.warmed.has(state)) return; this.warmed.add(state);
    void fetch('./assets/audio/manifest.json').then((r) => r.json()).then((m: { music?: Record<string, { file: string }[]> }) => Promise.all((m.music?.[state] ?? []).map((t) => fetch(`./assets/audio/${t.file}`).then((r) => r.arrayBuffer())))).catch(() => { this.warmed.delete(state); });
  }
  private hud(dt: number, now: number, s: SimState, p: PlayerState): void {
    const ui = this.d.ui, set = this.d.settings(); this.hudAt -= dt; this.slowHud -= dt;
    if (p.life !== this.lastLife) { this.lastLife = p.life; if (p.life === 'dead' && !s.arena.active) this.fx.later(1.4, () => { if (this.p?.life === 'dead') this.d.panel('death'); }); if (p.life !== 'alive') { void this.d.view.play(p.life === 'dead' ? 'death' : 'knockdown', { fade: 0.12 }); this.aim.hard = null; } else { this.d.view.stopAction(0.3); if (this.d.currentPanel() === 'death') this.d.panel('none'); } this.d.render.setLowHealth(0); }
    const dk = p.dialogue ? `${p.dialogue.npc}/${p.dialogue.node}` : ''; if (dk !== this.dlg) { this.dlg = dk; ui.patch({ dialogue: H.dialogue(p, s.hours) }); if (dk) this.d.panel('dialogue'); else if (!p.shop && this.d.currentPanel() === 'dialogue') this.d.panel('none'); }
    const sk = p.shop ? `${p.shop}/${p.rev}` : ''; if (sk !== this.shopKey) { const was = this.shopKey; this.shopKey = sk; ui.patch({ shop: H.shop(s, p) }); if (sk && !was) this.d.panel('shop'); else if (!sk && this.d.currentPanel() === 'shop') this.d.panel('none'); }
    if (this.rev !== p.rev || this.lang !== set.lang) { this.rev = p.rev; this.lang = set.lang; ui.patch({ inventory: H.inventory(p), stats: H.statList(p), talents: H.talents(p), skillPoints: p.prog.points, quests: H.quests(p), places: this.d.world.places.map((q) => ({ id: q.id, name: q.name, x: q.x, z: q.z, discovered: p.prog.places.includes(q.id) })) }); this.slowHud = 0; }
    if (this.hudAt <= 0) {
      this.hudAt = 1 / 14; this.offer = findOffer(s, p, this.d.physics, this.cam.yaw); if (this.offer?.kind === 'npc' && this.combat > 0 && now - this.combat < 1.5) this.offer = null;
      const f = this.fighter, ch = CLASS_DEFS[p.classId].crosshair, m = this.aim.target && this.aim.target !== this.boss ? s.monsters[this.aim.target] ?? s.players[this.aim.target] : undefined, combat = p.combatUntil > now;
      const boss = this.boss ? s.monsters[this.boss] : undefined; if (this.boss && (!boss || (boss.mood === 'dead' && now - boss.moodAt > 2))) this.boss = null;
      ui.patch({ hud: {
        hp: Math.max(0, p.hp), hpMax: p.hpMax, mana: f.resource(p), manaMax: p.resMax, stamina: f.stamina, staminaMax: f.staminaMax, resource: CLASS_DEFS[p.classId].resource.id, level: p.level, ...H.xpBar(p), gold: p.prog.gold, potions: H.potions(p), abilities: H.abilities(p, f, s.arena.active), buffs: H.buffs(p, now),
        target: H.targetBar(m), boss: H.bossBar(boss), crosshair: p.life !== 'alive' || p.dialogue ? 'none' : f.aiming || combat || f.busy ? ch : 'dot', charge: f.chargePart(), lockedOn: !!this.aim.hard,
        interact: this.offer ? { key: set.keys.interact ?? 'KeyE', text: this.offer.text } : null, heading: this.cam.yaw, time: s.hours, place: this.place, fps: Math.round(this.d.render.fps), inCombat: combat,
      }, party: H.party(s, p.id, this.d.meta) });
      this.d.render.setLowHealth(p.life === 'alive' ? Math.max(0, 1 - p.hp / p.hpMax / 0.3) : 0);
      const ar = s.arena, key = `${ar.active}|${ar.round}|${ar.phase}|${ar.scores}|${Math.ceil(ar.until - now)}`; if (key !== this.arenaKey) { this.arenaKey = key; ui.patch({ arena: { active: ar.active, round: Math.max(1, ar.round), scores: ar.scores, seconds: Math.max(0, Math.ceil(ar.until - now)), phase: ar.phase, winner: ar.winner } }); }
    }
    if (this.slowHud <= 0) { this.slowHud = 0.25; ui.patch({ pins: H.pins(s, p, this.d.physics, this.cam.yaw) }); this.surroundings(now, s, p); }
    this.saveAt -= dt; if (this.saveAt <= 0) { this.saveAt = 30; if (p.life === 'alive' && !s.arena.active) this.d.save('auto'); }
  }
  /** Place name, music, ambience and colour mood. */
  private surroundings(now: number, s: SimState, p: PlayerState): void {
    // Of overlapping places the smaller one gives the name: the pier belongs to the village, not to the mere.
    let place: PlaceId | null = null, bd = 1e9; for (const q of this.d.world.places) if (Math.hypot(q.x - p.x, q.z - p.z) < q.radius * 1.05 && q.radius < bd) { bd = q.radius; place = q.id; }
    if (p.inside) place = 'crypt'; this.placeId = place; this.place = place ? this.d.world.places.find((q) => q.id === place)!.name : WILD; this.setInterior(p.inside);
    const hunted = Object.values(s.monsters).some((m) => m.side === 0 && m.target === p.id && m.mood !== 'dead' && m.mood !== 'return'); this.combat = hunted ? now : this.combat;
    const fight = now - this.combat < 4 && this.combat > 0, mu = p.life === 'dead' ? 'none' : s.arena.active ? 'arena' : this.boss ? 'boss' : fight ? 'combat' : p.inside ? 'crypt' : place === 'mereford' ? 'village' : place === 'whisperwood' ? 'forest' : 'explore';
    if (mu !== this.music) { this.music = mu; this.d.audio.music(mu); }
    if (p.inside) this.warm('boss'); if (place === 'arena' || s.arena.active) this.warm('arena'); this.heartbeat(p);
    Actor.flashGain = p.inside || isNight(s.hours) ? 0.12 : 0.42;
    const h = s.hours, night = h > 21 || h < 4.5 ? 1 : h > 19.5 ? (h - 19.5) / 1.5 : h < 6 ? (6 - h) / 1.5 : 0;
    this.d.audio.ambience({ place: place ?? 'wild', night, rain: s.weather === 'storm' ? 1 : s.weather === 'rain' ? 0.6 : 0, wind: s.weather === 'storm' ? 1 : s.weather === 'clear' ? 0.25 : 0.5, interior: p.inside });
    const mood = p.life === 'dead' ? 'death' : p.inside ? 'crypt' : this.boss ? 'boss' : place && SURFACE_MOOD[place] && !isNight(h) ? SURFACE_MOOD[place]! : isNight(h) ? 'night' : h < 7.5 || h > 17.5 ? 'golden' : s.weather === 'clear' ? 'day' : 'overcast';
    (this.d.render as { setMood?(m: string, sec?: number): void }).setMood?.(mood, 2.5);
  }

  // ---------------------------------------------------------------- events
  private event(e: SimEvent, s: SimState): void {
    this.fighter.event(e); this.fx.event(e, s);
    const ui = this.d.ui, id = this.d.link.id;
    switch (e.t) {
      case 'cast': if (e.id !== id) { const q = this.actors.map.get(e.id), a = ACTIONS.get(e.action); if (q && a) a.hits.forEach((h, i) => { if (h.kind === 'projectile') this.fx.later(h.at, () => this.fighter.ghost(e.id, a, i, { x: q.x, y: q.y + 1.4, z: q.z }, e.aim, e.point, e.target, e.charge)); }); } break;
      case 'damage': {
        if (e.dst === id) {
          this.float(e, `${e.amount}`, 'taken'); if (e.how === 'dot') break;
          this.d.render.flash(0x8a1410, Math.min(0.4, 0.08 + (e.amount / (this.p?.hpMax ?? 100)) * 0.8), 0.35); this.self.hit(0.8);
          if (e.how === 'hit') { this.cam.jolt(e.dx, e.dz, Math.min(0.3, 0.05 + e.amount / 300)); this.cam.shake(e.heavy ? 0.55 : 0.25); if (e.knock > 0) this.body.push(e.dx, e.dz, e.knock * 0.7); if (e.heavy || e.knock >= 2) { this.fighter.flinch(e.heavy); void this.d.view.play(e.heavy ? 'stagger' : 'hit', { fade: 0.05 }); } else if (!this.fighter.busy) void this.d.view.play('hit', { layer: 'upper', fade: 0.05 }); this.fx.sfx(`hurt_${this.p?.appearance.body ?? 'm'}`, this.spot, 0.8); }
        } else if (e.src === id) { this.did.hit = true; this.float(e, `${e.amount}`, e.crit ? 'crit' : 'damage'); }
        break;
      }
      case 'avoid': if (e.dst === id) this.float(e, '', 'miss', e.how); else if (e.src === id && e.how === 'immune') this.float(e, '', 'miss', 'immune'); break;
      case 'heal': if (e.dst === id && e.amount > 1) this.float({ x: this.body.x, y: this.body.y + 1.9, z: this.body.z }, `+${e.amount}`, 'heal'); break;
      case 'xp': this.float({ x: this.body.x, y: this.body.y + 2.1, z: this.body.z }, `+${e.n} XP`, 'xp'); break;
      case 'push': if (e.id === id) this.body.push(e.dx, e.dz, e.dist, e.up); break;
      case 'pull': if (e.id === id) { this.body.vx += e.dx * e.speed * 0.35; this.body.vz += e.dz * e.speed * 0.35; } break;
      case 'teleport': if (e.fade) { const fade = (this.d.render as { fade?(to: number, sec: number): Promise<void> }).fade?.bind(this.d.render); if (fade) { /* Placed once and at once: in a hidden tab the curtain may fall much later. */ this.applyPlace(e.x, e.y, e.z, e.yaw, e.inside); void fade(1, 0.01).then(() => fade(0, 1.1)); break; } } if (e.fade || Math.hypot(e.x - this.body.x, e.z - this.body.z) > 20) this.applyPlace(e.x, e.y, e.z, e.yaw, e.inside); else { this.body.blink(e.x, e.y, e.z); this.body.yaw = e.yaw; } break;
      case 'say': ui.subtitle(H.speakerName(e.who), e.text, e.seconds); break;
      case 'info': ui.toast({ kind: e.warn ? 'warn' : 'info', text: e.text }); break;
      case 'loot': { const u = describe(e.item, false); ui.toast({ kind: 'item', item: { name: itemDef(e.item.def).name, rarity: u.rarity, icon: u.icon }, count: e.count }); break; }
      case 'gold': ui.toast({ kind: 'item', item: { name: T('Arany', 'Gold'), rarity: 'common', icon: 'ui/gold' }, count: e.n }); break;
      case 'place': { const q = this.d.world.places.find((x) => x.id === e.place); if (q) ui.toast({ kind: 'place', name: q.name }); this.d.save('event'); break; }
      case 'level': if (e.id === id) { ui.toast({ kind: 'level', level: e.level }); this.d.save('event'); } break;
      case 'quest': { const q = QUESTS.get(e.quest); if (!q) break; if (e.kind === 'start') ui.toast({ kind: 'quest', title: T('Új feladat', 'New task'), text: q.name }); else if (e.kind === 'done') { ui.toast({ kind: 'quest', title: T('Feladat teljesítve', 'Task complete'), text: q.name }); this.d.save('event'); } else if (e.kind === 'objective') { const o = e.obj ? OBJECTIVES.get(e.obj)?.def : null; if (o) ui.toast({ kind: 'info', text: T(`Kész: ${o.text.hu}`, `Done: ${o.text.en}`) }); this.d.save('event'); } break; }
      case 'lore': { const l = LORE.get(e.id); if (l) ui.toast({ kind: 'info', text: T(`Új feljegyzés: ${l.title.hu}`, `New note: ${l.title.en}`) }); break; }
      case 'boss': this.boss = e.on ? e.id : this.boss === e.id ? null : this.boss; break;
      case 'aggro': { const m = s.monsters[e.id]; if (m && H.isBoss(m) && !monsterDef(m.def).boss && BOSS_INTRO[m.def] === undefined) this.boss = e.id; break; }
      case 'death': { const m = s.monsters[e.id]; if (m && e.by === id) this.cam.punch(1.5); break; }
      case 'prop': this.d.world.setProp(e.id, e.state); for (const g of GATES) if ((g.after ?? g.prop) === e.id) this.d.physics.gate(g.prop, e.state !== 'open'); break;
      case 'potion': if (e.id === id) this.did.drank = true; if (e.id === id) void this.d.view.play('drink', { layer: 'upper', fade: 0.12, duration: 1 }); break;
      case 'downed': if (e.id === id) ui.toast({ kind: 'warn', text: T('Elestél. Egy társad még felsegíthet.', 'You are down. A companion can still help you up.') }); break;
      case 'left': ui.toast({ kind: 'info', text: T(`${e.name} továbbállt.`, `${e.name} has moved on.`) }); break;
      case 'joined': { const q = s.players[e.id]; if (q && e.id !== id) ui.toast({ kind: 'info', text: T(`${q.name} megérkezett.`, `${q.name} has arrived.`) }); break; }
      case 'arena': if (e.phase === 'end') { const won = s.arena.mode === 'teams' ? e.winner === this.p?.team : e.winnerId === id; this.d.audio.sfx(won ? 'arena_win' : 'arena_lose'); if (matchOver(s.arena)) this.d.panel('arenaResult'); } else if (e.phase === 'lobby' && this.d.currentPanel() === 'arenaResult') this.d.panel('none'); break;
      case 'cinematic': this.cinematic?.(e.id); break;
    }
  }
  /** Set by the game for the great moments of the story. */ cinematic: ((id: string) => void) | null = null;
  private float(at: { x: number; y: number; z: number }, text: string, kind: Parameters<UiApi['floatText']>[3], how = ''): void {
    if (kind === 'miss') { const w: Record<string, LText> = { dodge: T('kitérés', 'dodged'), perfect: T('tökéletes!', 'perfect!'), parry: T('hárítás!', 'parried!'), lucky: T('szerencse', 'lucky'), immune: T('hatástalan', 'no effect'), absorb: T('elnyelve', 'absorbed') }; text = w[how]?.[this.d.settings().lang] ?? ''; }
    this.point.set(at.x, at.y, at.z).project(this.d.render.camera); if (this.point.z > 1 || !text) return;
    ui(this.d.ui, (this.point.x * 0.5 + 0.5) * innerWidth, (0.5 - this.point.y * 0.5) * innerHeight, text, kind);
  }
  get where(): PlaceId | null { return this.placeId; }
  dispose(): void { this.ended = true; this.lessons.dispose(); this.lit?.h.stop(); this.lit = null; this.bossLit?.h.stop(); this.bossLit = null; this.heart?.stop(0.1); this.heart = null; this.d.input.release(); this.fx.clear(); this.actors.dispose(); for (const o of this.drops.values()) this.d.render.scene.remove(o.m); this.drops.clear(); this.d.render.scene.remove(this.d.view.root); this.d.view.dispose(); this.body.dispose(); this.d.render.setLowHealth(0); }
}
const ui = (u: UiApi, x: number, y: number, text: string, kind: Parameters<UiApi['floatText']>[3]): void => u.floatText(x + (Math.random() - 0.5) * 26, y + (Math.random() - 0.5) * 14, text, kind);
