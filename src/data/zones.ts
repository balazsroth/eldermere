/** Persistent areas on the ground. They live in the host simulation and hurt, heal or hold whoever is inside. */
import type { VfxId } from '../core/contracts';
import type { Element, StatusApply } from './defs';

export interface ZoneDef {
  id: string; radius: number; dur: number;
  /** Seconds before it starts to work, and between two pulses. */ delay: number; tick: number;
  coef: number; element: Element; poise: number; status?: StatusApply[];
  /** Follows its caster. */ follow?: boolean;
  /** Metres per second toward the centre. */ pull?: number;
  /** Strikes one random enemy per pulse instead of all. */ single?: boolean;
  /** Healing per pulse as a fraction of maximum health. */ heal?: number;
  allyStatus?: StatusApply[];
  /** Goes off once when somebody steps in. */ trap?: boolean;
  /** One strike when it ends. */ end?: { coef: number; radius: number; poise: number; vfx?: VfxId };
  /** Enemies lose sight of players inside. */ hides?: boolean;
  vfx: VfxId; color?: number; loop?: string; vfxScale?: number; knock?: number;
  /** Hostile to players: created by monsters. */ hostile?: boolean;
  /** Pulses once only. */ once?: boolean;
}
const Z = (z: Partial<ZoneDef> & Pick<ZoneDef, 'id' | 'radius' | 'dur' | 'vfx'>): ZoneDef => ({ delay: 0, tick: 0.5, coef: 0, element: 'arcane', poise: 4, ...z });

export const ZONES: Record<string, ZoneDef> = Object.fromEntries([
  Z({ id: 'emberRing', radius: 4.2, dur: 6, follow: true, coef: 0.26, element: 'fire', vfx: 'fireExplosion', loop: 'burning', status: [{ id: 'burn', dur: 2, power: 0.05 }] }),
  Z({ id: 'meteor', radius: 7, dur: 6.4, delay: 1.4, coef: 0.24, element: 'fire', vfx: 'meteor', loop: 'burning', status: [{ id: 'burn', dur: 3, power: 0.08 }] }),
  Z({ id: 'hail', radius: 4.8, dur: 6, delay: 0.3, coef: 0.27, element: 'frost', vfx: 'frostNova', status: [{ id: 'chill', dur: 4, stacks: 1 }, { id: 'slow', dur: 0.8 }] }),
  Z({ id: 'everwinter', radius: 10, dur: 8, follow: true, coef: 0.4, element: 'frost', vfx: 'frostNova', status: [{ id: 'chill', dur: 4, stacks: 1 }] }),
  Z({ id: 'static', radius: 5.2, dur: 7, tick: 0.45, coef: 0.52, element: 'storm', single: true, poise: 12, vfx: 'chainLightning', status: [{ id: 'shock', dur: 3 }] }),
  Z({ id: 'gravity', radius: 6.5, dur: 3, tick: 0.3, coef: 0.08, element: 'arcane', pull: 6.5, vfx: 'voidRift', color: 0x9f8cff, loop: 'void_rift_loop', status: [{ id: 'arcaneMark', dur: 5 }], end: { coef: 1.5, radius: 5, poise: 30, vfx: 'fireExplosion' } }),
  Z({ id: 'slowtime', radius: 6.5, dur: 6, tick: 0.3, coef: 0, element: 'arcane', poise: 0, vfx: 'arcaneShield', color: 0x9f8cff, status: [{ id: 'slow', dur: 0.6 }, { id: 'arcaneMark', dur: 3 }] }),
  Z({ id: 'blinkEcho', radius: 3.4, dur: 1, delay: 1, coef: 0, element: 'arcane', vfx: 'blink', color: 0x9f8cff, end: { coef: 1.1, radius: 3.6, poise: 22, vfx: 'hitMagic' } }),
  Z({ id: 'smoke', radius: 4.5, dur: 6, tick: 0.4, vfx: 'smokeBomb', hides: true, element: 'shadow', poise: 0 }),
  Z({ id: 'aftershock', radius: 5.4, dur: 1.7, delay: 0.7, tick: 0.8, coef: 0.6, element: 'physical', poise: 30, knock: 1.5, vfx: 'groundSlam' }),
  Z({ id: 'caltrops', radius: 2.4, dur: 6, tick: 0.5, coef: 0.12, element: 'physical', vfx: 'dust', status: [{ id: 'slow', dur: 1.2 }] }),
  Z({ id: 'rootTrap', radius: 2, dur: 30, delay: 0.5, tick: 0.1, trap: true, coef: 0.9, element: 'nature', poise: 20, vfx: 'rootTrap', status: [{ id: 'root', dur: 3 }] }),
  Z({ id: 'poisonCloud', radius: 3.4, dur: 5, tick: 0.5, coef: 0.12, element: 'nature', vfx: 'poison', loop: 'poison_cloud', status: [{ id: 'poison', dur: 5, power: 0.06 }] }),
  Z({ id: 'arrowRain', radius: 5.4, dur: 4.4, delay: 0.4, tick: 0.4, coef: 0.34, element: 'physical', poise: 8, vfx: 'arrowRain', status: [{ id: 'slow', dur: 0.8 }] }),
  Z({ id: 'sanctuary', radius: 5.5, dur: 8, tick: 1, heal: 0.035, element: 'holy', poise: 0, vfx: 'sanctuary', loop: 'sanctuary_loop', allyStatus: [{ id: 'sanctuary', dur: 1.3 }] }),
  Z({ id: 'voidRift', radius: 5.8, dur: 5, tick: 0.5, coef: 0.3, element: 'shadow', pull: 5, vfx: 'voidRift', loop: 'void_rift_loop', status: [{ id: 'weak', dur: 2 }] }),
  Z({ id: 'bellRing', radius: 8, dur: 0.3, tick: 0.25, once: true, coef: 0.9, element: 'holy', poise: 40, knock: 3, vfx: 'bossWave' }),
  Z({ id: 'promiseWave', radius: 6, dur: 0.3, tick: 0.25, once: true, coef: 0.6, element: 'physical', poise: 60, knock: 3, vfx: 'shieldWave' }),
  Z({ id: 'purgeEcho', radius: 6.5, dur: 1.2, delay: 1, tick: 1, once: true, coef: 0.7, element: 'holy', poise: 26, vfx: 'holyLight', status: [{ id: 'fear', dur: 3 }] }),
  // hostile areas
  Z({ id: 'web', radius: 2.4, dur: 9, tick: 0.4, hostile: true, vfx: 'poison', color: 0xdedede, element: 'nature', status: [{ id: 'slow', dur: 0.7 }] }),
  Z({ id: 'venomPool', radius: 2.4, dur: 6, delay: 0.3, tick: 0.7, coef: 0.28, hostile: true, vfx: 'poison', element: 'nature', status: [{ id: 'poison', dur: 4, power: 0.08 }] }),
  Z({ id: 'deepWater', radius: 3, dur: 14, delay: 0.8, tick: 0.6, coef: 0.32, hostile: true, vfx: 'splash', color: 0x2c6b74, element: 'frost', status: [{ id: 'slow', dur: 0.8 }] }),
  Z({ id: 'whisperPull', radius: 26, dur: 3.2, tick: 0.2, pull: 3.4, hostile: true, vfx: 'voidRift', color: 0x3a7f86, element: 'shadow', status: [{ id: 'whisper', dur: 0.5 }] }),
].map((z) => [z.id, z]));
/** The falling star itself: a single strike when the delay is over. */
export const METEOR_IMPACT = { coef: 5.2, radius: 7, poise: 90, knock: 5 };
