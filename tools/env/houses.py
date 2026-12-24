"""Mereford buildings. python -I houses.py <scratch-root> [name...] -> rawglb/house_<name>.glb and meta/houses.json"""
import sys, os, json, math
import numpy as np
S = sys.argv[1] + '/'; H_ = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [H_]
from arch import *
OAK = np.array([1., .97, .93]); DARK = OAK * .72
class House(Builder):
    def __init__(s, seed, lod, plaster=(1, 1, 1), trim=(.62, .74, .72), timber=1.): super().__init__(seed, lod); s.cols = []; s.pl = np.array(plaster, float); s.tr = np.array(trim, float); s.tb = timber; s.door = None; s.thick = .24
    def tv(s, k=.12): return s.var(k) * OAK * s.tb
    def col(s, c, h, yaw=0.):
        p = s.M @ np.array(c, float) + s.T; f = s.M @ V(0, 0, 1); y = math.degrees(math.atan2(f[0], f[2])) + yaw; s.cols.append([*(round(float(v), 3) for v in p), *(round(float(v), 3) for v in h), round(y, 1)])
    # ---- openings, in a wall frame (x right, y up, z out)
    def quad(s, mat, x0, y0, x1, y1, z, tint=1., both=False, uv0=(0, 0)):
        P = [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)]; T = TILE.get(mat, 1.); U = [((x - x0 + uv0[0]) / T, -(y - y0 + uv0[1]) / T) for x, y, _ in P]; s.add(mat, P, [(0, 0, 1)] * 4, U, [(0, 1, 2), (0, 2, 3)], tint)
        if both: s.add(mat, [(a, b, z - .012) for a, b, _ in P], [(0, 0, -1)] * 4, U, [(0, 2, 1), (0, 3, 2)], tint)
    def reveal(s, mat, x0, y0, x1, y1, d, tint=1., floor=True):
        for a, b, n in (((x0, y0), (x0, y1), (1, 0, 0)), ((x1, y0), (x1, y1), (-1, 0, 0)), ((x0, y1), (x1, y1), (0, -1, 0)), *([((x0, y0), (x1, y0), (0, 1, 0))] if floor else [])):
            P = np.array([(*a, 0), (*b, 0), (*b, -d), (*a, -d)], float); T = TILE[mat]; L = math.dist(a, b); f = [(0, 1, 2), (0, 2, 3)]; nn = np.cross(P[1] - P[0], P[2] - P[0]); f = f if nn.dot(n) > 0 else [q[::-1] for q in f]; s.add(mat, P, [n] * 4, [(0, 0), (0, -L / T), (d / T, -L / T), (d / T, 0)], f, tint)
    def window(s, x, y, w, h, glass='window_lit', shutters=True, frame='timber', inner=False, arched=False, box=False):
        x0, x1, y1 = x - w / 2, x + w / 2, y + h; d = s.thick if inner else .13; fw = .085; l = s.lod
        s.quad(glass, x0, y, x1, y1, -.09, both=inner, uv0=tuple(s.rng.random(2)))
        if l < 2: s.reveal('timber', x0, y, x1, y1, d, .5)
        if l < 2:
            t = s.tv(); s.beam((x0 - .03, y - .02, .02), (x0 - .03, y1 + .02, .02), fw, .12, tint=t); s.beam((x1 + .03, y - .02, .02), (x1 + .03, y1 + .02, .02), fw, .12, tint=t); s.beam((x0 - .12, y1 + .04, .03), (x1 + .12, y1 + .04, .03), .11, .15, out=(0, 0, 1), tint=t * .92)
            s.beam((x0 - .13, y - .035, .06), (x1 + .13, y - .035, .06), .07, .22, tint=t)
        if l == 0:
            m = .035; n = max(1, round(w / .52))
            for i in range(1, n): s.beam((x0 + w * i / n, y, -.07), (x0 + w * i / n, y1, -.07), m + .012, .06, seg=1, bevel=.006, tint=DARK)
            if h > .85: s.beam((x0, y + h * .64, -.065), (x1, y + h * .64, -.065), m, .05, seg=1, bevel=.006, tint=DARK)
        if shutters:
            for sg in (-1, 1):
                ang = s.rng.uniform(.06, .30) if s.rng.random() < .8 else s.rng.uniform(.5, 1.1); hw = w / 2; px = x0 - .06 if sg < 0 else x1 + .06; tint = s.tr * s.var(.08)
                with s.push((px, y, .085), RY(-ang * sg)):
                    k = 3 if l == 0 else 1; ww = (hw - .02) / k
                    for i in range(k): s.box('planks', (sg * (ww * (i + .5) + .01), h / 2, 0), (ww / 2 - .004, h / 2 - s.rng.uniform(0, .012), .016), bevel=.006, grain=1, tint=tint * s.var(.07))
                    if l == 0:
                        for yy in (.18, .82): s.box('planks', (sg * hw / 2, h * yy, .024), (hw / 2 - .015, .045, .012), bevel=.005, grain=0, tint=tint * .85)
                        for yy in (.18, .82): s.box('iron', (sg * hw * .3, h * yy, .039), (hw * .3, .016, .003), bevel=.002, tint=1)
        if box and l < 2:
            s.box('planks', (x, y - .2, .22), (w / 2 + .05, .10, .11), bevel=.01, grain=0, tint=s.tr * .9); s.box('timber', (x, y - .1, .22), (w / 2 + .02, .015, .085), tint=(.35, .3, .22), bevel=0)
    def doorway(s, x, w, h, inner=False, leaf=True, arched=False, open_=0., y=0., strap=True, frame=True):
        x0, x1 = x - w / 2, x + w / 2; l = s.lod
        if l < 2: s.reveal('timber', x0, y, x1, y + h, s.thick if inner else .16, .55, floor=False)
        if frame and l < 2:
            t = s.tv() * .85
            for xx in (x0 - .07, x1 + .07): s.beam((xx, y - .02, .02), (xx, y + h + .04, .02), .17, .2, tint=t)
            s.beam((x0 - .26, y + h + .10, .04), (x1 + .26, y + h + .10, .04), .22, .24, tint=t * .92)
            for sg, xx in ((1, x0), (-1, x1)): s.beam((xx - .02 * sg, y + h - .42, 0), (xx + .34 * sg, y + h + .0, 0), .1, .12, seg=1, tint=t)
        if leaf:
            z = -.09
            with s.push((x0, y, z), RY(-open_)):
                n = max(4, int(w / .2)) if l == 0 else 1; ww = w / n
                for i in range(n): s.box('planks', (ww * (i + .5), h / 2, 0), (ww / 2 - .003, h / 2 - .01, .03), bevel=.007, grain=1, tint=s.tr * s.var(.10) * .95)
                if l < 2 and strap:
                    for yy in (.16, .52, .86):
                        s.box('iron', (w * .42, h * yy, .034), (w * .40, .028, .006), bevel=.003, tint=1)
                        if l == 0:
                            for k in range(5): s.box('iron', (w * (.08 + .17 * k), h * yy, .042), (.011, .011, .006), R=rotm((0, 0, 1), .785), bevel=.004)
                    if l == 0:
                        with s.push((w * .86, h * .47, .05)): s.lathe('iron', [(.05, 0), (.05, .012), (0, .02)], 10); a = np.linspace(0, 2 * np.pi, 13); s.sweep('iron', np.stack([.055 * np.sin(a), -.05 - .055 * np.cos(a) + .0, .02 + 0 * a], -1), [(-.007, -.007), (.007, -.007), (.007, .007), (-.007, .007), (-.007, -.007)], up=(0, 0, 1), cap=False)
        if inner and l < 2: s.reveal('timber', x0, y, x1, y + h, s.thick, .55, floor=False)
    # ---- walls
    def wall(s, L, h, ops=(), style='timber', inner=False, brace=(True, True), y0=0., stud=1.05, rail=None, plate=True, inmat='plaster', collide=True, first=True, last=True):
        """Wall in the local frame from x = 0..L, y = y0..y0+h, z = 0 outside skin. ops: dicts x (centre), y, w, h, kind window|door|void + options."""
        l = s.lod; ho = [(o['x'] - o['w'] / 2, y0 + o['y'] - y0, o['x'] + o['w'] / 2, o['y'] + o['h']) for o in ops]; mat = {'timber': 'plaster', 'plaster': 'plaster', 'stone': 'fieldstone', 'plank': 'planks', 'ashlar': 'ashlar'}[style]; uvo = tuple(s.rng.random(2) * 5); tint = s.pl if mat == 'plaster' else 1.
        s.panel(mat, (0, y0, 0), (1, 0, 0), L, h, ho, bulge=dict(timber=.022, plaster=.02, stone=.045, plank=0, ashlar=.006)[style], uvo=uvo, tint=tint, ns=int(s.rng.integers(99)))
        if inner: s.panel(inmat, (L, y0, -s.thick), (-1, 0, 0), L, h, [(L - b, a_, L - a, b_) for a, a_, b, b_ in ho], bulge=.012, uvo=uvo, tint=s.pl * .95 if inmat == 'plaster' else 1)
        if style == 'stone' and l < 2:   # dressed stones around openings
            for o in ops: s.quoins(o['x'] - o['w'] / 2, y0 + o['y'], o['x'] + o['w'] / 2, y0 + o['y'] + o['h'], sill=o.get('kind') != 'door')
        if style == 'timber' and l < 2:
            y1 = y0 + h; Z = .012; sill = [(0, L)]
            for o in ops:
                if o['y'] < .15: a, b = o['x'] - o['w'] / 2, o['x'] + o['w'] / 2; sill = [q for p, r in sill for q in ((p, min(r, a)), (max(p, b), r)) if q[1] - q[0] > .1]
            for a, b in sill: s.beam((a, y0 + .10, Z), (b, y0 + .10, Z), .2, .17, tint=s.tv())
            if plate: s.beam((0, y1 - .10, Z), (L, y1 - .10, Z), .2, .18, tint=s.tv())
            xs = [0.] * first + [L] * last; n = max(1, round(L / stud)); g = [L * i / n for i in range(1, n)]
            for o in ops: xs += [o['x'] - o['w'] / 2 - .10, o['x'] + o['w'] / 2 + .10]
            xs = [x for x in xs if -.01 <= x <= L + .01]; xs += [x for x in g if min([abs(x - q) for q in xs] + [9]) > .42 and not any(o['x'] - o['w'] / 2 - .2 < x < o['x'] + o['w'] / 2 + .2 for o in ops)]; xs = sorted(xs)
            for x in xs:
                e = x < .01 or x > L - .01
                if not e: s.beam((x, y0 + .18, Z), (x, y1 - .18, Z), .16 if s.rng.random() < .5 else .14, .15, tint=s.tv())
            ry = rail if rail is not None else (y0 + min([o['y'] for o in ops if o['y'] > .3] + [1.05]) - .07)
            for a, b in zip(xs[:-1], xs[1:]):
                over = [o for o in ops if o['x'] - o['w'] / 2 - .05 < (a + b) / 2 < o['x'] + o['w'] / 2 + .05]
                if any(o['y'] < .3 for o in over): 
                    continue
                if b - a > .3: s.beam((a + .06, ry, Z), (b - .06, ry, Z), .13, .14, seg=1, tint=s.tv())
                if over: 
                    o = over[0]; yt = y0 + o['y'] + o['h'] + .2
                    continue
                w = b - a; r = s.rng.random(); lo, hi = ry + .06, y1 - .2
                if w > .55 and r < .75 and l == 0:
                    if r < .3: s.beam((a + .08, lo, Z), (b - .08, hi, Z), .12, .13, tint=s.tv())
                    elif r < .55: s.beam((b - .08, lo, Z), (a + .08, hi, Z), .12, .13, tint=s.tv())
                    else: s.beam((a + .08, lo, Z), (b - .08, hi, Z), .11, .13, tint=s.tv()); s.beam((b - .08, lo, Z - .006), (a + .08, hi, Z - .006), .11, .13, tint=s.tv())
                if w > .55 and s.rng.random() < .35 and l == 0 and ry - y0 > .6: s.beam((a + .08, y0 + .22, Z), (b - .08, ry - .07, Z), .11, .13, tint=s.tv())
        if style == 'plank' and l < 2:
            for x in ([0] * first + [L] * last): s.beam((x, y0, .01), (x, y0 + h, .01), .17, .17, tint=s.tv())
            s.beam((0, y0 + h - .08, .01), (L, y0 + h - .08, .01), .16, .16, tint=s.tv()); s.beam((0, y0 + .08, .01), (L, y0 + .08, .01), .16, .16, tint=s.tv())
        for o in ops:
            k = o.get('kind', 'window')
            if k == 'window': s.window(o['x'], y0 + o['y'], o['w'], o['h'], o.get('glass', 'window_lit' if s.rng.random() < .72 else 'window_dark'), o.get('sh', True), inner=inner, box=o.get('box', False))
            elif k == 'door': s.doorway(o['x'], o['w'], o['h'], inner=inner, leaf=o.get('leaf', True), open_=o.get('open', 0.), y=y0 + o['y'], frame=style != 'ashlar')
        if collide and inner:
            cuts = sorted([(o['x'] - o['w'] / 2, o['x'] + o['w'] / 2, o['h']) for o in ops if o.get('kind') in ('door', 'void') and o['y'] < .3]); a = 0.; t = s.thick / 2
            for c0, c1, hh in cuts + [(L, L, 0)]:
                if c0 - a > .02: s.col(((a + c0) / 2, y0 + h / 2, -t), ((c0 - a) / 2, h / 2, t))
                if c1 > c0 and h - hh > .05: s.col(((c0 + c1) / 2, y0 + (hh + h) / 2, -t), ((c1 - c0) / 2, (h - hh) / 2, t))
                a = c1
    def quoins(s, x0, y0, x1, y1, sill=True, mat='castle_trim', z=.02, course=.3):
        n = max(1, round((y1 - y0) / course)); c = (y1 - y0) / n
        if s.lod == 0:
            for sg, x in ((-1, x0), (1, x1)):
                for i in range(n): w = .34 if i % 2 else .2; s.box(mat, (x + sg * w / 2, y0 + c * (i + .5), -.04), (w / 2, c / 2 - .006, .08 + z), bevel=.018, jit=.004, band='plain', tint=s.var(.12))
        m = 5 if x1 - x0 > .7 else 3; W = x1 - x0 + .5
        if s.lod == 0:
            for i in range(m): a = (i + .5) / m; k = (a - .5) * .28; s.box(mat, ((x0 + x1) / 2 + (a - .5) * W, y1 + .17, -.03), (W / m / 2 - .005, .17, .09 + z), R=rotm((0, 0, 1), -k), bevel=.018, band='plain', tint=s.var(.12))
        else: s.box(mat, ((x0 + x1) / 2, y1 + .17, -.03), (W / 2, .17, .09 + z), band='plain')
        if sill: s.box(mat, ((x0 + x1) / 2, y0 - .07, .02), ((x1 - x0) / 2 + .14, .07, .16), bevel=.015, band='plain', tint=s.var(.08))
    def rect(s, w, d, y0, h, ops={}, style='timber', inner=False, corner=True, cx=0., cz=0., **k):
        """Four walls around a w x d rectangle. ops keys: f (front +z), b, l (-x side), r (+x side); x runs left to right seen from outside."""
        F = dict(f=((-w / 2, d / 2), 0., w), r=((w / 2, d / 2), np.pi / 2, d), b=((w / 2, -d / 2), np.pi, w), l=((-w / 2, -d / 2), -np.pi / 2, d))
        for key, ((x, z), a, L) in F.items():
            if ops.get(key) is None and key in ops: continue
            with s.push((cx + x, 0, cz + z), RY(a)): s.wall(L, h, ops.get(key, ()), style if not isinstance(style, dict) else style[key], inner, y0=y0, first=False, last=False, **k)
        st = style if not isinstance(style, dict) else 'timber'
        if corner and s.lod < 2:
            for x in (-1, 1):
                for z in (-1, 1):
                    if st in ('timber', 'plank'): s.beam((cx + x * (w / 2 - .06), y0, cz + z * (d / 2 - .06)), (cx + x * (w / 2 - .06), y0 + h, cz + z * (d / 2 - .06)), .23, .23, out=(0, 0, z), tint=s.tv())
                    elif st in ('stone', 'ashlar'):
                        n = round(h / .32); c = h / n
                        for i in range(n if s.lod == 0 else 0): a, b = (.42, .26) if i % 2 else (.26, .42); s.box('castle_trim', (cx + x * (w / 2 - a / 2 + .025), y0 + c * (i + .5), cz + z * (d / 2 - b / 2 + .025)), (a / 2, c / 2 - .006, b / 2), bevel=.02, jit=.005, band='plain', tint=s.var(.13))
    def plinth(s, w, d, y0, y1, out=.09, cx=0., cz=0., gaps=()):
        """Fieldstone footing with sloped top, reaching below ground."""
        P = [(cx - w / 2, 0, cz + d / 2), (cx + w / 2, 0, cz + d / 2), (cx + w / 2, 0, cz - d / 2), (cx - w / 2, 0, cz - d / 2)]
        for i in range(4):
            a, b = np.array(P[i]), np.array(P[(i + 1) % 4]); L = np.linalg.norm(b - a); ux = (b - a) / L
            with s.push(a, np.stack([ux, V(0, 1, 0), np.cross(ux, V(0, 1, 0))], 1)):
                s.panel('fieldstone', (-out, y0, out), (1, 0, 0), L + 2 * out, y1 - y0 - .06, bulge=.05, ns=i, uvo=(i * 3.3, 0)); s.quad('castle_trim', -out, 0, 0, 0, 0) if False else None
                s.hexa('castle_trim', [[-out - .02, y1 - .10, -.1], [-out - .02, y1 - .10, out + .03], [-out - .02, y1 + .0, -.1], [-out - .02, y1 - .035, out + .02], [L + out + .02, y1 - .10, -.1], [L + out + .02, y1 - .10, out + .03], [L + out + .02, y1, -.1], [L + out + .02, y1 - .035, out + .02]], bevel=.02, band='thin', skip=('z-',), tint=.9)
    # ---- roofs, ridge along local x
    def gable(s, w, d, yE, pitch, oe=.45, og=.4, mat='shingle', sag=.10, kick=.12, tint=1., walls='timber', gops=({}, {}), y_ridge=True, inner=False, course=.25, width=.24, thick=.03, ends=(True, True), rafters=True):
        tn = math.tan(math.radians(pitch)); rise = d / 2 * tn; W = w + 2 * og; hs = d / 2 + oe; ls = hs / math.cos(math.radians(pitch)); sd = int(s.rng.integers(99))
        def height(x, t):  # t: distance from ridge / hs
            return yE + rise - t * hs * tn - sag * np.sin(np.pi * np.clip(x / W + .5, 0, 1)) * (1 - t * .55) + kick * np.clip(t - .62, 0, 1) ** 2 * 6.9 * .5 + (noise(np.stack([x, t * 3 + 0 * x, 0 * x + sd], -1), .55) - .5) * .06 * (s.lod < 2)
        def side(sg, off=0.):
            def f(u, v): x = (u - .5) * W * sg; t = 1 - v; return np.stack([x, height(x, t) + off, sg * hs * t], -1)
            return f
        if mat == 'thatch':
            for sg in (1, -1):
                th = .30; F = side(sg)
                def top(u, v, F=F): 
                    p = F(u, v); e = np.minimum(np.minimum(u, 1 - u) * W / .35, 1); r = np.minimum(v * ls / .4, 1); return p + V(0, 1, 0) * (th * np.sqrt(np.clip(e, 0, 1)) * (.45 + .55 * np.sqrt(np.clip(r, 0, 1))) + (fbm(p, 1.6, 7) - .5) * .10)[:, None], np.stack([u * W, v * ls], -1)
                s.surf('thatch', top, [14, 8, 4][s.lod] + 2, [9, 5, 2][s.lod] + 1, tint=tint)
                def but(u, v, F=F, top=top): a = F(u, 0 * v + .012); b, _ = top(u, 0 * v); return a * (1 - v)[:, None] + b * v[:, None] + V(0, 0, 0), np.stack([u * W, v * .4], -1)
                s.surf('thatch', but, [16, 8, 4][s.lod], 2, tint=np.array(tint) * .62)
                for e, fl in ((0., 1), (1., -1)):
                    def gab(u, v, F=F, top=top, e=e): a = F(0 * u + e, u); b, _ = top(0 * u + e, u); b = b + V(0, .14, 0); return a * (1 - v)[:, None] + b * v[:, None], np.stack([u * ls, v * .4], -1)
                    s.surf('thatch', gab, [9, 5, 2][s.lod], 1, tint=np.array(tint) * .65, flip=(e == 0.))
            # ridge roll with ligger pattern
            R = np.linspace(-.5, .5, 2 + [12, 5, 2][s.lod]) * (W - .1); pth = np.stack([R, height(R, 0 * R) + .30, 0 * R], -1); a = np.linspace(-.42, 1.42, 9) * np.pi; s.sweep('thatch', pth, np.stack([-.36 * np.cos(np.linspace(-.1, 1.1, 9) * np.pi), .20 * np.sin(np.linspace(-.1, 1.1, 9) * np.pi)], -1), tint=np.array(tint) * .82)
            if s.lod == 0:
                for i in range(int(W / .4)):
                    x = -W / 2 + .3 + i * .4
                    for sg in (-1, 1): s.beam((x, float(height(np.array([x]), np.array([.02]))[0]) + .50, sg * .06), (x + .2, float(height(np.array([x]), np.array([.10]))[0]) + .40, sg * .42), .02, .02, out=(0, 1, 0), seg=1, bevel=.004, tint=(.75, .68, .55))
        else:
            for sg in (1, -1): s.shingles(mat, side(sg), W, ls, course, width, thick, tint)
            R = np.linspace(-.5, .5, max(2, int(W / (.38 if s.lod == 0 else 1.6 if s.lod == 1 else 9)) + 1)) * W   # ridge caps
            for a, b in zip(R[:-1], R[1:]):
                ya, yb = height(np.array([a, b]), np.zeros(2)); k = s.rng.uniform(-.012, .012) if s.lod == 0 else 0
                for sg in (-1, 1): c = V(0, -math.sin(math.radians(pitch)), sg * math.cos(math.radians(pitch))) * .19; n = V(0, math.cos(math.radians(pitch)), sg * math.sin(math.radians(pitch))) * .045; A, B_ = V(a - .01, ya + .03 + k, 0), V(b + .03, yb + .015 + k, 0); s.hexa(mat, [A + c, A + c + n, A + V(0, -.01, 0), A + V(0, .05, 0), B_ + c, B_ + c + n, B_ + V(0, -.01, 0), B_ + V(0, .05, 0)], bevel=.008, tint=np.array(tint) * s.var(.12) * .85)
        # under side and rafters
        for sg in (1, -1):
            f = side(sg, -.045); s.surf('planks', lambda u, v, f=f: (f(u, v), np.stack([v * ls, u * W], -1)), [5, 2, 1][s.lod], [3, 1, 1][s.lod], tint=DARK * .8, flip=True)
            if rafters and s.lod == 0:
                n = max(2, round(W / .62))
                for i in range(n + 1):
                    x = (-.5 + i / n) * (W - .26); t0, t1 = 1.0, .0 if inner else (d / 2 - .2) / hs; ha, hb = height(np.array([x, x]), np.array([t0, t1])); s.beam((x, ha - .10, sg * hs * t0 * .985), (x, hb - .10, sg * hs * t1), .09, .12, out=(0, 1, 0), seg=2, tint=DARK * s.var(.1))
            if s.lod < 2:   # barge boards
                for e in (-1, 1):
                    q = np.linspace(1.02, .0, 5 - 2 * s.lod); x = np.full(len(q), e * (W / 2 + .015)); y = height(x, q) - .06; pts = np.stack([x, y, sg * hs * q], -1)
                    for a, b in zip(pts[:-1], pts[1:]): s.beam(a, b, .22, .045, out=(e, 0, 0), seg=1, tint=s.tv(.06) * .9, bevel=.008)
        # gable walls
        for gi, (e, a) in enumerate(((1, np.pi / 2), (-1, -np.pi / 2))):
            if not ends[gi]: continue
            with s.push((e * w / 2, yE, e * d / 2), RY(a)):
                H = rise - .05; ops = gops[gi].get('ops', []); st = gops[gi].get('style', walls); mt = {'timber': 'plaster', 'plank': 'planks', 'stone': 'fieldstone', 'ashlar': 'ashlar', 'plaster': 'plaster'}[st]; tp = lambda x: np.clip(H * (1 - np.abs(x / d * 2 - 1)), .0, H)
                if ops:  # split round one centred opening
                    o = ops[0]; x0, x1, yb, yt = o['x'] - o['w'] / 2, o['x'] + o['w'] / 2, o['y'], o['y'] + o['h']; T_ = s.pl if mt == 'plaster' else 1.; res = .5
                    s.panel(mt, (0, 0, 0), (1, 0, 0), x0, H, top=lambda x: np.clip(H * 2 * x / d, .001, None), tint=T_); s.panel(mt, (x1, 0, 0), (1, 0, 0), d - x1, H, top=lambda x: np.clip(H * 2 * (d - x1 - x) / d, .001, None), tint=T_); s.panel(mt, (x0, 0, 0), (1, 0, 0), x1 - x0, yb, tint=T_); s.panel(mt, (x0, yt, 0), (1, 0, 0), x1 - x0, H - yt, top=lambda x: np.clip(H * (1 - np.abs((x + x0) / d * 2 - 1)) - yt, .001, None), tint=T_, uvo=(x0, yt)); s.window(o['x'], o['y'], o['w'], o['h'], o.get('glass', 'window_lit'), o.get('sh', False))
                else: s.panel(mt, (0, 0, 0), (1, 0, 0), d, H, top=tp, bulge=.015, tint=s.pl if mt == 'plaster' else 1.)
                if inner: s.panel('plaster', (d, 0, -s.thick), (-1, 0, 0), d, H, top=tp, tint=s.pl * .9)
                if st in ('timber', 'plank') and s.lod < 2:
                    Z = .012; s.beam((.1, .09, Z), (d - .1, .09, Z), .19, .17, tint=s.tv())
                    for sg in (0, 1): f = (lambda x: x) if sg == 0 else (lambda x: d - x); s.beam((f(.12), .02, Z), (f(d / 2 - .02), H - .12, Z), .16, .15, tint=s.tv())
                    if st == 'timber':
                        yc = H * .52 if not ops else ops[0]['y'] + ops[0]['h'] + .18; xa = yc / H * d / 2; s.beam((xa, yc, Z), (d - xa, yc, Z), .15, .15, tint=s.tv()); yk = yc
                        if H - yc > .5: s.beam((d / 2, yc, Z), (d / 2, H - .15, Z), .14, .14, tint=s.tv())
                        n = max(2, round(d / 1.1))
                        for i in range(1, n):
                            x = d * i / n; yt_ = min(yc, H * (1 - abs(x / d * 2 - 1)) - .1)
                            if yt_ > .35 and not any(abs(x - o['x']) < o['w'] / 2 + .15 for o in ops): s.beam((x, .18, Z), (x, yt_, Z), .13, .14, tint=s.tv())
                        if s.lod == 0 and d > 4: s.beam((d * .5 - .1, .2, Z - .004) if not ops else (d * .30, .2, Z - .004), (d * .22, yc * .72, Z - .004), .11, .13, tint=s.tv()); s.beam((d * .5 + .1, .2, Z - .004) if not ops else (d * .70, .2, Z - .004), (d * .78, yc * .72, Z - .004), .11, .13, tint=s.tv())
        return rise
    def dormer(s, x, z_face, y0, w=1.5, h=1.15, pitch=48, back=2.4, mat='shingle', tint=1.):
        """Small gabled dormer; face at z_face looking +z."""
        with s.push((x, 0, z_face)):
            with s.push((-w / 2, 0, 0)): s.wall(w, h, [dict(x=w / 2, y=.18, w=.72, h=.82, sh=False)], 'timber', y0=y0, collide=False)
            if s.lod < 2:
                for sg in (-1, 1): s.beam((sg * (w / 2 - .05), y0, 0), (sg * (w / 2 - .05), y0 + h, 0), .15, .17, tint=s.tv())
            for sg in (-1, 1):
                with s.push((sg * w / 2, 0, 0 if sg > 0 else -back), RY(np.pi / 2 * sg)): s.panel('plaster', (0, y0, 0), (1, 0, 0), back, h, tint=s.pl * .92)
            with s.push((0, 0, -back / 2 + .05), RY(np.pi / 2)): s.gable(back, w, y0 + h, pitch, oe=.22, og=.22, mat=mat, sag=.02, kick=.02, tint=tint, ends=(False, True) if False else (True, False), rafters=False, course=.22, width=.2)
    def chimney(s, x, z, y0, y1, w=.9, d=.75, shoulder=None, pots=2, mat='fieldstone'):
        prof = [(0, y0), (0, y1)] if shoulder is None else [(.42, y0), (.42, shoulder), (0, shoulder + .75), (0, y1)]
        c = [(x - w / 2, 0, z + d / 2), (x + w / 2, 0, z + d / 2), (x + w / 2, 0, z - d / 2), (x - w / 2, 0, z - d / 2)]; hs = [y0]; 
        while hs[-1] < y1 - .01: hs.append(min(y1, hs[-1] + (.6 if s.lod == 0 else 3)))
        P = [(float(np.interp(h, [q[1] for q in prof], [q[0] for q in prof])) + (s.rng.uniform(-.018, .018) if s.lod == 0 else 0), h) for h in sorted(set(hs + ([shoulder, shoulder + .75] if shoulder else [])))]
        s.sweep(mat, c, P, closed=True, tint=1.); cap = [(-.02, y1 - .30), (.07, y1 - .24), (.07, y1 - .12), (.02, y1 - .08), (.02, y1 - .02), (.09, y1 + .02), (.09, y1 + .12), (-.05, y1 + .16)]; s.sweep('castle_trim', c, cap, closed=True, band='plain', tint=.85); s.box('timber', (x, y1 + .10, z), (w / 2 - .02, .04, d / 2 - .02), tint=(.12, .11, .10), bevel=0)
        if s.lod == 0:
            n = int((y1 - y0 - .4) / .34)
            for i in range(n):
                h = y0 + .34 * (i + .5); o = float(np.interp(h, [q[1] for q in prof], [q[0] for q in prof])); 
                if shoulder and shoulder - .2 < h < shoulder + .9: continue
                for sx in (-1, 1):
                    for sz in (-1, 1): a, b = (.30, .20) if (i + (sx > 0)) % 2 else (.20, .30); s.box('castle_trim', (x + sx * (w / 2 + o - a / 2 + .022), h, z + sz * (d / 2 + o - b / 2 + .022)), (a / 2, .16, b / 2), bevel=.02, jit=.006, band='plain', tint=s.var(.16))
        for i in range(pots):
            px = x + (i - (pots - 1) / 2) * w * .46
            with s.push((px, y1 + .12, z)): s.lathe('plaster', [(.13, 0), (.11, .32), (.135, .36), (.135, .42), (.09, .42), (.08, .1)], 10, tint=(.62, .40, .30))
    def steps(s, x, z, w, h, n, run=.3, depth_in=.15):
        for i in range(n): y = h * (n - i) / n - .0; s.box('castle_trim', (x, y - h / n / 2 - .04, z + run * (i + .5) - depth_in), (w / 2 + .06 * i, h / n / 2 + .04, run / 2 + .02), bevel=.03, jit=.008, band='plain', tint=s.var(.1)); s.col((x, y / 2, z + run * (i + .5)), (w / 2 + .06 * i, y / 2, run / 2))
    def planks(s, x0, x1, z0, z1, y, along='x', w=.22, t=.035, mat='planks', tint=DARK, up=True):
        """Board floor (up) or ceiling."""
        if s.lod == 2: return
        L, W = (x1 - x0, z1 - z0) if along == 'x' else (z1 - z0, x1 - x0); n = max(1, int(W / (w if s.lod == 0 else 2)))
        s.panel(mat, (x0, y, z1) if up else (x0, y, z0), (1, 0, 0), x1 - x0, z1 - z0, uy=(0, 0, -1) if up else (0, 0, 1), res=1.2, tint=tint)
    def warp(s, k=.05):
        sd = 17
        for a in s.m.values():
            for i, p in enumerate(a['p']): y = np.clip(p[:, 1:2] / 6, 0, 1.3); a['p'][i] = p + np.stack([fbm(p, .22, sd) - .5, (fbm(p, .22, sd + 3) - .5) * .8, fbm(p, .22, sd + 6) - .5], -1) * 2 * k * y
    def lantern_hook(s, x, y, z): s.box('iron', (x, y, z + .18), (.012, .012, .2), bevel=.003); s.box('iron', (x, y - .12, z + .30), (.008, .10, .008), bevel=0)
    def braces(s, L, y, out, n):  # curved jetty brackets
        for i in range(n + 1):
            x = .1 + (L - .2) * i / n; pts = [(x, y - .62, .02), (x, y - .30, .10), (x, y - .07, out - .06)]
            for a, b in zip(pts[:-1], pts[1:]): s.beam(a, b, .13, .13, out=(0, .3, 1), seg=1, tint=s.tv())
            s.beam((x, y + .02, -.3), (x, y + .02, out + .12), .16, .18, out=(0, 1, 0), seg=1, tint=s.tv())
