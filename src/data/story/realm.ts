/** Everyone outside the village: wardens, scholars, thieves, ghosts and one king. */
import type { NpcDef } from '../defs';
import { T } from '../defs';
import { spot } from '../spots';
import { active, all, alt, any, ask, bye, did, done, flag, none, not, now, objective, quest, say, setFlag, shop, start } from './dsl';

const ilvane: NpcDef = {
  id: 'ilvane', name: T('Ilvane', 'Ilvane'), title: T('az erdő őre', 'warden of the wood'), look: 'elf', portrait: 'portrait/elf', spot: spot('npc_ilvane'),
  entry: [{ if: now('m3_ilvane'), node: 'meet' }, { if: now('m3_lamps'), node: 'lamps' }, { if: now('m3_wolf'), node: 'wolf' }, { if: now('m3_return'), node: 'thanks' }, { if: done('m8'), node: 'after' }, { node: 'hello' }],
  barks: [{ text: T('Halkabban lépj. Nem miattam. A moha épp elaludt.', 'Tread softer. Not for my sake. The moss has only just fallen asleep.') }, { if: { race: 'elf' }, text: T('Az unokatestvéreid ideje. Mondd meg nekik, hogy a teáskannát visszakérem.', 'So the cousins have sent someone at last. Tell them I should like my teapot back.') }],
  nodes: {
    hello: say('Az erdő hallotta, hogy jössz. Udvariasan nem szólt róla. Mit keresel?', 'The wood heard you coming. It was too polite to mention it. What are you looking for?', [ask('shrine', 'Mi ez a szentély?', 'What is this shrine?'), ask('age', 'Mióta élsz itt?', 'How long have you lived here?'), bye('Csak erre jártam.', 'I was only passing.')]),
    shrine: say('Vendégszoba. Négyszáz éve készen áll. Az én népem úgy hitte, egyszer majd bejön valaki az erdőből, és fáradt lesz. Nem tudjuk, ki. A lepedőt évszakonként cserélem.', 'A guest room. It has been ready for four hundred years. My people believed that someday someone would come out of the wood, and would be tired. We do not know who. I change the sheets every season.', [bye('Szép gondolat.', 'A lovely thought.')]),
    age: say('A nagy tölgy még makk volt. Megegyeztünk, hogy aki előbb kidől, azt a másik eltemeti. Eddig döntetlen.', 'The great oak was still an acorn. We agreed that whoever falls first shall be buried by the other. So far it is a draw.', [bye()]),
    meet: say(
      'Hesper küldött. Nem kérdezem, látom, hogyan tartod a válladat: mint akire rábíztak valamit, és nem mondták el az egészet. A pecsétért jöttél. Nincs nálam. Egy farkas nyakába akasztottam, mert ő volt a legbecsületesebb az erdőben. Beleértve engem.',
      'Hesper sent you. I need not ask; I can see it in your shoulders. You carry them like one who has been trusted with something and not told the whole of it. You have come for the seal. I do not have it. I hung it around a wolf’s neck, because he was the most honest creature in the wood. Myself included.',
      [ask('meet_wolf', 'Egy farkasra bíztad?', 'You gave it to a wolf?'), ask('meet_voice', 'Itt is hallani a hangot?', 'Can the voice be heard here as well?')]),
    meet_wolf: say('Az Ősz Apa harminc telet vezette a falkát, és egyszer sem hazudott. Most ő is hallja a hangot. A párját hallja. Nem alszik, nem eszik, és mindenkit elkerget, aki nem ő. Ez már nem élet. Ez várakozás.', 'Greyfather has led the pack for thirty winters and has never once lied. Now he hears the voice too. He hears his mate. He does not sleep, he does not eat, and he drives off everyone who is not her. That is no longer living. It is waiting.', [ask('meet_do', 'Mit tehetek?', 'What can I do?')]),
    meet_voice: say('Minden víz összeér a föld alatt. A forrásnál hallom a testvéremet, ő háromszáz éve halott, és most hirtelen nagyon kedves lett. Életében sosem volt az. Innen tudom, hogy nem ő.', 'All water meets underground. By the spring I hear my brother, dead three hundred years, and all at once so very kind. He never was in life. That is how I know it is not him.', [ask('meet_do', 'Mit tehetek?', 'What can I do?')]),
    meet_do: say('Három mécses áll az erdőben. Ha égnek, csendesebb a víz. Gyújtsd meg mind a hármat, és az Ősz Apa kijön a barlangjából. Ne haraggal menj hozzá. Fáradtsággal menj. Azt meg fogja érteni.', 'Three lamps stand in the wood. When they burn the water is quieter. Light all three and Greyfather will come out of his den. Do not go to him in anger. Go in weariness. That he will understand.', [quest('m_ok', 'Meggyújtom őket.', 'I will light them.', undefined, [objective('m3_ilvane')])]),
    lamps: say('Három mécses. Az egyik a pataknál, a másik a régi ösvénynél, a harmadik ott, ahol a gombák körben állnak. Ne lépj a körbe. Semmi sem történik, csak a gombák rossz néven veszik.', 'Three lamps. One by the stream, one by the old path, the third where the mushrooms stand in a ring. Do not step inside the ring. Nothing will happen; the mushrooms merely resent it.', [bye()]),
    wolf: say('Hallom, hogy kijött. A barlangja északnyugatra van. Ha lefekszik, maradj mellette egy kicsit. Kérlek.', 'I hear that he has come out. His den is to the north-west. If he lies down, stay with him a little while. Please.', [bye('Úgy lesz.', 'I will.')]),
    thanks: say(
      '(Két kézzel veszi át a pecsétet, aztán visszaadja.) Köszönöm. Még meleg. Elmondok valamit, amit Hespernek nem mondtam. Aldric azt ígérte, harang szól, mielőtt a víz jön. Megnyitottam az utat az erdőn át. Lámpást akasztottam minden fára, négyezer embernek. Vártam. Nem szólt semmi.',
      '(She takes the seal in both hands, then gives it back.) Thank you. It is still warm. I will tell you something I never told Hesper. Aldric promised that a bell would ring before the water came. I opened the road through the wood. I hung a lantern on every tree, for four thousand people. I waited. Nothing rang.',
      [ask('thanks2', 'Miért nem mondtad el Hespernek?', 'Why did you never tell Hesper?'), quest('t_ok', 'Kiderítem, miért nem szólt.', 'I will find out why it did not ring.', undefined, [objective('m3_return')])]),
    thanks2: say('Mert amikor a harangról beszéltem neki, elejtette a csészéjét. Négyszáz év alatt megtanul az ember nem kérdezni kétszer. Most te kérdezel. Te még fiatal vagy hozzá.', 'Because when I spoke to her of the bell she dropped her cup. In four hundred years one learns not to ask twice. Now it is for you to ask. You are still young enough.', [quest('t_ok', 'Megkérdezem.', 'I will ask.', undefined, [objective('m3_return')])]),
    after: say('Az éjjel jött valaki az erdőből. Sokan. Fáradtak voltak. Mind elfértek. (Összehajt egy lepedőt.) Négyszáz évig azt hittem, egy vendégre várok.', 'Someone came out of the wood last night. Many of them. They were tired. There was room for all. (She folds a sheet.) For four hundred years I believed I was waiting for one guest.', [bye('Szép álmot nekik.', 'May they sleep well.')]),
  },
};

