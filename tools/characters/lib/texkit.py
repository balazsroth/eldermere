"""Numpy texture painting on garment UV rectangles with real-world scale, using CC0 material scans (ambientCG)."""
import os, glob, functools, zlib
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, map_coordinates, zoom, distance_transform_edt

ACG = os.environ.get('ACG_ROOT', '/tmp/claude-0/s/076306337769/scratchpad/characters/dl/acg')
# real width of one tile in metres (as seen on a garment)
TILE = dict(Fabric030=.22, Fabric045=.16, Fabric061=.12, Fabric036=.2, Fabric028=.35, Fabric066=.2, Fabric063=.16, Fabric048=.30, Fabric049=.30, Fabric001=.5, Fabric026=.2,
            Leather033A=.42, Leather033B=.42, Leather030=.22, Leather026=.25, Leather014=.35, Leather022=.25, Leather021=.25, Leather008=.22,
            Chainmail002=.17, Chainmail004=.17, Chainmail001=.2, Metal061B=.5, Metal055A=.5, Metal046B=.5, Metal062C=.6, Metal048C=.5, Metal053C=.6, Metal038=.5, Metal052C=.5,
            Metal049A=.5, Metal041B=.6, Rope001=.1, Rope002=.1, Bark014=.6, Bark012=.6, Bark007=.6, Moss002=.5, Wood067=.5, Wood066=.5, Wood051=.6, Wood049=.6, Wicker004=.2, Rust007=.6)


@functools.lru_cache(6)
def mat(name):
    d = f'{ACG}/{name}'; g = lambda s: (glob.glob(f'{d}/*_{s}.jpg') or [None])[0]
    col = np.asarray(Image.open(g('Color')).convert('RGB'), np.float32) / 255
    n = np.asarray(Image.open(g('NormalGL')).convert('RGB'), np.float32) / 127.5 - 1
    r = np.asarray(Image.open(g('Roughness')).convert('L'), np.float32) / 255
    m = g('Metalness'); m = np.asarray(Image.open(m).convert('L'), np.float32) / 255 if m else np.zeros_like(r)
    h = g('Displacement'); h = np.asarray(Image.open(h).convert('L'), np.float32) / 255 if h else np.full_like(r, .5)
    a = g('AmbientOcclusion'); a = np.asarray(Image.open(a).convert('L'), np.float32) / 255 if a else np.ones_like(r)
    nz = np.maximum(n[..., 2], .2)
    k = lambda x: x.astype(np.float16)          # half precision: several jobs share the memory
    return dict(col=k(col), sx=k(n[..., 0] / nz), sy=k(n[..., 1] / nz), rough=k(r), metal=k(m), h=k(h), ao=k(a), tile=TILE.get(name, .3))


def rng(name): return np.random.default_rng(zlib.crc32(str(name).encode()))


def fbm(shape, px, scale, octaves=4, seed='n', aniso=(1, 1)):
    """Zero-mean noise, unit deviation. scale: feature size in metres, px: metres per pixel"""
    r = rng(seed); out = np.zeros(shape, np.float32); amp = 1; tot = 0
    for o in range(octaves):
        s = scale / 2 ** o / px
        gy, gx = max(2, int(np.ceil(shape[0] / s / aniso[0])) + 3), max(2, int(np.ceil(shape[1] / s / aniso[1])) + 3)
        g = r.normal(size=(gy, gx)).astype(np.float32)
        y = np.arange(shape[0]) / s / aniso[0] + 1; x = np.arange(shape[1]) / s / aniso[1] + 1
        out += amp * map_coordinates(g, np.stack(np.meshgrid(y, x, indexing='ij')), order=3 if s > 3 else 1, mode='reflect'); tot += amp ** 2; amp *= .5
    return out / np.sqrt(tot) / .7


def ss(a, b, x):
    t = np.clip((x - a) / (b - a + 1e-12), 0, 1); return t * t * (3 - 2 * t)


def band(d, a, b, soft):
    return ss(a - soft, a + soft, d) * (1 - ss(b - soft, b + soft, d))


