"""Rogue: raised hood over a short mantle, quilted leather jerkin with a split skirt, crossed belts, knives and tall boots."""
import numpy as np
from kit import *
import recipes as R, paints as pt
from plate import lame, dome, steel, hood, hood_weights

META = dict(show=['hands'], gloves=['#17120f', .58], headgear='hood', hat=-.005, dyes=[['#2a2622', '#2f3438', 'Éjszakai barna', 'Night brown'], ['#26301f', '#33302a', 'Mocsárzöld', 'Marsh green'], ['#3a1c1c', '#2b2828', 'Alvadt vér', 'Dried blood'], ['#22303a', '#2c2c30', 'Viharszürke', 'Storm grey']], emissive=None)
LEATH = (.165, .108, .070); DARK = (.085, .060, .045)


def shirt(c): pt.cloth(c, 'Fabric045', dye='B', contrast=.6, gain=.8); c.seam(np.minimum(c.u, 1 - c.u) * c.W, 0.); pt.finish(c, .45)
def jerkin(row):
    def f(c):
        pt.leather(c, 'Leather033A', tint=LEATH, rough=.52, crease=.0010); yw = c.H * .46; q = c.W / 28; a = ((c.x / q) + (c.y / (q * 1.5))) % 1; b = ((c.x / q) - (c.y / (q * 1.5))) % 1; d = np.minimum(np.minimum(a, 1 - a), np.minimum(b, 1 - b)) * q * .83; up = (c.y > .10) & (c.y < yw - .012) & (np.abs(c.u - .5) * c.W > .060); c.lift(.0040 * np.sqrt(np.clip(d / (q * .35), 0, 1)) - .0030, up); c.shade(.55, np.exp(-(d / .0016) ** 2) * up); c.shade(1.25, ss(q * .24, q * .40, d) * up * .7)
        for e in (c.y, c.H - c.y): pt.leather_edge(c, e, .008, along=c.x)
        m = np.abs(c.u - .5) * c.W; pl = m < .050; pt.leather(c, 'Leather026', tint=DARK, mask=pl, rough=.5); pt.leather_edge(c, np.abs(m - .050), .006, along=c.y, mask=pl); z = ((c.y / .026) % 1); lace = np.abs(np.abs(((c.y / .052) % 1) * 2 - 1) * .044 - .022 - (c.u - .5) * c.W) < .0026; lace |= np.abs(np.abs((((c.y / .052) + .5) % 1) * 2 - 1) * .044 - .022 - (c.u - .5) * c.W) < .0026; lace = lace & (c.y > .03) & (c.y < yw); c.fill('Leather022', lace, tint=(.33, .23, .14), rough=.7); c.lift(.0018, lace)
        ys = np.arange(.03, yw, .026); [pt.rivet(c, np.full(len(ys), c.W / 2 + s * .027), ys, .0036, pt.BRONZE) for s in (1, -1)]
        for u in (.25, .75): c.seam(np.abs(c.u - u) * c.W, .0); c.stitch(np.abs(c.u - u) * c.W, .004, c.y)
        for u in (.16, .33, .67, .84): s = (np.abs(c.u - u) * c.W < .0016) & (c.y > yw + .05); c.shade(.12, s); pt.leather_edge(c, np.where(c.y > yw + .05, np.abs(c.u - u) * c.W, 1.), .006, along=c.y)
        c.dirt(ss(c.H - .10, c.H, c.y) * .4, amount=.5); pt.finish(c, .7)
    return f
def hood_paint(c): pt.cloth(c, gain=.95, wrinkle=.0010); e = np.minimum(c.x, 1.); pt.leather(c, 'Leather033A', tint=DARK, mask=c.x < .022, rough=.55); c.stitch(c.x, .018, c.y); c.stitch(c.x, .026, c.y); c.seam(np.abs(c.v - .5) * c.H, 0.); c.stitch(np.abs(c.v - .5) * c.H, .006, c.x); c.cavity(.5); c.edge_wear(.45)
def mantle_paint(c):
    pt.cloth(c, gain=1.05, wrinkle=.0016, contrast=.8); c.shade(1 + .20 * c.noise(.11, 4, 'fade'))
    for u in (.20, .80, 0., 1.): d = np.abs(c.u - u) * c.W; c.seam(d, 0.); c.stitch(d, .006, c.y)          # pieced from panels
    pt.leather(c, 'Leather033A', tint=DARK, mask=c.H - c.y < .026, rough=.55); R.trim(c, 'bottom', .006, .014, diamonds(), .03, base=None, tint=(.45, .34, .20), thread=False); c.stitch(c.H - c.y, .030, c.x); c.dirt(ss(c.H - .12, c.H, c.y) * .35, amount=.4); c.cavity(.5); c.edge_wear(.45)