const quillon: NpcDef = {
  id: 'quillon', name: T('Quillon Ash mester', 'Master Quillon Ash'), title: T('tudós', 'scholar'), look: 'scholar', portrait: 'portrait/scholar', spot: spot('npc_quillon'),
  entry: [{ if: now('m4_quillon'), node: 'meet' }, { if: now('m4_return'), node: 'plinth' }, { if: now('s4_quillon'), node: 'goats' }, { if: any(now('m4_stones'), now('m4_golem')), node: 'order' }, { node: 'hello' }],
  barks: [{ text: T('Ne mozdulj! Nem te. A kő.', 'Don’t move! Not you. The stone.') }, { if: { class: 'wizard' }, text: T('Kolléga! Hányadéves? Mindegy, én mindent újrakezdtem.', 'A colleague! Which year? Never mind, I have started everything over.') }, { if: done('s_stones'), text: T('Kecskék. Négyszáz éve. És én doktoráltam belőle.', 'Goats. Four hundred years. And I took a doctorate in it.') }],
  nodes: {
    hello: say('Áh! Olvasó! Vagy rabló? Ha rabló, a hátizsákom ott lent van, vigye, de a jegyzeteket hagyja. Ha olvasó, akkor kérem, ne lépjen a hetedik századra.', 'Ah! A reader! Or a robber? If a robber, my rucksack is down there, take it, but leave the notes. If a reader, then kindly do not step on the seventh century.',
      [quest('stones', 'Mit kutat éppen?', 'What are you researching?', 'stones', [], { if: all(none('s_stones'), did('m4_quillon')) }), ask('who', 'Kik éltek itt?', 'Who lived here?'), ask('down', 'Miért nem jön le?', 'Why don’t you come down?'), bye()]),
    who: say('Elfek, négyszáz éve. Egyetlen tárgyuk sem maradt, csak a szemrehányásaik, kőbe vésve. Rendkívül művelt nép. Mindent megfogalmaztak, és semmit nem magyaráztak el.', 'Elves, four hundred years ago. Not one of their belongings remains, only their reproaches, carved in stone. An exceedingly cultured people. They phrased everything and explained nothing.', [bye()]),
    down: say('Mert odalent egy négy méter magas gólem alszik, és én horkolok. Maga szerint melyikünk ébred előbb?', 'Because down there sleeps a golem four metres tall, and I snore. Which of us do you suppose will wake first?', [bye()]),
    meet: say(
      'Halkan! Az Őrkő alszik. Igen, az a nagy, ott, nem, az a másik nagy. Nála van a pecsét, pontosabban benne. Hogy ébredjen fel? Nem szeretném, hogy felébredjen! Ó. Ön szeretné.',
      'Quietly! The Wardstone is asleep. Yes, that big one, no, the other big one. It has the seal, or more precisely the seal is inside it. How to wake it? I do not want it to wake! Oh. You do.',
      [ask('order0', 'Mit tud a kövekről?', 'What do you know about the stones?')]),
    order0: say(
      'Négy álló kő, négy jel. A kapufelirat szerint sorrend van: „Először fa, mert az nő. Azután kő, mert az marad. Azután víz, mert az elviszi mindkettőt. Végül csend.” Ha rossz sorrendben szólítják meg őket, jönnek a lidércek. Ezt kísérletileg igazoltam. Azóta vagyok itt fent.',
      'Four standing stones, four signs. According to the inscription at the gate there is an order: “First wood, because it grows. Then stone, because it stays. Then water, because it carries off the two. Silence last.” Address them in the wrong order and the wraiths come. I have verified this by experiment. I have been up here since.',
      [quest('m_ok', 'Fa, kő, víz, csend. Megyek.', 'Wood, stone, water, silence. I’m off.', undefined, [objective('m4_quillon')])]),
    order: say('Fa. Kő. Víz. Csend. Ha mégis felébred: a hátán van egy fénylő mag. Az a gyenge pontja. Vagy a lelke. A tudomány itt megoszlik.', 'Wood. Stone. Water. Silence. And if it does wake: there is a glowing core on its back. That is its weak point. Or its soul. Scholarship is divided.', [bye()]),
    plinth: say(
      'Ez... várjon. Adja csak ide a papírt. „Amit ide tettünk, nem halott.” Eddig rendben, temetői közhely. „Amit ide tettünk, nem is él.” Nocsak. „Ne feledd, utazó: ez nem sír.” És itt egy szó, amit kétszer is megnéztem. Dugó. Az van írva: dugó.',
      'This is... wait. Give me that paper. “What we put here is not dead.” Fine so far, a graveyard commonplace. “What we put here is not alive either.” Well now. “Remember, traveller: this is no tomb.” And here a word I have checked twice. Stopper. It says stopper.',
      [ask('plinth2', 'Vagyis a tó alatt...', 'So beneath the lake...')]),
    plinth2: say(
      '...nem eltemettek valamit. Bedugtak valamit. És Aldric király, aki tudott olvasni, csak nem olvasott, kihúzta. (Leül a hátizsákjára, amely végre megvan.) Aztán visszadugta. Saját magával. Ez már nem régészet. Ehhez nincs is szakirányunk.',
      '...nothing was buried. Something was stoppered. And King Aldric, who could read but did not, pulled it out. (He sits down on his rucksack, which he has at last recovered.) And then he put it back. Himself. This is no longer archaeology. We do not even have a department for it.',
      [quest('p_ok', 'Köszönöm, mester.', 'Thank you, Master.', undefined, [objective('m4_return')])]),
    stones: say('Négy magányos kő áll a tó körül, távol egymástól. Mindegyiken töredék. Meggyőződésem, hogy együtt egy királyi átkot adnak ki, amely megváltoztatja a kor egész megítélését! Négy lenyomat kellene. Szén, papír, egy kis bátorság. Szenem és papírom van.', 'Four lonely stones stand around the lake, far apart. Each bears a fragment. I am convinced that together they form a royal curse that will transform our whole view of the age! I need four rubbings. Charcoal, paper, a little courage. I have charcoal and paper.',
      [quest('s_yes', 'Elkészítem a lenyomatokat.', 'I will take the rubbings.', undefined, [start('s_stones')]), bye('Ez most várhat négyszáz évet.', 'It can wait another four hundred years.')]),
    goats: say(
      '(Reszkető kézzel összeilleszti a négy lapot.) „Kérjük...” Igen! Fohász! „...a kecskéket...” Áldozati állatok! „...ne kössék...” Ne kössék. „...a kövekhez.” (Csend. A távolban, a legnagyobb jóindulattal sem lehet mást mondani, mekeg valami.)',
      '(He joins the four sheets with trembling hands.) “Kindly...” Yes! An invocation! “...do not tie...” A binding ritual! “...goats...” Sacrificial animals! “...to the stones.” (Silence. In the distance something, and there is no kinder way to put it, bleats.)',
      [quest('g_true', 'Ez egy tábla. Kecskékről.', 'It is a sign. About goats.', 'g1', [setFlag('quillon_truth')]), quest('g_kind', 'Lehet, hogy a „kecske” egy uralkodóház neve.', 'Perhaps “Goat” was the name of a dynasty.', 'g2', [setFlag('quillon_kind')])]),
    g1: say('Igen. (Hosszan kifújja a levegőt.) Tudja, ez a legjobb mondat, amit valaha olvastam tőlük. Végre valaki, aki ideges volt egy kecske miatt. Négyszáz éve először értem őket. Fogadja el ezt, kérem.', 'Yes. (He lets out a long breath.) Do you know, this is the best sentence of theirs I have ever read. At last, somebody who was cross about a goat. For the first time in four hundred years I understand them. Please, accept this.', [quest('g_ok', 'Örömmel.', 'With pleasure.', undefined, [objective('s4_quillon')])]),
    g2: say('A Kecske-dinasztia! (Lázasan jegyzetel, aztán egyre lassabban.) Ön nagyon kedves ember. Mindketten tudjuk, hogy ez kecske. De ön kedves. Fogadja el ezt, és ha lehet, ne említse a kollégáknak.', 'The Goat Dynasty! (He scribbles feverishly, then slower and slower.) You are a very kind person. We both know that it is a goat. But you are kind. Do accept this, and if possible do not mention it to my colleagues.', [quest('g_ok', 'Egy szót sem.', 'Not a word.', undefined, [objective('s4_quillon')])]),
  },
};

