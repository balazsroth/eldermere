"""Turns painted garment grids into an atlas plus game meshes for every body."""
import numpy as np, os, json, time
from dataclasses import dataclass, field
from typing import Any, Callable, Optional
from scipy.ndimage import gaussian_filter, gaussian_filter1d
from PIL import Image
import garment as G, texkit, races, mh, skel
from texkit import Canvas
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

DENS = 620.


@dataclass
class Part:
    name: str
    P: Any                                  # (nv, nu, 3) detailed grid on the reference body
    closed: bool = True
    low: tuple = (24, 32)                   # rows, columns of LOD0
    paint: Optional[Callable] = None        # paint(canvas)
    weights: Any = 'body'                   # 'body', a bone name (rigid), dict(bone: w), or an (nv, nu, nb) array
    chain: Any = None                       # Chain set that owns the lower part, with row where it starts
    hem: tuple = ('bottom',)                # edges that get a visible thickness
    thick: float = .004
    dens: float = 1.                        # texture density factor
    size: Optional[tuple] = None            # (height, width) in metres
    mirror: bool = False                    # also emit a copy mirrored to the right side
    rigid: bool = False                     # keep the shape when refitting (buckles, horns, plates)
    fit: float = 0.                         # keep at least this far outside the body after refitting
    flip: bool = False                      # reverse winding
    share: Optional[str] = None             # use the atlas rectangle of another part
    ao: bool = True
    lod2: bool = True                       # keep in the far LOD
    blur: tuple = (2., 2.)                  # skin weight smoothing (rows, cols) on the detailed grid
    folds: float = 1.                       # strength of the baked drape normals
    allow: Any = None                       # restrict body weights to these bones
    lowsmooth: float = .5
    emissive: Any = None
    flat: bool = False                      # faceted shading (crystals, bevels)
    ridge: float = 1.                       # worn, lighter fold ridges and darker valleys


@dataclass
class Chain:
    """Bone chains hanging from a parent. joints: (nchains, nseg + 1, 3)"""
    name: str
    parent: str
    joints: Any
    closed: bool = True
    stiff: float = .25
    radius: float = .02
    collide: str = 'legs'
    dev: float = .32
    segs: int = 0

    def __post_init__(s): s.segs = s.joints.shape[1] - 1

    def bones(s): return [f'{s.name}_{c}_{k}' for c in range(s.joints.shape[0]) for k in range(s.segs)]


def pack(sizes, S):
    """Skyline packing, returns positions or None"""
    order = sorted(range(len(sizes)), key=lambda i: -sizes[i][0]); sky = [(0, 0, S)]; pos = [None] * len(sizes)
    for i in order:
        h, w = sizes[i]; best = None
        for k in range(len(sky)):
            x = sky[k][0]
            if x + w > S: continue
            y = 0; j = k; rem = w
            while rem > 0:
                y = max(y, sky[j][1]); rem -= sky[j][2]; j += 1
            if y + h <= S and (best is None or (y + h, x) < best[:2]): best = (y + h, x, y)
        if best is None: return None
        _, x, y = best; pos[i] = (y, x); new = []; 
        for a, b, c in sky:
            if a + c <= x or a >= x + w: new.append((a, b, c)); continue
            if a < x: new.append((a, b, x - a))
            if a + c > x + w: new.append((x + w, b, a + c - x - w))
        new.append((x, y + h, w)); new.sort(); sky = new
    return pos


def low_index(n, m, closed):
    if closed: return np.concatenate([np.round(np.arange(m) * n / m).astype(int) % n, [0]])
    return np.round(np.linspace(0, n - 1, m)).astype(int)


def part_size(P, closed):
    du = np.linalg.norm(np.diff(np.concatenate([P, P[:, :1]], 1) if closed else P, axis=1), axis=-1).sum(1); dv = np.linalg.norm(np.diff(P, axis=0), axis=-1).sum(0)
    return float(np.percentile(dv, 60)), float(np.percentile(du, 75))


