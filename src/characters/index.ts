import type { Appearance, CharacterFactory, CharacterView, ClassId, MonsterId, RenderApi } from '../core/contracts';
import { type Anims, type Manifest, type Rig, loadAnims, loadManifest, loadRigs, setTextureOptions } from './data';
import { Human } from './human';

/** Names used by the story data that share a look */
const ALIAS: Record<string, string> = {};

class Factory implements CharacterFactory {
  private base: Promise<[Manifest, Record<string, Rig>, Anims]> | null = null;
  constructor(render: RenderApi | null) { const r = render?.renderer; if (r) setTextureOptions(Math.min(8, r.capabilities.getMaxAnisotropy()), 2048); }
  private data() { return (this.base ??= Promise.all([loadManifest(), loadRigs(), loadAnims()])); }
  async preload(onProgress?: (f: number) => void): Promise<void> { onProgress?.(0.1); await this.data(); onProgress?.(1); }
  async createPlayer(a: Appearance, classId: ClassId): Promise<CharacterView> { const [m, r, an] = await this.data(); return new Human(m, r, an).build({ ...a, outfit: classId }); }
  async createNpc(look: string): Promise<CharacterView> {
    const [m, r, an] = await this.data(), n = m.npcs[look] ?? m.npcs[ALIAS[look]] ?? Object.values(m.npcs)[0];
    const h = await new Human(m, r, an).build({ race: n.race, body: n.body, face: n.face ?? 0, skin: n.skin ?? 0, hair: n.hair ?? 0, hairColor: n.hairColor ?? 0, beard: n.beard ?? 0, eyes: n.eyes ?? 0, dye: n.dye ?? 0, outfit: n.outfit, scale: n.scale, idle: n.idle, age: n.age });
    if (n.weapon) h.setWeapon(n.weapon as never, (n.off ?? 'none') as never); return h;
  }
  async createMonster(id: MonsterId): Promise<CharacterView> { throw new Error(`monster not available yet: ${id}`); }
}
/** Characters, NPCs and monsters. `render` may be null in tools. */
export function createCharacters(render: RenderApi | null): CharacterFactory { return new Factory(render); }
export { Human } from './human';
