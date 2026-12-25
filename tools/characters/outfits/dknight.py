"""Drowned knight: the warrior's harness after a century in the lake, with a closed helm."""
import numpy as np
from kit import *
import recipes as R, paints as pt
from plate import steel, rim, cape
from deep import *
from outfits import warrior as Wr

ATLAS = 1536
META = dict(plates=1.5, show=['hands'], gloves=['#15140f', .5], headgear='helm', nohead=True, dyes=[['#2c3a36', '#33362f', 'Mélységzöld', 'Abyss green'], ['#3c2a28', '#33312d', 'Alvadt', 'Clotted']], emissive='#9ff2dc')


def helm_paint(e, y0, y1, th_front=.5):
    def f(c):
        pt.steel(c, tint=(.50, .49, .46), dents=.0012, scratches=.5); y = y0 - (y0 - y1) * c.v; a = (c.u - th_front) * c.W; slit = band(y, e - .0065, e + .0065, .0012) * band(np.abs(a), .010, .088, .002); c.paint((.004, .004, .004), slit, rough=.9, metal=0); c.lift(-.006 * slit); g = np.exp(-((np.abs(a) - .034) / .009) ** 2) * slit; c.emi = np.maximum(c.emi, g)
        lip = band(y, e - .013, e + .013, .001) * band(np.abs(a), .004, .096, .001) * (1 - slit); c.lift(.0022 * lip); c.shade(1.1, lip); rib = np.exp(-(a / .0045) ** 2) * (y < e + .02); c.lift(.004 * rib)
        for i in range(4):
            for j in range(4 + i % 2): x = .020 + j * .015; yy = e - .040 - i * .016; h = band(np.abs(np.abs(a) - x), -1, .0026, .0006) * band(y, yy - .0045, yy + .0045, .0008); c.paint((.004, .004, .004), h, rough=.9, metal=0); c.lift(-.003 * h)
        for d in (y0 - .075 - y0 + y, ): pass
        seam = np.abs(np.abs(c.u - th_front) - .235) * c.W; c.lift(.0024 * np.exp(-(seam / .006) ** 4)); c.shade(.5, np.exp(-((seam - .0085) / .0014) ** 2)); n = 7; ys = np.linspace(e + .02, e - .16, n); [pt.rivet(c, np.array([c.W * (th_front - .235), c.W * (th_front + .235)]), np.full(2, (y0 - q)), .0042) for q in ys]; pt.plate_edge(c, c.H - c.y, .010, tint=(.45, .36, .24)); pt.finish(c, .5, .9)
    return f


def build(o, k, big=False):
    J = k.J; Wr.build(o, k); drop = {'tabb'}; o.parts = [p for p in o.parts if p.name not in drop]; seen = set()
    for p in o.parts:
        if p.name in ('cape', 'tabf', 'mail'): p.P = torn(p.P, {'cape': .34, 'tabf': .10, 'mail': .05}[p.name], 5, .6 if p.name == 'cape' else .4) if p.closed else torn_open(p.P, {'cape': .34, 'tabf': .10}[p.name])
        if p.share is None and id(p.paint) not in seen: p.paint = sunken(p.paint, rust=.72, algae=.52, shells=16)
    H, e = helm(k); o.add(Part('helm', H, True, (24, 40), sunken(helm_paint(e, H[0, 0, 1], H[-1, 0, 1]), rust=.62, algae=.38, shells=5), weights='head', hem=('bottom',), thick=.004, rigid=True, folds=.6, lowsmooth=.1, dens=1.5))
    growth(o, k, [(p.P, p.closed) for p in o.parts if p.name in ('breast', 'backplate', 'mail', 'gorget')])


def torn_open(P, amp, seed=5, rows=.55):
    r = np.random.default_rng(seed); nv, nu = P.shape[:2]; u = np.linspace(0, 1, nu); q = sum(a * np.abs(((u * m + r.uniform()) % 1) - .5) * 2 for m, a in ((3, .7), (7, 1.), (13, .7), (29, .35))); q = (q - q.min()) / np.ptp(q); e = np.clip((np.linspace(0, 1, nv) - (1 - rows)) / rows, 0, 1)[:, None] ** 1.5; L = P[-1] - P[-6]; return P - (e * amp * q)[..., None] * unit(L.mean(0))


def growth(o, k, over, head=True):
    J = k.J; bv = S.bvh_of(k.b, over, False); w = dict(spine_03=.75, spine_02=.25); by = J['spine_01'][1] - .02
    kelp(o, k, bv, 'kelp0', .42, 1.40, .98, .024, seed=1, off=.014); kelp(o, k, bv, 'kelp1', .61, 1.42, 1.05, .020, share='kelp0', seed=2, off=.014); kelp(o, k, bv, 'kelp2', .33, by, .60, .026, share='kelp0', seed=3, off=.040, weights=dict(pelvis=.6, thigh_l=.4)); kelp(o, k, bv, 'kelp3', .68, by, .55, .022, share='kelp0', seed=4, off=.040, weights=dict(pelvis=.6, thigh_r=.4))
    for i, (s, y, a) in enumerate((('l', .055, .3), ('r', .062, -.2))): m = 1 if s == 'l' else -1; p = J['upperarm_' + s] + np.array([m * .035, .082, .02 + .03 * a]); cluster(o, p, unit(np.array([m * .45, .9, .1 + a])), f'shell{s}', {f'upperarm_{s}': .62, f'clavicle_{s}': .38}, 10 if s == 'l' else 7, .017, i, None if i == 0 else 'shelll0')
    p, n = S.at_surface(bv, np.pi + .58 * 2 * np.pi, 1.27, offset=.004); cluster(o, p, n, 'shellc', w, 8, .015, 4, 'shelll0')
