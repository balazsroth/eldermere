"""Builds the tree GLBs. python -I trees.py <scratch-root> <out-dir> <species...>
Conifers are generated around card sprays baked from scanned branches; broadleaf trees keep the scanned trunk and
branch skeleton and replace the leaves with clump cards placed on the scanned leaf clusters."""
import sys, os, json
import numpy as np
S, OUT, WHAT = sys.argv[1] + '/', (sys.argv + ['x'])[2] + '/', sys.argv[3:]
sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), S + 'py']
import glb
TAU = 2 * np.pi
nrm = lambda v: v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-9)

class Acc:
    """Accumulates one primitive."""
    def __init__(s): s.p, s.n, s.u, s.w, s.c, s.i, s.k = [], [], [], [], [], [], 0
    def add(s, p, n, u, w, c, i):
        s.p.append(p); s.n.append(n); s.u.append(u); s.w.append(w); s.c.append(c); s.i.append(i + s.k); s.k += len(p)
    def prim(s, mat):
        f = lambda a: np.concatenate(a)
        if not s.i: return dict(mat=mat, pos=[], nor=[], idx=[])
        return dict(mat=mat, pos=f(s.p), nor=f(s.n), uv=f(s.u), uv1=f(s.w), col=f(s.c), idx=f(s.i))
    def tris(s): return sum(len(i) for i in s.i)

def grid_idx(nu, nv):
    a = (np.arange(nv)[:, None] * (nu + 1) + np.arange(nu)).ravel()
    return np.stack([a, a + 1, a + nu + 2, a, a + nu + 2, a + nu + 1], -1).reshape(-1, 3)

def tube(acc, path, rad, sides, urep, vtile, H, flare=None, ao=None, wx=None):
    """Tube along path (n,3) with radii; bark uv in repeats."""
    n = len(path); t = nrm(np.gradient(path, axis=0)); ref = np.array([1., 0, 0]) if abs(t[0][0]) < .9 else np.array([0, 0, 1.])
    b = nrm(np.cross(t, ref)); nn = np.cross(b, t); a = np.linspace(0, TAU, sides + 1)
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
    d = nn[:, None] * np.cos(a)[None, :, None] + b[:, None] * np.sin(a)[None, :, None]
    r = rad[:, None] * np.ones(sides + 1)
    if flare is not None: r = r * flare(L[:, None], a[None])
    p = (path[:, None] + d * r[..., None]).reshape(-1, 3)
    u = np.stack(np.broadcast_arrays(a[None] / TAU * urep, L[:, None] / vtile), -1).reshape(-1, 2)
    y = np.clip(p[:, 1] / H, 0, 1)
    w = np.stack([y ** 1.6, np.zeros(len(p)) if wx is None else np.repeat(wx, sides + 1)], -1)
    c = np.ones((len(p), 3)) if ao is None else np.repeat(ao, sides + 1)[:, None] * np.ones(3)
    N = nrm(d.reshape(-1, 3)); i = grid_idx(sides, n - 1); q = np.cross(p[i[:, 1]] - p[i[:, 0]], p[i[:, 2]] - p[i[:, 0]])
    acc.add(p, N, u, w, c, i if (q * N[i[:, 0]]).sum() > 0 else i[:, ::-1])

def card(acc, base, dirv, up, L, W, rect, seg, bend, fold, H, axis_y, tint, ao0, flip, rng, sag=0):
    """Branch spray: strip along dirv, folded like a roof (fold > 0: edges hang), bent downwards at the tip."""
    u0, v0, u1, v1 = rect['uv']
    if flip: v0, v1 = v1, v0
    side = nrm(np.cross(dirv, up)); up = np.cross(side, dirv)
    nl, nw = seg; s = np.linspace(0, 1, nl + 1); q = np.linspace(-1, 1, nw + 1)
    ss, qq = np.meshgrid(s, q, indexing='ij'); ss, qq = ss.ravel(), qq.ravel()
    z = bend * ss ** 2 * L + sag * np.sin(ss * np.pi) * L - np.abs(qq) * fold * W * .5
    y = qq * W * .5 * np.sqrt(max(.05, 1 - fold * fold))
    p = base + dirv * (ss * L)[:, None] + side * y[:, None] + up * z[:, None]
    uv = np.stack([u0 + (u1 - u0) * ss, v0 + (v1 - v0) * (qq * .5 + .5)], -1)
    ax = np.stack([np.zeros(len(p)), np.maximum(p[:, 1] - .9, 0) * .92, np.zeros(len(p))], -1)
    n = nrm(nrm(p - ax) * [1, .8, 1] + np.array([0, .45, 0]) + up * .25)
    yy = np.clip(p[:, 1] / H, 0, 1)
    w = np.stack([yy ** 1.6, ss ** 1.4 * min(1, L / 2.2)], -1)
    ao = ao0 + (1 - ao0) * np.clip(ss * 1.25, 0, 1) ** .8
    acc.add(p, n, uv, w, ao[:, None] * tint * np.ones(3), grid_idx(nw, nl))

