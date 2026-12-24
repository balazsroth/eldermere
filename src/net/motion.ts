/**
 * Movement on the fast road, as fixed binary records.
 *
 * Guest to host, 30 per second, 34 bytes: the own body. Host to guest, one per tick: every body that moved within the
 * last few ticks, 12 bytes for a monster and 16 for a player. Each record holds the full position, so a lost packet is
 * repaired by the next one, and a body that stops is repeated a few times and then refreshed in turn.
 */
import type { PlayerState, MonsterState } from '../game/sim/types';

export interface Pose { x: number; y: number; z: number; yaw: number; pitch: number; vx: number; vy: number; vz: number; mv: number }
const MOVE = 1, BODIES = 2;
const u16 = (v: number): number => Math.max(0, Math.min(65535, Math.round(v))), i8 = (v: number): number => Math.max(-127, Math.min(127, Math.round(v))), i16 = (v: number): number => Math.max(-32767, Math.min(32767, Math.round(v)));
const TAU = Math.PI * 2, angle = (a: number): number => u16((((a % TAU) + TAU) % TAU) / TAU * 65535), back = (v: number): number => { const a = v / 65535 * TAU; return a > Math.PI ? a - TAU : a; };

/** `t` is the guest's own clock in seconds, `warp` counts teleports it has carried out, `seen` is the newest tick it knows. */
export interface MovePacket { t: number; warp: number; seen: number; pose: Pose }
const MOVE_SIZE = 34;
export function writeMove(m: MovePacket): Uint8Array {
  const b = new Uint8Array(MOVE_SIZE), v = new DataView(b.buffer), p = m.pose;
  v.setUint8(0, MOVE); v.setUint8(1, m.warp); v.setUint32(2, Math.round(m.t * 1000) >>> 0); v.setUint32(6, m.seen >>> 0); v.setFloat32(10, p.x); v.setFloat32(14, p.y); v.setFloat32(18, p.z);
  v.setUint16(22, angle(p.yaw)); v.setInt16(24, i16(p.pitch * 10000)); v.setInt16(26, i16(p.vx * 100)); v.setInt16(28, i16(p.vy * 100)); v.setInt16(30, i16(p.vz * 100)); v.setUint16(32, p.mv);
  return b;
}
export function readMove(b: Uint8Array): MovePacket | null {
  if (b.length !== MOVE_SIZE || b[0] !== MOVE) return null; const v = new DataView(b.buffer, b.byteOffset, b.byteLength), x = v.getFloat32(10), y = v.getFloat32(14), z = v.getFloat32(18);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return null;
  return { warp: v.getUint8(1), t: v.getUint32(2) / 1000, seen: v.getUint32(6), pose: { x, y, z, yaw: back(v.getUint16(22)), pitch: v.getInt16(24) / 10000, vx: v.getInt16(26) / 100, vy: v.getInt16(28) / 100, vz: v.getInt16(30) / 100, mv: v.getUint16(32) } };
}

/** One body: number (the top bit marks players), then where it is. x and z to 1/64 m, height to 1 cm. */
export interface Body { n: number; player: boolean; x: number; y: number; z: number; yaw: number; vx: number; vz: number; vy: number; pitch: number; mv: number }
export const NUMBERS = 0x7fff;
const HEAD = 6, SMALL = 12, LARGE = 16;
export function writeBodies(tick: number, list: { n: number; p?: PlayerState; m?: MonsterState }[]): Uint8Array {
  const b = new Uint8Array(HEAD + list.reduce((a, q) => a + (q.p ? LARGE : SMALL), 0)), v = new DataView(b.buffer); let o = HEAD;
  v.setUint8(0, BODIES); v.setUint32(1, tick); v.setUint8(5, list.length);
  for (const { n, p, m } of list) {
    const e = (p ?? m)!; v.setUint16(o, p ? n | 0x8000 : n); v.setUint16(o + 2, u16((e.x + 512) * 64)); v.setUint16(o + 4, u16((e.y + 340) * 100)); v.setUint16(o + 6, u16((e.z + 512) * 64)); v.setUint16(o + 8, angle(e.yaw)); v.setInt8(o + 10, i8(e.vx * 5)); v.setInt8(o + 11, i8(e.vz * 5));
    if (p) { v.setInt8(o + 12, i8(p.vy * 5)); v.setInt8(o + 13, i8(p.pitch * 80)); v.setUint16(o + 14, p.mv); o += LARGE; } else o += SMALL;
  }
  return b;
}
export function readBodies(b: Uint8Array): { tick: number; list: Body[] } | null {
  if (b.length < HEAD || b[0] !== BODIES) return null; const v = new DataView(b.buffer, b.byteOffset, b.byteLength), count = v.getUint8(5), list: Body[] = []; let o = HEAD;
  for (let i = 0; i < count; i++) {
    if (o + SMALL > b.length) return null; const raw = v.getUint16(o), player = raw >= 0x8000; if (player && o + LARGE > b.length) return null;
    list.push({ n: raw & NUMBERS, player, x: v.getUint16(o + 2) / 64 - 512, y: v.getUint16(o + 4) / 100 - 340, z: v.getUint16(o + 6) / 64 - 512, yaw: back(v.getUint16(o + 8)), vx: v.getInt8(o + 10) / 5, vz: v.getInt8(o + 11) / 5, vy: player ? v.getInt8(o + 12) / 5 : 0, pitch: player ? v.getInt8(o + 13) / 80 : 0, mv: player ? v.getUint16(o + 14) : 0 });
    o += player ? LARGE : SMALL;
  }
  return { tick: v.getUint32(1), list };
}
/** Whether a position fits into the short form; the world does, a broken state might not. */
export const fits = (e: { x: number; y: number; z: number }): boolean => e.x > -511 && e.x < 511 && e.z > -511 && e.z < 511 && e.y > -339 && e.y < 314;
