"""Procedural architecture toolkit. Real-world metres, Y up. Everything is appended to a Builder that keeps one vertex
stream per material; ambient occlusion, dirt and moss are baked into COLOR_0 afterwards. UVs are metres / tile size."""
import numpy as np, os, sys, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from textures import MATERIALS
TILE = {k: v[2] for k, v in MATERIALS.items()}
TILE.update(window_lit=1., window_dark=1., gothic_glass=1., banner=1., rope=.3)
BAND = dict(cornice=(0, .262), cove=(.2, .262), thin=(.268, .37), small=(.378, .495), mid=(.502, .62), large=(.628, .746), plain=(.758, .99), three=(.378, .746))
V = lambda *a: np.array(a, float)
nrm = lambda v: v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-12)
def rotm(axis, a):
    x, y, z = nrm(np.array(axis, float)); c, s = math.cos(a), math.sin(a); C = 1 - c
    return np.array([[c + x*x*C, x*y*C - z*s, x*z*C + y*s], [y*x*C + z*s, c + y*y*C, y*z*C - x*s], [z*x*C - y*s, z*y*C + x*s, c + z*z*C]])
RY = lambda a: rotm((0, 1, 0), a)
def _h(i, j, k, s):
    n = (i * 374761393 + j * 668265263 + k * 1274126177 + s * 974634777) & 0xffffffff; n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff; return ((n ^ (n >> 16)) & 0xffff) / 65535.
def noise(p, f=1., s=0):
    """Value noise in 0..1 for points (n,3)."""
    q = np.asarray(p, float) * f; i = np.floor(q).astype(np.int64); t = q - i; t = t * t * (3 - 2 * t); r = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                r = r + _h(i[..., 0] + a, i[..., 1] + b, i[..., 2] + c, s) * (t[..., 0] if a else 1 - t[..., 0]) * (t[..., 1] if b else 1 - t[..., 1]) * (t[..., 2] if c else 1 - t[..., 2])
    return r
fbm = lambda p, f=1., s=0: .57 * noise(p, f, s) + .28 * noise(p, f * 2.1, s + 1) + .15 * noise(p, f * 4.3, s + 2)

