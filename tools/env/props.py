"""Hand-built props, camp, ruin and crypt pieces. python -I props.py <scratch-root> [group...] -> rawglb/props_<group>.glb, meta/props.json"""
import sys, os, json, math
import numpy as np
S = sys.argv[1] + '/'; H_ = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [H_]
from arch import *
from castle import Castle, arch_pts, apex, Z
from houses import House, DARK, OAK
RED, TEAL, CREAM, OCHRE = np.array([.40, .10, .075]), np.array([.085, .22, .25]), np.array([.62, .55, .42]), np.array([.50, .32, .12]); GOLD = (2.6, 1.9, .8)
class Prop(House, Castle):
    window = House.window; seg = Castle.seg
    def __init__(s, seed, lod): House.__init__(s, seed, lod)
    def grid(s, mat, G, uv=None, tint=1., closed=False, flip=False, both=False):
        """Smooth surface through a (a, b, 3) grid; closed joins the first and last row."""
        G = np.asarray(G, float); a, b = G.shape[:2]
        if closed: d = np.concatenate([G[-2:-1], G, G[1:2]]); du = (d[2:] - d[:-2])
        else: du = np.gradient(G, axis=0)
        n = nrm(np.cross(du, np.gradient(G, axis=1))) * (-1 if flip else 1); T = TILE.get(mat, 1.)
        if uv is None: u = np.r_[0, np.cumsum(np.linalg.norm(np.diff(G, axis=0), axis=2).max(1))]; v = np.concatenate([np.zeros((a, 1)), np.cumsum(np.linalg.norm(np.diff(G, axis=1), axis=2), 1)], 1); uv = np.stack([np.repeat(u[:, None], b, 1), -v], -1) / T
        k = (np.arange(a - 1)[:, None] * b + np.arange(b - 1)).ravel(); I = np.concatenate([np.stack([k, k + b, k + b + 1], -1), np.stack([k, k + b + 1, k + 1], -1)]); I = I[:, ::-1] if flip else I; t = np.asarray(tint); t = t.reshape(-1, 3) if t.ndim == 3 else t; s.add(mat, G, n, uv, I, t)
        if both: s.add(mat, G - n * .012, -n, uv, I[:, ::-1], np.asarray(t) * .8)
    def fan(s, mat, P, n, tint=1.):
        P = np.array(P, float); c = P.mean(0); n = np.array(n, float); t = nrm(np.cross([0, 1, 0] if abs(n[1]) < .9 else [1, 0, 0], n)[None])[0]; b = np.cross(n, t); Q = np.vstack([P, c]); m = len(P); I = [(m, i, (i + 1) % m) for i in range(m)]; I = I if np.cross(P[0] - c, P[1] - c).dot(n) > 0 else [q[::-1] for q in I]; s.add(mat, Q, [n] * (m + 1), np.stack([Q @ t, -(Q @ b)], -1) / TILE.get(mat, 1.), I, tint)
    def rock(s, mat, w, h, d, top=.55, n=26, m=16, amp=.12, lean=(0, 0), pw=3.2, tint=1., yb=-.6, sd=0, cap=.25):
        """Upright weathered stone: superelliptic section, tapering, noise-worn."""
        n, m = s.seg(n, 14, 8), s.seg(m, 8, 4); th = np.linspace(0, 2 * np.pi, n + 1); t = np.r_[np.linspace(0, 1, m), np.linspace(1, 1, 4)]; g = np.r_[np.ones(m), [.86, .5, 0.001]]; y = np.r_[yb + (h - yb - cap) * np.linspace(0, 1, m), h - cap * np.array([.45, .08, 0])]
        c, z = np.sin(th), np.cos(th); r = (np.abs(c) ** pw + np.abs(z) ** pw) ** (-1 / pw); k = (1 - (1 - top) * np.clip((y - 0) / h, 0, 1) ** 1.6) * g; G = np.stack([np.outer(c * r, k) * w / 2 + lean[0] * y / h, np.tile(y, (n + 1, 1)), np.outer(z * r, k) * d / 2 + lean[1] * y / h], -1)
        o = (fbm(G, 1.5 / w, sd) - .5) * 2.4 * amp + (fbm(G, 4.5 / w, sd + 5) - .5) * .7 * amp; dirv = np.stack([np.tile((c * r)[:, None], (1, len(y))), 0 * G[..., 0] + .25, np.tile((z * r)[:, None], (1, len(y)))], -1); G = G + dirv * o[..., None] * np.minimum(1, g + .3)[None, :, None]
        u = th / (2 * np.pi) * round(max(1, (w + d) * 1.9 / TILE[mat])); s.grid(mat, G, np.stack([np.repeat(u[:, None], len(y), 1), np.tile(-y / TILE[mat], (n + 1, 1))], -1), tint, closed=True); return G
    def logs(s, a, b, r0, r1, mat='timber', n=9, tint=None, sharp=0.):
        a, b = np.array(a, float), np.array(b, float); t = nrm((b - a)[None])[0]; x = nrm(np.cross(t, [0, 1, 0] if abs(t[1]) < .9 else [1, 0, 0])[None])[0]; y = np.cross(t, x); n = s.seg(n, 6, 4); q = np.linspace(0, 2 * np.pi, n + 1); L = np.linalg.norm(b - a); ks = [0, .33, .66, 1.] if s.lod == 0 else [0, 1.]; tint = s.var(.13) if tint is None else tint; o = s.rng.random(2) * 5; wob = s.rng.normal(0, .06, (n + 1, len(ks))) * (s.lod == 0); wob[-1] = wob[0]
        G = np.array([[a + (b - a) * k + (x * math.cos(w) + y * math.sin(w)) * (r0 + (r1 - r0) * k) * (1 + wob[i, j]) for j, k in enumerate(ks)] for i, w in enumerate(q)]); uv = np.array([[(w * r0 / TILE[mat] + o[0], k * L / TILE[mat] + o[1]) for k in ks] for w in q]); nn = np.cross(G[1, 0] - G[0, 0], G[0, 1] - G[0, 0]).dot(G[0, 0] - a); s.grid(mat, G, uv, tint, closed=True, flip=nn < 0)
        for e, c, sg in ((0, a, -1), (-1, b, 1)):
            if sg > 0 and sharp: 
                P = G[:, -1]; ap = b + t * sharp; 
                for i in range(n): f = np.cross(P[i + 1] - P[i], ap - P[i]); f = nrm(f[None])[0]; v = [P[i], P[i + 1], ap]; v = v if f.dot(P[i] - b) > 0 else v[::-1]; f = f if f.dot(P[i] - b) > 0 else -f; s.add(mat, v, [f] * 3, [(0, 0), (.1, 0), (.05, .4)], [(0, 1, 2)], np.array(tint) * 1.25)
            else: s.fan('timber', G[:-1, e], t * sg, np.array(tint) * 1.15)
    def cloth(s, f, nu, nv, tint, stripes=None, w=1., h=1.):
        """Cloth sheet f(u, v) -> pos, optional stripes along u: list of tints."""
        k = len(stripes) if stripes else 1
        for i in range(k):
            m = max(1, round(nu / k)); u, v = np.meshgrid(np.linspace(i / k, (i + 1) / k, m + 1), np.linspace(0, 1, nv + 1), indexing='ij'); p = f(u.ravel(), v.ravel()).reshape(m + 1, nv + 1, 3); s.grid('cloth', p, np.stack([u * w, v * h], -1) / TILE['cloth'], stripes[i] if stripes else tint)
G = {}
def group(f): G[f.__name__] = f; return f
META = {}
def make(name, fn, seed, dirt=.35, moss=.25, ground=True, kids=None, dist=1.2, lods=3, colliders=None, strength=.85, **meta):
    out = []
    for l in range(lods):
        s = Prop(seed, l); s.kids = {}; r = fn(s); p = s.finish(); K = []; allp = list(p)
        for kn, (kb, piv) in s.kids.items():
            q = kb.finish()
            for x in q: x['pos'] = x['pos'] + np.array(piv)
            K.append((kn, q, piv)); allp += q
        kw = dict(rays=[24, 14, 8][l], dist=dist, dirt=dirt, moss=moss, ground=ground, strength=strength, emis=('window_lit', 'gothic_glass', 'rune_glow', 'ember')); bake(p, allp, **kw)
        for kn, q, piv in K:
            bake(q, allp, **kw)
            for x in q: x['pos'] = x['pos'] - np.array(piv)
        out.append((f'{name}_LOD{l}', p, [(a, b, tuple(float(v) for v in c)) for a, b, c in K])); print(name, l, sum(len(x['idx']) for x in allp), flush=True)
    META[name] = dict(meta); 
    if colliders: META[name]['colliders'] = colliders
    return out
