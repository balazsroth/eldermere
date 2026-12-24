/** Mock state for looking at the interface without the game. ?view=<name>&lang=hu|en&still=<name>&size=1&contrast=1 */
import type { UiAbility, UiActions, UiItem, UiState, Screen, Panel, Rarity, ItemSlot } from '../../src/core/ui-contracts';
import type { ClassId, PlaceId } from '../../src/core/contracts';
import { createUi, defaultUiState, showFatalError } from '../../src/ui/index';
import { L, setLang } from '../../src/core/i18n';
import { CLASS_DEFS } from '../../src/data/classes/index';
import { RACE_DEFS } from '../../src/data/races';
import { ITEMS } from '../../src/data/items';
import { PLACES, place } from '../../src/world/layout/layout';
import { QUEST_LIST, NPCS } from '../../src/data/story/index';

const q = new URLSearchParams(location.search), view = q.get('view') ?? 'title', lang = (q.get('lang') ?? 'hu') as 'hu' | 'en';
export const VIEWS = ['loading', 'title', 'characters', 'characters-empty', 'creator', 'multiplayer', 'lobby', 'lobby-arena', 'settings', 'credits', 'hud', 'hud-boss', 'hud-arena', 'pause', 'inventory', 'skills', 'journal', 'map', 'dialogue', 'shop', 'death', 'arenaResult', 'error'];
const STILL: Record<string, string> = { creator: 'night', dialogue: 'dawn', 'hud-boss': 'night', 'hud-arena': 'shore', hud: 'forest', characters: 'night', inventory: 'forest' };
(document.getElementById('still') as HTMLImageElement).src = `./stills/${q.get('still') ?? STILL[view] ?? 'dawn'}.webp`;

const cls = (q.get('class') ?? 'wizard') as ClassId;
const cd = CLASS_DEFS[cls], race = RACE_DEFS.elf;
const acts = new Map(cd.actions.map(a => [a.id, a as unknown as { id: string; name: UiItem['name']; desc: UiItem['name']; icon: string; cost?: number; cooldown?: number }]));
const ids = cd.staffs ? [...Object.values(cd.staffs)[0].abilities, Object.values(cd.staffs)[0].ult] : [...cd.abilities, cd.ult];
const ability = (a: { id: string; name: UiItem['name']; desc: UiItem['name']; icon: string; cost?: number; cooldown?: number }, i: number): UiAbility => ({
  id: a.id, key: `ability${i + 1}`, name: a.name, desc: a.desc, icon: a.icon, cost: a.cost ?? 20, cooldownMax: a.cooldown || 12, cooldown: i === 1 ? (a.cooldown || 12) * 0.6 : i === 5 ? 31 : 0,
  affordable: i !== 2, unlocked: i !== 4, unlockLevel: [1, 2, 4, 6, 10, 1][i], rank: i === 0 ? 2 : 1, maxRank: 3,
});
const abilities = [...ids.map(i => acts.get(i)!).filter(Boolean), race.active as never].map(ability);