class Builder:
    def __init__(s, seed=0, lod=0): s.m = {}; s.rng = np.random.default_rng(seed); s.lod = lod; s.M = np.eye(3); s.T = np.zeros(3); s.stack = []
    def push(s, T=(0, 0, 0), R=None): s.stack.append((s.M, s.T)); s.T = s.M @ np.array(T, float) + s.T; s.M = s.M @ (np.eye(3) if R is None else R); return s
    def pop(s): s.M, s.T = s.stack.pop()
    def __enter__(s): return s
    def __exit__(s, *a): s.pop()
    def add(s, mat, p, n, uv, idx, tint=1., ao=None):
        p = np.asarray(p, float).reshape(-1, 3); n = np.asarray(n, float).reshape(-1, 3); idx = np.asarray(idx, np.int64).reshape(-1, 3); uv = np.asarray(uv, float).reshape(-1, 2)
        a = s.m.setdefault(mat, dict(p=[], n=[], u=[], c=[], i=[], k=0)); a['p'].append(p @ s.M.T + s.T); a['n'].append(n @ s.M.T); a['u'].append(uv); c = np.ones((len(p), 3)) * np.asarray(tint, float); a['c'].append(c if ao is None else c * np.asarray(ao)[:, None]); a['i'].append(idx + a['k']); a['k'] += len(p)
    def tris(s): return sum(sum(len(i) for i in a['i']) for a in s.m.values())
    def var(s, k=.1): return 1 + (s.rng.random() - .5) * 2 * k * np.ones(3) + (s.rng.random(3) - .5) * k * .5
    # ------------------------------------------------------------ solids
    def hexa(s, mat, c, bevel=.012, grain=None, tint=None, band=None, skip=(), uvo=None):
        """Chamfered hexahedron. c: 8 corners as [x-,x+][y-,y+][z-,z+] -> index 4*x+2*y+z. grain: axis 0..2 that maps to v."""
        c = np.asarray(c, float); tint = s.var(.09) if tint is None else tint; t = TILE.get(mat, 1.); o = s.rng.random(2) * 7 if uvo is None else uvo
        F = {'x-': (0, 1, 3, 2), 'x+': (4, 6, 7, 5), 'y-': (0, 4, 5, 1), 'y+': (2, 3, 7, 6), 'z-': (0, 2, 6, 4), 'z+': (1, 5, 7, 3)}; ax = {'x': (2, 1), 'y': (0, 2), 'z': (0, 1)}
        P, N, U, I = [], [], [], []; at = {}; L = [np.linalg.norm(c[4] - c[0]), np.linalg.norm(c[2] - c[0]), np.linalg.norm(c[1] - c[0])]
        if s.lod > 0: bevel = 0
        for fi, (f, q) in enumerate(F.items()):
            Q = c[list(q)]; n = nrm(np.cross(Q[2] - Q[0], Q[3] - Q[1])[None])[0]; b = len(P)
            for k in range(4):
                a, d, e = Q[k], Q[(k + 1) % 4], Q[(k + 3) % 4]; v = a + nrm((d - a)[None])[0] * min(bevel, .4 * np.linalg.norm(d - a)) + nrm((e - a)[None])[0] * min(bevel, .4 * np.linalg.norm(e - a)); at[(q[k], fi)] = len(P); P.append(v); N.append(n)
                w = [((q[k] >> 2) & 1) * L[0], ((q[k] >> 1) & 1) * L[1], (q[k] & 1) * L[2]]; A = {'x': [2, 1], 'y': [0, 2], 'z': [0, 1]}[f[0]]
                if grain is not None: A = [j for j in (0, 1, 2) if j != grain and j != 'xyz'.index(f[0])][:1] + [grain] if grain != 'xyz'.index(f[0]) else A
                u, vv = w[A[0]], w[A[1]]
                if band is not None:   # stay inside one strip of the trim sheet
                    lo, hi = BAND[band]; h = (hi - lo) * t
                    if L[A[1]] > h and L[A[0]] <= h: u, vv = vv, u; ll = L[A[0]]
                    else: ll = L[A[1]]
                    U.append((u / t + o[0], lo + (hi - lo) * .5 + (vv - ll / 2) / max(ll, h) * (hi - lo) * -1 if ll > h else lo + (hi - lo) * .5 - (vv - ll / 2) / t))
                else: U.append((u / t + o[0] + fi * .37, -vv / t + o[1]))
            if f not in skip: I += [(b, b + 1, b + 2), (b, b + 2, b + 3)]
        if bevel > 0:
            fl = list(F.items())
            for ci in range(8): # corner triangles
                fs = [k for k, (f, q) in enumerate(fl) if ci in q]; tri = [at[(ci, k)] for k in fs]; a, b_, d = [P[k] for k in tri]; nn = sum(N[k] for k in tri); I.append(tri if np.dot(np.cross(b_ - a, d - a), nn) > 0 else tri[::-1])
            for e in ((0, 1), (0, 2), (0, 4), (1, 3), (1, 5), (2, 3), (2, 6), (3, 7), (4, 5), (4, 6), (5, 7), (6, 7)):
                fs = [k for k, (f, q) in enumerate(fl) if e[0] in q and e[1] in q]
                if any(fl[k][0] in skip for k in fs): continue
                a, b_, d, g = at[(e[0], fs[0])], at[(e[1], fs[0])], at[(e[1], fs[1])], at[(e[0], fs[1])]; nn = N[a] + N[d]
                for tr in ((a, b_, d), (a, d, g)): I.append(tr if np.dot(np.cross(P[tr[1]] - P[tr[0]], P[tr[2]] - P[tr[0]]), nn) > 0 else tr[::-1])
        s.add(mat, P, N, U, I, tint)
    def box(s, mat, c, h, R=None, bevel=.012, jit=0., **k):
        g = np.array([[x, y, z] for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)], float) * np.array(h, float); 
        if jit: g = g + (s.rng.random((8, 3)) - .5) * 2 * jit
        s.hexa(mat, (g if R is None else g @ np.asarray(R).T) + np.array(c, float), bevel, **k)
    def beam(s, a, b, w, d, out=(0, 0, 1), mat='timber', warp=.004, seg=None, bevel=.012, tint=None, caps=True):
        """Hewn beam from a to b, width w, depth d along `out`; octagonal section with wavering edges."""
        a, b = np.array(a, float), np.array(b, float); L = np.linalg.norm(b - a)
        if L < .02: return
        t = (b - a) / L; o = np.array(out, float); o = nrm((o - t * o.dot(t))[None])[0]; sd = np.cross(o, t); tint = s.var(.13) if tint is None else tint; T = TILE[mat]; off = s.rng.random(2) * 5
        if s.lod > 0: n, warp = 1, 0
        else: n = seg or max(1, min(3, int(L / 1.1)))
        if s.lod > 1: bevel = 0
        q = np.linspace(0, 1, n + 1); P, N, U, I = [], [], [], []; nz = s.rng.normal(0, warp, (n + 1, 4)); hw, hd = w / 2, d / 2
        # 4 faces x 2 verts per ring
        fc = [(-sd, o, hw, hd), (-o, -sd, hd, hw), (sd, -o, hw, hd), (o, sd, hd, hw)]; per = 0
        for r in range(n + 1):
            cen = a + t * L * q[r] + sd * nz[r, 0] + o * nz[r, 1] * .5; kw, kd = 1 + nz[r, 2] / max(hw, .02), 1 + nz[r, 3] / max(hd, .02); per = 0
            for fi, (ax, nn, ha, hb) in enumerate(fc):
                ka, kb = (kw, kd) if fi % 2 == 0 else (kd, kw)
                for sg in (-1, 1): P.append(cen + ax * sg * (ha * ka - bevel) + nn * hb * kb); N.append(nn); uv = ((per + (0 if sg < 0 else 2 * ha)) / T + off[0], L * q[r] / T + off[1]); U.append(uv)
                per += 2 * ha
        for r in range(n):
            for k in range(8):
                if k % 2 and bevel == 0: continue
                i, j = r * 8 + k, r * 8 + (k + 1) % 8; I += [(i, j, j + 8), (i, j + 8, i + 8)]
        s.add(mat, P, N, U, I, tint)
        if caps:
            for e, sg in ((0, -1), (n * 8, 1)):
                R_ = np.array(P[e:e + 8]); c = R_.mean(0); uv = np.stack([(R_ - c) @ sd / T + .3, (R_ - c) @ o / T * .3 + .4], -1); s.add(mat, R_, np.tile(t * sg, (8, 1)), uv, [(0, k, k + 1) if sg > 0 else (0, k + 1, k) for k in range(1, 7)], np.array(tint) * .8)
    # ------------------------------------------------------------ surfaces
    def surf(s, mat, f, nu, nv, mask=None, tint=1., flip=False, smooth=True):
        """Parametric grid. f(u, v) -> (pos (n,3), uv metres (n,2)); u, v flat arrays in 0..1 along given knot arrays."""
        us = np.linspace(0, 1, nu + 1) if np.isscalar(nu) else np.asarray(nu, float); vs = np.linspace(0, 1, nv + 1) if np.isscalar(nv) else np.asarray(nv, float)
        U, W = np.meshgrid(us, vs, indexing='ij'); a, b = U.shape; p, uv = f(U.ravel(), W.ravel()); G = p.reshape(a, b, 3); du = np.gradient(G, axis=0); dv = np.gradient(G, axis=1); n = nrm(np.cross(du, dv)).reshape(-1, 3)
        if flip: n = -n
        I = []
        for i in range(a - 1):
            for j in range(b - 1):
                if mask is not None and mask((us[i] + us[i + 1]) / 2, (vs[j] + vs[j + 1]) / 2): continue
                k = i * b + j; q = [(k, k + b, k + b + 1), (k, k + b + 1, k + 1)]; I += [x[::-1] for x in q] if flip else q
        if not I: return
        I = np.array(I); used, inv = np.unique(I, return_inverse=True); t = np.asarray(tint); s.add(mat, p[used], n[used], uv[used] / TILE.get(mat, 1.) * [1, -1], inv.reshape(-1, 3), t if t.ndim < 2 else t[used])
    def panel(s, mat, o, ux, w, h, holes=(), res=.55, bulge=0., top=None, uy=(0, 1, 0), uvo=(0, 0), tint=1., flip=False, clip=None, ns=0):
        """Wall skin at o spanned by ux (length w) and uy (height h or top(x)), with rectangular holes. Outside = ux x uy."""
        o, ux, uy = np.array(o, float), nrm(np.array(ux, float)[None])[0], np.array(uy, float); nn = np.cross(ux, uy); res = res * [1, 2.5, 8][s.lod]
        def knots(L, extra):
            k = sorted({0., float(L), *[round(float(np.clip(e, 0, L)), 4) for e in extra]}); r = []
            for a, b in zip(k[:-1], k[1:]): r += list(np.linspace(a, b, max(1, int(round((b - a) / res))) + 1)[:-1])
            return np.array(r + [k[-1]])
        xs = knots(w, [v for q in holes for v in (q[0], q[2])] + ([w / 2] if top else [])); ys = knots(h, [v for q in holes for v in (q[1], q[3])])
        def f(u, v):
            x, y = u * w, v * h; Y = y if top is None else y / h * np.maximum(top(x), .001); p = o + ux * x[:, None] + uy * Y[:, None]
            if bulge and s.lod < 2:
                e = np.minimum.reduce([x, w - x, Y + .3 * 0, (h if top is None else top(x)) - Y]); e = np.clip(e / .12, 0, 1)
                for q in holes: d = np.maximum(np.maximum(q[0] - x, x - q[2]), np.maximum(q[1] - y, y - q[3])); e = np.minimum(e, np.clip(d / .12, 0, 1))
                p = p + nn * ((fbm(p, 1.1, ns + 5) - .5) * 2 * bulge * e)[:, None]
            return p, np.stack([x + uvo[0], Y + uvo[1]], -1)
        inside = lambda u, v: any(q[0] - 1e-3 < u * w < q[2] + 1e-3 and q[1] - 1e-3 < v * h < q[3] + 1e-3 for q in holes)
        s.surf(mat, f, xs / w, ys / h, inside if len(holes) else None, tint, flip)
    def sweep(s, mat, path, prof, band=None, closed=False, up=(0, 1, 0), tint=1., vlen=None, cap=True, smooth_deg=32):
        """Extrudes a 2D profile [(out, up)] along a path with mitred corners. `out` = left of the direction of travel x up."""
        path = np.array(path, float); prof = np.array(prof, float); up = np.array(up, float); n = len(path); T = TILE[mat]
        seg = [nrm((path[(i + 1) % n] - path[i])[None])[0] for i in range(n if closed else n - 1)]; sg = lambda d: nrm(np.cross(d, up)[None])[0]; off = []
        for i in range(n):
            a = seg[i - 1] if (i > 0 or closed) else seg[0]; b = seg[i % len(seg)] if (i < n - 1 or closed) else seg[-1]; na, nb = sg(a), sg(b); m = na + nb; m = m / max(m.dot(m) / 2, .25); off.append(m)
        pl = np.r_[0, np.cumsum(np.linalg.norm(np.diff(prof, axis=0), axis=1))]; L = pl[-1]; b0, b1 = BAND[band] if band else (0, L / T); vv = b1 - (b1 - b0) * pl / L if band else -pl / T; d = 0; uo = s.rng.random()
        for i in range(n if closed else n - 1):
            j = (i + 1) % n; l = np.linalg.norm(path[j] - path[i])
            for k in range(len(prof) - 1):
                (x0, y0), (x1, y1) = prof[k], prof[k + 1]; A = path[i] + off[i] * x0 + up * y0; B = path[j] + off[j] * x0 + up * y0; C = path[j] + off[j] * x1 + up * y1; D = path[i] + off[i] * x1 + up * y1; nn = nrm(np.cross(B - A, D - A)[None])[0]
                sgn = 1 if nn.dot(sg(seg[i]) * (y1 - y0) - up * (x1 - x0)) >= 0 else -1; nA = nB = nn * sgn
                if smooth_deg:
                    sm = math.cos(math.radians(smooth_deg)); pv, nx = seg[i - 1] if (i > 0 or closed) else seg[i], seg[(i + 1) % len(seg)] if (i + 1 < len(seg) or closed) else seg[i]
                    def g(o): q = nrm((sg(o) * (y1 - y0) - up * (x1 - x0))[None])[0]; return q if q.dot(nn * sgn) >= 0 else -q
                    if pv.dot(seg[i]) > sm: nA = nrm((g(pv) + nn * sgn)[None])[0]
                    if nx.dot(seg[i]) > sm: nB = nrm((g(nx) + nn * sgn)[None])[0]
                s.add(mat, [A, B, C, D], [nA, nB, nB, nA], [(d / T + uo, vv[k]), ((d + l) / T + uo, vv[k]), ((d + l) / T + uo, vv[k + 1]), (d / T + uo, vv[k + 1])], [(0, 1, 2), (0, 2, 3)] if sgn > 0 else [(0, 2, 1), (0, 3, 2)], tint)
            d += l
        if cap and not closed:
            for i, sgn in ((0, -1), (n - 1, 1)):
                Q = np.array([path[i] + off[i] * x + up * y for x, y in prof]); c = Q.mean(0); nn = seg[0 if i == 0 else -1] * sgn; F = []
                for k in range(len(Q)): t = (len(Q), k, (k + 1) % len(Q)); q = np.vstack([Q, c]); F.append(t if np.cross(q[t[1]] - q[t[0]], q[t[2]] - q[t[0]]).dot(nn) > 0 else t[::-1])
                b = BAND['plain'] if band else (0, 1); s.add(mat, np.vstack([Q, c]), [nn] * (len(Q) + 1), [(x / T, (b[0] + b[1]) / 2 - y / T) for x, y in list(prof) + [prof.mean(0)]], F, tint)
    def lathe(s, mat, prof, seg, c=(0, 0, 0), a0=0., a1=2 * np.pi, band=None, tint=1., smooth=False, ures=None, rough=0.):
        """Revolves [(r, y)] around the vertical axis; hard edges between profile segments unless smooth."""
        prof = np.array(prof, float); T = TILE[mat]; seg = max(5, int(seg * [1, .6, .35][s.lod])); an = np.linspace(a0, a1, seg + 1); pl = np.r_[0, np.cumsum(np.linalg.norm(np.diff(prof, axis=0), axis=1))]; rm = prof[:, 0].max(); per = (a1 - a0) * rm; per = max(1, round(per / T)) * T if abs(a1 - a0 - 2 * np.pi) < 1e-6 and ures is None else per
        cs = np.stack([np.sin(an), 0 * an, np.cos(an)], -1); c = np.array(c, float); L = pl[-1]
        nn = [nrm(np.array([[(y1 - y0), -(x1 - x0)]]))[0] for (x0, y0), (x1, y1) in zip(prof[:-1], prof[1:])]
        for k in range(len(prof) - 1):
            (r0, y0), (r1, y1) = prof[k], prof[k + 1]; na = nb = nn[k]
            if smooth: na = nrm((nn[max(k - 1, 0)] + nn[k])[None])[0]; nb = nrm((nn[k] + nn[min(k + 1, len(nn) - 1)])[None])[0]
            v = (BAND[band][1] - (BAND[band][1] - BAND[band][0]) * pl[k] / L, BAND[band][1] - (BAND[band][1] - BAND[band][0]) * pl[k + 1] / L) if band else (-pl[k] / T, -pl[k + 1] / T)
            P = np.concatenate([c + cs * r0 + [0, y0, 0], c + cs * r1 + [0, y1, 0]]); N = np.concatenate([cs * na[0] + [0, na[1], 0], cs * nb[0] + [0, nb[1], 0]])
            if rough: P = P + cs[np.r_[0:seg + 1, 0:seg + 1]] * ((fbm(np.where(True, P, 0), 1.3, 3) - .5) * rough)[:, None]
            uu = (an - a0) / (a1 - a0) * per / T; U = np.concatenate([np.stack([uu, 0 * uu + v[0]], -1), np.stack([uu, 0 * uu + v[1]], -1)]); m = seg + 1; I = [(i, i + 1, i + 1 + m) for i in range(seg)] + [(i, i + 1 + m, i + m) for i in range(seg)]; s.add(mat, P, N, U, I, tint)
    def shingles(s, mat, S, lu, lv, course=.25, width=.24, thick=.028, tint=1., uvw=None, jag=.35, tile_u=None, var=.16, cone=False):
        """Overlapping courses on S(u_metres/lu 0..1, v 0..1) -> pos; v = 0 at the eaves. Individual shingles with ragged butts on LOD0."""
        T = TILE[mat]; nc = max(2, int(round(lv / course))); nc = max(2, nc // [1, 2, 4][s.lod])
        eps = 1e-3
        def nor(u, v): a = S(np.clip(u + eps, 0, 1.01), v) - S(np.clip(u - eps, -.01, 1), v); b = S(u, np.minimum(v + eps, 1)) - S(u, np.maximum(v - eps, 0)); return nrm(np.cross(a, b))
        nu = s.lod and 12 or 30     # dark boarding under the courses, closes the joints
        def under(u, v): m = np.clip(v, 0, .985); return S(u, m) - nor(np.clip(u, .002, .998), np.full(len(u), .5)) * (.10 if cone else .035), np.stack([u * lu, v * lv], -1)
        s.surf(mat, under, nu if cone else max(2, nu // 6), [0, .04, .08, .12, .16, .3, .65, 1] if cone else 5 if s.lod == 0 else 3, tint=np.array(tint) * .3)
        for k in range(nc):
            v0, v1 = k / nc, min(1, (k + 1.25) / nc); mid = (k + .5) / nc; Lk = np.linalg.norm(S(np.array([1.]), np.array([mid])) - S(np.array([0.]), np.array([mid]))) if not cone else lu * (1 - mid)
            n = max(3 if not cone else 8, int(round(Lk / (width if s.lod == 0 else 1.0 if s.lod == 1 else 2.5)))); e = np.linspace(0, 1, n + 1)
            if s.lod == 0: e[1:-1] += s.rng.uniform(-.28, .28, n - 1) / n
            g = 0; u0, u1 = e[:-1] + g, e[1:] - g; j = s.rng.uniform(0, jag, n) / nc * (s.lod == 0); vb = np.maximum(v0 - j * (k > 0) * .6 - (0 if k else j * .5), -.02); lift = thick * s.rng.uniform(.75, 1.5, n) if s.lod == 0 else np.full(n, thick)
            vt = np.full(n, v1); N0 = nor((u0 + u1) / 2, np.full(n, mid)); A, B, C, D = S(u0, vb), S(u1, vb), S(u1, vt), S(u0, vt); lt = lift[:, None] * N0; A2, B2 = A + lt, B + lt; C, D = C + N0 * .002, D + N0 * .002
            P = np.stack([A2, B2, C, D], 1).reshape(-1, 3); N = np.repeat(N0, 4, 0); ro = s.rng.random() * 3 if s.lod == 0 else 0; r = int(s.rng.integers(0, 24)) * .125 * 2; so = s.rng.integers(0, 8, n) * .25 if s.lod == 0 else np.zeros(n); vv = (lv / nc) * 1.25
            um0, um1 = u0 * Lk + so + ro, u1 * Lk + so + ro; y0 = k * lv / nc; U = np.stack([np.stack([um0, 0 * um0 + y0], -1), np.stack([um1, 0 * um0 + y0], -1), np.stack([um1, 0 * um0 + y0 + vv], -1), np.stack([um0, 0 * um0 + y0 + vv], -1)], 1).reshape(-1, 2) / T * [1, -1]
            col = np.repeat((1 + s.rng.uniform(-var, var, n))[:, None] * np.ones(3) * tint, 4, 0) if s.lod == 0 else np.ones(3) * tint; b = np.arange(n) * 4; I = np.concatenate([np.stack([b, b + 1, b + 2], -1), np.stack([b, b + 2, b + 3], -1)]); s.add(mat, P, N, U, I, col, ao=np.tile([1, 1, .62, .62], n) if s.lod < 2 else None)
            if s.lod < 2: # butt ends
                dn = nrm(A - D); P = np.stack([A - N0 * .004, B - N0 * .004, B2, A2], 1).reshape(-1, 3); s.add(mat, P, np.repeat(dn, 4, 0), U * .999, I, np.array(col) * .55)
    def finish(s, mat_order=None):
        out = []
        for m, a in s.m.items(): out.append(dict(mat=m, pos=np.concatenate(a['p']), nor=np.concatenate(a['n']), uv=np.concatenate(a['u']), col=np.concatenate(a['c']), idx=np.concatenate(a['i'])))
        return out

def bake(prims, occ=None, rays=28, dist=2.6, ground=True, dirt=.55, moss=.5, wet=.9, floor=0., seed=1, strength=.85, emis=('window_lit', 'gothic_glass')):
    """Vertex AO by ray casting plus dirt splashes near the ground, moss on shaded upward faces, large-scale tone variation."""
    import bpy; from mathutils.bvhtree import BVHTree; from mathutils import Vector
    src = occ or prims; vs, fs, k = [], [], 0
    for p in src: vs.append(p['pos']); fs.append(p['idx'] + k); k += len(p['pos'])
    vs, fs = np.concatenate(vs), np.concatenate(fs)
    if ground: g = 60.; vs = np.vstack([vs, [[-g, floor, -g], [g, floor, -g], [g, floor, g], [-g, floor, g]]]); fs = np.vstack([fs, [[k, k + 2, k + 1], [k, k + 3, k + 2]]])
    T = BVHTree.FromPolygons(vs.tolist(), fs.tolist(), all_triangles=True, epsilon=0.); i = np.arange(rays) + .5; ph = np.pi * (1 + 5 ** .5) * i; z = np.sqrt(1 - i / rays); D = np.stack([np.cos(ph) * np.sqrt(1 - z * z), np.sin(ph) * np.sqrt(1 - z * z), z], -1); cast = T.ray_cast
    for p in prims:
        P, N = p['pos'], p['nor']
        if p['mat'] in emis: continue
        key = np.unique(np.c_[np.round(P, 2), np.round(N, 1)], axis=0, return_index=True, return_inverse=True); ui, inv = key[1], key[2].ravel(); A = np.empty(len(ui))
        for j, q in enumerate(ui):
            n = N[q]; a = np.array([0, 1., 0]) if abs(n[1]) < .9 else np.array([1., 0, 0]); x = np.cross(a, n); x /= np.linalg.norm(x) + 1e-9; y = np.cross(n, x); d = D[:, :1] * x + D[:, 1:2] * y + D[:, 2:] * n; o = Vector(P[q] + n * .012); s = 0.
            for r in d.tolist():
                h = cast(o, Vector(r), dist)
                if h[0] is not None: s += 1 - (h[3] / dist) ** .8
            A[j] = s / rays
        ao = 1 - strength * np.clip(A[inv], 0, 1) ** .9; y = P[:, 1] - floor; big = fbm(P, .35, seed); fine = fbm(P, 1.7, seed + 9)
        c = p['col'] * ao[:, None] * (1 + .16 * (big - .5))[:, None]
        k = np.clip(1.15 - y / .9 + (fine - .5) * 1.2, 0, 1) * dirt * (y > -.5); c = c * (1 - k[:, None] * (1 - np.array([.62, .56, .45])))
        if moss: m = np.clip((N[:, 1] * .8 + .35 * (1 - ao) + 1.5 * (fine - .5) + .8 * (big - .5) - .28) * 2.2, 0, 1) * moss; m = m * (P[:, 1] < 1e3); c = c * (1 - m[:, None]) + m[:, None] * c * np.array([.86, 1.0, .5])
        p['col'] = np.clip(c, .02, 1)
    return prims
def materials(names):
    U = '../../textures/materials/'; M = {}
    for n in names:
        if n in ('window_lit', 'window_dark', 'gothic_glass'): b = 'gothic_glass' if n == 'gothic_glass' else 'window'; M[n] = dict(alb=f'uri:{U}{b}_albedo.webp', nor=f'uri:{U}{b}_normal.webp', arm=f'uri:{U}{b}_arm.webp', emissive=(1, 1, 1) if n != 'window_dark' else (0, 0, 0), emissiveTex=f'uri:{U}{b}_emissive.webp' if n != 'window_dark' else None)
        elif n == 'banner': M[n] = dict(alb=f'uri:{U}banner_albedo.webp', nor=f'uri:{U}cloth_normal.webp', rough=.95, double=True, alpha='MASK', cutoff=.5)
        elif n == 'rune_glow': M[n] = dict(factor=(.02, .05, .06), rough=.6, emissive=(.25, .85, 1.))
        elif n == 'ember': M[n] = dict(factor=(.05, .02, .01), rough=1, emissive=(1., .35, .08))
        else: M[n] = dict(alb=f'uri:{U}{n}_albedo.webp', nor=f'uri:{U}{n}_normal.webp', arm=f'uri:{U}{n}_arm.webp', metal=1, double=n == 'cloth')
    return M
def save(path, nodes):
    """nodes: [(name, prims, children=[(name, prims, pivot)])]"""
    import glb; used = set(); N = []
    for nd in nodes:
        name, prims = nd[:2]; ch = [dict(name=a, prims=b, t=t) for a, b, t in (nd[2] if len(nd) > 2 else [])]; N.append(dict(name=name, prims=prims, children=ch)); used |= {p['mat'] for p in prims} | {p['mat'] for c in ch for p in c['prims']}
    glb.write(path, N, materials(sorted(used)))
