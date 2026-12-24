/** The people of Mereford. */
import type { NpcDef } from '../defs';
import { T } from '../defs';
import { spot } from '../spots';
import { active, all, alt, any, ask, bye, did, done, flag, none, not, now, objective, quest, say, setFlag, shop, start } from './dsl';

const tobin: NpcDef = {
  id: 'tobin', name: T('Tobin', 'Tobin'), title: T('csónakos', 'ferryman'), look: 'fisher', portrait: 'portrait/fisher', spot: spot('npc_tobin'),
  entry: [{ if: now('m1_tobin'), node: 'arrive' }, { if: active('m1'), node: 'hurry' }, { if: done('m8'), node: 'after' }, { node: 'hello' }],
  barks: [
    { text: T('Ma harminckét halat fogtam. Mind visszakérte magát.', 'Caught thirty-two fish today. All of them asked to be let back.') },
    { if: { night: true }, text: T('Éjjel nem evezek. A tó olyankor válaszol az evezőnek.', 'I don’t row at night. The lake answers the oar.') },
    { if: done('m8'), text: T('Csend van. Életemben először unom a tavat. Csodás érzés.', 'It’s quiet. For the first time in my life the lake bores me. Wonderful feeling.') },
  ],
  nodes: {
    arrive: say(
      'Na, partot értél. Előre kérem a viteldíjat, mert Merefordban az utóbbi időben sok a félbehagyott tartozás. (Kongás gördül végig a vízen, mélyről.) Hallod? Pont erről beszélek. Harang. A tó közepén. Ahol nincs harang.',
      'Well, that’s you ashore. I take payment up front, since Mereford has seen a good many debts left unfinished lately. (A toll rolls across the water from somewhere deep.) Hear that? That’s what I mean. A bell. In the middle of the lake. Where there is no bell.',
      [ask('a_bell', 'Akkor mi szól?', 'Then what is ringing?'), ask('a_where', 'Mi történik azokkal, akik hallják?', 'What happens to those who hear it?'),
        quest('go', 'Valaki van a parton. Megnézem.', 'There is someone on the shore. I’ll take a look.', undefined, [objective('m1_tobin')])]),
    a_bell: say(
      'A régi város harangja. Eldermere. Ott áll alattunk, templomostul, piacostul, és a nagyapám szerint a piac elég drága volt. Negyven éve nyomta le a víz. Három hete szól. Vagy a harang gondolta meg magát, vagy a víz.',
      'The bell of the old city. Eldermere. It stands below us, church, market and all; my grandfather used to say the market was overpriced. Forty years it’s been under. Three weeks it’s been ringing. Either the bell has changed its mind, or the water has.',
      [ask('a_where', 'És akik hallják?', 'And those who hear it?'), quest('go', 'Valaki van a parton. Megnézem.', 'There is someone on the shore. I’ll take a look.', undefined, [objective('m1_tobin')])]),
    a_where: say(
      'Bemennek a tóba. Szépen, sorban, papucsban. Tizenegyen eddig. A tó régen évente egy zoknit vett el tőlem, ennyi volt köztünk az egyezség. Most meg... Várj. Az ott nem Corin? Nell bátyja. Az a gyerek nem ébren jár.',
      'They walk into the lake. Nice and orderly, in their slippers. Eleven of them so far. The lake used to take one sock a year from me; that was our arrangement. But now... Hold on. Isn’t that Corin? Nell’s brother. That boy isn’t walking awake.',
      [quest('go', 'Megállítom.', 'I’ll stop him.', undefined, [objective('m1_tobin')])]),
    hurry: say('Ne velem beszélgess! A part arra van, a gyerek meg egyre mélyebben.', 'Don’t stand here chatting! The shore’s that way, and the boy’s getting deeper.', [bye('Megyek!', 'Going!')]),
    hello: say(
      'Jó napot, vagy ami annak látszik. Csónak van, halam van, válaszom kevés. Miből adhatok?',
      'Good day, or whatever passes for one. I have a boat, I have fish, and I’m short of answers. Which will it be?',
      [ask('lake', 'Mesélj a tóról.', 'Tell me about the lake.'), ask('city', 'Laktál a régi városban?', 'Did you live in the old city?'), ask('socks', 'Tényleg elviszi a zoknidat a tó?', 'Does the lake really take your socks?'), bye('Talán máskor.', 'Another time.')],
      { variants: [alt({ night: true }, 'Ülj le, ha nem sietsz. Én addig nem alszom, amíg az a harang be nem fejezi. Azóta sokat kártyázom magammal. Vesztésre állok.', 'Sit down if you’re in no hurry. I don’t sleep until that bell is done. I’ve been playing a lot of cards with myself since. I’m losing.')] }),
    lake: say('Mély. Ez a rövid változat. A hosszú az, hogy reggel sekély, délben mély, este pedig visszanéz. Úszni lehet benne, csak ne állj meg gondolkodni.', 'Deep. That’s the short version. The long one is that it’s shallow in the morning, deep at noon, and in the evening it looks back. You can swim in it, just don’t stop to think.', [ask('hello2', 'Még egy kérdés.', 'One more question.'), bye('Köszönöm.', 'Thank you.')]),
    city: say('Hatéves voltam. Kint aludtam a nagyapám csónakjában, mert veszekedtünk valami halon. Reggelre a csónak maradt, a város nem. Azóta nem veszekszem halon.', 'I was six. I slept out in my grandfather’s boat because we’d quarrelled over some fish. In the morning there was the boat and there wasn’t the city. I haven’t quarrelled over fish since.', [ask('hello2', 'Sajnálom.', 'I’m sorry.'), bye('Vigyázz magadra.', 'Look after yourself.')]),
    socks: say('Évente egyet. Mindig balosat. Már csak párosával nem veszek. Ha találsz lent egy kupac bal zoknit, az a tiéd.', 'One a year. Always the left. I’ve stopped buying them in pairs. If you find a heap of left socks down there, keep it.', [ask('hello2', 'Észben tartom.', 'I’ll bear it in mind.'), bye()]),
    hello2: say('Na, mi érdekel?', 'Well, what would you like to know?', [ask('lake', 'Mesélj a tóról.', 'Tell me about the lake.'), ask('city', 'Laktál a régi városban?', 'Did you live in the old city?'), ask('socks', 'Tényleg elviszi a zoknidat a tó?', 'Does the lake really take your socks?'), bye('Ennyi volt.', 'That was all.')]),
    after: say('Tegnap éjjel kieveztem a közepére. Csak úgy. Semmi nem szólt. Egy órát ültem ott, aztán elaludtam. Reggel mindkét zoknim megvolt.', 'I rowed out to the middle last night. Just because. Nothing rang. I sat there an hour and then fell asleep. In the morning I still had both socks.', [bye('Ez jó hír, Tobin.', 'That’s good news, Tobin.')]),
  },
};

