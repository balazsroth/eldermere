"""Mereford buildings. python -I houses.py <scratch-root> [name...] -> rawglb/house_<name>.glb and meta/houses.json"""
import sys, os, json, math
import numpy as np
S = sys.argv[1] + '/'; H_ = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [H_]
from arch import *
OAK = np.array([1., .97, .93]); DARK = OAK * .72
class House(Builder):
    # LOD2 plaster is darker: it stands in for the timber frame that this level drops
    def __init__(s, seed, lod, plaster=(1, 1, 1), trim=(.62, .74, .72), timber=1.): super().__init__(seed, lod); s.cols = []; s.pl = np.array(plaster, float) * (.76 if lod == 2 else 1); s.tr = np.array(trim, float); s.tb = timber; s.door = None; s.thick = .24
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
                        for yy in (.18, .82): s.box('iron', (sg * hw * .3, h * yy, .039), (hw * .3, .016, .003), bevel=0, tint=1)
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
                        s.box('iron', (w * .42, h * yy, .034), (w * .40, .028, .006), bevel=0, tint=1)
                        if l == 0:
                            for k in range(5): s.box('iron', (w * (.08 + .17 * k), h * yy, .042), (.013, .013, .006), R=rotm((0, 0, 1), .785), bevel=0)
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
                for i in range(n): w = .34 if i % 2 else .2; s.box(mat, (x + sg * w / 2, y0 + c * (i + .5), -.04), (w / 2, c / 2 - .006, .08 + z), bevel=.018, jit=.004, band='plain', tint=s.var(.12), skip=('z-',))
        m = 5 if x1 - x0 > .7 else 3; W = x1 - x0 + .5
        if s.lod == 0:
            for i in range(m): a = (i + .5) / m; k = (a - .5) * .28; s.box(mat, ((x0 + x1) / 2 + (a - .5) * W, y1 + .17, -.03), (W / m / 2 - .005, .17, .09 + z), R=rotm((0, 0, 1), -k), bevel=.018, band='plain', tint=s.var(.12), skip=('z-',))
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
                        for i in range(n if s.lod == 0 else 0): a, b = (.42, .26) if i % 2 else (.26, .42); s.box('castle_trim', (cx + x * (w / 2 - a / 2 + .025), y0 + c * (i + .5), cz + z * (d / 2 - b / 2 + .025)), (a / 2, c / 2 - .006, b / 2), bevel=.02, jit=.005, band='plain', tint=s.var(.13), skip=('x+' if x < 0 else 'x-', 'z+' if z < 0 else 'z-'))
    def plinth(s, w, d, y0, y1, out=.09, cx=0., cz=0., gaps=()):
        """Fieldstone footing with sloped top, reaching below ground."""
        P = [(cx - w / 2, 0, cz + d / 2), (cx + w / 2, 0, cz + d / 2), (cx + w / 2, 0, cz - d / 2), (cx - w / 2, 0, cz - d / 2)]
        for i in range(4):
            a, b = np.array(P[i]), np.array(P[(i + 1) % 4]); L = np.linalg.norm(b - a); ux = (b - a) / L
            with s.push(a, np.stack([ux, V(0, 1, 0), np.cross(ux, V(0, 1, 0))], 1)):
                s.panel('fieldstone', (-out, y0, out), (1, 0, 0), L + 2 * out, y1 - y0 - .06, bulge=.05, ns=i, uvo=(i * 3.3, 0)); s.quad('castle_trim', -out, 0, 0, 0, 0) if False else None
                s.hexa('castle_trim', [[-out - .02, y1 - .10, -.1], [-out - .02, y1 - .10, out + .03], [-out - .02, y1 + .0, -.1], [-out - .02, y1 - .035, out + .02], [L + out + .02, y1 - .10, -.1], [L + out + .02, y1 - .10, out + .03], [L + out + .02, y1, -.1], [L + out + .02, y1 - .035, out + .02]], bevel=.02, band='thin', skip=('z-',), tint=.9)
    # ---- roofs, ridge along local x
    def gable(s, w, d, yE, pitch, oe=.32, og=.4, mat='shingle', sag=.10, kick=.12, tint=1., walls='timber', gops=({}, {}), y_ridge=True, inner=False, course=.29, width=.31, thick=.032, ends=(True, True), rafters=True):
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
            R = np.linspace(-.5, .5, 2 + [12, 5, 2][s.lod]) * (W - .1); pth = np.stack([R, height(R, 0 * R) + .16, 0 * R], -1); a = np.linspace(-.42, 1.42, 9) * np.pi; zz_ = np.linspace(.58, -.58, 11); yy_ = lambda z: .24 - np.sqrt(z * z + .012) * tn * .86; s.sweep('thatch', pth, np.concatenate([[[.58, yy_(.58) - .16]], np.stack([zz_, yy_(zz_)], -1), [[-.58, yy_(.58) - .16]]]), tint=np.array(tint) * .82)
            if s.lod == 0:       # hazel liggers pin the ridge
                Y = lambda x, z: float(height(np.array([x]), np.zeros(1))[0]) + .175 + float(yy_(z)); m = max(2, int(W / 1.2)); X = np.linspace(-W / 2 + .1, W / 2 - .1, m + 1); k = dict(seg=1, bevel=0, out=(0, 1, 0), tint=(.62, .52, .40))
                for sg in (-1, 1):
                    for z in (.16, .50):
                        for a, b in zip(X[:-1], X[1:]): s.beam((a, Y(a, z), sg * z), (b, Y(b, z), sg * z), .028, .025, **k)
                    q = np.linspace(X[0], X[-1], m * 3 + 1)
                    for i, (a, b) in enumerate(zip(q[:-1], q[1:])): z0, z1 = ((.16, .5), (.5, .16))[i % 2]; s.beam((a, Y(a, z0), sg * z0), (b, Y(b, z1), sg * z1), .024, .02, **k)
        else:
            for sg in (1, -1): s.shingles(mat, side(sg), W, ls, course, width, thick, tint)
            R = np.linspace(-.5, .5, max(2, int(W / (.38 if s.lod == 0 else 1.6 if s.lod == 1 else 9)) + 1)) * W   # ridge caps
            for a, b in zip(R[:-1], R[1:]):
                ya, yb = height(np.array([a, b]), np.zeros(2)); k = s.rng.uniform(-.012, .012) if s.lod == 0 else 0
                for sg in (-1, 1): c = V(0, -math.sin(math.radians(pitch)), sg * math.cos(math.radians(pitch))) * .19; n = V(0, math.cos(math.radians(pitch)), sg * math.sin(math.radians(pitch))) * .045; A, B_ = V(a - .01, ya + .03 + k, 0), V(b + .03, yb + .015 + k, 0); s.hexa(mat, [A + c, A + c + n, A + V(0, -.01, 0), A + V(0, .05, 0), B_ + c, B_ + c + n, B_ + V(0, -.01, 0), B_ + V(0, .05, 0)], bevel=.008, tint=np.array(tint) * s.var(.12) * .85)
        for sg in (1, -1):     # fascia closes the eaves
            f = side(sg); s.surf('timber' if mat != 'thatch' else 'thatch', lambda u, v, f=f, sg=sg: (f(u, 0 * v + .004) + np.stack([0 * u, -.13 + .15 * v, 0 * u + sg * .004], -1), np.stack([u * W, v * .15], -1)), [6, 2, 1][s.lod], 1, tint=DARK * .8)
        # under side and rafters
        for sg in (1, -1):
            f = side(sg, -.045); s.surf('planks', lambda u, v, f=f: (f(u, v), np.stack([v * ls, u * W], -1)), [5, 2, 1][s.lod], [3, 1, 1][s.lod], tint=DARK * .8, flip=True)
            if rafters and s.lod == 0:
                n = max(2, round(W / .8))
                for i in range(n + 1):
                    x = (-.5 + i / n) * (W - .26); t0, t1 = 1.0, .0 if inner else (d / 2 - .2) / hs; ha, hb = height(np.array([x, x]), np.array([t0, t1])); s.beam((x, ha - .10, sg * hs * t0 * .985), (x, hb - .10, sg * hs * t1), .09, .12, out=(0, 1, 0), seg=1, bevel=0, tint=DARK * s.var(.1))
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
                    for sz in (-1, 1): a, b = (.30, .20) if (i + (sx > 0)) % 2 else (.20, .30); s.box('castle_trim', (x + sx * (w / 2 + o - a / 2 + .022), h, z + sz * (d / 2 + o - b / 2 + .022)), (a / 2, .16, b / 2), bevel=.02, jit=.006, band='plain', tint=s.var(.16), skip=('x+' if sx < 0 else 'x-', 'z+' if sz < 0 else 'z-'))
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
        s.panel('planks', (-.02, y + .015, -.35), (1, 0, 0), L + .04, out + .36, uy=(0, 0, 1), res=1.5, tint=DARK * .8)
        for i in range(n + 1):
            x = .1 + (L - .2) * i / n; pts = [(x, y - .40, .04), (x, y - .22, .12), (x, y - .05, out - .06)]
            for a, b in zip(pts[:-1], pts[1:]): s.beam(a, b, .13, .13, out=(0, .3, 1), seg=1, tint=s.tv())
            s.beam((x, y + .02, -.3), (x, y + .02, out + .12), .16, .18, out=(0, 1, 0), seg=1, tint=s.tv())
    # ---- interiors
    def room(s, w, d, y, h, cx=0., cz=0., beams=5, along='z', ceil=True, floor='planks'):
        x0, x1, z0, z1 = cx - w / 2, cx + w / 2, cz - d / 2, cz + d / 2; s.panel(floor, (x0, y, z1), (1, 0, 0), w, d, uy=(0, 0, -1), res=1., tint=.95); s.col((cx, y - .25, cz), (w / 2 + .2, .25, d / 2 + .2))
        if ceil:
            s.panel('planks', (x0, y + h, z0), (1, 0, 0), w, d, uy=(0, 0, 1), res=1.2, tint=DARK * .9)
            for i in range(beams):
                q = (i + .5) / beams
                if along == 'z': x = x0 + w * q; s.beam((x, y + h - .10, z0), (x, y + h - .10, z1), .20, .22, out=(0, 1, 0), tint=DARK * s.var(.1))
                else: z = z0 + d * q; s.beam((x0, y + h - .10, z), (x1, y + h - .10, z), .20, .22, out=(0, 1, 0), tint=DARK * s.var(.1))
    def post(s, x, z, y0, y1, w=.24, knee=(-1, 1), col=True):
        t = s.tv(); s.beam((x, y0, z), (x, y1, z), w, w, tint=t); s.box('castle_trim', (x, y0 + .06, z), (w * .85, .08, w * .85), bevel=.02, band='plain')
        if knee and s.lod < 2:
            for sg in knee: s.beam((x, y1 - .75, z), (x + sg * .62, y1 - .05, z), .13, .13, seg=1, tint=t)
        if col: s.col((x, (y0 + y1) / 2, z), (w / 2, (y1 - y0) / 2, w / 2))
    def hearth(s, x, z, y, yaw, w=2.2, h=2.9, d=.75):
        """Inglenook with a timber bressumer; opening faces local +z."""
        with s.push((x, y, z), RY(yaw)):
            for sg in (-1, 1): s.panel('fieldstone', (sg * w / 2 - .22, 0, d), (1, 0, 0), .44, 1.35, bulge=.03, uvo=(sg, 0)); s.panel('fieldstone', (sg * w / 2 + .22, 0, d), (0, 0, -1), d, h, bulge=.03) if sg > 0 else s.panel('fieldstone', (-w / 2 - .22, 0, 0), (0, 0, 1), d, h, bulge=.03)
            for sg in (-1, 1): s.panel('fieldstone', (sg * (w / 2 - .22), 0, 0 if sg > 0 else d), (0, 0, 1 if sg > 0 else -1), d, 1.35, tint=.5, bulge=.02)
            s.panel('fieldstone', (-w / 2 + .2, 0, .06), (1, 0, 0), w - .4, 1.5, tint=.32, bulge=.03); s.panel('fieldstone', (-w / 2 - .22, 1.55, d), (1, 0, 0), w + .44, h - 1.55, bulge=.03); s.beam((-w / 2 - .3, 1.45, d - .1), (w / 2 + .3, 1.45, d - .1), .26, .34, tint=DARK); s.box('castle_trim', (0, 1.62, d + .02), (w / 2 + .32, .05, .16), bevel=.02, band='plain'); s.box('castle_trim', (0, .06, d * .6), (w / 2 + .1, .09, d * .6 + .18), bevel=.03, band='plain')
            for i in range(4): a = i * 1.7; s.beam((-.3 + .05 * i, .2 + .05 * i, d * .45 - .2 * math.cos(a)), (.32 - .04 * i, .22 + .05 * i, d * .45 + .2 * math.cos(a)), .10, .10, seg=1, tint=(.22, .2, .19))
            s.box('ember', (0, .17, d * .45), (.3, .03, .17), bevel=.0); s.col((0, h / 2, d / 2), (w / 2 + .22, h / 2, d / 2))
    def door_meta(s, x, y, z, yaw=0.): p = s.M @ V(x, y, z) + s.T; f = s.M @ V(math.sin(yaw), 0, math.cos(yaw)); s.door = [round(float(v), 3) for v in p] + [round(math.degrees(math.atan2(f[0], f[2])), 1)]
    def sign(s, x, y, z, bell=True):
        s.beam((x, y, z), (x, y, z + 1.25), .09, .11, out=(0, 1, 0), tint=DARK); s.beam((x, y - .5, z), (x, y - .04, z + .62), .07, .08, out=(1, 0, 0), seg=1, tint=DARK)
        if s.lod == 0:
            for dz in (.45, 1.05): s.box('iron', (x, y - .14, z + dz), (.008, .09, .008), bevel=0)
        s.box('planks', (x, y - .60, z + .75), (.028, .37, .44), bevel=.012, grain=1, tint=(.42, .62, .66)); 
        for dy, dz, a, b in ((.37, 0, .035, .47), (-.37, 0, .035, .47)): s.box('timber', (x, y - .6 + dy, z + .75), (.04, a, b), tint=DARK)
        for dz in (-.45, .45): s.box('timber', (x, y - .6, z + .75 + dz), (.04, .37, .035), tint=DARK)
        if bell and s.lod < 2:
            with s.push((x, y - .80, z + .75), np.diag([.32, 1, 1])): s.lathe('iron', [(.25, 0), (.24, .05), (.17, .14), (.14, .30), (.09, .38), (0, .40)], 14, tint=(2.8, 2., .85)); s.lathe('iron', [(0, -.08), (.05, -.05), (.05, 0)], 8, tint=(2.8, 2., .85))
    def barge_bench(s): pass
