/** Items: base pieces, magical properties, unique finds, loot tables and the rules that turn a level into numbers. */
import type { ClassId, WeaponModelId } from '../core/contracts';
import type { ItemSlot, Rarity } from '../core/ui-contracts';
import type { AffixDef, ItemDef, StaffId, StatId } from './defs';
import { T } from './defs';

export const RARITIES: readonly Rarity[] = ['common', 'fine', 'rare', 'epic', 'legendary'];
export const RARITY_MUL: Record<Rarity, number> = { common: 1, fine: 1.07, rare: 1.15, epic: 1.24, legendary: 1.33 };
export const RARITY_AFFIXES: Record<Rarity, number> = { common: 0, fine: 1, rare: 2, epic: 3, legendary: 3 };
export const RARITY_NAME: Record<Rarity, ReturnType<typeof T>> = {
  common: T('közönséges', 'common'), fine: T('finom', 'fine'), rare: T('ritka', 'rare'), epic: T('mesteri', 'epic'), legendary: T('legendás', 'legendary'),
};
export const EQUIP_SLOTS: readonly ItemSlot[] = ['weapon', 'offhand', 'head', 'chest', 'hands', 'feet', 'ring', 'amulet'];
export const MAX_UPGRADE = 5;
/** Weight of a full armour set in the arena kit, in chest pieces. */
export const ARENA_ITEM_SLOTS = 2.2;

const CLOTH: ClassId[] = ['wizard', 'warlock'], LEATHER: ClassId[] = ['rogue', 'ranger'], PLATE: ClassId[] = ['warrior', 'cleric'];
const I = (d: ItemDef): ItemDef => d;
const weapon = (id: string, classes: ClassId[], hu: string, en: string, dhu: string, den: string, icon: string, main: WeaponModelId, more: Partial<ItemDef> & { staff?: StaffId; off?: WeaponModelId } = {}): ItemDef => {
  const { staff, off, ...rest } = more;
  return I({ id, slot: 'weapon', name: T(hu, en), desc: T(dhu, den), icon, value: 24, classes, base: 1, weapon: { main, off, staff }, ...rest });
};
const armor = (id: string, slot: ItemSlot, classes: ClassId[], hu: string, en: string, dhu: string, den: string, icon: string, base: number): ItemDef =>
  I({ id, slot, name: T(hu, en), desc: T(dhu, den), icon, value: 14, classes, base });

