"""Rune golem: boulders on the human skeleton. python build_golem.py. Tiling rock from ambientCG (CC0), box-projected; carved signs carry a glow mesh."""
import sys, os, json, subprocess
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [os.path.join(HERE, 'lib'), HERE]
import numpy as np
import bpy, races, garment as G
from sdf import Clay, decimate, unit
from writer import Writer
RAW = os.environ.get('CHAR_RAW', '/tmp/claude-0/s/076306337769/scratchpad/characters/work/raw'); OUT = os.path.join(HERE, '../../public/assets/characters/outfit'); TILE = .62
V = lambda *a: np.array(a, float); rn = np.random.default_rng(21); BN = list(races.BONES)
GLYPH = [[[(0, 0), (0, 1)], [(0, .95), (.38, .68)], [(0, .62), (.38, .35)]], [[(0, 0), (0, 1)], [(-.3, .8), (.3, .5)], [(-.3, .45), (.3, .15)]], [[(-.3, 0), (0, 1), (.3, 0)], [(-.18, .42), (.18, .42)]], [[(0, 0), (0, 1)], [(-.32, 1), (0, .62), (.32, 1)]], [[(-.25, 0), (-.25, 1), (.25, .55), (-.25, .2)]], [[(-.3, 1), (.3, 0)], [(.3, 1), (-.3, 0)], [(0, 1), (0, 0)]], [[(0, .1), (.28, .5), (0, .9), (-.28, .5), (0, .1)]]]


def rock(c, r, up=(0, 1, 0), fwd=(0, 0, 1), planes=17, tris=700, rough=1., signs=(), seed=0):
    """One boulder: random planes around an ellipsoid, bevelled, chipped. signs: (glyph, face direction, size, (x, y))"""
    g = np.random.default_rng(seed); c = np.asarray(c, float); r = np.asarray(r, float); y = unit(np.array(up, float)); z = np.asarray(fwd, float); z = unit(z - (z @ y) * y); F = np.stack([np.cross(y, z), y, z]); h = max(r) / 17; k = Clay(-r * 1.25 - h * 3, r * 1.25 + h * 3, h); P = np.stack(np.meshgrid(*k.ax, indexing='ij'), -1).reshape(-1, 3)
    i = np.arange(planes) + .5; ph = np.arccos(1 - 2 * i / planes); th = np.pi * (1 + 5 ** .5) * i; D = np.stack([np.cos(th) * np.sin(ph), np.cos(ph), np.sin(th) * np.sin(ph)], 1); D = unit(D + g.normal(0, .22, D.shape)); H = np.linalg.norm(D * r, axis=1) * g.uniform(.74, .98, planes); q = P @ D.T - H; b = max(r) * .055; d = (b * np.log(np.exp(np.clip(q / b, -60, 60)).sum(1))).astype(np.float32); k.g = d.reshape(k.n)
    k.noise(.0065 * rough * max(r) / .15, max(r) * .30, seed); k.noise(.0028 * rough * max(r) / .15, max(r) * .08, seed + 1)
    for _ in range(int(3 * rough)): e = unit(g.normal(size=3)); t = e * r * .92; k.ball(t, max(r) * g.uniform(.10, .20), .012, cut=True)
    glow = []
    for gl, face, size, at in signs:
        f = unit(np.array(face, float)); a = unit(np.cross([0, 1, 0], f)); u = np.cross(f, a)
        for line in GLYPH[gl]:
            pts = []
            for (x0, y0), (x1, y1) in zip(line[:-1], line[1:]): pts += [(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t) for t in np.linspace(0, 1, 6)[:-1]]
            pts.append(line[-1]); W = []
            for x, yy in pts:
                o = a * (x * size * .8 + at[0]) + u * ((yy - .5) * size + at[1]); s = np.linspace(max(r) * 1.3, -max(r) * .2, 90)[:, None]; v = k.sample(o + f * s); j = int(np.argmax(v < 0)); W.append(o + f * s[max(j, 0)])
            W = np.array(W); w = size * .085; glow.append((W, a, u, f, w))
    v, n, qd = k.mesh(.55); V_, T = decimate(v, qd, tris); N = k.normal(V_, e=h * 1.1); fn = np.cross(V_[T[:, 1]] - V_[T[:, 0]], V_[T[:, 2]] - V_[T[:, 0]]); ax = np.abs(fn).argmax(1); key = T * 3 + ax[:, None]; u_, inv = np.unique(key, return_inverse=True); vi, a_ = u_ // 3, u_ % 3; p = V_[vi]; off = g.uniform(0, 1, 2)
    uv = np.where((a_ == 0)[:, None], p[:, [2, 1]], np.where((a_ == 1)[:, None], p[:, [0, 2]], p[:, [0, 1]])) / TILE * [1, -1] + off; tree = __import__('scipy.spatial', fromlist=['cKDTree']).cKDTree(V_); m = dict(position=p @ F + c, normal=N[vi] @ F, uv=uv, index=inv.reshape(-1, 3)); G_ = []
    for W, a, u, f, w in glow:
        j_ = tree.query(W, k=5)[1]; W = W + f * np.maximum(((V_[j_] - W[:, None]) @ f).max(1), 0)[:, None]; W[1:-1] = (W[:-2] + W[1:-1] * 2 + W[2:]) / 4; d = np.gradient(W, axis=0); d /= np.linalg.norm(d, axis=1, keepdims=True); s = np.cross(f, d); L = W - s * w * .62 + f * .0016; R = W + s * w * .62 + f * .0016; Q = np.stack([L, R], 1).reshape(-1, 3); j = np.arange(len(W) - 1) * 2; t = np.concatenate([np.stack([j, j + 1, j + 2], 1), np.stack([j + 1, j + 3, j + 2], 1)]); t = t if (np.cross(Q[t[0, 1]] - Q[t[0, 0]], Q[t[0, 2]] - Q[t[0, 0]]) @ f) > 0 else t[:, ::-1]; G_.append(dict(position=Q @ F + c, normal=np.tile(f @ F, (len(Q), 1)), uv=np.zeros((len(Q), 2)), index=t))
    return m, G_