def child(s, name, piv): b = Prop(int(s.rng.integers(999)), s.lod); s.kids[name] = (b, piv); return b
# ---------------------------------------------------------------- market and street
def wheel(s, c, r, axis='x', spokes=10):
    with s.push(c, None if axis == 'x' else RY(np.pi / 2)):
        n = s.seg(20, 12, 8); a = np.linspace(0, 2 * np.pi, n + 1)[:-1]; P = np.stack([0 * a, r * np.cos(a), r * np.sin(a)], -1); X = V(1, 0, 0); s.sweep('timber', P, [(-.10, -.04), (-.10, .04), (0, .045), (0, -.045), (-.10, -.04)], closed=True, up=X, tint=DARK); s.sweep('iron', P, [(0, -.042), (.012, -.042), (.012, .042), (0, .042)][::-1], closed=True, up=X)
        with s.push(R=rotm((0, 0, 1), np.pi / 2)): s.lathe('timber', [(0, -.17), (.06, -.17), (.075, -.08), (.10, -.05), (.10, .05), (.075, .08), (.06, .17), (0, .17)], 10, tint=DARK * 1.1)
        if s.lod < 2:
            for i in range(spokes): t = i * 2 * np.pi / spokes; d = V(0, math.cos(t), math.sin(t)); s.beam(d * .08, d * (r - .08), .05, .04, out=(1, 0, 0), seg=1, bevel=.008)
def stall(col):
    def f(s):
        w, d = 2.8, 1.7
        for x in (-w / 2, w / 2): s.beam((x, 0, d / 2), (x, 2.15, d / 2), .10, .10); s.beam((x, 0, -d / 2), (x, 2.75, -d / 2), .10, .10); s.beam((x, 2.10, d / 2), (x, 2.70, -d / 2), .07, .09, out=(1, 0, 0)); s.beam((x, .82, d / 2), (x, .82, -d / 2), .07, .09, out=(1, 0, 0))
        for y, z in ((2.12, d / 2), (2.72, -d / 2), (.80, d / 2)): s.beam((-w / 2 - .1, y, z), (w / 2 + .1, y, z), .08, .08)
        for i in range(6): s.box('planks', (0, .88, -.36 + i * .235), (w / 2 + .12, .02, .112), bevel=.006, grain=0, jit=.003, tint=s.var(.12))
        for i in range(5): s.box('planks', (0, .16 + i * .145, d / 2 + .055), (w / 2 + .04, .067, .014), bevel=.005, grain=0, jit=.003, tint=DARK * s.var(.12) * 1.2)
        s.box('planks', (0, .30, -.1), (w / 2 - .02, .018, .55), bevel=0, grain=0, tint=DARK)
        def top(u, v): x = (u - .5) * (w + .5); sagv = -.10 * np.sin(np.pi * v) * (.6 + .4 * np.cos(2 * np.pi * u * 2)); return np.stack([x, 2.82 - .72 * v + sagv, -d / 2 - .1 + (d + .55) * v], -1)
        st = [col if i % 2 else CREAM for i in range(8)]; s.cloth(top, s.seg(16, 8, 8), s.seg(6, 3, 1), 1, st, w + .5, d + .5)
        for i in range(8):   # scalloped valance
            x0 = (-.5 + i / 8) * (w + .5); L = (w + .5) / 8; q = np.linspace(0, 1, s.seg(7, 4, 2)); s.grid('cloth', np.stack([np.stack([x0 + L * q, 0 * q + 2.10, 0 * q + d / 2 + .45], -1), np.stack([x0 + L * q, 2.10 - .13 - .11 * np.sin(np.pi * q), 0 * q + d / 2 + .47], -1)], 1)[::1], tint=st[i] * .95)
        r = s.rng        # goods
        if s.lod < 2:
            for k, (x, c) in enumerate(((-1.0, (.75, .25, .12)), (-.35, (.55, .62, .22)), (.35, (.80, .55, .18)))):
                s.box('planks', (x, .985, .1), (.28, .085, .30), bevel=.006, tint=.8)
                for i in range(16 if s.lod == 0 else 5): a = np.linspace(-np.pi / 2, np.pi / 2, 5); q = .055 * r.uniform(.85, 1.1); s.lathe('plaster', np.stack([q * np.cos(a), q * np.sin(a)], -1), 7, (x + r.uniform(-.21, .21), 1.09 + r.uniform(0, .03), .1 + r.uniform(-.23, .23)), tint=np.array(c) * r.uniform(.75, 1.15), smooth=True)
            for x in (.95, 1.2): s.lathe('plaster', [(.07, 0), (.12, .07), (.13, .16), (.09, .25), (.06, .28), (.075, .32), (0, .32)], 12, (x, .9, .05 + (x - 1) * .6), tint=(.55, .38, .28), smooth=True)
    return f
def cart(s):
    for sg in (-1, 1): wheel(s, (sg * .80, .58, -.15), .58); s.beam((sg * .45, .72, -1.25), (sg * .38, .62, 2.35), .09, .10, out=(0, 1, 0)); s.beam((sg * .62, .98, -1.2), (sg * .62, .98, 1.0), .05, .08); s.beam((sg * .72, 1.33, -1.25), (sg * .72, 1.33, 1.05), .06, .07)
    s.beam((-.8, .58, -.15), (.8, .58, -.15), .09, .09, out=(0, 1, 0))
    for i in range(6): s.box('planks', (-.52 + i * .208, .79, -.12), (.10, .018, 1.13), bevel=.005, grain=2, jit=.003, tint=s.var(.14))
    for sg in (-1, 1):
        for i in range(3): s.box('planks', (sg * (.60 + .035 * i), .88 + i * .15, -.12), (.014, .068, 1.13), R=rotm((0, 0, 1), -sg * .22), bevel=.005, grain=2, tint=s.var(.14))
        for z in (-1.1, -.12, .9): s.beam((sg * .56, .74, z), (sg * .73, 1.36, z), .055, .05, out=(0, 0, 1), seg=1)
    for z in (-1.24, 1.0):
        for i in range(3): s.box('planks', (0, .88 + i * .15, z), (.60 + .035 * i, .068, .014), bevel=.005, grain=0, tint=s.var(.14))
    s.beam((0, .68, 1.6), (0, .0, 1.68), .06, .06, seg=1)
def well(s):
    n = 14 if s.lod == 0 else 9 if s.lod == 1 else 7
    for r in range(3 if s.lod < 2 else 1):
        H = .29 if s.lod < 2 else .87; y = .29 * r
        for i in range(n):
            a0, a1 = (2 * np.pi * (i + (.5 if r % 2 else 0)) / n) + .008, (2 * np.pi * (i + 1 + (.5 if r % 2 else 0)) / n) - .008; C = [[R * math.sin(a), yy, R * math.cos(a)] for a in (a0, a1) for yy in (y - (.4 if r == 0 else 0), y + H - .008) for R in (.72, 1.02 + s.rng.uniform(-.02, .02))]; s.hexa('castle_trim', C, bevel=.028, band='plain', tint=s.var(.16))
    for i in range(n if s.lod < 2 else 7): m = n if s.lod < 2 else 7; a0, a1 = 2 * np.pi * i / m + .006, 2 * np.pi * (i + 1) / m - .006; s.hexa('castle_trim', [[R * math.sin(a), yy, R * math.cos(a)] for a in (a0, a1) for yy in (.87, .99) for R in (.66, 1.10)], bevel=.03, band='plain', tint=s.var(.1))
    s.lathe('castle_trim', [(.72, .9), (.72, -.4)], 16, tint=.35); s.lathe('window_dark', [(.72, -.3), (0, -.3)], 12)
    for sg in (-1, 1): s.beam((sg * .88, .9, 0), (sg * .88, 2.35, 0), .15, .15); s.beam((sg * .88, 1.8, 0), (sg * .88, 2.45, .62), .08, .09, out=(1, 0, 0), seg=1); s.beam((sg * .88, 1.8, 0), (sg * .88, 2.45, -.62), .08, .09, out=(1, 0, 0), seg=1)
    with s.push((0, 1.55, 0), rotm(Z, np.pi / 2)): s.lathe('timber', [(0, -.95), (.035, -.95), (.035, -.72), (.12, -.72), (.12, .72), (.035, .72), (.035, 1.12), (0, 1.12)], 10)
    s.beam((-1.10, 1.55, 0), (-1.10, 1.25, .12), .04, .03, mat='iron', seg=1); s.beam((-1.10, 1.25, .12), (-1.32, 1.25, .12), .035, .035, seg=1)
    if s.lod < 2: 
        with s.push((0, 1.55, 0), rotm(Z, np.pi / 2)): s.lathe('cloth', [(q, -.2 + .4 * i / 14) for i in range(15) for q in ((.15, .13)[i % 2],)], 9, tint=(.72, .6, .42))
    s.logs((.02, 1.45, .14), (.02, 1.02, .14), .013, .013, 'cloth', 5, (.72, .6, .42)); s.lathe('planks', [(0, .72), (.13, .72), (.165, 1.0), (.15, 1.0), (.12, .76), (0, .76)], 12, (.02, 0, .14), tint=.9); s.lathe('iron', [(.153, .90), (.160, .90), (.166, .93), (.158, .93)], 12, (.02, 0, .14))
    s.push((0, 0, 0)); s.gable(2.0, 1.35, 2.40, 44, oe=.22, og=.18, sag=.03, kick=.05, ends=(False, False), course=.2, width=.2); s.pop()
