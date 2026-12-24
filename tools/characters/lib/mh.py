"""MakeHuman data reader (CC0 assets only, no MakeHuman/MPFB code is used).

Reads the hm08 base mesh, the morph targets, the rig and weight tables and `.mhclo` proxies
with numpy and gives plain arrays back. Units: metres, Y up, facing +Z.
"""
import os, gzip, json, glob, functools
import numpy as np

ROOT = os.environ.get('MH_ROOT', '/tmp/claude-0/s/076306337769/scratchpad/characters/dl')
DATA = ROOT + '/mpfbdata/src/mpfb/data'
PACKS = ROOT + '/mh'
SCALE = 0.1  # decimetres to metres


def load_obj(path):
    """verts, uvs, faces [(vi...)], face uv ids, face group ids, group names"""
    v, vt, f, ft, fg, groups = [], [], [], [], [], []
    g = 0
    with open(path, errors='ignore') as fh:
        for line in fh:
            if line.startswith('v '):
                v.append([float(x) for x in line.split()[1:4]])
            elif line.startswith('vt '):
                vt.append([float(x) for x in line.split()[1:3]])
            elif line.startswith(('g ', 'o ')):
                name = line[2:].strip()
                if name not in groups:
                    groups.append(name)
                g = groups.index(name)
            elif line.startswith('f '):
                a, b = [], []
                for tok in line.split()[1:]:
                    p = tok.split('/')
                    a.append(int(p[0]) - 1)
                    b.append(int(p[1]) - 1 if len(p) > 1 and p[1] else 0)
                f.append(a); ft.append(b); fg.append(g)
    return np.array(v, float), np.array(vt if vt else [[0, 0]], float), f, ft, np.array(fg), groups


@functools.lru_cache(None)
def base():
    v, vt, f, ft, fg, groups = load_obj(DATA + '/3dobjs/base.obj')
    b = {'v': v, 'vt': vt, 'groups': groups}
    body = groups.index('body')
    sel = [i for i in range(len(f)) if fg[i] == body]
    b['faces'] = np.array([f[i] for i in sel]); b['fuv'] = np.array([ft[i] for i in sel])
    b['all_faces'] = f; b['all_fuv'] = ft; b['fg'] = fg
    b['cubes'] = {}
    for gi, name in enumerate(groups):
        if name.startswith('joint-'):
            ids = sorted({x for i in np.nonzero(fg == gi)[0] for x in f[i]})
            b['cubes'][name] = np.array(ids)
    b['nbody'] = int(b['faces'].max()) + 1
    return b


@functools.lru_cache(None)
def target_index():
    idx = {}
    for p in glob.glob(DATA + '/targets/**/*.target*', recursive=True) + glob.glob(PACKS + '/*/targets/**/*.target*', recursive=True):
        n = os.path.basename(p).replace('.gz', '').replace('.target', '')
        idx.setdefault(n, p)
    return idx


@functools.lru_cache(None)
def target(name):
    p = target_index()[name]
    op = gzip.open if p.endswith('.gz') else open
    ids, d = [], []
    with op(p, 'rt', errors='ignore') as fh:
        for line in fh:
            if line.startswith('#') or not line.strip():
                continue
            a = line.split()
            if len(a) >= 4:
                ids.append(int(a[0])); d.append([float(a[1]), float(a[2]), float(a[3])])
    return np.array(ids, int), np.array(d, float).reshape(-1, 3)


def _parts(value, table):
    for lo, hi, a, b in table:
        if lo <= value <= hi:
            t = (value - lo) / (hi - lo)
            return [(a, 1 - t), (b, t)]
    raise ValueError(value)


