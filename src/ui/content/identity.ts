/**
 * What the character creator says about races and classes. Rules (names, passives, abilities, numbers) come from src/data,
 * so this screen can never promise something the game does not do; here are only the epithet, the reading aid and the names.
 */
import type { BodyType, ClassId, LText, RaceId } from '../../core/contracts';
import type { ActionDef, ClassDef, RaceDef } from '../../data/defs';
import { L } from '../../core/i18n';
import { CLASS_DEFS } from '../../data/classes';
import { RACE_DEFS } from '../../data/races';

export const classDef = (id: ClassId): ClassDef => CLASS_DEFS[id];
export const raceDef = (id: RaceId): RaceDef => RACE_DEFS[id];

export interface AbilityLine { icon: string; name: LText; desc: LText; unlock: number; kind: 'basic' | 'ability' | 'ultimate' }
export function classAbilities(id: ClassId): AbilityLine[] {
  const c = classDef(id);
  const find = (a: string): ActionDef | undefined => c.actions.find(x => x.id === a);
  const line = (a: ActionDef | undefined, kind: AbilityLine['kind']): AbilityLine[] => (a ? [{ icon: a.icon, name: a.name, desc: a.desc, unlock: a.unlock ?? 1, kind }] : []);
  return [...line(find(c.heavy), 'basic'), ...c.abilities.flatMap(a => line(find(a), 'ability')), ...line(find(c.ult), 'ultimate')];
}

export const raceName = (id: RaceId): LText => raceDef(id).name;
export const className = (id: ClassId): LText => classDef(id).name;

export const RACE_EPITHET: Record<RaceId, LText> = {
  human: L('A part népe', 'People of the shore'), elf: L('Caer Vael örökösei', 'Heirs of Caer Vael'), dwarf: L('Az alapkövek népe', 'People of the foundation stone'),
  halfling: L('A zsebek és zugok népe', 'People of pockets and corners'), orc: L('A keleti hágók népe', 'People of the eastern passes'),
};
export interface PlayStyle { epithet: LText; role: LText; range: LText; difficulty: number }
export const CLASS_STYLE: Record<ClassId, PlayStyle> = {
  wizard: { epithet: L('Aki szavakkal gyújt tüzet', 'Who lights fires with words'), role: L('Területsebzés', 'Area damage'), range: L('Távoli', 'Ranged'), difficulty: 4 },
  rogue: { epithet: L('Aki a hátad mögött áll', 'Who is standing behind you'), role: L('Egy célpont', 'Single target'), range: L('Közeli', 'Melee'), difficulty: 4 },
  warrior: { epithet: L('Aki állva marad', 'Who stays on their feet'), role: L('Védelem', 'Defence'), range: L('Közeli', 'Melee'), difficulty: 1 },
  ranger: { epithet: L('Aki kivárja a pillanatot', 'Who waits for the moment'), role: L('Pontos sebzés', 'Precise damage'), range: L('Nagyon távoli', 'Long range'), difficulty: 2 },
  cleric: { epithet: L('Aki kezeskedik az élőkért', 'Who vouches for the living'), role: L('Gyógyítás', 'Healing'), range: L('Közeli', 'Melee'), difficulty: 2 },
  warlock: { epithet: L('Aki alkut kötött a méllyel', 'Who struck a bargain with the deep'), role: L('Átkok és idézés', 'Curses and summoning'), range: L('Távoli', 'Ranged'), difficulty: 5 },
};

const NAMES: Record<RaceId, Record<BodyType, string> & { family: string }> = {
  human: { m: 'Aldwin Corbin Edric Garrick Joran Leoric Merrick Osric Rowan Tobias Wystan Berengar Hadrian Lucan Tamlin Piers Ansel Godric', f: 'Aveline Brida Cerys Edlyn Gwenna Hild Isolde Maren Rosalind Sunniva Thea Wilona Elspeth Mirabel Ysolde Annora Linnet Odette', family: 'Ashby Fenwick Merewell Holloway Reedford Thornmere Hale Larkin Marsh Calder Osier Wainwright Netmaker Saltmere' },
  elf: { m: 'Aerendyl Caelis Faelar Ithiren Lorvael Naelion Saevel Thalion Vaeril Ylhanar Elarion Oriveth', f: 'Aelith Caelynn Eirwen Ilyana Lirael Naevys Saelihn Sylwen Vaelora Ysmira Thessaly Ninniel', family: 'Vael Amarisen Silvarin Duskleaf Moonwake Starhollow Mistwalker Veylorn Greywillow' },
  dwarf: { m: 'Balgrim Dorn Embrek Fargrim Garrun Hargin Korrum Orsik Thrain Ulfgar Vondal Bromm', f: 'Audhild Bryndra Dagnis Eldeth Gunnlod Helja Kathra Ragna Sannl Torgga Vistra Hildra', family: 'Bellfounder Copperkettle Deepvein Flintbeard Hammerfall Ironbraid Stonebrow Coalhand Anvilmark' },
  halfling: { m: 'Alton Bertie Corrin Eldo Finnan Garret Lyle Milo Osborn Perrin Tolly Wendel', f: 'Bree Callie Dilly Euphemia Jillian Kithri Lavinia Merla Nedda Paela Seraphina Verna', family: 'Applebough Goodbarrel Greenbottle Highpocket Honeywell Tealeaf Thistledown Underbough Warmhearth' },
  orc: { m: 'Azgan Brug Dench Gorrak Hruk Krusk Mogar Rendash Shumgar Thokk Urzul Varg', f: 'Baggra Emen Kansif Myev Neega Ovak Shautha Sutha Vola Yevelda Grezka Ushra', family: 'Ashfang Bonecarver Ironhide Longtusk Passwarden Redridge Skysplitter Stormhide Wolfsbane' },
};
const pick = (s: string): string => { const a = s.split(' '); return a[Math.floor(Math.random() * a.length)]!; };
/** A fitting name, at most 20 characters, never the same twice in a row. */
export function randomName(race: RaceId, body: BodyType, not = ''): string {
  for (let i = 0; i < 30; i++) { const n = `${pick(NAMES[race][body])} ${pick(NAMES[race].family)}`; if (n.length <= 20 && n !== not) return n; }
  return pick(NAMES[race][body]);
}

/** Option lists of the character manifest, with safe defaults until it has loaded. */
export type LookList = 'skins' | 'hairColors' | 'eyes' | 'dyes' | 'faces' | 'hairs' | 'beards';
export interface LookOptions { skins: string[]; hairColors: string[]; eyes: string[]; dyes: string[]; faces: number; hairs: number; beards: number; /** Spoken and written names, by index, where the manifest has them. */ names: Partial<Record<LookList, (LText | null)[]>> }
export const DEFAULT_LOOK: LookOptions = {
  skins: ['#f1d3bd', '#dfb08d', '#c08c64', '#96633f', '#6a432b', '#432a1d'], hairColors: ['#1d1a1a', '#4a3021', '#7a4b28', '#a8732f', '#d3b06f', '#8d3a20', '#8f9391', '#e4e2da'],
  eyes: ['#5b3d28', '#3f6a8a', '#4c7a55', '#7c7f84', '#a0702c'], dyes: ['#2f4a4c', '#6c2f2a', '#3e4a2d', '#59513f', '#2e3550'], faces: 4, hairs: 6, beards: 4, names: {},
};
