/** What stands, lies and lurks in the world: things to touch, groups of enemies, shops, travel points. */
import type { PlaceId } from '../core/contracts';
import type { InteractDef, ShopDef, SpawnDef } from './defs';
import { T } from './defs';
import { spot, SPOTS, type SpotId } from './spots';
import { active, all, any, did, done, flag, not, now } from './story/dsl';

/** Fast travel: the waystone of each place and where it lets you out. */
export const TRAVEL: { place: PlaceId; id: string; spot: SpotId }[] = [
  { place: 'mereford', id: 'way_mereford', spot: 'respawn_mereford' },
  { place: 'whisperwood', id: 'way_whisperwood', spot: 'shrine_forest' },
  { place: 'caerVael', id: 'way_caerVael', spot: 'shrine_ruins' },
  { place: 'banditCamp', id: 'way_banditCamp', spot: 'shrine_camp' },
  { place: 'castle', id: 'way_castle', spot: 'shrine_castle' },
  { place: 'crypt', id: 'way_crypt', spot: 'shrine_crypt' },
  { place: 'arena', id: 'way_arena', spot: 'shrine_arena' },
];

const chest = (id: string, s: SpotId, tier: number, prop?: string): InteractDef => ({ id, kind: 'chest', spot: spot(s), text: T('Láda kinyitása', 'Open chest'), tier, prop, hold: 0.5 });
const lore = (id: SpotId & string): InteractDef => ({ id, kind: 'lore', spot: spot(id), text: T('Elolvasás', 'Read'), lore: id, repeat: true });

