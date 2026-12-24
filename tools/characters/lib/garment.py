"""Garment geometry: lofted cloth grids around a body, a small position based cloth solver, RBF refitting and skin weights.

All garments are regular (row, column) grids. Rows run from the top to the hem, columns around the limb. That makes UVs,
trims, normal maps and LODs exact and cheap. Units: metres, Y up, facing +Z.
"""
import functools
import numpy as np
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter1d, zoom, map_coordinates
import bpy  # makes mathutils importable
from mathutils.bvhtree import BVHTree
import mh, races
from races import BONES
from memo import memo

B = {b: i for i, b in enumerate(BONES)}
NB = 13380


class Body:
    def __init__(self, v):
        self.v = v
        self.f = mh.base()['faces']; self.t = mh.tri(self.f)
        self.n = mh.vnormals(v[:NB], self.f)
        self.W = races.weights()[:NB]
        h, t = races.heads_tails(v)
        self.J = {b: h[i] for b, i in B.items()}; self.T = {b: t[i] for b, i in B.items()}
        self.height = v[:NB, 1].max()

    def memo_key(self): return self.v[::7]

    def bvh(self, faces, v=None):
        v = self.v if v is None else v
        return BVHTree.FromPolygons([tuple(p) for p in v[:NB]], [tuple(map(int, q)) for q in faces])

    @functools.cached_property
    def region(self):
        """dominant bone per vertex"""
        return self.W.argmax(1)

    def faces_of(self, bones, thr=.5):
        w = self.W[:, [B[b] for b in bones]].sum(1)
        return self.f[(w[self.f] > thr).all(1)]

    @functools.cached_property
    def torso_v(self):
        """vertices with the arms cut off at the shoulder and the head left in place"""
        v = self.v[:NB].copy()
        for s in 'lr':
            a, b = self.J['upperarm_' + s], self.J['lowerarm_' + s]; d = (b - a) / np.linalg.norm(b - a)
            w = self.W[:, [i for n, i in B.items() if n.endswith('_' + s) and n.split('_')[0] in ('upperarm', 'lowerarm', 'hand', 'thumb', 'index', 'middle', 'ring', 'pinky')]].sum(1)
            t = (v - a) @ d; lim = .035 * self.height / 1.8
            cut = (t > lim) & (w > .3)
            v[cut] -= np.outer(t[cut] - lim, d)
            # flatten towards the stump centre so the cap is closed and convex
        return v

    @functools.cached_property
    def torso_bvh(self): return self.bvh(self.f, self.torso_v)

    @functools.cached_property
    def samples(self):
        return surface_samples(self.v[:NB], self.t, .006, self.n)

    @functools.cached_property
    def tree(self): return cKDTree(self.samples[0])

    def nearest_weights(self, P, k=6):
        """Smooth nearest-surface skin weights for arbitrary points"""
        d, i = self.tree.query(P.reshape(-1, 3), k=k, workers=3)
        w = 1 / (d + .004) ** 2; w /= w.sum(1, keepdims=True)
        tri, bc = self.samples[2][i], self.samples[3][i]           # (n,k), (n,k,3)
        ww = (self.W[self.t[tri]] * bc[..., None]).sum(2)
        return (ww * w[..., None]).sum(1)


def surface_samples(v, t, step, n=None, seed=1):
    a, b, c = v[t[:, 0]], v[t[:, 1]], v[t[:, 2]]
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2
    cnt = np.maximum(1, np.ceil(area / step ** 2)).astype(int)
    idx = np.repeat(np.arange(len(t)), cnt); r = np.random.default_rng(seed).random((len(idx), 2))
    s = np.sqrt(r[:, 0]); bc = np.stack([1 - s, s * (1 - r[:, 1]), s * r[:, 1]], 1)
    p = a[idx] * bc[:, :1] + b[idx] * bc[:, 1:2] + c[idx] * bc[:, 2:]
    if n is None:
        fn = np.cross(b - a, c - a); fn /= np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-12); nn = fn[idx]
    else:
        nn = (n[t[idx]] * bc[..., None]).sum(1); nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-12)
    return p, nn, idx, bc


