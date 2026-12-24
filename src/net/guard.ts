/**
 * What a guest may say. Nothing that arrives is used as it is: every command is rebuilt from its known fields, so that
 * anything unexpected simply disappears. The rules of the game (cooldowns, prices, reach) are checked by the simulation.
 */
import { CLASSES, RACES, type Appearance, type CharacterProfile, type ClassId, type PlaceId, type RaceId } from '../core/contracts';
import { MAX_LEVEL } from '../data/balance';
import { CLASS_DEFS } from '../data/classes';
import { STAFFS, type ItemInstance, type StaffId } from '../data/defs';
import { AFFIX, EQUIP_SLOTS, ITEMS, MAX_UPGRADE, RARITIES } from '../data/items';
import { OBJECTIVES, QUESTS } from '../data/story';
import { newProgress } from '../game/sim/progress';
import type { Aim, Progress, QuestLog, SimCommand } from '../game/sim/types';
import { Bucket } from './flow';
import type { Pose } from './motion';

type Bag = Record<string, unknown>;
const bag = (v: unknown): v is Bag => !!v && typeof v === 'object' && !Array.isArray(v);
const own = (o: Bag, k: string): unknown => (Object.hasOwn(o, k) ? o[k] : undefined);
/** Names that mean something to every object; no id of ours looks like this. */
const RESERVED = new Set(Object.getOwnPropertyNames(Object.prototype));
const num = (v: unknown, lo: number, hi: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
const int = (v: unknown, lo: number, hi: number): number | null => { const n = num(v, lo, hi); return n !== null && Number.isInteger(n) ? n : null; };
const word = (v: unknown, max = 64): string | null => (typeof v === 'string' && v.length > 0 && v.length <= max && /^[\w:.*\-/]+$/.test(v) && !RESERVED.has(v) ? v : null);
const PLACES = new Set<string>(['mereford', 'castle', 'whisperwood', 'caerVael', 'banditCamp', 'crypt', 'arena', 'lake'] satisfies PlaceId[]);
const WIDE = 700, vec = (v: unknown): { x: number; y: number; z: number } | null => { if (!bag(v)) return null; const x = num(v.x, -WIDE, WIDE), y = num(v.y, -WIDE, WIDE), z = num(v.z, -WIDE, WIDE); return x === null || y === null || z === null ? null : { x, y, z }; };

/** Control characters and marks that turn the direction of text would let a name disturb what stands next to it. */
export function cleanText(v: unknown, max: number): string {
  if (typeof v !== 'string') return '';
  return [...v.slice(0, max * 4).normalize('NFC').replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cs}\p{Zl}\p{Zp}]/gu, ' ').replace(/(\p{M}{2})\p{M}+/gu, '$1').replace(/\s+/g, ' ').trim()].slice(0, max).join('').trim();
}
export const NAME = 20, CHAT = 160;

