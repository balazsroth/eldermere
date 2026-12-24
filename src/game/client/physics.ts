/**
 * Walls and floors. The ground itself is asked from the terrain function directly (exact and free of jitter);
 * buildings, bridges, rocks, trees and the crypt are Rapier colliders. One instance serves the character controller,
 * the camera, projectiles and, through `SimEnv`, the simulation.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import type { ColliderDesc as Desc, Place, WorldApi, WorldMarker } from '../../core/contracts';
import { GATES } from '../../data/realm';
import { spot } from '../../data/spots';
import { resolveSpot, type SimEnv } from '../sim/env';

const STATIC = 0x0001_0001, SELF = 0x0002_0001;
let ready: Promise<void> | null = null;
export const initPhysics = (): Promise<void> => (ready ??= RAPIER.init());

export class Physics implements SimEnv {
  readonly world: RAPIER.World; readonly waterLevel: number; readonly places: readonly Place[];
  private statics: RAPIER.Collider[] = []; private gates = new Map<string, RAPIER.Collider>(); private known: readonly Desc[] = [];
  private r = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 }); private balls = new Map<number, RAPIER.Ball>(); private q = { x: 0, y: 0, z: 0, w: 1 };
  /** Lowest and highest collider of the interior, if it has been built. */ private interior = false;

  constructor(readonly api: WorldApi) {
    this.world = new RAPIER.World({ x: 0, y: 0, z: 0 }); this.waterLevel = api.waterLevel; this.places = api.places;
    this.rebuild();
  }
  /** Reads the colliders of the world again, e.g. after a door opened. */
  rebuild(): void {
    const list = this.api.colliders();
    for (const c of this.statics) this.world.removeCollider(c, false);
    this.statics = []; this.known = list; this.interior = false;
    for (const d of list) {
      const c = d.kind === 'box' ? RAPIER.ColliderDesc.cuboid(d.hx, d.hy, d.hz).setRotation({ x: d.qx, y: d.qy, z: d.qz, w: d.qw }).setTranslation(d.x, d.y, d.z)
        : d.kind === 'cylinder' ? RAPIER.ColliderDesc.cylinder(d.halfHeight, d.radius).setTranslation(d.x, d.y, d.z)
        : d.kind === 'sphere' ? RAPIER.ColliderDesc.ball(d.radius).setTranslation(d.x, d.y, d.z)
        : RAPIER.ColliderDesc.trimesh(d.vertices, d.indices);
      if (d.kind === 'trimesh' ? d.vertices[1]! < -150 : d.y < -150) this.interior = true;
      this.statics.push(this.world.createCollider(c.setCollisionGroups(STATIC)));
    }
    this.world.step();
  }
  /** Invisible door in a gateway while its prop is closed. */
  gate(prop: string, closed: boolean): void {
    const g = GATES.find((x) => x.prop === prop), old = this.gates.get(prop);
    if (!g || !!old === closed) { if (this.api.colliders() !== this.known) this.rebuild(); return; }
    if (old) { this.world.removeCollider(old, false); this.gates.delete(prop); }
    else { const a = resolveSpot(this, spot(g.spot)), h = a.yaw / 2; this.gates.set(prop, this.world.createCollider(RAPIER.ColliderDesc.cuboid(...g.size).setTranslation(a.x, a.y + g.size[1], a.z).setRotation({ x: 0, y: Math.sin(h), z: 0, w: Math.cos(h) }).setCollisionGroups(STATIC))); }
    this.world.step();
  }

  ground(x: number, z: number): number { return this.api.heightAt(x, z); }
  private ball(r: number): RAPIER.Ball { const k = Math.round(r * 100); let b = this.balls.get(k); if (!b) this.balls.set(k, (b = new RAPIER.Ball(k / 100))); return b; }
  /** Distance to a wall or static floor along a direction, or `max`. */
  cast(x: number, y: number, z: number, dx: number, dy: number, dz: number, max: number): number {
    const r = this.r; r.origin.x = x; r.origin.y = y; r.origin.z = z; r.dir.x = dx; r.dir.y = dy; r.dir.z = dz;
    return this.world.castRay(r, max, true, undefined, STATIC)?.timeOfImpact ?? max;
  }

  // ---------------------------------------------------------------- SimEnv
  floor(x: number, z: number, y: number): number | null {
    if (y < -100) { const t = this.cast(x, y + 1.1, z, 0, -1, 0, 24); return t < 24 ? y + 1.1 - t : this.interior ? null : -300; }
    const h = this.ground(x, z), from = y >= 300 ? h + 1.5 : y + 1.1, reach = Math.min(60, Math.max(0, from - h) + 0.05), t = this.cast(x, from, z, 0, -1, 0, reach), s = t < reach ? from - t : -Infinity;
    const best = Math.max(h <= from ? h : -Infinity, s);
    return best === -Infinity ? null : best;
  }
  clear(ax: number, ay: number, az: number, bx: number, by: number, bz: number, radius: number): boolean {
    const dx = bx - ax, dy = by - ay, dz = bz - az, l = Math.hypot(dx, dy, dz), b = this.ball(radius), at = { x: ax, y: ay, z: az };
    if (l < 0.05) return !this.world.intersectionWithShape(at, this.q, b, undefined, STATIC);
    const hit = this.world.castShape(at, this.q, { x: dx / l, y: dy / l, z: dz / l }, b, 0, l, false, undefined, STATIC);
    return !hit || hit.time_of_impact >= l - 0.01;
  }
  sight(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean { return this.ray(ax, ay, az, bx, by, bz) >= 0.985; }
  ray(ax: number, ay: number, az: number, bx: number, by: number, bz: number): number {
    const dx = bx - ax, dy = by - ay, dz = bz - az, l = Math.hypot(dx, dy, dz);
    if (l < 1e-4) return 1;
    let t = this.cast(ax, ay, az, dx / l, dy / l, dz / l, l) / l;
    if (ay > -100) {
      // Terrain: march in steps of about a metre, then close in on the crossing.
      const n = Math.max(1, Math.ceil(l * t / 1.2)); let last = 0;
      for (let i = 1; i <= n; i++) {
        const k = (i / n) * t;
        if (ay + dy * k < this.ground(ax + dx * k, az + dz * k)) { let a = last, b = k; for (let j = 0; j < 6; j++) { const m = (a + b) / 2; if (ay + dy * m < this.ground(ax + dx * m, az + dz * m)) b = m; else a = m; } t = a; break; }
        last = k;
      }
    }
    return t;
  }
  marker(id: string): WorldMarker | null { try { return this.api.marker(id); } catch { return null; } }

  /** Free distance of a ball along a direction, for the camera. Includes the terrain. */
  sphere(x: number, y: number, z: number, dx: number, dy: number, dz: number, max: number, radius: number): number {
    const hit = this.world.castShape({ x, y, z }, this.q, { x: dx, y: dy, z: dz }, this.ball(radius), 0, max, false, undefined, STATIC);
    let t = hit ? hit.time_of_impact : max;
    if (y > -100) for (let i = 1; i <= 10; i++) { const k = (i / 10) * t; if (y + dy * k < this.ground(x + dx * k, z + dz * k) + radius) { t = Math.max(0.25, ((i - 1) / 10) * t); break; } }
    return t;
  }
  /** Capsule body for a walking character. */
  createBody(radius: number, height: number): Capsule { return new Capsule(this, radius, height); }
}