def lamp(s, y, x=0, z=0):
    """Iron street lantern hanging from its ring at y."""
    a = .10
    with s.push((x, y, z)):
        s.box('iron', (0, -.42, 0), (.125, .018, .125), bevel=.006); s.lathe('iron', [(.135, -.13), (.05, -.03), (.03, -.02), (.03, .0), (0, .0)], 4, a0=np.pi / 4, a1=np.pi / 4 + 2 * np.pi); 
        for sx in (-1, 1):
            for sz in (-1, 1): s.box('iron', (sx * a, -.275, sz * a), (.009, .14, .009), bevel=0)
        for k in range(4):
            with s.push(R=RY(k * np.pi / 2)): s.quad('window_lit', -a, -.405, a, -.13, a - .004)
        s.lathe('iron', [(0, .0), (.018, .0), (.018, .06), (0, .06)], 6)
def lantern_post(s):
    s.box('castle_trim', (0, .10, 0), (.24, .20, .24), bevel=.04, band='plain', jit=.01); s.beam((0, .2, 0), (0, 3.1, 0), .15, .15); s.beam((-.12, 2.85, 0), (.78, 2.85, 0), .09, .10, out=(0, 1, 0)); s.beam((0, 2.3, 0), (.5, 2.82, 0), .07, .08, seg=1); lamp(s, 2.72, .66)
    s.lathe('iron', [(.10, 3.09), (.11, 3.12), (.03, 3.16), (0, 3.26)], 8)
def lantern_wall(s): s.box('iron', (0, .3, .02), (.05, .16, .02), bevel=.01); s.beam((0, .38, .02), (0, .38, .42), .025, .03, mat='iron', out=(0, 1, 0), seg=1, bevel=.004); s.beam((0, .18, .02), (0, .36, .28), .02, .02, mat='iron', out=(1, 0, 0), seg=1, bevel=.004); lamp(s, .34, 0, .36)
def signpost(s):
    s.beam((0, -.5, 0), (.03, 2.7, 0), .13, .13); s.lathe('timber', [(.10, 2.68), (0, 2.82)], 4, a0=np.pi / 4, a1=np.pi / 4 + 2 * np.pi)
    for i, (y, a, sg, L) in enumerate(((2.35, .15, 1, .95), (2.02, -.5, -1, .85), (1.70, 1.1, 1, .8))):
        with s.push((.02, y, 0), RY(a)): C = [[0, 0]]; x0, x1 = -.12 * sg, L * sg; P = [(x0, -.115), (x1 - .16 * sg, -.12), (x1, 0), (x1 - .16 * sg, .12), (x0, .11)]; P = [(x, yy, .10) for x, yy in P]; t = s.var(.1) * 1.1; s.fan('planks', P, (0, 0, 1), t); s.fan('planks', [(x, yy, .06) for x, yy, _ in P], (0, 0, -1), t * .9); Q = P[::1] if sg > 0 else P[::-1]; s.sweep('planks', Q, [(0, 0), (0, -.04)], closed=True, up=Z, tint=t * .8)
        s.box('iron', (.02, y, 0), (.02, .02, .115), R=RY(a), bevel=0)
def fence(s):
    for x in (-1.5, 0): s.logs((x, -.4, 0), (x + s.rng.uniform(-.03, .03), 1.12, s.rng.uniform(-.04, .04)), .075, .065)
    for y in (.42, .85): s.logs((-1.62, y + s.rng.uniform(-.04, .04), .07), (1.60, y + s.rng.uniform(-.05, .05), .07), .055, .045)
    s.logs((-1.4, .22, .02), (-.1, .98, .11), .04, .035)
def bale(s): s.box('thatch', (0, .24, 0), (.55, .25, .36), bevel=.07, jit=.02, tint=(1.0, .92, .72)); [s.box('cloth', (x, .24, 0), (.012, .258, .368), bevel=.03, tint=(.5, .4, .28)) for x in (-.27, .27)]
def anvil(s):
    s.logs((0, -.15, 0), (0, .52, 0), .30, .28, n=12); s.lathe('iron', [(.285, .40), (.30, .40), (.30, .45), (.285, .45)], 12)
    P = [(.0, .52, .30, .17), (.06, .52, .30, .17), (.10, .58, .20, .12), (.22, .66, .13, .10), (.30, .74, .24, .12), (.40, .82, .30, .13), (.40, .92, .30, .13)]
    for (a, y0, w0, d0), (b, y1, w1, d1) in zip(P[:-1], P[1:]): s.hexa('iron', [[x * w, y, z * d] for x in (-1, 1) for y, w, d in ((y0, w0, d0), (y1 + .002, w1, d1)) for z in (-1, 1)], bevel=.008, tint=1.25)
    s.box('iron', (0, .915, 0), (.29, .015, .125), bevel=.006, tint=1.8)
    with s.push((.27, .86, 0), rotm(Z, -np.pi / 2)): s.lathe('iron', [(.10, 0), (.095, .12), (.06, .27), (.0, .40)], 12, smooth=True, tint=1.4)
    s.box('iron', (-.36, .87, 0), (.09, .035, .11), bevel=.01, tint=1.3); s.beam((-.1, .955, .02), (.24, .955, .10), .035, .035, out=(0, 1, 0), seg=1, bevel=.006); s.box('iron', (.24, .97, .10), (.035, .04, .085), R=RY(-.23), bevel=.008, tint=1.5)
def brazier(s):
    for i in range(3):
        a = i * 2 * np.pi / 3; d = V(math.sin(a), 0, math.cos(a)); pts = [d * .34, d * .20 + [0, .45, 0], d * .26 + [0, .86, 0]]; [s.beam(p, q, .035, .035, out=np.cross(d, [0, 1, 0]), mat='iron', seg=1, bevel=.005) for p, q in zip(pts[:-1], pts[1:])]
    s.lathe('iron', [(0, .74), (.16, .76), (.27, .86), (.31, 1.0), (.335, 1.0), (.335, 1.03), (.29, 1.03), (.25, .93), (0, .90)], s.seg(16, 10, 7)); s.lathe('iron', [(.22, .44), (.235, .44), (.235, .47), (.22, .47)], 12); s.lathe('ember', [(.27, .955), (0, .985)], 12)
    for i in range(s.seg(12, 5, 0)): a = s.rng.random() * 6.3; r = s.rng.uniform(.03, .2); s.box('iron', (r * math.sin(a), .99, r * math.cos(a)), (.05, .035, .045), R=RY(a), bevel=.012, tint=.3)
def torch(s):
    s.box('iron', (0, .30, .015), (.045, .15, .015), bevel=.008); s.lathe('iron', [(.05, 0), (.06, .0), (.06, .03), (.05, .03)], 9, (0, .34, .13)); s.beam((0, .24, .02), (0, .36, .09), .03, .02, mat='iron', out=(1, 0, 0), seg=1, bevel=.004)
    s.logs((0, .02, .07), (0, .62, .19), .022, .032, n=7); s.logs((0, .60, .186), (0, .78, .222), .05, .055, 'cloth', 8, (.25, .2, .16)); s.fan('ember', [(.05 * math.sin(a), .785, .223 + .05 * math.cos(a)) for a in np.linspace(0, 2 * np.pi, 9)[:-1]], (0, 1, 0))