const LIST: ItemDef[] = [
  // ------------------------------------------------------------ wizard: the four staffs
  weapon('staff_ember', ['wizard'], 'Parázsbot', 'Ember Staff', 'Kőrisfa, a végén örökké izzó borostyán. Télen meglepően népszerű.', 'Ash wood tipped with amber that never stops glowing. Surprisingly popular in winter.', 'item/staff', 'staff_ember', { staff: 'ember' }),
  weapon('staff_frost', ['wizard'], 'Fagybot', 'Frost Staff', 'A tó egyetlen jegéből faragták, amely nyáron sem olvadt el.', 'Carved around the one piece of lake ice that did not melt in summer.', 'item/staff', 'staff_frost', { staff: 'frost', minLevel: 2 }),
  weapon('staff_storm', ['wizard'], 'Viharbot', 'Storm Staff', 'Háromszor csapott bele a villám. Az első kettő után a gazdája is otthagyta.', 'Struck by lightning three times. Its owner left after the first two.', 'item/staff', 'staff_storm', { staff: 'storm', minLevel: 4 }),
  weapon('staff_elder', ['wizard'], 'Ősbot', 'Elder Staff', 'Caer Vael alatt nőtt, föld nélkül. Ha füledhez tartod, valaki épp befejez egy mondatot.', 'It grew beneath Caer Vael without soil. Hold it to your ear and someone is just finishing a sentence.', 'item/orb', 'staff_elder', { staff: 'elder', minLevel: 7 }),
  // ------------------------------------------------------------ the other classes
  weapon('daggers', ['rogue'], 'Vastőrök', 'Iron Daggers', 'Kettő, mert egyet mindig ott felejt az ember valakiben.', 'Two of them, because one always gets left in somebody.', 'item/daggers', 'daggers_iron'),
  weapon('daggers_dusk', ['rogue'], 'Alkonypengék', 'Dusk Blades', 'Feketére futtatott acél. Holdfényben is csak a hangjuk látszik.', 'Blackened steel. Even in moonlight all you see is the sound.', 'item/daggers', 'daggers_shadow', { minLevel: 5 }),
  weapon('sword', ['warrior'], 'Vaskard', 'Iron Sword', 'Egyenes, megbízható, nincs mondanivalója.', 'Straight, dependable, with nothing to say for itself.', 'item/sword', 'sword_iron'),
  weapon('sword_guard', ['warrior'], 'Várőrség kardja', 'Castle Guard Sword', 'A markolatán kopott korona. Az őrség elment, a kard maradt.', 'A worn crown on the hilt. The guard left, the sword stayed.', 'item/greatsword', 'sword_king', { minLevel: 6 }),
  weapon('bow', ['ranger'], 'Kőrisíj', 'Ash Bow', 'Halászinakból lett íjászé volt. A kopoltyújelek még látszanak rajta.', 'It belonged to a fisher’s boy turned archer. You can still see the tally of fish.', 'item/bow', 'bow_ash'),
  weapon('bow_elven', ['ranger'], 'Elfíj', 'Elven Bow', 'Hajlékonyabb, mint egy udvari ígéret, és annál jóval pontosabb.', 'More flexible than a courtly promise, and a good deal more accurate.', 'item/elvenBow', 'bow_elven', { minLevel: 6 }),
  weapon('mace', ['cleric'], 'Megáldott buzogány', 'Blessed Mace', 'Az áldás a fejrészen van. A nyelén csak a szándék.', 'The blessing is on the head. The handle carries only the intention.', 'item/mace', 'mace_blessed'),
  weapon('mace_sun', ['cleric'], 'Napbuzogány', 'Sun Mace', 'A feje akkor is meleg, ha kint fagy. Kézmelegítőnek túl nehéz.', 'Its head stays warm in a frost. A little heavy as a hand warmer.', 'item/mace', 'mace_sun', { minLevel: 6 }),
  weapon('staff_warlock', ['warlock'], 'Szerződésbot', 'Covenant Staff', 'A repedéseiben aláírások. Az egyik a tiéd, bár nem emlékszel rá.', 'There are signatures in its cracks. One of them is yours, though you do not recall it.', 'item/warlockStaff', 'staff_warlock'),
  // ------------------------------------------------------------ off hand
  I({ id: 'shield_kite', slot: 'offhand', name: T('Mandulapajzs', 'Kite Shield'), desc: T('Mögötte minden vita rövidebb.', 'Every argument is shorter from behind it.'), icon: 'item/shield', value: 18, classes: ['warrior'], base: 1.1, weapon: { main: 'none', off: 'shield_kite' } }),
  I({ id: 'shield_round', slot: 'offhand', name: T('Kerek pajzs', 'Round Shield'), desc: T('A peremén halk ima fut körbe. Fordítva is értelmes.', 'A quiet prayer runs around the rim. It also makes sense backwards.'), icon: 'item/shieldRound', value: 18, classes: ['cleric'], base: 1, weapon: { main: 'none', off: 'shield_round' } }),
  I({ id: 'grimoire', slot: 'offhand', name: T('Grimoár', 'Grimoire'), desc: T('Minden este egy oldallal vastagabb. Te nem írsz bele.', 'It is one page thicker every evening. You do not write in it.'), icon: 'item/grimoire', value: 18, classes: ['warlock'], base: 0.35, weapon: { main: 'none', off: 'wand_grimoire' } }),
  I({ id: 'focus_orb', slot: 'offhand', name: T('Rézlencse', 'Copper Lens'), desc: T('A varázslók esküsznek rá. A többiek szerint papírnehezék.', 'Wizards swear by it. Everyone else calls it a paperweight.'), icon: 'item/orb', value: 18, classes: ['wizard'], base: 0.3 }),
  I({ id: 'quiver', slot: 'offhand', name: T('Viaszolt tegez', 'Waxed Quiver'), desc: T('Mereford környékén a szárazon tartott nyíl félsiker.', 'Around Mereford a dry arrow is half the battle.'), icon: 'item/quiver', value: 18, classes: ['ranger'], base: 0.3 }),
  I({ id: 'belt_vials', slot: 'offhand', name: T('Fiolás öv', 'Vial Belt'), desc: T('Nyolc hely, hét fiola. A nyolcadikról ne kérdezz.', 'Eight loops, seven vials. Do not ask about the eighth.'), icon: 'item/bag', value: 18, classes: ['rogue'], base: 0.3 }),
  // ------------------------------------------------------------ armour, three weights
  armor('cloth_head', 'head', CLOTH, 'Utazókucsma', 'Traveller’s Hood', 'Megvéd az esőtől és a kíváncsi tekintetektől.', 'Keeps off rain and curious looks.', 'item/hood', 0.45),
  armor('cloth_chest', 'chest', CLOTH, 'Hímzett köpeny', 'Embroidered Robe', 'A hímzés varázslat. Vagy leveses folt.', 'The embroidery is a spell. Or possibly soup.', 'item/robe', 0.75),
  armor('cloth_hands', 'hands', CLOTH, 'Tintás kesztyű', 'Ink-stained Gloves', 'A foltok éjjel átrendeződnek.', 'The stains rearrange themselves at night.', 'item/gloves_cloth', 0.35),
  armor('cloth_feet', 'feet', CLOTH, 'Puha csizma', 'Soft Boots', 'Halk, amíg vízbe nem lépsz.', 'Quiet until you step in water.', 'item/boots', 0.35),
  armor('leather_head', 'head', LEATHER, 'Bőrcsuklya', 'Leather Cowl', 'Árnyékot vet pont oda, ahová kell.', 'Casts a shadow exactly where one is needed.', 'item/hood', 0.7),
  armor('leather_chest', 'chest', LEATHER, 'Szegecselt bőrvért', 'Studded Leather', 'A szegecsek fele dísz. Jó, ha az ellenfél nem tudja, melyik.', 'Half the studs are ornament. Best if the enemy cannot tell which.', 'item/leather', 1.15),
  armor('leather_hands', 'hands', LEATHER, 'Ujjatlan kesztyű', 'Fingerless Gloves', 'Mert érezni kell, amit fogsz.', 'Because you should feel what you hold.', 'item/gloves', 0.5),
  armor('leather_feet', 'feet', LEATHER, 'Vadászcsizma', 'Hunting Boots', 'Négy tájat látott. Kettő sáros volt.', 'Has seen four countries. Two of them were mud.', 'item/boots', 0.5),
  armor('plate_head', 'head', PLATE, 'Vassisak', 'Iron Helm', 'Belülről minden harangszó.', 'From the inside everything is a bell.', 'item/helmet', 1),
  armor('plate_chest', 'chest', PLATE, 'Sodronying és mellvért', 'Mail and Breastplate', 'Nehéz. Ez benne a jó.', 'Heavy. That is the point.', 'item/mail', 1.7),
  armor('plate_hands', 'hands', PLATE, 'Páncélkesztyű', 'Gauntlets', 'Kézfogáshoz nem ajánlott.', 'Not recommended for handshakes.', 'item/gloves', 0.75),
  armor('plate_feet', 'feet', PLATE, 'Vasalt csizma', 'Ironshod Boots', 'Mereford pallói külön kérik, hogy ne.', 'The planks of Mereford ask that you kindly do not.', 'item/boots_plate', 0.75),
  // ------------------------------------------------------------ jewellery, everyone
  I({ id: 'ring', slot: 'ring', name: T('Ezüstgyűrű', 'Silver Ring'), desc: T('A belső oldalán valaki más neve.', 'Someone else’s name is on the inside.'), icon: 'item/ring', value: 30, base: 0 }),
  I({ id: 'amulet', slot: 'amulet', name: T('Tópénz láncon', 'Lake Coin on a Chain'), desc: T('A vízbe dobott kívánságok egyike. Valaki visszavette.', 'One of the wishes thrown into the water. Someone took it back.'), icon: 'item/amulet', value: 30, base: 0 }),

  // ------------------------------------------------------------ unique finds
  I({ id: 'u_fourthword', slot: 'weapon', name: T('A Kimondatlan', 'The Unspoken'), desc: T('Quillon mester szerint ez a bot egy kérdés. Senki nem meri megválaszolni.', 'Master Quillon holds that this staff is a question. Nobody has dared to answer it.'), icon: 'item/orb', value: 400, classes: ['wizard'], base: 1, rarity: 'legendary', weapon: { main: 'staff_elder', staff: 'elder' },
    unique: { id: 'u_unspoken', text: T('Minden ötödik nehéz varázslatod azonnal teljes erejű és ingyenes.', 'Every fifth heavy spell is instantly at full charge and free.'), affixes: [['arcane', 0.14], ['cdr', 0.08], ['resRegen', 0.2]] } }),
  I({ id: 'u_midnight', slot: 'weapon', name: T('Éjfél fogai', 'Teeth of Midnight'), desc: T('Veres Maren pengéi. Éjfélkor maguktól kihúzódnak a hüvelyből egy ujjnyira, mintha szagolnának.', 'The blades of Red Maren. At midnight they slide a finger’s width from the sheath by themselves, as if sniffing.'), icon: 'item/daggers', value: 400, classes: ['rogue'], base: 1, rarity: 'legendary', weapon: { main: 'daggers_shadow' },
    unique: { id: 'u_midnight', text: T('Kritikus találat után 15% eséllyel másfél másodpercre eltűnsz.', 'After a critical hit you have a 15% chance to vanish for a second and a half.'), affixes: [['crit', 0.07], ['critDmg', 0.25], ['haste', 0.06]] } }),
  I({ id: 'u_kingsword', slot: 'weapon', name: T('Aldric ígérete', 'Aldric’s Promise'), desc: T('A király kardja. A pengén: „Amíg állok.” Negyven éve áll.', 'The king’s sword. On the blade: “While I stand.” He has stood for forty years.'), icon: 'item/greatsword', value: 400, classes: ['warrior'], base: 1, rarity: 'legendary', weapon: { main: 'sword_king' },
    unique: { id: 'u_promise', text: T('Tökéletes hárításkor lökéshullám indul a pajzsodból, amely mindent megtántorít.', 'A perfect block sends a shockwave from your shield that staggers everything.'), affixes: [['physical', 0.12], ['hp', 60], ['poise', 0.2]] } }),
  I({ id: 'u_ilvane', slot: 'weapon', name: T('Ilvane íja', 'Ilvane’s Bow'), desc: T('Az erdő őre negyven évig nem lőtt vele. Azt mondta, nem volt kire haragudnia.', 'The forest’s warden did not loose it in forty years. She said there was nobody worth being angry with.'), icon: 'item/elvenBow', value: 400, classes: ['ranger'], base: 1, rarity: 'legendary', weapon: { main: 'bow_elven' },
    unique: { id: 'u_ilvane', text: T('Minden negyedik nyilad megkeresi a célpontját, és biztosan kritikus.', 'Every fourth arrow seeks its target and is certain to crit.'), affixes: [['nature', 0.14], ['crit', 0.05], ['resRegen', 0.2]] } }),
  I({ id: 'u_clapper', slot: 'weapon', name: T('A harang nyelve', 'The Bell’s Tongue'), desc: T('Kitört a vízbe fulladt harangból. Ha ütsz vele, a tó felkapja a fejét.', 'It broke out of the drowned bell. When you strike with it the lake looks up.'), icon: 'item/bellClapper', value: 400, classes: ['cleric'], base: 1, rarity: 'legendary', weapon: { main: 'mace_sun' },
    unique: { id: 'u_clapper', text: T('A teljesen feltöltött Kalapácsütés harangszóként végigsöpör nyolc méteren.', 'A fully charged Hammerfall rings out across eight metres like a bell.'), affixes: [['holy', 0.14], ['heal', 0.12], ['hp', 40]] } }),
  I({ id: 'u_smallprint', slot: 'weapon', name: T('Apró betű', 'The Small Print'), desc: T('Egyetlen szerződés, a bot köré csavarva. A 11. pont szerint a bot a tulajdonos.', 'A single contract wrapped around a staff. Under clause eleven the staff is the owner.'), icon: 'item/warlockStaff', value: 400, classes: ['warlock'], base: 1, rarity: 'legendary', weapon: { main: 'staff_warlock' },
    unique: { id: 'u_smallprint', text: T('Az átkaid 30%-kal hosszabbak, és harmada annak, amit sebeznek, téged gyógyít.', 'Your curses last 30% longer, and a third of what they deal heals you.'), affixes: [['shadow', 0.14], ['cdr', 0.08], ['hp', 40]] } }),
  I({ id: 'u_dryboot', slot: 'feet', name: T('A Száraz Csizma', 'The Dry Boot'), desc: T('Odile cégére, tulajdonképpen csak az egyik. A párját neked varrta hozzá, a varrásban egy halpikkellyel.', 'Odile’s sign, strictly speaking only the left one. She stitched its partner for you, with a fish scale in the seam.'), icon: 'item/boots', value: 260, base: 0.8, rarity: 'legendary',
    unique: { id: 'u_dryboot', text: T('A vízbe fulladtak nem tudnak megragadni, és úszás közben nem fáradsz.', 'The drowned cannot grab you, and swimming does not tire you.'), affixes: [['speed', 0.05], ['stamina', 15], ['hp', 25]] } }),
  I({ id: 'u_nellring', slot: 'ring', name: T('Nell gyöngygyűrűje', 'Nell’s Bead Ring'), desc: T('Halfogcsont és kék üveggyöngy. A legértékesebb dolog, amit valaha adtak neked, és ezt mindketten tudjátok.', 'Fishbone and a blue glass bead. The most valuable thing anyone has given you, and you both know it.'), icon: 'item/ring', value: 5, base: 0, rarity: 'epic',
    unique: { id: 'u_nell', text: T('Ha az életerőd 25% alá esik, három másodpercre senki sem bánthat. Két percenként egyszer.', 'When your health falls below 25% nobody can hurt you for three seconds. Once every two minutes.'), affixes: [['hp', 45], ['xp', 0.05]] } }),
  I({ id: 'u_lastcandle', slot: 'amulet', name: T('Az utolsó gyertya', 'The Last Candle'), desc: T('A levéltárban égett, negyven évig, tanú nélkül.', 'It burned in the archive for forty years without a witness.'), icon: 'item/lantern', value: 300, base: 0, rarity: 'legendary',
    unique: { id: 'u_candle', text: T('Éjszaka és a föld alatt 12%-kal többet sebzel, és a közeli testetlen lények láthatóvá válnak.', 'At night and underground you deal 12% more damage, and ethereal things near you become solid.'), affixes: [['resRegen', 0.15], ['cdr', 0.06], ['fire', 0.08]] } }),
  I({ id: 'u_wardens', slot: 'ring', name: T('Az őrzők gyűrűje', 'The Wardens’ Ring'), desc: T('Három vékony karika, összeforrasztva. Erdő, kő, vas.', 'Three thin bands soldered together. Wood, stone, iron.'), icon: 'item/ring', value: 300, base: 0, rarity: 'legendary',
    unique: { id: 'u_wardens', text: T('Képességhasználat után a következő könnyű támadásod 40%-kal erősebb.', 'After using an ability your next light attack is 40% stronger.'), affixes: [['power', 0.06], ['cdr', 0.06], ['stamina', 12]] } }),

  // ------------------------------------------------------------ consumables
  I({ id: 'potion_health', slot: 'consumable', name: T('Gyógyital', 'Healing Potion'), desc: T('45% életerő két másodperc alatt. Málnaízű, Amabel nővér szégyelli.', '45% health over two seconds. Tastes of raspberries, to Sister Amabel’s embarrassment.'), icon: 'item/potion_health', value: 18, stack: 10, use: { heal: 0.45, cooldown: 12 } }),
  I({ id: 'potion_focus', slot: 'consumable', name: T('Tisztavíz-kivonat', 'Clearwater Draught'), desc: T('Feltölti az erőforrásodat. Nem kérdezik, honnan van a víz.', 'Refills your resource. Nobody asks where the water is from.'), icon: 'item/potion_resource', value: 22, stack: 10, use: { res: 0.7, cooldown: 12 } }),
  I({ id: 'tonic_iron', slot: 'consumable', name: T('Vastonik', 'Iron Tonic'), desc: T('Két percig 15%-kal kevesebb sebzés. Brannoc receptje, a vas benne szó szerint értendő.', '15% less damage for two minutes. Brannoc’s recipe; the iron is literal.'), icon: 'item/elixir', value: 40, stack: 5, use: { status: [{ id: 'sanctuary', dur: 120, power: 0.15 }], cooldown: 12 } }),
  I({ id: 'fish_smoked', slot: 'consumable', name: T('Füstölt süllő', 'Smoked Zander'), desc: T('Lassan gyógyít fél percig. Harcban is ehető, de udvariatlan.', 'Heals slowly for half a minute. Edible in combat, though rude.'), icon: 'item/fish', value: 8, stack: 10, use: { status: [{ id: 'regen', dur: 30, power: 0.015 }], cooldown: 12 } }),
  // ------------------------------------------------------------ materials
  I({ id: 'iron_scrap', slot: 'material', name: T('Vasdarab', 'Iron Scrap'), desc: T('Volt már szög, kulcs és egyszer egy ajtó.', 'It has been a nail, a key and once a door.'), icon: 'item/ore', value: 4, stack: 99 }),
  I({ id: 'moonsilver', slot: 'material', name: T('Holdezüst', 'Moonsilver'), desc: T('A vízbe fulladtak körme alatt csillog. A kovács nem kérdez, te se mondd.', 'It glitters under the nails of the drowned. The smith does not ask, so do not tell.'), icon: 'item/gem', value: 22, stack: 99 }),
  I({ id: 'pelt', slot: 'material', name: T('Farkasbunda', 'Wolf Pelt'), desc: T('Pipkin jól fizet érte. Aztán jobban adja tovább.', 'Pipkin pays well for it. Then sells it on for better.'), icon: 'item/pelt', value: 9, stack: 99 }),
  I({ id: 'silk', slot: 'material', name: T('Pókselyem', 'Spider Silk'), desc: T('Erősebb a kötélnél, és jobban ragaszkodik hozzád.', 'Stronger than rope, and fonder of you.'), icon: 'item/silk', value: 11, stack: 99 }),
  I({ id: 'essence', slot: 'material', name: T('Lidércfény', 'Wraithlight'), desc: T('Üvegbe zárt hideg. Ha rázod, sóhajt.', 'Cold kept in glass. It sighs when shaken.'), icon: 'item/essence', value: 18, stack: 99 }),
  // ------------------------------------------------------------ quest items
  I({ id: 'q_seal_forest', slot: 'quest', name: T('Az erdő pecsétje', 'Seal of the Wood'), desc: T('Élő fa. A körme alá bújik, ha szorítod.', 'Living wood. It creeps under your nail if you grip it.'), icon: 'item/seal_forest', value: 0 }),
  I({ id: 'q_seal_ruins', slot: 'quest', name: T('A romok pecsétje', 'Seal of the Ruins'), desc: T('Kő, amely melegebb a kezednél.', 'Stone, warmer than your hand.'), icon: 'item/seal_ruins', value: 0 }),
  I({ id: 'q_seal_camp', slot: 'quest', name: T('A vasőr pecsétje', 'Seal of the Iron Warden'), desc: T('Vas. Fogsor nyoma a szélén: Maren ellenőrizte, valódi-e.', 'Iron, with tooth marks on the rim. Maren checked that it was real.'), icon: 'item/seal_camp', value: 0 }),
  I({ id: 'q_keepsake', slot: 'quest', name: T('Emlék a tóból', 'Keepsake from the Lake'), desc: T('Valakié volt. Nell tudja, kié.', 'It was someone’s. Nell knows whose.'), icon: 'item/bag', value: 0, stack: 5 }),
  I({ id: 'q_boot', slot: 'quest', name: T('A Száraz Csizma cégére', 'Sign of the Dry Boot'), desc: T('Egy csizma. Negyven éve nem érte víz, most viszont egy banditaláb igen.', 'A boot. No water has touched it in forty years. A bandit’s foot, however, has.'), icon: 'item/boots', value: 0 }),
  I({ id: 'q_confession', slot: 'quest', name: T('Aldric vallomása', 'Aldric’s Confession'), desc: T('Hat oldal, egy tintapaca. A paca a legőszintébb része.', 'Six pages and one blot. The blot is the most honest part.'), icon: 'item/letter', value: 0 }),
  I({ id: 'q_rubbing', slot: 'quest', name: T('Kőlenyomat', 'Stone Rubbing'), desc: T('Szén és papír. A jelek a papíron is elfordulnak, ha nem figyelsz.', 'Charcoal on paper. The signs turn away even here when you are not looking.'), icon: 'item/scroll', value: 0, stack: 4 }),
  I({ id: 'q_crown', slot: 'quest', name: T('Vízmarta korona', 'Water-worn Crown'), desc: T('Könnyebb, mint gondolnád. Ez benne a legrosszabb.', 'Lighter than you would think. That is the worst of it.'), icon: 'item/crown', value: 0 }),
];
export const ITEMS = new Map<string, ItemDef>(LIST.map((d) => [d.id, d]));
export const itemDef = (id: string): ItemDef => { const d = ITEMS.get(id); if (!d) throw new Error(`unknown item ${id}`); return d; };

