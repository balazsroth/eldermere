"""Builds terrain and building texture sets from raw Poly Haven / ambientCG scans.
Usage: python -I textures.py <raw-dir> <png-out-dir> [set ...]   (then encode with encode_textures.mjs)
Terrain:   <id>_ah.png  = RGB albedo (sRGB) + A height;  <id>_nra.png = RG normal xy (GL), B roughness, A ambient occlusion.
Materials: <id>_albedo.png, <id>_normal.png, <id>_arm.png (AO, roughness, metalness), <id>_h.png (height, 512)."""
import sys, os, json
import numpy as np
from PIL import Image
from scipy import ndimage as nd
Image.MAX_IMAGE_PIXELS = None

def find(src, key):
    kind, name = src.split(':')
    if kind == 'fort':
        f = {'alb': 'diff', 'nor': 'nor_gl', 'arm': 'arm'}.get(key)
        return f and f'{RAW}/m/modular_fort_01/textures/modular_fort_01_{name}_{f}_2k.jpg'
    d = f'{RAW}/{"t" if kind == "ph" else "a"}/{name}/{key}'
    for e in ('.png', '.jpg'):
        if os.path.exists(d + e): return d + e
    return None

def load(p, size, gray=False):
    im = Image.open(p)
    a = np.asarray(im).astype(np.float32)
    a /= 65535. if a.max() > 255 else 255.
    if gray and a.ndim == 3: a = a[..., 0]
    if not gray and a.ndim == 2: a = np.repeat(a[..., None], 3, 2)
    if a.ndim == 3: a = a[..., :3]
    if a.shape[1] == 2 * a.shape[0]: a = np.concatenate([a, a], 0)   # 2:1 sets: tile vertically
    if a.shape[0] != size:
        f = lambda c: np.asarray(Image.fromarray(c).resize((size, size), Image.LANCZOS))
        a = f(a) if a.ndim == 2 else np.stack([f(np.ascontiguousarray(a[..., i])) for i in range(3)], -1)
    return np.clip(a, 0, 1)

blur = lambda a, s: nd.gaussian_filter(a, (s, s, 0) if a.ndim == 3 else s, mode='wrap')
lum = lambda a: a @ np.array([.2126, .7152, .0722], np.float32)

def grade(a, sat=1, mean=None, k=1., contrast=1, flat=0, gamma=1, rows=0):
    if rows:                                            # even out horizontal bands, so storeys do not repeat them
        r = nd.gaussian_filter1d(a.mean(1), a.shape[0] / 90, axis=0, mode='wrap'); a = a * (1 + rows * (r.mean(0) / np.maximum(r, .02) - 1))[:, None]
    if flat:                                            # remove low-frequency blotches that reveal tiling
        lo = blur(a, a.shape[0] / 14); a = a + flat * (lo.mean((0, 1)) - lo)
    if gamma != 1: a = np.clip(a, 0, 1) ** gamma
    l = lum(a)[..., None]; a = l + (a - l) * sat
    m = a.mean((0, 1))
    if mean is not None:
        t = np.array(mean, np.float32) / 255.; a = a * (1 + k * (t / m - 1)); m = a.mean((0, 1))
    a = m + (a - m) * contrast
    return np.where(a > .85, .85 + .15 * np.tanh((a - .85) / .15), np.maximum(a, .012))   # soft shoulder

def norm01(h, lo=1, hi=99):
    a, b = np.percentile(h, [lo, hi]); return np.clip((h - a) / (b - a + 1e-6), 0, 1)

def fixnormal(n, strength=1):
    x, y = (n[..., 0] * 2 - 1), (n[..., 1] * 2 - 1)
    z = np.sqrt(np.clip(1 - x*x - y*y, .02, 1)); x = x * strength; y = y * strength
    l = np.sqrt(x*x + y*y + z*z); return np.stack([x/l, y/l, z/l], -1) * .5 + .5

save = lambda a, p: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(p, compress_level=1)

