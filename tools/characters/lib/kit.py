"""Building blocks shared by all outfits, measured on the reference body (human m, 1.80 m)."""
import functools
import numpy as np
from scipy.ndimage import gaussian_filter1d, map_coordinates
import garment as G, shapes as S, paints as pt, texkit as tk
from garment import B, circ, spline, hull_radius, ray_out
from outfit import Part, Chain, Outfit, skirt_chain, ring_chain
from texkit import ss, band, interlace, scroll, runes, greek, diamonds

UP = np.array([0, 1., 0])


def unit(v): v = np.asarray(v, float); return v / np.linalg.norm(v)


def relax(P, sdf, offset, it=40, pull=.35, closed=True, keep=1, su=1.2, sv=1.2):
    """Smooth surface at `offset` from the body; the first `keep` rows stay"""
    top = P[:keep].copy(); off = np.broadcast_to(np.asarray(offset, float), P.shape[:2])
    for k in range(it):
        P = G.smooth_grid(P, su, sv, closed); d, n = sdf(P); e = off - d; P = P + n * np.where(e > 0, e, e * pull)[..., None]; P[:keep] = top
    P = G.smooth_grid(P, .8, .8, closed); P[:keep] = top; return P


def window(P, a, b, nu, order=3):
    """Open grid cut from a closed one: columns from a(row) to b(row), in turns (0 = back, .25 = right side, .5 = front, .75 = left side)"""
    nv, n = P.shape[:2]; a = np.broadcast_to(np.asarray(a, float), (nv,)); b = np.broadcast_to(np.asarray(b, float), (nv,)); pad = n
    Q = np.concatenate([P, P, P], 1); u = a[:, None] + (b - a)[:, None] * np.linspace(0, 1, nu)[None]; c = np.stack([np.broadcast_to(np.arange(nv)[:, None], u.shape), u * n + pad])
    return np.stack([map_coordinates(Q[..., k], c, order=order, mode='nearest') for k in range(3)], -1)


def rows_between(P, y0, y1): return P


