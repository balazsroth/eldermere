/** Over-the-shoulder camera: collision, shoulder swap, aim zoom, lock-on, shake and the two-shot of a conversation. */
import { Euler, Quaternion, Vector3, type PerspectiveCamera } from 'three';
import { clamp, damp, lerp, lerpAngle, smooth, wrap, yawOf } from '../sim/math';
import type { TargetView, Vec } from './fighter';
import type { Physics } from './physics';

export interface CamSettings { fov: number; mouse: number; invertY: boolean; shake: number; reducedMotion: boolean }
export interface CamState { x: number; y: number; z: number; height: number; vx: number; vz: number; yaw: number; aiming: boolean; charge: number; sprinting: boolean; combat: boolean; swimming: boolean; dead: boolean; lock: TargetView | null; boss: boolean; talk: (Vec & { height: number; yaw: number }) | null }

const PITCH = [-1.15, 1.2] as const;

export class CameraRig {
  yaw = 0; pitch = 0.12; side: 1 | -1 = 1;
  readonly forward = new Vector3(0, 0, 1); readonly position = new Vector3();
  private px = 0; private py = 0; private pz = 0; private dist = 3.3; private off = 0.5; private up = 0; private fov = 60; private trauma = 0; private t = 0; private kick = 0; private roll = 0; private talk = 0; private fresh = true; private idle = 0; private wall = 9;
  private talkPos = new Vector3(); private talkLook = new Vector3(); private q = new Quaternion(); private q2 = new Quaternion(); private e = new Euler(0, 0, 0, 'YXZ'); private v = new Vector3(); private hurt = new Vector3();

  constructor(readonly cam: PerspectiveCamera, private ph: Physics, public set: CamSettings) {}
  /** Mouse or stick movement in radians before sensitivity. */
  look(dx: number, dy: number, aiming: boolean): void {
    if (!dx && !dy) return;
    const k = this.set.mouse * (aiming ? 0.55 : 1); this.idle = 0;
    this.yaw = wrap(this.yaw - dx * k); this.pitch = clamp(this.pitch + dy * k * (this.set.invertY ? -1 : 1), PITCH[0], PITCH[1]);
  }
  /** Strength 0..1. Adds up, fades within half a second. */
  shake(s: number): void { this.trauma = Math.min(1, this.trauma + s); }
  punch(degrees: number): void { this.kick += degrees; }
  /** Short push of the view away from a blow. */
  jolt(dx: number, dz: number, s: number): void { this.hurt.x += dx * s; this.hurt.z += dz * s; }
  /** Jumps behind the character without a glide. */
  snap(yaw: number): void { this.yaw = yaw; this.pitch = 0.12; this.fresh = true; }
  swap(): void { this.side = this.side === 1 ? -1 : 1; }

