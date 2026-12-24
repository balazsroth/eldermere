import { useState } from 'preact/hooks';
import { t } from '../../core/i18n';
import type { LText } from '../../core/contracts';
import { S } from '../strings';
import { Button, Layer } from '../components/controls';

export interface FatalInfo { kind: 'webgl' | 'crash'; detail?: string; title?: LText; text?: LText }
export function ErrorScreen({ info }: { info: FatalInfo }) {
  const [open, setOpen] = useState(false), gl = info.kind === 'webgl';
  return (
    <Layer class="fatal" label={t(info.title ?? (gl ? S.errWebgl : S.errTitle))}>
      <div class="mere is-dim" />
      <div class="fatal-box">
        <h1 class="t-title">{t(info.title ?? (gl ? S.errWebgl : S.errTitle))}</h1>
        <p class="t-text">{t(info.text ?? (gl ? S.errWebglText : S.errText))}</p>
        <div class="fatal-act"><Button kind="primary" autofocus onClick={() => location.reload()}>{t(S.errReload)}</Button>{info.detail && <Button onClick={() => setOpen(!open)} pressed={open}>{t(S.errDetail)}</Button>}</div>
        {open && <pre class="fatal-detail">{info.detail}</pre>}
      </div>
    </Layer>
  );
}