def drape_normals(p, th, tw):
    """Tangent space normals of the detailed grid relative to the LOD0 surface"""
    P = p.P; nv, nu = P.shape[:2]; c = p.closed
    ri = low_index(nv, p.low[0], False); ci = low_index(nu, p.low[1], c); L = low_positions(p)
    Nh = G.grid_normals(P, c); hi = G.upsample(Nh, th, tw, c, 1)
    LL = L[:, :-1] if c else L
    Nl = G.grid_normals(LL, c); Tl = (np.roll(LL, -1, 1) - np.roll(LL, 1, 1)) if c else np.gradient(LL, axis=1)
    def up(A):          # piecewise linear in row and column, matching the low mesh
        A2 = np.concatenate([A, A[:, :1]], 1) if c else A
        ry = np.interp(np.linspace(0, nv - 1, th), ri, np.arange(len(ri))); cidx = np.concatenate([ci[:-1], [nu]]) if c else ci
        rx = np.interp((np.arange(tw) + .5) / tw * nu if c else np.linspace(0, nu - 1, tw), cidx, np.arange(len(cidx)))
        from scipy.ndimage import map_coordinates
        cc = np.stack(np.meshgrid(ry, rx, indexing='ij')); return np.stack([map_coordinates(A2[..., k], cc, order=1, mode='nearest') for k in range(3)], -1)
    N, T = up(np.nan_to_num(Nl)), up(np.nan_to_num(Tl)); N /= np.maximum(np.linalg.norm(N, axis=-1, keepdims=True), 1e-9); T -= (T * N).sum(-1, keepdims=True) * N; T /= np.maximum(np.linalg.norm(T, axis=-1, keepdims=True), 1e-9)
    if p.flip: N, hi = -N, -hi
    Bt = np.cross(N, T)
    dv = up(np.gradient(LL, axis=0)); s = np.sign((Bt * dv).sum(-1, keepdims=True)); Bt = -Bt * s        # up in the image
    hi /= np.maximum(np.linalg.norm(hi, axis=-1, keepdims=True), 1e-9)
    n = np.stack([(hi * T).sum(-1), (hi * Bt).sum(-1), (hi * N).sum(-1)], -1); n[..., 2] = np.maximum(n[..., 2], .15); n[..., :2] *= p.folds
    return n / np.linalg.norm(n, axis=-1, keepdims=True)


def ridges(p, h, w):
    """Signed bend of the drape: 1 on sharp ridges, -1 in deep valleys"""
    P = p.P; m = 'wrap' if p.closed else 'nearest'; N = G.grid_normals(P, p.closed) * (-1 if p.flip else 1); c = P.mean((0, 1)); out = 0
    if (N * (P - c)).sum() < 0: N = -N
    for sg in (1.5, 4.): Q = gaussian_filter1d(gaussian_filter1d(P, sg, axis=1, mode=m), sg, axis=0, mode='nearest'); out = out + ((P - Q) * N).sum(-1) / (.0011 * sg)
    return G.upsample(np.tanh(out)[..., None], h, w, p.closed, 1)[..., 0]


def low_positions(p, scale=1):
    """LOD grid sampled from the lightly smoothed detailed grid"""
    lv, lu = max(2, int(round(p.low[0] / scale))), max(4 if p.closed else 2, int(round(p.low[1] / scale)))
    nv, nu = p.P.shape[:2]; f = p.lowsmooth
    Q = p.P.copy()
    if f and nu / lu > 1.5: Q = gaussian_filter1d(Q, nu / lu * f * .7, axis=1, mode='wrap' if p.closed else 'nearest')
    if f and nv / lv > 1.5:
        Q2 = gaussian_filter1d(Q, nv / lv * f * .7, axis=0, mode='nearest'); Q2[0] = Q[0]; Q2[-1] = Q[-1]; Q = Q2
    if not p.closed: Q[:, 0] = p.P[:, 0]; Q[:, -1] = p.P[:, -1]
    return Q[low_index(nv, lv, False)][:, low_index(nu, lu, p.closed)]


