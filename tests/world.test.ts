/** The world as data: determinism, named points, and a walk from the pier to every place through the real colliders. */
import { readFileSync } from 'node:fs';
import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import type { ColliderDesc } from '../src/core/contracts';
import { SPOTS } from '../src/data/spots';
import { PLACES } from '../src/world/layout/layout';
import { allMarkers } from '../src/world/layout/markers';
import { placeColliders, prepareGround } from '../src/world/places';
import { setManifest } from '../src/world/places/models';
import { GRID, heightAt, slopeAt, terrain } from '../src/world/terrain/height';
import { placeTrees, treeColliders } from '../src/world/veg/trees';
import { scatter } from '../src/world/veg/scatter';

let solids: ColliderDesc[] = [], world: RAPIER.World;
beforeAll(async () => {
  setManifest(JSON.parse(readFileSync('public/assets/env/manifest.json', 'utf8'))); prepareGround(); await RAPIER.init();
  solids = [...placeColliders(), ...treeColliders().map((t): ColliderDesc => ({ kind: 'cylinder', x: t.x, y: t.y + t.h / 2, z: t.z, radius: t.r, halfHeight: t.h / 2 })),
    ...scatter().filter((r) => r.box).map((r): ColliderDesc => ({ kind: 'box', x: r.x, y: r.y + r.box![1] * r.s * 0.85, z: r.z, hx: r.box![0] * r.s, hy: r.box![1] * r.s, hz: r.box![2] * r.s, qx: r.q.x, qy: r.q.y, qz: r.q.z, qw: r.q.w }))];
  // the back door of the castle stays shut here: the way through the great gate has to carry the story by itself
  { const p = allMarkers().get('castle_postern')!; solids.push({ kind: 'box', x: p.x, y: p.y + 4, z: p.z, hx: 2.4, hy: 4, hz: 0.4, qx: 0, qy: Math.sin(p.yaw / 2), qz: 0, qw: Math.cos(p.yaw / 2) }); }
  world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  for (const d of solids) {
    if (d.kind === 'trimesh') continue;
    const c = d.kind === 'box' ? RAPIER.ColliderDesc.cuboid(d.hx, d.hy, d.hz).setRotation({ x: d.qx, y: d.qy, z: d.qz, w: d.qw }) : d.kind === 'cylinder' ? RAPIER.ColliderDesc.cylinder(d.halfHeight, d.radius) : RAPIER.ColliderDesc.ball(d.radius);
    world.createCollider(c.setTranslation(d.x, d.y, d.z));
  }
  world.step();
}, 120_000);

const ray = () => new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
/** Height of the floor under a point for somebody whose feet are at y. */
function floorAt(x: number, z: number, y: number): number | null {
  const r = ray(); r.origin.x = x; r.origin.y = y + 0.62; r.origin.z = z; const t = world.castRay(r, 4, true)?.timeOfImpact ?? Infinity; const s = y + 0.62 - t; if (y < -100) return t < 4 ? s : null;
  const h = heightAt(x, z); if (h > y + 0.62 && t < 4) return s; const best = Math.max(h <= y + 1.1 ? h : -Infinity, s); return best < y - 3.2 ? null : best;
}
const body = new RAPIER.Capsule(0.5, 0.3), up = { x: 0, y: 0, z: 0, w: 1 };
const fits = (x: number, y: number, z: number) => !world.intersectionWithShape({ x, y: y + 1.32, z }, up, body);