const maren: NpcDef = {
  id: 'maren', name: T('Veres Maren', 'Red Maren'), title: T('a vasőr lánya', 'daughter of the Iron Warden'), look: 'bandit', portrait: 'portrait/bandit', spot: spot('npc_maren'),
  show: all(did('m5_maren'), not(all(flag('maren_free'), done('m5')))),
  entry: [{ if: now('m5_talk'), node: 'beaten' }, { node: 'camp' }],
  barks: [{ text: T('Ha már itt vagy, vigyél ki szemetet.', 'If you’re here anyway, take the rubbish out.') }],
  nodes: {
    beaten: say(
      '(A földön ül, a bordáit fogja, és nevet.) Na jó. Na jó! Az elmúlt tíz évben ketten vertek meg, és a másik lépcső volt. Nesze, itt a pecséted. Pipkin nyolcvanat ajánlott érte, ha tudnád, mennyire megsértődtem.',
      '(She sits on the ground holding her ribs, laughing.) All right. All right! Two things have beaten me in ten years, and the other was a staircase. Here, take your seal. Pipkin offered eighty for it; you’ve no idea how insulted I was.',
      [ask('b_father', 'Apád miért ment el a városból azon az éjszakán?', 'Why did your father leave the city that night?'), ask('b_voice', 'Hozzád is szól a hang?', 'Does the voice speak to you as well?')]),
    b_father: say('Parancsra. Azt mondta, harang lesz, és mindenki kijut. Nem lett. Ő meg ott állt a dombon a pecséttel, háromszáz katonával, és nézte. Utána nem ivott, nem kiabált, csak minden este éjfélig ébren maradt. Hallgatózott. Én ebben nőttem fel. Gyűlöltem a királyt helyette, mert ő nem tudta.', 'On orders. He said there would be a bell and everyone would get out. There wasn’t. He stood on that hill with the seal and three hundred soldiers and watched. He didn’t drink after that, he didn’t shout, he only stayed awake till midnight every evening. Listening. That’s what I grew up in. I hated the king for him, because he couldn’t.',
      [ask('b_order', 'Ha volt parancs a harangra, valaki nem húzta meg.', 'If there was an order, then somebody didn’t ring it.')]),
    b_voice: say('Persze. Apám az. Tudod, mit mond? „Büszke vagyok rád.” (Kiköp.) Akkor tudtam, hogy hazugság. Kiraktam két őrt a sátram elé, és megmondtam nekik, hogy ha a tó felé indulok, lőjenek térden.', 'Of course. It’s my father. Know what he says? “I’m proud of you.” (She spits.) That’s how I knew it was a lie. I posted two guards outside my tent and told them that if I started for the lake they should trip me up, hard.', [ask('b_father', 'Miért ment el apád azon az éjszakán?', 'Why did your father leave that night?')]),
    b_order: say('(Lassan elmegy a kedve a nevetéstől.) Valaki. Igen. Negyven évig a rossz embert gyűlöltük. (Feltápászkodik.) Jól van. A tábornak vége, ezek itt úgyis csak a leves miatt maradtak. Mi legyen velem, nyertes?', '(The laughter slowly goes out of her.) Somebody. Yes. Forty years hating the wrong man. (She struggles to her feet.) Fine. The camp’s finished, this lot only stayed for the soup. So what’s to become of me, winner?',
      [quest('b_edda', 'Edda kapitány egymaga az őrség. Mereford hasznodat venné.', 'Captain Edda is the entire guard. Mereford could use you.', 'b_guard', [setFlag('maren_guard')]), quest('b_free', 'Menj, amerre akarsz.', 'Go wherever you like.', 'b_goes', [setFlag('maren_free')])]),
    b_guard: say('Őr? Én? (Gondolkodik.) Apám nevetne. Nem, apám nem nevetett soha. Épp ezért. Mondd meg annak a kapitánynak, hogy a kardomat nem adom le, és reggel hét előtt nem beszélek.', 'A guard? Me? (She thinks about it.) My father would laugh. No, my father never laughed. All the more reason. Tell that captain I’m not handing in my blades, and I don’t speak before seven.', [quest('b_ok', 'Megmondom.', 'I’ll tell her.', undefined, [objective('m5_talk')])]),
    b_goes: say('Csak így? (Felveszi az egyik tőrét, a másikat a földön hagyja.) Ez a tied. Apám szerint aki elenged, annak tartozik az ember. Utálom, amikor igaza van.', 'Just like that? (She picks up one of her blades and leaves the other on the ground.) That one’s yours. My father used to say you’re in debt to whoever lets you go. I hate it when he’s right.', [quest('b_ok', 'Ég veled, Maren.', 'Farewell, Maren.', undefined, [objective('m5_talk'), { do: 'gold', n: 80 }])]),
    camp: say('Összepakolok. Tíz év rablás, és kiderült, hogy a felét magamtól loptam vissza. Kerülj beljebb, vagy inkább kijjebb.', 'I’m packing. Ten years of robbery and it turns out I stole half of it back from myself. Come in. Or rather, out.', [bye()]),
  },
};
const marenGuard: NpcDef = {
  id: 'maren_guard', name: T('Maren őrmester', 'Sergeant Maren'), title: T('az őrség fele', 'half of the guard'), look: 'bandit', portrait: 'portrait/guard', spot: spot('npc_maren_village'),
  show: all(done('m5'), flag('maren_guard')),
  entry: [{ if: done('m8'), node: 'after' }, { if: done('m6'), node: 'hesper' }, { node: 'hello' }],
  barks: [{ text: T('Hét óra előtt nem beszélek.', 'I don’t talk before seven.') }, { text: T('Edda szerint túl jól ismerem a lopott holmikat. Ez szakértelem.', 'Edda says I know too much about stolen goods. That’s expertise.') }],
  nodes: {
    hello: say('Őrmester. Én! Edda azt mondta, válasszak rangot, ami nincs kiadva. Mind ki volt adva neki. Tegnap elkaptam egy tolvajt, akit én tanítottam. Nagyon csalódott volt bennem.', 'Sergeant. Me! Edda told me to pick a rank that wasn’t taken. She held all of them. Yesterday I caught a thief I had trained myself. He was very disappointed in me.', [bye('Jól áll az egyenruha.', 'The uniform suits you.')]),
    hesper: say('Szóval Hesper volt. (Sokáig nézi az öregasszony ablakát.) Átmentem hozzá, hogy elmondjam a véleményem. Teát főzött. Két csészét tett ki, mielőtt kopogtam volna. Nem mondtam semmit. Jó tea volt.', 'So it was Hesper. (She looks at the old woman’s window for a long while.) I went over to tell her what I thought of her. She was making tea. She’d put out two cups before I even knocked. I didn’t say anything. It was good tea.', [bye()]),
    after: say('Tegnap éjfélkor lefeküdtem aludni. Életemben először. Nem kellett hallgatóznom apám helyett.', 'Last night I went to bed at midnight. First time in my life. I didn’t have to listen on my father’s behalf.', [bye('Megérdemled.', 'You’ve earned it.')]),
  },
};