/** Moves a standing capsule along walls and stairs. */
export class Capsule {
  private ctl: RAPIER.KinematicCharacterController; private col: RAPIER.Collider; private half: number; private out = { x: 0, y: 0, z: 0 };
  hitWall = false; onStatic = false;
  constructor(private ph: Physics, readonly radius: number, height: number) {
    this.half = Math.max(0.1, height / 2 - radius);
    const c = (this.ctl = ph.world.createCharacterController(0.02));
    c.setUp({ x: 0, y: 1, z: 0 }); c.setSlideEnabled(true); c.enableAutostep(0.5, 0.18, false); c.setMaxSlopeClimbAngle((52 * Math.PI) / 180); c.setMinSlopeSlideAngle((58 * Math.PI) / 180);
    this.col = ph.world.createCollider(RAPIER.ColliderDesc.capsule(this.half, radius).setCollisionGroups(SELF).setSensor(true));
  }
  /** Moves the feet from (x, y, z) by the wanted offset and returns the offset that was possible. `snap` keeps contact on stairs. */
  move(x: number, y: number, z: number, dx: number, dy: number, dz: number, snap: boolean): { x: number; y: number; z: number } {
    const lift = this.half + this.radius + 0.02;
    if (snap) this.ctl.enableSnapToGround(0.42); else this.ctl.disableSnapToGround();
    this.col.setTranslation({ x, y: y + lift, z });
    this.ctl.computeColliderMovement(this.col, { x: dx, y: dy, z: dz }, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, STATIC);
    this.ctl.computedMovement(this.out);
    this.onStatic = this.ctl.computedGrounded();
    this.hitWall = Math.hypot(this.out.x, this.out.z) < Math.hypot(dx, dz) * 0.6;
    return this.out;
  }
  /** Is there room to stand here? */
  fits(x: number, y: number, z: number): boolean { return !this.ph.world.intersectionWithShape({ x, y: y + this.half + this.radius + 0.06, z }, { x: 0, y: 0, z: 0, w: 1 }, this.col.shape, undefined, STATIC, this.col); }
  dispose(): void { this.ph.world.removeCollider(this.col, false); this.ph.world.removeCharacterController(this.ctl); }
}
