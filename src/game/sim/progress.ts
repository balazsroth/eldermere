/** Experience, loot, items, shops, talents. Everything that ends up in a saved game. */
import type { ClassId } from '../../core/contracts';
import type { Rarity, ItemSlot } from '../../core/ui-contracts';
import type { ItemInstance, StaffId } from '../../data/defs';
import { T } from '../../data/defs';
import { CLASS_DEFS, TALENTS } from '../../data/classes';
import { killXp, MAX_LEVEL, RESPEC_COST, xpToNext } from '../../data/balance';
import { itemDef, LOOT } from '../../data/items';
import { GROUP_LOOT, SHOPS } from '../../data/realm';
import { monsterDef } from '../../data/monsters';
import { alive, enemiesNear, pvpOn, strikeUnit } from './combat';
import { rollGear, sellPrice, shelf, starterItems } from './gear';
import { itemScore, slotKey, staffUnlocked, statsOf } from './loadout';
import { clamp } from './math';
import { refreshStats } from './players';
import { hurtPlayer } from './combat';
import type { Sim } from './sim';
import { addStatus } from './status';
import { creditKill as storyKill, refreshQuests } from './story';
import type { MonsterState, PlayerState, Progress } from './types';

export function newProgress(classId: ClassId): Progress {
  const items = starterItems(classId), equipped: Record<string, string> = {};
  for (const it of items) if (itemDef(it.def).slot !== 'consumable') equipped[slotKey(classId, it)] = it.uid;
  return { level: 1, xp: 0, gold: 15, points: 0, items, equipped, talents: {}, quests: {}, tracked: null, flags: {}, places: [], staff: 'ember', uid: 100, kills: 0, deaths: 0 };
}
/** The only way to change saved progress: works on a copy, so everything derived from the old one is recomputed. */
export function change(p: PlayerState, f: (g: Progress) => void): void { const g = structuredClone(p.prog); f(g); p.prog = g; p.rev++; }

export const creditKill = (S: Sim, m: MonsterState): void => {
  for (const p of S.players) if (p.life !== 'dead' && p.inside === m.inside && Math.hypot(p.x - m.x, p.z - m.z) < 110) change(p, (g) => { g.kills++; });
  storyKill(S, m);
};
export function gainXp(S: Sim, m: MonsterState): void {
  const base = killXp(m.level) * monsterDef(m.def).xp;
  for (const p of S.players) if (p.life !== 'dead' && p.inside === m.inside && Math.hypot(p.x - m.x, p.z - m.z) < 90) {
    // Enemies far below one's level teach little.
    grantXp(S, p, base * clamp(1 - 0.18 * Math.max(0, p.level - m.level - 2), 0.1, 1));
  }
}
export function grantXp(S: Sim, p: PlayerState, n: number): void {
  if (p.prog.level >= MAX_LEVEL || S.s.arena.active) return;
  n = Math.max(1, Math.round(n * (1 + statsOf(p).xp)));
  S.emit({ t: 'xp', to: p.id, n });
  let ups = 0;
  change(p, (g) => { g.xp += n; while (g.level < MAX_LEVEL && g.xp >= xpToNext(g.level)) { g.xp -= xpToNext(g.level); g.level++; g.points++; ups++; } if (g.level >= MAX_LEVEL) g.xp = 0; });
  if (ups) levelled(S, p);
}
export function levelled(S: Sim, p: PlayerState): void {
  if (p.classId === 'wizard') for (const [id, st] of Object.entries(CLASS_DEFS.wizard.staffs!) as [StaffId, { level: number }][]) if (p.prog.level >= st.level && !p.prog.equipped[`weapon:${id}`]) giveItem(S, p, `staff_${id}`, 1, { level: p.prog.level, rarity: 'fine' }, true);
  refreshStats(S, p);
  p.hp = p.appearance.race === 'human' ? p.hpMax : Math.min(p.hpMax, p.hp + p.hpMax * 0.4);
  S.emit({ t: 'level', id: p.id, level: p.prog.level });
  refreshQuests(S, p);
}

