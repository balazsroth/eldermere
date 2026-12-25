import { describe, expect, it } from 'vitest';
import { Packer, Unpacker } from '../src/net/pack';
import { ALPHABET, buildOf, newCode, readCode } from '../src/net/code';
import { Channel, type Msg } from '../src/net/channel';
import { readBodies, readMove, writeBodies, writeMove } from '../src/net/motion';
import type { Wire } from '../src/net/transport';
import { Bucket, Follower, MoveBuffer } from '../src/net/flow';
import { WHY } from '../src/net/text';
import { TEXT } from '../src/net/text';
import { Rng } from '../src/game/sim/math';

const value = (r: Rng, d = 0): unknown => {
  switch (r.int(0, d > 4 ? 6 : 8)) {
    case 0: return null; case 1: return r.chance(0.5); case 2: return r.int(-5, 300); case 3: return r.int(-2e9, 2e9); case 4: return Math.round(r.range(-900, 900) * 1000) / 1000;
    case 5: return r.int(1, 90000) / 30; case 6: return ['wolf', 'x', 'é ő 漢字', 'a'.repeat(r.int(0, 90)), `m${r.int(0, 50)}`][r.int(0, 4)];
    case 7: return Array.from({ length: r.int(0, 6) }, () => value(r, d + 1)); default: return Object.fromEntries(Array.from({ length: r.int(0, 6) }, () => [`k${r.int(0, 30)}`, value(r, d + 1)]));
  }
};
const pair = (limits = { size: 1e6, nodes: 1e5 }): { a: Channel; b: Channel; got: Msg[]; bad: Error[]; sizes: number[]; raw: (d: Uint8Array) => void } => {
  const got: Msg[] = [], bad: Error[] = [], sizes: number[] = [], wire = (): Wire => ({ send: () => undefined, sendFast: () => false, backlog: 0, open: true, onData: null, onFast: null, onClose: null, close: () => undefined }), wa = wire(), wb = wire(); wa.send = (d) => { sizes.push(d.length); wb.onData?.(d); };
  const none = { msg: () => undefined, fast: () => undefined, close: () => undefined, bad: () => undefined };
  return { a: new Channel(wa, () => 0, limits, none), b: new Channel(wb, () => 0, limits, { ...none, msg: (m) => got.push(m), bad: (e) => bad.push(e) }), got, bad, sizes, raw: (d) => wb.onData?.(d) };
};

