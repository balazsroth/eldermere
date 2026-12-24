/** From saved progress to numbers: equipment, talents, races and the final form of every action. Pure, used by host and client. */
import type { ClassId, WeaponModelId } from '../../core/contracts';
import type { ItemSlot, Rarity } from '../../core/ui-contracts';
import { ACTIONS, CLASS_DEFS, DODGE, TALENTS } from '../../data/classes';
import type { ActionDef, ActionSlot, Element, ItemInstance, StaffId, StatId } from '../../data/defs';
import { AFFIX, ARENA_ITEM_SLOTS, armorValue, itemDef, RARITY_MUL, upgradeMul, weaponPower } from '../../data/items';
import { ARENA, basePower } from '../../data/balance';
import { RACE_DEFS } from '../../data/races';
import type { PlayerState, Progress } from './types';

export interface Stats {
  power: number; hpMax: number; armor: number; crit: number; critDmg: number; haste: number; leech: number; resRegen: number; cdr: number;
  speed: number; stamina: number; element: Record<Element, number>; poise: number; heal: number; gold: number; xp: number; thorns: number; dodge: number; noise: number;
}
const ELEMENTS: Element[] = ['physical', 'fire', 'frost', 'storm', 'arcane', 'holy', 'shadow', 'nature'];

export const equippedItem = (p: Progress, slot: string): ItemInstance | null => { const uid = p.equipped[slot]; return uid ? p.items.find((i) => i.uid === uid) ?? null : null; };
export const slotKey = (classId: ClassId, item: ItemInstance): string => {
  const d = itemDef(item.def);
  return classId === 'wizard' && d.slot === 'weapon' ? `weapon:${d.weapon?.staff ?? 'ember'}` : d.slot;
};
export const activeWeaponSlot = (classId: ClassId, staff: StaffId | null): string => (classId === 'wizard' ? `weapon:${staff ?? 'ember'}` : 'weapon');

/** Unique rules currently worn. */
export function uniquesOf(p: PlayerState): Set<string> {
  const out = new Set<string>();
  for (const [slot, uid] of Object.entries(p.prog.equipped)) {
    if (slot.startsWith('weapon:') && slot !== activeWeaponSlot(p.classId, p.staff)) continue;
    const it = p.prog.items.find((i) => i.uid === uid), u = it && itemDef(it.def).unique;
    if (u) out.add(u.id);
  }
  return out;
}

const statCache = new WeakMap<Progress, Map<string, Stats>>();
/** `pvp` replaces level and gear with the arena's standard kit; talents and race stay personal. */
export function statsOf(p: Pick<PlayerState, 'classId' | 'appearance' | 'prog' | 'staff'>, pvp = false): Stats {
  let m = statCache.get(p.prog);
  if (!m) statCache.set(p.prog, (m = new Map()));
  const key = `${p.classId}|${p.appearance.race}|${pvp ? 1 : 0}|${p.staff}`;
  const hit = m.get(key);
  if (hit) return hit;
  const c = CLASS_DEFS[p.classId], r = RACE_DEFS[p.appearance.race], level = pvp ? ARENA.level : p.prog.level;
  const s: Stats = {
    power: basePower(level), hpMax: c.hp + c.hpPerLevel * (level - 1), armor: c.armor + r.armor + level * 1.2, crit: c.crit, critDmg: 1.6, haste: 0, leech: 0, resRegen: 0, cdr: 0,
    speed: c.speed * r.speedMul, stamina: c.stamina, element: Object.fromEntries(ELEMENTS.map((e) => [e, 0])) as Record<Element, number>, poise: 0, heal: 0, gold: 0, xp: 0, thorns: 0, dodge: 0, noise: r.noise,
  };
  if (r.id === 'human') s.xp += 0.1;
  if (r.id === 'halfling') { s.gold += 0.2; s.dodge += 1 / 12; }
  let bonusPower = 0;
  if (pvp) {
    s.power += weaponPower(ARENA.itemLevel) * RARITY_MUL.rare;
    const kind = { cloth: 0.38, leather: 0.62, plate: 0.98 }[c.armorKind];
    s.armor += armorValue(ARENA.itemLevel) * kind * ARENA_ITEM_SLOTS; s.hpMax = (s.hpMax + 90) * ARENA.hp;
  } else {
    const active = activeWeaponSlot(p.classId, p.staff);
    let best = 0;
    for (const [slot, uid] of Object.entries(p.prog.equipped)) {
      const it = p.prog.items.find((i) => i.uid === uid);
      if (!it) continue;
      const d = itemDef(it.def), q = RARITY_MUL[it.rarity] * upgradeMul(it.up);
      if (d.slot === 'weapon') {
        // A wizard's hand is as strong as the best staff on the back; the active one lends its magic.
        best = Math.max(best, weaponPower(it.level) * (d.base ?? 1) * q);
        if (slot !== active) continue;
      } else if (d.base) s.armor += armorValue(it.level) * d.base * q;
      for (const [id, v] of [...it.affixes, ...(d.unique?.affixes ?? [])]) {
        const stat = (AFFIX.get(id)?.stat ?? id) as StatId;
        if (stat === 'power') bonusPower += v; else if (stat === 'hp') s.hpMax += v;
        else if ((ELEMENTS as string[]).includes(stat)) s.element[stat as Element] += v;
        else (s as unknown as Record<string, number>)[stat] = ((s as unknown as Record<string, number>)[stat] ?? 0) + v;
      }
    }
    s.power += best || weaponPower(1) * 0.7;
  }
  s.power *= 1 + bonusPower;
  s.hpMax = Math.round(s.hpMax * r.hpMul); s.stamina = Math.round(s.stamina * r.staminaMul);
  s.cdr = Math.min(0.4, s.cdr); s.haste = Math.min(0.3, s.haste);
  m.set(key, s);
  return s;
}

