import { useState } from 'preact/hooks';
import { act, sound, st } from '../store';
import { fmt, t } from '../../core/i18n';
import { S } from '../strings';
import { Button, Layer, Scroll, Tabs, cx } from '../components/controls';
import { Gold, Hints, RarityTicks } from '../components/bits';
import { Icon } from '../icons/Icon';
import { ItemCard, SLOT_NAME, isGear, wearable } from './items';

export function Shop() {
  const shop = st.shop.value, [tab, setTab] = useState<'buy' | 'sell'>('buy'), [uid, setUid] = useState<string | null>(null), gold = st.hud.gold.value; if (!shop) return null;
  const mine = st.inventory.value.filter(i => !i.equipped && i.slot !== 'quest').map(i => ({ ...i, price: Math.max(1, Math.round(i.value)) }));
  const list = tab === 'buy' ? shop.items : mine, cur = list.find(i => i.uid === uid) ?? list[0], poor = !!cur && tab === 'buy' && cur.price > gold;
  const worn = cur && isGear(cur.slot) && wearable(cur) ? st.inventory.value.find(i => i.equipped && i.slot === cur.slot) ?? null : null;
  const deal = () => { if (!cur) return; if (poor) { sound('error'); return; } if (tab === 'buy') act.buy(cur.uid); else act.sell(cur.uid); };
  return (
    <Layer class="panel shop" label={t(shop.name)} onBack={() => act.openPanel('none')}>
      <div class="veil" />
      <header class="panel-head"><h1 class="t-title">{t(shop.name)}</h1><Gold n={fmt(gold)} /></header>
      <section class="shop-list">
        <Tabs label={t(shop.name)} value={tab} onChange={v => { setTab(v); setUid(null); }} tabs={[{ id: 'buy', text: t(S.stock) }, { id: 'sell', text: t(S.yours) }]} />
        <Scroll>{list.length ? <ul data-group>{list.map(i => (
          <li key={i.uid}><button type="button" class={cx('ware', i.uid === cur?.uid && 'is-on', tab === 'buy' && i.price > gold && 'is-poor')} data-r={i.rarity} aria-pressed={i.uid === cur?.uid} data-autofocus={i.uid === cur?.uid || undefined} onClick={() => setUid(i.uid)} onDblClick={() => { setUid(i.uid); deal(); }}>
            <span class="slot is-s"><Icon id={i.icon} size={1.9} tone="silver" /></span><span class="ware-name"><b>{t(i.name)}{i.count > 1 && <em class="num"> ×{i.count}</em>}</b><small><RarityTicks r={i.rarity} />{t(SLOT_NAME[i.slot])}</small></span><Gold n={fmt(i.price)} />
          </button></li>))}</ul> : <p class="empty">{t(tab === 'buy' ? S.soldOut : S.nothingToSell)}</p>}</Scroll>
      </section>
      <section class="shop-detail" aria-live="polite">{cur && <>
        <ItemCard key={cur.uid} item={cur} against={worn} />
        <div class="item-act"><Button kind="primary" sound="confirm" disabled={poor} onClick={deal}>{t(tab === 'buy' ? S.buy : S.sell)}</Button>{poor && <span class="notice is-bad">{t(S.missing, { n: fmt(cur.price - gold) })}</span>}</div>
        {worn && <div class="versus"><p class="t-label">{t(S.compare)}</p><ItemCard item={worn} small /></div>}
      </>}</section>
      <footer class="panel-foot"><Hints tabs /></footer>
    </Layer>
  );
}