class Sdf:
    """Approximate signed distance on a voxel grid, from surface samples with normals"""
    def __init__(self, samples, pad=.12, h=.012, lo=None, hi=None):
        p = np.concatenate([s[0] for s in samples]); n = np.concatenate([s[1] for s in samples])
        lo = p.min(0) - pad if lo is None else np.asarray(lo, float); hi = p.max(0) + pad if hi is None else np.asarray(hi, float)
        self.lo, self.h = lo, h; self.dim = np.ceil((hi - lo) / h).astype(int) + 1
        g = np.stack(np.meshgrid(*[lo[i] + np.arange(self.dim[i]) * h for i in range(3)], indexing='ij'), -1).reshape(-1, 3)
        d, i = cKDTree(p).query(g, k=4, workers=3)
        dd = ((g[:, None] - p[i]) * n[i]).sum(-1).mean(1)
        sd = np.where(dd >= 0, 1, -1) * d[:, 0]
        self.g = sd.reshape(self.dim); self.grad = np.stack(np.gradient(self.g, h), -1)

    def memo_key(self): return (self.g[::2, ::2, ::2], self.lo, self.h)

    def __call__(self, P):
        c = ((P - self.lo) / self.h).reshape(-1, 3).T
        d = map_coordinates(self.g, c, order=1, mode='nearest')
        n = np.stack([map_coordinates(self.grad[..., k], c, order=1, mode='nearest') for k in range(3)], -1)
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6)
        return d.reshape(P.shape[:-1]), n.reshape(P.shape)


def grid_samples(P, closed, flip=False):
    n = grid_normals(P, closed)
    return P.reshape(-1, 3), (-n if flip else n).reshape(-1, 3)


def grid_normals(P, closed):
    du = np.roll(P, -1, 1) - np.roll(P, 1, 1) if closed else np.gradient(P, axis=1)
    dv = np.gradient(P, axis=0)
    n = np.cross(dv, du); n /= np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-12)
    return n


def ray_out(bvh, o, d, far=1.5):
    """Distance from o to the outermost surface along d"""
    from mathutils import Vector
    o = Vector(o); d = Vector(d)
    hit = bvh.ray_cast(o + d * far, -d, far)
    return far - hit[3] if hit[0] is not None else 0.0


def circ(n, start=np.pi):
    """n angles; column 0 is at the back, turning towards the character's left (+X)"""
    return start + np.arange(n) / n * 2 * np.pi


@memo
def loft_torso(body, y_bottom, nu=96, nv=100, neck=62, offset=.012, smooth=(2, 3), bottom_scale=None, ease=0.0):
    """Tube from the neck over the shoulders and down to y_bottom. Column 0 at the back, front at nu/2."""
    J = body.J; H = body.height / 1.8
    c = (J['spine_03'] + J['neck_01']) / 2; cy = c[1] - .06 * H; bvh = body.torso_bvh
    # rows: elevation sweep then downward sweep
    el = np.linspace(np.radians(neck), 0, 60); ys = np.linspace(cy, y_bottom, 120)[1:]
    axis = lambda y: np.array([0, y, np.interp(y, [J['pelvis'][1] - .5 * H, J['pelvis'][1], J['spine_02'][1], cy], [J['pelvis'][2] + .0, J['pelvis'][2] + .01, J['spine_02'][2] + .02, c[2] + .015])])
    th = circ(nu); rows = []
    for e in el:
        o = axis(cy); rows.append([o + d * ray_out(bvh, o, d) for d in np.stack([np.sin(th) * np.cos(e), np.full(nu, np.sin(e)), np.cos(th) * np.cos(e)], 1)])
    for y in ys:
        o = axis(y); rows.append([o + d * ray_out(bvh, o, d) for d in np.stack([np.sin(th), np.zeros(nu), np.cos(th)], 1)])
    P = np.array(rows)
    O = np.array([axis(cy)] * len(el) + [axis(y) for y in ys])[:, None]
    R = np.linalg.norm(P - O, axis=-1); D = (P - O) / np.maximum(R, 1e-6)[..., None]
    for _ in range(2):
        S = gaussian_filter1d(gaussian_filter1d(R, smooth[0], axis=1, mode='wrap'), smooth[1], axis=0, mode='nearest')
        R = np.maximum(S, R * .6 + S * .4)
    P = O + D * (R + offset)[..., None]
    return resample_rows(P, nv)


def resample_rows(P, nv, power=1.0):
    """Even arc length per column"""
    out = np.zeros((nv, P.shape[1], 3)); t = np.linspace(0, 1, nv) ** power
    for j in range(P.shape[1]):
        s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P[:, j], axis=0), axis=1))]); s /= s[-1]
        for k in range(3): out[:, j, k] = np.interp(t, s, P[:, j, k])
    return out


