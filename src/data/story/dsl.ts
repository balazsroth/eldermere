import type { Cond, DialogueChoice, DialogueNode, GameEffect } from '../defs';
import { T } from '../defs';

export const say = (hu: string, en: string, choices: DialogueChoice[], more: Partial<DialogueNode> = {}): DialogueNode => ({ text: T(hu, en), choices, ...more });
/** A choice that leads to another node. */
export const ask = (to: string, hu: string, en: string, more: Partial<DialogueChoice> = {}): DialogueChoice => ({ id: to, to, kind: 'talk', text: T(hu, en), ...more });
/** A choice that matters for a quest; gold in the interface. */
export const quest = (id: string, hu: string, en: string, to: string | undefined, effects: GameEffect[], more: Partial<DialogueChoice> = {}): DialogueChoice => ({ id, to, kind: 'quest', text: T(hu, en), effects, ...more });
export const shop = (id: string, hu: string, en: string): DialogueChoice => ({ id: `shop_${id}`, kind: 'shop', text: T(hu, en), effects: [{ do: 'shop', id }] });
export const bye = (hu = 'Megyek.', en = 'I should go.', effects?: GameEffect[]): DialogueChoice => ({ id: 'leave', kind: 'leave', text: T(hu, en), effects });
/** The objective is the current one and still open. */
export const now = (obj: string): Cond => ({ obj, done: false });
export const did = (obj: string): Cond => ({ obj, done: true });
export const active = (q: string): Cond => ({ quest: q, state: 'active' });
export const done = (q: string): Cond => ({ quest: q, state: 'done' });
export const none = (q: string): Cond => ({ quest: q, state: 'none' });
export const flag = (id: string): Cond => ({ flag: id });
export const all = (...c: Cond[]): Cond => ({ all: c });
export const any = (...c: Cond[]): Cond => ({ any: c });
export const not = (c: Cond): Cond => ({ not: c });
export const objective = (id: string): GameEffect => ({ do: 'objective', id });
export const start = (q: string): GameEffect => ({ do: 'startQuest', quest: q });
export const setFlag = (id: string, value = true): GameEffect => ({ do: 'flag', id, value });
export const alt = (c: Cond, hu: string, en: string) => ({ if: c, text: T(hu, en) });
