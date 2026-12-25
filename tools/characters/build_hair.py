"""Hair and beards from grown strand cards: python build_hair.py [style | beard-style | race_m ...]. Roots are scattered on the painted scalp or beard area, strands follow a comb field, gravity and the head shape."""
import sys, os, json, subprocess
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, 'lib'))
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree
import bpy, mh, races, skinuv, garment as G, shapes as S
from texkit import ss
from writer import Writer
RAW = os.environ.get('CHAR_RAW', '/tmp/claude-0/s/076306337769/scratchpad/characters/work/raw'); OUT = os.path.join(HERE, '../../public/assets/characters')
B = G.B; UP = np.array([0, 1., 0]); STRIPS = 8
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def texture():
    """8 strips of strands: 0-3 full locks, 4-5 loose, 6 wisps, 7 solid. R brightness, G tip, B root shadow, A coverage. Strands start and end at different heights so cards melt into each other"""
    W, H = 128, 1024; im = np.zeros((H, W * STRIPS, 4), np.float32); r = np.random.default_rng(11); y = (np.arange(H) + .5) / H; X2 = (np.arange(W * 2) + .5) / (W * 2)
    for k in range(STRIPS):
        n = [120, 115, 100, 92, 60, 46, 20, 190][k]; a = np.zeros((H, W * 2), np.float32); lum = np.zeros_like(a); z = np.full_like(a, -1.); lock = r.uniform(.1, .9, 5); lb = r.uniform(.80, 1.12, 5)
        for i in range(n):
            x0 = .5 + (r.uniform(-.49, .49) if k == 7 else .47 * np.sign(u := r.uniform(-1, 1)) * abs(u) ** (1.75 if k < 4 else 1.35)); e = abs(x0 - .5) * 2; end = 1.3 if k == 7 else 1 - r.beta(1.1, 2.2) * (.42 if k < 4 else .6) - .40 * e ** 1.5 * r.uniform(.3, 1) - .01; start = -1 if k == 7 else r.uniform(-.06, .06) + .16 * e ** 1.5 * r.uniform(.2, 1)
            c = .5 + (x0 - .5) * (1 - .28 * y ** 2) + .008 * np.sin(y * r.uniform(4, 10) + r.uniform(0, 6)) + .018 * np.sin(y * r.uniform(1, 3) + r.uniform(0, 6)); w = r.uniform(.006, .013) * (1 - .75 * np.clip((y - start) / (end - start), 0, 1) ** 2.5)
            on = (y < end) * ss(start, start + .035, y); d = np.abs(X2[None] - c[:, None]) / np.maximum(w, 1e-4)[:, None]; cov = np.clip(1.5 - d, 0, 1) * on[:, None]; zz = r.uniform(); l = r.uniform(.60, 1.) * lb[np.abs(lock - x0).argmin()] * (1 - .30 * np.clip(d, 0, 1)) * (.86 + .14 * np.sin(y * r.uniform(5, 14) + r.uniform(0, 6)))[:, None]; m = (cov > .3) & (zz > z); lum[m] = l[m]; z[m] = zz; a = np.maximum(a, cov)
        if k == 7: a[:] = 1; lum = np.maximum(lum, .40)
        a = a.reshape(H, W, 2).mean(-1); lum = lum.reshape(H, W, 2).mean(-1); f = gaussian_filter(lum * a, (4, 3)) / np.maximum(gaussian_filter(a, (4, 3)), 1e-3); lum = np.where(a > .5, lum, f); Y = y[:, None] * np.ones(W)
        im[:, k * W:(k + 1) * W] = np.stack([lum, ss(.45, 1., Y), (.38 + .62 * ss(0, .34, Y) if k < 2 else .80 + .20 * ss(0, .2, Y)) if k < 7 else np.ones_like(Y), a], -1)
    Image.fromarray((np.clip(im, 0, 1) * 255).astype(np.uint8)).save(OUT + '/hair/strands.tmp', format='WEBP', quality=92, method=6, exact=True); os.replace(OUT + '/hair/strands.tmp', OUT + '/hair/strands.webp')


