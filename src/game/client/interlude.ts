/** Short staged scenes: the arrival, the gate, the endings. The camera flies over the real world and a voice tells what the lake does not. */
import type { Cinematic } from '../../render/cinematic';
import type { EldermereRender } from '../../render';
import type { LText, Weather, WorldApi } from '../../core/contracts';
import { T } from '../../data/defs';

interface Take { /** Shot of the title camera and the second at which it is entered. */ shot: number; from: number; seconds: number; lines: { at: number; hold: number; text: LText }[] }
export interface Scene { hour: number; weather: Weather; mood: 'menu' | 'boss'; takes: Take[]; /** Shown large at the end. */ card?: LText; under?: LText }

export const SCENES: Record<string, Scene> = {
  arrival: { hour: 19.35, weather: 'clear', mood: 'menu', takes: [
    { shot: 0, from: 1, seconds: 14, lines: [
      { at: 1.2, hold: 5.2, text: T('Negyven éve egy éjszaka alatt elsüllyedt egy város. A térképről levették. A tó neve maradt.', 'Forty years ago a city sank in a single night. They took it off the maps. The lake kept its name.') },
      { at: 7.4, hold: 5.6, text: T('Harang is volt benne. Aznap éjjel nem szólalt meg, és azóta senki nem tudja, miért.', 'It had a bell. That night the bell did not ring, and nobody has known why ever since.') }] },
    { shot: 3, from: 9, seconds: 9.5, lines: [{ at: 0.8, hold: 7, text: T('Most minden éjfélkor szól. Te pedig, mint a legtöbben, akikre senki nem számít, az utolsó csónakkal érkezel.', 'Now it rings every midnight. And you, like most people nobody expects, arrive on the last boat.') }] }] },
  castle_gate: { hour: 17.9, weather: 'cloudy', mood: 'menu', takes: [
    { shot: 1, from: 5, seconds: 10, lines: [
      { at: 0.8, hold: 4, text: T('Három pecsét, három ember, aki negyven évig nem bízta másra.', 'Three seals, and three people who for forty years would trust no one else with them.') },
      { at: 5.4, hold: 4, text: T('A kapu nem csikordul. Mintha minden este olajozta volna valaki.', 'The gate does not creak. As if someone had oiled it every evening.') }] }] },
  ending_bell: { hour: 5.9, weather: 'clear', mood: 'menu', takes: [
    { shot: 2, from: 3, seconds: 13, lines: [
      { at: 1, hold: 5.2, text: T('A harang hajnalig szólt. Amikor elhallgatott, a halászok négyezer apró fényt számoltak a vízen, aztán egyet sem.', 'The bell rang until dawn. When it stopped, the fishermen counted four thousand small lights upon the water, and then none.') },
      { at: 7.2, hold: 5, text: T('Senki nem kiáltott utánuk. Úgy illett, hogy most ők menjenek el szó nélkül.', 'No one called after them. It seemed right that this time they should be the ones to leave without a word.') }] },
    { shot: 3, from: 10, seconds: 11, lines: [
      { at: 0.8, hold: 4.6, text: T('Merefordban aznap reggel mindenki elaludt. Nell volt az egyetlen, aki ezt fel is írta.', 'In Mereford everyone overslept that morning. Nell was the only one to write it down.') },
      { at: 6, hold: 4.2, text: T('A mólón vár. Azt mondja, lemaradtál a reggeliről.', 'She is waiting on the pier. She says you have missed breakfast.') }] }],
    card: T('Eldermere', 'Eldermere'), under: T('A történetnek vége. A világ nyitva marad.', 'The story ends here. The world stays open.') },
  ending_crown: { hour: 20.3, weather: 'cloudy', mood: 'boss', takes: [
    { shot: 2, from: 3, seconds: 13, lines: [
      { at: 1, hold: 5.2, text: T('Azon az éjfélen nem szólt a harang. Merefordban az emberek ébren feküdtek, és hallgatták a csendet.', 'That midnight the bell did not ring. In Mereford people lay awake and listened to the silence.') },
      { at: 7.2, hold: 5, text: T('Szép csend volt. Nem kérdezték meg, ki fizet érte.', 'It was a fine silence. They did not ask who was paying for it.') }] },
    { shot: 1, from: 8, seconds: 11, lines: [
      { at: 0.8, hold: 4.6, text: T('A korona nem hideg, ahogy a mesék mondják. Pontosan olyan meleg, mint egy kéz.', 'The crown is not cold, as the stories have it. It is exactly as warm as a hand.') },
      { at: 6, hold: 4.2, text: T('Valaki kedvesen a neveden szólít. Nem válaszolsz.', 'Someone kindly calls you by your name. You do not answer.') }] }],
    card: T('Eldermere', 'Eldermere'), under: T('A történetnek vége. A világ nyitva marad.', 'The story ends here. The world stays open.') },
};

