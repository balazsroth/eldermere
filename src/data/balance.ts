/** Level curves and global constants. Tuned with tools/game/tune.ts, which plays simulated fights. */
export const MAX_LEVEL = 12;
/** Attack power a player of this level is expected to have with ordinary gear. */
export const expectedPower = (l: number): number => 13 + 4.4 * l;
/** Basic power from the level alone; the weapon adds the rest. */
export const basePower = (l: number): number => 6 + 1.7 * l;
export const monsterHp = (k: number, l: number): number => Math.round(k * expectedPower(l));
export const monsterPower = (k: number, l: number): number => k * (11 + 3.6 * l);
export const xpToNext = (l: number): number => Math.round(90 + 70 * (l - 1) + 26 * (l - 1) ** 1.75);
/** Experience for one kill before the monster's own factor. */
export const killXp = (l: number): number => 9 + 4.2 * l;
/** Damage reduction from armour against an attacker of the given level. Never above 60%. */
export const armorReduction = (armor: number, attackerLevel: number): number => Math.min(0.6, armor / (armor + 55 + 14 * attackerLevel));
/** Level difference: 4% per level, both ways. */
export const levelFactor = (attacker: number, defender: number): number => Math.max(0.5, Math.min(1.5, 1 + 0.04 * (attacker - defender)));

export const CRIT_BASE = 1.6;
export const BACKSTAB_ARC = Math.PI * 0.42;
export const STAGGER_BONUS = 1.2;
export const PARTY = {
  hp: (n: number, boss: boolean) => 1 + (boss ? 0.85 : 0.6) * (n - 1),
  dmg: (n: number) => 1 + 0.07 * (n - 1),
  poise: (n: number) => 1 + 0.45 * (n - 1),
};
/** How many monsters may strike at one player at the same moment. */
export const TOKENS = { melee: 2, ranged: 1 };

export const POTION_COOLDOWN = 12;
export const RESPAWN_DELAY = 3;
export const DOWNED_TIME = 30;
export const REVIVE_TIME = 3;
export const COMBAT_LINGER = 6;
export const RESPEC_COST = 120;

/** World clock: seconds of play for one hour of the day; nights pass a little faster than days. */
export const HOUR_SECONDS = { day: 110, night: 85 };
export const isNight = (h: number): boolean => h >= 20.5 || h < 5.5;

/** Arena rules: everyone fights with the same body and the same gear, with its own damage numbers. */
export const ARENA = {
  level: 10, itemLevel: 10, rounds: 5, countdown: 5, roundTime: 120, breakTime: 5, /** The final score stays this long. */ resultTime: 12,
  damage: 0.5, heal: 0.55, ccTime: 0.5, hp: 1.35, lifesteal: 0.5, radius: 24,
};