/** Where a collider is near enough to matter. Everywhere else the ground is the bare height field, and trees are plain circles. */
const near = new Uint8Array(1024 * 1024), trunks = new Map<number, { x: number; z: number; r: number }[]>();
const cell = (x: number, z: number) => Math.max(0, Math.min(1023, Math.floor(z + 512))) * 1024 + Math.max(0, Math.min(1023, Math.floor(x + 512)));
function mark(x0: number, x1: number, z0: number, z1: number, v: number): void { for (let z = Math.floor(z0); z <= Math.ceil(z1); z++) for (let x = Math.floor(x0); x <= Math.ceil(x1); x++) if (Math.abs(x) < 512 && Math.abs(z) < 512) near[cell(x, z)] = Math.max(near[cell(x, z)], v); }
function prepare(goals: { x: number; z: number }[]): void {
  near.fill(0); trunks.clear();
  for (const t of treeColliders()) { const k = Math.floor(t.x / 4) * 1000 + Math.floor(t.z / 4); (trunks.get(k) ?? trunks.set(k, []).get(k)!).push(t); }
  const trees = new Set(treeColliders().map((t) => `${t.x},${t.z}`));
  for (const d of solids) {
    if (d.kind === 'trimesh' || d.y < -100 || (d.kind === 'cylinder' && trees.has(`${d.x},${d.z}`))) continue; let hx = 0, hz = 0;
    if (d.kind === 'box') { const { qx: x, qy: y, qz: z, qw: w } = d; hx = Math.abs(1 - 2 * (y * y + z * z)) * d.hx + Math.abs(2 * (x * y - z * w)) * d.hy + Math.abs(2 * (x * z + y * w)) * d.hz; hz = Math.abs(2 * (x * z - y * w)) * d.hx + Math.abs(2 * (y * z + x * w)) * d.hy + Math.abs(1 - 2 * (x * x + y * y)) * d.hz; } else hx = hz = d.radius;
    mark(d.x - hx - 3.5, d.x + hx + 3.5, d.z - hz - 3.5, d.z + hz + 3.5, 1); mark(d.x - hx - 1, d.x + hx + 1, d.z - hz - 1, d.z + hz + 1, 2);
  }
  for (const g of goals) mark(g.x - 3, g.x + 3, g.z - 3, g.z + 3, 1);
}
/** Is there a trunk in the way? Same shapes as the physics: a circle of the trunk against a body of 0.3 m. */
function trunk(x: number, z: number): boolean { const i = Math.floor(x / 4), j = Math.floor(z / 4); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const t of trunks.get((i + a) * 1000 + j + b) ?? []) if (Math.hypot(t.x - x, t.z - z) < t.r + 0.3) return true; return false; }

/**
 * Walks from a point and returns the goals it reaches. Beside walls, props and goals it goes in half-metre steps and asks the
 * physics each time. Over open land it strides two metres, testing every half metre on the way against ground and trunks.
 */
function walk(sx: number, sy: number, sz: number, goals: { id: string; x: number; y: number; z: number }[]): Set<string> {
  const S = 0.5, below = sy < -100, seen = new Map<number, number[]>(), wide = new Uint8Array(1024 * 1024), key = (i: number, j: number) => i * 8192 + j, left = new Map<number, typeof goals>(), found = new Set<string>(); prepare(goals);
  for (const g of goals) { const k = key(Math.floor(g.x / 4) + 1000, Math.floor(g.z / 4) + 1000); (left.get(k) ?? left.set(k, []).get(k)!).push(g); }
  const zone = (x: number, z: number) => (below ? 2 : near[cell(x, z)]), DIR = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
  /** Height after one half-metre step, or null. */
  const step = (x: number, z: number, y: number): number | null => {
    if (Math.abs(x) > 505 || Math.abs(z) > 505) return null; const bare = zone(x, z) < 2, h = bare ? heightAt(x, z) : floorAt(x, z, y); if (h === null || h - y > 0.62 || (h < -0.9 && y > -100)) return null; // too steep, or deep water
    return bare ? (y - h > 3.2 || trunk(x, z) ? null : h) : fits(x, h, z) ? h : null;
  };
  const visit = (i: number, j: number, y: number) => { const k = key(i + 3000, j + 3000), L = seen.get(k); if (L) { if (L.some((v) => Math.abs(v - y) < 1.2)) return; L.push(y); } else seen.set(k, [y]); Q.push(i, j, y); };
  const Q: number[] = []; let head = 0; visit(Math.round(sx / S), Math.round(sz / S), sy);
  while (head < Q.length && found.size < goals.length) {
    const i = Q[head++], j = Q[head++], y = Q[head++], x = i * S, z = j * S, here = zone(x, z);
    if (here) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const g of left.get(key(Math.floor(x / 4) + 1000 + a, Math.floor(z / 4) + 1000 + b)) ?? []) if (!found.has(g.id) && Math.hypot(g.x - x, g.z - z) < 1.3 && Math.abs(g.y - y) < 1.4) found.add(g.id);
    if (here) for (const [di, dj] of DIR) { const L = seen.get(key(i + di + 3000, j + dj + 3000)); if (L && here < 2 && zone(x + di * S, z + dj * S) < 2) continue; const h = step(x + di * S, z + dj * S, y); if (h !== null) visit(i + di, j + dj, h); }
    if (here < 2 && i % 4 === 0 && j % 4 === 0 && !wide[cell(x, z)]) {
      wide[cell(x, z)] = 1; for (const [di, dj] of DIR) { let h: number | null = y; for (let n = 1; n <= 4 && h !== null; n++) h = zone(x + di * S * n, z + dj * S * n) < 2 ? step(x + di * S * n, z + dj * S * n, h) : null; if (h !== null && !wide[cell(x + di * 2, z + dj * 2)]) visit(i + di * 4, j + dj * 4, h); }
    }
  }
  return found;
}