class Outfit:
    def __init__(s, name, body, atlas=2048):
        s.name, s.body, s.atlas = name, body, atlas; s.parts = []; s.chains = []; s.meta = {}

    def add(s, *a, **k):
        p = a[0] if isinstance(a[0], Part) else Part(*a, **k)
        if p.closed:          # normals of tubes and lathed pieces point away from their axis, whichever way the rows run
            N = G.grid_normals(p.P, True); d = p.P - p.P.mean(1, keepdims=True); q = (N * d).sum() / max(np.linalg.norm(d, axis=-1).sum(), 1e-9)
            if q < -.35: p.flip = not p.flip
        s.parts.append(p); return p

    def chain(s, c): s.chains.append(c); return c

    # -------------------------------------------------------------- textures
    def layout(s):
        own = [p for p in s.parts if p.share is None]
        for p in own:
            if p.size is None: p.size = part_size(p.P, p.closed)
        lo, hi = 50., 2400.
        def sizes(d): return [(max(10, int(np.ceil(p.size[0] * d * p.dens)) + 6), max(10, int(np.ceil(p.size[1] * d * p.dens)) + 6)) for p in own]
        for _ in range(16):
            mid = (lo + hi) / 2; r = pack(sizes(mid), s.atlas)
            if r is None: hi = mid
            else: lo = mid; best = r
        s.dens = lo; sz = sizes(lo)
        for p, (y, x), (h, w) in zip(own, best, sz): p.rect = (y + 3, x + 3, h - 6, w - 6)
        byname = {p.name: p for p in s.parts}
        for p in s.parts:
            if p.share: p.rect = byname[p.share].rect; p.size = byname[p.share].size

    def occluders(s, body=True):
        V, F, n = [], [], 0
        if body and s.body is not None: V.append(s.body.v[:G.NB]); F += [tuple(map(int, f)) for f in s.body.f]; n = G.NB
        for p in s.parts:
            for m in ([1, -1] if p.mirror else [1]):
                Q = p.P[np.unique(np.linspace(0, p.P.shape[0] - 1, min(p.P.shape[0], 48)).astype(int))][:, np.unique(np.linspace(0, p.P.shape[1] - 1, min(p.P.shape[1], 64)).astype(int))] * [m, 1, 1]
                a, b = Q.shape[:2]; V.append(Q.reshape(-1, 3))
                for i in range(a - 1):
                    for j in range(b if p.closed else b - 1): F.append((n + i * b + j, n + i * b + (j + 1) % b, n + (i + 1) * b + (j + 1) % b, n + (i + 1) * b + j))
                n += a * b
        return BVHTree.FromPolygons([tuple(q) for q in np.concatenate(V)], F)

    def ao(s, p, bvh, rays=36, dist=.22):
        P = p.P; a, b = min(P.shape[0], 40), min(P.shape[1], 48); ri = np.linspace(0, P.shape[0] - 1, a).astype(int); ci = np.linspace(0, P.shape[1] - 1, b).astype(int) if not p.closed else (np.arange(b) * P.shape[1] // b)
        N = G.grid_normals(P, p.closed)[ri][:, ci] * (-1 if p.flip else 1); Q = P[ri][:, ci]; r = np.random.default_rng(5); A = np.zeros((a, b))
        d = r.normal(size=(rays, 3)); d /= np.linalg.norm(d, axis=1, keepdims=True)
        for i in range(a):
            for j in range(b):
                n = N[i, j]; dd = d + n * 1.02; dd /= np.linalg.norm(dd, axis=1, keepdims=True); o = Vector(Q[i, j] + n * .006); h = 0.
                for q in dd:
                    t = bvh.ray_cast(o, Vector(q), dist)
                    if t[0] is not None: h += 1 - (t[3] / dist) ** .7 * .8
                A[i, j] = 1 - h / rays
        return G.upsample(A[..., None], 256, 256, p.closed, 1)[..., 0]

    def bake(s, out, quality=88, verbose=True, ss=2):
        """Paints every part and writes albedo, normal, arm and mask atlases"""
        s.layout(); S = s.atlas; t0 = time.time()
        alb = np.zeros((S, S, 3), np.float32); nor = np.zeros((S, S, 3), np.float32); nor[..., 2] = 1; arm = np.zeros((S, S, 3), np.float32); arm[..., 0] = 1; arm[..., 1] = .8; msk = np.zeros((S, S, 3), np.float32)
        filled = np.zeros((S, S), bool); bvh = s.occluders()
        for p in s.parts:
            if p.share: continue
            y, x, h, w = p.rect; c = Canvas(h * ss, w * ss, p.size[0], p.size[1], s.name + p.name)
            if p.paint: p.paint(c)
            rep = lambda a: a.repeat(ss, 0).repeat(ss, 1)
            n = c.normal(rep(drape_normals(p, h, w)) if p.folds else None)
            if p.folds and p.ridge: rg = np.clip(rep(ridges(p, h, w)), -1, 1) * p.ridge; c.col = np.clip(c.col * (1 + .30 * np.maximum(rg, 0) + .34 * np.minimum(rg, 0))[..., None], 0, 1)
            if ss > 1:
                red = lambda a: a.reshape(h, ss, w, ss, *a.shape[2:]).mean((1, 3)); n = red(n); n /= np.linalg.norm(n, axis=-1, keepdims=True)
                for q in ('col', 'rough', 'metal', 'dA', 'dB', 'emi', 'cav'): setattr(c, q, red(getattr(c, q)))
            ao = np.ones((h, w), np.float32)
            if p.ao:
                from scipy.ndimage import zoom, map_coordinates
                a = s.ao(p, bvh); a = map_coordinates(a, np.stack(np.meshgrid(np.linspace(0, 255, h), np.linspace(0, 255, w), indexing='ij')), order=1); ao = np.clip(.15 + a * .95, 0, 1)
            sl = (slice(y, y + h), slice(x, x + w))
            aof = np.clip(ao * c.cav, 0, 1)
            alb[sl] = np.clip(c.col * (.55 + .45 * aof[..., None]), 0, 1); nor[sl] = n; arm[sl] = np.stack([aof, np.clip(c.rough, .05, 1), np.clip(c.metal, 0, 1)], -1); msk[sl] = np.stack([c.dA, c.dB, c.emi], -1); filled[sl] = True
        from scipy.ndimage import distance_transform_edt
        idx = distance_transform_edt(~filled, return_distances=False, return_indices=True)
        os.makedirs(os.path.dirname(out), exist_ok=True)
        def save(a, n, q): Image.fromarray((np.clip(np.nan_to_num(a[idx[0], idx[1]], nan=.5), 0, 1) * 255 + .5).astype(np.uint8)).save(f'{out}_{n}.webp', quality=q, method=6)
        save(alb, 'albedo', quality); save(nor * .5 + .5, 'normal', min(95, quality + 4)); save(arm, 'arm', quality); save(msk, 'mask', 95)
        if verbose: print(s.name, 'baked', round(time.time() - t0, 1), 's, density', round(s.dens), 'px/m', [round(os.path.getsize(f'{out}_{n}.webp') / 1024) for n in ('albedo', 'normal', 'arm', 'mask')], 'KB')

    # -------------------------------------------------------------- meshes
    def bone_list(s):
        if s.body is None: return ['root']
        r = list(races.BONES)
        for c in s.chains: r += c.bones()
        return r

    def part_weights(s, p, names):
        nv, nu = p.P.shape[:2]; idx = {b: i for i, b in enumerate(names)}; W = np.zeros((nv, nu, len(names)), np.float32)
        if s.body is None: return W + 1
        if isinstance(p.weights, str) and p.weights != 'body': W[..., idx[p.weights]] = 1
        elif isinstance(p.weights, dict):
            for b, w in p.weights.items(): W[..., idx[b]] = w
        elif isinstance(p.weights, np.ndarray): W[..., :p.weights.shape[-1]] = p.weights
        else:
            if p.rigid: w = s.body.nearest_weights(p.P.reshape(-1, 3).mean(0, keepdims=True), 30)[0]; W[..., :len(w)] = w
            else:
                w = s.body.nearest_weights(p.P).reshape(nv, nu, -1)
                if p.allow is not None:
                    m = np.array([any(b.startswith(a) for a in p.allow) for b in races.BONES]); w = w * m + 1e-6 * m; w /= w.sum(-1, keepdims=True)
                w = gaussian_filter1d(gaussian_filter1d(w, p.blur[0], axis=0, mode='nearest'), p.blur[1], axis=1, mode='wrap' if p.closed else 'nearest'); W[..., :w.shape[-1]] = w
        if p.chain is not None:
            for spec in (p.chain if isinstance(p.chain, list) else [p.chain]):
                W = spec(p, W, idx)
        return W

    def meshes(s, body, lods=(1, 2, 4), verbose=False):
        """Arrays per LOD for a target body: position, normal, uv, joints, weights, index; and the refitted chains"""
        same = body is s.body; warp = None if same or body is None else G.Warp(s.body.v, body.v); names = s.bone_list(); out = []
        sdf = None
        if not same and any(p.fit for p in s.parts): sdf = G.Sdf([G.surface_samples(body.v[:G.NB], body.t, .01, body.n)], h=.016)
        for li, L in enumerate(lods):
            pos, nor, uv, wt, ind, n = [], [], [], [], [], 0
            for p in s.parts:
                if li == 2 and not p.lod2: continue
                if not hasattr(p, 'W'): p.W = s.part_weights(p, names)
                q = low_positions(p, L); lv, lu1 = q.shape[:2]; ri = low_index(p.P.shape[0], lv, False); ci = low_index(p.P.shape[1], lu1 - (1 if p.closed else 0), p.closed)
                w = p.W[ri][:, ci]
                for m in ([1, -1] if p.mirror else [1]):
                    g = q * [m, 1, 1]
                    if warp is not None:
                        if p.rigid: g = rigid_warp(warp, g)
                        else: g = warp(g)
                        if p.fit and sdf is not None: g = G.push_out(g, sdf, p.fit)
                    gn = low_normals(g, p.closed) * (-1 if p.flip else 1) * m
                    U = (np.concatenate([ci[:-1], [p.P.shape[1]]]) / p.P.shape[1]) if p.closed else ci / (p.P.shape[1] - 1)
                    V = ri / (p.P.shape[0] - 1); y, x, h, wd = p.rect; e = .5
                    uu = (x + e + U * (wd - 2 * e)) / s.atlas; vv = (y + e + V * (h - 2 * e)) / s.atlas
                    UV = np.stack(np.broadcast_arrays(uu[None], vv[:, None]), -1); ww = w if m == 1 else mirror_weights(w, names)
                    g2, gn2, UV2, ww2 = add_hem(g, gn, UV, ww, p, li, m)
                    a, b = g2.shape[:2]; i, j = np.meshgrid(np.arange(a - 1), np.arange(b - 1), indexing='ij'); k = i * b + j
                    t = np.stack([k, k + b, k + 1, k + 1, k + b, k + b + 1], -1).reshape(-1, 3)
                    # winding must agree with the normals
                    fl = g2.reshape(-1, 3); fn = np.cross(fl[t[:, 1]] - fl[t[:, 0]], fl[t[:, 2]] - fl[t[:, 0]]); ar = np.linalg.norm(fn, axis=1)
                    if (fn * gn2.reshape(-1, 3)[t[:, 0]]).sum() < 0: t = t[:, ::-1]
                    t = t[ar > 1e-10]
                    if p.flat:
                        f = t.reshape(-1); a_, b_, c_ = fl[t[:, 0]], fl[t[:, 1]], fl[t[:, 2]]; fn = np.cross(b_ - a_, c_ - a_); fn /= np.linalg.norm(fn, axis=1, keepdims=True); gn2 = np.repeat(fn, 3, 0); UV2 = UV2.reshape(-1, 2)[f]; ww2 = ww2.reshape(-1, ww2.shape[-1])[f]; fl = fl[f]; t = np.arange(len(f)).reshape(-1, 3)
                    pos.append(fl); nor.append(gn2.reshape(-1, 3)); uv.append(UV2.reshape(-1, 2)); wt.append(ww2.reshape(-1, ww2.shape[-1])); ind.append(t + n); n += len(fl)
            P, N, U, W, I = map(np.concatenate, (pos, nor, uv, wt, ind)); 
            if body is None: out.append(dict(position=P.astype(np.float32), normal=N.astype(np.float32), uv=U.astype(np.float32), index=I.astype(np.uint32))); continue
            W = skel.split_twist(P, W, body.J); J, W4 = top4(W)
            out.append(dict(position=P.astype(np.float32), normal=N.astype(np.float32), uv=U.astype(np.float32), joints=J, weights=W4, index=I.astype(np.uint32)))
        ch = [dict(name=c.name, parent=c.parent, closed=c.closed, segs=c.segs, stiff=c.stiff, radius=c.radius, collide=c.collide, dev=c.dev, joints=(c.joints if same else warp(c.joints)).round(5).tolist()) for c in s.chains]
        return out, ch, names


def top4(W):
    J = np.argsort(-W, axis=1)[:, :4]; w = np.take_along_axis(W, J, 1); w = np.where(w < .01, 0, w); w /= np.maximum(w.sum(1, keepdims=True), 1e-9)
    return np.where(w > 0, J, 0).astype(np.uint8), w.astype(np.float32)


def mirror_weights(w, names):
    idx = {b: i for i, b in enumerate(names)}; perm = np.arange(len(names))
    for b, i in idx.items():
        if b.endswith('_l') and b[:-2] + '_r' in idx: perm[i] = idx[b[:-2] + '_r']
        elif b.endswith('_r') and b[:-2] + '_l' in idx: perm[i] = idx[b[:-2] + '_l']
        elif '_l_' in b and b.replace('_l_', '_r_') in idx: perm[i] = idx[b.replace('_l_', '_r_')]
    out = np.zeros_like(w); out[..., perm] = w; return out


def low_normals(g, closed):
    if closed:
        n = G.grid_normals(g[:, :-1], True); return np.concatenate([n, n[:, :1]], 1)
    return G.grid_normals(g, False)


def rigid_warp(warp, g):
    """Moves a rigid piece with the local rotation and uniform scale of the warp"""
    c = g.reshape(-1, 3).mean(0); e = .03; q = np.concatenate([[c], c + np.eye(3) * e, c - np.eye(3) * e]); w = warp(q); M = ((w[1:4] - w[4:7]) / (2 * e)).T
    U, S, Vt = np.linalg.svd(M); R = U @ Vt; return (g - c) @ (R * S.mean()).T + w[0]


def add_hem(g, n, uv, w, p, li, m=1):
    """Folds the open edges inwards so cloth and leather show a real thickness"""
    if li == 2 or not p.hem: return g, n, uv, w
    th = p.thick; sg = 1
    def rows(edge):
        nonlocal g, n, uv, w
        ax = 0 if edge in ('top', 'bottom') else 1; e = 0 if edge in ('top', 'left') else -1; e2 = 1 if e == 0 else -2
        tk = lambda a, k: np.take(a, [k], axis=ax)
        inner = tk(g, e) - tk(n, e) * th; inner2 = tk(g, e2) * .7 + tk(g, e) * .3 - tk(n, e2) * th
        out = tk(g, e) - tk(g, e2); out /= np.maximum(np.linalg.norm(out, axis=-1, keepdims=True), 1e-9)
        ne = out * .8 + tk(n, e) * .2; ne /= np.linalg.norm(ne, axis=-1, keepdims=True)
        add_g = [tk(g, e), inner, inner2]; add_n = [ne, ne * .6 - tk(n, e) * .5, -tk(n, e2)]; add_uv = [tk(uv, e)] * 2 + [tk(uv, e2)]; add_w = [tk(w, e)] * 2 + [tk(w, e2)]
        if e == 0: add_g, add_n, add_uv, add_w = add_g[::-1], add_n[::-1], add_uv[::-1], add_w[::-1]
        def cat(a, b): return np.concatenate(([a] + b) if e == -1 else (b + [a]), axis=ax)
        g, n, uv, w = cat(g, add_g), cat(n, add_n), cat(uv, add_uv), cat(w, add_w)
    for e in p.hem: rows(e)
    return g, n, uv, w


def skirt_chain(chain, t_start, t_full, theta0=None):
    """Binds rows below t_start (0..1 of the part) to a closed ring of chains"""
    def f(p, W, idx):
        nv, nu = W.shape[:2]; C, S1 = chain.joints.shape[:2]; J = chain.joints
        # every vertex: position along the nearest two chains by angle, and segment by height along the chain
        c = p.P; ctr = J.mean(0); ang = np.arctan2(c[..., 0] - ctr[0][0], c[..., 2] - ctr[0][2])
        ca = np.arctan2(J[:, -1, 0] - ctr[-1][0], J[:, -1, 2] - ctr[-1][2])
        t = np.linspace(0, 1, nv)[:, None]; b = texkit.ss(t_start, t_full, t)
        rel = np.clip((t - t_start) / (1 - t_start), 0, 1) * chain.segs; s = np.clip(rel - .5, 0, chain.segs - 1); s0 = np.floor(s).astype(int); fs = s - s0; s1 = np.minimum(s0 + 1, chain.segs - 1)
        d = (ang[..., None] - ca + np.pi) % (2 * np.pi) - np.pi
        k0 = np.where(d >= 0, d, 9).argmin(-1); d0 = np.take_along_axis(np.where(d >= 0, d, 9), k0[..., None], -1)[..., 0]
        k1 = np.where(d < 0, -d, 9).argmin(-1); d1 = np.take_along_axis(np.where(d < 0, -d, 9), k1[..., None], -1)[..., 0]
        no0, no1 = d0 > 8, d1 > 8; d0 = np.where(no0, 0, d0); d1 = np.where(no1, 0, d1); f1 = np.where(no0, 1, np.where(no1, 0, d0 / np.maximum(d0 + d1, 1e-6))); f1 = texkit.ss(0, 1, f1)
        W = W * (1 - b)[..., None]; ii, jj = np.meshgrid(np.arange(nv), np.arange(nu), indexing='ij'); s0 = np.broadcast_to(s0, (nv, nu)); s1 = np.broadcast_to(s1, (nv, nu))
        base = [[idx[f'{chain.name}_{a}_{q}'] for q in range(chain.segs)] for a in range(C)]; base = np.array(base)
        for k, fk in ((k0, 1 - f1), (k1, f1)):
            np.add.at(W, (ii, jj, base[k, s0]), (b * fk * (1 - fs)).astype(np.float32)); np.add.at(W, (ii, jj, base[k, s1]), (b * fk * fs).astype(np.float32))
        return W
    return f


def ring_chain(name, parent, P, rows, count, start_angle=0., center=None, **k):
    """Chain set taken from a skirt grid: count chains at even angles, joints at the given rows"""
    nv, nu = P.shape[:2]; J = []
    ctr = P[rows[0]].mean(0) if center is None else center
    for c in range(count):
        a = start_angle + 2 * np.pi * c / count; q = []
        for r in rows:
            ang = np.arctan2(P[r, :, 0] - ctr[0], P[r, :, 2] - ctr[2]); j = np.abs((ang - a + np.pi) % (2 * np.pi) - np.pi).argmin(); q.append(P[r, j])
        J.append(q)
    return Chain(name, parent, np.array(J), **k)
