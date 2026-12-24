"""Ground cover clumps from baked side-view cards. python -I cover.py <scratch-root>
Atlases: grass (lush, tall, dry, weeds) and flora (flowers, nettle, reeds). Every clump: crossed, bendable cards."""
import sys, os, json
import numpy as np
from PIL import Image
S = sys.argv[1] + '/'; sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), S + 'py']
import glb
from trees import Acc, grid_idx, nrm
from atlas import bleed
from webp import save
LAY = {'grass': ([('lush_a', 1.0, .42), ('lush_b', 1.0, .42), ('tall_a', 1.0, .66), ('dry_b', 1.0, .5)], [('tall_b', 1.0, .66), ('dry_a', 1.0, .66), ('weeds', .8, .6)]),
       'flora': ([('flower_blue', 1.0, .6), ('flower_white', 1.0, .5), ('flower_yellow', 1.0, .42)], [('nettle', .9, .8), ('reeds', 1.2, 2.1)])}
GR = {'grass': (.92, 1.0), 'flora': (.95, 1.0)}
MEAN = {'lush_a': (92, 100, 52), 'lush_b': (104, 108, 62), 'tall_a': (98, 104, 56), 'tall_b': (112, 112, 70), 'dry_a': (138, 120, 78), 'dry_b': (128, 118, 74), 'weeds': (96, 106, 56), 'flower_blue': (120, 132, 116), 'flower_white': (112, 110, 62), 'flower_yellow': (104, 112, 48), 'nettle': (82, 100, 48), 'reeds': (100, 110, 60)}
TINT = {'reeds': (.9, .95, .8), 'nettle': (1.05, 1.02, 1.0), 'lush_b': (.82, .9, .72), 'tall_b': (.82, .88, .7), 'dry_a': (1.0, .98, .92), 'dry_b': (.95, .97, .85), 'flower_blue': (.86, .92, 1.0)}
RECT = {}
def atlas(name):
    W = H = 2048; A = np.zeros((H, W, 4), np.float32); N = np.zeros((H, W, 3), np.float32); N[...] = (.5, .5, 1)
    for ci, col in enumerate(LAY[name]):
        y = 0
        for k, w, h in col:
            px = 1000 if k != 'reeds' else 500; w_, h_ = int(w * px), int(h * px); h_ = min(h_, H - y)
            a = np.asarray(Image.open(S + f'cards/{k}_a.png').convert('RGBA').resize((w_, h_), Image.LANCZOS)).astype(np.float32) / 255; n = np.asarray(Image.open(S + f'cards/{k}_n.png').convert('RGB').resize((w_, h_), Image.LANCZOS)).astype(np.float32) / 255
            n[(n.sum(-1) < .9) | (n[..., 2] < .5)] = (.5, .5, 1.); al = a[..., 3]; x = ci * 1024 + (1024 - w_) // 2; rgb = bleed(a[..., :3], al); mu = rgb[al > .5].mean(0); tg = np.array(MEAN[k]) / 255; rgb = rgb * (1 + .75 * (tg / 1.25 / mu - 1))
            al = np.clip(al * 1.25, 0, 1); al[:3] = 0; al[:, :2] = 0; al[:, -2:] = 0
            A[y:y + h_, x:x + w_, :3] = np.clip(rgb * 1.25, 0, 1); A[y:y + h_, x:x + w_, 3] = al; N[y:y + h_, x:x + w_] = bleed(n, a[..., 3])
            RECT[k] = (x / W, y / H, (x + w_) / W, (y + h_ - 2) / H, w, h); y += h_ + 4
    v = N * 2 - 1; v[..., :2] *= .4; v[..., 2] = 1; N = v / np.linalg.norm(v, axis=-1, keepdims=True) * .5 + .5
    im = lambda q: Image.fromarray((np.clip(q, 0, 1) * 255 + .5).astype(np.uint8))
    print(name, save(im(A), name + '_albedo', 76, 75), save(im(N).resize((1024, 1024), Image.LANCZOS), name + '_normal', 72))