W_ = lambda x, y=.95, w=.95, h=1.15, **k: dict(x=x, y=y, w=w, h=h, **k)
D_ = lambda x, w=1.0, h=2.05, **k: dict(dict(x=x, y=0., w=w, h=h, kind='door'), **k)
F0 = .36          # floor height above ground
def shell(s, w, d, h, y0=F0, cz=0.): s.col((0, y0 + h / 2 - .2, cz), (w / 2, h / 2 + .2, d / 2))
def house_a(s):
    """Two storeys: stone below, jettied timber frame above."""
    w, d, j = 7.2, 5.6, .5; s.plinth(w, d, -1., F0); s.rect(w, d, F0, 2.45, dict(f=[W_(1.35), D_(3.5), W_(5.8, w=1.2)], r=[W_(2.8)], b=[W_(2.), W_(5.2)], l=[]), 'stone'); s.steps(0 - .1, d / 2 + .1, .75, F0, 2); s.door_meta(-.1, F0, d / 2)
    y1 = F0 + 2.45; s.rect(w + .06, d + j, y1, 2.35, dict(f=[W_(1.5, .75, h=1.05), W_(3.65, .75, 1.5, 1.05), W_(5.8, .75, h=1.05)], r=[W_(2.0, .8), W_(4.3, .8)], b=[W_(1.8, .8), W_(5.3, .8)], l=[W_(3.0, .8)]), cz=j / 2)
    if s.lod < 2:
        with s.push((-w / 2, 0, d / 2)): s.braces(w, y1, j, 5)
    with s.push((0, 0, j / 2)): s.gable(w, d + j, y1 + 2.35, 52, gops=(dict(ops=[dict(x=(d + j) / 2, y=.55, w=.8, h=1.)]), {})); s.dormer(-1.5, 2.45, y1 + 2.35 + .72, 1.45, 1.1)
    s.chimney(-w / 2 - .42, -.4, -.6, 9.9, 1.05, .85, shoulder=3.4); shell(s, w, d, 5., cz=j / 4); s.col((-w / 2 - .42, 1.6, -.4), (.9, 1.8, .8)); return w, d + j