const osric: NpcDef = {
  id: 'osric', name: T('Osric', 'Osric'), title: T('néhai háznagy', 'the late steward'), look: 'ghost', portrait: 'portrait/ghost', spot: spot('npc_osric'),
  entry: [{ if: now('m6_osric'), node: 'late' }, { if: now('m6_letter'), node: 'desk' }, { if: now('m6_osric2'), node: 'who' }, { if: now('s6_osric'), node: 'bill' }, { if: done('m8'), node: 'after' }, { node: 'hello' }],
  barks: [{ text: T('Kérem, törölje meg a lábát. A szőnyeg eredeti.', 'Kindly wipe your feet. The carpet is original.') }, { text: T('Kétszáztizenkét kanál. Mind megvan. Nem kérdezte, de megvan.', 'Two hundred and twelve spoons. All present. You did not ask, but they are.') }],
  nodes: {
    hello: say('Parancsoljon. A kihallgatásnak vége, a konyha zárva, a király nincs itthon. Miben lehetek mégis a szolgálatára?', 'At your service. The audience is over, the kitchen is closed, and the king is not at home. How may I nevertheless assist?',
      [quest('bill', 'Ezt a számlát kellene lepecsételni.', 'This bill needs a stamp.', 'bill', [], { if: now('s6_osric') }), ask('candle', 'Miért gyújt gyertyát minden este?', 'Why do you light a candle every evening?'), ask('king', 'Milyen ember volt a király?', 'What sort of man was the king?'), bye('Köszönöm, ennyi.', 'Thank you, that is all.')]),
    candle: say('Mert a házirend szerint, amíg őfelsége házon kívül van, egy gyertyának égnie kell. Azt nem írták bele, hogy meddig. Az ember... a háznagy tartja magát a szabályzathoz.', 'Because house rules state that while His Majesty is out, one candle must remain lit. They did not specify for how long. A man... a steward keeps to the regulations.', [bye()]),
    king: say('Pontos. Hideg vízzel mosdott, és maga írta a leveleit. Amikor a királyné meghalt, egy hétig két terítéket kért. A nyolcadik napon azt mondta, hallja őt. Hiba volt, hogy nem kérdeztem vissza. Feljegyeztem hibának.', 'Punctual. He washed in cold water and wrote his own letters. When the queen died he asked for two places at table for a week. On the eighth day he said that he could hear her. It was an error on my part not to enquire further. I have recorded it as an error.', [bye()]),
    late: say(
      'Ön késett. (Megnézi a zsebóráját, amelyben víz áll.) Negyven évet. Sebaj, a hideg vacsora hideg maradt. Osric vagyok, a ház háznagya. Volt. Vagyok. A nyelvtan ezen a ponton cserben hagyott.',
      'You are late. (He consults his pocket watch, which is full of water.) By forty years. No matter, the cold supper has remained cold. I am Osric, steward of this house. Was. Am. Grammar deserted me at that point.',
      [ask('late2', 'Tudnom kell, mi történt azon az éjszakán.', 'I need to know what happened that night.')]),
    late2: say(
      'Természetesen. Őfelsége tíz óra negyvenkor ment le a kútba. Előtte levelet írt, és az asztalon hagyta. Azóta senkinek nem volt felhatalmazása elolvasni. Önnél van a három pecsét. (Meghajol.) Önnek van.',
      'Naturally. His Majesty went down the well at twenty to eleven. Before that he wrote a letter and left it on the desk. Nobody has had the authority to read it since. You carry the three seals. (He bows.) You have.',
      [quest('l_ok', 'Hol az íróasztal?', 'Where is the desk?', undefined, [objective('m6_osric')])]),
    desk: say('Az íróasztal önre vár. Kérem, a tintatartóhoz ne nyúljon, őfelsége félbehagyott egy mondatot, és szeretném hinni, hogy visszajön érte.', 'The desk awaits you. Please do not touch the inkwell. His Majesty left a sentence unfinished, and I should like to believe that he will be back for it.', [bye()]),
    who: say(
      'Elolvasta. Akkor ön is tudja: a harangszóra két óra volt, a kapuk kitámasztva, az őrzők az utakon. Minden megvolt. Én ellenjegyeztem a parancsot, és magam vittem fel a toronyba. Kétszáztizenkét lépcső. Átadtam.',
      'You have read it. Then you know as well: two hours for the bell, the gates propped, the wardens on the roads. Everything was in place. I countersigned the order and carried it up the tower myself. Two hundred and twelve steps. I handed it over.',
      [ask('who2', 'Kinek?', 'To whom?')]),
    who2: say(
      'A harangozónak. Vane-nek hívták. Hesper Vane. Átvette, aláírta, megköszönte. Udvarias fiatalasszony volt, abban a hónapban temette el a fiát. (Csend.) A harang nem szólt. A leltárba azt írtam: ép, nem használták. Háromszor írtam be. Nem találtam rá jobb szót.',
      'To the bell ringer. The name was Vane. Hesper Vane. She accepted it, signed for it, and thanked me. A courteous young woman; she had buried her son that autumn. (Silence.) The bell did not ring. In the inventory I wrote: intact, not used. I entered it three times. I could find no better word.',
      [quest('w_ok', 'Elviszem neki a levelet.', 'I will bring her the letter.', undefined, [objective('m6_osric2'), setFlag('knows_hesper')])]),
    bill: say(
      'Számla? (Kiegyenesedik, amennyire egy áttetsző ember kiegyenesedhet.) Végre valami hivatalos. Gránit, ólom, türelem. A tételek rendben. Az alapok kiválóan állnak, uram, asszonyom, én negyven éve állok rajtuk, és nem is vagyok súlytalan, csupán halott.',
      'A bill? (He straightens up, as far as a translucent man can.) At last, something official. Granite, lead, patience. The items are in order. The foundations stand admirably. I have stood upon them for forty years, and I am not weightless, merely dead.',
      [quest('b_ok', 'Lepecsételné?', 'Would you stamp it?', 'bill2', [])]),
    bill2: say('(Olyan erővel üti rá a pecsétet, hogy a gyertya is meghajol.) Kész. „Átvettük. Az alapokkal nem volt baj.” Mondja meg a fiának, hogy az édesapja sose késett. Ez nálam a legnagyobb dicséret.', '(He brings the stamp down so hard that the candle bows.) There. “Received. Nothing wrong with the foundations.” Tell his son that his father was never late. I have no higher praise.', [quest('b_done', 'Átadom.', 'I will tell him.', undefined, [objective('s6_osric')])]),
    after: say('Őfelsége tegnap éjjel hazajött. Nem szólt semmit, csak felakasztotta a köpenyét, és megkérdezte, van-e még hideg vacsora. (Szünet.) Eloltottam a gyertyát. Szabályosan.', 'His Majesty came home last night. He said nothing, merely hung up his cloak and asked whether there was any cold supper left. (A pause.) I have put out the candle. By the book.', [bye('Nyugodjék békében, Osric.', 'Rest in peace, Osric.'), ask('after2', 'És ön?', 'And you?')], { variants: [alt(flag('ending_crown'), 'A korona új tulajdonosát látom. (Mély meghajlás.) A gyertyát égve hagyom. A házirend nem változott, csak a név.', 'I see the crown has a new owner. (A deep bow.) I shall keep the candle lit. The rules have not changed, only the name.')] }),
    after2: say('Én? A kanalakat még egyszer megszámolom. Aztán, azt hiszem, leülök. Még sosem ültem le ebben a teremben.', 'I? I shall count the spoons once more. And then, I believe, I shall sit down. I have never sat down in this hall.', [bye()]),
  },
};