const RAR: Rarity[] = ['common', 'fine', 'rare', 'epic', 'legendary'];
const LABEL = { power: L('Erő', 'Power'), armor: L('Páncél', 'Armour'), crit: L('Kritikus esély', 'Critical chance'), fire: L('Tűzsebzés', 'Fire damage'), hp: L('Legnagyobb életerő', 'Maximum health'), res: L('Töltődési gyorsaság', 'Cooldown recovery') };
let n = 0;
const item = (id: string, rarity: Rarity, level: number, equipped = false, count = 1): UiItem => {
  const d = ITEMS.get(id)!; n++;
  const gear = !['consumable', 'quest', 'material'].includes(d.slot);
  return { uid: `i${n}`, defId: id, name: d.name, desc: d.desc, slot: d.slot, rarity, icon: d.icon, level, count, value: Math.round(d.value * (1 + level * 0.4)), classes: d.classes, equipped, usable: d.slot === 'consumable',
    stats: !gear ? [] : [d.slot === 'weapon' ? { label: LABEL.power, value: String(8 + level * 3) } : { label: LABEL.armor, value: String(4 + level * 2) }, ...(rarity === 'common' ? [] : [{ label: LABEL.crit, value: `+${2 + n % 4}%` }]), ...(rarity === 'rare' || rarity === 'epic' || rarity === 'legendary' ? [{ label: LABEL.hp, value: `+${12 + level}` }, { label: LABEL.fire, value: `+${6 + n % 7}%` }] : [])] };
};
const mine = [...ITEMS.values()].filter(d => !d.classes || d.classes.includes(cls)), of = (s: ItemSlot) => mine.filter(d => d.slot === s);
const inventory: UiItem[] = [item(of('weapon')[0].id, 'rare', 7, true), item(of('offhand')[0].id, 'fine', 6, true), item(of('head')[0].id, 'common', 5, true), item(of('chest')[0].id, 'epic', 7, true), item(of('hands')[0].id, 'fine', 6, true), item(of('ring')[0].id, 'rare', 6, true), item(of('amulet')[0].id, 'fine', 4, true)];
let k = 0;
for (const s of ['weapon', 'offhand', 'head', 'chest', 'hands', 'feet', 'ring', 'amulet'] as ItemSlot[]) for (const d of of(s).slice(0, 3)) inventory.push(item(d.id, d.rarity ?? RAR[k++ % 5], 5 + (k % 5)));
for (const s of ['consumable', 'material', 'quest'] as ItemSlot[]) for (const d of of(s).slice(0, 5)) inventory.push(item(d.id, 'common', 1, false, s === 'quest' ? 1 : 3 + (k++ % 9)));
const shopStock = [...of('weapon'), ...of('chest'), ...of('ring'), ...of('consumable')].slice(0, 11).map((d, i) => { const it = item(d.id, RAR[i % 4], 7 + (i % 3)); return { ...it, price: it.value * 3 }; });

const quests: UiState['quests'] = QUEST_LIST.slice(0, 7).map((d, i) => ({
  id: d.id, name: d.name, desc: d.desc, main: d.main, state: i === 0 ? 'done' : 'active', tracked: i === 1,
  objectives: d.objectives.slice(0, 4).map((o, j) => ({ text: o.text, total: o.count, count: i === 0 || j === 0 ? o.count : Math.min(1, o.count - 1), done: i === 0 || j === 0 })),
  rewards: { xp: d.rewards.xp, gold: d.rewards.gold, items: (d.rewards.items ?? []).slice(0, 2).map(r => { const it = r.id[0] === '*' ? mine.find(m => m.slot === r.id.slice(1))! : ITEMS.get(r.id)!; return { name: it.name, rarity: r.rarity ?? 'common' as Rarity, icon: it.icon }; }) },
}));
const places: UiState['places'] = PLACES.map(p => ({ id: p.id, name: p.name, x: p.x, z: p.z, discovered: !['crypt', 'arena', 'caerVael'].includes(p.id) }));
const at = (id: PlaceId) => place(id);
const pins: UiState['pins'] = [
  { id: 'me', kind: 'self', x: at('mereford').x - 60, z: at('mereford').z - 40, yaw: 2.4 },
  { id: 'a1', kind: 'ally', x: at('mereford').x + 35, z: at('mereford').z - 70, label: L('Borka', 'Borka') },
  { id: 'q1', kind: 'quest', x: at('whisperwood').x + 40, z: at('whisperwood').z - 60, label: quests[1].name },
  { id: 's1', kind: 'shop', x: at('mereford').x + 25, z: at('mereford').z + 20 },
  { id: 'e1', kind: 'enemy', x: at('mereford').x - 95, z: at('mereford').z - 65 }, { id: 'n1', kind: 'npc', x: at('mereford').x - 30, z: at('mereford').z - 15 },
];
const look = { race: 'elf' as const, body: 'feminine' as const, skin: 1, face: 0, hair: 2, hairColor: 3, beard: 0, eyes: 1, dye: 0 };
const player = (name: string, classId: ClassId, i: number, team: 0 | 1 | 2 = 0) => ({ id: `p${i}`, name, classId, level: 7 + i, hp: [210, 96, 0, 144][i], hpMax: [240, 180, 160, 150][i], host: i === 0, self: i === 0, ready: i < 3, ping: [0, 14, 38, 126][i], team, alive: i !== 2 });
const party = (arena: boolean) => [player('Ilvarenna', cls, 0, arena ? 1 : 0), player('Borka', 'warrior', 1, arena ? 2 : 0), player('Szélkergető Benedek', 'ranger', 2, arena ? 1 : 0), player('Mirtill', 'rogue', 3, arena ? 2 : 0)];
const npc = [...NPCS.values()].find(d => d.id === 'hesper') ?? [...NPCS.values()][0], node = [...NPCS.values()].flatMap(d => Object.values(d.nodes)).sort((a, b) => b.text.hu.length - a.text.hu.length)[q.has('short') ? 200 : 0];