def house_b(s):
    """Thatched cottage with a plank lean-to."""
    w, d = 8.4, 5.2; s.plinth(w, d, -1., F0); s.rect(w, d, F0, 2.35, dict(f=[W_(1.4, .8), D_(3.6, .98, 1.95), W_(5.4, .8), W_(7.2, .8)], r=[W_(2.6, .8)], b=[W_(2.2, .8), W_(6., .8)], l=[W_(3.4, .8)])); s.steps(-.6, d / 2 + .1, .7, F0, 2); s.door_meta(-.6, F0, d / 2)
    s.gable(w, d, F0 + 2.35, 50, mat='thatch', tint=np.array([.80, .70, .60]), oe=.5, og=.42, sag=.16, kick=.05, rafters=False, gops=(dict(ops=[dict(x=d / 2, y=.75, w=.65, h=.8)]), {})); s.chimney(1.8, -.35, 4.2, 7.6, .95, .8, pots=1)
    with s.push((w / 2 + 1.25, 0, -.5)):
        s.rect(2.5, 3.6, .05, 1.95, dict(f=[D_(1.2, 1.0, 1.75, y=0)], r=[], b=[], l=None), 'plank')
        with s.push((-1.25, 0, 0), RY(np.pi / 2)):   # single pitch
            L, a = 4.2, 2.9; f = lambda u, v: np.stack([(u - .5) * L, 1.9 + v * 1.0, a - a * v], -1); s.shingles('shingle', f, L, math.hypot(a, 1.), tint=.95); s.surf('planks', lambda u, v: (f(u, v) - [0, .05, 0], np.stack([v * 3, u * L], -1)), 3, 1, tint=DARK * .8, flip=True)
            for sg in (-1, 1): s.add('planks', [(sg * 1.8, 1.9, 0), (sg * 1.8, 1.9, 2.5), (sg * 1.8, 2.85, 0)], [(sg, 0, 0)] * 3, [(0, 0), (2, 0), (0, -.8)], [(0, 1, 2)] if sg < 0 else [(0, 2, 1)], .9)
        s.col((0, 1., 0), (1.25, 1.2, 1.8))
    shell(s, w, d, 2.6); return w + 2.5, d