class Canvas:
    """Row 0 is the top of the garment. px: metres per pixel (same in x and y)."""
    def __init__(s, h, w, size_h, size_w, name='c'):
        s.h, s.w = h, w; s.H, s.W = size_h, size_w; s.py, s.px = size_h / h, size_w / w; s.name = name
        s.col = np.full((h, w, 3), .5, np.float32); s.rough = np.full((h, w), .8, np.float32); s.metal = np.zeros((h, w), np.float32)
        s.height = np.zeros((h, w), np.float32); s.sx = np.zeros((h, w), np.float32); s.sy = np.zeros((h, w), np.float32)
        s.dA = np.zeros((h, w), np.float32); s.dB = np.zeros((h, w), np.float32); s.emi = np.zeros((h, w), np.float32); s.alpha = np.ones((h, w), np.float32); s.cav = np.ones((h, w), np.float32)
        s.y = (np.arange(h, dtype=np.float32)[:, None] + .5) * s.py * np.ones((1, w), np.float32)      # metres from the top
        s.x = (np.arange(w, dtype=np.float32)[None] + .5) * s.px * np.ones((h, 1), np.float32)          # metres from the left

    @property
    def u(s): return s.x / s.W
    @property
    def v(s): return s.y / s.H

    def noise(s, scale, octaves=4, seed='', aniso=(1, 1)): return fbm((s.h, s.w), (s.px + s.py) / 2, scale, octaves, s.name + str(seed), aniso)

    def sample(s, name, scale=1., rot=0, off=(0, 0)):
        m = mat(name); t = m['tile'] * scale; n = m['col'].shape[0]
        x, y = s.x + off[0], s.y + off[1]
        if rot: c, k = np.cos(rot), np.sin(rot); x, y = x * c - y * k, x * k + y * c
        # area filtering: pick a prefiltered level when a texel covers many source pixels
        lod = max(0, int(np.floor(np.log2(max(1, (s.px / t * n)))))); m2 = mip(name, lod); n2 = m2['col'].shape[0]
        c = np.stack([(y / t * n2) % n2, (x / t * n2) % n2])
        g = lambda a: map_coordinates(a.astype(np.float32), c, order=1, mode='grid-wrap')
        sx, sy = g(m2['sx']), g(m2['sy'])
        if rot: c_, k_ = np.cos(rot), np.sin(rot); sx, sy = sx * c_ - sy * k_, sx * k_ + sy * c_
        return dict(col=np.stack([g(m2['col'][..., k]) for k in range(3)], -1), sx=sx, sy=sy, rough=g(m2['rough']), metal=g(m2['metal']), h=g(m2['h']), ao=g(m2['ao']))

    def fill(s, name, mask=1., scale=1., rot=0, tint=None, dye=None, bump=1., rough=None, rough_mul=1., metal=None, desat=None, gain=1., contrast=1., off=(0, 0)):
        """Lays a material over the mask. dye 'A'/'B' neutralises the colour so the game can tint it."""
        m = s.sample(name, scale, rot, off); k = np.broadcast_to(np.asarray(mask, np.float32), (s.h, s.w)); col = m['col']
        mean = mat(name)['col'].astype(np.float32).mean((0, 1))
        if dye or desat is not None:
            lum = (col @ np.array([.3, .59, .11], np.float32)); lm = float(mean @ [.3, .59, .11])
            g = np.clip(.5 * (lum / lm - 1) * contrast + .5, 0, 1)[..., None] * np.ones(3, np.float32)
            col = g if dye else col * (1 - desat) + g * 2 * lm * desat
        elif contrast != 1: col = np.clip((col - mean) * contrast + mean, 0, 1)
        if tint is not None: col = col / np.maximum(mean, .02) * np.asarray(tint, np.float32) if not dye else col * np.asarray(tint, np.float32)
        col = np.clip(col * gain, 0, 1); K = k[..., None]
        s.col = s.col * (1 - K) + col * K
        s.rough = s.rough * (1 - k) + np.clip((m['rough'] if rough is None else rough + (m['rough'] - m['rough'].mean()) * .6) * rough_mul, .04, 1) * k
        s.metal = s.metal * (1 - k) + (m['metal'] if metal is None else metal) * k
        s.sx = s.sx * (1 - k) + m['sx'] * bump * k; s.sy = s.sy * (1 - k) + m['sy'] * bump * k
        s.cav = s.cav * (1 - k) + m['ao'] * k
        s.dA = s.dA * (1 - k) + (k if dye == 'A' else 0); s.dB = s.dB * (1 - k) + (k if dye == 'B' else 0)
        return m

    def paint(s, col, mask, rough=None, metal=None, keep_dye=False, flat=0.):
        k = np.broadcast_to(np.asarray(mask, np.float32), (s.h, s.w)); K = k[..., None]
        s.col = s.col * (1 - K) + np.asarray(col, np.float32) * K
        if rough is not None: s.rough = s.rough * (1 - k) + rough * k
        if metal is not None: s.metal = s.metal * (1 - k) + metal * k
        if not keep_dye: s.dA = s.dA * (1 - k); s.dB = s.dB * (1 - k)
        if flat: s.sx = s.sx * (1 - k * flat); s.sy = s.sy * (1 - k * flat)

    def shade(s, f, mask=1.):
        """Multiplies colour"""
        k = np.broadcast_to(np.asarray(mask, np.float32), (s.h, s.w)); s.col = np.clip(s.col * (1 + (np.asarray(f, np.float32) - 1) * k)[..., None], 0, 1)

    def lift(s, h, mask=1.): s.height += h * np.broadcast_to(np.asarray(mask, np.float32), (s.h, s.w))

    def stitch(s, d, at, along, pitch=.008, width=.0011, color=(.45, .4, .32), groove=True, mask=1., raise_=.0006):
        """Dashed thread at distance `at` (metres) of the distance field d; along: running coordinate in metres"""
        t = (along / pitch) % 1; dash = ss(.12, .2, t) * (1 - ss(.72, .8, t)); q = np.abs(d - at)
        line = (1 - ss(width * .5, width, q)) * mask
        if groove: s.lift(-.0006 * np.exp(-(q / (width * 1.6)) ** 2) * mask)
        s.paint(color, line * dash, rough=.7, metal=0); s.lift(raise_ * line * dash)

    def seam(s, d, at=0., depth=.0012, width=.0018, mask=1.):
        s.lift(-depth * np.exp(-((d - at) / width) ** 2) * mask); s.shade(.72, np.exp(-((d - at) / (width * 1.3)) ** 2) * mask)

    def trim(s, d, at, width, along, strip, period, metal_name='Metal048C', base=None, base_dye=None, height=.0012, border=.0025, mask=1., tint=(.78, .58, .27), thread=True, fall=True):
        """Ornament band. strip: function (a, t) -> relief 0..1 with a = running coordinate in periods and t = 0..1 across the band"""
        t = (d - at) / width; inside = ss(-.02, .02, t) * (1 - ss(.98, 1.02, t)) * mask
        if base: s.fill(base, inside, dye=base_dye, tint=None)
        r = np.clip(strip((along / period) % 1, np.clip(t, 0, 1)), 0, 1) * inside
        bw = border / width; bd = (band(t, .02, .02 + bw, bw * .3) + band(t, 1 - .02 - bw, 1 - .02, bw * .3)) * mask
        r = np.maximum(r, np.clip(bd, 0, 1))
        k = ss(.35, .6, r)
        if thread:      # embroidered metal thread: fine satin ridges
            s.fill(metal_name, k, tint=tint, rough=.42, metal=.85, bump=.4); s.lift(height * r); s.shade(.88 + .12 * np.sin((along * .8 + d) / .0034 * 2 * np.pi), k)
        else:
            s.fill(metal_name, k, tint=tint, metal=1.); s.lift(height * r)
        s.shade(1 - .45 * np.clip(gaussian_filter(k, 2.2) - k, 0, 1))
        return k

    def dirt(s, mask, color=(.23, .18, .12), amount=.7, rough=.95):
        n = ss(-.6, 1.2, s.noise(.06, 5, 'dirt')); k = np.clip(np.asarray(mask) * (.35 + n), 0, 1) * amount
        s.dA *= 1 - k; s.dB *= 1 - k; K = k[..., None]; s.col = s.col * (1 - K) + np.asarray(color, np.float32) * (.7 + .5 * n[..., None]) * K; s.rough = s.rough * (1 - k) + rough * k; s.metal *= 1 - k

    def edge_wear(s, amount=.5, color=None, rough=None, r=.004, thr=.00015):
        """Brightens convex detail (from the painted height)"""
        px = (s.px + s.py) / 2; c = s.height - gaussian_filter(s.height, r / px); k = ss(thr, thr * 4, c) * ss(-.5, .8, s.noise(.03, 4, 'wear')) * amount
        if color is None: s.shade(1.6, k)
        else: s.paint(color, k, rough=rough, keep_dye=False)
        return k

    def cavity(s, amount=.5, r=.006, scale=.0012):
        px = (s.px + s.py) / 2; c = np.clip((gaussian_filter(s.height, r / px) - s.height) / scale, 0, 1); s.cav *= 1 - c * amount; s.shade(1 - .5 * amount, c)

    def normal(s, folds=None, strength=1.):
        """Tangent space normal (OpenGL). folds: (h, w, 3) tangent space normals from the drape"""
        gy, gx = np.gradient(s.height); sx = -gx / s.px + s.sx; sy = gy / s.py + s.sy      # sy > 0: facing up
        sx, sy = sx * strength, sy * strength
        if folds is not None:
            z = np.maximum(folds[..., 2], .2); sx = sx + folds[..., 0] / z; sy = sy + folds[..., 1] / z
        n = np.stack([sx, sy, np.ones_like(sx)], -1); return n / np.linalg.norm(n, axis=-1, keepdims=True)