class Head:
    def __init__(s, race='human', sex='m', face=0):
        v = races.build(race, sex, face); s.v = v; b = mh.base(); s.body = G.Body(v); s.H = s.body.height / 1.8; W = s.body.W; keep = v[:G.NB, 1] > s.body.J['spine_03'][1] + .05
        t = s.body.t[keep[s.body.t].all(1)]; ear = (races.ear_mask()[0] + races.ear_mask()[1])[:G.NB] > .35; t = t[~ear[t].any(1)]; sm = G.surface_samples(v[:G.NB], t, .0035, s.body.n); s.sdf = G.Sdf([sm], h=.0065, lo=sm[0].min(0) - .06, hi=sm[0].max(0) + .06)
        s.eye = S.eye_y(s.body); s.c = np.array([0, s.eye + .035 * s.H, s.body.J['head'][2] - .010 * s.H]); s.top = S.skull_top(s.body)
        m = np.asarray(Image.open(f'{OUT}/skin/{sex}_mask.webp').convert('RGB'), np.float32) / 255; n = m.shape[0]; tuv = mh.tri(b['fuv']); uv = skinuv.atlas() / skinuv.S; reg = np.concatenate([skinuv.regions()] * 2); ht = np.nonzero((reg == 0) & keep[s.body.t].all(1))[0]; T = s.body.t[ht]; U = uv[tuv[ht]]
        p, nn, idx, bc = G.surface_samples(v[:G.NB], T, .0022, s.body.n); q = (U[idx] * bc[..., None]).sum(1); px = np.clip((q * n).astype(int), 0, n - 1); s.p, s.n, s.mask = p, nn, m[px[:, 1], px[:, 0]]; s.near = T[idx, bc.argmax(1)]

    def roots(s, weight, n, seed=0, gap=None):
        weight = weight / max(weight.max(), 1e-6)
        r = np.random.default_rng(seed); w = weight * (weight > .05); i = r.choice(len(w), min(int((w > 0).sum()) - 1, n * 7), replace=False, p=w / w.sum()); P = s.p[i]; keep = []; gap = gap or np.sqrt(.045 / n) * .55; t = cKDTree(P); bad = np.zeros(len(P), bool)
        for a in range(len(P)):
            if bad[a]: continue
            keep.append(a); bad[t.query_ball_point(P[a], gap)] = True
            if len(keep) >= n: break
        return i[np.array(keep)]


def grow(h, idx, L, field, steps=9, gap=.006, lift=.35, stiff=.55, grav=0., wave=0., curl=0., seed=0, clothes=.022, hug=.75):
    """Strand paths (n, steps + 1, 3). field(x, t, root) gives the comb direction"""
    r = np.random.default_rng(seed); x = h.p[idx] - h.n[idx] * .001; root = h.p[idx]; n = len(idx); L = np.broadcast_to(L, (n,)).astype(float); gap = np.broadcast_to(gap, (n,)) * r.uniform(.55, 1.25, n); d = unit(unit(field(x, 0., root)) * (1 - lift) + h.n[idx] * lift); out = [x.copy()]; ph = r.uniform(0, 6.3, (n, 3)); fr = r.uniform(.7, 1.4, (n, 1)); sub = 3; up0 = h.c[1] - .10 * h.H
    for s in range(steps * sub):
        t = (s + 1) / (steps * sub); f = unit(field(x, t, root)); k = 1 - (1 - stiff) ** (1 / sub); d = unit(d * (1 - k) + f * k - UP * grav * t / sub)
        if wave: d = unit(d + wave * np.sin(ph + fr * np.array([9., 7., 11.]) * t * 1.6))
        if s > 1: d0, n0 = h.sdf(x); near = ss(2.6, 1.2, d0 / np.maximum(gap, .004)); far = ss(1.5, 4., d0 / np.maximum(gap, .004)) * (x[:, 1] > up0 - .02); k = ss(.10, .35, t) * hug; d = unit(d - n0 * (np.maximum(0, (d * n0).sum(1)) * k * near + .50 * k * far)[:, None])
        if curl: a = ph[:, :1] + t * 2 * np.pi * curl; e1 = unit(np.cross(d, UP + .01)); dd = unit(d + .95 * (np.cos(a) * e1 + np.sin(a) * np.cross(d, e1)))
        else: dd = d
        x = x + dd * (L / steps / sub)[:, None]; dist, nn = h.sdf(x); below = ss(up0, up0 - .06, x[:, 1]); g = gap * ss(0, .30, t) * (1 - below) + clothes * h.H * below + gap * below * .8; x = x + nn * np.clip(g - dist, 0, .02)[:, None]
        if (s + 1) % sub == 0: out.append(x.copy())
    P = np.stack(out, 1); Q = P.copy()
    for _ in range(2): Q[:, 1:-1] = Q[:, 1:-1] * .5 + (Q[:, :-2] + Q[:, 2:]) * .25
    return Q


