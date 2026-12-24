import { useEffect, useRef, useState } from 'preact/hooks';
import { act, sound, st } from '../store';
import { t } from '../../core/i18n';
import { S } from '../strings';
import { Button, Confirm, Layer, Tabs, cx } from '../components/controls';
import { Hints } from '../components/bits';
import { Icon } from '../icons/Icon';
import { Check, Copy, Crown } from '../icons/marks';
import { className } from '../content/identity';
import type { UiPlayer } from '../../core/ui-contracts';

export const CODE_LENGTH = 6;
const cleanCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH);

/** Six cells over one real text field, so pasting, the caret and screen readers all work. */
function CodeInput({ value, onChange, onDone }: { value: string; onChange: (v: string) => void; onDone: () => void }) {
  const ref = useRef<HTMLInputElement>(null), [focus, setFocus] = useState(false);
  return (
    <div class={cx('code-in', focus && 'is-focus')} onClick={() => ref.current?.focus()}>
      <input ref={ref} type="text" aria-label={t(S.roomCode)} value={value} maxLength={12} autocomplete="off" autocapitalize="characters" spellcheck={false} data-autofocus
        onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} onInput={e => { const el = e.target as HTMLInputElement; el.value = cleanCode(el.value); onChange(el.value); }} onKeyDown={e => { if (e.key === 'Enter') onDone(); }} />
      <div class="code-cells" aria-hidden="true">{Array.from({ length: CODE_LENGTH }, (_, i) => <span key={i} class={cx(value[i] && 'has', focus && i === Math.min(value.length, CODE_LENGTH - 1) && 'is-next')}>{value[i] ?? ''}</span>)}</div>
    </div>
  );
}
const How = () => <aside class="how"><h2 class="t-sub">{t(S.howTitle)}</h2><ol><li>{t(S.how1)}</li><li>{t(S.how2)}</li><li>{t(S.how3)}</li></ol></aside>;

export function Multiplayer() {
  const [tab, setTab] = useState<'host' | 'join'>('host'), [mode, setMode] = useState<'coop' | 'arena'>('coop'), [code, setCode] = useState(''), [sent, setSent] = useState(false);
  const status = st.room.status.value, err = st.room.error.value, me = st.profiles.value[0], busy = status === 'hosting' || status === 'joining';
  const join = () => { setSent(true); if (code.length === CODE_LENGTH) act.join(code); else sound('error'); };
  return (
    <Layer class="mp" label={t(S.mpTitle)} onBack={() => { if (busy) act.leaveRoom(); else act.navigate('title'); }}>
      <div class="mere is-dim" />
      <div class="sheet is-mp">
        <h1 class="t-title">{t(S.mpTitle)}</h1>
        <Tabs label={t(S.mpTitle)} value={tab} onChange={v => { setTab(v); setSent(false); }} tabs={[{ id: 'host', text: t(S.hostTab), disabled: busy }, { id: 'join', text: t(S.joinTab), disabled: busy }]} />
        <div class="mp-cols">
          <div class="mp-main" key={tab}>
            {!me && <p class="notice">{t(S.noCharacter)} <Button size="s" onClick={() => act.navigate('creator')}>{t(S.newGame)}</Button></p>}
            {tab === 'host' ? <>
              <div class="modes" role="radiogroup" aria-label={t(S.hostTab)}>{(['coop', 'arena'] as const).map(m => (
                <button key={m} type="button" role="radio" aria-checked={mode === m} class={cx('mode', mode === m && 'is-on')} disabled={busy} data-autofocus={mode === m || undefined} onClick={() => setMode(m)}>
                  <Icon id={`ui/${m === 'coop' ? 'anchor' : 'arena'}`} size={3.25} tone="silver" /><b class="t-head">{t(m === 'coop' ? S.coop : S.arena)}</b><span>{t(m === 'coop' ? S.coopText : S.arenaText)}</span><i class="mode-mark">{mode === m && <Check />}</i>
                </button>
              ))}</div>
              <Button kind="primary" disabled={busy || !me} sound="confirm" onClick={() => act.host(mode)}>{t(busy ? S.hosting : S.openRoom)}{busy && <Dots />}</Button>
            </> : <div class="join">
              <p class="t-text">{t(S.joinText)}</p>
              <CodeInput value={code} onChange={v => { setCode(v); setSent(false); }} onDone={join} />
              {sent && code.length < CODE_LENGTH && <p class="notice is-bad" role="alert">{t(S.joinBad)}</p>}
              <Button kind="primary" disabled={busy || !me} sound="confirm" onClick={join}>{t(busy ? S.connecting : S.joinRoom)}{busy && <Dots />}</Button>
            </div>}
            {status === 'error' && err && <div class="notice is-bad" role="alert"><b>{t(S.errorTitle)}</b><span>{t(err)}</span></div>}
          </div>
          <How />
        </div>
        <footer class="sheet-foot"><Hints tabs /><Button onClick={() => { if (busy) act.leaveRoom(); else act.navigate('title'); }}>{t(busy ? S.cancel : S.back)}</Button></footer>
      </div>
    </Layer>
  );
}
const Dots = () => <span class="dots" aria-hidden="true"><i /><i /><i /></span>;