def spline(pts, n):
    """Catmull-Rom through pts, arc length parametrised"""
    p = np.asarray(pts, float); p = np.concatenate([[2 * p[0] - p[1]], p, [2 * p[-1] - p[-2]]]); out = []
    for i in range(1, len(p) - 2):
        for t in np.linspace(0, 1, 40, endpoint=False):
            a, b, c, d = p[i - 1], p[i], p[i + 1], p[i + 2]
            out.append(.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t ** 3))
    out.append(p[-2]); out = np.array(out)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(out, axis=0), axis=1))]); s /= s[-1]
    q = np.linspace(0, 1, n) if np.isscalar(n) else np.asarray(n)
    return np.stack([np.interp(q, s, out[:, k]) for k in range(3)], 1)


def frames(path, ref):
    """Tangent and two normals per point; first normal follows `ref` as closely as possible"""
    t = np.gradient(path, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True)
    ref = np.broadcast_to(np.asarray(ref, float), path.shape)
    a = ref - (ref * t).sum(1, keepdims=True) * t; a /= np.linalg.norm(a, axis=1, keepdims=True)
    b = np.cross(t, a)
    return t, a, b


def loft_path(bvh, path, ref, nu=40, offset=.008, smooth=(1.5, 2), minr=.01, far=.4, hull=True):
    """Tube around a path (limb). Column 0 is at -ref (back), turning so the outside is +normal."""
    t, a, b = frames(path, ref); th = np.arange(nu) / nu * 2 * np.pi
    R = np.zeros((len(path), nu)); D = np.zeros((len(path), nu, 3))
    for i, p in enumerate(path):
        D[i] = -np.cos(th)[:, None] * a[i] + np.sin(th)[:, None] * b[i]
        for j in range(nu): R[i, j] = ray_out(bvh, p, D[i, j], far)
    for i in range(1, len(path)):                                     # holes take the neighbour's radius
        R[i] = np.where(R[i] <= 1e-4, R[i - 1], R[i])
    R = np.maximum(R, minr)
    S = gaussian_filter1d(gaussian_filter1d(R, smooth[0], axis=1, mode='wrap'), smooth[1], axis=0, mode='nearest')
    R = np.maximum(S, .5 * S + .5 * R) if hull else S
    P = path[:, None] + D * (R + offset)[..., None]
    if (np.cross(b[0], a[0]) @ t[0]) > 0 and False: P = P[:, ::-1]
    return P