class Kit:
    def __init__(s, body):
        s.b = body; s.J = body.J
        s.torso = G.Sdf([G.surface_samples(body.torso_v, body.t, .007)], h=.012); s.full = G.Sdf([body.samples], h=.014)

    # ---------------------------------------------------------- body fitted cloth
    def neck_ring(s, nu, y=0., front=-.03, back=.012, out=.012, side=0.):
        """Ring around the base of the neck. y: height above the neck joint; front/back/side: extra height there"""
        J = s.J; c = J['neck_01']; th = circ(nu); D = np.stack([np.sin(th), np.zeros(nu), np.cos(th)], 1); cs = np.cos(th)
        h = c[1] + y + np.where(cs > 0, front * cs ** 2, back * cs ** 2) + side * np.sin(th) ** 2; bv = s.b.bvh(s.b.faces_of(['neck_01', 'spine_03', 'clavicle_l', 'clavicle_r', 'head'], .4))
        R = np.array([ray_out(bv, (0, h[j], c[2] - .005), D[j], .13) for j in range(nu)]); R = np.minimum(gaussian_filter1d(R, nu / 40, mode='wrap'), .16)
        return np.stack([D[:, 0] * (R + out), h, c[2] - .005 + D[:, 2] * (R + out)], 1)

    def trunk(s, y_bottom, nu=128, nv=90, offset=.012, ring=None, it=50, **k):
        """Fitted tube from the neck ring over the shoulders to y_bottom"""
        P = G.loft_torso(s.b, y_bottom, nu, nv, neck=50, offset=offset, smooth=(3, 4)); ring = s.neck_ring(nu, **k) if ring is None else ring
        m = 14; t = np.linspace(0, 1, m)[:, None, None]; w = ss(0, 1, t); P = np.concatenate([ring[None] * (1 - w) + P[:1] * w, P[1:]]); P[m:] = P[m:]
        P = relax(P, s.torso, offset, it, su=2.2, sv=1.6); bot = P[-1].copy(); P = G.resample_rows(P, nv); P[-1] = bot; return P

    def tunic(s, y_hem, waist=None, nu=128, nv=(60, 60), offset=.012, flare=.12, gather=.3, steps=70, thick=.012, ring=None, sdf=None, tight=.45, power=1.1, seed=3, **k):
        """Robe or tunic: fitted down to the waist, simulated below"""
        w = s.J['spine_01'][1] + .015 if waist is None else waist; T = s.trunk(w, nu, nv[0], offset, ring, **k)
        K = G.body_tube(s.b, w, y_hem, nu, nv[1], offset=offset + .006, flare=flare, power=power, smooth=4); e = np.linspace(0, 1, nv[1])[:, None, None]; b = 1 - ss(0, .12, e); K = K * (1 - b) + (T[-1:] + (K - K[:1])) * b
        P = np.concatenate([T, K[1:]]); P = np.concatenate([P[:nv[0] - 6], G.smooth_grid(P, 0, 2.5, True)[nv[0] - 6:]]); return s.drape(P, nv[0], gather, steps, thick, sdf, seed=seed), nv[0]

    def drape(s, P, row, gather=.3, steps=70, thick=.012, sdf=None, closed=True, iters=8, soft=10, seed=3, cut=None, g=9.):
        """Cloth simulation of the rows below `row`"""
        nv, nu = P.shape[:2]; soft = min(soft, nv - row); pin = np.zeros((nv, nu)); pin[:row] = 1; pin[row:row + soft] = np.linspace(1, 0, soft)[:, None]; su = np.ones(nv); su[row:] = 1 + gather * np.linspace(0, 1, nv - row) ** .6
        X = G.cloth(P, closed, pin, sdf or s.torso, stretch_u=su, steps=steps, iters=iters, thick=thick, seed=seed, g=g); L = np.linalg.norm(np.diff(P, axis=0), axis=-1, keepdims=True); d = np.diff(X, axis=0); d /= np.maximum(np.linalg.norm(d, axis=-1, keepdims=True), 1e-9); Y = X.copy()
        for r in range(row, nv): Y[r] = Y[r - 1] + d[r - 1] * L[r - 1]          # the solver stretches a little; the cut length counts
        return Y

    def coat(s, over, waist_row, gap_top=.03, open_=(.07, .03, .07), nu=128, gather=.22, steps=60, thick=.010, drape=True, lift=.010, seed=5):
        """Open-fronted layer over a closed grid. open_: half opening in turns at the neck, the waist and the hem"""
        nv = len(over); sd = G.Sdf([G.grid_samples(over, True, flip=(G.grid_normals(over, True)[nv // 2] * (over[nv // 2] - over[nv // 2].mean(0))).sum() < 0)], h=.012, pad=.2)
        t = np.arange(nv, dtype=float); o = np.interp(t, [0, waist_row, nv - 1], open_); o = np.where(t < waist_row, np.interp(t, [0, waist_row], [open_[0], open_[1]]), o); n = G.grid_normals(over, True); n = n * np.sign((n[nv // 2] * (over[nv // 2] - over[nv // 2].mean(0))).sum())
        Q = window(over + n * lift, .5 + o, 1.5 - o, nu); Q = Q if not drape else s.drape(Q, waist_row, gather, steps, thick, sd, closed=False, seed=seed); return Q, sd

    # ---------------------------------------------------------- arms
    def sleeve(s, side, t0=-.10, t1=1.97, nu=56, nv=72, offset=.012, flare=None, sim=False, gather=.25, pin_t=.9, steps=70, wrinkle=.004, seed=1):
        P = G.sleeve(s.b, side, t0, t1, nu, nv, offset, flare); t = np.linspace(t0, t1, nv)
        if sim:
            pin = 1 - ss(pin_t, pin_t + .25, t)[:, None] * np.ones(nu); su = 1 + gather * ss(pin_t, t1, t); return G.cloth(P, True, pin, s.full, stretch_u=su, steps=steps, iters=8, thick=.006, seed=seed)
        if wrinkle:       # compression folds inside the elbow and above the cuff
            path = G.arm_path(s.b, side, t0, t1, nv)[:, None]; d = P - path; r = np.linalg.norm(d, axis=-1, keepdims=True); th = np.arange(nu) / nu * 2 * np.pi; rn = np.random.default_rng(seed)
            k = np.zeros((nv, nu))
            for c, w, a in ((1., .22, 1.), (.25, .2, .5), (t1 - .12, .16, .8)):
                for _ in range(5): q, ph, sl = c + rn.normal(0, w * .55), rn.uniform(0, 2 * np.pi), rn.uniform(-.10, .10); k += a * np.exp(-((t[:, None] - q - sl * np.sin(th - ph)) / .035) ** 2) * (.35 + .65 * np.cos((th - ph) / 2) ** 2)
            P = P + d / r * (gaussian_filter1d(k, 1, axis=1, mode='wrap') * wrinkle)[..., None]
        return P

    def bell(s, side, t0=0., t1=1.62, nu=72, nv=80, offset=.011, start=1.02, wide=.045, pleats=.007, droop=.012, wrinkle=.0045, seed=2):
        """Wide sleeve: even all around the arm so it looks right in every pose, with soft pleats and folds in the elbow"""
        P = s.sleeve(side, t0, t1, nu, nv, offset, None, wrinkle=wrinkle, seed=seed); path = G.arm_path(s.b, side, t0, t1, nv)[:, None]; t = np.linspace(t0, t1, nv)[:, None]; th = (np.arange(nu) / nu * 2 * np.pi)[None]; d = P - path; r = np.linalg.norm(d, axis=-1, keepdims=True); d /= r
        k = np.clip((t - start) / (t1 - start), 0, 1); f = wide * k ** 1.35; rn = np.random.default_rng(seed); w = np.zeros((nv, nu))
        for m, a in ((5, 1.), (8, .6), (3, .7), (12, .3)): w += a * np.cos(m * th + rn.uniform(0, 6.3) + rn.uniform(-1.4, 1.4) * k)
        w2 = np.zeros((nv, nu))
        for m, a in ((9, .7), (13, .5)): w2 += a * np.cos(m * th + rn.uniform(0, 6.3))          # gathers at the shoulder seam
        cap = np.exp(-(t - t0) / .10); R = r[..., 0] * (1 - .55 * k) + (r[..., 0].mean(1, keepdims=True)) * .55 * k + f + pleats * w * k ** .8 + .0022 * w2 * cap + droop * k ** 2 * np.cos(th)
        return path + d * R[..., None]

    def cuff_chain(s, o, side, t0, t1, name, dev=.030, stiff=.16):
        J = G.arm_path(s.b, side, t0, t1, 3)[None]; return o.chain(Chain(name + side, 'lowerarm_' + side, J, closed=False, stiff=stiff, radius=.0, collide='none', dev=dev))

    def arm_band(s, side, t0, t1, offset=.012, nu=40, nv=20, bulge=0., **k):
        """Bracer or cuff between two arm parameters (1 = elbow, 2 = wrist)"""
        P = G.sleeve(s.b, side, t0, t1, nu, nv, offset, None)
        if bulge: path = G.arm_path(s.b, side, t0, t1, nv)[:, None]; d = P - path; P = P + d / np.linalg.norm(d, axis=-1, keepdims=True) * (bulge * np.sin(np.linspace(0, np.pi, nv)))[:, None, None]
        return P

    # ---------------------------------------------------------- shoulders
    def mantle(s, drop=.20, nu=128, nv=44, offset=.016, ring=None, steps=45, gather=.12, flare=.03, full=None, **k):
        """Short cape over the shoulders and upper arms"""
        c = np.array([0, s.J['upperarm_l'][1] - .02, s.J['neck_01'][2] - .01]); b = s.b; keep = b.W[:, [i for n, i in B.items() if n.split('_')[0] in ('hand', 'thumb', 'index', 'middle', 'ring', 'pinky')]].sum(1) < .3
        F = b.f[keep[b.f].all(1)]; bv = b.bvh(F); th = circ(nu); rows = []
        for e in np.linspace(np.radians(52), 0, 40): D = np.stack([np.sin(th) * np.cos(e), np.full(nu, np.sin(e)), np.cos(th) * np.cos(e)], 1); rows.append(c + D * np.minimum(np.array([ray_out(bv, c, d, .5) for d in D]), .30)[:, None])
        ys = np.linspace(c[1], c[1] - drop, 16)[1:]; D = np.stack([np.sin(th), np.zeros(nu), np.cos(th)], 1); base = None
        for y in ys: o = np.array([0, y, c[2]]); R = np.minimum(np.array([ray_out(bv, o, d, .5) for d in D]), .30); R = hull_radius(np.maximum(R, .06), th); base = R if base is None else np.maximum(R, base); rows.append(o + D * base[:, None])
        P = np.array(rows); ring = s.neck_ring(nu, **k) if ring is None else ring; m = 12; w = ss(0, 1, np.linspace(0, 1, m))[:, None, None]; P = np.concatenate([ring[None] * (1 - w) + P[:1] * w, P[1:]]); q = np.linspace(0, 1, len(P))[:, None, None]; P = P + D[None] * flare * q ** 2
        sd = full or s.full; P = relax(P, sd, offset, 30, pull=.05, su=2.5, sv=1.6); P = G.resample_rows(P, nv)
        # heavy cloth spans the hollow between the shoulder blades instead of following the spine
        o_ = np.array([0, 0, s.J['neck_01'][2] - .005]); q = (P - o_) * [1, 0, 1]; R = np.linalg.norm(q, axis=-1); H = np.array([hull_radius(r, th) for r in R]); k_ = ss(.05, .35, np.linspace(0, 1, nv))[:, None] * ss(-.15, -.55, np.cos(th))[None]; P = P + q / np.maximum(R, 1e-6)[..., None] * ((np.maximum(H, R) - R) * k_)[..., None]; pin = np.zeros((nv, nu)); pin[:4] = 1; pin[4:8] = np.array([.9, .7, .4, .2])[:, None]
        return G.cloth(P, True, pin, sd, stretch_u=1 + gather * np.linspace(0, 1, nv) ** .8, steps=steps, iters=8, thick=offset * .8, friction=.6) if steps else P

    def collar(s, height=.055, lean=.012, gap=.06, nu=72, nv=12, ring=None, **k):
        """Standing collar, open at the front by `gap` turns"""
        n = 144; r = s.neck_ring(n, **k) if ring is None else ring; c = np.array([0, 0, s.J['neck_01'][2]]); d = (r - c) * [1, 0, 1]; d /= np.linalg.norm(d, axis=1, keepdims=True); t = np.linspace(1, 0, nv)[:, None, None]
        hh = height * (1 - .25 * np.cos(circ(n)) ** 2 * (np.cos(circ(n)) > 0))[None, :, None]; P = r[None] + UP * hh * t + d[None] * (lean * t ** 1.6 + .003); return window(P, .5 + gap, 1.5 - gap, nu)

    def hood_down(s, nu=96, nv=40, size=1., ring=None, **k):
        """Lowered hood lying around the neck and on the upper back"""
        n = nu; r = s.neck_ring(n, **k) if ring is None else ring; th = circ(n); back = np.clip(-np.cos(th), 0, 1); front = np.clip(np.cos(th), 0, 1); c = np.array([0, 0, s.J['neck_01'][2]]); d = (r - c) * [1, 0, 1]; d /= np.linalg.norm(d, axis=1, keepdims=True); rows = []
        # cross section: rises next to the neck, rolls outwards and falls on the back
        for t in np.linspace(0, 1, nv):
            a = np.pi * (1.08 * t); w = (.045 + .075 * back ** 1.3 - .012 * front) * size; h = (.050 + .012 * back - .026 * front) * size; out = w * (1 - np.cos(a)) * .5; up = h * np.sin(a) - (.05 + .13 * back ** 1.6) * size * ss(.55, 1., t); rows.append(r + d * (out + .004)[:, None] + UP * up[:, None])
        P = np.array(rows); rn = np.random.default_rng(4); q = np.linspace(0, 1, nv)[:, None]
        for _ in range(9): m, ph, a = rn.integers(3, 9), rn.uniform(0, 6.3), rn.uniform(.2, 1); P = P + (d[None] * .6 + UP * .5) * (a * .0035 * np.sin(m * th[None] + ph + q * rn.uniform(-2, 2)) * np.sin(q * np.pi) ** .7)[..., None]
        return G.push_out(P, s.torso, .012)

    def hood_up(s, nu=80, nv=64, roomy=.022, peak=.05, forward=.015, drop=.06, neck=.03):
        """Raised hood as an open grid: rows from the left edge of the face over the crown to the right, columns from the front rim backwards"""
        b = s.b; e = S.eye_y(b); top = S.skull_top(b); J = s.J; c = np.array([0, e + .01, J['head'][2] - .005]); bv = b.bvh(b.faces_of(['head', 'neck_01'], .3)); rows = []
        # polar around the left-right axis through the head centre: u = angle in the frontal plane from chin side over the top, v = depth
        ang = np.linspace(-np.radians(130), np.radians(130), nv); dep = np.linspace(0, 1, nu); zf = c[2] + .115 + forward; zb = c[2] - .118 - roomy
        P = np.zeros((nv, nu, 3)); hw = .088 + roomy; hh = top - c[1] + roomy
        for i, a in enumerate(ang):
            sx, cy = np.sin(a), np.cos(a); low = np.clip(-cy, 0, 1); f = 1 - .13 * ss(.5, 1, np.abs(a) / np.radians(130))
            for j, t in enumerate(dep):
                z = zf + (zb - zf) * t - .03 * low * (1 - t); q = 1 - ss(.55, 1., t) ** 1.6 * .98; pk = peak * np.exp(-(a / .5) ** 2) * np.exp(-((t - .92) / .3) ** 2)
                x = sx * hw * f * (q ** .5) * (1 + .05 * np.sin(t * 3)); y = c[1] + cy * (hh if cy > 0 else hh * 1.05) * (q ** .5 if cy > 0 else 1) + pk * .4 - low * drop * (1 + .3 * t); P[i, j] = (x, y, z - pk)
        return P

    # ---------------------------------------------------------- waist and legs
    def belt(s, bvh, y, width=.05, nu=128, offset=.006, tilt=0., **k): return S.ring_band(bvh, (lambda t: y + tilt * np.sin(t)), width, nu, 10, offset, center=(0, 0, 0), **k)

    def trousers(s, side, top=.02, bottom=1.8, nu=32, nv=40, offset=.012, wrinkle=.004):
        path = G.leg_path(s.b, side, top, bottom, nv); bv = s.b.bvh(s.b.faces_of(G.LEG(side) + ['pelvis'], .25)); P = G.loft_path(bv, path, (0, 0, 1), nu, offset, smooth=(2, 3), far=.22); t = np.linspace(top, bottom, nv); th = np.arange(nu) / nu * 2 * np.pi; rn = np.random.default_rng(3); k = np.zeros((nv, nu))
        for c, w in ((1.02, .18), (1.65, .14), (.15, .1)):
            for _ in range(5): q, ph, sl = c + rn.normal(0, w * .6), rn.uniform(0, 6.3), rn.uniform(-.07, .07); k += np.exp(-((t[:, None] - q - sl * np.sin(th - ph)) / .022) ** 2) * (.4 + .6 * np.cos((th - ph) / 2) ** 2)
        d = P - path[:, None]; return P + d / np.linalg.norm(d, axis=-1, keepdims=True) * (k * wrinkle)[..., None]

    def boots(s, o, paint, sole_paint, top=1.3, offset=.007, low=(30, 22), cuff=0., name='boot'):
        for sd in 'lr':
            P = S.boot(s.b, sd, top, 48, offset=offset, cuff=cuff); o.add(Part(name + '_' + sd, P, True, low, paint, share=None if sd == 'l' else name + '_l', hem=('top',), weights='body', allow=('calf', 'foot', 'ball'), blur=(1.5, 1), lowsmooth=.3)); Q = S.boot_sole(P)
            o.add(Part(name + 'sole_' + sd, Q, True, (7, 24), sole_paint, share=None if sd == 'l' else name + 'sole_l', hem=(), allow=('foot', 'ball'), folds=0, lowsmooth=0))

    def surf(s, bvh, turn, y, off=0.):
        """Point on the clothes at a turn (0 back, .5 front) and height, plus the outward direction"""
        th = np.pi + turn * 2 * np.pi; return S.at_surface(bvh, th, y, offset=off)


# -------------------------------------------------------------------- chains
def weave(chain, amount, seg):
    """Binds a part to the chain set. amount, seg: functions (part) -> (nv, nu) weight and running position in segments; chain chosen by the nearest column"""
    def f(p, W, idx):
        a, q, c = amount(p), seg(p), None; nv, nu = a.shape; q = np.clip(q - .5, 0, chain.segs - 1); s0 = np.floor(q).astype(int); fs = q - s0; s1 = np.minimum(s0 + 1, chain.segs - 1); W = W * (1 - a)[..., None]
        C = len(chain.joints); d = np.stack([np.linalg.norm(p.P[:, :, None] - chain.joints[c][None, None], axis=-1).min(-1) for c in range(C)], -1); k = 1 / (d + .02) ** 3; k /= k.sum(-1, keepdims=True); ii, jj = np.meshgrid(np.arange(nv), np.arange(nu), indexing='ij')
        for c in range(C):
            base = np.array([idx[f'{chain.name}_{c}_{x}'] for x in range(chain.segs)]); np.add.at(W, (ii, jj, base[s0]), (a * k[..., c] * (1 - fs)).astype(np.float32)); np.add.at(W, (ii, jj, base[s1]), (a * k[..., c] * fs).astype(np.float32))
        return W
    return f


def by_height(y0, y1): return lambda p: ss(0, 1, np.clip((y0 - p.P[..., 1]) / (y0 - y1), 0, 1))


def skirt_ring(o, name, P, row0, count=14, segs=4, parent='pelvis', stiff=.03, radius=.02, **k):
    """Closed ring of chains hanging from a skirt grid (columns start at the back)"""
    rows = np.round(np.linspace(row0, len(P) - 1, segs + 1)).astype(int); nu = P.shape[1]; cols = np.round(np.arange(count) * nu / count).astype(int); J = P[rows][:, cols].transpose(1, 0, 2); return o.chain(Chain(name, parent, J, stiff=stiff, radius=radius, **k))


def ring_bind(chain, y0, y1, ybot=None):
    """Binds any grid around the legs to a ring of chains by angle and height; full effect at y1"""
    def f(p, W, idx):
        P = p.P; J = chain.joints; C, S1 = J.shape[:2]; y = P[..., 1]; b = ss(0, 1, np.clip((y0 - y) / (y0 - y1), 0, 1)); jy = J[..., 1].mean(0); q = np.interp(-y, -jy, np.arange(S1)); q = np.clip(q - .5, 0, S1 - 2); s0 = np.floor(q).astype(int); fs = q - s0; s1 = np.minimum(s0 + 1, S1 - 2)
        cz = np.interp(-y, -jy, J[..., 2].mean(0)); a = np.arctan2(P[..., 0], P[..., 2] - cz); ca = np.arctan2(J[:, 1, 0], J[:, 1, 2] - J[:, 1, 2].mean()); d = (a[..., None] - ca + np.pi) % (2 * np.pi) - np.pi; W = W * (1 - b)[..., None]
        p0 = np.where(d >= 0, d, 9.); p1 = np.where(d < 0, -d, 9.); k0, k1 = p0.argmin(-1), p1.argmin(-1); d0, d1 = p0.min(-1), p1.min(-1); f1 = ss(0, 1, d0 / np.maximum(d0 + d1, 1e-6)); ii, jj = np.meshgrid(np.arange(P.shape[0]), np.arange(P.shape[1]), indexing='ij'); base = np.array([[idx[f'{chain.name}_{c}_{x}'] for x in range(S1 - 1)] for c in range(C)])
        for k, w in ((k0, 1 - f1), (k1, f1)):
            np.add.at(W, (ii, jj, base[k, s0]), (b * w * (1 - fs)).astype(np.float32)); np.add.at(W, (ii, jj, base[k, s1]), (b * w * fs).astype(np.float32))
        return W
    return f


def arm_weights(side, t0, t1, body, blur=.16, chain=None):
    """Skin weights of a tube along the arm by its running parameter (0 shoulder, 1 elbow, 2 wrist)"""
    def f(p, W, idx):
        nv, nu = W.shape[:2]; t = np.linspace(t0, t1, nv); e = ss(1 - blur, 1 + blur, t); c = (1 - ss(-.22, .16, t)) * .75; W[:] = 0; s = '_' + side
        W[..., idx['clavicle' + s]] = c[:, None]; W[..., idx['upperarm' + s]] = ((1 - c) * (1 - e))[:, None]; W[..., idx['lowerarm' + s]] = e[:, None]; return chain(p, W, idx) if chain else W
    return f


def cuff_bind(chain, side, ta, tb, t0, t1):
    """Hands the wide end of a sleeve from the forearm to its two swinging bones"""
    def f(p, W, idx):
        nv = W.shape[0]; t = np.linspace(t0, t1, nv); k = ss(ta, tb, t) * .9; q = ss(tb, t1, t); W *= (1 - k)[:, None, None]; W[..., idx[f'{chain.name}_0_0']] += (k * (1 - q))[:, None]; W[..., idx[f'{chain.name}_0_1']] += (k * q)[:, None]; return W
    return f


def tuck(P, k=.80, rows=.16):
    """Draws the first rows of a sleeve in, so that its seam disappears under the shoulder of the shirt"""
    t = np.clip(np.linspace(0, 1, len(P)) / rows, 0, 1)[:, None, None]; c = P.mean(1, keepdims=True); return c + (P - c) * (k + (1 - k) * t ** .7)


def below(P, y):
    """First row that lies completely below a height: hides what other layers cover"""
    return int(np.argmax(P[..., 1].max(1) < y))


# -------------------------------------------------------------------- small props
def buckle(w=.062, h=.056, r=.0045, n=40):
    """Rectangular frame with rounded corners as a tube around a closed path, in the XY plane"""
    t = np.linspace(0, 2 * np.pi, n + 1); c, s = np.cos(t), np.sin(t); p = 5.; q = (np.abs(c) ** p + np.abs(s) ** p) ** (-1 / p); path = np.stack([c * q * w / 2, s * q * h / 2, np.zeros_like(t)], 1); return S.tube(path, r, 8, ref=(0, 0, 1), closed_path=True)


def disc(r=.03, d=.008, nu=28, sup=2., bevel=.6): return S.lathe([(r, 0), (r, d * bevel), (r * .86, d), (r * .5, d * 1.05), (.0005, d * 1.1)], nu, sup)[..., [0, 2, 1]]


def slab(w, h, d, r=.2, nu=40, nv=14):
    """Rounded block (books, plates): superellipsoid, columns around, rows from top to bottom"""
    t = np.linspace(0, 1, nv); a = (t - .5) * np.pi; p = 8.; cy, cr = np.sin(a), np.cos(a); q = (np.abs(cy) ** p + np.abs(cr) ** p) ** (-1 / p); return S.lathe(np.stack([np.maximum(cr * q, 0), -cy * q], 1), nu, 9.) * [w / 2, h / 2, d / 2]


def flask(h=.075, r=.019, nu=20): return S.lathe([(.0005, h), (r * .42, h), (r * .46, h * .97), (r * .40, h * .92), (r * .36, h * .80), (r * .42, h * .70), (r * .86, h * .56), (r, h * .36), (r * .92, h * .12), (r * .6, .001), (.0005, 0)], nu, n=22)
