/** One quiet line at a time that names the next useful key. Each is shown once per browser; H puts them all away. */
import type { LText } from '../../core/contracts';
import { T } from '../../data/defs';

/** What the interface shows; keys are key codes of the settings or plain labels of a gamepad. */
export interface LessonLine { id: string; keys: string[]; text: LText }
export interface LessonState { now: number; quiet: boolean; walked: number; danger: boolean; hit: boolean; dodged: boolean; locked: boolean; hurt: boolean; drank: boolean; /** Staffs a wizard can choose from. */ staffs: number; swapped: boolean; pad: boolean; keys: Record<string, string> }
interface Lesson { id: string; acts: string[]; pad: string[]; text: LText; when: (s: LessonState, done: ReadonlySet<string>) => boolean; done: (s: LessonState) => boolean }

const LESSONS: Lesson[] = [
  { id: 'heal', acts: ['potion'], pad: ['Y'], text: T('Gyógyital. Kevés van belőle, de ilyenkorra való.', 'Healing potion. You have few of them, but this is what they are for.'), when: (s) => s.hurt, done: (s) => s.drank },
  { id: 'attack', acts: ['attack'], pad: ['RT'], text: T('Támadás. Nyomva tartva erősebbet ütsz.', 'Attack. Hold it for a heavier blow.'), when: (s) => s.danger, done: (s) => s.hit },
  { id: 'dodge', acts: ['dodge'], pad: ['B'], text: T('Kitérés. A csapás előtti pillanatban a legjobb.', 'Dodge. Best in the instant before the blow lands.'), when: (s, d) => s.danger && d.has('attack'), done: (s) => s.dodged },
  { id: 'lock', acts: ['lock'], pad: ['R3'], text: T('Célpont rögzítése. Ugyanezzel engeded el.', 'Lock on to a target. The same key lets it go.'), when: (s, d) => s.danger && d.has('dodge'), done: (s) => s.locked },
  { id: 'staff', acts: ['staff'], pad: ['→'], text: T('Botváltás. Más ellenfél más elemtől fél.', 'Change staffs. Different foes fear different elements.'), when: (s) => s.staffs > 1 && !s.danger, done: (s) => s.swapped },
  { id: 'move', acts: ['forward', 'left', 'back', 'right'], pad: ['L'], text: T('Mozgás. Az egérrel nézel körül.', 'Move. Look around with the mouse.'), when: (s) => !s.danger, done: (s) => s.walked > 7 },
];
const STORE = 'eldermere.lessons', SECONDS = 13;

export class Lessons {
  private seen: Set<string>; private cur: Lesson | null = null; private since = 0; private pause = 0; private line: LessonLine | null = null; private said = 0;
  constructor(private readonly show: (l: LessonLine | null) => void) {
    let l: string[] = []; try { l = JSON.parse(localStorage.getItem(STORE) ?? '[]') as string[]; } catch { /* private window: shown again next time */ } this.seen = new Set(Array.isArray(l) ? l : []);
    if (!this.finished) addEventListener('keydown', this.key);
  }
  private get finished(): boolean { return LESSONS.every((l) => this.seen.has(l.id)); }
  private key = (e: KeyboardEvent): void => { if (e.code !== 'KeyH' || !this.cur || (e.target as HTMLElement | null)?.tagName === 'INPUT') return; for (const l of LESSONS) this.seen.add(l.id); this.close(0); };
  private close(now: number): void { if (this.cur) this.seen.add(this.cur.id); this.cur = null; this.pause = now + 1.6; this.show(null); try { localStorage.setItem(STORE, JSON.stringify([...this.seen])); } catch { /* fine */ } if (this.finished) this.dispose(); }
  update(s: LessonState): void {
    if (this.cur) {
      // Done, long enough on the screen, or something more urgent came up.
      if (this.cur.done(s) || s.now - this.since > SECONDS) { this.close(s.now); return; }
      const first = this.pick(s); if (s.quiet || (first && LESSONS.indexOf(first) < LESSONS.indexOf(this.cur))) { this.cur = null; this.show(null); return; }
      // Said again now and then: the interface may not have been there yet the first time.
      if (s.now - this.said > 0.5) { this.said = s.now; this.show(this.line); } return;
    }
    if (s.quiet || s.now < this.pause || this.finished) return;
    const l = this.pick(s); if (!l) return; if (l.done(s)) { this.seen.add(l.id); return; }
    this.cur = l; this.since = this.said = s.now; this.show((this.line = { id: l.id, keys: s.pad ? l.pad : l.acts.map((a) => s.keys[a] ?? '').filter(Boolean), text: l.text }));
  }
  private pick(s: LessonState): Lesson | null { return LESSONS.find((l) => !this.seen.has(l.id) && l.when(s, this.seen)) ?? null; }
  dispose(): void { removeEventListener('keydown', this.key); if (this.cur) { this.cur = null; this.show(null); } }
}
