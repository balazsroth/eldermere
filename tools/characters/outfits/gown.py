"""Women of Mereford: laced wool gown over a linen shift, apron, shawl knotted on the breast."""
import numpy as np
from kit import *
import recipes as R, paints as pt
from plate import lame

ATLAS = 1536
META = dict(show=['fore', 'hands'], headgear=None, dyes=[['#4a2e33', '#c0b296', 'Szederlila', 'Bramble'], ['#33483f', '#b8a98c', 'Mohazöld', 'Moss green'], ['#6a4a26', '#d0c2a4', 'Okker', 'Ochre'], ['#2c3850', '#bcae96', 'Búzavirág', 'Cornflower'], ['#4b4640', '#8f8779', 'Hamuszürke', 'Ash grey'], ['#6e2f25', '#cdbd9f', 'Rozsdapiros', 'Rust red']], emissive=None)


def gown(c):
    pt.cloth(c, contrast=.7, wrinkle=.0011); [c.seam(np.abs(c.u - u) * c.W, 0.) for u in (.16, .34, .66, .84)]; e = np.abs(c.u - .5) * c.W; top = band(c.y, .02, .33, .004)
    for d in (.026,): c.stitch(e, d, c.y, mask=top, color=(.34, .28, .19)); c.shade(.55, np.exp(-(e / .002) ** 2) * top)
    z = np.abs(np.abs(((c.y / .034) % 1) * 2 - 1) * .040 - .020 - (c.u - .5) * c.W) < .0022; c.fill('Leather022', z * top * (e < .021), tint=(.40, .31, .20), rough=.7); c.lift(.0018, z * top * (e < .021)); ys = np.arange(.035, .32, .034); [pt.rivet(c, np.full(len(ys), c.W * .5 + m * .021), ys, .0035, pt.BRONZE) for m in (1, -1)]
    R.trim(c, 'bottom', .012, .028, scroll(), .11, base=None, tint=(.55, .45, .28)); c.dirt(ss(c.H - .16, c.H, c.y) * .8, amount=.6); c.cavity(.5); c.edge_wear(.4)
def linen(c): pt.cloth(c, 'Fabric045', dye='B', contrast=.55, wrinkle=.0018); c.seam(np.minimum(c.u, 1 - c.u) * c.W, 0.); pt.finish(c, .35)
def apron(c):
    pt.cloth(c, 'Fabric045', dye='B', contrast=.6, gain=1.05, wrinkle=.0014)
    for d, a in ((c.H - c.y, c.x), (c.x, c.y), (c.W - c.x, c.y)): c.shade(.86, d < .010); c.stitch(d, .011, a, color=(.45, .40, .30))
    for i in range(3): c.shade(.80, np.exp(-((c.H - c.y - .035 - i * .012) / .0022) ** 2)); 
    s = ss(.9, 1.7, c.noise(.05, 4, 'st')); c.shade(.74, s * .7); c.dirt(ss(.5, 1., c.v) * .5, amount=.4); pt.finish(c, .35)
def shawl(c):
    pt.cloth(c, contrast=.8, gain=.72, wrinkle=.0012); q = np.abs(((c.x / .055) % 1) - .5) * .055; r = np.abs(((c.y / .055) % 1) - .5) * .055; c.shade(1.45, (q < .004) * .5 + (r < .004) * .5); c.shade(.72, (np.abs(q - .016) < .003) * .5 + (np.abs(r - .016) < .003) * .5); f = c.H - c.y < .030; c.shade(.55 + .45 * (np.abs(((c.x / .0055) % 1) - .5) > .18), f); c.lift(.0012 * (np.abs(((c.x / .0055) % 1) - .5) > .18), f); pt.finish(c, .4)


