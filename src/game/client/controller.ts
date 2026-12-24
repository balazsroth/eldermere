/** Walks, runs, jumps, swims and rolls the own character. Movement is decided here and only reported to the host. */
import type { SurfaceKind, WorldApi } from '../../core/contracts';
import { clamp, damp, turnTo, yawOf } from '../sim/math';
import type { Drive, FighterBody } from './fighter';
import { Capsule, type Physics } from './physics';

export interface MoveInput { mx: number; mz: number; sprint: boolean; crouch: boolean; jump: boolean; jumpHeld: boolean; walk: boolean; combat: boolean }
export interface MoveEvents { step(surface: SurfaceKind, strength: number): void; jump(): void; land(speed: number, surface: SurfaceKind): void; splash(big: boolean): void; stroke(): void }

const GRAVITY = 21, JUMP = 6.9, COYOTE = 0.13, JUMP_BUFFER = 0.13;
export const SPEED = { walk: 1.9, run: 4.6, sprint: 7.4, combatSprint: 6.4, crouch: 2.1, swim: 2.7, swimFast: 3.9 };

export class Controller implements FighterBody {
  x = 0; y = 0; z = 0; yaw = 0; vx = 0; vy = 0; vz = 0; grounded = true; swimming = false; crouching = false; sprinting = false;
  /** Smoothed height for the picture: steps and stairs glide instead of jumping. */ showY = 0;
  inside = false; surface: SurfaceKind = 'grass'; speedMul = 1;
  readonly radius = 0.32;
  private cap: Capsule; private air = 0; private jumpAt = -9; private t = 0; private walked = 0; private fallTop = 0; private fallV = 0; private stuck = 0; private safe: { x: number; y: number; z: number }[] = []; private safeAt = 0; private pushX = 0; private pushZ = 0;
  /** Set when a jump would be possible; the prompt and the animation use it. */ jumped = false; stairs = 0;

  constructor(readonly ph: Physics, readonly world: WorldApi, readonly height: number, private ev: MoveEvents) { this.cap = ph.createBody(this.radius, Math.max(1.05, height * 0.96)); }
  place(x: number, y: number, z: number, yaw: number, inside: boolean): void {
    this.x = x; this.z = z; this.yaw = yaw; this.inside = inside; this.vx = this.vy = this.vz = this.pushX = this.pushZ = 0; this.grounded = true; this.swimming = false;
    const f = this.ph.floor(x, z, y + 0.4); this.y = f !== null && Math.abs(f - y) < 3 ? f : y; this.showY = this.y; this.fallTop = this.y; this.fallV = 0;
    // Never start inside a wall: look for the nearest free spot.
    for (let r = 0; r < 4 && !this.cap.fits(this.x, this.y, this.z); r += 0.4) for (let a = 0; a < 6.28; a += 0.7) { const nx = x + Math.cos(a) * r, nz = z + Math.sin(a) * r, g = this.ph.floor(nx, nz, y + 1); if (g !== null && Math.abs(g - y) < 1.6 && this.cap.fits(nx, g, nz)) { this.x = nx; this.y = this.showY = g; this.z = nz; r = 9; break; } }
    this.safe = [{ x: this.x, y: this.y, z: this.z }];
  }
  /** Knock-back in metres. */
  push(dx: number, dz: number, dist: number, up = 0): void { this.pushX += dx * dist * 5.5; this.pushZ += dz * dist * 5.5; if (up > 0) { this.vy = up; this.grounded = false; } }
  blink(x: number, y: number, z: number): void { this.x = x; this.y = y; this.z = z; this.showY = y; this.vy = 0; this.fallV = 0; }
  private slope(x: number, z: number): { nx: number; ny: number; nz: number } { const e = 0.45, a = this.world.heightAt(x - e, z) - this.world.heightAt(x + e, z), b = this.world.heightAt(x, z - e) - this.world.heightAt(x, z + e), l = Math.hypot(a, 2 * e, b); return { nx: a / l, ny: (2 * e) / l, nz: b / l }; }

