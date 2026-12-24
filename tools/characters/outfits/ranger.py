"""Ranger: green wool tunic, leather vest, short weathered cloak with the hood down, quiver, bracers and tall soft boots."""
import numpy as np
from kit import *
import recipes as R, paints as pt
from plate import lame, dome, cape

META = dict(show=['fore', 'hands'], headgear=None, dyes=[['#36432a', '#5b4b34', 'Páfrányzöld', 'Fern green'], ['#4a3b28', '#59605a', 'Avarbarna', 'Leaf-litter brown'], ['#3d454a', '#5c4a36', 'Ködszürke', 'Mist grey'], ['#533222', '#4c4a35', 'Rozsdavörös', 'Rust red']], emissive=None)
LEATH = (.20, .125, .072); DARK = (.115, .075, .048)


def tunic_paint(row):
    def f(c):
        pt.cloth(c, dye='B', gain=.85); 
        for u in (.25, .75): c.seam(np.abs(c.u - u) * c.W, 0.); c.stitch(np.abs(c.u - u) * c.W, .005, c.y)
        R.trim(c, 'bottom', .010, .034, scroll(), .11, base='A', base_gain=.7, tint=(.62, .50, .28)); c.dirt(ss(c.H - .14, c.H, c.y) * .5, amount=.5); c.cavity(.45); c.edge_wear(.4)
    return f
def sleeve_paint(c): pt.cloth(c, dye='B', gain=.85); c.seam(np.minimum(c.u, 1 - c.u) * c.W, 0.); pt.finish(c, .4)
def vest_paint(c):
    pt.leather(c, 'Leather033A', tint=LEATH, rough=.56, crease=.0010, contrast=.6)
    for d, a in ((c.y, c.x), (c.H - c.y, c.x), (c.x, c.y), (c.W - c.x, c.y)): pt.leather_edge(c, d, .009, along=a)
    e = np.minimum(c.x, c.W - c.x); r = interlace(3)((c.y / .075) % 1, np.clip((e - .016) / .022, 0, 1)) * band(e, .016, .038, .001) * band(c.v, .02, .98, .01); c.lift(-.0010 * r); c.shade(.55, r); g = np.minimum(np.abs(e - .013), np.abs(e - .041)); c.lift(-.0006 * np.exp(-(g / .001) ** 2)); c.shade(.6, np.exp(-(g / .0012) ** 2))
    for u in (.27, .5, .73): d = np.abs(c.u - u - .03 * np.sin(c.v * 4) * np.sign(.5 - u)) * c.W; c.seam(d, 0.); c.stitch(d, .0045, c.y); c.stitch(d, .010, c.y)
    ys = np.arange(.05, c.H * .55, .038); pt.rivet(c, np.full(len(ys), .0075), ys, .0036, pt.BRONZE); pt.rivet(c, np.full(len(ys), c.W - .0075), ys, .0036, pt.BRONZE); leaf(c, c.W * .5, c.H * .24, .070); c.dirt(ss(c.H - .10, c.H, c.y) * .4, amount=.4); pt.finish(c, .4)
def leaf(c, x0, y0, r):
    """Embossed oak leaf"""
    X, Y = (c.x - x0) / r, (c.y - y0) / r; w = np.sqrt(np.clip(1 - Y ** 2, 0, 1)) * .42 * (1 + .34 * np.sin((Y + 1) * 9.5)); m = ss(w + .02, w - .02, np.abs(X)) * (np.abs(Y) < 1); c.lift(.0014, m); c.shade(1.18, m); v = np.exp(-(X / .025) ** 2) * m + np.exp(-(((np.abs(X) * 1.1 + Y * .9) * 3.2 % 1 - .5) / .08) ** 2) * m * .6; c.lift(-.0008 * np.clip(v, 0, 1)); c.shade(.6, np.clip(v, 0, 1)); d = np.abs(np.abs(X) - w) * r; c.shade(.55, np.exp(-(d / .0016) ** 2) * (np.abs(Y) < 1.02))
def cloak_paint(c):
    pt.cloth(c, contrast=.7, wrinkle=.0009); R.trim(c, 'bottom', .012, .030, scroll(), .13, base=None, tint=(.55, .45, .26)); 
    for e in (c.x, c.W - c.x): pt.leather(c, 'Leather026', tint=DARK, mask=e < .014, rough=.6); c.stitch(e, .010, c.y)
    c.shade(1 + .10 * c.noise(.25, 3, 'fade')); c.dirt(ss(c.H - .35, c.H, c.y) * .7, amount=.6); c.cavity(.5); c.edge_wear(.5)