def trestle(L=2.2, w=.82, h=.78, bench=False):
    def f(s):
        n = 4 if not bench else 1
        for i in range(n): s.box('planks', (0, h - .025, (i - (n - 1) / 2) * w / n), (L / 2 + s.rng.uniform(-.015, .015), .028, w / n / 2 - .003), bevel=.009, grain=0, jit=.003, tint=s.var(.1) * 1.05)
        for sg in (-1, 1):
            x = sg * L * .36; s.beam((x, h - .085, -w * .46), (x, h - .085, w * .46), .08, .07, out=(0, 1, 0), tint=DARK * 1.2)
            for z in (-1, 1): s.beam((x, 0, z * w * .46), (x, h - .1, z * w * (.16 if not bench else .3)), .07, .07, seg=1, tint=DARK * 1.2)
            if not bench: s.beam((x, h * .36, -w * .34), (x, h * .36, w * .34), .055, .055, out=(0, 1, 0), seg=1, tint=DARK * 1.2)
        s.beam((-L * .36, h * (.36 if not bench else .5), 0), (L * .36, h * (.36 if not bench else .5), 0), .06, .05, out=(0, 1, 0), tint=DARK * 1.2)
    return f
def banner_f(w, h, pole=False):
    def f(s):
        y = 0 if not pole else 4.6; z0 = .16 if not pole else .0; n, m = s.seg(10, 5, 3), s.seg(14, 6, 3); u, v = np.meshgrid(np.linspace(0, 1, n + 1), np.linspace(0, 1, m + 1), indexing='ij'); g = v ** .7; z = z0 + g * .05 * np.sin(u * 9.5 + .6) + .03 * np.sin(v * 5 + u * 2) * g; P = np.stack([(u - .5) * w * (1 - .03 * np.sin(v * np.pi)), y - h * v, z], -1); s.grid('banner', P, np.stack([u, v], -1), 1., flip=True)
        with s.push((0, y + .03, z0), rotm(Z, np.pi / 2)): s.lathe('timber', [(0, -w / 2 - .14), (.028, -w / 2 - .14), (.028, w / 2 + .14), (0, w / 2 + .14)], 8, tint=DARK); [s.lathe('iron', [(.0, 0), (.045, .02), (.05, .06), (0, .11)], 8, (0, sg * (w / 2 + .13) - (.0 if sg > 0 else .11), 0), tint=GOLD) for sg in (-1, 1)]
        if not pole: [s.beam((sg * w * .42, .03, 0), (sg * w * .42, .03, z0 + .02), .03, .03, mat='iron', out=(0, 1, 0), seg=1, bevel=.004) for sg in (-1, 1)]
        else: s.logs((0, -.5, -.07), (0, y + .35, -.07), .06, .045, tint=DARK); s.lathe('iron', [(0, 0), (.06, .02), (.07, .08), (.03, .14), (.015, .4), (0, .42)], 8, (0, y + .33, -.07), tint=GOLD)
    return f
def sack(kind):
    def f(s):
        n, C = s.seg(30, 14, 7), np.array([.56, .44, .29]); th = np.linspace(0, 2 * np.pi, n + 1); pr = [(.02, 0), (.20, .01), (.27, .10), (.30, .20), (.29, .30), (.25, .40), (.19, .48), (.13, .55), (.075, .60), (.07, .63), (.13, .72), (.10, .73)] if s.lod < 2 else [(.2, 0), (.29, .22), (.07, .6), (.12, .72)]
        g = np.array([[(r * math.sin(a), y, r * .82 * math.cos(a)) for r, y in pr] for a in th]); w = np.stack([np.sin(th), 0 * th, np.cos(th)], -1); g = g + w[:, None] * (((fbm(np.concatenate([g[:-1], g[:1]]), 4., 3) - .5) * .17)[..., None] + ((.020 * np.sin(th * 7 + 1) + .012 * np.sin(th * 11))[:, None] * np.exp(-((np.array([y for _, y in pr]) - .50) / .13) ** 2)[None] + .010 * np.sin(th * 5)[:, None] * np.sin(np.array([y for _, y in pr]) * 17)[None])[..., None]); T = (.20, 0, .5) if kind else (0, 0, 0)
        with s.push(T, rotm((1, 0, 0), -1.35) if kind else None): s.grid('cloth', g, tint=C, closed=True); s.lathe('cloth', [(.078, .60), (.092, .615), (.078, .635)], n, tint=(.4, .3, .18))
    return f
def shrooms(cap, n, big):
    def f(s):
        for i in range(n):
            a = i * 2.4; r = .035 + .05 * math.sqrt(i) * big; h = s.rng.uniform(.07, .17) * big * (1 - .06 * i); R = h * s.rng.uniform(.38, .55); q = np.linspace(0, np.pi / 2, s.seg(6, 4, 3)); x, z = r * math.sin(a), r * math.cos(a)
            with s.push((x, 0, z), rotm((math.cos(a), 0, -math.sin(a)), s.rng.uniform(.0, .28))): s.lathe('plaster', [(R * .22, -.03), (R * .17, h * .5), (R * .16, h)], s.seg(8, 6, 4), tint=(1.0, .94, .82), smooth=True); s.lathe('plaster', np.r_[[(R * .15, h * .97), (R * .97, h * .93)], np.stack([R * np.cos(q), h * .94 + R * .62 * np.sin(q)], -1)], s.seg(13, 9, 6), tint=np.array(cap) * s.var(.12), smooth=True)
    return f
@group
def shroom(): return make('mushroom_brown', shrooms((.42, .26, .15), 7, 1.), 71, dist=.3, moss=0, dirt=.2) + make('mushroom_red', shrooms((.60, .085, .05), 4, 1.35), 72, dist=.3, moss=0, dirt=.1) + make('mushroom_pale', shrooms((.80, .76, .62), 11, .8), 73, dist=.3, moss=0, dirt=.2)
@group
def street():
    o = make('market_stall_red', stall(RED), 1, colliders=[[0, .5, .1, 1.5, .5, .8, 0]]) + make('market_stall_teal', stall(TEAL), 2, colliders=[[0, .5, .1, 1.5, .5, .8, 0]]) + make('cart', cart, 3, colliders=[[0, .7, -.15, .85, .7, 1.2, 0]]) + make('well', well, 4, colliders=[[0, .5, 0, 1.0, .5, 1.0, 0]])
    o += make('lantern_post', lantern_post, 5, colliders=[[0, 1.5, 0, .15, 1.5, .15, 0]], light=[.66, 2.45, 0], note='window_lit glass glows') + make('lantern_wall', lantern_wall, 6, ground=False, dirt=0, light=[0, .07, .36], note='wall mounted, back on z = 0, y = 0 bottom') + make('signpost', signpost, 7, colliders=[[0, 1.3, 0, .1, 1.3, .1, 0]])
    o += make('fence_3m', fence, 8, tile=3., colliders=[[0, .5, .04, 1.5, .55, .1, 0]]) + make('hay_bale', bale, 9, colliders=[[0, .25, 0, .55, .25, .36, 0]]) + make('anvil', anvil, 10, moss=0, colliders=[[0, .45, 0, .36, .47, .25, 0]]) + make('brazier', brazier, 11, moss=0, light=[0, 1.15, 0], colliders=[[0, .5, 0, .3, .5, .3, 0]]) + make('torch_wall', torch, 12, ground=False, dirt=0, moss=0, light=[0, .9, .25], note='wall mounted, back on z = 0; flame starts at y = 0.79, z = 0.223')
    o += make('table_trestle', trestle(), 15, moss=0, colliders=[[0, .39, 0, 1.1, .39, .41, 0]]) + make('bench_plain', trestle(2., .30, .46, True), 16, moss=0, colliders=[[0, .23, 0, 1., .23, .15, 0]])
    o += make('sack', sack(0), 17, moss=0, colliders=[[0, .3, 0, .26, .32, .22, 0]]) + make('sack_lying', sack(1), 18, moss=0)
    o += make('banner_wall', banner_f(1.2, 2.6), 13, ground=False, dirt=0, moss=0, note='hangs down from y = 0, wall at z = 0') + make('banner_pole', banner_f(1.1, 2.4, True), 14, moss=0, colliders=[[0, 2.3, -.07, .08, 2.3, .08, 0]])
    return o
