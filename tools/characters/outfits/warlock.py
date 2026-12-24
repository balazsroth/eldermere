"""Warlock: torn dark robe under a deep cowl with curled horns, bone shoulder, chains, a skull at the belt and runes that glow."""
import numpy as np
from kit import *
import recipes as R, paints as pt
from plate import lame, dome, hood, hood_weights

META = dict(show=['hands', 'fore'], gloves=['#1a1416', .7], headgear='hood', hat=-.005, dyes=[['#1f1a24', '#3a1d2c', 'Éjlila', 'Night purple'], ['#1c211c', '#33401f', 'Mérgeszöld', 'Poison green'], ['#231617', '#54201a', 'Parázsvörös', 'Ember red'], ['#1d1f22', '#3b4043', 'Hamuszürke', 'Ash grey']], emissive='#8dff4d')
BONE = (.58, .50, .37); IRON = (.17, .165, .17)


def torn(P, amp, seed=1, rows=.45, n=((7, 1.), (13, .8), (29, .5), (47, .3)), closed=True):
    """Uneven, ripped lower edge"""
    r = np.random.default_rng(seed); nv, nu = P.shape[:2]; u = np.arange(nu) / nu; q = sum(a * (np.abs(((u * m + r.uniform()) % 1) - .5) * 2) ** r.uniform(.6, 1.8) for m, a in n); q = (q - q.min()) / np.ptp(q); e = np.clip((np.linspace(0, 1, nv) - (1 - rows)) / rows, 0, 1)[:, None] ** 1.6; Q = P.copy(); Q[..., 1] += e * amp * q; return Q
def runeband(c, y0, w, seed, period=.26, glow=.9, mask=1.):
    t = np.clip((c.y - y0) / w, 0, 1); p = c.W / max(1, round(c.W / period)); m = runes(seed, 9)((c.x / p) % 1, t) * band(c.y, y0, y0 + w, .001) * mask; c.lift(-.0005 * m); c.paint((.30, .55, .16), m, rough=.5); c.emi = np.maximum(c.emi, m * glow * ss(-1.6, .4, c.noise(.10, 3, 'gl' + seed)))
def robe_paint(c): pt.cloth(c, dye='B', gain=.8, wrinkle=.0012); c.shade(1 + .22 * c.noise(.10, 5, 'st')); [c.seam(np.abs(c.u - u) * c.W, 0.) for u in (.25, .75)]; rips(c); c.dirt(ss(c.H - .40, c.H, c.y) * .8, amount=.7); c.cavity(.6); c.edge_wear(.5)
def rips(c):
    n = c.noise(.05, 3, 'rip', aniso=(5., .5)); k = ss(1.15, 1.5, n) * ss(.45, .9, c.v); c.shade(.30, k); c.lift(-.0014 * k)
def coat_paint(c):
    pt.cloth(c, wrinkle=.0012, contrast=.7); c.shade(1 + .16 * c.noise(.12, 5, 'st'))
    for e, a in ((c.x, c.y), (c.W - c.x, c.y)):
        t = np.clip((e - .008) / .030, 0, 1); p = c.H / round(c.H / .24); m = runes('coat', 9)((a / p) % 1, t) * band(e, .008, .038, .001); c.lift(-.0005 * m); c.paint((.30, .55, .16), m, rough=.5); c.emi = np.maximum(c.emi, m * .85 * ss(-1.4, .5, c.noise(.14, 3, 'cg'))); pt.leather(c, 'Leather026', tint=(.05, .04, .045), mask=e < .006, rough=.6); c.stitch(e, .043, a)
    rips(c); c.dirt(ss(c.H - .45, c.H, c.y) * .75, amount=.7); c.cavity(.6); c.edge_wear(.55)
