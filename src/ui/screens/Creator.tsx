import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Appearance, ClassId, LText, RaceId } from '../../core/contracts';
import { CLASSES, RACES } from '../../core/contracts';
import { act, sound, st } from '../store';
import { L, fmtSigned, t } from '../../core/i18n';
import { S } from '../strings';
import { Button, Confirm, Field, IconButton, Layer, Notches, Scroll, Stepper, Swatches, Tabs, cx } from '../components/controls';
import { Icon } from '../icons/Icon';
import { Dice, Turn, WaveRule } from '../icons/marks';
import { type LookList, CLASS_STYLE, RACE_EPITHET, classAbilities, classDef, className, raceDef, raceName, randomName } from '../content/identity';
import { fitLook, lookOptions, raceLook } from '../content/look';

type Step = 'race' | 'class' | 'look' | 'name';
const STEPS: Step[] = ['race', 'class', 'look', 'name'];
export let previewEl: HTMLElement | null = null;
const rnd = (n: number) => Math.floor(Math.random() * Math.max(1, n));

function randomLook(race: RaceId, body: 'm' | 'f'): Appearance {
  const o = raceLook(race, body);
  return { race, body, skin: rnd(o.skins.length), face: rnd(o.faces), hair: rnd(o.hairs), hairColor: rnd(o.hairColors.length), beard: body === 'm' || race === 'dwarf' ? rnd(o.beards) : 0, eyes: rnd(o.eyes.length), dye: rnd(o.dyes.length) };
}

const Trait = ({ icon, kind, name, text }: { icon: string; kind: string; name: string; text: string }) => (
  <div class="trait"><span class="seal"><Icon id={icon} size={2} tone="silver" /></span><div><h3 class="t-sub">{name}</h3><small>{kind}</small><p>{text}</p></div></div>
);
/** Difference from the average hero, as a number with a direction, never just a colour. */
const Diff = ({ label, v }: { label: string; v: number }) => <div class={cx('diff', v > 0 && 'is-up', v < 0 && 'is-down')}><dt>{label}</dt><dd class="num">{v === 0 ? '0' : fmtSigned(v)}{Math.abs(v) ? '%' : ''}</dd></div>;

function RaceInfo({ id }: { id: RaceId }) {
  const r = raceDef(id);
  return (
    <div class="info" key={id}>
      <h2 class="t-title">{t(r.name)}</h2><p class="t-lore">{t(r.desc)}</p>
      <WaveRule width={15} strands={4} amp={5} />
      <Trait icon={r.passive.icon} kind={t(S.passive)} name={t(r.passive.name)} text={t(r.passive.desc)} />
      <Trait icon={r.active.icon} kind={t(S.active)} name={t(r.active.name)} text={t(r.active.desc)} />
      <dl class="diffs"><Diff label={t(S.statLife)} v={Math.round((r.hpMul - 1) * 100)} /><Diff label={t(S.statStamina)} v={Math.round((r.staminaMul - 1) * 100)} /><Diff label={t(S.statSpeed)} v={Math.round((r.speedMul - 1) * 100)} /><Diff label={t(S.statNoise)} v={Math.round((r.noise - 1) * 100)} /></dl>
    </div>
  );
}
function ClassInfo({ id }: { id: ClassId }) {
  const c = classDef(id), s = CLASS_STYLE[id], list = classAbilities(id), [hot, setHot] = useState(0), a = list[Math.min(hot, list.length - 1)];
  return (
    <div class="info" key={id}>
      <h2 class="t-title">{t(c.name)}</h2><p class="t-lore">{t(c.desc)}</p>
      <WaveRule width={15} strands={4} amp={5} />
      <dl class="style"><div><dt>{t(S.role)}</dt><dd>{t(s.role)}</dd></div><div><dt>{t(S.range)}</dt><dd>{t(s.range)}</dd></div><div><dt>{t(S.resource)}</dt><dd><i class="res-dot" style={{ background: `var(--res-${c.resource.id})` }} />{t(c.resource.name)}</dd></div><div><dt>{t(S.difficulty)}</dt><dd><Notches n={s.difficulty} label={`${s.difficulty} / 5`} /></dd></div></dl>
      <h3 class="t-sub abil-title">{t(S.abilities)}</h3>
      <div class="abil-row" role="listbox" aria-label={t(S.abilities)} data-group>{list.map((x, i) => (
        <button key={i} type="button" role="option" aria-selected={i === hot} aria-label={t(x.name)} class={cx('slot', i === hot && 'is-on', x.kind === 'ultimate' && 'is-ult')} onPointerEnter={() => setHot(i)} onFocus={() => setHot(i)} onClick={() => setHot(i)}><Icon id={x.icon} size={2.2} tone="silver" /></button>
      ))}</div>
      {a && <div class="abil-info" key={a.icon + hot}><h4>{t(a.name)}<small>{a.kind === 'basic' ? t(S.basicAttack) : `${a.kind === 'ultimate' ? `${t(S.ultimate)}, ` : ''}${t(S.unlockAt, { n: Math.max(1, a.unlock) })}`}</small></h4><p>{t(a.desc)}</p></div>}
    </div>
  );
}