const hesper: NpcDef = {
  id: 'hesper', name: T('Hesper Vane', 'Hesper Vane'), title: T('a falu vénje', 'village elder'), look: 'elder', portrait: 'portrait/elder', spot: spot('npc_hesper'),
  show: not(all(done('m8'), flag('hesper_rings'))),
  entry: [
    { if: now('m1_hesper'), node: 'first' }, { if: now('m2_hesper'), node: 'report' }, { if: now('m6_hesper'), node: 'truth' },
    { if: done('m8'), node: 'after' }, { if: any(active('m7'), active('m8')), node: 'wait' }, { if: active('m6'), node: 'uneasy' }, { if: done('m2'), node: 'seals' }, { if: active('m2'), node: 'asked' }, { node: 'busy' },
  ],
  barks: [
    { if: not(done('m6')), text: T('Éjfélkor tedd a fejedre a párnát. Ne gondolkodj. Csak a párna.', 'At midnight put the pillow over your head. Don’t think. Just the pillow.') },
    { if: done('m6'), text: T('Negyven éve nem aludtam ilyen jól, mint tegnap. Ez is furdalja a lelkemet.', 'I haven’t slept as well in forty years as I did last night. I feel guilty about that too.') },
  ],
  nodes: {
    busy: say('Nem most, kérlek. Valaki megint nyitva hagyta az ajtaját.', 'Not now, please. Somebody has left their door open again.', [bye()]),
    first: say(
      'Szóval te húztad ki. Corin élni fog. Szégyelli magát, ami jó jel, a halottak nem szoktak. Hesper vagyok. Itt engem kérdeznek, ha baj van, és én szoktam úgy tenni, mintha tudnám a választ.',
      'So you are the one who pulled him out. Corin will live. He is ashamed of himself, which is a good sign; the dead seldom are. I am Hesper. People here ask me when there is trouble, and I make a habit of seeming to know the answer.',
      [ask('f_what', 'Mi szól a tóban?', 'What is ringing in the lake?'), ask('f_woke', 'Corin megállt, amikor megszólalt a harang.', 'Corin stopped when the bell rang.'),
        quest('f_help', 'Segíteni akarok.', 'I want to help.', 'f_task', [])]),
    f_what: say(
      'Eldermere harangja. Aldric király negyven éve vízbe fojtotta a saját fővárosát, és vele ment ő is. Azóta hallgatott mind a kettő. Hogy miért tette? Kérdezz mást, ha lehet. Bármi mást.',
      'The bell of Eldermere. Forty years ago King Aldric drowned his own capital and went down with it. They had both been silent since. Why he did it? Ask me something else, if you can. Anything else.',
      [ask('f_woke', 'Corin megállt, amikor megszólalt a harang.', 'Corin stopped when the bell rang.'), quest('f_help', 'Segíteni akarok.', 'I want to help.', 'f_task', [])]),
    f_woke: say(
      '(Egy pillanatig túl sokáig hallgat.) Összezavarodott, az az igazság. Éjjel az ember sok mindent összecserél. Melyik volt előbb, a láb vagy a harang. Hagyd ezt.',
      '(She is silent a moment too long.) He was confused, that is the truth of it. At night one mixes things up. Which came first, the foot or the bell. Leave it be.',
      [quest('f_help', 'Akkor mondd meg, miben segíthetek.', 'Then tell me how I can help.', 'f_task', [])]),
    f_task: say(
      'Hányan mentek be, ki mit hallott, és mit tudnak a várról: ezt kérdezd ki. Velem már nem beszélnek róla. Odile számolja a szobákat, Amabel ápolja azokat, akiket kihúztunk, Brannoc meg úgyis a várról beszél, ha kérdezed, ha nem. Aludj előbb egyet. Párnával a fejeden.',
      'Find out how many have gone in, what each of them heard, and what anyone knows about the castle. They no longer speak of it with me. Odile counts the rooms, Amabel nurses those we pulled out, and Brannoc will talk about the castle whether you ask him or not. But sleep first. With the pillow over your head.',
      [quest('f_done', 'Reggel elkezdem.', 'I’ll begin in the morning.', undefined, [objective('m1_hesper'), { do: 'time', hours: 7.5 }, { do: 'heal' }])]),
    asked: say('Odile, Amabel, Brannoc. Ebben a sorrendben gyorsabb: Odile rövid, Brannoc nem.', 'Odile, Amabel, Brannoc. It is quicker in that order: Odile is brief and Brannoc is not.', [bye()]),
    report: say(
      'Látom az arcodon, hogy végigjártad őket. Mondd.',
      'I can see from your face that you have been to all three. Tell me.',
      [ask('r_names', 'Mindenkit a nevén hívtak. Mindenkit egy halottja.', 'Each was called by name. Each by someone they had lost.'), ask('r_gate', 'A várat három pecsét zárja.', 'Three seals lock the castle.')]),
    r_names: say(
      '(A kötényébe törli a kezét, pedig száraz.) Igen. Ez... igen. Azt hiszem, a király hívja őket. Magányos odalent. Vissza kell mennünk a várba, ott maradt minden irata. Ha tudjuk, mit engedett ki, tudni fogjuk, hogyan zárja be valaki.',
      '(She dries her hands on her apron, though they are dry.) Yes. That is... yes. I believe it is the king who calls them. It must be lonely down there. We have to get back into the castle; all his papers stayed behind. If we know what he let out, we shall know how someone might shut it in again.',
      [ask('r_gate', 'A várat három pecsét zárja.', 'Three seals lock the castle.')]),
    r_gate: say(
      'Három pecsét, három őrző. Ilvane a Suttogó-erdőben: ő beszélni fog veled, csak légy türelmes, nála a „mindjárt” egy évszak. Caer Vaelben egy kő őrzi a másodikat, az nem beszél. A harmadik Ros kapitányé volt. Ő meghalt. A lánya él, és ez a rosszabb hír.',
      'Three seals, three wardens. Ilvane in the Whisperwood: she will talk to you, only be patient, her “in a moment” is a season. At Caer Vael a stone keeps the second, and that one does not talk. The third belonged to Captain Ros. He is dead. His daughter is alive, and that is the worse news.',
      [quest('r_go', 'Meghozom a pecséteket.', 'I will bring the seals.', undefined, [objective('m2_hesper'), { do: 'item', id: 'potion_health', n: 2 }]), ask('r_how', 'Honnan tudsz ennyit?', 'How do you know so much?')]),
    r_how: say(
      'Ott laktam. Volt egy kisfiam, és volt egy munkám, magasan, sok lépcsővel. Ennyi elég lesz mára. Kérlek.',
      'I lived there. I had a little boy, and I had work, high up, with a great many stairs. That will do for today. Please.',
      [quest('r_go', 'Meghozom a pecséteket.', 'I will bring the seals.', undefined, [objective('m2_hesper'), { do: 'item', id: 'potion_health', n: 2 }])]),
    seals: say('Az erdő nyugatra van, Caer Vael keleten, a tábor délkeleten. Bármelyikkel kezdheted. Én a Suttogó-erdővel kezdeném, ott legalább köszönnek, mielőtt harapnak.', 'The wood lies west, Caer Vael east, the camp south-east. Begin where you like. I would begin with the Whisperwood; there at least they greet you before they bite.',
      [ask('s_son', 'Mesélnél a fiadról?', 'Would you tell me about your son?'), bye()]),
    s_son: say('Tamnak hívták. Hatéves volt, és félt a sötétben, ezért ha hazaértem a munkából, mindig énekeltem a lépcsőn, hogy tudja, én jövök. Ősszel vitte el a láz. A város télen ment utána. Ennyi.', 'His name was Tam. He was six and afraid of the dark, so when I came home from work I would sing on the stairs, to let him know it was me. A fever took him in the autumn. The city followed in winter. That is all.', [bye('Köszönöm, hogy elmondtad.', 'Thank you for telling me.', [setFlag('knows_tam')])]),
    uneasy: say('Megvannak a pecsétek. Akkor bemész. (Az ablakon túl a várat nézi.) Ha találsz ott leveleket... mindet hozd ide. Ne olvasd el. Vagy olvasd el. Nem tudom, melyik a jobb.', 'You have the seals. Then you are going in. (She looks past the window at the castle.) If you find letters there... bring them all to me. Do not read them. Or do. I no longer know which is better.', [bye()]),
    truth: say(
      'Elolvastad. Látom, mert nem köszöntél. (Leteszi a kosarat.) Én voltam a harangozó. Kétszáztizenkét lépcső. Este tízkor hozták a parancsot: húzzam meg, és ne hagyjam abba, amíg az utolsó ember is ki nem ért a kapun.',
      'You have read it. I can tell, since you did not say good day. (She sets her basket down.) I was the bell ringer. Two hundred and twelve steps. At ten in the evening they brought me the order: ring it, and do not stop until the last soul is through the gate.',
      [ask('t_why', 'Miért nem húztad meg?', 'Why didn’t you ring it?')]),
    t_why: say(
      'Mert megszólalt Tam. A lépcsőn, mögöttem, a sötétben. Azt mondta: „Mama, ne húzd meg. Felébresztesz.” Leültem mellé. Énekeltem neki. Éjfélkor jött a víz, és én fent voltam a toronyban, szárazon, és még mindig énekeltem.',
      'Because Tam spoke. On the stairs, behind me, in the dark. He said, “Mama, don’t ring it. You’ll wake me.” I sat down beside him. I sang to him. At midnight the water came, and I was up in the tower, dry, and I was still singing.',
      [quest('t_forgive', 'Az a hang bárkit rávett volna.', 'That voice would have swayed anyone.', 't_end', [setFlag('hesper_forgiven')]), quest('t_blame', 'Négyezer-tizenegy ember halt meg.', 'Four thousand and eleven people died.', 't_hard', [setFlag('hesper_blamed')]), quest('t_silent', '(Leülsz mellé, és nem szólsz semmit.)', '(You sit down beside her and say nothing.)', 't_end', [setFlag('hesper_forgiven')])]),
    t_hard: say('Négyezer-tizenegy. Tudom. Minden éjjel megszámolom őket elalvás előtt. Mások bárányt számolnak.', 'Four thousand and eleven. I know. I count them every night before I sleep. Other people count sheep.', [ask('t_end', 'Mit tegyünk most?', 'What do we do now?')]),
    t_end: say(
      'Akkor nem ő csalogatja őket. Aldric a harangot húzza. Negyven éve az a dolga, hogy tartsa a fedelet, és most, hogy fogy az ereje, azt teszi, amit nekem kellett volna: figyelmeztet. A hang csalogat. A harang ébreszt. Corin megmondta, én meg elhallgattattam. Itt a kripta kulcsa. A harangkötélről való a karika.',
      'Then it is not he who lures them. Aldric is ringing the bell. For forty years his task has been to hold the lid, and now that his strength is failing he does what I should have done: he warns us. The voice lures. The bell wakes. Corin said so, and I hushed him. Here is the key to the crypt. The ring on it came off the bell rope.',
      [quest('t_go', 'Lemegyek hozzá.', 'I will go down to him.', undefined, [objective('m6_hesper')])]),
    wait: say('Ha megkérdezi, megszólalt-e a harang... nem tudom, mit mondanék a helyedben. Negyven éve gondolkodom rajta.', 'If he asks whether the bell rang... I do not know what I would say in your place. I have been thinking about it for forty years.', [bye()]),
    after: say('Köszönöm. Nem mondok többet, mert elrontanám. A párnát visszatettem a fejem alá.', 'Thank you. I shan’t say more, I would only spoil it. I have put the pillow back beneath my head.', [bye('Pihenj, Hesper.', 'Rest, Hesper.')]),
  },
};