const CSS = `
.is-staged>:not(.interlude){visibility:hidden!important}
.interlude{position:absolute;inset:0;z-index:40;pointer-events:auto;color:#f1ead6;font-family:var(--display,serif);cursor:none}
.interlude b{position:absolute;left:0;right:0;height:11.5vh;background:#050708;transform:scaleY(0);transition:transform .9s cubic-bezier(.3,0,.1,1)}
.interlude b:first-child{top:0;transform-origin:top}.interlude b:nth-child(2){bottom:0;transform-origin:bottom}.interlude.is-in b{transform:none}
.interlude p{position:absolute;left:50%;bottom:15vh;width:min(46rem,86vw);margin:0;transform:translateX(-50%);text-align:center;text-wrap:balance;font-size:clamp(1.15rem,2.35vh + .35rem,1.95rem);line-height:1.42;opacity:0;transition:opacity .8s;text-shadow:0 0 1.2rem rgb(0 0 0/.95),0 .08rem .35rem rgb(0 0 0/.9)}
.interlude p.is-on{opacity:1}
.interlude small{position:absolute;right:2.4rem;bottom:4.2vh;font:600 .95rem/1 var(--text,sans-serif);color:#c9c2ad;opacity:0;transition:opacity .5s}.interlude small.is-on{opacity:1}
.interlude small kbd{font:inherit;padding:.15rem .55rem .2rem;margin-right:.5rem;color:#1f2320;background:#d6cbb0}
.interlude div{position:absolute;inset:0;display:grid;align-content:center;justify-items:center;gap:1rem;background:rgb(5 7 8/.62);opacity:0;transition:opacity 1.6s}.interlude div.is-on{opacity:1}
.interlude strong{font-weight:500;font-size:clamp(3rem,11vh,7rem);line-height:1}.interlude em{font-style:normal;font-size:clamp(1.1rem,2.6vh,1.7rem);color:#d6cbb0}
@media (prefers-reduced-motion:reduce){.interlude b,.interlude p,.interlude div{transition-duration:.01s}}`;

export class Interlude {
  active = false; private box: HTMLElement | null = null; private line!: HTMLElement; private hint!: HTMLElement; private card!: HTMLElement;
  private scene!: Scene; private take = 0; private t = 0; private leaving = false; private done: (() => void) | null = null; private shown: LText | null = null; private ready = false;
  constructor(private readonly root: HTMLElement, private readonly cine: Cinematic, private readonly world: WorldApi, private readonly render: EldermereRender, private readonly lang: () => 'hu' | 'en') {}

