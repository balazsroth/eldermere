"""Wraith: an empty cowl over a burial shroud, bone hands, two cold lights where the eyes were. The hem dissolves in the game's shader."""
import numpy as np
from kit import *
import recipes as R, paints as pt
from plate import hood, hood_weights
from deep import *

ATLAS = 1024
META = dict(show=[], nobody=True, headgear='hood', hat=-.005, dyes=[['#20262b', '#14181c', 'Hamvas', 'Ashen'], ['#2a2230', '#17131c', 'Sírlila', 'Grave violet']], emissive='#2f9fe0', hem=[.0, .30])
BONE = (.46, .42, .33)


def shroud(c):
    pt.cloth(c, contrast=.9, wrinkle=.0018); n = c.noise(.06, 3, 'rip', aniso=(5., .5)); k = ss(.9, 1.3, n) * ss(.3, .9, c.v); c.shade(.25, k); c.lift(-.0018 * k); c.shade(1 + .22 * c.noise(.14, 4, 'st')); c.dirt(ss(.55, 1., c.v) * .6, amount=.6); c.cavity(.6); c.edge_wear(.7)
def under(c): pt.cloth(c, dye='B', contrast=.8, wrinkle=.0016); c.shade(.75); c.shade(1 + .2 * c.noise(.1, 4, 'u')); c.edge_wear(.5)
def bone(c): c.fill('Leather022', tint=BONE, rough=.62, bump=.6); c.shade(1 + .22 * c.noise(.02, 5, 'bn')); c.dirt(ss(-.4, 1.1, c.noise(.03, 4, 'bd')), color=(.10, .085, .06), amount=.75); pt.finish(c, .6, 1.)
def void(c): c.paint((.003, .003, .004), 1., rough=1., metal=0)
def light(c): c.paint((.5, .8, 1.), 1., rough=.3, metal=0); c.emi = np.maximum(c.emi, 1.)