def rot(axis, a, v):
    c, s = np.cos(a), np.sin(a); axis = nrm(axis); return v * c + np.cross(axis, v) * s + axis * axis.dot(v) * (1 - c)

def conifer(name, seed, H, Lmax, base, kind, dens=1., droop=1., rects=None, gap=0.):
    """kind fir: dense whorls to the ground; pine: bare trunk and an open, domed crown."""
    out = []
    for lod in range(3):
        rng = np.random.default_rng(seed); bark, fol = Acc(), Acc()
        r0 = H * (.0165 if kind == 'fir' else .0145); m = [16, 7, 4][lod]; sd = [12, 7, 4][lod]
        y = H * np.linspace(0, 1, m) ** 1.25; k = rng.uniform(-1, 1, 4) * H * .012
        cx = lambda yy: k[0] * np.sin(yy / H * 3.1) + k[1] * np.sin(yy / H * 6.5); cz = lambda yy: k[2] * np.sin(yy / H * 2.7 + .4) - k[2] * np.sin(.4) + k[3] * np.sin(yy / H * 7)
        path = np.stack([cx(y), y - .25 * (y == 0), cz(y)], -1); rad = r0 * (1 - (y / H) ** .9 * .96)
        ph = rng.uniform(0, TAU, 3)
        fl = lambda L, a: 1 + np.exp(-L / (H * .028)) * (.75 + .38 * np.sin(a * 3 + ph[0]) + .25 * np.sin(a * 5 + ph[1]))
        urep = max(1, round(TAU * r0 / .8)); tube(bark, path, rad, sd, urep, .8 * (TAU * r0 / urep / .8), H, fl, .72 + .28 * np.clip(y / (H * .06), 0, 1) - (.25 * np.clip((y - base * H) / (H * .2), 0, 1)))
        # branches
        yb = base * H; ys = []; yc = yb
        while yc < H * .985:
            t = (yc - yb) / (H - yb); ys.append(yc); yc += (.52 - .3 * t) / dens * (1.35 if kind == 'pine' else 1) * rng.uniform(.8, 1.2) * H / 18 ** .5 / H ** .5
        keep = [1, .52, .27][lod]; acc_k = 0; az = rng.uniform(0, TAU)
        for yc in ys:
            t = (yc - yb) / (H - yb)
            nb = rng.integers(5, 8) if kind == 'fir' else rng.integers(3, 6)
            for j in range(nb):
                az += TAU / nb * rng.uniform(.8, 1.2) + .13; R = rng.random(12)
                prof = ((1 - t) ** .92 * min(1, .7 + t * 2.4) if kind == 'fir' else (np.sin(np.pi * min(1, .26 + t * .72)) ** .7 * (.62 + .38 * np.sin(yc * 2.1 + az * 2 + seed))))
                L = Lmax * prof * ((.62 + .62 * R[0] ** 1.5) if kind == 'fir' else (.7 + .5 * R[0])) + (.16 if kind == 'fir' else .3) * H / 18
                if gap and R[11] < gap: continue
                acc_k += keep
                if acc_k < 1: continue
                acc_k -= 1
                pit = np.radians((34 * t ** 1.3 - 14 * droop * (1 - t) + 9 * (R[1] - .5) * 2) if kind == 'fir' else (30 * t + 6 + 26 * (R[1] - .5)))
                d = np.array([np.cos(az) * np.cos(pit), np.sin(pit), np.sin(az) * np.cos(pit)]); yy = yc + (R[2] - .5) * .35
                b = np.array([cx(yy), yy, cz(yy)]); names = ['big_a', 'big_b'] if L > 1.7 else ['mid_a', 'mid_b'] if L > .8 else ['tip', 'mid_b']
                rc = rects[names[int(R[3] * 2)]]; asp = rc['size'][1] / rc['size'][0]; W = L * asp * (1.0 + .2 * R[4]) * [1, 1.35, 1.8][lod]
                tint = (np.array([1, 1, 1.]) + (R[5] - .5) * np.array([.22, .10, .16])) * (.82 + .18 * np.clip(t * 1.4, 0, 1)) * (1 + .12 * (R[6] - .5))
                seg = ([(3, 2), (2, 2), (1, 2)] if L > 1.1 else [(2, 2), (1, 2), (1, 1)])[lod]; up = np.array([0, 1., 0])
                bend = (-.10 * droop + .16 * R[7] * (1 - t)) if kind == 'fir' else .10 * R[7]
                sg = -.05 * droop if kind == 'fir' else .03
                if kind == 'fir':
                    r = .42 + .25 * R[8]
                    card(fol, b, d, rot(d, r, up), L, W, rc, seg, bend, .42, H, 0, tint, .42, R[9] < .5, rng, sg)
                    card(fol, b - [0, .06 * L, 0], nrm(d - [0, .10, 0]), rot(d, -r - .15, up), L * .93, W * .95, rc, seg, bend, .42, H, 0, tint * .93, .40, R[9] >= .5, rng, sg)
                else:
                    if lod < 2 and L > 1.2:   # visible bare branch
                        n = 4 - lod; s = np.linspace(0, .55, n); tube(bark, b + d * (s * L)[:, None] + up * (sg * L * np.sin(s * np.pi))[:, None], .02 * L * (1 - s * 1.2) + .008, 5 - lod, 1, .6, H, None, np.full(n, .7), s)
                    st = .18
                    card(fol, b + d * st * L, d, rot(d, .5 + .5 * R[8], up), L, W * .9, rc, seg, bend, .3, H, 0, tint, .55, R[9] < .5, rng, sg)
                    card(fol, b + d * st * L, d, rot(d, -.6 - .5 * R[10], up), L * .95, W * .9, rc, seg, bend, .3, H, 0, tint * .95, .55, R[9] >= .5, rng, sg)
        # leader shoots
        for j in range(2 if kind == 'fir' else 0):
            a = j * 1.57 + .3; rc = rects['big_b' if H > 6 else 'mid_b']; L = H * .075 + .2; card(fol, np.array([cx(H * .955), H * .955, cz(H * .955)]), np.array([.02, 1, .02]), np.array([np.cos(a), 0, np.sin(a)]), L, L * .42, rc, (1, 2), 0, .15, H, 0, np.ones(3), .8, j % 2, rng)
        # dead twigs below the crown
        if lod == 0 and base > .15:
            for j in range(int(9 * H / 18)):
                yy = rng.uniform(.25, 1) * yb; a = rng.uniform(0, TAU); L = rng.uniform(.3, 1.1); s = np.linspace(0, 1, 4)
                d = np.array([np.cos(a), rng.uniform(-.15, .25), np.sin(a)]); tube(bark, np.array([cx(yy), yy, cz(yy)]) + d * (s * L)[:, None] + np.array([0, 1, 0]) * (-.18 * L * s ** 2)[:, None], .017 * (1 - .8 * s) + .003, 4, 1, .5, H, None, np.full(4, .6), s * .4)
        out.append(dict(name=f'{name}_LOD{lod}', prims=[bark.prim(f'{SP}_bark'), fol.prim(f'{SP}_foliage')]))
        print(name, 'LOD', lod, 'bark', bark.tris(), 'foliage', fol.tris(), flush=True)
    return out