def maps(src, size):
    alb = load(find(src, 'alb'), size); nor = load(find(src, 'nor'), size)
    arm = find(src, 'arm')
    if arm:
        t = load(arm, size); ao, rough = t[..., 0], t[..., 1]; h = norm01(lum(alb)) * .4 + .6 * norm01(ao)
    else:
        rough = load(find(src, 'rough'), size, True)
        p = find(src, 'ao'); ao = load(p, size, True) if p else None
        p = find(src, 'disp'); h = load(p, size, True) if p else lum(alb)
    if ao is None: ao = np.clip(1 - 2.2 * np.maximum(blur(h, size/170) - h, 0), 0, 1)
    return alb, nor, rough, ao, h

# id: source, size, metres per tile, grade args, extras
TERRAIN = {
 'grass':  ('acg:Grass004', 1024, 1.6, dict(sat=.62, mean=(86, 92, 52), k=.9, contrast=1.05, flat=.5), {}),
 'meadow': ('ph:forrest_ground_01', 1024, 2.6, dict(sat=.85, mean=(112, 110, 70), k=.9, flat=.6), {}),
 'forest': ('ph:forest_leaves_02', 2048, 3.0, dict(sat=.62, mean=(96, 82, 56), k=.9, contrast=1.05, flat=.45), {}),
 'dirt':   ('ph:rocky_trail_02', 2048, 2.4, dict(sat=.62, mean=(112, 95, 76), k=1, contrast=1.15, flat=.6), {}),
 'mud':    ('ph:brown_mud_rocks_01', 1024, 1.8, dict(sat=.8, mean=(76, 66, 54), k=1), {}),
 'cobble': ('ph:mossy_cobblestone', 2048, 2.4, dict(sat=.72, mean=(112, 107, 92), k=.9, flat=.5), {}),
 'cliff':  ('acg:Rock051', 2048, 6.0, dict(sat=.55, mean=(112, 109, 100), k=.9, contrast=1.1, flat=.25), {}),
 'mossy_rock': ('acg:Rock063', 1024, 4.0, dict(sat=.55, mean=(104, 105, 76), k=.9, flat=.3), {}),
 'scree':  ('ph:gray_rocks', 2048, 2.4, dict(sat=.8, mean=(116, 115, 108), k=.9, flat=.3), {}),
 'shore':  ('ph:river_small_rocks', 1024, 2.9, dict(sat=.9, mean=(112, 104, 90), k=.9, contrast=1.15, flat=.5), {}),
 'sand':   ('ph:damp_beach_sand', 1024, 2.0, dict(sat=.9, mean=(140, 124, 98), k=1, contrast=1.1, flat=.5), {}),
 'moss':   ('acg:Ground037', 1024, 2.4, dict(sat=.7, mean=(96, 102, 52), k=.95, contrast=1.1, flat=.55), {}),
 'snow':   ('ph:snow_02', 1024, 3.0, dict(sat=.5, mean=(214, 218, 226), k=1, contrast=.6, flat=.9), {}),
}
MATERIALS = {
 'castle_wall':  ('fort:wall', 2048, 6.0, dict(sat=.72, mean=(122, 118, 108), k=.7, contrast=1.05, rows=.85), {}),
 'castle_trim':  ('fort:trim', 2048, 2.7, dict(sat=.66, mean=(120, 116, 105), k=.7, contrast=1.05), {}),
 'castle_plaster': ('fort:plaster', 1024, 4.0, dict(sat=.8), {}),
 'ashlar':       ('ph:medieval_blocks_03', 1024, 2.0, dict(sat=.5, mean=(122, 118, 109), k=1, contrast=1.1, flat=.3), {}),
 'fieldstone':   ('ph:castle_wall_slates', 1024, 2.5, dict(sat=.7, mean=(120, 115, 102), k=.9, flat=.3), {}),
 'ruin_stone':   ('ph:mossy_stone_wall', 1024, 2.0, dict(sat=.75, mean=(100, 98, 80), k=.9, contrast=1.05, flat=.3), {}),
 'plaster':      ('acg:Plaster007', 1024, 2.5, dict(sat=1.15, mean=(196, 184, 158), k=1, contrast=1.15), dict(n=.5)),
 'timber':       ('ph:rough_wood', 1024, 0.75, dict(sat=1.1, mean=(88, 70, 54), k=1, contrast=1.1, flat=.5), {}),
 'planks':       ('ph:brown_planks_03', 1024, 1.2, dict(sat=1.2, mean=(110, 92, 74), k=1, contrast=1.05), {}),
 'shingle':      ('ph:roof_slates_02', 1024, 3.0, dict(sat=1.1, mean=(112, 98, 82), k=1, contrast=1.15, flat=.5), {}),
 'slate':        ('ph:roof_slates_03', 1024, 3.0, dict(sat=1.1, mean=(84, 88, 93), k=1, contrast=1.2, flat=.4, rows=1), {}),
 'slate_scale':  ('acg:RoofingTiles001', 1024, 1.6, dict(sat=.9, mean=(76, 84, 94), k=1, contrast=.8), {}),
 'thatch':       ('ph:thatch_roof_angled', 1024, 0.8, dict(sat=1.3, mean=(128, 112, 80), k=1), {}),
 'elven_stone':  ('ph:white_sandstone_blocks_02', 1024, 2.0, dict(sat=.55, mean=(166, 166, 154), k=1, contrast=1.1, flat=.3), {}),
 'crypt_stone':  ('ph:rock_wall_08', 1024, 1.8, dict(sat=.6, mean=(92, 93, 92), k=1, contrast=1.15, flat=.4), {}),
 'crypt_floor':  ('ph:monastery_stone_floor', 1024, 1.8, dict(sat=.4, mean=(96, 95, 92), k=1, contrast=1.1, flat=.3), {}),
 'floor_tiles':  ('ph:rock_tile_floor', 1024, 2.0, dict(sat=.7, mean=(124, 119, 110), k=1, flat=.3), {}),
 'stone_plain':  ('acg:Rock030', 1024, 2.2, dict(sat=.5, mean=(132, 129, 118), k=1, contrast=1.1, flat=.4), {}),
 'iron':         ('ph:metal_plate_02', 512, 1.0, dict(sat=.45, mean=(66, 62, 58), k=1, flat=.5), dict(metal=.85, rough=(.42, .85))),
 'cloth':        ('ph:rough_linen', 512, 0.27, dict(sat=0, mean=(205, 205, 205), k=1), {}),
}
if __name__ == '__main__':
    RAW, OUT, ONLY = sys.argv[1], sys.argv[2], sys.argv[3:]
    os.makedirs(OUT, exist_ok=True)
    for i, (src, size, tile, g, x) in TERRAIN.items():
        if ONLY and i not in ONLY: continue
        alb, nor, rough, ao, h = maps(src, size)
        n = fixnormal(nor, x.get('n', 1)); h = blur(norm01(h, .5, 99.5), .6)
        save(np.dstack([grade(alb, **g), .04 + .96 * h]), f'{OUT}/{i}_ah.png')
        save(np.dstack([n[..., :2], np.clip(rough, .04, 1), .04 + .96 * blur(ao, 1.6)]), f'{OUT}/{i}_nra.png')
        print(i, flush=True)
    for i, (src, size, tile, g, x) in MATERIALS.items():
        if ONLY and i not in ONLY: continue
        alb, nor, rough, ao, h = maps(src, size)
        if 'rough' in x: rough = x['rough'][0] + norm01(rough) * (x['rough'][1] - x['rough'][0])
        save(grade(alb, **g), f'{OUT}/{i}_albedo.png'); save(fixnormal(nor, x.get('n', 1)), f'{OUT}/{i}_normal.png')
        save(np.dstack([ao, rough, np.full_like(rough, x.get('metal', 0))]), f'{OUT}/{i}_arm.png')
        Image.fromarray((norm01(h, .5, 99.5) * 255).astype(np.uint8)).resize((512, 512), Image.LANCZOS).save(f'{OUT}/{i}_h.png')
        print(i, flush=True)
