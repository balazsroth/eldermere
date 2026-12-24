import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ACTIONS, CLASS_DEFS, TALENTS } from '../src/data/classes';
import { RACE_DEFS } from '../src/data/races';
import { ITEMS } from '../src/data/items';
import { STATUSES } from '../src/data/statuses';
import { NPC_LIST } from '../src/data/story';
import { LOOP_IDS, SFX_IDS } from '../src/audio/ids';
import { MONSTERS } from '../src/data/monsters';
import { ZONES } from '../src/data/zones';

const files = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? files(join(d, f)) : [join(d, f)]));
const icons = new Set([...readFileSync('src/ui/icons/README.md', 'utf8').split('<!-- ids -->')[1]!.split('<!-- /ids -->')[0]!.matchAll(/\*\*`([^`]*)`?`\*\* (.*)|\*\*`([^`]*)`\*\* (.*)/g)].flatMap((m) => [...(m[2] ?? m[4] ?? '').matchAll(/`([^`]+)`/g)].map((x) => (m[1] ?? m[3] ?? '') + x[1])));
const ids = readFileSync('src/ui/icons/data.ts', 'utf8');

describe('game data', () => {
  it('contains no en dash and never the forbidden word', () => {
    for (const f of [...files('src/data'), ...files('src/game')]) { const t = readFileSync(f, 'utf8'); expect(t.includes('\u2013'), f).toBe(false); expect(/ágens/i.test(t), f).toBe(false); }
  });
  it('uses only icons that are drawn', () => {
    const missing = new Set<string>(), check = (i: string) => { if (!ids.includes(`'${i}'`) && !ids.includes(`"${i}"`) && !ids.includes(`${i}:`)) missing.add(i); };
    for (const a of ACTIONS.values()) check(a.icon); for (const t of TALENTS.values()) check(t.icon); for (const c of Object.values(CLASS_DEFS)) check(c.icon);
    for (const r of Object.values(RACE_DEFS)) check(r.passive.icon); for (const i of ITEMS.values()) check(i.icon); for (const s of Object.values(STATUSES)) check(s.icon); for (const n of NPC_LIST) check(n.portrait);
    expect([...missing]).toEqual([]); void icons;
  });
  it('uses only sounds that exist', () => {
    const known = new Set<string>([...SFX_IDS, ...LOOP_IDS, 'war_cry']), bad = new Set<string>();
    for (const a of ACTIONS.values()) for (const s of a.sfx ?? []) if (!known.has(s.id)) bad.add(s.id);
    for (const m of MONSTERS.values()) for (const a of m.attacks) if (a.sfx && !known.has(a.sfx)) bad.add(a.sfx);
    for (const z of Object.values(ZONES)) if (z.loop && !known.has(z.loop)) bad.add(z.loop);
    expect([...bad]).toEqual([]);
  });
});