// ------------------------------------------------------------------ items
export const itemCount = (p: PlayerState, def: string): number => p.prog.items.reduce((n, i) => n + (i.def === def ? i.count : 0), 0);
/** Adds an item. `*weapon` and the like roll a piece for the class. Better finds in empty slots are put on at once. */
export function giveItem(S: Sim, p: PlayerState, id: string, n = 1, o: { level?: number; rarity?: Rarity } = {}, quiet = false): void {
  let it: ItemInstance;
  if (id[0] === '*') it = rollGear(S.rng, '', p.classId, o.level ?? p.prog.level, 0, { slot: id.slice(1) as ItemSlot, rarity: o.rarity });
  else { const d = itemDef(id); it = { uid: '', def: id, level: d.stack || d.slot === 'quest' ? 1 : o.level ?? p.prog.level, rarity: o.rarity ?? d.rarity ?? 'common', affixes: [], up: 0, count: n }; }
  takeItem(S, p, it);
  void quiet;
}
export function takeItem(S: Sim, p: PlayerState, it: ItemInstance): void {
  const d = itemDef(it.def);
  let shown = it;
  change(p, (g) => {
    const same = d.stack ? g.items.find((i) => i.def === it.def) : undefined;
    if (same) { same.count = Math.min(d.stack!, same.count + it.count); shown = { ...it }; return; }
    const own = { ...it, uid: `i${g.uid++}` }; g.items.push(own); shown = own;
    const slot = slotKey(p.classId, own), worn = ['weapon', 'offhand', 'head', 'chest', 'hands', 'feet', 'ring', 'amulet'].includes(d.slot);
    if (worn && (!d.classes || d.classes.includes(p.classId)) && !g.equipped[slot]) g.equipped[slot] = own.uid;
  });
  refreshStats(S, p);
  S.emit({ t: 'loot', to: p.id, item: shown, count: it.count });
}
export function removeItem(p: PlayerState, def: string, n = 1): boolean {
  if (itemCount(p, def) < n) return false;
  change(p, (g) => { let left = n; for (const i of [...g.items]) if (i.def === def && left > 0) { const k = Math.min(left, i.count); i.count -= k; left -= k; if (i.count <= 0) dropFrom(g, i.uid); } });
  return true;
}
function dropFrom(g: Progress, uid: string): void { g.items = g.items.filter((i) => i.uid !== uid); for (const [s, u] of Object.entries(g.equipped)) if (u === uid) delete g.equipped[s]; }

export function rollLoot(S: Sim, m: MonsterState): void {
  const def = monsterDef(m.def), table = LOOT[def.loot]!;
  const last = !S.monsters.some((q) => q !== m && q.group === m.group && q.mood !== 'dead');
  for (const p of S.players) {
    if (p.life === 'dead' || p.inside !== m.inside || Math.hypot(p.x - m.x, p.z - m.z) > 90) continue;
    const drop = (item: ItemInstance | null, gold: number) => {
      const w = S.rng.range(0, Math.PI * 2), r = S.rng.range(0.4, 1.1), x = m.x + Math.cos(w) * r, z = m.z + Math.sin(w) * r, id = S.id('d');
      S.s.drops[id] = { id, owner: p.id, x, y: S.env.floor(x, z, m.y + 0.8) ?? m.y, z, until: S.now + 180, gold, item };
    };
    const gold = Math.round(S.rng.range(def.gold[0], def.gold[1]) * (1 + m.level * 0.18) * (1 + statsOf(p).gold));
    if (gold > 0) drop(null, gold);
    for (const e of table.rolls) {
      if (!S.rng.chance(e.chance)) continue;
      if (e.gear) drop(rollGear(S.rng, '', p.classId, S.rng.int(Math.max(1, m.level - 1), m.level + (def.elite ? 1 : 0)), table.luck, { rarity: e.rarity, slot: e.rarity === 'legendary' ? 'weapon' : undefined }), 0);
      else if (e.item) drop({ uid: '', def: e.item, level: 1, rarity: itemDef(e.item).rarity ?? 'common', affixes: [], up: 0, count: e.n ? S.rng.int(e.n[0], e.n[1]) : 1 }, 0);
    }
    const q = GROUP_LOOT[m.group];
    if (q && last && !itemCount(p, q)) giveItem(S, p, q);
  }
}
/** Drops jump into the owner's bag when walked over. */
export function stepDrops(S: Sim): void {
  for (const d of Object.values(S.s.drops)) {
    const p = S.s.players[d.owner];
    if (!p || d.until < S.now) { delete S.s.drops[d.id]; continue; }
    if (!alive(p) || Math.hypot(p.x - d.x, p.z - d.z) > 2.1 || Math.abs(p.y - d.y) > 2.5) continue;
    delete S.s.drops[d.id];
    if (d.gold) { change(p, (g) => { g.gold += d.gold; }); S.emit({ t: 'gold', to: p.id, n: d.gold }); }
    if (d.item) takeItem(S, p, d.item);
  }
}
export function openChest(S: Sim, p: PlayerState, tier: number): void {
  const table = LOOT[`chest${tier}`]!, level = clamp(p.prog.level, 1, MAX_LEVEL);
  const gold = Math.round(S.rng.range(14, 24) * tier * (1 + level * 0.15)); change(p, (g) => { g.gold += gold; }); S.emit({ t: 'gold', to: p.id, n: gold });
  for (const e of table.rolls) if (S.rng.chance(e.chance)) { if (e.gear) takeItem(S, p, rollGear(S.rng, '', p.classId, level, table.luck)); else if (e.item) giveItem(S, p, e.item, e.n ? S.rng.int(e.n[0], e.n[1]) : 1); }
}