def sleeve_paint(c): pt.cloth(c, wrinkle=.0012, contrast=.7); c.seam(np.minimum(c.u, 1 - c.u) * c.W, 0.); runeband(c, c.H * .80, .030, 'slv', .20); rips(c); c.dirt(ss(.72, 1, c.v) * .7, amount=.6); c.cavity(.6); c.edge_wear(.5)
def cowl_paint(c): pt.cloth(c, wrinkle=.0012, contrast=.7); t = np.clip((c.x - .006) / .026, 0, 1); p = c.H / round(c.H / .22); m = runes('cowl', 9)((c.y / p) % 1, t) * band(c.x, .006, .032, .001); c.paint((.30, .55, .16), m, rough=.5); c.emi = np.maximum(c.emi, m * .7 * ss(-1.2, .6, c.noise(.12, 3, 'hg'))); c.seam(np.abs(c.v - .5) * c.H, 0.); rips(c); c.cavity(.6); c.edge_wear(.5)
def mantle_paint(c): pt.cloth(c, wrinkle=.0012, contrast=.7); rips(c); c.dirt(ss(.6, 1, c.v) * .5, amount=.5); c.cavity(.6); c.edge_wear(.55)
def bone(c): c.fill('Leather022', tint=BONE, rough=.55, bump=.6); c.shade(1 + .15 * c.noise(.03, 5, 'bn')); n = c.noise(.02, 4, 'crk', aniso=(.3, 2.)); k = np.exp(-(np.abs(n) / .05) ** 2) * ss(.2, 1., c.noise(.06, 3, 'crm')); c.shade(.45, k); c.lift(-.0006 * k); c.dirt(ss(-.4, 1.2, c.noise(.05, 4, 'bd')) * .6, amount=.6); pt.finish(c, .5, 1.)
def hornp(c): c.fill('Leather022', tint=(.105, .085, .070), rough=.42, bump=.5); c.lift(.0014 * np.sin(c.y / .011 * 2 * np.pi + .6 * c.noise(.03, 3, 'hr'))); c.col += np.array(BONE) * (.42 * ss(.70, 1., c.v))[..., None]; c.shade(1 + .2 * c.noise(.03, 4, 'hs')); pt.finish(c, .7, .9)
def wrap(c): pt.cloth(c, 'Fabric045', dye='B', gain=.6, contrast=.8); q = ((c.y + c.u * .026) / .026) % 1; c.lift(.0016 * np.sqrt(q)); c.shade(.45, np.exp(-(np.minimum(q, 1 - q) / .07) ** 2)); c.dirt(ss(-.5, 1.2, c.noise(.05, 4, 'w')) * .6, amount=.5); pt.finish(c, .5)
def ember(c): c.paint((.35, .8, .2), 1., rough=.2); c.emi = np.maximum(c.emi, 1.)


def skull(r=.040):
    """Small skull: cranium, eye sockets and cheekbones as a displaced sphere, face towards +Z"""
    nu, nv = 48, 36; th = circ(nu); ph = np.linspace(.0, np.pi, nv)[:, None]; x, y, z = np.sin(ph) * np.sin(th), np.cos(ph) * np.ones(nu), np.sin(ph) * np.cos(th); P = np.stack([x * .82, y * np.where(y < 0, 1.12, .92), z * np.where(z < 0, 1.12, .92)], -1); d = np.ones((nv, nu)); g = lambda cx, cy, w: np.exp(-((x - cx) ** 2 + (y - cy) ** 2) / w ** 2) * (z > 0)
    d -= .34 * (g(.36, .02, .20) + g(-.36, .02, .20)); d -= .26 * g(0, -.34, .10); d += .10 * (g(.52, -.30, .18) + g(-.52, -.30, .18)); d += .08 * g(0, .30, .5); d -= .18 * (np.exp(-((np.abs(x) - .75) / .16) ** 2) * np.exp(-((y + .25) / .3) ** 2)); d -= .15 * ss(-.45, -.95, y) * (z < .2); d -= .05 * (np.abs(((x * 5.5) % 1) - .5) < .16) * np.exp(-((y + .72) / .12) ** 2) * (z > 0); return P * d[..., None] * r