# ---------------------------------------------------------------- camp, water, arena
def tent(col):
    def f(s):
        L, w, h = 3.4, 2.7, 2.05; hw = w / 2
        for z in (-L / 2 + .06, L / 2 - .06): s.logs((-.02, -.1, z), (.0, h + .22, z), .045, .04)
        s.logs((0, h - .0, -L / 2 - .15), (0, h - .0, L / 2 + .15), .04, .035)
        for sg in (-1, 1):
            f = lambda u, v, sg=sg: np.stack([sg * (.03 + (hw + .12) * v ** 1.08), h + .045 - (h - .02) * v - .10 * np.sin(np.pi * v) * (.5 + .5 * np.sin(np.pi * u)) - .05 * np.sin(np.pi * u) * (1 - v), sg * (.5 - u) * (L + .16 + .12 * v)], -1); s.cloth(f, s.seg(14, 7, 3), s.seg(9, 5, 2), col, None, L, 2.4)
            for z in (-L / 2, 0, L / 2):
                s.logs((sg * (hw + .55), .12, z * 1.05), (sg * (hw + .42), -.15, z * 1.05), .025, .02, n=6); s.logs((sg * hw * .80, h * .27, z), (sg * (hw + .54), .08, z * 1.05), .009, .009, 'cloth', 4, (.75, .65, .48))
        f = lambda u, v: np.stack([(u * 2 - 1) * (hw + .02) * v ** 1.05, h - (h - .02) * v, 0 * u - L / 2 + .02 + .04 * np.sin(u * 14) * v], -1); s.cloth(f, s.seg(10, 6, 2), s.seg(6, 4, 1), col * .9, None, w, h)
        for sg in (-1, 1): f = lambda u, v, sg=sg: np.stack([sg * (hw * v ** 1.05 * (1 - u * (.34 + .28 * (1 - np.abs(v * 2 - 1.1))))), h - (h - .02) * v, 0 * u + L / 2 - .02 + .06 * np.sin(u * 11) * v + u * .10 * v], -1); s.cloth(f, s.seg(8, 4, 2), s.seg(8, 4, 2), col * .95, None, 1., h)
        s.box('cloth', (0, .10, -.4), (.42, .07, .95), bevel=.05, tint=(.42, .30, .24)); s.box('cloth', (0, .20, -1.15), (.30, .07, .16), bevel=.05, tint=(.75, .7, .6))
    return f
def pavilion(c1, c2):
    def f(s):
        R, hw, ht = 2.6, 2.1, 4.1; n = 16; s.logs((0, -.2, 0), (0, ht + .35, 0), .07, .055, tint=DARK)
        A = lambda i: 2 * np.pi * i / n; k = s.seg(3, 2, 1)
        for i in range(n):
            t = c1 if i % 2 else c2; a = np.linspace(A(i), A(i + 1), k + 1)
            m = s.seg(7, 4, 2); v = np.linspace(0, 1, m + 1); rr = .10 + (R + .22 - .10) * v; yy = ht - (ht - hw - .02) * (v ** .72); s.grid('cloth', np.array([np.stack([rr * np.sin(q), yy, rr * np.cos(q)], -1) for q in a])[:, ::-1][::1], tint=t, both=False)
            q = np.linspace(0, 1, s.seg(6, 4, 2)); aa = A(i) + (A(i + 1) - A(i)) * q; r2 = R + .235; s.grid('cloth', np.stack([np.stack([r2 * np.sin(aa), 0 * q + hw + .03, r2 * np.cos(aa)], -1), np.stack([(r2 + .02) * np.sin(aa), hw - .14 - .12 * np.sin(np.pi * q), (r2 + .02) * np.cos(aa)], -1)], 1), tint=t * .92)
            if i in (15, 0): continue       # doorway faces +z
            fold = lambda q: R + .05 * np.sin(q * n * 2); s.grid('cloth', np.array([np.stack([(fold(x) + .08 * (1 - vv)) * np.sin(x), hw * vv, (fold(x) + .08 * (1 - vv)) * np.cos(x)], -1) for x in np.linspace(A(i), A(i + 1), s.seg(6, 3, 1) + 1) for vv in [np.linspace(0, 1, s.seg(4, 2, 1) + 1)]]), tint=t * .95)
        for i in range(8): a = A(2 * i + 1); s.logs((R * math.sin(a), -.2, R * math.cos(a)), (R * math.sin(a), hw + .03, R * math.cos(a)), .035, .03, n=6)
        s.lathe('iron', [(.06, 0), (.10, .05), (.07, .13), (.02, .2), (.015, .5), (0, .52)], 9, (0, ht + .3, 0), tint=GOLD); s.grid('cloth', np.array([[(x, ht + .78 - .02 * x - dy * (1 - x / .75), .03 * math.sin(x * 9)) for dy in (0, .26)] for x in np.linspace(.01, .74, 6)]), tint=c1)
    return f
def palisade(gate=False):
    def f(s):
        n = 13
        for i in range(n): x = -2 + 4 * (i + .5) / n; r = s.rng.uniform(.135, .165); h = 2.75 + s.rng.uniform(-.22, .22); s.logs((x, -.8, s.rng.uniform(-.03, .03)), (x + s.rng.uniform(-.04, .04), h, s.rng.uniform(-.05, .05)), r, r * .92, n=8, sharp=.36)
        for y in (.8, 2.1): s.logs((-2.05, y, -.19), (2.05, y + .03, -.19), .07, .065); [s.logs((x, y - .13, -.17), (x + .02, y + .15, -.17), .092, .092, 'cloth', 6, (.55, .45, .30)) for x in ((-1.4, 0, 1.4) if s.lod == 0 else ())]
    return f
def tower(s):
    H = 5.; a = 1.35
    for sx in (-1, 1):
        for sz in (-1, 1): s.logs((sx * (a + .25), -.6, sz * (a + .25)), (sx * a * .92, H + 2.3, sz * a * .92), .14, .11)
    for f in range(4):
        with s.push(R=RY(f * np.pi / 2)):
            for y0, y1 in ((.5, 2.6), (2.6, H - .2)): k = lambda y: a + .25 - (a * .08 + .25) * y / (H + 2.3); s.logs((-k(y0), y0, k(y0)), (k(y1), y1, k(y1)), .06, .055); s.logs((k(y0), y0, k(y0) + .1), (-k(y1), y1, k(y1) + .1), .06, .055)
            for y in (2.6, H - .12, H + 1.0): z = a + .25 - (a * .08 + .25) * y / (H + 2.3) + .05; s.logs((-z - .15, y, z), (z + .15, y, z), .075, .07)
            if f != 2: [s.logs((-1.2 + .3 * i, H, 1.36), (-1.2 + .3 * i, H + 1.1 + s.rng.uniform(-.06, .06), 1.38), .05, .045, n=6, sharp=.12) for i in range(9)]
    for i in range(12 if s.lod < 2 else 3): m = 12 if s.lod < 2 else 3; s.box('planks', (0, H + .02, -1.5 + 3. * (i + .5) / m), (1.52, .03, 1.5 / m - .006), bevel=.006, grain=0, tint=s.var(.14))
    with s.push((0, 0, 0)): s.gable(3.0, 2.9, H + 2.3, 34, mat='thatch', oe=.35, og=.3, ends=(False, False), sag=.04, tint=(.85, .74, .6))
    for sg in (-1, 1): s.logs((sg * .24, 0, -2.35), (sg * .22, H + .9, -1.52), .04, .035, n=7)
    for i in range(15 if s.lod < 2 else 6): t = (i + .7) / (15.5 if s.lod < 2 else 6.5) * .86; s.logs((-.30, (H + .9) * t, -2.35 + .83 * t), (.30, (H + .9) * t, -2.35 + .83 * t), .024, .024, n=6)