function Rows<T extends string>({ items, value, onPick, label }: { items: { id: T; name: string; sub: string; icon: string }[]; value: T; onPick: (id: T) => void; label: string }) {
  return (
    <div class="pick-list" role="radiogroup" aria-label={label} data-group>
      {items.map(x => (
        <button key={x.id} type="button" role="radio" aria-checked={x.id === value} data-autofocus={x.id === value || undefined} class={cx('pick', x.id === value && 'is-on')} onClick={() => onPick(x.id)}>
          <span class="pick-icon"><Icon id={x.icon} size={2.5} tone="silver" /></span><span class="pick-text"><b>{x.name}</b><small>{x.sub}</small></span>
        </button>
      ))}
    </div>
  );
}

export function Creator() {
  const [step, setStep] = useState<Step>('race'), [cls, setCls] = useState<ClassId>('wizard');
  const [look, setLook] = useState<Appearance>(() => randomLook('human', Math.random() < 0.5 ? 'm' : 'f')), [name, setName] = useState(''), [touched, setTouched] = useState(false), [ask, setAsk] = useState(false);
  const stage = useRef<HTMLDivElement>(null), i = STEPS.indexOf(step), o = raceLook(look.race, look.body, cls);
  const lists = lookOptions.value;
  useEffect(() => { setLook(l => fitLook(l, cls)); }, [lists]);
  const names = (k: LookList) => o.names[k]?.map(n => (n ? t(n) : undefined)), named = (k: 'faces' | 'hairs' | 'beards', none?: LText) => (v: number) => { const n = o.names[k]?.[v]; return n ? t(n) : v === 0 && none ? t(none) : `${v + 1} / ${o[k]}`; };
  useEffect(() => { act.previewCharacter(cls, look); }, [cls, look]);
  useEffect(() => { previewEl = stage.current; return () => { previewEl = null; }; }, []);
  useEffect(() => { if (!touched) setName(randomName(look.race, look.body, name)); }, [look.race, look.body]);
  const clean = name.trim().replace(/\s+/g, ' '), bad = [...clean].length < 2 ? S.nameShort : !/^[\p{L}][\p{L} '\u2019-]*$/u.test(clean) ? S.nameBad : null;
  const patch = (p: Partial<Appearance>) => setLook(l => fitLook({ ...l, ...p }, cls));
  const race = (id: RaceId) => patch({ race: id }), pickClass = (id: ClassId) => { setCls(id); setLook(l => fitLook(l, id)); };
  const leave = () => act.navigate(st.profiles.peek().length ? 'characters' : 'title');
  const go = (d: number) => { const n = i + d; if (n < 0) { if (touched) setAsk(true); else leave(); } else if (n < STEPS.length) setStep(STEPS[n]!); };
  const finish = () => { if (bad) { sound('error'); return; } act.createCharacter(clean, cls, look); };
  const drag = (e: PointerEvent) => {
    const el = e.currentTarget as HTMLElement; el.setPointerCapture(e.pointerId); el.classList.add('is-drag'); let x = e.clientX;
    const mv = (m: PointerEvent) => { act.rotatePreview(m.clientX - x); x = m.clientX; }, up = () => { el.removeEventListener('pointermove', mv); el.classList.remove('is-drag'); };
    el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up, { once: true }); el.addEventListener('pointercancel', up, { once: true });
  };
  const races = useMemo(() => RACES.map(id => ({ id, name: t(raceName(id)), sub: t(RACE_EPITHET[id]), icon: `race/${id}` })), [st.settings.lang.value]);
  const classes = useMemo(() => CLASSES.map(id => ({ id, name: t(className(id)), sub: t(CLASS_STYLE[id].epithet), icon: `class/${id}` })), [st.settings.lang.value]);
  return (
    <Layer class="creator" label={t(S.create)} onBack={() => go(-1)}>
      <div class="side-scrim" /><div class="side-scrim is-right" />
      <div ref={stage} class="creator-stage" onPointerDown={drag} onWheel={e => act.zoomPreview(Math.sign(e.deltaY))} aria-hidden="true" />
      <section class="creator-left">
        <h1 class="t-title">{t(S.create)}</h1>
        <Tabs label={t(S.create)} value={step} onChange={setStep} tabs={[{ id: 'race', text: t(S.stepRace) }, { id: 'class', text: t(S.stepClass) }, { id: 'look', text: t(S.stepLook) }, { id: 'name', text: t(S.stepName) }]} />
        <Scroll class="creator-body">
          <div key={step} class="creator-page">
            {step === 'race' && <>
              <Rows label={t(S.stepRace)} items={races} value={look.race} onPick={race} />
              <div class="body-pick" role="radiogroup" aria-label={t(S.body)}><span class="t-label">{t(S.body)}</span>{(['m', 'f'] as const).map(b => <Button key={b} size="s" pressed={look.body === b} onClick={() => patch({ body: b, beard: b === 'f' ? 0 : look.beard })}>{t(b === 'm' ? S.bodyM : S.bodyF)}</Button>)}</div>
            </>}
            {step === 'class' && <Rows label={t(S.stepClass)} items={classes} value={cls} onPick={pickClass} />}
            {step === 'look' && <div class="look">
              <label class="look-row"><span>{t(S.face)}</span><Stepper label={t(S.face)} value={look.face} format={named('faces')} count={o.faces} onChange={face => patch({ face })} /></label>
              <div class="look-row"><span>{t(S.skin)}</span><Swatches label={t(S.skin)} colors={o.skins} names={names('skins')} value={look.skin} onChange={skin => patch({ skin })} /></div>
              {o.hairs > 1 && <label class="look-row"><span>{t(S.hair)}</span><Stepper label={t(S.hair)} value={look.hair} format={named('hairs', S.hairNone)} count={o.hairs} onChange={hair => patch({ hair })} /></label>}
              <div class="look-row"><span>{t(S.hairColor)}</span><Swatches label={t(S.hairColor)} colors={o.hairColors} names={names('hairColors')} value={look.hairColor} onChange={hairColor => patch({ hairColor })} /></div>
              {o.beards > 1 && look.body === 'm' && <label class="look-row"><span>{t(S.beard)}</span><Stepper label={t(S.beard)} value={look.beard} count={o.beards} onChange={beard => patch({ beard })} format={named('beards', S.beardNone)} /></label>}
              <div class="look-row"><span>{t(S.eyes)}</span><Swatches label={t(S.eyes)} colors={o.eyes} names={names('eyes')} value={look.eyes} onChange={eyes => patch({ eyes })} /></div>
              {o.dyes.length > 1 && <div class="look-row"><span>{t(S.dye)}</span><Swatches label={t(S.dye)} colors={o.dyes} names={names('dyes')} value={look.dye} onChange={dye => patch({ dye })} /></div>}
              <Button size="s" icon={<Dice />} onClick={() => setLook({ ...randomLook(look.race, look.body), dye: rnd(o.dyes.length) })}>{t(S.randomLook)}</Button>
            </div>}
            {step === 'name' && <div class="naming">
              <p class="t-lore">{t(NAMING)}</p>
              <div class="naming-row"><Field class="naming-field" label={t(S.name)} value={name} placeholder={t(S.namePlaceholder)} autofocus onInput={v => { setTouched(true); setName(v); }} onEnter={finish} /><IconButton label={t(S.randomName)} class="boxed" onClick={() => { setTouched(false); setName(randomName(look.race, look.body, name)); }}><Dice s={1.4} /></IconButton></div>
              <p class={cx('naming-help', touched && bad && 'is-bad')} role={touched && bad ? 'alert' : undefined}>{t(touched && bad ? bad : S.nameHelp)}</p>
            </div>}
          </div>
        </Scroll>
        <footer class="creator-foot"><Button onClick={() => go(-1)}>{t(S.back)}</Button>{step === 'name' ? <Button kind="primary" sound="confirm" disabled={!!bad} onClick={finish}>{t(S.begin)}</Button> : <Button kind="primary" onClick={() => go(1)}>{t(S.nextStep)}</Button>}</footer>
      </section>
      <section class="creator-right" aria-live="polite">
        {step === 'race' && <Scroll><RaceInfo id={look.race} /></Scroll>}
        {step === 'class' && <Scroll><ClassInfo id={cls} /></Scroll>}
        {step === 'name' && <div class="info summary"><h2 class="t-title">{clean || t(S.namePlaceholder)}</h2><p class="summary-line">{t(raceName(look.race))} {t(className(cls)).toLowerCase()}</p><WaveRule width={15} strands={4} amp={5} mark="bell" /><p class="t-lore">{t(FAREWELL)}</p></div>}
      </section>
      <p class="creator-hint shaded"><Turn s={1.2} />{t(S.rotateHint)}</p>
      {ask && <Confirm title={t(LEAVE)} text={t(LEAVE_TEXT)} yes={t(S.quitYes)} onNo={() => setAsk(false)} onYes={leave} />}
    </Layer>
  );
}
const NAMING = L('Merefordban azt mondják, a tó csak azt tudja magához hívni, akinek ismeri a nevét. Válaszd meg jól.', 'In Mereford they say the lake can only call those whose name it knows. Choose yours well.');
const FAREWELL = L('Este érkezel, esőben, egy üres ladikon. Senki sem vár rád, és mégis minden ablakban ég a gyertya.', 'You arrive in the evening, in the rain, in an empty punt. Nobody is expecting you, and yet a candle burns in every window.');
const LEAVE = L('Itt hagyod?', 'Leave without saving?'), LEAVE_TEXT = L('A most készülő karakter elvész.', 'The character you are making will be lost.');