const info = (S: Sim, p: PlayerState, hu: string, en: string, warn = false) => S.emit({ t: 'info', to: p.id, text: T(hu, en), warn });
export function equip(S: Sim, p: PlayerState, uid: string): void {
  const it = p.prog.items.find((i) => i.uid === uid);
  if (!it) return;
  const d = itemDef(it.def);
  if (d.classes && !d.classes.includes(p.classId)) { info(S, p, 'Ezt a te kezed nem tanulta.', 'Your hands never learned this one.', true); return; }
  if (d.slot === 'consumable' || d.slot === 'quest' || d.slot === 'material') return;
  if (it.level > p.prog.level + 1) { info(S, p, `Ehhez ${it.level - 1}. szint kell.`, `This needs level ${it.level - 1}.`, true); return; }
  const slot = slotKey(p.classId, it);
  change(p, (g) => { if (g.equipped[slot] === uid && !slot.startsWith('weapon')) delete g.equipped[slot]; else g.equipped[slot] = uid; });
  refreshStats(S, p);
}
export function useItem(S: Sim, p: PlayerState, uid: string): void {
  const it = p.prog.items.find((i) => i.uid === uid), u = it && itemDef(it.def).use;
  if (!it || !alive(p)) return;
  if (!u) { equip(S, p, uid); return; }
  if ((p.cds.potion ?? 0) > S.now || S.s.arena.active) return;
  p.cds.potion = S.now + u.cooldown;
  removeItem(p, it.def);
  if (u.heal) addStatus(S, p, { id: 'regen', dur: 2.05 }, p.id, u.heal / 2);
  if (u.res) p.res = Math.min(p.resMax, p.res + p.resMax * u.res);
  for (const s of u.status ?? []) addStatus(S, p, s, p.id, s.power ?? 0);
  S.emit({ t: 'potion', id: p.id });
}
export function quickUse(S: Sim, p: PlayerState, def: string): void { const it = p.prog.items.find((i) => i.def === def); if (it) useItem(S, p, it.uid); else info(S, p, 'Elfogyott a gyógyital.', 'You are out of healing potions.', true); }
export function dropItem(S: Sim, p: PlayerState, uid: string): void {
  const it = p.prog.items.find((i) => i.uid === uid);
  if (!it || itemDef(it.def).slot === 'quest') return;
  change(p, (g) => dropFrom(g, uid)); refreshStats(S, p);
}
export const shopDay = (S: { s: { time: number } }): number => Math.floor(S.s.time / 1200);
export function buy(S: Sim, p: PlayerState, uid: string): void {
  if (!p.shop) return;
  const e = shelf(p.shop, p, shopDay(S)).find((x) => x.item.uid === uid);
  if (!e) return;
  if (p.prog.gold < e.price) { info(S, p, 'Nincs elég aranyad.', 'You do not have enough gold.', true); return; }
  if (e.upgrade) {
    const { uid: own, scrap, silver } = e.upgrade;
    if (itemCount(p, 'iron_scrap') < scrap || itemCount(p, 'moonsilver') < silver) { info(S, p, `Kell hozzá ${scrap} vasdarab${silver ? ` és ${silver} holdezüst` : ''}.`, `It takes ${scrap} iron scrap${silver ? ` and ${silver} moonsilver` : ''}.`, true); return; }
    removeItem(p, 'iron_scrap', scrap); if (silver) removeItem(p, 'moonsilver', silver);
    change(p, (g) => { g.gold -= e.price; const it = g.items.find((i) => i.uid === own); if (it) it.up++; });
    refreshStats(S, p); S.emit({ t: 'sfx', to: p.id, id: 'hit_armor' }); return;
  }
  change(p, (g) => { g.gold -= e.price; });
  takeItem(S, p, { ...e.item, uid: '' });
}
export function sell(S: Sim, p: PlayerState, uid: string): void {
  const it = p.prog.items.find((i) => i.uid === uid);
  if (!p.shop || !SHOPS[p.shop]?.buys || !it || itemDef(it.def).slot === 'quest') return;
  const price = sellPrice(it);
  change(p, (g) => { g.gold += price; const i = g.items.find((x) => x.uid === uid)!; if (--i.count <= 0) dropFrom(g, uid); });
  refreshStats(S, p); S.emit({ t: 'gold', to: p.id, n: price });
}