def boat(s):
    L, B, D = 4.2, .72, .56; ns, k = s.seg(17, 9, 5), 5; X = np.linspace(-1, 1, ns); hb = lambda x: B * np.clip(1 - np.abs(x) ** np.where(x > 0, 2.3, 4.5) * np.where(x > 0, 1., .42), .0, 1) + .012; sheer = lambda x: D + .16 * x ** 2 + .10 * np.clip(x, 0, 1) ** 3; keel = lambda x: .02 + .16 * np.clip(x, 0, 1) ** 4 * 2. + .05 * np.clip(-x, 0, 1) ** 4
    def pt(x, t): w = hb(x); y0, y1 = keel(x), sheer(x); a = t * np.pi / 2; return np.stack([w * np.sin(a) ** .72, y0 + (y1 - y0) * (1 - np.cos(a)) ** .85, x * L / 2 + .0 * x], -1)
    for sg in (-1, 1):
        for i in range(k):
            t = np.array([i / k, (i + 1.06) / k]); P = np.stack([pt(X, 0 * X + min(q, 1)) for q in t], 1); lap = np.array([.026, 0.]); P[:, :, 0] += lap; P[..., 0] *= sg; uv = np.stack([np.stack([0 * X + .1 * j + i * .13, X * L / 2 / 1.2], -1) for j in range(2)], 1); tn = s.var(.10) * (np.array([.45, .62, .66]) if i == k - 1 else 1.05); s.grid('planks', P, uv, tn, flip=sg > 0); Q = P.copy(); Q[..., 0] -= sg * .024; s.grid('planks', Q, uv, tn * .8 if i < k - 1 else DARK, flip=sg < 0)
        E = pt(X, 0 * X + 1.); E[:, 0] *= sg; [s.beam(a + [0, .01, 0], b + [0, .01, 0], .075, .05, out=(0, 1, 0), seg=1, tint=DARK * 1.2, bevel=.01) for a, b in zip(E[:-1], E[1:])]
        if s.lod < 2:
            for x in np.linspace(-.78, .62, 7): q = pt(np.full(5, x), np.linspace(.05, .98, 5)); q[:, 0] = q[:, 0] * sg - sg * .035; [s.beam(a, b, .045, .03, out=(sg, 1, 0), seg=1, bevel=.006, tint=DARK * 1.2) for a, b in zip(q[:-1], q[1:])]
    T = pt(np.full(7, -1.), np.linspace(0, 1, 7)); s.fan('planks', np.vstack([T, T[::-1] * [-1, 1, 1]]), (0, 0, -1), DARK * 1.3); s.fan('planks', np.vstack([T, T[::-1] * [-1, 1, 1]]) + [0, 0, .03], (0, 0, 1), DARK)
    s.beam((0, .0, -L / 2), (0, .03, L / 2 * .72), .07, .09, out=(0, 1, 0)); q = np.array([.62, .75, .86, .94, 1.]); K = [V(0, float(keel(x)) - .03, x * L / 2 + .02) for x in q] + [V(0, .70, L / 2 + .035), V(0, .98, L / 2 + .06)]; [s.beam(a - (b - a) * .06, b, .075, .11, out=(0, .4, 1), seg=1, warp=0) for a, b in zip(K[:-1], K[1:])]
    for z, w in ((-1.45, .62), (-.35, .70), (.75, .62)): s.box('planks', (0, .40, z), (w, .02, .14), bevel=.008, grain=0, tint=1.1)
    for sg in (-1, 1): s.logs((sg * .30, .455, -1.75), (sg * .24, .455, .75), .024, .024, n=7); s.box('planks', (sg * .235, .455, 1.02), (.07, .012, .29), bevel=.006, grain=2)
def stakes(s):
    for i in range(6): s.logs((-1.2 + .45 * i, .05, -.35), (-1.15 + .45 * i + s.rng.uniform(-.1, .1), .95 + s.rng.uniform(-.1, .1), .5), .055, .045, n=7, sharp=.28)
    s.logs((-1.4, .5, .0), (1.4, .5, .0), .06, .055); [s.logs((sg * 1.15, -.3, -.15), (sg * 1.1, .75, .12), .06, .05) for sg in (-1, 1)]
@group
def camp():
    o = make('tent_a', tent(np.array([.58, .50, .37])), 21, dist=1.6, moss=.1, colliders=[[-.9, .6, 0, .4, .6, 1.6, 0], [.9, .6, 0, .4, .6, 1.6, 0], [0, .9, -1.65, 1.2, .9, .1, 0]]) + make('tent_b', tent(np.array([.36, .22, .15])), 22, dist=1.6, moss=.1, colliders=[[-.9, .6, 0, .4, .6, 1.6, 0], [.9, .6, 0, .4, .6, 1.6, 0], [0, .9, -1.65, 1.2, .9, .1, 0]])
    o += make('pavilion_teal', pavilion(TEAL, CREAM), 23, dist=2., moss=0, note='round arena tent, doorway faces +Z') + make('pavilion_red', pavilion(RED, OCHRE), 24, dist=2., moss=0, note='round arena tent, doorway faces +Z')
    o += make('palisade_4m', palisade(), 25, tile=4., colliders=[[0, 1.4, 0, 2., 1.5, .18, 0]]) + make('watch_tower', tower, 26, dist=2., platformY=5.05, colliders=[[sx * 1.4, 2.5, sz * 1.4, .18, 2.6, .18, 0] for sx in (-1, 1) for sz in (-1, 1)] + [[0, 5., 0, 1.55, .06, 1.55, 0]], ladder=dict(bottom=[0, 0, -2.4], top=[0, 5.05, -1.4])) + make('spiked_barrier', stakes, 27, colliders=[[0, .5, .05, 1.4, .5, .45, 0]])
    return o
@group
def boats(): return make('rowing_boat', boat, 31, moss=.3, dist=.8, note='bow points to +Z; waterline at y = 0.2', colliders=[[0, .3, 0, .75, .35, 2.1, 0]])
# ---------------------------------------------------------------- stones, ruins, crypt
RUNES = [[(0, 0, 0, 1), (0, .75, .45, .45), (0, .45, .45, .15)], [(0, 0, 0, 1), (0, 1, .5, .7), (0, .6, .5, .3)], [(-.3, 0, 0, 1), (0, 1, .3, 0), (-.17, .45, .17, .45)], [(0, 0, 0, 1), (-.35, .65, 0, 1), (0, 1, .35, .65), (-.35, .35, .35, .35)], [(-.3, 0, -.3, 1), (-.3, 1, .3, .5), (.3, .5, -.3, 0)], [(0, 0, .35, .5), (.35, .5, 0, 1), (0, 1, -.35, .5), (-.35, .5, 0, 0)]]
def standing(w, h, d, lean, sd, runes, mat='stone_plain', col=(.92, .94, .90), top=.6):
    def f(s):
        G_ = s.rock(mat, w, h, d, top, amp=.055 * w + .03, lean=lean, tint=np.array(col), yb=-.8, sd=sd, cap=.22)
        F = child(s, 'runes', (0, 0, 0)); pts = G_.reshape(-1, 3); fr = pts[pts[:, 2] > lean[1] * pts[:, 1] / h]
        def zat(x, y): q = np.sum((fr[:, :2] - [x, y]) ** 2, 1); i = np.argsort(q)[:4]; k = 1 / (q[i] + 1e-3); return float((fr[i, 2] * k).sum() / k.sum())
        sc = w * .30
        for i, r in enumerate(runes):
            y0 = h * .82 - (i + 1) * sc * 1.45
            for x0, a0, x1, a1 in RUNES[r]:
                A, B_ = V(x0 * sc, y0 + a0 * sc, 0), V(x1 * sc, y0 + a1 * sc, 0); m = s.seg(3, 1, 1)
                for j in range(m): p, q = A + (B_ - A) * j / m, A + (B_ - A) * (j + 1) / m; p[0] += lean[0] * p[1] / h; q[0] += lean[0] * q[1] / h; p[2], q[2] = zat(p[0], p[1]) + .004, zat(q[0], q[1]) + .004; F.beam(p, q, .038 * w + .008, .022, mat='rune_glow', seg=1, bevel=.004, tint=1.)
    return f
TILE['rune_glow'] = TILE['ember'] = 1.
def sarcophagus(s):
    T = 'castle_trim'; C = (.86, .88, .92); s.box(T, (0, .07, 0), (.62, .09, 1.24), bevel=.03, band='plain', tint=C); s.box(T, (0, .46, 0), (.50, .32, 1.10), bevel=.025, band='plain', tint=C)
    P = [(-.5, .74, -1.1), (-.5, .74, 1.1), (.5, .74, 1.1), (.5, .74, -1.1)]; s.sweep(T, P, [(0, -.10), (.03, -.07), (.03, -.04), (.07, .0), (.07, .05), (-.1, .05)], closed=True, tint=C); s.sweep(T, [(x, .16, z) for x, _, z in P], [(.10, 0), (.10, .03), (.04, .07), (.04, .10), (0, .13)], closed=True, tint=C)
    if s.lod < 2:
        for f, (hw, D, n) in enumerate(((1.1, .5, 4), (.5, 1.1, 2), (1.1, .5, 4), (.5, 1.1, 2))):
            with s.push((0, 0, 0), RY(f * np.pi / 2 + np.pi / 2)):
                for i in range(n): w = 2 * hw / n * .72; cx = -hw + 2 * hw * (i + .5) / n; s.sweep(T, arch_pts(w, .24, .50, 1., s.seg(5, 3, 2), cx), [(.02, D - .01), (.02, D + .005), (0, D + .035), (-.025, D + .035), (-.035, D)], up=Z, cap=False, tint=C)
    F = child(s, 'lid', (0, .79, 0)); F.box(T, (0, .05, 0), (.60, .05, 1.21), bevel=.025, band='plain', tint=C); q = lambda y, a, b: [(a * sx, y, b * sz) for sx in (-1, 1) for sz in (-1, 1)]; lo, hi = q(.10, .54, 1.15), q(.26, .20, .92); F.hexa(T, [lo[0], lo[1], hi[0], hi[1], lo[2], lo[3], hi[2], hi[3]], bevel=.03, band='plain', tint=C)
    F.box(T, (0, .285, -.05), (.045, .03, .78), bevel=.015, band='plain', tint=C); F.box(T, (0, .285, .33), (.17, .03, .045), bevel=.015, band='plain', tint=C)