def build(o, k, hem=.075, shawl_=True):
    J = k.J; waist = J['spine_01'][1] + .030; sh = lambda s, n: None if s == 'l' else n + '_l'; att = dict(rigid=True, hem=(), lowsmooth=0, folds=0)
    g, row = k.tunic(hem, waist, 128, (56, 58), offset=.009, flare=.135, gather=.42, steps=75, thick=.013, y=-.004, out=.010, front=-.085); ch = skirt_ring(o, 'skirt', g, row + 6, 14, 4, stiff=.03, radius=.020, dev=.45); yb = lambda i: g[row + i][:, 1].mean(); bind = lambda: ring_bind(ch, yb(6), yb(24)); o.add(Part('gown', g, True, (40, 48), gown, hem=('bottom', 'top'), thick=.004, chain=bind()))
    r0 = k.neck_ring(96, y=.030, front=-.050, back=.006, out=.006); r1 = k.neck_ring(96, y=-.012, front=-.105, back=.0, out=.006); t = np.linspace(0, 1, 10)[:, None, None]; o.add(Part('shift', G.push_out(r0[None] * (1 - t) + r1[None] * t, k.torso, .004), True, (6, 32), linen, hem=('top',), thick=.003, allow=('spine_03', 'neck_01', 'clavicle')))
    for s in 'lr':
        P = tuck(k.sleeve(s, -.04, 1.42, offset=.014, wrinkle=.008, seed=4), .74, .20); o.add(Part('sleeve_' + s, P, True, (22, 15), linen, share=sh(s, 'sleeve'), hem=(), chain=arm_weights(s, -.04, 1.42, k.b), dens=.8)); P = lame(k, s, 1.32, 1.50, .013, .012, nv=16); P = P + (P - P.mean(1, keepdims=True)) * (.05 * np.sin(np.linspace(0, 3 * np.pi, 16)) ** 2)[:, None, None]; o.add(Part('roll_' + s, P, True, (6, 16), linen, share=sh(s, 'roll'), hem=('top', 'bottom'), thick=.004, weights='lowerarm_' + s, dens=.8))
        P = tuck(k.sleeve(s, -.05, .30, offset=.019, wrinkle=.003, nv=24), .72, .75); o.add(Part('capsl_' + s, P, True, (6, 16), shawl if False else gown_plain, share=sh(s, 'capsl'), hem=('bottom',), thick=.004, chain=arm_weights(s, -.05, .30, k.b), dens=.8)); P = k.trousers(s, .4, 1.6, 28, 26, .006); o.add(Part('stock_' + s, P, True, (10, 12), linen, share='sleeve_l', dens=.4, hem=(), allow=('thigh', 'calf', 'pelvis'), lod2=False))
    ap = window(g[row - 2:row + 50], .5 - .15, .5 + .15, 60); n = G.grid_normals(ap, False); n = n * np.sign((n * (ap - [0, 0, J['pelvis'][2]])).sum()); ap = ap + n * np.interp(np.linspace(0, 1, len(ap)), [0, .1, 1], [.016, .021, .024])[:, None, None]; o.add(Part('apron', ap, False, (24, 18), apron, hem=('bottom', 'left', 'right'), thick=.003, chain=bind()))
    bv = S.bvh_of(k.b, [(ap, False), (g, True)], False); by = waist - .004; bl = k.belt(bv, by, .034, 128, .005, smooth=5); o.add(Part('sash', bl, True, (4, 34), apron_band, hem=('top', 'bottom'), thick=.004, allow=('pelvis', 'spine_01'), blur=(1, 3)))
    b3 = S.bvh_of(k.b, [(bl, True), (g, True)], False); p, n = k.surf(b3, .285, by - .065, 0.); o.add(Part('pouch', S.place(S.pouch(.074, .084, .042), p, n), True, (14, 20), R.leather((.15, .095, .058), 'Leather026', .6), weights='pelvis', dens=.8, **att))
    if shawl_: mt = k.mantle(.055, offset=.020, gather=.14, flare=.018, steps=40, y=.016, out=.010, front=-.075); a = circ(mt.shape[1]); e = np.linspace(0, 1, len(mt))[:, None]; pt_ = np.exp(-(np.arccos(np.clip(np.cos(a), -1, 1)) / .30) ** 2); bk = np.exp(-(np.arccos(np.clip(-np.cos(a), -1, 1)) / .55) ** 2); mt[..., 1] -= e ** 1.5 * (.11 * pt_ + .10 * bk); mt = G.push_out(mt, G.Sdf([G.grid_samples(g, True, flip=(G.grid_normals(g, True) * (g - g.mean(1, keepdims=True))).sum() < 0)], h=.012, pad=.25), .010); o.add(Part('shawl', mt, True, (15, 44), shawl, hem=('bottom', 'top'), thick=.004, allow=('spine_03', 'clavicle', 'upperarm', 'neck_01', 'spine_02'), blur=(3, 4)))
    k.boots(o, R.boot((.11, .072, .048), 'Leather026', straps=0), R.sole, top=1.70, cuff=.0, offset=.008, low=(20, 20))


def gown_plain(c): pt.cloth(c, contrast=.7, wrinkle=.0011); c.stitch(c.H - c.y, .008, c.x, color=(.34, .28, .19)); pt.finish(c, .45)
def apron_band(c): pt.cloth(c, 'Fabric045', dye='B', contrast=.6, gain=1.0); [c.stitch(d, .005, c.x, color=(.45, .40, .30)) for d in (c.y, c.H - c.y)]; pt.finish(c, .4)
