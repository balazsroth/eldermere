/** Bestiary. Damage and health are multiples of level curves (see balance.ts), so levels stay readable here. */
import type { MonsterAttackDef, MonsterDef } from './defs';
import { T } from './defs';
import { deg, st } from './classes/util';

type A = Partial<MonsterAttackDef> & Pick<MonsterAttackDef, 'id' | 'anim' | 'windup' | 'shape' | 'coef'>;
const atk = (a: A): MonsterAttackDef => ({
  lock: 0.6, recover: 0.7, element: 'physical', poise: 20, min: 0, max: 3, cooldown: 1.6, weight: 1, blockable: true, parryable: true, tell: 'flash', ...a,
});
const M = (m: Partial<MonsterDef> & Pick<MonsterDef, 'id' | 'view' | 'name' | 'brain' | 'hp' | 'atk' | 'attacks'>): MonsterDef => ({
  speed: 2, run: 5, turn: 6, radius: 0.45, height: 1.8, scale: 1, poise: 40, sight: 18, hearing: 9, leash: 38, xp: 1, gold: [1, 4], loot: 'none', resist: {}, cc: 1, ...m,
});

const wolfAttacks: MonsterAttackDef[] = [
  atk({ id: 'bite', anim: 'stab1', windup: 0.48, recover: 0.55, shape: { kind: 'cone', range: 2.3, arc: deg(75) }, coef: 0.72, max: 2.2, cooldown: 1.5, weight: 3, lunge: 0.8, poise: 14, sfx: 'wolf_attack' }),
  atk({ id: 'leap', anim: 'heavy', windup: 0.62, recover: 0.9, shape: { kind: 'circle', radius: 1.7, ahead: 0.6 }, coef: 1, min: 3, max: 7.5, cooldown: 5, weight: 2, lunge: 5.4, poise: 26, knock: 2, sfx: 'wolf_attack' }),
];
const banditAttacks: MonsterAttackDef[] = [
  atk({ id: 'cut', anim: 'slash1', windup: 0.55, recover: 0.35, shape: { kind: 'cone', range: 2.7, arc: deg(100) }, coef: 0.8, max: 2.6, weight: 3, lunge: 0.9, then: 'cut2', thenChance: 0.6, sfx: 'bandit_attack' }),
  atk({ id: 'cut2', anim: 'slash2', windup: 0.38, recover: 0.8, shape: { kind: 'cone', range: 2.7, arc: deg(100) }, coef: 0.8, max: 3, weight: 0, lunge: 0.9, sfx: 'sword_swing' }),
  atk({ id: 'chop', anim: 'heavy', windup: 0.95, recover: 1.05, shape: { kind: 'cone', range: 2.9, arc: deg(60) }, coef: 1.55, max: 3, cooldown: 6, weight: 1.4, lunge: 1.3, poise: 40, knock: 2, sfx: 'bandit_attack' }),
  atk({ id: 'kick', anim: 'shieldBash', windup: 0.4, recover: 0.6, shape: { kind: 'cone', range: 2, arc: deg(60) }, coef: 0.35, max: 1.8, cooldown: 7, weight: 0.7, poise: 55, knock: 3.5, blockable: false, parryable: false, tell: 'red', sfx: 'bandit_attack' }),
];
const drownedAttacks: MonsterAttackDef[] = [
  atk({ id: 'claw', anim: 'slash1', windup: 0.68, recover: 0.8, shape: { kind: 'cone', range: 2.5, arc: deg(95) }, coef: 0.85, max: 2.4, weight: 3, lunge: 0.7, sfx: 'drowned_attack' }),
  atk({ id: 'grab', anim: 'castHeavy', windup: 0.85, recover: 1.3, shape: { kind: 'cone', range: 2.4, arc: deg(60) }, coef: 0.35, min: 1, max: 4, cooldown: 8, weight: 1.3, lunge: 2.4, blockable: false, parryable: false, tell: 'red', status: [st('grabbed', 2.4, { power: 0.16 })], sfx: 'drowned_moan' }),
];
const knightAttacks: MonsterAttackDef[] = [
  atk({ id: 'sweep', anim: 'slash1', windup: 0.72, recover: 0.3, shape: { kind: 'cone', range: 3.4, arc: deg(130) }, coef: 1.05, max: 3.2, weight: 3, lunge: 1.2, poise: 30, then: 'sweep2', thenChance: 0.85, sfx: 'drowned_attack' }),
  atk({ id: 'sweep2', anim: 'slash2', windup: 0.5, recover: 0.4, shape: { kind: 'cone', range: 3.4, arc: deg(130) }, coef: 1.05, max: 4, weight: 0, lunge: 1.2, poise: 30, then: 'crush', thenChance: 0.55, sfx: 'sword_swing_heavy' }),
  atk({ id: 'crush', anim: 'heavy', windup: 0.95, recover: 1.5, shape: { kind: 'circle', radius: 2.4, ahead: 2.3 }, coef: 1.9, max: 4, cooldown: 7, weight: 1, lunge: 0.8, poise: 60, knock: 3, blockable: false, parryable: false, tell: 'red', sfx: 'sword_swing_heavy', vfx: 'groundSlam' }),
  atk({ id: 'charge', anim: 'shieldBash', windup: 0.8, recover: 1.2, shape: { kind: 'line', length: 8, width: 2 }, coef: 1.2, min: 5, max: 11, cooldown: 9, weight: 1.6, lunge: 7, poise: 55, knock: 4, sfx: 'drowned_attack' }),
];

