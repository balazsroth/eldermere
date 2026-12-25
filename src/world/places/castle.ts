/**
 * Castle Eldermere. A crag above the mere: twin-towered gatehouse behind a five-arched bridge, the great hall on the
 * lake front, the Lantern (the tall keep whose crown burns at night), the archive range and a slender star tower.
 */
import { Matrix4 } from 'three';
import { BRIDGE, CASTLE_Y, CURTAIN, type P2 } from '../layout/layout';
import { heightAt } from '../terrain/height';
import { CANDLE } from '../fx/lamps';
import { Mesher, type AnyMat, type Op, type V2, type V3 } from '../build/mesher';

const Y = CASTLE_Y, PI = Math.PI;
const PALE: V3 = [1.12, 1.07, 0.97], WARM: V3 = [1.02, 0.96, 0.86], GREY: V3 = [0.92, 0.92, 0.92], ROOF: V3 = [0.72, 0.74, 0.76], ROOF2: V3 = [0.62, 0.68, 0.72];
export const GATE = { x: -63, z: -171, yaw: Math.atan2(BRIDGE.ax - BRIDGE.bx, BRIDGE.az - BRIDGE.bz) };
export const HALL = { x: 3, z: -145.6, len: 46, w: 16, eave: 17, ridge: 15 };
export const KEEP = { x: 34, z: -196 };
export const ARCHIVE = { x: -13, z: -223, len: 40, w: 13, yaw: 0.12 };

interface TowerOpts { r: number; y0: number; y1: number; n?: number; mat?: AnyMat; tint?: V3 | number; phase?: number; batter?: number; rows?: { y: number; w: number; h: number; kind: Op['kind']; every?: number; off?: number; lit?: number; glass?: AnyMat }[]; courses?: number[]; top?: 'spire' | 'battlement' | 'both' | 'none'; roof?: number; flare?: number; luc?: number[]; roofTint?: V3; roofMat?: AnyMat; buttress?: boolean }
/** Faceted tower: windows are real openings, courses run round, the head is corbelled out. */
export function tower(m: Mesher, x: number, z: number, o: TowerOpts): void {
  const n = o.n ?? 12, r = o.r, ph = o.phase ?? 0, ap = r * Math.cos(PI / n), w = 2 * r * Math.sin(PI / n), bat = o.batter ?? 4, round = n >= 10;
  m.use(o.mat ?? 'ashlar', o.tint ?? 1);
  m.at(x, 0, z, 0, () => {
    const g = Math.min(o.y0 + bat, o.y1 - 6), P: V2[] = [[r * 1.22, o.y0], [r * 1.09, o.y0 + (g - o.y0) * 0.55], [r * 1.015, g]]; m.lathe(P, n, { round, phase: ph });
    m.with('ashlar', PALE, () => m.lathe([[r * 1.01, g - 0.25], [r * 1.045, g - 0.05], [r * 1.045, g + 0.12], [r, g + 0.3]], n, { round, phase: ph }));
    for (let i = 0; i < n; i++) m.at(0, 0, 0, ph + ((i + 0.5) / n) * PI * 2, () => m.at(0, 0, ap, 0, () => {
      const ops: Op[] = []; for (const q of o.rows ?? []) if ((i + (q.off ?? 0)) % (q.every ?? 1) === 0) ops.push({ x: 0, y: q.y, w: Math.min(q.w, w * 0.72), h: q.h, kind: q.kind, d: Math.min(0.5, r * 0.12), lit: q.lit ?? 0.7, glass: q.glass });
      m.panel(w * 1.001, g, o.y1, ops, { bulge: round ? PI / n : 0 });
    }));
    m.with('ashlar', PALE, () => { for (const c of o.courses ?? []) m.lathe([[r * 1.0, c - 0.3], [r + 0.17, c - 0.1], [r + 0.17, c + 0.06], [r * 1.0, c + 0.24]], n, { round, phase: ph }); });
    const top = o.top ?? 'spire', fl = o.flare ?? (top === 'spire' ? 0.35 : 0.5), R = r + fl;
    if (top !== 'none') {
      m.with('ashlar', PALE, () => { m.lathe([[r, o.y1 - 1.1], [r + fl * 0.35, o.y1 - 0.7], [r + fl * 0.4, o.y1 - 0.45], [R, o.y1 - 0.1], [R + 0.06, o.y1 + 0.18], [R, o.y1 + 0.32]], n, { round, phase: ph }); m.detail('fine', () => { const c = Math.round((2 * PI * r) / 0.8); for (let i = 0; i < c; i++) m.at(0, 0, 0, (i / c) * PI * 2, () => { m.box(0, o.y1 - 0.45, r + fl * 0.45, 0.15, 0.32, fl * 0.55 + 0.05, 0.05, true); m.box(0, o.y1 - 0.95, r + fl * 0.2, 0.13, 0.25, fl * 0.3 + 0.05, 0.05, true); }); }); });
    }
    if (top === 'battlement' || top === 'both') {
      const Rw = 2 * R * Math.sin(PI / n), Ra = R * Math.cos(PI / n); m.with('floor_tiles', 0.8, () => m.lathe([[R - 0.3, o.y1 + 0.32], [0.01, o.y1 + 0.42]], n, { phase: ph }));
      for (let i = 0; i < n; i++) m.at(0, o.y1 + 0.3, 0, ph + ((i + 0.5) / n) * PI * 2, () => m.at(0, 0, Ra, 0, () => m.battlement(Rw, 0, { out: 0, corbels: false, pitch: Math.max(1.2, Rw / Math.max(1, Math.round(Rw / 1.7))), ph: 0.9, mh: 0.9 })));
    }
    if (top === 'spire') m.at(0, o.y1 + 0.3, 0, 0, () => m.spire(R + 0.12, o.roof ?? r * 3.1, n, { round, phase: ph, tint: o.roofTint ?? ROOF, luc: o.luc, mat: o.roofMat }));
    if (top === 'both') { m.at(0, o.y1 + 0.3, 0, 0, () => { m.use(o.mat ?? 'ashlar', o.tint ?? 1); m.lathe([[r * 0.76, 0], [r * 0.76, 2.4]], n, { round, phase: ph }); m.at(0, 2.4, 0, 0, () => m.spire(r * 0.84, o.roof ?? r * 2.2, n, { round, phase: ph, tint: o.roofTint ?? ROOF, luc: o.luc })); }); }
    m.solidCyl(0, o.y0, o.y1 + 1.2, 0, r * 1.02);
  });
}
/** Turret corbelled out of a wall or a bigger tower. */
export function bartizan(m: Mesher, x: number, y: number, z: number, r: number, h: number, roof: number, tint: V3 | number = 1): void {
  m.at(x, y, z, 0, () => {
    m.with('ashlar', PALE, () => m.lathe([[0.15, -r * 2.3], [r * 0.45, -r * 1.7], [r * 0.5, -r * 1.5], [r * 0.78, -r * 0.8], [r * 0.82, -r * 0.6], [r * 1.05, -0.1], [r * 1.05, 0.15], [r, 0.3]], 10, { round: true }));
    m.use('ashlar', tint); const n = 8, ap = r * Math.cos(PI / n), w = 2 * r * Math.sin(PI / n);
    for (let i = 0; i < n; i++) m.at(0, 0, 0, ((i + 0.5) / n) * PI * 2, () => m.at(0, 0, ap, 0, () => m.panel(w * 1.002, 0.2, h, i % 2 ? [] : [{ x: 0, y: h * 0.42, w: w * 0.5, h: h * 0.36, kind: 'lancet', d: 0.16, lit: 0.6, hood: false }])));
    m.with('ashlar', PALE, () => m.lathe([[r, h - 0.35], [r + 0.2, h - 0.05], [r + 0.2, h + 0.15], [r * 0.9, h + 0.2]], n, {}));
    m.at(0, h + 0.15, 0, 0, () => m.spire(r + 0.22, roof, 8, { tint: ROOF, fin: 1.1 }));
  });
}
const along = (a: P2, b: P2) => { const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz); return { len, x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, /** outward normal is the left side of the clockwise walk */ yaw: Math.atan2(-dz, dx) }; };

