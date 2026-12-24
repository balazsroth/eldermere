/** Rolling items and shop shelves. Pure functions of a random source, usable by host and client. */
import type { ClassId, LText } from '../../core/contracts';
import type { ItemSlot, Rarity, UiItem } from '../../core/ui-contracts';
import type { ItemInstance } from '../../data/defs';
import { AFFIX, AFFIXES, armorValue, CLASS_ELEMENTS, CLASS_LEGENDARY, itemDef, ITEMS, itemValue, MAX_UPGRADE, RARITIES, RARITY_AFFIXES, RARITY_MUL, STAT_NAME, upgradeCost, upgradeMul, weaponPower } from '../../data/items';
import { SHOPS } from '../../data/realm';
import { T } from '../../data/defs';
import { MAX_LEVEL } from '../../data/balance';
import { Rng } from './math';
import type { PlayerState } from './types';

export const hash = (s: string): number => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h | 0; };
const GEAR_SLOTS: [ItemSlot, number][] = [['weapon', 1.5], ['offhand', 0.9], ['head', 1], ['chest', 1], ['hands', 1], ['feet', 1], ['ring', 0.8], ['amulet', 0.6]];

/** Chance table; `luck` moves weight toward the rare end. */
export function rollRarity(r: Rng, luck: number): Rarity {
  const w = [Math.max(0, 0.58 - luck * 0.6), 0.29, 0.1 + luck * 0.35, 0.028 + luck * 0.2, 0.002 + luck * 0.035];
  let x = r.next() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < 5; i++) { x -= w[i]!; if (x <= 0) return RARITIES[i]!; }
  return 'common';
}
export function rollGear(r: Rng, uid: string, classId: ClassId, level: number, luck: number, want: { slot?: ItemSlot; rarity?: Rarity } = {}): ItemInstance {
  level = Math.max(1, Math.min(MAX_LEVEL, Math.round(level)));
  let rarity = want.rarity ?? rollRarity(r, luck);
  const slot = want.slot ?? r.weighted(GEAR_SLOTS, (s) => s[1])![0];
  if (rarity === 'legendary') {
    if (slot === 'weapon' || !want.slot) return { uid, def: CLASS_LEGENDARY[classId], level, rarity, affixes: [], up: 0, count: 1 };
    rarity = 'epic';
  }
  const pool = [...ITEMS.values()].filter((d) => d.slot === slot && !d.unique && (!d.classes || d.classes.includes(classId)) && (d.minLevel ?? 0) <= level);
  // The more demanding pieces of a class appear once the level allows them.
  const def = r.weighted(pool, (d) => 1 + (d.minLevel ?? 0) * 0.35)!;
  const own = CLASS_ELEMENTS[classId], options = AFFIXES.filter((a) => a.slots.includes(slot) && (!['fire', 'frost', 'storm', 'holy', 'shadow'].includes(a.id) || own.includes(a.id)));
  const affixes: [string, number][] = [];
  for (let i = 0; i < RARITY_AFFIXES[rarity] && options.length; i++) {
    const a = r.weighted(options, (o) => o.weight)!; options.splice(options.indexOf(a), 1);
    const v = r.range(a.min, a.max) * (a.pct ? RARITY_MUL[rarity] : 1) + (a.perLevel ?? 0) * level;
    affixes.push([a.id, a.pct ? Math.round(v * 1000) / 1000 : Math.round(v)]);
  }
  return { uid, def: def.id, level, rarity, affixes, up: 0, count: 1 };
}