def cards(h, P, width, strips, seed=0, roll=.16, segs=None, taper=(.75, 1., .55), scale=1., round_=.20, frame=None):
    """Turns paths into ribbon meshes that lie on the head"""
    if segs and segs + 1 < P.shape[1]: P = np.stack([P[:, int(round(i))] for i in np.linspace(0, P.shape[1] - 1, segs + 1)], 1)
    r = np.random.default_rng(seed); n, m = P.shape[:2]; T = unit(np.gradient(P, axis=1)); _, N = h.sdf(P); C = unit(P - h.c); N = unit(N * .5 + C * .5) if frame is None else frame(P); a = r.normal(0, roll, n)[:, None, None]; b = unit(np.cross(T, N)); nn = np.cross(b, T); b = b * np.cos(a) + nn * np.sin(a); nc = unit(np.cross(b, T)); t = np.linspace(0, 1, m); w = np.interp(t, [0, .35, 1], taper)[None] * np.broadcast_to(width, (n,))[:, None] * r.uniform(.8, 1.2, n)[:, None] * scale
    q = np.stack([P - b * w[..., None] / 2, P + b * w[..., None] / 2], 2); nb = N; no = np.stack([unit(nb - b * round_), unit(nb + b * round_)], 2)
    s = np.asarray(strips)[r.integers(0, len(strips), n)]; fl = r.integers(0, 2, n); u0 = (s + .03) / STRIPS; u1 = (s + .97) / STRIPS; u = np.stack([np.where(fl, u1, u0), np.where(fl, u0, u1)], -1); v0 = r.uniform(0, .04, n)
    uv = np.stack([np.broadcast_to(u[:, None], (n, m, 2)), np.broadcast_to((v0[:, None] + (1 - v0[:, None]) * t)[..., None], (n, m, 2))], -1); i = np.arange(n)[:, None] * m * 2 + np.arange(m - 1) * 2; k = np.stack([i, i + 1, i + 2, i + 2, i + 1, i + 3], -1).reshape(-1, 3)
    return dict(position=q.reshape(-1, 3), normal=no.reshape(-1, 3), uv=uv.reshape(-1, 2), index=k, card=np.repeat(np.arange(n), m * 2))


def tube_mesh(P, strip=7, vrep=1., u=(.05, .95)):
    """Grid (rows along the hair, columns around) as a solid hair surface"""
    m, n = P.shape[:2]; Q = np.concatenate([P, P[:, :1]], 1); N = G.grid_normals(P, True); c = P.mean(1, keepdims=True); N = N if ((P - c) * N).sum() > 0 else -N; N = np.concatenate([N, N[:, :1]], 1); n += 1; U = (strip + u[0] + (u[1] - u[0]) * np.linspace(0, 1, n)) / STRIPS; V = np.linspace(0, vrep, m)
    i, j = np.meshgrid(np.arange(m - 1), np.arange(n - 1), indexing='ij'); k = i * n + j; t = np.stack([k, k + n, k + 1, k + 1, k + n, k + n + 1], -1).reshape(-1, 3); X = Q.reshape(-1, 3); fn = np.cross(X[t[:, 1]] - X[t[:, 0]], X[t[:, 2]] - X[t[:, 0]]); t = t if (fn * N.reshape(-1, 3)[t[:, 0]]).sum() > 0 else t[:, ::-1]
    return dict(position=X, normal=N.reshape(-1, 3), uv=np.stack(np.broadcast_arrays(U[None], np.abs((V % 2) - 1 if vrep > 1 else V)[:, None]), -1).reshape(-1, 2), index=t, card=np.zeros(len(X), int))


def join(ms):
    n = 0; o = {k: [] for k in ('position', 'normal', 'uv', 'index')}
    for m in ms:
        for k in o: o[k].append(m[k] + n if k == 'index' else m[k])
        n += len(m['position'])
    return {k: np.concatenate(a) for k, a in o.items()}


def braid(path, r0, r1, turns, nu=9, n=70, flat=.8, ref=(0, 0, 1)):
    """Three interwoven strands along a path"""
    p = G.spline(path, n); t, a, b = G.frames(p, ref); q = np.linspace(0, 1, n); R = r0 + (r1 - r0) * q; out = []
    for k in range(3):
        ph = q * turns * 2 * np.pi + k * 2 * np.pi / 3; c = p + b * (np.sin(ph) * R * .95)[:, None] + a * (np.sin(2 * ph) * R * .42)[:, None]; out.append(tube_mesh(S.tube(c, R * .72, nu, ref=ref, flat=flat), vrep=max(2., turns * .5)))
    return out


# --------------------------------------------------------------------- styles
def whorl(h): c = np.array([.008, h.top, h.c[2] - .055 * h.H]); return lambda x, t, r: unit((x - c) * [1, .8, 1]) + [0, -.15, .12]


