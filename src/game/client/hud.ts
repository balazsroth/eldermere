/** From simulation state to the plain data that the interface draws. */
import type { LText } from '../../core/contracts';
import type { UiAbility, UiDialogue, UiItem, UiMapPin, UiPlayer, UiQuest, UiState, UiTalent } from '../../core/ui-contracts';
import { CLASS_DEFS } from '../../data/classes';
import { ARENA, xpToNext } from '../../data/balance';
import { ABILITY_SLOTS, T } from '../../data/defs';
import { ITEMS, itemDef } from '../../data/items';
import { monsterDef } from '../../data/monsters';
import { INTERACT, SHOPS, SPAWN, TRAVEL } from '../../data/realm';
import { spot } from '../../data/spots';
import { statusDef } from '../../data/statuses';
import { NPC_LIST, NPCS, QUEST_LIST } from '../../data/story';
import { SPEAKERS } from '../../data/story/lines';
import { nodeText, objectiveOpen, openChoices, questState } from '../sim/cond';
import { resolveSpot, type SimEnv } from '../sim/env';
import { describe, shelf } from '../sim/gear';
import { actionFor, slotAction, statsOf } from '../sim/loadout';
import { canLearn, shopDay } from '../sim/progress';
import type { MonsterState, PlayerState, SimState } from '../sim/types';
import type { Fighter } from './fighter';

export const speakerName = (id: string): LText => NPCS.get(id)?.name ?? SPEAKERS[id] ?? T(id, id);
const pct = (v: number): string => `${Math.round(v * 100)}%`;
const TITLES: Record<string, LText> = { drownedKing: T('a Vízbe Fulladt Király', 'the Drowned King'), wardenGolem: T('Caer Vael őre', 'warden of Caer Vael'), maren: T('a rablók kapitánya', 'captain of the outlaws'), gatekeeper: T('Eldermere kapuőre', 'keeper of the gate'), grayfather: T('az erdő legöregebb farkasa', 'oldest wolf of the wood'), matriarch: T('a fák szövője', 'weaver of the trees') };
const NAMES: Record<string, LText> = { drownedKing: T('Aldric', 'Aldric'), gatekeeper: T('Ser Hollis', 'Ser Hollis') };

export function abilities(p: PlayerState, f: Fighter, pvp: boolean): UiAbility[] {
  const level = pvp ? ARENA.level : p.level;
  return ABILITY_SLOTS.map((slot): UiAbility => {
    const a = actionFor(p, slotAction(p, slot)), cost = f.price(p, a);
    return { id: a.id, key: '', name: a.name, desc: a.desc, icon: a.icon, cooldown: f.cooldown(p, a.id), cooldownMax: a.cooldown * (1 - f.stats(p).cdr), cost: Math.round(a.cost), affordable: cost <= f.resource(p) + 0.5, unlocked: level >= a.unlock, unlockLevel: a.unlock, rank: 1, maxRank: 1 };
  });
}
export function buffs(p: PlayerState, now: number): UiState['hud']['buffs'] {
  return p.statuses.filter((s) => s.until > now).map((s) => { const d = statusDef(s.id); return { id: s.id, icon: d.icon, name: s.stacks > 1 ? T(`${d.name.hu} ×${s.stacks}`, `${d.name.en} ×${s.stacks}`) : d.name, seconds: Math.min(99, s.until - now), bad: d.bad }; });
}
export const isBoss = (m: MonsterState): boolean => { const d = monsterDef(m.def); return !!d.boss || !!TITLES[m.def]; };
export function bossBar(m: MonsterState | undefined): UiState['hud']['boss'] {
  if (!m) return null; const d = monsterDef(m.def);
  return { name: NAMES[m.def] ?? d.name, title: TITLES[m.def] ?? T('', ''), hp: Math.max(0, m.hp), hpMax: m.hpMax, phase: m.phase, phases: d.boss ? 3 : m.def === 'maren' ? 2 : 1 };
}
export function targetBar(m: MonsterState | PlayerState | undefined): UiState['hud']['target'] {
  if (!m) return null;
  if ('classId' in m) return { name: T(m.name, m.name), level: m.level, hp: m.hp, hpMax: m.hpMax, elite: false };
  const d = monsterDef(m.def); return { name: d.name, level: m.level, hp: Math.max(0, m.hp), hpMax: m.hpMax, elite: !!d.elite };
}