def main():
    b = G.Body(races.build('human', 'm')); J = b.J; rocks, glows = [], []
    def add(bones, c, r, tris=700, **q):
        m, g = rock(c, r, tris=tris, seed=len(rocks) * 7 + 3, **q); w = np.zeros(len(BN)); [w.__setitem__(BN.index(n), v) for n, v in (bones.items() if isinstance(bones, dict) else [(bones, 1.)])]; rocks.append((m, w)); [glows.append((x, w)) for x in g]
    F = (0, 0, 1)
    add('spine_03', J['spine_03'] + V(0, .115, .010), (.300, .215, .215), 2400, planes=20, signs=((5, F, .15, (0, .015)), (0, F, .095, (-.135, .035)), (1, F, .095, (.135, .035)))); add(dict(spine_03=.6, spine_02=.4), J['spine_03'] + V(0, .06, -.115), (.235, .185, .135), 900); add('spine_01', J['spine_01'] + V(0, .050, .015), (.195, .130, .155), 1000, signs=((6, F, .085, (0, .0)),)); add('pelvis', J['pelvis'] + V(0, -.010, .0), (.205, .125, .150), 1000); add('spine_02', J['spine_02'] + V(.115, .035, .035), (.085, .080, .085), 300); add('spine_02', J['spine_02'] + V(-.120, .030, .030), (.080, .085, .080), 300)
    e = J['head'] + V(0, .035, .055); add('head', e, (.100, .105, .110), 900, planes=14); add('head', e + V(0, .055, .055), (.105, .036, .062), 350, planes=12); add(dict(head=.5, spine_03=.5), J['neck_01'] + V(0, .0, -.02), (.130, .080, .110), 400)
    for x in (1, -1): glows.append((slit(e + V(x * .040, .008, .101), .024, .0085, x), np.eye(len(BN))[BN.index('head')]))
    for s, x in (('l', 1), ('r', -1)):
        S_, E, H, K = J['upperarm_' + s], J['lowerarm_' + s], J['hand_' + s], J['middle_01_' + s]; d1, d2 = unit(E - S_), unit(H - E); side = V(x, 0, 0)
        add({'upperarm_' + s: .6, 'clavicle_' + s: .4}, S_ + V(x * .045, .045, 0), (.175, .150, .170), 1500, up=(x * .35, 1, 0), signs=((3 if x > 0 else 4, (x * .8, .1, .75), .10, (0, 0)),)); add('upperarm_' + s, S_ + d1 * .160, (.108, .145, .112), 700, up=d1); add({'upperarm_' + s: .5, 'lowerarm_' + s: .5}, E - d1 * .005, (.082, .080, .084), 300)
        add('lowerarm_' + s, E + d2 * .130, (.138, .170, .132), 1500, up=d2, fwd=(x, .4, 0), signs=((2 if x > 0 else 5, (0, 0, 1), .095, (0, .01)),)); add('lowerarm_' + s, E + d2 * .235 + V(x * .03, .03, 0), (.078, .080, .078), 280)
        dh = unit(K - H); add('hand_' + s, H + dh * .060, (.112, .105, .098), 800, up=dh); nn = unit(np.cross(J['index_01_' + s] - J['pinky_01_' + s], dh)); nn = nn if nn @ V(x, .3, 0) > 0 else -nn
        for i, f in enumerate(('index', 'middle', 'ring', 'pinky')):
            j = [J[f'{f}_0{q}_{s}'] for q in (1, 2, 3)]; w = unit(J['index_01_' + s] - J['pinky_01_' + s]) * (.034 * (1.5 - i)); add(f'{f}_01_{s}', (j[0] + j[1]) / 2 + w + dh * .02, (.040, .046, .042), 220, up=unit(j[1] - j[0])); add(f'{f}_02_{s}', j[2] + w + dh * .02, (.034, .046, .036), 200, up=unit(j[2] - j[1]))
        j = [J[f'thumb_0{q}_{s}'] for q in (1, 2, 3)]; add(f'thumb_02_{s}', (j[1] + j[2]) / 2 + (j[1] - j[0]) * .3, (.042, .062, .044), 240, up=unit(j[2] - j[1]))
        T, C, A, B_ = J['thigh_' + s], J['calf_' + s], J['foot_' + s], J['ball_' + s]; add('thigh_' + s, T + (C - T) * .42 + V(x * .010, 0, .005), (.122, .225, .130), 1100, up=T - C); add({'thigh_' + s: .5, 'calf_' + s: .5}, C + V(0, .0, .020), (.098, .110, .098), 400); add('calf_' + s, C + (A - C) * .52 + V(0, 0, .01), (.122, .215, .126), 1200, up=C - A, signs=((1 if x > 0 else 0, F, .080, (0, .02)),)); add('foot_' + s, V(A[0], .062, A[2] + .055), (.108, .074, .165), 800, up=(0, 1, 0), planes=20)
        for i in range(3): add('ball_' + s if i < 3 else '', V(B_[0] + (i - 1) * .062, .034, B_[2] + .050 - abs(i - 1) * .012), (.040, .036, .056), 180)
        for i in range(4): a = rn.uniform(0, 6.3); p = [S_ + d1 * .07, C + (T - C) * .15, A + (C - A) * .16, E + d2 * .02][i]; add([{'upperarm_' + s: 1.}, {'thigh_' + s: 1.}, {'calf_' + s: 1.}, {'lowerarm_' + s: 1.}][i], p + V(np.cos(a), .1, np.sin(a)) * [.09, .08, .07, .08][i], (.045, .042, .046), 160)
    for i in range(9): a = np.pi + (i / 8 - .5) * 2.4; add('spine_03', J['spine_03'] + V(np.sin(a) * .24, .20 + .07 * np.cos(i * 1.7), np.cos(a) * .15 - .02), (.065, .070, .062), 200)       # rubble along the back
    w = Writer(); tot = {}
    def put(name, L, ratio=1.):
        P, N, U, Jt, W, I, n = [], [], [], [], [], [], 0
        for m, wt in L: k = len(m['position']); P.append(m['position']); N.append(m['normal']); U.append(m['uv']); o = np.argsort(-wt)[:4]; Jt.append(np.tile(np.where(wt[o] > 0, o, 0), (k, 1))); W.append(np.tile(wt[o] / wt[o].sum(), (k, 1))); I.append(m['index'] + n); n += k
        w.add(name, dict(position=np.concatenate(P), normal=np.concatenate(N), uv=np.concatenate(U), joints=np.concatenate(Jt).astype(np.uint8), weights=np.concatenate(W).astype(np.float32), index=np.concatenate(I).astype(np.uint32))); tot[name] = sum(len(x) for x in I)
    put('outfit', rocks); put('glow_LOD0', glows); os.makedirs(RAW, exist_ok=True); p = f'{RAW}/golem_human_m.glb'; w.save(p); r = subprocess.run(['node', HERE + '/pack.mjs', p, f'{OUT}/golem_human_m.glb', '0.4', '0.12'], capture_output=True, text=True); print(r.stdout.strip() or r.stderr[-600:], tot)
    json.dump(dict(id='golem', tex='rock', show=[], dyes=[['#8b8a80', '#39422a', 'Rovásos gránit', 'Runed granite'], ['#6f7680', '#2f3a2e', 'Palakő', 'Slate']], headgear=None, nobody=True, rock=True, emissive='#5fd0ff', chains={'human_m': []}, bones=[]), open(f'{OUT}/golem.json', 'w'), separators=(',', ':')); textures(); subprocess.run([sys.executable, HERE + '/build_manifest.py'])