export const INTERACTS: InteractDef[] = [
  ...TRAVEL.map((t): InteractDef => ({ id: t.id, kind: 'travel', spot: spot(t.spot), text: T('Pihenés az útkőnél', 'Rest at the waystone'), repeat: true, radius: 3, hold: 0.6, effects: [{ do: 'heal' }] })),
  chest('chest_mereford', 'chest_mereford', 1, 'chest_01'), chest('chest_shore', 'chest_shore', 1, 'chest_02'), chest('chest_forest', 'chest_forest', 1, 'chest_03'),
  chest('chest_ruins', 'chest_ruins', 2, 'chest_04'), chest('chest_camp', 'chest_camp', 2, 'chest_05'), chest('chest_castle', 'chest_castle', 2, 'chest_06'),
  chest('chest_treasury', 'chest_treasury', 3, 'chest_07'), chest('chest_crypt', 'chest_crypt', 3, 'chest_08'),
  lore('lore_1'), lore('lore_2'), lore('lore_3'), lore('lore_4'), lore('lore_5'), lore('lore_6'), lore('lore_7'), lore('lore_8'), lore('lore_9'), lore('lore_10'),

  // chapter three
  ...(['lamp_1', 'lamp_2', 'lamp_3'] as const).map((id): InteractDef => ({ id, kind: 'object', spot: spot(id), text: T('Mécses meggyújtása', 'Light the lamp'), show: any(active('m3'), done('m3')), if: now('m3_lamps'), prop: id, hold: 0.9, effects: [{ do: 'sfx', id: 'fire_ignite' }] })),
  // chapter four
  ...([['stone_1', 'fa', 'wood'], ['stone_2', 'kő', 'stone'], ['stone_3', 'víz', 'water'], ['stone_4', 'csend', 'silence']] as const).map(([id, hu, en]): InteractDef => ({
    id, kind: 'object', spot: spot(id), text: T(`A kő megszólítása: „${hu}”`, `Address the stone: “${en}”`), if: now('m4_stones'), repeat: true, prop: id, hold: 0.4, radius: 3 })),
  { id: 'seal_ruins', kind: 'object', spot: spot('seal_ruins'), text: T('A kőpecsét felvétele', 'Take the stone seal'), show: now('m4_seal'), prop: 'seal_ruins', hold: 0.8, effects: [{ do: 'sfx', id: 'seal_obtain' }] },
  // chapter six
  { id: 'castle_gate', kind: 'door', spot: spot('castle_gate'), text: T('A kapu kinyitása a három pecséttel', 'Open the gate with the three seals'), show: not(flag('gate_open')), if: now('m6_gate'), radius: 5, prop: 'castle_gate', hold: 1.2,
    deny: T('Három mélyedés a kapuban: fa, kő, vas. Mind a három üres.', 'Three hollows in the gate: wood, stone, iron. All three are empty.'),
    effects: [{ do: 'flag', id: 'gate_open' }, { do: 'prop', id: 'castle_gate', state: 'open' }, { do: 'sfx', id: 'gate_open' }, { do: 'cinematic', id: 'castle_gate' }] },
  { id: 'confession', kind: 'object', spot: spot('confession'), text: T('A király levele', 'The king’s letter'), if: now('m6_letter'), show: any(now('m6_letter'), did('m6_letter')), hold: 0.6, effects: [
    { do: 'item', id: 'q_confession' }, { do: 'sfx', id: 'page_turn' },
    { do: 'say', who: 'aldric', seconds: 9, text: T('„Nem Iselde szólt hozzám. Mire megértettem, az egész város ásott. A kutat csak a tó zárhatja le. Húzzátok meg a harangot tízkor. Két óra elég. Én lemegyek, és tartom, ameddig tartani kell.”',
      '“It was not Iselde who spoke to me. By the time I understood, the whole city was digging. Only the lake can close the well. Ring the bell at ten. Two hours will be enough. I am going down, and I will hold it for as long as it must be held.”') }] },
  // chapter seven
  { id: 'crypt_door', kind: 'door', spot: spot('crypt_door'), text: T('Lemenni az Elsüllyedt Kriptába', 'Descend into the Sunken Crypt'), if: any(active('m7'), done('m7')), repeat: true, radius: 4, prop: 'crypt_door', hold: 0.8,
    deny: T('Az ajtó hideg és nedves. Belülről zárták be, és kívülről is.', 'The door is cold and wet. It was locked from the inside, and from the outside as well.'),
    effects: [{ do: 'flag', id: 'crypt_open' }, { do: 'prop', id: 'crypt_door', state: 'open' }, { do: 'sfx', id: 'stone_door' }, { do: 'teleport', to: SPOTS.crypt_in }] },
  { id: 'crypt_exit', kind: 'door', spot: spot('crypt_exit'), text: T('Vissza a napvilágra', 'Back to daylight'), repeat: true, radius: 3.5, hold: 0.5, effects: [{ do: 'teleport', to: SPOTS.shrine_crypt }] },
  { id: 'candle_1', kind: 'object', spot: spot('candle_1'), text: T('Gyertya meggyújtása', 'Light the candle'), if: now('m7_candles'), show: any(active('m7'), done('m7')), prop: 'candle_1', hold: 0.9, effects: [{ do: 'sfx', id: 'fire_ignite' },
    { do: 'say', who: 'voice', seconds: 5.5, text: T('Milyen messziről jöttél. Ülj le. Vártalak. Emlékszel még, hogyan szoktam kimondani a nevedet?', 'You have come such a long way. Sit down. I waited for you. Do you still remember how I used to say your name?') }] },
  { id: 'candle_2', kind: 'object', spot: spot('candle_2'), text: T('Gyertya meggyújtása', 'Light the candle'), if: now('m7_candles'), show: any(active('m7'), done('m7')), prop: 'candle_2', hold: 0.9, effects: [{ do: 'sfx', id: 'fire_ignite' },
    { do: 'say', who: 'voice', seconds: 5.5, text: T('Oltsd el, kérlek. A fényben nem látlak. Fáradt vagy. Elég volt már másokért. Most az egyszer legyél csak az enyém.', 'Put it out, please. I cannot see you in the light. You are tired. You have done enough for others. Just this once, be only mine.') }] },
  { id: 'candle_3', kind: 'object', spot: spot('candle_3'), text: T('Gyertya meggyújtása', 'Light the candle'), if: now('m7_candles'), show: any(active('m7'), done('m7')), prop: 'candle_3', hold: 0.9, effects: [{ do: 'sfx', id: 'fire_ignite' },
    { do: 'say', who: 'voice', seconds: 5.5, text: T('Jó. Akkor menj be hozzá. Kérdezd meg, mit adott nekem a királyod. Kérdezd meg, hányszor.', 'Very well. Then go in to him. Ask what your king has given me. Ask how many times.') }] },
  // side quests
  ...([1, 2, 3, 4, 5] as const).map((n): InteractDef => ({ id: `keepsake_${n}`, kind: 'object', spot: spot(`keepsake_${n}`), text: [T('Egy kulcs a hordalékban', 'A key among the driftwood'), T('Egy szemüveg, még ép', 'A pair of spectacles, unbroken'), T('Egy fasíp', 'A wooden whistle'), T('Egy gyűszű, zöldre oxidálva', 'A thimble gone green'), T('Egy játékkocsi, három kerékkel', 'A toy cart with three wheels')][n - 1]!, show: now('s1_find'), hold: 0.5, effects: [{ do: 'item', id: 'q_keepsake' }, { do: 'sfx', id: 'item_pickup' }] })),
  ...(['egg_1', 'egg_2', 'egg_3'] as const).map((id): InteractDef => ({ id, kind: 'object', spot: spot(id), text: T('Petezsák felgyújtása', 'Burn the egg sac'), show: now('s3_eggs'), hold: 1.1, prop: id, effects: [{ do: 'sfx', id: 'fire_ignite' }] })),
  ...(['rubbing_1', 'rubbing_2', 'rubbing_3', 'rubbing_4'] as const).map((id): InteractDef => ({ id, kind: 'object', spot: spot(id), text: T('Lenyomat készítése', 'Take a rubbing'), show: now('s4_rub'), hold: 1.4, effects: [{ do: 'item', id: 'q_rubbing' }, { do: 'spawn', group: `s4_${id}` }] })),
];
export const INTERACT = new Map(INTERACTS.map((i) => [i.id, i]));
/** Order in which the standing stones want to be addressed. */
export const STONE_ORDER = ['stone_1', 'stone_2', 'stone_3', 'stone_4'];

