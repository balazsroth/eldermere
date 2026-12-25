import type { ItemSlot, UiItem } from '../../core/ui-contracts';
import type { ClassId, LText } from '../../core/contracts';
import { fmt, t } from '../../core/i18n';
import { S } from '../strings';
import { Icon } from '../icons/Icon';
import { cx } from '../components/controls';
import { Gold, RarityName, RarityTicks } from '../components/bits';
import { className } from '../content/identity';
import { inputKind } from '../focus';
import { st } from '../store';

export const SLOT_NAME: Record<ItemSlot, LText> = { weapon: S.slotWeapon, offhand: S.slotOffhand, head: S.slotHead, chest: S.slotChest, hands: S.slotHands, feet: S.slotFeet, ring: S.slotRing, amulet: S.slotAmulet, consumable: S.slotConsumable, quest: S.slotQuest, material: S.slotMaterial };
export const isGear = (s: ItemSlot): boolean => s !== 'consumable' && s !== 'quest' && s !== 'material';
export const myClass = (): ClassId | undefined => st.party.value.find(p => p.self)?.classId;
export const wearable = (i: UiItem): boolean => { const c = myClass(); return !i.classes?.length || !c || i.classes.includes(c); };

export function ItemCell({ item, on, onPick, onMain, price, dim }: { item: UiItem; on: boolean; onPick: () => void; onMain?: () => void; price?: number; dim?: boolean }) {
  return (
    <button type="button" class={cx('cell', on && 'is-on', dim && 'is-dim')} data-r={item.rarity} aria-pressed={on} aria-label={`${t(item.name)}${item.count > 1 ? `, ${t(S.pieces, { n: item.count })}` : ''}`} data-autofocus={on || undefined}
      onClick={() => (on && inputKind.peek() !== 'mouse' ? onMain?.() : onPick())} onDblClick={() => onMain?.()}>
      <Icon id={item.icon} size={2.5} tone="silver" /><RarityTicks r={item.rarity} />{item.count > 1 && <b class="cell-count num">{item.count}</b>}{price != null && <span class="cell-price num">{fmt(price)}</span>}
    </button>
  );
}
const num = (s: string): number | null => { const m = /[-+\u2212]?\d[\d\s\u00a0.,]*/.exec(s); if (!m) return null; const v = parseFloat(m[0].replace(/[\s\u00a0]/g, '').replace('\u2212', '-').replace(',', '.')); return Number.isFinite(v) ? v : null; };

/** Item description. With `against` every line shows the difference from what is worn now. */
export function ItemCard({ item, against, small }: { item: UiItem; against?: UiItem | null; small?: boolean }) {
  const lines = item.stats.map(s => { const o = against?.stats.find(x => x.label.en === s.label.en), a = num(s.value), b = o ? num(o.value) : 0; return { ...s, d: against && a != null && b != null ? +(a - b).toFixed(1) : null }; });
  const lost = against ? against.stats.filter(o => !item.stats.some(s => s.label.en === o.label.en)) : [];
  const bad = !wearable(item), lvl = st.hud.level.value;
  return (
    <article class={cx('item-card', small && 'is-small')} data-r={item.rarity}>
      <header><span class="slot is-l"><Icon id={item.icon} size={small ? 2.2 : 3.2} tone="silver" /></span><div><h3 class="t-head">{t(item.name)}</h3><p><RarityName r={item.rarity} /><span>{t(SLOT_NAME[item.slot])}</span></p></div></header>
      {lines.length > 0 && <dl class="item-stats">{lines.map((s, i) => <div key={i}><dt>{t(s.label)}</dt><dd class="num">{s.value}</dd>{s.d != null && <dd class={cx('delta num', s.d > 0 && 'is-up', s.d < 0 && 'is-down')}>{s.d === 0 ? '=' : `${s.d > 0 ? '▲' : '▼'} ${fmt1or(Math.abs(s.d))}`}</dd>}</div>)}
        {lost.map((s, i) => <div key={`l${i}`} class="is-lost"><dt>{t(s.label)}</dt><dd class="num">0</dd><dd class="delta is-down num">▼ {s.value.replace('+', '')}</dd></div>)}</dl>}
      {!small && <p class="item-desc">{t(item.desc)}</p>}
      {(bad || item.level > lvl) && <p class="notice is-bad">{bad ? t(S.only, { list: item.classes!.map(c => t(className(c)).toLowerCase()).join(', ') }) : t(S.needLevel, { n: item.level })}</p>}
      {!small && <footer class="item-foot"><span>{item.level > 0 && t(S.levelShort, { n: item.level })}</span><span>{t(S.value)} <Gold n={fmt(item.value)} /></span></footer>}
    </article>
  );
}
const fmt1or = (v: number) => (Number.isInteger(v) ? fmt(v) : v.toLocaleString(st.settings.lang.value === 'hu' ? 'hu-HU' : 'en-GB', { maximumFractionDigits: 1 }));