const s = defaultUiState();
s.settings.lang = lang; s.settings.uiScale = Number(q.get('scale') ?? 1); s.settings.reducedMotion = q.has('reduced');
Object.assign(s, { quests, inventory, places, pins, skillPoints: 2 });
s.profiles = view === 'characters-empty' ? [] : [
  { id: 'a', name: 'Ilvarenna', classId: cls, appearance: look, level: 9, place: L('Suttogó-erdő', 'Whisperwood'), playedSeconds: 40260 },
  { id: 'b', name: 'Tölgyvári Bodor', classId: 'warrior', appearance: { ...look, race: 'dwarf', body: 'masculine' }, level: 3, place: L('Mereford', 'Mereford'), playedSeconds: 5400 },
  { id: 'c', name: 'Pipa', classId: 'rogue', appearance: { ...look, race: 'halfling' }, level: 1, place: L('Mereford', 'Mereford'), playedSeconds: 340 }];
s.loading = { progress: Number(q.get('p') ?? 0.62), label: L('A tó felszínének kisimítása', 'Smoothing the surface of the lake') };
Object.assign(s.hud, { hp: 168, hpMax: 240, mana: 92, manaMax: 140, stamina: 74, staminaMax: 100, resource: cd.resource.id, level: 9, xp: 640, xpMax: 1100, gold: 1284, potions: 3, abilities,
  buffs: [{ id: 'b1', icon: 'status/regen', name: L('Gyógyulás', 'Regeneration'), seconds: 8, bad: false }, { id: 'b2', icon: 'status/burn', name: L('Égés', 'Burning'), seconds: 3, bad: true }],
  crosshair: 'magic', heading: 2.4, time: 19.4, place: L('Suttogó-erdő', 'Whisperwood'), fps: 61 });
s.stats = [['Erő', 'Power', '34'], ['Páncél', 'Armour', '58'], ['Életerő', 'Health', '240'], ['Mana', 'Mana', '140'], ['Kritikus esély', 'Critical chance', '12%'], ['Kritikus sebzés', 'Critical damage', '165%'], ['Töltődési gyorsaság', 'Cooldown recovery', '8%'], ['Mozgási sebesség', 'Movement speed', '104%'], ['Tűzsebzés', 'Fire damage', '+18%'], ['Fagysebzés', 'Frost damage', '+4%']].map(([hu, en, value]) => ({ label: L(hu, en), value, hint: L('Minden támadásod és varázslatod sebzését növeli.', 'Raises the damage of every attack and spell.') }));
const rank: Record<string, number> = {}; cd.talents.forEach(d => { if (d.row === 0) rank[d.id] = d.maxRank; else if (d.row === 1 && d.col % 2 === 0) rank[d.id] = 1; });
s.talents = cd.talents.map(d => ({ id: d.id, name: d.name, desc: d.desc, icon: d.icon, rank: rank[d.id] ?? 0, maxRank: d.maxRank, requires: d.requires, col: d.col, row: d.row, available: (rank[d.id] ?? 0) < d.maxRank && d.requires.every(r => (rank[r] ?? 0) > 0) }));
s.dialogue = { speaker: npc.name, portrait: npc.portrait, text: node.text as never, choices: [
  { id: '1', text: L('Mit hallottál azon az éjszakán?', 'What did you hear that night?'), kind: 'talk' }, { id: '2', text: L('Megkeresem a harangozót.', 'I will find the bell-ringer.'), kind: 'quest' },
  { id: '3', text: L('Mutasd, mid van eladó.', 'Show me what you sell.'), kind: 'shop' }, { id: '4', text: L('Később visszajövök.', 'I will come back later.'), kind: 'leave' }] };
s.shop = { name: L('Brannoc kovácsműhelye', 'Brannoc’s Smithy'), items: shopStock };