const nell: NpcDef = {
  id: 'nell', name: T('Nell', 'Nell'), title: T('listaíró', 'keeper of lists'), look: 'child', portrait: 'portrait/child', spot: spot('npc_nell'),
  entry: [
    { if: now('m8_home'), node: 'home' }, { if: now('s1_nell'), node: 'names' }, { if: active('m1'), node: 'corin' }, { if: active('s_names'), node: 'looking' },
    { if: all(none('s_names'), done('m1')), node: 'list' }, { if: done('m8'), node: 'end' }, { node: 'later' },
  ],
  barks: [
    { if: active('m1'), text: T('Corin!', 'Corin!') },
    { text: T('Te is rajta vagy a listámon. Azok között, akik még megvannak.', 'You’re on my list too. With the ones we still have.') },
    { text: T('Tobinnak eddig negyven zoknija tűnt el. Azt is írom.', 'Tobin has lost forty socks so far. I write that down as well.') },
  ],
  nodes: {
    corin: say('Ő a bátyám. Már ment, mielőtt a harang szólt. Mondtam mindenkinek, de azt mondták, biztos álmodtam. Nem álmodtam. Írtam.', 'He’s my brother. He was already walking before the bell rang. I told everyone, and they said I must have dreamt it. I wasn’t dreaming. I was writing.', [bye('Hiszek neked.', 'I believe you.')]),
    list: say('Tizenegyen mentek be a tóba. Mindet felírtam, hogy ne a víznél legyen a nevük. De ötükről nem tudok semmit, csak hogy hogy hívták őket. Az kevés. Aki csak egy név, azt könnyű elfelejteni.', 'Eleven people walked into the lake. I wrote them all down, so the water wouldn’t have their names. But for five of them I don’t know anything except what they were called. That’s not enough. Someone who’s only a name is easy to forget.',
      [quest('take', 'Keresek tőlük valamit a parton.', 'I’ll look for something of theirs along the shore.', 'taken', [start('s_names')]), ask('why', 'Miért írod fel őket?', 'Why do you write them down?'), bye('Most nem tudok segíteni.', 'I can’t help just now.')]),
    why: say('Mert a felnőttek azt mondják, „akik elmentek”. Mintha vásárba mentek volna. Volt nevük. Az egyiknek pontyos esernyője is.', 'Because the grown-ups say “those who have gone”. As if they’d gone to market. They had names. One of them had an umbrella with a carp on it.', [quest('take', 'Megkeresem az emlékeiket.', 'I’ll find their keepsakes.', 'taken', [start('s_names')]), bye()]),
    taken: say('A víz mindig ugyanoda teszi le, amit nem kér. A móló alá, a déli öbölbe, a várút tövéhez, meg a keleti partra. Írom, hogy elindultál. Azt is írom majd, hogy visszajöttél.', 'The water always leaves what it doesn’t want in the same places. By the pier, in the south bay, at the foot of the castle road, and on the east shore. I’m writing down that you left. I’ll write down that you came back, too.', [bye('Úgy lesz.', 'You will.')]),
    looking: say('Még hiányzik valami. Számolom.', 'There’s still something missing. I’m counting.', [bye('Keresem tovább.', 'I’ll keep looking.')]),
    names: say(
      '(Kiteszi őket sorban a deszkára.) Ez a kulcs Mariáé volt, aki sosem zárt be semmit. Ez a szemüveg az öreg Perriné, ő szokott nekem olvasni. Ez Wat sípja, ez Lisbet gyűszűje, ez pedig... ez Joss kiskocsija. Kész. Most már nem csak nevek.',
      '(She lays them out in a row on the planks.) This key was Maria’s, who never locked anything. These spectacles are Old Perrin’s, he used to read to me. This is Wat’s whistle, this is Lisbet’s thimble, and this... this is Joss’s little cart. There. Now they’re not just names.',
      [quest('read', 'Olvasd fel őket. Hangosan, a tó felé.', 'Read them out. Loud, towards the lake.', 'read', [setFlag('names_read')]), quest('keep', 'Tartsd meg a listát. Az a biztos.', 'Keep the list. That’s the safest.', 'read', [setFlag('names_kept')])]),
    read: say('(Összehajtja a papírt, nagyon kicsire.) Jó. Ezt neked csináltam, mert te nem mentél be. Ne veszítsd el. Ha mégis, azt is felírom.', '(She folds the paper up very small.) All right. I made this for you, because you didn’t go in. Don’t lose it. If you do, I’ll write that down too.', [quest('ring', 'Nem veszítem el.', 'I won’t lose it.', undefined, [objective('s1_nell')])]),
    later: say('Corin jobban van. Kicsit bámul. Azt mondja, valaki szólította, de nem árulja el, ki. Pedig tudom. Anyu volt.', 'Corin’s better. He stares a bit. He says somebody called him but he won’t tell me who. I know, though. It was Mum.', [bye('Vigyázz rá.', 'Look after him.')]),
    home: say(
      'Visszajöttél! Írom. (Írja.) Éjfélkor kint voltunk mindannyian. Szólt a harang. Aztán fények jöttek ki a vízből, rengeteg, és mentek fel az úton, szépen, mint akik végre tudják, merre van a kapu. Utána csend lett. Corin azt mondta, olyan, mintha valaki becsukott volna egy ajtót egy hideg szobán.',
      'You came back! I’m writing that down. (She writes.) We were all outside at midnight. The bell rang. Then lights came out of the water, ever so many, and went up the road, nicely, like people who finally know where the gate is. And then it was quiet. Corin said it was as if someone had shut the door of a cold room.',
      [quest('h_done', 'Írd azt a végére: vége.', 'Write this at the bottom: the end.', 'h_last', [objective('m8_home')], { if: not(flag('ending_crown')) }),
        quest('h_done2', '(Hallgatsz. Valahol lent valaki épp kimondja a nevedet.)', '(You say nothing. Somewhere below, someone is just saying your name.)', 'h_crown', [objective('m8_home')], { if: flag('ending_crown') })]),
    h_last: say('Azt nem. Csak azt írom, hogy „mára ennyi”. Hátha lesz holnap is valami.', 'Not that. I’ll just put “that’s all for today”. In case there’s something tomorrow.', [bye('Mára ennyi.', 'That’s all for today.')]),
    h_crown: say('Furcsán nézel. Úgy, mint Corin szokott. (Fogja a kezedet, két ujjal.) Ha rád szól valaki onnan, szólj nekem. Én hangosabb vagyok.', 'You’ve got a funny look. Like Corin gets. (She takes your hand, by two fingers.) If somebody calls you from down there, tell me. I’m louder.', [bye('Szólok, Nell.', 'I will, Nell.')]),
    end: say('Új listát kezdtem. Akik visszajöttek. Te vagy az első. Kicsit rövid még.', 'I’ve started a new list. People who came back. You’re the first. It’s a bit short so far.', [bye('Majd hosszabb lesz.', 'It will get longer.')]),
  },
};

