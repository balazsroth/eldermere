/** `window.__eldermere`, only with `?debug` in the address: for tests, tuning and curious people. */
import type { ClassId, PlaceId, RaceId, Weather } from '../core/contracts';
import type { Game } from './game';
import { pins } from './client/hud';
import { me } from './client/link';
import type { Intent } from './client/fighter';
import type { SimCommand, SimState } from './sim/types';

export function installDebug(g: Game): void {
  type Op = Extract<SimCommand, { t: 'debug' }>['op'];
  const run = (op: Op, a?: string | number, b?: number, c?: number, n?: number) => { const l = g.session()?.d.link; if (l) l.send({ t: 'debug', id: l.id, op, a, b, c, n }); };
  const api = {
    game: g, get ready() { return document.documentElement.dataset.ready === 'true'; },
    /** Picture on or off. */ draw: (on: boolean) => { g.draw = on; },
    /** Copy of the whole simulation state (null in menus). */ state: (): SimState | null => { const l = g.session()?.d.link; return l ? structuredClone(l.state) : null; },
    me: () => { const l = g.session()?.d.link; return l ? structuredClone(me(l)!) : null; }, session: () => g.session(),
    /** New character straight into the world. */ play: async (classId: ClassId = 'wizard', race: RaceId = 'human', name = 'Proba', body: 'm' | 'f' = 'm', intro = false) => { g.intro = intro; const s = await g.createCharacter(name, classId, { race, body, skin: 1, face: 0, hair: 1, hairColor: 1, beard: 0, eyes: 0, dye: 0 }); await g.play(s.id); },
    quit: () => g.endSession(), save: () => g.save(), send: (c: SimCommand) => g.session()?.d.link.send(c),
    teleport: (to: PlaceId | string | number, z?: number) => run('teleport', to, z), setTime: (h: number) => run('time', h), setWeather: (w: Weather) => run('weather', w),
    spawn: (id: string, distance = 6, level = 1, count = 1) => run('spawn', id, distance, level, count), godMode: (on = true) => run('god', on ? 1 : 0), giveItem: (id: string, n = 1) => run('item', id, n), completeStep: () => run('step'), level: (n: number) => run('level', n), gold: (n: number) => run('gold', n), heal: () => run('heal'), kill: () => run('kill'), clear: () => run('clear'), flag: (f: string) => run('flag', f), cooldowns: () => run('cooldowns'), points: (n: number) => run('points', n),
    /** Plays the main story by itself (or the listed quests); returns the guide with `log`, `helped`, `stuck`, `finished`. */ guide: async (order?: string[]) => { const { Guide } = await import('./client/guide'), s = g.session()!; return ((window as unknown as { __guide: unknown }).__guide = new Guide(s, g.physics, order)); },
    /** Which people, objects and goals cannot be reached on foot from a spot. */ flood: async (from = 'start') => (await import('./client/guide')).flood(g.physics, from as never),
    /** Marks of the map and compass. */ pins: () => { const l = g.session()?.d.link, p = l && me(l); return p ? pins(l!.state, p, g.physics, p.yaw) : []; },
    /** Rules and movement run n times as fast. */ speed: (n: number) => { g.turbo = n; },
    /** Replaces the keys with a function that fills the intent; null gives control back. */ autopilot: (f: ((i: Intent) => void) | null) => { const s = g.session(); if (s) s.autopilot = f; },
  };
  (window as unknown as { __eldermere: typeof api }).__eldermere = api;
}