def strap_paint(c): R.leather((.15, .095, .055), 'Leather033A', .5)(c)
def bracer(c):
    pt.leather(c, 'Leather026', tint=(.10, .066, .044), rough=.5); pt.leather_edge(c, c.y, .008, along=c.x); pt.leather_edge(c, c.H - c.y, .008, along=c.x); f = np.abs(c.u - .5) * c.W; pt.leather_edge(c, np.abs(f - .038), .005, along=c.y); r = scroll()((c.y / .12) % 1, np.clip(f / .034, 0, 1)) * (f < .034) * band(c.v, .1, .9, .02); c.lift(-.0008 * r); c.shade(.55, r)
    for y in (.22, .52, .80): m = band(c.v, y - .045, y + .045, .004); pt.leather(c, 'Leather033A', tint=(.17, .11, .065), mask=m * (f > .040), rough=.5); c.lift(.0022, m * (f > .040)); pt.rivet(c, [c.W * .5 - .046, c.W * .5 + .046], [y * c.H] * 2, .0045, pt.STEEL)
    pt.finish(c, .7)
def pouch_paint(c): pt.leather(c, 'Leather033A', tint=(.14, .088, .052), rough=.55); m = c.v < .44; c.lift(.0022, m); pt.leather_edge(c, np.abs(c.H * .44 - c.y), .006, along=c.x, mask=m); c.shade(.55, band(c.v, .44, .47, .01)); pt.rivet(c, c.W * .5, c.H * .38, .006, pt.BRONZE); pt.finish(c, .6)
def blade_paint(c): pt.steel(c, tint=(.50, .50, .52), rough=.3, dents=.0002); pt.finish(c, .3)
def knee(c): R.leather((.13, .085, .052), 'Leather026', .5, edge=('bottom',))(c)


