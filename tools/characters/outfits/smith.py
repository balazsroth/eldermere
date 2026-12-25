"""Craftsman: the villager's shirt and trousers under a long leather apron, heavy gloves, tongs and rag at the belt."""
import numpy as np
from kit import *
import recipes as R, paints as pt
from plate import lame
from outfits import villager as V

ATLAS = 1536
META = dict(show=['fore', 'hands'], headgear=None, dyes=[['#3b3a38', '#7f745f', 'Kormos', 'Sooty'], ['#4b2f22', '#8b8272', 'Rozsda', 'Rust'], ['#3c4639', '#a89c83', 'Fogadós zöld', 'Taproom green']], emissive=None)


def apron(c):
    pt.leather(c, 'Leather033A', tint=(.215, .130, .072), rough=.60, crease=.0014, contrast=.8)
    for d, a in ((c.y, c.x), (c.H - c.y, c.x), (c.x, c.y), (c.W - c.x, c.y)): pt.leather_edge(c, d, .011, along=a, pitch=.010)
    x = (c.u - .5) * c.W; y = c.y - c.H * .47; d = np.minimum(.085 - np.abs(x), np.minimum(y, .10 - y)); m = ss(0, .002, d); c.lift(.0016 * m); c.stitch(d, .006, c.x + c.y, mask=m, pitch=.010); c.shade(.55, np.exp(-(np.abs(y) / .003) ** 2) * (np.abs(x) < .085))
    b = c.noise(.05, 4, 'burn'); c.shade(.35, ss(1.0, 1.9, b) * ss(.2, .6, c.v)); [pt.rivet(c, np.array([.012, c.W - .012]), np.full(2, yy), .006, pt.DARKSTEEL) for yy in (.014, c.H * .33)]; c.dirt(ss(-.4, 1.2, c.noise(.10, 4, 'soot')) * .55, color=(.05, .045, .04), amount=.6); pt.finish(c, .7)


def build(o, k):
    J = k.J; tn, row, ch, yb, waist = V.base(o, k, cuff=1.18); att = dict(rigid=True, hem=(), lowsmooth=0, folds=0); nu = 44; y0 = J['neck_01'][1] - .165; ym = waist - .030; bv = S.bvh_of(k.b, [(tn, True)], False); up = []
    for y in np.linspace(y0, ym, 28):
        w = np.interp(y, [ym, waist + .10, y0], [.205, .135, .092]); a = np.linspace(-w, w, nu) * 2 * np.pi; o_ = np.array([0, y, J['spine_01'][2]]); D = np.stack([np.sin(a), np.zeros(nu), np.cos(a)], 1); r = np.array([min(ray_out(bv, o_, d, .4), .20) for d in D]); up.append(o_ + D * (gaussian_filter1d(np.where(r > .05, r, .12), 4, mode='nearest') + .013)[:, None])
    tb = G.body_tube(k.b, ym - .015, .50, 128, 34, offset=.034, flare=.055, smooth=5); low = np.array([window(tb[i:i + 1], .5 - w, .5 + w, nu)[0] for i, w in enumerate(np.linspace(.205, .185, 34))]); P = G.smooth_grid(G.resample_rows(np.concatenate([np.array(up), low]), 60), 1.4, 3.0, False)
    n = G.grid_normals(P, False); n = n * np.sign((n * (P - [0, 0, J['pelvis'][2]])).sum()); P = P + n * .004; o.add(Part('apron', P, False, (24, 18), apron, hem=('top', 'bottom', 'left', 'right'), thick=.005, allow=('spine_01', 'spine_02', 'spine_03', 'pelvis'), chain=ring_bind(ch, waist - .04, waist - .16), folds=.8))
    top = P[0]
    for s, j, m in (('l', -3, 1), ('r', 2, -1)):
        a = top[j]; nk = J['neck_01']; q = G.spline(np.array([a + [0, 0, .003], [m * .092, nk[1] - .065, nk[2] + .078], [m * .080, nk[1] + .018, nk[2] + .020], [m * .055, nk[1] + .012, nk[2] - .055], [0, nk[1] - .010, nk[2] - .083]]), 26); q = G.push_out(q[None], G.Sdf([G.grid_samples(tn, True, flip=(G.grid_normals(tn, True) * (tn - tn.mean(1, keepdims=True))).sum() < 0)], h=.012, pad=.2), .009)[0]; o.add(Part('strap_' + s, S.tube(q, .011, 8, ref=(1, 0, 0), flat=.35), True, (13, 7), R.leather((.12, .075, .045), 'Leather026', .6, edge=()), share=None if s == 'l' else 'strap_l', hem=(), lowsmooth=0, allow=('spine_03', 'clavicle', 'neck_01'), dens=.8))
    b2 = S.bvh_of(k.b, [(P, False), (tn, True)], False); by = waist + .002; bl = k.belt(b2, by, .042, 128, .005, smooth=5); o.add(Part('belt', bl, True, (4, 34), R.belt((.105, .070, .046), 'Leather026', metal=pt.DARKSTEEL), hem=('top', 'bottom'), thick=.004, allow=('pelvis', 'spine_01'), blur=(1, 3))); b3 = S.bvh_of(k.b, [(bl, True), (P, False), (tn, True)], False)
    p, n = k.surf(b3, .5, by, .004); o.add(Part('buckle', S.place(buckle(.052, .050, .0045), p, n), True, (25, 6), R.metal(pt.DARKSTEEL), weights='pelvis', dens=1.2, **att))
    p, n = k.surf(b3, .28, by - .01, .010); t = np.linspace(0, 1, 16)[:, None]; iron = R.metal((.20, .20, .21), rough=.5)
    for i, m in enumerate((1, -1)): x = unit(np.cross(UP, n)); q = p + x * m * (.004 + .018 * np.sin(t * 2.6)) - UP * (.27 * t) + n * .004 * m; o.add(Part(f'tong{i}', S.tube(q, .0052 * (1 - .3 * t[:, 0]), 7, ref=n), True, (10, 6), iron, weights=dict(pelvis=.7, thigh_l=.3), share=None if i == 0 else 'tong0', dens=.7, **att))
    k.boots(o, R.boot((.085, .062, .045), 'Leather026', straps=1), R.sole, top=1.50, cuff=.012, offset=.010, low=(22, 22))