def house_c(s):
    """Tall narrow town house, gable to the street, two jetties."""
    with s.push(R=RY(-np.pi / 2)):      # local +x faces the street
        w, d, j = 7.0, 5.0, .42; s.plinth(w, d, -1., F0); s.rect(w, d, F0, 2.5, dict(r=[D_(1.15), W_(3.35, .85, 1.7, 1.2, box=True)], f=[W_(2.), W_(5.)], b=[W_(3.)], l=[W_(2.5)]), 'stone')
        with s.push((w / 2 + .1, 0, 1.35), RY(np.pi / 2)): s.steps(0, 0, .7, F0, 2)
        s.door_meta(w / 2, F0, 1.35, np.pi / 2); y = F0 + 2.5
        for i in (1, 2):
            W = w + j * i; cx = j * i / 2
            with s.push((cx, 0, 0)):
                s.rect(W, d + .05 * i, y, 2.3, dict(r=[W_(1.25, .75, 1.0), W_(3.75, .75, 1.0)] if i == 1 else [W_(1.1, .75, .8), W_(2.5, .75, .9), W_(3.9, .75, .8)], f=[W_(2., .75), W_(5.4, .75)], b=[W_(3.5, .75)], l=[W_(2.5, .75)]))
                if s.lod < 2:
                    with s.push((W / 2 - j, 0, d / 2), RY(np.pi / 2)): s.braces(d, y, j, 4)
            y += 2.3
        with s.push((j, 0, 0)): s.gable(w + 2 * j, d + .1, y, 56, gops=(dict(ops=[dict(x=d / 2 + .05, y=.7, w=.85, h=1.1, sh=True)]), {}), og=.5)
        s.chimney(-1.6, -.6, y + 1.5, y + 4.9, .85, .75); shell(s, w, d, 7.2); return d + .1, w + 2 * j
def house_d(s):
    """L-shaped house with a cross gable towards the street."""
    w, d = 9.2, 5.2; s.plinth(w, d, -1., F0); s.plinth(4.2, 2.4, -1., F0, cx=-2.4, cz=d / 2 + 1.1); s.rect(w, d, F0, 2.5, dict(f=[D_(5.4), W_(7.4, w=1.3, box=True)], r=[W_(1.6), W_(3.7)], b=[W_(2.), W_(4.6), W_(7.4)], l=[W_(2.6)])); s.steps(.8, d / 2 + .1, .7, F0, 2); s.door_meta(.8, F0, d / 2)
    s.rect(4.2, 2.4, F0, 2.5, dict(f=[W_(2.1, w=1.6)], r=[], l=[W_(1.2, w=.8)], b=None), cx=-2.4, cz=d / 2 + 1.1, style='stone'); y = F0 + 2.5; s.gable(w, d, y, 50, kick=.1); s.chimney(3.1, -.5, 5., 8.4, 1., .8)
    with s.push((-2.4, 0, 0)):
        y1 = y; s.rect(4.3, 2.4 + .35, y1, .9, dict(f=[], r=[], l=[], b=None), cz=d / 2 + 1.1 + .17); z1 = d / 2 + 2.3 + .35
        with s.push((0, 0, z1 / 2), RY(-np.pi / 2)): s.gable(z1, 4.3, y1 + .9, 52, gops=(dict(ops=[dict(x=2.15, y=.35, w=1.1, h=1.15, sh=True)]), {}), ends=(True, False))
        if s.lod < 2:
            with s.push((-2.1, 0, d / 2 + 2.3)): s.braces(4.2, y1, .35, 3)
    for px in (-.05, 1.75): s.post(px, d / 2 + 1.35, F0 * 0, 2.35, .17, knee=())     # porch
    with s.push((.85, 0, d / 2)): f = lambda u, v: np.stack([(u - .5) * 2.4, 2.35 + .75 * v, 1.65 * (1 - v)], -1); s.shingles('shingle', f, 2.4, 1.8); s.surf('planks', lambda u, v: (f(u, v) - [0, .05, 0], np.stack([v * 2, u * 2.4], -1)), 2, 1, tint=DARK * .8, flip=True); s.beam((-1.1, 2.33, 1.35), (1.1, 2.33, 1.35), .15, .16, out=(0, 0, 1), tint=DARK)
    shell(s, w, d, 2.8); s.col((-2.4, 1.6, d / 2 + 1.1), (2.1, 1.6, 1.25)); return w, d + 2.4
