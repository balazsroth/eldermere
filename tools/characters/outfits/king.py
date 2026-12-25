"""Aldric, the Drowned King: corroded royal harness, torn state robe and mantle, tall crown grown over with coral."""
import numpy as np
from kit import *
import recipes as R, paints as pt
from plate import steel, dome, lame, cape, rim
from deep import *
from outfits import warrior as Wr, dknight as Dk

ATLAS = 2048
META = dict(plates=1.28, show=['hands'], gloves=['#17150f', .5], headgear=None, dyes=[['#17343a', '#2b2433', 'Királyi mélykék', 'Royal deep blue']], emissive='#8fffe0')
GOLD = (.66, .50, .24)


def robe_paint(c): pt.cloth(c, dye='B', contrast=.7, wrinkle=.0014); R.trim(c, 'bottom', .03, .075, scroll(), .20, base=None, tint=(.55, .42, .2)); c.edge_wear(.5)
def cloak_paint(c):
    pt.cloth(c, contrast=.7, wrinkle=.0012); R.trim(c, 'left', .010, .060, scroll(), .16, base='B', tint=(.6, .46, .22)); R.trim(c, 'right', .010, .060, scroll(), .16, base='B', tint=(.6, .46, .22)); Wr.crown(c, (c.u - .5) * c.W * .92, c.y - c.H * .33, .19); c.edge_wear(.5)
def fur_paint(c): f = c.noise(.010, 4, 'fur', aniso=(3.2, .55)); t = c.noise(.035, 3, 'tuft'); c.paint(np.array([.30, .28, .24]), 1., rough=.9, metal=0); c.shade(1 + .38 * f + .25 * t); c.lift(.0030 * f + .0040 * t); c.cavity(.8); c.shade(.55, ss(.75, 1., c.v))
def crown_paint(c):
    pt.steel(c, 'Metal048C', tint=GOLD, rough=.36, dents=.0008, scratches=.5); b = c.H - c.y; s = runes('crown', 10)((c.x / .16) % 1, np.clip((b - .014) / .026, 0, 1)) * band(b, .014, .040, .001); c.lift(-.0010 * s); c.shade(.4, s)
    for d in (np.abs(b - .008), np.abs(b - .046)): c.lift(.0024 * np.exp(-(d / .0032) ** 2)); c.shade(1.15, np.exp(-(d / .0032) ** 2))
    pt.finish(c, .7, .9)
def coral(c): c.fill('Leather022', tint=(.34, .12, .085), rough=.8, bump=.8); c.shade(1 + .3 * c.noise(.012, 3, 'co')); c.lift(.0014 * c.noise(.006, 2, 'pol')); c.col += (np.array([.45, .36, .28]) * (.6 * ss(.55, 1., c.v))[..., None]); c.cavity(.7)
def gem(c): c.paint((.10, .55, .45), 1., rough=.12, metal=0); c.emi = np.maximum(c.emi, .55 + .45 * np.exp(-((c.v - .6) / .3) ** 2))