const corin: NpcDef = {
  id: 'corin', name: T('Corin', 'Corin'), title: T('Nell bátyja', 'Nell’s brother'), look: 'villager_m', portrait: 'portrait/fisher', spot: spot('npc_corin'),
  show: any(did('m1_fight'), done('m1')),
  entry: [{ if: now('m1_corin'), node: 'wake' }, { if: done('m6'), node: 'right' }, { node: 'hello' }],
  barks: [{ text: T('Bocsánat. Mindenért. Általában.', 'Sorry. For everything. In general.') }, { if: { night: true }, text: T('Ma Nell odakötötte a lábam az ágyhoz. Pisilni jöttem ki, visszamegyek.', 'Nell tied my foot to the bed tonight. I only came out for a moment, I’m going back.') }],
  nodes: {
    wake: say(
      '(Vacog, de a szeme már rád néz, nem át rajtad.) Miért vagyok vizes? Aludtam. Az ágyamban aludtam. Anyám szólt, hogy kész a vacsora... Anyám két éve halott. Aztán megszólalt a harang, és ott álltam derékig a tóban.',
      '(He is shivering, but his eyes are on you now and not looking through you.) Why am I wet? I was asleep. I was asleep in my bed. My mother called to say supper was ready... My mother’s been dead two years. Then the bell rang and I was standing in the lake up to my waist.',
      [ask('w_order', 'Szóval előbb hívott, és csak aztán szólt a harang?', 'So she called first, and the bell came after?'), quest('w_go', 'Menj haza a húgodhoz. Beszélek Hesperrel.', 'Go home to your sister. I’ll speak with Hesper.', undefined, [objective('m1_corin')])]),
    w_order: say('Igen. Azt hiszem. A harang... az fájt. De attól lettem ébren. Ez butaság, ugye? Mindenki a harangtól fél.', 'Yes. I think so. The bell... it hurt. But it’s what woke me. That’s silly, isn’t it? Everyone’s afraid of the bell.', [quest('w_go', 'Nem butaság. Menj haza, beszélek Hesperrel.', 'It isn’t silly. Go home, I’ll speak with Hesper.', undefined, [objective('m1_corin'), setFlag('corin_clue')])]),
    hello: say('Jól vagyok. Mindenki kérdezi. Nell négyszer naponta, írásban. Jól vagyok. Csak néha figyelek, hogy nem szól-e... tudod. Valaki.', 'I’m fine. Everyone asks. Nell asks four times a day, in writing. I’m fine. It’s only that sometimes I listen in case... you know. Someone.', [ask('miss', 'Hiányzik?', 'Do you miss her?'), bye('Tarts ki.', 'Hang in there.')]),
    miss: say('Az a legrosszabb, hogy pontosan úgy mondta. Hogy „gyere, kihűl”. Aki ilyen jól utánoz valakit, az nagyon figyelhet.', 'The worst of it is that it had her exactly. “Come on, it’s getting cold.” Anyone who can imitate a person that well must be listening very closely.', [bye('Vigyázz magadra, Corin.', 'Take care, Corin.')]),
    right: say('Hesper bocsánatot kért tőlem. Tőlem! Azt mondta, igazam volt a haranggal. Még sose volt igazam semmivel. Nem tudom, mit kell ilyenkor csinálni a kezemmel.', 'Hesper apologised to me. To me! She said I was right about the bell. I’ve never been right about anything. I don’t know what one does with one’s hands.', [bye('Szokd meg.', 'Get used to it.')]),
  },
};

