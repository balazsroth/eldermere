/** Language of the interface, and the only place where text, numbers and times are turned into strings. */
import { computed, signal } from '@preact/signals';
import type { Lang, LText } from './contracts';

/** Current language. Reading `.value` inside a component re-renders it when the player switches. */
export const lang = signal<Lang>('hu');

export function setLang(l: Lang): void {
  lang.value = l;
  if (typeof document !== 'undefined') document.documentElement.lang = l;
}

/** Bilingual literal: `L('Kripta', 'Crypt')`. */
export const L = (hu: string, en: string): LText => ({ hu, en });

/** Picks the current language and fills `{name}` placeholders. Falls back to the other language, never to "undefined". */
export function t(text: LText | string | null | undefined, vars?: Record<string, string | number>): string {
  if (text == null) return '';
  let s = typeof text === 'string' ? text : (text[lang.value] || text.hu || text.en || '');
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
  return s;
}

/**
 * English needs a plural form, Hungarian does not (`3 potion`, never `3 potions` in Hungarian).
 * `plural(3, L('{n} játékos', '{n} player'), 'players')`
 */
export function plural(n: number, text: LText, enPlural: string): string {
  const s = t(text, { n: fmt(n) });
  return lang.value === 'en' && n !== 1 ? s.replace(/[A-Za-z]+$/, enPlural) : s;
}

const nf = computed(() => {
  const loc = lang.value === 'hu' ? 'hu-HU' : 'en-GB';
  return {
    int: new Intl.NumberFormat(loc, { maximumFractionDigits: 0 }),
    one: new Intl.NumberFormat(loc, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
  };
});

/** 12 345 (hu) / 12,345 (en). Hungarian only groups from five digits. */
export const fmt = (n: number): string => nf.value.int.format(Math.round(n));
/** One decimal: 6,5 / 6.5. */
export const fmt1 = (n: number): string => nf.value.one.format(n);
/** 0.42 -> 42% */
export const fmtPercent = (f: number): string => `${fmt(f * 100)}%`;
/** Signed: +12 or a real minus sign. */
export const fmtSigned = (n: number): string => (n > 0 ? `+${fmt(n)}` : n < 0 ? `\u2212${fmt(-n)}` : '0');

/** Seconds left on a cooldown or a buff: "0,6", "8", "2 p" / "2 m". */
export function fmtShortTime(s: number): string {
  if (s <= 0) return '';
  if (s < 1) return fmt1(Math.max(0.1, s));
  if (s < 60) return String(Math.ceil(s));
  if (s < 3600) return `${Math.ceil(s / 60)} ${lang.value === 'hu' ? 'p' : 'm'}`;
  return `${Math.ceil(s / 3600)} ${lang.value === 'hu' ? 'ó' : 'h'}`;
}

/** 95 -> "1:35" */
export function fmtClock(s: number): string {
  const x = Math.max(0, Math.ceil(s));
  return `${Math.floor(x / 60)}:${String(x % 60).padStart(2, '0')}`;
}

/** World hour 0..24 -> "21:40", rounded to ten minutes so it does not flicker. */
export function fmtHour(h: number): string {
  const m = Math.floor((((h % 24) + 24) % 24) * 6) * 10;
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
}

/** Playing time: "3 óra 12 perc" / "3 h 12 min". */
export function fmtPlayed(seconds: number): string {
  const min = Math.floor(seconds / 60), h = Math.floor(min / 60), m = min % 60;
  if (lang.value === 'hu') return h ? `${h} óra ${m} perc` : min ? `${m} perc` : 'még csak most kezdted';
  return h ? `${h} h ${m} min` : min ? `${m} min` : 'only just begun';
}

/** Hungarian definite article for a name that is filled in at run time: "a kovács", "az íjász". */
export const article = (word: string): string => (/^[aáeéiíoóöőuúüű]/i.test(word.trim()) ? 'az' : 'a');
