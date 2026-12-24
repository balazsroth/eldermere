/**
 * Compact binary form of plain data. One `Packer` and one `Unpacker` per direction of a reliable, ordered channel:
 * both remember every short string they have seen, so names of fields and ids cost one or two bytes from then on.
 * Numbers that are not whole are kept to a thousandth (simulation times exactly), which is far below what can be seen.
 *
 * The unpacker trusts nobody: every length is checked against what is left, depth and size are limited, and names that
 * reach into the prototype of an object are refused. It throws `BadData`; the channel must then be given up, because
 * both sides no longer share the same list of strings.
 */
export class BadData extends Error {}

const TICKS = 30, INTERN = 48, TABLE = 12000;
const enum T { Null = 0xc0, False, True, Int, Neg, Tick, Milli, Float, NewText, Text, Ref, List, Bag }
/** The most frequent words first: the first 64 take a single byte. */
const WORDS = [...new Set((`k t id x y z e p m n i to dst src at until dx dz dy hp yaw mood moodAt act hit end target statuses stacks power next amount crit element part how killed knock heavy combatUntil res cds ack ` +
  `prog rev items uid def level rarity affixes up count d a w c seq action charge aim point targets scale result attack ` +
  `damage cast hunt idle attack stagger dead return alert body head back melee block dodge perfect parry physical fire frost storm holy shadow arcane nature poison bleed ` +
  `lock hitAt lockAt endAt locked fired pts done miss dmg atk fire shots xp gold loot item quest kind obj start progress objective status on dur effect heal aggro death by spawn zone zoneEnd pulse ` +
  `hpMax poise poiseMax poiseAt phase inside owner side group vx vy vz mv pitch name classId appearance race skin face hair hairColor beard eyes dye resMax absorb life lifeAt alive downed staff main off team dialogue npc node shop mem ` +
  `equipped talents quests tracked flags places uid kills deaths points state active common fine rare epic legendary weapon offhand chest hands feet ring amulet hours clock weather props arena mode round scores wins winner winnerId until ` +
  `move resolve guard cancel interact revive talk choose closeTalk closeShop equip use quick dropItem buy sell talent respec track travel discover respawn fall potion_health hu en text who say seconds info warn teleport fade sfx prop radius mods pulses ` +
  `hello welcome room players ready ping pong enter in lobby start chat bye no why token code build human elf dwarf halfling orc wizard rogue warrior ranger cleric warlock`).split(/\s+/))];

export class Packer {
  private buf: Uint8Array = new Uint8Array(4096); private view = new DataView(this.buf.buffer); private at = 0;
  private table = new Map<string, number>(WORDS.map((w, i) => [w, i])); private static enc = new TextEncoder();
  pack(v: unknown): Uint8Array { this.at = 0; this.put(v, 0); return this.buf.slice(0, this.at); }

  private room(n: number): void {
    if (this.at + n <= this.buf.length) return;
    const b = new Uint8Array(Math.max(this.buf.length * 2, this.at + n)); b.set(this.buf); this.buf = b; this.view = new DataView(b.buffer);
  }
  private byte(b: number): void { this.room(1); this.buf[this.at++] = b; }
  private varint(n: number): void { this.room(9); while (n > 127) { this.buf[this.at++] = (n % 128) | 128; n = Math.floor(n / 128); } this.buf[this.at++] = n; }
  private text(s: string): void {
    const i = this.table.get(s);
    if (i !== undefined) { if (i < 64) this.byte(0x80 | i); else { this.byte(T.Ref); this.varint(i); } return; }
    const keep = s.length <= INTERN && this.table.size < TABLE; if (keep) this.table.set(s, this.table.size);
    const b = Packer.enc.encode(s); this.byte(keep ? T.NewText : T.Text); this.varint(b.length); this.room(b.length); this.buf.set(b, this.at); this.at += b.length;
  }
  private number(n: number): void {
    if (Number.isInteger(n)) { if (n >= 0 && n < 128) this.byte(n); else if (Math.abs(n) > Number.MAX_SAFE_INTEGER) this.float(n); else if (n > 0) { this.byte(T.Int); this.varint(n); } else { this.byte(T.Neg); this.varint(-n); } return; }
    const k = Math.round(n * TICKS); if (k > 0 && k < 1e12 && k / TICKS === n) { this.byte(T.Tick); this.varint(k); return; }
    if (!(Math.abs(n) < 4e6)) { this.float(n); return; }
    const m = Math.round(n * 1000); this.byte(T.Milli); this.varint(m < 0 ? -m * 2 - 1 : m * 2);
  }
  private float(n: number): void { this.byte(T.Float); this.room(8); this.view.setFloat64(this.at, n); this.at += 8; }
  private put(v: unknown, depth: number): void {
    if (depth > 30) throw new Error('data nested too deeply');
    if (v === null || v === undefined) this.byte(T.Null); else if (v === true) this.byte(T.True); else if (v === false) this.byte(T.False);
    else if (typeof v === 'number') this.number(v); else if (typeof v === 'string') this.text(v);
    else if (Array.isArray(v)) { this.byte(T.List); this.varint(v.length); for (const x of v) this.put(x, depth + 1); }
    else if (typeof v === 'object') { const e = Object.entries(v).filter((q) => q[1] !== undefined); this.byte(T.Bag); this.varint(e.length); for (const [k, x] of e) { this.text(k); this.put(x, depth + 1); } }
    else this.byte(T.Null);
  }
}