def hood_paint(c): pt.cloth(c, contrast=.7, wrinkle=.0010); pt.leather(c, 'Leather026', tint=DARK, mask=c.H - c.y < .012, rough=.6); c.seam(np.minimum(c.u, 1 - c.u) * c.W, 0.); c.cavity(.55); c.edge_wear(.5)
def bracer(c):
    pt.leather(c, 'Leather033A', tint=LEATH, rough=.52); pt.leather_edge(c, c.y, .008, along=c.x); pt.leather_edge(c, c.H - c.y, .008, along=c.x); f = np.minimum(c.u, 1 - c.u) * c.W; z = np.abs(np.abs(((c.y / .030) % 1) * 2 - 1) * .030 - .015 - (((c.u + .5) % 1) - .5) * c.W) < .0022; c.fill('Leather022', z * band(c.v, .08, .92, .01), tint=(.42, .32, .20), rough=.7); c.lift(.0016, z); leaf(c, c.W * .5, c.H * .5, c.H * .40); pt.finish(c, .45)
def quiver_paint(c):
    pt.leather(c, 'Leather026', tint=(.16, .098, .058), rough=.55)
    for y0, y1 in ((0, .07), (.47, .53), (.93, 1.)): m = band(c.v, y0, y1, .003); pt.leather(c, 'Leather033A', tint=DARK, mask=m, rough=.5); c.lift(.0016, m); c.stitch(np.abs(c.v - (y0 + y1) / 2) * c.H, (y1 - y0) * c.H * .38, c.x, mask=m)
    leaf(c, c.W * .25, c.H * .28, .058); c.seam(np.minimum(c.u, 1 - c.u) * c.W, 0.); pt.finish(c, .45)
def fletch(c): c.fill('Fabric045', tint=(.46, .42, .34), rough=.8); c.shade(.55 + .45 * (np.abs(((c.v * 34 + np.abs(c.u - .5) * 8) % 1) - .5) > .16)); c.shade(.6, band(c.v, .30, .42, .02) + band(c.v, .66, .74, .02)); pt.finish(c, .2)
def pouch_paint(c): pt.leather(c, 'Leather033A', tint=LEATH, rough=.55); m = c.v < .44; c.lift(.0022, m); pt.leather_edge(c, np.abs(c.H * .44 - c.y), .006, along=c.x, mask=m); c.shade(.55, band(c.v, .44, .47, .01)); pt.rivet(c, c.W * .5, c.H * .38, .006, pt.BRONZE); pt.finish(c, .6)


