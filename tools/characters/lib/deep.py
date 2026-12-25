"""What the lake leaves behind: corrosion, algae, barnacles, kelp and torn cloth."""
import numpy as np
from kit import *
import paints as pt


def torn(P, amp, seed=1, rows=.45, n=((7, 1.), (13, .8), (29, .5), (47, .3))):
    """Uneven, ripped lower edge"""
    r = np.random.default_rng(seed); nv, nu = P.shape[:2]; u = np.arange(nu) / nu; q = sum(a * (np.abs(((u * m + r.uniform()) % 1) - .5) * 2) ** r.uniform(.6, 1.8) for m, a in n); q = (q - q.min()) / np.ptp(q); e = np.clip((np.linspace(0, 1, nv) - (1 - rows)) / rows, 0, 1)[:, None] ** 1.6; Q = P.copy(); Q[..., 1] += e * amp * q; return Q


def frayed(P, amp, axis, seed=1, rows=.25, n=((6, 1.), (11, .8), (19, .5))):
    """The same for a tube along a limb: the end is pulled back along `axis`"""
    r = np.random.default_rng(seed); nv, nu = P.shape[:2]; u = np.arange(nu) / nu; q = sum(a * np.abs(((u * m + r.uniform()) % 1) - .5) for m, a in n); e = np.clip((np.linspace(0, 1, nv) - (1 - rows)) / rows, 0, 1)[:, None] ** 1.5; return P - (e * amp * q)[..., None] * unit(axis)


def barnacles(c, n, seed='b', r=(.0035, .009), mask=None):
    g = np.random.default_rng(abs(hash_(c.name + seed)) % 2 ** 31); k = max(1, n // 7)
    for _ in range(k):
        cx, cy = g.uniform(0, c.W), g.uniform(0, c.H)
        for _ in range(7):
            x, y, q = cx + g.normal(0, .016), cy + g.normal(0, .016), g.uniform(*r)
            if mask is not None and mask[min(c.h - 1, max(0, int(y / c.py))), min(c.w - 1, max(0, int(x / c.px)))] < g.uniform(): continue
            pt.rivet(c, x, y, q, (.44, .42, .35), 0., .85, .0042); pt.rivet(c, x, y, q * .42, (.05, .05, .045), 0., .9, -.0035)
def hash_(s): import zlib; return zlib.crc32(str(s).encode())


def sunken(paint, rust=.8, algae=.8, shells=14, dark=.75, gold=False):
    """Wraps a paint: metal corrodes, cloth turns to slime green, shells settle"""
    def f(c):
        paint(c); m = np.clip(c.metal, 0, 1).copy(); n1, n2 = c.noise(.05, 5, 'rst'), c.noise(.14, 4, 'alg'); low = ss(.1, 1., c.v)
        c.shade(dark); k = ss(1.0 - 1.5 * rust, 1.7 - 1.5 * rust, n1 + .5 * (1 - c.cav) + .25 * n2) * m
        if gold: c.paint((.10, .27, .22), k * .85, rough=.8, metal=.15); c.shade(1.15, k * ss(0, 1, c.noise(.012, 3, 'vg')))
        else: c.fill('Rust007', k, tint=(.20, .095, .050), rough=.9, metal=.12, bump=1.); c.lift(-.0008 * k * ss(0, 1.2, c.noise(.010, 3, 'pit')))
        cl = 1 - m; lum = c.col.mean(-1, keepdims=True); q = (cl * .55)[..., None]; c.dA *= 1 - .35 * cl; c.dB *= 1 - .35 * cl; c.col = c.col * (1 - q) + lum * np.array([.82, .95, .84]) * q
        a = ss(1.05 - 1.3 * algae, 1.9 - 1.1 * algae, n2 + .35 * n1 + .6 * low); c.fill('Moss002', a * .85, tint=(.062, .085, .042), rough=.74, metal=0., bump=.8); c.lift(.0010 * a * c.noise(.012, 3, 'slm'))
        drip = ss(.9, 1.7, c.noise(.035, 3, 'drp', aniso=(7., .45))) * (1 - a * .5); c.shade(.62, drip * .7); c.rough = np.maximum(c.rough * (1 - .28 * drip), np.where(m > .5, .30, .58))
        if shells: barnacles(c, int(shells * max(.4, c.H * c.W / .12)), mask=ss(-.6, .8, n2))
        c.cavity(.5)
    return f


def kelp_paint(c):
    c.fill('Leather022', tint=(.075, .085, .030), rough=.30, bump=.5); e = np.minimum(c.u, 1 - c.u); c.shade(1.5, ss(.30, .02, e)); g = np.exp(-(np.abs(c.u - .5) * c.W / .0022) ** 2); c.lift(.0022 * g); c.shade(.6, np.exp(-((np.abs(c.u - .5) * c.W - .004) / .002) ** 2)); r = c.noise(.012, 3, 'rf', aniso=(.6, 2.)); c.lift(.0012 * r); c.shade(1 + .22 * r); s = ss(.6, 1.5, c.noise(.03, 4, 'br')); c.col = c.col * (1 - .5 * s[..., None]) + np.array([.15, .085, .035]) * .5 * s[..., None]; c.cavity(.4)


def kelp(o, k, bvh, name, turn, y0, y1, w=.022, drift=.02, share=None, weights='body', allow=('spine_01', 'spine_02', 'spine_03', 'pelvis', 'clavicle', 'upperarm', 'neck_01'), seed=0, off=.010, free=None, chain=None, center=None):
    """Ribbon of weed lying on a garment from height y0 down to y1"""
    r = np.random.default_rng(seed + hash_(name) % 999); n = 44; ys = np.linspace(y0, y1, n); t = np.linspace(0, 1, n); tr = turn + drift * np.sin(t * r.uniform(3, 7) + r.uniform(0, 6)); pts, nn = [], []
    for y, a in zip(ys, tr):
        try: p, m = S.at_surface(bvh, np.pi + a * 2 * np.pi, y, offset=off, **({} if center is None else dict(center=center)))
        except Exception: p, m = (pts[-1] - [0, (y0 - y1) / n, 0], nn[-1]) if pts else (np.array([0, y, .1]), np.array([0, 0, 1.]))
        pts.append(p); nn.append(m)
    P = gaussian_filter1d(np.array(pts), 1.6, axis=0, mode='nearest'); N = gaussian_filter1d(np.array(nn), 2.5, axis=0, mode='nearest'); N /= np.linalg.norm(N, axis=1, keepdims=True); T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True); B = np.cross(N, T); u = np.linspace(-1, 1, 9)[None, :, None]; W = w * np.sin(np.clip(t * .93 + .07, 0, 1) * np.pi) ** .45
    ruf = (.0075 * np.sin(t * (y0 - y1) / .035 * 2 * np.pi * .5 + r.uniform(0, 6)))[:, None, None] * np.sign(u) * np.abs(u) ** 1.6; Q = P[:, None] + B[:, None] * u * W[:, None, None] + N[:, None] * (ruf + .003 * (1 - u ** 2)); q = dict(allow=allow) if weights == 'body' else {}
    o.add(Part(name, Q, False, (15, 4), kelp_paint, hem=(), folds=.8, weights=weights, share=share, dens=.7, lowsmooth=.2, ao=False, chain=chain, **q))


