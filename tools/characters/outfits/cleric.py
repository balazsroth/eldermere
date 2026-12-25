"""Cleric: white and gold vestments over mail, a short mantle with a sun clasp, scapular, stole and gilded vambraces."""
import numpy as np
from kit import *
import recipes as R, paints as pt
from plate import lame, steel, dome

META = dict(show=['hands', 'fore'], headgear=None, dyes=[['#c9c0ad', '#8d6a2c', 'Fehér és arany', 'White and gold'], ['#c4bfb4', '#2c4565', 'Fehér és kék', 'White and blue'], ['#bfb5a3', '#6a2325', 'Fehér és bíbor', 'White and crimson'], ['#8b8f92', '#33403a', 'Ezüst és moha', 'Silver and moss']], emissive=None)
GOLD = pt.GOLD


def sun(c, x, y, r, n=16, mask=1., metal=.85):
    """Embroidered sun: the mark of Eldermere's temple"""
    X, Y = c.x - x, c.y - y; q = np.hypot(X, Y) / r; a = np.arctan2(Y, X); s = np.abs(((a / (2 * np.pi) * n) % 1) - .5) * 2; long = np.floor((a / (2 * np.pi) * n) % 2) == 0; L = np.where(long, 1., .80); ray = band(q, .46, 1.0, .015) * (s > .12 + .86 * np.clip((q - .46) / (L - .46), 0, 1)) * (q < L); m = np.clip(ray + band(q, .34, .40, .01) + (1 - ss(.25, .27, q)), 0, 1) * mask; c.fill('Metal048C', m, tint=GOLD, metal=metal, rough=.40); c.lift(.0009, m); c.shade(.80 + .20 * np.sin((c.x + c.y) / .0011 * 2 * np.pi), m); e = (1 - ss(.10, .115, q)) * mask; c.shade(.5, e)
def robe_paint(c):
    pt.cloth(c, contrast=.45, gain=.92); R.trim(c, 'bottom', .010, .070, scroll(), .19, base='B', base_gain=.8); 
    for u in (.25, .75): c.seam(np.abs(c.u - u) * c.W, 0.)
    c.dirt(ss(c.H - .20, c.H, c.y) * .35, amount=.45); c.cavity(.45); c.edge_wear(.2)
def scap_paint(back=False):
    def f(c):
        pt.cloth(c, 'Fabric045', dye='B', contrast=.45, gain=.9)
        for e in ('left', 'right'): R.trim(c, e, .005, .024, greek(), .05, base='A', base_gain=.8)
        R.trim(c, 'bottom', .010, .052, interlace(3), .12, base='A', base_gain=.8); sun(c, c.W / 2, c.H * (.17 if not back else .20), min(c.W * .40, .078)); 
        for i, y in enumerate((.42, .56, .70)): sun(c, c.W / 2, c.H * y, .026, 8)
        c.dirt(ss(c.H - .16, c.H, c.y) * .3, amount=.4); c.cavity(.45); c.edge_wear(.25)
    return f
def mantle_paint(c): pt.cloth(c, contrast=.45, gain=.95); R.trim(c, 'bottom', .008, .036, scroll(), .11, base='B', base_gain=.8); [sun(c, c.W * u, c.H * .60, .034, 12) for u in (.14, .32, .68, .86)]; c.cavity(.45); c.edge_wear(.2)
def sleeve_paint(c): pt.cloth(c, contrast=.45, gain=.92); R.trim(c, 'bottom', .006, .044, scroll(), .11, base='B', base_gain=.8); c.seam(np.minimum(c.u, 1 - c.u) * c.W, 0.); c.cavity(.45); c.edge_wear(.2)
def mail_paint(c): pt.mail(c, scale=.62, tint=(.40, .39, .37)); pt.finish(c, .3, .9)
def sash(c): pt.cloth(c, 'Fabric045', dye='B', contrast=.5, gain=.85); c.lift(.0022 * np.sin(c.v * 5 * np.pi + .5 * np.sin(c.u * 40)) ); R.trim(c, 'top', .003, .010, greek(), .03, base=None); R.trim(c, 'bottom', .003, .010, greek(), .03, base=None); c.cavity(.6)
def stole_paint(c):
    pt.cloth(c, 'Fabric045', dye='B', contrast=.45, gain=.75); 
    for e in ('left', 'right'): R.trim(c, e, .003, .010, diamonds(), .02, base=None)
    R.trim(c, 'bottom', .006, .030, scroll(), .08, base=None); [sun(c, c.W / 2, c.H * y, c.W * .28, 8) for y in (.30, .55, .80)]; fr = c.H - c.y < .0; c.cavity(.4)