@functools.lru_cache(20)
def mip(name, lod):
    m = mat(name)
    if lod == 0: return m
    p = mip(name, lod - 1); out = {}
    for k, a in p.items():
        if k == 'tile': out[k] = a; continue
        n = a.shape[0] // 2 * 2; q = a[:n, :n]; out[k] = (q[0::2, 0::2] + q[1::2, 0::2] + q[0::2, 1::2] + q[1::2, 1::2]) / 4
    return out


# ------------------------------------------------------------------ ornaments: functions (a in 0..1 periodic, t in 0..1) -> relief
def raster_strip(draw, w=512, h=256, ss_=3):
    """draw(ImageDraw, W, H) paints white on black on a canvas repeated three times; returns a sampler"""
    W, H = w * ss_, h * ss_
    im = Image.new('L', (W * 3, H), 0); d = ImageDraw.Draw(im)
    for k in (0, 1, 2): draw(d, k * W, W, H)
    a = np.asarray(im.resize((w * 3, h), Image.LANCZOS), np.float32)[:, w:2 * w] / 255
    a = gaussian_filter(a, 1.2, mode=('nearest', 'wrap'))
    def f(x, t):
        c = np.stack([np.asarray(t) * (h - 1), (np.asarray(x) * w) % w]); return map_coordinates(a, c, order=1, mode='grid-wrap')
    return f


