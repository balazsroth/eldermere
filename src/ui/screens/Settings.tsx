import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { DEFAULT_KEYS, act, st } from '../store';
import { L, fmt, fmt1, fmtPercent, t } from '../../core/i18n';
import type { LText } from '../../core/contracts';
import type { UiSettings } from '../../core/ui-contracts';
import { S } from '../strings';
import { Button, Dropdown, KeyBind, Layer, Scroll, Slider, Tabs, Toggle } from '../components/controls';
import { Hints } from '../components/bits';

const Row = ({ label, help, children }: { label: LText; help?: LText; children: ComponentChildren }) => (
  <div class="set-row"><div class="set-label"><b>{t(label)}</b>{help && <small>{t(help)}</small>}</div><div class="set-ctl">{children}</div></div>
);
export const KEY_GROUPS: { title: LText; keys: [string, LText][] }[] = [
  { title: S.gMove, keys: [['forward', L('Előre', 'Forward')], ['back', L('Hátra', 'Back')], ['left', L('Balra', 'Left')], ['right', L('Jobbra', 'Right')], ['jump', L('Ugrás', 'Jump')], ['sprint', L('Futás', 'Sprint')], ['sprint2', L('Futás, második billentyű', 'Sprint, second key')], ['dodge', L('Kitérés', 'Dodge')], ['crouch', L('Guggolás', 'Crouch')]] },
  { title: S.gFight, keys: [['attack', L('Támadás', 'Attack')], ['aim', L('Célzás, védekezés', 'Aim, guard')], ['ability1', L('1. képesség', 'Ability 1')], ['ability2', L('2. képesség', 'Ability 2')], ['ability3', L('3. képesség', 'Ability 3')], ['ability4', L('4. képesség', 'Ability 4')], ['ability5', L('Végső képesség', 'Ultimate')], ['ability6', L('Faji képesség', 'Racial ability')], ['potion', L('Gyógyital', 'Healing potion')], ['lock', L('Célpont rögzítése', 'Lock target')]] },
  { title: S.gPanels, keys: [['interact', L('Használat, beszéd', 'Use, talk')], ['inventory', S.inventory], ['skills', S.talents], ['journal', S.journal], ['map', S.map], ['chat', L('Csevegés', 'Chat')]] },
];
type Tab = 'graphics' | 'sound' | 'controls' | 'game';

