import type { Appearance, CharacterFactory, CharacterView, ClassId, MonsterId, RenderApi, WeaponModelId } from '../core/contracts';
import { type Anims, type Manifest, type NpcLook, type Rig, loadAnims, loadManifest, loadRigs, setTextureOptions, surviveContextLoss } from './data';
import { D } from './anim';
import { Beast, type BeastLook } from './beast';
import { Human, type HumanSpec, warnOnce } from './human';

/** Names used by the story data that share a look */
const ALIAS: Record<string, string> = { bandit: 'bandit_boss', villager_m: 'villager_m1', villager_f: 'villager_f1', healer: 'priestess', mage: 'mage_archivist', captain: 'guard' };
/** Monsters that share the human skeleton. Lists hold what may differ from one to the next. */
type Kin = Partial<HumanSpec> & { outfit: string; weapon?: WeaponModelId; off?: WeaponModelId; any?: Partial<Record<'face' | 'skin' | 'hair' | 'hairColor' | 'beard' | 'dye' | 'eyes', number[]>> };
const CLAW: HumanSpec['moves'] = { castHeavy: D('scratch', 0.02, 0.62, { speed: 1.2 }) };
const PEOPLE: Partial<Record<MonsterId, Kin>> = {
  bandit: { outfit: 'bandit', weapon: 'axe', off: 'shield_round', beard: 0, any: { face: [0, 1, 2, 3], skin: [0, 1, 2, 3], hair: [1, 2, 3, 4], hairColor: [0, 1, 2, 3], dye: [0, 1, 2] } },
  banditArcher: { outfit: 'bandit', body: 'f', beard: 0, weapon: 'bow_ash', any: { face: [0, 1, 2, 3], skin: [0, 1, 2, 3], hair: [1, 3, 4], hairColor: [0, 1, 2, 7], dye: [1, 2] } },
  drowned: { outfit: 'rags', rot: 1, eyes: 4, eyeGlow: 3.2, stance: 'zombie', moves: CLAW, any: { face: [0, 1, 2, 3], hair: [0, 3, 4], hairColor: [0, 1, 13], beard: [0, 0, 3, 4], dye: [0, 1, 2], skin: [0, 7] } },
  drownedKnight: { outfit: 'dknight', rot: 1, scale: 1.08, weapon: 'sword_iron', off: 'shield_kite', any: { dye: [0, 1] } },
  drownedKing: { outfit: 'king', rot: 0.9, scale: 1.61, face: 1, hair: 4, hairColor: 11, beard: 4, eyes: 4, eyeGlow: 2.4, weapon: 'sword_king' },
  golem: { outfit: 'golem', scale: 1.78, stance: 'large', wide: 0.24, moves: { roar: D('groundPound', 0.33, 0.8), castHeavy: D('overhead', 0.02, 0.95) } }, wraith: { outfit: 'wraith', scale: 1.04, stance: 'float', float: -0.08, moves: CLAW },
};
const BEASTS: Partial<Record<MonsterId, BeastLook>> = { wolf: { model: 'wolf', scale: 1 }, direwolf: { model: 'wolf', scale: 1.53, tint: [0.42, 0.42, 0.47], fur: 1.15, mane: 0.35, eye: '#ff6a2a' }, spider: { model: 'spider', scale: 1 } };

/** Someone ordinary for a name without a look of its own; the same name always gives the same person */
function plainFolk(look: string): NpcLook {
  warnOnce(`npc ${look}`, `no look for npc ${look} yet, using a plain villager`); let h = 7; for (const c of look) h = (h * 31 + c.charCodeAt(0)) >>> 0; const d = (n: number) => { h = (h * 1103515245 + 12345) >>> 0; return (h >>> 8) % n; };
  const body = /_f|priestess|healer|innkeeper/.test(look) ? 'f' : 'm';
  return { race: 'human', body, face: d(4), skin: d(4), hair: 1 + d(5), hairColor: d(11), beard: d(6), eyes: d(8), dye: d(4), outfit: body === 'f' ? 'gown' : 'villager' };
}

class Factory implements CharacterFactory {
  private base: Promise<[Manifest, Record<string, Rig>, Anims]> | null = null;
  constructor(render: RenderApi | null) { const r = render?.renderer; if (r) surviveContextLoss(r.domElement); if (r) setTextureOptions(Math.min(8, r.capabilities.getMaxAnisotropy()), () => (render as { quality?: { level: string } }).quality?.level ?? 'high', (t) => { if (!r.getContext().isContextLost()) r.initTexture(t); }); }
  private data() { return (this.base ??= Promise.all([loadManifest(), loadRigs(), loadAnims()])); }
  async preload(onProgress?: (f: number) => void): Promise<void> { onProgress?.(0.1); await this.data(); onProgress?.(1); }
  async createPlayer(a: Appearance, classId: ClassId): Promise<CharacterView> { const [m, r, an] = await this.data(); return new Human(m, r, an).build({ ...a, outfit: classId, near: true }); }
  async createNpc(look: string): Promise<CharacterView> {
    if (look === 'king') return this.createMonster('drownedKing');
    const [m, r, an] = await this.data(), n = m.npcs[look] ?? m.npcs[ALIAS[look]] ?? plainFolk(look);
const { weapon, off, ...rest } = n, h = await new Human(m, r, an).build({ face: 0, skin: 0, hair: 0, hairColor: 0, beard: 0, eyes: 0, dye: 0, ...rest });
    if (weapon) h.setWeapon(weapon as WeaponModelId, (off ?? 'none') as WeaponModelId); return h;
  }
  async createMonster(id: MonsterId): Promise<CharacterView> {
    const b = BEASTS[id]; if (b) return new Beast().build(b); const [m, r, an] = await this.data(), p = PEOPLE[id];
    if (!p) throw new Error(`no model for ${id} yet`);          // beasts: the game has its own stand-ins for a rejected promise
    const pick = Object.fromEntries(Object.entries(p.any ?? {}).map(([k, l]) => [k, l[Math.floor(Math.random() * l.length)]]));
    const h = await new Human(m, r, an).build({ race: 'human', body: 'm', face: 1, skin: 0, hair: 1, hairColor: 1, beard: 0, eyes: 1, dye: 0, ...p, ...pick }); if (p.weapon) h.setWeapon(p.weapon, p.off ?? 'none'); return h;
  }
}
/** Characters, NPCs and monsters. `render` may be null in tools. */
export function createCharacters(render: RenderApi | null): CharacterFactory { return new Factory(render); }
export { Human } from './human';