/** Straight range: outer wall plane at z = +w/2, ridge along x, floor at y = 0. */
interface RangeOpts { len: number; w: number; eave: number; ridge: number; base?: number; front: Op[]; back: Op[]; gable?: Op[]; gable2?: Op[]; mat?: AnyMat; tint?: V3 | number; roofTint?: V3; courses?: number[]; dormers?: number; crest?: boolean; step?: boolean; th?: number; floor?: AnyMat }
export function range(m: Mesher, o: RangeOpts): void {
  const h = o.w / 2, L = o.len / 2, b = o.base ?? -1; m.use(o.mat ?? 'ashlar', o.tint ?? 1);
  const gb = (ops: Op[]) => { const top = o.eave + o.ridge; m.wall([[-h, b], [h, b], [h, o.eave], [0, top], [-h, o.eave]], ops, { th: o.th }); m.with('ashlar', PALE, () => {
    if (o.step) { const n = 7; for (let i = 0; i < n; i++) for (const s of [-1, 1]) { const x = h * (1 - (i + 0.5) / n), y = o.eave + (o.ridge * (i + 1)) / n; m.box(s * x, y + 0.1 - o.ridge / n / 2 + 0.25, -0.35, h / n / 2 + 0.06, o.ridge / n / 2 + 0.45, 0.42, 0.04); } m.box(0, top + 0.6, -0.35, 0.5, 0.7, 0.45, 0.05); }
    else { const c = Math.hypot(h, o.ridge), a = Math.atan2(o.ridge, h); for (const s of [-1, 1]) m.xf(new Matrix4().makeRotationZ(-s * a).setPosition(s * h * 0.5, o.eave + o.ridge * 0.5 + 0.2, -0.3), () => m.box(0, 0, 0, c / 2 + 0.25, 0.26, 0.42, 0.07, true)); m.at(0, top + 0.1, -0.3, 0, () => m.pinnacle(0.34, 3)); for (const s of [-1, 1]) m.at(s * (h + 0.05), o.eave - 1.2, -0.3, 0, () => m.pinnacle(0.42, 4.2)); }
    m.course(o.w, o.eave, 0.14, 0.3); }); };
  m.at(0, 0, h, 0, () => { m.panel(o.len, b, o.eave, o.front, { th: o.th }); m.with('ashlar', PALE, () => { m.course(o.len, o.eave + 0.05, 0.3, 0.5); for (const c of o.courses ?? []) m.course(o.len, c); }); });
  m.at(0, 0, -h, PI, () => { m.panel(o.len, b, o.eave, o.back, { th: o.th }); m.with('ashlar', PALE, () => { m.course(o.len, o.eave + 0.05, 0.3, 0.5); for (const c of o.courses ?? []) m.course(o.len, c); }); });
  m.at(L, 0, 0, PI / 2, () => gb(o.gable ?? [])); m.at(-L, 0, 0, -PI / 2, () => gb(o.gable2 ?? o.gable ?? []));
  m.at(0, o.eave + 0.12, 0, 0, () => { m.roof(o.len - 1.3, o.w, o.ridge, { tint: o.roofTint ?? ROOF, crest: o.crest, over: 0.35 });
    const n = o.dormers ?? 0, sl = h / o.ridge; for (let i = 0; i < n; i++) for (const s of [0, PI]) m.at(0, 0, 0, s, () => { const k = 1.15, y = o.ridge * 0.16; m.at(-L + (o.len * (i + 0.5)) / n, y, h - y * sl + 0.1, 0, () => m.lucarne(k, sl * 1.02)); }); });
}