def house_e(s):
    """Long fieldstone farmhouse under slate, with a loft hatch."""
    w, d = 11., 5.4; s.plinth(w, d, -1., F0); s.rect(w, d, F0, 2.6, dict(f=[W_(1.5), D_(3.4), W_(5.2), dict(x=8.6, y=.0, w=2.0, h=2.2, kind='door')], r=[W_(2.7)], b=[W_(2.), W_(5.), W_(8.6)], l=[W_(2.7)]), 'stone'); s.steps(-2.1, d / 2 + .1, .7, F0, 2); s.steps(3.1, d / 2 + .1, 1.2, F0, 2); s.door_meta(-2.1, F0, d / 2)
    s.gable(w, d, F0 + 2.6, 45, mat='slate', walls='stone', tint=np.array([1.04, 1., .96]), gops=(dict(ops=[dict(x=d / 2, y=.5, w=.85, h=1.1, sh=True)], style='stone'), dict(style='stone')), sag=.14); s.dormer(-1.2, 1.95, F0 + 2.6 + .65, 1.4, 1., mat='slate'); s.dormer(3.1, 1.95, F0 + 2.6 + .65, 1.4, 1., mat='slate'); s.chimney(-w / 2 + .55, 0, 4.8, 7.9, 1., .85); s.chimney(w / 2 - 2.2, -.3, 4.9, 7.7, .85, .75, pots=1); shell(s, w, d, 2.9); return w, d
def inn(s):
    """The Drowned Bell: walkable taproom, jettied upper floors."""
    w, d, j, H = 13., 8., .55, 3.15; I = s.lod == 0; op = -1.65 if I else 0.; s.plinth(w, d, -1., F0)
    s.rect(w, d, F0, H, dict(f=[W_(1.7, w=1.5, h=1.3), W_(4.1, w=1.5, h=1.3), D_(6.5, 1.5, 2.35, open=op), W_(8.9, w=1.5, h=1.3), W_(11.3, w=1.5, h=1.3)], r=[W_(2.2, w=1.2), W_(5.8, w=1.2)], b=[W_(3.), D_(10.4, 1.4, 2.3)], l=[W_(1.5, w=1.2), W_(6.7, w=1.2)]), 'stone', inner=I)
    s.steps(0, d / 2 + .1, 1.05, F0, 2); s.steps(-3.9, 0, .01, .01, 1) if False else None; s.door_meta(0, F0, d / 2); y = F0 + H
    if I:
        s.room(w - .48, d - .48, F0 + .01, H - .02, beams=8); s.beam((-w / 2 + .3, y - .32, 0), (w / 2 - .3, y - .32, 0), .28, .28, out=(0, 1, 0), tint=DARK)
        for x in (-3.2, 3.2): s.post(x, 0, F0, y - .44, .26)
        s.hearth(-w / 2 + .24, -.2, F0 + .01, np.pi / 2, 2.4, H - .03)
        with s.push((3.9, F0, -1.9)):      # bar with shelves behind it
            s.box('planks', (0, .52, 0), (1.9, .52, .06), grain=1, tint=DARK * 1.1); s.box('planks', (0, 1.09, .05), (2.05, .04, .36), bevel=.02, grain=0, tint=1.05); s.box('timber', (0, .08, .08), (1.95, .07, .05)); s.box('planks', (-1.9, .52, -.62), (.05, .52, .6), grain=1, tint=DARK * 1.1); s.col((0, .55, 0), (2., .57, .3))
            for i in range(5): s.box('timber', (-1.9 + .95 * i, .55, .08), (.05, .5, .03), tint=DARK)
            for yy in (.55, 1.15, 1.75): s.box('planks', (0, yy, -1.62), (1.75, .025, .17), grain=0, tint=DARK)
            for x in (-1.75, 1.75): s.box('planks', (x, 1.0, -1.62), (.03, 1.0, .18), grain=1, tint=DARK)
            for yy in (.575, 1.175):
                for i in range(9): r = s.rng.uniform(.05, .075); s.lathe('plaster' if i % 3 else 'iron', [(r, 0), (r * 1.1, .1), (r * .8, .18), (r * .4, .22), (r * .4, .27), (0, .27)], 9, (-1.55 + .38 * i + s.rng.uniform(-.05, .05), yy, -1.62), tint=(s.rng.uniform(.35, .8), .45, .33) if i % 3 else 1.)
        for i in range(12): s.box('planks', (-w / 2 + 1.2 + i * .27, F0 + .26 * (i + 1) - .03, -d / 2 + .85), (.16, .03, .5), bevel=.01, tint=DARK * 1.1); s.col((-w / 2 + 1.2 + i * .27, F0 + .13 * (i + 1), -d / 2 + .85), (.14, .13 * (i + 1), .5))
        s.beam((-w / 2 + 1.0, F0 + .05, -d / 2 + 1.38), (-w / 2 + 4.3, F0 + 3.1, -d / 2 + 1.38), .06, .28, out=(0, 1, 0), tint=DARK)
    s.rect(w + .06, d + j, y, 2.5, dict(f=[W_(x, .8, 1.15, 1.15) for x in (1.6, 4.05, 6.5, 8.95, 11.4)], r=[W_(2.2, .8), W_(4.3, .8), W_(6.4, .8)], b=[W_(x, .8) for x in (2.2, 5., 8., 10.8)], l=[W_(2.8, .8), W_(5.8, .8)]), cz=j / 2)
    if s.lod < 2:
        with s.push((-w / 2, 0, d / 2)): s.braces(w, y, j, 8)
    yr = y + 2.5
    with s.push((0, 0, j / 2)):
        s.gable(w, d + j, yr, 50, sag=.18, og=.5, gops=(dict(ops=[dict(x=(d + j) / 2, y=.7, w=1.3, h=1.3, sh=True)]), dict(ops=[dict(x=(d + j) / 2, y=.7, w=1.3, h=1.3, sh=True)])))
        for x in (-4.2, 0, 4.2): s.dormer(x, 3.45, yr + .85, 1.6, 1.2, back=2.7)
    s.chimney(-w / 2 - .35, -.2, -.6, 14.2, 1.5, 1.2, shoulder=5.4, pots=3); s.chimney(3.4, -1.6, 9.5, 13.2, 1., .85); s.sign(1.75, y - .28, d / 2 + .1) ; s.col((-w / 2 - .4, 2.5, -.2), (1.0, 3.2, 1.0)); return w, d + j
