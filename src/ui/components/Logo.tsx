import { LOGO_LETTERS, LOGO_WIDTH } from './logo-path';

const BANDS = 13, WATER = 132, DEEP = 236;
/** Edge of a water band at height y, as a gentle wave across the word. */
function wave(y: number, amp: number, phase: number, back = false): string {
  const n = 46, pts: string[] = [];
  for (let i = 0; i <= n; i++) { const x = -60 + (i / n) * (LOGO_WIDTH + 120); pts.push(`${x.toFixed(0)} ${(y + Math.sin(x / 74 + phase) * amp + Math.sin(x / 31 + phase * 2.3) * amp * 0.4).toFixed(1)}`); }
  return (back ? pts.reverse() : pts).join('L');
}
const cuts = Array.from({ length: BANDS }, (_, i) => {
  const f = i / BANDS, y0 = WATER + (DEEP - WATER) * f ** 1.12, full = (DEEP - WATER) / BANDS, h = full * (0.78 - f * 0.5);
  return { d: `M${wave(y0 + 3, 2.4 + f * 2, i * 0.55)}L${wave(y0 + 3 + h, 2.4 + f * 2, i * 0.55, true)}Z`, dx: Math.sin(i * 1.25) * (3 + f * 13), o: 0.92 - f * 0.55 };
});
const ripples = Array.from({ length: 6 }, (_, i) => {
  const y = WATER + 1 + i * 15, len = 250 - i * 34; let l = '', r = '';
  for (let k = 0; k <= 40; k++) { const f = k / 40, e = Math.sin(f * Math.PI) ** 1.4, a = Math.sin(f * len / 13 + i) * 2.6 * e; l += `${k ? 'L' : 'M'}${(-28 - i * 9 - f * len).toFixed(1)} ${(y + a).toFixed(1)}`; r += `${k ? 'L' : 'M'}${(LOGO_WIDTH + 28 + i * 9 + f * len).toFixed(1)} ${(y - a).toFixed(1)}`; }
  return { d: l + r, o: 0.75 - i * 0.11 };
});

/** The name of the game, half under water. Below the line the letters are only what the waves let through. */
export function Logo({ width = 46, ripple = true, class: cls = '' }: { width?: number; ripple?: boolean; class?: string }) {
  const pad = ripple ? 300 : 8;
  return (
    <svg class={`logo ${cls}`} viewBox={`${-pad} -8 ${LOGO_WIDTH + pad * 2} 262`} style={{ width: `${(width * (LOGO_WIDTH + pad * 2)) / LOGO_WIDTH}rem` }} role="img" aria-label="Eldermere">
      <defs>
        <clipPath id="lg-above"><path d={`M-60 -40H${LOGO_WIDTH + 60}V${WATER}L${wave(WATER, 2.6, 0, true)}Z`} /></clipPath>
        <linearGradient id="lg-metal" x1="0" y1="0" x2="0" y2="1" gradientUnits="objectBoundingBox"><stop offset="0" stop-color="#f6f2e4" /><stop offset="0.62" stop-color="#cfd5ca" /><stop offset="1" stop-color="#9fb3aa" /></linearGradient>
        <g id="lg-word">{LOGO_LETTERS.map((d, i) => <path key={i} d={d} />)}</g>
        {cuts.map((c, i) => <clipPath key={i} id={`lg-c${i}`}><path d={c.d} /></clipPath>)}
      </defs>
      <g fill="url(#lg-metal)"><g clip-path="url(#lg-above)"><use href="#lg-word" /></g></g>
      <g fill="#a9c4ba">{cuts.map((c, i) => <g key={i} clip-path={`url(#lg-c${i})`} opacity={c.o}><use href="#lg-word" class="logo-drift" style={{ '--dx': `${c.dx.toFixed(1)}px`, animationDelay: `${-i * 0.55}s` }} transform={`translate(${c.dx.toFixed(1)} 0)`} /></g>)}</g>
      {ripple && <g fill="none" stroke="#a9c4ba" stroke-width="1.5">{ripples.map((r, i) => <path key={i} d={r.d} opacity={r.o} />)}</g>}
    </svg>
  );
}