  /** Plays a scene to its end or until it is skipped. The caller restores its own camera, light and interior afterwards. */
  async play(id: string, dark = false): Promise<boolean> {
    const s = SCENES[id]; if (!s || this.active) return false;
    this.active = true; this.scene = s; this.take = 0; this.t = 0; this.leaving = false; this.ready = false; this.hurry = false; this.shown = null; this.mount();
    await this.curtain(1, dark ? 0 : 0.7);
    this.world.setInterior('none'); this.world.setTime(s.hour); this.world.setWeather(s.weather, 0);
    this.cine.start(); this.render.setMood(s.mood, 0); this.enter(); this.ready = true;
    await new Promise<void>((ok) => { this.done = ok; if (this.hurry) void this.finish(false); });
    this.cine.stop(); void this.render.fade(1, 0); this.unmount(); this.active = false; return true;
  }
  update(dt: number): void {
    if (!this.active || !this.ready || this.leaving) return;
    this.cine.update(dt); this.t += dt; const k = this.scene.takes[this.take]!;
    const l = k.lines.find((q) => this.t >= q.at && this.t < q.at + q.hold) ?? null; if ((l?.text ?? null) !== this.shown) { this.shown = l?.text ?? null; if (l) this.line.textContent = l.text[this.lang()]; this.line.classList.toggle('is-on', !!l); }
    if (this.t > 1.5 || this.take > 0) this.hint.classList.add('is-on');
    if (this.t < k.seconds) return;
    if (this.take + 1 < this.scene.takes.length) { this.take++; this.t = 0; this.leaving = true; this.line.classList.remove('is-on'); this.shown = null; void this.curtain(1, 0.6).then(() => { this.leaving = false; if (this.hurry) void this.finish(false); else this.enter(); }); } else void this.finish(true);
  }
  get focus() { return this.cine.focus; }

  private enter(): void { const k = this.scene.takes[this.take]!; this.cine.show(k.shot % this.cine.count, k.from); void this.render.fade(1, 0); void this.render.fade(0, 1.1); }
  private async finish(whole: boolean): Promise<void> {
    if (this.leaving) return; this.leaving = true; this.line.classList.remove('is-on'); this.hint.classList.remove('is-on');
    if (whole && this.scene.card) { this.card.classList.add('is-on'); await new Promise((ok) => setTimeout(ok, 5200)); }
    await this.curtain(1, 0.8); const f = this.done; this.done = null; f?.();
  }
  /** Never waits for a picture that is not being drawn. */
  private curtain(to: number, s: number): Promise<unknown> { return Promise.race([this.render.fade(to, s), new Promise((ok) => setTimeout(ok, s * 1000 + 600))]); }
  private key = (e: KeyboardEvent): void => { e.stopPropagation(); if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') { e.preventDefault(); if (!e.repeat) this.skip(); } };
  /** Remembered while the picture is dark, so that no press is lost. */ private hurry = false;
  skip = (): void => { this.hurry = true; if (this.ready && !this.leaving) void this.finish(false); };
  private mount(): void {
    if (!document.getElementById('interlude-css')) { const c = document.createElement('style'); c.id = 'interlude-css'; c.textContent = CSS; document.head.append(c); }
    const el = (n: string, p: HTMLElement) => { const e = document.createElement(n); p.append(e); return e; }, b = this.box = document.createElement('section'); b.className = 'interlude'; el('b', b); el('b', b);
    this.line = el('p', b); this.line.setAttribute('role', 'status'); const L = this.lang(); this.card = el('div', b); el('strong', this.card).textContent = this.scene.card?.[L] ?? ''; el('em', this.card).textContent = this.scene.under?.[L] ?? '';
    this.hint = el('small', b); el('kbd', this.hint).textContent = L === 'hu' ? 'Szóköz' : 'Space'; this.hint.append(L === 'hu' ? 'tovább' : 'skip');
    this.root.append(b); this.root.classList.add('is-staged'); void b.offsetHeight; b.classList.add('is-in'); addEventListener('keydown', this.key, true); b.addEventListener('pointerdown', this.skip);
  }
  private unmount(): void { removeEventListener('keydown', this.key, true); this.root.classList.remove('is-staged'); this.box?.remove(); this.box = null; }
}
