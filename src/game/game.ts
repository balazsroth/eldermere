/** The frame around the game: start, menus, saved characters, sessions, settings. */
import type { Appearance, AudioApi, CharacterFactory, CharacterProfile, CharacterView, ClassId, LText, QualityConfig, QualityLevel, RenderApi, WorldApi } from '../core/contracts';
import type { Panel, Screen, UiActions, UiApi, UiSettings, UiState } from '../core/ui-contracts';
import type { EldermereRender } from '../render';
import type { Cinematic } from '../render/cinematic';
import { Interlude, SCENES } from './client/interlude';
import { slim, upload } from './client/slim';
import type { Preview } from '../render/preview';
import { T } from '../data/defs';
import { Input } from './client/input';
import { LocalHost, me, type SimLink } from './client/link';
import { initPhysics, Physics } from './client/physics';
import { Session } from './client/session';
import type { RichVfx } from './client/fx';
import type { NetApi, NetContext } from './net-api';
import { SAVE_VERSION, SaveStore, exportText, importText, loadSettings, storeSettings, type SaveFile } from './save/store';
import { newProgress } from './sim/progress';
import { Sim } from './sim/sim';
import type { SimCommand } from './sim/types';
import { installDebug } from './debug-api';

export interface Modules {
  createAudio(): AudioApi & { preload?(groups?: never[]): Promise<void>; setHrtf?(on: boolean): void };
  createCharacters(render: RenderApi | null): CharacterFactory;
  createCinematic(render: RenderApi, world: WorldApi): Cinematic;
  createPreview(render: RenderApi): Preview;
  createRender(canvas: HTMLCanvasElement, quality: QualityConfig): EldermereRender;
  detectQuality(): QualityLevel; QUALITY: Record<QualityLevel, QualityConfig>;
  createVfx(render: RenderApi, quality: QualityConfig): RichVfx;
  createUi(root: HTMLElement, actions: UiActions, initial: UiState): UiApi;
  defaultUiState(): UiState;
  showFatalError(root: HTMLElement, info: { kind: 'webgl' | 'crash'; detail?: string; title?: LText; text?: LText }): void;
  createWorld(render: RenderApi, quality: QualityConfig): WorldApi;
  /** LAN rooms. Missing in tools and tests. */
  createNet?(ctx: NetContext): NetApi;
}
const MENU: readonly Screen[] = ['title', 'multiplayer', 'lobby', 'settings', 'credits'];
/** Title screen: a clear evening with the last light on the towers. */
const MENU_HOUR = 18.7;

export class Game implements NetContext {
  ui!: UiApi; render!: EldermereRender; world!: WorldApi; audio!: ReturnType<Modules['createAudio']>; physics!: Physics; vfx!: RichVfx; factory!: CharacterFactory; input!: Input; preview!: Preview; cinematic!: Cinematic; interlude!: Interlude; net: NetApi | null = null;
  settings!: UiSettings; screen: Screen = 'loading'; panel: Panel = 'none'; saves: SaveFile[] = []; readonly store = new SaveStore();
  private live: Session | null = null; private file: SaveFile | null = null; private startedAt = 0; private busy = false; private last = 0; private faults = 0; private stopped = false; private look = 0; private shown: CharacterView | null = null; private bg: Worker | null = null;
  private slimAt = 0;
  readonly debug: boolean; /** Tests without a graphics card switch the picture off while only the rules matter. */ draw = true; /** Debug: steps of the game per frame. */ turbo = 1; shots = 0;

  constructor(readonly canvas: HTMLCanvasElement, readonly root: HTMLElement, readonly m: Modules) { this.debug = new URLSearchParams(location.search).has('debug'); }
  session(): Session | null { return this.live; }
  self(): { profile: CharacterProfile; prog: SaveFile['prog'] } | null { const s = this.saves[0]; return s ? { profile: s.profile, prog: s.prog } : null; }

