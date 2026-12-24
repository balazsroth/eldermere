import type * as preact from 'preact';
import type { ComponentChildren, Ref } from 'preact';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { captureKey, focusFirst, pushBack } from '../focus';
import { sound } from '../store';
import { keyLabel } from '../keys';
import { t } from '../../core/i18n';
import { S } from '../strings';
import { Check, Chevron, Minus, Plus } from '../icons/marks';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

/** A screen, panel or dialog: owns the focus, answers Escape, gives the focus back when it closes. */
export function Layer({ children, onBack, class: cls, label, style, autofocus = true }: { children: ComponentChildren; onBack?: () => void; class?: string; label?: string; style?: preact.CSSProperties; autofocus?: boolean }) {
  const ref = useRef<HTMLDivElement>(null), back = useRef(onBack); back.current = onBack;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null, off = onBack ? pushBack(() => back.current?.()) : null;
    const id = autofocus ? requestAnimationFrame(() => { if (!ref.current?.contains(document.activeElement)) focusFirst(ref.current); }) : 0;
    return () => { cancelAnimationFrame(id); off?.(); if (before?.isConnected) before.focus({ preventScroll: true }); };
  }, []);
  return <div ref={ref} data-layer class={cx('layer', cls)} role={label ? 'dialog' : undefined} aria-label={label} style={style}>{children}</div>;
}

type BtnProps = {
  children?: ComponentChildren; onClick?: () => void; kind?: 'primary' | 'plain' | 'quiet' | 'danger'; disabled?: boolean; class?: string; title?: string; sound?: string;
  autofocus?: boolean; pressed?: boolean; size?: 'm' | 's'; icon?: ComponentChildren; wide?: boolean;
};
/** `primary` is a struck silver plate, one per view. `plain` is an engraved outline. `quiet` is text only. */
export function Button({ children, onClick, kind = 'plain', disabled, class: cls, title, sound: snd, autofocus, pressed, size = 'm', icon, wide }: BtnProps) {
  return (
    <button type="button" class={cx('btn', `btn-${kind}`, size === 's' && 'btn-s', wide && 'btn-wide', cls)} disabled={disabled} onClick={onClick} aria-label={title} title={undefined}
      aria-pressed={pressed} data-sound={snd} data-autofocus={autofocus || undefined}>
      <span class="btn-face">{icon}{children != null && <span class="btn-text">{children}</span>}</span>
    </button>
  );
}
export const IconButton = ({ children, label, onClick, disabled, class: cls }: { children: ComponentChildren; label: string; onClick: () => void; disabled?: boolean; class?: string }) => (
  <button type="button" class={cx('icon-btn', cls)} aria-label={label} data-tip={label} disabled={disabled} onClick={onClick}>{children}</button>
);

/** Listens to arrow keys and the D-pad while an element has the focus. */
function useNav(ref: Ref<HTMLElement> & { current: HTMLElement | null }, on: (d: string) => boolean): void {
  const f = useRef(on); f.current = on;
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const h = (e: Event) => { if (f.current((e as CustomEvent<string>).detail)) e.preventDefault(); };
    el.addEventListener('uinav', h); return () => el.removeEventListener('uinav', h);
  }, []);
}

