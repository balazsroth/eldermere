"""Armour plates as rigid grids: domes, lames, breastplates, and the paint for them."""
import numpy as np
from kit import *
import recipes as R


def dome(c, pole, front, r, a1=80, a0=0, lift=1., nu=40, nv=26, squash=(1., 1.), power=2.2, ridge=0.):
    """Cap around `pole` (unit) at centre c. r: radii towards the pole and across; a: polar angle in degrees; ridge: raised rib along `front`"""
    p = unit(pole); f = np.asarray(front, float); f = unit(f - (f @ p) * p); s = np.cross(p, f); a = np.radians(np.linspace(a0, a1, nv))[:, None]; b = circ(nu)[None]; q = (np.sin(a) ** power + np.cos(a) ** power) ** (-1 / power)
    x = r[1] * np.sin(a) * q; P = np.asarray(c) + (p * (r[0] * np.cos(a) * q * lift)[..., None]) + f * (x * np.cos(b) * squash[0])[..., None] + s * (x * np.sin(b) * squash[1])[..., None]
    if ridge: P = P + p * (ridge * np.exp(-(np.sin(b) * np.sin(a) / .16) ** 2) * np.sin(a) ** .5)[..., None]
    return P


def lame(k, side, t0, t1, o0, o1, nu=48, nv=10, leg=False, out=None, inner=.35):
    """Conical ring around a limb: offset o0 at the upper edge, o1 at the lower one. Thinner where it faces the body"""
    if leg: P = k.trousers('l', t0, t1, nu, nv, 0., wrinkle=0.); path = G.leg_path(k.b, 'l', t0, t1, nv)[:, None]
    else: P = G.sleeve(k.b, 'l', t0, t1, nu, nv, 0., None); path = G.arm_path(k.b, 'l', t0, t1, nv)[:, None]
    d = P - path; r = np.linalg.norm(d, axis=-1, keepdims=True); d /= r; o = np.linspace(o0, o1, nv)[:, None, None]; k_ = 1.
    if out is not None: k_ = (inner + (1 - inner) * ss(-.5, .5, d @ unit(out)))[..., None]
    r0 = r; r = (r + r.mean(1, keepdims=True)) / 2; r = r[..., 0].mean(0, keepdims=True)[..., None] * .5 + r * .5; P = path + d * np.maximum(r + o * k_, r0 + .0115); return P * ([1, 1, 1] if side == 'l' else [-1, 1, 1])