  // ---------------------------------------------------------------- start
  async start(): Promise<void> {
    const m = this.m, gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) { m.showFatalError(this.root, { kind: 'webgl' }); return; }
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    const init = m.defaultUiState(); init.settings.keys.crouch = 'KeyX'; this.settings = init.settings = loadSettings(init.settings);
    this.ui = m.createUi(this.root, this.actions(), init);
    const step = (progress: number, label: LText) => this.ui.patch({ loading: { progress, label } });
    step(0.02, T('A lámpások gyújtása', 'Lighting the lanterns'));
    const q = this.config(); this.render = m.createRender(this.canvas, q); this.render.setRenderScale(this.settings.renderScale);
    this.audio = m.createAudio(); this.volumes();
    const unlock = () => { void this.audio.unlock(); }; for (const e of ['pointerdown', 'keydown']) addEventListener(e, unlock, { once: true, capture: true });
    const [saves] = await Promise.all([this.store.list(), initPhysics()]); this.setSaves(saves);
    step(0.06, T('A lakók ébresztése', 'Waking the villagers'));
    this.factory = m.createCharacters(this.render); await this.factory.preload((f) => step(0.06 + f * 0.1, T('A lakók ébresztése', 'Waking the villagers')));
    this.world = m.createWorld(this.render, q); await this.world.load((f, label) => step(0.16 + f * 0.66, label));
    step(0.84, T('A varázslatok felírása', 'Writing down the spells'));
    this.physics = new Physics(this.world); this.vfx = m.createVfx(this.render, q);
    this.preview = m.createPreview(this.render); this.cinematic = m.createCinematic(this.render, this.world); this.interlude = new Interlude(this.root, this.cinematic, this.world, this.render, () => this.settings.lang);
    this.input = new Input(this.canvas, () => this.ui.wantsCursor()); this.input.onRelease = () => { if (this.live && this.panel === 'none' && this.screen === 'game') this.openPanel('pause'); };
    // The pictures live only on the graphics card (see slim), so after a lost context the page starts again from the save.
    this.render.onContextRestored(() => { void this.save().finally(() => location.reload()); });
    addEventListener('resize', () => this.render.resize());
    this.canvas.addEventListener('pointerdown', () => { if (this.live && !this.ui.wantsCursor()) this.input.capture(); });
    addEventListener('visibilitychange', () => { if (document.hidden) { void this.save(); if (this.live && !this.net?.active && this.panel === 'none') this.openPanel('pause'); } });
    addEventListener('pagehide', () => { void this.save(); });
    addEventListener('eldermere:export', () => this.exportFile()); addEventListener('eldermere:import', (e) => { void this.importFile((e as CustomEvent<string>).detail); });
    this.menuScene(); step(0.9, T('A köd felszállása', 'Lifting the fog'));
    await this.render.warmup().catch(() => undefined);
    this.net = m.createNet?.(this) ?? null; if (this.debug) { installDebug(this); this.render.setTargetFps(0); /* Tests on a slow machine keep the full picture. */ }
    step(1, T('Kész', 'Ready')); this.navigate('title'); this.audio.music('menu');
    this.last = performance.now(); requestAnimationFrame(this.frame); this.ticker();
    document.documentElement.dataset.ready = 'true';
    void this.audio.preload?.();
    // While the player reads the title, the files of the first body come in: the creator and the first step are then ready at once.
    setTimeout(() => { if (this.live || this.preview.active) return; const s = this.saves[0]?.profile; void this.factory.createPlayer(s?.appearance ?? { race: 'human', body: 'm', skin: 1, face: 0, hair: 1, hairColor: 1, beard: 0, eyes: 0, dye: 0 }, s?.classId ?? 'wizard').then((v) => v.dispose()).catch(() => undefined); }, 1800);
  }
  private config(): QualityConfig { const lv = this.settings.quality === 'auto' ? this.m.detectQuality() : this.settings.quality; return this.m.QUALITY[lv]; }
  private volumes(): void { const s = this.settings; this.audio.setVolumes({ master: s.master, music: s.music, sfx: s.sfx, ambience: s.ambience }); this.audio.setHrtf?.(this.config().level !== 'low' && (navigator.hardwareConcurrency ?? 4) >= 8); }

  // ---------------------------------------------------------------- frames
  private frame = (t: number): void => {
    if (this.stopped) return; requestAnimationFrame(this.frame);
    const dt = Math.min(0.1, Math.max(0, (t - this.last) / 1000)); this.last = t;
    // Some browsers still grant a hidden tab a few frames; there the worker already keeps the time.
    if (document.hidden && this.net?.active) return;
    try {
      this.net?.update(dt);
      if (this.live && this.interlude.active) { this.live.background(dt); this.interlude.update(dt); this.world.update(dt, this.render.camera, this.interlude.focus); this.vfx.update(dt, this.render.camera); }
      else if (this.live && this.screen === 'game') for (let i = 0; i < this.turbo && this.live && !this.interlude.active; i++) { this.live.blind = this.turbo > 1 && (!this.draw || i < this.turbo - 1); this.live.update(this.turbo > 1 ? 1 / 30 : dt); }
      else if (this.preview.active) { this.preview.setRect(this.ui.previewRect()); this.preview.update(dt); }
      else if (this.cinematic.active) { this.cinematic.update(dt); this.world.update(dt, this.render.camera, this.cinematic.focus); this.vfx.update(dt, this.render.camera); }
      if (this.draw) { this.render.render(dt); this.shots++; if (t - this.slimAt > 4000) { this.slimAt = t; slim(this.render.renderer, this.render.scene); } } this.faults = 0;
    } catch (e) { this.fault(e); }
  };
  /** One bad frame is skipped; a game that fails every frame says so. */
  private fault(e: unknown): void {
    if (this.faults++ === 0 || this.faults === 40) console.error('[frame]', e);
    if (this.faults < 40) return;
    this.stopped = true; void this.save(); this.m.showFatalError(this.root, { kind: 'crash', detail: e instanceof Error ? `${e.message}\n${e.stack ?? ''}` : String(e) });
  }
  /** Browsers stop animation frames of a hidden tab. A host must not freeze its guests, so a worker keeps the clock. */
  private ticker(): void {
    try { this.bg = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),33)'], { type: 'text/javascript' }))); } catch { return; }
    let was = performance.now(); this.bg.onmessage = () => { const t = performance.now(), dt = (t - was) / 1000; was = t; if (!document.hidden || !this.net?.active) return; try { this.net.update(dt); /* On other screens the net module moves the session itself. */ if (this.screen === 'game') this.live?.background(dt); } catch (e) { this.fault(e); } };
  }

  // ---------------------------------------------------------------- menus
  private menuScene(): void { this.world.setInterior('none'); this.world.setTime(MENU_HOUR); this.world.setWeather('clear', 0); this.render.setMood('menu', 0); this.cinematic.start(); /* The first shot is lit from the first frame: the loading screen is the curtain. */ this.cinematic.show(0, 2); }
  navigate(s: Screen): void {
    if (s === 'game' && !this.live) return;
    const preview = s === 'creator' || s === 'characters'; this.preview.active = preview; if (preview) this.render.setMood('studio', 0); else if (MENU.includes(s) && !this.live) this.render.setMood('menu', 0.5); if (!preview) this.preview.setCharacter(null);
    if (preview !== (this.screen === 'creator' || this.screen === 'characters')) this.render.cut();
    this.screen = s; this.ui.patch({ screen: s });
  }
  openPanel(p: Panel): void {
    const link = this.live?.d.link, was = this.panel; if (p === was) return;
    if (link && p !== was) { const q = me(link); if (was === 'dialogue' && q?.dialogue && p === 'none') link.send({ t: 'closeTalk', id: link.id }); if (was === 'shop' && q?.shop && p === 'none') link.send({ t: 'closeShop', id: link.id }); }
    if (p !== 'none') this.input.release();
    this.panel = p; this.ui.patch({ panel: p });
  }
  private async showCharacter(classId: ClassId, a: Appearance): Promise<void> {
    const n = ++this.look, v = await this.factory.createPlayer(a, classId);
    if (n !== this.look || !this.preview.active) { v.dispose(); return; }
    this.shown?.dispose(); this.shown = v; v.setWeaponDrawn(true); v.setLocomotion({ forward: 0, right: 0, vertical: 0, grounded: true, swimming: false, crouching: false, combat: false }); this.preview.setCharacter(v);
  }
  private setSaves(list: SaveFile[]): void {
    this.saves = list; const places = this.world?.places ?? [];
    this.ui.patch({ profiles: list.map((s) => { const at = s.pos, q = at ? places.find((x) => Math.hypot(x.x - at.x, x.z - at.z) < x.radius) : null; return { ...s.profile, level: s.prog.level, playedSeconds: Math.round(s.played), place: at?.inside ? T('Az elsüllyedt kripta', 'The Sunken Crypt') : q?.name ?? (at ? T('Eldermere vidéke', 'The lands of Eldermere') : T('A mólón', 'On the pier')) }; }) });
  }

  // ---------------------------------------------------------------- characters on disk
  async createCharacter(name: string, classId: ClassId, a: Appearance): Promise<SaveFile> {
    const id = crypto.randomUUID?.() ?? `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    const s: SaveFile = { v: SAVE_VERSION, id, profile: { id, name, classId, appearance: a }, prog: newProgress(classId), pos: null, hours: 23.4, weather: 'clear', props: {}, played: 0, updated: Date.now() };
    await this.store.save(s).catch((e) => this.saveFailed(e)); this.setSaves([s, ...this.saves]); return s;
  }
  private told = false;
  private saveFailed(e: unknown): void { console.warn('[save]', e); if (this.told) return; this.told = true; this.ui.toast({ kind: 'warn', text: T('A böngésző nem engedi menteni a játékállást.', 'The browser does not allow the game to be saved.') }); }
  /** Writes the running character. A guest keeps its progress but not the position in someone else's world. */
  async save(): Promise<void> {
    const f = this.file, s = this.live; if (!f || !s) return; const p = me(s.d.link); if (!p) return;
    f.prog = structuredClone(p.prog); f.played += (performance.now() - this.startedAt) / 1000; this.startedAt = performance.now(); f.updated = Date.now();
    if (s.d.link.host && !s.d.link.state.arena.active) { const st = s.d.link.state; if (p.life === 'alive') f.pos = { x: p.x, y: p.y, z: p.z, yaw: p.yaw, inside: p.inside }; f.hours = st.hours; f.weather = st.weather; f.props = { ...st.props }; }
    this.setSaves([f, ...this.saves.filter((x) => x.id !== f.id)]);
    await this.store.save(f).catch((e) => this.saveFailed(e));
  }
  exportFile(): void { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([exportText(this.saves)], { type: 'application/json' })); a.download = 'eldermere-characters.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
  async importFile(text: string): Promise<number> {
    let list: SaveFile[]; try { list = importText(text); } catch { this.ui.toast({ kind: 'warn', text: T('Ez nem Eldermere mentés.', 'This is not an Eldermere save.') }); return 0; }
    // An imported character never replaces a newer one with the same id.
    let n = 0; for (const s of list) { const own = this.saves.find((x) => x.id === s.id); if (own && own.updated >= s.updated) continue; await this.store.save(s).catch((e) => this.saveFailed(e)); n++; }
    this.setSaves(await this.store.list()); this.ui.toast({ kind: 'info', text: n ? T(`${n} karakter betöltve.`, `${n} character${n === 1 ? '' : 's'} loaded.`) : T('Nincs benne újabb karakter.', 'It holds no newer character.') }); return n;
  }

  // ---------------------------------------------------------------- sessions
  /** Fades to black, but never waits for a picture that is not being drawn (hidden tab). */
  private curtain(seconds: number): Promise<unknown> { return Promise.race([this.render.fade(1, seconds), new Promise((ok) => setTimeout(ok, seconds * 1000 + 700))]); }
  async play(id: string): Promise<void> { const s = this.saves.find((x) => x.id === id); if (!s || this.busy || this.live) return; this.setSaves([s, ...this.saves.filter((x) => x !== s)]); try { await this.startHost(s.profile.id); } catch (e) { this.stuck(e); } }
  /** Loading a character failed (lost connection, broken file): back to the title with a word about it. */
  private stuck(e: unknown): void { console.error('[play]', e); void this.render.fade(0, 0.4); if (!this.cinematic.active) this.menuScene(); this.screen = 'loading'; this.ui.patch({ screen: 'loading' }); this.navigate('title'); this.ui.toast({ kind: 'warn', text: T('Nem sikerült betölteni a világot. Próbáld újra.', 'The world could not be loaded. Please try again.') }); }
  async startHost(id: string): Promise<LocalHost> {
    const f = this.saves[0]; if (!f) throw new Error('no character');
    const sim = new Sim(this.physics, (Date.now() ^ 0x5bd1e995) | 0), link = new LocalHost(sim, id);
    sim.s.hours = f.hours; sim.s.weather = f.weather; sim.s.props = { ...f.props };
    link.send({ t: 'join', id, profile: f.profile, prog: f.prog, host: true, at: f.pos ?? undefined });
    await this.enter(link, f); return link;
  }
  async startGuest(link: SimLink): Promise<void> { const f = this.saves[0]; if (!f) throw new Error('no character'); await this.enter(link, f); }
  private async enter(link: SimLink, f: SaveFile): Promise<void> {
    if (this.live) await this.endSession(); this.busy = true;
    try {
      const p = me(link)!, view = this.factory.createPlayer(p.appearance, p.classId); await this.curtain(0.45);
      const v = await view; await upload(this.render.renderer, v.root); this.cinematic.stop(); this.preview.active = false; this.preview.setCharacter(null); this.shown?.dispose(); this.shown = null;
      this.live = new Session({ render: this.render, world: this.world, physics: this.physics, vfx: this.vfx, audio: this.audio, ui: this.ui, factory: this.factory, input: this.input, link, view: v, settings: () => this.settings, meta: (q) => this.net?.meta(q) ?? {}, solo: () => !this.net?.active, save: () => { void this.save(); }, panel: (n) => this.openPanel(n), currentPanel: () => this.panel });
      this.file = f; this.startedAt = performance.now(); this.panel = 'none'; this.ui.patch({ panel: 'none' }); this.navigate('game'); this.input.capture();
      // Two frames behind the curtain: shaders, shadows and the first ring of grass settle before the player sees anything.
      this.live.update(1 / 60); this.render.cut(); await Promise.race([this.render.warmup().catch(() => undefined), new Promise((ok) => setTimeout(ok, 6000))]); this.live.cinematic = (id) => { void this.staged(id); };
      if (this.intro && !f.pos && !Object.values(f.prog.quests).some((q) => q.state === 'done') && f.played === 0 && !this.net?.active) void this.staged('arrival', true); else void this.render.fade(0, 1.4);
    } finally { this.busy = false; }
  }
  /** A new character arrives with a short scene. Tests switch it off. */ intro = true;
  /** Hands the picture to a staged scene. The rules go on, but nothing can touch the player meanwhile. */
  private async staged(id: string, dark = false): Promise<void> {
    const s = this.live, link = s?.d.link; if (!s || !link || !SCENES[id] || this.interlude.active) { if (dark) void this.render.fade(0, 1); return; }
    link.send({ t: 'away', id: link.id, on: true }); s.quiet(); this.audio.music(id === 'castle_gate' ? 'explore' : 'menu'); this.audio.ambience({ place: 'lake', night: 0.5, rain: 0, wind: 0.4, interior: false });
    await this.interlude.play(id, dark); link.send({ t: 'away', id: link.id, on: false });
    if (this.live !== s) return; s.resume(); s.update(1 / 60); this.render.cut(); void this.render.fade(0, 1.3); this.input.capture(); if (id.startsWith('ending')) void this.save();
  }
  async endSession(reason?: LText): Promise<void> {
    const s = this.live; if (!s) { if (reason) this.ui.toast({ kind: 'warn', text: reason }); return; }
    await this.save(); await this.curtain(0.4); this.live = null; this.file = null; s.dispose(); this.panel = 'none';
    this.ui.patch({ panel: 'none', dialogue: null, shop: null, party: [], arena: { active: false }, hud: { boss: null, target: null, interact: null } });
    this.menuScene(); this.navigate('title'); this.audio.music('menu'); this.audio.ambience({ place: 'lake', night: 0.4, rain: 0, wind: 0.3, interior: false }); void this.render.fade(0, 0.9);
    if (reason) this.ui.toast({ kind: 'warn', text: reason });
  }

  // ---------------------------------------------------------------- what the interface asks for
  private send(c: (id: string) => SimCommand): void { const l = this.live?.d.link; if (l) l.send(c(l.id)); }
  private noNet(): void { this.ui.patch({ room: { status: 'error', error: T('A többjátékos mód most nem érhető el.', 'Multiplayer is not available right now.') } }); }
  private actions(): UiActions {
    const g = this, net = (f: (n: NetApi) => void) => { if (g.net) f(g.net); else g.noNet(); };
    return {
      navigate: (s) => g.navigate(s), openPanel: (p) => g.openPanel(p),
      createCharacter: (name, c, a) => { void g.createCharacter(name, c, a).then((s) => g.play(s.id)); },
      previewCharacter: (c, a) => { void g.showCharacter(c, a).catch((e) => console.warn('[preview]', e)); }, rotatePreview: (dx) => g.preview.rotate(dx), zoomPreview: (d) => g.preview.zoom(d),
      play: (id) => { void g.play(id); }, deleteCharacter: (id) => { void g.store.remove(id).then(() => g.setSaves(g.saves.filter((s) => s.id !== id))); },
      host: (mode) => net((n) => n.host(mode)), join: (code) => net((n) => n.join(code)), leaveRoom: () => { if (g.net?.active) g.net.leave(); else if (g.live) g.openPanel('none'); else { g.ui.patch({ room: { status: 'idle', error: null } }); g.navigate('title'); } }, setReady: (r) => net((n) => n.setReady(r)), setTeam: (t) => net((n) => n.setTeam(t)), startRoom: () => net((n) => n.start()),
      equip: (uid) => g.send((id) => ({ t: 'equip', id, uid })), use: (uid) => g.send((id) => ({ t: 'use', id, uid })), drop: (uid) => g.send((id) => ({ t: 'dropItem', id, uid })), buy: (uid) => g.send((id) => ({ t: 'buy', id, uid })), sell: (uid) => g.send((id) => ({ t: 'sell', id, uid })),
      learnTalent: (talent) => g.send((id) => ({ t: 'talent', id, talent })), trackQuest: (quest) => g.send((id) => ({ t: 'track', id, quest })), choose: (choice) => g.send((id) => ({ t: 'choose', id, choice })),
      travel: (place) => { g.openPanel('none'); g.send((id) => ({ t: 'travel', id, place })); }, respawn: () => { g.send((id) => ({ t: 'respawn', id })); },
      setSettings: (s) => g.setSettings(s), sendChat: (text) => { if (g.net?.active) g.net.chat(text); }, quitToTitle: () => { g.net?.closed(); void g.endSession(); },
      sound: (id) => g.audio?.sfx(`ui_${id}`),
    };
  }
  setSettings(s: Partial<UiSettings>): void {
    const was = this.settings; this.settings = { ...was, ...s, keys: { ...was.keys, ...(s.keys ?? {}) } }; storeSettings(this.settings); this.ui.patch({ settings: this.settings }); this.volumes();
    if (this.settings.quality !== was.quality) { const q = this.config(); this.render.setQuality(q); (this.world as { setQuality?(c: QualityConfig): void }).setQuality?.(q); }
    if (this.settings.renderScale !== was.renderScale) this.render.setRenderScale(this.settings.renderScale);
    this.live?.settingsChanged();
  }
}

export async function boot(canvas: HTMLCanvasElement, root: HTMLElement, m: Modules): Promise<Game | null> {
  const g = new Game(canvas, root, m);
  try { await g.start(); return g; } catch (e) { console.error('[boot]', e); m.showFatalError(root, { kind: 'crash', detail: e instanceof Error ? `${e.message}\n${e.stack ?? ''}` : String(e) }); return null; }
}