export function buildCastle(m: Mesher): void {
  // ---------------------------------------------------------------- curtain and towers
  const T: (TowerOpts & { i: number })[] = [
    { i: 0, r: 4.2, y0: 0, y1: Y + 17, roof: 15, rows: [{ y: Y + 3, w: 0.4, h: 1.8, kind: 'slit', every: 3 }, { y: Y + 10.5, w: 1.1, h: 2.8, kind: 'lancet', every: 3, off: 1 }], courses: [Y + 9], luc: [0.2] },
    { i: 1, r: 5.1, y0: 0, y1: Y + 37, roof: 25, n: 14, rows: [{ y: Y - 6, w: 0.45, h: 2, kind: 'slit', every: 4 }, { y: Y + 4, w: 1.1, h: 3, kind: 'lancet', every: 3 }, { y: Y + 12.5, w: 1.1, h: 3, kind: 'lancet', every: 3, off: 1 }, { y: Y + 20.5, w: 1.1, h: 3, kind: 'lancet', every: 3, off: 2 }, { y: Y + 28.6, w: 1.4, h: 5.6, kind: 'two', every: 2, lit: 0.95 }], courses: [Y + 2, Y + 10.5, Y + 18.5, Y + 27.4], luc: [0.14, 0.42] },
    { i: 2, r: 4.6, y0: 0, y1: Y + 9, n: 8, top: 'battlement', rows: [{ y: Y - 6, w: 0.45, h: 2, kind: 'slit', every: 2 }, { y: Y + 3, w: 1.5, h: 3.6, kind: 'two', every: 1 }], courses: [Y + 1.6] },
    { i: 4, r: 5.4, y0: 0, y1: Y + 13, roof: 9, top: 'both', rows: [{ y: Y + 2.5, w: 0.4, h: 1.8, kind: 'slit', every: 3 }, { y: Y + 8, w: 1, h: 2.4, kind: 'lancet', every: 4 }], courses: [Y + 6.5] },
    { i: 5, r: 4.4, y0: 0, y1: Y + 20, roof: 16, rows: [{ y: Y + 4, w: 0.4, h: 1.8, kind: 'slit', every: 3 }, { y: Y + 13, w: 1.1, h: 3, kind: 'lancet', every: 2 }], courses: [Y + 11], luc: [0.2] },
    { i: 6, r: 6.8, y0: 0, y1: Y + 36, roof: 22, n: 16, flare: 0.6, rows: [{ y: Y + 3, w: 0.45, h: 2, kind: 'slit', every: 4 }, { y: Y + 11, w: 1.3, h: 3.2, kind: 'lancet', every: 3 }, { y: Y + 20, w: 1.4, h: 3.8, kind: 'lancet', every: 3, off: 1 }, { y: Y + 28.6, w: 1.7, h: 5.4, kind: 'two', every: 2, lit: 0.9 }], courses: [Y + 9, Y + 18, Y + 27.2], luc: [0.14, 0.4] },
    { i: 7, r: 4, y0: 0, y1: Y + 15, roof: 13, rows: [{ y: Y + 9, w: 1, h: 2.6, kind: 'lancet', every: 3 }], courses: [Y + 8] },
    { i: 8, r: 4.3, y0: 0, y1: Y + 21, roof: 17, rows: [{ y: Y + 4, w: 0.4, h: 1.8, kind: 'slit', every: 3 }, { y: Y + 14, w: 1.1, h: 3, kind: 'lancet', every: 3 }], courses: [Y + 12], luc: [0.2] },
  ];
  const foot = (x: number, z: number, r: number) => { let y = 1e9; for (let a = 0; a < 8; a++) y = Math.min(y, heightAt(x + Math.sin(a * 0.785) * r, z + Math.cos(a * 0.785) * r)); return y - 2.5; };
  for (const t of T) { const [x, z] = CURTAIN[t.i]; tower(m, x, z, { ...t, y0: Math.max(foot(x, z, t.r * 1.2), Y - 24), batter: 7, tint: t.i % 3 ? GREY : 1, roofTint: t.i % 2 ? ROOF2 : ROOF }); }
  for (let i = 0; i < CURTAIN.length; i++) {
    const a = CURTAIN[i], b = CURTAIN[(i + 1) % CURTAIN.length], s = along(a, b), top = Y + (i === 1 ? 1.2 : i === 4 || i === 5 ? 10 : 8.5); let lo = 1e9; for (let t = 0.12; t < 0.9; t += 0.08) for (const d of [0, 2.5]) lo = Math.min(lo, heightAt(a[0] + (b[0] - a[0]) * t + Math.sin(s.yaw + PI) * d, a[1] + (b[1] - a[1]) * t + Math.cos(s.yaw + PI) * d)); const y0 = Math.max(lo - 2, Y - 20);
    if (i === 8) continue; // gatehouse side, built below
    const gate = i === 3; // postern
    m.at(s.x, 0, s.z, s.yaw + PI, () => {
      m.use('castle_wall', 1.05); const w = s.len, ops: Op[] = gate ? [{ x: 0, y: Y, w: 3, h: 4, kind: 'gate', d: 3, glass: null }] : []; const c = Math.max(2, Math.round(w / 9)); if (i !== 1) for (let k = 0; k < c; k++) { const x = -w / 2 + (w * (k + 0.5)) / c; if (!(gate && Math.abs(x) < 3.5)) ops.push({ x, y: Y + 3.2, w: 0.3, h: 1.9, kind: 'slit', d: 0.7 }); }
      m.at(0, 0, 1.5, 0, () => {
        m.panel(w, y0, top, ops); m.with('ashlar', GREY, () => { m.quad([-w / 2, y0, 1.5], [w / 2, y0, 1.5], [w / 2, y0 + 7, 0.02], [-w / 2, y0 + 7, 0.02]); m.course(w, Math.min(Y + 1.2, top - 2.2), 0.18, 0.4); }); m.battlement(w, top, { out: 0.5 });
        if (!gate && i !== 1) for (let k = 1; k < c; k++) m.at(-w / 2 + (w * k) / c, 0, 0, 0, () => m.with('ashlar', GREY, () => m.buttress(y0, top - 2.4, 1.3, 1.9)));
      });
      m.at(0, 0, -1.5, PI, () => { m.use('castle_wall', 1.02); m.panel(w, Y - 0.6, top, gate ? [{ x: 0, y: Y, w: 3, h: 4, kind: 'gate', d: 0.05, glass: null }] : []); if (i !== 1) m.with('planks', 0.7, () => { m.box(0, top - 0.12, 0.7, w / 2, 0.12, 0.75, 0, true); for (let x = -w / 2 + 1; x < w / 2; x += 2.6) m.detail('fine', () => m.beam([x, top - 1.5, 0.05], [x, top - 0.2, 1.3], 0.09)); }); });
      m.with('floor_tiles', 0.85, () => m.quad([-w / 2, top, 1.6], [w / 2, top, 1.6], [w / 2, top, -1.5], [-w / 2, top, -1.5]));
      if (gate) for (const q of [-1, 1]) m.solid(q * (w / 4 + 0.75), (y0 + top + 2) / 2, 0, w / 4 - 0.75, (top + 2 - y0) / 2, 1.6); else m.solid(0, (y0 + top + 2) / 2, 0, w / 2, (top + 2 - y0) / 2, 1.6);
      if (gate) m.solid(0, (Y + 4.4 + top) / 2, 0, 1.6, (top - Y - 4.4) / 2, 1.6);
    });
  }
  // ---------------------------------------------------------------- star tower on the south-east point
  { const [x, z] = CURTAIN[3], y0 = Math.max(foot(x, z, 5), Y - 24);
    tower(m, x, z, { r: 3.9, y0, y1: Y + 40, n: 12, batter: 9, tint: PALE, top: 'none', rows: [{ y: Y - 4, w: 0.4, h: 2, kind: 'slit', every: 4 }, { y: Y + 7, w: 1, h: 3.2, kind: 'lancet', every: 4 }, { y: Y + 17, w: 1, h: 3.2, kind: 'lancet', every: 4, off: 1 }, { y: Y + 27, w: 1, h: 3.2, kind: 'lancet', every: 4, off: 2 }], courses: [Y + 5, Y + 15, Y + 25, Y + 35] });
    m.at(x, Y + 40, z, 0, () => {
      m.with('ashlar', PALE, () => m.lathe([[3.9, -4], [4.1, -3.6], [4.2, -2.9], [4.9, -1.7], [5, -1.3], [5.9, -0.3], [6, 0.1], [5.7, 0.3]], 12, { round: true })); const n = 12, r = 5.7, ap = r * Math.cos(PI / n), w = 2 * r * Math.sin(PI / n);
      m.use('ashlar', PALE); for (let i = 0; i < n; i++) m.at(0, 0, 0, ((i + 0.5) / n) * PI * 2, () => m.at(0, 0, ap, 0, () => m.panel(w * 1.002, 0.2, 6.2, [{ x: 0, y: 1.1, w: 1.7, h: 4.2, kind: 'two', d: 0.4, lit: 1 }])));
      m.with('ashlar', PALE, () => m.lathe([[r, 5.8], [r + 0.4, 6.2], [r + 0.4, 6.5], [r - 0.1, 6.7]], n, { round: true })); for (let i = 0; i < 6; i++) { const a = (i / 6) * PI * 2 + PI / 12; m.at(Math.sin(a) * (r + 0.1), 6.4, Math.cos(a) * (r + 0.1), a, () => m.pinnacle(0.26, 2.6)); }
      const D: V2[] = []; for (let k = 0; k <= 9; k++) { const a = (k / 9) * (PI / 2) * 0.985; D.push([Math.cos(a) * r * 0.97, 6.6 + Math.sin(a) * r * 1.12]); } m.with('copper', 1, () => m.lathe(D, 24, { round: true })); m.with('copper', 1, () => { for (let i = 0; i < 12; i++) { const a = (i / 12) * PI * 2; for (let k = 0; k < 8; k++) m.beam([Math.sin(a) * D[k][0], D[k][1], Math.cos(a) * D[k][0]], [Math.sin(a) * D[k + 1][0], D[k + 1][1], Math.cos(a) * D[k + 1][0]], 0.09, 0.09, 0); } });
      m.at(0, 6.6 + r * 1.1, 0, 0, () => { m.with('copper', 1, () => m.lathe([[0.9, -0.1], [0.75, 0.3], [0.75, 1.5], [1, 1.6], [0.5, 2.3], [0.08, 3.6]], 8)); m.with('gold', 1, () => { m.lathe([[0.05, 3.4], [0.05, 4.6], [0.28, 4.8], [0.28, 5], [0.04, 5.2], [0.01, 6.4]], 8, { round: true }); }, 0); });
    }); }
  // ---------------------------------------------------------------- gatehouse
  m.at(GATE.x, 0, GATE.z, GATE.yaw, () => {
    const y0 = Y - 9, top = Y + 15;
    m.use('ashlar', 1); m.at(0, 0, 5, 0, () => { m.panel(10.6, y0, top, [{ x: 0, y: Y - 1, w: 4.6, h: 6.6, kind: 'gate', d: 2.4, glass: null, k: 0.62 }, { x: 0, y: Y + 8, w: 3.2, h: 5, kind: 'three', d: 0.5, lit: 1, glass: 'stained' }]); m.with('ashlar', PALE, () => { m.course(10.6, Y + 6.9, 0.2, 0.4); m.detail('fine', () => { m.box(0, Y + 6.5, 0.25, 0.75, 0.95, 0.18, 0.12, true); }); }); m.battlement(10.6, top, { out: 0.5 }); });
    m.at(0, 0, -5, PI, () => { m.use('ashlar', 1); m.panel(13, y0, top, [{ x: 0, y: Y - 1, w: 4.6, h: 6.6, kind: 'gate', d: 0.8, glass: null, k: 0.62 }, { x: -3.6, y: Y + 8.6, w: 1.3, h: 3.2, kind: 'lancet', lit: 1 }, { x: 3.6, y: Y + 8.6, w: 1.3, h: 3.2, kind: 'lancet', lit: 1 }, { x: 0, y: Y + 8.6, w: 1.3, h: 3.2, kind: 'lancet', lit: 1 }]); m.with('ashlar', PALE, () => m.course(13, Y + 7.2)); m.battlement(13, top, { out: 0.4 }); });
    for (const s of [-1, 1]) m.at(s * 6.5, 0, 0, (s * PI) / 2, () => { m.use('ashlar', 1); m.panel(10, y0, top, [{ x: 0, y: Y + 8.6, w: 1.3, h: 3.2, kind: 'lancet' }]); m.battlement(10, top, { out: 0.4 }); });
    // passage with a pointed vault
    m.use('ashlar', 0.92); const V = Mesher.outline({ x: 0, y: Y - 1, w: 4.6, h: 6.6, kind: 'gate', k: 0.62 }); for (let i = 1; i < V.length; i++) { const a = V[i], b = V[(i + 1) % V.length]; if (i === V.length) continue; m.quad([a[0], a[1], 2.7], [b[0], b[1], 2.7], [b[0], b[1], -4.3], [a[0], a[1], -4.3]); }
    m.with('ashlar', PALE, () => { for (const z of [2.2, -0.8, -3.8]) m.at(0, 0, z, 0, () => m.sweep(V.slice(1).concat([V[0]]), 0.22, 0.25, -0.25)); });
    m.with('floor_tiles', 0.9, () => m.quad([-6.4, Y - 0.04, 5], [6.4, Y - 0.04, 5], [6.4, Y - 0.04, -5], [-6.4, Y - 0.04, -5]));
    m.at(0, top + 0.6, -0.5, PI / 2, () => m.roof(8.4, 11.4, 9.5, { hip: 2.6, tint: ROOF, over: 0.1, crest: true })); m.with('ashlar', 1, () => m.box(0, top + 0.2, -0.5, 5.6, 0.7, 4.2));
    for (const s of [-1, 1]) { m.at(s * 3.2, 0, 5, 0, () => m.torch(Y + 2.5, 0, 26, 17)); m.at(s * 3.4, 0, -5, PI, () => m.torch(Y + 2.5, 0, 22, 16)); }
    for (const s of [-1, 1]) m.solid(s * 4.35, (y0 + top) / 2, 0, 2.05, (top - y0) / 2, 5); m.solid(0, (Y + 6 + top) / 2, 0, 2.4, (top - Y - 6) / 2, 5);
  });
  for (const s of [-1, 1]) { const c = Math.cos(GATE.yaw), n = Math.sin(GATE.yaw), x = GATE.x + c * s * 6.6 + n * 4.2, z = GATE.z - n * s * 6.6 + c * 4.2; tower(m, x, z, { r: 4, y0: Math.max(foot(x, z, 5), Y - 22), y1: Y + 19 + (s > 0 ? 2.5 : 0), batter: 9, roof: 15.5 + (s > 0 ? 2 : 0), roofTint: ROOF, rows: [{ y: Y + 2.4, w: 0.35, h: 2, kind: 'slit', every: 3 }, { y: Y + 9, w: 1, h: 2.8, kind: 'lancet', every: 3, off: 1 }, { y: Y + 14.6, w: 1, h: 2.8, kind: 'lancet', every: 2, lit: 0.9 }], courses: [Y + 7.2, Y + 13.4], luc: [0.18] }); }
  // short curtains between the gatehouse and its neighbours
  for (const [a, b] of [[CURTAIN[8], [GATE.x - 1.2, GATE.z - 7] as P2], [[GATE.x + 1.2, GATE.z + 7] as P2, CURTAIN[0]]] as [P2, P2][]) { const s = along(a, b); m.at(s.x, 0, s.z, s.yaw + PI, () => { const y0 = Y - 12, top = Y + 9.5, w = s.len; m.use('castle_wall', 1.05); m.at(0, 0, 1.4, 0, () => { m.panel(w, y0, top, [{ x: 0, y: Y + 3, w: 0.35, h: 2, kind: 'slit', d: 0.7 }]); m.battlement(w, top); }); m.at(0, 0, -1.4, PI, () => { m.use('castle_wall', 1); m.panel(w, Y - 1, top); }); m.with('floor_tiles', 0.85, () => m.quad([-w / 2, top, 1.5], [w / 2, top, 1.5], [w / 2, top, -1.4], [-w / 2, top, -1.4])); m.solid(0, (y0 + top + 1.5) / 2, 0, w / 2, (top + 1.5 - y0) / 2, 1.5); }); }
  // ---------------------------------------------------------------- great hall
  m.at(HALL.x, Y, HALL.z, 0, () => {
    const L = HALL.len, bays = 8, p = L / bays, H = HALL.eave, win = (x: number): Op => ({ x, y: 4.2, w: 2.9, h: 10.6, kind: 'two', d: 0.7, lit: 1, glass: 'stained' }); const S: Op[] = [], N: Op[] = [];
    for (let i = 0; i < bays; i++) { const x = -L / 2 + p * (i + 0.5); S.push(win(x)); if (i !== 5) N.push({ ...win(-x), y: 6.8, h: 8 }); } N.push({ x: -(L / 2 - p * 2.5), y: 0.15, w: 3.2, h: 5, kind: 'door', d: 1.1, glass: null });
    range(m, { len: L, w: HALL.w, eave: H, ridge: HALL.ridge, base: -13, front: S, back: N, gable: [{ x: 0, y: 7, w: 5.4, h: 11, kind: 'three', d: 0.7, lit: 1, glass: 'stained' }, { x: 0, y: 20.5, w: 2.2, h: 2.2, kind: 'oculus', d: 0.4, lit: 1 }], tint: WARM, courses: [3.4], crest: true, th: 1.2, roofTint: ROOF });
    for (let i = 0; i <= bays; i++) { const x = -L / 2 + p * i; m.with('ashlar', WARM, () => { m.at(x, 0, HALL.w / 2, 0, () => m.buttress(-12.5, H - 0.6, 1.25, 2.9, 5.6)); if (i !== 5 && i !== 6) m.at(x, 0, -HALL.w / 2, PI, () => m.buttress(-0.5, H - 0.6, 1.1, 1.9, 4.6)); }); }
    m.with('ashlar', PALE, () => m.at(0, 0, HALL.w / 2, 0, () => { for (let i = 0; i < bays; i++) m.at(-L / 2 + p * (i + 0.5), 0, 0, 0, () => m.battlement(p - 1.3, H + 0.4, { out: 0.35, ph: 0.7, mh: 0.5, pitch: 1.1, th: 0.3 })); }));
    // slender fleche over the crossing
    m.at(-4, H + HALL.ridge - 1.4, 0, 0, () => { m.use('timber', 0.62); m.lathe([[1.35, 0], [1.3, 3.6]], 8); for (let i = 0; i < 8; i++) m.at(0, 0, 0, ((i + 0.5) / 8) * PI * 2, () => m.at(0, 0, 1.23, 0, () => m.with('glow', [0.9, 0.5, 0.2], () => m.quad([-0.28, 1.4, 0.03], [0.28, 1.4, 0.03], [0.28, 3, 0.03], [-0.28, 3, 0.03]), 0.0))); m.at(0, 3.6, 0, 0, () => m.spire(1.6, 11, 8, { tint: ROOF2, fin: 1.6 })); });
    for (const z of [HALL.w / 2 - 0.6, -HALL.w / 2 + 0.6]) { const door = z < 0; if (!door) m.solid(0, H / 2 - 6, z, L / 2, H / 2 + 6, 0.62); else { const dx = L / 2 - p * 2.5, a = -L / 2, b = L / 2; m.solid((a + dx - 1.6) / 2, H / 2, z, (dx - 1.6 - a) / 2, H / 2, 0.62); m.solid((b + dx + 1.6) / 2, H / 2, z, (b - dx - 1.6) / 2, H / 2, 0.62); m.solid(dx, (H + 5) / 2, z, 1.6, (H - 5) / 2, 0.62); } } for (const s of [-1, 1]) m.solid(s * (L / 2 - 0.6), H / 2, 0, 0.62, H / 2 + 4, HALL.w / 2);
  });
  m.at(HALL.x + 8.6, Y, HALL.z - 8, PI, () => { for (const s of [-1, 1]) m.torch(2.6, s * 2.6, 18, 15); });
  for (let i = 0; i < 4; i++) m.at(HALL.x - 17 + i * 11.5, Y, HALL.z + 12, 0, () => m.lamp(0, 3.5, 0, 16, 26, { c: CANDLE, halo: 0 }));
  bartizan(m, HALL.x - 27.6, Y + 24, HALL.z + 12.6, 1.9, 13, 9.5, GREY);
  // ---------------------------------------------------------------- the Lantern
  m.at(KEEP.x, Y, KEEP.z, 0, () => {
    const h = 9.5, H = 34;
    for (let s = 0; s < 4; s++) m.at(0, 0, 0, (s * PI) / 2, () => m.at(0, 0, h, 0, () => {
      m.use('ashlar', 1); m.panel(2 * h, -1.5, H, [...(s === 3 ? [{ x: 0, y: 0.1, w: 2.8, h: 4.6, kind: 'door', d: 0.9, glass: null } as Op] : []), { x: -4.6, y: 6.8, w: 1.5, h: 4.2, kind: 'lancet', lit: 0.8 }, { x: 4.6, y: 6.8, w: 1.5, h: 4.2, kind: 'lancet', lit: 0.7 }, { x: 0, y: 8, w: 1.5, h: 4.2, kind: 'lancet', lit: 0.8 }, { x: -3.4, y: 16.6, w: 2.4, h: 11, kind: 'two', d: 0.7, lit: 0.95 }, { x: 3.4, y: 16.6, w: 2.4, h: 11, kind: 'two', d: 0.7, lit: 0.95 }]);
      m.with('ashlar', PALE, () => { m.course(2 * h, 5.8, 0.2, 0.4); m.course(2 * h, 14.6, 0.22, 0.4); m.course(2 * h, 30.2, 0.2, 0.4); }); m.battlement(2 * h, H, { out: 0.6, pitch: 1.75 }); m.with('ashlar', GREY, () => { m.at(0, 0, 0, 0, () => m.buttress(-1.5, 28, 1.3, 1.7)); for (const q of [-1, 1]) m.at(q * (h - 0.8), 0, 0, 0, () => m.buttress(-1.5, 25, 1.6, 1.9)); });
    }));
    m.with('floor_tiles', 0.8, () => m.quad([-h, H, h], [h, H, h], [h, H, -h], [-h, H, -h])); m.at(-h, 0, 0, -PI / 2, () => { for (const s of [-1, 1]) m.torch(2.6, s * 2.3, 18, 15); }); for (let i = 0; i < 4; i++) { const a = (i * PI) / 2 + PI / 4; m.lamp(Math.sin(a) * 9, H + 6, Math.cos(a) * 9, 26, 120, { c: CANDLE, halo: 0 }); }
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) bartizan(m, sx * h, H - 5.5, sz * h, 2.3, 13.5, 11);
    // octagon with tall lights, the beacon behind them
    const r = 7.3, n = 8, ap = r * Math.cos(PI / n), w = 2 * r * Math.sin(PI / n), T0 = H, T1 = H + 26;
    m.use('ashlar', PALE); for (let i = 0; i < n; i++) m.at(0, 0, 0, ((i + 0.5) / n) * PI * 2, () => m.at(0, 0, ap, 0, () => { m.use('ashlar', PALE); m.panel(w * 1.001, T0, T1, [{ x: 0, y: T0 + 5.4, w: 3.1, h: 16, kind: 'three', d: 0.8, lit: 1 }]); m.course(w, T0 + 4.4, 0.24, 0.4, 0.1); m.course(w, T1 - 2.4, 0.2, 0.4, 0.08); m.battlement(w, T1, { out: 0.55, pitch: 1.4, ph: 0.8, mh: 0.8 }); }));
    for (let i = 0; i < n; i++) { const a = (i / n) * PI * 2; m.at(0, 0, 0, a, () => m.at(0, 0, r - 0.15, 0, () => m.with('ashlar', PALE, () => { m.buttress(T0, T1 - 1.4, 1.1, 1.9, 6.4); }))); }
    // flying arches from the corner turrets
    for (let i = 0; i < 4; i++) { const a = PI / 4 + (i * PI) / 2; m.at(0, T0, 0, a - PI / 2, () => m.with('ashlar', PALE, () => { const P: V2[] = []; for (let k = 0; k <= 7; k++) { const t = k / 7; P.push([r + 1.2 + t * 4.4, 9.6 - 5.2 * t * t]); } m.sweep(P, 0.38, 0.4, -0.4); m.sweep([[r + 1, 11], [r + 5.8, 5.6]], 0.2, 0.32, -0.32); })); }
    m.at(0, T1 + 0.2, 0, 0, () => m.spire(r + 0.2, 40, 8, { tint: ROOF, luc: [0.1, 0.3, 0.52], fin: 4 }));
    m.solid(0, H / 2, 0, h, H / 2 + 2, h);
  });
  // ---------------------------------------------------------------- archive range on the north side
  m.at(ARCHIVE.x, Y, ARCHIVE.z, ARCHIVE.yaw, () => {
    const L = ARCHIVE.len, W: Op[] = [], B: Op[] = []; for (let i = 0; i < 9; i++) { const x = -L / 2 + (L * (i + 0.5)) / 9; if (i !== 4) W.push({ x, y: 1.4, w: 1.6, h: 3.4, kind: 'two', lit: 0.8 }); W.push({ x, y: 7.2, w: 1.8, h: 5.4, kind: 'two', lit: 0.9 }); B.push({ x, y: 7.2, w: 1.5, h: 4.4, kind: 'lancet', lit: 0.7 }); } W.push({ x: 0, y: 0.1, w: 2.4, h: 4, kind: 'door', glass: null });
    range(m, { len: L, w: ARCHIVE.w, eave: 14.5, ridge: 12, front: W, back: B, gable: [{ x: 0, y: 6.6, w: 3.4, h: 7.4, kind: 'three', lit: 1 }, { x: 0, y: 17.6, w: 1.4, h: 3.4, kind: 'lancet', lit: 1 }], step: true, tint: GREY, courses: [5.9], dormers: 5, th: 1, roofTint: ROOF2 }); for (let i = 1; i < 9; i++) if (i !== 4 && i !== 5) m.at(-L / 2 + (L * i) / 9, 0, ARCHIVE.w / 2, 0, () => m.with('ashlar', GREY, () => m.buttress(-0.5, 12.6, 0.9, 1.2)));
    m.at(0, 0, ARCHIVE.w / 2, 0, () => { for (const s of [-1, 1]) m.torch(2.5, s * 2, 16, 14); });
    for (const x of [-13, -2, 11]) m.at(x, 14.5 + 9, x > 5 ? 2 : -2, 0, () => m.with('ashlar', GREY, () => m.chimney(6.4, 0.75, 0.55, true)));
    const z = ARCHIVE.w / 2 - 0.5; m.solid(-(L / 4 + 0.6), 7, z, L / 4 - 0.6, 7.5, 0.52); m.solid(L / 4 + 0.6, 7, z, L / 4 - 0.6, 7.5, 0.52); m.solid(0, 9.2, z, 1.2, 5, 0.52); m.solid(0, 7, -z, L / 2, 7.5, 0.52); for (const s of [-1, 1]) m.solid(s * (L / 2 - 0.5), 7, 0, 0.52, 7.5, ARCHIVE.w / 2);
  });
  // ---------------------------------------------------------------- gallery between hall and keep, open arches below
  m.at(33.5, Y, -170, PI / 2, () => {
    const L = 33, W: Op[] = [], B: Op[] = []; for (let i = 0; i < 6; i++) { const x = -L / 2 + (L * (i + 0.5)) / 6; for (const A of [W, B]) { A.push({ x, y: 0, w: 3.6, h: 5.2, kind: 'gate', d: 0.9, glass: null, k: 0.7 }); A.push({ x, y: 7.4, w: 2, h: 3.8, kind: 'two', lit: 0.9 }); } }
    range(m, { len: L, w: 6.4, eave: 12.6, ridge: 6.2, front: W, back: B, tint: WARM, courses: [6.4], th: 0.9, roofTint: ROOF2, dormers: 3 }); m.with('planks', 0.7, () => { m.quad([-L / 2, 5.9, -2.4], [L / 2, 5.9, -2.4], [L / 2, 5.9, 2.4], [-L / 2, 5.9, 2.4]); for (let i = 0; i < 14; i++) m.box(-L / 2 + (L * (i + 0.5)) / 14, 5.75, 0, 0.12, 0.16, 2.4, 0.02, true); });
    for (const x of [-11, 0, 11]) m.lamp(x, 4.4, 0, 12, 10, { c: CANDLE, flame: 0.2, halo: 0.8 });
    for (let i = 0; i <= 6; i++) for (const s of [-1, 1]) m.solid(-L / 2 + (L * i) / 6, 2.8, s * 2.75, 0.95, 2.8, 0.46); for (const s of [-1, 1]) m.solid(0, 9, s * 2.75, L / 2, 3.4, 0.46);
  });
  bridge(m);
}