def simplify(pos, nor, uv, tri, target, weld=0.):
    import bpy
    if len(tri) <= target: return pos, nor, uv, tri
    bpy.ops.wm.read_factory_settings(use_empty=True)
    # weld by position so the decimator sees a closed surface, uv kept per corner
    q, inv = np.unique(np.round(pos, 5), axis=0, return_inverse=True); t2 = inv.ravel()[tri]
    ok = (t2[:, 0] != t2[:, 1]) & (t2[:, 1] != t2[:, 2]) & (t2[:, 0] != t2[:, 2]); t2, t0 = t2[ok], tri[ok]
    _, dd = np.unique(np.sort(t2, 1), axis=0, return_index=True); t2, t0 = t2[dd], t0[dd]   # some scans carry every triangle twice
    me = bpy.data.meshes.new('m'); me.from_pydata(q.tolist(), [], t2.tolist()); l = me.uv_layers.new(name='u'); l.data.foreach_set('uv', uv[t0.ravel()].astype(np.float32).ravel())
    ob = bpy.data.objects.new('o', me); bpy.context.scene.collection.objects.link(ob); wd = ob.modifiers.new('w', 'WELD'); wd.merge_threshold = weld; md = ob.modifiers.new('d', 'DECIMATE'); md.ratio = min(1, target / len(t2))
    e = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    if len(e.polygons) > target * 1.6 and weld < .2: return simplify(pos, nor, uv, tri, target, max(.002, weld * 2))
    e.calc_loop_triangles(); nl = len(e.loops)
    v = np.empty(len(e.vertices) * 3, np.float32); e.vertices.foreach_get('co', v); v = v.reshape(-1, 3); vn = np.empty(len(e.vertices) * 3, np.float32); e.vertices.foreach_get('normal', vn); vn = vn.reshape(-1, 3)
    lv = np.empty(nl, np.int32); e.loops.foreach_get('vertex_index', lv); lu = np.empty(nl * 2, np.float32); e.uv_layers[0].data.foreach_get('uv', lu); lu = lu.reshape(-1, 2)
    lt = np.empty(len(e.loop_triangles) * 3, np.int32); e.loop_triangles.foreach_get('loops', lt)
    key = np.c_[lv, np.round(lu * 8192).astype(np.int64)]; _, f, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    return v[lv[f]], vn[lv[f]], lu[f], inv.ravel()[lt].reshape(-1, 3)

