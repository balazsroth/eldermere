import { L, lang, t } from '../core/i18n';
import type { LText } from '../core/contracts';
import { st } from './store';

const NAMES: Record<string, LText> = {
  Mouse0: L('Bal egér', 'Left mouse'), Mouse1: L('Görgő', 'Middle mouse'), Mouse2: L('Jobb egér', 'Right mouse'), Mouse3: L('Egér 4', 'Mouse 4'), Mouse4: L('Egér 5', 'Mouse 5'),
  Space: L('Szóköz', 'Space'), ShiftLeft: L('Shift', 'Shift'), ShiftRight: L('Jobb Shift', 'Right Shift'), ControlLeft: L('Ctrl', 'Ctrl'), ControlRight: L('Jobb Ctrl', 'Right Ctrl'),
  AltLeft: L('Alt', 'Alt'), AltRight: L('AltGr', 'AltGr'), Enter: L('Enter', 'Enter'), Escape: L('Esc', 'Esc'), Tab: L('Tab', 'Tab'), Backspace: L('Törlés', 'Backspace'), CapsLock: L('Caps', 'Caps'),
  ArrowUp: L('↑', '↑'), ArrowDown: L('↓', '↓'), ArrowLeft: L('←', '←'), ArrowRight: L('→', '→'),
};
const PUNCT: Record<string, string> = { Minus: '-', Equal: '=', Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Backslash: '\\', Backquote: '`', IntlBackslash: '<' };
/** Letters printed on the player's own keyboard (a Hungarian layout swaps Y and Z). Filled where the browser can tell. */
let layout: Map<string, string> | null = null;
(navigator as { keyboard?: { getLayoutMap(): Promise<Map<string, string>> } }).keyboard?.getLayoutMap?.().then(m => { layout = m; }, () => {});

/** `KeyE` -> E, `Mouse2` -> Jobb egér. A plain label passes through. */
export function keyLabel(code: string): string {
  void lang.value;
  if (NAMES[code]) return t(NAMES[code]);
  const own = layout?.get(code); if (own && own.trim()) return own.toUpperCase();
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^Numpad/.test(code)) return `Num ${code.slice(6)}`;
  return PUNCT[code] ?? code;
}
/** Current key of an action. */
export const bound = (action: string): string => st.settings.keys.value[action] ?? '';