const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype']);
export class Unpacker {
  private buf: Uint8Array = new Uint8Array(0); private view = new DataView(this.buf.buffer); private at = 0; private left = 0;
  private table = [...WORDS]; private static dec = new TextDecoder();
  /** `nodes` limits how many values one message may hold. */ constructor(private nodes = 400_000, private longest = 60_000) {}
  unpack(b: Uint8Array): unknown {
    this.buf = b; this.view = new DataView(b.buffer, b.byteOffset, b.byteLength); this.at = 0; this.left = this.nodes;
    const v = this.get(0); if (this.at !== b.length) throw new BadData('trailing bytes'); return v;
  }
  private byte(): number { if (this.at >= this.buf.length) throw new BadData('too short'); return this.buf[this.at++]!; }
  private varint(): number { let n = 0, m = 1; for (let i = 0; i < 8; i++) { const b = this.byte(); n += (b & 127) * m; if (b < 128) { if (n > Number.MAX_SAFE_INTEGER) break; return n; } m *= 128; } throw new BadData('number too long'); }
  private text(tag = this.byte()): string {
    if ((tag & 0xc0) === 0x80) return this.table[tag & 63]!;
    if (tag === T.Ref) { const s = this.table[this.varint()]; if (s === undefined) throw new BadData('unknown word'); return s; }
    if (tag !== T.NewText && tag !== T.Text) throw new BadData('text expected');
    const n = this.varint(); if (n > this.longest || this.at + n > this.buf.length) throw new BadData('text too long');
    const s = Unpacker.dec.decode(this.buf.subarray(this.at, this.at + n)); this.at += n;
    if (tag === T.NewText) { if (this.table.length >= TABLE || s.length > INTERN) throw new BadData('word list'); this.table.push(s); }
    return s;
  }
  private get(depth: number): unknown {
    if (depth > 30 || --this.left < 0) throw new BadData('too much data');
    const tag = this.byte(); if (tag < 0x80) return tag; if (tag < 0xc0) return this.text(tag);
    switch (tag) {
      case T.Null: return null; case T.False: return false; case T.True: return true;
      case T.Int: return this.varint(); case T.Neg: return -this.varint(); case T.Tick: return this.varint() / TICKS;
      case T.Milli: { const m = this.varint(); return (m % 2 ? -(m + 1) / 2 : m / 2) / 1000; }
      case T.Float: { if (this.at + 8 > this.buf.length) throw new BadData('too short'); const n = this.view.getFloat64(this.at); this.at += 8; return n; }
      case T.NewText: case T.Text: case T.Ref: return this.text(tag);
      case T.List: { const n = this.size(1), a: unknown[] = []; for (let i = 0; i < n; i++) a.push(this.get(depth + 1)); return a; }
      case T.Bag: { const n = this.size(2), o: Record<string, unknown> = {}; for (let i = 0; i < n; i++) { const k = this.text(); if (FORBIDDEN.has(k)) throw new BadData('forbidden name'); o[k] = this.get(depth + 1); } return o; }
      default: throw new BadData('unknown tag');
    }
  }
  private size(each: number): number { const n = this.varint(); if (n * each > this.buf.length - this.at) throw new BadData('too short'); return n; }
}