const odile: NpcDef = {
  id: 'odile', name: T('Odile Barrow', 'Odile Barrow'), title: T('a Száraz Csizma fogadósa', 'innkeeper of the Dry Boot'), look: 'innkeeper', portrait: 'portrait/innkeeper', spot: spot('npc_odile'),
  entry: [{ if: now('m2_odile'), node: 'rooms' }, { if: now('s2_odile'), node: 'boot_back' }, { node: 'hello' }],
  barks: [
    { text: T('Tizenegy szoba, tizenegy ágynemű. Mindet kimostam. Nem tudom, miért.', 'Eleven rooms, eleven sets of linen. I washed them all. I couldn’t tell you why.') },
    { if: active('s_boot'), text: T('Egy csizma nem sétál el magától. Egy pár talán. De egy?', 'One boot doesn’t walk off by itself. A pair, perhaps. But one?') },
    { if: done('s_boot'), text: T('A csizma szolgálatban, a leves a tűzön. Rend van.', 'The boot’s on duty and the soup’s on the fire. All’s right.') },
  ],
  nodes: {
    hello: say('Száraz Csizma, leves van, szoba is, sajnos több, mint kellene. Mit hozhatok?', 'The Dry Boot. We’ve soup, and rooms too, more of them than there should be. What can I bring you?',
      [shop('inn', 'Ételt az útra.', 'Food for the road.'), quest('boot', 'Miért üres a cégér helye?', 'Why is there no sign on the hook?', 'boot', [], { if: all(none('s_boot'), done('m1')) }), ask('name', 'Honnan a fogadó neve?', 'Where does the inn get its name?'), { id: 'rest', kind: 'talk', to: 'rest', text: T('Pihennék egyet. (reggelig)', 'I’d like to rest. (until morning)') }, bye()]),
    rest: say('Kettes szoba. Az ajtót bezárom kívülről, ne vedd zokon. Ez most itt házirend.', 'Room two. I’ll lock the door from the outside, don’t take it personally. It’s house rules these days.', [bye('Jó éjszakát.', 'Good night.', [{ do: 'time', hours: 7 }, { do: 'heal' }])]),
    name: say('Az alapító dédanyám átkelt a tavon viharban, lovon, és egyedül a bal csizmája maradt száraz. Azt mondta, erre lehet építeni. Nem mondta, hogy vízálló volt, a család azóta vitázik rajta.', 'My great-grandmother, who founded it, crossed the lake on horseback in a storm, and only her left boot stayed dry. She said that was something to build on. She never claimed it was waterproof; the family has argued about it since.', [ask('hello', 'Értem.', 'I see.'), bye()]),
    rooms: say('Hogy hányan? Tizenegyen. Tudom, mert én mosok. Mind úgy ment el, hogy az ágyat megvetette maga után. Aki menekül valami elől, az nem vet ágyat. Aki úgy tudja, hogy várják valahol, az igen.', 'How many? Eleven. I know because I do the laundry. Every one of them made the bed before going. A person running from something doesn’t make the bed. A person who thinks they’re expected somewhere does.',
      [ask('rooms2', 'Mondtak valamit előtte?', 'Did they say anything beforehand?'), quest('rooms_ok', 'Ez sokat segít.', 'That helps a great deal.', undefined, [objective('m2_odile')])]),
    rooms2: say('A vendégkönyvbe írtak. Az asszony énekelt, a testvér füttyentett, a kutya ugatott. Csupa halott, és csupa kedves dolog. Ha valami szörnyűt hallanának, elszaladnának. Ezért rosszabb.', 'They wrote it in the guest book. A wife was singing, a brother whistled, a dog barked. All of them dead, and all of it lovely. If they heard something dreadful they would run. That’s what makes it worse.', [quest('rooms_ok', 'Köszönöm, Odile.', 'Thank you, Odile.', undefined, [objective('m2_odile')])]),
    boot: say('Ellopták! Bandita lopta el, kettő is látta, és nevettek rajta. Az a csizma nyolcvan éve nem ért vízhez. A déli úton jár az illető, fél pár csizmában, és azt hiszi, ez vicces. Hozd vissza, és megvarrom hozzá a párját neked.', 'Stolen! A bandit took it, two people saw, and they were laughing. That boot hasn’t touched water in eighty years. The fellow is out on the south road wearing half a pair, and he thinks it’s funny. Bring it back and I’ll stitch you its partner.',
      [quest('boot_yes', 'Megkeresem a tolvajt.', 'I’ll find the thief.', undefined, [start('s_boot')]), bye('Most ennél nagyobb gondok vannak.', 'There are bigger troubles just now.')]),
    boot_back: say('(Alaposan megvizsgálja a talpát.) Száraz. Pocsolyákon át hozta, és száraz. Dédanyám, kérlek alássan bocsánatot. Tessék, itt a párja. Együtt hordd őket, így is csak kölcsön.', '(She inspects the sole at length.) Dry. He dragged it through puddles and it’s dry. Great-grandmother, I beg your pardon. Here, this is its partner. Wear them together, and mind, it’s only a loan.', [quest('boot_ok', 'Vigyázok rájuk.', 'I’ll take good care of them.', undefined, [objective('s2_odile'), { do: 'take', id: 'q_boot' }])]),
  },
};

const amabel: NpcDef = {
  id: 'amabel', name: T('Amabel nővér', 'Sister Amabel'), title: T('gyógyító', 'healer'), look: 'healer', portrait: 'portrait/priest', spot: spot('npc_amabel'),
  entry: [{ if: now('m2_amabel'), node: 'patients' }, { node: 'hello' }],
  barks: [{ text: T('Málna! A málna elnyomja a gyökér ízét. A gyökérét nem kérdezed, jó?', 'Raspberry! Raspberry hides the taste of the root. Don’t ask about the root, all right?') }, { if: { class: 'cleric' }, text: T('Ó, egy kolléga! Hoztál saját kötszert?', 'Oh, a colleague! Did you bring your own bandages?') }],
  nodes: {
    hello: say('Ülj le, tedd ki a nyelved, hol fáj? Vagy csak vásárolni jöttél? Az is jó, az gyorsabban gyógyul.', 'Sit down, tongue out, where does it hurt? Or have you only come to buy? That’s fine too, that heals faster.',
      [shop('healer', 'Italokat vennék.', 'I’d like some potions.'), quest('heal', 'Elláthatnád a sebeimet.', 'You could see to my wounds.', 'healed', [{ do: 'heal' }]), ask('voice', 'Te hallottad a hangot?', 'Have you heard the voice?'), bye()]),
    healed: say('Kész. Csíp? Akkor hat. Nem csíp? Akkor is hat, csak lassabban hiszed el.', 'Done. Does it sting? Then it’s working. It doesn’t? It’s still working, you’ll just take longer to believe it.', [bye('Köszönöm.', 'Thank you.')]),
    patients: say('Négyet húztunk ki idejében. Mind a négyen azt mondják, szólították őket. A nevükön. Az egyiket a becenevén, amit csak a nagyanyja tudott. Én leírtam mindent, hátha betegség. Tudod, mi a közös bennük? Mindegyik elveszített valakit, és egyik sem búcsúzott el.', 'We got four of them out in time. All four say they were called. By name. One of them by a pet name only his grandmother knew. I’ve written it all down in case it’s an illness. Do you know what they have in common? Each lost somebody, and none of them had said goodbye.',
      [ask('patients2', 'Ki nem veszített el senkit?', 'Who hasn’t lost somebody?'), quest('p_ok', 'Ezt elmondom Hespernek.', 'I’ll tell Hesper.', undefined, [objective('m2_amabel')])]),
    patients2: say('Pontosan. Ezért nem alszom. (Elmosolyodik, de csak a felén.) Három hete naponta főzök magamnak nyugtatót, és naponta beadom valaki másnak. Vigyél belőle te is. Várj, nem, ez a köhögés elleni.', 'Exactly. That’s why I don’t sleep. (She smiles, but only on one side.) For three weeks I’ve been brewing myself a calming draught every day, and every day I give it to someone else. Take one. Wait, no, that’s the cough mixture.', [quest('p_ok', 'Köszönöm, nővér.', 'Thank you, Sister.', undefined, [objective('m2_amabel'), { do: 'item', id: 'potion_health', n: 1 }])]),
    voice: say('Igen. (Rendezgeti az üvegeket.) A mesternőm volt. Azt mondta, félrecímkéztem valamit. Kimentem a mólóig, hogy megkérdezzem, mit. Tobin ott ült, és megkérdezte, jobb vagy bal zokniban vagyok-e. Azóta minden reggel átnézem a címkéket.', 'Yes. (She rearranges the bottles.) It was my old teacher. She said I had mislabelled something. I went out as far as the pier to ask her what. Tobin was sitting there and asked whether I was wearing a left sock or a right. I check the labels every morning now.', [bye('Örülök, hogy Tobin ott volt.', 'I’m glad Tobin was there.')]),
  },
};