const range = (p: string, n: number) => Array.from({ length: n }, (_, i) => `${p}${i + 1}`);
const NEEDED = ['inn_inside', 'smithy_inside', 'chapel_inside', 'hall_inside', 'spawn_player', ...range('spawn_coop_', 4), 'npc_innkeeper', 'npc_smith', 'npc_merchant', 'npc_fisher', 'npc_elder', ...range('npc_guard_', 4), 'npc_archivist', 'npc_priestess', 'npc_hermit', ...range('npc_villager_', 8), ...PLACES.map((p) => `travel_${p.id}`),
  ...range('enemy_wolf_', 10), ...range('enemy_spider_', 6), ...range('enemy_wraith_', 6), 'enemy_golem_1', ...range('enemy_bandit_', 10), ...range('enemy_banditArcher_', 4), 'enemy_banditBoss_1', ...range('enemy_drowned_', 12), ...range('enemy_drownedKnight_', 5), 'boss_king', ...Array.from({ length: 14 }, (_, i) => `chest_${String(i + 1).padStart(2, '0')}`),
  'seal_forest', 'seal_ruins', 'seal_camp', 'archive_book', 'bell', 'crypt_enter', 'crypt_exit', 'crypt_inside', 'arena_red_1', 'arena_red_2', 'arena_blue_1', 'arena_blue_2', ...range('lore_', 10), ...range('campfire_', 4)];

describe('world', () => {
  it('has the same ground every time', () => {
    const H = terrain().heights; expect(H.length).toBe(GRID * GRID); let h = 2166136261; const v = new Uint32Array(H.buffer, H.byteOffset, H.length); for (let i = 0; i < v.length; i += 7) h = Math.imul(h ^ v[i], 16777619) >>> 0;
    expect(H.every(Number.isFinite)).toBe(true); expect(h).toMatchInlineSnapshot(`1592093063`); expect(placeTrees().length).toBeGreaterThan(2000);
  });
  it('splits its squares like the drawn mesh', () => { const H = terrain().heights, at = (i: number, j: number) => H[j * GRID + i]; for (const [i, j] of [[300, 420], [512, 330], [700, 660], [225, 500]]) { const m = heightAt(i - 512 + 0.5, j - 512 + 0.5); expect(m).toBeCloseTo((at(i, j) + at(i + 1, j + 1)) / 2, 3); } });
  it('knows every named point', () => { const M = allMarkers(), miss = NEEDED.filter((id) => !M.has(id)); expect(miss).toEqual([]); const spots = Object.entries(SPOTS).filter(([, s]) => (s as { marker?: string }).marker && !M.has((s as { marker?: string }).marker!)).map(([k]) => k); expect(spots).toEqual([]); });
  it('puts them on firm, level ground with room to stand', () => {
    const bad: string[] = []; for (const m of allMarkers().values()) {
      if (m.y > -100) { const h = heightAt(m.x, m.z); if (m.y < h - 0.25) bad.push(`${m.id} below ground ${(m.y - h).toFixed(2)}`); if (Math.abs(m.y - h) < 0.1 && slopeAt(m.x, m.z, 1) > 0.62) bad.push(`${m.id} slope ${slopeAt(m.x, m.z, 1).toFixed(2)}`); if (h < 0 && Math.abs(m.y - h) < 0.1) bad.push(`${m.id} under water`); }
      if (/^(castle_postern|chest|lore|seal|campfire|bell|drowned_bell|crypt_bell)/.test(m.id)) continue; const f = floorAt(m.x, m.z, m.y); if (f === null || Math.abs(f - m.y) > 0.45) bad.push(`${m.id} floor ${f?.toFixed(2)} not ${m.y.toFixed(2)}`); else if (!fits(m.x, f, m.z)) bad.push(`${m.id} has no room`);
    }
    expect(bad).toEqual([]);
  });
  it('can be walked from the pier to every place', () => {
    const M = allMarkers(), s = M.get('spawn_player')!, goals = [...M.values()].filter((m) => m.y > -100 && m.id !== 'castle_postern'), got = walk(s.x, s.y, s.z, goals); expect(goals.map((g) => g.id).filter((id) => !got.has(id))).toEqual([]);
  }, 240_000);
  it('lets one walk through the crypt', () => {
    const M = allMarkers(), s = M.get('crypt_inside')!, goals = [...M.values()].filter((m) => m.y < -100), got = walk(s.x, s.y, s.z, goals); expect(goals.map((g) => g.id).filter((id) => !got.has(id))).toEqual([]);
  }, 60_000);
});