def slit(c, w, h, x):
    a = np.linspace(-1, 1, 7); P = np.concatenate([np.stack([c[0] + a * w, c[1] + h * (1 - a ** 2) * .7 + a * x * .006, np.full(7, c[2]) - np.abs(a) * .010], 1), np.stack([c[0] + a * w, c[1] - h * (1 - a ** 2) + a * x * .006, np.full(7, c[2]) - np.abs(a) * .010], 1)]); j = np.arange(6); t = np.concatenate([np.stack([j + 7, j + 8, j], 1), np.stack([j + 8, j + 1, j], 1)]); return dict(position=P, normal=np.tile([0, 0, 1.], (14, 1)), uv=np.zeros((14, 2)), index=t)


def textures(name='Rock030'):
    import glob; from PIL import Image; d = '/tmp/claude-0/s/076306337769/scratchpad/characters/dl/acg/' + name; g = lambda s: Image.open((glob.glob(f'{d}/*_{s}.jpg') or [None])[0]); g('Color').convert('RGB').resize((1024, 1024), Image.LANCZOS).save(OUT + '/rock_albedo.webp', quality=82, method=6); g('NormalGL').convert('RGB').resize((1024, 1024), Image.LANCZOS).save(OUT + '/rock_normal.webp', quality=86, method=6)
    r = np.asarray(g('Roughness').convert('L').resize((512, 512), Image.LANCZOS)); ao = np.asarray(g('AmbientOcclusion').convert('L').resize((512, 512), Image.LANCZOS)) if glob.glob(d + '/*_AmbientOcclusion.jpg') else np.full((512, 512), 255, np.uint8); Image.fromarray(np.stack([ao, r, np.zeros_like(r)], -1)).save(OUT + '/rock_arm.webp', quality=82, method=6)


if __name__ == '__main__': main()
