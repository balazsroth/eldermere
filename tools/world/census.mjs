// Counts textures, render targets and buffers a page creates; `window.census()` returns sizes by origin.
export const census = (p) => p.addInitScript(() => {
  const P = WebGL2RenderingContext.prototype, T = new Map(), B = new Map(), R = new Map(); let live = 0, peak = 0;
  const bpp = { 0x8058: 32, 0x8c43: 32, 0x881a: 64, 0x8229: 8, 0x822b: 16, 0x822e: 32, 0x822d: 16, 0x8814: 128, 0x8c3a: 32, 0x81a5: 16, 0x81a6: 32, 0x8cac: 32, 0x88f0: 32, 0x8cad: 64, 0x822f: 32, 0x8d70: 128, 0x8e8c: 8, 0x8e8d: 8, 0x83f3: 8, 0x8c4f: 8, 0x8dbd: 8, 0x8dbc: 4, 0x83f0: 4, 0x8e8d: 8, 0x8051: 32, 0x8c41: 32 };
  const who = () => { const s = new Error().stack.split('\n').slice(3).map((l) => (l.match(/\/(src\/[\w/.-]+|deps\/[\w.-]+)[^:]*:(\d+)/) ?? [])).filter((m) => m[1]?.startsWith('src')); return s.length ? s[0][1].replace('src/', '') + ':' + s[0][2] : 'three'; };
  const set = (M, k, v) => { live += v.b - (M.get(k)?.b ?? 0); if (live > peak) peak = live; M.set(k, v); };
  const bound = (g, t) => g.getParameter(t === 0x0de1 ? 0x8069 : t === 0x8c1a ? 0x8c1d : t === 0x806f ? 0x806a : 0x8514);
  const mips = (w, h, d, l, three) => { let s = 0; for (let i = 0; i < l; i++) { s += Math.max(1, w >> i) * Math.max(1, h >> i) * (three ? Math.max(1, d >> i) : d); } return s; };
  const wrap = (n, f) => { const o = P[n]; P[n] = function (...a) { f(this, a); return o.apply(this, a); }; };
  wrap('texStorage2D', (g, [t, l, f, w, h]) => set(T, bound(g, t), { b: mips(w, h, t === 0x8513 ? 6 : 1, l) * (bpp[f] ?? 32) / 8, w, h, d: t === 0x8513 ? 6 : 1, f: f.toString(16), l, who: who() }));
  wrap('texStorage3D', (g, [t, l, f, w, h, d]) => set(T, bound(g, t), { b: mips(w, h, d, l, t === 0x806f) * (bpp[f] ?? 32) / 8, w, h, d, f: f.toString(16), l, who: who() }));
  wrap('texImage2D', (g, a) => { if (a.length < 9 || a[1]) return; set(T, bound(g, a[0]), { b: a[3] * a[4] * (a[0] >= 0x8515 ? 6 : 1) * (bpp[a[2]] ?? 32) / 8, w: a[3], h: a[4], d: 1, f: a[2].toString(16), l: 1, who: who() }); });
  wrap('texImage3D', (g, a) => { if (a[1]) return; set(T, bound(g, a[0]), { b: a[3] * a[4] * a[5] * (bpp[a[2]] ?? 32) / 8, w: a[3], h: a[4], d: a[5], f: a[2].toString(16), l: 1, who: who() }); });
  wrap('generateMipmap', (g, [t]) => { const k = bound(g, t), v = T.get(k); if (v && v.l === 1) { v.l = 99; set(T, k, { ...v, b: v.b * 1.333 }); live -= 0; } });
  wrap('renderbufferStorage', (g, [, f, w, h]) => set(R, g.getParameter(0x8ca7), { b: w * h * (bpp[f] ?? 32) / 8, w, h, d: 1, f: f.toString(16), l: 1, who: 'rb ' + who() }));
  wrap('renderbufferStorageMultisample', (g, [, s, f, w, h]) => set(R, g.getParameter(0x8ca7), { b: w * h * Math.max(1, s) * (bpp[f] ?? 32) / 8, w, h, d: s, f: f.toString(16), l: 1, who: 'rb ' + who() }));
  wrap('bufferData', (g, a) => { const k = g.getParameter(a[0] === 0x8893 ? 0x8895 : a[0] === 0x8892 ? 0x8894 : a[0] === 0x88eb ? 0x88ed : a[0] === 0x88ec ? 0x88ef : 0x8a28); if (k) set(B, k, { b: typeof a[1] === 'number' ? a[1] : a[1]?.byteLength ?? 0, who: who() }); });
  const del = (n, M) => wrap(n, (_, [k]) => { live -= M.get(k)?.b ?? 0; M.delete(k); }); del('deleteTexture', T); del('deleteBuffer', B); del('deleteRenderbuffer', R);
  // decoded pictures in main memory: closed ones and collected ones leave the list
  const I = new Map(); let id = 0; const reg = new FinalizationRegistry((k) => I.delete(k)), cib = window.createImageBitmap, KEY = Symbol('k'); const src = () => { const l = new Error().stack.split('\n').slice(3).map((x) => x.match(/\/(src\/[\w/.-]+|deps\/[\w.-]+|examples\/jsm\/[\w/.-]+)[^:]*:(\d+)/)?.[1]).filter(Boolean); return l[l.length - 1] ?? '?'; };
  window.createImageBitmap = (...a) => { const w = src(); return cib.apply(window, a).then((b) => { const k = ++id; b[KEY] = k; I.set(k, { b: b.width * b.height * 4, w: `${w} ${b.width}x${b.height}` }); reg.register(b, k); return b; }); };
  const cl = ImageBitmap.prototype.close; ImageBitmap.prototype.close = function () { I.delete(this[KEY]); return cl.call(this); };
  window.pictures = () => { const by = {}; let s = 0; for (const v of I.values()) { by[v.w] ??= [0, 0]; by[v.w][0]++; by[v.w][1] += v.b; s += v.b; } return `${Math.round(s / 1e6)} MB in ${I.size} decoded pictures: ` + Object.entries(by).sort((a, b) => b[1][1] - a[1][1]).slice(0, 6).map(([k, v]) => `${v[0]} x ${k}`).join(', '); };
  window.census = () => { const s = (M) => [...M.values()].reduce((a, v) => a + v.b, 0), mb = (x) => Math.round(x / 1e5) / 10, by = {}; for (const v of [...T.values(), ...R.values()]) { const k = `${v.who} ${v.w}x${v.h}x${v.d} f${v.f} l${v.l}`; by[k] ??= [0, 0]; by[k][0]++; by[k][1] += v.b; } const bu = {}; for (const v of B.values()) { bu[v.who] ??= [0, 0]; bu[v.who][0]++; bu[v.who][1] += v.b; }
    return { textures: mb(s(T)), n: T.size, renderbuffers: mb(s(R)), buffers: mb(s(B)), nb: B.size, peak: mb(peak), top: Object.entries(by).sort((a, b) => b[1][1] - a[1][1]).slice(0, 34).map(([k, v]) => `${String(mb(v[1])).padStart(7)} MB  ${v[0]} x ${k}`), buf: Object.entries(bu).sort((a, b) => b[1][1] - a[1][1]).slice(0, 8).map(([k, v]) => `${String(mb(v[1])).padStart(7)} MB  ${v[0]} x ${k}`) }; };
});