export function Slider({ value, min = 0, max = 1, step = 0.05, onChange, format, label, disabled }: { value: number; min?: number; max?: number; step?: number; onChange: (v: number) => void; format?: (v: number) => string; label: string; disabled?: boolean }) {
  const ref = useRef<HTMLDivElement>(null), [drag, setDrag] = useState(false);
  const snap = (v: number) => Math.min(max, Math.max(min, +(Math.round((v - min) / step) * step + min).toFixed(4)));
  const set = (v: number) => { const n = snap(v); if (n !== value) onChange(n); };
  useNav(ref, d => { if (disabled || (d !== 'left' && d !== 'right')) return false; set(value + (d === 'right' ? step : -step)); return true; });
  const at = (e: PointerEvent) => { const r = ref.current!.querySelector('.slider-track')!.getBoundingClientRect(); set(min + ((e.clientX - r.left) / r.width) * (max - min)); };
  const f = (value - min) / (max - min);
  return (
    <div ref={ref} class={cx('slider', drag && 'is-drag')} role="slider" tabIndex={disabled ? -1 : 0} aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={value} aria-valuetext={format?.(value)} aria-disabled={disabled}
      onPointerDown={e => { if (disabled) return; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); setDrag(true); at(e); }}
      onPointerMove={e => drag && at(e)} onPointerUp={() => { setDrag(false); sound('click'); }} onPointerCancel={() => setDrag(false)}
      onWheel={e => { if (document.activeElement === ref.current) { e.preventDefault(); set(value + (e.deltaY < 0 ? step : -step)); } }}>
      <span class="slider-track"><i class="slider-ticks" /><i class="slider-fill" style={{ width: `${f * 100}%` }} /><i class="slider-knob" style={{ left: `${f * 100}%` }} /></span>
      <span class="slider-value num">{format ? format(value) : value}</span>
    </div>
  );
}