def flow_part(h, xp, back=.35, down=.55, close=.0):
    def f(x, t, r):
        s = np.where(r[:, 0] > xp, 1., -1.); high = ss(h.eye + .01, h.top - .01, x[:, 1]); d = np.stack([s * (.25 + .95 * high), -down * (1.25 - high) - .5 * t, np.full(len(x), -back) + .25 * ss(h.c[2], h.c[2] + .09, r[:, 2]) * (1 - t)], 1); d[:, 0] *= 1 - ss(.22, .55, t) * .92; d[:, 0] -= close * x[:, 0] / .1 * t; return d
    return f


def lengths(h, idx, top, side, back, r):
    """Length by region: crown, temples, nape"""
    p = h.p[idx]; hi = ss(h.eye + .02 * h.H, h.top - .03 * h.H, p[:, 1]); bk = ss(h.c[2] + .02, h.c[2] - .06, p[:, 2]); return (hi * top + (1 - hi) * (bk * back + (1 - bk) * side)) * r.uniform(.78, 1.12, len(p))


def style(name, h, lod):
    """List of meshes for one level of detail"""
    r = np.random.default_rng(5); q = [1., .42, .15][lod]; ws = [1., 1.55, 2.5][lod]; sg = lambda n: max(2, int(round(n * ([.6, .42, .28] if n > 9 else [1, .7, .5])[lod]))); M = h.mask[:, 0]; H = h.H
    def layer(n, L, field, w=.018, strips=(0, 1, 2, 3), seed=1, weight=None, segs=8, **k):
        idx = h.roots((M * ss(.35, .7, M) if name == 'crop' else M * ss(.03, .16, M)) if weight is None else weight, max(12, int(n * q)), seed); Lx = L(idx) if callable(L) else L; ck = {a: k.pop(a) for a in ('roll', 'taper', 'round_') if a in k}; ed = ss(.25, .90, M[idx]) if weight is None else np.ones(len(idx)); Lx = np.broadcast_to(Lx, (len(idx),)) * ((.55 + .45 * ed) if name == 'crop' else 1.); P = grow(h, idx, Lx, field, steps=segs, seed=seed, **k)
        if name in ('parted', 'swept', 'shoulder', 'long', 'bob', 'crop'): dd, _ = h.sdf(P); hi = P[..., 1] > h.eye - .055 * H; stray = ((dd > .026 * H) & hi).any(1) | ((np.abs(P[..., 0]) < .058 * H) & (P[..., 2] > h.c[2] + .075 * H) & (P[..., 1] < h.eye + .022 * H)).any(1); P = P[~stray]; ed = ed[~stray]
        return cards(h, P, w * (.42 + .58 * ed), strips, seed, segs=sg(segs), scale=ws, **ck)
    def soft(ms):
        """Outer cards are drawn a second time with soft edges, the ones below are not"""
        for m in ms: m['soft'] = True
        return ms
    def baby(f, n=150, L=.020, front=True):
        """Single short hairs along the hairline"""
        if lod: return []
        w = ss(.04, .22, M) * ss(.80, .45, M) * (ss(h.c[2] - .02 * H, h.c[2] + .04 * H, h.p[:, 2]) if front else 1.); idx = h.roots(w, n, 21, gap=.0022 * H); P = grow(h, idx, L * H * r.uniform(.5, 1.25, len(idx)), f, steps=3, gap=.0022, lift=.16, seed=21, wave=.10); m = cards(h, P, .0048, (6,), 21, segs=2, taper=(.8, 1., .5), roll=.25); m['soft'] = m['only'] = True; return [m]
    if name == 'crop':
        f = whorl(h); L = lambda i: lengths(h, i, .030, .015, .016, r); return [layer(900, L, f, .0125, (0, 1), 1, segs=2, gap=.003, lift=.26)] + soft([layer(620, lambda i: L(i) * 1.12, f, .0105, (3, 4, 5), 2, segs=2, gap=.007, lift=.38, roll=.3)]) + baby(f, 170, .011)
    if name == 'parted':
        f = flow_part(h, .032 * H, .30, .55); L = lambda i: lengths(h, i, .110, .036, .034, r); return [layer(500, L, f, .0160, (0, 1), 1, segs=5, gap=.005, lift=.34)] + soft([layer(380, L, f, .0135, (2, 3, 4), 2, segs=5, gap=.010, lift=.42, wave=.05), layer(110, lambda i: L(i) * 1.05, f, .010, (5, 6), 3, segs=5, gap=.013, lift=.46, wave=.12, roll=.4)]) + baby(f)
    if name == 'swept':
        def f(x, t, rt): hi = ss(h.eye + .03, h.top, x[:, 1])[:, None]; return np.array([0, .12, -1.]) * hi + np.array([0, -.75, -.8]) * (1 - hi) + [0, -.5 * t, 0]
        L = lambda i: lengths(h, i, .125, .060, .040, r); return [layer(500, L, f, .0160, (0, 1), 1, segs=5, gap=.006, lift=.38)] + soft([layer(380, L, f, .0135, (2, 3, 4), 2, segs=5, gap=.012, lift=.48, wave=.06), layer(110, lambda i: L(i) * 1.1, f, .010, (5, 6), 3, segs=5, gap=.015, lift=.5, wave=.14, roll=.4)]) + baby(f)
    if name in ('shoulder', 'long', 'bob'):
        xp = {'shoulder': .012, 'long': .02, 'bob': -.028}[name] * H; ln = {'shoulder': .32, 'long': .54, 'bob': .215}[name]; g0 = flow_part(h, xp, .28 if name != 'bob' else .10, .8); cl = .6 if name == 'bob' else .15
        def f(x, t, rt):
            d = g0(x, t, rt); side = ss(h.c[2] - .01, h.c[2] + .06, rt[:, 2]); d = d + np.stack([np.zeros(len(x)), -1.6 * ss(.12, .5, t) * np.ones(len(x)), -.55 * side * (1 - ss(.35, .7, t))], 1); d[:, 0] -= np.sign(x[:, 0]) * cl * ss(.6, 1, t); return d
        def L(i): p = h.p[i]; hi = ss(h.eye - .02, h.top, p[:, 1]); return (ln * (.72 + .34 * hi) * H) * r.uniform(.86, 1.06, len(p))
        wv = {'shoulder': .16, 'long': .13, 'bob': .05}[name]
        return [layer(430, L, f, .0182, (0, 1), 1, segs=12, gap=.005, lift=.22, grav=.5, wave=wv * .4, stiff=.65, hug=1.)] + soft([layer(360, L, f, .0155, (2, 3, 4), 2, segs=12, gap=.010, lift=.30, grav=.5, wave=wv * .7, stiff=.65, hug=1.), layer(90, lambda i: L(i) * 1.03, f, .012, (4, 5, 6), 3, segs=12, gap=.013, lift=.32, grav=.5, wave=wv, stiff=.6, roll=.4)]) + baby(f)
    if name in ('topknot', 'ponytail', 'bun', 'braid'):
        T = h.c + np.array({'topknot': (0, .028, -.112), 'ponytail': (0, .055, -.112), 'bun': (0, .030, -.108), 'braid': (0, -.045, -.105)}[name]) * H; f0 = lambda x, t, r_: unit(T - x)
        def L(i): p = h.p[i]; a = unit(p - h.c); b = unit(T - h.c)[None]; ang = np.arccos(np.clip((a * b).sum(1), -1, 1)); return np.maximum(.02, ang * .112 * H) * r.uniform(.93, 1.0, len(p))
        ms = [layer(540, L, f0, .0150, (0, 1), 1, segs=5, gap=.004, lift=.12, stiff=.85, roll=.15)] + soft([layer(360, L, f0, .0125, (2, 3, 4), 2, segs=5, gap=.009, lift=.18, stiff=.8, roll=.2), layer(60, lambda i: L(i) * .9, f0, .010, (6,), 3, segs=5, gap=.013, lift=.3, stiff=.5, wave=.25)]) + baby(f0, 170, .026)
        back = unit(np.array([0, .25, -1.]))
        if name in ('topknot', 'ponytail'):
            n = max(14, int((90 if name == 'topknot' else 170) * q)); ln = (.17 if name == 'topknot' else .40) * H; rr = np.random.default_rng(9); a = rr.uniform(0, 6.3, n); rad = np.sqrt(rr.uniform(0, 1, n)) * .014 * H; x = T + np.stack([np.cos(a) * rad, np.sin(a) * rad * .9, np.zeros(n)], 1) + back * .004; seg = 10; d = unit(back + np.stack([np.cos(a), np.sin(a) * .9, np.zeros(n)], 1) * .30); P = [x]; lens = ln * rr.uniform(.72, 1.05, n); ph = rr.uniform(0, 6.3, (n, 3))
            for s in range(seg):
                t = (s + 1) / seg; d = unit(d + UP * -.42 + .16 * np.sin(ph + t * 7) - np.stack([x[:, 0] * 4, np.zeros(n), np.zeros(n)], 1) * t); x = x + d * (lens / seg)[:, None]; ds, nn = h.sdf(x); x = x + nn * np.clip(.030 * H - ds, 0, .03)[:, None]; P.append(x)
            ms += soft([cards(h, np.stack(P, 1), .026, (0, 1, 2, 3, 4), 7, segs=sg(seg), scale=ws, roll=.5, frame=lambda P_: unit(P_ - P_.mean(0, keepdims=True) + 1e-6))])
            th = np.linspace(0, 2 * np.pi, 15); ring = T + back * .006 + np.stack([np.cos(th) * .0165, np.sin(th) * .0165, np.zeros(15)], 1) * H
            for z in (0, .007): ms.append(tube_mesh(S.tube(ring + back * z, .0055 * H, 7, ref=back, closed_path=True)))
        if name == 'bun':
            for k in range(3):
                th = np.linspace(0, 2 * np.pi, 27); R = (.027 - .008 * k) * H; o = T + back * (.012 + .011 * k) * H; tilt = .25 * k; ring = o + np.stack([np.cos(th + k) * R, np.sin(th + k) * R * np.cos(tilt), np.sin(th + k) * R * np.sin(tilt)], 1); ms.append(tube_mesh(S.tube(ring, (.0175 - .002 * k) * H, 9, ref=back, closed_path=True, twist=2.), vrep=5.))
            ms.append(layer(40, lambda i: L(i) * 1.3, f0, .012, (5, 6), 8, segs=8, gap=.012, lift=.35, stiff=.45, wave=.35))
        if name == 'braid':
            J = h.body.J; path = [T + back * .004, T + np.array([0, -.045, -.012]) * H, np.array([.02, J['neck_01'][1] - .03, J['neck_01'][2] - .125]), np.array([.035, J['neck_01'][1] - .16, J['neck_01'][2] - .155]), np.array([.045, J['neck_01'][1] - .32, J['neck_01'][2] - .150])]; ms += braid(path, .0165 * H, .0085 * H, 6.5, nu=[7, 5, 4][lod], n=[50, 28, 16][lod], ref=(0, 0, -1)); e = path[-1]
            n = max(8, int(26 * q)); rr = np.random.default_rng(3); j0, j1 = rr.normal(0, .004, (n, 3)), rr.normal(0, .006, (n, 3)) * [1, 0, 1]; P = np.stack([e + j0 * (1 + 2 * t) + np.array([0, -.075 * t, 0]) + j1 * t for t in np.linspace(0, 1, 5)], 1); ms.append(cards(h, P, .016, (0, 1, 2), 4, segs=4, scale=ws, frame=lambda p: np.broadcast_to([0, 0, -1.], p.shape)))
        return ms
    if name == 'curly':
        f = whorl(h); L = lambda i: lengths(h, i, .105, .085, .095, r); return [layer(560, L, f, .015, (0, 1), 1, segs=8, gap=.008, lift=.5, curl=1.3, grav=.25), layer(560, L, f, .013, (3, 4, 5), 2, segs=9, gap=.020, lift=.7, curl=1.7, grav=.3)]
    if name == 'crest':
        c = ss(.034 * H, .024 * H, np.abs(h.p[:, 0])) * M * ss(h.eye - .02, h.eye + .02, h.p[:, 1])
        def f(x, t, rt): return unit(rt - (h.c + [0, -.02, 0])) * [.2, 1, 1] * (1 - .6 * t) + np.array([0, -.1, -.9]) * (.25 + .8 * t)
        L = lambda i: .085 * H * (1 - .45 * ss(h.eye + .06, h.eye - .02, h.p[i][:, 1])) * r.uniform(.8, 1.1, len(i)); return [layer(230, L, f, .020, (0, 1, 2, 3), 1, weight=c, segs=6, gap=.0, lift=.85, stiff=.35, roll=1.2), layer(120, lambda i: L(i) * 1.1, f, .015, (3, 4, 5), 2, weight=c, segs=6, gap=.0, lift=.9, stiff=.3, roll=1.4, wave=.12)]
    raise KeyError(name)


