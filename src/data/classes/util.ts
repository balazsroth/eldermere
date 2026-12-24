import type { ActionDef, BoltHit, CastFx, EffectHit, MeleeHit, NovaHit, ProjectileHit, StatusApply, StatusId, ZoneHit } from '../defs';

/** Fills in the fields that most actions share, so the class files only state what is special. */
export function act(a: Partial<ActionDef> & Pick<ActionDef, 'id' | 'slot' | 'name' | 'desc' | 'icon' | 'anim' | 'dur'>): ActionDef {
  const dur = a.dur;
  return {
    family: 'physical', cost: 0, cooldown: 0, layer: 'full', next: dur * 0.72, dodgeAt: dur * 0.45, move: 0.25, hits: [], unlock: 1,
    ...a,
  };
}
export const deg = (d: number) => (d * Math.PI) / 180;

export const melee = (at: number, coef: number, range: number, arcDeg: number, more: Partial<MeleeHit> = {}): MeleeHit =>
  ({ kind: 'melee', at, coef, range, arc: deg(arcDeg), max: 4, element: 'physical', poise: 10, vfx: 'hitSpark', ...more });
export const shot = (at: number, coef: number, look: ProjectileHit['look'], speed: number, more: Partial<ProjectileHit> = {}): ProjectileHit =>
  ({ kind: 'projectile', at, coef, look, speed, gravity: 0, radius: 0.3, life: 1.8, element: 'arcane', poise: 7, ...more });
export const bolt = (at: number, coef: number, range: number, more: Partial<BoltHit> = {}): BoltHit =>
  ({ kind: 'bolt', at, coef, range, chain: 0, hop: 6, falloff: 0.8, element: 'storm', poise: 7, ...more });
export const nova = (at: number, coef: number, radius: number, more: Partial<NovaHit> = {}): NovaHit =>
  ({ kind: 'nova', at, coef, radius, where: 'self', element: 'physical', poise: 20, ...more });
export const zone = (at: number, id: string, where: ZoneHit['where'] = 'aim', range = 24): ZoneHit => ({ kind: 'zone', at, zone: id, where, range });
export const effect = (at: number, id: string): EffectHit => ({ kind: 'effect', at, effect: id });
export const st = (id: StatusId, dur: number, more: Partial<StatusApply> = {}): StatusApply => ({ id, dur, ...more });
export const fx = (id: CastFx['id'], at: number, where: CastFx['where'], more: Partial<CastFx> = {}): CastFx => ({ id, at, where, ...more });
/** Applies a change to every damaging hit of an action. */
export function eachHit(a: ActionDef, f: (h: MeleeHit | ProjectileHit | BoltHit | NovaHit) => void): void {
  for (const h of a.hits) if (h.kind !== 'zone' && h.kind !== 'effect') f(h);
}