const AX = (id: string, stat: StatId, hu: string, en: string, min: number, max: number, pct: boolean, slots: ItemSlot[], weight = 1, perLevel = 0): AffixDef =>
  ({ id, stat, name: T(hu, en), min, max, pct, slots, weight, perLevel });
const ALL: ItemSlot[] = ['weapon', 'offhand', 'head', 'chest', 'hands', 'feet', 'ring', 'amulet'];
const ARM: ItemSlot[] = ['offhand', 'head', 'chest', 'hands', 'feet'];
const JEWEL: ItemSlot[] = ['ring', 'amulet'];
export const AFFIXES: AffixDef[] = [
  AX('power', 'power', 'Támadóerő', 'Attack power', 0.03, 0.06, true, ['weapon', ...JEWEL, 'hands'], 1.2),
  AX('hp', 'hp', 'Életerő', 'Health', 8, 14, false, ALL, 1.3, 3),
  AX('armor', 'armor', 'Páncél', 'Armour', 3, 6, false, ARM, 1.1, 0.9),
  AX('crit', 'crit', 'Kritikus esély', 'Critical chance', 0.02, 0.045, true, ['weapon', 'hands', ...JEWEL], 1.1),
  AX('critDmg', 'critDmg', 'Kritikus sebzés', 'Critical damage', 0.08, 0.18, true, ['weapon', ...JEWEL], 0.9),
  AX('haste', 'haste', 'Gyorsaság', 'Attack speed', 0.03, 0.06, true, ['weapon', 'hands'], 0.8),
  AX('leech', 'leech', 'Életelszívás', 'Life leech', 0.015, 0.03, true, ['weapon', 'ring'], 0.6),
  AX('resRegen', 'resRegen', 'Erőforrás-töltődés', 'Resource recovery', 0.08, 0.18, true, ['offhand', 'head', ...JEWEL], 1),
  AX('cdr', 'cdr', 'Rövidebb várakozás', 'Cooldown reduction', 0.03, 0.06, true, ['offhand', 'head', 'amulet'], 0.8),
  AX('speed', 'speed', 'Mozgási sebesség', 'Movement speed', 0.03, 0.05, true, ['feet'], 1.4),
  AX('stamina', 'stamina', 'Állóképesség', 'Stamina', 6, 14, false, ['chest', 'feet', 'hands'], 0.9),
  AX('poise', 'poise', 'Tántorító erő', 'Stagger power', 0.08, 0.18, true, ['weapon', 'hands'], 0.6),
  AX('heal', 'heal', 'Gyógyítás ereje', 'Healing done', 0.06, 0.12, true, ['offhand', 'amulet', 'head'], 0.5),
  AX('thorns', 'thorns', 'Tüskék', 'Thorns', 0.1, 0.25, true, ['chest', 'offhand'], 0.4),
  AX('gold', 'gold', 'Több arany', 'Gold found', 0.08, 0.16, true, JEWEL, 0.5),
  AX('xp', 'xp', 'Több tapasztalat', 'Experience gained', 0.03, 0.06, true, ['head', 'amulet'], 0.4),
  AX('fire', 'fire', 'Tűzsebzés', 'Fire damage', 0.05, 0.1, true, ['weapon', 'amulet'], 0.35),
  AX('frost', 'frost', 'Fagysebzés', 'Frost damage', 0.05, 0.1, true, ['weapon', 'amulet'], 0.35),
  AX('storm', 'storm', 'Villámsebzés', 'Storm damage', 0.05, 0.1, true, ['weapon', 'amulet'], 0.35),
  AX('holy', 'holy', 'Szent sebzés', 'Holy damage', 0.05, 0.1, true, ['weapon', 'amulet'], 0.35),
  AX('shadow', 'shadow', 'Árnysebzés', 'Shadow damage', 0.05, 0.1, true, ['weapon', 'amulet'], 0.35),
];
export const AFFIX = new Map(AFFIXES.map((a) => [a.id, a]));
/** Elements an affix may roll for a class, so a warrior never finds a sword of frost damage. */
export const CLASS_ELEMENTS: Record<ClassId, string[]> = {
  wizard: ['fire', 'frost', 'storm'], rogue: ['shadow'], warrior: ['holy'], ranger: ['fire'], cleric: ['holy'], warlock: ['shadow'],
};
export const STAT_NAME: Partial<Record<StatId, ReturnType<typeof T>>> = {
  ...Object.fromEntries(AFFIXES.map((a) => [a.stat, a.name])),
  arcane: T('Ősmágia sebzése', 'Arcane damage'), nature: T('Természeti sebzés', 'Nature damage'), physical: T('Fizikai sebzés', 'Physical damage'), dodge: T('Mellémegy', 'Avoidance'),
};