def beard(name, h, lod):
    r = np.random.default_rng(6); q = [1., .40, .15][lod]; ws = [1., 1.6, 2.5][lod]; H = h.H; p = h.p; mouth, F = races.beard_marks(h.v); m = races.beard_field(p, h.v); u = (p - mouth) / F; ax, y, s = np.abs(u[:, 0]), u[:, 1], -u[:, 2]
    tz = ss(.003, .006, y) * ss(.036, .030, ax) * ss(.036, .028, s); chin = ss(-.004, -.016, y) * ss(.050, .036, s) * ss(.034, .024, ax)
    zone = {'goatee': m * np.maximum(chin, np.maximum(tz, ss(.020, .025, ax) * ss(.036, .031, ax) * ss(.036, .028, s))), 'moustache': m * tz}.get(name, m); ed = ss(.15, .85, zone)
    def rel(a): v = (a - mouth) / F; return np.abs(v[:, 0]), v[:, 1], -v[:, 2]
    def tache(a): ax, y, s = rel(a); return (y > .0045) & (ax < .036) & (s < .036)
    def f(x, t, rt):
        sg = np.sign(rt[:, 0] + 1e-6); mo = tache(rt); ax, y, s = rel(rt); d = np.stack([sg * .12 * (1 - t) - rt[:, 0] / F * 7 * t, np.full(len(x), -1.), .30 * ss(.06, .0, s) - .10 + (-.35 * t if name == 'long' else 0) * np.ones(len(x))], 1); d[mo] = np.stack([sg * (.30 + .75 * ss(0, .016, ax) - .55 * t), np.full(len(x), -.62 - .9 * t), np.full(len(x), .10 - .35 * t)], 1)[mo]; return d
    ln = {'short': .0135, 'full': .046, 'long': .175, 'goatee': .036, 'moustache': .024, 'braided': .070}[name] * F
    def L(i): a = h.p[i]; ax, y, s = rel(a); c = ss(.012, -.020, y) * ss(.075, .020, s); mo = tache(a); return np.where(mo, np.minimum(ln, .017 * F * (1 + .5 * ss(.012, .03, ax)) * (1.25 if name in ('long', 'braided', 'moustache') else 1)), ln * (.26 + .74 * c if ln > .02 else .8 + .2 * c)) * r.uniform(.75, 1.15, len(i)) * (.45 + .55 * ed[i])
    def layer(n, w, st, seed, segs, **k): idx = h.roots(zone, max(10, int(n * q)), seed, gap=.0011 * F); P = grow(h, idx, L(idx), f, steps=segs, seed=seed, clothes=.012, **k); c = cards(h, P, np.where(tache(h.p[idx]), .0065, w) * F * (.55 + .45 * ed[idx]), st, seed, segs=max(2, int(segs * [1, .7, .5][lod])), scale=ws, taper=(.9, 1., .6), roll=.3); c['root'] = h.near[idx]; return c
    n = {'goatee': .42, 'moustache': .26, 'short': 1.15}.get(name, 1.); sg = 2 if ln < .02 else 3 if ln < .08 else 5; w = {'short': .0062, 'long': .0125, 'full': .0095, 'braided': .0095}.get(name, .0075)
    ms = [layer(int(520 * n), w * 1.04, (0, 1, 2, 3, 4), 1, sg, gap=.0022 * F, lift=.22 if name == 'short' else .30, stiff=.5)]; ot = [layer(int(430 * n), w * .9, (3, 4, 5), 2, sg, gap=.0055 * F if name != 'short' else .0035 * F, lift=.32 if name == 'short' else .45, stiff=.45, wave=.10), layer(int(150 * n), w * .8, (5, 6), 3, sg, gap=.007 * F, lift=.42, stiff=.4, wave=.22)]
    for m_ in ot: m_['soft'] = True
    ms += ot
    if name != 'short': ms.append(layer(int(230 * n), .0062, (4, 5, 6), 4, 3, gap=.002 * F, lift=.25, stiff=.5) if name != 'moustache' else layer(60, .005, (4, 5), 4, 3, gap=.003 * F, lift=.3, stiff=.5))
    if name == 'braided':
        cv = h.v[:G.NB]; cz = cv[(np.abs(cv[:, 0]) < .01) & (np.abs(cv[:, 1] - (mouth[1] - .035 * H)) < .01 * H)][:, 2].max(); near_id = int(np.linalg.norm(cv - [0, mouth[1] - .035 * H, cz], axis=1).argmin())
        for x0, l, w in ((0, .20, 1.), (.030, .13, .75), (-.030, .13, .75)):
            a = np.array([x0 * H, mouth[1] - .055 * H, cz - .004 - abs(x0) * .5]); bs = braid([a, a + np.array([0, -.3 * l, .010]) * H, a + np.array([0, -.65 * l, .016]) * H, a + np.array([0, -l, .010]) * H], .0125 * w * H, .008 * w * H, 3.6 * l / .2, nu=[6, 5, 4][lod], n=[28, 16, 10][lod])
            for x in bs: x['root'] = np.array([near_id])
            ms += bs
    return ms


