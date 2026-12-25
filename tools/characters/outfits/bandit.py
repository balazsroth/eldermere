"""Bandit: dirty linen, patched hide vest, a wolf skin over the shoulders, scarf up to the eyes, one stolen pauldron."""
import numpy as np
from kit import *
import recipes as R, paints as pt
from plate import lame, dome, steel
from deep import torn, frayed

ATLAS = 1536
META = dict(show=['fore', 'hands'], gloves=['#1d140e', .7], headgear=None, dyes=[['#5a231c', '#6a5a45', 'Vérrongy', 'Blood rag'], ['#2f3a30', '#4b4233', 'Bozótzöld', 'Thicket green'], ['#33302e', '#54483a', 'Koromszürke', 'Soot grey'], ['#6b1f1b', '#26211f', 'Veres', 'Maren red']], emissive=None)
HIDE = (.185, .115, .068); DARK = (.095, .064, .044); IRON = (.34, .335, .33)


def linen(c): pt.cloth(c, dye='B', contrast=.7, wrinkle=.0016); [c.seam(np.abs(c.u - u) * c.W, 0.) for u in (.25, .75)]; n = c.noise(.05, 3, 'rip', aniso=(4., .6)); c.shade(.3, ss(1.25, 1.5, n) * ss(.4, .9, c.v)); c.dirt(ss(.4, 1., c.v) * .8, amount=.7); pt.finish(c, .5)
def vest(c):
    pt.leather(c, 'Leather026', tint=HIDE, rough=.62, crease=.0014, contrast=.8); g = np.random.default_rng(4)
    for i in range(9):
        x, y, w, h, a = g.uniform(.05, .95) * c.W, g.uniform(.1, .95) * c.H, g.uniform(.045, .085), g.uniform(.04, .08), g.uniform(-.4, .4); X, Y = (c.x - x) * np.cos(a) + (c.y - y) * np.sin(a), -(c.x - x) * np.sin(a) + (c.y - y) * np.cos(a); d = np.minimum(w - np.abs(X), h - np.abs(Y)); m = ss(0, .002, d); pt.leather(c, ('Leather033A', 'Leather022', 'Leather030')[i % 3], tint=np.array(HIDE) * g.uniform(.6, 1.35), mask=m, rough=.62); c.lift(.0016 * m); c.stitch(d, .006, np.where(w - np.abs(X) < h - np.abs(Y), Y, X), pitch=.011, width=.0016, color=(.34, .28, .19), mask=m)
    for d, a in ((c.H - c.y, c.x), (c.x, c.y), (c.W - c.x, c.y)): pt.leather_edge(c, d, .010, along=a, pitch=.012)
    c.dirt(ss(.5, 1., c.v) * .6, amount=.6); pt.finish(c, .6)
def fur(c):
    f = c.noise(.011, 4, 'fur', aniso=(3.6, .5)); t = c.noise(.040, 3, 'tuft', aniso=(1.6, .8)); c.paint((.150, .125, .100), 1., rough=.92, metal=0); c.shade(1 + .45 * f + .35 * t); q = ss(.0, 1.2, c.noise(.10, 3, 'grz')); c.col = c.col * (1 - .4 * q[..., None]) + np.array([.30, .27, .22]) * .4 * q[..., None]; c.lift(.0034 * f + .0055 * t); c.cavity(.8); c.shade(.5, ss(.80, 1., c.v))
def scarf(c): pt.cloth(c, contrast=.7, wrinkle=.0014); c.lift(.0028 * np.sin((c.y + .010 * np.sin(c.x / c.W * 4 * np.pi)) / .021 * 2 * np.pi)); c.shade(1 + .16 * np.sin((c.y + .010 * np.sin(c.x / c.W * 4 * np.pi)) / .021 * 2 * np.pi)); c.dirt(ss(-.2, 1.3, c.noise(.05, 4, 'sd')) * .5, amount=.5); pt.finish(c, .5)
def wraps(c): pt.cloth(c, 'Fabric045', dye='B', gain=.75, contrast=.8); q = ((c.y + c.u * .034) / .034) % 1; c.lift(.0022 * np.sqrt(q)); c.shade(.4, np.exp(-(np.minimum(q, 1 - q) / .07) ** 2)); c.dirt(ss(-.5, 1.2, c.noise(.05, 4, 'w')) * .8, amount=.6); pt.finish(c, .5)
def bracer(c): pt.leather(c, 'Leather033A', tint=DARK, rough=.55); [pt.leather_edge(c, d, .008, along=c.x) for d in (c.y, c.H - c.y)]; [pt.rivet(c, np.arange(.012, c.W, .028), np.full(len(np.arange(.012, c.W, .028)), y), .0058, IRON) for y in (c.H * .3, c.H * .7)]; pt.finish(c, .6)
def pouch(c): pt.leather(c, 'Leather026', tint=DARK, rough=.6); m = c.v < .44; c.lift(.0022, m); pt.leather_edge(c, np.abs(c.H * .44 - c.y), .006, along=c.x, mask=m); pt.finish(c, .7)


