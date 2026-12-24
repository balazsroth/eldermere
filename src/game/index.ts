/** Eldermere: `boot` starts the whole game with the modules it is given. */
export { boot, Game, type Modules } from './game';
export type { NetApi, NetContext } from './net-api';
export { LocalHost, RemoteLink, me, type SimLink } from './client/link';
export { Replicator, applyPatch, type Patch } from './sim/replication';
export { Sim, emptyState } from './sim/sim';
export type { SimCommand, SimEvent, SimState, PlayerState, MonsterState } from './sim/types';
export type { SaveFile } from './save/store';