describe('packing', () => {
  it('brings back what was put in, over many messages with a shared list of words', () => {
    const p = new Packer(), u = new Unpacker(), r = new Rng(3); for (let i = 0; i < 2000; i++) { const v = value(r); expect(u.unpack(p.pack(v))).toEqual(v); }
  });
  it('keeps simulation times exactly and other numbers to a thousandth', () => {
    const p = new Packer(), u = new Unpacker(); for (const t of [1 / 30, 7 / 30, 123457 / 30, 1e6 + 1 / 30]) expect(u.unpack(p.pack(t))).toBe(t);
    for (const n of [Math.PI, -Math.PI, 511.98765, -0.0004, 1e9 + 0.5, Infinity]) expect(Math.abs((u.unpack(p.pack(n)) as number) - n) || 0).toBeLessThanOrEqual(0.00051);
  });
  it('never does anything but refuse when the bytes are garbage', () => {
    const r = new Rng(9), good = new Packer().pack({ k: 't', p: { m: { m1: { x: 4.25, statuses: [{ id: 'burn' }] } } } });
    for (let i = 0; i < 30000; i++) {
      const b = r.chance(0.5) ? Uint8Array.from({ length: r.int(0, 60) }, () => r.int(0, 255)) : good.slice(0, r.int(1, good.length)); if (b.length) b[r.int(0, b.length - 1)] = r.int(0, 255);
      try { new Unpacker(500, 1000).unpack(b); } catch (e) { expect((e as Error).constructor.name).toBe('BadData'); }
    }
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
  it('refuses names that reach into prototypes', () => { const evil = new Packer().pack(JSON.parse('{"__proto__":{"polluted":1}}')); expect(() => new Unpacker().unpack(evil)).toThrow('forbidden'); });
});
describe('channel', () => {
  it('cuts big messages into pieces and joins them again', () => {
    const { a, got, sizes, bad } = pair(), big = { k: 'enter', list: Array.from({ length: 9000 }, (_, i) => `piece number ${i} ${i * 7919}`) }; a.send(big); a.send({ k: 'after' });
    expect(bad).toEqual([]); expect(got).toEqual([big, { k: 'after' }]); expect(sizes.length).toBeGreaterThan(5); expect(Math.max(...sizes)).toBeLessThanOrEqual(15001);
  });
  it('reports messages that are too big, broken or not messages', () => {
    let q = pair({ size: 40_000, nodes: 100 }); q.a.send({ k: 'x', t: 'a b'.repeat(18_000) }); expect(q.got).toEqual([]); expect(q.bad.length).toBeGreaterThan(0);
    q = pair(); q.raw(new Uint8Array([9, 1])); q.raw(new Uint8Array([])); q.raw(new Uint8Array([0, 5])); expect(q.bad.length).toBe(3);
  });
});
describe('movement records', () => {
  it('fit and come back', () => {
    const pose = { x: -215.123, y: -299.99, z: 412.5, yaw: -2.5, pitch: 0.4, vx: 6.8, vy: -20, vz: -1.25, mv: 511 }, m = readMove(writeMove({ t: 1234.567, warp: 7, seen: 99999, pose }))!;
    expect(m.warp).toBe(7); expect(m.seen).toBe(99999); expect(m.t).toBeCloseTo(1234.567, 3); for (const k in pose) expect(m.pose[k as keyof typeof pose]).toBeCloseTo(pose[k as keyof typeof pose], 1);
    const e = { ...pose, id: 'p1' } as never, b = readBodies(writeBodies(77, [{ n: 5, p: e }, { n: 9, m: e }]))!; expect(b.tick).toBe(77); expect(b.list.map((q) => [q.n, q.player])).toEqual([[5, true], [9, false]]);
    for (const q of b.list) { expect(q.x).toBeCloseTo(pose.x, 1); expect(q.y).toBeCloseTo(pose.y, 1); expect(q.yaw).toBeCloseTo(pose.yaw, 3); } expect(b.list[0]!.mv).toBe(511);
  });
  it('survive garbage', () => { const r = new Rng(4); for (let i = 0; i < 20000; i++) { const b = Uint8Array.from({ length: r.int(0, 60) }, () => r.int(0, 255)); if (b.length) b[0] = r.int(0, 3); const m = readMove(b); if (m) expect(Object.values(m.pose).every(Number.isFinite)).toBe(true); readBodies(b); } });
});
describe('timing', () => {
  it('follows a remote clock through jitter without running backwards, and waits as long as needed', () => {
    const f = new Follower(), r = new Rng(5); let was = -1, worst = 0, late = 0; const arrivals: { t: number; at: number }[] = []; for (let i = 0; i < 900; i++) arrivals.push({ t: 50 + i / 30, at: 10 + i / 30 + 0.02 + r.next() * 0.06 });
    arrivals.sort((a, b) => a.at - b.at); let newest = 0;
    for (let at = 10; at < 40; at += 1 / 60) { while (arrivals.length && arrivals[0]!.at <= at) { const a = arrivals.shift()!; f.arrive(a.t, a.at); newest = Math.max(newest, a.t); } if (!f.ready) continue; const n = f.now(at); expect(n).toBeGreaterThanOrEqual(was); was = n; if (at > 15) { worst = Math.max(worst, Math.abs(n - (50 + at - 10 - 0.02))); if (n - f.late - 0.04 > newest) late++; } }
    expect(worst).toBeLessThan(0.03); expect(f.late).toBeGreaterThan(0.03); expect(f.late).toBeLessThan(0.08); expect(late).toBeLessThan(60);
  });
  it('plays a guest back evenly', () => {
    const b = new MoveBuffer(), r = new Rng(6), q: { at: number; t: number }[] = []; for (let i = 0; i < 300; i++) q.push({ t: i / 30, at: i / 30 + r.next() * 0.05 }); q.sort((a, c) => a.at - c.at); const steps: number[] = []; let was = NaN;
    for (let i = 0; i < 290; i++) { const now = i / 30 + 0.001; while (q.length && q[0]!.at <= now) { const e = q.shift()!; b.push(e.t, now, { x: e.t * 6, y: 0, z: 0, yaw: 0, pitch: 0, vx: 6, vy: 0, vz: 0, mv: 1 }); } const p = b.next(now); if (p) { if (i > 90) steps.push(p.x - was); was = p.x; } }
    expect(Math.min(...steps)).toBeGreaterThan(0.12); expect(Math.max(...steps)).toBeLessThan(0.28);
  });
  it('limits rates', () => { const b = new Bucket(10, 20); let n = 0; for (let i = 0; i < 1000; i++) if (b.take(1, i / 1000)) n++; expect(n).toBeGreaterThanOrEqual(29); expect(n).toBeLessThanOrEqual(30); });
});
describe('room codes and words', () => {
  it('are six clear characters, evenly drawn', () => {
    const seen: Record<string, number> = {}, all = new Set<string>(); for (let i = 0; i < 5000; i++) { const c = newCode(); expect(readCode(c)).toBe(c); all.add(c); for (const x of c) seen[x] = (seen[x] ?? 0) + 1; }
    expect(all.size).toBeGreaterThan(4994); /* among 86 million codes one pair in 5000 draws is normal (every seventh run) */ expect(Object.keys(seen).sort().join('')).toBe([...ALPHABET].sort().join('')); expect(Math.max(...Object.values(seen)) / Math.min(...Object.values(seen))).toBeLessThan(1.3);
    expect(readCode(' cdf-ghj ')).toBe('CDFGHJ'); for (const bad of ['', 'CDFGH', 'CDFGHJK', 'CDFGH0', 'ELDERM']) expect(readCode(bad)).toBeNull();
    expect(buildOf('https://x.github.io/eldermere/assets/index-Ab3_x-9Z.js')).toBe('Ab3_x-9Z'); expect(buildOf('http://127.0.0.1/src/net/code.ts')).toBe('dev');
  });
  it('are bilingual and without an en dash', () => { for (const q of [...Object.values(TEXT), ...Object.values(WHY)]) { expect(q.hu.length).toBeGreaterThan(5); expect(q.en.length).toBeGreaterThan(5); expect(q.hu + q.en).not.toMatch(/[\u2013\u2014]/); } });
});
