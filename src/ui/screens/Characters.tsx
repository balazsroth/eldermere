import { useEffect, useRef, useState } from 'preact/hooks';
import { act, st } from '../store';
import { fmtPlayed, t } from '../../core/i18n';
import { S } from '../strings';
import { Button, Confirm, Layer, Scroll, cx } from '../components/controls';
import { Hints } from '../components/bits';
import { Icon } from '../icons/Icon';
import { className, raceName } from '../content/identity';

export function Characters() {
  const list = st.profiles.value, [id, setId] = useState(list[0]?.id), [ask, setAsk] = useState(false);
  const cur = list.find(p => p.id === id) ?? list[0];
  useEffect(() => { if (cur) act.previewCharacter(cur.classId, cur.appearance); }, [cur?.id]);
  // Characters live in this browser only; a file carries them to another computer. The game listens for these two events.
  const file = useRef<HTMLInputElement>(null), read = async () => { const f = file.current?.files?.[0]; if (!f) return; dispatchEvent(new CustomEvent('eldermere:import', { detail: await f.text() })); if (file.current) file.current.value = ''; };
  return (
    <Layer class="chars" label={t(S.chooseCharacter)} onBack={() => act.navigate('title')}>
      <div class="side-scrim" />
      <section class="chars-side">
        <h1 class="t-title">{t(S.chooseCharacter)}</h1>
        {list.length ? (
          <Scroll class="chars-list">
            <ul data-group>{list.map(p => (
              <li key={p.id}><button type="button" class={cx('char-row', p.id === cur?.id && 'is-on')} aria-pressed={p.id === cur?.id} data-autofocus={p.id === cur?.id || undefined} onClick={() => setId(p.id)} onDblClick={() => act.play(p.id)}>
                <span class="seal"><Icon id={`class/${p.classId}`} size={2.1} tone="silver" /></span>
                <span class="char-main"><b>{p.name}</b><span>{t(raceName(p.appearance.race))}, {t(className(p.classId)).toLowerCase()}</span></span>
                <span class="char-level num">{p.level}</span>
              </button></li>
            ))}</ul>
          </Scroll>
        ) : <div class="empty"><p class="t-head">{t(S.emptyTitle)}</p><p>{t(S.emptyText)}</p></div>}
        <Button wide kind={list.length ? 'plain' : 'primary'} onClick={() => act.navigate('creator')} autofocus={!list.length}>{t(S.newGame)}</Button>
        <div class="chars-files">{list.length > 0 && <Button kind="quiet" onClick={() => dispatchEvent(new CustomEvent('eldermere:export'))}>{t(S.saveToFile)}</Button>}<Button kind="quiet" onClick={() => file.current?.click()}>{t(S.loadFromFile)}</Button><input ref={file} type="file" accept="application/json,.json" hidden onChange={() => { void read(); }} /></div>
        <Hints />
      </section>
      {cur && (
        <footer class="chars-foot shaded">
          <h2 class="t-title">{cur.name}</h2>
          <p class="chars-meta">{t(S.level, { n: cur.level })} {t(className(cur.classId)).toLowerCase()}</p>
          <dl><div><dt>{t(S.whereabouts)}</dt><dd>{t(cur.place)}</dd></div><div><dt>{t(S.played)}</dt><dd>{fmtPlayed(cur.playedSeconds)}</dd></div></dl>
          <div class="chars-act"><Button kind="danger" onClick={() => setAsk(true)}>{t(S.deleteChar)}</Button><Button kind="primary" sound="confirm" onClick={() => act.play(cur.id)}>{t(S.play)}</Button></div>
        </footer>
      )}
      {ask && cur && <Confirm danger title={t(S.deleteAsk)} text={t(S.deleteText, { name: cur.name })} yes={t(S.deleteYes)} onNo={() => setAsk(false)} onYes={() => { setAsk(false); act.deleteCharacter(cur.id); }} />}
    </Layer>
  );
}
