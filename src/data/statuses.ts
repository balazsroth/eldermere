import type { Element, StatusDef, StatusId } from './defs';
import { T } from './defs';

const S = (id: StatusId, hu: string, en: string, icon: string, bad: boolean, more: Partial<StatusDef> = {}): StatusDef =>
  ({ id, name: T(hu, en), icon: `status/${icon}`, bad, maxStacks: 1, ...more });

export const STATUSES: Record<StatusId, StatusDef> = {
  burn: S('burn', 'Ég', 'Burning', 'burning', true, { tick: 0.5, element: 'fire' }),
  chill: S('chill', 'Hűlés', 'Chill', 'slowed', true, { maxStacks: 5, slow: 0.93, element: 'frost' }),
  frozen: S('frozen', 'Fagyott', 'Frozen', 'frozen', true, { cc: 'hard', element: 'frost' }),
  shock: S('shock', 'Sokk', 'Shocked', 'shocked', true, { element: 'storm' }),
  poison: S('poison', 'Méreg', 'Poison', 'poisoned', true, { maxStacks: 5, tick: 1, element: 'nature' }),
  bleed: S('bleed', 'Vérzés', 'Bleeding', 'bleeding', true, { maxStacks: 3, tick: 0.5, element: 'physical' }),
  root: S('root', 'Lekötve', 'Rooted', 'rooted', true, { cc: 'root' }),
  slow: S('slow', 'Lassulás', 'Slowed', 'slowed', true, { slow: 0.62 }),
  stun: S('stun', 'Kábulat', 'Stunned', 'stunned', true, { cc: 'hard' }),
  lifted: S('lifted', 'Lebeg', 'Lifted', 'stunned', true, { cc: 'hard' }),
  grabbed: S('grabbed', 'Megragadva', 'Grabbed', 'drowning', true, { cc: 'root', tick: 0.5, element: 'physical' }),
  webbed: S('webbed', 'Hálóban', 'Webbed', 'rooted', true, { cc: 'root' }),
  weak: S('weak', 'Gyengeség', 'Weakened', 'weakened', true),
  vulnerable: S('vulnerable', 'Sebezhető', 'Vulnerable', 'weakened', true),
  mark: S('mark', 'Vadászjegy', 'Hunter’s Mark', 'marked', true),
  curse: S('curse', 'Sorvadás', 'Withering', 'cursed', true, { tick: 1, element: 'shadow' }),
  fear: S('fear', 'Rettegés', 'Fear', 'feared', true),
  blind: S('blind', 'Vakság', 'Blinded', 'weakened', true),
  arcaneMark: S('arcaneMark', 'Visszhang', 'Resonance', 'marked', true, { element: 'arcane' }),
  whisper: S('whisper', 'Hívó hang', 'The Calling Voice', 'bellCall', true, { slow: 0.75 }),

  regen: S('regen', 'Gyógyulás', 'Regeneration', 'regeneration', false, { tick: 1 }),
  sanctuary: S('sanctuary', 'Menedék', 'Sanctuary', 'blessed', false),
  warcry: S('warcry', 'Csatakiáltás', 'War Cry', 'strengthened', false),
  stealth: S('stealth', 'Rejtőzés', 'Stealth', 'stealth', false),
  haste: S('haste', 'Gyorsaság', 'Haste', 'haste', false, { slow: 1.2 }),
  absorb: S('absorb', 'Pajzs', 'Shielded', 'shielded', false),
  unstoppable: S('unstoppable', 'Megállíthatatlan', 'Unstoppable', 'strengthened', false),
  stoneskin: S('stoneskin', 'Kőbőr', 'Stoneskin', 'shielded', false),
  opening: S('opening', 'Rés a védelmen', 'Opening', 'strengthened', false),
  poisonBlades: S('poisonBlades', 'Mérgezett pengék', 'Poisoned Blades', 'poisoned', false),
  elderFlow: S('elderFlow', 'Negyedik szó', 'The Fourth Word', 'strengthened', false),
  tempest: S('tempest', 'A vihar szeme', 'Eye of the Storm', 'shocked', false),
  banner: S('banner', 'A fal esküje', 'Oath of the Wall', 'blessed', false),
  volley: S('volley', 'A nagy vadászat', 'The Great Hunt', 'haste', false),
  daybreak: S('daybreak', 'Pirkadat', 'Daybreak', 'blessed', false),
  nightPact: S('nightPact', 'Éjféli egyezség', 'Midnight Bargain', 'cursed', false),
  lucky: S('lucky', 'Szerencse', 'Luck', 'rested', false, { maxStacks: 3 }),
  moonsight: S('moonsight', 'Holdlátás', 'Moonsight', 'rested', false),
  bloodroar: S('bloodroar', 'Vérszomj', 'Blood Roar', 'strengthened', false),
  staffRhythm: S('staffRhythm', 'Botváltó ritmus', 'Staff Rhythm', 'haste', false),
  riposte: S('riposte', 'Válaszvágás', 'Riposte', 'strengthened', false),
  steady: S('steady', 'Nyugodt kéz', 'Steady Hand', 'rested', false, { maxStacks: 3 }),
  empower: S('empower', 'Feltöltve', 'Empowered', 'strengthened', false),
  secondWind: S('secondWind', 'Második lendület', 'Second Wind', 'haste', false),
  howl: S('howl', 'Falkaüvöltés', 'Pack Howl', 'strengthened', false),
  guardUp: S('guardUp', 'Védekezik', 'Guarding', 'shielded', false),
  ethereal: S('ethereal', 'Testetlen', 'Ethereal', 'stealth', false),
  enraged: S('enraged', 'Tombol', 'Enraged', 'strengthened', false),
};

/** Two elements meeting on one target. The first is consumed; the second is the one that just landed. */
export interface Reaction { id: string; on: StatusId; by: Element; coef: number; radius: number; name: ReturnType<typeof T>; stun?: number; slow?: number; mana?: number }
export const REACTIONS: Reaction[] = [
  { id: 'steam', on: 'chill', by: 'fire', coef: 0.7, radius: 2.6, name: T('Gőzrobbanás', 'Steam Burst'), slow: 2 },
  { id: 'steam', on: 'burn', by: 'frost', coef: 0.7, radius: 2.6, name: T('Gőzrobbanás', 'Steam Burst'), slow: 2 },
  { id: 'overload', on: 'burn', by: 'storm', coef: 0.85, radius: 3.2, name: T('Túltöltés', 'Overload') },
  { id: 'conduct', on: 'chill', by: 'storm', coef: 0.6, radius: 4, name: T('Jégvezeték', 'Cold Current'), stun: 0.9 },
  { id: 'echo', on: 'arcaneMark', by: 'fire', coef: 0.55, radius: 2.2, name: T('Visszhang', 'Echo'), mana: 6 },
  { id: 'echo', on: 'arcaneMark', by: 'frost', coef: 0.55, radius: 2.2, name: T('Visszhang', 'Echo'), mana: 6 },
  { id: 'echo', on: 'arcaneMark', by: 'storm', coef: 0.55, radius: 2.2, name: T('Visszhang', 'Echo'), mana: 6 },
];
export const statusDef = (id: StatusId): StatusDef => STATUSES[id];
