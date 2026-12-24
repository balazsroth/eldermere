import { useState } from 'preact/hooks';
import type { UiQuest } from '../../core/ui-contracts';
import { act, st } from '../store';
import { fmt, t } from '../../core/i18n';
import { S } from '../strings';
import { Button, Layer, Scroll, cx } from '../components/controls';
import { Hints, RarityTicks } from '../components/bits';
import { Icon } from '../icons/Icon';
import { Bell, Check, WaveRule } from '../icons/marks';

export function Journal() {
  const all = st.quests.value, main = all.filter(q => q.main && q.state === 'active'), side = all.filter(q => !q.main && q.state === 'active'), done = all.filter(q => q.state === 'done'), order = [...main, ...side, ...done];
  const [id, setId] = useState<string | null>(order.find(q => q.tracked)?.id ?? null), cur = order.find(q => q.id === id) ?? order[0];
  const group = (title: string, l: UiQuest[]) => l.length > 0 && <section><h2>{title}</h2><ul data-group>{l.map(q => <li key={q.id}><button type="button" class={cx('entry', cur?.id === q.id && 'is-on', q.state === 'done' && 'is-done')} aria-pressed={cur?.id === q.id} data-autofocus={cur?.id === q.id || undefined} onClick={() => setId(q.id)}><i>{q.state === 'done' ? <Check s={1} /> : q.tracked ? <Bell s={1.05} /> : null}</i>{t(q.name)}</button></li>)}</ul></section>;
  return (
    <Layer class="panel journal" label={t(S.journal)} onBack={() => act.openPanel('none')}>
      <div class="veil" />
      <div class="book">
        <div class="page is-left"><h1 class="t-title">{t(S.journal)}</h1><Scroll>{order.length ? <>{group(t(S.mainQuest), main)}{group(t(S.sideQuest), side)}{group(t(S.doneQuest), done)}</> : <p class="empty">{t(S.noQuests)}</p>}</Scroll></div>
        <div class="page is-right" aria-live="polite">{cur && <div key={cur.id} class="page-in">
          <h2 class="t-title">{t(cur.name)}</h2><WaveRule width={18} strands={4} amp={5} />
          <Scroll><p class="quest-desc">{t(cur.desc)}</p>
            <h3>{t(S.objectives)}</h3><ul class="todo">{cur.objectives.map((o, i) => <li key={i} class={cx(o.done && 'is-done')}><i>{o.done && <Check s={1.15} />}</i><span>{t(o.text)}{o.total > 1 && <b class="num"> {o.count} / {o.total}</b>}</span></li>)}</ul>
            <h3>{t(S.rewards)}</h3><ul class="reward"><li>{t(S.xp, { n: fmt(cur.rewards.xp) })}</li>{cur.rewards.gold > 0 && <li>{fmt(cur.rewards.gold)} {t(S.gold).toLowerCase()}</li>}{cur.rewards.items.map((x, i) => <li key={i} data-r={x.rarity}><Icon id={x.icon} size={1.7} />{t(x.name)}<RarityTicks r={x.rarity} /></li>)}</ul></Scroll>
          <footer>{cur.state === 'done' ? <p class="stamp">{t(S.completed)}</p> : <><Button class="on-paper" onClick={() => act.openPanel('map')}>{t(S.onMap)}</Button><Button class="on-paper" kind={cur.tracked ? 'plain' : 'primary'} disabled={cur.tracked} icon={cur.tracked ? <Check /> : undefined} onClick={() => act.trackQuest(cur.id)}>{t(cur.tracked ? S.tracked : S.track)}</Button></>}</footer>
        </div>}</div>
      </div>
      <footer class="panel-foot"><Hints /></footer>
    </Layer>
  );
}