  update(dt: number, s: CamState): void {
    this.t += dt; this.idle += dt;
    // ---- lock-on turns the view softly so that the foe stands in the middle and the own body beside it, never in front of it
    if (s.lock && !s.talk) {
      const dx = s.lock.x - s.x, dz = s.lock.z - s.z, d = Math.hypot(dx, dz), want = yawOf(dx, dz) + Math.atan2(this.off, d + this.dist), k = 1 - Math.exp(-(d < 2 ? 2.5 : 7) * dt);
      this.yaw = lerpAngle(this.yaw, want, k);
      const eye = s.y + s.height * 0.9, mid = s.lock.y + Math.min(s.lock.height * 0.55, 2.4), p = clamp(0.2 - Math.atan2(mid - eye, Math.max(d, 2)) * 0.75 + (s.boss ? -0.02 : 0), -0.6, 0.7);
      this.pitch = lerp(this.pitch, p, 1 - Math.exp(-3.5 * dt));
    } else if (this.idle > 2.2 && Math.hypot(s.vx, s.vz) > 3 && !s.aiming && !s.combat) {
      // Left alone while travelling, the camera slowly comes round.
      const want = yawOf(s.vx, s.vz), diff = wrap(want - this.yaw); if (Math.abs(diff) < 2.4) this.yaw = wrap(this.yaw + diff * Math.min(1, dt * 0.7)); this.pitch = damp(this.pitch, 0.14, 0.5, dt);
    }
    // ---- framing
    const aim = s.aiming ? 1 : s.charge * 0.35, base = s.dead ? 5.2 : s.boss ? 4.9 : s.combat ? 3.9 : 3.35, dist = lerp(base + (s.sprinting ? 0.35 : 0), 1.75, aim) * lerp(0.82, 1, clamp(s.height / 1.8, 0, 1.2));
    const off = lerp(s.swimming ? 0.2 : s.lock || s.combat ? 0.86 : 0.55, 0.66, s.combat && !s.aiming ? 0 : aim) * this.side, lift = s.height * (s.swimming ? 1.02 : 0.88) + lerp(0.05, 0, aim);
    this.off = damp(this.off, s.dead ? 0 : off, 8, dt); this.up = damp(this.up || lift, lift, 8, dt);
    if (this.fresh || Math.hypot(s.x - this.px, s.z - this.pz) > 8) { this.px = s.x; this.py = s.y; this.pz = s.z; this.dist = dist; this.fresh = false; this.wall = dist; }
    this.px = damp(this.px, s.x, 24, dt); this.pz = damp(this.pz, s.z, 24, dt); this.py = damp(this.py, s.y, s.swimming ? 5 : 13, dt);
    this.dist = damp(this.dist, dist, s.aiming ? 11 : 5, dt);

    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    this.forward.set(sy * cp, -sp, cy * cp);
    // From the head sideways to the shoulder, then back: two casts, so that corners never swallow the view.
    const hx = this.px, hy = this.py + this.up, hz = this.pz, rx = -cy * this.off, rz = sy * this.off, ol = Math.abs(this.off);
    const side = ol > 0.01 ? this.ph.sphere(hx, hy, hz, rx / ol, 0, rz / ol, ol, 0.16) : 0, sx = hx + (rx / (ol || 1)) * side, sz = hz + (rz / (ol || 1)) * side;
    // Looking down from above needs more distance than looking up.
    const len = this.dist * (1 + clamp(this.pitch, -0.6, 0.9) * 0.28), free = this.ph.sphere(sx, hy, sz, -this.forward.x, -this.forward.y, -this.forward.z, len, 0.2);
    this.wall = free < this.wall ? damp(this.wall, free, 40, dt) : damp(this.wall, free, 4.5, dt); const d = Math.min(this.wall, free + 0.04);
    this.v.set(sx - this.forward.x * d, hy - this.forward.y * d, sz - this.forward.z * d);
    if (this.v.y > -100) { const g = Math.max(this.ph.ground(this.v.x, this.v.z) + 0.28, s.swimming ? this.ph.waterLevel + 0.25 : -1e9); if (this.v.y < g) this.v.y = g; }

    // ---- conversation: past the player's left ear (the staff is in the right hand) to the speaker, whose face stands above the text
    this.talk = clamp(this.talk + (s.talk ? dt : -dt) / 0.7, 0, 1);
    if (s.talk) {
      // Someone who stands on the speaker's toes still gets a proper view: then the speaker's own front counts.
      const dx = s.x - s.talk.x, dz = s.z - s.talk.z, l = Math.hypot(dx, dz), ux = l > 0.35 ? dx / l : Math.sin(s.talk.yaw), uz = l > 0.35 ? dz / l : Math.cos(s.talk.yaw);
      const near = Math.min(1.95, Math.max(1.5, l - 0.15)), h = s.talk.height;
      this.talkPos.set(s.talk.x + ux * near - uz * 0.5, s.talk.y + h * 0.95, s.talk.z + uz * near + ux * 0.5);
      this.talkLook.set(s.talk.x + uz * 0.1, s.talk.y + h * 0.77, s.talk.z - ux * 0.1);
      const g = this.ph.ground(this.talkPos.x, this.talkPos.z) + 0.5; if (this.talkPos.y > -100 && this.talkPos.y < g) this.talkPos.y = g;
    }
    this.e.set(-this.pitch, this.yaw + Math.PI, 0); this.e.x = -this.pitch; this.q.setFromEuler(this.e);
    if (this.talk > 0) {
      const k = smooth(this.talk); this.v.lerp(this.talkPos, k);
      const lx = this.talkLook.x - this.talkPos.x, ly = this.talkLook.y - this.talkPos.y, lz = this.talkLook.z - this.talkPos.z;
      this.e.set(Math.atan2(ly, Math.hypot(lx, lz)), Math.atan2(lx, lz) + Math.PI, 0); this.q2.setFromEuler(this.e); this.q.slerp(this.q2, k);
    }
    // ---- shake
    this.trauma = Math.max(0, this.trauma - dt * 1.9);
    const a = this.trauma * this.trauma * this.set.shake, n = (f: number, o: number) => Math.sin(this.t * f + o) * 0.6 + Math.sin(this.t * f * 1.73 + o * 2.1) * 0.4;
    this.roll = damp(this.roll, 0, 8, dt); this.hurt.multiplyScalar(Math.exp(-9 * dt));
    this.e.set(a * 0.032 * n(43, 1), a * 0.032 * n(39, 4), a * 0.04 * n(35, 7)); this.q2.setFromEuler(this.e); this.q.multiply(this.q2);
    this.position.copy(this.v); this.v.x += a * 0.09 * n(37, 2) + this.hurt.x * this.set.shake; this.v.y += a * 0.09 * n(41, 5); this.v.z += a * 0.09 * n(33, 8) + this.hurt.z * this.set.shake;
    this.kick = damp(this.kick, 0, 9, dt);
    const fov = this.set.fov + (s.sprinting && !this.set.reducedMotion ? 5 : 0) - aim * 13 - smooth(this.talk) * Math.max(0, this.set.fov - 40) + this.kick * (this.set.reducedMotion ? 0.3 : 1);
    this.fov = damp(this.fov, fov, 9, dt);
    this.cam.position.copy(this.v); this.cam.quaternion.copy(this.q);
    if (Math.abs(this.cam.fov - this.fov) > 0.01) { this.cam.fov = this.fov; this.cam.updateProjectionMatrix(); }
    this.cam.updateMatrixWorld();
  }
}