def macro_targets(gender, age, muscle, weight, proportions, height, cup=0.5, firm=0.5, ethnic=(1 / 3, 1 / 3, 1 / 3)):
    """Same blending scheme as MakeHuman. ethnic: weights of the african, asian, caucasian averages."""
    G = [('female', 1 - gender), ('male', gender)]
    A = _parts(age, [(0, .1875, 'baby', 'child'), (.1875, .5, 'child', 'young'), (.5, 1, 'young', 'old')])
    M = _parts(muscle, [(0, .5, 'minmuscle', 'averagemuscle'), (.5, 1, 'averagemuscle', 'maxmuscle')])
    W = _parts(weight, [(0, .5, 'minweight', 'averageweight'), (.5, 1, 'averageweight', 'maxweight')])
    P = [('uncommonproportions', max(0, 1 - 2 * proportions)), ('idealproportions', max(0, 2 * proportions - 1))]
    H = [('minheight', max(0, 1 - 2 * height)), ('maxheight', max(0, 2 * height - 1))]
    C = _parts(cup, [(0, .5, 'mincup', 'averagecup'), (.5, 1, 'averagecup', 'maxcup')])
    F = _parts(firm, [(0, .5, 'minfirmness', 'averagefirmness'), (.5, 1, 'averagefirmness', 'maxfirmness')])
    out = {}
    def add(n, w):
        if w > 1e-4 and n in target_index():
            out[n] = out.get(n, 0) + w
    for r, rw in zip(('african', 'asian', 'caucasian'), ethnic):
        for g, gw in G:
            for a, aw in A:
                add(f'{r}-{g}-{a}', rw * gw * aw)
    for g, gw in G:
        for a, aw in A:
            for m, mw in M:
                for w, ww in W:
                    k = gw * aw * mw * ww
                    add(f'universal-{g}-{a}-{m}-{w}', k)
                    for p, pw in P: add(f'{g}-{a}-{m}-{w}-{p}', k * pw)
                    for h, hw in H: add(f'{g}-{a}-{m}-{w}-{h}', k * hw)
                    for c, cw in C:
                        for fi, fw in F: add(f'{g}-{a}-{m}-{w}-{c}-{fi}', k * cw * fw)
    return out


def apply(v, targets):
    v = v.copy()
    for n, w in targets.items():
        if abs(w) < 1e-5: continue
        ids, d = target(n)
        np.add.at(v, ids, d * w)
    return v


def lr(d):
    """Expands 'x-foo' names to both sides (l-, r-)."""
    out = {}
    for k, w in d.items():
        if k.startswith('x-'):
            out['l-' + k[2:]] = w; out['r-' + k[2:]] = w
        else:
            out[k] = w
    return out


@functools.lru_cache(None)
def rig():
    r = json.load(open(DATA + '/rigs/standard/rig.game_engine.json'))
    w = json.load(open(DATA + '/rigs/standard/weights.game_engine.json'))['weights']
    return r, w


def joint(v, name):
    return v[base()['cubes'][name]].mean(0)


def read_mhclo(path):
    """Clothes proxy: per vertex 3 base vertices, barycentric weights and an offset, or one direct vertex."""
    info = {'scale': {}}
    ref, w, off = [], [], []
    mode = None
    with open(path, errors='ignore') as fh:
        for line in fh:
            t = line.split()
            if not t or t[0].startswith('#'): continue
            if t[0] in ('x_scale', 'y_scale', 'z_scale'):
                info['scale'][t[0][0]] = (int(t[1]), int(t[2]), float(t[3]))
            elif t[0] == 'obj_file': info['obj'] = os.path.join(os.path.dirname(path), t[1])
            elif t[0] == 'material': info['mat'] = os.path.join(os.path.dirname(path), ' '.join(t[1:]))
            elif t[0] == 'verts': mode = 'v'
            elif t[0] in ('weights', 'delete_verts', 'name', 'uuid', 'z_depth', 'max_pole', 'tag', 'basemesh', 'vertexboneweights_file'):
                if mode == 'v' and t[0] in ('delete_verts', 'weights'): mode = None
                info[t[0]] = t[1:]
            elif mode == 'v':
                if len(t) == 1:
                    i = int(t[0]); ref.append([i, i, i]); w.append([1, 0, 0]); off.append([0, 0, 0])
                elif len(t) >= 9:
                    ref.append([int(x) for x in t[:3]]); w.append([float(x) for x in t[3:6]]); off.append([float(x) for x in t[6:9]])
    info['ref'] = np.array(ref); info['w'] = np.array(w, float); info['off'] = np.array(off, float)
    return info


def fit_mhclo(info, v):
    """v: full (incl. helpers) vertices in decimetres"""
    s = np.ones(3)
    for i, ax in enumerate('xyz'):
        if ax in info['scale']:
            a, b, d = info['scale'][ax]
            s[i] = abs(v[a][i] - v[b][i]) / d
    p = (v[info['ref']] * info['w'][:, :, None]).sum(1)
    return p + info['off'] * s


def tri(faces):
    faces = np.asarray(faces)
    if faces.shape[1] == 3: return faces
    a = np.concatenate([faces[:, [0, 1, 2]], faces[:, [0, 2, 3]]])
    return a[(a[:, 0] != a[:, 1]) & (a[:, 1] != a[:, 2]) & (a[:, 0] != a[:, 2])]


def vnormals(v, f):
    t = tri(f)
    n = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    out = np.zeros_like(v)
    for k in range(3): np.add.at(out, t[:, k], n)
    l = np.linalg.norm(out, axis=1, keepdims=True)
    return out / np.maximum(l, 1e-12)
