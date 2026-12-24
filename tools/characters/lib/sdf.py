"""Small solid modeller: blended ellipsoids and round cones on a grid, surfaced with surface nets."""
import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.sparse import coo_matrix


def unit(v): v = np.asarray(v, float); return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


class Clay:
    def __init__(s, lo, hi, h):
        s.lo, s.h = np.array(lo, float), h; n = np.ceil((np.array(hi) - lo) / h).astype(int) + 1; s.n = n; s.g = np.full(n, 9., np.float32); s.ax = [s.lo[i] + np.arange(n[i]) * h for i in range(3)]

    def _win(s, lo, hi):
        a = np.clip(np.floor((np.array(lo) - s.lo) / s.h).astype(int), 0, s.n - 1); b = np.clip(np.ceil((np.array(hi) - s.lo) / s.h).astype(int) + 1, 1, s.n); sl = tuple(slice(x, y) for x, y in zip(a, b)); return sl, np.stack(np.meshgrid(*[s.ax[i][sl[i]] for i in range(3)], indexing='ij'), -1)

    def _put(s, sl, d, k, cut=False):
        g = s.g[sl]
        if cut: d = -d; h = np.clip(.5 - .5 * (d - g) / k, 0, 1) if k else (d < g); s.g[sl] = np.maximum(g, d) if not k else d * (1 - h) + g * h + k * h * (1 - h); return
        h = np.clip(.5 + .5 * (d - g) / k, 0, 1); s.g[sl] = d * (1 - h) + g * h - k * h * (1 - h)

    def ball(s, c, r, k=.03, rot=None, cut=False):
        """Ellipsoid. rot: 3x3 with the local axes as rows"""
        c = np.asarray(c, float); r = np.broadcast_to(np.asarray(r, float), (3,)); m = r.max() + k * 2 + s.h * 2; sl, P = s._win(c - m, c + m); q = P - c
        if rot is not None: q = q @ np.asarray(rot).T
        k0 = np.linalg.norm(q / r, axis=-1); k1 = np.linalg.norm(q / (r * r), axis=-1); s._put(sl, k0 * (k0 - 1) / np.maximum(k1, 1e-6), k, cut)

    def cone(s, a, b, ra, rb, k=.03, flat=None, cut=False):
        """Round cone between two points. flat: (axis, factor) squeezes the section along an axis"""
        a, b = np.asarray(a, float), np.asarray(b, float); m = max(ra, rb) * (1 if flat is None else 1 / min(1, flat[1])) + k * 2 + s.h * 2; sl, P = s._win(np.minimum(a, b) - m, np.maximum(a, b) + m); d = b - a; t = np.clip(((P - a) @ d) / (d @ d), 0, 1); q = P - a - t[..., None] * d
        if flat is not None: ax = unit(flat[0]); e = q @ ax; q = q + (e * (1 / flat[1] - 1))[..., None] * ax
        s._put(sl, np.linalg.norm(q, axis=-1) - (ra + (rb - ra) * t), k, cut)

    def path(s, pts, rs, k=.03, **q):
        for a, b, ra, rb in zip(pts[:-1], pts[1:], rs[:-1], rs[1:]): s.cone(a, b, ra, rb, k, **q)

    def noise(s, amp, scale, seed=0):
        r = np.random.default_rng(seed); g = gaussian_filter(r.normal(size=tuple(s.n)).astype(np.float32), scale / s.h, mode='reflect'); s.g += amp * g / g.std()

    def mesh(s, smooth=.6):
        """Surface nets: vertices, normals, quads"""
        g = gaussian_filter(s.g, smooth) if smooth else s.g; ins = g < 0; c = [ins[:-1, :-1, :-1], ins[1:, :-1, :-1], ins[:-1, 1:, :-1], ins[1:, 1:, :-1], ins[:-1, :-1, 1:], ins[1:, :-1, 1:], ins[:-1, 1:, 1:], ins[1:, 1:, 1:]]; cnt = sum(x.astype(np.uint8) for x in c); act = (cnt > 0) & (cnt < 8); idx = np.full(act.shape, -1, np.int64); cells = np.argwhere(act); idx[act] = np.arange(len(cells)); acc = np.zeros((len(cells), 3)); num = np.zeros(len(cells))
        E = [((0, 0, 0), 0), ((0, 1, 0), 0), ((0, 0, 1), 0), ((0, 1, 1), 0), ((0, 0, 0), 1), ((1, 0, 0), 1), ((0, 0, 1), 1), ((1, 0, 1), 1), ((0, 0, 0), 2), ((1, 0, 0), 2), ((0, 1, 0), 2), ((1, 1, 0), 2)]
        for o, a in E:
            p = cells + o; q = p.copy(); q[:, a] += 1; ga, gb = g[tuple(p.T)], g[tuple(q.T)]; m = (ga < 0) != (gb < 0); t = ga[m] / (ga[m] - gb[m]); w = np.array(o, float) + np.zeros((m.sum(), 3)); w[:, a] += t; acc[m] += w; num[m] += 1
        V = s.lo + (cells + acc / num[:, None]) * s.h; Q = []
        for a in range(3):
            b, c_ = (a + 1) % 3, (a + 2) % 3; sl0 = [slice(None)] * 3; sl1 = [slice(None)] * 3; sl0[a] = slice(None, -1); sl1[a] = slice(1, None); x = ins[tuple(sl0)] != ins[tuple(sl1)]; e = np.argwhere(x); e = e[(e[:, b] > 0) & (e[:, c_] > 0) & (e[:, b] < g.shape[b] - 1) & (e[:, c_] < g.shape[c_] - 1)]; up = ins[tuple(e.T)]
            def at(db, dc): q = e.copy(); q[:, b] -= db; q[:, c_] -= dc; return idx[tuple(q.T)]
            q = np.stack([at(1, 1), at(0, 1), at(0, 0), at(1, 0)], 1); Q.append(np.where(up[:, None], q, q[:, ::-1]))
        Q = np.concatenate(Q); Q = Q[(Q >= 0).all(1)]; return V, s.normal(V, g), Q

    def sample(s, P, g=None): g = s.g if g is None else g; return map_coordinates(g, ((P - s.lo) / s.h).T, order=1, mode='nearest')
    def normal(s, P, g=None, e=None): e = e or s.h * 1.2; return unit(np.stack([s.sample(P + np.eye(3)[i] * e, g) - s.sample(P - np.eye(3)[i] * e, g) for i in range(3)], -1))