def pillar(broken=None):
    def f(s):
        H = 4.; T = 'castle_trim'; C = np.array([.84, .86, .90]); top = H if broken is None else broken
        s.box(T, (0, .12, 0), (.52, .14, .52), bevel=.03, band='plain', tint=C); s.lathe(T, [(.50, .25), (.50, .33), (.44, .38), (.40, .40), (.42, .46), (.36, .52)], 8, a0=np.pi / 8, a1=np.pi / 8 + 2 * np.pi, tint=C)
        n = s.seg(5, 3, 1); y = np.linspace(.52, min(top, H - .75), n + 1)
        for i in range(n):
            j = s.rng.uniform(-.006, .006, 2); ln = i == n - 1 and broken
            if ln: q = np.linspace(0, 2 * np.pi, 17); g = np.array([[(.34 * math.sin(a), y[i], .34 * math.cos(a)), (.34 * math.sin(a), y[i + 1] + (fbm(np.array([[math.sin(a), 0, math.cos(a)]]), 1.4, 7)[0] - .5) * .9, .34 * math.cos(a))] for a in q]); s.grid(T, g, tint=C, closed=True); s.fan(T, g[:-1, 1], (0, 1, 0), C * .8)
            else: s.lathe(T, [(.33, y[i]), (.345, y[i] + .012), (.345, y[i + 1] - .012), (.33, y[i + 1])], 8, (j[0], 0, j[1]), a0=np.pi / 8, a1=np.pi / 8 + 2 * np.pi, tint=C * s.var(.08))
        if s.lod < 2:
            for k in range(4):
                a = k * np.pi / 2; h1 = (H - .75 if broken is None else broken * .72); s.lathe(T, [(.075, .5), (.075, h1)], 8, (.335 * math.sin(a), 0, .335 * math.cos(a)), tint=C, smooth=True)
        if broken is None: s.lathe(T, [(.36, H - .75), (.42, H - .72), (.42, H - .68), (.37, H - .64), (.38, H - .5), (.50, H - .26), (.55, H - .22), (.55, H - .16)], 8, a0=np.pi / 8, a1=np.pi / 8 + 2 * np.pi, tint=C); s.box(T, (0, H - .08, 0), (.58, .085, .58), bevel=.025, band='plain', tint=C)
    return f
def crypt_door(s):
    w, h = 1.8, 2.7; ys = h - apex(w, 0, .8); C = (.84, .86, .9); o = arch_pts(w, 0, ys, .8, s.seg(8, 5, 3)); s.sweep('castle_trim', o, [(0, .0), (0, .10), (-.06, .16), (-.04, .22), (-.12, .30), (-.24, .32), (-.24, 0)], up=Z, tint=C, cap=False); s.voussoirs(w + .46, ys, (.8 * w + .23) / (w + .46), .30, 0, .36, 6); s.jamb(w / 2 + .23, 0, ys, 0, .36); s.box('castle_trim', (0, -.05, .22), (w / 2 + .5, .08, .30), bevel=.02, band='plain', tint=C)
    F = child(s, 'slab', (-w / 2, 0, .02)); q = o - [-w / 2, 0, 0] if False else o + [w / 2, 0, 0]; F.glass('stone_plain', q, .07, np.array(C) * .9); F.fan('stone_plain', q + [0, 0, -.07], (0, 0, -1), C); c = w / 2
    F.sweep('castle_trim', o * [.84, .92, 1] + [c, .08, 0], [(.03, .06), (.03, .08), (0, .11), (-.05, .11), (-.07, .06)], up=Z, cap=False, tint=C); a = np.linspace(0, 2 * np.pi, F.seg(20, 12, 8) + 1)[:-1]; F.sweep('castle_trim', np.stack([c + .42 * np.sin(a), 1.5 + .42 * np.cos(a), 0 * a], -1), [(.03, .06), (.03, .10), (-.03, .10), (-.03, .06)], closed=True, up=Z, tint=C)
    with F.push((c, 1.28, .08), np.diag([1, 1, .35])): F.lathe('castle_trim', [(.24, 0), (.23, .05), (.16, .14), (.13, .30), (.08, .37), (0, .39)], 14, tint=C)
    R_ = child(s, 'runes', (0, 0, 0))
    for i in range(7):
        an = -1.05 + i * .35; p = V(.57 * math.sin(an), 1.5 + .57 * math.cos(an), .095)
        for x0, a0, x1, a1 in RUNES[i % 6]: r = rotm(Z, -an); R_.beam(p + r @ V(x0 * .13, a0 * .13 - .06, 0), p + r @ V(x1 * .13, a1 * .13 - .06, 0), .016, .012, mat='rune_glow', seg=1, bevel=0)
def grave(kind):
    def f(s):
        C = np.array([.80, .82, .80]) * s.var(.05); T = 'castle_trim'
        with s.push((0, 0, 0), rotm((1, 0, 0), s.rng.uniform(-.09, .05)) @ rotm(Z, s.rng.uniform(-.06, .06))):
            if kind < 2:
                w = .62; o = arch_pts(w, -.35, .62, 1. if kind else .62, s.seg(7, 4, 2)); s.glass('stone_plain', o, .07, C); s.fan('stone_plain', o + [0, 0, -.07], (0, 0, -1), C); s.sweep(T, o, [(-.0, .07), (.0, .07)], up=Z) if False else s.sweep(T, o, [(.0, .062), (-.012, .05), (-.012, -.05), (.0, -.07)], up=Z, tint=C, cap=False); s.sweep(T, o * [.82, .90, 1], [(.02, .06), (.02, .075), (0, .085), (-.02, .075), (-.02, .06)], up=Z, tint=C, cap=False)
            else:
                s.box(T, (0, .05, 0), (.34, .14, .24), bevel=.03, band='plain', tint=C); s.box(T, (0, .62, 0), (.085, .56, .07), bevel=.018, band='plain', tint=C); s.box(T, (0, .84, 0), (.30, .08, .065), bevel=.018, band='plain', tint=C); a = np.linspace(0, 2 * np.pi, s.seg(18, 10, 6) + 1)[:-1]; s.sweep(T, np.stack([.215 * np.sin(a), .84 + .215 * np.cos(a), 0 * a], -1), [(.028, -.035), (.028, .035), (-.028, .035), (-.028, -.035), (.028, -.035)], closed=True, up=Z, tint=C)
        if s.lod == 0: s.rock('cliff_none', 1, 1, 1) if False else None
    return f
def ruin_wall(L=5., ends=(.35, .9), h=3.4, window=False, t=.7, sd=1):
    """Broken wall: stepped courses of loose blocks, thinning towards the ends."""
    def f(s):
        r = np.random.default_rng(sd); M_ = 'castle_trim'; C = np.array([1.05, 1.06, 1.0]); c = .42 if s.lod == 0 else .84 if s.lod == 1 else 1.4; prof = lambda x: h * (ends[0] + (ends[1] - ends[0]) * (x / L + .5)) * (.75 + .5 * noise(np.array([[x * .9, 0, sd]]), 1., sd)[0]); y = -.6; row = 0
        while y < h * 1.25:
            x = -L / 2 + r.uniform(0, .3)
            while x < L / 2:
                bl = r.uniform(.55, 1.05) * (1 if s.lod == 0 else 1.8 if s.lod == 1 else 2.6); x1 = min(x + bl, L / 2 + r.uniform(-.1, .1)); cx = (x + x1) / 2
                hole = window and abs(cx) < .62 and .95 < y + c / 2 < 2.55
                if y + c * .6 < prof(cx) and x1 - x > .15 and not hole: j = .012 if s.lod == 0 else 0; g = r.uniform(-.03, .03, 2) * (s.lod < 2); s.hexa(M_, [[X, Y, Z_] for X in (x + .008, x1 - .008) for Y in (y + .006, y + c - .006) for Z_ in (-t / 2 + g[0], t / 2 + g[1])] + r.uniform(-j, j, (8, 3)), bevel=.035, band='plain', tint=C * (1 + r.uniform(-.13, .13)))
                x = x1
            y += c; row += 1
        if s.lod < 2:    # fallen stones
            for i in range(9 if s.lod == 0 else 4): sz = r.uniform(.12, .30); s.box(M_, (r.uniform(-L / 2, L / 2), sz * .35, r.choice([-1, 1]) * r.uniform(.5, 1.3)), (sz * 1.3, sz * .7, sz), R=RY(r.random() * 3) @ rotm((1, 0, .4), r.uniform(-.35, .35)), bevel=.04, jit=.03, band='plain', tint=C * (1 + r.uniform(-.13, .13)))
    return f
