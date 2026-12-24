import { useState } from 'preact/hooks';
import { act, st } from '../store';
import { t } from '../../core/i18n';
import { S } from '../strings';
import { Layer, cx } from '../components/controls';
import { Logo } from '../components/Logo';
import type { Screen } from '../../core/ui-contracts';
import type { LText } from '../../core/contracts';

const Item = ({ text, sub, onClick, auto, lead }: { text: LText; sub?: string; onClick: () => void; auto?: boolean; lead?: boolean }) => (
  <li><button type="button" class={cx('menu-item', lead && 'is-lead')} data-autofocus={auto || undefined} onClick={onClick}><span class="menu-text">{t(text)}</span>{sub && <small>{sub}</small>}</button></li>
);

export function Title() {
  const last = st.profiles.value[0], [lang] = [st.settings.lang.value], [gone, setGone] = useState(false);
  const go = (s: Screen) => act.navigate(s);
  return (
    <Layer class={cx('title', gone && 'is-gone')} label="Eldermere">
      <div class="title-scrim" />
      <header class="title-head"><Logo width={44} /><p class="t-lore">{t(S.tagline)}</p></header>
      <nav class="title-menu"><ul>
        {last && <Item lead auto text={S.continue} sub={t(S.continueWith, { name: last.name, level: last.level, place: t(last.place) })} onClick={() => { setGone(true); act.play(last.id); }} />}
        <Item lead={!last} auto={!last} text={S.newGame} onClick={() => go('creator')} />
        {last && <Item text={S.characters} onClick={() => go('characters')} />}
        <Item text={S.multiplayer} onClick={() => go('multiplayer')} />
        <Item text={S.settings} onClick={() => go('settings')} />
        <Item text={S.credits} onClick={() => go('credits')} />
      </ul></nav>
      <div class="title-lang" role="group" aria-label={t(S.language)}>
        {(['hu', 'en'] as const).map(l => <button key={l} type="button" lang={l} class={cx('lang-btn', lang === l && 'is-on')} aria-pressed={lang === l} onClick={() => act.setSettings({ lang: l })}>{l === 'hu' ? 'Magyar' : 'English'}</button>)}
      </div>
    </Layer>
  );
}