def _poly(d, pts, width, fill=255):
    d.line([tuple(p) for p in pts], fill=fill, width=int(width), joint='curve')
    r = width / 2
    for p in (pts[0], pts[-1]): d.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=fill)


def interlace(strands=3, thick=.13, amp=.36):
    """Celtic braid with over/under gaps"""
    def f(a, t):
        a = np.asarray(a); t = np.asarray(t); out = np.zeros(np.broadcast_shapes(a.shape, t.shape)); hs = []
        for k in range(strands):
            ph = 2 * np.pi * (a + k / strands); y = .5 + amp * np.sin(ph); slope = np.abs(np.cos(ph)) * amp * 2 * np.pi * .5
            d = np.abs(t - y) / np.sqrt(1 + slope ** 2) / thick; hs.append((1 - ss(.35, .55, d), d, np.cos(ph * strands / 2 + k * np.pi)))
        for r, d, z in hs:
            top = z > 0
            gap = ss(.55, .85, d)
            out = np.where(top, np.maximum(out * gap, r), np.maximum(out, r * 1.0))
        for r, d, z in hs:
            top = z > 0; out = np.where(top, np.maximum(out * ss(.5, .8, d), r), out)
        return out
    return f


def scroll():
    """Running vine with spirals and leaves"""
    def draw(d, x0, W, H):
        t = np.linspace(-.02, 1.02, 200); _poly(d, np.stack([x0 + t * W, H * (.5 + .16 * np.sin(2 * np.pi * t))], 1), H * .055)
        for s, c in ((1, .25), (-1, .75)):
            cx, cy = x0 + W * (c + .02), H * (.5 - s * .13); th = np.linspace(0, 2 * np.pi * 1.35, 90); r = H * .30 * (1 - th / th[-1]) ** .8 + H * .035
            p = np.stack([cx + s * r * np.sin(th + .3), cy + s * r * np.cos(th + .3)], 1); _poly(d, p, H * .05)
            d.ellipse([cx - H * .06, cy - H * .06, cx + H * .06, cy + H * .06], fill=255)
            for q, l in ((.55, .2), (-.6, .17), (1.9, .15)):
                bx, by = x0 + W * c + H * .34 * np.cos(q) * (1 if q > 0 else 1), H * .5 + s * H * .28 * np.sin(q + .8)
                a = np.linspace(0, 1, 20); L = H * l; dx, dy = np.cos(q * 1.3), s * np.sin(q * 1.3 + .5)
                w = np.sin(a * np.pi) * L * .3; X = bx + dx * a * L; Y = by + dy * a * L
                d.polygon([(x - dy * k, y + dx * k) for x, y, k in zip(X, Y, w)] + [(x + dy * k, y - dx * k) for x, y, k in zip(X[::-1], Y[::-1], w[::-1])], fill=255)
    return raster_strip(draw, 640, 256)


