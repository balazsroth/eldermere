import type { RaceId } from '../core/contracts';
import type { RaceDef } from './defs';
import { T } from './defs';
import { ACTIONS } from './classes';
import { act, effect, fx, nova } from './classes/util';

export const RACE_DEFS: Record<RaceId, RaceDef> = {
  human: {
    id: 'human', name: T('Ember', 'Human'), hpMul: 1.03, staminaMul: 1.05, speedMul: 1, armor: 0, noise: 1, scale: 1,
    desc: T('Mereford népe: halászok, kocsmárosok és makacs öregasszonyok. Nem ők a legerősebbek a tó körül, csak ők azok, akik minden reggel újra kinyitnak.',
      'The folk of Mereford: fishers, innkeepers and stubborn old women. Not the strongest around the mere, merely the ones who open again every morning.'),
    passive: { icon: 'race-human', name: T('Tanulékony', 'Quick Study'), desc: T('10%-kal több tapasztalatot szerzel, és minden szintlépés teljesen meggyógyít.', 'You gain 10% more experience and every level heals you completely.') },
    active: act({ id: 'race_human', slot: 'race', icon: 'second-wind', name: T('Második lendület', 'Second Wind'), desc: T('Visszakapod az életerőd harmadát és az összes állóképességedet, és lerázod a lassító hatásokat.', 'You recover a third of your health and all your stamina, and shake off whatever slows you.'),
      cooldown: 75, anim: 'cheer', layer: 'upper', dur: 0.6, move: 0.7, hits: [effect(0.15, 'secondWind')], fx: [fx('heal', 0.12, 'self', { color: 0xffd9a0 })], sfx: [{ id: 'buff', at: 0.1 }] }),
  },
  elf: {
    id: 'elf', name: T('Elf', 'Elf'), hpMul: 0.95, staminaMul: 1, speedMul: 1.03, armor: 0, noise: 0.85, scale: 1.04,
    desc: T('Caer Vael építőinek utódai. Négyszáz éve költöztek el, és azóta is úgy beszélnek a romokról, mintha csak a nyarat töltenék máshol.',
      'Descendants of those who raised Caer Vael. They left four hundred years ago and still speak of the ruins as though they were merely summering elsewhere.'),
    passive: { icon: 'race-elf', name: T('Éjszaka gyermeke', 'Child of the Night'), desc: T('Éjszaka és erdőben 30%-kal gyorsabban töltődik az erőforrásod, és nehezebben vesznek észre.', 'At night and in the woods your resource returns 30% faster and you are harder to notice.') },
    active: act({ id: 'race_elf', slot: 'race', icon: 'moonsight', name: T('Holdlátás', 'Moonsight'), desc: T('Tíz másodpercig negyven méteren belül minden ellenfelet, ládát és rejtett dolgot látsz, és 20%-kal nagyobb eséllyel találsz kritikusan.', 'For ten seconds you see every enemy, chest and hidden thing within forty metres, and your critical chance rises by 20%.'),
      cooldown: 45, anim: 'castUp', layer: 'upper', dur: 0.5, move: 0.8, hits: [effect(0.15, 'moonsight')], fx: [fx('holyLight', 0.1, 'self', { color: 0x9fc6ff, scale: 0.7 })], sfx: [{ id: 'buff', at: 0.1 }] }),
  },
  dwarf: {
    id: 'dwarf', name: T('Törpe', 'Dwarf'), hpMul: 1.08, staminaMul: 1.05, speedMul: 0.97, armor: 6, noise: 1.05, scale: 0.8,
    desc: T('Ők rakták a vár alapjait, és kérés nélkül is elmondják, hogy nem az alapokkal volt a baj. A számlát negyven éve nem fizette ki senki.',
      'They laid the foundations of the castle and will tell you unasked that the foundations were never the problem. The bill has been outstanding for forty years.'),
    passive: { icon: 'race-dwarf', name: T('Szilárd talaj', 'Firm Footing'), desc: T('Nem lehet ledönteni vagy ellökni, és a kovács neked negyedével olcsóbban dolgozik.', 'You cannot be knocked down or pushed, and the smith works a quarter cheaper for you.') },
    active: act({ id: 'race_dwarf', slot: 'race', icon: 'stoneskin', name: T('Kőbőr', 'Stoneskin'), desc: T('Hat másodpercig feleannyi sebzést kapsz, és semmi sem szakítja meg, amit csinálsz.', 'For six seconds you take half damage and nothing interrupts what you do.'),
      cooldown: 50, anim: 'cheer', layer: 'upper', dur: 0.45, move: 0.8, hits: [effect(0.08, 'stoneskin')], fx: [fx('dust', 0.05, 'self'), fx('arcaneShield', 0.08, 'self', { color: 0xc2a57a, dur: 1.2 })], sfx: [{ id: 'buff', at: 0.05 }] }),
  },
  halfling: {
    id: 'halfling', name: T('Félszerzet', 'Halfling'), hpMul: 0.92, staminaMul: 1.15, speedMul: 1.02, armor: 0, noise: 0.55, scale: 0.68,
    desc: T('Halk léptek, tele zsebek. A félszerzetek szerint a szerencse is csak szakma: gyakorolni kell, és nem szabad beszélni róla.',
      'Soft steps, full pockets. Halflings hold that luck is a trade like any other: it takes practice, and one does not talk about it.'),
    passive: { icon: 'race-halfling', name: T('Kicsi, halk, szerencsés', 'Small, Quiet, Lucky'), desc: T('Fele olyan messziről vesznek csak észre, minden tizenkettedik ütés mellémegy, és ötödével több aranyat találsz.', 'You are noticed from only half as far, one blow in twelve simply misses you, and you find a fifth more gold.') },
    active: act({ id: 'race_halfling', slot: 'race', icon: 'lucky-coin', name: T('Szerencsepénz', 'Lucky Coin'), desc: T('Feldobod az érmét. A következő három ütésed kritikus, és a következő, ami téged érne, mellémegy.', 'You flip the coin. Your next three strikes crit, and the next one meant for you misses.'),
      cooldown: 40, anim: 'interact', layer: 'upper', dur: 0.4, move: 1, hits: [effect(0.12, 'luckyCoin')], fx: [fx('pickup', 0.08, 'hand')], sfx: [{ id: 'gold', at: 0.05 }] }),
  },
  orc: {
    id: 'orc', name: T('Ork', 'Orc'), hpMul: 1.1, staminaMul: 1, speedMul: 1, armor: 3, noise: 1.15, scale: 1.1,
    desc: T('A keleti hágókról jöttek, zsoldosnak, és itt maradtak, mert a tó halai jobbak voltak a zsoldnál. Hangosak, hűségesek, és meglepően jól főznek.',
      'They came over the eastern passes as sellswords and stayed because the fish were better than the pay. Loud, loyal, and surprisingly good cooks.'),
    passive: { icon: 'race-orc', name: T('Sebzett vad', 'Wounded Beast'), desc: T('Minél kevesebb az életerőd, annál nagyobbat ütsz, legfeljebb 30%-kal.', 'The less health you have the harder you hit, by up to 30%.') },
    active: act({ id: 'race_orc', slot: 'race', icon: 'blood-roar', name: T('Hágók üvöltése', 'Roar of the Passes'), desc: T('Megtántorítod a közeli ellenfeleket, és nyolc másodpercig a sebzésed 15%-át visszakapod életerőként.', 'You stagger nearby enemies, and for eight seconds 15% of your damage returns to you as health.'),
      cooldown: 50, anim: 'roar', dur: 0.8, next: 0.6, move: 0.3, hits: [effect(0.25, 'bloodroar'), nova(0.25, 0.4, 7, { poise: 60, knock: 2 })], fx: [fx('warCry', 0.2, 'self', { color: 0xff6a4a })], sfx: [{ id: 'war_cry', at: 0.15 }], shake: 0.4 }),
  },
};
for (const r of Object.values(RACE_DEFS)) ACTIONS.set(r.active.id, r.active);
