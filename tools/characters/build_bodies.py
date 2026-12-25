"""Exports every race and body: four heads with expressions, hands, forearms, shins, baked underclothes, eyes, brows and lashes, plus the rig."""
import sys, os, json
sys.path.insert(0, os.path.join(os.path.dirname(__file__), 'lib'))
import numpy as np
from PIL import Image
import bpy
import mh, races, skinuv, skel, shapes, garment as G
from writer import Writer, compact
from outfit import top4
RAW = os.environ.get('CHAR_RAW', '/tmp/claude-0/s/076306337769/scratchpad/characters/work/raw')
OUT = os.path.join(os.path.dirname(__file__), '../../public/assets/characters')
EXPR = {'blink': (('eyeBlinkLeft', 1.), ('eyeBlinkRight', 1.)), 'jaw': (('jawOpen', .75),), 'smile': (('mouthSmileLeft', .6), ('mouthSmileRight', .6), ('cheekSquintLeft', .4), ('cheekSquintRight', .4)), 'brow': (('browDownLeft', .9), ('browDownRight', .9), ('eyeSquintLeft', .3), ('eyeSquintRight', .3))}
BROWS = {'m': ['eyebrow009', 'eyebrow012', 'eyebrow001', 'eyebrow008'], 'f': ['eyebrow001', 'eyebrow006', 'eyebrow010', 'eyebrow012']}
FR = 1024          # fringe atlas