def smithy(s):
    """Stone workshop with an open forge hall on timber posts."""
    w, d, H = 6., 6.4, 3.05; I = s.lod == 0; s.plinth(w, d, -1., .16); y0 = .16
    with s.push((-2.8, 0, 0)):
        s.rect(w, d, y0, H, dict(f=[W_(1.6, w=1.2), D_(4.1, 1.45, 2.35, open=-1.6 if I else 0.)], r=[dict(x=3.2, y=0., w=2.2, h=2.45, kind='void')], b=[W_(3.)], l=[W_(2.), W_(4.6)]), 'stone', inner=I); s.door_meta(1.1, y0, d / 2)
        if I: s.room(w - .48, d - .48, y0 + .01, H - .02, beams=5, floor='crypt_floor'); 
        s.gable(w, d, y0 + H, 47, mat='slate', walls='plank', tint=np.array([1.05, 1., .95]), gops=(dict(ops=[dict(x=d / 2, y=.8, w=.9, h=1.1, sh=False, glass='window_dark')], style='plank'), dict(style='plank')), sag=.12)
    s.plinth(.01, .01, 0, .1) if False else None; x0 = .22; L = 5.6; z0, z1 = -d / 2 + .1, d / 2 + .5      # forge hall
    s.panel('crypt_floor', (x0 - .1, .10, z1 + .1), (1, 0, 0), L + .3, z1 - z0 + .2, uy=(0, 0, -1), res=1.2, tint=.8); s.col((x0 + L / 2, 0, (z0 + z1) / 2), (L / 2 + .1, .10, (z1 - z0) / 2 + .1))
    for x in (x0 + 2.7, x0 + L - .1):
        for z in (z1 - .1, 0.2): s.post(x, z, .1, 2.75, .24, knee=(-1, 1) if x < 3.5 else (-1,))
    s.beam((x0 - .1, 2.78, z1 - .1), (x0 + L + .1, 2.78, z1 - .1), .22, .24, out=(0, 0, 1), tint=s.tv()); s.beam((x0 - .1, 3.0, 0.2), (x0 + L + .1, 3.0, .2), .2, .22, out=(0, 0, 1), tint=s.tv())
    with s.push((x0 - .2, 0, z0 - .1)): s.wall(L + .3, 2.75, [], 'stone', y0=.0, inner=False, collide=False)
    with s.push((x0 + L + .1, 0, z0 + .15), RY(np.pi)): s.wall(L + .3, 2.75, [W_(3.4, 1.1, 1., .9, sh=False)], 'stone', y0=.0, collide=False)
    s.col((x0 + L / 2, 1.5, z0), (L / 2, 1.5, .15)); hl = (z1 - z0) + .9; tn = math.tan(math.radians(24)); f = lambda u, v: np.stack([x0 - .15 + u * (L + .7), 2.93 + v * hl * .0 + (v * hl) * tn * .62, z1 + .5 - v * hl], -1); 
    s.shingles('slate', f, L + .7, hl * 1.04, tint=np.array([1.05, 1., .95])); s.surf('planks', lambda u, v: (f(u, v) - [0, .06, 0], np.stack([v * hl, u * L], -1)), 4, 3, tint=DARK * .7, flip=True)
    yb = 2.93 + hl * tn * .62
    if s.lod < 2: E_ = f(np.ones(2), np.array([-.01, 1.])); s.beam(E_[0] - [0, .06, 0], E_[1] - [0, .06, 0], .22, .05, out=(1, 0, 0), seg=1, tint=s.tv())
    for sg, x in ((1, x0 + L + .12),): s.add('planks', [(x, 2.75, z0), (x, 2.75, z1), (x, 2.95, z1), (x, yb - .15, z0)], [(1, 0, 0)] * 4, [(0, 0), (6 / 1.2, 0), (6 / 1.2, -.2), (0, -yb / 2.4)], [(0, 2, 1), (0, 3, 2)], .85)
    if s.lod < 2:
        for i in range(8 if I else 0): x = x0 + .1 + i * (L + .1) / 7; a, b = f(np.array([(x - x0 + .15) / (L + .7)]), np.array([.03]))[0], f(np.array([(x - x0 + .15) / (L + .7)]), np.array([.97]))[0]; s.beam(a - [0, .14, 0], b - [0, .14, 0], .10, .13, out=(0, 1, 0), seg=1, tint=DARK)
    with s.push((x0 + 2.9, .1, z0 + .95)):   # raised forge with hood
        s.panel('fieldstone', (-1.1, 0, .75), (1, 0, 0), 2.2, .85, bulge=.03); s.panel('fieldstone', (1.1, 0, .75), (0, 0, -1), 1.6, .85, bulge=.03); s.panel('fieldstone', (-1.1, 0, -.85), (0, 0, 1), 1.6, .85, bulge=.03); s.box('castle_trim', (0, .88, -.05), (1.16, .06, .86), bevel=.03, band='plain'); s.box('ember', (0, .95, -.05), (.55, .025, .42), bevel=0)
        for i in range(16 if I else 0): s.box('iron', (s.rng.uniform(-.62, .62), .97, -.05 + s.rng.uniform(-.48, .48)), (.06, .035, .05), R=RY(s.rng.random() * 3), bevel=.015, tint=.35)
        for sg in (-1, 1): s.beam((sg * 1.0, .9, .6), (sg * 1.0, 1.75, .6), .13, .13, mat='iron', seg=1)
        q = lambda x, z, y: (x, y, z); A = [(-1.15, 1.75, .75), (1.15, 1.75, .75), (1.15, 1.75, -.8), (-1.15, 1.75, -.8)]; B_ = [(-.45, 2.85, .1), (.45, 2.85, .1), (.45, 2.85, -.65), (-.45, 2.85, -.65)]
        for i in range(4): Q = np.array([A[i], A[(i + 1) % 4], B_[(i + 1) % 4], B_[i]]); nn = nrm(np.cross(Q[1] - Q[0], Q[3] - Q[0])[None])[0]; s.add('plaster', Q, [nn] * 4, np.array([(0, 0), (.9, 0), (.65, -.55), (.25, -.55)]), [(0, 1, 2), (0, 2, 3)], (.55, .5, .46))
        s.sweep('timber', [(*p_,) for p_ in A], [(-.02, -.14), (.06, -.14), (.06, .02), (-.02, .02)], closed=True, tint=DARK); s.col((0, .5, -.05), (1.15, .5, .85)); s.chimney(0, -.28, 2.7, 6.6, 1.0, .85, pots=1)
    s.col((-2.8, 0, 0), (.01, .01, .01)) if False else None; return w + L + .4, d + .6