def skin_to(h, m):
    n = len(m['position']); nk = h.body.J['neck_01'][1]; a = ss(nk - .05 * h.H, nk + .05 * h.H, m['position'][:, 1]); w = np.zeros((n, 4), np.float32); w[:, 0] = a; w[:, 1] = (1 - a) * .35; w[:, 2] = (1 - a) * .65; m['joints'] = np.tile(np.array([B['head'], B['neck_01'], B['spine_03'], 0], np.uint8), (n, 1)); m['weights'] = w; return m


HAIR = ['crop', 'parted', 'swept', 'shoulder', 'long', 'bob', 'topknot', 'ponytail', 'braid']
BEARD = ['short', 'full', 'long', 'goatee', 'moustache', 'braided']
M_HAIR = ['none', 'crop', 'parted', 'swept', 'shoulder', 'topknot']; F_HAIR = ['none', 'bob', 'long', 'ponytail', 'braid', 'shoulder']


def affine(src, dst):
    """3x4 map between two skulls"""
    W = races.weights()[:G.NB, B['head']]; fz = races.face_mask()[:G.NB]; i = np.nonzero((W > .9) & (fz < .3))[0]; i = i[src[i, 1] > S.eye_y(G.Body(src)) - .01]; A = np.concatenate([src[i], np.ones((len(i), 1))], 1); M = np.linalg.lstsq(A, dst[i], rcond=None)[0].T; M[0, 1:] = 0; M[1:, 0] = 0; return M.round(5).ravel().tolist()


