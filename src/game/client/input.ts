/** Keyboard, mouse and gamepad turned into named actions. Keys come from the settings and can change at any time. */
export type Act =
  | 'forward' | 'back' | 'left' | 'right' | 'jump' | 'sprint' | 'dodge' | 'crouch' | 'attack' | 'aim' | 'ability1' | 'ability2' | 'ability3' | 'ability4' | 'ability5' | 'ability6'
  | 'potion' | 'interact' | 'lock' | 'inventory' | 'skills' | 'journal' | 'map' | 'chat' | 'pause' | 'staff' | 'staffBack' | 'shoulder' | 'heavy' | 'walk';
/** Second keys: settings name -> the action they also trigger. */
const SECOND: Record<string, Act> = { sprint2: 'sprint' };
/** Keys that the settings screen of the interface does not list. */
const EXTRA: Record<string, Act> = { Escape: 'pause', KeyG: 'staff', KeyV: 'shoulder', AltLeft: 'walk', Mouse1: 'lock', Mouse3: 'heavy', Mouse4: 'dodge' };
const PAD: [number, Act, Act | null][] = [[0, 'jump', 'ability1'], [1, 'dodge', 'ability2'], [2, 'interact', 'ability3'], [3, 'potion', 'ability4'], [7, 'attack', 'ability5'], [6, 'aim', 'aim'], [5, 'heavy', 'ability6'], [10, 'sprint', null], [11, 'lock', 'shoulder'], [8, 'map', null], [9, 'pause', null], [12, 'journal', null], [13, 'crouch', null], [14, 'staffBack', null], [15, 'staff', null]];
const CTRL = /^Control/;

export class Input {
  /** Mouse movement since the last frame in radians, stick movement included. */ dx = 0; dy = 0; mx = 0; my = 0; pad = false; locked = false;
  private held = new Set<string>(); private hit = new Set<Act>(); private padHeld = new Set<Act>(); private padWas = new Set<Act>(); private wheel = 0; private byKey = new Map<string, Act[]>(); private off: (() => void)[] = []; private wantLock = false; private lockFail = 0; private refused = 0; private leaving = false; private wide = false;
  /** Called when the browser released the mouse by itself (Esc). */ onRelease: (() => void) | null = null;

