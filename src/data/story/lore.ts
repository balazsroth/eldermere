/** Notes found in the world. Together they tell what nobody says aloud. */
import type { LoreDef } from '../defs';
import { T } from '../defs';

export const LORE_LIST: LoreDef[] = [
  { id: 'lore_1', title: T('A Száraz Csizma vendégkönyve', 'Guest Book of the Dry Boot'), author: T('több kéz', 'several hands'),
    text: T('„Jó ágy, hangos tó.”\n„Az ágy jó. A tó nem volt hangos. A feleségem énekelt. A feleségem három éve halott.”\n„Kifizettem két éjszakát, egyet aludtam. Tartsa meg a pénzt. Megyek, mert hív.”\nAlatta Odile írása: „Szoba kiadó. Megint.”',
      '“Good bed, loud lake.”\n“The bed is good. The lake was not loud. My wife was singing. My wife has been dead three years.”\n“Paid for two nights, slept one. Keep the money. I am going, I am being called.”\nBelow, in Odile’s hand: “Room free. Again.”') },
  { id: 'lore_2', title: T('Moth sírjegyzéke', 'Moth’s Register of Graves'), author: T('Moth, sírásó', 'Moth, gravedigger'),
    text: T('Idén ásott sír: 2. Idén kellett volna: 13.\nA különbözetet a tó intézi. Nem kér érte pénzt, és ez zavar. Aki ingyen dolgozik, az valami mást akar.\nTegnap éjjel a tizenegyedik üres koporsót raktam el. A legkisebbet nem bírtam eltenni. Virágláda lett belőle.',
      'Graves dug this year: 2. Graves that were needed: 13.\nThe lake sees to the difference. It asks no fee, and that bothers me. Those who work for nothing want something else.\nLast night I stored the eleventh empty coffin. The smallest one I could not put away. I have made it a flower box.') },
  { id: 'lore_3', title: T('Ilvane kérgei I.', 'Ilvane’s Barks, I'), author: T('Ilvane, az erdő őre', 'Ilvane, warden of the wood'),
    text: T('Fakéregre karcolva:\nA király eljött hozzám gyalog. Nem hozott kíséretet, csak a pecsétet. Azt mondta: harang fog szólni, éjfél előtt egy órával, és akkor nyissam meg az erdei utat, mert sokan jönnek majd, és sokan lesznek gyerekek.\nMegnyitottam az utat. Lámpást akasztottam minden fára.\nHajnalban leszedtem őket.',
      'Scratched into bark:\nThe king came to me on foot. He brought no escort, only the seal. He said: a bell will ring, one hour before midnight, and then you must open the forest road, for many will come, and many of them will be children.\nI opened the road. I hung a lantern on every tree.\nAt dawn I took them down.') },
  { id: 'lore_4', title: T('Egy vadász utolsó jegyzete', 'A Hunter’s Last Note'), author: T('ismeretlen', 'unknown'),
    text: T('A farkasok nem ránk vadásznak. Keletnek futnak, egyenesen, a kicsinyeikkel a szájukban, mint akik költöznek.\nMegnéztem, mi elől.\nHa ezt megtalálod, ne nézd meg, mi elől.',
      'The wolves are not hunting us. They run east, straight, with their young in their jaws, like people moving house.\nI went to look at what they were running from.\nIf you find this, do not go and look.') },
  { id: 'lore_5', title: T('Felirat Caer Vael kapujában', 'Inscription at the Gate of Caer Vael'), author: T('Quillon mester fordítása', 'translated by Master Quillon'),
    text: T('„Először fa, mert az nő. Azután kő, mert az marad. Azután víz, mert az elviszi mindkettőt. Végül csend, mert a víznek is van füle.”\nLapszéli jegyzet: Gyönyörű. Fogalmam sincs, mit jelent. A kövek mindenesetre rám néznek.',
      '“First wood, because it grows. Then stone, because it stays. Then water, because it carries off the two. Silence last, for water too has ears.”\nMargin note: Beautiful. No idea what it means. The stones, at any rate, are looking at me.') },
  { id: 'lore_6', title: T('Maren apjának levele', 'Letter from Maren’s Father'), author: T('Ros kapitány, a vasőr', 'Captain Ros, the Iron Warden'),
    text: T('Kislányom, ha felnősz, azt fogják mondani, hogy apád gyáva volt, mert elment a pecséttel, mielőtt jött a víz.\nParancsra mentem. Azt mondták, harang szól majd, és mindenki kijut.\nMinden éjjel hallgatom, hogy nem szól.\nNe add el a pecsétet. Ha el kell adnod, kérj érte sokat.',
      'My girl, when you are grown they will tell you your father was a coward, because he left with the seal before the water came.\nI left under orders. They said there would be a bell and that everyone would get out.\nEvery night I listen to it not ringing.\nDo not sell the seal. If you must sell it, ask a great deal.') },
  { id: 'lore_7', title: T('A vár leltárkönyve, utolsó oldal', 'Castle Inventory, Last Page'), author: T('Osric, háznagy', 'Osric, steward'),
    text: T('Ezüstkanál: 212 darab. Hiányzik: 0.\nGyertya: 1 darab. Égve.\nKirály: 1 darab. Lement a kútba 22 óra 40 perckor. Nem írta alá a kivételi ívet.\nHarang: 1 darab. Ép. Nem használták.\nNem használták.\nNem használták.',
      'Silver spoons: 212. Missing: 0.\nCandles: 1. Lit.\nKings: 1. Went down the well at twenty to eleven. Did not sign the withdrawal sheet.\nBells: 1. Intact. Not used.\nNot used.\nNot used.') },
  { id: 'lore_8', title: T('Kútásók falikarcai', 'The Diggers’ Scratchings'), author: T('sokan', 'many'),
    text: T('41. nap: Azt mondják, a király a feleségéért ás. Én az anyámért.\n60. nap: Ma senki nem sütött kenyeret. Nem is hiányzott.\n77. nap: Már nem kell kiabálnia. Mindenki hallja.\n83. nap: Leértünk. Nincs lent senki.\n83. nap, este: Nincs lent senki, és mégis válaszolt.',
      'Day 41: They say the king digs for his wife. I dig for my mother.\nDay 60: Nobody baked bread today. Nobody missed it.\nDay 77: It no longer needs to shout. Everyone hears it.\nDay 83: We have reached the bottom. There is nobody there.\nDay 83, evening: There is nobody there, and yet it answered.') },
  { id: 'lore_9', title: T('Ser Hollis szolgálati naplója', 'Duty Log of Ser Hollis'), author: T('Ser Hollis, a kapuőr', 'Ser Hollis, keeper of the gate'),
    text: T('1. éjjel. A király lement. Azt mondta, ne engedjek le utána senkit. Kérdeztem, meddig. Azt mondta, amíg harangot nem hallok.\n2. éjjel. Víz a térdemig.\n3. éjjel. Víz. Nem hallok harangot.\n(A többi oldalon ugyanez áll, ugyanazzal a kézírással, egyre kevesebb tintával.)',
      'Night 1. The king has gone down. He said to let nobody follow him. I asked for how long. He said until I hear a bell.\nNight 2. Water to my knees.\nNight 3. Water. I hear no bell.\n(The remaining pages say the same, in the same hand, with less and less ink.)') },
  { id: 'lore_10', title: T('Plakát a Gyűrű falán', 'Poster on the Wall of the Ring'), author: T('Gorrim', 'Gorrim'),
    text: T('KÜZDELEM! MINDEN NAP! (eső esetén is)\nBelépés: egy jó történet.\nTilos: fogvájó nélkül harapni, a közönségre esni, a ragut kritizálni.\nA győztes nevét felírjuk a falra. A vesztesét is, mert ő is eljött.',
      'COMBAT! EVERY DAY! (also in rain)\nAdmission: one good story.\nForbidden: biting without a toothpick, falling on the audience, criticising the stew.\nThe winner’s name goes on the wall. So does the loser’s, because he came too.') },
];
export const LORE = new Map(LORE_LIST.map((l) => [l.id, l]));