export function Toggle({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  const ref = useRef<HTMLButtonElement>(null);
  useNav(ref, d => { if (d === 'left' && value) { onChange(false); return true; } if (d === 'right' && !value) { onChange(true); return true; } return false; });
  return (
    <button ref={ref} type="button" class={cx('toggle', value && 'is-on')} role="switch" aria-checked={value} aria-label={label} onClick={() => onChange(!value)}>
      <span class="toggle-rail"><i class="toggle-knob">{value ? <Check s={0.8} /> : null}</i></span><span class="toggle-text">{t(value ? S.on : S.off)}</span>
    </button>
  );
}

export function Dropdown<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; text: string; hint?: string }[]; onChange: (v: T) => void; label: string }) {
  const [open, setOpen] = useState(false), [hot, setHot] = useState(0), [up, setUp] = useState(false);
  const box = useRef<HTMLDivElement>(null), btn = useRef<HTMLButtonElement>(null), id = useId(), cur = options.find(o => o.value === value);
  const pick = (i: number) => { const o = options[i]; setOpen(false); if (o && o.value !== value) onChange(o.value); };
  useNav(btn, d => { if (!open) return false; if (d === 'up' || d === 'down') setHot(h => (h + (d === 'down' ? 1 : options.length - 1)) % options.length); return true; });
  useLayoutEffect(() => {
    if (!open) return;
    setHot(Math.max(0, options.findIndex(o => o.value === value)));
    const r = btn.current!.getBoundingClientRect(); setUp(r.bottom + options.length * r.height + 12 > innerHeight);
    const off = pushBack(() => setOpen(false)), out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener('pointerdown', out, true); return () => { off(); window.removeEventListener('pointerdown', out, true); };
  }, [open]);
  return (
    <div ref={box} class={cx('drop', open && 'is-open', up && 'is-up')}>
      <button ref={btn} type="button" class="drop-btn" role="combobox" aria-label={label} aria-haspopup="listbox" aria-expanded={open} aria-controls={id} aria-activedescendant={open ? `${id}-${hot}` : undefined}
        onClick={() => (open ? pick(hot) : setOpen(true))} onBlur={() => setTimeout(() => { if (!box.current?.contains(document.activeElement)) setOpen(false); }, 0)}>
        <span>{cur?.text}</span><Chevron dir="down" s={0.9} />
      </button>
      {open && (
        <ul id={id} class="drop-list" role="listbox" aria-label={label}>
          {options.map((o, i) => (
            <li key={o.value} id={`${id}-${i}`} role="option" aria-selected={o.value === value} class={cx('drop-opt', i === hot && 'is-hot')} onPointerMove={() => setHot(i)} onClick={() => { sound('click'); pick(i); btn.current?.focus(); }}>
              <span class="drop-mark">{o.value === value && <Check s={0.85} />}</span><span>{o.text}{o.hint && <small>{o.hint}</small>}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function Stepper({ value, count, onChange, label, format }: { value: number; count: number; onChange: (v: number) => void; label: string; format?: (v: number) => string }) {
  const ref = useRef<HTMLDivElement>(null), go = (d: number) => { if (count > 1) { sound('click'); onChange((value + d + count) % count); } };
  useNav(ref, d => { if (d !== 'left' && d !== 'right') return false; go(d === 'right' ? 1 : -1); return true; });
  return (
    <div ref={ref} class="stepper" role="spinbutton" tabIndex={0} aria-label={label} aria-valuemin={1} aria-valuemax={count} aria-valuenow={value + 1} aria-valuetext={format?.(value)}>
      <button type="button" tabIndex={-1} class="stepper-arrow" aria-label={t(S.prev)} data-sound="none" onClick={() => go(-1)}><Chevron dir="left" /></button>
      <span class="stepper-value">{format ? format(value) : <><b class="num">{value + 1}</b><i>/</i><span class="num">{count}</span></>}</span>
      <button type="button" tabIndex={-1} class="stepper-arrow" aria-label={t(S.next)} data-sound="none" onClick={() => go(1)}><Chevron dir="right" /></button>
    </div>
  );
}

/** Colour swatches as wax drops. The chosen one carries a check mark, so colour is never the only sign. */
export function Swatches({ value, colors, names, onChange, label }: { value: number; colors: string[]; names?: (string | undefined)[]; onChange: (i: number) => void; label: string }) {
  return (
    <div class="swatches" role="radiogroup" aria-label={label} data-group>
      {colors.map((c, i) => (
        <button key={i} type="button" role="radio" aria-checked={i === value} aria-label={names?.[i] ?? `${label} ${i + 1}`} class={cx('swatch', i === value && 'is-on')} style={{ '--c': c }} onClick={() => onChange(i)}>
          <i>{i === value && <Check s={1} />}</i>
        </button>
      ))}
    </div>
  );
}

export function KeyBind({ code, onChange, label, clash }: { code: string; onChange: (code: string) => void; label: string; clash?: boolean }) {
  const [wait, setWait] = useState(false);
  return (
    <button type="button" class={cx('keybind', wait && 'is-wait', clash && 'is-clash')} aria-label={`${label}: ${keyLabel(code)}`} onClick={() => { setWait(true); captureKey(c => { setWait(false); if (c) onChange(c); }); }}>
      {wait ? t(S.pressKey) : <KeyCap code={code} />}{clash && !wait && <em>{t(S.keyClash)}</em>}
    </button>
  );
}
export const KeyCap = ({ code, class: cls }: { code: string; class?: string }) => { const l = keyLabel(code); return <kbd class={cx('key', l.length > 2 && 'key-long', cls)}>{l}</kbd>; };

/** Scroll area with a drawn rail. The rail is decoration for the mouse; keys and wheel work on the element itself. */
export function Scroll({ children, class: cls, label }: { children: ComponentChildren; class?: string; label?: string }) {
  const ref = useRef<HTMLDivElement>(null), rail = useRef<HTMLDivElement>(null), [m, setM] = useState({ size: 1, top: 0 });
  const measure = () => { const e = ref.current; if (e) setM(o => { const size = Math.min(1, e.clientHeight / Math.max(1, e.scrollHeight)), top = e.scrollTop / Math.max(1, e.scrollHeight); return Math.abs(o.size - size) + Math.abs(o.top - top) < 0.0005 ? o : { size, top }; }); };
  useEffect(() => { measure(); const o = new ResizeObserver(measure); o.observe(ref.current!); for (const c of ref.current!.children) o.observe(c); return () => o.disconnect(); }, [children]);
  const drag = (e: PointerEvent) => {
    const r = rail.current!.getBoundingClientRect(), y0 = e.clientY, s0 = ref.current!.scrollTop, k = ref.current!.scrollHeight / r.height;
    const mv = (x: PointerEvent) => { ref.current!.scrollTop = s0 + (x.clientY - y0) * k; }, end = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', end); };
    addEventListener('pointermove', mv); addEventListener('pointerup', end); e.preventDefault();
  };
  return (
    <div class={cx('scroll', cls)}>
      <div ref={ref} class={cx('scroll-body', m.top > 0.002 && 'has-above', m.size < 0.999 && m.top + m.size < 0.995 && 'has-below')} data-scroll onScroll={measure} role={label ? 'region' : undefined} aria-label={label} tabIndex={m.size < 0.999 ? undefined : -1}>{children}</div>
      {m.size < 0.999 && <div ref={rail} class="scroll-rail" aria-hidden="true"><i style={{ height: `${m.size * 100}%`, top: `${m.top * 100}%` }} onPointerDown={drag} /></div>}
    </div>
  );
}

export function Tabs<T extends string>({ value, tabs, onChange, main = true, label }: { value: T; tabs: { id: T; text: string; count?: number; disabled?: boolean }[]; onChange: (v: T) => void; main?: boolean; label: string }) {
  return (
    <div class="tabs" role="tablist" aria-label={label} data-tabs={main ? 'main' : 'sub'} data-group>
      {tabs.map(x => (
        <button key={x.id} type="button" role="tab" aria-selected={x.id === value} class={cx('tab', x.id === value && 'is-on')} disabled={x.disabled} onClick={() => onChange(x.id)}>
          {x.text}{x.count ? <sup class="num">{x.count}</sup> : null}
        </button>
      ))}
    </div>
  );
}

export function Field({ value, onInput, label, placeholder, maxLength = 20, onEnter, class: cls, autofocus, upper }: { value: string; onInput: (v: string) => void; label: string; placeholder?: string; maxLength?: number; onEnter?: () => void; class?: string; autofocus?: boolean; upper?: boolean }) {
  return (
    <input class={cx('field', cls)} type="text" value={value} aria-label={label} placeholder={placeholder} maxLength={maxLength} spellcheck={false} autocomplete="off" autocapitalize={upper ? 'characters' : 'words'} data-autofocus={autofocus || undefined}
      onInput={e => onInput((e.target as HTMLInputElement).value)} onKeyDown={e => { if (e.key === 'Enter') onEnter?.(); }} />
  );
}

/** Question that needs an answer. The harmless choice has the focus. */
export function Confirm({ title, text, yes, no, onYes, onNo, danger }: { title: string; text: string; yes: string; no?: string; onYes: () => void; onNo: () => void; danger?: boolean }) {
  return (
    <Layer class="confirm" label={title} onBack={onNo}>
      <div class="confirm-box frame">
        <h2>{title}</h2><p>{text}</p>
        <div class="row-end"><Button onClick={onNo} autofocus>{no ?? t(S.cancel)}</Button><Button kind={danger ? 'danger' : 'primary'} sound="confirm" onClick={onYes}>{yes}</Button></div>
      </div>
    </Layer>
  );
}

export function Meter({ value, max, class: cls, label }: { value: number; max: number; class?: string; label?: string }) {
  const f = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  return <div class={cx('meter', cls)} role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}><i class="meter-lag" style={{ transform: `scaleX(${f})` }} /><i class="meter-fill" style={{ transform: `scaleX(${f})` }} /></div>;
}
/** Strength out of five, as filled and empty drops. */
export const Notches = ({ n, of = 5, label }: { n: number; of?: number; label?: string }) => (
  <span class="notches" role="img" aria-label={label ?? `${n} / ${of}`}>{Array.from({ length: of }, (_, i) => <i key={i} class={i < n ? 'on' : ''} />)}</span>
);
export { Plus, Minus };