def build(o, k):
    J = k.J; waist = J['spine_01'][1] + .02; sh = lambda s, n: None if s == 'l' else n + '_l'; M = np.array([-1., 1, 1])
    rb, row = k.tunic(.015, waist, 128, (52, 64), offset=.006, flare=.20, gather=.50, steps=80, thick=.013, y=.006, out=.004, front=-.04); rb = torn(rb, .30, 3, .55, ((5, 1.), (11, .9), (23, .6), (47, .3))); ch = skirt_ring(o, 'skirt', rb, row + 4, 14, 5, stiff=.018, radius=.02, dev=.75); yb = lambda i: rb[row + i][:, 1].mean(); bind = lambda: ring_bind(ch, yb(4), yb(22)); o.add(Part('robe', rb, True, (44, 56), under, hem=('bottom',), thick=.003, chain=bind(), dens=.9))
    ct, _ = k.coat(rb, row, open_=(.10, .05, .13), nu=140, gather=.34, steps=60, lift=.012); ct = torn(ct[2:], .42, 7, .6, ((3, .8), (7, 1.), (17, .7), (37, .4))); o.add(Part('coat', ct, False, (40, 52), shroud, hem=('bottom', 'left', 'right'), thick=.003, chain=bind(), dens=1.05))
    T0, T1 = -.02, 1.92; r = np.random.default_rng(8); Q = k.bell('l', T0, T1, offset=.014, wide=.105, pleats=.016, droop=.075, start=.85); Q = frayed(Q, .26, J['hand_l'] - J['lowerarm_l'], 8, .42, ((5, 1.), (11, .9), (23, .5)))
    for s in 'lr':
        cc = k.cuff_chain(o, s, 1.05, T1, 'cuff_', dev=.08, stiff=.05); b = (lambda s, c: lambda p, W, idx: cuff_bind(c, s, 1.0, 1.40, T0, T1)(p, arm_weights(s, T0, T1, k.b)(p, W, idx), idx))(s, cc); o.add(Part('sleeve_' + s, Q * ([1, 1, 1] if s == 'l' else M), True, (26, 30), shroud, share=sh(s, 'sleeve'), hem=('bottom',), thick=.003, chain=b))
    mt = torn(k.mantle(.16, offset=.030, gather=.22, flare=.040, steps=45, y=.018, out=.012, front=-.045), .16, 5, .6); o.add(Part('mantle', mt, True, (18, 56), shroud, hem=('bottom',), thick=.003, allow=('spine_03', 'clavicle', 'upperarm', 'neck_01', 'spine_02'), blur=(3, 4)))
    H = hood(k, .044, .042); o.add(Part('hood', H, False, (30, 26), shroud, weights=hood_weights(k, H), hem=('left', 'top', 'bottom'), thick=.006, dens=1.1, lowsmooth=.3)); e = S.eye_y(k.b); hc = np.array([0, e + .012, J['head'][2] + .010]); att = dict(rigid=True, hem=(), lowsmooth=0, folds=0)
    th = circ(28); ph = np.linspace(.02, np.pi - .02, 18)[:, None]; sp = lambda c, r: np.stack([np.sin(ph) * np.sin(th) * r[0], np.cos(ph) * np.ones(28) * r[1], np.sin(ph) * np.cos(th) * r[2]], -1) + c; o.add(Part('void', sp(hc - [0, .03, .0], (.096, .150, .092)), True, (10, 16), void, weights='head', dens=.1, ao=False, **att))
    for i, m in enumerate((1, -1)): o.add(Part(f'eye{i}', sp(hc + [m * .031, .004, .083], (.0095, .0050, .012)), True, (7, 10), light, weights='head', dens=.6, ao=False, share=None if i == 0 else 'eye0', **att))
    # bone arms and long fingers
    def rod(nm, a, b, r0, knob, w, claw=0., share='bone'): d = b - a; L = np.linalg.norm(d); t = np.linspace(0, 1, 11); rr = r0 * (.72 + knob * (np.exp(-(t / .13) ** 2) + np.exp(-((1 - t) / .13) ** 2))); p = a + d * t[:, None]; o.add(Part(nm, S.tube(p, rr, 9, ref=unit(np.cross(d, [.3, .2, 1.])), cap=False), True, (7, 7), bone, weights=w, dens=.8, share=share, ao=False, **att))
    o.add(Part('bone', S.tube(np.stack([J['lowerarm_l'] + (J['hand_l'] - J['lowerarm_l']) * t + [.006, .006, 0] for t in np.linspace(.0, 1, 11)]), .0078 * (.75 + .5 * (np.exp(-(np.linspace(0, 1, 11) / .1) ** 2) + np.exp(-((1 - np.linspace(0, 1, 11)) / .1) ** 2))), 9, ref=(0, 0, 1)), True, (9, 8), bone, weights='lowerarm_l', dens=1., **att))
    for s in 'lr':
        h = J['hand_' + s]; el = J['lowerarm_' + s]; rod(f'uln_{s}', el, h - [0, .008, 0], .0068, .5, 'lowerarm_' + s); 
        if s == 'r': rod('rad_r', el + [-.006, .006, 0], h + [-.006, .006, 0], .0078, .5, 'lowerarm_r')
        for i, f in enumerate(('thumb', 'index', 'middle', 'ring', 'pinky')):
            j = [J[f'{f}_0{q}_{s}'] for q in (1, 2, 3)]; tip = j[2] + (j[2] - j[1]) * (1.0 if i else 1.1); rod(f'meta{i}{s}', h + (j[0] - h) * .10, j[0], .0056 if i else .0062, .55, 'hand_' + s); rod(f'pa{i}{s}', j[0], j[1], .0050, .60, f'{f}_01_{s}'); rod(f'pb{i}{s}', j[1], j[2], .0043, .62, f'{f}_02_{s}'); d = tip - j[2]; q = np.linspace(0, 1, 9)[:, None]; cur = np.array([0, -1., 0]) * .018 * q ** 2; o.add(Part(f'claw{i}{s}', S.tube(j[2] + d * 1.75 * q + cur, .0050 * (1 - .9 * q[:, 0] ** 1.4), 7, ref=unit(np.cross(d, [.3, .2, 1.]))), True, (6, 6), bone, weights=f'{f}_03_{s}', dens=.8, share='bone', ao=False, **att))
        o.add(Part(f'carp_{s}', S.tube(np.stack([h + (J['middle_01_' + s] - h) * t for t in np.linspace(-.12, .34, 8)]), .019 * np.sin(np.linspace(.35, 2.8, 8)), 10, ref=unit(np.cross(J['middle_01_' + s] - h, J['index_01_' + s] - J['pinky_01_' + s])), flat=.6), True, (6, 9), bone, weights='hand_' + s, dens=.8, share='bone', ao=False, **att))