const brannoc: NpcDef = {
  id: 'brannoc', name: T('Brannoc Flint', 'Brannoc Flint'), title: T('kovács', 'smith'), look: 'smith', portrait: 'portrait/smith', spot: spot('npc_brannoc'),
  entry: [{ if: now('m2_brannoc'), node: 'castle' }, { if: now('s6_brannoc'), node: 'stamped' }, { node: 'hello' }],
  barks: [{ text: T('Kalapács, vas, víz, csend. Ebből három van.', 'Hammer, iron, water, silence. I’ve got three of those.') }, { if: { race: 'dwarf' }, text: T('Végre valaki, akivel egy magasságban lehet beszélni.', 'At last, somebody I can talk to at a sensible height.') }, { if: done('s_bill'), text: T('(Fütyül. Rosszul.)', '(He whistles. Badly.)') }],
  nodes: {
    hello: say('Ha éles, tompa volt. Ha tompa, éles lesz. Ha törött, hazudj, hogy ki törte el. Mit hoztál?', 'If it’s sharp, it was blunt. If it’s blunt, it’ll be sharp. If it’s broken, lie about who broke it. What have you got?',
      [shop('smith', 'Erősítsd meg a felszerelésemet.', 'Strengthen my gear.'), quest('bill', 'Mi az a papír a falon?', 'What’s that paper on the wall?', 'bill', [], { if: all(none('s_bill'), done('m2')) }), ask('trade', 'Hogy megy az üzlet?', 'How’s business?'), bye()]),
    trade: say('Lakatot csinálok. Három hete csak lakatot. Kívülre. Ilyen falut még nem láttál, ahol az ember azért fizet, hogy bezárják. Én meg kovácsolom, és közben remélem, hogy nálam nem kopog senki.', 'I make locks. Nothing but locks for three weeks. For the outside of doors. You won’t have seen a village where folk pay to be shut in. I forge them, and hope meanwhile that nobody comes knocking for me.', [bye('Kitartást.', 'Keep at it.')]),
    castle: say('A VÁR? Az alapokkal semmi baj nem volt! Apám rakta. Nyolc láb gránit, ólommal kiöntve. Negyven éve hallgatom, hogy „elsüllyedt, biztos rossz volt az alap”. Nem süllyedt el! ELÁRASZTOTTÁK! Az két külön szakma!', 'THE CASTLE? There was nothing wrong with the foundations! My father laid them. Eight feet of granite, sealed with lead. For forty years I’ve heard, “it sank, must’ve been the foundations”. It did not sink! It was FLOODED! Those are two different trades!',
      [ask('castle2', 'És hogyan lehet bejutni?', 'And how does one get in?'), ask('castle3', 'Ki árasztotta el?', 'Who flooded it?')]),
    castle3: say('A király. Volt egy zsilip, azt is mi építettük, arra szolgált, hogy a tó kint maradjon. Az éjjel fordítva használta. És figyelj ide: két órával előtte leküldött egy embert, hogy a kapuk legyenek kitámasztva. Nyitva. Aki öl, az nem támaszt ki kaput.', 'The king. There was a sluice, we built that too, meant to keep the lake out. That night he used it the other way round. And mark this: two hours earlier he sent a man down to have the gates propped. Open. A man who means murder doesn’t prop the gates.', [ask('castle2', 'Hogyan lehet most bejutni a várba?', 'How does one get into the castle now?')]),
    castle2: say('Sehogy. Három pecsétes zár, törpe munka, úgyhogy ne is próbáld. A pecsétek az őrzőknél. Hesper tudja, kik azok, ő mindent tud, csak a felét nem mondja. Nesze, ez meg legyen nálad, puszta kézzel ne menj sehová.', 'You don’t. A lock of three seals, dwarf work, so don’t even try. The wardens have the seals. Hesper knows who they are; she knows everything and leaves out half. Here, take this along, don’t go anywhere empty-handed.', [quest('c_ok', 'Köszönöm, Brannoc.', 'Thank you, Brannoc.', undefined, [objective('m2_brannoc'), { do: 'item', id: '*chest', rarity: 'fine' }, { do: 'item', id: 'iron_scrap', n: 4 }])]),
    bill: say('Az nem papír, az számla. A vár alapjai, 1. tétel: gránit. 2. tétel: ólom. 3. tétel: „türelem”. Apám kiállította, a király átvette, aztán jött a víz. Nem kell a pénz. De ha jársz a várban, és van ott bárki, akinek még van pecsétje, üttesd rá, hogy átvették.', 'That’s not a paper, that’s a bill. Castle foundations. Item one, granite. Item two, lead. Item three, “patience”. My father drew it up, the king accepted it, and then came the water. I don’t want the money. But if you’re ever at the castle, and there’s anyone left who has a stamp, get it marked as received.', [quest('bill_yes', 'Elviszem a számlát.', 'I’ll take the bill.', undefined, [start('s_bill')]), bye('Ez most várhat.', 'That can wait.')]),
    stamped: say('(Kétszer elolvassa. Aztán egyszer hátulról is.) „Az alapokkal nem volt baj.” Ez az ő pecsétje. Ez a királyi pecsét. (Megfordul, és nagyon sokáig keres egy szöget, amely ott van a kezében.) Tessék. Ez nem fizetség. Ez hála, az többe kerül.', '(He reads it twice. Then once more from the back.) “Nothing wrong with the foundations.” That’s the stamp. That’s the royal stamp. (He turns away and spends a very long time looking for a nail that is in his hand.) Here. This isn’t payment. It’s thanks, that costs more.', [quest('st_ok', 'Apád büszke lenne.', 'Your father would be proud.', undefined, [objective('s6_brannoc')])]),
  },
};

