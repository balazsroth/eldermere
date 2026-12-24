import type { NpcDef } from '../defs';
import { REALM } from './realm';
import { VILLAGE } from './village';

export const NPC_LIST: NpcDef[] = [...VILLAGE, ...REALM];
export const NPCS = new Map<string, NpcDef>();
for (const n of NPC_LIST) {
  if (NPCS.has(n.id)) throw new Error(`duplicate npc ${n.id}`);
  NPCS.set(n.id, n);
  for (const [id, node] of Object.entries(n.nodes)) for (const c of node.choices) if (c.to && !n.nodes[c.to]) throw new Error(`dialogue ${n.id}/${id}: no node ${c.to}`);
  for (const e of n.entry) if (!n.nodes[e.node]) throw new Error(`dialogue ${n.id}: no entry ${e.node}`);
}
export * from './quests';
export * from './lore';
