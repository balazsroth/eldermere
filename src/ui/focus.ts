/**
 * Keyboard and gamepad handling while the interface owns the input.
 * Everything is a real button or a focusable control, so Tab works by itself; arrows and the D-pad move spatially.
 */
import { chatOpen, cursorWanted, sound, st, act } from './store';
import { signal } from '@preact/signals';

export type NavDir = 'left' | 'right' | 'up' | 'down';
/** What the player touched last; decides which button hints are shown and whether the focus ring is visible. */
export const inputKind = signal<'mouse' | 'keys' | 'pad'>('mouse');

const FOCUSABLE = 'button:not([disabled]),input:not([disabled]),a[href],[tabindex="0"]:not([aria-disabled="true"])';
const backStack: { el: HTMLElement | null; run: () => void }[] = [];
/** Registers what Escape / B does for the newest layer. Returns the undo. */
export function pushBack(run: () => void, el: HTMLElement | null = null): () => void {
  const e = { el, run }; backStack.push(e); return () => { const i = backStack.indexOf(e); if (i >= 0) backStack.splice(i, 1); };
}
export function goBack(): boolean {
  const top = backStack[backStack.length - 1]; if (!top) return false;
  sound('close'); top.run(); return true;
}

let root: HTMLElement | null = null;
const layer = (): HTMLElement | null => { const l = root?.querySelectorAll<HTMLElement>('[data-layer]'); return l?.length ? l[l.length - 1]! : null; };
const visible = (e: HTMLElement) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden' && !e.closest('[inert]'); };
export const focusables = (scope: HTMLElement): HTMLElement[] => [...scope.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(e => e.tabIndex >= 0 && visible(e));

export function focusFirst(scope: HTMLElement | null = layer()): void {
  if (!scope) return;
  const el = scope.querySelector<HTMLElement>('[data-autofocus]') ?? focusables(scope)[0];
  el?.focus({ preventScroll: false });
}

function move(dir: NavDir): void {
  const scope = layer(); if (!scope) return;
  const all = focusables(scope), cur = document.activeElement as HTMLElement | null;
  if (!cur || !scope.contains(cur)) { focusFirst(scope); return; }
  const a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
  let best: HTMLElement | null = null, bs = Infinity;
  for (const e of all) {
    if (e === cur) continue;
    const b = e.getBoundingClientRect(), bx = b.left + b.width / 2, by = b.top + b.height / 2;
    const h = dir === 'left' || dir === 'right', s = dir === 'left' || dir === 'up' ? -1 : 1;
    const ahead = h ? s * (bx - ax) : s * (by - ay);
    const edge = h ? (s > 0 ? b.left - a.right : a.left - b.right) : (s > 0 ? b.top - a.bottom : a.top - b.bottom);
    if (ahead <= 2 || edge < -Math.min(h ? a.width : a.height, h ? b.width : b.height) * 0.6) continue;
    const overlap = h ? Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) : Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const side = overlap > 0 ? 0 : -overlap, off = h ? Math.abs(by - ay) : Math.abs(bx - ax);
    const score = Math.max(0, edge) + side * 2.6 + off * 0.25 + (e.closest('[data-group]') === cur.closest('[data-group]') ? 0 : 40);
    if (score < bs) { bs = score; best = e; }
  }
  if (best) { best.focus(); best.scrollIntoView({ block: 'nearest', inline: 'nearest' }); sound('hover'); }
}

/** Arrow or stick: the focused control may use it itself (slider, stepper, dropdown), otherwise the focus moves. */
export function navigate(dir: NavDir): void {
  const cur = document.activeElement as HTMLElement | null;
  if (cur && !cur.dispatchEvent(new CustomEvent('uinav', { detail: dir, cancelable: true, bubbles: true }))) return;
  move(dir);
}
/** Shoulder buttons, Q and E: previous / next tab. */
export function cycleTabs(step: 1 | -1): boolean {
  const tabs = [...(layer()?.querySelectorAll<HTMLElement>('[data-tabs="main"] [role="tab"]') ?? [])].filter(t => !(t as HTMLButtonElement).disabled);
  if (tabs.length < 2) return false;
  const i = tabs.findIndex(t => t.getAttribute('aria-selected') === 'true'), n = tabs[(i + step + tabs.length) % tabs.length]!;
  n.click(); n.focus(); return true;
}

const PANEL_KEYS: Record<string, string> = { inventory: 'inventory', skills: 'skills', journal: 'journal', map: 'map' };
let capturing: ((code: string | null) => void) | null = null;
/** Settings: the next key or mouse button is the answer. Escape cancels. */
export function captureKey(done: (code: string | null) => void): void { capturing = done; }

