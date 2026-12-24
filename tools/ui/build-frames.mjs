/** Nine-slice frames as SVG. Concave corners are the house shape: the negative of a bell mouth.  node tools/ui/build-frames.mjs */
import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const out = fileURLToPath(new URL('../../public/assets/ui/frames/', import.meta.url));
const scoop = (o, r, S) => { const a = o, b = S - o; return `M${a + r} ${a}H${b - r}A${r} ${r} 0 0 0 ${b} ${a + r}V${b - r}A${r} ${r} 0 0 0 ${b - r} ${b}H${a + r}A${r} ${r} 0 0 0 ${a} ${b - r}V${a + r}A${r} ${r} 0 0 0 ${a + r} ${a}Z`; };
const save = (n, S, body) => fs.writeFileSync(`${out}${n}.svg`, `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}" fill="none">${body}</svg>\n`);
/** Corner ornament of the large panel: three nested arcs, a wave curl along each side, a drop in the scoop. */
function panel(name, c, soft) {
  const S = 192, r = 26; let b = `<path d="${scoop(3, r, S)}" stroke="${c}" stroke-width="1.6"/><path d="${scoop(8.5, r, S)}" stroke="${c}" stroke-opacity="${soft}" stroke-width="1"/>`;
  const one = `<path d="M8 40A32 32 0 0 0 40 8" stroke="${c}" stroke-opacity=".9" stroke-width="1.1"/><path d="M8 46A38 38 0 0 0 46 8" stroke="${c}" stroke-opacity="${soft}" stroke-width=".9"/>`
    + `<path d="M52 8.5c3.5 0 4 4.4 7.6 4.4s3.6-3.2 7.2-3.2" stroke="${c}" stroke-opacity=".7" stroke-width="1"/><path d="M8.5 52c0 3.5 4.4 4 4.4 7.6s-3.2 3.6-3.2 7.2" stroke="${c}" stroke-opacity=".7" stroke-width="1"/>`
    + `<path d="M11 11c5 1 7.5 3.4 7.5 6.2a3.9 3.9 0 1 1-6.4-3C11.300 13.500 11 12.500 11 11Z" fill="${c}"/>`;
  for (const t of ['', `translate(${S} 0) scale(-1 1)`, `translate(0 ${S}) scale(1 -1)`, `translate(${S} ${S}) scale(-1 -1)`]) b += `<g transform="${t}">${one}</g>`;
  save(name, S, b);
}
panel('panel', '#a9bab1', '.42'); panel('panel-paper', '#4a4334', '.5');
const small = (name, c, w, soft, r = 9, gap = 4) => save(name, 72, `<path d="${scoop(1.5, r, 72)}" stroke="${c}" stroke-width="${w}"/><path d="${scoop(1.5 + gap, r, 72)}" stroke="${c}" stroke-opacity="${soft}" stroke-width=".9"/>`);
small('plate', '#a9bab1', 1.5, .4); small('plate-hot', '#f3d596', 1.8, .55); small('plate-ink', '#0a1719', 1.3, .5); small('plate-dim', '#6d7f79', 1.2, .25); small('plate-paper', '#4a4334', 1.4, .4);