/** A command of the player `id`, rebuilt; null when it is not one a guest may give. Movement travels separately. */
export function cleanCommand(raw: unknown, id: string): SimCommand | null {
  if (!bag(raw)) return null; const t = raw.t, w = (k: string): string | null => word(raw[k]);
  switch (t) {
    case 'cast': {
      const seq = int(raw.seq, 0, 1e9), action = w('action'), charge = num(raw.charge, 0, 1.01), aim = cleanAim(raw.aim), point = vec(raw.point), target = raw.target == null ? null : w('target');
      return seq === null || !action || charge === null || !aim || !point || (raw.target != null && !target) ? null : { t, id, seq, action, charge, aim, point, target };
    }
    case 'cancel': { const seq = int(raw.seq, 0, 1e9); return seq === null ? null : { t, id, seq }; }
    case 'hit': {
      const seq = int(raw.seq, 0, 1e9), hit = int(raw.hit, 0, 40), n = int(raw.n, 0, 1000), at = vec(raw); if (seq === null || hit === null || n === null || !at || !Array.isArray(raw.targets)) return null;
      const targets: Extract<SimCommand, { t: 'hit' }>['targets'] = [], seen = new Set<string>();
      for (const q of raw.targets.slice(0, 24)) { if (!bag(q)) continue; const who = word(q.id), scale = num(q.scale, 0, 4), part = q.part; if (!who || scale === null || seen.has(who) || (part !== 'body' && part !== 'head' && part !== 'back')) continue; seen.add(who); targets.push({ id: who, part, scale }); }
      return { t, id, seq, hit, n, targets, ...at };
    }
    case 'resolve': { const attack = w('attack'), n = int(raw.n, 0, 1000), r = raw.result; return attack && n !== null && (r === 'hit' || r === 'block' || r === 'parry' || r === 'dodge' || r === 'perfect' || r === 'guardbreak') ? { t, id, attack, n, result: r } : null; }
    case 'guard': return typeof raw.on === 'boolean' ? { t, id, on: raw.on } : null;
    case 'interact': case 'revive': { const target = w('target'); return target ? { t, id, target } : null; }
    case 'talk': { const npc = w('npc'); return npc ? { t, id, npc } : null; }
    case 'choose': { const choice = w('choice'); return choice ? { t, id, choice } : null; }
    case 'closeTalk': case 'closeShop': case 'respec': case 'respawn': return { t, id };
    case 'equip': case 'use': case 'dropItem': case 'buy': case 'sell': { const uid = w('uid'); return uid ? { t, id, uid } : null; }
    case 'quick': { const item = w('item'); return item && ITEMS.has(item) ? { t, id, item } : null; }
    case 'talent': { const talent = w('talent'); return talent ? { t, id, talent } : null; }
    case 'staff': return STAFFS.includes(raw.staff as StaffId) ? { t, id, staff: raw.staff as StaffId } : null;
    case 'track': { const quest = w('quest'); return quest && QUESTS.has(quest) ? { t, id, quest } : null; }
    case 'travel': case 'discover': return typeof raw.place === 'string' && PLACES.has(raw.place) ? { t, id, place: raw.place as PlaceId } : null;
    case 'fall': { const speed = num(raw.speed, 0, 200); return speed === null ? null : { t, id, speed }; }
    default: return null;
  }
}
function cleanAim(v: unknown): Aim | null {
  const p = vec(v); if (!p || !bag(v)) return null; const dx = num(v.dx, -1.1, 1.1), dy = num(v.dy, -1.1, 1.1), dz = num(v.dz, -1.1, 1.1); if (dx === null || dy === null || dz === null) return null;
  const l = Math.hypot(dx, dy, dz); return l < 0.5 ? null : { ...p, dx: dx / l, dy: dy / l, dz: dz / l };
}

export function cleanProfile(raw: unknown, id: string): CharacterProfile | null {
  if (!bag(raw) || !bag(raw.appearance)) return null; const a = raw.appearance;
  if (!CLASSES.includes(raw.classId as ClassId) || !RACES.includes(a.race as RaceId)) return null;
  const pick = (k: string): number => int(a[k], 0, 63) ?? 0;
  const appearance: Appearance = { race: a.race as RaceId, body: a.body === 'f' ? 'f' : 'm', skin: pick('skin'), face: pick('face'), hair: pick('hair'), hairColor: pick('hairColor'), beard: pick('beard'), eyes: pick('eyes'), dye: pick('dye') };
  return { id, name: cleanText(raw.name, NAME) || 'Vándor', classId: raw.classId as ClassId, appearance };
}