export function installInput(el: HTMLElement): () => void {
  root = el;
  const dirs: Record<string, NavDir> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
  const down = (e: KeyboardEvent) => {
    if (capturing) { e.preventDefault(); e.stopImmediatePropagation(); const f = capturing; capturing = null; f(e.code === 'Escape' ? null : e.code); return; }
    if (!cursorWanted.peek()) return;
    if (inputKind.peek() !== 'keys') inputKind.value = 'keys';
    const field = (e.target as HTMLElement)?.matches?.('input[type=text],input:not([type]),textarea') ? (e.target as HTMLInputElement) : null;
    if (!field) e.stopPropagation();                              // the game must not react to a key meant for a menu; a text field stops its own below
    if (e.code === 'Escape') { e.preventDefault(); if (!goBack() && st.panel.peek() !== 'none') act.openPanel('none'); return; }
    if (e.code === 'Tab') {                                       // keep the focus inside the top layer
      const scope = layer(); if (!scope) return;
      const f = focusables(scope); if (!f.length) return;
      const i = f.indexOf(document.activeElement as HTMLElement), n = e.shiftKey ? (i <= 0 ? f.length - 1 : i - 1) : i === f.length - 1 || i < 0 ? 0 : i + 1;
      e.preventDefault(); f[n]!.focus(); f[n]!.scrollIntoView({ block: 'nearest' }); return;
    }
    const dir = dirs[e.code];
    if (dir) { if (field && (dir === 'left' || dir === 'right')) return; e.preventDefault(); navigate(dir); return; }
    if (field) return;
    if (st.screen.peek() === 'game' && !e.repeat) {
      const keys = st.settings.keys.peek(), panel = st.panel.peek();
      for (const [action, p] of Object.entries(PANEL_KEYS)) if (keys[action] === e.code) { e.preventDefault(); if (panel === p) { goBack() || act.openPanel('none'); } else if (Object.values(PANEL_KEYS).includes(panel)) act.openPanel(p as 'map'); return; }
    }
    if (e.code === 'KeyQ' || e.code === 'PageUp') { if (cycleTabs(-1)) e.preventDefault(); }
    else if (e.code === 'KeyE' || e.code === 'PageDown') { if (cycleTabs(1)) e.preventDefault(); }
  };
  const up = (e: KeyboardEvent) => { if (cursorWanted.peek() && !(e.target as HTMLElement)?.matches?.('input,textarea')) e.stopPropagation(); };
  const mouse = (e: MouseEvent) => {
    if (capturing && e.type === 'mousedown') { e.preventDefault(); e.stopImmediatePropagation(); const f = capturing; capturing = null; f(`Mouse${e.button}`); return; }
    if (e.type === 'mousemove' && Math.abs(e.movementX) + Math.abs(e.movementY) < 3) return;
    if (inputKind.peek() !== 'mouse') inputKind.value = 'mouse';
  };
  let last: Element | null = null;
  const over = (e: Event) => {
    const b = (e.target as Element)?.closest?.('button,[role=slider],[role=switch]') ?? null;
    if (b !== last) { last = b; if (b && !(b as HTMLButtonElement).disabled && !b.closest('[data-quiet]')) sound('hover'); }
  };
  const click = (e: Event) => {
    const b = (e.target as Element)?.closest?.<HTMLElement>('button'); if (!b) return;
    const s = b.dataset.sound; if (s !== 'none') sound((s as 'click') ?? 'click');
  };
  const typed = (e: Event) => { if ((e.target as HTMLElement).matches('input,textarea')) e.stopPropagation(); };
  el.addEventListener('keydown', typed); el.addEventListener('keyup', typed);
  window.addEventListener('keydown', down, true); window.addEventListener('keyup', up, true);
  window.addEventListener('mousedown', mouse, true); window.addEventListener('mousemove', mouse, true);
  el.addEventListener('pointerover', over); el.addEventListener('click', click);

  // gamepad: only polled while a menu is open and a pad is connected
  let raf = 0, alive = true; const held = new Map<string, number>();
  const press = (id: string, on: boolean, now: number, run: () => void, repeat = false) => {
    const t = held.get(id);
    if (!on) { held.delete(id); return; }
    if (t === undefined) { held.set(id, now + 380); inputKind.value = 'pad'; run(); } else if (repeat && now > t) { held.set(id, now + 110); run(); }
  };
  const poll = (now: number) => {
    if (!alive) return;
    raf = requestAnimationFrame(poll);
    if (!cursorWanted.peek()) { if (held.size) held.clear(); return; }
    const pad = navigator.getGamepads?.().find(p => p?.connected); if (!pad) return;
    const x = pad.axes[0] ?? 0, y = pad.axes[1] ?? 0, b = (i: number) => !!pad.buttons[i]?.pressed;
    press('l', b(14) || x < -0.6, now, () => navigate('left'), true); press('r', b(15) || x > 0.6, now, () => navigate('right'), true);
    press('u', b(12) || y < -0.6, now, () => navigate('up'), true); press('d', b(13) || y > 0.6, now, () => navigate('down'), true);
    press('a', b(0), now, () => { const f = document.activeElement as HTMLElement | null; if (f && layer()?.contains(f)) f.click(); else focusFirst(); });
    press('b', b(1), now, () => { goBack() || (st.panel.peek() !== 'none' && act.openPanel('none')); });
    press('lb', b(4), now, () => cycleTabs(-1)); press('rb', b(5), now, () => cycleTabs(1));
    const ry = pad.axes[3] ?? 0; if (Math.abs(ry) > 0.2) layer()?.querySelector<HTMLElement>('[data-scroll]')?.scrollBy(0, ry * 14);
    const rx = pad.axes[2] ?? 0; if (Math.abs(rx) > 0.2 && st.screen.peek() === 'creator') act.rotatePreview(rx * 8);
  };
  const start = () => { if (!raf) raf = requestAnimationFrame(poll); };
  window.addEventListener('gamepadconnected', start); if (navigator.getGamepads?.().some(Boolean)) start();
  return () => {
    alive = false; cancelAnimationFrame(raf); window.removeEventListener('gamepadconnected', start);
    window.removeEventListener('keydown', down, true); window.removeEventListener('keyup', up, true);
    window.removeEventListener('mousedown', mouse, true); window.removeEventListener('mousemove', mouse, true);
    el.removeEventListener('pointerover', over); el.removeEventListener('click', click);
  };
}
void chatOpen;
