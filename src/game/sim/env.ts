/** What the simulation may ask about the world. The game answers with Rapier queries, unit tests with plain maths. */
import type { Place, WorldMarker } from '../../core/contracts';
import type { Spot } from '../../data/defs';
import { yawOf } from './math';

export interface SimEnv {
  readonly waterLevel: number;
  readonly places: readonly Place[];
  /** Height of the floor at or below `y + 1.1`, or null when there is none within reach. */
  floor(x: number, z: number, y: number): number | null;
  /** Can a body of this radius walk straight from a to b (walls only; the ground is checked separately)? */
  clear(ax: number, ay: number, az: number, bx: number, by: number, bz: number, radius: number): boolean;
  /** Free line between two points. */
  sight(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean;
  /** Fraction 0..1 of the way from a to b that is free of ground and walls; 1 = nothing in between. Used by projectiles. */
  ray(ax: number, ay: number, az: number, bx: number, by: number, bz: number): number;
  marker(id: string): WorldMarker | null;
}

/** Water surface that matters at this height: the crypt lies far below the mere, but it is dry. */
export const surface = (env: SimEnv, y: number): number => (y < -100 ? -1e9 : env.waterLevel);

const cache = new WeakMap<SimEnv, Map<Spot, WorldMarker>>();
/** Resolves a spot to a position on the ground. Interior spots without a marker hang below the crypt. */
export function resolveSpot(env: SimEnv, s: Spot): WorldMarker {
  let map = cache.get(env);
  if (!map) cache.set(env, (map = new Map()));
  const known = map.get(s);
  if (known) return known;
  let out: WorldMarker | null = null;
  for (const id of [s.marker, ...(s.alt ?? [])]) if (id && !out) out = env.marker(id);
  if (!out) {
    const p = env.places.find((q) => q.id === s.place)!;
    let x = p.x + s.dx, z = p.z + s.dz;
    let y = env.floor(x, z, s.interior ? -298 : 400);
    // A fallback in deep water or in a wall slides toward the middle of its place.
    for (let i = 0; i < 12 && !s.interior && (y === null || y < env.waterLevel - 0.5); i++) {
      const k = 1 - (i + 1) / 14; x = p.x + s.dx * k; z = p.z + s.dz * k; y = env.floor(x, z, 400);
    }
    out = { id: s.marker ?? '', x, y: y ?? (s.interior ? -300 : 0), z, yaw: s.yaw ?? yawOf(-s.dx, -s.dz) };
  }
  if (s.yaw !== undefined && !out.yaw) out = { ...out, yaw: s.yaw };
  map.set(s, out);
  return out;
}