  update(dt: number, it: MoveInput, d: Drive): void {
    this.t += dt;
    const water = this.ph.waterLevel, deep = this.height * 0.66, moving = Math.hypot(it.mx, it.mz) > 0.05 && !d.stop;
    if (it.jump) this.jumpAt = this.t;
    // ---- speed
    this.crouching = it.crouch && !this.swimming && !it.sprint;
    this.sprinting = it.sprint && moving && !this.crouching && d.speed > 0.8;
    let v = this.swimming ? (it.sprint ? SPEED.swimFast : SPEED.swim) : this.crouching ? SPEED.crouch : it.walk ? SPEED.walk : this.sprinting ? (it.combat ? SPEED.combatSprint : SPEED.sprint) : SPEED.run;
    v *= this.speedMul * d.speed * Math.min(1, Math.hypot(it.mx, it.mz));
    const l = Math.hypot(it.mx, it.mz) || 1; let tx = moving ? (it.mx / l) * v : 0, tz = moving ? (it.mz / l) * v : 0;
    // Walking backwards or sideways while facing an enemy is slower.
    if (d.face !== null && moving && !this.swimming) { const f = (tx * Math.sin(this.yaw) + tz * Math.cos(this.yaw)) / (v || 1); const k = 0.82 + 0.18 * f; tx *= k; tz *= k; }
    const outdoor = !this.inside, h = outdoor ? this.world.heightAt(this.x, this.z) : -Infinity, onTerrain = outdoor && this.y - h < 0.06;
    let slide = false;
    if (this.grounded && onTerrain && !this.swimming) {
      const n = this.slope(this.x, this.z);
      if (n.ny < 0.66) { slide = true; const s = Math.hypot(n.nx, n.nz) || 1, up = (tx * n.nx + tz * n.nz) / s; if (up < 0) { tx -= (n.nx / s) * up; tz -= (n.nz / s) * up; } const g = clamp((0.72 - n.ny) * 22, 0, 9); tx += (n.nx / s) * g; tz += (n.nz / s) * g; }
      else { const climb = -(tx * n.nx + tz * n.nz) / n.ny; if (climb > 0) { const k = 1 / (1 + (climb / Math.max(v, 1)) * 0.55); tx *= k; tz *= k; } }
    }
    const acc = this.swimming ? 4 : this.grounded ? (moving ? 13 : 15) : 2.6;
    this.vx = damp(this.vx, tx, acc, dt); this.vz = damp(this.vz, tz, acc, dt);
    this.pushX = damp(this.pushX, 0, 7, dt); this.pushZ = damp(this.pushZ, 0, 7, dt);

    // ---- facing
    if (d.face !== null) this.yaw = turnTo(this.yaw, d.face, d.turn * dt);
    else if (moving) this.yaw = turnTo(this.yaw, yawOf(it.mx, it.mz), (this.swimming ? 4 : this.sprinting ? 7.5 : 10.5) * dt);

    if (d.blink) this.blink(d.blink.x, d.blink.y, d.blink.z);
    // ---- up and down
    this.jumped = false;
    if (this.swimming) {
      const want = water - deep + Math.sin(this.t * 1.7) * 0.03; this.vy = damp(this.vy, clamp((want - this.y) * 5, -3, 3), 7, dt);
      if (it.jumpHeld && h > water - deep - 0.5) this.vy = 3.4;
    } else {
      if (this.t - this.jumpAt < JUMP_BUFFER && (this.grounded || this.air < COYOTE) && this.vy <= 0.1 && !d.stop && d.speed > 0.15 && !slide) { this.vy = JUMP; this.grounded = false; this.air = 1; this.jumpAt = -9; this.jumped = true; this.fallTop = this.y; this.ev.jump(); }
      if (d.hop) { this.vy = d.hop; this.grounded = false; this.air = 1; }
      if (!this.grounded) this.vy -= GRAVITY * (this.vy > 0 && !it.jumpHeld && this.air >= 1 && !d.hop ? 1.55 : 1) * dt; else this.vy = -2;
      this.vy = Math.max(this.vy, -45);
    }
    // ---- move against walls, then settle on the terrain
    const dx = (this.vx + this.pushX + d.vx) * dt, dz = (this.vz + this.pushZ + d.vz) * dt, was = this.grounded, y0 = this.y, ox = this.x, oz = this.z;
    const steps = Math.min(4, Math.ceil(Math.hypot(dx, dz) / 0.35) || 1);
    let onStatic = false;
    for (let i = 0; i < steps; i++) {
      const m = this.cap.move(this.x, this.y, this.z, dx / steps, (this.vy * dt) / steps, dz / steps, was && this.vy <= 0 && !this.swimming);
      let nx = this.x + m.x, nz = this.z + m.z; const ny = this.y + m.y;
      // A cliff face is a wall as well, even when a fast move would jump up on it.
      if (outdoor) { const g = this.world.heightAt(nx, nz); if (g - Math.max(this.y, ny) > 0.62 && !this.swimming) { nx = this.x; nz = this.z; } }
      this.x = nx; this.z = nz; this.y = ny; onStatic ||= this.cap.onStatic;
    }
    const g = outdoor ? this.world.heightAt(this.x, this.z) : -Infinity;
    if (this.y <= g + 0.015 || (was && this.vy <= 0 && this.y - g < 0.38 + Math.hypot(dx, dz) && !onStatic && !this.swimming)) { this.y = g; onStatic = true; }
    if (!Number.isFinite(g) && !onStatic && !this.inside) onStatic = false;

    // ---- water
    const depth = water - this.y, floorDepth = water - g;
    if (outdoor) {
      if (!this.swimming && depth > deep + 0.04 && floorDepth > deep) { this.swimming = true; this.ev.splash(this.fallV > 7); this.vy *= 0.25; this.grounded = false; }
      else if (this.swimming && floorDepth < deep - 0.06) { this.swimming = false; this.grounded = true; this.y = Math.max(this.y, g); this.vy = 0; }
    } else this.swimming = false;
    if (this.swimming) { this.grounded = false; this.air = 0; this.fallTop = this.y; this.fallV = 0; }
    else if (onStatic && this.vy <= 0.5) {
      if (!this.grounded) { const sp = Math.max(this.fallV, -this.vy); if (this.air > 0.12 || sp > 4) this.ev.land(sp, this.under()); }
      this.grounded = true; this.air = 0; this.vy = Math.min(this.vy, 0); this.fallV = 0; this.fallTop = this.y;
    } else { this.air += dt; if (this.air > 0.07) this.grounded = false; this.fallV = Math.max(this.fallV, -this.vy); }
    if (this.vy > 0 && this.y - y0 < this.vy * dt * 0.3 && !this.swimming) this.vy = Math.min(this.vy, 0.5); // bumped the head

    // ---- picture height, footsteps
    const drop = this.y - this.showY; this.showY = Math.abs(drop) > 1.2 || !this.grounded ? damp(this.showY, this.y, 60, dt) : damp(this.showY, this.y, 22, dt);
    this.stairs = damp(this.stairs, clamp((this.y - y0) / Math.max(dt, 1e-3) / 4, -1, 1), 8, dt);
    const moved = Math.hypot(this.x - ox, this.z - oz), real = moved / Math.max(dt, 1e-3);
    if ((this.grounded || this.swimming) && moving) {
      this.walked += moved; const stride = this.swimming ? 1.9 : this.sprinting ? 2.15 : real > 3.4 ? 1.62 : 0.86;
      if (this.walked > stride) { this.walked = 0; if (this.swimming) this.ev.stroke(); else this.ev.step((this.surface = this.under()), this.crouching ? 0.25 : clamp(real / 6, 0.3, 1)); }
    }
    this.rescue(dt, moving && d.speed > 0.2 && !d.vx, moved, v);
  }
  /** What is under the feet, for sound and dust. */
  under(): SurfaceKind {
    if (this.inside) return 'stone';
    const h = this.world.heightAt(this.x, this.z), depth = this.ph.waterLevel - this.y;
    if (depth > 0.06 && this.y - h < 0.3) return 'water';
    if (this.y - h > 0.3) return Math.hypot(this.x + 215, this.z - 165) < 90 ? 'wood' : 'stone';
    return this.world.surfaceAt(this.x, this.z);
  }
  /** Remembers good places and goes back to one if the character cannot move or left the world. */
  private rescue(dt: number, wants: boolean, moved: number, v: number): void {
    const bad = !Number.isFinite(this.x + this.y + this.z) || (this.inside ? this.y < -345 : this.y < -70) || Math.max(Math.abs(this.x), Math.abs(this.z)) > 506;
    if (bad) { const s = this.safe[0]; if (s) { this.blink(s.x, s.y, s.z); this.vx = this.vz = this.pushX = this.pushZ = 0; } return; }
    if (this.grounded && this.t - this.safeAt > 1.5 && moved > 0.01) { this.safeAt = this.t; this.safe.push({ x: this.x, y: this.y, z: this.z }); if (this.safe.length > 6) this.safe.shift(); }
    this.stuck = wants && moved < v * dt * 0.04 && !this.cap.fits(this.x, this.y + 0.02, this.z) ? this.stuck + dt : 0;
    if (!this.grounded && !this.swimming && this.air > 2.5 && Math.abs(this.fallV) < 1) this.stuck += dt * 2;
    if (this.stuck > 1.1) { this.stuck = 0; const s = this.safe[Math.max(0, this.safe.length - 2)]; if (s) this.blink(s.x, s.y + 0.05, s.z); }
  }
  dispose(): void { this.cap.dispose(); }
}