export function SettingsView({ onBack, overlay }: { onBack: () => void; overlay?: boolean }) {
  const [tab, setTab] = useState<Tab>('graphics'), s = st.settings, set = (p: Partial<UiSettings>) => act.setSettings(p);
  const vol = (label: LText, k: 'master' | 'music' | 'sfx' | 'ambience') => <Row label={label}><Slider label={t(label)} value={s[k].value} onChange={v => set({ [k]: v })} format={fmtPercent} /></Row>;
  const keys = s.keys.value, clash = (a: string) => !!keys[a] && Object.entries(keys).some(([b, c]) => b !== a && c === keys[a]);
  const extra = Object.keys(keys).filter(k => !KEY_GROUPS.some(g => g.keys.some(([id]) => id === k)));
  return (
    <Layer class={overlay ? 'settings is-overlay' : 'settings'} label={t(S.settings)} onBack={onBack}>
      {overlay ? <div class="veil" /> : <div class="mere is-dim" />}
      <div class="sheet">
        <h1 class="t-title">{t(S.settings)}</h1>
        <Tabs label={t(S.settings)} value={tab} onChange={setTab} tabs={[{ id: 'graphics', text: t(S.tabGraphics) }, { id: 'sound', text: t(S.tabSound) }, { id: 'controls', text: t(S.tabControls) }, { id: 'game', text: t(S.tabAccess) }]} />
        <Scroll class="set-body">
          <div key={tab} class="set-page">
            {tab === 'graphics' && <>
              <Row label={S.quality} help={S.qualityHelp}><Dropdown label={t(S.quality)} value={s.quality.value} onChange={quality => set({ quality })} options={[
                { value: 'auto', text: t(S.qAuto), hint: t(S.qAutoHint) }, { value: 'low', text: t(S.qLow), hint: t(S.qLowHint) }, { value: 'medium', text: t(S.qMedium), hint: t(S.qMediumHint) }, { value: 'high', text: t(S.qHigh), hint: t(S.qHighHint) }, { value: 'ultra', text: t(S.qUltra), hint: t(S.qUltraHint) }]} /></Row>
              <Row label={S.renderScale} help={S.renderScaleHelp}><Slider label={t(S.renderScale)} min={0.5} max={1.5} step={0.05} value={s.renderScale.value} onChange={renderScale => set({ renderScale })} format={fmtPercent} /></Row>
              <Row label={S.fov}><Slider label={t(S.fov)} min={45} max={95} step={1} value={s.fov.value} onChange={fov => set({ fov })} format={v => `${fmt(v)}°`} /></Row>
              <Row label={S.showFps}><Toggle label={t(S.showFps)} value={s.showFps.value} onChange={showFps => set({ showFps })} /></Row>
            </>}
            {tab === 'sound' && <>{vol(S.master, 'master')}{vol(S.music, 'music')}{vol(S.sfx, 'sfx')}{vol(S.ambience, 'ambience')}</>}
            {tab === 'controls' && <>
              <Row label={S.mouse}><Slider label={t(S.mouse)} min={0.2} max={3} step={0.1} value={s.mouse.value} onChange={mouse => set({ mouse })} format={fmt1} /></Row>
              <Row label={S.invertY}><Toggle label={t(S.invertY)} value={s.invertY.value} onChange={invertY => set({ invertY })} /></Row>
              <div class="key-cols">{KEY_GROUPS.map(g => (
                <section key={g.title.en}><h2 class="t-sub">{t(g.title)}</h2>{g.keys.filter(([k]) => k in keys || k in DEFAULT_KEYS).map(([k, n]) => (
                  <div class="key-row" key={k}><span>{t(n)}</span><KeyBind label={t(n)} code={keys[k] ?? ''} clash={clash(k)} onChange={c => set({ keys: { ...keys, [k]: c } })} /></div>
                ))}</section>
              ))}{extra.length > 0 && <section>{extra.map(k => <div class="key-row" key={k}><span>{k}</span><KeyBind label={k} code={keys[k]!} clash={clash(k)} onChange={c => set({ keys: { ...keys, [k]: c } })} /></div>)}</section>}</div>
              <Button size="s" onClick={() => set({ keys: { ...DEFAULT_KEYS } })}>{t(S.keysReset)}</Button>
            </>}
            {tab === 'game' && <>
              <Row label={S.language}><Dropdown label={t(S.language)} value={s.lang.value} onChange={lang => set({ lang })} options={[{ value: 'hu', text: 'Magyar' }, { value: 'en', text: 'English' }]} /></Row>
              <Row label={S.uiScale} help={S.uiScaleHelp}><Slider label={t(S.uiScale)} min={0.8} max={1.4} step={0.05} value={s.uiScale.value} onChange={uiScale => set({ uiScale })} format={fmtPercent} /></Row>
              <Row label={S.subtitles} help={S.subtitlesHelp}><Toggle label={t(S.subtitles)} value={s.subtitles.value} onChange={subtitles => set({ subtitles })} /></Row>
              <Row label={S.reducedMotion} help={S.reducedMotionHelp}><Toggle label={t(S.reducedMotion)} value={s.reducedMotion.value} onChange={reducedMotion => set({ reducedMotion })} /></Row>
              <Row label={S.cameraShake}><Slider label={t(S.cameraShake)} step={0.1} value={s.cameraShake.value} onChange={cameraShake => set({ cameraShake })} format={fmtPercent} /></Row>
            </>}
          </div>
        </Scroll>
        <footer class="sheet-foot"><Hints tabs /><Button onClick={onBack}>{t(S.back)}</Button></footer>
      </div>
    </Layer>
  );
}
