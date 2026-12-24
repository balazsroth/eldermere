import { useState } from 'preact/hooks';
import type { UiAbility, UiTalent } from '../../core/ui-contracts';
import { act, st } from '../store';
import { fmt1, t } from '../../core/i18n';
import { S } from '../strings';
import { bound } from '../keys';
import { Button, KeyCap, Layer, Scroll, cx } from '../components/controls';
import { Hints } from '../components/bits';
import { Icon } from '../icons/Icon';
import { Check } from '../icons/marks';

const CW = 190, CH = 158, PAD = 74;
/** A stream of parallel strands from one node to the next, like water finding its way down. */
function stream(x0: number, y0: number, x1: number, y1: number, k: number): string {
  const n = 26, off = (k - 1.5) * 3.6; let d = '';
  for (let i = 0; i <= n; i++) { const f = i / n, e = f * f * (3 - 2 * f), pinch = Math.sin(f * Math.PI); d += `${i ? 'L' : 'M'}${(x0 + (x1 - x0) * e + off * pinch * 1.4 + Math.sin(f * 9 + k * 0.8) * 1.5 * pinch).toFixed(1)} ${(y0 + (y1 - y0) * f).toFixed(1)}`; }
  return d;
}

export function Talents() {
  const list = st.talents.value, pts = st.skillPoints.value, abil = st.hud.abilities.value, [id, setId] = useState<string | null>(null), [ab, setAb] = useState<number | null>(null);
  const cur = ab == null ? list.find(x => x.id === id) ?? list.find(x => x.available && x.rank < x.maxRank) ?? list[0] : undefined, a = ab == null ? undefined : abil[ab], by = new Map(list.map(x => [x.id, x]));
  const cols = Math.max(1, ...list.map(x => x.col + 1)), rows = Math.max(1, ...list.map(x => x.row + 1)), W = PAD * 2 + (cols - 1) * CW, H = PAD * 2 + (rows - 1) * CH, at = (x: UiTalent) => [PAD + x.col * CW, PAD + x.row * CH] as const;
  const can = (x: UiTalent) => x.available && pts > 0 && x.rank < x.maxRank;
  return (
    <Layer class="panel tal" label={t(S.talents)} onBack={() => act.openPanel('none')}>
      <div class="veil" />
      <header class="panel-head"><h1 class="t-title">{t(S.talents)}</h1><p class={cx('points', pts > 0 && 'has')}><b class="num">{pts}</b>{t(S.points)}</p></header>
      <section class="tal-abil"><h2 class="t-sub">{t(S.yourAbilities)}</h2><Scroll><ul data-group>{abil.map((x: UiAbility, i) => (
        <li key={x.id}><button type="button" class={cx('abil', ab === i && 'is-on', !x.unlocked && 'is-locked')} aria-pressed={ab === i} onClick={() => setAb(i)}><span class="slot"><Icon id={x.icon} size={2.1} tone={x.unlocked ? 'silver' : 'ink'} /></span><span><b>{t(x.name)}</b><small>{x.unlocked ? t(S.rank, { a: x.rank, b: x.maxRank }) : t(S.lockedUntil, { n: x.unlockLevel })}</small></span><KeyCap code={bound(`ability${i + 1}`) || x.key} /></button></li>
      ))}</ul></Scroll></section>
      <section class="tal-tree"><Scroll><div class="tree" style={{ width: `${W / 16}rem`, height: `${H / 16}rem` }} data-group>
        <svg viewBox={`0 0 ${W} ${H}`} fill="none" aria-hidden="true">{list.flatMap(x => x.requires.map(r => { const p = by.get(r); if (!p) return null; const [x0, y0] = at(p), [x1, y1] = at(x), on = p.rank > 0, full = on && x.rank > 0; return <g key={`${r}>${x.id}`} class={cx('stream', on && 'is-on', full && 'is-full')}>{[0, 1, 2, 3].map(k => <path key={k} d={stream(x0, y0 + 40, x1, y1 - 40, k)} />)}</g>; }))}</svg>
        {list.map(x => { const [px, py] = at(x); return (
          <button key={x.id} type="button" class={cx('node', x.rank > 0 && 'has', x.rank >= x.maxRank && 'is-max', can(x) && 'can', !x.available && x.rank === 0 && 'is-locked', cur?.id === x.id && 'is-on')} style={{ left: `${px / 16}rem`, top: `${py / 16}rem` }} aria-pressed={cur?.id === x.id} aria-label={`${t(x.name)}, ${t(S.rank, { a: x.rank, b: x.maxRank })}`} data-autofocus={cur?.id === x.id || undefined}
            onClick={() => { setAb(null); setId(x.id); }} onDblClick={() => can(x) && act.learnTalent(x.id)}>
            <Icon id={x.icon} size={2.5} tone={x.rank > 0 || x.available ? 'silver' : 'ink'} />
            <span class="pips" aria-hidden="true">{x.maxRank === 1 ? (x.rank ? <Check s={0.9} /> : null) : Array.from({ length: x.maxRank }, (_, i) => <i key={i} class={i < x.rank ? 'on' : ''} />)}</span>
          </button>); })}
      </div></Scroll></section>
      <section class="tal-detail" aria-live="polite">
        {cur && <div key={cur.id} class="detail"><span class="slot is-l"><Icon id={cur.icon} size={3.2} tone="silver" /></span><h2 class="t-head">{t(cur.name)}</h2><p class="t-label">{t(S.rank, { a: cur.rank, b: cur.maxRank })}</p><p class="t-text">{t(cur.desc)}</p>
          {!cur.available && cur.rank === 0 && cur.requires.length > 0 && <p class="notice">{t(S.requires, { list: cur.requires.map(r => t(by.get(r)?.name)).filter(Boolean).join(', ') })}</p>}
          {cur.rank >= cur.maxRank ? <p class="done"><Check />{t(cur.maxRank === 1 ? S.learned : S.maxed)}</p> : <Button kind="primary" sound="confirm" disabled={!can(cur)} onClick={() => act.learnTalent(cur.id)}>{t(pts > 0 || !cur.available ? S.learn : S.noPoints)}</Button>}</div>}
        {a && <div key={a.id} class="detail"><span class="slot is-l"><Icon id={a.icon} size={3.2} tone="silver" /></span><h2 class="t-head">{t(a.name)}</h2><p class="t-label">{a.unlocked ? t(S.rank, { a: a.rank, b: a.maxRank }) : t(S.lockedUntil, { n: a.unlockLevel })}</p><p class="t-text">{t(a.desc)}</p><dl class="style"><div><dt>{t(S.cost)}</dt><dd class="num">{a.cost}</dd></div><div><dt>{t(S.cooldown)}</dt><dd class="num">{t(S.seconds, { n: Number.isInteger(a.cooldownMax) ? a.cooldownMax : fmt1(a.cooldownMax) })}</dd></div></dl></div>}
        {!cur && !a && <p class="empty">{t(S.pickTalent)}</p>}
      </section>
      <footer class="panel-foot"><Hints /></footer>
    </Layer>
  );
}
