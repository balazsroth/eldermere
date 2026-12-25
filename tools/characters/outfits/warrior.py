"""Warrior: plate over mail, layered pauldrons, tassets, tabard and a cloak from the shoulders."""
import numpy as np
from kit import *
import recipes as R, paints as pt
from plate import dome, lame, cuirass, rim, steel, back_of_hand, cape

META = dict(plates=1.5, show=['fore', 'hands'], gloves=['#1d1510', .62], headgear=None, dyes=[['#5a1f1e', '#4a4237', 'Vérvörös', 'Blood red'], ['#25344a', '#4b4a45', 'Acélkék', 'Steel blue'], ['#33402c', '#54492f', 'Erdőzöld', 'Forest green'], ['#2b2a2b', '#5d5140', 'Hollófekete', 'Raven black']], emissive=None)
TRIM = (.62, .47, .26); PLATE = (.55, .535, .51)


def mail_paint(c): pt.mail(c, scale=.62, tint=(.33, .33, .345)); c.dirt(ss(c.H - .1, c.H, c.y) * .4, amount=.4); pt.finish(c, .3, .9)
def quilt(c):
    pt.cloth(c, 'Fabric045', dye='B', contrast=.5, gain=.8); q = np.abs(((c.x / .032) % 1) - .5) * .032; c.lift(.0035 * (1 - np.exp(-(q / .008) ** 2)) - .0035); q2 = .016 - np.abs(((c.x / .032) % 1) - .5) * .032; c.lift(.003 * np.sqrt(np.clip(1 - ((.016 - q2) / .016) ** 2, 0, 1))); c.shade(.6, np.exp(-(q2 / .002) ** 2)); c.stitch(q2, .0018, c.y); pt.finish(c, .4)
def tabard_paint(c):
    pt.cloth(c); R.trim(c, 'left', .006, .022, greek(), .05, base=None, border=True); R.trim(c, 'right', .006, .022, greek(), .05, base=None); R.trim(c, 'bottom', .008, .040, interlace(3), .09, base='A', base_gain=.6)
    x, y = (c.u - .5) * c.W, c.y - c.H * .52; crown(c, x, y, .062); c.dirt(ss(c.H - .15, c.H, c.y) * .5, amount=.5); c.cavity(.4); c.edge_wear(.35)
def crown(c, x, y, r):
    """Tower between two leaves: the arms of Eldermere's guard"""
    X, Y = x / r, y / r; tower = (np.abs(X) < .34) & (Y > -.55) & (Y < .72) | (np.abs(X) < .46) & (Y > -.80) & (Y < -.52) & (np.abs((X / .184 + 10.5) % 1 - .5) < .33) | (np.abs(X) < .46) & (Y > .66) & (Y < .84); gate = (np.abs(X) < .13) & (Y > .22 + 1.2 * X ** 2) & (Y < .70); win = (np.abs(X) < .06) & (np.abs(Y + .16) < .13)
    a = np.arctan2(Y, np.abs(X)); q = np.hypot(X, Y); leaf = band(q, .86, 1.12, .02) * (np.abs(((a / np.pi * 16) % 1) - .5) < .36 - .25 * np.abs(q - .99) / .13) * (a > -1.1) * (a < 1.35); m = np.clip((tower & ~gate & ~win).astype(float) + leaf, 0, 1); from_ = m
    c.fill('Metal048C', from_, tint=pt.GOLD, metal=.8, rough=.42); c.lift(.0009, from_); c.shade(.8 + .2 * np.sin((c.x + c.y) / .0011 * 2 * np.pi), from_)
def cape_paint(c):
    pt.cloth(c); R.trim(c, 'bottom', .012, .050, scroll(), .16, base='A', base_gain=.6); R.trim(c, 'left', .008, .026, greek(), .06, base='A', base_gain=.6); R.trim(c, 'right', .008, .026, greek(), .06, base='A', base_gain=.6); crown(c, (c.u - .5) * c.W * .92, c.y - c.H * .40, .135); c.dirt(ss(c.H - .30, c.H, c.y) * .55, amount=.55); c.cavity(.45); c.edge_wear(.4)
def breast_extra(c, d):
    x, y = (c.u - .5) * c.W, c.y - c.H * .36; crown(c, x, y, .050); g = np.abs(np.abs(c.u - .5) * c.W - (.045 + .075 * c.v)); s = scroll()((c.y / .11) % 1, np.clip((np.abs(c.u - .5) * c.W - (.045 + .075 * c.v)) / .026, 0, 1)) * band(np.abs(c.u - .5) * c.W - (.045 + .075 * c.v), 0, .026, .001) * band(c.v, .10, .90, .02); c.lift(-.0007 * s); c.shade(.5, s); e = np.minimum(g, np.abs(np.abs(c.u - .5) * c.W - (.075 + .075 * c.v))); c.lift(.0009 * np.exp(-(e / .0015) ** 2) * band(c.v, .06, .95, .02))