def build(o, k):
    J = k.J; waist = J['spine_01'][1] + .02; M = np.array([-1., 1, 1]); sh = lambda s, n: None if s == 'l' else n + '_l'; att = dict(rigid=True, hem=(), lowsmooth=0, folds=0)
    rb, row = k.tunic(.070, waist, 128, (56, 62), offset=.009, flare=.125, gather=.36, steps=75, thick=.013, y=.006, out=.004, front=-.04); f = window(rb[4:], .27, .73, 80); R1 = torn(rb, .16, 3); f = window(R1[4:], .5 - .21, .5 + .21, 60)
    ch = skirt_ring(o, 'skirt', rb, row + 6, 14, 4, stiff=.03, radius=.022, dev=.5); yb = lambda i: rb[row + i][:, 1].mean(); bind = lambda: ring_bind(ch, yb(6), yb(24)); o.add(Part('robe', f, False, (40, 26), robe_paint, hem=('bottom', 'top'), thick=.003, chain=bind()))
    ct, _ = k.coat(rb, row, open_=(.115, .040, .110), nu=140, gather=.30, steps=60, lift=.010); ct = torn(ct[2:], .20, 7, closed=False); o.add(Part('coat', ct, False, (44, 60), coat_paint, hem=('bottom', 'left', 'right', 'top'), thick=.004, chain=bind()))
    T0, T1 = -.02, 1.70; Q = torn(np.zeros((2, 2, 3)), 0); Q = k.bell('l', T0, T1, offset=.015, wide=.055, pleats=.010, droop=.030); r = np.random.default_rng(8); nu = Q.shape[1]; u = np.arange(nu) / nu; jag = sum(a * np.abs(((u * m + r.uniform()) % 1) - .5) for m, a in ((6, 1.), (11, .8), (19, .5))); e = np.clip((np.linspace(0, 1, len(Q)) - .72) / .28, 0, 1)[:, None] ** 1.5; ax = unit(J['hand_l'] - J['lowerarm_l']); Q = Q - (e * (.085 * jag / jag.max()))[..., None] * ax
    for s in 'lr':
        m = [1, 1, 1] if s == 'l' else [-1, 1, 1]; cc = k.cuff_chain(o, s, 1.12, T1, 'cuff_'); b = (lambda s, c: lambda p, W, idx: cuff_bind(c, s, 1.08, 1.40, T0, T1)(p, arm_weights(s, T0, T1, k.b)(p, W, idx), idx))(s, cc); o.add(Part('sleeve_' + s, Q * m, True, (24, 30), sleeve_paint, share=sh(s, 'sleeve'), hem=('bottom',), thick=.004, chain=b))
        o.add(Part('wrap_' + s, k.arm_band('l', 1.08, 1.96, .007, 40, 24) * m, True, (8, 14), wrap, share=sh(s, 'wrap'), hem=('bottom',), folds=0, chain=arm_weights(s, 1.08, 1.96, k.b))); P = k.trousers(s, .10, 1.5, 28, 30, .008); o.add(Part('hose_' + s, P, True, (10, 12), wrap, share=sh(s, 'hose'), dens=.45, hem=(), allow=('thigh', 'calf', 'pelvis'), lod2=False))
    mt = torn(k.mantle(.10, offset=.028, gather=.14, flare=.026, steps=40, y=.020, out=.014, front=-.045), .085, 5); o.add(Part('mantle', mt, True, (14, 56), mantle_paint, hem=('bottom',), thick=.004, allow=('spine_03', 'clavicle', 'upperarm', 'neck_01', 'spine_02'), blur=(3, 4)))
    H = hood(k, .030, .026); o.add(Part('hood', H, False, (30, 24), cowl_paint, weights=hood_weights(k, H), hem=('left', 'top', 'bottom'), thick=.006, dens=1.1, lowsmooth=.3)); e_ = S.eye_y(k.b); top = S.skull_top(k.b)
    for i, s in enumerate((1, -1)): o.add(Part(f'horn{i}', S.horn(np.array([s * .070, e_ + .062, J['head'][2] + .035]), [(s * .9, .5, .1), (s, .35, -.35), (s * .55, .1, -1), (s * .0, -.45, -.9), (s * .1, -.9, -.15), (s * .35, -.75, .7), (s * .6, -.1, .9)], .42, .0235, n=70, nu=18, ridges=.10, nr=20), True, (26, 10), hornp, weights='head', share=None if i == 0 else 'horn0', dens=1.1, **att))
    # bone shoulder on the left, spikes, iron ring
    arm = dict(upperarm_l=.62, clavicle_l=.38); pole = unit(np.array([.62, .78, 0.])); cc = J['upperarm_l'] + np.array([.0, -.008, -.004]); D = dome(cc, pole, unit(J['lowerarm_l'] - J['upperarm_l']), (.088, .096), 82, power=2.2); th = circ(D.shape[1]); D = D + pole * 0; o.add(Part('shoulder', D, True, (11, 26), bone, weights=arm, **{**att, 'hem': ('bottom',), 'thick': .006}))
    for i, (a, b) in enumerate(((.15, .0), (.62, .5), (.62, -.55), (.66, 2.6))): f_ = unit(np.cross(pole, [0, 0, 1.])); g = np.cross(pole, f_); d = unit(pole * np.cos(a) + (f_ * np.cos(b) + g * np.sin(b)) * np.sin(a)); o.add(Part(f'spike{i}', S.horn(cc + d * .080, [d, unit(d + np.array([.1, .5, 0])), unit(d + np.array([-.1, .9, 0]))], .085 - .012 * i, .0125, n=20, nu=10, ridges=.03, nr=6), True, (8, 8), bone, weights=arm, share=None if i == 0 else 'spike0', **att))
    # belt with skull, vials and chains
    bv = S.bvh_of(k.b, [(rb, True), (ct, False)], False); by = waist - .012; bl = k.belt(bv, by, .056, 128, .006, smooth=4); o.add(Part('belt', bl, True, (4, 36), R.belt((.075, .055, .050), 'Leather026', stamp=runes('wl', 7), metal=IRON), hem=('top', 'bottom'), thick=.004, dens=1.1, allow=('pelvis', 'spine_01'), blur=(1, 3))); b3 = S.bvh_of(k.b, [(bl, True), (ct, False), (rb, True)], False)
    def put(nme, P, bvh, turn, y, low, paint, w='pelvis', off=0., up=UP, share=None, dens=1., **q): p, nn = k.surf(bvh, turn, y, off); o.add(Part(nme, S.place(P, p, nn, up), True, low, paint, weights=w, dens=dens, share=share, **{**att, **q})); return p, nn
    put('skull', skull(.046), b3, .5, by - .004, (20, 26), bone, off=.026, dens=1.5); put('pouch', S.pouch(.080, .092, .046), b3, .70, by - .070, (14, 20), lambda c: (pt.leather(c, 'Leather026', tint=(.09, .065, .055), rough=.6), pt.finish(c, .7)))
    for i, t in enumerate((.31, .345, .38)): put(f'vial{i}', flask(.066 - .006 * (i % 2), .015) - [0, .066, 0], b3, t, by - .030, (12, 12), R.glass((.25, .65, .12), .8), off=.018, share=None if i == 0 else 'vial0', dens=.9)
    for i, (t0, t1, sag) in enumerate(((.53, .67, .075), (.33, .47, .060))):
        a = np.linspace(0, 1, 40); p = np.array([S.at_surface(b3, np.pi + (t0 + (t1 - t0) * x) * 2 * np.pi, by - .012 - sag * 4 * x * (1 - x), offset=.010)[0] for x in a]); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]; n = 60; P = S.tube(np.stack([np.interp(np.linspace(0, L[-1], n), L, p[:, j]) for j in range(3)], 1), .0045 * (1 + .45 * np.abs(np.sin(np.arange(n) / n * 13 * np.pi))) - .0010, 8, ref=(0, 1, 0)); o.add(Part(f'chain{i}', P, True, (42, 5), R.metal(IRON, 'Metal046B', .5), weights='pelvis', dens=.8, **att))
    k.boots(o, R.boot((.075, .055, .048), 'Leather026', straps=2), R.sole, top=1.35, offset=.007, low=(24, 20))