def split(faces, fuv):
    """Unique (vertex, uv) corners"""
    key = faces.ravel().astype(np.int64) * 100000 + fuv.ravel(); u, inv = np.unique(key, return_inverse=True); return (u // 100000).astype(int), (u % 100000).astype(int), inv.reshape(faces.shape)


def fringe_items(sex):
    out = []
    for i, n in enumerate(BROWS[sex]):
        d = next(p for p in (f'{mh.PACKS}/eyebrows01/eyebrows/{n}', f'{mh.PACKS}/system/eyebrows/{n}') if os.path.isdir(p)); out.append((d, n, (0, i * 128, 512, 128)))
    out.append((f'{mh.PACKS}/system/eyelashes/eyelashes0{"1" if sex == "m" else "2"}', None, (0, 512, 512, 512))); return out


def load_clo(d):
    import glob
    c = mh.read_mhclo(glob.glob(d + '/*.mhclo')[0]); v, vt, f, ft, _, _ = mh.load_obj(c['obj'] if os.path.exists(c.get('obj', '')) else glob.glob(d + '/*.obj')[0])
    f = np.array([x if len(x) == 4 else list(x) + [x[-1]] for x in f]); ft = np.array([x if len(x) == 4 else list(x) + [x[-1]] for x in ft]); return c, vt, f, ft


def fringe_texture():
    """Greyscale strand colour and alpha for brows and lashes of both sexes: left half men, right half women"""
    import glob
    im = np.zeros((FR, FR, 4), np.uint8)
    for k, sex in enumerate('mf'):
        for d, n, (x, y, w, h) in fringe_items(sex):
            t = [p for p in glob.glob(d + '/*.png') if 'nrm' not in p.lower() and 'norm' not in p.lower() and 'spec' not in p.lower()][0]; a = Image.open(t).convert('RGBA'); c, vt, f, ft = load_clo(d); lo, hi = vt[np.unique(ft)].min(0), vt[np.unique(ft)].max(0); W, H = a.size
            a = a.crop((int(lo[0] * W), int((1 - hi[1]) * H), int(np.ceil(hi[0] * W)), int(np.ceil((1 - lo[1]) * H)))).resize((w - 8, h - 8), Image.LANCZOS); q = np.asarray(a); im[y + 4:y + h - 4, x + 4 + k * 512:x + w - 4 + k * 512] = q
    g = im[..., :3].mean(-1); a = im[..., 3]; g = np.clip(g / max(1, np.percentile(g[a > 128], 90)) * 200, 40, 255) if (a > 128).any() else g
    os.makedirs(OUT + '/skin', exist_ok=True); Image.fromarray(np.stack([g.astype(np.uint8)] * 3 + [a], -1)).save(OUT + '/skin/fringe.webp', quality=90, method=6, exact=True)


def fringe_mesh(sex, face, v, vm, W):
    parts = []; its = fringe_items(sex); X = 512 * 'mf'.index(sex)
    for (d, n, (x, y, w, h)) in (its[face], its[-1]):
        c, vt, f, ft = load_clo(d); lo, hi = vt[np.unique(ft)].min(0), vt[np.unique(ft)].max(0); vi, ti, idx = split(f, ft); p = mh.fit_mhclo(c, v * 10) / 10
        # keep the cards a hair's breadth above the skin
        uv = (vt[ti] - lo) / (hi - lo); uv = np.stack([(X + x + 4 + uv[:, 0] * (w - 8)) / FR, (y + 4 + (1 - uv[:, 1]) * (h - 8)) / FR], 1); nn = mh.vnormals(p, f)
        if n: p = p + nn * .0008
        wt = (W[c['ref']] * c['w'][..., None]).sum(1); t = mh.tri(idx)
        parts.append(dict(position=p[vi], normal=nn[vi], uv=uv, w=wt[vi], index=t, morphs={k: ((mh.fit_mhclo(c, vm[k] * 10) - mh.fit_mhclo(c, v * 10)) / 10)[vi] for k in vm}))
    return join(parts)


def join(parts):
    n = 0; out = {k: [] for k in parts[0] if k != 'morphs'}; mo = {k: [] for k in parts[0].get('morphs', {})}
    for p in parts:
        for k in out: out[k].append(p[k] + n if k == 'index' else p[k])
        for k in mo: mo[k].append(p['morphs'][k])
        n += len(p['position'])
    r = {k: np.concatenate(a) for k, a in out.items()}
    if mo: r['morphs'] = {k: np.concatenate(a) for k, a in mo.items()}
    return r


def eye_mesh(v):
    """Eyeball with a slight cornea bulge. uv: planar from the front, 0.5 = iris centre"""
    b = mh.base(); out = []; meta = []
    for s in 'lr':
        ids = sorted({x for i in np.nonzero(b['fg'] == b['groups'].index(f'helper-{s}-eye'))[0] for x in b['all_faces'][i]}); p = v[ids]; c = (p.max(0) + p.min(0)) / 2; r = float((p.max(0) - p.min(0)).mean() / 2) * .985
        nu, a = 28, np.concatenate([np.linspace(0, .62, 9), np.linspace(.75, 1.9, 8)]); th = np.arange(nu + 1) / nu * 2 * np.pi; bulge = 1 + .055 * np.exp(-(a / .42) ** 4)
        P = np.stack([np.stack([np.sin(q) * np.sin(th) * k, np.sin(q) * np.cos(th) * k, np.full(nu + 1, np.cos(q)) * k], 1) for q, k in zip(a, bulge)]); N = np.stack([np.stack([np.sin(q) * np.sin(th), np.sin(q) * np.cos(th), np.full(nu + 1, np.cos(q))], 1) for q in a])
        U = np.stack([np.stack([.5 + .5 * np.sin(th) * q / 1.9, .5 - .5 * np.cos(th) * q / 1.9], 1) for q in a]); m, k = len(a), nu + 1
        i, j = np.meshgrid(np.arange(m - 1), np.arange(nu), indexing='ij'); q = i * k + j; t = np.stack([q, q + k, q + 1, q + 1, q + k, q + k + 1], -1).reshape(-1, 3); t = t[:, ::-1]
        X = c + P * r; fn = np.cross(X.reshape(-1, 3)[t[:, 1]] - X.reshape(-1, 3)[t[:, 0]], X.reshape(-1, 3)[t[:, 2]] - X.reshape(-1, 3)[t[:, 0]]); t = t if (fn * N.reshape(-1, 3)[t[:, 0]]).sum() > 0 else t[:, ::-1]
        W = np.zeros((m * k, len(races.BONES))); W[:, races.BONES.index('head')] = 1; out.append(dict(position=X.reshape(-1, 3), normal=N.reshape(-1, 3), uv=U.reshape(-1, 2), w=W, index=t)); meta.append([*c.round(5).tolist(), round(r, 5)])
    return join(out), meta


def tusk_mesh(v, vm, k):
    """Two lower tusks. UV points at the ivory patch of the orc skin"""
    J = lambda n: mh.joint(v, n); lip = races.uv_mask('lips')[:13380] > .6; p = v[:13380]; out = []; H = p[:, 1].max() / 2.04; L = p[lip]; cy = (L[:, 1].max() + L[:, 1].min()) / 2
    for s in (1, -1):
        q = L[(L[:, 0] * s > np.abs(L[:, 0]).max() * .50) & (L[:, 0] * s < np.abs(L[:, 0]).max() * .78)]; b0 = np.array([q[:, 0].mean(), cy - .007 * H, q[:, 2].max() - .012 * H])
        g = shapes.horn(b0, [[s * .25, .55, .75], [s * .20, 1, .35], [s * -.02, 1, -.05]], (.026 + .020 * k) * H, .0058 * H * (.75 + .35 * k), n=14, nu=10, ridges=0.); m, n = g.shape[:2]; g = np.concatenate([g, g[:, :1]], 1); n += 1
        i, j = np.meshgrid(np.arange(m - 1), np.arange(n - 1), indexing='ij'); a = i * n + j; t = np.stack([a, a + n, a + 1, a + 1, a + n, a + n + 1], -1).reshape(-1, 3); nn = G.grid_normals(g[:, :-1], True); nn = np.concatenate([nn, nn[:, :1]], 1)
        X = g.reshape(-1, 3); fn = np.cross(X[t[:, 1]] - X[t[:, 0]], X[t[:, 2]] - X[t[:, 0]]); c = g.mean(1, keepdims=True); outw = ((g - c) * nn).sum() > 0; nn = nn if outw else -nn; t = t if (fn * nn.reshape(-1, 3)[t[:, 0]]).sum() > 0 else t[:, ::-1]
        u = np.stack(np.broadcast_arrays((1800 + np.arange(n) / (n - 1) * 80)[None], (1430 + np.arange(m) / (m - 1) * 180)[:, None]), -1) / skinuv.S; W = np.zeros((m * n, len(races.BONES))); W[:, races.BONES.index('head')] = 1
        near = np.linalg.norm(p - b0, axis=1).argsort()[:12]; out.append(dict(position=X, normal=nn.reshape(-1, 3), uv=u.reshape(-1, 2), w=W, index=t, morphs={e: np.tile((vm[e][near] - v[near]).mean(0), (m * n, 1)) * (1. if e in ('jaw',) else .5) for e in vm}))
    return join(out)


def finish(m, J):
    w = skel.split_twist(m['position'], m.pop('w'), J); m['joints'], m['weights'] = top4(w); return m


def main(which=None):
    os.makedirs(RAW, exist_ok=True); fringe_texture(); b = mh.base(); vi, ti, idx = split(b['faces'], b['fuv']); reg = skinuv.regions(); tri = mh.tri(idx); treg = np.concatenate([reg, reg]); uv = skinuv.atlas()[ti] / skinuv.S; W = races.weights(); rigs = {}
    fn = OUT + '/rigs.json'
    if os.path.exists(fn): rigs = json.load(open(fn))
    for race in races.RACES:
        for sex in 'mf':
            key = f'{race}_{sex}'
            if which and key not in which: continue
            wr = Writer(); info = None
            for f in range(4):
                v = races.build(race, sex, f); vm = {k: races.build(race, sex, f, t) for k, t in EXPR.items()}; vc = skinuv.clothe(v); d = {k: (a - v) for k, a in vm.items()}
                n = mh.vnormals(vc[:13380], b['faces']); h, _ = races.heads_tails(v); J = {q: h[i] for i, q in enumerate(races.BONES)}
                m = dict(position=vc[vi], normal=n[vi], uv=uv, w=W[vi], index=tri, morphs={k: a[vi] for k, a in d.items()}); q = compact(m, treg == 0)
                if race == 'orc': q = join([q, tusk_mesh(v, vm, 1. if sex == 'm' else .45)])
                wr.add(f'head{f}', finish(q, J))
                if f == 0:
                    m.pop('morphs')
                    for r, nme in ((1, 'hands'), (2, 'fore'), (3, 'shins'), (4, 'under'), (5, 'upper')): wr.add(nme, finish(compact(m, treg == r), J))
                    info = skel.rig(v); info['height'] = round(float(v[:13380, 1].max()), 4); info['eyes'] = []; info['faceY'] = round(float(mh.joint(v, 'joint-l-eye')[1]), 4)
                e, em = eye_mesh(v); wr.add(f'eyes{f}', finish(e, J)); info['eyes'].append(em); wr.add(f'fringe{f}', finish(fringe_mesh(sex, f, v, vm, W), J))
            wr.save(f'{RAW}/body_{key}.glb'); info['hair'] = rigs.get(key, {}).get('hair'); rigs = {**(json.load(open(fn)) if os.path.exists(fn) else {}), key: info}; print(key, os.path.getsize(f'{RAW}/body_{key}.glb') // 1024, 'KB', info['height'], flush=True); import subprocess; r = subprocess.run(['node', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'pack.mjs'), f'{RAW}/body_{key}.glb', f'{OUT}/body/body_{key}.glb'], capture_output=True, text=True); print(r.stdout.strip()[:200] or r.stderr[-400:], flush=True); json.dump(rigs, open(fn, 'w'), separators=(',', ':'))
    json.dump(rigs, open(fn, 'w'), separators=(',', ':'))


if __name__ == '__main__': main(sys.argv[1:])