def build(o, k):
    J = k.J; Wr.build(o, k); o.parts = [p for p in o.parts if p.name not in ('tabf', 'tabb', 'cape')]; o.chains = [c for c in o.chains if c.name != 'cape']; waist = J['spine_01'][1] + .02; att = dict(rigid=True, hem=(), lowsmooth=0, folds=0); M = np.array([-1., 1, 1])
    for p in o.parts:
        if p.share is None: p.paint = sunken(p.paint, rust=.45, algae=.45, shells=14, dark=.85)
    # torn robe below the plate, open in front over the greaves
    rb = G.body_tube(k.b, waist - .02, .13, 150, 56, offset=.022, flare=.17, smooth=4); rb = k.drape(rb, 4, .36, 60, .012); rb = window(rb, .5 + .085, 1.5 - .085, 120); rb = Dk.torn_open(rb, .26, 8, .5); ch = skirt_open(o, rb); yb = lambda i: rb[i][:, 1].mean(); o.add(Part('robe', rb, False, (34, 44), sunken(robe_paint, algae=.45, shells=6, dark=.9), hem=('bottom', 'left', 'right'), thick=.004, chain=ch, weights='pelvis'))
    F = next(p for p in o.parts if p.name == 'breast'); Bk = next(p for p in o.parts if p.name == 'backplate'); ml = next(p for p in o.parts if p.name == 'mail'); over = [(Bk.P, False), (ml.P, True)]
    P = cape(k, o, over, half=.24, half2=.31, y1=.05, out=.030, flare=.30, gather=.40, paint=cloak_paint, dev=.55, chains=8, segs=5, low=(32, 34)); cp = o.parts[-1]; cp.P = Dk.torn_open(cp.P, .42, 3, .62); cp.paint = sunken(cloak_paint, algae=.40, shells=5, dark=.9)
    mt = k.mantle(.035, offset=.046, gather=.06, flare=.012, steps=30, y=.012, out=.022, front=-.060); mt = mt + np.array([0, .006, 0]); o.add(Part('fur', torn(mt, .030, 6, .3), True, (14, 48), sunken(fur_paint, algae=.42, shells=0, dark=.95), hem=('bottom',), thick=.010, allow=('spine_03', 'clavicle', 'upperarm', 'neck_01', 'spine_02'), blur=(3, 4), dens=.9))
    # crown: a band with tall gothic points, stones, coral growing through it
    e = S.eye_y(k.b); y0 = e + .046; c, D, Rh = S.head_ring(k.b, y0, 144, .011); n = 144; u = np.arange(n) / n; pts = 9; ph = (u * pts + .5) % 1 - .5; tall = np.where(np.arange(n) // (n // pts) % 2 == 0, 1., .66); spike = np.clip(1 - np.abs(ph) * 2 / .74, 0, 1) ** 1.25; H = .050 + .125 * spike * np.interp((np.floor(u * pts + .5) % pts) % 2, [0, 1], [1., .62]); rows = []
    for t in np.linspace(1, 0, 26): rows.append(np.array([0, y0, c[2]]) + D * (Rh + .010 + .022 * t ** 1.4)[:, None] + UP * (H * t)[:, None] - np.array([0, 0, .0]) + UP * (.012 * np.cos(circ(n)) * -1)[:, None])
    o.add(Part('crown', np.array(rows), True, (9, 72), sunken(crown_paint, rust=.42, algae=.22, shells=4, dark=1., gold=True), weights='head', thick=.004, **{**att, 'hem': ('top', 'bottom')}, dens=1.7))
    for i in range(pts): a = (i / pts) * 2 * np.pi; j = int(round(i * n / pts)) % n; d = D[j]; p = np.array([0, y0 + .027, c[2]]) + d * (Rh[j] + .016) + UP * (.012 * np.cos(circ(n)[j]) * -1); o.add(Part(f'gem{i}', S.place(disc(.0095 if i % 2 else .013, .007, 14), p, d), True, (4, 10), gem, weights='head', share=None if i == 0 else 'gem0', dens=.8, **att))
    g = np.random.default_rng(12)
    for i, (a, s) in enumerate(((.30, 1.), (.36, .7), (.72, .9), (.95, .8), (.10, .65))): j = int(a * n); d = D[j]; b0 = np.array([0, y0 + .035, c[2]]) + d * (Rh[j] + .018); branch(o, b0, unit(d * .8 + UP), .13 * s, .0085 * s, f'coral{i}', 'head', g, None if i == 0 else 'coral0_0')
    for i, m in enumerate((1, -1)): b0 = J['upperarm_l'] * ([1, 1, 1] if m > 0 else M) + np.array([m * .045, .085, -.02]); branch(o, b0, unit(np.array([m * .8, 1., -.3])), .20, .015, f'reef{i}', {f'upperarm_{"lr"[i]}': .62, f'clavicle_{"lr"[i]}': .38}, g, 'coral0_0'); branch(o, b0 + [m * .03, -.02, .05], unit(np.array([m * 1., .6, .4])), .12, .011, f'reefb{i}', {f'upperarm_{"lr"[i]}': .62, f'clavicle_{"lr"[i]}': .38}, g, 'coral0_0')
    Dk.growth(o, k, [(p.P, p.closed) for p in o.parts if p.name in ('breast', 'backplate', 'mail', 'gorget')]); hb = k.b.bvh(k.b.faces_of(['head', 'neck_01'], .4)); cz = J['head'][2] + .012
    for i, (a, y1) in enumerate(((.24, 1.40), (.78, 1.42), (.95, 1.36))): kelp(o, k, hb, f'weed{i}', a, y0 + .010, y1, .015, drift=.02, share='kelp0', chain=from_head(k), seed=20 + i, off=.026, center=(0, 0, cz))


def branch(o, base, d, L, r, name, w, g, share, depth=0):
    """Forked coral"""
    d = unit(d); s = unit(np.cross(d, g.normal(size=3))); q = np.linspace(0, 1, 12)[:, None]; p = base + d * L * q + s * L * .18 * np.sin(q * 2.6) ; rad = r * (1 - .55 * q[:, 0]) * (1 + .12 * np.sin(q[:, 0] * 22)); rad[-1] *= .35; nm = f'{name}_{depth}'; o.add(Part(nm, S.tube(p, rad, 9, ref=unit(np.cross(d, s) + .01)), True, (6, 6), coral, weights=w, rigid=True, hem=(), folds=0, lowsmooth=.1, dens=.9, share=share, lod2=depth == 0, ao=False)); share = share or nm
    if depth < 3:
        for j in range(2 if depth % 4 == 0 else 1): t = g.integers(5, 10); branch(o, p[t] - d * r * .3, unit(d + s * (1.1 if j else -1.1) * g.uniform(.6, 1.1) + g.normal(size=3) * .25), L * g.uniform(.5, .68), r * .68, f'{name}{"ab"[j]}', w, g, share, depth + 1)


def skirt_open(o, P, count=11, segs=4):
    ch = o.chain(Chain('robe', 'pelvis', np.array([P[np.round(np.linspace(5, len(P) - 1, segs + 1)).astype(int), c] for c in np.round(np.linspace(0, P.shape[1] - 1, count)).astype(int)]), closed=False, stiff=.03, radius=.02, dev=.5)); nv = len(P)
    return weave(ch, lambda p: ss(0, 1, np.clip((np.arange(p.P.shape[0])[:, None] - 4) / (nv * .18), 0, 1)) * np.ones(p.P.shape[1]), lambda p: np.clip((np.arange(p.P.shape[0])[:, None] - 5) / (nv - 6), 0, 1) * segs * np.ones(p.P.shape[1]))