// ------------------------------------------------------------------ talents
export function canLearn(p: Pick<PlayerState, 'prog' | 'classId'>, id: string): boolean {
  const t = TALENTS.get(id);
  return !!t && CLASS_DEFS[p.classId].talents.includes(t) && p.prog.points > 0 && (p.prog.talents[id] ?? 0) < t.maxRank && t.requires.every((r) => (p.prog.talents[r] ?? 0) > 0);
}
export function learn(S: Sim, p: PlayerState, id: string): void {
  if (id === 'respec') { respec(S, p); return; }
  if (!canLearn(p, id)) return;
  change(p, (g) => { g.points--; g.talents[id] = (g.talents[id] ?? 0) + 1; });
  refreshStats(S, p);
}
export function respec(S: Sim, p: PlayerState): void {
  const spent = Object.values(p.prog.talents).reduce((a, b) => a + b, 0), cost = RESPEC_COST;
  if (!spent) return;
  if (p.prog.gold < cost) { info(S, p, `Az újrakezdés ${cost} arany.`, `Starting over costs ${cost} gold.`, true); return; }
  change(p, (g) => { g.gold -= cost; g.points += spent; g.talents = {}; });
  refreshStats(S, p);
}

export function swapStaff(S: Sim, p: PlayerState, staff: StaffId): void {
  if (p.classId !== 'wizard' || p.staff === staff || !alive(p) || !staffUnlocked(pvpOn(S) ? 10 : p.level, staff)) return;
  p.staff = staff; change(p, (g) => { g.staff = staff; }); refreshStats(S, p);
  if (p.prog.talents.w_tempo && (p.mem.tempoAt ?? -9) < S.now - 4) { p.mem.tempoAt = S.now; addStatus(S, p, { id: 'staffRhythm', dur: 4 }, p.id); }
  S.emit({ t: 'swap', id: p.id, staff });
}
/** Letting go of a ward: a warlock with the right talent throws half of what it swallowed at everyone near. */
export function releaseGuard(S: Sim, p: PlayerState): void {
  const n = p.mem.absorbed ?? 0; p.mem.absorbed = 0;
  if (n < 1 || !p.prog.talents.o_burst || !alive(p)) return;
  S.emit({ t: 'effect', id: p.id, effect: 'wardBurst', target: null, x: p.x, y: p.y, z: p.z });
  const pow = statsOf(p, pvpOn(S)).power;
  for (const u of enemiesNear(S, p, p.x, p.z, 6, p.y)) strikeUnit(S, p, u, { coef: Math.min(4, (n * 0.5) / pow + 0.4), element: 'shadow', poise: 30, knock: 2, part: 'body', action: null, mods: {}, how: 'reaction', fromX: p.x, fromZ: p.z });
}
export function fallDamage(S: Sim, p: PlayerState, speed: number): void {
  const over = speed - 15;
  if (over > 0 && !S.s.arena.active) hurtPlayer(S, p, p.hpMax * Math.min(0.95, over * 0.055), 'fall', 'physical', 'zone', 0);
}
export { itemScore };