const screens: Screen[] = ['loading', 'title', 'characters', 'creator', 'multiplayer', 'lobby', 'settings', 'credits'];
const base = view.split('-')[0];
if ((screens as string[]).includes(base)) s.screen = base as Screen;
else { s.screen = 'game'; if (base !== 'hud') s.panel = base as Panel; }
if (base === 'lobby') { const arena = view.endsWith('arena'); s.room = { code: '483 916'.replace(' ', ''), status: 'hosting', error: null, mode: arena ? 'arena' : 'coop' }; s.party = party(arena); }
if (view === 'multiplayer' && q.has('fail')) s.room = { ...s.room, status: 'error', error: L('Nem található szoba ezzel a kóddal. Ellenőrizd, hogy ugyanazon a hálózaton vagytok-e.', 'No room was found with this code. Check that you are on the same network.') };
if (base === 'hud') s.party = party(false);
if (view === 'hud') { s.hud.target = { name: L('Ködszőrű farkas', 'Mistfur Wolf'), level: 8, hp: 62, hpMax: 110, elite: false }; s.hud.interact = { key: 'E', text: L('Felveszed a gyógyfüvet', 'Pick up the healing herb') }; }
if (view === 'hud-boss') { s.hud.boss = { name: L('Hesper, a Harangozó', 'Hesper, the Bell-Ringer'), title: L('Aki negyven éve nem aludt', 'Who has not slept for forty years'), hp: 6400, hpMax: 9800, phase: 2, phases: 3 }; s.hud.hp = 42; s.hud.inCombat = true; s.hud.charge = 0.7; s.hud.lockedOn = true; s.party = party(false).slice(0, 2); }
if (view === 'hud-arena' || view === 'arenaResult') { s.arena = { active: true, round: 3, scores: [2, 1], seconds: 74, phase: view === 'hud-arena' ? 'fight' : 'end', winner: view === 'arenaResult' ? 1 : 0 }; s.party = party(true); s.quests = []; }

setLang(lang);
const log = (name: string) => (...a: unknown[]) => { if (name !== 'sound' && name !== 'rotatePreview') console.info('[action]', name, ...a); };
const actions = new Proxy({} as UiActions, { get: (_, name: string) => name === 'navigate' ? (x: Screen) => ui?.patch({ screen: x }) : name === 'openPanel' ? (x: Panel) => ui?.patch({ panel: x }) : name === 'setSettings' ? (x: object) => ui?.patch({ settings: x }) : log(name) });
const root = document.getElementById('app')!;
const ui = view === 'error' ? (showFatalError(root, { kind: 'webgl', detail: 'WebGL2: context creation failed' }), null) : createUi(root, actions, s);
Object.assign(window, { ui, VIEWS, AB: abilities });
if (ui && base === 'hud') {
  ui.toast({ kind: 'item', item: { name: L('Gyógyfű', 'Healing Herb'), rarity: 'common', icon: 'item/herb' }, count: 3 });
  ui.toast({ kind: 'item', item: inventory[3], count: 1 });
  ui.toast({ kind: 'info', text: L('A játék elmentve.', 'Game saved.') });
  if (view === 'hud') { ui.toast({ kind: 'place', name: L('Suttogó-erdő', 'Whisperwood') }); ui.chat('Borka', lang === 'hu' ? 'Balról megkerülöm őket.' : 'I will go around on the left.'); }
  if (view === 'hud-boss') ui.subtitle(L('Hesper', 'Hesper'), L('Ne ébreszd fel őket. Ők legalább hallják még a gyermeküket.', 'Do not wake them. At least they can still hear their children.'), 60);
  setTimeout(() => { const f = (x: number, y: number, a: string, c: Parameters<typeof ui.floatText>[3]) => ui.floatText(innerWidth * x, innerHeight * y, a, c); f(.52, .38, '37', 'damage'); f(.56, .34, '112', 'crit'); f(.46, .56, '+24', 'heal'); f(.42, .6, '18', 'taken'); }, 500);
}
// ?notes shows short messages on any screen.
if (ui && q.has('notes')) { ui.toast({ kind: 'info', text: L('Béla belépett a szobába.', 'Béla entered the room.') }); ui.toast({ kind: 'warn', text: L('Még nem mindenki áll készen.', 'Not everyone is ready yet.') }); }
// ?tab=n opens the nth tab, ?click=css presses something, both for screenshots of states.
setTimeout(() => {
  if (q.has('tab')) (document.querySelectorAll('[role=tab]')[Number(q.get('tab'))] as HTMLElement | undefined)?.click();
  setTimeout(() => { if (q.has('click')) (document.querySelector(q.get('click')!) as HTMLElement | null)?.click(); }, 150);
}, 200);