def decimate(V, Q, target):
    """Blender's collapse decimation; returns vertices and triangles"""
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True); me = bpy.data.meshes.new('m'); me.from_pydata(V.tolist(), [], Q.tolist()); ob = bpy.data.objects.new('m', me); bpy.context.collection.objects.link(ob); m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = min(1, target / (len(Q) * 2)); t = ob.modifiers.new('t', 'TRIANGULATE'); e = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); e.calc_loop_triangles(); return np.array([v.co for v in e.vertices]), np.array([t.vertices for t in e.loop_triangles])


def blob(c, r, nu=14, nv=9, rot=None):
    """Ellipsoid mesh (eyes, teeth)"""
    t = np.linspace(0, np.pi, nv); p = np.linspace(0, 2 * np.pi, nu, endpoint=False); n = np.stack([np.sin(t)[:, None] * np.cos(p), np.cos(t)[:, None] * np.ones(nu), np.sin(t)[:, None] * np.sin(p)], -1).reshape(-1, 3); r = np.broadcast_to(np.asarray(r, float), (3,)); V = n * r; N = unit(n / r)
    if rot is not None: V, N = V @ np.asarray(rot), N @ np.asarray(rot)
    i = np.arange(nv - 1)[:, None] * nu; j = np.arange(nu)[None]; a, b, c_, d = i + j, i + (j + 1) % nu, i + nu + j, i + nu + (j + 1) % nu; T = np.concatenate([np.stack([a, b, c_], -1).reshape(-1, 3), np.stack([b, d, c_], -1).reshape(-1, 3)]); T = T if (np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]) * N[T[:, 0]]).sum() > 0 else T[:, ::-1]; return V + np.asarray(c), N, T


def spike(a, pts, r0, r1=.0005, nu=8, n=10):
    """Curved tooth, claw or bristle along a path"""
    import garment as G, shapes as S
    p = G.spline(np.vstack([a, *pts]), n); P = S.tube(p, np.linspace(1, 0, n) ** .8 * (r0 - r1) + r1, nu, ref=(.1, .2, 1)); N = G.grid_normals(P, True); c = P.mean(1, keepdims=True); N = N if ((P - c) * N).sum() > 0 else -N; i = np.arange(n - 1)[:, None] * nu; j = np.arange(nu)[None]; a_, b, c_, d = i + j, i + (j + 1) % nu, i + nu + j, i + nu + (j + 1) % nu; T = np.concatenate([np.stack([a_, b, c_], -1).reshape(-1, 3), np.stack([b, d, c_], -1).reshape(-1, 3)]); V, N = P.reshape(-1, 3), N.reshape(-1, 3); T = T if (np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]) * N[T[:, 0]]).sum() > 0 else T[:, ::-1]; return V, N, T