const pipkin: NpcDef = {
  id: 'pipkin', name: T('Pipkin Underfold', 'Pipkin Underfold'), title: T('kereskedő', 'trader'), look: 'merchant', portrait: 'portrait/merchant', spot: spot('npc_pipkin'),
  entry: [{ node: 'hello' }],
  barks: [{ text: T('Füldugó! Friss füldugó! Éjfélre ajánlott!', 'Earplugs! Fresh earplugs! Recommended for midnight!') }, { text: T('Három arany, neked kettő, hogy másnak öt legyen.', 'Three gold, for you two, so that I can charge the next one five.') }, { if: { race: 'halfling' }, text: T('Rokon! Neked is teljes ár. A rokonság erkölcs, nem kedvezmény.', 'Cousin! Full price for you as well. Kinship is a virtue, not a discount.') }],
  nodes: {
    hello: say('Pipkin Underfold, válogatott áruk, válogatás nélkül. Minden darab eredeti, a kérdés csak az, hogy micsoda. Nézelődsz, vagy vásárolsz? A nézelődés is ingyen van. Egyelőre.', 'Pipkin Underfold, selected wares, unselected. Every piece is genuine; the only question is a genuine what. Browsing or buying? Browsing is free as well. For now.',
      [shop('general', 'Mutasd, mid van.', 'Show me what you have.'), ask('honest', 'Honnan van az áru?', 'Where do you get your stock?'), ask('stay', 'Miért nem mész innen biztonságosabb helyre?', 'Why not move somewhere safer?'), bye()]),
    honest: say('Vettem. Találtam. Örököltem. Ez a hármas sorrend a barátságosabb. A táborban lakók is vásárolnak nálam, és néha a saját holmijukat. Én nem kérdezek, és elvárom, hogy ők se.', 'Bought it. Found it. Inherited it. That’s the friendlier order. The folk from the camp shop here too, at times for their own things. I don’t ask, and I expect the same courtesy.', [shop('general', 'Mutasd, mid van.', 'Show me what you have.'), bye()]),
    stay: say('(Egy pillanatra abbahagyja a rendezgetést.) Volt egy üzlettársam. Fernby. Ő ment be harmadiknak. Azóta kétszer annyi a hasznom, és nem tudom kivel megosztani. Ha szól a harang, felteszem a füldugót, és azt mondom a hangnak: holnap, Fernby, leltározok.', '(For a moment he stops arranging things.) I had a partner. Fernby. He was the third to go in. I make twice the profit since, and have nobody to split it with. When the bell rings I put in my earplugs and tell the voice: tomorrow, Fernby, I’m doing the stock.', [bye('Vigyázz magadra, Pipkin.', 'Look after yourself, Pipkin.')]),
  },
};

const edda: NpcDef = {
  id: 'edda', name: T('Edda Holt', 'Edda Holt'), title: T('az őrség kapitánya', 'captain of the guard'), look: 'guard', portrait: 'portrait/captain', spot: spot('npc_edda'),
  entry: [{ if: now('s3_edda'), node: 'report' }, { if: active('s_weaver'), node: 'going' }, { node: 'hello' }],
  barks: [{ text: T('Őrség, vigyázz! (Csend.) Jó, hát én vagyok az őrség.', 'Guard, attention! (Silence.) Fine, I am the guard.') }, { if: active('m5'), text: T('Ha Marennel beszélsz, tartsd a kezed az erszényeden. Meg a másikat is.', 'If you talk to Maren, keep a hand on your purse. And the other one too.') }],
  nodes: {
    hello: say('Edda Holt, Mereford őrségének kapitánya, hadnagya és ma reggel óta a szakácsa. Ha bűntényt jelentesz, sorszámot kérek. Ha dolgozni jöttél, te vagy az első idén.', 'Edda Holt, captain of the Mereford guard, its lieutenant, and since this morning its cook. If you’re reporting a crime, take a number. If you’re here to work, you’re the first this year.',
      [quest('weaver', 'Van valami munka?', 'Is there work?', 'weaver', [], { if: none('s_weaver') }), ask('maren', 'Mit tudsz a banditákról?', 'What do you know about the bandits?'), ask('fight', 'Van tanácsod a harchoz?', 'Any advice on fighting?'), bye()]),
    weaver: say('A farkasok. Az út mellett jönnek, nappal, kölykökkel. Aki támad, az nem hoz kölyköt. Menekülnek valami elől az erdő nyugati feléből. Három selyemfonatba csavart juhot találtam. Nem gyapjú volt.', 'The wolves. They come along the road in daylight, with cubs. An attacker doesn’t bring the cubs. They’re running from something in the west of the wood. I found three sheep wrapped in silk. It wasn’t wool.', [quest('w_yes', 'Utánanézek.', 'I’ll look into it.', undefined, [start('s_weaver')]), bye('Pókok? Nem, köszönöm.', 'Spiders? No, thank you.')]),
    going: say('Nyugati oldal, ahol a madarak abbahagyják. A petezsákokat égesd el, ne vágd fel. Kérlek, ne kérdezd, honnan tudom.', 'West side, where the birds stop. Burn the egg sacs, don’t cut them open. Please don’t ask how I know.', [bye()]),
    report: say('Tizenkét lába volt? Nyolc? Jó, akkor csak nyolc. (Kihúz egy sort egy füzetben.) Tudod, mióta nem húztam ki innen semmit? Tessék, ez az őrség fizetése fél évre. Az őrség szívesen adja.', 'Twelve legs? Eight? Good, only eight then. (She strikes a line out of a notebook.) Do you know how long it’s been since I crossed anything off? Here, that’s the guard’s pay for half a year. The guard gives it gladly.', [quest('r_ok', 'Részemről a megtiszteltetés, őrség.', 'An honour, guard.', undefined, [objective('s3_edda')])]),
    maren: say('Veres Maren. Az apja a királyi őrség kapitánya volt, a legjobb kard Eldermerében. A lánya még jobb, és ezt mindenkinek megmutatja. Nem öl, ha nem muszáj. Azt mondja, a halott nem fizet kétszer.', 'Red Maren. Her father was captain of the royal guard, the best blade in Eldermere. The daughter is better, and sees to it that everyone knows. She doesn’t kill unless she must. She says a dead man never pays twice.', [bye('Jó tudni.', 'Good to know.')]),
    fight: say('Nézd a vállukat, ne a fegyvert. Ha pirosan villan, azt ne hárítsd, onnan menj el. Ha nem piros, várd ki, és akkor emeld a pajzsot, amikor már majdnem késő. És ne fuss, ha többen vannak: körbeállnak, és udvariasan megvárják egymást. Használd ki.', 'Watch the shoulder, not the weapon. If it flashes red, don’t block it, be elsewhere. If it doesn’t, wait, and raise your guard when it’s nearly too late. And don’t run if there are many: they’ll circle and wait politely for one another. Make use of that.', [bye('Köszönöm, kapitány.', 'Thank you, captain.')]),
  },
};