def cluster(o, base, normal, name, w, n=6, r=.016, seed=0, share=None):
    """A clump of real barnacles: little volcano cones on a surface"""
    g = np.random.default_rng(seed + 5); z = unit(normal); a = unit(np.cross(z, [.3, 1, .2])); b = np.cross(z, a)
    for i in range(n):
        q = r * g.uniform(.45, 1.); d = r * 1.6 * np.sqrt(i) * .72; th = i * 2.4; c = np.asarray(base) + a * d * np.cos(th) + b * d * np.sin(th) - z * d * d * 4.; up = unit(z + a * np.cos(th) * .3 + b * np.sin(th) * .3); P = S.lathe([(q, 0), (q * .82, q * .45), (q * .52, q * .95), (q * .40, q * 1.0), (q * .30, q * .55), (.0004, q * .5)], 14, 2., n=12); P = P * (1 + .12 * np.cos(np.arange(14) / 14 * 2 * np.pi * 6))[None, :, None] ** [1, 0, 1]; x = unit(np.cross([0, 0, 1.], up)); F = np.stack([x, up, np.cross(x, up)]); o.add(Part(f'{name}{i}', P @ F + c, True, (5, 9), shell_paint, weights=w, rigid=True, hem=(), folds=0, lowsmooth=0, dens=.8, lod2=False, ao=False, share=None if i == 0 and share is None else (share or f'{name}0')))
def shell_paint(c): c.fill('Leather022', tint=(.40, .38, .31), rough=.85, bump=.8); c.lift(.0009 * np.sin(c.u * 2 * np.pi * 14)); c.shade(.65 + .35 * np.sin(c.u * 2 * np.pi * 14)); c.shade(.25, ss(.62, .80, c.v)); c.cavity(.6)


def from_head(k, y0=-.03, y1=.05):
    """Weed or cloth that hangs from the skull and comes to rest on the shoulders"""
    def f(p, W, idx): J = k.J; h = ss(J['neck_01'][1] + y0, J['neck_01'][1] + y1, p.P[..., 1]); W[:] = 0; W[..., idx['head']] = h; W[..., idx['spine_03']] = 1 - h; return W
    return f


def helm(k, off=.016, y1=None, nu=96, nv=60, keel=.026, crest=.012):
    """Closed helmet from the crown to the collar: pointed face, comb over the crown"""
    b = k.b; J = k.J; top = S.skull_top(b) + off + .006; y1 = y1 or J['neck_01'][1] + .035; ys = np.linspace(top, y1, nv); th = circ(nu); D = np.stack([np.sin(th), np.zeros(nu), np.cos(th)], 1); e = S.eye_y(b); cz = J['head'][2] + .012; rows = []; ref = None
    c0, _, Rw = S.head_ring(b, e + .035, nu, off); Rw = (Rw + Rw[::-1]) / 2
    for y in ys:
        t = np.clip((top - y) / (top - e - .030), 0, 1); f = np.sqrt(np.clip(1 - (1 - t) ** 2.3, 0, 1)); low = ss(e - .10, y1, y); R = Rw * f * (1 - .16 * low) + .010 * np.exp(-((y - y1) / .012) ** 2)
        face = np.exp(-((th - 2 * np.pi) / .42) ** 2) + np.exp(-(th / .42) ** 2) if False else np.exp(-(np.arccos(np.clip(np.cos(th), -1, 1)) / .52) ** 2); R = R + keel * face * np.interp(y, [y1, e - .085, e - .02, e + .03, top], [.2, .75, 1., .55, 0]); comb = np.exp(-(np.sin(th) / .10) ** 2) * crest * np.sin(np.clip(t * 1.15, 0, 1) * np.pi) ** .5 * (y > e + .03); rows.append(np.array([0, y, cz]) + D * R[:, None] + UP * (comb * .5)[:, None] + D * comb[:, None])
    return np.array(rows), e