def broadleaf(name, src, scale, spec, seed, rects, leaves=True, cut=None, yaw=0., nbr=(2600, 700, 160), ntr=(2600, 800, 220), ncl=(900, 330, 150), cs=1., sink=.0, tint=(1, 1, 1)):
    from insp import load, comps
    from scipy.cluster.vq import kmeans2
    from scipy.spatial import cKDTree
    node, mt, ml, mb = spec; ps = {p['mat']: p for p in load(src) if p['node'] == node}; rng = np.random.default_rng(seed)
    T, Lf, Br = ps[mt], ps[ml], ps[mb]; c, s = np.cos(yaw), np.sin(yaw); M = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]], np.float32) * scale
    # centre the trunk foot on the origin
    foot = T['pos'][T['pos'][:, 1] < .12 * np.ptp(T['pos'][:, 1])]; 
    if cut: foot = foot[np.linalg.norm(foot[:, [0, 2]] - np.median(foot[:, [0, 2]], 0), axis=1) < cut[1]]
    o = np.array([np.median(foot[:, 0]), sink, np.median(foot[:, 2])], np.float32)
    f = lambda p: (p - o) @ M.T
    nc, vl, tl = comps(Lf); lc = np.zeros((nc, 3)); np.add.at(lc, vl, Lf['pos']); lc = f(lc / np.bincount(vl)[:, None])
    H = lc[:, 1].max(); ctr = np.array([np.median(lc[:, 0]), np.percentile(lc[:, 1], 25), np.median(lc[:, 2])])
    nb, bv, bt = comps(Br); mx = np.full((nb, 3), -1e9); mn = -mx; np.maximum.at(mx, bv, Br['pos']); np.minimum.at(mn, bv, Br['pos']); ext = np.linalg.norm(mx - mn, axis=1)
    blob, bl = kmeans2(lc[rng.choice(nc, min(nc, 8000), False)], 14, seed=1, minit='++'); out = []
    tt = T['idx'].reshape(-1, 3)
    if cut:   # drop the scanned ground slab
        q = T['pos'][tt].mean(1); tt = tt[~((q[:, 1] < cut[0]) & (np.linalg.norm(q[:, [0, 2]] - o[[0, 2]], axis=1) > cut[1]))]
    for lod in range(3):
        rng = np.random.default_rng(seed + 1); trunk, br, fol = Acc(), Acc(), Acc()
        p, n, u, i = simplify(T['pos'], T['nor'], T['uv'], tt, ntr[lod]); p = f(p); n = nrm(n @ M.T)
        ao = np.clip(.62 + .38 * p[:, 1] / (H * .08), .62, 1) * np.where(p[:, 1] > ctr[1], .8, 1); w = np.stack([np.clip(p[:, 1] / H, 0, 1) ** 1.6, 0 * p[:, 0]], -1)
        trunk.add(p, n, u, w, ao[:, None] * np.ones(3), i)
        k = np.argsort(-ext)[:(int(nbr[lod] / 14) if leaves else int(nbr[lod] / 11))]; sel = np.isin(bt, k)
        p, n, u, i = simplify(Br['pos'], Br['nor'], Br['uv'], Br['idx'].reshape(-1, 3)[sel], nbr[lod]); p = f(p); n = nrm(n @ M.T); w = np.stack([np.clip(p[:, 1] / H, 0, 1) ** 1.6, np.full(len(p), .1)], -1)
        br.add(p, n, u, w, np.full((len(p), 3), .75 if leaves else 1.), i)
        if leaves:
            K = ncl[lod]; cc, lab = kmeans2(lc[rng.choice(nc, min(nc, 12000), False)], K, seed=3, minit='points'); kd = cKDTree(cc); _, la = kd.query(lc); cnt = np.bincount(la, minlength=K)
            brad = 1.25 * np.median(cKDTree(blob).query(blob, 2)[0][:, 1]); spacing = np.median(kd.query(cc, 2)[0][:, 1]); bk = cKDTree(blob)
            _, bi = bk.query(cc); blobt = np.random.default_rng(9).random(len(blob)); wob = lambda P: nrm(nrm(P - ctr) + .0) ; rad = np.linalg.norm(cc - ctr, axis=1); order = np.arange(K)
            for j in order:
                if cnt[j] < 3: continue
                R = rng.random(12); pc = cc[j]; r = np.sqrt(((lc[la == j] - pc) ** 2).sum(1).mean()); size = cs * (2.5 * r + .3 * scale / 2.6) * (.85 + .3 * R[0])
                g = nrm(pc - ctr); lo = nrm(pc - blob[bi[j]]); out_d = nrm(g * .8 + lo * .5 + (R[1:4] - .5) * .9)
                depth = np.clip(np.linalg.norm(pc - blob[bi[j]]) / (np.linalg.norm(cc[bi == bi[j]] - blob[bi[j]], axis=1).max() + 1e-6), 0, 1)
                q = np.linalg.norm((pc - ctr)); far = np.percentile(rad, 92); ao = np.clip(.38 + .42 * (q / far) ** 1.3 + .3 * depth * max(.3, .5 + .5 * lo[1]), .35, 1.05)
                bt_ = blobt[bi[j]]; tn = np.array(tint) * (1 + (.65 * bt_ + .35 * R[4] - .5) * np.array([.24, .10, .18])) * (1 + .07 * (R[5] - .5)); rect = rects[str(int(R[6] * 4) % 4)]['uv']
                for c2 in range(2 if lod < 2 else 1):
                    z = out_d if c2 == 0 else nrm(np.cross(out_d, [0, 1, 0.01]) + out_d * .25 + np.array([0, .2, 0])); u_ = nrm(np.array([0, 1, 0]) - z * z[1]); x_ = np.cross(u_, z); a = (R[7 + c2] - .5) * 1.6; x, y = x_ * np.cos(a) + u_ * np.sin(a), u_ * np.cos(a) - x_ * np.sin(a)
                    g2 = 2 if (lod == 0 and c2 == 0) or lod == 1 and c2 == 0 else 1; t = np.linspace(-1, 1, g2 + 1); yy, xx = np.meshgrid(-t, t, indexing='ij'); xx, yy = xx.ravel(), yy.ravel()
                    dome = -(xx ** 2 + yy ** 2) * .16 * size if g2 == 2 else 0 * xx
                    P = pc + (x * xx[:, None] + y * yy[:, None]) * size * .5 + z * dome[:, None] + z * .1 * size
                    N = nrm(nrm(P - ctr) * .75 + nrm(P - blob[bi[j]]) * .55 + np.array([0, .25, 0]) + z * .15)
                    U = np.stack([rect[0] + (rect[2] - rect[0]) * (xx * (1 if R[9] < .5 else -1) * .5 + .5), rect[1] + (rect[3] - rect[1]) * (.5 - yy * .5)], -1)
                    w = np.stack([np.clip(P[:, 1] / H, 0, 1) ** 1.6, .35 + .65 * np.clip(np.sqrt(xx ** 2 + yy ** 2), 0, 1) * np.ones(len(P))], -1)
                    pr_ = np.linalg.norm((P - ctr) * [1, .9, 1], axis=1) / far; dl = np.linalg.norm(P - blob[bi[j]], axis=1) / brad
                    av = np.clip(.30 + .42 * np.clip(pr_, 0, 1.1) ** 1.4 + .24 * np.clip(dl, 0, 1.2) + .10 * N[:, 1], .32, 1)
                    fol.add(P, N, U, w, np.clip(av[:, None] * tn, 0, 1), grid_idx(g2, g2)[:, ::-1])
        pr = [trunk.prim(f'{SP}_trunk'), br.prim(f'{SP}_branch')] + ([fol.prim(f'{SP}_foliage')] if leaves else [])
        out.append(dict(name=f'{name}_LOD{lod}', prims=pr)); print(name, 'LOD', lod, 'trunk', trunk.tris(), 'br', br.tris(), 'fol', fol.tris(), 'H', round(float(H), 1), flush=True)
    return out