def runes(seed='r', n=6):
    """Angular futhark-like letters"""
    G = [[(0, 0, 0, 1), (0, 0, .6, .25), (.6, .25, 0, .5)], [(0, 1, .3, 0), (.3, 0, .6, 1), (.12, .6, .48, .6)], [(0, 0, 0, 1), (0, .1, .6, .45), (0, .4, .6, .75)], [(.3, 0, .3, 1), (0, .3, .3, 0), (.6, .3, .3, 0)],
         [(0, 0, 0, 1), (.6, 0, .6, 1), (0, .3, .6, .7)], [(0, 0, .6, 1), (.6, 0, 0, 1)], [(0, .5, .3, 0), (.3, 0, .6, .5), (.6, .5, .3, 1), (.3, 1, 0, .5)], [(0, 0, 0, 1), (0, 0, .6, .5), (.6, .5, 0, 1)], [(.3, 0, .3, 1), (0, .25, .6, .75)],
         [(0, 1, 0, .2), (0, .2, .6, 0), (.6, 0, .6, 1)], [(0, 0, 0, 1), (.6, 0, .6, 1), (0, 0, .6, .5), (.6, 0, 0, .5)]]
    r = rng(seed); pick = [G[i] for i in r.permutation(len(G))[:n]]
    def draw(d, x0, W, H):
        cw = W / n
        for i, g in enumerate(pick):
            for x1, y1, x2, y2 in g:
                ox = x0 + cw * (i + .22); _poly(d, [(ox + x1 * cw * .8, H * (.2 + .6 * y1)), (ox + x2 * cw * .8, H * (.2 + .6 * y2))], H * .075)
    return raster_strip(draw, 128 * n, 192)


def diamonds():
    return lambda a, t: 1 - ss(.30, .36, np.abs(np.asarray(a) - .5) * 1.2 + np.abs(np.asarray(t) - .5) * .9) + (ss(.30, .36, np.abs(np.asarray(a) - .5) * 1.2 + np.abs(np.asarray(t) - .5) * .9) * (1 - ss(.42, .47, np.abs(np.asarray(a) - .5) * 1.2 + np.abs(np.asarray(t) - .5) * .9))) * .0


def greek():
    def draw(d, x0, W, H):
        k = [(0, .8), (0, .2), (.8, .2), (.8, .65), (.35, .65), (.35, .45), (.55, .45)]
        _poly(d, [(x0 + W * (.05 + x * .9), H * y) for x, y in k], H * .09); _poly(d, [(x0 + W * -.05, H * .8), (x0 + W * .05, H * .8)], H * .09); _poly(d, [(x0 + W * .77, H * .2), (x0 + W * .95, H * .2), (x0 + W * .95, H * .8), (x0 + W * 1.05, H * .8)], H * .09)
    return raster_strip(draw, 256, 256)