const moth: NpcDef = {
  id: 'moth', name: T('Moth', 'Moth'), title: T('sírásó', 'gravedigger'), look: 'villager_m2', portrait: 'portrait/bellringer', spot: spot('npc_moth'),
  entry: [{ if: done('m8'), node: 'after' }, { node: 'hello' }],
  barks: [{ text: T('Csendes a hely. A szomszédok nem panaszkodnak.', 'It’s a quiet spot. The neighbours never complain.') }, { if: { class: 'warlock' }, text: T('A könyved az előbb rám nézett.', 'Your book just looked at me.') }],
  nodes: {
    hello: say('Sírásó vagyok egy olyan faluban, ahol nincs kit eltemetni. A tó elviszi a munkát a kezemből. Leülhetsz. Az a kő még senkié.', 'I’m a gravedigger in a village with nobody to bury. The lake is taking the work out of my hands. Sit if you like. That stone isn’t anyone’s yet.', [ask('boxes', 'Mi van a ládákban?', 'What’s in the boxes?'), ask('dead', 'Félsz a halottaktól?', 'Are you afraid of the dead?'), ask('bell', 'Te mit hallasz éjfélkor?', 'What do you hear at midnight?'), bye()]),
    boxes: say('Tizenegy koporsó. Megcsináltam őket, névre. Üresen nem temethetek, az csalás. Úgyhogy virágot ültettem beléjük. Az a kék a legkisebbé. Az nő a legjobban.', 'Eleven coffins. I made them to measure. I can’t bury them empty, that’d be a swindle. So I planted flowers in them. The blue one belongs to the smallest. It’s growing best of all.', [ask('hello2', '(Csendben nézed a virágokat.)', '(You look at the flowers in silence.)'), bye()]),
    dead: say('Nem. A halott ember megbízható. Oda teszem, ott marad. Amik a parton járnak éjjel, azok nem halottak. Azok olyanok, akiket félbehagytak.', 'No. The dead are reliable. I put them somewhere and there they stay. What walks the shore at night isn’t dead. Those are people somebody left half finished.', [ask('hello2', 'Félbehagytak?', 'Half finished?'), bye()]),
    bell: say('Harangot. Csak harangot. Nekem nem szól senki. Hatvan éve temetek, és mindenkitől elbúcsúztam rendesen. Lehet, hogy ennyi a titok.', 'A bell. Just a bell. Nobody calls me. I’ve been burying folk for sixty years, and I said a proper goodbye to every one of them. Maybe that’s all there is to it.', [bye('Lehet, hogy ennyi.', 'Maybe it is.', [setFlag('moth_goodbye')])]),
    hello2: say('Kérdezz még, ha akarsz. Időm van. A földnek is.', 'Ask some more if you like. I’ve got time. So has the ground.', [ask('boxes', 'Mi van a ládákban?', 'What’s in the boxes?'), ask('dead', 'Félsz a halottaktól?', 'Are you afraid of the dead?'), ask('bell', 'Te mit hallasz éjfélkor?', 'What do you hear at midnight?'), bye()]),
    after: say('Tegnap kimentem, és kisorsoltam a virágokat. Mindenki vitt haza egyet. A koporsók jók lesznek polcnak. Odile már kért kettőt.', 'Yesterday I went out and gave the flowers away. Everyone took one home. The coffins will make good shelves. Odile has asked for two.', [bye('Szép gondolat.', 'A lovely thought.')]),
  },
};

const jonas: NpcDef = {
  id: 'jonas', name: T('Jonas', 'Jonas'), title: T('hálókészítő', 'net maker'), look: 'villager_m3', portrait: 'portrait/fisher', spot: spot('npc_jonas'),
  entry: [{ if: done('m8'), node: 'after' }, { if: flag('jonas_stays'), node: 'stays' }, { if: flag('jonas_goes'), node: 'goes' }, { node: 'hello' }],
  barks: [{ if: not(flag('jonas_stays')), text: T('Ma talán hallani fogom. Ma talán engem hív.', 'Perhaps I’ll hear it tonight. Perhaps tonight it calls me.') }, { if: flag('jonas_stays'), text: T('Csomó, hurok, csomó. Ez még megy.', 'Knot, loop, knot. This I can still do.') }],
  nodes: {
    hello: say('Mindenki attól fél, hogy meghallja. Én három hete ülök itt minden este, és nem hallok semmit. Elis hat éve halt meg. Mindenkinek szól valaki. Nekem miért nem szól?', 'Everyone is afraid they’ll hear it. I’ve sat here every night for three weeks and I hear nothing. Elis died six years ago. Everybody gets called by someone. Why doesn’t she call me?',
      [quest('j_bye', 'Talán mert tőled rendesen elbúcsúzott.', 'Perhaps because she said a proper goodbye to you.', 'j_stay', [setFlag('jonas_stays')], { if: any(flag('moth_goodbye'), done('m2')) }),
        quest('j_lie', 'Nem ő lenne az. Az a hang mindenkinek hazudik.', 'It wouldn’t be her. That voice lies to everyone.', 'j_stay2', [setFlag('jonas_stays')]),
        quest('j_wait', 'Várj még. Talán ma.', 'Wait a little. Maybe tonight.', 'j_go', [setFlag('jonas_goes')]), bye()]),
    j_stay: say('(Sokáig nézi a hálót a kezében.) A kezemet fogta. Azt mondta, zárjam be a kamrát, mert huzat van. Ez volt az utolsó. Nem gondoltam, hogy ez egy rendes búcsú. De bezártam. (Feláll.) Hazamegyek. Köszönöm.', '(He looks at the net in his hands for a long time.) She held my hand. She said to shut the pantry because there was a draught. That was the last thing. I never thought of it as a proper goodbye. But I did shut it. (He stands.) I’m going home. Thank you.', [bye('Jó éjszakát, Jonas.', 'Good night, Jonas.', [{ do: 'xp', n: 40 }])]),
    j_stay2: say('Tudom. Persze hogy tudom. (Keserűen elmosolyodik.) De jó lett volna, ha engem is érdemesnek tart rá, hogy hazudjon nekem.', 'I know. Of course I know. (A bitter smile.) But it would have been nice if it thought me worth lying to.', [bye('Menj haza, Jonas.', 'Go home, Jonas.', [{ do: 'xp', n: 40 }])]),
    j_go: say('Igen. Igen, talán ma. (Visszafordul a víz felé, és úgy ül, mint akinek jegye van valahová.)', 'Yes. Yes, perhaps tonight. (He turns back to the water and sits like someone with a ticket.)', [bye()]),
    stays: say('Három új hálót kötöttem. Az egyik elég nagy lett. Azt gondoltam, kifeszítjük a mólónál éjszakára. Nem halra.', 'I’ve knotted three new nets. One of them turned out rather large. I thought we might stretch it by the pier at night. Not for fish.', [bye('Ez nagyon jó ötlet.', 'That is a very good idea.')]),
    goes: say('Ma sem szólt. Talán félreértettem valamit. (Ránéz a kezére.) Vagy talán ennyi volt az egész: hogy vártam valamire.', 'Nothing again last night. Perhaps I’ve misunderstood. (He looks at his hands.) Or perhaps that’s all it ever was: something to wait for.', [quest('j_lie', 'Menj haza. Mások még számítanak rád.', 'Go home. There are people who still count on you.', 'j_stay2', [setFlag('jonas_stays')]), bye()]),
    after: say('Múlt éjjel én is láttam a fényeket. Az egyik megállt a kamránk ablakánál. Biztos csak a huzat miatt.', 'I saw the lights last night too. One of them stopped at our pantry window. Only because of the draught, I’m sure.', [bye('Biztosan.', 'Surely.')]),
  },
};

export const VILLAGE: NpcDef[] = [tobin, hesper, nell, corin, odile, amabel, brannoc, pipkin, edda, moth, jonas];