/** Rough worth of an item, for "is this better" hints and automatic equipping of the first finds. */
export function itemScore(it: ItemInstance): number {
  const d = itemDef(it.def), q = RARITY_MUL[it.rarity] * upgradeMul(it.up);
  const main = d.slot === 'weapon' ? weaponPower(it.level) * q * 2 : (d.base ?? 0) * armorValue(it.level) * q;
  let extra = 0;
  for (const [id, v] of [...it.affixes, ...(d.unique?.affixes ?? [])]) extra += (AFFIX.get(id)?.pct ?? v < 1) ? v * 90 : v * 0.35;
  return main + extra + (d.unique ? 12 : 0);
}

export function weaponModels(p: Pick<PlayerState, 'classId' | 'prog' | 'staff'>): { main: WeaponModelId; off: WeaponModelId } {
  const c = CLASS_DEFS[p.classId];
  const w = equippedItem(p.prog, activeWeaponSlot(p.classId, p.staff)), o = equippedItem(p.prog, 'offhand');
  const main = (w && itemDef(w.def).weapon?.main) || (p.classId === 'wizard' && p.staff ? c.staffs![p.staff].model : c.weapon.main);
  const off = (o && itemDef(o.def).weapon?.off) || c.weapon.off;
  return { main, off };
}

// ------------------------------------------------------------------ actions
const actionCache = new WeakMap<Progress, Map<string, ActionDef>>();
/** The action as this character performs it: talents applied. */
export function actionFor(p: Pick<PlayerState, 'prog' | 'classId'>, id: string): ActionDef {
  let m = actionCache.get(p.prog);
  if (!m) actionCache.set(p.prog, (m = new Map()));
  const hit = m.get(id);
  if (hit) return hit;
  const base = ACTIONS.get(id);
  if (!base) throw new Error(`unknown action ${id}`);
  const a = structuredClone(base);
  for (const [t, rank] of Object.entries(p.prog.talents)) if (rank > 0) TALENTS.get(t)?.mod?.(a, rank);
  m.set(id, a);
  return a;
}
export interface Kit { light: string[]; heavy: string; defense: string; abilities: string[]; ult: string; race: string }
export function kitOf(p: Pick<PlayerState, 'classId' | 'staff' | 'appearance'>): Kit {
  const c = CLASS_DEFS[p.classId], s = p.classId === 'wizard' ? c.staffs![p.staff ?? 'ember'] : null;
  return { light: s?.light ?? c.light, heavy: s?.heavy ?? c.heavy, defense: c.defense, abilities: s?.abilities ?? c.abilities, ult: s?.ult ?? c.ult, race: RACE_DEFS[p.appearance.race].active.id };
}
/** May this character use the action at all (class, race, staff)? */
export function owns(p: PlayerState, id: string): boolean {
  if (id === DODGE.id) return true;
  if (id === RACE_DEFS[p.appearance.race].active.id) return true;
  if (!CLASS_DEFS[p.classId].actions.some((a) => a.id === id)) return false;
  if (p.classId !== 'wizard') return true;
  const k = kitOf(p);
  return id === k.heavy || id === k.defense || id === k.ult || k.light.includes(id) || k.abilities.includes(id);
}
export const slotAction = (p: PlayerState, slot: ActionSlot, chain = 0): string => {
  const k = kitOf(p);
  switch (slot) {
    case 'light': return k.light[chain % k.light.length]!;
    case 'heavy': return k.heavy; case 'defense': return k.defense; case 'ult': return k.ult; case 'race': return k.race; case 'dodge': return 'dodge';
    default: return k.abilities[Number(slot[1]) - 1]!;
  }
};
export const unlockLevel = (a: ActionDef): number => a.unlock;
export const staffUnlocked = (level: number, s: StaffId): boolean => level >= CLASS_DEFS.wizard.staffs![s].level;

export type { ItemSlot, Rarity };