  constructor(private el: HTMLElement, private blocked: () => boolean) {
    const on = <K extends keyof WindowEventMap>(t: EventTarget, k: K, f: (e: WindowEventMap[K]) => void, o?: AddEventListenerOptions) => { t.addEventListener(k, f as EventListener, o); this.off.push(() => t.removeEventListener(k, f as EventListener, o)); };
    on(window, 'keydown', (e) => { if (this.blocked()) return; if (this.byKey.has(e.code) || (e.ctrlKey && /^(Key|Digit|Numpad|Minus|Equal)/.test(e.code))) e.preventDefault(); if (e.repeat) return; if (CTRL.test(e.code) && this.byKey.has(e.code)) this.wide = true; if (this.wide) this.fill(); this.down(e.code); });
    // Ctrl + W while running: where the browser keeps it to itself as "close the tab", so have it ask first.
    on(window, 'beforeunload', (e) => { if (!this.blocked() && [...this.held].some((c) => CTRL.test(c))) { this.held.clear(); e.preventDefault(); } });
    on(window, 'keyup', (e) => this.held.delete(e.code));
    on(el, 'mousedown', (e) => { if (this.blocked()) return; if (this.wantLock && !this.locked) { this.capture(); if (!this.loose) return; } e.preventDefault(); this.down(`Mouse${e.button}`); });
    on(window, 'mouseup', (e) => this.held.delete(`Mouse${e.button}`));
    on(window, 'mousemove', (e) => { if (!this.locked && !(this.loose && this.wantLock && !this.blocked())) return; if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return; this.dx += e.movementX * 0.0021; this.dy += e.movementY * 0.0021; this.pad = false; });
    on(el, 'wheel', (e) => { if (this.blocked()) return; if (e.ctrlKey) e.preventDefault(); /* no page zoom */ this.wheel += Math.sign(e.deltaY); }, { passive: false });
    on(el, 'contextmenu', (e) => e.preventDefault());
    on(window, 'blur', () => this.held.clear());
    const change = () => { const was = this.locked; this.locked = document.pointerLockElement === el; if (this.locked) this.refused = 0; if (was && !this.locked) { this.held.clear(); const own = this.leaving; this.leaving = false; if (own) { /* the game let go itself; it may already want the mouse back */ if (this.wantLock) this.capture(); } else if (this.wantLock) this.onRelease?.(); } };
    document.addEventListener('pointerlockchange', change); this.off.push(() => document.removeEventListener('pointerlockchange', change));
  }
  setKeys(keys: Record<string, string>): void {
    this.byKey.clear(); const taken = new Set(Object.values(keys));
    for (const [act, code] of Object.entries(keys)) this.byKey.set(code, [...(this.byKey.get(code) ?? []), SECOND[act] ?? act as Act]);
    for (const [code, act] of Object.entries(EXTRA)) if (!taken.has(code)) this.byKey.set(code, [...(this.byKey.get(code) ?? []), act]);
  }
  /** Ctrl + W closes the tab unless the page is in full screen with these keys locked (Chromium), so using a Ctrl key fills the screen. A modifier alone may not ask for that: `wide` keeps the wish for the next key. */
  private fill(): void {
    if (navigator.webdriver || !document.documentElement.requestFullscreen) return; if (document.fullscreenElement) { this.wide = false; return; }
    const keyboard = (navigator as { keyboard?: { lock?(keys: string[]): Promise<void> } }).keyboard;
    document.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(() => { this.wide = false; return keyboard?.lock?.(['KeyW', 'KeyT', 'KeyN']); }).catch(() => { /* refused: beforeunload still asks */ });
  }
  /** Asks for the mouse. Browsers only allow it after a click, so it may have to wait for the next one. */
  capture(): void {
    this.wantLock = true;
    // A browser driven by a test sends thousands of mouse events a second while the pointer is locked: play with the free cursor there.
    if (navigator.webdriver) { this.refused = 9; return; }
    if (this.locked || performance.now() < this.lockFail) return; try { const r = this.el.requestPointerLock() as unknown as Promise<void> | undefined; r?.catch?.(() => { this.lockFail = performance.now() + 300; this.refused++; }); } catch { /* the next click tries again */ }
  }
  /** Some browsers and embedded windows never hand over the mouse. The game is then played with the free cursor. */
  private get loose(): boolean { return this.refused >= 3; }
  release(): void { this.wantLock = false; this.held.clear(); if (document.pointerLockElement === this.el) { this.leaving = true; document.exitPointerLock(); } }
  private down(code: string): void { this.held.add(code); this.pad = false; for (const a of this.byKey.get(code) ?? []) this.hit.add(a); }

  is(a: Act): boolean { if (this.padHeld.has(a)) return true; for (const c of this.held) if (this.byKey.get(c)?.includes(a)) return true; return false; }
  pressed(a: Act): boolean { return this.hit.has(a); }
  take(a: Act): boolean { return this.hit.delete(a); }
  scrolled(): number { const w = this.wheel; this.wheel = 0; return w; }
  /** Read the gamepad and the direction keys. Call at the start of a frame. */
  begin(dt: number): void {
    this.mx = (this.is('right') ? 1 : 0) - (this.is('left') ? 1 : 0); this.my = (this.is('forward') ? 1 : 0) - (this.is('back') ? 1 : 0);
    const gp = this.blocked() ? null : navigator.getGamepads?.().find((g) => g && g.connected && g.mapping === 'standard'); this.padWas = this.padHeld; this.padHeld = new Set();
    if (gp) {
      const dead = (x: number, y: number) => { const l = Math.hypot(x, y); if (l < 0.18) return [0, 0] as const; const k = Math.min(1, (l - 0.18) / 0.74) / l; return [x * k, y * k] as const; };
      const [lx, ly] = dead(gp.axes[0] ?? 0, gp.axes[1] ?? 0), [rx, ry] = dead(gp.axes[2] ?? 0, gp.axes[3] ?? 0);
      if (lx || ly) { this.mx = lx; this.my = -ly; this.pad = true; }
      if (rx || ry) { this.dx += rx * Math.abs(rx) * 3.4 * dt; this.dy += ry * Math.abs(ry) * 2.4 * dt; this.pad = true; }
      const shift = !!gp.buttons[4]?.pressed;
      for (const [i, plain, alt] of PAD) if ((gp.buttons[i]?.value ?? 0) > 0.4) { const a = shift && alt ? alt : plain; this.padHeld.add(a); this.pad = true; if (!this.padWas.has(a)) this.hit.add(a); }
    }
    const l = Math.hypot(this.mx, this.my); if (l > 1) { this.mx /= l; this.my /= l; }
  }
  /** Forget presses and movement of this frame. */
  end(): void { this.hit.clear(); this.dx = this.dy = 0; }
  dispose(): void { for (const f of this.off) f(); this.release(); }
}