def build(o, k):
    J = k.J; waist = J['spine_01'][1] + .015; M = np.array([-1., 1, 1]); L = unit(J['lowerarm_l'] - J['upperarm_l']); sh = lambda s, n: None if s == 'l' else n + '_l'
    def both(n, P, low, paint, w, closed=True, **q): return [o.add(Part(f'{n}_{s}', P * ([1, 1, 1] if s == 'l' else M), closed, low, paint, share=sh(s, n), weights={b.replace('_l', '_' + s): v for b, v in w.items()}, **{**dict(hem=('bottom',), thick=.003, rigid=True, folds=0, lowsmooth=.1), **q})) for s in 'lr']
    jk, row = k.tunic(.70, waist, 128, (60, 34), offset=.014, flare=.050, gather=.10, steps=50, thick=.016, y=.004, out=.006, front=-.040); ch = skirt_ring(o, 'skirt', jk, row + 2, 12, 2, stiff=.06, radius=.018, dev=.28); o.add(Part('jerkin', jk, True, (36, 44), jerkin(row), hem=('bottom', 'top'), thick=.005, chain=ring_bind(ch, jk[row + 2][:, 1].mean(), jk[row + 13][:, 1].mean()), dens=1.15))
    for s in 'lr':
        P = k.sleeve(s, -.04, 1.94, offset=.010, wrinkle=.0045); o.add(Part('sleeve_' + s, P, True, (24, 14), shirt, share=sh(s, 'sleeve'), hem=(), chain=arm_weights(s, -.04, 1.94, k.b), dens=.8)); P = k.trousers(s, .10, 1.24, 32, 40, .009, wrinkle=.005); o.add(Part('hose_' + s, P, True, (20, 13), shirt, share=sh(s, 'hose'), dens=.8, hem=(), allow=('thigh', 'calf', 'pelvis')))
    arm = dict(upperarm_l=.66, clavicle_l=.34)
    for i, (a, b, u, v) in enumerate(((.10, .34, .030, .036), (.30, .50, .024, .030))): both(f'spaul{i}', lame(k, 'l', a, b, u, v, out=(.72, .55, 0), inner=.5), (5, 24), R.leather((.105, .070, .046), 'Leather026', .5, extra=lambda c: pt.rivet(c, np.arange(12) * c.W / 12, np.full(12, c.H * .28), .0036, pt.BRONZE)), arm)
    both('bracer', lame(k, 'l', 1.16, 1.90, .012, .010, nv=26), (9, 18), bracer, dict(lowerarm_l=1.), hem=('top', 'bottom')); both('knee', dome(J['calf_l'] + np.array([0, .004, .006]), np.array([0, .03, 1.]), (0, -1, 0), (.066, .062), 84, nu=28, nv=14), (6, 16), knee, dict(thigh_l=.5, calf_l=.5))
    # hood and mantle
    mt = k.mantle(.055, offset=.030, gather=.22, flare=.020, steps=40, y=.022, out=.016, front=-.045); o.add(Part('mantle', mt, True, (16, 44), mantle_paint, hem=('bottom',), thick=.005, allow=('spine_03', 'clavicle', 'upperarm', 'neck_01', 'spine_02'), blur=(3, 4)))
    H = hood(k); o.add(Part('hood', H, False, (30, 24), hood_paint, weights=hood_weights(k, H), hem=('left', 'top', 'bottom'), thick=.006, dens=1.1, lowsmooth=.3))
    # belts, bandolier, knives, pouches
    bv = S.bvh_of(k.b, [(jk, True)], False); by = waist - .015; bl = k.belt(bv, by, .044, 128, .005, smooth=4); att = dict(rigid=True, hem=(), lowsmooth=0, folds=0)
    o.add(Part('belt', bl, True, (4, 36), R.belt((.13, .080, .048)), hem=('top', 'bottom'), thick=.004, dens=1.1, allow=('pelvis', 'spine_01'), blur=(1, 3))); b2 = k.belt(bv, by - .055, .036, 128, .010, tilt=.030, smooth=4); o.add(Part('belt2', b2, True, (4, 36), R.belt((.16, .10, .06), 'Leather022'), hem=('top', 'bottom'), thick=.004, dens=1.1, weights='pelvis', rigid=True))
    dg = k.belt(bv, 1.285, .042, 128, .006, tilt=-.150, smooth=3); o.add(Part('bandolier', dg, True, (4, 40), strap_paint, hem=('top', 'bottom'), thick=.004, dens=1.1, allow=('spine_01', 'spine_02', 'spine_03'), blur=(1, 3)))
    b3 = S.bvh_of(k.b, [(jk, True), (bl, True), (b2, True)], False); b4 = S.bvh_of(k.b, [(jk, True), (dg, True)], False)
    def put(n, P, bvh, turn, y, low, paint, w, off=0., up=UP, share=None, dens=1., **q): p, nn = k.surf(bvh, turn, y, off); o.add(Part(n, S.place(P, p, nn, up), True, low, paint, weights=w, dens=dens, share=share, **{**att, **q}))
    put('buckle', buckle(.060, .058, .0048), bv, .5, by, (25, 6), R.metal(pt.STEEL, 'Metal055A'), 'pelvis', .012); put('buckle2', buckle(.050, .048, .0042), bv, .43, by - .055 - .013, (25, 6), R.metal(pt.BRONZE), 'pelvis', .017)
    put('pouch', S.pouch(.082, .092, .046), b3, .30, by - .075, (14, 20), pouch_paint, 'pelvis'); put('pouch2', S.pouch(.062, .072, .040), b3, .80, by - .072, (12, 18), pouch_paint, 'pelvis', share='pouch'); put('pouch3', S.pouch(.055, .062, .036), b3, .70, by - .070, (12, 18), pouch_paint, 'pelvis', share='pouch')
    bl_ = S.lathe([(.0004, -.052), (.0062, -.040), (.0085, -.020), (.0080, .010), (.0060, .014)], 12, 2., 1.25, .30, n=12); hd = S.lathe([(.0060, .012), (.0080, .016), (.0052, .022), (.0060, .036), (.0052, .050), (.0072, .054), (.0040, .060), (.0004, .061)], 12, n=16); sl = S.lathe([(.0115, .012), (.0120, .004), (.0105, -.025), (.0060, -.050), (.0005, -.056)], 14, 2., 1.15, .55, n=12)
    for i, t in enumerate((.40, .47, .54, .61)):
        th = t * 2 * np.pi + np.pi; y = 1.285 - .150 * np.sin(th); up = unit(np.array([.55, 1., 0])); kw = dict(spine_03=.6, spine_02=.4); put(f'sheath{i}', sl, b4, t, y, (6, 8), strap_paint, kw, .006, up, None if i == 0 else 'sheath0'); put(f'knife{i}', hd, b4, t, y, (8, 7), R.metal((.30, .30, .31), 'Metal046B'), kw, .006, up, None if i == 0 else 'knife0')
    P = lame(k, 'l', .44, .52, .014, .014, nv=8, leg=True, nu=48); o.add(Part('thighstrap', P * M, True, (3, 18), strap_paint, weights=dict(thigh_r=1.), hem=('top', 'bottom'), thick=.004, rigid=True, folds=0)); c = P * M; out = c.mean(0)[int(np.argmin(c.mean(0)[:, 0]))]; o.add(Part('thighpouch', S.place(S.pouch(.060, .085, .034), out + np.array([-.004, -.012, 0]), (-1, 0, .1)), True, (12, 18), pouch_paint, weights=dict(thigh_r=1.), share='pouch', **att))
    k.boots(o, R.boot((.105, .070, .046), 'Leather026', straps=3), R.sole, top=1.10, cuff=.012, offset=.009, low=(32, 22))