const gorrim: NpcDef = {
  id: 'gorrim', name: T('Gorrim', 'Gorrim'), title: T('a Gyűrű gazdája', 'master of the Ring'), look: 'arena', portrait: 'portrait/captain', spot: spot('npc_gorrim'),
  entry: [{ if: now('s5_gorrim'), node: 'won' }, { if: active('s_ring'), node: 'during' }, { node: 'hello' }],
  barks: [{ text: T('Belépés egy jó történetért! A rosszért is, csak akkor a végére kell ülni.', 'Admission for one good story! For a bad one too, but then you sit at the back.') }, { if: { race: 'orc' }, text: T('Testvér! Az anyád tudja, hogy ilyen sovány vagy?', 'Kin! Does your mother know how thin you are?') }],
  nodes: {
    hello: say('Üdvözöllek a Gyűrűben! Gorrim vagyok, bíró, házigazda és szakács. Ragut? Ne kérdezd, mi van benne. Nem titok, csak még nem fejeztem be.', 'Welcome to the Ring! I am Gorrim, referee, host and cook. Stew? Do not ask what is in it. It is no secret, I simply have not finished.',
      [quest('fight', 'Küzdeni szeretnék.', 'I would like to fight.', 'fight', [], { if: none('s_ring') }), ask('rules', 'Mik a szabályok?', 'What are the rules?'), ask('old', 'Mi volt ez a hely régen?', 'What was this place before?'), shop('arena', 'Van valami eladó?', 'Is anything for sale?'), bye()]),
    rules: say('Három van. Köszönsz, küzdesz, megköszönöd. Aki barátokkal jön, egymás ellen is kiállhat: öt kör, aki hármat nyer, az mossa el a tányérokat. A vesztes elég szomorú anélkül is.', 'There are three. You greet, you fight, you give thanks. Those who come with friends may face one another: five rounds, and whoever wins three does the washing-up. The loser is sad enough already.', [bye('Tetszik.', 'I like it.')]),
    old: say('Színház. Négyezren ültek itt, és sírtak kitalált emberek miatt. Aztán jött a víz, és nem volt több kitalált. Amikor idejöttem, egy cipőt találtam a hetedik sorban. Megvan. Hátha visszajön érte.', 'A theatre. Four thousand people sat here and wept over made-up folk. Then came the water and there was no need to make them up. When I arrived I found a single shoe in the seventh row. I have kept it. In case they come back.', [bye()]),
    fight: say('Remek! Három hullám. Az elsők banditák, kölcsönbe, ne tedd őket tönkre teljesen. A másodikak farkasok, ők nem írtak alá semmit. A harmadik pedig a Kicsi. (Lehalkítja a hangját.) A Kicsi nem kicsi. Ez a vicc.', 'Splendid! Three waves. The first are bandits, on loan, so do not ruin them entirely. The second are wolves, who have signed nothing. The third is the Little One. (He lowers his voice.) The Little One is not little. That is the joke.', [quest('f_yes', 'Állok elébe!', 'Bring them on!', undefined, [start('s_ring')]), bye('Előbb eszem egy kis ragut.', 'I’ll have some stew first.')]),
    during: say('A középre, a középre! A ragu várhat, a Kicsi nem.', 'To the middle, to the middle! The stew can wait, the Little One cannot.', [bye()]),
    won: say('(Feláll, és tapsol, egyedül, sokáig, nagyon komolyan.) Köszöntél, küzdöttél. És?', '(He stands and claps, alone, for a long time, quite solemnly.) You greeted, you fought. And?', [quest('w_ok', 'Köszönöm, Gorrim.', 'Thank you, Gorrim.', undefined, [objective('s5_gorrim')])]),
  },
};

