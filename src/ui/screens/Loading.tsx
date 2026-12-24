import { useEffect, useState } from 'preact/hooks';
import { computed } from '@preact/signals';
import { st } from '../store';
import { t } from '../../core/i18n';
import { LORE } from '../content/lore';
import { cx } from '../components/controls';

const shown = computed(() => Math.min(1, Math.max(0, st.loading.progress.value)));
const crest = (y: number, a: number, k: number) => { let d = `M-20 ${y}`; for (let x = -20; x <= 420; x += 10) d += `L${x} ${(y + Math.sin(x / 23 + k) * a).toFixed(1)}`; return d; };

/** The bell goes under as the game comes up: the water line is the progress bar. */
export function Loading() {
  const [i, setI] = useState(() => Math.floor(Math.random() * LORE.length)), p = shown.value;
  useEffect(() => { const id = setInterval(() => setI(x => (x + 1) % LORE.length), 7000); return () => clearInterval(id); }, []);
  const level = 86 - p * 80;                                       // per cent of the bell still dry
  return (
    <div class="layer loading" aria-busy="true">
      <div class="loading-water" style={{ '--p': p }} />
      <div class="loading-bell" style={{ '--level': `${level}%` }}>
        <i class="dry" /><i class="wet" />
        <svg viewBox="0 0 400 60" class="loading-line" aria-hidden="true" fill="none" stroke="currentColor">
          {[0, 1, 2, 3].map(n => <path key={n} d={crest(12 + n * 9, 3.4 - n * 0.5, n * 0.9)} stroke-width={1.6 - n * 0.28} opacity={1 - n * 0.24} />)}
        </svg>
      </div>
      <div class="loading-foot">
        <p key={i} class="t-lore loading-lore">{t(LORE[i])}</p>
        <div class="loading-state" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p * 100)}>
          <span>{t(st.loading.label.value)}</span><b class={cx('num')}>{Math.round(p * 100)}%</b>
        </div>
      </div>
    </div>
  );
}