const LISTS = { items: 400, talents: 64, quests: 128, flags: 2000, obj: 40 };
/** A saved character of somebody else. Unknown things are dropped, numbers are pulled into range. */
export function cleanProgress(raw: unknown, classId: ClassId): Progress {
  const fresh = newProgress(classId); if (!bag(raw)) return fresh;
  const at = (k: string, lo: number, hi: number, d: number): number => { const v = raw[k]; return typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.floor(v))) : d; };
  const level = at('level', 1, MAX_LEVEL, 1), items: ItemInstance[] = [], uids = new Set<string>();
  if (Array.isArray(raw.items)) for (const q of raw.items.slice(0, LISTS.items)) { const it = cleanItem(q); if (it && !uids.has(it.uid)) { uids.add(it.uid); items.push(it); } }
  if (!items.length) { items.push(...fresh.items); for (const i of items) uids.add(i.uid); }
  const g: Progress = { level, xp: at('xp', 0, 1e7, 0), gold: at('gold', 0, 1e7, 0), points: at('points', 0, MAX_LEVEL * 2, 0), items, equipped: {}, talents: {}, quests: {}, tracked: null, flags: {}, places: [], staff: STAFFS.includes(raw.staff as StaffId) ? raw.staff as StaffId : 'ember', uid: at('uid', 1, 1e9, 1000), kills: at('kills', 0, 1e9, 0), deaths: at('deaths', 0, 1e9, 0) };
  // The next number for an item must be higher than every one in use.
  for (const u of uids) { const n = /^i(\d{1,9})$/.exec(u); if (n) g.uid = Math.max(g.uid, Number(n[1]) + 1); }
  const slots = new Set<string>([...EQUIP_SLOTS, ...STAFFS.map((s) => `weapon:${s}`)]);
  if (bag(raw.equipped)) for (const s of slots) { const u = own(raw.equipped, s); if (typeof u === 'string' && uids.has(u)) g.equipped[s] = u; }
  if (bag(raw.talents)) { let left = MAX_LEVEL * 2; for (const t of CLASS_DEFS[classId].talents) { const r = Math.min(left, int(own(raw.talents, t.id), 1, t.maxRank) ?? 0); if (r > 0) { g.talents[t.id] = r; left -= r; } } }
  if (bag(raw.quests)) for (const k of Object.keys(raw.quests).slice(0, LISTS.quests)) {
    const q = raw.quests[k]; if (!QUESTS.has(k) || !bag(q)) continue; const log: QuestLog = { state: q.state === 'done' ? 'done' : 'active', obj: {} };
    if (bag(q.obj)) for (const o of Object.keys(q.obj).slice(0, LISTS.obj)) { const n = int(q.obj[o], 0, 100000); if (n !== null && OBJECTIVES.has(o)) log.obj[o] = n; }
    g.quests[k] = log;
  }
  if (typeof raw.tracked === 'string' && Object.hasOwn(g.quests, raw.tracked)) g.tracked = raw.tracked;
  if (bag(raw.flags)) for (const f of Object.keys(raw.flags).slice(0, LISTS.flags)) if (word(f, 80) && raw.flags[f] === true) g.flags[f] = true;
  if (Array.isArray(raw.places)) g.places = [...new Set(raw.places.filter((p): p is PlaceId => typeof p === 'string' && PLACES.has(p)))];
  return g;
}
function cleanItem(q: unknown): ItemInstance | null {
  if (!bag(q)) return null; const uid = word(q.uid, 24), d = typeof q.def === 'string' ? ITEMS.get(q.def) : undefined, rarity = RARITIES.find((r) => r === q.rarity); if (!uid || !d || !rarity) return null;
  const affixes: [string, number][] = [];
  if (Array.isArray(q.affixes)) for (const a of q.affixes.slice(0, 4)) { const def = Array.isArray(a) && typeof a[0] === 'string' ? AFFIX.get(a[0]) : undefined; if (!def || affixes.some((x) => x[0] === def.id)) continue; const top = def.max * (def.pct ? 1.34 : 1) + (def.perLevel ?? 0) * MAX_LEVEL + 0.001, v = num((a as unknown[])[1], 0, 1e6); if (v !== null) affixes.push([def.id, Math.min(v, top)]); }
  return { uid, def: d.id, level: int(q.level, 1, MAX_LEVEL) ?? 1, rarity, affixes, up: int(q.up, 0, MAX_UPGRADE) ?? 0, count: Math.max(1, Math.min(d.stack ?? 1, int(q.count, 1, 9999) ?? 1)) };
}

/** Fastest honest movement: sprinting with every bonus, dodges and leaps in between; the reserve covers a blink of 18 m. */
export const TOP_SPEED = 15, LEAP = 26;
/** Refuses positions outside the world and bodies that travel faster than anyone can. */
export class Pace {
  private way = new Bucket(TOP_SPEED, LEAP); private at: { x: number; y: number; z: number } | null = null; /** Refused positions in a row. */ refused = 0;
  accept(p: Pose, now: number): boolean {
    if (!(Math.abs(p.x) < 511 && Math.abs(p.z) < 511 && p.y > -339 && p.y < 314)) { this.refused++; return false; }
    // Falling is free, rising is not.
    const d = this.at ? Math.hypot(p.x - this.at.x, p.z - this.at.z) + Math.max(0, p.y - this.at.y - 0.6) : 0;
    if (!this.way.take(d, now)) { this.refused++; return false; } this.refused = 0; this.at = { x: p.x, y: p.y, z: p.z }; return true;
  }
  /** Way that was covered while the connection was down. */ grant(metres: number): void { this.way.grant(metres); }
  /** After a teleport the body starts anew from there. */
  reset(p: { x: number; y: number; z: number } | null): void { this.at = p ? { x: p.x, y: p.y, z: p.z } : null; this.refused = 0; this.way.fill(); }
}