const G = (id: string, s: SpawnDef['spot'], level: number, units: SpawnDef['units'], more: Partial<SpawnDef> = {}): SpawnDef => ({ id, spot: s, level, units, radius: 6, respawn: 240, ...more });
const at = (place: PlaceId, dx: number, dz: number, interior = false): SpawnDef['spot'] => ({ place, dx, dz, interior });
const u = (def: string, n: number, perPlayer = 0) => ({ def, n, perPlayer });

/** Groups that exist on their own. Quest groups below appear when a quest asks for them. */
export const SPAWNS: SpawnDef[] = [
  // around Mereford, levels 1 to 3
  G('farm_wolves', at('mereford', -108, -52), 1, [u('wolf', 2)], { patrol: 14 }),
  G('road_wolves', at('mereford', -52, -122), 2, [u('wolf', 3)], { patrol: 16 }),
  G('shore_south', at('lake', -128, 158), 2, [u('drowned', 2, 0.5)], { show: { night: true }, radius: 8 }),
  G('shore_west', at('lake', -184, -46), 3, [u('drowned', 3, 0.5)], { show: { night: true }, radius: 8 }),
  // Whisperwood, 3 to 5
  G('wood_edge', at('whisperwood', 62, 34), 3, [u('wolf', 3)], { patrol: 18 }),
  G('wood_north', at('whisperwood', 22, -72), 3, [u('wolf', 3), u('direwolf', 1)], { patrol: 18 }),
  G('wood_west', at('whisperwood', -46, 8), 4, [u('spider', 3)], { ambush: 6 }),
  G('wood_deep', at('whisperwood', -84, 26), 4, [u('spider', 3, 0.5)], { ambush: 6, respawn: 150 }),
  G('wood_nest', at('whisperwood', -66, 60), 4, [u('spider', 3)], { ambush: 6, respawn: 150 }),
  G('wood_stream', at('whisperwood', -30, -92), 4, [u('direwolf', 1), u('wolf', 2)], { patrol: 20 }),
  // southern road and the camp, 4 to 6
  G('road_bandits1', at('lake', -96, 232), 4, [u('bandit', 2, 0.5), u('banditArcher', 1)], { radius: 5 }),
  G('road_bandits2', at('lake', 58, 246), 4, [u('bandit', 2, 0.5), u('banditArcher', 1)], { radius: 5 }),
  G('shore_east', at('lake', 184, 40), 5, [u('drowned', 3, 0.5)], { radius: 8 }),
  G('camp_gate', spot('camp_gate'), 5, [u('bandit', 2, 0.5)], { radius: 4 }),
  G('camp_yard', at('banditCamp', -8, 6), 5, [u('bandit', 3, 0.5), u('banditArcher', 1)], { radius: 8 }),
  G('camp_north', at('banditCamp', 6, -24), 5, [u('bandit', 1, 0.5), u('banditArcher', 2)], { radius: 6 }),
  // the eastern hills, 6 to 8
  G('hill_wolves', at('caerVael', -40, 170), 6, [u('direwolf', 1), u('wolf', 3)], { patrol: 20 }),
  G('ruin_south', at('caerVael', -22, 48), 6, [u('wraith', 2, 0.5)]),
  G('ruin_east', at('caerVael', 44, 8), 6, [u('wraith', 2, 0.5)]),
  G('ruin_north', at('caerVael', 4, -58), 7, [u('wraith', 1), u('golem', 1)]),
  G('crypt_road', at('crypt', 48, 128), 8, [u('drowned', 3, 0.5), u('wraith', 1)]),
  G('crypt_mouth', at('crypt', 2, 26), 9, [u('drowned', 2, 0.5), u('drownedKnight', 1)], { radius: 7 }),
  // the castle, 7 to 9; its people only stir once the gate is open
  G('bridge', at('castle', -98, 34), 7, [u('drowned', 3, 0.5)], { radius: 5 }),
  G('court_1', spot('castle_court'), 8, [u('drownedKnight', 1), u('drowned', 2, 0.5)], { show: flag('gate_open'), radius: 7 }),
  G('court_2', at('castle', 24, 18), 8, [u('drownedKnight', 1), u('drowned', 2)], { show: flag('gate_open'), radius: 7 }),
  G('court_3', at('castle', 26, -22), 8, [u('drownedKnight', 1), u('wraith', 1, 0.5)], { show: flag('gate_open'), radius: 6 }),
  // below
  G('crypt_1', spot('crypt_hall'), 9, [u('drowned', 4, 1)], { radius: 7, respawn: 600 }),
  G('crypt_2', spot('candle_3'), 9, [u('drownedKnight', 1), u('wraith', 1, 0.5)], { radius: 6, respawn: 600 }),

  // ------------------------------------------------------------ quest groups
  G('m1_drowned', spot('shore_night'), 1, [u('drowned', 3, 1)], { respawn: 0, show: now('m1_fight'), radius: 5, leash: 60, ambush: 30, dmg: 0.6 }),
  G('m3_wolf', spot('den_wolf'), 4, [u('grayfather', 1), u('wolf', 2, 1)], { respawn: 0, show: now('m3_wolf'), leash: 50 }),
  G('m4_golem', spot('golem_ring'), 7, [u('wardenGolem', 1)], { respawn: 0, show: now('m4_golem'), radius: 0, leash: 48 }),
  G('m5_maren', spot('maren'), 6, [u('maren', 1), u('bandit', 0, 1)], { respawn: 0, show: now('m5_maren'), radius: 2, leash: 45 }),
  G('m7_hollis', spot('crypt_guard'), 9, [u('gatekeeper', 1)], { respawn: 0, show: now('m7_hollis'), radius: 0, leash: 40 }),
  G('m8_king', spot('king'), 10, [u('drownedKing', 1)], { respawn: 0, show: now('m8_king'), radius: 0, leash: 80 }),
  G('s2_thief', spot('boot_thief'), 4, [u('bandit', 1), u('bandit', 1, 0.5), u('banditArcher', 1)], { respawn: 0, show: now('s2_thief'), radius: 4 }),
  G('s3_mother', spot('den_spider'), 5, [u('matriarch', 1), u('spider', 2, 1)], { respawn: 0, show: now('s3_mother'), radius: 3, leash: 45 }),
  G('s5_w1', spot('arena_center'), 5, [u('bandit', 3), u('banditArcher', 1, 0.5)], { respawn: 0, show: now('s5_w1'), radius: 8, leash: 60, ambush: 40 }),
  G('s5_w2', spot('arena_center'), 5, [u('wolf', 3, 0.5), u('direwolf', 1)], { respawn: 0, show: now('s5_w2'), radius: 10, leash: 60, ambush: 40 }),
  G('s5_w3', spot('arena_center'), 6, [u('golem', 1)], { respawn: 0, show: now('s5_w3'), radius: 0, leash: 60, ambush: 40 }),
  ...(['rubbing_1', 'rubbing_2', 'rubbing_3', 'rubbing_4'] as const).map((id) => G(`s4_${id}`, spot(id), 6, [u('wraith', 2, 0.5)], { respawn: 0, show: all(active('s_stones'), not(done('s_stones'))), radius: 6, ambush: 30 })),
  G('stone_wraiths', spot('golem_ring'), 6, [u('wraith', 2, 0.5)], { respawn: 0, show: now('m4_stones'), radius: 9, ambush: 40 }),
];
export const SPAWN = new Map(SPAWNS.map((s) => [s.id, s]));
/** Groups that must be asked for (by a quest or an effect); all others appear by themselves. */
export const QUEST_SPAWNS = new Set(SPAWNS.filter((s) => s.respawn === 0).map((s) => s.id));