def build(o, k):
    J = k.J; waist = J['spine_01'][1] + .015; M = np.array([-1., 1, 1]); sh = lambda s, n: None if s == 'l' else n + '_l'
    def both(n, P, low, paint, w, closed=True, **q): return [o.add(Part(f'{n}_{s}', P * ([1, 1, 1] if s == 'l' else M), closed, low, paint, share=sh(s, n), weights={b.replace('_l', '_' + s): v for b, v in w.items()}, **{**dict(hem=('bottom',), thick=.003, rigid=True, folds=0, lowsmooth=.1), **q})) for s in 'lr']
    tn, row = k.tunic(.62, waist, 128, (56, 44), offset=.009, flare=.085, gather=.24, steps=60, thick=.012, y=.010, out=.004, front=-.045); ch = skirt_ring(o, 'skirt', tn, row + 3, 12, 3, stiff=.035, radius=.018, dev=.36); yb = lambda i: tn[row + i][:, 1].mean(); o.add(Part('tunic', tn, True, (34, 44), tunic_paint(row), hem=('bottom', 'top'), thick=.004, chain=ring_bind(ch, yb(3), yb(16))))
    vs, _ = k.coat(tn[:row + 11], row, open_=(.085, .050, .085), nu=120, gather=.02, steps=24, lift=.014); vs = vs[3:]; o.add(Part('vest', vs, False, (28, 38), vest_paint, hem=('bottom', 'left', 'right', 'top'), thick=.005, chain=ring_bind(ch, yb(3), yb(16)), dens=1.1))
    for s in 'lr':
        P = k.sleeve(s, -.04, 1.94, offset=.011, wrinkle=.005); o.add(Part('sleeve_' + s, P, True, (24, 14), sleeve_paint, share=sh(s, 'sleeve'), hem=(), chain=arm_weights(s, -.04, 1.94, k.b), dens=.8)); P = k.trousers(s, .10, 1.26, 32, 40, .009, wrinkle=.005); o.add(Part('hose_' + s, P, True, (18, 13), R.leather((.125, .090, .060), 'Leather022', .75, edge=(), wear=.5), share=sh(s, 'hose'), dens=.7, hem=(), allow=('thigh', 'calf', 'pelvis')))
    arm = dict(upperarm_l=.70, clavicle_l=.30); both('spaul', lame(k, 'l', .08, .40, .028, .032, out=(.72, .55, 0), inner=.5), (6, 24), R.leather(LEATH, 'Leather033A', .52, extra=lambda c: leaf(c, c.W * .5, c.H * .5, c.H * .38)), arm); both('bracer', lame(k, 'l', 1.18, 1.92, .012, .010, nv=26), (9, 18), bracer, dict(lowerarm_l=1.), hem=('top', 'bottom'))
    # cloak, collar roll of the lowered hood, brooch
    mt = k.mantle(.015, offset=.026, gather=.10, flare=.016, steps=36, y=.004, out=.014, front=-.050); o.add(Part('mantle', mt, True, (12, 40), hood_paint, hem=('bottom',), thick=.004, allow=('spine_03', 'clavicle', 'upperarm', 'neck_01', 'spine_02'), blur=(3, 4)))
    over = [(tn, True), (mt, True)]; cape(k, o, over, half=.215, half2=.285, y1=.40, out=.030, flare=.20, gather=.35, paint=cloak_paint, dev=.5, segs=4, chains=7)
    hd = k.hood_down(size=1.05, y=.004, out=.018, front=-.045); o.add(Part('hood', hd, True, (16, 36), hood_paint, hem=(), allow=('spine_03', 'clavicle', 'neck_01'), blur=(3, 3), dens=.9))
    bvh = S.bvh_of(k.b, [(mt, True), (tn, True)], False); p, n = k.surf(bvh, .5, J['neck_01'][1] - .095, .004); o.add(Part('brooch', S.place(disc(.021, .007, 28), p, n), True, (5, 18), R.metal(pt.BRONZE, relief=lambda c: c.lift(-.0008 * (np.abs(((c.u * 8 + c.v) % 1) - .5) < .12))), weights='spine_03', rigid=True, hem=(), lowsmooth=0, dens=1.4))
    # belt, pouches, bandolier of the quiver
    bv = S.bvh_of(k.b, [(vs, False), (tn, True)], False); by = waist - .012; bl = k.belt(bv, by, .050, 128, .005, smooth=4); att = dict(rigid=True, hem=(), lowsmooth=0, folds=0); o.add(Part('belt', bl, True, (4, 36), R.belt((.15, .092, .052), stamp=interlace(3)), hem=('top', 'bottom'), thick=.004, dens=1.1, allow=('pelvis', 'spine_01'), blur=(1, 3))); b3 = S.bvh_of(k.b, [(bl, True), (vs, False), (tn, True)], False)
    def put(nme, P, bvh, turn, y, low, paint, w, off=0., up=UP, share=None, dens=1., **q): p, nn = k.surf(bvh, turn, y, off); o.add(Part(nme, S.place(P, p, nn, up), True, low, paint, weights=w, dens=dens, share=share, **{**att, **q}))
    put('buckle', buckle(.064, .062, .0050), bv, .5, by, (25, 6), R.metal(pt.BRONZE), 'pelvis', .012); put('pouch', S.pouch(.088, .098, .048), b3, .31, by - .072, (14, 20), pouch_paint, 'pelvis'); put('pouch2', S.pouch(.064, .074, .040), b3, .69, by - .066, (12, 18), pouch_paint, 'pelvis', share='pouch')
    dg = k.belt(bv, 1.300, .034, 128, .009, tilt=.150, smooth=3); o.add(Part('strap', dg, True, (4, 40), R.leather(DARK, 'Leather026', .5), hem=('top', 'bottom'), thick=.004, dens=1., allow=('spine_01', 'spine_02', 'spine_03'), blur=(1, 3)))
    ax = unit(np.array([-.42, 1., -.10])); base = np.array([-.012, 1.215, J['spine_03'][2] - .205]); prof = [(.0005, -.30), (.030, -.298), (.036, -.27), (.041, -.05), (.045, .14), (.047, .165), (.043, .168), (.041, .150), (.030, .145)]; Q = S.lathe(prof, 28, 2.2, 1.12, .85, n=30); x = unit(np.cross(ax, [0, 0, 1.])); F = np.stack([x, ax, np.cross(x, ax)]); w = dict(spine_03=.85, spine_02=.15); o.add(Part('quiver', Q @ F + base, True, (14, 16), quiver_paint, weights=w, **att))
    rn = np.random.default_rng(3)
    for i in range(7):
        a = i * 2.4; r = .024 * np.sqrt(rn.uniform(.1, 1)); q0 = base + x * r * np.cos(a) + F[2] * r * np.sin(a); tip = ax + x * rn.normal(0, .05) + F[2] * rn.normal(0, .04); tip = unit(tip); L = .27 + rn.uniform(-.02, .035); o.add(Part(f'shaft{i}', S.tube(np.stack([q0 + tip * t for t in np.linspace(.10, L, 5)]), .0032, 6, ref=x), True, (2, 4), R.wood((.32, .22, .13)), weights=w, share=None if i == 0 else 'shaft0', dens=.4, **att))
        for j in range(3):
            b = j * 2.094 + a; dr = x * np.cos(b) + F[2] * np.sin(b); t = np.linspace(0, 1, 7)[:, None]; hgt = np.interp(t, [0, .12, .75, 1], [.002, .015, .011, .001]); P = np.stack([q0 + tip * (L - .075 + .070 * t), q0 + tip * (L - .075 + .070 * t) + dr * hgt], 1); P = np.stack([P[:, 0] * (1 - u) + P[:, 1] * u for u in np.linspace(0, 1, 3)], 1); o.add(Part(f'fl{i}_{j}', P, False, (4, 2), fletch, weights=w, share=None if i == j == 0 else 'fl0_0', lod2=False, ao=False, **att))
    k.boots(o, R.boot((.17, .108, .064), 'Leather033A', straps=2), R.sole, top=1.10, cuff=.020, offset=.009, low=(32, 22))