def build(o, k):
    J = k.J; waist = J['spine_01'][1] + .02; L = unit(J['lowerarm_l'] - J['upperarm_l']); M = np.array([-1., 1, 1]); sh = lambda s, n: None if s == 'l' else n + '_l'; both = lambda n, P, low, paint, w, **q: [o.add(Part(f'{n}_{s}', P * ([1, 1, 1] if s == 'l' else M), q.get('closed', True), low, paint, share=sh(s, n), weights={b.replace('_l', '_' + s): v for b, v in w.items()}, **{**dict(hem=('bottom',), thick=.003, rigid=True, folds=0, lowsmooth=.1), **{a: b for a, b in q.items() if a != 'closed'}})) for s in 'lr']
    # mail to the middle of the thigh, quilted sleeves and hose below it
    mail, row = k.tunic(.665, waist, 128, (56, 36), offset=.008, flare=.055, gather=.10, steps=50, thick=.010, y=.012, out=.004, front=-.03); ch = skirt_ring(o, 'mail', mail, row + 3, 12, 2, stiff=.05, radius=.016, dev=.30); o.add(Part('mail', mail, True, (30, 40), mail_paint, hem=('bottom', 'top'), thick=.004, chain=ring_bind(ch, mail[row + 3][:, 1].mean(), mail[row + 14][:, 1].mean())))
    for s in 'lr':
        P = k.sleeve(s, -.04, 1.93, offset=.008, wrinkle=.003); o.add(Part('sleeve_' + s, P, True, (20, 14), quilt, share=sh(s, 'sleeve'), hem=(), chain=arm_weights(s, -.04, 1.93, k.b), dens=.8)); P = k.sleeve(s, -.05, .72, offset=.014, wrinkle=.0015, nv=40); o.add(Part('mailsl_' + s, P, True, (10, 14), mail_paint, share=sh(s, 'mailsl'), hem=('bottom',), chain=arm_weights(s, -.05, .72, k.b)))
        P = k.trousers(s, .10, 1.45, 32, 44, .007); o.add(Part('hose_' + s, P, True, (18, 13), quilt, share=sh(s, 'hose'), dens=.7, hem=(), allow=('thigh', 'calf', 'pelvis'), lod2=False))
    # breast and back plate, gorget
    plate = steel(TRIM, PLATE, .009, scroll(), .017, .10, extra=breast_extra, rivets=0); F = cuirass(k, True, .021, y1=waist - .005); Bk = cuirass(k, False, .019, y1=waist - .005, keel=.004)
    o.add(Part('breast', F, False, (18, 26), plate, weights=dict(spine_03=.72, spine_02=.28), hem=('top', 'bottom', 'left', 'right'), thick=.004, rigid=True, folds=.6, lowsmooth=.2, dens=1.25, fit=.012)); o.add(Part('backplate', Bk, False, (14, 22), steel(TRIM, PLATE, .009, None, ridge=True), weights=dict(spine_03=.72, spine_02=.28), hem=('top', 'bottom', 'left', 'right'), thick=.004, rigid=True, folds=.6, lowsmooth=.2, dens=.8, fit=.012))
    r0 = k.neck_ring(96, y=.006, front=-.050, back=-.004, out=.016); r1 = k.neck_ring(96, y=.050, front=-.055, back=.008, out=.013); c = np.array([0, 0, J['neck_01'][2] - .005]); d = (r0 - c) * [1, 0, 1]; d /= np.linalg.norm(d, axis=1, keepdims=True); rows = [r1 + d * .010 + UP * .002, r1 + d * .004, r1 * .5 + r0 * .5 + d * .001, r0 + d * .004] + [r0 + d * (.004 + .050 * t) - UP * (.030 * t ** 1.3 + .012 * t * np.clip(d[:, 2:3], 0, 1)) for t in (.3, .65, 1.)]
    P = G.resample_rows(np.array(rows), 24); P = G.push_out(P, k.torso, .019); o.add(Part('gorget', P, True, (9, 34), steel(TRIM, PLATE, .007, runes('gorget', 8), .012, .07, edge=('top', 'bottom')), weights=dict(spine_03=.8, neck_01=.2), hem=('bottom', 'top'), thick=.003, rigid=True, folds=0, lowsmooth=.1, allow=None))
    # pauldrons: a ribbed dome over three lames
    pole = unit(np.array([.60, .80, -.02])); cc = J['upperarm_l'] + np.array([-.002, -.012, -.004]); arm = dict(upperarm_l=.62, clavicle_l=.38); P = dome(cc, pole, L, (.082, .094), 88, squash=(1.02, .98), power=2.3, ridge=.006)
    both('pauldron', P[1:], (11, 28), steel(TRIM, PLATE, .009, scroll(), .018, .10, edge=('bottom',)), arm, hem=('bottom',), dens=1.2)
    rn = P[-1]; hb = rn + pole * .002; tb = S.tube(np.concatenate([hb, hb[:1]]), .0042, 7, ref=pole, closed_path=True); both('pauldrim', tb, (28, 6), R.metal(TRIM), arm, hem=(), dens=.6, lod2=False)
    for i, (a, b, u, v) in enumerate(((.13, .33, .036, .047), (.28, .46, .031, .040), (.42, .60, .025, .033))): both(f'lame{i}', lame(k, 'l', a, b, u, v, out=(.72, .55, 0), inner=.45), (4, 24), steel(TRIM, PLATE, .006, None, edge=('bottom',), rivets=.05), dict(upperarm_l=.86 + .05 * i, clavicle_l=.14 - .05 * i))
    # elbow, forearm, gauntlet
    u1, u2 = unit(J['lowerarm_l'] - J['upperarm_l']), unit(J['lowerarm_l'] - J['hand_l']); ep = unit(u1 + u2); both('couter', dome(J['lowerarm_l'] - ep * .006, ep, u1, (.058, .058), 86, nu=32, nv=16, ridge=.007), (7, 18), steel(TRIM, PLATE, .007, None, edge=('bottom',)), dict(upperarm_l=.45, lowerarm_l=.55))
    both('vambrace', lame(k, 'l', 1.24, 1.86, .017, .011, nv=24), (8, 18), steel(TRIM, PLATE, .007, diamonds(), .012, .04, edge=('top', 'bottom')), dict(lowerarm_l=1.), hem=('top', 'bottom')); both('cuff', lame(k, 'l', 1.72, 1.985, .027, .012, nv=14)[::1], (5, 18), steel(TRIM, PLATE, .006, None, edge=('top',), rivets=.04), dict(lowerarm_l=.8, hand_l=.2), hem=('top',))
    hc, hx, hn = back_of_hand(k); u = np.linspace(-1, 1, 13); v = np.linspace(0, 1, 11); hy = np.cross(hn, hx); P = np.array([[hc + hx * (.052 - .098 * t) + hy * (x * (.040 - .004 * t)) + hn * (.0175 - .013 * x ** 2 + .003 * np.exp(-((t - .12) / .1) ** 2) * (1 + np.cos(x * 4 * np.pi)) / 2) for x in u] for t in v]); flip = (G.grid_normals(P, False) @ hn).sum() < 0; both('handplate', P[:, ::-1] if flip else P, (7, 9), steel(TRIM, PLATE, .005, None), dict(hand_l=1.), closed=False, hem=('top', 'bottom', 'left', 'right'))
    # belt, faulds and tassets
    bv = S.bvh_of(k.b, [(mail, True), (F, False), (Bk, False)], False); by = waist - .030; bl = k.belt(bv, by, .046, 128, .006, smooth=4)
    for i, (y, w, off, sl) in enumerate(((by - .050, .062, .006, .030), (by - .095, .060, .012, .036))): o.add(Part(f'fauld{i}', S.ring_band(bv, y, w, 128, 10, off, slope=sl, smooth=5), True, (4, 36), steel(TRIM, PLATE, .007, None, edge=('bottom',), rivets=.06), weights=dict(pelvis=1.), hem=('bottom',), thick=.003, rigid=True, folds=0, lowsmooth=0))
    o.add(Part('belt', bl, True, (4, 36), R.belt((.15, .085, .05), stamp=runes('wbelt', 7)), hem=('top', 'bottom'), thick=.004, dens=1.1, allow=('pelvis', 'spine_01'), blur=(1, 3))); p, n = k.surf(S.bvh_of(k.b, [(bl, True)], False), .5, by, .004); o.add(Part('buckle', S.place(buckle(.070, .062, .0055), p, n), True, (25, 6), R.metal(TRIM), weights='pelvis', rigid=True, hem=(), lowsmooth=0, dens=1.2))
    sk = G.body_tube(k.b, by - .100, .60, 128, 40, offset=.036, flare=.035, smooth=4); sk = np.maximum(np.linalg.norm((sk - sk.mean(1, keepdims=True)) * [1, 0, 1], axis=-1, keepdims=True), 1e-6) * 0 + sk
    P = window(sk, .5 + .055, .5 + .195, 26); u = np.linspace(-1, 1, 26)[None]; v = np.linspace(0, 1, 40)[:, None]; P = P.copy(); P[..., 1] += .045 * np.abs(u) ** 2.5 * v; mid = P.mean(1, keepdims=True); nn = unit((mid - [0, 0, .01]).mean((0, 1)) * [1, 0, 1]); P = P + nn * (.012 * (1 - u ** 2))[..., None]; both('tasset', P if P[0, 0, 0] > 0 else P * M, (9, 9), steel(TRIM, PLATE, .008, scroll(), .016, .09, ridge=True), dict(pelvis=.45, thigh_l=.55), closed=False, hem=('bottom', 'left', 'right'), dens=1.1)
    P = window(sk[:26], .5 + .235, .5 + .325, 18); both('hiptass', P if P[0, 0, 0] > 0 else P * M, (6, 7), steel(TRIM, PLATE, .007, None, ridge=True), dict(pelvis=.55, thigh_l=.45), closed=False, hem=('bottom', 'left', 'right'))
    # tabard strips swing with the mail
    front = G.body_tube(k.b, by - .030, .40, 128, 50, offset=.030, flare=.045, smooth=4)
    for nme, c0, w in (('tabf', .5, .068), ('tabb', 1., .075)): o.add(Part(nme, window(front, c0 - w, c0 + w, 24), False, (13, 8), tabard_paint, hem=('bottom', 'left', 'right'), thick=.004, chain=ring_bind(ch, mail[row + 3][:, 1].mean(), mail[row + 14][:, 1].mean()), share=None if nme == 'tabf' else 'tabf'))
    # legs
    both('cuisse', window(lame(k, 'l', .34, .90, .020, .014, nv=26, leg=True, nu=64), .20, .80, 40), (9, 14), steel(TRIM, PLATE, .007, None, ridge=True), dict(thigh_l=1.), closed=False, hem=('top', 'bottom', 'left', 'right')); fw = unit(J['ball_l'] * [1, 0, 1] - J['foot_l'] * [1, 0, 1])
    both('poleyn', dome(J['calf_l'] + np.array([0, .004, .004]), np.array([0, .04, 1.]), (0, -1, 0), (.078, .070), 86, nu=32, nv=16, ridge=.008), (7, 18), steel(TRIM, PLATE, .007, None, edge=('bottom',)), dict(thigh_l=.5, calf_l=.5)); fan = dome(J['calf_l'] + np.array([.058, 0, .010]), np.array([1., 0, .25]), (0, 0, -1), (.012, .044), 88, nu=24, nv=8); both('fan', fan, (4, 14), steel(TRIM, PLATE, .006, None, edge=('bottom',)), dict(thigh_l=.5, calf_l=.5), lod2=False)
    P = lame(k, 'l', 1.13, 1.84, .015, .013, nv=40, leg=True, nu=64); path = G.leg_path(k.b, 'l', 1.13, 1.84, 40)[:, None]; d = unit((P - path).reshape(-1, 3)[0]) * 0; z = np.clip((P - path)[..., 2], 0, 1); P[..., 2] += .010 * np.exp(-((P[..., 0] - path[..., 0]) / .012) ** 2) * (z > 0); both('greave', P, (11, 20), steel(TRIM, PLATE, .008, scroll(), .016, .09, edge=('top', 'bottom')), dict(calf_l=1.), hem=('top', 'bottom'))
    k.boots(o, sabaton, R.sole, top=1.42, offset=.009, low=(26, 22))
    cape(k, o, [(Bk, False), (mail, True)], half=.205, half2=.255, y1=.24, out=.020, flare=.17, gather=.30, paint=cape_paint, dev=.5)


def sabaton(c):
    R.boot((.12, .08, .055), straps=0)(c); m = ss(.50, .52, c.v) * (np.minimum(c.u, 1 - c.u) > .12); pt.steel(c, tint=PLATE, mask=m, rough=.34, dents=.0004); q = ((c.v - .52) / .068) % 1; c.lift((.0032 * q - .0010) * 1., m); c.shade(.45, np.exp(-(np.minimum(q, 1 - q) / .06) ** 2) * m); c.shade(1.25, np.exp(-((q - .90) / .05) ** 2) * m); e = np.abs(np.minimum(c.u, 1 - c.u) - .12) * c.W; pt.plate_edge(c, e, .005, TRIM, mask=m); c.dirt(ss(.80, 1, c.v) * .5, amount=.5); pt.finish(c, .4, .8)