def bush(name, seed, R, Hh, rects, n=(46, 18, 7)):
    out = []
    for lod in range(3):
        rng = np.random.default_rng(seed); st, fol = Acc(), Acc(); blobs = [np.array([rng.uniform(-.45, .45) * R, rng.uniform(.4, .62) * Hh, rng.uniform(-.45, .45) * R]) for _ in range(4)]; c0 = np.array([0, .2 * Hh, 0])
        for j in range([7, 3, 0][lod]):
            a = rng.uniform(0, TAU); s = np.linspace(0, 1, 4); e = np.array([np.cos(a) * R * .55, Hh * .75, np.sin(a) * R * .55]); tube(st, e * s[:, None] ** [1.4, .8, 1.4] - [0, .05, 0], .022 * (1 - .7 * s), 5 - lod, 1, .5, Hh, None, np.full(4, .7), s * .3)
        for j in range(n[lod]):
            q = rng.random(10); a = j * 2.399 + q[0]; el = np.arcsin(((j + .5) / n[lod]) * 1.12 - .12); rr = 1 - .25 * q[1]; g = np.array([np.cos(a) * np.cos(el), np.sin(el), np.sin(a) * np.cos(el)]); pc = c0 + g * [R * .74 * rr, Hh * .62 * rr, R * .74 * rr]; pc[1] = max(pc[1], .16 * Hh)
            size = R * (.95 if lod == 0 else 1.25 if lod == 1 else 1.75) * (.8 + .4 * q[2]); b = min(blobs, key=lambda b: np.linalg.norm(pc - b)); rect = rects[str(int(q[3] * 4) % 4)]['uv']
            for c2 in range([2, 2, 1][lod]):
                z = nrm(g + (q[4:7] - .5) * .7) if c2 == 0 else nrm(np.cross(g, [0, 1, .01]) + g * .25); u_ = nrm(np.array([0, 1, 0]) - z * z[1]); x_ = np.cross(u_, z); g2 = 2 if c2 == 0 and lod < 2 else 1; t = np.linspace(-1, 1, g2 + 1); yy, xx = np.meshgrid(-t, t, indexing='ij'); xx, yy = xx.ravel(), yy.ravel()
                P = pc + (x_ * xx[:, None] + u_ * yy[:, None]) * size * .5 - z * ((xx ** 2 + yy ** 2) * .16 * size * (g2 == 2))[:, None]; P[:, 1] = np.maximum(P[:, 1], -.02); N = nrm(nrm(P - c0) + nrm(P - b) * .5 + [0, .3, 0])
                U = np.stack([rect[0] + (rect[2] - rect[0]) * (xx * (1 if q[7] < .5 else -1) * .5 + .5), rect[1] + (rect[3] - rect[1]) * (.5 - yy * .5)], -1); h = np.clip(P[:, 1] / Hh, 0, 1); av = np.clip(.34 + .5 * h + .18 * np.linalg.norm(P - b, axis=1) / R, .3, 1)
                fol.add(P, N, U, np.stack([h ** 1.4 * .6, .3 + .7 * np.sqrt(xx ** 2 + yy ** 2) / 1.42], -1), av[:, None] * (1 + (q[8] - .5) * np.array([.12, .06, .1])), grid_idx(g2, g2)[:, ::-1])
        out.append(dict(name=f'{name}_LOD{lod}', prims=([st.prim(f'{SP}_branch')] if st.i else []) + [fol.prim(f'{SP}_foliage')])); print(name, lod, st.tris() + fol.tris())
    return out