/** A quest item that drops from the last enemy of a group. */
export const GROUP_LOOT: Record<string, string> = { s2_thief: 'q_boot' };

export const SHOPS: Record<string, ShopDef> = {
  general: { id: 'general', name: T('Pipkin válogatott árui', 'Pipkin’s Selected Wares'), buys: true, stock: [
    { item: 'potion_health' }, { item: 'potion_focus' }, { item: 'fish_smoked' }, { item: 'iron_scrap' },
    { gen: 'weapon', rarity: 'fine' }, { gen: 'offhand', rarity: 'fine' }, { gen: 'head', rarity: 'common' }, { gen: 'chest', rarity: 'fine' }, { gen: 'hands', rarity: 'common' }, { gen: 'feet', rarity: 'fine' }, { gen: 'ring', rarity: 'fine' }, { gen: 'amulet', rarity: 'rare' }] },
  inn: { id: 'inn', name: T('A Száraz Csizma kamrája', 'Pantry of the Dry Boot'), buys: false, stock: [{ item: 'fish_smoked' }, { item: 'potion_health', markup: 1.2 }] },
  healer: { id: 'healer', name: T('Amabel nővér polca', 'Sister Amabel’s Shelf'), buys: false, stock: [{ item: 'potion_health', markup: 0.85 }, { item: 'potion_focus', markup: 0.85 }, { item: 'tonic_iron' }] },
  smith: { id: 'smith', name: T('Brannoc kovácsműhelye', 'Brannoc’s Forge'), buys: true, upgrades: true, stock: [{ item: 'iron_scrap' }, { gen: 'weapon', rarity: 'rare' }] },
  arena: { id: 'arena', name: T('Gorrim díjai', 'Gorrim’s Prizes'), buys: false, stock: [{ item: 'tonic_iron' }, { gen: 'ring', rarity: 'epic', markup: 1.4 }, { gen: 'weapon', rarity: 'epic', markup: 1.4 }, { gen: 'chest', rarity: 'epic', markup: 1.4 }] },
};

/** World props that follow from a player's flags, restored when a saved game is loaded. */
export const FLAG_PROPS: { flag: string; prop: string; state: 'open' | 'active' }[] = [
  { flag: 'gate_open', prop: 'castle_gate', state: 'open' }, { flag: 'crypt_open', prop: 'crypt_door', state: 'open' }, { flag: 'ending_bell', prop: 'bell', state: 'active' },
];
/** Closed doors that block the way until their prop opens: half width, half height, half depth. */
export const GATES: { prop: string; /** Opens together with this one. */ after?: string; spot: SpotId; size: [number, number, number] }[] = [
  { prop: 'castle_gate', spot: 'castle_gate', size: [3.2, 4, 0.5] }, { prop: 'castle_postern', after: 'castle_gate', spot: 'castle_postern', size: [1.8, 4, 0.4] },
];