def book_paint(c): R.book((.30, .20, .10))(c); pt.plate_edge(c, np.minimum(np.minimum(c.y, c.H - c.y), 1.), .006, GOLD)
def collar_paint(c): pt.cloth(c, contrast=.45, gain=.95); [R.trim(c, e, .004, .018, greek(), .045, base='B', base_gain=.8) for e in ('top', 'left', 'right')]; c.cavity(.4)


def build(o, k):
    J = k.J; waist = J['spine_01'][1] + .02; M = np.array([-1., 1, 1]); sh = lambda s, n: None if s == 'l' else n + '_l'; both = lambda n, P, low, paint, w, **q: [o.add(Part(f'{n}_{s}', P * ([1, 1, 1] if s == 'l' else M), True, low, paint, share=sh(s, n), weights={b.replace('_l', '_' + s): v for b, v in w.items()}, **{**dict(hem=('bottom',), thick=.003, rigid=True, folds=0, lowsmooth=.1), **q})) for s in 'lr']
    rb, row = k.tunic(.090, waist, 128, (56, 62), offset=.010, flare=.150, gather=.34, steps=75, thick=.013, y=.006, out=.004, front=-.035); ch = skirt_ring(o, 'skirt', rb, row + 6, 14, 4, stiff=.03, radius=.022, dev=.5); yb = lambda i: rb[row + i][:, 1].mean(); bind = lambda: ring_bind(ch, yb(6), yb(24)); o.add(Part('robe', rb, True, (44, 50), robe_paint, hem=('bottom', 'top'), thick=.004, chain=bind()))
    n = G.grid_normals(rb, True); n = n * np.sign((n[row] * (rb[row] - rb[row].mean(0))).sum()); lift = rb + n * .009; r1 = len(rb) - 14
    for nme, c0, w0, w1 in (('scapf', .5, .115, .085), ('scapb', 1., .125, .095)): q = np.linspace(0, 1, r1 - 9); w = np.interp(q, [0, .25, .5, 1], [w0 * .62, w0, w0 * .82, w1]); P = window(lift[9:r1], c0 - w, c0 + w, 40); o.add(Part(nme, P, False, (34, 12), scap_paint(nme == 'scapb'), hem=('bottom', 'left', 'right'), thick=.004, chain=bind(), dens=1.05))
    # mail under wide sleeves, gilded vambraces
    T0, T1 = -.02, 1.52; Q = k.bell('l', T0, T1, offset=.014, wide=.060, pleats=.009, droop=.020)
    for s in 'lr':
        m = [1, 1, 1] if s == 'l' else [-1, 1, 1]; cc = k.cuff_chain(o, s, 1.05, T1, 'cuff_'); b = (lambda s, c: lambda p, W, idx: cuff_bind(c, s, 1.02, 1.30, T0, T1)(p, arm_weights(s, T0, T1, k.b)(p, W, idx), idx))(s, cc); o.add(Part('sleeve_' + s, Q * m, True, (24, 24), sleeve_paint, share=sh(s, 'sleeve'), hem=('bottom',), thick=.004, chain=b))
        P = k.sleeve(s, .70, 1.95, offset=.007, wrinkle=.002, nv=50); o.add(Part('mail_' + s, P, True, (12, 14), mail_paint, share=sh(s, 'mail'), hem=('bottom',), chain=arm_weights(s, .70, 1.95, k.b), dens=.9)); P = k.trousers(s, .24, 1.5, 28, 30, .008); o.add(Part('hose_' + s, P, True, (10, 12), lambda c: (pt.cloth(c, contrast=.5, gain=.7), pt.finish(c, .4)), share=sh(s, 'hose'), dens=.45, hem=(), allow=('thigh', 'calf', 'pelvis'), lod2=False))
    both('vambrace', lame(k, 'l', 1.36, 1.90, .013, .011, nv=22), (8, 18), steel((.42, .42, .43), GOLD, .006, scroll(), .018, .08, edge=('top', 'bottom'), name='Metal048C'), dict(lowerarm_l=1.), hem=('top', 'bottom'))
    mt = k.mantle(.095, offset=.026, gather=.10, flare=.024, steps=40, y=.010, out=.012, front=-.045); o.add(Part('mantle', mt, True, (16, 44), mantle_paint, hem=('bottom',), thick=.005, allow=('spine_03', 'clavicle', 'upperarm', 'neck_01', 'spine_02'), blur=(3, 4))); cl = k.collar(.050, .012, .075, 72, 12, y=.000, out=.012, front=-.035); o.add(Part('collar', cl, False, (5, 20), collar_paint, hem=('top', 'left', 'right'), thick=.005, blur=(1, 2), allow=('neck', 'spine_03', 'clavicle')))
    # sun clasp with chain, stole ends, sash, book, censer
    bv = S.bvh_of(k.b, [(mt, True), (rb, True)], False); att = dict(rigid=True, hem=(), lowsmooth=0, folds=0)
    def put(nme, P, bvh, turn, y, low, paint, w, off=0., up=UP, share=None, dens=1., closed=True, **q): p, nn = k.surf(bvh, turn, y, off); o.add(Part(nme, S.place(P, p, nn, up), closed, low, paint, weights=w, dens=dens, share=share, **{**att, **q}))
    nr = 64; th = circ(nr); rr = .034 * (1 + .30 * (np.abs(((th / (2 * np.pi) * 12) % 1) - .5) * 2) ** 2); star = np.stack([np.stack([np.sin(th) * rr * f, np.cos(th) * rr * f, np.full(nr, z)], 1) for f, z in ((1., 0.), (1., .003), (.72, .006), (.60, .0095), (.35, .012), (.01, .013))]); put('clasp', star, bv, .5, J['neck_01'][1] - .090, (6, 48), R.metal(GOLD), 'spine_03', .003, dens=1.6)
    bv = S.bvh_of(k.b, [(lift, True)], False); by = waist - .012; bl = k.belt(bv, by, .070, 128, .004, smooth=4); o.add(Part('sash', bl, True, (6, 40), sash, hem=('top', 'bottom'), thick=.005, dens=1., allow=('pelvis', 'spine_01'), blur=(1, 3))); b3 = S.bvh_of(k.b, [(bl, True), (lift, True)], False); put('buckle', disc(.036, .010, 32), b3, .5, by, (6, 28), R.metal(GOLD, relief=lambda c: c.lift(-.0011 * (np.abs(((c.u * 16) % 1) - .5) < .16) * band(c.v, .15, .6, .03))), 'pelvis', .001, dens=1.4)
    for i, (t0, t1) in enumerate(((.605, .650), (.665, .705))): P = window(lift[row + 2:row + 34 - i * 7], t0, t1, 10); P = P + G.grid_normals(P, False) * np.sign((G.grid_normals(P, False) * (P * [1, 0, 1])).sum()) * (.005 + .002 * i); o.add(Part(f'stole{i}', P, False, (16, 4), stole_paint, hem=('bottom', 'left', 'right'), thick=.004, chain=bind(), share=None if i == 0 else 'stole0', dens=1.2))
    put('book', slab(.105, .145, .036), b3, .29, by - .115, (10, 20), book_paint, 'pelvis', .020); put('bookstrap', slab(.018, .160, .041), b3, .29, by - .105, (6, 12), R.leather((.16, .10, .06)), 'pelvis', .020, dens=.8)
    k.boots(o, R.boot((.24, .17, .10), 'Leather022', straps=1), R.sole, top=1.35, offset=.007, low=(24, 20))