def foliage_mat(sp): return dict(alb=S + f'web/{sp}_albedo.webp', nor=S + f'web/{sp}_normal.webp', nscale=.7, rough=.78, alpha='MASK', cutoff=.42, double=True)
def wood_mat(sp, part): return dict(alb=S + f'web/{sp}_{part}_albedo.webp', nor=S + f'web/{sp}_{part}_normal.webp', rough=.92)
if __name__ == '__main__':
    for SP in WHAT:
        R = json.load(open(S + f'atlas/{SP}.json')) if os.path.exists(S + f'atlas/{SP}.json') else None
        if SP == 'fir':
            N = conifer('fir_a', 3, 21, 4.7, .05, 'fir', 1.0, 1.0, R) + conifer('fir_b', 8, 16, 3.7, .10, 'fir', 1.05, 1.3, R) + conifer('fir_c', 21, 25, 4.2, .30, 'fir', .95, .9, R, gap=.12) + conifer('fir_sapling', 5, 3.4, 1.0, .05, 'fir', 1.0, .5, R)
            M = {'fir_bark': wood_mat('fir', 'bark'), 'fir_foliage': foliage_mat('fir')}
        elif SP == 'pine':
            N = conifer('pine_a', 4, 20, 3.4, .45, 'pine', 1.35, 1., R, gap=.14) + conifer('pine_b', 12, 15, 3.2, .36, 'pine', 1.4, 1., R, gap=.14) + conifer('pine_c', 31, 23, 3.0, .55, 'pine', 1.4, 1., R, gap=.14)
            M = {'pine_bark': wood_mat('pine', 'bark'), 'pine_foliage': foliage_mat('pine')}
        else:
            I = lambda k: (f'island_tree_0{k}_LOD0', f'island_tree_0{k}', f'island_tree_0{k}_leaves', f'island_tree_0{k}_branches')
            if SP == 'oak': N = broadleaf('oak_a', 'island_tree_01', 2.7, I(1), 1, R, cut=(.12, .5), sink=.03)
            if SP == 'elm': N = broadleaf('elm_a', 'tree_small_02', 3.1, ('tree_small_02_LOD0', 'tree_small_02_trunk', 'tree_small_02_leaves', 'tree_small_02_branches'), 2, R, sink=.0, cs=1.05)
            if SP == 'ash': N = broadleaf('ash_a', 'jacaranda_tree', .95, ('jacaranda_tree_LOD0', 'jacaranda_tree_trunk', 'jacaranda_tree_leaves', 'jacaranda_tree_branches'), 3, R, cut=(.4, 1.6), sink=.1, ncl=(1000, 380, 170))
            if SP == 'oak2': SP0, R = 'oak', json.load(open(S + 'atlas/oak.json')); N = broadleaf('oak_b', 'island_tree_02', 2.9, I(2), 5, R, cut=(.1, .42), sink=.03)
            if SP == 'oak3': R = json.load(open(S + 'atlas/oak.json')); N = broadleaf('oak_c', 'island_tree_03', 2.6, I(3), 6, R, cut=(.06, .6), sink=.02)
            if SP == 'dead1': N = broadleaf('dead_a', 'island_tree_01', 2.7, I(1), 1, None, leaves=False, cut=(.12, .5), sink=.03, nbr=(5200, 1500, 350), ntr=(2800, 900, 240))
            if SP == 'dead3': N = broadleaf('dead_b', 'island_tree_03', 2.8, I(3), 1, None, leaves=False, cut=(.06, .6), sink=.02, nbr=(4800, 1400, 350), ntr=(2800, 900, 240))
            if SP == 'elm': N += bush('bush_a', 3, 1.25, 1.7, R) + bush('bush_b', 4, .85, 1.05, R)
            if SP == 'oak': N += bush('bush_c', 6, 1.6, 2.4, R)
            F = 'oak' if SP.startswith('oak') else SP
            M = {f'{SP}_trunk': wood_mat(SP, 'trunk'), f'{SP}_branch': wood_mat(F, 'branch')}
            if R: M[f'{SP}_foliage'] = foliage_mat(F)
        glb.write(S + f'rawglb/tree_{SP}.glb', N, M)