// ------------------------------------------------------------------ panels
const ORDER: Record<string, number> = { weapon: 0, offhand: 1, head: 2, chest: 3, hands: 4, feet: 5, ring: 6, amulet: 7, consumable: 8, material: 9, quest: 10 };
export function inventory(p: PlayerState): UiItem[] {
  const worn = new Set(Object.values(p.prog.equipped));
  return p.prog.items.map((i) => describe(i, worn.has(i.uid))).sort((a, b) => Number(b.equipped) - Number(a.equipped) || (ORDER[a.slot] ?? 9) - (ORDER[b.slot] ?? 9) || b.level - a.level);
}
export function statList(p: PlayerState): UiState['stats'] {
  const s = statsOf(p), row = (hu: string, en: string, value: string, hhu: string, hen: string) => ({ label: T(hu, en), value, hint: T(hhu, hen) });
  return [
    row('Támadóerő', 'Attack power', String(Math.round(s.power)), 'Minden találat ennek a szorzata.', 'Every hit is a multiple of this.'),
    row('Életerő', 'Health', String(s.hpMax), 'Ennyi sebzést bírsz ki.', 'How much harm you can take.'),
    row('Páncél', 'Armour', String(Math.round(s.armor)), 'Csökkenti az elszenvedett sebzést.', 'Reduces the damage you take.'),
    row('Kritikus esély', 'Critical chance', pct(s.crit), 'Ekkora eséllyel üt nagyobbat egy találat.', 'How often a hit strikes harder.'),
    row('Kritikus sebzés', 'Critical damage', pct(s.critDmg), 'Ennyit ér egy kritikus találat.', 'What a critical hit is worth.'),
    row('Gyorsaság', 'Haste', pct(s.haste), 'Gyorsabb támadások és varázslatok.', 'Faster attacks and spells.'),
    row('Várakozás csökkentése', 'Cooldown reduction', pct(s.cdr), 'A képességek hamarabb visszatérnek.', 'Abilities come back sooner.'),
    row('Állóképesség', 'Stamina', String(s.stamina), 'Kitérésre, futásra és nehéz csapásra megy el.', 'Spent on dodging, sprinting and heavy blows.'),
  ];
}
export function talents(p: PlayerState): UiTalent[] {
  return CLASS_DEFS[p.classId].talents.map((t) => ({ id: t.id, name: t.name, desc: t.desc, icon: t.icon, rank: p.prog.talents[t.id] ?? 0, maxRank: t.maxRank, requires: t.requires, col: t.col, row: t.row, available: canLearn(p, t.id) }));
}
export function quests(p: PlayerState): UiQuest[] {
  const out: UiQuest[] = [];
  for (const q of QUEST_LIST) {
    const log = p.prog.quests[q.id]; if (!log) continue; const done = log.state === 'done';
    out.push({
      id: q.id, name: q.name, desc: done ? q.epilogue : q.desc, main: q.main, state: log.state, tracked: p.prog.tracked === q.id,
      objectives: q.objectives.filter((o) => done || (log.obj[o.id] ?? 0) > 0 || objectiveOpen(p, o.id)).map((o) => ({ text: o.text, count: Math.min(o.count, done ? o.count : log.obj[o.id] ?? 0), total: o.count, done: done || (log.obj[o.id] ?? 0) >= o.count })),
      rewards: { xp: q.rewards.xp, gold: q.rewards.gold, items: q.rewards.items.map((r) => { const d = ITEMS.get(r.id); return d ? { name: d.name, rarity: r.rarity ?? d.rarity ?? 'common', icon: d.icon } : { name: T('Ismeretlen ajándék', 'Unknown gift'), rarity: r.rarity ?? 'fine', icon: 'item/pouch' }; }) },
    });
  }
  // Running tasks first, the main story on top, finished ones below in reverse order.
  return out.sort((a, b) => Number(a.state === 'done') - Number(b.state === 'done') || Number(b.main) - Number(a.main));
}
export function pins(s: SimState, p: PlayerState, env: SimEnv, look: number): UiMapPin[] {
  const out: UiMapPin[] = [{ id: 'self', kind: 'self', x: p.x, z: p.z, yaw: p.yaw }]; void look;
  for (const q of Object.values(s.players)) if (q.id !== p.id && q.inside === p.inside) out.push({ id: q.id, kind: 'ally', x: q.x, z: q.z, yaw: q.yaw, label: T(q.name, q.name) });
  const quest = QUEST_LIST.find((q) => q.id === p.prog.tracked);
  if (quest && questState(p, quest.id) === 'active') for (const o of quest.objectives) if (objectiveOpen(p, o.id)) {
    const list: { x: number; z: number }[] = [], add = (sp: Parameters<typeof resolveSpot>[1] | undefined) => { if (sp) list.push(resolveSpot(env, sp)); };
    if (o.at) add(o.at); else if (o.kind === 'talk') add(NPCS.get(o.target[0]!)?.spot); else if (o.kind === 'interact') for (const t of o.target) { const i = INTERACT.get(t); if (i && !p.prog.flags[`i:${t}`]) add(i.spot); } else if (o.spawn || o.group) add(SPAWN.get(o.spawn ?? o.group!)?.spot);
    list.slice(0, 4).forEach((at, i) => out.push({ id: `${o.id}:${i}`, kind: 'quest', x: at.x, z: at.z, label: o.text }));
  }
  for (const n of NPC_LIST) { if (!!n.spot.interior !== p.inside) continue; const at = resolveSpot(env, n.spot), d = Math.hypot(at.x - p.x, at.z - p.z); if (d > 160) continue; const shop = Object.values(n.nodes).some((k) => k.choices.some((c) => c.kind === 'shop')); if (shop) out.push({ id: n.id, kind: 'shop', x: at.x, z: at.z, label: n.name }); else if (d < 60 && NPCS.has(n.id)) out.push({ id: n.id, kind: 'npc', x: at.x, z: at.z, label: n.name }); }
  for (const t of TRAVEL) { const at = resolveSpot(env, spot(t.spot)); if (p.prog.places.includes(t.place)) out.push({ id: t.id, kind: 'travel', x: at.x, z: at.z }); }
  for (const m of Object.values(s.monsters)) if (m.side === 0 && m.mood !== 'dead' && m.target && m.inside === p.inside && Math.hypot(m.x - p.x, m.z - p.z) < 60) out.push({ id: m.id, kind: 'enemy', x: m.x, z: m.z });
  for (const q of env.places) out.push({ id: `place:${q.id}`, kind: 'place', x: q.x, z: q.z, label: q.name, discovered: p.prog.places.includes(q.id) });
  return out;
}
export function dialogue(p: PlayerState, hours: number): UiDialogue | null {
  if (!p.dialogue) return null; const n = NPCS.get(p.dialogue.npc)!, node = n.nodes[p.dialogue.node]!, who = node.speaker && node.speaker !== n.id ? NPCS.get(node.speaker) : n;
  return { speaker: who?.name ?? speakerName(node.speaker!), portrait: who?.portrait ?? n.portrait, text: nodeText(node, p, hours), choices: openChoices(node, p, hours).map((c) => ({ id: c.id, text: c.text, kind: c.kind })) };
}
export function shop(s: SimState, p: PlayerState): UiState['shop'] {
  if (!p.shop) return null;
  return { name: SHOPS[p.shop]!.name, items: shelf(p.shop, p, shopDay({ s })).map((e) => { const d = describe(e.item, false); return { ...d, price: e.price, desc: e.upgrade ? T(`Kovácsolás. Kell hozzá: ${e.upgrade.scrap} vasdarab${e.upgrade.silver ? `, ${e.upgrade.silver} holdezüst` : ''}.`, `Smithing. Takes ${e.upgrade.scrap} iron scrap${e.upgrade.silver ? `, ${e.upgrade.silver} moonsilver` : ''}.`) : d.desc }; }) };
}
export function party(s: SimState, id: string, meta: (id: string) => Partial<UiPlayer>): UiPlayer[] {
  return Object.values(s.players).map((q) => ({ id: q.id, name: q.name, classId: q.classId, level: q.level, hp: Math.max(0, Math.round(q.hp)), hpMax: q.hpMax, host: false, self: q.id === id, ready: true, ping: 0, team: q.team, alive: q.life === 'alive', ...meta(q.id) }));
}
export const potions = (p: PlayerState): number => p.prog.items.reduce((n, i) => n + (itemDef(i.def).use?.heal ? i.count : 0), 0);
export const xpBar = (p: PlayerState): { xp: number; xpMax: number } => ({ xp: p.prog.xp, xpMax: xpToNext(p.prog.level) });
