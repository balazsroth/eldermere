import type { Appearance, CharacterFactory, CharacterView, ClassId, MonsterId, RenderApi, WeaponModelId } from '../core/contracts';
import { type Anims, type Manifest, type NpcLook, type Rig, loadAnims, loadManifest, loadRigs, setTextureOptions } from './data';
import { Beast, type BeastLook } from './beast';
import { Human, type HumanSpec, warnOnce } from './human';

/** Names used by the story data that share a look */
const ALIAS: Record<string, string> = { elf: 'mage_archivist', scholar: 'mage_archivist', bandit: 'bandit_boss', ghost: 'elder', arena: 'guard', king: 'elder', child: 'villager_f1', villager_m: 'villager_m1', villager_f: 'villager_f1', healer: 'priestess' };
/** Stand-ins for people-shaped monsters until their own models are ready */
const PEOPLE: Partial<Record<MonsterId, Partial<HumanSpec> & { outfit: string; weapon?: WeaponModelId; off?: WeaponModelId }>> = {
  bandit: { outfit: 'rogue', weapon: 'club' }, banditArcher: { outfit: 'ranger', body: 'f', beard: 0, weapon: 'bow_ash' }, drowned: { outfit: 'cleric', skin: 7, hair: 0, beard: 0 }, drownedKnight: { outfit: 'warrior', skin: 7, scale: 1.08, weapon: 'sword_iron', off: 'shield_kite' }, drownedKing: { outfit: 'warrior', skin: 7, scale: 1.75, weapon: 'sword_king' },
};

const BEASTS: Partial<Record<MonsterId, BeastLook>> = { wolf: { model: 'wolf', scale: 1 }, direwolf: { model: 'wolf', scale: 1.53, tint: [0.42, 0.42, 0.47], fur: 1.15, mane: 0.35, eye: '#ff6a2a' }, spider: { model: 'spider', scale: 1 } };

/** Someone ordinary for a name without a look of its own; the same name always gives the same person */
function plainFolk(look: string): NpcLook {
  warnOnce(`npc ${look}`, `no look for npc ${look} yet, using a plain villager`); let h = 7; for (const c of look) h = (h * 31 + c.charCodeAt(0)) >>> 0; const d = (n: number) => { h = (h * 1103515245 + 12345) >>> 0; return (h >>> 8) % n; };
  return { race: 'human', body: /_f|priestess|healer|innkeeper/.test(look) ? 'f' : 'm', face: d(4), skin: d(4), hair: 1 + d(5), hairColor: d(11), beard: d(6), eyes: d(8), dye: d(4), outfit: 'ranger' };
}

class Factory implements CharacterFactory {
  private base: Promise<[Manifest, Record<string, Rig>, Anims]> | null = null;
  constructor(render: RenderApi | null) { const r = render?.renderer; if (r) setTextureOptions(Math.min(8, r.capabilities.getMaxAnisotropy()), 2048); }
  private data() { return (this.base ??= Promise.all([loadManifest(), loadRigs(), loadAnims()])); }
  async preload(onProgress?: (f: number) => void): Promise<void> { onProgress?.(0.1); await this.data(); onProgress?.(1); }
  async createPlayer(a: Appearance, classId: ClassId): Promise<CharacterView> { const [m, r, an] = await this.data(); return new Human(m, r, an).build({ ...a, outfit: classId }); }
  async createNpc(look: string): Promise<CharacterView> {
    const [m, r, an] = await this.data(), n = m.npcs[look] ?? m.npcs[ALIAS[look]] ?? plainFolk(look);
    const h = await new Human(m, r, an).build({ race: n.race, body: n.body, face: n.face ?? 0, skin: n.skin ?? 0, hair: n.hair ?? 0, hairColor: n.hairColor ?? 0, beard: n.beard ?? 0, eyes: n.eyes ?? 0, dye: n.dye ?? 0, outfit: n.outfit, scale: n.scale, idle: n.idle, age: n.age });
    if (n.weapon) h.setWeapon(n.weapon as never, (n.off ?? 'none') as never); return h;
  }
  async createMonster(id: MonsterId): Promise<CharacterView> {
    const b = BEASTS[id]; if (b) return new Beast().build(b); const [m, r, an] = await this.data(), p = PEOPLE[id];
    if (!p) throw new Error(`no model for ${id} yet`);          // beasts: the game has its own stand-ins for a rejected promise
    warnOnce(`monster ${id}`, `monster ${id} is not finished, using a dressed person`);
    const h = await new Human(m, r, an).build({ race: 'human', body: 'm', face: 1, skin: 1, hair: 1, hairColor: 1, beard: 2, eyes: 1, dye: 1, ...p }); if (p.weapon) h.setWeapon(p.weapon, p.off ?? 'none'); return h;
  }
}
/** Characters, NPCs and monsters. `render` may be null in tools. */
export function createCharacters(render: RenderApi | null): CharacterFactory { return new Factory(render); }
export { Human } from './human';
