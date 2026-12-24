import type { ClassId } from '../../core/contracts';
import type { ActionDef, ClassDef, TalentDef } from '../defs';
import { T } from '../defs';
import { act, fx } from './util';
import { cleric } from './cleric';
import { ranger } from './ranger';
import { rogue } from './rogue';
import { warlock } from './warlock';
import { warrior } from './warrior';
import { wizard } from './wizard';

export const CLASS_DEFS: Record<ClassId, ClassDef> = { wizard, rogue, warrior, ranger, cleric, warlock };

/** Everyone can roll. The first 0.34 s are free of damage; a hit avoided in the first 0.18 s counts as perfect. */
export const DODGE: ActionDef = act({
  id: 'dodge', slot: 'dodge', icon: 'dodge', name: T('Kitérés', 'Dodge'), desc: T('Gurulás a mozgás irányába. A legelején semmi sem talál el.', 'A roll in the direction you move. Nothing can touch you at its start.'),
  stamina: 22, anim: 'dodge', dur: 0.56, next: 0.4, dodgeAt: 0.46, move: 0, motion: { kind: 'dash', dist: 5, from: 0, to: 0.42, dir: 'move', iframes: [0, 0.34] },
  fx: [fx('dust', 0.02, 'self', { scale: 0.7 })], sfx: [{ id: 'dodge', at: 0 }],
});
export const PERFECT_DODGE = 0.18;

export const ACTIONS = new Map<string, ActionDef>();
ACTIONS.set(DODGE.id, DODGE);
for (const c of Object.values(CLASS_DEFS)) for (const a of c.actions) {
  if (ACTIONS.has(a.id)) throw new Error(`duplicate action ${a.id}`);
  ACTIONS.set(a.id, a);
}
export const TALENTS = new Map<string, TalentDef>();
for (const c of Object.values(CLASS_DEFS)) for (const t of c.talents) TALENTS.set(t.id, t);
