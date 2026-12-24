/** Spoken lines that are not part of a conversation. */
import type { LText } from '../../core/contracts';
import { T } from '../defs';

export interface Line { who: string; text: LText; seconds: number }
const L = (who: string, seconds: number, hu: string, en: string): Line => ({ who, seconds, text: T(hu, en) });

export const SPEAKERS: Record<string, LText> = {
  voice: T('Egy ismerős hang', 'A Familiar Voice'), king: T('Aldric', 'Aldric'), hollis: T('Ser Hollis', 'Ser Hollis'), wind: T('A tó', 'The Lake'),
};

export const BOSS_INTRO: Record<string, Line[]> = {
  drownedKing: [
    L('king', 4.2, 'Lépteket hallok. Harangot nem.', 'I hear footsteps. I hear no bell.'),
    L('king', 5, 'Mondd meg, aki jössz... megszólalt? Kijutottak?', 'Tell me, you who come... did it ring? Did they get out?'),
    L('voice', 4.6, 'Ne válaszolj neki. Gyere hozzám. Én mindig tudtam, hogy eljössz.', 'Do not answer him. Come to me. I always knew that you would.'),
    L('king', 5.2, 'Nem hallom, mit mondasz. Túl hangos. Akkor te sem mész tovább. Senki sem megy tovább.', 'I cannot hear you. It is too loud. Then you go no further either. No one goes any further.'),
  ],
  grayfather: [L('ilvane', 5, 'Ősz Apa. Nem ő szól hozzád. Ő sosem kért volna arra, hogy éhezz.', 'Greyfather. That is not her voice. She would never have asked you to starve.')],
  gatekeeper: [L('hollis', 5, 'Állj. Jelszó? (Csend.) Nincs jelszó. Akkor a szabályzat szerint... sajnálom.', 'Halt. The password? (Silence.) There is no password. Then by regulation... I am sorry.')],
  maren: [L('maren', 5, 'Hallottam, hogy jössz. Aki pecsétet akar, az vagy fizet, vagy vérzik. A mai árfolyam: vérzik.', 'I heard you were coming. Whoever wants the seal either pays or bleeds. Today’s rate: bleeds.')],
  wardenGolem: [L('quillon', 4, 'Felébredt! Ezt feljegyzem! A magot, a hátán, a MAGOT!', 'It’s awake! I am noting this down! The core, on its back, the CORE!')],
  matriarch: [L('wind', 3.5, 'A fák között valami nagy, óvatos léptekkel közelebb jön.', 'Between the trees something large comes closer, stepping with care.')],
  golem: [],
};
export const BOSS_PHASE: Record<string, Line[]> = {
  'drownedKing:2': [L('king', 4.5, 'A víz... már megint jön a víz. Hollis! A kapukat!', 'The water... here comes the water again. Hollis! The gates!')],
  'drownedKing:3': [L('voice', 5, 'Elfáradt, látod? Engedd el, Aldric. Engedd el, és hazaviszlek Iseldéhez.', 'He is tired, do you see? Let go, Aldric. Let go, and I will take you home to Iselde.'), L('king', 3.4, 'NEM TE VAGY ISELDE.', 'YOU ARE NOT ISELDE.')],
  'maren:2': [L('maren', 3.5, 'Jó. Nagyon jó! Fiúk, valaki segíthetne is!', 'Good. Very good! Boys, somebody could lend a hand!')],
};
export const BOSS_DEATH: Record<string, Line[]> = {
  drownedKing: [L('king', 4, 'Csend... Hallod? Csend van.', 'Silence... Do you hear? It is silent.')],
  gatekeeper: [L('hollis', 5, 'Leváltás? Végre. Jelentem: negyven év, semmi rendkívüli. Csak a víz.', 'The relief? At last. I beg to report: forty years, nothing out of the ordinary. Only the water.')],
  grayfather: [L('ilvane', 4.5, 'Maradj mellette egy kicsit. Tudja, hogy nem te voltál az ellensége.', 'Stay with him a little. He knows you were not his enemy.')],
  maren: [L('maren', 4, 'Elég! Elég, a fenébe. Megadom magam. Fájdalmasan.', 'Enough! Enough, blast it. I yield. Painfully.')],
  wardenGolem: [L('quillon', 3.6, 'Négyszáz év! És én láttam! A hátizsákom is megvan!', 'Four hundred years! And I saw it! And my rucksack has survived!')],
};
export const MIDNIGHT: Line[] = [
  L('wind', 4, '(Harangszó gördül végig a vízen. Valahol becsapódik egy ajtó.)', '(A bell rolls across the water. Somewhere a door slams.)'),
  L('voice', 4, '...itt vagy még? Olyan régen beszéltünk...', '...are you still there? It has been so long since we talked...'),
];
