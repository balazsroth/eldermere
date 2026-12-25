"""Villagers of Mereford (trousers): linen shirt with rolled sleeves, wool waistcoat, neckerchief, ankle boots."""
import numpy as np
from kit import *
import recipes as R, paints as pt
from plate import lame

ATLAS = 1536
META = dict(show=['fore', 'hands'], headgear=None, dyes=[['#4a4a33', '#b7a88c', 'Olajzöld', 'Olive'], ['#5b3324', '#a99a80', 'Téglavörös', 'Brick'], ['#2f3d4c', '#c0b49b', 'Palakék', 'Slate blue'], ['#4d3b28', '#8d8168', 'Diófa', 'Walnut'], ['#33302c', '#6f6a5e', 'Sírásó-fekete', 'Sexton black'], ['#5e4a1f', '#cbbd9d', 'Mustár', 'Mustard']], emissive=None)
HIDE = (.16, .102, .062)


def shirt(c): pt.cloth(c, 'Fabric045', dye='B', contrast=.6, wrinkle=.0016); [c.seam(np.abs(c.u - u) * c.W, 0.) for u in (.25, .75)]; e = np.abs(c.u - .5) * c.W; k = c.y < .16; c.stitch(e, .014, c.y, mask=k); c.shade(.6, np.exp(-(e / .0022) ** 2) * k); c.dirt(ss(-.2, 1.4, c.noise(.09, 4, 'sd')) * .35, amount=.4); pt.finish(c, .4)
def vest(c):
    pt.cloth(c, contrast=.7, wrinkle=.0010)
    for d, a in ((c.y, c.x), (c.H - c.y, c.x), (c.x, c.y), (c.W - c.x, c.y)): c.shade(.74, d < .009); c.stitch(d, .010, a, color=(.30, .25, .18)); c.lift(.0007 * ss(0, .003, d))
    for u in (.27, .73): c.seam(np.abs(c.u - u) * c.W, 0.)
    ys = np.arange(.12, c.H * .66, .062); [pt.rivet(c, np.full(len(ys), x), ys, .0075, (.42, .30, .17), 0., .5) for x in (.018,)]; 
    for u in (.16, .84): x = (c.u - u) * c.W; y = c.y - c.H * .70; m = (np.abs(x) < .045) & (y > 0) & (y < .012); c.shade(.7, m); c.stitch(np.abs(y - .006), .006, c.x, mask=np.abs(x) < .045)
    c.dirt(ss(.5, 1., c.v) * .5, amount=.4); pt.finish(c, .5)
def hose(c): pt.cloth(c, tint=(.115, .092, .068), dye=None, contrast=.8, wrinkle=.0014); c.seam(np.minimum(c.u, 1 - c.u) * c.W, 0.); m = np.exp(-(((c.v - .60) / .06) ** 2 + ((c.u - .5) / .12) ** 2) ** 2); c.shade(1.25, m); c.dirt(ss(.6, 1., c.v) * .8, amount=.6); pt.finish(c, .5)
def kerchief(c): pt.cloth(c, contrast=.6, gain=1.15, wrinkle=.0012); c.lift(.0024 * np.sin(c.y / .017 * 2 * np.pi + 1.5 * np.sin(c.u * 9))); pt.finish(c, .5)


