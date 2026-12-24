/** Small interface marks drawn for the game: one stroke weight, square cuts, no curves that a burin could not make. */
import type { ComponentChildren } from 'preact';

const G = ({ children, s = 1.15, c = '' }: { children: ComponentChildren; s?: number; c?: string }) => (
  <svg class={`mark ${c}`} viewBox="0 0 24 24" style={{ width: `${s}em`, height: `${s}em` }} fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="miter" aria-hidden="true">{children}</svg>
);
type P = { s?: number };
export const Chevron = ({ s, dir = 'right' }: P & { dir?: 'left' | 'right' | 'up' | 'down' }) => (
  <G s={s}><path transform={`rotate(${{ right: 0, down: 90, left: 180, up: 270 }[dir]} 12 12)`} d="M8.500 4.500 16 12l-7.500 7.500" /></G>
);
export const Check = ({ s }: P) => <G s={s}><path d="M4 12.500 9.500 18 20 6.500" stroke-width="2.2" /></G>;
export const Cross = ({ s }: P) => <G s={s}><path d="M5.500 5.500 18.500 18.500M18.500 5.500 5.500 18.500" /></G>;
export const Plus = ({ s }: P) => <G s={s}><path d="M12 5v14M5 12h14" /></G>;
export const Minus = ({ s }: P) => <G s={s}><path d="M5 12h14" /></G>;
export const Copy = ({ s }: P) => <G s={s}><path d="M8.500 8.500h11v11h-11zM15.500 8V4.500h-11v11H8" /></G>;
export const Dice = ({ s }: P) => <G s={s}><path d="M12 3 20 7.500v9L12 21 4 16.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9" /><path d="M12 6.300v2M7.500 13v2M16.500 12v2M16.500 15.500v1" /></G>;
export const Turn = ({ s }: P) => <G s={s}><path d="M4 12c0-2.600 3.600-4.500 8-4.500s8 1.900 8 4.500-3.600 4.500-8 4.500M12 16.500l3-3M12 16.500l3 3" /></G>;
export const Zoom = ({ s }: P) => <G s={s}><path d="M10.500 4a6.500 6.500 0 1 1 0 13 6.500 6.500 0 0 1 0-13zM15.300 15.300 20.500 20.500M10.500 7.800v5.400M7.800 10.500h5.400" /></G>;
export const Arrow = ({ s }: P) => <G s={s}><path d="M12 3 18.500 20 12 16.200 5.500 20z" fill="currentColor" /></G>;
export const Hourglass = ({ s }: P) => <G s={s}><path d="M6 4h12M6 20h12M7.500 4c0 5 9 5.500 9 16M16.500 4c0 5-9 5.500-9 16" /></G>;
export const Trash = ({ s }: P) => <G s={s}><path d="M5 7h14M9.500 7V4.500h5V7M7 7l1 13h8l1-13M10.500 10.500v6M13.500 10.500v6" /></G>;
export const Crown = ({ s }: P) => <G s={s}><path d="M4 18.500h16M4.500 15 3.500 6.500l5 4L12 4.500l3.500 6 5-4-1 8.500z" /></G>;

/** Falling drop: bullet, tick on scales, the corner of every frame. */
export const Drop = ({ s, open = false }: P & { open?: boolean }) => <G s={s} c="drop"><path d="M12 3c3.500 4.500 6 7.700 6 11.200A6 6 0 0 1 6 14.200C6 10.700 8.500 7.500 12 3z" fill={open ? 'none' : 'currentColor'} /></G>;
/** The quest mark: a small bell. It is the only gold thing that is always on screen. */
export const Bell = ({ s, open = false }: P & { open?: boolean }) => (
  <G s={s} c="bell"><path d="M12 3.200c3.300.6 4.700 3 4.900 6.300.2 3.600 1 5.300 3.300 7H3.800c2.300-1.700 3.100-3.400 3.300-7 .2-3.300 1.600-5.700 4.900-6.300z" fill={open ? 'none' : 'currentColor'} /><path d="M9.800 19a2.300 2.300 0 0 0 4.400 0" /></G>
);

const REST = 0;
function strand(w: number, amp: number, len: number, phase: number, pow: number): string {
  let d = ''; const n = Math.round(w / 3), mid = 20;
  for (let i = 0; i <= n; i++) {
    const x = (i / n) * w, e = Math.sin((i / n) * Math.PI) ** pow, y = mid + REST + Math.sin((x - w / 2) / len + phase) * amp * e;
    d += `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(2)}`;
  }
  return d;
}
const ruleCache = new Map<string, string[]>();
/**
 * Guilloche divider: strands of one wave, each a little out of phase, thinning to nothing at the ends.
 * `mark` puts a bell, a drop or nothing in the middle.
 */
export function WaveRule({ width = 20, strands = 5, amp = 7, mark = 'none', class: cls = '' }: { width?: number; strands?: number; amp?: number; mark?: 'none' | 'bell' | 'drop'; class?: string }) {
  const w = width * 16, key = `${w}|${strands}|${amp}`;
  let p = ruleCache.get(key);
  if (!p) { p = Array.from({ length: strands }, (_, i) => strand(w, amp * (1 - i * 0.11), 11 + i * 0.35, (i - (strands - 1) / 2) * 0.5, 1.7)); ruleCache.set(key, p); }
  const gap = mark === 'none' ? 0 : 20;
  return (
    <svg class={`wave-rule ${cls}`} viewBox={`0 0 ${w} 40`} style={{ width: `${width}rem`, height: '2.5rem' }} fill="none" stroke="currentColor" aria-hidden="true">
      {gap > 0 && <clipPath id={`wr${w}${gap}`}><path d={`M0 0H${w / 2 - gap}V40H0zM${w / 2 + gap} 0H${w}V40H${w / 2 + gap}z`} /></clipPath>}
      <g clip-path={gap ? `url(#wr${w}${gap})` : undefined}>{p.map((d, i) => <path key={i} d={d} stroke-width="0.9" opacity={0.95 - i * 0.12} />)}</g>
      {mark === 'bell' && <g transform={`translate(${w / 2 - 12} 8)`}><path d="M12 3.200c3.300.6 4.700 3 4.900 6.300.2 3.600 1 5.300 3.300 7H3.800c2.300-1.700 3.100-3.400 3.300-7 .2-3.300 1.600-5.700 4.900-6.300z" fill="currentColor" stroke="none" /><path d="M9.800 19a2.300 2.300 0 0 0 4.400 0" stroke-width="1.6" /></g>}
      {mark === 'drop' && <path transform={`translate(${w / 2 - 12} 8)`} d="M12 3c3.500 4.500 6 7.700 6 11.200A6 6 0 0 1 6 14.200C6 10.700 8.500 7.500 12 3z" fill="currentColor" stroke="none" />}
    </svg>
  );
}
