/** Entry point of the interface. The game only ever sees `createUi`, `defaultUiState` and `showFatalError`. */
import { render } from 'preact';
import { effect } from '@preact/signals';
import type { UiActions, UiApi, UiState } from '../core/ui-contracts';
import { setLang, t } from '../core/i18n';
import './styles/base.css';
import './styles/screens.css';
import './styles/hud.css';
import './styles/panels.css';
import { chatOpen, cursorWanted, defaultUiState, patch, pushChat, pushSubtitle, pushToast, setActions, sound, st, DEFAULT_KEYS } from './store';
import { inputKind, installInput } from './focus';
import { floatText, installFloats } from './hud/floats';
import { Hud, Toasts } from './hud/Hud';
import { IconDefs } from './icons/Icon';
import { Loading } from './screens/Loading';
import { Title } from './screens/Title';
import { Characters } from './screens/Characters';
import { Creator, previewEl } from './screens/Creator';
import { Lobby, Multiplayer } from './screens/Multiplayer';
import { SettingsView } from './screens/Settings';
import { Credits } from './screens/Credits';
import { ErrorScreen, type FatalInfo } from './screens/ErrorScreen';
import { Inventory } from './panels/Inventory';
import { Talents } from './panels/Talents';
import { Journal } from './panels/Journal';
import { WorldMap } from './panels/WorldMap';
import { Dialogue } from './panels/Dialogue';
import { Shop } from './panels/Shop';
import { ArenaResult, Death, Pause } from './panels/System';
import { loadLook } from './content/look';

export { defaultUiState, DEFAULT_KEYS };
export type { FatalInfo };

function Screens() {
  switch (st.screen.value) {
    case 'loading': return <Loading />;
    case 'title': return <Title />;
    case 'characters': return <Characters />;
    case 'creator': return <Creator />;
    case 'multiplayer': return <Multiplayer />;
    case 'lobby': return <Lobby />;
    case 'settings': return <SettingsView onBack={() => actionsRef!.navigate('title')} />;
    case 'credits': return <Credits />;
    case 'game': return <><Hud /><Panels /></>;
  }
}
function Panels() {
  switch (st.panel.value) {
    case 'pause': return <Pause />;
    case 'inventory': return <Inventory />;
    case 'skills': return <Talents />;
    case 'journal': return <Journal />;
    case 'map': return <WorldMap />;
    case 'dialogue': return <Dialogue />;
    case 'shop': return <Shop />;
    case 'settings': return <SettingsView overlay onBack={() => actionsRef!.openPanel('pause')} />;
    case 'death': return <Death />;
    case 'arenaResult': return <ArenaResult />;
    default: return null;
  }
}
let actionsRef: UiActions | null = null;

/** Text size follows the window, but slower than the window: small screens keep readable text. */
function fit(scale: number): void {
  const k = Math.min(innerWidth / 1920, innerHeight / 1080);
  const rem = Math.min(32, Math.max(12, 17.5 * (0.4 + 0.6 * k))) * scale;
  document.documentElement.style.fontSize = `${rem.toFixed(2)}px`;
  // In a small window the parts of the HUD would meet: bars, map and tasks together need 82 by 46 rem.
  document.documentElement.style.setProperty('--hud-zoom', Math.max(0.55, Math.min(1, innerWidth / (82 * rem), innerHeight / (46 * rem))).toFixed(3));
}

function mount(root: HTMLElement): HTMLElement {
  const el = document.createElement('div'); el.id = 'ui'; root.append(el);
  return el;
}

export function createUi(root: HTMLElement, actions: UiActions, initial: UiState): UiApi {
  actionsRef = actions; setActions(actions); patch(initial as unknown as Record<string, unknown>);
  const el = mount(root);
  installInput(el); installFloats(el); void loadLook();
  effect(() => setLang(st.settings.lang.value));
  effect(() => fit(st.settings.uiScale.value)); addEventListener('resize', () => fit(st.settings.uiScale.peek()));
  effect(() => { el.dataset.input = inputKind.value; });
  effect(() => { el.dataset.reduced = String(st.settings.reducedMotion.value); });
  effect(() => { el.dataset.view = st.screen.value === 'game' ? st.panel.value : st.screen.value; });
  let lastPanel = st.panel.peek();
  effect(() => { const p = st.panel.value; if (p !== lastPanel) { if (p !== 'none') sound('open'); lastPanel = p; chatOpen.value = false; } });
  // Chat opens on its key when nothing else is open and there is somebody to talk to.
  addEventListener('keydown', e => {
    if (e.repeat || cursorWanted.peek() || st.screen.peek() !== 'game' || e.code !== st.settings.keys.peek().chat || st.party.peek().length < 2) return;
    e.preventDefault(); e.stopImmediatePropagation(); chatOpen.value = true;
  }, true);
  render(<><IconDefs /><Screens /><Toasts /></>, el);
  return {
    patch: p => patch(p as Record<string, unknown>),
    toast: pushToast, floatText, subtitle: pushSubtitle, chat: pushChat,
    previewRect: () => previewEl?.getBoundingClientRect() ?? null,
    wantsCursor: () => cursorWanted.peek(),
  };
}

/** Last resort: works without a running game, without WebGL and without `createUi`. */
export function showFatalError(root: HTMLElement, info: FatalInfo): void {
  const el = (root.querySelector('#ui') as HTMLElement | null) ?? mount(root);
  fit(1); el.dataset.input = 'mouse'; document.title = `Eldermere: ${t({ hu: 'hiba', en: 'error' })}`;
  render(<><IconDefs /><ErrorScreen info={info} /></>, el);
}