const LIST: MonsterDef[] = [
  M({ id: 'wolf', view: 'wolf', name: T('Farkas', 'Wolf'), brain: 'wolf', hp: 5.4, atk: 0.9, run: 6.6, speed: 1.6, turn: 9, radius: 0.5, height: 0.95, poise: 22, sight: 20, hearing: 14, leash: 45, xp: 0.7, gold: [0, 2], loot: 'beast', resist: { fire: 1.15 }, attacks: wolfAttacks }),
  M({ id: 'direwolf', view: 'direwolf', name: T('Rémfarkas', 'Direwolf'), brain: 'wolf', hp: 15, atk: 1.2, run: 6.8, speed: 1.7, turn: 7, radius: 0.75, height: 1.45, poise: 60, sight: 24, hearing: 16, leash: 48, xp: 2.4, gold: [2, 6], loot: 'alpha', cc: 0.6, elite: true, resist: { fire: 1.15 }, attacks: [...wolfAttacks.map((a) => ({ ...a, shape: a.shape.kind === 'cone' ? { ...a.shape, range: 3 } : a.shape.kind === 'circle' ? { ...a.shape, radius: 2.4 } : a.shape })),
    atk({ id: 'howl', anim: 'howl', windup: 1.1, recover: 0.6, shape: { kind: 'circle', radius: 0.1, ahead: 0 }, coef: 0, max: 14, cooldown: 18, weight: 0.8, blockable: false, sfx: 'wolf_howl' })] }),
  M({ id: 'grayfather', view: 'direwolf', name: T('Az Ősz Apa', 'Greyfather'), brain: 'wolf', hp: 62, atk: 1.35, scale: 1.25, run: 6.6, speed: 1.6, turn: 6, radius: 0.95, height: 1.8, poise: 120, sight: 28, hearing: 18, leash: 60, xp: 9, gold: [18, 28], loot: 'alpha', cc: 0.35, elite: true, resist: { fire: 1.15 }, attacks: [
    atk({ id: 'bite', anim: 'stab1', windup: 0.58, recover: 0.6, shape: { kind: 'cone', range: 3.3, arc: deg(85) }, coef: 1.05, max: 3, weight: 3, lunge: 1, poise: 26, then: 'rake', thenChance: 0.45, sfx: 'wolf_attack' }),
    atk({ id: 'rake', anim: 'slash1', windup: 0.42, recover: 0.9, shape: { kind: 'cone', range: 3.4, arc: deg(150) }, coef: 0.9, max: 3.5, weight: 0, poise: 26, sfx: 'wolf_attack' }),
    atk({ id: 'leap', anim: 'heavy', windup: 0.8, recover: 1.1, shape: { kind: 'circle', radius: 2.8, ahead: 0.6 }, coef: 1.5, min: 4, max: 11, cooldown: 6, weight: 2.4, lunge: 8, poise: 50, knock: 3.5, tell: 'red', blockable: false, parryable: false, sfx: 'wolf_attack' }),
    atk({ id: 'howl', anim: 'howl', windup: 1.2, recover: 0.8, shape: { kind: 'circle', radius: 0.1, ahead: 0 }, coef: 0, max: 20, cooldown: 22, weight: 1.4, blockable: false, sfx: 'wolf_howl' })] }),

  M({ id: 'spider', view: 'spider', name: T('Erdei pók', 'Forest Spider'), brain: 'spider', hp: 6.2, atk: 0.85, run: 5.4, speed: 1.8, turn: 8, radius: 0.6, height: 0.8, poise: 24, sight: 13, hearing: 12, leash: 32, xp: 0.85, gold: [0, 1], loot: 'spider', resist: { fire: 1.45, nature: 0.3 }, attacks: [
    atk({ id: 'bite', anim: 'stab1', windup: 0.52, recover: 0.75, shape: { kind: 'cone', range: 2.3, arc: deg(70) }, coef: 0.6, max: 2.2, weight: 3, lunge: 0.6, status: [st('poison', 6, { power: 0.07 })], sfx: 'spider_attack' }),
    atk({ id: 'pounce', anim: 'heavy', windup: 0.6, recover: 0.9, shape: { kind: 'circle', radius: 1.6, ahead: 0.4 }, coef: 0.8, min: 3.5, max: 7, cooldown: 6, weight: 1.5, lunge: 5, poise: 28, sfx: 'spider_attack' }),
    atk({ id: 'web', anim: 'cast1', windup: 0.75, recover: 0.7, shape: { kind: 'projectile', speed: 19, gravity: 3, radius: 0.5, life: 1.6, look: 'poison' }, coef: 0.2, min: 5, max: 16, cooldown: 9, weight: 2, element: 'nature', parryable: false, status: [st('webbed', 1.7)], ranged: true, sfx: 'spider_hiss' })] }),
  M({ id: 'matriarch', view: 'spider', name: T('Az Öregszövő', 'The Old Weaver'), brain: 'spider', hp: 66, atk: 1.2, scale: 1.9, run: 4.8, speed: 1.6, turn: 5, radius: 1.15, height: 1.5, poise: 110, sight: 22, hearing: 18, leash: 55, xp: 8, gold: [10, 20], loot: 'alpha', cc: 0.35, elite: true, resist: { fire: 1.35, nature: 0.2 }, attacks: [
    atk({ id: 'bite', anim: 'stab1', windup: 0.65, recover: 0.9, shape: { kind: 'cone', range: 3.6, arc: deg(80) }, coef: 1.1, max: 3.4, weight: 3, lunge: 1, status: [st('poison', 7, { power: 0.08, stacks: 2 })], sfx: 'spider_attack' }),
    atk({ id: 'pounce', anim: 'heavy', windup: 0.85, recover: 1.2, shape: { kind: 'circle', radius: 3, ahead: 0.4 }, coef: 1.4, min: 5, max: 12, cooldown: 7, weight: 2, lunge: 8.5, poise: 50, knock: 3, tell: 'red', blockable: false, parryable: false, sfx: 'spider_attack' }),
    atk({ id: 'web', anim: 'cast1', windup: 0.7, recover: 0.6, shape: { kind: 'projectile', speed: 20, gravity: 3, radius: 0.6, life: 1.8, look: 'poison', count: 3, spread: deg(24) }, coef: 0.25, min: 4, max: 20, cooldown: 7, weight: 2, element: 'nature', parryable: false, status: [st('webbed', 1.6)], ranged: true, sfx: 'spider_hiss' }),
    atk({ id: 'brood', anim: 'castUp', windup: 1.2, recover: 0.8, shape: { kind: 'pools', radius: 2.2, count: 3, spread: 4.5, stagger: 0.25 }, coef: 0.7, max: 22, cooldown: 13, weight: 1.6, element: 'nature', blockable: false, parryable: false, tell: 'ground', status: [st('poison', 5, { power: 0.08 })], sfx: 'spider_hiss' })] }),

  M({ id: 'bandit', view: 'bandit', name: T('Bandita', 'Bandit'), brain: 'bandit', hp: 9.2, atk: 1, run: 4.9, speed: 1.6, turn: 7, poise: 42, sight: 20, hearing: 11, leash: 42, xp: 1.1, gold: [3, 9], loot: 'bandit', weapon: ['axe', 'shield_round'], attacks: banditAttacks }),
  M({ id: 'banditArcher', view: 'banditArcher', name: T('Bandita íjász', 'Bandit Archer'), brain: 'archer', hp: 6, atk: 0.95, run: 4.8, speed: 1.6, turn: 8, poise: 24, sight: 30, hearing: 12, leash: 45, xp: 1, gold: [3, 8], loot: 'bandit', weapon: ['bow_ash', 'none'], attacks: [
    atk({ id: 'shot', anim: 'bowRelease', windup: 1.15, lock: 0.82, recover: 0.9, shape: { kind: 'projectile', speed: 38, gravity: 5, radius: 0.28, life: 1.8, look: 'arrow' }, coef: 1, min: 6, max: 30, cooldown: 2.4, weight: 3, ranged: true, sfx: 'bow_release' }),
    atk({ id: 'triple', anim: 'bowRelease', windup: 1.45, lock: 0.75, recover: 1.2, shape: { kind: 'projectile', speed: 34, gravity: 5, radius: 0.28, life: 1.6, look: 'arrow', count: 3, spread: deg(12) }, coef: 0.75, min: 5, max: 18, cooldown: 9, weight: 1.2, ranged: true, sfx: 'bow_release' }),
    atk({ id: 'kick', anim: 'shieldBash', windup: 0.42, recover: 0.7, shape: { kind: 'cone', range: 2.1, arc: deg(70) }, coef: 0.4, max: 2, cooldown: 4, weight: 4, poise: 45, knock: 4, blockable: false, parryable: false, tell: 'red', sfx: 'bandit_attack' })] }),
  M({ id: 'maren', view: 'bandit', look: 'bandit_boss', name: T('Veres Maren', 'Red Maren'), brain: 'bandit', hp: 62, atk: 1.25, scale: 1.05, run: 6, speed: 2, turn: 9, poise: 100, sight: 26, hearing: 16, leash: 55, xp: 12, gold: [60, 90], loot: 'captain', cc: 0.35, elite: true, weapon: ['daggers_shadow', 'none'], attacks: [
    atk({ id: 'flurry', anim: 'stab1', windup: 0.5, recover: 0.15, shape: { kind: 'cone', range: 2.8, arc: deg(90) }, coef: 0.6, max: 2.8, weight: 3, lunge: 1.2, then: 'flurry2', thenChance: 1, sfx: 'dagger_swing' }),
    atk({ id: 'flurry2', anim: 'stab2', windup: 0.32, recover: 0.15, shape: { kind: 'cone', range: 2.8, arc: deg(90) }, coef: 0.6, max: 4, weight: 0, lunge: 1.2, then: 'flurry3', thenChance: 0.75, sfx: 'dagger_swing' }),
    atk({ id: 'flurry3', anim: 'dualSpin', windup: 0.6, recover: 1.25, shape: { kind: 'circle', radius: 3, ahead: 0.4 }, coef: 1.1, max: 5, weight: 0, lunge: 1.4, poise: 34, knock: 2, sfx: 'dagger_swing' }),
    atk({ id: 'dash', anim: 'stab3', windup: 0.72, recover: 0.9, shape: { kind: 'line', length: 9, width: 1.8 }, coef: 1.45, min: 4, max: 11, cooldown: 5, weight: 3, lunge: 8.5, poise: 40, tell: 'red', blockable: false, parryable: false, status: [st('bleed', 5, { power: 0.07 })], sfx: 'bandit_attack' }),
    atk({ id: 'knives', anim: 'cast1', windup: 0.7, recover: 0.6, shape: { kind: 'projectile', speed: 30, gravity: 2, radius: 0.25, life: 1.2, look: 'arrow', count: 5, spread: deg(40) }, coef: 0.55, min: 5, max: 18, cooldown: 8, weight: 1.8, ranged: true, sfx: 'dagger_swing' })] }),

  M({ id: 'drowned', view: 'drowned', name: T('Vízbe fulladt', 'Drowned'), brain: 'drowned', hp: 8, atk: 1, run: 3.5, speed: 1, turn: 4, poise: 34, sight: 15, hearing: 10, leash: 34, xp: 1, gold: [1, 5], loot: 'drowned', undead: true, swims: true, resist: { holy: 1.35, storm: 1.25, frost: 0.75, shadow: 0.9 }, attacks: drownedAttacks }),
  M({ id: 'drownedKnight', view: 'drownedKnight', name: T('Vízbe fulladt lovag', 'Drowned Knight'), brain: 'knight', hp: 23, atk: 1.25, run: 4, speed: 1.3, turn: 4, radius: 0.55, height: 1.95, poise: 95, sight: 18, hearing: 11, leash: 36, xp: 3.4, gold: [8, 18], loot: 'knight', cc: 0.5, elite: true, undead: true, swims: true, resist: { holy: 1.3, storm: 1.2, frost: 0.7, shadow: 0.9 }, weapon: ['sword_king', 'shield_kite'], attacks: knightAttacks }),
  M({ id: 'gatekeeper', view: 'drownedKnight', name: T('Ser Hollis, a kapuőr', 'Ser Hollis, Keeper of the Gate'), brain: 'knight', hp: 92, atk: 1.35, scale: 1.18, run: 4.3, speed: 1.4, turn: 4.5, radius: 0.65, height: 2.3, poise: 150, sight: 22, hearing: 16, leash: 55, xp: 12, gold: [50, 80], loot: 'captain', cc: 0.3, elite: true, undead: true, swims: true, resist: { holy: 1.25, storm: 1.15, frost: 0.7, shadow: 0.9 }, weapon: ['sword_king', 'shield_kite'], attacks: knightAttacks.map((a) => ({ ...a, windup: a.windup * 0.95, thenChance: a.thenChance ? 0.95 : undefined })) }),

  M({ id: 'wraith', view: 'wraith', name: T('Lidérc', 'Wraith'), brain: 'wraith', hp: 8.6, atk: 1.1, run: 5, speed: 1.6, turn: 7, height: 1.9, poise: 40, sight: 20, hearing: 9, leash: 36, xp: 1.5, gold: [2, 7], loot: 'wraith', undead: true, resist: { holy: 1.45, physical: 0.8, shadow: 0.5, arcane: 1.15 }, attacks: [
    atk({ id: 'claw', anim: 'slash1', windup: 0.58, recover: 0.95, shape: { kind: 'cone', range: 2.7, arc: deg(100) }, coef: 1, max: 2.6, weight: 3, lunge: 1, element: 'shadow', sfx: 'wraith_attack' }),
    atk({ id: 'bolt', anim: 'cast1', windup: 0.85, recover: 0.8, shape: { kind: 'projectile', speed: 15, gravity: 0, radius: 0.4, life: 3, look: 'shadowBolt', homing: 1.1 }, coef: 0.85, min: 6, max: 22, cooldown: 3.4, weight: 2, element: 'shadow', ranged: true, sfx: 'wraith_attack' }),
    atk({ id: 'wail', anim: 'roar', windup: 1.05, recover: 1.1, shape: { kind: 'circle', radius: 5, ahead: 0 }, coef: 0.7, max: 5, cooldown: 12, weight: 1.3, element: 'shadow', blockable: false, parryable: false, tell: 'ground', status: [st('slow', 3), st('weak', 4)], sfx: 'wraith_whisper' })] }),

  M({ id: 'golem', view: 'golem', name: T('Rovásgólem', 'Rune Golem'), brain: 'golem', hp: 30, atk: 1.4, run: 3, speed: 1.4, turn: 2.2, radius: 1.1, height: 3.2, poise: 160, sight: 20, hearing: 10, leash: 40, xp: 6, gold: [15, 30], loot: 'knight', cc: 0.2, elite: true, resist: { physical: 0.85, fire: 0.7, nature: 0.4, shadow: 0.8, arcane: 1.1 }, attacks: golemAttacks(1) }),
  M({ id: 'wardenGolem', view: 'golem', name: T('Az Őrkő', 'The Wardstone'), brain: 'golem', hp: 72, atk: 1.5, scale: 1.3, run: 3.1, speed: 1.4, turn: 2.1, radius: 1.45, height: 4.2, poise: 240, sight: 30, hearing: 20, leash: 60, xp: 16, gold: [70, 110], loot: 'golem', cc: 0.1, elite: true, resist: { physical: 0.85, fire: 0.7, nature: 0.4, shadow: 0.8, arcane: 1.1 }, attacks: golemAttacks(1.25) }),

  M({ id: 'drownedKing', view: 'drownedKing', name: T('Aldric, a Vízbe Fulladt Király', 'Aldric, the Drowned King'), brain: 'king', hp: 345, atk: 1.0, scale: 1, run: 4.6, speed: 1.9, turn: 4.4, radius: 1.35, height: 2.9, poise: 260, sight: 60, hearing: 60, leash: 60, xp: 60, gold: [300, 400], loot: 'king', cc: 0, boss: true, elite: true, undead: true, swims: true, resist: { holy: 1.1, storm: 1.2, frost: 0.85, shadow: 0.9 }, weapon: ['sword_king', 'none'], attacks: [
    atk({ id: 'sweep', anim: 'slash1', windup: 0.82, recover: 0.3, shape: { kind: 'cone', range: 5, arc: deg(140) }, coef: 1.05, max: 4.6, weight: 3, lunge: 1.6, poise: 40, knock: 1.5, then: 'backhand', thenChance: 0.8, sfx: 'king_attack' }),
    atk({ id: 'backhand', anim: 'slash2', windup: 0.55, recover: 0.4, shape: { kind: 'cone', range: 5, arc: deg(150) }, coef: 1.05, max: 6, weight: 0, lunge: 1.6, poise: 40, knock: 1.5, then: 'crown', thenChance: 0.5, sfx: 'sword_swing_heavy' }),
    atk({ id: 'crown', anim: 'heavy', windup: 1.05, recover: 1.7, shape: { kind: 'circle', radius: 3.2, ahead: 3 }, coef: 2, max: 6, cooldown: 6, weight: 1.2, lunge: 1.2, poise: 80, knock: 4, blockable: false, parryable: false, tell: 'red', sfx: 'king_attack', vfx: 'groundSlam' }),
    atk({ id: 'thrust', anim: 'stab3', windup: 0.85, recover: 1.2, shape: { kind: 'line', length: 11, width: 2.2 }, coef: 1.6, min: 5, max: 13, cooldown: 6, weight: 2.4, lunge: 8, poise: 60, knock: 3, sfx: 'king_attack' }),
    atk({ id: 'toll', anim: 'roar', windup: 1.35, recover: 1, shape: { kind: 'ring', speed: 11, max: 22, band: 1.3 }, coef: 1.3, max: 24, cooldown: 14, weight: 1.4, element: 'frost', poise: 50, knock: 3, blockable: false, parryable: false, tell: 'ground', sfx: 'bell_drowned', vfx: 'bossWave' }),
    atk({ id: 'tide', anim: 'slash3', windup: 0.9, recover: 0.9, shape: { kind: 'projectile', speed: 13, gravity: 0, radius: 1.1, life: 2.2, look: 'bossWave', count: 3, spread: deg(34) }, coef: 1.15, min: 6, max: 24, cooldown: 7, weight: 2.4, element: 'frost', ranged: true, phases: [2, 3], sfx: 'splash_big' }),
    atk({ id: 'hands', anim: 'castUp', windup: 1.25, recover: 0.7, shape: { kind: 'pools', radius: 2.3, count: 4, spread: 5, stagger: 0.22 }, coef: 0.9, max: 26, cooldown: 11, weight: 2, element: 'frost', blockable: false, parryable: false, tell: 'ground', phases: [2, 3], status: [st('grabbed', 1.8, { power: 0.14 })], sfx: 'drowned_moan', vfx: 'splash' }),
    atk({ id: 'undertow', anim: 'channel', windup: 1.1, recover: 0.4, shape: { kind: 'circle', radius: 0.1, ahead: 0 }, coef: 0, max: 30, cooldown: 20, weight: 1.8, blockable: false, tell: 'ground', phases: [3], then: 'toll', thenChance: 1, sfx: 'wraith_whisper' }),
    atk({ id: 'rise', anim: 'heavy', windup: 0.95, recover: 1.1, shape: { kind: 'circle', radius: 3.6, ahead: 0 }, coef: 1.7, max: 30, min: 4, cooldown: 9, weight: 2.4, poise: 60, knock: 4, blockable: false, parryable: false, tell: 'ground', phases: [3], sfx: 'splash_big', vfx: 'splash' })] }),

  // ------------------------------------------------------------ on the player's side
  M({ id: 'shade', view: 'wraith', name: T('Árny', 'Shade'), brain: 'shade', hp: 9, atk: 1.45, scale: 0.85, run: 6, speed: 2.5, turn: 9, poise: 60, sight: 18, hearing: 18, leash: 60, attacks: [
    atk({ id: 'claw', anim: 'slash1', windup: 0.35, recover: 0.6, shape: { kind: 'cone', range: 2.8, arc: deg(100) }, coef: 0.55, max: 2.6, element: 'shadow', sfx: 'wraith_attack' })] }),
  M({ id: 'decoy', view: 'wraith', name: T('Hasonmás', 'Double'), brain: 'decoy', hp: 6, atk: 0, run: 0, speed: 0, attacks: [] }),
];
function golemAttacks(k: number): MonsterAttackDef[] {
  return [
    atk({ id: 'slam', anim: 'heavy', windup: 1.05, recover: 2, shape: { kind: 'circle', radius: 3 * k, ahead: 2.6 * k }, coef: 1.7, max: 4.4 * k, cooldown: 4, weight: 2.6, poise: 70, knock: 4, blockable: false, parryable: false, tell: 'red', sfx: 'golem_attack', vfx: 'groundSlam' }),
    atk({ id: 'sweep', anim: 'slash1', windup: 0.9, recover: 0.9, shape: { kind: 'cone', range: 4.4 * k, arc: deg(140) }, coef: 1.15, max: 4 * k, weight: 3, poise: 50, knock: 4, parryable: false, sfx: 'golem_attack' }),
    atk({ id: 'stomp', anim: 'roar', windup: 1.15, recover: 1.1, shape: { kind: 'ring', speed: 9, max: 13 * k, band: 1.2 }, coef: 0.95, max: 14, cooldown: 11, weight: 1.6, poise: 45, knock: 2, blockable: false, parryable: false, tell: 'ground', sfx: 'golem_step', vfx: 'bossWave' }),
    atk({ id: 'boulder', anim: 'castHeavy', windup: 1.25, lock: 0.85, recover: 1, shape: { kind: 'projectile', speed: 19, gravity: 9, radius: 0.9, life: 3, look: 'groundSlam' }, coef: 1.4, min: 8, max: 32, cooldown: 6, weight: 3, poise: 60, knock: 3, parryable: false, ranged: true, sfx: 'golem_attack' }),
  ];
}
export const MONSTERS = new Map<string, MonsterDef>(LIST.map((m) => [m.id, m]));
export const monsterDef = (id: string): MonsterDef => { const d = MONSTERS.get(id); if (!d) throw new Error(`unknown monster ${id}`); return d; };
export const monsterAttack = (def: MonsterDef, id: string): MonsterAttackDef => { const a = def.attacks.find((x) => x.id === id); if (!a) throw new Error(`unknown attack ${def.id}/${id}`); return a; };
