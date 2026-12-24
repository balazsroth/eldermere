import { useMemo, useState } from 'preact/hooks';
import type { ItemSlot, UiItem } from '../../core/ui-contracts';
import { act, st } from '../store';
import { fmt, t } from '../../core/i18n';
import { S } from '../strings';
import { Button, Confirm, Layer, Scroll, Tabs, cx } from '../components/controls';
import { Gold, Hints, rarityRank } from '../components/bits';
import { Icon } from '../icons/Icon';
import { ItemCard, ItemCell, SLOT_NAME, isGear, wearable } from './items';

const DOLL: ItemSlot[][] = [['head', 'chest', 'hands', 'feet'], ['amulet', 'ring', 'weapon', 'offhand']];
const EMPTY_ICON: Partial<Record<ItemSlot, string>> = { head: 'item/helmet', chest: 'item/chest', hands: 'item/gloves', feet: 'item/boots', amulet: 'item/amulet', ring: 'item/ring', weapon: 'item/sword', offhand: 'item/shield' };
type Filter = 'all' | 'gear' | 'use' | 'misc';

export function Inventory() {
  const items = st.inventory.value, [f, setF] = useState<Filter>('all'), [uid, setUid] = useState<string | null>(null), [ask, setAsk] = useState<UiItem | null>(null), close = () => act.openPanel('none');
  const bag = useMemo(() => items.filter(i => !i.equipped && (f === 'all' || (f === 'gear') === isGear(i.slot) && (f === 'gear' || (f === 'use') === (i.slot === 'consumable')))).sort((a, b) => Number(isGear(b.slot)) - Number(isGear(a.slot)) || rarityRank(b.rarity) - rarityRank(a.rarity) || b.level - a.level), [items, f]);
  const worn = (s: ItemSlot) => items.find(i => i.equipped && i.slot === s), cur = items.find(i => i.uid === uid) ?? bag[0] ?? items.find(i => i.equipped) ?? null;
  const against = cur && !cur.equipped && isGear(cur.slot) ? worn(cur.slot) ?? null : null;
  const main = (i: UiItem) => { if (i.usable && !isGear(i.slot)) act.use(i.uid); else if (isGear(i.slot) && wearable(i)) act.equip(i.uid); };
  return (
    <Layer class="panel inv" label={t(S.inventory)} onBack={close}>
      <div class="veil" />
      <header class="panel-head"><h1 class="t-title">{t(S.inventory)}</h1><Gold n={fmt(st.hud.gold.value)} /></header>
      <section class="inv-doll" aria-label={t(S.worn)}>
        <i class="doll-art" />
        {DOLL.map((col, c) => <div key={c} class="doll-col" data-group>{col.map(s => { const i = worn(s); return (
          <button key={s} type="button" class={cx('cell is-worn', i && i.uid === cur?.uid && 'is-on', !i && 'is-empty')} data-r={i?.rarity} aria-label={`${t(SLOT_NAME[s])}: ${i ? t(i.name) : t(S.emptySlot)}`} onClick={() => i && setUid(i.uid)} onDblClick={() => i && act.equip(i.uid)}>
            <Icon id={i?.icon ?? EMPTY_ICON[s]!} size={2.6} tone={i ? 'silver' : 'ink'} /><small>{t(SLOT_NAME[s])}</small></button>); })}</div>)}
      </section>
      <section class="inv-stats"><h2 class="t-sub">{t(S.attributes)}</h2><dl>{st.stats.value.map((s, i) => <div key={i}><dt>{t(s.label)}</dt><dd class="num">{s.value}</dd></div>)}</dl></section>
      <section class="inv-bag">
        <Tabs label={t(S.bag)} value={f} onChange={setF} tabs={[{ id: 'all', text: t(S.fAll) }, { id: 'gear', text: t(S.fGear) }, { id: 'use', text: t(S.fUse) }, { id: 'misc', text: t(S.fMisc) }]} />
        <Scroll class="inv-scroll">{bag.length ? <div class="grid" data-group>{bag.map(i => <ItemCell key={i.uid} item={i} on={i.uid === cur?.uid} dim={isGear(i.slot) && !wearable(i)} onPick={() => setUid(i.uid)} onMain={() => main(i)} />)}</div> : <p class="empty">{t(S.emptyBag)}</p>}</Scroll>
      </section>
      <section class="inv-detail" aria-live="polite">{cur ? <>
        <ItemCard key={cur.uid} item={cur} against={against} />
        <div class="item-act">
          {isGear(cur.slot) && <Button kind="primary" sound="equip" disabled={!cur.equipped && (!wearable(cur) || cur.level > st.hud.level.value)} onClick={() => act.equip(cur.uid)}>{t(cur.equipped ? S.unequip : S.equip)}</Button>}
          {cur.usable && !isGear(cur.slot) && <Button kind="primary" onClick={() => act.use(cur.uid)}>{t(S.use)}</Button>}
          {!cur.equipped && cur.slot !== 'quest' && <Button kind="quiet" onClick={() => setAsk(cur)}>{t(S.drop)}</Button>}
        </div>
        {against && <div class="versus"><p class="t-label">{t(S.compare)}</p><ItemCard item={against} small /></div>}
      </> : <p class="empty">{t(S.pickItem)}</p>}</section>
      <footer class="panel-foot"><Hints tabs /></footer>
      {ask && <Confirm danger title={t(S.dropAsk)} text={t(S.dropText, { name: t(ask.name) })} yes={t(S.drop)} onNo={() => setAsk(null)} onYes={() => { act.drop(ask.uid); setAsk(null); }} />}
    </Layer>
  );
}