def chapel(s):
    """Small stone chapel: nave with open timber roof, bell turret over the west door, lancets with coloured glass."""
    w, L, H = 7.2, 13., 5.; I = s.lod == 0; y0 = .3; C = Castle
    s.plinth(w + .1, L, -1., y0, out=.16)
    with s.push(R=RY(-np.pi / 2)):   # ridge along z; local +x is the front
        s.rect(L, w, y0, H, dict(r=[dict(x=w / 2, y=0., w=1.7, h=2.6, kind='door', open=-1.7 if I else 0.)], f=[], b=[], l=[]), 'ashlar', inner=I, inmat='plaster'); s.gable(L, w, y0 + H, 58, mat='slate', walls='ashlar', gops=(dict(style='ashlar'), dict(style='ashlar')), inner=I, sag=.05, oe=.35, og=.12, rafters=I, course=.27, width=.27)
        s.door_meta(L / 2, y0, 0, np.pi / 2)
    zf = L / 2
    with s.push((0, y0, zf)): 
        o = arch_pts(1.7, 0, 1.75, 1.1, s.seg(9, 5, 3)); s.sweep('castle_trim', o, [(.0, -.05), (.0, .16), (-.06, .22), (-.03, .28), (-.14, .34), (-.30, .34), (-.30, 0)], up=Z, tint=1.03, cap=False); C.voussoirs(s, 2.3, 1.75, (1.1 * 1.7 + .3) / 2.3, .26, 0, .36, 7); C.jamb(s, 1.15, 0, 1.75, 0, .36)
        P = arch_pts(1.72, 2.55, 1.75, 1.1, 9); P = P[P[:, 1] > 2.45]
    s.steps(0, zf + .1, 1.3, y0, 2)
    with s.push((0, y0 + 4.1, zf)): C.window(s, 1.35, 2.7, k=1., kind=2, foot=.3, wall=.26)
    nb = 4; bay = L / nb
    for sg in (-1, 1):
        for i in range(nb):
            z = -L / 2 + bay * (i + .5)
            with s.push((sg * w / 2, y0 + 1.25, z), RY(sg * np.pi / 2)): C.window(s, .85, 2.7, k=1.1, kind=1, foot=.3, wall=.24, mat='gothic_glass', hood=True)
            if I:
                with s.push((sg * (w / 2 - s.thick - .012), y0 + 1.25, z), RY(-sg * np.pi / 2)): o = arch_pts(.85, .3, 3.0 - .85 * 1.02, 1.1, 8); C.glass(s, 'gothic_glass', o, 0.); s.sweep('castle_trim', o, [(.0, 0), (.0, .06), (-.14, .06), (-.14, 0)], up=Z)
        for i in range(nb + 1):
            z = -L / 2 + bay * i; z = np.clip(z, -L / 2 + .3, L / 2 - .3)
            with s.push((sg * w / 2, 0, z), RY(sg * np.pi / 2)): C.stones(s, -.3, .3, -1., 2.6, 0, .85, c=.6); C.offset(s, -.3, .3, 2.6, .45, .85, .5); C.stones(s, -.3, .3, 2.6, 4.2, 0, .45, c=.55); C.offset(s, -.3, .3, 4.2, .02, .45, .6); s.col((0, 1.4, .42), (.32, 1.6, .45))
        s.sweep('castle_trim', [(sg * w / 2, y0 + H - .32, -sg * -L / 2), (sg * w / 2, y0 + H - .32, -sg * L / 2)], [(0, -.12), (.10, 0), (.16, .02), (.16, .14), (0, .14)], cap=False)
    with s.push((0, y0 + 1.6, -L / 2), RY(np.pi)): C.window(s, 1.7, 4.4, k=1., kind=2, foot=.4, wall=.28)
    if I:
        with s.push((0, y0 + 1.6, -L / 2 + s.thick + .012)): o = arch_pts(1.7, .4, 4.8 - 1.47, 1., 9); C.glass(s, 'gothic_glass', o, 0.); s.sweep('castle_trim', o, [(.0, 0), (.0, .07), (-.16, .07), (-.16, 0)], up=Z); C.tracery(s, 1.7, .4, 4.8 - 1.47, .0)
        s.room(w - .48, L - .48, y0 + .01, 1, ceil=False, floor='floor_tiles'); rise = w / 2 * math.tan(math.radians(58))
        for i in range(1, nb):    # arch-braced trusses
            z = -L / 2 + bay * i; y = y0 + H; t = DARK * s.var(.08); hw = w / 2 - .24; s.beam((-hw, y + .15, z), (hw, y + .15, z), .24, .26, out=(0, 0, 1), tint=t); s.beam((0, y + .2, z), (0, y + rise - .5, z), .2, .2, out=(0, 0, 1), tint=t)
            for sg in (-1, 1):
                s.beam((sg * hw, y - 1.1, z), (sg * (hw - .5), y - .25, z), .16, .18, seg=1, tint=t); s.beam((sg * (hw - .5), y - .25, z), (sg * (hw - 1.4), y + .1, z), .16, .18, seg=1, tint=t); s.beam((sg * (hw - .0), y + .2, z), (sg * .05, y + rise - .32, z), .2, .22, tint=t); s.beam((0, y + 1.2, z), (sg * hw * .55, y + rise * .42, z), .15, .16, seg=1, tint=t); s.box('castle_trim', (sg * (hw - .08), y - 1.2, z), (.14, .16, .18), bevel=.04, band='plain')
        for i, (zz, ww) in enumerate(((-L / 2 + 2.4, 5.6), (-L / 2 + 1.9, 4.6))): s.box('castle_trim', (0, y0 + .08 + .15 * i, zz - .8), (ww / 2, .075, 1.3 - .25 * i), bevel=.02, band='plain'); s.col((0, y0 + .08 + .15 * i, zz - .8), (ww / 2, .08, 1.3 - .25 * i))
        s.box('castle_trim', (0, y0 + .78, -L / 2 + 1.25), (1.0, .48, .42), bevel=.03, band='mid'); s.box('castle_trim', (0, y0 + 1.30, -L / 2 + 1.25), (1.15, .06, .52), bevel=.03, band='plain'); s.col((0, y0 + .7, -L / 2 + 1.25), (1.1, .65, .5))
        for sg in (-1, 1):
            for i in range(5):
                z = 3.6 - i * 1.35; x = sg * 1.95; s.box('planks', (x, y0 + .46, z), (1.05, .03, .19), bevel=.01, grain=0, tint=DARK * 1.1); s.box('planks', (x, y0 + .72, z + .20), (1.05, .22, .022), bevel=.01, grain=0, tint=DARK); s.box('timber', (x, y0 + .95, z + .20), (1.08, .035, .04), tint=DARK); s.col((x, y0 + .45, z + .05), (1.05, .45, .24))
                for e in (-1, 1): s.box('planks', (x + e * 1.06, y0 + .48, z + .04), (.035, .48, .24), bevel=.015, grain=1, tint=DARK)
    # bell turret astride the west gable
    yt = y0 + H + 3.1; a = 1.25
    with s.push((0, 0, zf - a - .12)):
        for f in range(4):
            with s.push(R=RY(f * np.pi / 2)): s.panel('ashlar', (-a, yt, a), (1, 0, 0), 2 * a, 1.9); s.panel('ashlar', (-a, yt + 1.9, a), (1, 0, 0), .42, 1.9); s.panel('ashlar', (a - .42, yt + 1.9, a), (1, 0, 0), .42, 1.9); C.archlet(s, -a + .4, a - .4, yt + 2.9, yt + 3.9, a - .3, a, rise=.75, mat='castle_trim'); s.box('castle_trim', (0, yt + 1.94, a - .12), (a + .05, .07, .22), bevel=.02, band='plain')
            if s.lod < 2:
                n = 11 if I else 3
                for i in range(n):
                    c = 3.6 / n; L_ = .34 if (i + f) % 2 else .22; s.box('castle_trim', (a - .10, yt + .1 + c * (i + .5), a - .10), (.13 + (L_ - .28) * .5, c / 2 - .006, .13 + (.28 - L_) * .5), R=RY(f * np.pi / 2), bevel=.02, band='plain', tint=s.var(.14)) if False else None
        s.box('planks', (0, yt + 1.92, 0), (a - .05, .04, a - .05), tint=DARK * .7); s.sweep('castle_trim', [(-a, yt + 3.85, -a), (-a, yt + 3.85, a), (a, yt + 3.85, a), (a, yt + 3.85, -a)], [(0, -.12), (.08, -.04), (.16, .0), (.16, .12), (0, .14)], closed=True)
        s.beam((-a, yt + 3.55, 0), (a, yt + 3.55, 0), .16, .18, out=(0, 1, 0), tint=DARK)
        with s.push((0, yt + 2.45, 0)): s.lathe('iron', np.array([(.50, 0), (.48, .06), (.37, .22), (.31, .50), (.27, .72), (.16, .84), (.05, .87), (.05, 1.05)]), 20, tint=(2.0, 1.45, .72), smooth=True); s.lathe('iron', np.array([(.27, .70), (.33, .25), (.46, .0)]), 20, tint=.4); s.lathe('iron', [(0, -.14), (.09, -.08), (.09, 0), (.02, .06), (.02, .6)], 8)
        with s.push((0, yt + 3.99, 0)): C.pyramid(s, a + .12, 4.6, dorm=(0, 0, 0, 0), kick=.35, course=.25, width=.25)
    s.col((0, y0 + H / 2, 0), (.01, .01, .01)) if False else None; return w + 1.7, L + .3