const aldric: NpcDef = {
  id: 'aldric', name: T('Aldric', 'Aldric'), title: T('Eldermere utolsó királya', 'last king of Eldermere'), look: 'king', portrait: 'portrait/king', spot: spot('king'),
  show: all(did('m8_king'), not(done('m8')), not(did('m8_bell'))),
  entry: [{ if: now('m8_answer'), node: 'ask' }, { node: 'bell' }],
  nodes: {
    ask: say(
      '(Térden állva, mindkét kezével a kardjára támaszkodik. A szeme most már emberi, és nagyon fáradt.) Köszönöm. Csend van. Olyan régen... Mondd meg. Mindenkit megkérdeztem, de nem válaszoltak, csak lejjebb jöttek. Megszólalt a harang? Kijutottak?',
      '(He kneels, both hands resting on his sword. His eyes are human now, and very tired.) Thank you. It is quiet. It has been so long... Tell me. I asked everyone, but they never answered, they only came further down. Did the bell ring? Did they get out?',
      [quest('a_truth', 'Nem szólalt meg. Négyezer-tizenegyen maradtak bent.', 'It did not ring. Four thousand and eleven stayed behind.', 'truth', [setFlag('told_truth'), objective('m8_answer')]),
        quest('a_lie', 'Megszólalt. Mind kijutottak.', 'It rang. They all got out.', 'lie', [setFlag('told_lie'), objective('m8_answer')])]),
    truth: say(
      '(Sokáig nem mozdul.) Tudtam. Hallottam őket. Azt hittem, a hang teszi, hogy bántson. (Felnéz.) Köszönöm, hogy nem kíméltél. A királyokat mindig kímélik, ebből lesz a baj. Akkor most húzzuk meg. Ők még mindig várják.',
      '(For a long time he does not move.) I knew. I heard them. I thought it was the voice, trying to wound me. (He looks up.) Thank you for not sparing me. Kings are always spared; that is where the trouble starts. Then let us ring it now. They are still waiting for it.',
      [ask('bell', 'Mi lesz, ha megszólal?', 'What will happen when it rings?')]),
    lie: say(
      '(Lehunyja a szemét, és valami elengedi a vállát, ami negyven éve fogta.) Akkor jó. Akkor... jó. (Aztán egy fél mosoly.) Rosszul hazudsz. Iselde is rosszul hazudott, mindig megköszöntem neki. Gyere. Van még egy dolgunk.',
      '(He closes his eyes, and something that has gripped his shoulders for forty years lets go.) Good, then. Then... good. (And half a smile.) You are a poor liar. So was Iselde; I always thanked her for it. Come. We have one thing left to do.',
      [ask('bell', 'Mi az?', 'What is it?')]),
    bell: say(
      'Ami lent van, az nem gonosz. Üres, és mindent, ami üres, megtölt valaki hangja. Kell rá fedél. Vagy valaki tartja, a koronával a fején, és hallgat helyettünk. Vagy megszólal végre a harang, és mindenki, aki válaszolt neki, meghallja, hogy mehet haza. Akkor nem marad, akinek beszéljen. De aki meghúzza, annak ki kell bírnia, hogy közben a nevén szólítják.',
      'What lies below is not evil. It is empty, and whatever is empty fills up with someone’s voice. It needs a lid. Either somebody holds it, wearing the crown, and does the listening for the rest of us. Or the bell rings at last, and everyone who answered hears that they may go home. Then it will have nobody left to talk to. But whoever pulls the rope must bear being called by name all the while.',
      [quest('e_ring', 'Meghúzom a harangot.', 'I will ring the bell.', 'end_ring', [setFlag('ending_bell'), { do: 'prop', id: 'bell', state: 'active' }, { do: 'sfx', id: 'bell_big' }], { if: not(flag('hesper_forgiven')) }),
        quest('e_ring2', '(A lépcső felől lassú léptek. Hesper az, kezében a kötél vége.) „Majd én.”', '(Slow footsteps on the stair. It is Hesper, the end of the rope in her hand.) “Let me.”', 'end_hesper', [setFlag('ending_bell'), setFlag('hesper_rings'), { do: 'prop', id: 'bell', state: 'active' }, { do: 'sfx', id: 'bell_big' }], { if: flag('hesper_forgiven') }),
        quest('e_crown', 'Add ide a koronát.', 'Give me the crown.', 'end_crown', [setFlag('ending_crown'), { do: 'item', id: 'q_crown' }])]),
    end_ring: say(
      '(A harang megszólal, és a víz fölötted az egész tó magasságában beleremeg. Valaki a nevedet mondja, pontosan úgy, ahogy csak egyvalaki tudta. Nem engeded el a kötelet.) Menjetek, mondja a király a sötétnek. Mehettek. Nyitva a kapu.',
      '(The bell speaks, and the water above you trembles through the whole height of the lake. Someone says your name, exactly the way only one person ever could. You do not let go of the rope.) Go, the king tells the dark. You may go. The gate is open.',
      [quest('e_ok', '(Addig húzod, amíg az utolsó fény is ki nem ér.)', '(You keep on ringing until the last light is through.)', undefined, [setFlag('ending_chosen'), { do: 'cinematic', id: 'ending_bell' }, { do: 'teleport', to: spot('start') }, { do: 'time', hours: 5.6 }, { do: 'weather', w: 'clear' }])]),
    end_hesper: say(
      '(Hesper meghúzza. Kétszáztizenkét lépcső és negyven év van abban a mozdulatban. „Mama”, mondja valaki a sötétben. „Tudom, kicsim”, mondja Hesper, és nem áll meg.) A király fölemeli a fejét, mint aki végre meghallja, amire várt.',
      '(Hesper pulls. There are two hundred and twelve steps and forty years in that one movement. “Mama,” says someone in the dark. “I know, my love,” says Hesper, and does not stop.) The king lifts his head like one who at last hears what he was waiting for.',
      [quest('e_ok', '(Magukra hagyod őket. A harang még sokáig szól.)', '(You leave them to it. The bell goes on for a long time.)', undefined, [setFlag('ending_chosen'), { do: 'cinematic', id: 'ending_bell' }, { do: 'teleport', to: spot('start') }, { do: 'time', hours: 5.6 }, { do: 'weather', w: 'clear' }])]),
    end_crown: say(
      '(Könnyebb, mint gondoltad. Aztán egyszerre nagyon nehéz.) Ne válaszolj neki, mondja Aldric. Soha. Akkor se, ha kedves. Akkor a leginkább se. (Mire felnézel, már csak a kard van ott, a kőbe támasztva.)',
      '(It is lighter than you thought. Then, all at once, very heavy.) Do not answer it, says Aldric. Ever. Not even when it is kind. Least of all when it is kind. (When you look up only the sword is there, leaning against the stone.)',
      [quest('e_ok', '(Megtanulsz hallgatni.)', '(You learn to keep silent.)', undefined, [setFlag('ending_chosen'), { do: 'cinematic', id: 'ending_crown' }, { do: 'teleport', to: spot('start') }, { do: 'time', hours: 5.6 }, { do: 'weather', w: 'fog' }])]),
  },
};

export const REALM: NpcDef[] = [ilvane, quillon, maren, marenGuard, osric, gorrim, aldric];
