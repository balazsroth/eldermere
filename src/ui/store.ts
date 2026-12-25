/** UiState as signals. The game writes through `patch`; components read only what they show, so a frame touches little. */
import { signal, computed, type Signal } from '@preact/signals';
import type { UiActions, UiSettings, UiState, UiToast } from '../core/ui-contracts';
import type { LText } from '../core/contracts';
import { L } from '../core/i18n';

type Group = 'loading' | 'hud' | 'room' | 'arena' | 'settings';
type Store = {
  [K in keyof UiState]: K extends Group ? { [F in keyof UiState[K]]: Signal<UiState[K][F]> } : Signal<UiState[K]>;
};
const GROUPS: readonly string[] = ['loading', 'hud', 'room', 'arena', 'settings'] satisfies Group[];

/**
 * Default bindings, as KeyboardEvent.code or `Mouse0..4`. The ids are the contract with the player controller.
 */
export const DEFAULT_KEYS: Record<string, string> = {
  forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', jump: 'Space', sprint: 'ShiftLeft', sprint2: 'ControlLeft', dodge: 'KeyC', crouch: 'KeyX',
  attack: 'Mouse0', aim: 'Mouse2', ability1: 'Digit1', ability2: 'Digit2', ability3: 'Digit3', ability4: 'Digit4', ability5: 'KeyR', ability6: 'KeyF',
  potion: 'KeyQ', interact: 'KeyE', lock: 'Tab', inventory: 'KeyI', skills: 'KeyK', journal: 'KeyJ', map: 'KeyM', chat: 'Enter',
};

export function defaultSettings(): UiSettings {
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  return {
    lang: 'hu',
    quality: 'auto', renderScale: 1, fov: 60, mouse: 1, invertY: false, master: 0.8, music: 0.6, sfx: 0.9, ambience: 0.7,
    subtitles: true, cameraShake: reduced ? 0.2 : 1, uiScale: 1, showFps: false, reducedMotion: reduced, keys: { ...DEFAULT_KEYS },
  };
}

export function defaultUiState(): UiState {
  return {
    screen: 'loading', panel: 'none',
    loading: { progress: 0, label: L('Előkészületek', 'Preparing') },
    profiles: [],
    hud: {
      hp: 100, hpMax: 100, mana: 100, manaMax: 100, stamina: 100, staminaMax: 100, resource: 'mana',
      level: 1, xp: 0, xpMax: 100, gold: 0, potions: 0, abilities: [], buffs: [], target: null, boss: null,
      crosshair: 'none', charge: 0, lockedOn: false, interact: null, heading: Math.PI, time: 12, place: L('', ''), fps: 0, inCombat: false,
    },
    party: [],
    room: { code: '', status: 'idle', error: null, mode: 'coop' },
    arena: { active: false, round: 1, scores: [0, 0], seconds: 0, phase: 'lobby', winner: 0 },
    inventory: [], stats: [], skillPoints: 0, talents: [], quests: [], pins: [], places: [], dialogue: null, shop: null,
    settings: defaultSettings(),
  };
}

/** Structural equality for plain data. */
function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (const k of ka) if (!same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])) return false;
  return true;
}
/** Own copy: the game may keep mutating the object it handed over. */
function copy<T>(v: T): T {
  if (Array.isArray(v)) return v.map(copy) as T;
  if (v && typeof v === 'object') { const o: Record<string, unknown> = {}; for (const k in v) o[k] = copy((v as Record<string, unknown>)[k]); return o as T; }
  return v;
}
function write(s: Signal<unknown>, v: unknown): void { if (v !== undefined && !same(s.peek(), v)) s.value = copy(v); }

function build(init: UiState): Store {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(init)) {
    if (GROUPS.includes(k)) { const g: Record<string, unknown> = {}; for (const [f, x] of Object.entries(v as object)) g[f] = signal(copy(x)); out[k] = g; }
    else out[k] = signal(copy(v));
  }
  return out as Store;
}

export const st: Store = build(defaultUiState());

export function patch(p: Record<string, unknown>): void {
  for (const k in p) {
    const v = p[k], target = (st as unknown as Record<string, unknown>)[k];
    if (v === undefined || !target) continue;
    if (GROUPS.includes(k)) { for (const f in v as object) { const s = (target as Record<string, Signal<unknown>>)[f]; if (s) write(s, (v as Record<string, unknown>)[f]); } }
    else write(target as Signal<unknown>, v);
  }
}

// ------------------------------------------------------------------ actions
const noop = () => {};
export let act: UiActions = new Proxy({} as UiActions, { get: () => noop });
export function setActions(a: UiActions): void { act = a; }
export const sound = (id: Parameters<UiActions['sound']>[0]): void => { try { act.sound(id); } catch { /* audio is never worth a crash */ } };

// ------------------------------------------------------------------ transient messages
export type ToastItem = { key: number; until: number; toast: UiToast };
export const toasts = signal<ToastItem[]>([]);
/** Big moments are shown one at a time: discovery, level, quest. */
export const moments = signal<ToastItem[]>([]);
let serial = 0;
export function pushToast(toast: UiToast): void {
  const big = toast.kind === 'place' || toast.kind === 'level' || toast.kind === 'quest';
  const list = big ? moments : toasts;
  if (toast.kind === 'item') {                                    // stack repeats instead of flooding the edge of the screen
    const hit = list.peek().find(i => i.toast.kind === 'item' && i.toast.item.name.en === toast.item.name.en && i.toast.item.rarity === toast.item.rarity);
    if (hit && hit.toast.kind === 'item') {
      const merged: ToastItem = { key: hit.key, until: performance.now() + 4200, toast: { ...hit.toast, count: hit.toast.count + toast.count } };
      list.value = list.peek().map(i => (i === hit ? merged : i)); return;
    }
  }
  const life = toast.kind === 'place' ? 5200 : toast.kind === 'level' ? 5200 : toast.kind === 'quest' ? 4600 : toast.kind === 'warn' ? 4200 : 4200;
  list.value = [...list.peek(), { key: ++serial, until: performance.now() + life, toast }].slice(big ? -6 : -7);
}

export type ChatLine = { key: number; from: string; text: string; at: number };
export const chatLines = signal<ChatLine[]>([]);
export const chatOpen = signal(false);
export function pushChat(from: string, text: string): void {
  chatLines.value = [...chatLines.peek(), { key: ++serial, from, text, at: performance.now() }].slice(-60);
}

export const subtitleLine = signal<{ key: number; speaker: LText; text: LText } | null>(null);
let subTimer = 0;
export function pushSubtitle(speaker: LText, text: LText, seconds: number): void {
  const key = ++serial; subtitleLine.value = { key, speaker, text };
  clearTimeout(subTimer);
  subTimer = window.setTimeout(() => { if (subtitleLine.peek()?.key === key) subtitleLine.value = null; }, Math.max(0.5, seconds) * 1000);
}

// ------------------------------------------------------------------ derived
export const self = computed(() => st.pins.value.find(p => p.kind === 'self') ?? null);
/** Settings is a screen from the title and a panel in the game. */
export const cursorWanted = computed(() => st.screen.value !== 'game' || st.panel.value !== 'none' || chatOpen.value);