from castle import Castle, arch_pts, Z
class Bld(House, Castle):
    window = House.window; seg = Castle.seg
HOUSES = dict(house_a=(house_a, 101, dict(plaster=(1.02, .99, .92), trim=(.50, .72, .74))), house_b=(house_b, 102, dict(plaster=(1.06, 1.02, .95), trim=(.95, .62, .42))), house_c=(house_c, 103, dict(plaster=(.98, .86, .66), trim=(.62, .72, .48), timber=.85)), house_d=(house_d, 104, dict(plaster=(1.05, .92, .80), trim=(.80, .42, .34))), house_e=(house_e, 105, dict(trim=(.52, .60, .80))), inn=(inn, 106, dict(plaster=(1.04, .96, .84), trim=(.42, .66, .70), timber=.8)), smithy=(smithy, 107, dict(trim=(.75, .62, .5))), chapel=(chapel, 108, dict(plaster=(1.0, .98, .94), trim=(.62, .5, .42))))
if __name__ == '__main__':
    p = H_ + '/meta/houses.json'; M = json.load(open(p)) if os.path.exists(p) else {}
    for n in sys.argv[2:] or HOUSES:
        fn, seed, kw = HOUSES[n]; nodes = []; ent = n in ('inn', 'smithy', 'chapel')
        for l in range(3):
            s = Bld(seed, l, **kw); fp = fn(s); 
            if n != 'chapel': s.warp(.05 if not ent else .025)
            q = s.finish(); bake(q, rays=[22, 14, 8][l], dist=2.4, ground=True, dirt=.5, moss=.38); nodes.append((f'{n}_LOD{l}', q)); print(n, l, s.tris(), {k: sum(len(i) for i in a['i']) for k, a in s.m.items()} if l == 0 else '', flush=True)
            if l == 0: M[n] = dict(footprint=[round(fp[0] / 2, 2), round(fp[1] / 2, 2)], door=s.door, enterable=ent, colliders=s.cols, note='origin at ground level, faces +Z; walls continue 1 m below ground' + ('; ground floor is walkable, door opens at LOD0' if ent else ''))
        save(S + f'rawglb/houses_{n}.glb', nodes)
    json.dump(M, open(p, 'w'))
