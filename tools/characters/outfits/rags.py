"""The drowned: what is left of a villager's clothes, a rope belt, weed and barnacles."""
import numpy as np
from kit import *
import recipes as R, paints as pt
from deep import *

ATLAS = 1024
META = dict(show=['fore', 'upper', 'hands', 'shins'], headgear=None, dyes=[['#4b4a3c', '#2f3533', 'Iszapszürke', 'Silt grey'], ['#3c4038', '#3a2f28', 'Moszat', 'Weed'], ['#54483c', '#26302f', 'Ázott vászon', 'Sodden linen']], emissive=None)


def shirt(c): pt.cloth(c, contrast=.8, wrinkle=.0016); [c.seam(np.abs(c.u - u) * c.W, 0.) for u in (.25, .75)]; rips(c)
def rips(c): n = c.noise(.05, 3, 'rip', aniso=(4., .6)); k = ss(1.0, 1.35, n) * ss(.25, .8, c.v); c.shade(.45, k); c.lift(-.0016 * k); c.edge_wear(.6)
def hose(c): pt.cloth(c, 'Fabric045', dye='B', contrast=.8, wrinkle=.0016); c.seam(np.minimum(c.u, 1 - c.u) * c.W, 0.); rips(c)
def rope(c): c.fill('Rope001', scale=.55, tint=(.17, .14, .085), rough=.75, bump=1.2); a = np.sin((c.x / .011 + c.u * 0 + c.v * 6.0) * 2 * np.pi); c.lift(.0011 * a); c.shade(.75 + .25 * a); c.cavity(.6)


def build(o, k):
    J = k.J; waist = J['spine_01'][1] + .01; sh = lambda s, n: None if s == 'l' else n + '_l'; W = lambda p: sunken(p, algae=.50, shells=10, dark=1.05)
    t, row = k.tunic(.66, waist, 128, (56, 40), offset=.0115, flare=.075, gather=.26, steps=55, thick=.010, y=-.012, out=.010, front=-.085); t = torn(t, .17, 4, .40); ch = skirt_ring(o, 'skirt', t, row + 3, 12, 2, stiff=.03, radius=.016, dev=.36); yb = lambda i: t[row + i][:, 1].mean(); o.add(Part('shirt', t, True, (32, 44), W(shirt), hem=('bottom', 'top'), thick=.003, chain=ring_bind(ch, yb(3), yb(14)), dens=1.1))
    for s, e in (('l', 1.62), ('r', 1.02)): P = k.sleeve(s, -.04, e, offset=.012, wrinkle=.007, seed=3); P = frayed(P, .16, J['lowerarm_' + s] - J['upperarm_' + s] if e < 1.3 else J['hand_' + s] - J['lowerarm_' + s], 6 if s == 'l' else 9, .3); o.add(Part('sleeve_' + s, P, True, (20, 15), W(shirt), hem=('bottom',), thick=.003, chain=arm_weights(s, -.04, e, k.b), dens=.9))
    for s, e in (('l', 1.40), ('r', 1.66)): P = k.trousers(s, .10, e, 36, 44, .011, wrinkle=.008); P = frayed(P, .20, [0, -1, 0], 12 if s == 'l' else 5, .25); o.add(Part('hose_' + s, P, True, (22, 14), W(hose), hem=('bottom',), thick=.003, allow=('thigh', 'calf', 'pelvis'), dens=.8))
    bv = S.bvh_of(k.b, [(t, True)], False); by = waist - .02; ring = np.array([S.at_surface(bv, a, by + .006 * np.sin(a * 2), offset=.007)[0] for a in circ(96)]); att = dict(rigid=True, hem=(), lowsmooth=0, folds=0)
    for i, dy in enumerate((0, .016)): o.add(Part(f'rope{i}', S.tube(np.concatenate([ring, ring[:1]]) - UP * dy, .0085, 8, ref=UP, closed_path=True), True, (44, 6), rope, weights='pelvis', share=None if i == 0 else 'rope0', **att))
    for i, a in enumerate((.44, .47)): p = S.at_surface(bv, np.pi + a * 2 * np.pi, by, offset=.012)[0]; o.add(Part(f'end{i}', S.tube(np.stack([p + [.01 * np.sin(q * 5), -q * (.24 + .06 * i), .012 * np.sin(q * 9)] for q in np.linspace(0, 1, 14)]), .0075, 7, ref=(0, 0, 1)), True, (10, 5), rope, share='rope0', hem=(), lowsmooth=0, chain=ring_bind(ch, by, by - .10)))
    kelp(o, k, bv, 'kelp0', .40, 1.40, .84, .024, seed=1, chain=ring_bind(ch, by, by - .15)); kelp(o, k, bv, 'kelp1', .60, 1.43, 1.02, .019, share='kelp0', seed=2); kelp(o, k, bv, 'kelp2', .06, 1.42, .78, .026, share='kelp0', seed=3, chain=ring_bind(ch, by, by - .15)); kelp(o, k, bv, 'kelp3', .30, by, .62, .020, share='kelp0', seed=4, chain=ring_bind(ch, by, by - .10)); kelp(o, k, bv, 'kelp4', .72, by, .66, .022, share='kelp0', seed=5, chain=ring_bind(ch, by, by - .10))
    e = S.eye_y(k.b); top = S.skull_top(k.b); hb = k.b.bvh(k.b.faces_of(['head', 'neck_01'], .4)); cz = J['head'][2] + .012
    for i, (a, y1) in enumerate(((.22, 1.40), (.80, 1.44), (.02, 1.36), (.12, 1.42), (.90, 1.40))): kelp(o, k, hb, f'weed{i}', a, top - .012, y1, .013, drift=.03, share='kelp0', chain=from_head(k), seed=10 + i, off=.009, center=(0, 0, cz))
    p, n = S.at_surface(bv, np.pi + .66 * 2 * np.pi, 1.36, offset=.0); cluster(o, p, n, 'shell', dict(spine_03=.6, clavicle_r=.4), 9, .015, 1); p, n = S.at_surface(bv, np.pi + .36 * 2 * np.pi, 1.20, offset=.0); cluster(o, p, n, 'shellb', dict(spine_02=1.), 6, .012, 2, 'shell0')

