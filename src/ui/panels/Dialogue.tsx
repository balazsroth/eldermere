import { useEffect, useRef, useState } from 'preact/hooks';
import { act, sound, st } from '../store';
import { t } from '../../core/i18n';
import { S } from '../strings';
import { KeyCap, Layer, cx } from '../components/controls';
import { Icon } from '../icons/Icon';
import { Bell, WaveRule } from '../icons/marks';

const KIND: Record<string, string> = { shop: 'ui/shop', leave: '' };
export function Dialogue() {
  const d = st.dialogue.value, full = d ? t(d.text) : '', [n, setN] = useState(0), timer = useRef(0), done = n >= full.length;
  useEffect(() => {
    if (st.settings.reducedMotion.peek()) { setN(full.length); return; }
    setN(0); let i = 0, last = 0;
    const step = (now: number) => { if (now - last > 24) { last = now; i += 2; setN(i); } if (i < full.length) timer.current = requestAnimationFrame(step); };
    timer.current = requestAnimationFrame(step); return () => cancelAnimationFrame(timer.current);
  }, [full]);
  const leave = d?.choices.find(c => c.kind === 'leave');
  useEffect(() => {
    const key = (e: KeyboardEvent) => { const m = /^(?:Digit|Numpad)(\d)$/.exec(e.code), c = m && d?.choices[+m[1]! - 1]; if (c) { sound('click'); act.choose(c.id); } };
    // the root captures keys first and stops them there, so listen on the same target
    window.addEventListener('keydown', key, true); return () => window.removeEventListener('keydown', key, true);
  }, [d]);
  if (!d) return null;
  const img = /\.(webp|png|jpe?g|svg)(\?|$)|^data:/.test(d.portrait);
  return (
    <Layer class="dialogue" label={t(d.speaker)} onBack={() => (leave ? act.choose(leave.id) : act.openPanel('none'))}>
      <i class="bar-top" />
      <div class="talk" onClick={() => { if (!done) { cancelAnimationFrame(timer.current); setN(full.length); } }}>
        <div class="talk-who">{d.portrait && <span class="seal is-l">{img ? <img src={d.portrait} alt="" /> : <Icon id={d.portrait.includes('/') ? d.portrait : `portrait/${d.portrait}`} size={2.8} tone="silver" />}</span>}</div>
        <div class="talk-text"><h2 class="t-head">{t(d.speaker)}</h2><WaveRule width={13} strands={3} amp={4} /><p aria-label={full}><span aria-hidden="true">{full.slice(0, n)}<span class="unsaid">{full.slice(n)}</span></span></p></div>
        <ol class="talk-choices" data-group>{d.choices.map((c, i) => (
          <li key={c.id}><button type="button" class={cx('choice', `is-${c.kind}`)} data-autofocus={i === 0 || undefined} onClick={() => act.choose(c.id)}><KeyCap code={`Digit${i + 1}`} /><span>{t(c.text)}</span>{c.kind === 'quest' ? <Bell s={1.2} /> : KIND[c.kind] ? <Icon id={KIND[c.kind]!} size={1.35} /> : null}</button></li>
        ))}</ol>
      </div>
    </Layer>
  );
}
void S;