function bridge(m: Mesher): void {
  const dx = BRIDGE.bx - BRIDGE.ax, dz = BRIDGE.bz - BRIDGE.az, L = Math.hypot(dx, dz), yaw = Math.atan2(-dz, dx), n = 5, p = L / n, W = BRIDGE.w, y = BRIDGE.y; m.use('ashlar', 1);
  m.at(BRIDGE.ax, 0, BRIDGE.az, yaw, () => {
    const R = p / 2 - 1.7, spring = y - R * 1.02 - 1.7;
    for (let i = 0; i < n; i++) m.at(p * (i + 0.5), 0, 0, 0, () => {
      const A = Mesher.outline({ x: 0, y: spring - 3, w: R * 2, h: R * 1.02 + 3, kind: 'gate', k: 0.53 }), arc = A.slice(1).concat([A[0]]);
      const C: V2[] = [[-p / 2, spring - 3], [A[0][0], A[0][1]], ...A.slice(2).reverse().map((q) => q as V2), [A[1][0], A[1][1]], [p / 2, spring - 3], [p / 2, y + 0.1], [-p / 2, y + 0.1]];
      for (const s of [0, PI]) m.at(0, 0, 0, s, () => m.at(0, 0, W + 0.25, 0, () => { m.use('ashlar', 1); m.face(C, []); m.with('ashlar', PALE, () => { m.sweep(arc.slice(1, -1), 0.42, 0.12, 0); m.course(p, y + 0.1, 0.22, 0.4); }); m.battlement(p, y + 0.1, { out: 0.2, ph: 0.92, mh: 0.62, corbels: false, pitch: 2.1, mw: 0.62 }); }));
      m.use('ashlar', 0.85); for (let k = 1; k < A.length; k++) { const a = A[k], b = A[(k + 1) % A.length]; if (k === A.length - 0) continue; m.quad([a[0], a[1], W + 0.25], [b[0], b[1], W + 0.25], [b[0], b[1], -W - 0.25], [a[0], a[1], -W - 0.25]); }
      m.detail('fine', () => { for (const s of [-1, 1]) m.at(0, y + 1.1, s * (W + 0.2), 0, () => m.with('ashlar', PALE, () => m.box(0, 0.06, 0, p / 2 - 1.2, 0.09, 0.3, 0.05, true))); });
    });
    for (let i = 0; i <= n; i++) { const w = m.world(p * i, 0, 0), g = heightAt(w.x, w.z) - 2.5, e = W + 0.25, c = 2.0; if (g > spring) continue;
      m.use('ashlar', 0.95); m.at(p * i, 0, 0, 0, () => { m.prism([[-1.7, -e], [0, -e - c], [1.7, -e], [1.7, e], [0, e + c], [-1.7, e]], g, spring - 2.4, { grow: 0.5, top: false }); m.with('ashlar', PALE, () => m.prism([[-1.85, -e - 0.1], [0, -e - c - 0.2], [1.85, -e - 0.1], [1.85, e + 0.1], [0, e + c + 0.2], [-1.85, e + 0.1]], spring - 2.7, spring - 2.2, { cap: 0.12, bottom: true }));
        // refuges above the cutwaters
        for (const s of [0, PI]) m.at(0, 0, 0, s, () => { m.use('ashlar', 1); m.prism([[-1.5, e - 0.1], [1.5, e - 0.1], [1.1, e + 1.5], [-1.1, e + 1.5]], y - 2.6, y + 1.1, { cap: 0.06, grow: -0.5, bottom: true }); m.at(0, y + 1.1, e + 1.0, 0, () => { m.use('ashlar', PALE); m.box(0, 0.5, 0, 0.32, 0.5, 0.32, 0.05); m.box(0, 1.05, 0, 0.42, 0.08, 0.42, 0.05, true); lantern(m, 1.12); m.lamp(0, 1.5, 0, 15, 17, { c: CANDLE, halo: 1.3 }); }); });
        m.solid(0, (g + spring) / 2, 0, 1.8, (spring - g) / 2, e + 1); }); }
    m.with('floor_tiles', 0.95, () => { for (let i = 0; i < 14; i++) m.quad([-1.5 + ((L + 3) * i) / 14, y, W], [-1.5 + ((L + 3) * (i + 1)) / 14, y, W], [-1.5 + ((L + 3) * (i + 1)) / 14, y, -W], [-1.5 + ((L + 3) * i) / 14, y, -W]); });
    m.solid(L / 2, y - 0.5, 0, L / 2 + 1.5, 0.5, W + 0.25); for (const s of [-1, 1]) m.solid(L / 2, y + 0.7, s * (W + 0.25), L / 2, 0.7, 0.24);
  });
}
/** Iron lantern with a flame, foot at y. */
export function lantern(m: Mesher, y: number, s = 1): void {
  m.at(0, y, 0, 0, () => { m.with('iron', 0.7, () => { m.lathe([[0.1 * s, 0], [0.22 * s, 0.08 * s], [0.22 * s, 0.12 * s]], 6); m.lathe([[0.3 * s, 0.62 * s], [0.1 * s, 0.86 * s], [0.04 * s, 0.9 * s], [0.06 * s, 1.0 * s], [0.01, 1.06 * s]], 6); m.detail('fine', () => { for (let i = 0; i < 6; i++) { const a = (i / 6) * PI * 2; m.beam([Math.sin(a) * 0.2 * s, 0.1 * s, Math.cos(a) * 0.2 * s], [Math.sin(a) * 0.25 * s, 0.64 * s, Math.cos(a) * 0.25 * s], 0.014 * s, 0.014 * s, 0); } }); }); m.with('glass', [0.5, 1, 0.5], () => m.lathe([[0.17 * s, 0.12 * s], [0.22 * s, 0.62 * s]], 6), 0); });
}