def clump(name, cards, lod, seed, width, height, n, spread, segs):
    rng = np.random.default_rng(seed); acc = Acc()
    for j in range(n):
        k = cards[rng.integers(len(cards))]; u0, v0, u1, v1, w, h = RECT[k]; a = j * np.pi / n + rng.uniform(-.25, .25); fl = rng.random() < .5
        W = width * rng.uniform(.9, 1.1); Hh = height * rng.uniform(.88, 1.08) * h / max(RECT[c][5] for c in cards); x = np.array([np.cos(a), 0, np.sin(a)]); z = np.array([-np.sin(a), 0, np.cos(a)]); o = z * rng.uniform(-1, 1) * spread + x * rng.uniform(-.3, .3) * spread
        t = np.linspace(-1, 1, 2 + (lod == 0 and n > 1)); s = np.linspace(0, 1, segs + 1); ss, tt = np.meshgrid(s, t, indexing='ij'); ss, tt = ss.ravel(), tt.ravel(); lean = rng.uniform(-.12, .12)
        P = o + x * (tt * W / 2)[:, None] + z * ((lean * ss ** 1.5 * Hh) + (tt ** 2 - .5) * .06 * W)[:, None] + np.array([0, 1, 0]) * (ss * Hh - .02)[:, None]
        U = np.stack([u0 + (u1 - u0) * ((tt if not fl else -tt) * .5 + .5), v1 + (v0 - v1) * ss], -1)
        N = nrm(np.array([0, 1, 0]) + nrm(P * [1, 0, 1] + 1e-4) * .35 + z * .1)
        c = (.45 + .55 * ss ** .7)[:, None] * (1 + rng.uniform(-.05, .05, 3)); wd = np.stack([ss ** 1.6, ss ** 1.6 * (.5 + .5 * np.abs(tt))], -1)
        acc.add(P, N, U, wd, np.clip(c, 0, 1), grid_idx(len(t) - 1, segs))
    mat = 'grass_foliage' if cards[0] in [k for c in LAY['grass'] for k, _, _ in c] else 'flora_foliage'
    return dict(name=f'{name}_LOD{lod}', prims=[acc.prim(mat)])
C = [  # name, cards, width, height, planes, spread
 ('grass_lush', ['lush_a', 'lush_b'], .95, .40, 4, .14), ('grass_short', ['lush_a'], .8, .26, 3, .12), ('grass_tall', ['tall_a', 'tall_b'], .95, .66, 4, .15), ('grass_meadow', ['tall_a', 'dry_a', 'dry_b'], 1.0, .72, 4, .16),
 ('grass_dry', ['dry_a', 'dry_b'], .95, .6, 4, .15), ('weeds', ['weeds'], .85, .7, 3, .12), ('flower_blue', ['flower_blue'], .9, .55, 3, .12), ('flower_pink', ['flower_white'], .9, .48, 3, .12), ('flower_yellow', ['flower_yellow'], .85, .38, 3, .12),
 ('nettle', ['nettle'], .95, .95, 4, .16), ('reeds', ['reeds'], 1.35, 2.2, 4, .25)]
if __name__ == '__main__':
    for a in LAY: atlas(a)
    N = []
    for i, (n, cs, w, h, pl, sp) in enumerate(C):
        N += [clump(n, cs, 0, i + 5, w, h, pl, sp, 3 if h > .5 else 2), clump(n, cs, 1, i + 5, w, h, 2, sp * .5, 2)]
    M = {k: dict(alb=S + f'web/{k[:5]}_albedo.webp', nor=S + f'web/{k[:5]}_normal.webp', nscale=.6, rough=.85, alpha='MASK', cutoff=.4, double=True) for k in ('grass_foliage', 'flora_foliage')}
    glb.write(S + 'rawglb/cover.glb', N, M); print([(n['name'], len(n['prims'][0]['idx'])) for n in N])
