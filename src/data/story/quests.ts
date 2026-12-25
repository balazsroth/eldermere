/**
 * Quests. The main line has eight chapters; 3, 4 and 5 can be done in any order.
 * What really happened (nobody says it out loud before chapter six): the king ordered the bell to be rung so that
 * people could leave before he drowned the well. The ringer, Hesper, heard her dead son ask her not to wake him.
 * The bell that rings now is that same warning, forty years late. It is the voice that lures; the bell wakes.
 */
import type { ObjectiveDef, QuestDef } from '../defs';
import { T } from '../defs';
import { spot } from '../spots';

const O = (o: Partial<ObjectiveDef> & Pick<ObjectiveDef, 'id' | 'text' | 'kind' | 'target'>): ObjectiveDef => ({ count: 1, ...o });

export const QUEST_LIST: QuestDef[] = [
  // ================================================================= I
  {
    id: 'm1', main: true, chapter: 1, level: 1, auto: true,
    name: T('I. Éjféli harang', 'I. The Midnight Bell'),
    desc: T('Későn értél Merefordba. A csónakos szerint ilyenkor senki nem száll partra, mert ilyenkor szól a harang. A tó közepén nincs harang. Negyven éve nincs ott semmi, csak víz.',
      'You reached Mereford late. The ferryman says nobody lands at this hour, because this is when the bell rings. There is no bell in the middle of the lake. For forty years there has been nothing there but water.'),
    epilogue: T('Egy Corin nevű fiú a tóba indult, és nem ébren. A kongás alatt megállt, mintha felébresztették volna. Kihúztad. Mások nem voltak ilyen szerencsések.',
      'A boy named Corin walked into the lake, and not awake. While the bell tolled he stopped, as if someone had woken him. You pulled him out. Others were not so lucky.'),
    objectives: [
      O({ id: 'm1_tobin', kind: 'talk', target: ['tobin'], at: spot('npc_tobin'), text: T('Beszélj Tobinnal, a csónakossal', 'Speak with Tobin the ferryman') }),
      O({ id: 'm1_shore', kind: 'reach', target: ['shore_night'], radius: 14, after: ['m1_tobin'], at: spot('shore_night'), text: T('Menj a hang után a partra', 'Follow the sound to the shore'),
        onDone: [{ do: 'spawn', group: 'm1_drowned' }, { do: 'say', who: 'nell', seconds: 4.5, text: T('Corin! Corin, állj meg! Nem hall engem. Már akkor is ment, amikor még nem szólt a harang!', 'Corin! Corin, stop! He can’t hear me. He was already walking before the bell even rang!') }] }),
      O({ id: 'm1_fight', kind: 'kill', target: ['drowned'], group: 'm1_drowned', count: 3, after: ['m1_shore'], spawn: 'm1_drowned', at: spot('shore_night'), text: T('Védd meg Corint a vízből kilépő alakoktól', 'Protect Corin from the figures rising out of the water') }),
      O({ id: 'm1_corin', kind: 'talk', target: ['corin'], after: ['m1_fight'], at: spot('npc_corin'), text: T('Nézd meg, él-e a fiú', 'See whether the boy is alive') }),
      O({ id: 'm1_hesper', kind: 'talk', target: ['hesper'], after: ['m1_corin'], at: spot('npc_hesper'), text: T('Keresd meg Hespert, a falu vénjét', 'Find Hesper, the village elder') }),
    ],
    rewards: { xp: 90, gold: 25, items: [{ id: '*weapon', rarity: 'fine' }, { id: 'potion_health' }, { id: 'potion_health' }] },
  },
  // ================================================================= II
  {
    id: 'm2', main: true, chapter: 2, level: 2, auto: true, requires: { quest: 'm1', state: 'done' },
    name: T('II. Akik hallják', 'II. Those Who Hear'),
    desc: T('Hesper arra kért, kérdezd ki a falut, mert vele már nem beszélnek róla. Három ember tud valamit: aki a szobákat számolja, aki a vízből kihúzottakat ápolja, és aki szerint a vár alapjaival nem volt semmi baj.',
      'Hesper asked you to question the village, since they no longer speak of it with her. Three people know something: the one who counts the rooms, the one who nurses those pulled from the water, and the one who maintains there was nothing wrong with the castle’s foundations.'),
    epilogue: T('Akiket kihúztak, mind azt mondják, valaki a nevükön szólította őket. Mindenkit más, és mindenkit olyasvalaki, aki már nem él. Hesper szerint a király hív. A várat három pecsét zárja, és három őrző vitte el őket.',
      'All who were pulled out say that somebody called them by name. Each heard someone different, and each heard someone dead. Hesper says it is the king who calls. Three seals lock the castle, and three wardens carried them away.'),
    objectives: [
      O({ id: 'm2_odile', kind: 'talk', target: ['odile'], at: spot('npc_odile'), text: T('Kérdezd meg Odile-t az üres szobákról', 'Ask Odile about the empty rooms') }),
      O({ id: 'm2_amabel', kind: 'talk', target: ['amabel'], at: spot('npc_amabel'), text: T('Kérdezd meg Amabel nővért a betegeiről', 'Ask Sister Amabel about her patients') }),
      O({ id: 'm2_brannoc', kind: 'talk', target: ['brannoc'], at: spot('npc_brannoc'), text: T('Kérdezd meg Brannocot a várról', 'Ask Brannoc about the castle') }),
      O({ id: 'm2_hesper', kind: 'talk', target: ['hesper'], after: ['m2_odile', 'm2_amabel', 'm2_brannoc'], at: spot('npc_hesper'), text: T('Mondd el Hespernek, mit tudtál meg', 'Tell Hesper what you have learned') }),
    ],
    rewards: { xp: 120, gold: 40, items: [{ id: '*head', rarity: 'fine' }, { id: '*hands', rarity: 'fine' }] },
  },
  // ================================================================= III
  {
    id: 'm3', main: true, chapter: 3, level: 3, auto: true, requires: { quest: 'm2', state: 'done' },
    name: T('III. Az erdő pecsétje', 'III. The Seal of the Wood'),
    desc: T('Az első őrző, Ilvane, a Suttogó-erdőben él, a szentély mellett. Nem temető, nem templom: ő úgy mondja, vendégszoba, csak a vendég még nem jött meg.',
      'The first warden, Ilvane, lives in the Whisperwood beside the shrine. It is no grave and no temple; she calls it a guest room whose guest has yet to arrive.'),
    epilogue: T('Ilvane egy farkas nyakába akasztotta a pecsétet, mert benne bízott a legjobban. A farkas is meghallotta a hangot. Az őrző szerint a király azt ígérte, harang szól majd, mielőtt a víz jön. Az erdő széléről várta azon az éjszakán. Nem szólt.',
      'Ilvane had hung the seal on a wolf’s neck, since she trusted him most. The wolf heard the voice too. According to the warden the king had promised a bell before the water came. She waited for it that night at the edge of the wood. It never rang.'),
    objectives: [
      O({ id: 'm3_ilvane', kind: 'talk', target: ['ilvane'], at: spot('npc_ilvane'), text: T('Találd meg Ilvane-t a Suttogó-erdő szentélyénél', 'Find Ilvane at the shrine in the Whisperwood') }),
      O({ id: 'm3_lamps', kind: 'interact', target: ['lamp_1', 'lamp_2', 'lamp_3'], count: 3, after: ['m3_ilvane'], at: spot('lamp_1'), text: T('Gyújtsd meg a három erdei mécsest', 'Light the three forest lamps') }),
      O({ id: 'm3_wolf', kind: 'kill', target: ['grayfather'], group: 'm3_wolf', after: ['m3_lamps'], spawn: 'm3_wolf', at: spot('den_wolf'), text: T('Szabadítsd meg az Ősz Apát attól, amit hall', 'Free Greyfather from what he hears') }),
      O({ id: 'm3_return', kind: 'talk', target: ['ilvane'], after: ['m3_wolf'], at: spot('npc_ilvane'), text: T('Térj vissza Ilvane-hez', 'Return to Ilvane') }),
    ],
    rewards: { xp: 260, gold: 60, items: [{ id: 'q_seal_forest' }, { id: '*weapon', rarity: 'fine' }, { id: '*amulet', rarity: 'rare' }] },
  },
  // ================================================================= IV
  {
    id: 'm4', main: true, chapter: 4, level: 6, auto: true, requires: { quest: 'm2', state: 'done' },
    name: T('IV. A romok pecsétje', 'IV. The Seal of the Ruins'),
    desc: T('Caer Vael romjainál a második őrző nem ember volt, hanem kő. Quillon mester hetek óta ott jegyzetel, és azóta nem mer lejönni a saját hátizsákjáért.',
      'At the ruins of Caer Vael the second warden was not a person but a stone. Master Quillon has been taking notes there for weeks and has not dared to climb down for his own rucksack since.'),
    epilogue: T('Az Őrkő négyszáz éve állt, és csak a sorrendet kérte számon. Quillon lefordította a talapzat szövegét: a tó alatt nem eltemettek valamit. Bedugtak valamit.',
      'The Wardstone had stood four hundred years and asked only for the right order. Quillon translated the plinth: nothing was buried beneath the lake. Something was stoppered.'),
    objectives: [
      O({ id: 'm4_quillon', kind: 'talk', target: ['quillon'], at: spot('npc_quillon'), text: T('Beszélj Quillon mesterrel Caer Vaelben', 'Speak with Master Quillon at Caer Vael') }),
      O({ id: 'm4_stones', kind: 'flag', target: ['stones_solved'], after: ['m4_quillon'], at: spot('golem_ring'), text: T('Szólítsd meg a köveket sorban: fa, kő, víz, csend', 'Address the stones in order: wood, stone, water, silence') }),
      O({ id: 'm4_golem', kind: 'kill', target: ['wardenGolem'], group: 'm4_golem', after: ['m4_stones'], spawn: 'm4_golem', at: spot('golem_ring'), text: T('Állj ki az Őrkő ellen', 'Stand against the Wardstone') }),
      O({ id: 'm4_seal', kind: 'interact', target: ['seal_ruins'], after: ['m4_golem'], at: spot('seal_ruins'), text: T('Vedd fel a kőpecsétet', 'Take the stone seal') }),
      O({ id: 'm4_return', kind: 'talk', target: ['quillon'], after: ['m4_seal'], at: spot('npc_quillon'), text: T('Mutasd meg Quillonnak a talapzat feliratát', 'Show Quillon the inscription on the plinth') }),
    ],
    rewards: { xp: 520, gold: 110, items: [{ id: 'q_seal_ruins' }, { id: '*weapon', rarity: 'rare' }, { id: '*feet', rarity: 'fine' }] },
  },
  // ================================================================= V
  {
    id: 'm5', main: true, chapter: 5, level: 5, auto: true, requires: { quest: 'm2', state: 'done' },
    name: T('V. Az elzálogosított pecsét', 'V. The Pawned Seal'),
    desc: T('A harmadik őrző meghalt. A lányát Marennek hívják, és banditavezér lett belőle. A pecsét nála van, és a hírek szerint eladó. A többi is.',
      'The third warden is dead. His daughter is called Maren, and she became a bandit chief. She has the seal, and word has it that it is for sale. So is everything else.'),
    epilogue: T('Maren apja egész életében azt mondta, hogy a király szó nélkül fojtotta vízbe a várost. A lánya erre épített fel mindent. Ha volt parancs a harangra, akkor valaki nem teljesítette.',
      'All his life Maren’s father said that the king drowned the city without a word. His daughter built everything upon that. If there was an order to ring the bell, then somebody did not carry it out.'),
    objectives: [
      O({ id: 'm5_camp', kind: 'reach', target: ['camp_gate'], radius: 16, at: spot('camp_gate'), text: T('Keresd meg a banditák táborát', 'Find the bandit camp') }),
      O({ id: 'm5_guards', kind: 'kill', target: ['bandit', 'banditArcher'], count: 5, after: ['m5_camp'], at: spot('camp_center'), text: T('Juss be a palánkon belülre', 'Get inside the palisade') }),
      O({ id: 'm5_maren', kind: 'kill', target: ['maren'], group: 'm5_maren', after: ['m5_guards'], spawn: 'm5_maren', at: spot('maren'), text: T('Győzd le Veres Marent', 'Defeat Red Maren') }),
      O({ id: 'm5_talk', kind: 'talk', target: ['maren'], after: ['m5_maren'], at: spot('npc_maren'), text: T('Döntsd el, mi legyen Marennel', 'Decide what becomes of Maren') }),
    ],
    rewards: { xp: 420, gold: 90, items: [{ id: 'q_seal_camp' }, { id: '*chest', rarity: 'rare' }, { id: '*ring', rarity: 'fine' }] },
  },
  // ================================================================= VI
  {
    id: 'm6', main: true, chapter: 6, level: 8, auto: true,
    requires: { all: [{ quest: 'm3', state: 'done' }, { quest: 'm4', state: 'done' }, { quest: 'm5', state: 'done' }] },
    name: T('VI. A király levéltára', 'VI. The King’s Archive'),
    desc: T('Megvan a három pecsét. A vár kapuja negyven éve zárva, de a falak mögött esténként még mindig meggyújtja valaki a gyertyákat.',
      'You have the three seals. The castle gate has been shut for forty years, yet behind the walls somebody still lights the candles every evening.'),
    epilogue: T('A parancsot kiadták, aláírták és kézbesítették. Hespernek szólt, a harangozónak. Azon az éjszakán a halott kisfia hangja arra kérte, ne ébressze fel. Négyezer-tizenegy ember aludt tovább.',
      'The order was given, signed and delivered. It was addressed to Hesper, the bell ringer. That night the voice of her dead little boy asked her not to wake him. Four thousand and eleven people slept on.'),
    objectives: [
      O({ id: 'm6_gate', kind: 'interact', target: ['castle_gate'], at: spot('castle_gate'), text: T('Nyisd ki a várkaput a három pecséttel', 'Open the castle gate with the three seals') }),
      O({ id: 'm6_court', kind: 'kill', target: ['drownedKnight'], count: 3, after: ['m6_gate'], at: spot('castle_court'), text: T('Tisztítsd meg az udvart a vízbe fulladt lovagoktól', 'Clear the courtyard of drowned knights') }),
      O({ id: 'm6_osric', kind: 'talk', target: ['osric'], after: ['m6_gate'], at: spot('npc_osric'), text: T('Találd meg, aki a gyertyákat gyújtja', 'Find whoever lights the candles') }),
      O({ id: 'm6_letter', kind: 'interact', target: ['confession'], after: ['m6_osric'], at: spot('confession'), text: T('Olvasd el a király utolsó levelét', 'Read the king’s last letter') }),
      O({ id: 'm6_osric2', kind: 'talk', target: ['osric'], after: ['m6_letter'], at: spot('npc_osric'), text: T('Kérdezd meg Osricot, kinek szólt a parancs', 'Ask Osric to whom the order was addressed') }),
      O({ id: 'm6_hesper', kind: 'talk', target: ['hesper'], after: ['m6_osric2', 'm6_court'], at: spot('npc_hesper'), text: T('Vidd el Hespernek, ami az övé', 'Bring Hesper what is hers') }),
    ],
    rewards: { xp: 800, gold: 180, items: [{ id: 'u_lastcandle' }, { id: '*offhand', rarity: 'rare' }] },
  },
  // ================================================================= VII
  {
    id: 'm7', main: true, chapter: 7, level: 9, auto: true, requires: { quest: 'm6', state: 'done' },
    name: T('VII. Lefelé', 'VII. Downward'),
    desc: T('Az Elsüllyedt Kripta nem sír, hanem kút. Aldric ásatta, egy hang felé, amelyről azt hitte, a felesége. Hesper odaadta a kulcsot. Ami lent beszél, az téged is a neveden fog szólítani.',
      'The Sunken Crypt is not a tomb but a well. Aldric had it dug toward a voice he took for his wife’s. Hesper has given you the key. Whatever speaks down there will call you by name as well.'),
    epilogue: T('Három gyertya, három név, amelyet nem mondtál ki hangosan. A kapuőr negyven éve őrizte a lejáratot, és nem kifelé nézett.',
      'Three candles, and three names you did not say aloud. The gatekeeper had watched the stair for forty years, and he had not been facing outward.'),
    objectives: [
      O({ id: 'm7_door', kind: 'interact', target: ['crypt_door'], at: spot('crypt_door'), text: T('Nyisd ki az Elsüllyedt Kripta ajtaját', 'Open the door of the Sunken Crypt') }),
      O({ id: 'm7_candles', kind: 'interact', target: ['candle_1', 'candle_2', 'candle_3'], count: 3, after: ['m7_door'], at: spot('candle_1'), text: T('Gyújtsd meg a virrasztók három gyertyáját', 'Light the three candles of the vigil') }),
      O({ id: 'm7_hollis', kind: 'kill', target: ['gatekeeper'], group: 'm7_hollis', after: ['m7_door'], spawn: 'm7_hollis', at: spot('crypt_guard'), text: T('Mentsd fel a szolgálat alól Ser Hollist', 'Relieve Ser Hollis of his duty') }),
    ],
    rewards: { xp: 900, gold: 150, items: [{ id: 'potion_health' }, { id: 'potion_health' }, { id: 'potion_health' }, { id: '*weapon', rarity: 'epic' }] },
  },
  // ================================================================= VIII
  {
    id: 'm8', main: true, chapter: 8, level: 10, auto: true, requires: { quest: 'm7', state: 'done' },
    name: T('VIII. A Vízbe Fulladt Király', 'VIII. The Drowned King'),
    desc: T('Aldric negyven éve tartja a fedelet valamin, ami egyre hangosabb. Mindenkitől ugyanazt kérdezi. Előbb-utóbb válaszolnod kell.',
      'For forty years Aldric has held the lid on something that keeps growing louder. He asks everyone the same question. Sooner or later you will have to answer it.'),
    epilogue: T('A tó azóta csak tó. Éjfélkor néhányan még kiállnak a partra, megszokásból, és figyelik, hogy nem történik semmi. Azt mondják, ez a legszebb része a napnak.',
      'Since then the lake is only a lake. At midnight a few still go down to the shore, out of habit, to watch nothing happen. They say it is the best part of the day.'),
    objectives: [
      O({ id: 'm8_king', kind: 'kill', target: ['drownedKing'], group: 'm8_king', spawn: 'm8_king', at: spot('king'), text: T('Állj a Vízbe Fulladt Király elé', 'Stand before the Drowned King') }),
      O({ id: 'm8_answer', kind: 'talk', target: ['aldric'], after: ['m8_king'], at: spot('king'), text: T('Válaszolj Aldric kérdésére', 'Answer Aldric’s question') }),
      O({ id: 'm8_bell', kind: 'flag', target: ['ending_chosen'], after: ['m8_answer'], at: spot('bell'), text: T('Dönts a harangról', 'Decide about the bell') }),
      O({ id: 'm8_home', kind: 'talk', target: ['nell'], after: ['m8_bell'], at: spot('npc_nell'), text: T('Menj haza Merefordba. Nell vár a mólón', 'Go home to Mereford. Nell is waiting on the pier') }),
    ],
    rewards: { xp: 1500, gold: 500, items: [{ id: 'u_wardens' }] },
  },

  // ================================================================= side quests
  {
    id: 's_names', main: false, level: 2,
    name: T('Nell listája', 'Nell’s List'),
    desc: T('Nell összeírja azokat, akik a tóba mentek, mert szerinte ha egy név nincs leírva, akkor azt a víz kapja meg. Öt névhez még hiányzik valami, amiről emlékezni lehetne.',
      'Nell is writing down everyone who walked into the lake, because she believes that a name not written down belongs to the water. Five names still lack something to remember them by.'),
    epilogue: T('Nell hangosan felolvasta a listát a móló végén. Tizenegy név. A végén hozzátette: „Ennyi. Többet nem írok.” A tó nem válaszolt, és ez most jó volt.',
      'Nell read the list aloud at the end of the pier. Eleven names. When she was done she added, “That’s it. I’m not writing any more.” The lake gave no answer, and for once that was good.'),
    objectives: [
      O({ id: 's1_find', kind: 'interact', target: ['keepsake_1', 'keepsake_2', 'keepsake_3', 'keepsake_4', 'keepsake_5'], count: 5, at: spot('keepsake_1'), text: T('Keresd meg az emlékeket a tó partján', 'Find the keepsakes along the lake shore') }),
      O({ id: 's1_nell', kind: 'talk', target: ['nell'], after: ['s1_find'], at: spot('npc_nell'), text: T('Vidd el őket Nellnek', 'Bring them to Nell') }),
    ],
    rewards: { xp: 260, gold: 11, items: [{ id: 'u_nellring' }] },
  },
  {
    id: 's_boot', main: false, level: 4,
    name: T('A Száraz Csizma', 'The Dry Boot'),
    desc: T('Ellopták a fogadó cégérét, amely Mereford egyetlen olyan csizmája volt, amelyet sosem ért víz. Odile szerint ez nem a csizmáról szól, hanem az elvről. Meg a csizmáról.',
      'Someone has stolen the sign of the inn, the only boot in Mereford never touched by water. Odile says it is not about the boot but the principle. And the boot.'),
    epilogue: T('A csizma visszakerült, Odile pedig megvarrta a párját. A cégér helyén most egy tábla lóg: „A csizma szolgálatban van.”',
      'The boot came home and Odile stitched its partner. Where the sign used to be there now hangs a board: “The boot is on active duty.”'),
    objectives: [
      O({ id: 's2_thief', kind: 'kill', target: ['bandit'], group: 's2_thief', spawn: 's2_thief', at: spot('boot_thief'), text: T('Kapd el a déli úton a banditát, aki fél pár csizmában jár', 'Catch the bandit on the south road who walks in half a pair of boots') }),
      O({ id: 's2_odile', kind: 'talk', target: ['odile'], after: ['s2_thief'], at: spot('npc_odile'), text: T('Vidd vissza a csizmát Odile-nak', 'Return the boot to Odile') }),
    ],
    rewards: { xp: 280, gold: 45, items: [{ id: 'u_dryboot' }] },
  },
  {
    id: 's_weaver', main: false, level: 4,
    name: T('Ami elől a farkas fut', 'What the Wolves Run From'),
    desc: T('Edda kapitány szerint a farkasok nem támadnak, hanem menekülnek, csak épp mi vagyunk útban. Valami beköltözött az erdő nyugati oldalába, és helyet csinál magának.',
      'Captain Edda says the wolves are not attacking but fleeing; we merely happen to be in the way. Something has moved into the western side of the wood and is making room for itself.'),
    epilogue: T('Az Öregszövő fészke leégett. A farkasok egy hét múlva visszamentek oda, ahová valók. Edda kihúzott egy sort a naplójából, és azt mondta, ez havonta egyszer fordul elő.',
      'The Old Weaver’s nest has burned. Within a week the wolves went back where they belong. Edda crossed a line out of her log and remarked that this happens about once a month.'),
    objectives: [
      O({ id: 's3_spiders', kind: 'kill', target: ['spider'], count: 6, at: spot('den_spider'), text: T('Ritkítsd meg az erdei pókokat', 'Thin out the forest spiders') }),
      O({ id: 's3_eggs', kind: 'interact', target: ['egg_1', 'egg_2', 'egg_3'], count: 3, at: spot('egg_1'), text: T('Égesd fel a petezsákokat', 'Burn the egg sacs') }),
      O({ id: 's3_mother', kind: 'kill', target: ['matriarch'], group: 's3_mother', after: ['s3_eggs'], spawn: 's3_mother', at: spot('den_spider'), text: T('Végezz az Öregszövővel', 'Put an end to the Old Weaver') }),
      O({ id: 's3_edda', kind: 'talk', target: ['edda'], after: ['s3_mother', 's3_spiders'], at: spot('npc_edda'), text: T('Tegyél jelentést Edda kapitánynak', 'Report to Captain Edda') }),
    ],
    rewards: { xp: 340, gold: 80, items: [{ id: '*hands', rarity: 'rare' }] },
  },
  {
    id: 's_stones', main: false, level: 6, requires: { obj: 'm4_quillon', done: true },
    name: T('Quillon nagy felfedezése', 'Quillon’s Great Discovery'),
    desc: T('A mester meg van győződve róla, hogy a tó körüli négy magányos kő együtt egy királyi átkot rejt. Négy lenyomat kell hozzá. A köveket lidércek őrzik, ami szerinte is bizonyíték.',
      'The master is convinced that the four lonely stones around the lake together hide a royal curse. He needs four rubbings. The stones are haunted by wraiths, which he also counts as proof.'),
    epilogue: T('A felirat négy részben: „Kérjük, a kecskéket ne kössék a kövekhez.” Négyszáz éves. Quillon szerint egy civilizációt a feliratairól lehet megismerni, és ebben, sajnos, igaza van.',
      'The inscription, in four parts: “Kindly do not tie goats to the stones.” It is four hundred years old. Quillon maintains that a civilisation is known by its inscriptions, and in this, unfortunately, he is right.'),
    objectives: [
      O({ id: 's4_rub', kind: 'interact', target: ['rubbing_1', 'rubbing_2', 'rubbing_3', 'rubbing_4'], count: 4, at: spot('rubbing_1'), text: T('Készíts lenyomatot a négy magányos kőről', 'Take rubbings of the four lonely stones') }),
      O({ id: 's4_quillon', kind: 'talk', target: ['quillon'], after: ['s4_rub'], at: spot('npc_quillon'), text: T('Add át a lenyomatokat Quillonnak', 'Hand the rubbings to Quillon') }),
    ],
    rewards: { xp: 480, gold: 100, items: [{ id: '*ring', rarity: 'epic' }] },
  },
  {
    id: 's_ring', main: false, level: 5,
    name: T('A Gyűrű szabályai', 'The Rules of the Ring'),
    desc: T('Gorrim szerint a Gyűrűben három szabály van: köszönsz, küzdesz, megköszönöd. Három hullám vár rád, és a közönség, amely egyetlen orkból és egy fazék ragúból áll.',
      'According to Gorrim the Ring has three rules: you greet, you fight, you give thanks. Three waves await you, along with an audience of one orc and a pot of stew.'),
    epilogue: T('Három hullám, három meghajlás. Gorrim szerint régen itt négyezren tapsoltak. Most ő tapsol, de becsületesen.',
      'Three waves, three bows. Gorrim says four thousand people used to clap here. Now it is only him, but he means it.'),
    objectives: [
      O({ id: 's5_w1', kind: 'kill', target: ['bandit', 'banditArcher'], group: 's5_w1', count: 4, spawn: 's5_w1', at: spot('arena_center'), text: T('Első hullám: a kölcsönkért banditák', 'First wave: the borrowed bandits') }),
      O({ id: 's5_w2', kind: 'kill', target: ['wolf', 'direwolf'], group: 's5_w2', count: 4, after: ['s5_w1'], spawn: 's5_w2', at: spot('arena_center'), text: T('Második hullám: akik nem írtak alá semmit', 'Second wave: those who signed nothing') }),
      O({ id: 's5_w3', kind: 'kill', target: ['golem'], group: 's5_w3', count: 1, after: ['s5_w2'], spawn: 's5_w3', at: spot('arena_center'), text: T('Harmadik hullám: „a Kicsi”', 'Third wave: “the Little One”') }),
      O({ id: 's5_gorrim', kind: 'talk', target: ['gorrim'], after: ['s5_w3'], at: spot('npc_gorrim'), text: T('Köszönd meg Gorrimnak a küzdelmet', 'Thank Gorrim for the fight') }),
    ],
    rewards: { xp: 420, gold: 120, items: [{ id: '*feet', rarity: 'rare' }] },
  },
  {
    id: 's_bill', main: false, level: 7, requires: { quest: 'm2', state: 'done' },
    name: T('Kiegyenlítetlen számla', 'An Outstanding Bill'),
    desc: T('Brannoc apja rakta a vár alapjait. A számlát negyven éve nem fizették ki, mert a megrendelő víz alá került. Brannoc nem a pénzt akarja. Pecsétet akar rá.',
      'Brannoc’s father laid the foundations of the castle. The bill has gone unpaid for forty years, the client having gone under water. Brannoc does not want the money. He wants it stamped.'),
    epilogue: T('A számlán ott a pecsét: „Átvettük. Az alapokkal nem volt baj.” Brannoc bekeretezte, és azóta fütyül munka közben. Rosszul fütyül.',
      'The bill now bears the stamp: “Received. There was nothing wrong with the foundations.” Brannoc has framed it, and has whistled at work ever since. He whistles badly.'),
    objectives: [
      O({ id: 's6_osric', kind: 'talk', target: ['osric'], at: spot('npc_osric'), text: T('Pecsételtesd le a számlát valakivel a várban', 'Have the bill stamped by someone at the castle') }),
      O({ id: 's6_brannoc', kind: 'talk', target: ['brannoc'], after: ['s6_osric'], at: spot('npc_brannoc'), text: T('Vidd vissza a számlát Brannocnak', 'Bring the bill back to Brannoc') }),
    ],
    rewards: { xp: 420, gold: 1, items: [{ id: '*offhand', rarity: 'epic' }, { id: 'moonsilver' }, { id: 'moonsilver' }, { id: 'moonsilver' }] },
  },
];
export const QUESTS = new Map<string, QuestDef>(QUEST_LIST.map((q) => [q.id, q]));
export const OBJECTIVES = new Map<string, { quest: QuestDef; def: ObjectiveDef }>();
for (const q of QUEST_LIST) for (const o of q.objectives) {
  if (OBJECTIVES.has(o.id)) throw new Error(`duplicate objective ${o.id}`);
  OBJECTIVES.set(o.id, { quest: q, def: o });
}
