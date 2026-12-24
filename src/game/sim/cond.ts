/** Conditions of dialogues, quests and world objects. Pure; the client uses the same functions to show or hide things. */
import { isNight } from '../../data/balance';
import type { Cond, DialogueChoice, DialogueNode, NpcDef, ObjectiveDef, QuestDef } from '../../data/defs';
import { OBJECTIVES, QUESTS } from '../../data/story';
import type { PlayerState } from './types';

type Who = Pick<PlayerState, 'prog' | 'classId' | 'appearance'>;
export const questState = (p: Who, id: string): 'none' | 'active' | 'done' => p.prog.quests[id]?.state ?? 'none';
export const objectiveDone = (p: Who, id: string): boolean => {
  const o = OBJECTIVES.get(id); if (!o) return false;
  const q = p.prog.quests[o.quest.id]; return !!q && (q.state === 'done' || (q.obj[id] ?? 0) >= o.def.count);
};
/** Shown as the current task: its quest runs, what comes before it is finished, it is not. */
export const objectiveOpen = (p: Who, id: string): boolean => {
  const o = OBJECTIVES.get(id); if (!o || questState(p, o.quest.id) !== 'active' || objectiveDone(p, id)) return false;
  return (o.def.after ?? []).every((a) => objectiveDone(p, a));
};
export const openObjectives = (p: Who, q: QuestDef): ObjectiveDef[] => q.objectives.filter((o) => objectiveOpen(p, o.id));

export function check(c: Cond | undefined, p: Who, hours: number): boolean {
  if (!c) return true;
  if ('quest' in c) return questState(p, c.quest) === c.state;
  if ('obj' in c) return c.done ? objectiveDone(p, c.obj) : objectiveOpen(p, c.obj);
  if ('flag' in c) return !!p.prog.flags[c.flag] === (c.is ?? true);
  if ('race' in c) return p.appearance.race === c.race;
  if ('class' in c) return p.classId === c.class;
  if ('night' in c) return isNight(hours) === c.night;
  if ('level' in c) return p.prog.level >= c.level;
  if ('item' in c) return p.prog.items.some((i) => i.def === c.item && i.count >= (c.n ?? 1));
  if ('gold' in c) return p.prog.gold >= c.gold;
  if ('all' in c) return c.all.every((x) => check(x, p, hours));
  if ('any' in c) return c.any.some((x) => check(x, p, hours));
  return !check(c.not, p, hours);
}
export const npcVisible = (n: NpcDef, p: Who, hours: number): boolean => check(n.show, p, hours);
export const nodeText = (n: DialogueNode, p: Who, hours: number) => n.variants?.find((v) => check(v.if, p, hours))?.text ?? n.text;
export const openChoices = (n: DialogueNode, p: Who, hours: number): DialogueChoice[] => n.choices.filter((c) => check(c.if, p, hours));
export const questLevel = (id: string): number => QUESTS.get(id)?.level ?? 1;
