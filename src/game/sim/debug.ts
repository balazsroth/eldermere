/** Commands of the test interface (`?debug`). They use the ordinary rules wherever possible. */
import { MAX_LEVEL } from '../../data/balance';
import { ITEMS } from '../../data/items';
import { MONSTERS } from '../../data/monsters';
import { SPOTS, type SpotId } from '../../data/spots';
import { QUESTS } from '../../data/story';
import type { Weather } from '../../core/contracts';
import { hostile, killMonster } from './combat';
import { openObjectives } from './cond';
import { resolveSpot } from './env';
import { change, giveItem, levelled } from './progress';
import { place, refreshStats } from './players';
import type { Sim } from './sim';
import { makeMonster } from './spawns';
import { advance, startQuest } from './story';
import type { PlayerState, SimCommand } from './types';

export function debugCommand(S: Sim, p: PlayerState, c: Extract<SimCommand, { t: 'debug' }>): void {
  switch (c.op) {
    case 'teleport': {
      if (typeof c.a === 'string') { const id = c.a, s = SPOTS[id as SpotId], pl = S.env.places.find((q) => q.id === id); if (s) { const w = resolveSpot(S.env, s); place(S, p, w.x, w.y, w.z, w.yaw, 'interior' in s && !!s.interior, false); } else if (pl) place(S, p, pl.x, S.env.floor(pl.x, pl.z, 400) ?? 0, pl.z, 0, false, false); break; }
      const x = c.a as number, z = c.b ?? 0; place(S, p, x, c.c ?? S.env.floor(x, z, 400) ?? 0, z, p.yaw, (c.c ?? 0) < -100, false); break;
    }
    case 'time': S.s.hours = Number(c.a); break;
    case 'weather': S.s.weather = c.a as Weather; S.s.weatherUntil = S.now + 9999; break;
    case 'spawn': { const id = String(c.a); if (!MONSTERS.has(id)) break; for (let i = 0; i < (c.n ?? 1); i++) { const a = p.yaw + (i - ((c.n ?? 1) - 1) / 2) * 0.4, r = c.b ?? 8, x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r; makeMonster(S, id, c.c ?? p.level, x, S.env.floor(x, z, p.y + 3) ?? p.y, z, a + Math.PI, 'debug'); } break; }
    case 'god': p.mem.god = c.a === 0 ? 0 : 1; break;
    case 'item': if (String(c.a)[0] === '*' || ITEMS.has(String(c.a))) giveItem(S, p, String(c.a), c.n ?? 1, { rarity: c.b === undefined ? undefined : (['common', 'fine', 'rare', 'epic', 'legendary'] as const)[c.b] }); break;
    case 'step': {
      const q = QUESTS.get(String(c.a ?? '')) ?? [...QUESTS.values()].find((x) => x.main && p.prog.quests[x.id]?.state === 'active');
      if (!q) break; if (!p.prog.quests[q.id]) { startQuest(S, p, q.id); break; }
      const o = openObjectives(p, q)[0]; if (o) { if (o.kind === 'flag') change(p, (g) => { g.flags[o.target[0]!] = true; }); advance(S, p, o.id, 99); }
      break;
    }
    case 'level': { const l = Math.max(1, Math.min(MAX_LEVEL, Number(c.a))); change(p, (g) => { g.points += Math.max(0, l - g.level); g.level = l; g.xp = 0; }); levelled(S, p); p.hp = p.hpMax; break; }
    case 'gold': change(p, (g) => { g.gold += Number(c.a); }); break;
    case 'heal': p.hp = p.hpMax; p.res = p.resMax; break;
    case 'kill': for (const m of S.monsters) if (hostile(m) && Math.hypot(m.x - p.x, m.z - p.z) < Number(c.a ?? 30)) killMonster(S, m, p.id); break;
    case 'clear': for (const m of S.monsters) delete S.s.monsters[m.id]; S.spawning = c.a !== 0 ? S.spawning : false; break;
    case 'flag': change(p, (g) => { g.flags[String(c.a)] = true; }); break;
    case 'cooldowns': p.cds = {}; p.res = p.resMax; break;
    case 'points': change(p, (g) => { g.points += Number(c.a ?? 1); }); break;
  }
  refreshStats(S, p);
}
