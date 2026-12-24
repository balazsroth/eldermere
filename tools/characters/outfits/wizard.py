"""Wizard: pointed hat, open coat with gold vines over an inner robe, shoulder mantle, bell sleeves, belt with potions, pouch and spell book."""
import numpy as np
from kit import *
import recipes as R, paints as pt

META = dict(show=['hands', 'fore'], headgear='hat', dyes=[['#2a3247', '#7d7360', 'Mélytó kék', 'Deepwater blue'], ['#4d2526', '#8c7a55', 'Aszúvörös', 'Old wine red'], ['#2c3d33', '#7f7b60', 'Fenyőzöld', 'Pine green'], ['#3a2f47', '#87808c', 'Padlizsán', 'Aubergine'], ['#2a2a2b', '#6b332b', 'Koromfekete', 'Soot black']], emissive='#59b4ff', hat=.046)


def hat(k, o):
    b = k.b; y0 = S.eye_y(b) + .045; nu = 72; c, D, Rh = S.head_ring(b, y0, nu, .010); th = circ(nu); front = np.cos(th); tilt = .012 * front
    base = c + D * Rh[:, None] + UP * tilt[:, None]
    # brim: wide, wavy, drooping at the sides
    rn = np.random.default_rng(2); rows = []; wide = .128 + .012 * front + .010 * np.cos(2 * th)
    droop = -.018 - .030 * np.abs(np.sin(th)) ** 1.5 + .012 * np.cos(3 * th + .6) + .008 * np.cos(5 * th + 1.7) - .020 * np.clip(-front, 0, 1)
    for t in np.linspace(1, 0, 14): rows.append(base + D * (wide * t)[:, None] + UP * (droop * t ** 1.7 + .004 * np.sin(t * np.pi))[:, None])
    o.add(Part('brim', np.array(rows), True, (7, 40), brim_paint, weights='head', hem=('top',), thick=.006, dens=1.1, lowsmooth=.2))
    # crown: bends backwards and folds over
    t = np.linspace(0, 1, 70); H = .40; r0 = Rh; spine = spline([[0, 0, 0], [0, .10, -.004], [.004, .20, -.022], [.014, .285, -.065], [.030, .335, -.125], [.036, .330, -.182]], 70); T, A, Bn = G.frames(spine, (0, 0, 1)); P = []
    for i, q in enumerate(t):
        f = (1 - q) ** .92 * (1 - .10 * np.sin(q * np.pi)) + .035 * ss(.85, .6, q) * 0; rr = (r0 * (1 - q) + r0.mean() * q) * f + .004; d = (D[:, 0:1] * Bn[i] * np.sign(Bn[i][0] + 1e-9) + D[:, 2:3] * A[i]); P.append(c + spine[i] + d * rr[:, None] + UP * tilt[:, None] * (1 - q))
    P = np.array(P); cen = (c + spine)[:, None]; d = P - cen; q = t[:, None]
    f = np.zeros((70, nu))
    for y, ph, a, w in ((.24, 0., .010, .030), (.40, 2.2, .012, .035), (.55, .7, .011, .030), (.68, 3.2, .010, .028), (.80, 1.6, .006, .022), (.12, 4.5, .006, .03)): s_ = q - y - .035 * np.sin(th - ph); f += a * (np.exp(-(s_ / w) ** 2) - .9 * np.exp(-((s_ + w * 1.5) / (w * .9)) ** 2)) * (.55 + .45 * np.cos(th - ph))
    for _ in range(7): m, ph, a = rn.integers(2, 6), rn.uniform(0, 6.3), rn.uniform(.3, 1); f += .0022 * a * np.sin(m * th + ph + 5 * q * rn.uniform(-1, 1)) * np.sin(q * np.pi)
    P = P + d / np.maximum(np.linalg.norm(d, axis=-1, keepdims=True), 1e-5) * (f * (1 - q) ** .35)[..., None]; P = P[::-1]
    o.add(Part('crown', P, True, (26, 32), crown_paint, weights='head', hem=(), dens=1.05, lowsmooth=.25))
    band_ = np.array([base + D * .0065 + UP * h + D * (-.0125 * h / .04) for h in np.linspace(.036, .002, 8)]); o.add(Part('hatband', band_, True, (3, 32), hatband_paint, weights='head', hem=('top', 'bottom'), thick=.003, dens=1.3, lowsmooth=0))
    p, n = base[nu // 2] + UP * .019, unit([0, .10, 1]); o.add(Part('hatbuckle', S.place(buckle(.046, .044, .0036), p + n * .009, n), True, (25, 6), R.metal(pt.GOLD), weights='head', hem=(), rigid=True, lowsmooth=0))


def brim_paint(c):
    pt.cloth(c, gain=.85); c.lift(.0006 * c.noise(.04, 2, 'b')); 
    c.trim(c.y, .004, .016, c.x, greek(), c.W / 34, thread=True); d = c.y - .026
    for k in range(4): c.stitch(d, .012 * k, c.x, pitch=.007, color=(.33, .29, .22))
    c.dirt(ss(.05, 0, c.y) * .25, amount=.4); c.cavity(.5); c.edge_wear(.3)


def crown_paint(c):
    pt.cloth(c, gain=.85, shade=.10); c.lift(.0007 * c.noise(.04, 2, 'b')); c.seam(np.minimum(c.u, 1 - c.u) * c.W, 0.); c.stitch(np.minimum(c.u, 1 - c.u) * c.W, .006, c.y)
    # stars and moons embroidered low on the crown
    stars(c, [(x, c.H * y, s) for x, y, s in ((c.W * .36, .80, .017), (c.W * .64, .78, .014), (c.W * .5, .66, .021), (c.W * .16, .82, .015), (c.W * .84, .74, .016), (c.W * .27, .60, .010), (c.W * .74, .58, .011))]); c.shade(.85, ss(.75, 1, c.v)); c.cavity(.5); c.edge_wear(.35)


def stars(c, pts, tint=pt.GOLD):
    m = np.zeros((c.h, c.w))
    for x, y, r in pts:
        dx, dy = np.abs(c.x - x), np.abs(c.y - y); q = (dx / r) ** .55 + (dy / r) ** .55; m = np.maximum(m, 1 - ss(.92, 1.08, q)); e = np.hypot(dx, dy) / r; m = np.maximum(m, band(e, .30, .36, .02) * .9)
    c.fill('Metal048C', m, tint=tint, metal=.85, rough=.42); c.lift(.0008, m); c.shade(.75 + .25 * np.sin((c.x + c.y) / .0012 * 2 * np.pi), m)


def hatband_paint(c): pt.leather(c, 'Leather033A', tint=(.15, .09, .055), rough=.55); pt.leather_edge(c, c.y, .005, along=c.x); pt.leather_edge(c, c.H - c.y, .005, along=c.x); r = runes('hat', 8)((c.x / (c.W / 5)) % 1, np.clip((c.v - .28) / .44, 0, 1)); c.shade(.5, r); c.lift(-.0006 * r); pt.finish(c, .5)


def coat_paint(row):
    def f(c):
        pt.cloth(c); c.lift(.0007 * c.noise(.09, 2, 'w', aniso=(2.5, 1.)))
        c.seam(np.abs(c.u - .5) * c.W, 0., mask=(c.v < .5)); w = .044; iv = interlace(3)
        for e in ('left', 'right'): R.trim(c, e, .006, w, scroll(), .15, base='A', base_gain=.55)
        d = c.H - c.y; side = ss(w + .010, w + .012, np.minimum(c.x, c.W - c.x)); keep = c.col.copy(); R.trim(c, 'bottom', .010, .062, scroll(), .20, base='A', base_gain=.55)
        # large emblem on the back
        X, Y = (c.u - .5) * c.W, c.y - .235; r = np.hypot(X, Y); a = np.arctan2(Y, X); m = band(r, .066, .070, .0008) + band(r, .083, .0865, .0008); ray = band(r, .036, .063, .001) * (1 - ss(.16, .22, np.abs(((a / np.pi * 6) % 1) - .5) * (r / .05) ** 1.2)); m = np.maximum(m, ray); m = np.maximum(m, 1 - ss(.0285, .030, r) - (1 - ss(.0215, .023, np.hypot(X - .009, Y + .004)))); ru = runes('e', 9)((a / (2 * np.pi) * 2) % 1, np.clip((r - .0715) / .0105, 0, 1)) * band(r, .0715, .082, .0005); m = np.clip(np.maximum(m, ru), 0, 1)
        c.fill('Metal048C', m, tint=pt.GOLD, metal=.85, rough=.42); c.lift(.0009, m); c.shade(.78 + .22 * np.sin((c.x * .7 + c.y) / .0012 * 2 * np.pi), m)
        c.dirt(ss(.16, 0, d) * .55, amount=.55); c.cavity(.45)
    return f


def hose_paint(c): pt.cloth(c, 'Fabric045', dye='B', contrast=.5, gain=.8); c.shade(.75 + .25 * ss(.9, .3, c.v)); pt.finish(c, .5)
def inner_paint(c):
    pt.cloth(c, 'Fabric045', dye='B', contrast=.5, gain=.95); mid = np.abs(c.u - .5) * c.W; c.seam(mid, .040); c.stitch(mid, .034, c.y); c.stitch(mid, .046, c.y)
    r = interlace(3)((c.y / .085) % 1, np.clip((mid - .0) / .030 * .5 + .5, 0, 1)); R.trim(c, 'bottom', .012, .050, interlace(3), .10, base='A', base_gain=.8)
    yb = np.arange(.05, c.H * .44, .042); pt.rivet(c, np.full(len(yb), c.W / 2), yb, .0062, pt.GOLD, 1., .35, .0035); c.dirt(ss(c.H - .16, c.H, c.y) * .55, amount=.6); c.cavity(.45)


def sleeve_paint(c):
    pt.cloth(c); c.seam(np.minimum(c.u, 1 - c.u) * c.W, 0.); R.trim(c, 'bottom', .006, .055, scroll(), .18, base='A', base_gain=.55); c.lift(.0006 * c.noise(.08, 2, 'w')); c.cavity(.45)


def mantle_paint(c):
    pt.cloth(c, 'Fabric026', dye='A', scale=.9, gain=.70, rough=.92, bump=.8); R.trim(c, 'bottom', .006, .034, interlace(3), .085); c.trim(c.H - c.y, .046, .010, c.x, diamonds(), c.W / 90); c.lift(.001 * c.noise(.07, 4, 'm')); c.cavity(.5)


def collar_paint(c):
    pt.cloth(c, gain=.8)
    for e, i in (('top', .004), ('left', .004), ('right', .004)): R.trim(c, e, i, .016, interlace(2, .16), .05, base='A', base_gain=.55)
    c.cavity(.5)


def piping_paint(c): pt.cloth(c, gain=.62)


def build(o, k):
    J = k.J; waist = J['spine_01'][1] + .02; hem = .085
    robe, row = k.tunic(hem + .01, waist, 128, (60, 60), offset=.008, flare=.135, gather=.30, steps=70, thick=.013, y=.002, out=.004, front=-.045)
    f0 = 3; front = window(robe[f0:], .5 - .20, .5 + .20, 56); o.add(Part('inner', front, False, (40, 16), inner_paint, hem=('bottom', 'top')))
    coat, sd = k.coat(robe, row, open_=(.10, .035, .075), nu=128, gather=.26, steps=60, lift=.009); coat = coat[2:]
    o.add(Part('coat', coat, False, (46, 44), coat_paint(row), hem=('bottom', 'left', 'right', 'top'), thick=.005))
    ch = skirt_ring(o, 'skirt', robe, row + 6, 14, 4, stiff=.03, radius=.022, dev=.5); y0, y1 = robe[row + 6][:, 1].mean(), robe[row + 24][:, 1].mean()
    for p in o.parts: p.chain = ring_bind(ch, y0, y1)
    # set-in bell sleeves with a turned cuff, forearms in tooled leather
    T0, T1 = -.02, 1.64; Q = k.bell('l', T0, T1, offset=.015)
    for s in 'lr':
        m = [1, 1, 1] if s == 'l' else [-1, 1, 1]; c = k.cuff_chain(o, s, 1.15, T1, 'cuff_')
        bind = (lambda s, c: lambda p, W, idx: cuff_bind(c, s, 1.12, 1.40, T0, T1)(p, arm_weights(s, T0, T1, k.b)(p, W, idx), idx))(s, c)
        o.add(Part('sleeve_' + s, Q * m, True, (24, 24), sleeve_paint, share=None if s == 'l' else 'sleeve_l', hem=('bottom',), thick=.005, chain=bind))
        ring = Q[2] * m; pr = gaussian_filter1d(ring, 2, axis=0, mode='wrap'); o.add(Part('piping_' + s, S.tube(np.concatenate([pr, pr[:1]]), .0016, 8, ref=unit(J['lowerarm_l'] - J['upperarm_l']) * np.array(m), closed_path=True), True, (36, 5), piping_paint, share=None if s == 'l' else 'piping_l', hem=(), lowsmooth=0, folds=0, weights={'upperarm_' + s: .28, 'clavicle_' + s: .72}, dens=.8))
        P = k.arm_band('l', 1.10, 1.95, .008, 40, 24) * m; o.add(Part('bracer_' + s, P, True, (6, 14), bracer_paint, share=None if s == 'l' else 'bracer_l', hem=('bottom',), folds=0, chain=arm_weights(s, 1.10, 1.95, k.b)))
    cl = k.collar(.066, .012, .090, 72, 14, y=-.024, out=.013); o.add(Part('collar', cl, False, (5, 20), collar_paint, hem=('top', 'left', 'right'), thick=.005, blur=(1, 2), allow=('neck', 'spine_03', 'clavicle')))
    # belt over the coat
    bv = S.bvh_of(k.b, [(robe[row - 20:row + 14] + 0, True), (coat[row - 20:row + 14], False)], False); by = waist - .012; bl = k.belt(bv, by, .048, 128, .005, smooth=4)
    o.add(Part('belt', bl, True, (4, 36), R.belt((.14, .08, .045), stamp=runes('belt', 7)), hem=('top', 'bottom'), thick=.004, dens=1.2, allow=('pelvis', 'spine_01'), blur=(1, 3)))
    bv = S.bvh_of(k.b, [(bl, True), (robe[row - 20:row + 14], True), (coat[row - 20:row + 14], False)], False); att = dict(weights='pelvis', rigid=True, hem=(), lowsmooth=0)
    def put(name, P, turn, y, low, paint, off=0., up=UP, closed=True, dens=1., share=None, **q): p, n = k.surf(bv, turn, y, off); return o.add(Part(name, S.place(P, p, n, up), closed, low, paint, dens=dens, share=share, **{**att, **q}))
    put('buckle', buckle(.066, .064, .0050), .5, by, (25, 6), R.metal(pt.GOLD), .010, dens=1.2); put('boss', disc(.016, .008, 20), .5, by, (5, 16), R.metal(pt.GOLD), .006)
    put('pouch', S.pouch(.090, .105, .050), .27, by - .070, (14, 20), pouch_paint, .018); put('pouch2', S.pouch(.066, .078, .042), .155, by - .058, (12, 18), pouch_paint, .018)
    for i, (tn, g) in enumerate(((.345, 0), (.375, 1), (.405, 2))): put(f'vial{i}', flask(.070 - .006 * i, .0165), tn, by - .092, (14, 12), R.glass([(.10, .35, .80), (.75, .16, .08), (.20, .65, .25)][i], .55), .016, dens=.9); 
    put('book', slab(.115, .150, .036), .735, by - .105, (12, 28), R.book((.17, .055, .04)), .026)
    for i, d_ in enumerate((-.034, .034)): p, n = k.surf(bv, .735, by, .0); t = unit(np.cross(UP, n)); o.add(Part(f'strap{i}', S.tube(spline([p + t * d_ + n * .004 + UP * .026, p + t * d_ + n * .012, p + t * d_ + n * .050 - UP * .050, p + t * d_ + n * .049 - UP * .125, p + t * d_ + n * .026 - UP * .186, p + t * d_ + n * .004 - UP * .125, p + t * d_ + n * .003 - UP * .03], 30), .009, 8, ref=n, flat=.25), True, (14, 6), R.leather((.12, .07, .04), edge=()), share=None if i == 0 else 'strap0', **att))
    hat(k, o)
    k.boots(o, R.boot((.13, .085, .055)), R.sole, top=1.35)
    for s in 'lr': P = k.trousers(s, .10, 1.62, 28, 30, .008); o.add(Part('trouser_' + s, P, True, (10, 12), hose_paint, share=None if s == 'l' else 'trouser_l', dens=.45, hem=(), allow=('thigh', 'calf', 'pelvis'), lod2=False))


def bracer_paint(c):
    pt.leather(c, 'Leather033A', tint=(.13, .08, .05), rough=.55); pt.leather_edge(c, c.y, .008, along=c.x); pt.leather_edge(c, c.H - c.y, .008, along=c.x); r = scroll()((c.x / (c.W / 3)) % 1, np.clip((c.v - .25) / .5, 0, 1)); c.shade(.6, r); c.lift(-.0008 * r); d = np.minimum(c.u, 1 - c.u) * c.W
    for y in np.arange(.02, c.H - .01, .022): m = band(np.abs(c.y - y - d * .35), 0, .0022, .0006) * (d < .020); c.paint((.36, .27, .17), m, rough=.7); c.lift(.0016, m)
    pt.finish(c, .5)


def pouch_paint(c):
    pt.leather(c, 'Leather033A', tint=(.20, .125, .07), rough=.6); f = c.H * (.44 + .10 * np.sin(np.clip((c.u - .25) * 2, 0, 1) * np.pi)); fr = ((c.u > .22) & (c.u < .78)); m = (c.y < f) & fr; c.lift(.0022, m); d = f - c.y; pt.leather_edge(c, np.where(fr, np.abs(d), 1), .006, along=c.x, mask=(d > 0)); c.shade(.55, band(-d, 0, .004, .001) * fr); pt.rivet(c, c.W * .5, c.H * .46, .0075, pt.BRONZE); c.seam(np.minimum(np.abs(c.u - .25), np.abs(c.u - .75)) * c.W, 0.); pt.finish(c, .55)