def pack(p, o): r = subprocess.run(['node', HERE + '/pack.mjs', p, o], capture_output=True, text=True); print((r.stdout.strip().splitlines() or [r.stderr[-400:]])[-1], flush=True)


def main():
    a = sys.argv[1:]; os.makedirs(OUT + '/hair', exist_ok=True); texture(); ref = Head(); rf = OUT + '/rigs.json'; rigs = json.load(open(rf))
    for k in rigs: rigs[k]['hair'] = affine(ref.v, races.build(*k.split('_')))
    json.dump(rigs, open(rf, 'w'), separators=(',', ':'))
    for n in ([x for x in a if x in HAIR] if a else HAIR):
        w = Writer()
        for l in range(3):
            ms = style(n, ref, l); w.add(f'hair_LOD{l}', skin_to(ref, join([m for m in ms if not m.get('only')])))
            if l == 0: w.add('soft_LOD0', skin_to(ref, join([m for m in ms if m.get('soft')])))
        w.save(f'{RAW}/{n}.glb'); pack(f'{RAW}/{n}.glb', f'{OUT}/hair/{n}.glb')
    bs = [x[6:] for x in a if x.startswith('beard-')] if a else BEARD; keys = [x for x in a if x.endswith('_m')] or [k for k in rigs if k.endswith('_m')]
    for k in keys if bs else []:
        race = k.split('_')[0]; heads = [Head(race, 'm', f) for f in range(4)]
        for n in bs:
            w = Writer()
            for f, h in enumerate(heads):
                jaw = races.build(race, 'm', f, (('jawOpen', .75),)) - h.v
                for l in range(3):
                    ms = beard(n, h, l); m = skin_to(h, join(ms)); m['weights'][:] = [1, 0, 0, 0]
                    if l == 0: m['morphs'] = dict(jaw=np.concatenate([jaw[x['root'][np.minimum(x['card'], len(x['root']) - 1)]] for x in ms]))
                    w.add(f'{k}_{f}_LOD{l}', m)
                    if l == 0: so = [x for x in ms if x.get('soft')]; q_ = skin_to(h, join(so)); q_['weights'][:] = [1, 0, 0, 0]; q_['morphs'] = dict(jaw=np.concatenate([jaw[x['root'][np.minimum(x['card'], len(x['root']) - 1)]] for x in so])); w.add(f'{k}_{f}_soft_LOD0', q_)
            w.save(f'{RAW}/beard_{n}_{k}.glb'); pack(f'{RAW}/beard_{n}_{k}.glb', f'{OUT}/hair/beard_{n}_{k}.glb')
    have = lambda l, f: [x for x in l if x in ('none', 'stubble') or os.path.exists(f(x))]; hf = lambda x: f'{OUT}/hair/{x}.glb'; bf = lambda x: f'{OUT}/hair/beard_{x}_human_m.glb'
    json.dump(dict(hair=dict(m=have(M_HAIR, hf), f=have(F_HAIR, hf)), beards=dict(m=have(['none', 'stubble', 'short', 'full', 'long', 'goatee', 'moustache', 'braided'], bf), f=['none'])), open(OUT + '/hair/index.json', 'w')); subprocess.run([sys.executable, HERE + '/build_manifest.py'])


if __name__ == '__main__': main()