@memo
def cloth(P0, closed, pin, sdf, rest=None, stretch_u=None, steps=200, iters=10, g=9.0, thick=.006, friction=.4, bend=.15, dt=1 / 60, damping=.985, bias=None, seed=3, noise=.0015):
    """Position based cloth on a grid. pin: bool or 0..1 per vertex. rest: grid whose edge lengths are the rest lengths.
    stretch_u: per row (or per vertex) factor on the horizontal rest lengths: > 1 adds fabric and makes folds."""
    X = P0.copy(); nv, nu = X.shape[:2]; rest = P0 if rest is None else rest
    X += np.random.default_rng(seed).normal(0, noise, X.shape) * (1 - np.asarray(pin, float))[..., None]
    pin = np.asarray(pin, float); w = 1 - pin; V = np.zeros_like(X); X0 = P0.copy()
    fams = []
    def fam(di, dj, k, colour_axis):
        i = np.arange(nv)[:, None]; j = np.arange(nu)[None]
        ii, jj = np.broadcast_arrays(i, j); i2 = ii + di; j2 = jj + dj
        ok = (i2 >= 0) & (i2 < nv); ok = ok & ((j2 >= 0) & (j2 < nu) if not closed else True); j2 = j2 % nu
        a = (ii * nu + jj)[ok]; b = (np.clip(i2, 0, nv - 1) * nu + j2)[ok]
        L = np.linalg.norm(rest.reshape(-1, 3)[a] - rest.reshape(-1, 3)[b], axis=1)
        if stretch_u is not None:
            su = np.broadcast_to(np.asarray(stretch_u, float).reshape(nv, -1), (nv, nu)).ravel()
            f = (su[a] + su[b]) / 2
            if di == 0: L = L * f
            elif dj != 0:
                lu = np.linalg.norm(rest.reshape(-1, 3)[a] - rest.reshape(-1, 3)[np.clip((b - di * nu), 0, nu * nv - 1)], axis=1); L = np.sqrt(L ** 2 + lu ** 2 * (f ** 2 - 1))
        step = abs(dj) if colour_axis == 'u' else abs(di)
        c = ((jj if colour_axis == 'u' else ii)[ok] // max(step, 1)) % 2
        if closed and colour_axis == 'u' and (nu // max(step, 1)) % 2: c = np.where(jj[ok] >= nu - step, 2, c)
        for q in np.unique(c):
            m = c == q; wa, wb = w.ravel()[a[m]], w.ravel()[b[m]]; s = wa + wb
            keep = s > 0
            fams.append((a[m][keep], b[m][keep], L[m][keep], (wa[keep] / s[keep])[:, None], (wb[keep] / s[keep])[:, None], k))
    fam(0, 1, 1., 'u'); fam(1, 0, 1., 'v'); fam(1, 1, .5, 'v'); fam(1, -1, .5, 'v'); fam(0, 2, bend, 'u'); fam(2, 0, bend, 'v')
    flat = X.reshape(-1, 3)
    for s in range(steps):
        prev = flat.copy()
        Vf = V.reshape(-1, 3) * damping; Vf[:, 1] -= g * dt
        flat += Vf * dt * w.ravel()[:, None]
        for it in range(iters):
            for a, b, L, wa, wb, k in fams:
                d = flat[b] - flat[a]; l = np.linalg.norm(d, axis=1)
                corr = (k * (l - L) / np.maximum(l, 1e-9))[:, None] * d
                flat[a] += corr * wa; flat[b] -= corr * wb
            if it % 3 == 2 or it == iters - 1:
                if sdf is not None:
                    dist, n = sdf(flat); pen = np.maximum(0, thick - dist) * (w.ravel() > 0)
                    flat += n * pen[:, None]
                if bias is not None: bias(flat.reshape(nv, nu, 3))
        dv = flat - prev
        if sdf is not None:
            m = pen > 0
            if m.any():
                nn = n[m]; vn = (dv[m] * nn).sum(1, keepdims=True) * nn; dv[m] = vn + (dv[m] - vn) * (1 - friction)
        V = (dv / dt).reshape(nv, nu, 3)
        sp = np.linalg.norm(V, axis=-1, keepdims=True); V *= np.minimum(1, 3.0 / np.maximum(sp, 1e-6))
    return flat.reshape(nv, nu, 3)


def upsample(P, nv, nu, closed, order=3):
    """Smooth resize of a grid (closed grids wrap)"""
    if closed:
        pad = 4; Q = np.concatenate([P[:, -pad:], P, P[:, :pad]], 1)
        x = np.arange(nu) / nu * P.shape[1] + pad
    else:
        Q = P; x = np.linspace(0, P.shape[1] - 1, nu)
    y = np.linspace(0, P.shape[0] - 1, nv); c = np.stack(np.meshgrid(y, x, indexing='ij'))
    return np.stack([map_coordinates(Q[..., k], c, order=order, mode='nearest') for k in range(P.shape[2])], -1)


def smooth_grid(P, su, sv, closed):
    P = gaussian_filter1d(P, su, axis=1, mode='wrap' if closed else 'nearest') if su else P
    return gaussian_filter1d(P, sv, axis=0, mode='nearest') if sv else P


class Warp:
    """Smooth space warp that carries garments from the reference body to another body (RBF, linear kernel)."""
    def __init__(self, src, dst, n=1500):
        idx = fps(src[:18722], n); a, b = src[idx], dst[idx]
        self.c = a; K = np.linalg.norm(a[:, None] - a[None], axis=-1) + np.eye(n) * -1e-4
        A = np.zeros((n + 4, n + 4)); A[:n, :n] = K; A[:n, n] = 1; A[:n, n + 1:] = a; A[n:, :n] = A[:n, n:].T
        self.w = np.linalg.solve(A, np.concatenate([b - a, np.zeros((4, 3))]))

    def __call__(self, P):
        s = P.shape; P = P.reshape(-1, 3); out = np.zeros_like(P)
        for i in range(0, len(P), 4000):
            q = P[i:i + 4000]; K = np.linalg.norm(q[:, None] - self.c[None], axis=-1)
            out[i:i + 4000] = q + K @ self.w[:-4] + self.w[-4] + q @ self.w[-3:]
        return out.reshape(s)


@functools.lru_cache(None)
def _fps(n):
    v = mh.base()['v'][:18722]; nb = 13380
    ids = np.concatenate([np.arange(nb), np.arange(15328, 18002)])       # body and tights
    p = v[ids]; sel = [0]; d = np.linalg.norm(p - p[0], axis=1)
    for _ in range(n - 1):
        i = int(d.argmax()); sel.append(i); d = np.minimum(d, np.linalg.norm(p - p[i], axis=1))
    return ids[sel]


def fps(v, n): return _fps(n)


def push_out(P, sdf, gap, it=3):
    for _ in range(it):
        d, n = sdf(P); P = P + n * np.maximum(0, gap - d)[..., None]
    return P


# ------------------------------------------------------------------ reusable garment shapes
def hull_radius(R, th):
    """Convex envelope of a polar curve"""
    p = np.stack([np.sin(th) * R, np.cos(th) * R], 1); ph = np.linspace(0, 2 * np.pi, 180, endpoint=False); n = np.stack([np.sin(ph), np.cos(ph)], 1)
    h = (p @ n.T).max(0); c = np.cos(th[:, None] - ph[None]); q = np.where(c > .05, h[None] / np.maximum(c, .05), 9)
    return q.min(1)


@memo
def body_tube(body, y_top, y_bottom, nu, nv, offset=.02, flare=0., hull=True, smooth=3, cx=None, power=1.):
    """Simple horizontal ring tube (skirts, waist pieces). flare: extra radius at the bottom in metres."""
    th = circ(nu); ys = np.linspace(y_top, y_bottom, nv); J = body.J; H = body.height / 1.8; P = []
    for i, y in enumerate(ys):
        z = np.interp(y, [J['pelvis'][1] - .5 * H, J['pelvis'][1], J['spine_02'][1], J['spine_03'][1] + .1], [J['pelvis'][2], J['pelvis'][2] + .01, J['spine_02'][2] + .02, J['spine_03'][2] + .03])
        o = np.array([0, y, z]); D = np.stack([np.sin(th), np.zeros(nu), np.cos(th)], 1)
        R = np.array([ray_out(body.torso_bvh, o, d) for d in D])
        R = hull_radius(np.where(R > .001, R, .05), th) if hull else R
        P.append((o, R))
    R = np.array([r for _, r in P]); R = gaussian_filter1d(gaussian_filter1d(R, smooth, axis=0, mode='nearest'), 1.5, axis=1, mode='wrap')
    t = np.linspace(0, 1, nv)[:, None]
    R = R + offset + flare * t ** power
    O = np.array([o for o, _ in P])[:, None]; D = np.stack([np.sin(th), np.zeros(nu), np.cos(th)], 1)[None]
    return O + D * R[..., None]


def arm_path(body, side, t0, t1, n, wrist_out=0.):
    """Points along shoulder, elbow, wrist, fingers. t: 0 shoulder, 1 elbow, 2 wrist, 3 knuckles"""
    J = body.J; s = '_' + side
    k = np.array([J['upperarm' + s] * 2 - (J['upperarm' + s] * .55 + J['clavicle' + s] * .45) * 1. - (J['upperarm' + s] - (J['upperarm' + s] * .55 + J['clavicle' + s] * .45)) * 0, J['upperarm' + s], J['lowerarm' + s], J['hand' + s], J['middle_01' + s]])
    k[0] = J['upperarm' + s] + (J['upperarm' + s] - J['lowerarm' + s]) * .25
    P = spline(k, 400); 
    # map t to arc positions of the knots
    kt = [np.linalg.norm(P - q, axis=1).argmin() / 399 for q in k]
    q = np.interp(np.linspace(t0, t1, n), [-.25, 0, 1, 2, 3], kt)
    return np.stack([np.interp(q, np.linspace(0, 1, 400), P[:, i]) for i in range(3)], 1)


def leg_path(body, side, t0, t1, n):
    """t: 0 hip, 1 knee, 2 ankle"""
    J = body.J; s = '_' + side; k = [J['thigh' + s], J['calf' + s], J['foot' + s]]
    P = spline(k, 400); kt = [np.linalg.norm(P - q, axis=1).argmin() / 399 for q in k]
    q = np.interp(np.linspace(t0, t1, n), [0, 1, 2], kt)
    return np.stack([np.interp(q, np.linspace(0, 1, 400), P[:, i]) for i in range(3)], 1)


ARM = lambda s: [b + '_' + s for b in ('upperarm', 'lowerarm', 'hand', 'thumb_01', 'thumb_02', 'thumb_03', 'index_01', 'index_02', 'index_03', 'middle_01', 'middle_02', 'middle_03', 'ring_01', 'ring_02', 'ring_03', 'pinky_01', 'pinky_02', 'pinky_03')]
LEG = lambda s: [b + '_' + s for b in ('thigh', 'calf', 'foot', 'ball')]


@memo
def sleeve(body, side, t0=0., t1=2., nu=64, nv=64, offset=.012, flare=None):
    """Tube along the arm, column 0 below/inside. flare: function t -> extra radius"""
    path = arm_path(body, side, t0, t1, nv); bv = body.bvh(body.faces_of(ARM(side), .35))
    P = loft_path(bv, path, (0, 1, 0), nu, offset, smooth=(3, 3), far=.25)
    if flare is not None:
        t = np.linspace(t0, t1, nv); c = path[:, None]; d = P - c; r = np.linalg.norm(d, axis=-1, keepdims=True); P = P + d / r * np.array([flare(q) for q in t])[:, None, None]
    return P
