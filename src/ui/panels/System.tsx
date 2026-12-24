import { useEffect, useState } from 'preact/hooks';
import { act, st } from '../store';
import { t } from '../../core/i18n';
import { S } from '../strings';
import { Button, Confirm, Layer, cx } from '../components/controls';
import { WaveRule } from '../icons/marks';
import type { LText } from '../../core/contracts';

export function Pause() {
  const [ask, setAsk] = useState(false), net = st.party.value.length > 1, resume = () => act.openPanel('none');
  const Item = ({ text, onClick, auto }: { text: LText; onClick: () => void; auto?: boolean }) => <li><button type="button" class="menu-item" data-autofocus={auto || undefined} onClick={onClick}><span class="menu-text">{t(text)}</span></button></li>;
  return (
    <Layer class="pause" label={t(S.paused)} onBack={resume}>
      <div class="side-scrim is-deep" />
      <div class="pause-in"><h1 class="t-title">{t(S.paused)}</h1>{net && <p class="t-lore">{t(S.pausedNet)}</p>}<WaveRule width={16} strands={5} amp={6} />
        <nav class="title-menu"><ul>
          <Item auto text={S.resume} onClick={resume} /><Item text={S.inventory} onClick={() => act.openPanel('inventory')} /><Item text={S.talents} onClick={() => act.openPanel('skills')} /><Item text={S.journal} onClick={() => act.openPanel('journal')} /><Item text={S.map} onClick={() => act.openPanel('map')} /><Item text={S.settings} onClick={() => act.openPanel('settings')} /><Item text={S.quit} onClick={() => setAsk(true)} />
        </ul></nav>
      </div>
      {ask && <Confirm title={t(S.quitAsk)} text={t(S.quitText)} yes={t(S.quitYes)} onNo={() => setAsk(false)} onYes={() => act.quitToTitle()} />}
    </Layer>
  );
}

export function Death() {
  const [ready, setReady] = useState(false);
  useEffect(() => { const id = setTimeout(() => setReady(true), st.settings.reducedMotion.peek() ? 0 : 1500); return () => clearTimeout(id); }, []);
  return (
    <Layer class="death" label={t(S.deathTitle)} onBack={() => {}} autofocus={false}>
      <i class="death-water" /><i class="bell-art death-bell" />
      <div class="death-in"><h1>{t(S.deathTitle)}</h1><p class="t-lore">{t(S.deathText)}</p>{ready ? <Button key="r" kind="primary" autofocus sound="confirm" onClick={() => act.respawn()}>{t(S.respawn)}</Button> : <span class="btn-hold" />}</div>
    </Layer>
  );
}

export function ArenaResult() {
  const a = st.arena, me = st.party.value.find(p => p.self), won = a.winner.value === 0 ? null : me?.team === a.winner.value, [s1, s2] = a.scores.value;
  return (
    <Layer class={cx('result', won === true && 'is-won', won === false && 'is-lost')} label={t(won == null ? S.draw : won ? S.victory : S.defeat)} onBack={() => act.leaveRoom()}>
      <div class="veil" />
      <div class="result-in">
        <h1>{t(won == null ? S.draw : won ? S.victory : S.defeat)}</h1><p class="t-lore">{t(won ? S.victoryText : S.defeatText)}</p><WaveRule width={34} strands={6} amp={8} mark="bell" />
        <div class="result-score">{([1, 2] as const).map(n => (
          <section key={n} class={cx(`team-${n}`, a.winner.value === n && 'is-winner')}><h2 class="t-head">{t(n === 1 ? S.team1 : S.team2)}</h2><b class="num">{n === 1 ? s1 : s2}</b><ul>{st.party.value.filter(p => p.team === n).map(p => <li key={p.id} class={cx(p.self && 'is-self')}>{p.name}<span class="num">{p.level}</span></li>)}</ul></section>))}</div>
        <div class="result-act"><Button onClick={() => act.leaveRoom()}>{t(S.toWorld)}</Button><Button kind="primary" autofocus onClick={() => act.navigate('lobby')}>{t(S.again)}</Button></div>
      </div>
    </Layer>
  );
}