def base(o, k, hem=.80, cuff=1.30):
    J = k.J; waist = J['spine_01'][1] + .015; sh = lambda s, n: None if s == 'l' else n + '_l'; M = np.array([-1., 1, 1])
    tn, row = k.tunic(hem, waist, 128, (56, 26), offset=.009, flare=.040, gather=.22, steps=50, thick=.012, y=.012, out=.005, front=-.055); ch = skirt_ring(o, 'skirt', tn, row + 3, 10, 2, stiff=.05, radius=.016, dev=.28); yb = lambda i: tn[row + i][:, 1].mean(); o.add(Part('shirt', tn, True, (30, 40), shirt, hem=('bottom', 'top'), thick=.003, chain=ring_bind(ch, yb(3), yb(14))))
    for s in 'lr':
        P = tuck(k.sleeve(s, -.04, cuff, offset=.013, wrinkle=.007), .74, .20); o.add(Part('sleeve_' + s, P, True, (20, 14), shirt, share=sh(s, 'sleeve'), hem=(), chain=arm_weights(s, -.04, cuff, k.b), dens=.8))
        P = lame(k, s, cuff - .10, cuff + .10, .014, .013, nv=16); a = np.arange(P.shape[1]) / P.shape[1] * 2 * np.pi; P = P + (P - P.mean(1, keepdims=True)) * (.05 * np.sin(np.linspace(0, 3 * np.pi, 16)) ** 2)[:, None, None]; o.add(Part('roll_' + s, P, True, (6, 16), shirt, share=sh(s, 'roll'), hem=('top', 'bottom'), thick=.004, chain=arm_weights(s, cuff - .10, cuff + .10, k.b), dens=.8))
        P = k.trousers(s, .10, 1.72, 32, 44, .015, wrinkle=.008); o.add(Part('hose_' + s, P, True, (20, 13), hose, share=sh(s, 'hose'), dens=.7, hem=(), allow=('thigh', 'calf', 'pelvis')))
    return tn, row, ch, yb, waist


def build(o, k):
    J = k.J; tn, row, ch, yb, waist = base(o, k); att = dict(rigid=True, hem=(), lowsmooth=0, folds=0)
    vs, _ = k.coat(tn[:row + 9], row, open_=(.052, .012, .022), nu=120, gather=.02, steps=24, lift=.012); vs = vs[4:]; o.add(Part('vest', vs, False, (26, 36), vest, hem=('bottom', 'left', 'right', 'top'), thick=.004, chain=ring_bind(ch, yb(3), yb(16)), dens=1.1))
    nu = 96; r0 = k.neck_ring(nu, y=.036, front=-.02, back=.014, out=.007); r1 = k.neck_ring(nu, y=-.006, front=-.050, back=.0, out=.024); t = np.linspace(0, 1, 14)[:, None, None]; d = (r1 - r0) * [1, 0, 1]; d = d / np.maximum(np.linalg.norm(d, axis=-1, keepdims=True), 1e-9); P = r0[None] * (1 - t) + r1[None] * t + d[None] * (.013 * np.sin(t * np.pi)); o.add(Part('kerchief', P, True, (7, 30), kerchief, hem=('bottom',), thick=.004, allow=('spine_03', 'neck_01', 'clavicle'), blur=(2, 3)))
    bv = S.bvh_of(k.b, [(vs, False), (tn, True)], False); by = waist - .035; bl = k.belt(bv, by, .036, 128, .004, smooth=4); o.add(Part('belt', bl, True, (4, 32), R.belt(HIDE, 'Leather026', metal=pt.DARKSTEEL), hem=('top', 'bottom'), thick=.004, dens=1.1, allow=('pelvis', 'spine_01'), blur=(1, 3))); p, n = k.surf(S.bvh_of(k.b, [(bl, True)], False), .5, by, .004); o.add(Part('buckle', S.place(buckle(.046, .044, .0040), p, n), True, (25, 6), R.metal(pt.DARKSTEEL), weights='pelvis', dens=1.2, **att))
    b3 = S.bvh_of(k.b, [(bl, True), (vs, False), (tn, True)], False); p, n = k.surf(b3, .70, by - .062, 0.); o.add(Part('pouch', S.place(S.pouch(.078, .086, .044), p, n), True, (14, 20), R.leather(HIDE, 'Leather026', .6), weights='pelvis', dens=.9, **att))
    k.boots(o, R.boot((.105, .070, .046), 'Leather026', straps=1), R.sole, top=1.62, cuff=.012, offset=.009, low=(22, 22))