const pctText = (v: number): string => `+${Math.round(v * 100)}%`;
/** Everything the interface shows about an item. */
export function describe(it: ItemInstance, equipped: boolean): UiItem {
  const d = itemDef(it.def), q = RARITY_MUL[it.rarity] * upgradeMul(it.up), stats: UiItem['stats'] = [];
  const add = (label: LText, value: string) => stats.push({ label, value });
  if (d.slot === 'weapon') add(T('Fegyver ereje', 'Weapon power'), String(Math.round(weaponPower(it.level) * (d.base ?? 1) * q)));
  else if (d.base) add(T('Páncél', 'Armour'), String(Math.round(armorValue(it.level) * d.base * q)));
  for (const [id, v] of [...it.affixes, ...(d.unique?.affixes ?? [])]) { const a = AFFIX.get(id); add(a?.name ?? STAT_NAME[id as keyof typeof STAT_NAME] ?? T(id, id), (a?.pct ?? v < 1) ? pctText(v) : `+${Math.round(v)}`); }
  if (d.use?.heal) add(T('Gyógyít', 'Heals'), `${Math.round(d.use.heal * 100)}%`);
  if (d.unique) add(d.unique.text, '');
  const plus = it.up ? ` +${it.up}` : '';
  return { uid: it.uid, defId: d.id, name: { hu: d.name.hu + plus, en: d.name.en + plus }, desc: d.desc, slot: d.slot, rarity: it.rarity, icon: d.icon, level: d.slot === 'quest' || d.slot === 'material' || d.slot === 'consumable' ? 0 : it.level, count: it.count, value: sellPrice(it), classes: d.classes, stats, equipped, usable: !!d.use };
}
export const sellPrice = (it: ItemInstance): number => { const d = itemDef(it.def); return d.slot === 'quest' ? 0 : Math.max(1, Math.round((d.stack ? d.value : itemValue(d.value, it.level, it.rarity)) * 0.3)); };

export interface ShelfItem { item: ItemInstance; price: number; upgrade?: { uid: string; gold: number; scrap: number; silver: number } }
/** What a shop offers this character today. The same for host and client because it only depends on its arguments. */
export function shelf(shopId: string, p: Pick<PlayerState, 'prog' | 'classId' | 'appearance' | 'id'>, day: number): ShelfItem[] {
  const shop = SHOPS[shopId];
  if (!shop) return [];
  const out: ShelfItem[] = [];
  if (shop.upgrades) for (const uid of new Set(Object.values(p.prog.equipped))) {
    const it = p.prog.items.find((i) => i.uid === uid);
    if (!it || it.up >= MAX_UPGRADE || !itemDef(it.def).base) continue;
    const c = upgradeCost(it.level, it.up), gold = Math.round(c.gold * (p.appearance.race === 'dwarf' ? 0.75 : 1));
    out.push({ item: { ...it, uid: `up:${it.uid}`, up: it.up + 1 }, price: gold, upgrade: { uid: it.uid, gold, scrap: c.scrap, silver: c.silver } });
  }
  shop.stock.forEach((s, i) => {
    const uid = `s:${shopId}:${i}`;
    if (s.item) { const d = itemDef(s.item); out.push({ item: { uid, def: d.id, level: 1, rarity: d.rarity ?? 'common', affixes: [], up: 0, count: 1 }, price: Math.round(d.value * (s.markup ?? 1)) }); return; }
    const r = new Rng(hash(`${shopId}|${i}|${p.classId}|${p.prog.level}|${day}`)), it = rollGear(r, uid, p.classId, p.prog.level, 0, { slot: s.gen, rarity: s.rarity });
    out.push({ item: it, price: Math.round(itemValue(itemDef(it.def).value, it.level, it.rarity) * (s.markup ?? 1)) });
  });
  return out;
}

export function starterItems(classId: ClassId): ItemInstance[] {
  const pick = (slot: ItemSlot) => [...ITEMS.values()].find((d) => d.slot === slot && !d.unique && d.classes?.includes(classId))!;
  const mk = (def: string, i: number, count = 1): ItemInstance => ({ uid: `i${i}`, def, level: 1, rarity: 'common', affixes: [], up: 0, count });

  return [mk(pick('weapon').id, 1), mk(pick('offhand').id, 2), mk(pick('chest').id, 3), mk(pick('feet').id, 4), mk('potion_health', 5, 3)];
}
