import type { ComponentChildren } from 'preact';
import type { Rarity } from '../../core/ui-contracts';
import { t } from '../../core/i18n';
import { S } from '../strings';
import { inputKind } from '../focus';
import { cx, KeyCap } from './controls';

const RARITY: Record<Rarity, { name: typeof S.rCommon; n: number }> = { common: { name: S.rCommon, n: 1 }, fine: { name: S.rFine, n: 2 }, rare: { name: S.rRare, n: 3 }, epic: { name: S.rEpic, n: 4 }, legendary: { name: S.rLegendary, n: 5 } };
export const rarityRank = (r: Rarity): number => RARITY[r].n;
export const RarityTicks = ({ r }: { r: Rarity }) => <span class="rarity-ticks" aria-hidden="true">{Array.from({ length: RARITY[r].n }, (_, i) => <i key={i} />)}</span>;
export const RarityName = ({ r }: { r: Rarity }) => <span class="rarity" data-r={r}><RarityTicks r={r} />{t(RARITY[r].name)}</span>;

/** Controls that work right now, along the bottom edge. Shown to keyboard and pad players. */
export function Hints({ back = true, tabs = false, extra }: { back?: boolean; tabs?: boolean; extra?: ComponentChildren }) {
  const pad = inputKind.value === 'pad';
  return (
    <div class="hints">
      <span class="only-keys">{pad ? <KeyCap code="A" /> : <KeyCap code="Enter" />}{t(S.navSelect)}</span>
      {tabs && <span class="only-keys">{pad ? <><KeyCap code="LB" /><KeyCap code="RB" /></> : <><KeyCap code="KeyQ" /><KeyCap code="KeyE" /></>}{t(S.navTabs)}</span>}
      {back && <span>{pad ? <KeyCap code="B" /> : <KeyCap code="Escape" />}{t(S.navBack)}</span>}
      {extra}
    </div>
  );
}
export const Gold = ({ n, short }: { n: string; short?: boolean }) => <span class={cx('gold num', short && 'is-short')}><i class="coin" aria-hidden="true" />{n}<span class="sr"> {t(S.gold)}</span></span>;