def cuirass(k, front, offset=.020, top=.03, y1=None, nu=64, nv=40, keel=.012, wide=None, waist=None):
    """Breast or back plate cut from a smoothed trunk. Returns an open grid"""
    J = k.J; y1 = y1 or J['spine_01'][1] + .03; T = k.trunk(y1, 160, 100, offset, None, y=.0, out=.02, front=-.045 if front else -.02, back=.0); T = G.smooth_grid(T, 5, 4, True); sd = k.torso
    for _ in range(3): T = G.push_out(T, sd, offset * .8); T = G.smooth_grid(T, 3, 3, True)
    c = .5 if front else 1.; y = T[:, int(c * 160) % 160, 1]; ytop = J['neck_01'][1] - (.105 if front else .06); i0 = int(np.argmax(y < ytop)); t = T[i0:]; q = np.linspace(0, 1, len(t)); w = np.interp(q, [0, .12, .34, .52, 1], wide or ([.105, .125, .150, .235, .243] if front else [.12, .15, .165, .235, .243])); P = window(t, c - w, c + w, nu); P = G.resample_rows(P, nv)
    x = P[..., 0]; n = np.sign(P[nv // 2, nu // 2, 2] - T[len(T) // 2].mean(0)[2]); v = np.linspace(0, 1, nv)[:, None]
    P[..., 2] += n * keel * np.exp(-np.abs(x) / .035) * np.sin(np.clip(v * 1.1, 0, 1) * np.pi) ** .6; u = np.linspace(-1, 1, nu)[None]; P[..., 1] += .030 * u ** 2 * (1 - v) ** 3 * -1 if front else 0; return P


def rim(P, r=.0045, rows=('top', 'bottom', 'left', 'right'), closed=False):
    """Rolled edge as one tube around an open grid"""
    a = np.concatenate([P[0], P[1:, -1], P[-1, ::-1][1:], P[::-1, 0][1:-1]]) if not closed else P[-1]; return S.tube(np.concatenate([a, a[:1]]), r, 7, ref=unit(np.array([.1, 1, .2])), closed_path=True)


def steel(trim=pt.GOLD, tint=pt.STEEL, width=.010, strip=None, sw=.024, period=.09, rough=.34, edge=('top', 'bottom', 'left', 'right'), ridge=False, rivets=0., extra=None, name='Metal055A'):
    def f(c):
        pt.steel(c, name, tint=tint, rough=rough, dents=.0004, scratches=.4, grime=.6); D = {'top': c.y, 'bottom': c.H - c.y, 'left': c.x, 'right': c.W - c.x}; d = np.min([D[e] for e in edge], 0) if edge else np.full((c.h, c.w), 1.)
        if extra: extra(c, d)
        if strip is not None:
            for e in edge:
                a = c.x if e in ('top', 'bottom') else c.y; L = c.W if e in ('top', 'bottom') else c.H; m = np.abs(D[e] - d) < 1e-6; s = strip((a / (L / max(1, round(L / period)))) % 1, np.clip((D[e] - width * 1.5) / sw, 0, 1)) * band(D[e], width * 1.5, width * 1.5 + sw, .001) * m; c.lift(-.0008 * s); c.shade(.42, s); c.rough = np.clip(c.rough + .2 * s, 0, 1)
            g = np.exp(-((d - width * 1.5 - sw - .003) / .0011) ** 2); c.lift(-.0007 * g); c.shade(.55, g)
        if edge: pt.plate_edge(c, d, width, tint=trim)
        if rivets:
            for e in edge:
                L = c.W if e in ('top', 'bottom') else c.H; n = max(2, int(L / rivets)); q = (np.arange(n) + .5) * L / n; w = width * .5; pt.rivet(c, q if e in ('top', 'bottom') else np.full(n, w if e == 'left' else c.W - w), np.full(n, w if e == 'top' else c.H - w) if e in ('top', 'bottom') else q, .0030, trim, h=.0014)
        if ridge: g = np.abs(c.u - .5) * c.W; c.shade(1.22, np.exp(-(g / .004) ** 2)); c.shade(.85, np.exp(-((g - .010) / .004) ** 2))
        pt.finish(c, .4, .8)
    return f


def back_of_hand(k):
    """Hand frame on the reference body: centre, direction to the knuckles, normal out of the back of the hand"""
    J = k.J; h, m = J['hand_l'], J['middle_01_l']; x = unit(m - h); y = J['index_01_l'] - J['pinky_01_l']; n = unit(np.cross(y, x)); n = n if n @ np.array([1., .3, 0]) > 0 else -n; return (h * .42 + m * .58), x, n


def cape(k, o, over, half=.23, half2=.30, y0=None, y1=.20, out=.022, flare=.20, nu=96, nv=72, gather=.35, chains=7, segs=4, steps=80, paint=None, name='cape', low=(26, 30), stiff=.03, dev=.45, ragged=0., top=None):
    """Cloak hanging from the shoulders down the back. over: list of (grid, closed) it lies on"""
    J = k.J; y0 = y0 or J['neck_01'][1] - .015; bv = S.bvh_of(k.b, over, True); nk = J['neck_01']; rows = []; W = np.linspace(half, half2, nv); ys = np.linspace(y0, y1, nv); hw = None
    keep = k.b.torso_bvh; ang = lambda i: np.linspace(-W[i], W[i], nu) * 2 * np.pi + np.pi
    cy = J['upperarm_l'][1] - .03; el = np.radians(np.linspace(62, 0, 16)); th = ang(0); O = np.array([0, cy, nk[2] - .005])
    lim = lambda th: .30
    for e in el:
        D = np.stack([np.sin(th) * np.cos(e), np.full(nu, np.sin(e)), np.cos(th) * np.cos(e)], 1); r = np.array([min(ray_out(bv, O, d, .32), .30) for d in D]); rows.append(O + D * (gaussian_filter1d(r, 3, mode='nearest') + out)[:, None])
    R0 = None
    for i, y in enumerate(np.linspace(cy, y1, nv)[1:]):
        t = (i + 1) / (nv - 1); th = np.linspace(-1, 1, nu) * (half + (half2 - half) * t) * 2 * np.pi + np.pi; D = np.stack([np.sin(th), np.zeros(nu), np.cos(th)], 1); r = np.array([ray_out(keep, (0, y, O[2] - .01), d, .4) for d in D]); r = np.minimum(np.where(r > .02, r, .08), .22); r = gaussian_filter1d(r, 6, mode='nearest') + out + .012
        R0 = np.linalg.norm((rows[-1] - [0, rows[-1][0, 1], O[2] - .01]) * [1, 0, 1], axis=1) if R0 is None else R0; b = np.exp(-t / .10); r = np.maximum(r, R0 * b + r * (1 - b)); R0 = np.maximum(R0 * .995, r); r = R0 * .75 + r * .25 + flare * t ** 1.3; rows.append(np.array([0, y, O[2] - .01]) + D * r[:, None])
    P = G.resample_rows(np.array(rows), nv); P = G.smooth_grid(P, 1.5, 1.5, False); row = int(np.argmax(P[:, nu // 2, 1] < cy - .03)); sd = G.Sdf([G.grid_samples(g, c, flip=(G.grid_normals(g, c)[len(g) // 2] * (g[len(g) // 2] - g[len(g) // 2].mean(0))).sum() < 0) for g, c in over], h=.012, pad=.25)
    P = k.drape(P, row, gather, steps, .012, sd, closed=False, soft=8)
    ch = o.chain(Chain(name, 'spine_03', np.array([P[np.round(np.linspace(row, nv - 1, segs + 1)).astype(int), c] for c in np.round(np.linspace(0, nu - 1, chains)).astype(int)]), closed=False, stiff=stiff, radius=.015, dev=dev)); ry = P[row, :, 1].mean(); yb = P[-1, :, 1].mean()
    amt = lambda p: ss(0, 1, np.clip((np.arange(p.P.shape[0])[:, None] - row * .9) / (nv * .16), 0, 1)) * np.ones(p.P.shape[1]); seg = lambda p: np.clip((np.arange(p.P.shape[0])[:, None] - row) / (nv - 1 - row), 0, 1) * segs * np.ones(p.P.shape[1])
    if ragged: rn = np.random.default_rng(5); u = np.linspace(0, 1, nu); q = sum(np.abs(((u * m + rn.uniform()) % 1) - .5) * a for m, a in ((9, 1.), (17, .7), (31, .4))); L = P[-1] - P[-8]; e = np.linspace(0, 1, nv)[:, None] ** 6; P = P + (e * ragged * (q - q.mean()))[..., None] * unit(L.mean(0))
    o.add(Part(name, P, False, low, paint, weights=dict(spine_03=1.) if top is None else top, chain=weave(ch, amt, seg), hem=('bottom', 'left', 'right', 'top'), thick=.004, dens=.85)); return P


def hood(k, roomy=.026, forward=.012, nu=70, nv=90):
    """Raised hood: open grid, rows run from the left collarbone over the crown to the right one, columns from the rim to the back"""
    b = k.b; e = S.eye_y(b); top = S.skull_top(b); J = k.J; hc = np.array([0, e + .015, J['head'][2] - .008]); zf = hc[2] + .098 + forward; zb = hc[2] - .110 - roomy; yb = J['neck_01'][1] - .012; a = np.linspace(-1, 1, nv); P = np.zeros((nv, nu, 3)); W = .082 + roomy; T = top - hc[1] + roomy * .9
    for j, t in enumerate(np.linspace(0, 1, nu)):
        q = max(1 - max(0, (t - .40) / .60) ** 2.2, 0.) ** .5; zc = zf + (zb - zf) * t; w = W * q * np.interp(t, [0, .35, 1], [.90, 1., .98]); h = T * np.interp(t, [0, .15, .40, .75, 1], [.90, .97, 1., .90, .42]); L_ = hc[1] - yb
        # profile: arch above the ears, straight sides that draw in at the neck and open over the shoulders
        s = np.abs(a); th = np.clip(s / .52, 0, 1) * np.pi / 2; x = np.sin(th) * w; y = hc[1] + np.cos(th) * h; d = np.clip((s - .52) / .48, 0, 1); y = np.where(s > .52, hc[1] - d * L_, y); neck = np.exp(-((d - .70) / .30) ** 2); x = np.where(s > .52, w * (1 - .24 * neck * (1 - .35 * t)) + .014 * ss(.70, 1, d) * q, x)
        z = zc - .030 * ss(.0, .62, d) * (1 - t) + .036 * ss(.5, 1., d) * (1 - t) * 1.2 + .046 * neck * t - .010 * ss(.7, 1, d) * t; peak = np.exp(-(s / .22) ** 2) * ss(.55, 1., t); y = y + .012 * peak; z = z - .030 * peak; z = z + .016 * np.exp(-((s - .15) / .30) ** 2) * (1 - t) ** 3
        P[:, j] = np.stack([-np.sign(a) * x, y, z], 1)
    P = G.smooth_grid(P, 1.6, 1.6, False); rn = np.random.default_rng(4); n = G.grid_normals(P, False); n = n * np.sign((n * (P - hc)).sum()); u = np.linspace(0, 1, nu)[None]; f = np.zeros((nv, nu))
    for c0, w, g in ((-.72, .05, 1.), (.72, .05, 1.), (-.62, .04, .7), (.60, .04, .7), (-.30, .06, .5), (.33, .07, .5)): f += g * np.exp(-((a[:, None] - c0 - .10 * np.sin(u * 5 + c0 * 9)) / w) ** 2) * ss(.05, .4, u)
    P = G.push_out(P + n * (f * .0065)[..., None], k.full, .010)
    # the two halves are sewn together at the back: both edges run down the middle, one on top of the other
    e = ss(.80, 1., u)[..., None]; M = P[::-1] * [-1, 1, 1]; P = P * (1 - e * .5) + M * e * .5; P[..., 0] *= 1 - ss(.86, 1., u); P[..., 2] -= .006 * ss(.86, 1., u); return P


def hood_weights(k, P):
    J = k.J; names = list(__import__('races').BONES); W = np.zeros(P.shape[:2] + (len(names),)); h = ss(J['neck_01'][1] - .005, J['head'][1] + .01, P[..., 1]); W[..., names.index('head')] = h; W[..., names.index('neck_01')] = (1 - h) * .45; W[..., names.index('spine_03')] = (1 - h) * .55; return W
