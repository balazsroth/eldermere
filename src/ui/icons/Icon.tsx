import { ICON_IDS, ICON_PATHS } from './data';

const cache = new Map<string, number>();
const words = (s: string) => s.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z]+/).filter(w => w.length > 2);
const INDEX = Object.entries(ICON_IDS).map(([id, n]) => ({ id, n, cat: id.slice(0, id.lastIndexOf('/')), words: words(id.slice(id.lastIndexOf('/') + 1)) }));
const CATEGORY: Record<string, string> = { ability: 'talent/mastery', talent: 'talent/mastery', status: 'talent/resource', item: 'item/bag', class: 'item/book', race: 'ui/banner', place: 'ui/compass', monster: 'ui/skull', portrait: 'portrait/guard' };

/** Exact id, keyword match, category mark, and finally a rune stone. Never throws, never empty. */
export function resolveIcon(id: string): number {
  const hit = cache.get(id); if (hit !== undefined) return hit;
  let n = ICON_IDS[id];
  if (n === undefined) {
    const cat = id.includes('/') ? id.split('/')[0]! : id.split('-')[0]!, want = words(id);
    let best = 0;
    for (const e of INDEX) {
      const common = e.words.filter(w => want.some(x => x === w || (x.length > 4 && w.startsWith(x)) || (w.length > 4 && x.startsWith(w)))).length;
      const score = common ? common + (e.cat.startsWith(cat) ? 0.5 : 0) - e.words.length * 0.05 : 0;
      if (score > best) { best = score; n = e.n; }
    }
    if (n === undefined) {
      n = ICON_IDS[CATEGORY[cat] ?? 'ui/unknown'] ?? ICON_IDS['ui/unknown']!;
      if (import.meta.env?.DEV) console.info(`[ui] unknown icon "${id}", using a category mark`);
    }
  }
  cache.set(id, n); return n;
}

/** Shared paint servers. Rendered once, at the root of the interface. */
export const IconDefs = () => (
  <svg width="0" height="0" style="position:absolute" aria-hidden="true">
    <defs>
      <pattern id="ico-hatch" width="26" height="26" patternUnits="userSpaceOnUse" patternTransform="rotate(-38)"><rect width="26" height="12.5" fill="#05100f" /></pattern>
      <linearGradient id="ico-shade" x1="0" y1="0" x2="0.75" y2="1"><stop offset="0.4" stop-color="#000" /><stop offset="1" stop-color="#fff" /></linearGradient>
      <mask id="ico-fall" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512"><rect width="512" height="512" fill="url(#ico-shade)" /></mask>
      <linearGradient id="ico-silver" x1="0" y1="0" x2="0.35" y2="1"><stop offset="0" stop-color="#f1eddf" /><stop offset="1" stop-color="#a6b5ad" /></linearGradient>
    </defs>
  </svg>
);

/**
 * Engraved icon. `tone="silver"` is the lit metal used in slots, `ink` follows the text colour.
 * The hatching is left out under 28 px, where it would only be noise.
 */
export function Icon({ id, size = 2, tone = 'ink', class: cls = '', title }: { id: string; size?: number; tone?: 'ink' | 'silver'; class?: string; title?: string }) {
  const d = ICON_PATHS[resolveIcon(id)]!;
  return (
    <svg class={`icon ${cls}`} viewBox="0 0 512 512" style={{ width: `${size}rem`, height: `${size}rem` }} role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : 'true'}>
      <path d={d} fill={tone === 'silver' ? 'url(#ico-silver)' : 'currentColor'} />
      {size >= 1.75 && <g mask="url(#ico-fall)" opacity="0.6"><path d={d} fill="url(#ico-hatch)" /></g>}
    </svg>
  );
}