def build(o, k):
    J = k.J; waist = J['spine_01'][1] + .015; M = np.array([-1., 1, 1]); sh = lambda s, n: None if s == 'l' else n + '_l'; att = dict(rigid=True, hem=(), lowsmooth=0, folds=0)
    def both(n, P, low, paint, w, closed=True, **q): return [o.add(Part(f'{n}_{s}', P * ([1, 1, 1] if s == 'l' else M), closed, low, paint, share=sh(s, n), weights={b.replace('_l', '_' + s): v for b, v in w.items()}, **{**dict(hem=('bottom',), thick=.003, rigid=True, folds=0, lowsmooth=.1), **q})) for s in 'lr']
    tn, row = k.tunic(.60, waist, 128, (56, 44), offset=.009, flare=.080, gather=.28, steps=60, thick=.012, y=.004, out=.006, front=-.060); tn = torn(tn, .06, 3, .35); ch = skirt_ring(o, 'skirt', tn, row + 3, 12, 3, stiff=.035, radius=.018, dev=.36); yb = lambda i: tn[row + i][:, 1].mean(); o.add(Part('tunic', tn, True, (32, 42), linen, hem=('bottom', 'top'), thick=.004, chain=ring_bind(ch, yb(3), yb(16))))
    vs, _ = k.coat(tn[:row + 20], row, open_=(.060, .030, .075), nu=120, gather=.03, steps=24, lift=.014); vs = vs[4:]; o.add(Part('vest', vs, False, (28, 38), vest, hem=('bottom', 'left', 'right', 'top'), thick=.006, chain=ring_bind(ch, yb(3), yb(16)), dens=1.1))
    for s in 'lr': P = k.sleeve(s, -.04, 1.94, offset=.012, wrinkle=.007); o.add(Part('sleeve_' + s, P, True, (24, 14), linen, share=sh(s, 'sleeve'), hem=(), chain=arm_weights(s, -.04, 1.94, k.b), dens=.8)); P = k.trousers(s, .10, 1.45, 32, 40, .012, wrinkle=.007); o.add(Part('hose_' + s, P, True, (18, 13), R.leather((.105, .080, .060), 'Leather022', .8, edge=(), wear=.5), share=sh(s, 'hose'), dens=.7, hem=(), allow=('thigh', 'calf', 'pelvis')))
    both('bracer', lame(k, 'l', 1.20, 1.86, .012, .010, nv=26), (8, 18), bracer, dict(lowerarm_l=1.), hem=('top', 'bottom')); both('legwrap', lame(k, 'l', 1.10, 1.66, .012, .010, nv=30, leg=True, nu=48), (9, 16), wraps, dict(calf_l=1.), hem=('top', 'bottom'))
    # wolf skin, thick and uneven, longer over the right shoulder
    mt = k.mantle(.060, offset=.034, gather=.10, flare=.020, steps=36, y=.004, out=.020, front=-.070); rn = np.random.default_rng(6); a = circ(mt.shape[1]); lump = sum(np.cos(a * m + rn.uniform(0, 6)) * q for m, q in ((5, .5), (9, .4), (17, .3))); e = np.linspace(0, 1, len(mt))[:, None]; n = G.grid_normals(mt, True); n = n * np.sign((n * (mt - mt.mean(1, keepdims=True))).sum()); mt = mt + n * (.008 * lump * np.sin(e * np.pi))[..., None]; mt[..., 1] -= .055 * e ** 2 * np.clip(np.sin(a) * -1, 0, 1); mt = torn(mt, .040, 9, .35, ((11, 1.), (19, .9), (37, .6))); o.add(Part('fur', mt, True, (16, 52), fur, hem=('bottom', 'top'), thick=.012, allow=('spine_03', 'clavicle', 'upperarm', 'neck_01', 'spine_02'), blur=(3, 4), dens=1.1))
    pole = unit(np.array([.62, .78, 0.])); D = dome(J['upperarm_l'] + np.array([.004, -.006, -.004]), pole, unit(J['lowerarm_l'] - J['upperarm_l']), (.100, .108), 84, power=2.3); o.add(Part('pauldron', D[1:], True, (10, 26), steel(IRON, (.40, .39, .37), .008, None, rough=.48, edge=('bottom',), rivets=.045), weights=dict(upperarm_l=.62, clavicle_l=.38), **{**att, 'hem': ('bottom',), 'thick': .004}))
    # scarf: cowl around the neck and a cloth pulled over nose and mouth
    e_ = S.eye_y(k.b); ys = np.linspace(e_ - .024, J['neck_01'][1] + .030, 22); rows = []; nu = 96; th = circ(nu); front = np.exp(-(np.arccos(np.clip(np.cos(th), -1, 1)) / 1.1) ** 2)
    for i, y in enumerate(ys): c, dd, r0 = S.head_ring(k.b, max(y, e_ - .105), nu, .011); t = i / 21; yy = y - .012 * (1 - front) * (1 - t); r0 = r0 * (1 - .10 * t) + .006 * front * np.exp(-((t - .35) / .3) ** 2); rows.append(np.stack([dd[:, 0] * r0, np.full(nu, 0.) + yy, c[2] + dd[:, 2] * r0], 1))
    o.add(Part('mask', G.smooth_grid(np.array(rows), 1.2, 1.2, True), True, (12, 30), scarf, weights='head', hem=('top',), thick=.004, dens=1.2, lowsmooth=.3, folds=.8, chain=lambda p, W, idx: mask_w(k, p, W, idx)))
    r0 = k.neck_ring(nu, y=.050, front=-.02, back=.02, out=.012); r1 = k.neck_ring(nu, y=-.010, front=-.060, back=.0, out=.045); t = np.linspace(0, 1, 16)[:, None, None]; d = unit_rows((r1 - r0) * [1, 0, 1]); P = r0[None] * (1 - t) + r1[None] * t + d[None] * (.020 * np.sin(t * np.pi)) + UP * (.014 * np.sin(t * np.pi)); P = P + d[None] * (.004 * np.sin(np.arange(nu) / nu * 2 * np.pi * 5 + t[..., 0] * 5))[..., None]; o.add(Part('cowl', P, True, (8, 34), scarf, hem=('bottom',), thick=.005, share=None, allow=('spine_03', 'neck_01', 'clavicle'), blur=(2, 3)))
    bv = S.bvh_of(k.b, [(vs, False), (tn, True)], False); by = waist - .015; bl = k.belt(bv, by, .058, 128, .006, smooth=4); o.add(Part('belt', bl, True, (4, 36), R.belt((.10, .066, .044), 'Leather026', metal=IRON), hem=('top', 'bottom'), thick=.005, dens=1.1, allow=('pelvis', 'spine_01'), blur=(1, 3))); b3 = S.bvh_of(k.b, [(bl, True), (vs, False), (tn, True)], False)
    def put(nme, P, bvh, turn, y, low, paint, w='pelvis', off=0., up=UP, share=None, dens=1., **q): p, nn = k.surf(bvh, turn, y, off); o.add(Part(nme, S.place(P, p, nn, up), True, low, paint, weights=w, dens=dens, share=share, **{**att, **q}))
    put('buckle', buckle(.074, .070, .0058), bv, .5, by, (25, 6), R.metal(IRON), off=.013); put('pouch', S.pouch(.096, .110, .054), b3, .30, by - .080, (14, 20), pouch); put('pouch2', S.pouch(.070, .080, .044), b3, .72, by - .070, (12, 18), pouch, share='pouch')
    dg = k.belt(bv, 1.285, .044, 128, .008, tilt=-.150, smooth=3); o.add(Part('strap', dg, True, (4, 40), R.leather(DARK, 'Leather026', .55), hem=('top', 'bottom'), thick=.004, dens=.9, allow=('spine_01', 'spine_02', 'spine_03'), blur=(1, 3)))
    k.boots(o, R.boot((.115, .078, .050), 'Leather026', straps=3), R.sole, top=1.10, cuff=.016, offset=.010, low=(30, 22))


def unit_rows(a): return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-9)
def mask_w(k, p, W, idx): J = k.J; h = ss(J['neck_01'][1] + .02, J['head'][1] - .01, p.P[..., 1]); W[:] = 0; W[..., idx['head']] = h; W[..., idx['neck_01']] = 1 - h; return W