// ------------------------------------------------------------------ numbers from levels
export const weaponPower = (level: number): number => 6 + 2.5 * level;
export const armorValue = (level: number): number => 5 + 2.2 * level;
export const upgradeMul = (up: number): number => 1 + 0.05 * up;
export const itemValue = (base: number, level: number, r: Rarity): number =>
  Math.round(base * (1 + level * 0.35) * { common: 1, fine: 1.8, rare: 3.4, epic: 6.5, legendary: 10 }[r]);
export const upgradeCost = (level: number, up: number): { gold: number; scrap: number; silver: number } => ({
  gold: Math.round((20 + level * 9) * (1 + up * 0.8)), scrap: 2 + up * 2, silver: up >= 2 ? up - 1 : 0,
});

// ------------------------------------------------------------------ loot tables
export interface LootEntry { item?: string; gear?: true; chance: number; n?: [number, number]; rarity?: Rarity; legendary?: string }
export interface LootTable { rolls: LootEntry[]; /** Added to every rarity roll. */ luck: number }
export const LOOT: Record<string, LootTable> = {
  beast: { luck: 0, rolls: [{ item: 'pelt', chance: 0.55, n: [1, 1] }, { gear: true, chance: 0.05 }] },
  alpha: { luck: 0.35, rolls: [{ item: 'pelt', chance: 1, n: [2, 3] }, { gear: true, chance: 1 }, { item: 'potion_health', chance: 0.6, n: [1, 1] }] },
  spider: { luck: 0, rolls: [{ item: 'silk', chance: 0.5, n: [1, 2] }, { gear: true, chance: 0.05 }] },
  bandit: { luck: 0.02, rolls: [{ item: 'iron_scrap', chance: 0.5, n: [1, 2] }, { gear: true, chance: 0.14 }, { item: 'potion_health', chance: 0.12 }, { item: 'fish_smoked', chance: 0.1 }] },
  drowned: { luck: 0.02, rolls: [{ item: 'iron_scrap', chance: 0.3 }, { item: 'moonsilver', chance: 0.12 }, { gear: true, chance: 0.09 }] },
  knight: { luck: 0.12, rolls: [{ item: 'iron_scrap', chance: 0.7, n: [1, 3] }, { item: 'moonsilver', chance: 0.4 }, { gear: true, chance: 0.4 }, { item: 'potion_health', chance: 0.2 }] },
  wraith: { luck: 0.06, rolls: [{ item: 'essence', chance: 0.6 }, { gear: true, chance: 0.16 }, { item: 'potion_focus', chance: 0.12 }] },
  golem: { luck: 0.6, rolls: [{ item: 'moonsilver', chance: 1, n: [2, 3] }, { gear: true, chance: 1 }, { gear: true, chance: 0.6 }] },
  captain: { luck: 0.6, rolls: [{ item: 'iron_scrap', chance: 1, n: [3, 5] }, { gear: true, chance: 1 }, { gear: true, chance: 0.6 }] },
  king: { luck: 1, rolls: [{ gear: true, chance: 1, rarity: 'legendary' }, { gear: true, chance: 1, rarity: 'epic' }, { item: 'moonsilver', chance: 1, n: [4, 6] }] },
  none: { luck: 0, rolls: [] },
  chest1: { luck: 0.08, rolls: [{ gear: true, chance: 0.8 }, { item: 'potion_health', chance: 0.7, n: [1, 2] }, { item: 'iron_scrap', chance: 0.8, n: [2, 4] }] },
  chest2: { luck: 0.25, rolls: [{ gear: true, chance: 1 }, { gear: true, chance: 0.4 }, { item: 'potion_health', chance: 0.6, n: [1, 2] }, { item: 'potion_focus', chance: 0.4 }, { item: 'moonsilver', chance: 0.6, n: [1, 2] }] },
  chest3: { luck: 0.6, rolls: [{ gear: true, chance: 1 }, { gear: true, chance: 1 }, { item: 'moonsilver', chance: 1, n: [2, 3] }, { item: 'potion_health', chance: 1, n: [1, 2] }] },
};
/** Class weapon that a gear roll of the 'weapon' slot produces. */
export const CLASS_LEGENDARY: Record<ClassId, string> = { wizard: 'u_fourthword', rogue: 'u_midnight', warrior: 'u_kingsword', ranger: 'u_ilvane', cleric: 'u_clapper', warlock: 'u_smallprint' };