def elven_arch(s):
    """Slender pointed arch of pale stone, one shoulder broken."""
    w, ys = 3.4, 3.1; T = 'stone_plain'; C = np.array([1.45, 1.46, 1.38])
    for sg in (-1, 1):
        s.box(T, (sg * (w / 2 + .28), -.05, 0), (.48, .35, .48), bevel=.05, jit=.01, tint=C); s.box(T, (sg * (w / 2 + .28), .38, 0), (.38, .09, .38), bevel=.04, tint=C); n = s.seg(5, 3, 1)
        for i in range(n): y0, y1 = .47 + (ys - .75) * i / n, .47 + (ys - .75) * (i + 1) / n; s.lathe(T, [(.24, y0), (.262, y0 + .015), (.262 - .008 * i, y1 - .015), (.24, y1)], s.seg(14, 9, 6), (sg * (w / 2 + .28) + s.rng.uniform(-.01, .01), 0, s.rng.uniform(-.01, .01)), tint=C * s.var(.06), smooth=False)
        s.lathe(T, [(.25, ys - .28), (.30, ys - .24), (.27, ys - .18), (.40, ys - .04), (.42, ys), (0, ys)], s.seg(14, 9, 6), (sg * (w / 2 + .28), 0, 0), tint=C)
    R = w * 1.05; c = R - w / 2; a1 = math.acos(c / R); m = 7
    for sg in (-1, 1):
        for i in range(m if sg < 0 else 4):
            a, b = a1 * i / m + .003, a1 * (i + 1) / m - .003; C8 = []
            for x in (0, 1):
                for y in (a, b):
                    for z in (-.27, .27): r = R + ((1 - x) if sg < 0 else x) * .5; C8.append([sg * -(c - r * math.cos(y)), ys + r * math.sin(y), z])
            s.hexa(T, C8, bevel=.03, tint=C * s.var(.08))
    if s.lod < 2: [s.box(T, (.9 + .5 * i, .14, .5 - .45 * i), (.26, .2, .27), R=RY(.5 + i) @ rotm((1, 0, 0), .3), bevel=.04, jit=.02, tint=C * s.var(.1)) for i in range(3)]
def elven_column(h, broken):
    def f(s):
        T = 'stone_plain'; C = np.array([1.45, 1.46, 1.38]); s.box(T, (0, -.02, 0), (.55, .26, .55), bevel=.05, jit=.01, tint=C); s.lathe(T, [(.46, .24), (.48, .30), (.42, .37), (.36, .42)], s.seg(18, 10, 7), tint=C, smooth=True); n = s.seg(6, 3, 1)
        for i in range(n):
            y0, y1 = .42 + (h - .42) * i / n, .42 + (h - .42) * (i + 1) / n; r = .33 - .05 * i / n; q = np.linspace(0, 2 * np.pi, s.seg(25, 13, 8)); fl = 1 - .05 * (np.arange(len(q)) % 2) * (s.lod == 0); tp = y1 - .01 if not (broken and i == n - 1) else y1 + (fbm(np.stack([np.sin(q), 0 * q, np.cos(q)], -1), 1.3, 3) - .5) * 1.1; g = np.stack([np.stack([r * fl * np.sin(q), 0 * q + y0, r * fl * np.cos(q)], -1), np.stack([(r - .008) * fl * np.sin(q), 0 * q + tp, (r - .008) * fl * np.cos(q)], -1)], 1) + np.r_[s.rng.uniform(-.012, .012), 0, s.rng.uniform(-.012, .012)]; s.grid(T, g, tint=C * s.var(.07), closed=True); s.fan(T, g[:-1, 1], (0, 1, 0), C * .85)
        if not broken: s.lathe(T, [(.29, h), (.35, h + .04), (.31, h + .1), (.48, h + .34), (.50, h + .38), (0, h + .38)], s.seg(18, 10, 7), tint=C, smooth=True); s.box(T, (0, h + .45, 0), (.55, .08, .55), bevel=.03, tint=C)
    return f
@group
def stones():
    o = []; n = 'child node `runes` (material rune_glow, emissive) holds the carved runes: animate its emissiveIntensity or hide it'
    for i, (w, h, d, ln, r) in enumerate(((1.0, 2.9, .55, (.12, -.05), (0, 3, 1, 4)), (1.25, 2.2, .6, (-.10, .04), (2, 5, 0)), (.85, 3.5, .6, (.05, .10), (1, 4, 2, 5, 3)), (1.15, 1.35, .7, (.16, .02), (5,)))): o += make('standing_stone_' + 'abcd'[i], standing(w, h, d, ln, 40 + i * 7, r), 41 + i, dist=1., moss=.75, note=n, colliders=[[0, h / 2, 0, w / 2, h / 2, d / 2, 0]])
    o += [*make('ruin_wall_a', ruin_wall(5., (.35, .95), sd=3), 51, moss=.8, colliders=[[-1.2, .8, 0, 1.3, .9, .36, 0], [1.3, 1.4, 0, 1.2, 1.5, .36, 0]]), *make('ruin_wall_b', ruin_wall(5.4, (.85, .7), 3.6, True, sd=8), 52, moss=.8, colliders=[[0, .5, 0, 2.7, .5, .36, 0], [-1.7, 1.7, 0, 1., 1.3, .36, 0], [1.7, 1.5, 0, 1., 1.1, .36, 0]]), *make('ruin_wall_c', ruin_wall(3.2, (.3, .42), sd=14), 53, moss=.85, colliders=[[0, .55, 0, 1.6, .6, .36, 0]])]
    o += make('elven_arch', elven_arch, 54, moss=.55, colliders=[[-1.98, 1.6, 0, .4, 1.7, .4, 0], [1.98, 1.6, 0, .4, 1.7, .4, 0]]) + make('elven_column', elven_column(4., False), 55, moss=.5, colliders=[[0, 2.2, 0, .4, 2.3, .4, 0]]) + make('elven_column_broken', elven_column(2.1, True), 56, moss=.6, colliders=[[0, 1.1, 0, .4, 1.2, .4, 0]])
    return o
@group
def crypt():
    o = make('sarcophagus', sarcophagus, 61, moss=.15, note='child node `lid` (pivot at its centre underside) can slide', colliders=[[0, .5, 0, .62, .52, 1.24, 0]]) + make('crypt_pillar', pillar(), 62, moss=.15, height=4., note='octagonal, 4.0 m high, scale y for other ceilings', colliders=[[0, 2, 0, .42, 2, .42, 0]]) + make('crypt_pillar_broken', pillar(1.9), 63, moss=.2, colliders=[[0, .95, 0, .42, .95, .42, 0]])
    o += make('crypt_door', crypt_door, 64, moss=.3, opening=[1.8, 2.7], note='wall module, back on z = 0; child `slab` (stone leaf) hinges on its left edge, child `runes` glows') + make('gravestone_a', grave(0), 65, moss=.7, dist=.8, colliders=[[0, .45, 0, .32, .5, .1, 0]]) + make('gravestone_b', grave(1), 66, moss=.7, dist=.8, colliders=[[0, .55, 0, .32, .6, .1, 0]]) + make('gravestone_cross', grave(2), 67, moss=.7, dist=.8, colliders=[[0, .55, 0, .3, .6, .12, 0]])
    return o
if __name__ == '__main__':
    p = H_ + '/meta/props.json'; M = json.load(open(p)) if os.path.exists(p) else {}
    for g in sys.argv[2:] or G: save(S + f'rawglb/props_{g}.glb', G[g]())
    M.update(META); json.dump(M, open(p, 'w'))
