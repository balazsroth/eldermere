"""Eldermere castle detail modules. python -I castle.py <scratch-root> [group...] -> rawglb/castle_<group>.glb and meta/castle.json
Wall modules: origin on the wall plane, bottom centre, facing +Z. Rings and roofs: origin on the tower axis."""
import sys, os, json, math
import numpy as np
S = sys.argv[1] + '/'; H_ = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [H_]
from arch import *
import glb
Z = np.array([0, 0, 1.]); META = {}
SLATE = np.array([1.02, 1., .98])
def arch_pts(w, y0, ys, k=1., n=10, cx=0.):
    """Pointed arch outline from the left foot over the apex to the right foot. Radius = k * w."""
    R = k * w; c = R - w / 2; a1 = math.acos(c / R); L = [(-w / 2, y0)] + [(c - R * math.cos(a), ys + R * math.sin(a)) for a in np.linspace(0, a1, n + 1)]
    if y0 >= ys - 1e-6: L = L[1:]
    return np.array([(x + cx, y, 0) for x, y in L] + [(cx - x, y, 0) for x, y in L[-2::-1]])
apex = lambda w, ys, k=1.: ys + math.sqrt((k * w) ** 2 - (k * w - w / 2) ** 2)
class Castle(Builder):
    def seg(s, a, b, c): return [a, b, c][min(s.lod, 2)]
    def glass(s, mat, pts, z, tint=1.):
        P = np.array(pts)[:, :2]; c = P.mean(0); Q = np.vstack([P, c]); n = len(P); s.add(mat, np.c_[Q, np.full(n + 1, z)], [(0, 0, 1)] * (n + 1), Q * [1, -1], [(n, (i + 1) % n, i) for i in range(n)], tint)
    def bar(s, pts, z0, w=.06, d=.13, closed=False, mat='castle_trim', tint=1.05):
        """Chamfered tracery bar along a path in the wall plane."""
        pr = [(w, z0), (w, z0 + d * .4), (w * .35, z0 + d), (-w * .35, z0 + d), (-w, z0 + d * .4), (-w, z0)] if s.lod < 2 else [(w, z0), (0, z0 + d), (-w, z0)]
        s.sweep(mat, pts, pr, up=Z, closed=closed, band=None, tint=tint, cap=False)
    def voussoirs(s, w, ys, k, t, z0, z1, n, ends=True, mat='castle_trim', gap=.006, cx=0., proud=.02, key=True):
        """Ring of separate wedge blocks around a pointed arch of clear width w."""
        R = k * w; c = R - w / 2; a1 = math.acos(c / R)
        for sg in (-1, 1):
            m = n if s.lod < 2 else max(2, n // 3); e = np.linspace(0, a1, m + 1)
            for i in range(m):
                a, b = e[i] + gap / R, e[i + 1] - gap / R; o = t * (1 + (s.rng.uniform(-.10, .12) if s.lod == 0 else 0)); pz = z1 + (s.rng.uniform(0, proud) if s.lod == 0 else 0)
                P = {}
                for ia, an in enumerate((a, b)):
                    for ir, r in enumerate((R, R + o)): P[(ia, ir)] = np.array([cx + sg * (-(c - r * math.cos(an))), ys + r * math.sin(an)])
                C = []
                for x in (0, 1):       # x index = radial (outside -> inside mirrored so the hexahedron keeps its handedness)
                    for y in (0, 1):
                        for z in (0, 1): ir = (1 - x) if sg < 0 else x; C.append([*P[(y, ir)], (z0, pz)[z]])
                s.hexa(mat, C, bevel=.022, band='plain', tint=s.var(.13), skip=('z-',))
        if key:
            ya = apex(w, ys, k); s.box(mat, (cx, ya + t * .62, (z0 + z1) / 2 + .03), (t * .36, t * .66, (z1 - z0) / 2 + .03), bevel=.03, band='plain', tint=s.var(.08)) if s.lod < 2 else None
    def jamb(s, x, y0, y1, z0, z1, c=.36, mat='castle_trim'):
        """Alternating long and short stones beside an opening, both sides."""
        n = max(1, round((y1 - y0) / c)); c = (y1 - y0) / n
        if s.lod == 2: return [s.box(mat, (sg * (x + .16), (y0 + y1) / 2, (z0 + z1) / 2), (.16, (y1 - y0) / 2, (z1 - z0) / 2), band='plain', skip=('z-', 'y-')) for sg in (-1, 1)]
        for sg in (-1, 1):
            for i in range(n): w = (.44 if i % 2 else .27) + s.rng.uniform(-.03, .03); s.box(mat, (sg * (x + w / 2), y0 + c * (i + .5), (z0 + z1) / 2), (w / 2, c / 2 - .005, (z1 - z0) / 2 + s.rng.uniform(0, .014)), bevel=.02, jit=.004, band='plain', tint=s.var(.14), skip=('z-',))
    def capital(s, c, r=.10, h=.24, tint=1.08): s.lathe('castle_trim', [(r, 0), (r * 1.25, h * .05), (r * 1.25, h * .13), (r * .98, h * .18), (r * 1.05, h * .4), (r * 1.55, h * .72), (r * 1.72, h * .78), (r * 1.72, h), (0, h)], s.seg(12, 8, 6), c, band=None, tint=tint)
    def base(s, c, r=.10, h=.2, tint=1.): s.lathe('castle_trim', [(r * 1.75, -.3), (r * 1.75, h * .35), (r * 1.6, h * .45), (r * 1.6, h * .6), (r * 1.2, h * .72), (r * 1.3, h * .85), (r, h)], s.seg(12, 8, 6), c, tint=tint)
    def shaft(s, c, r, h, tint=1.06): s.lathe('castle_trim', [(r, 0), (r, h)], s.seg(12, 8, 6), c, tint=tint, smooth=True)
    def finial(s, c, k=1., mat='castle_trim', tint=1.05, a=True):
        """Stone fleuron: collar, stalk, four leaves, bud."""
        c = np.array(c, float); s.lathe(mat, np.array([(.085, -.05), (.10, .0), (.10, .05), (.055, .09), (.045, .26), (.12, .32), (.13, .36), (.05, .42), (.04, .50), (.085, .57), (.07, .66), (0, .78)]) * k, s.seg(10, 7, 5), c, tint=tint, smooth=True)
        if s.lod < 2:
            for i in range(4):
                with s.push(c, RY(i * np.pi / 2 + .785)): s.hexa(mat, np.array([[-.05, .27, .02], [-.035, .24, .19], [-.05, .34, .02], [-.03, .33, .21], [.05, .27, .02], [.035, .24, .19], [.05, .34, .02], [.03, .33, .21]]) * k, bevel=.012 * k, tint=tint)
    def console(s, x, y0, w, h, d, z=0., mat='castle_trim', tint=None):
        """Three-stage rounded corbel; y0 = bottom, projects d at the top."""
        pts = [(0, 0)]
        for i in range(3):
            y1, zz0, zz1 = h * i / 3, d * i / 3, d * (i + 1) / 3
            for a in np.linspace(0, np.pi / 2, s.seg(5, 3, 2)): pts.append((zz0 + (zz1 - zz0) * math.sin(a) * 1., y1 + h / 3 * .72 * (1 - math.cos(a))))
            pts.append((zz1, y1 + h / 3 * .985))
        pts += [(0, h)]; tint = s.var(.12) if tint is None else tint; s.sweep(mat, [(x - w / 2, y0, z), (x + w / 2, y0, z)], pts[:-1] + [(d, h), (0, h)], tint=tint)
    def archlet(s, x0, x1, ys, yt, z0, z1, a0=0., a1=1., mat='castle_trim', rise=None, tint=1.):
        """Lintel with a pointed arch cut between two corbels; a0..a1 selects a part for tiling ends."""
        w = x1 - x0; r = rise or w * .5; n = s.seg(8, 4, 2); u = np.linspace(a0, a1, max(1, int(n * (a1 - a0))) + 1); x = x0 + w * u; y = ys + r * (1 - np.abs(2 * u - 1) ** 1.9) ** .72; P, N, U, I = [], [], [], []; T = TILE[mat]; b0, b1 = BAND['plain']
        for i in range(len(u)): P += [(x[i], y[i], z1), (x[i], yt, z1)]; N += [Z, Z]; U += [(x[i] / T, b1 - (y[i] - ys) / T * .5), (x[i] / T, b1 - (yt - ys) / T * .5)]
        I = [t for i in range(len(u) - 1) for t in ((2 * i, 2 * i + 2, 2 * i + 3), (2 * i, 2 * i + 3, 2 * i + 1))]; s.add(mat, P, N, U, I, tint)
        for i in range(len(u) - 1):
            nn = nrm(np.array([[y[i + 1] - y[i], -(x[i + 1] - x[i]), 0]]))[0]; s.add(mat, [(x[i], y[i], z1), (x[i + 1], y[i + 1], z1), (x[i + 1], y[i + 1], z0), (x[i], y[i], z0)], [nn] * 4, [(x[i] / T, .8), (x[i + 1] / T, .8), (x[i + 1] / T, .95), (x[i] / T, .95)], [(0, 2, 1), (0, 3, 2)], np.array(tint) * .8)
    # ------------------------------------------------------------ strips that tile along x (also wrapped into rings)
    def corbels(s, L, n, y1=0., h=1.15, d=.55, ends=.5):
        p = L / n; w = min(.34, p * .42)
        for i in range(n):
            x = -L / 2 + p * (i + .5); s.console(x, y1 - .30 - h, w, h, d - .03)
            for a, b, x0 in (((.5, 1., x - p),) if False else ((.0, .5, x), (.5, 1., x - p))): s.archlet(x0, x0 + p, y1 - .30 - .36, y1 - .28, 0, d - .06, a, b, tint=s.var(.05), rise=.29)
        s.sweep('castle_trim', [(-L / 2, y1, 0), (L / 2, y1, 0)] if s.lod else [(x, y1, 0) for x in np.linspace(-L / 2, L / 2, n * 2 + 1)], [(d - .06, -.30), (d - .02, -.27), (d - .02, -.22), (d + .07, -.14), (d + .07, -.05), (d + .01, 0), (0, 0)], band=None, cap=False)
    def parapet(s, L, n, z0=.12, z1=.55, y0=0., hp=1.1, hm=.9, mer=.6, slit=True, mat='castle_trim'):
        """n merlons over length L; every block is separate stone with worn edges."""
        p = L / n; zc, hz = (z0 + z1) / 2, (z1 - z0) / 2; l = s.lod
        if l == 2: s.box(mat, (0, y0 + hp / 2, zc), (L / 2, hp / 2, hz), band='three', skip=('y-', 'x-', 'x+')) if n < 4 else [s.box(mat, (-L / 2 + p * (i + .5), y0 + hp / 2, zc), (p / 2, hp / 2, hz), band='three', skip=('y-', 'x-', 'x+')) for i in range(n)]
        else:
            nc = 3 if l == 0 else 1; ch = (hp - .12) / nc
            for r in range(nc):
                m = max(1, round(p / (.72 if l == 0 else 2))) ; q = p / m; off = q / 2 if r % 2 else 0
                for i in range(n * m):
                    a, b = -L / 2 + q * i + off, -L / 2 + q * (i + 1) + off; g = s.rng.uniform(-.0, .02, 2)
                    s.hexa(mat, [[x, y, z] for x in (a + .003, b - .003) for y in (y0 + ch * r + .003, y0 + ch * (r + 1) - .003) for z in (z0 - g[0], z1 + g[1])], bevel=.02, band='three' if l else 'plain', tint=s.var(.13), skip=() if r else ('y-',))
        for i in range(n):
            x = -L / 2 + p * (i + .5); mw = p * mer; cw = p - mw; y = y0 + hp; yb = y - .12
            if l == 2: s.box(mat, (x, y + hm / 2, zc), (mw / 2, hm / 2, hz), band='three', skip=('y-',)); continue
            for a, w_ in ((x - p / 2, cw / 2), (x + p / 2 - cw / 2, cw / 2)):    # embrasure sill, sloping outwards
                s.hexa(mat, [[a, yb, z0 - .05], [a, yb, z1 + .07], [a, y + .02, z0 - .05], [a, y - .05, z1 + .07], [a + w_, yb, z0 - .05], [a + w_, yb, z1 + .07], [a + w_, y + .02, z0 - .05], [a + w_, y - .05, z1 + .07]], bevel=.0, band='thin', tint=.95, skip=('x-', 'x+'))
            rows = 4 if l == 0 else 1; ch = (hm + .12 - .14) / rows
            for r in range(rows):
                yy = yb + ch * r; sl = .055 if slit and l == 0 and r in (1, 2) else 0
                cuts = [(-mw / 2, -sl), (sl, mw / 2)] if sl else ([(-mw / 2, mw * (.12 if r else -.14)), (mw * (.12 if r else -.14), mw / 2)] if l == 0 else [(-mw / 2, mw / 2)])
                for a, b in cuts: g = s.rng.uniform(0, .02, 2) * (l == 0); s.hexa(mat, [[X, Y, Z_] for X in (x + a + .003, x + b - .003) for Y in (yy + .003, yy + ch - .003) for Z_ in (z0 - g[0], z1 + g[1])], bevel=.022, band='three' if l else 'plain', tint=s.var(.14), skip=('y-',) if r == 0 else ())
            yt = y + hm - .14; e = .07      # saddle coping with drip
            s.hexa(mat, [[x + a * (mw / 2 + e), Y, Z_] for a in (-1, 1) for Y in (yt, yt + .09) for Z_ in (z0 - e, z1 + e)], bevel=.018, band='thin', tint=s.var(.08))
            q = [[x + a * (mw / 2 + e - .01 - .10 * t), yt + .09 + .13 * t, zc + b * (hz + e - .01 - (hz * .8) * t)] for a in (-1, 1) for t in (0, 1) for b in (-1, 1)]; s.hexa(mat, q, bevel=.015, band='thin', tint=s.var(.08), skip=('y-',))
    def wrap(s, R):
        """Bends everything built along x around the y axis: x -> angle, z -> radius offset."""
        for a in s.m.values():
            for i, p in enumerate(a['p']):
                th = p[:, 0] / R[1]; r = R[0] + p[:, 2]; c, sn = np.cos(th), np.sin(th); n = a['n'][i]; a['p'][i] = np.stack([r * sn, p[:, 1], r * c], -1); a['n'][i] = np.stack([n[:, 0] * c + n[:, 2] * sn, n[:, 1], -n[:, 0] * sn + n[:, 2] * c], -1)
    # ------------------------------------------------------------ windows
    def tracery(s, w, y0, ys, z, k=1., level=2, bw=.06):
        """Two lancets and a foiled circle under a pointed arch of clear width w."""
        m = w / 2; k2 = 1.; ysl = ys - w * .10; n = s.seg(8, 4, 2)
        s.bar([(0, y0, 0), (0, ysl, 0)], z, bw * 1.15, .15)
        for sg in (-1, 1): s.bar(arch_pts(m, ysl, ysl, k2, n, sg * m / 2), z, bw, .13); 
        R = k * w; cx = R - w / 2; Rl = k2 * m; lo, hi = ysl + .1, apex(w, ys, k)
        f = lambda y: (R - math.hypot(cx, y - ys)) - (math.hypot(Rl, y - ysl) - Rl)   # lancet arcs of both sides are centred on x = 0
        # distance from (0, y) to the inner lancet arcs, whose centres lie at x = +-(m/2 - (Rl - m/2)) + ...
        c1 = m / 2 + (Rl - m / 2); g = lambda y: math.hypot(c1, y - ysl) - Rl if y > ysl else 0
        for _ in range(40):
            mid = (lo + hi) / 2
            if (R - math.hypot(cx, mid - ys)) - g(mid) > 0: lo = mid
            else: hi = mid
        yc, r = lo, max(.12, g(lo) - bw * .3); a = np.linspace(0, 2 * np.pi, s.seg(28, 14, 8) + 1)[:-1]; s.bar(np.stack([r * np.sin(a), yc + r * np.cos(a), 0 * a], -1), z, bw, .13, closed=True)
        if s.lod < 2:
            nf = 4 if level > 1 else 3; rf = r * (.52 if nf == 4 else .56); d = r * .98 - rf
            for i in range(nf):
                th = i * 2 * np.pi / nf + (np.pi / 4 if nf == 4 else 0); xt = np.pi / 2 + np.pi / nf - math.acos(min(1, d * math.sin(np.pi / nf) / rf)); ph = th + np.linspace(-xt, xt, s.seg(11, 6, 4)); s.bar(np.stack([d * math.sin(th) + rf * np.sin(ph), yc + d * math.cos(th) + rf * np.cos(ph), 0 * ph], -1), z, bw * .55, .09)
            for sg in (-1, 1):   # trefoil cusps in the lancet heads
                s.trefoil(sg * m / 2, ysl + m * .10, m * .5 - bw * .3, z, bw * .5, .085)
    def trefoil(s, cx, cy, q, z, w, d):
        """Three-lobed inner arch of half width q, springing at cy."""
        r = .55 * q; n = s.seg(7, 4, 3); L = np.linspace(np.pi, 1.68, n); T = np.linspace(3.52, -.377, s.seg(9, 5, 4))
        s.bar(np.stack([cx + r * np.cos(T), cy + .75 * q + r * np.sin(T), 0 * T], -1), z, w, d)
        for sg in (-1, 1): s.bar(np.stack([cx + sg * -(-.45 * q + r * np.cos(L)), cy + r * np.sin(L), 0 * L], -1), z, w, d)
    def window(s, w, h, k=1., wall=.35, kind=2, mat='gothic_glass', hood=True, sill=True, transom=None, foot=0.):
        """w, h = clear opening. Glass sits in the recess, close to the wall plane."""
        rise = apex(w, 0, k); y0 = foot; ys = y0 + h - rise; n = s.seg(10, 5, 3); zg = .05; out = arch_pts(w, y0, ys, k, n)
        s.glass(mat, out, zg)
        pr = [(.0, zg), (.0, zg + .07), (-.05, zg + .10), (-.05, zg + .13), (-.02, zg + .155), (-.03, zg + .19), (-.10, zg + .21), (-.10, wall - .06), (-.13, wall - .02), (-.17, wall)] if s.lod == 0 else [(0, zg), (-.03, zg + .15), (-.10, zg + .2), (-.10, wall - .05), (-.17, wall)] if s.lod == 1 else [(0, zg), (-.17, wall)]
        s.sweep('castle_trim', out, pr, up=Z, tint=1.02, cap=False)
        if s.lod == 0 and w > 1.2:   # colonnettes in the recess
            for sg in (-1, 1): x = sg * (w / 2 + .045); s.shaft((x, y0 + .28, zg + .165), .045, ys - y0 - .42); s.base((x, y0 + .08, zg + .165), .05, .2); s.capital((x, ys - .16, zg + .165), .05, .17)
        s.voussoirs(w + .34, ys, (k * w + .17) / (w + .34), .30 if w > 1.2 else .22, 0, wall, max(4, round(w * 3.2)), key=w > 1.2); s.jamb(w / 2 + .17, y0 - .02, ys, 0, wall)
        if kind == 2: s.tracery(w, y0, ys, zg, k)
        elif kind == 1 and s.lod < 2:
            s.trefoil(0, ys + w * .1, w * .5, zg, .04, .10)
        if transom and s.lod < 2: s.bar([(-w / 2, y0 + transom, 0), (w / 2, y0 + transom, 0)], zg, .06, .13)
        if s.lod == 0 and w > 1.2:   # iron saddle bars
            for y in np.arange(y0 + .75, ys - .2, .75): s.box('iron', (0, y, zg + .03), (w / 2, .011, .011), bevel=0)
        if hood:
            o = w / 2 + .17 + (.33 if w > 1.2 else .25); W2 = 2 * o; kk = (k * w + o - w / 2) / W2; H = arch_pts(W2, ys - .12, ys, kk, n); s.sweep('castle_trim', H, [(.03, wall - .02), (.03, wall + .06), (-.03, wall + .13), (-.10, wall + .13), (-.14, wall + .04), (-.14, 0)], up=Z, band=None, tint=1.05)
            if s.lod < 2:
                for sg in (-1, 1): s.lathe('castle_trim', [(0, -.16), (.05, -.12), (.10, -.02), (.12, .06), (.14, .10), (.14, .16), (0, .17)], s.seg(10, 6, 5), (sg * (o + .05), ys - .24, wall + .02), tint=1.05)
            if w > 1.6: s.finial((0, apex(W2, ys, kk) + .10, wall * .62), .85)
        if sill: a = w / 2 + (.52 if w > 1.2 else .42); s.sweep('castle_trim', [(-a, y0, 0), (a, y0, 0)], [(0, -.42), (wall - .02, -.42), (wall + .02, -.36), (wall + .02, -.30), (wall + .15, -.20), (wall + .15, -.12), (wall + .11, -.10), (zg, .05), (0, .05)], band=None, tint=1.02)
        return apex(w + .34, ys, (k * w + .17) / (w + .34)) + .5
    def rose(s, r, wall=.38, petals=8):
        zg = .05; n = s.seg(40, 20, 12); C = lambda R, m=n: np.stack([-R * np.cos(np.linspace(0, 2 * np.pi, m + 1)[:-1]), r + .75 + R * np.sin(np.linspace(0, 2 * np.pi, m + 1)[:-1]), np.zeros(m)], -1); cy = r + .75; s.glass('gothic_glass', C(r), zg)
        s.sweep('castle_trim', C(r), [(0, zg), (0, zg + .08), (-.06, zg + .12), (-.03, zg + .17), (-.12, zg + .22), (-.12, wall - .07), (-.19, wall)] if s.lod < 2 else [(0, zg), (-.19, wall)], up=Z, closed=True, tint=1.03)
        m = 28 if s.lod < 2 else 12
        for i in range(m):
            a, b = 2 * np.pi * i / m + .003, 2 * np.pi * (i + 1) / m - .003; o = .36 + (s.rng.uniform(-.03, .05) if s.lod == 0 else 0); Cc = []
            for x in (1, 0):
                for y in (0, 1):
                    for z in (0, 1): an = (a, b)[y]; R = r + .19 + (0, o)[x]; Cc.append([-R * math.cos(an) * -1, cy + R * math.sin(an), (0, wall + (s.rng.uniform(0, .015) if s.lod == 0 else 0))[z]])
            s.hexa('castle_trim', Cc if np.cross(np.subtract(Cc[4], Cc[0]), np.subtract(Cc[2], Cc[0]))[2] > 0 else [Cc[j] for j in (4, 5, 6, 7, 0, 1, 2, 3)], bevel=.022, band='plain', tint=s.var(.13), skip=('z-',))
        s.sweep('castle_trim', C(r + .57), [(.03, wall - .02), (.03, wall + .07), (-.04, wall + .14), (-.11, wall + .14), (-.15, wall + .04), (-.15, 0)], up=Z, closed=True, band=None, tint=1.05); ri = r * .27; s.bar(C(ri, s.seg(20, 12, 8)), zg, .07, .16, closed=True); s.bar(C(r * .985), zg, .06, .12, closed=True)
        for i in range(petals):
            th = 2 * np.pi * i / petals; R_ = rotm(Z, -th)
            with s.push((0, cy, 0), R_):
                s.bar([(0, ri, 0), (0, r * .66, 0)], zg, .055, .15)
                if s.lod < 2: s.capital((0, r * .56, zg + .10), .045, .13)
            with s.push((0, cy, 0), rotm(Z, -th - np.pi / petals)):
                hw = r * .66 * math.sin(np.pi / petals); y = r * .66 * math.cos(np.pi / petals); ph = np.linspace(-np.pi / 2, np.pi / 2, s.seg(9, 5, 4)); s.bar(np.stack([hw * np.sin(ph), y + hw * 1.0 * np.cos(ph), 0 * ph], -1), zg, .05, .13)
                if s.lod < 2:
                    s.trefoil(0, y - hw * .35, hw * .92, zg, .03, .08)
            with s.push((0, cy, 0), rotm(Z, -th)):
                rr = r * .115; a = np.linspace(0, 2 * np.pi, s.seg(14, 8, 5) + 1)[:-1]; s.bar(np.stack([rr * np.sin(a), r * .845 + rr * np.cos(a), 0 * a], -1), zg, .035, .10, closed=True)
        if s.lod < 2:
            for i in range(4): th = i * np.pi / 2; ph = th + np.linspace(-1.95, 1.95, 9); rf = ri * .5; d = ri * .95 - rf; s.bar(np.stack([d * math.sin(th) + rf * np.sin(ph), cy + d * math.cos(th) + rf * np.cos(ph), 0 * ph], -1), zg, .035, .09)
        with s.push((0, cy, zg + .14), rotm((1, 0, 0), np.pi / 2)): s.lathe('castle_trim', [(.14, -.1), (.14, 0), (.09, .05), (0, .07)], s.seg(12, 8, 6))
    # ------------------------------------------------------------ roofs
    def lucarne(s, th, rad, y, w=1.1, h=1.5, back=1.6, glass='window_lit', mat='slate'):
        """Roof dormer with a pointed light, steep gable and iron point; `rad` is the distance of its face from the axis."""
        with s.push((0, y, 0), RY(th)):
            with s.push((0, 0, rad)):
                gw = w * .46; k = 1.; gh = h * .80; rise = apex(gw, 0, k); o = arch_pts(gw, .16, .16 + gh - rise, k, s.seg(5, 3, 2)); s.glass(glass, o, -.09); s.sweep('castle_trim', o, [(0, -.09), (0, .02), (-.05, .06), (-.13, .06), (-.13, -.12)], up=Z, tint=1.05, cap=False)
                g = h + w * .82; hw = w / 2      # face: strips around the light, gable on top
                F = [((-hw, 0), (-gw / 2, 0), (-gw / 2, h), (-hw, h)), ((gw / 2, 0), (hw, 0), (hw, h), (gw / 2, h)), ((-gw / 2, 0), (gw / 2, 0), (gw / 2, .16), (-gw / 2, .16))]
                T = TILE['ashlar']
                for q in F: s.add('ashlar', [(*a, 0) for a in q], [Z] * 4, np.array(q) / T * [1, -1], [(0, 1, 2), (0, 2, 3)], 1.)
                top = [(x, yv, 0) for x, yv, _ in o if yv >= .16 + gh - rise - 1e-6]; m = len(top); P = [(-hw, h, 0), (0, g, 0), (hw, h, 0)] + top; mid = m // 2; I = [(0, 3 + i, 3 + i + 1) for i in range(mid)] + [(0, 3 + mid, 1), (1, 3 + mid, 2)] + [(2, 3 + i, 3 + i + 1) for i in range(mid, m - 1)]
                P = np.array(P, float); I = [t if np.cross(P[t[1]] - P[t[0]], P[t[2]] - P[t[0]])[2] > 0 else t[::-1] for t in I]; s.add('ashlar', P, [Z] * len(P), P[:, :2] / T * [1, -1], I, 1.)
                for sg in (-1, 1): s.box('castle_trim', (sg * (hw - .06), h / 2, -.03), (.085, h / 2, .10), bevel=.02, band='plain', tint=1.02)
                s.box('castle_trim', (0, .06, .03), (hw + .10, .075, .13), bevel=.02, band='thin')
                for sg in (-1, 1): P = np.array([(sg * hw, 0, 0), (sg * hw, 0, -back), (sg * hw, h, -back), (sg * hw, h, 0)], float); s.add('slate', P, [(sg, 0, 0)] * 4, np.c_[P[:, 2], -P[:, 1]] / 3, [(0, 1, 2), (0, 2, 3)] if sg > 0 else [(0, 2, 1), (0, 3, 2)], SLATE * .8)
                oe, og = .16, .17; sl = (g - h) / hw; f = lambda sg: (lambda u, v: np.stack([sg * (hw + oe) * (1 - v), g + .05 - (hw + oe) * (1 - v) * sl, sg * ((u - .5) * (back + og)) * -1 + (og - back) / 2], -1))
                for sg in (-1, 1): s.shingles(mat, f(sg), back + og, math.hypot(hw + oe, (hw + oe) * sl), .24, .24, .022, SLATE)
                for sg in (-1, 1): s.hexa('castle_trim', [[sg * a, b + dy, zz] for a, b, dy in ((hw + oe - .02, g - (hw + oe) * sl, 0), ) for dy in (0,) for zz in (0, 0)] * 4, 0) if False else s.beam((sg * (hw + oe), g - (hw + oe) * sl - .06, og - .03), (0, g - .06, og - .03), .15, .06, out=Z, mat='timber', seg=1, tint=(.6, .55, .5))
                if s.lod < 2: s.box('iron', (0, g + .08, -back / 2 + og / 2), (.05, .045, (back + og) / 2), bevel=.012); s.lathe('iron', [(.05, 0), (.05, .06), (.02, .10), (.055, .18), (.02, .26), (.0, .62)], 7, (0, g + .1, og - .1))
    def cone(s, R, H, eaves=.0, mat='slate', course=.34, width=.36, dorm=((4, .16, 1.25, 1.7),), kick=.55, soff=True, nseg=None):
        """Steep conical roof. R = eaves radius at y = 0, slight bell-cast, wavering courses, lead cap."""
        def S_(u, v): th = u * 2 * np.pi; r = R * (1 - v) + .02; y = H * v; b = np.clip(1 - v / .16, 0, 1) ** 2; r = r + kick * b * .55; y = y - b * .0; wv = (noise(np.stack([np.sin(th) * R, y, np.cos(th) * R], -1), .5, 3) - .5) * .05 * (s.lod < 2); return np.stack([np.sin(th) * (r + wv), y, np.cos(th) * (r + wv)], -1)
        sl = math.hypot(R, H); s.shingles(mat, S_, 2 * np.pi * R, sl, course, width, .028, SLATE, cone=True, var=.17)
        top = S_(np.array([0.]), np.array([.965]))[0]; r = top[2] + .04; s.lathe('iron', [(r + .03, top[1] - .06), (r + .03, top[1] + .04), (r * .5, H * .985), (.11, H + .02), (.14, H + .06), (.14, H + .14), (0, H + .16)], s.seg(16, 10, 8), tint=(1.1, 1.15, 1.2))
        Re = float(S_(np.array([0.]), np.array([0.]))[0][2])
        if soff:
            s.lathe('planks', [(R - .75, -.02), (Re - .03, -.05)][::-1], s.seg(48, 24, 14), tint=(.45, .42, .4)); s.lathe('timber', [(Re - .07, -.14), (Re + .0, -.14), (Re + .0, .02)], s.seg(48, 24, 14), tint=(.6, .56, .52))
            if s.lod == 0:
                m = max(14, int(2 * np.pi * R / .75))
                for i in range(m):
                    with s.push(R=RY(2 * np.pi * i / m)): s.beam((0, -.10, R - .72), (0, -.13, Re - .1), .10, .14, out=(0, 1, 0), seg=1, tint=(.55, .5, .46))
        for n, v, w, h in dorm:
            y = H * v; rad = float(S_(np.array([0.]), np.array([v]))[0][2])
            for i in range(n): s.lucarne(2 * np.pi * (i + (.5 if v > .25 else 0)) / n, rad + .10, y, w, h, back=(h + w * .8) * R / H + .45)
        return Re
    def pyramid(s, a, H, mat='slate', course=.34, width=.36, dorm=(1, .14, 1.3, 1.8), kick=.5, cap=0.):
        """Square roof, half side `a` at the eaves; cap > 0 leaves a short ridge (pavilion roof) of that half length along x."""
        sl = math.hypot(a, H); tx = lambda v: v * cap
        for f in range(4):
            long_ = f % 2 == 0
            def S_(u, v, long_=long_):
                b = np.clip(1 - v / .16, 0, 1) ** 2 * kick * .5; hx = (a * (1 - v) + v * cap if long_ else a * (1 - v)) + b; d = (a * (1 - v) if long_ else a * (1 - v) + v * cap) + b; x = (u * 2 - 1) * hx; y = H * v; w = (noise(np.stack([x, y, 0 * x + f * 9], -1), .5) - .5) * .05 * (s.lod < 2); return np.stack([x, y, d + w], -1)
            with s.push(R=RY(f * np.pi / 2)):
                s.shingles(mat, S_, 2 * a, sl, course, width, .028, SLATE, cone=True, var=.17)
                n = s.seg(9, 4, 2); q = np.linspace(0, .985, n + 1); E_ = S_(np.ones(n + 1), q)
                for i in range(n): s.beam(E_[i] + [0, .02, 0], E_[i + 1] + [0, .02, 0], .20, .07, out=(1, .6, 1), mat='iron', seg=1, tint=(1.05, 1.1, 1.15), bevel=.02)
                e = a + kick * .5; s.box('timber', (0, -.07, e - .03), (e, .08, .03), bevel=.01, tint=(.6, .56, .52)); P = [(-e, -.04, e), (e, -.04, e), (a - .8, -.02, a - .8), (-a + .8, -.02, a - .8)]; s.add('planks', P, [(0, -1, 0)] * 4, np.array(P)[:, [0, 2]] / 1.2, [(0, 2, 1), (0, 3, 2)], (.45, .42, .4))
                if s.lod == 0:
                    m = int(2 * a / .75)
                    for i in range(m): x = -a + .3 + i * (2 * a - .6) / (m - 1); s.beam((x, -.10, a - .72), (x, -.13, e - .1), .10, .14, out=(0, 1, 0), seg=1, tint=(.55, .5, .46))
                if dorm and dorm[0]: 
                    for i in range(dorm[0]): v = dorm[1]; s.push(((i - (dorm[0] - 1) / 2) * 2.6, 0, 0)); s.lucarne(0, float(S_(np.array([.5]), np.array([v]))[0][2]) + .1, H * v, dorm[2], dorm[3], back=(dorm[3] + dorm[2] * .8) * a / H + .45); s.pop()
        if cap: s.box('iron', (0, H + .02, 0), (cap + .1, .08, .12), bevel=.03, tint=(1.05, 1.1, 1.15))
        else: s.lathe('iron', [(.28, H - .55), (.13, H - .05), (.16, H), (.16, H + .1), (0, H + .12)], s.seg(12, 8, 6), tint=(1.05, 1.1, 1.15))
    def vane(s, k=1., flag=True):
        """Iron roof finial with gilded ball and a bell-shaped vane; origin at the apex."""
        s.lathe('iron', np.array([(.16, -.12), (.17, .02), (.09, .10), (.055, .3), (.05, .55), (.10, .60), (.10, .66), (.045, .70), (.035, 1.9), (0, 2.5)]) * k, s.seg(10, 7, 5), smooth=True); a = np.linspace(-np.pi / 2, np.pi / 2, s.seg(9, 6, 4)); s.lathe('iron', np.stack([.19 * np.cos(a), 1.12 + .19 * np.sin(a)], -1) * k, s.seg(14, 9, 6), smooth=True, tint=(2.6, 1.9, .8))
        if flag:
            for i in range(4):
                with s.push(R=RY(i * np.pi / 2)): t = np.linspace(0, 1, s.seg(8, 5, 3)); s.sweep('iron', np.stack([.04 + .30 * np.sin(t * np.pi) * (1 - .3 * t), .72 + .30 * t * 1.0 - .12 * np.sin(t * 6), 0 * t], -1) * k, np.array([(-.014, -.014), (.014, -.014), (.014, .014), (-.014, .014), (-.014, -.014)]) * k, up=Z, cap=False)
            P = [(.05, 1.62), (.62, 1.58), (.55, 1.68), (.48, 1.84), (.44, 1.98), (.36, 2.06), (.24, 2.06), (.18, 1.98), (.05, 1.98)]; m = len(P)
            for sg in (1, -1): Q = np.array([(x * k, y * k, .012 * sg * k) for x, y in P] + [(.3 * k, 1.82 * k, .012 * sg * k)]); s.add('iron', Q, [(0, 0, sg)] * (m + 1), Q[:, :2], [((m, i, (i + 1) % m) if sg > 0 else (m, (i + 1) % m, i)) for i in range(m)], (2.4, 1.75, .75))
    # ------------------------------------------------------------ masonry
    def stones(s, x0, x1, y0, y1, z0, z1, face='xz', c=.36, mat='castle_trim'):
        """Solid built of quoined courses: corner blocks are real, faces between them are wall skin."""
        n = max(1, round((y1 - y0) / c)); c = (y1 - y0) / n; T = 'castle_wall'
        for sg, x in ((-1, x0), (1, x1)):
            with s.push((x, 0, z0 if sg < 0 else z1), RY(sg * np.pi / 2)): s.panel(T, (0, y0, 0), (1, 0, 0), z1 - z0, y1 - y0, res=.6, bulge=.008, uvo=(x * 3, y0))
        with s.push((x0, 0, z1)): s.panel(T, (0, y0, 0), (1, 0, 0), x1 - x0, y1 - y0, res=.6, bulge=.008, uvo=(0, y0))
        if s.lod: return
        for sg, x in ((-1, x0), (1, x1)):
            for i in range(n):
                a, b = ((.50, .30) if i % 2 else (.30, .52)); a = min(a, (x1 - x0) * .47); b = min(b, (z1 - z0) * .9); a += s.rng.uniform(-.02, .02); s.box(mat, (x - sg * (a / 2 - .02), y0 + c * (i + .5), z1 - b / 2 + .02), (a / 2, c / 2 - .005, b / 2), bevel=.024, jit=.005, band='plain', tint=s.var(.15))
    def offset(s, x0, x1, y, z0, z1, rise, mat='castle_trim'):
        """Weathered slope of a buttress set-off, in overlapping stone courses."""
        n = 3 if s.lod == 0 else 1; o = .07
        for i in range(n):
            a, b = i / n, (i + 1) / n; za, zb = z1 + o - (z1 + o - z0) * a, z1 + o - (z1 + o - z0) * b; ya, yb = y + rise * a, y + rise * b; t = .07
            s.hexa(mat, [[x, yy, z] for x in (x0 - o, x1 + o) for yy, z in ((ya - .06, z0 - .02), (ya - .06, za), (yb + .0, z0 - .02), (yb + .0, zb + .03))] if False else [[x0 - o, ya - .08, z0 - .05], [x0 - o, ya - .08, za], [x0 - o, yb + .03, z0 - .05], [x0 - o, yb + .03, zb + .02], [x1 + o, ya - .08, z0 - .05], [x1 + o, ya - .08, za], [x1 + o, yb + .03, z0 - .05], [x1 + o, yb + .03, zb + .02]], bevel=.022, band='plain', tint=s.var(.1), skip=('z-',))
        s.sweep(mat, [(x0 - .0, y - .08, z0), (x0, y - .08, z1), (x1, y - .08, z1), (x1, y - .08, z0)], [(0, -.22), (.03, -.18), (.10, -.10), (.10, -.02), (.07, .0), (0, 0)], band=None, cap=False)
    def buttress(s, H=14., w=1.3, d=(2.2, 1.45, .8), yb=-1.5):
        h = [H * .36, H * .68, H * .915]; x0, x1 = -w / 2, w / 2
        s.stones(x0 - .12, x1 + .12, yb, .75, 0, d[0] + .12); s.sweep('castle_trim', [(x0 - .12, .75, 0), (x0 - .12, .75, d[0] + .12), (x1 + .12, .75, d[0] + .12), (x1 + .12, .75, 0)], [(0, -.12), (.05, -.08), (.05, 0), (-.13, .16)], band=None, cap=False)
        y = .85
        for i in range(3):
            nd = d[i + 1] if i < 2 else .12; rise = (d[i] - nd) * 1.25; s.stones(x0, x1, y, h[i], 0, d[i]); s.offset(x0, x1, h[i], nd, d[i], rise); y = h[i] + rise * .0 + .0
        if s.lod < 2:   # blind lancet panel on the middle stage
            ya, yb_ = h[0] + 1.3, h[1] - 1.; a = arch_pts(w * .42, ya, yb_ - .5, 1., s.seg(6, 4, 2)); s.sweep('castle_trim', a, [(.05, d[1] - .02), (.05, d[1] + .02), (0, d[1] + .07), (-.06, d[1] + .07), (-.09, d[1])], up=Z, cap=False)
    def pinnacle(s, w=.62, h=1.5, sp=2.7):
        a = w / 2; s.box('castle_trim', (0, .12, 0), (a + .09, .14, a + .09), bevel=.03, band='thin'); s.box('castle_trim', (0, h / 2 + .2, 0), (a, h / 2, a), bevel=.03, band='mid')
        for f in range(4):
            with s.push(R=RY(f * np.pi / 2)):
                o = arch_pts(w * .5, .42, h * .72, 1., s.seg(5, 3, 2)); s.sweep('castle_trim', o, [(.04, a - .01), (.04, a + .01), (0, a + .045), (-.05, a + .045), (-.07, a)], up=Z, cap=False); y = h + .18; g = w * .95; P = np.array([(-a - .05, y, a + .06), (a + .05, y, a + .06), (0, y + g, a + .06), (0, y + g, 0)], float); T = 2.7; s.add('castle_trim', P[:3], [Z] * 3, P[:3, :2] / T * [1, -1] * .4 + [.2, 1.4], [(0, 1, 2)], 1.05)
                for sg in (-1, 1): s.beam((sg * (a + .10), y - .03, a + .05), (0, y + g + .02, a + .05), .09, .11, out=Z, mat='castle_trim', seg=1, bevel=.02, tint=1.05); q = np.array([(sg * (a + .10), y, a + .1), (0, y + g, a + .1), (0, y + g, 0), (sg * (a + .1), y, 0)], float); nn = nrm(np.cross(q[1] - q[0], q[2] - q[0])[None])[0]; nn = nn if nn[1] > 0 else -nn; I = [(0, 1, 2), (0, 2, 3)]; I = I if np.cross(q[1] - q[0], q[2] - q[0]).dot(nn) > 0 else [t[::-1] for t in I]; s.add('castle_trim', q, [nn] * 4, q[:, [2, 1]] / T * .4 + [.2, .5], I, .95)
                if s.lod < 2: s.finial((0, y + g - .02, a + .03), .42)
        y = h + .2; m = 8; e = np.arange(m) * np.pi / 4 + np.pi / 8; r = a * 1.0
        s.lathe('castle_trim', [(r, y), (r * .52, y + sp * .5), (.045, y + sp)], 8, a0=np.pi / 8, a1=np.pi / 8 + 2 * np.pi, tint=1.02) if s.lod == 0 else s.lathe('castle_trim', [(r, y), (.045, y + sp)], 13, tint=1.02)
        if s.lod == 0:
            for f in range(4):
                for i in range(6): t = .16 + i * .135; R = r * (1 - t) * 1.0 + .045 * t; s.push((0, y + sp * t, 0), RY(f * np.pi / 2)); s.hexa('castle_trim', np.array([[-.03, -.05, R - .04], [-.022, -.01, R + .10], [-.03, .05, R - .04], [-.02, .055, R + .085], [.03, -.05, R - .04], [.022, -.01, R + .10], [.03, .05, R - .04], [.02, .055, R + .085]]), bevel=.01, tint=1.05); s.pop()
        s.finial((0, y + sp - .02, 0), .62)
    def portal(s, w=3., h=4.5, d=.75, orders=3):
        """Deep pointed doorway: stepped orders on colonnettes, block ring, hood, gablet with crest niche."""
        k = 1.; ys = h - apex(w, 0, k); n = s.seg(12, 6, 3); st = .24; zs = d / orders
        for i in range(orders):
            W = w + 2 * st * i; kk = (k * w + st * i) / W; o = arch_pts(W, 0, ys, kk, n); z0 = zs * i; pr = [(0, z0), (0, z0 + zs * .35), (-.03, z0 + zs * .45), (-.03, z0 + zs * .6), (-.015, z0 + zs * .72), (-.05, z0 + zs * .95), (-.10, z0 + zs), (-st, z0 + zs)] if s.lod == 0 else [(0, z0), (0, z0 + zs), (-st, z0 + zs)]; s.sweep('castle_trim', o, pr, up=Z, tint=s.var(.05), cap=False)
            if i and s.lod < 2:
                a = arch_pts(W - .10, ys, ys, (kk * W - .05) / (W - .10), n); r = .065; q = np.linspace(0, 2 * np.pi, s.seg(9, 6, 4)); s.sweep('castle_trim', a, np.stack([-.0 + r * np.cos(q), z0 + .07 + r * np.sin(q)], -1), up=Z, tint=1.08, cap=False)
                for sg in (-1, 1): x = sg * (W / 2 - .055); s.shaft((x, .32, z0 + .08), .075, ys - .55); s.base((x, .12, z0 + .08), .078, .22); s.capital((x, ys - .24, z0 + .08), .078, .25)
        W = w + 2 * st * (orders - 1) + .42; W = w + 2 * st * orders - .04; kk = (k * w + (W - w) / 2) / W; s.jamb(W / 2, 0, ys, 0, d + .02, .42); s.voussoirs(W, ys, kk, .46, 0, d + .02, 9); o = W / 2 + .49; W2 = 2 * o; k2 = (kk * W + .49) / W2; s.sweep('castle_trim', arch_pts(W2, ys - .1, ys, k2, n), [(.03, d), (.03, d + .09), (-.05, d + .17), (-.13, d + .17), (-.18, d + .05), (-.18, 0)], up=Z, band=None, tint=1.05)
        for sg in (-1, 1): s.lathe('castle_trim', [(0, -.22), (.07, -.16), (.13, -.02), (.16, .08), (.18, .13), (.18, .2), (0, .22)], s.seg(10, 6, 5), (sg * (o + .07), ys - .28, d + .02), tint=1.05); s.box('castle_trim', (sg * (W / 2 + .22), .10, d / 2 + .02), (.30, .13, d / 2 + .06), bevel=.03, band='plain')
        yl = 3.72; T_ = arch_pts(w + .1, yl, ys, 1., n); T_ = T_[(T_[:, 1] >= yl - 1e-6)]; T_ = np.vstack([[-(w / 2) * .93, yl, 0], T_[(T_[:, 1] > yl + .02)], [(w / 2) * .93, yl, 0]])      # boarded head above the door leaves
        s.glass('planks', T_, .012, .8); q = T_[::-1] * [1, 1, 1]; m_ = len(q); c_ = q.mean(0); s.add('planks', np.vstack([q, c_]) + [0, 0, -.10], [-Z] * (m_ + 1), np.vstack([q, c_])[:, :2] / 1.2, [(m_, (i + 1) % m_, i) for i in range(m_)], .7); s.box('timber', (0, yl + .0, -.05), (w / 2 * .95, .09, .10), tint=.8)
        s.finial((0, apex(W2, ys, k2) + .12, d * .7), 1.25); s.box('castle_trim', (0, -.09, d / 2 + .06), (w / 2 + .02, .10, d / 2 + .12), bevel=.02, band='plain')
        return W2
    # ------------------------------------------------------------ bridge
    def bridge(s, L=13., span=10., w=7., crown=.95, yp=1.1):
        """One bay, x along the bridge, y = 0 at the road surface; piers continue below the springing with bridge_pier."""
        r = span / 2; ys = -crown - r; hw = w / 2; n = s.seg(24, 12, 7); an = np.linspace(np.pi, 0, n + 1); X, Y = r * np.cos(an), ys + r * np.sin(an)
        for sg in (-1, 1):
            with s.push(R=RY(0 if sg > 0 else np.pi)):
                P, U, I = [], [], []; T = TILE['castle_wall']; xs = np.r_[-L / 2, X, L / 2]; yb = np.r_[ys, Y, ys]; m = s.seg(4, 2, 1)
                for i in range(len(xs)):
                    for j in range(m + 1): y = yb[i] + (-.05 - yb[i]) * j / m; P.append((xs[i], y, hw)); U.append((xs[i] / T, -y / T))
                for i in range(len(xs) - 1):
                    for j in range(m): a = i * (m + 1) + j; I += [(a, a + m + 1, a + m + 2), (a, a + m + 2, a + 1)]
                s.add('castle_wall', P, [Z] * len(P), U, I)
                q = 23 if s.lod < 2 else 9; e = np.linspace(np.pi, 0, q + 1)
                for i in range(q):
                    a, b = e[i] - .0015, e[i + 1] + .0015; o = .62 + (.12 if i % 2 else 0) + (.18 if i == q // 2 else 0); pz = hw + .10 + (.05 if i == q // 2 else 0) + (s.rng.uniform(0, .02) if s.lod == 0 else 0); C = [[R * math.cos(t), ys + R * math.sin(t), z] for t, R_ in ((a, 0), (b, 0)) for R in (r, r + o) for z in (hw - .5, pz)]; s.hexa('castle_trim', C, bevel=.028, band='plain', tint=s.var(.14), skip=('z-', 'y-') if s.lod else ('z-',))
                s.sweep('castle_trim', [(x, -.05, hw) for x in np.linspace(-L / 2, L / 2, s.seg(14, 5, 2))], [(0, -.34), (.05, -.30), (.05, -.24), (.17, -.12), (.17, .02), (.10, .06), (-.6, .06)], band=None, cap=False)
                nb = s.seg(13, 5, 1); p = L / nb       # parapet of worn blocks with coping
                for rr in range(2 if s.lod == 0 else 1):
                    hh = (yp - .14) / (2 if s.lod == 0 else 1)
                    for i in range(nb): a = -L / 2 + p * i + (p / 2 if rr else 0); g = s.rng.uniform(0, .02, 2) * (s.lod == 0); s.hexa('castle_trim', [[x, y, z] for x in (a + .003, a + p - .003) for y in (hh * rr + .003, hh * (rr + 1) - .003) for z in (hw - .42 - g[0], hw + .0 + g[1])], bevel=.024, band='plain' if s.lod == 0 else 'three', tint=s.var(.13))
                for i in range(nb): a = -L / 2 + p * i; s.hexa('castle_trim', [[x, y, z] for x in (a + .004, a + p - .004) for y, zz in ((yp - .14, .50), (yp + .02, .44)) for z in ((hw - .21 - zz / 2 - .03), (hw - .21 + zz / 2 + .03))], bevel=.035, band='plain', tint=s.var(.12))
        T = TILE['castle_wall']; dl = r * np.pi / n; nz = s.seg(6, 3, 1); zz = np.linspace(hw, -hw, nz + 1); P, N, U, I = [], [], [], []
        for i in range(n + 1):
            for z in zz: P.append((X[i], Y[i], z)); N.append((-math.cos(an[i]), -math.sin(an[i]), 0)); U.append((z / T, i * dl / T))
        for i in range(n):
            for j in range(nz): a = i * (nz + 1) + j; f = [(a, a + 1, a + nz + 2), (a, a + nz + 2, a + nz + 1)]; c = np.cross(np.subtract(P[f[0][1]], P[a]), np.subtract(P[f[0][2]], P[a])); I += f if c.dot(N[a]) > 0 else [t[::-1] for t in f]
        s.add('castle_wall', P, N, U, I, .9)
        if s.lod < 2: s.panel('floor_tiles' if False else 'cobble_none', (-L / 2, 0, hw - .4), (1, 0, 0), L, w - .8, uy=(0, 0, -1), res=1.3) if False else None
        s.panel('crypt_floor', (-L / 2, .0, hw - .4), (1, 0, 0), L, w - .8, uy=(0, 0, -1), res=1.3, tint=1.1)
    def pier(s, t=3., w=7., h=24., cut=2.1):
        """Bridge pier with pointed cutwaters; top at y = 0 (the arch springing), battered with uneven set-offs, runs down h metres."""
        hw, a = w / 2, t / 2; P = [(-a, 0, -hw), (-a, 0, hw), (0, 0, hw + cut), (a, 0, hw), (a, 0, -hw), (0, 0, -hw - cut)]
        so = [(-6.4, .16), (-13.1, .24), (-19., .2)]; off = lambda y: .022 * -y + sum(o for yy, o in so if y < yy); ys = sorted({*np.round(np.arange(-.3, -h - .1, -(.72 if s.lod == 0 else 5.)), 2), *[y + e for y, _ in so for e in (.01, -.01)], 0., -h})
        for i, (y0, y1) in enumerate(zip([-h] + [y for y, _ in so][::-1], [y for y, _ in so][::-1] + [0.])):   # each stage gets its own part of the wall texture
            sub = [y for y in ys if y0 < y < y1]; sub = [y0 - .3] + sub + [y1]; pr = [(off(min(y1 - .02, max(y, y0 + .02))) + (s.rng.uniform(-.012, .012) if s.lod == 0 else 0), y) for y in sub]; s.sweep('castle_wall', P, pr, closed=True, smooth_deg=5, tint=[.93, 1.04, .97, 1.02][i])
            if i < 3: o = off(y1 + .02); q = off(y1 - .02); s.sweep('castle_trim', P, [(q, y1 - .26), (q + .07, y1 - .20), (q + .07, y1 - .06), (o - .02, y1 + .16 + .1 * i)], closed=True, smooth_deg=5, tint=s.var(.08))
        s.sweep('castle_trim', P, [(0, -.42), (.06, -.38), (.06, -.30), (.20, -.16), (.20, .0), (.12, .06), (-.3, .06)], closed=True, smooth_deg=5)
        pw, pd, H = .92, .5, 1.75
        for sg in (-1, 1):       # weathered stone slabs lean against a pilaster that climbs to the parapet
            with s.push(R=RY(0 if sg > 0 else np.pi)):
                m = 6 if s.lod == 0 else 2; O = lambda q, e: np.array([(-a * q - e, 0, hw + .02), (-a * q * .62 - e * .8, 0, hw + (cut * q + e) * .40 + .02), (0, 0, hw + cut * q + e * 1.5), (a * q * .62 + e * .8, 0, hw + (cut * q + e) * .40 + .02), (a * q + e, 0, hw + .02)])
                prof = lambda k: (1 - k) ** .85 * .72 + .28
                for i in range(m):
                    k0, k1 = i / m, (i + 1) / m; y0, y1 = .04 + H * k0 ** 1.12, .04 + H * k1 ** 1.12; e = .10 + s.rng.uniform(-.015, .02); A, B, C = O(prof(k0), e), O(prof(k0), e), O(prof(k1), .06); A[:, 1] = y0 - .03; B[:, 1] = y0 + .075; C[:, 1] = y1 + .05; tn = s.var(.12); uo = s.rng.random()
                    for X_, Y_, v0, v1 in ((A, B, .97, .93), (B, C, .93, .80)):
                        for j in range(4):
                            Q = np.array([X_[j], X_[j + 1], Y_[j + 1], Y_[j]]); nn = nrm(np.cross(Q[1] - Q[0], Q[3] - Q[0])[None])[0]; l0 = np.linalg.norm(Q[1] - Q[0]) / 2.7; s.add('castle_trim', Q, [nn] * 4, [(uo + j * .3, v0), (uo + j * .3 + l0, v0), (uo + j * .3 + l0, v1), (uo + j * .3, v1)], [(0, 1, 2), (0, 2, 3)], tn)
                yt = 4.35; s.stones(-pw, pw, .0, yt, hw - .05, hw + pd); s.offset(-pw, pw, yt, hw - .02, hw + pd, .85)
        if s.lod == 0:
            y = -.42
            while y > -h * .8:   # quoins of uneven height at the shoulders and on the nose
                c = s.rng.uniform(.34, .56); ym = y - c / 2; o = off(ym); y -= c; L_ = s.rng.uniform(.36, .68)
                for sx in (-1, 1):
                    for sz in (-1, 1): s.box('castle_trim', (sx * (a + o - .13), ym, sz * (hw - L_ / 2 + .1)), (.155, c / 2 - .006, L_ / 2), bevel=.026, jit=.006, band='plain', tint=s.var(.14))
                for sz in (-1, 1): s.box('castle_trim', (0, ym, sz * (hw + cut + o * 1.1 - .24)), (s.rng.uniform(.16, .27), c / 2 - .006, .2), bevel=.05, jit=.008, band='plain', tint=s.var(.14))
def plane(r=30, axis='z', off=0.): 
    P = np.array([(-r, -r, off), (r, -r, off), (r, r, off), (-r, r, off)], float); return dict(mat='castle_wall', pos=P, nor=np.tile(Z, (4, 1)), uv=P[:, :2], col=np.ones((4, 3)), idx=np.array([(0, 1, 2), (0, 2, 3)]))
def cyl(r, y0, y1, n=40): b = Builder(); b.lathe('castle_wall', [(r, y0), (r, y1)], n); return b.finish()[0]
def make(name, fn, seed, occ=None, wall=True, lods=3, meta=None, **bk):
    out = []; kw = dict(ground=False, dirt=0., moss=.4, dist=2.2, rays=24); kw.update(bk)
    for l in range(lods):
        b = Castle(seed, l); r = fn(b); p = b.finish(); o = list(p) + ([plane(off=0.)] if wall else []) + (occ or []); kl = dict(kw); 
        if l: kl['rays'] = 16
        bake(p, o, **kl); out.append((f'{name}_LOD{l}', p)); print(name, l, b.tris(), flush=True)
    META[name] = dict(meta or {}); return out
def ring(r, what):
    def f(b):
        d = .55; L = 2 * np.pi * (r + d); n = round(L / 2.); m = round(L / .82)
        if what != 'parapet': b.corbels(L, m)
        if what != 'corbels': b.parapet(L, n, z0=.10)
        b.wrap((r, r + d))
        if what != 'corbels':
            sg = b.seg(48, 28, 16); b.lathe('crypt_floor', [(r + .14, .015), (r * .5, .015), (0, .015)], sg)
    return f
G = {}
def group(f): G[f.__name__] = f; return f
@group
def roofs():
    N = []
    for tag, r, dm in (('r2', 2., ()), ('r3', 3.5, ((3, .15, 1.05, 1.5),)), ('r5', 5., ((4, .14, 1.25, 1.75), (4, .42, .8, 1.05))), ('r7', 7., ((6, .13, 1.45, 2.0), (4, .40, 1.0, 1.35)))):
        R, H = r + .45, 3.2 * r; k = min(1.3, .55 + r * .11); N += make('roof_cone_' + tag, lambda b: b.cone(R, H, dorm=dm, course=.30 + r * .012, width=.32 + r * .012), 11 + int(r), wall=False, occ=[cyl(r, -6, 0)], moss=.35, meta=dict(towerRadius=r, eavesRadius=round(R + .3, 2), height=H, finial=dict(node='finial_vane', pos=[0, H + .12, 0], scale=round(k, 2)), note='origin on the tower axis at the top of the wall; eaves overhang about 0.75 m'))
    for tag, a, cap, dm in (('s7', 3.5, 0, (1, .13, 1.2, 1.7)), ('s10', 5., 0, (2, .12, 1.25, 1.75))):
        A, H = a + .4, a * 2.9; N += make('roof_pyramid_' + tag, lambda b: b.pyramid(A, H, dorm=dm, cap=cap), 40 + int(a), wall=False, moss=.35, meta=dict(towerSide=2 * a, eavesHalf=round(A + .25, 2), height=H, finial=dict(node='finial_vane', pos=[0, round(H + .08, 2), 0], scale=1.0), note='square tower roof, side along x and z'))
    N += make('finial_vane', lambda b: b.vane(), 5, wall=False, moss=0, strength=.5, meta=dict(note='gilded ball and bell vane, origin at the roof apex'))
    return N
@group
def walltop():
    N = make('corbel_strip_4m', lambda b: b.corbels(4., 5), 3, meta=dict(tile=4., projection=.55, note='tiles along x; y = 0 is the wall-walk level, corbels hang to y = -1.45'))
    N += make('battlement_4m', lambda b: b.parapet(4., 2), 4, wall=False, meta=dict(tile=4., note='tiles along x; y = 0 wall-walk level, outer face z = 0.55 (over corbel_strip_4m), inner z = 0.12; parapet 1.1 m, merlons 0.9 m; shift z by -0.55 for a flush wall', colliders=[[0, .55, .335, 2, .55, .215, 0]]))
    for tag, r in (('r3', 3.5), ('r5', 5.), ('r7', 7.)): N += make('tower_crown_' + tag, ring(r, 'all'), 60 + int(r), wall=False, occ=[cyl(r, -6, 0)], meta=dict(towerRadius=r, outerRadius=round(r + .62, 2), note='corbels, machicolation arches and battlements; y = 0 is the platform level, corbels hang to y = -1.45, merlons to 2.08'))
    for tag, r in (('r3', 3.5), ('r5', 5.), ('r7', 7.)): N += make('corbel_ring_' + tag, ring(r, 'corbels'), 70 + int(r), wall=False, occ=[cyl(r, -6, 0)], meta=dict(towerRadius=r, note='corbel table only, to carry a roof: put roof_cone at the same height'))
    return N
@group
def windows():
    N = make('window_hall', lambda b: b.window(2.4, 7., k=.95, kind=2, transom=2.6, foot=.42), 21, meta=dict(opening=[2.4, 7.], projection=.35, glass='gothic_glass', note='sits on a solid wall: y = 0 bottom of the sill, glass from y = 0.42; two lights with quatrefoil head'))
    N += make('window_twin', lambda b: b.window(1.5, 3.2, k=1., kind=2, foot=.42, wall=.30), 22, meta=dict(opening=[1.5, 3.2], projection=.30, glass='gothic_glass'))
    N += make('window_lancet', lambda b: b.window(.7, 2.2, k=1.1, kind=1, foot=.42, wall=.26, mat='window_lit'), 23, meta=dict(opening=[.7, 2.2], projection=.26, glass='window_lit'))
    N += make('window_rose', lambda b: b.rose(2.1), 24, meta=dict(radius=2.1, projection=.38, center=[0, 2.85, 0], glass='gothic_glass'))
    return N
@group
def masonry():
    N = make('buttress_14m', lambda b: b.buttress(), 31, dirt=.45, ground=True, meta=dict(wallHeight=14, depth=2.2, width=1.3, pinnacle=dict(node='pinnacle', pos=[0, 12.95, .42]), colliders=[[0, 2.5, 1.1, .75, 2.5, 1.2, 0], [0, 7.3, .73, .65, 2.3, .73, 0]], note='runs 1.5 m below ground'))
    N += make('pinnacle', lambda b: b.pinnacle(), 32, wall=False)
    N += make('gate_portal', lambda b: b.portal(), 33, dirt=.35, ground=True, meta=dict(opening=[3., 4.5], projection=.75, note='pointed doorway for a 3 x 4.5 m opening; put castle_door_leaf_l/r at z = 0.05', colliders=[[-2.1, 1.6, .38, .58, 1.6, .4, 0], [2.1, 1.6, .38, .58, 1.6, .4, 0]]))
    return N
@group
def bridge():
    N = make('bridge_arch', lambda b: b.bridge(), 51, wall=False, moss=.6, meta=dict(pitch=13., span=10., width=7., springingY=-5.95, note='x along the bridge, y = 0 road level, tiles every 13 m; bridge_pier goes at x = +-6.5, y = -5.95', colliders=[[0, .55, 3.29, 6.5, .55, .22, 0], [0, .55, -3.29, 6.5, .55, .22, 0], [0, -.5, 0, 6.5, .5, 3.5, 0]]))
    N += make('bridge_pier', lambda b: b.pier(), 52, wall=False, moss=.6, meta=dict(thickness=3., width=7., cutwater=2.1, depth=24., note='y = 0 at the arch springing, open at the bottom', colliders=[[0, -12, 0, 1.6, 12, 3.6, 0]]))
    return N
if __name__ == '__main__':
    for g in sys.argv[2:] or G: save(S + f'rawglb/castle_{g}.glb', G[g]())
    p = H_ + '/meta/castle.json'; old = json.load(open(p)) if os.path.exists(p) else {}; old.update(META); json.dump(old, open(p, 'w'), indent=1)