function Seat({ p }: { p: UiPlayer | null }) {
  if (!p) return <li class="seat is-empty"><span class="seal" /><span class="seat-main"><b>{t(S.emptySeat)}</b></span></li>;
  return (
    <li class={cx('seat', p.self && 'is-self', p.ready && 'is-ready')}>
      <span class="seal"><Icon id={`class/${p.classId}`} size={2.1} tone="silver" /></span>
      <span class="seat-main"><b>{p.name}{p.self && <em>{t(S.you)}</em>}{p.host && <i class="seat-host"><Crown s={1} />{t(S.host)}</i>}</b><span>{t(S.level, { n: p.level })} {t(className(p.classId)).toLowerCase()}</span></span>
      <span class="seat-state">{p.ready ? <><Check s={1.1} />{t(S.isReady)}</> : t(S.isWaiting)}{!p.self && <small class="num">{t(S.ping, { n: Math.round(p.ping) })}</small>}</span>
    </li>
  );
}

export function Lobby() {
  const party = st.party.value, me = party.find(p => p.self), code = st.room.code.value, arena = st.room.mode.value === 'arena', [copied, setCopied] = useState(false), [ask, setAsk] = useState(false);
  const all = party.every(p => p.ready || p.host), team = (n: 0 | 1 | 2) => party.filter(p => p.team === n), teamsOk = !arena || (team(1).length > 0 && team(2).length > 0), can = all && teamsOk;
  useEffect(() => { if (!copied) return; const id = setTimeout(() => setCopied(false), 2200); return () => clearTimeout(id); }, [copied]);
  const copy = async () => {
    try { await navigator.clipboard.writeText(code); }
    catch { const a = document.createElement('textarea'); a.value = code; a.style.position = 'fixed'; a.style.opacity = '0'; document.body.append(a); a.select(); document.execCommand('copy'); a.remove(); }
    setCopied(true);
  };
  return (
    <Layer class="mp lobby" label={t(S.lobby)} onBack={() => setAsk(true)}>
      <div class="mere is-dim" />
      <div class="sheet is-mp">
        <header class="lobby-head">
          <div><h1 class="t-title">{t(S.lobby)}</h1><p class="lobby-mode"><Icon id={arena ? 'ui/arena' : 'ui/anchor'} size={1.5} />{t(arena ? S.arena : S.coop)}</p></div>
          <div class="code-out"><span class="t-label">{t(S.roomCodeText)}</span><div><output class="code-big" aria-label={`${t(S.roomCode)}: ${code.split('').join(' ')}`}>{code.split('').map((c, i) => <span key={i}>{c}</span>)}</output><Button size="s" icon={copied ? <Check /> : <Copy />} onClick={copy}>{t(copied ? S.copied : S.copy)}</Button></div></div>
        </header>
        {arena ? (
          <div class="teams">
            {([1, 2] as const).map(n => (
              <section key={n} class={cx('team', `team-${n}`)}><h2 class="t-head">{t(n === 1 ? S.team1 : S.team2)}</h2><ul>{team(n).map(p => <Seat key={p.id} p={p} />)}{team(n).length === 0 && <Seat p={null} />}</ul>
                <Button size="s" disabled={me?.team === n} onClick={() => act.setTeam(n)}>{t(S.joinTeam)}</Button></section>
            ))}
            {team(0).length > 0 && <section class="team team-0"><h2 class="t-sub">{t(S.noTeam)}</h2><ul>{team(0).map(p => <Seat key={p.id} p={p} />)}</ul></section>}
          </div>
        ) : <ul class="seats">{[0, 1, 2, 3].map(i => <Seat key={party[i]?.id ?? i} p={party[i] ?? null} />)}</ul>}
        <footer class="sheet-foot">
          <Button kind="danger" onClick={() => setAsk(true)}>{t(S.leave)}</Button>
          <span class="lobby-wait" role="status">{me?.host ? (!teamsOk ? t(S.needBoth) : !all ? t(S.startWait) : '') : me?.ready ? t(S.waitHost) : ''}</span>
          {me?.host ? <Button kind="primary" sound="confirm" disabled={!can} autofocus onClick={() => act.startRoom()}>{t(S.start)}</Button>
            : <Button kind={me?.ready ? 'plain' : 'primary'} sound="confirm" autofocus onClick={() => act.setReady(!me?.ready)}>{t(me?.ready ? S.notReady : S.ready)}</Button>}
        </footer>
      </div>
      {ask && <Confirm danger title={t(S.leaveAsk)} text={t(me?.host ? S.leaveHostText : S.leaveText)} yes={t(S.toWorld)} onNo={() => setAsk(false)} onYes={() => { setAsk(false); act.leaveRoom(); }} />}
    </Layer>
  );
}
