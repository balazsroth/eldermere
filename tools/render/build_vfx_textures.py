"""Builds public/assets/ui/vfx/*.webp.

Usage: python -I build_vfx_textures.py <folder with .npy flipbooks> <output folder>
The flipbooks are the CC0 simulations by Unity Labs Paris, read from EXR into float arrays (H, W, RGBA).
Every sheet is one grey WebP with three planes stacked vertically: heat (log scale), shade, opacity. Grey planes keep
full resolution, which chroma-subsampled colour would not.
Everything on the sprite sheet and the glyph sheets is generated here.
"""
import sys, math, json, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from scipy import ndimage as ndi

SRC, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
rs = np.random.RandomState(7)
load = lambda n: np.load(f'{SRC}/{n}.npy').astype(np.float32)

def heat_enc(t, tmax, k=6.0):
    return np.clip(np.log2(1 + np.maximum(t, 0) / tmax * k) / math.log2(1 + k), 0, 1)

def frames(a, cols, rows):
    h, w = a.shape[0] // rows, a.shape[1] // cols
    return [a[y * h:(y + 1) * h, x * w:(x + 1) * w] for y in range(rows) for x in range(cols)]

def resize(p, w, h):
    return np.asarray(Image.fromarray(p.astype(np.float32), 'F').resize((w, h), Image.LANCZOS))

def window(w, h, m=0.05):
    """Fades the last few pixels of a frame so that neighbours never bleed in through mip levels."""
    x = np.clip(np.minimum(np.arange(w) + 0.5, w - np.arange(w) - 0.5) / (w * m), 0, 1)
    y = np.clip(np.minimum(np.arange(h) + 0.5, h - np.arange(h) - 0.5) / (h * m), 0, 1)
    s = lambda v: v * v * (3 - 2 * v)
    return s(y)[:, None] * s(x)[None]

def pack(fs, cols, fw, fh, size):
    """fs: list of (heat, shade, alpha) frames -> one square sheet of three planes."""
    out = np.zeros((3, size, size), np.float32); win = window(fw, fh)
    for i, f in enumerate(fs):
        x, y = (i % cols) * fw, (i // cols) * fh
        if y + fh > size: break
        for c in range(3):
            p = np.clip(resize(f[c], fw, fh), 0, 1)
            out[c, y:y + fh, x:x + fw] = p * win if c != 1 else p
    return out

def smoke_shade(s, a):
    """Smoke renders are lit from above; normalise them to 0..1 with a mean near one half and fill the empty area."""
    lo, hi = np.percentile(s[a > 0.3], [2, 98]); s = np.clip((s - lo) / (hi - lo + 1e-6), 0, 1)
    m = a > 0.05
    if m.any():
        idx = ndi.distance_transform_edt(~m, return_distances=False, return_indices=True); s = s[tuple(idx)]
    return s

def save(name, planes, q=82):
    im = Image.fromarray((np.concatenate(list(planes), 0) * 255 + 0.5).astype(np.uint8), 'L')
    p = f'{OUT}/{name}.webp'; im.save(p, 'WEBP', quality=q, method=6); print(name, im.size, os.path.getsize(p) // 1024, 'KB')

# ---------------------------------------------------------------- flipbooks
def sheet_explosion():
    a = load('Explosion02HD_5x5'); heat = heat_enc(a[..., 0] - a[..., 2] * 0.6, 60, 60)
    fr = []
    for f, h in zip(frames(a, 5, 5), frames(heat, 5, 5)):
        al = np.clip(f[..., 3], 0, 1)
        # The render holds almost no light in the smoke: relight it from the thickness field.
        t = ndi.gaussian_filter(al, 5) * 0.6 + ndi.gaussian_filter(np.maximum(f[..., 2], 0.02) * 22, 1.6).clip(0, 1) * 0.4
        gy, gx = np.gradient(ndi.gaussian_filter(t, 2.0)); sh = 0.46 + (gy * 15 + gx * 6) + (ndi.gaussian_filter(t, 1) - ndi.gaussian_filter(t, 9)) * 1.4
        fr.append((h, np.clip(sh, 0, 1), al))
    return pack(fr, 5, 409, 409, 2048)

def quad_fire(name, scale, k=8.0, gain=1.0):
    t = load(f'{name}-temperature_8x8')[..., 0]; tm = np.percentile(t, 99.7) * scale
    h = heat_enc(t, tm, k)
    return pack([(x, np.full_like(x, 0.5), np.clip(x * 1.5 * gain, 0, 1)) for x in frames(h, 8, 8)], 8, 128, 128, 1024)

def quad_flame(name, gain, cols, k=5.0):
    # The temperature versions of these two are cut on another grid, so heat comes from the colour ramp of the render.
    c = load(f'{name}_16x4'); h = heat_enc(c[..., :3].sum(-1) * gain, 4.1, k)
    w, fh = h.shape[1] / cols, h.shape[0] // 4
    al = [h[r * fh:(r + 1) * fh, round(c * w):round(c * w) + int(w)] for r in range(4) for c in range(cols)]
    fs = [al[int(i * len(al) / 32)] for i in range(32)]
    return pack([(x, np.full_like(x, 0.5), np.clip(x * 1.5, 0, 1)) for x in fs], 8, 128, 256, 1024)

def quad_smoke(name):
    a = load(f'{name}_8x8'); s = smoke_shade(a[..., 0], a[..., 3]); al = np.clip(a[..., 3], 0, 1)
    return pack([(np.zeros_like(x), x, y) for x, y in zip(frames(s, 8, 8), frames(al, 8, 8))], 8, 128, 128, 1024)

def quad_burst():
    a = load('Explosion01_5x5'); b = load('Explosion01-light-nofire_5x5')
    s = smoke_shade(b[..., 0], b[..., 3]); h = heat_enc(a[..., 0] - a[..., 2] * 0.6, 12, 20)
    return pack([(x, y, z) for x, y, z in zip(frames(h, 5, 5), frames(s, 5, 5), frames(np.clip(b[..., 3], 0, 1), 5, 5))], 5, 204, 204, 1024)

def quads(a, b, c, d):
    return np.concatenate([np.concatenate([a, b], 2), np.concatenate([c, d], 2)], 1)

# ---------------------------------------------------------------- sprites, 8 x 8 cells of 256 px
N = 256
yy, xx = np.mgrid[0:N, 0:N]; X = (xx + 0.5) / N * 2 - 1; Y = (yy + 0.5) / N * 2 - 1; R = np.hypot(X, Y); A = np.arctan2(Y, X)
ss = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
def noise(size, octaves, seed, base=4):
    r = np.random.RandomState(seed); o = np.zeros((size, size)); w = 0
    for i in range(octaves):
        n = base << i; g = r.rand(n, n); g = np.pad(g, 2, mode='wrap'); z = ndi.zoom(g, size / n, order=3)[int(2 * size / n):, int(2 * size / n):][:size, :size]
        k = 0.55 ** i; o += z * k; w += k
    return o / w
cells = []
def cell(heat, shade=None, alpha=None):
    heat = np.clip(heat, 0, 1); shade = np.full((N, N), 0.5) if shade is None else np.clip(shade, 0, 1)
    alpha = heat if alpha is None else np.clip(alpha, 0, 1); cells.append((heat, shade, alpha))
def drawn(fn, blur=0.0, S=4):
    im = Image.new('L', (N * S, N * S), 0); fn(ImageDraw.Draw(im), N * S); a = im.resize((N, N), Image.LANCZOS)
    a = np.asarray(a, np.float32) / 255; return ndi.gaussian_filter(a, blur) if blur else a

edge = 1 - ss(0.86, 1.0, R)
# 0-7 glows
cell(np.exp(-R * R * 5.0) * edge)
cell((np.exp(-R * R * 60) + 0.42 * np.exp(-R * R * 9) + 0.12 * np.exp(-R * 3.2)) * edge)
def star(p, thin): return sum(np.exp(-np.abs(np.cos(t) * X + np.sin(t) * Y) * thin) * np.exp(-np.abs(-np.sin(t) * X + np.cos(t) * Y) * 4.2) for t in p)
cell((np.exp(-R * R * 90) + star([0, math.pi / 2], 70) * 0.75 + np.exp(-R * R * 14) * 0.25) * edge)
cell((np.exp(-R * R * 60) + star([0, math.pi / 2], 80) * 0.6 + star([math.pi / 4, 3 * math.pi / 4], 110) * 0.35 + np.exp(-R * R * 10) * 0.22) * edge)
cell(np.exp(-((R - 0.82) / 0.028) ** 2) + 0.35 * np.exp(-((R - 0.8) / 0.09) ** 2) * (R < 0.98))
cell((np.exp(-((R - 0.74) / 0.12) ** 2) * (0.55 + 0.45 * noise(N, 4, 3))) * edge)
cell(np.exp(-(X / (0.05 + 0.10 * (1 - np.abs(Y)))) ** 2) * (1 - ss(0.35, 0.98, np.abs(Y))))
cell(np.exp(-((R * (1 + 0.45 * (noise(N, 3, 5) - 0.5))) / 0.26) ** 4) * (0.75 + 0.5 * noise(N, 4, 6)))
# 8-11 ice shards with facets
for i in range(4):
    r = np.random.RandomState(20 + i); w = 0.20 + r.rand() * 0.14; tilt = (r.rand() - 0.5) * 0.25
    L = X - tilt * Y; top, bot = -0.92, 0.80 - r.rand() * 0.25
    half = w * np.minimum(ss(top, top + 0.75, Y) * 1.0, ss(bot, bot - 0.3, Y))
    inside = 1 - ss(0.0, 0.03, np.abs(L) - half)
    ridge = (r.rand() - 0.5) * 0.5 * w; left = L < ridge
    sh = np.where(left, 0.78, 0.36) + (noise(N, 5, 30 + i, 6) - 0.5) * 0.5 + np.exp(-((L - ridge) / 0.012) ** 2) * 0.5
    rim = np.exp(-((np.abs(L) - half) / 0.022) ** 2)
    cell(rim * 0.8 + np.exp(-((L - ridge) / 0.02) ** 2) * 0.45, sh, inside * (0.72 + 0.28 * rim))
# 12-15 snow crystals
for i in range(4):
    r = np.random.RandomState(40 + i)
    br = [(0.25 + 0.6 * r.rand(), 0.12 + r.rand() * 0.24) for _ in range(4)]
    def f(d, S, br=br):
        c = S / 2
        for k in range(6):
            t = k * math.pi / 3 + 0.2; ex, ey = math.cos(t), math.sin(t)
            d.line([c, c, c + ex * c * 0.86, c + ey * c * 0.86], fill=255, width=S // 60)
            for p, l in br:
                for s in (-1, 1):
                    u = t + s * math.pi / 3; bx, by = c + ex * c * p * 0.86, c + ey * c * p * 0.86
                    d.line([bx, by, bx + math.cos(u) * c * l, by + math.sin(u) * c * l], fill=255, width=S // 80)
    a = drawn(f, 0.7); cell(a * 0.9 + ndi.gaussian_filter(a, 5) * 0.9 + np.exp(-R * R * 30) * 0.4)
# 16-19 leaves
for i in range(4):
    r = np.random.RandomState(60 + i); bend = (r.rand() - 0.5) * 0.7; L = X - bend * (Y * Y - 0.3)
    wid = (0.34 + 0.12 * r.rand()) * np.sin(np.clip((Y + 0.86) / 1.62, 0, 1) * math.pi) ** (0.7 + 0.5 * r.rand())
    wid = wid * (1 + 0.05 * np.sin(Y * 46 + i))
    inside = 1 - ss(0.0, 0.03, np.abs(L) - wid); stem = np.exp(-(L / 0.02) ** 2) * (Y > 0.6) * (Y < 0.95)
    vein = np.exp(-(L / 0.018) ** 2) + 0.5 * np.exp(-((np.abs(((Y + np.abs(L) * 0.9) * 7) % 1 - 0.5)) / 0.09) ** 2) * (np.abs(L) < wid * 0.9)
    cell(np.zeros((N, N)), 0.5 + 0.22 * np.sign(L) * 0.6 - vein * 0.22 + (noise(N, 4, 70 + i) - 0.5) * 0.5, np.maximum(inside, stem))
# 20-27 rune glyphs: strokes in the manner of cut staves, invented shapes
GL = [
    [(0, -8, 0, 8), (0, -8, 5, -3), (0, -2, 5, 3)], [(-4, -8, -4, 8), (4, -8, 4, 8), (-4, -2, 4, 3)], [(0, -8, 0, 8), (-5, -3, 0, -8), (5, -3, 0, -8), (-3, 3, 3, 3)],
    [(-5, -8, 5, 8), (5, -8, -5, 8), (0, -8, 0, 8)], [(0, -8, -5, 0), (-5, 0, 0, 8), (0, 8, 5, 0), (5, 0, 0, -8), (0, -3, 0, 3)], [(-4, -8, -4, 8), (-4, -8, 4, -4), (4, -4, -4, 0), (-4, 0, 4, 8)],
    [(0, -8, 0, 8), (-5, -5, 5, -1), (-5, 1, 5, 5)], [(-5, 8, 0, -8), (0, -8, 5, 8), (-3, 2, 3, 2), (0, 2, 0, 8)]]
for g in GL:
    def f(d, S, g=g):
        for a, b, c, e in g:
            p = lambda v: S / 2 + v / 11 * S / 2
            d.line([p(a), p(b), p(c), p(e)], fill=255, width=S // 26)
            for q in ((a, b), (c, e)): d.ellipse([p(q[0]) - S / 52, p(q[1]) - S / 52, p(q[0]) + S / 52, p(q[1]) + S / 52], fill=255)
    a = drawn(f, 0.8); cell(a * 0.85 + ndi.gaussian_filter(a, 7) * 1.1 + ndi.gaussian_filter(a, 20) * 0.6)
# 28-31 lightning arcs (top to bottom)
def bolt(d, S, r, x0, y0, x1, y1, w, depth=0):
    pts = [(x0, y0), (x1, y1)]; amp = math.hypot(x1 - x0, y1 - y0) * 0.16
    for _ in range(6):
        n = []
        for a, b in zip(pts, pts[1:]): n += [a, ((a[0] + b[0]) / 2 + (r.rand() - 0.5) * amp, (a[1] + b[1]) / 2 + (r.rand() - 0.5) * amp * 0.4)]
        pts = n + [pts[-1]]; amp *= 0.55
    for i, (a, b) in enumerate(zip(pts, pts[1:])): d.line([*a, *b], fill=255, width=max(1, int(w * (1 - 0.5 * i / len(pts)))))
    if depth < 2:
        for _ in range(4 - depth):
            i = r.randint(4, len(pts) - 8); p = pts[i]; ang = (r.rand() - 0.5) * 2.0; l = S * (0.12 + 0.16 * r.rand())
            bolt(d, S, r, p[0], p[1], p[0] + math.sin(ang) * l, p[1] + math.cos(ang) * l, w * 0.5, depth + 1)
for i in range(4):
    r = np.random.RandomState(100 + i)
    a = drawn(lambda d, S: bolt(d, S, r, S * 0.5, S * 0.03, S * (0.4 + 0.2 * r.rand()), S * 0.97, S / 70), 0.5)
    cell(a + ndi.gaussian_filter(a, 4) * 1.0 + ndi.gaussian_filter(a, 12) * 0.9)
# 32-35 wisps: strands bent by noise
for i in range(4):
    n1 = noise(N, 3, 120 + i, 2) - 0.5; n2 = noise(N, 4, 130 + i, 3) - 0.5; L = X + n1 * 1.5
    s = sum(np.exp(-((L - o + n2 * 0.5 * s2) / w) ** 2) * k for o, w, k, s2 in ((0, 0.035, 0.9, 1), (0.16, 0.02, 0.6, -1), (-0.18, 0.025, 0.6, 1.6), (0.05, 0.16, 0.25, 0)))
    cell(s * (1 - ss(0.3, 0.95, np.abs(Y))) * (1 - ss(0.5, 0.95, np.abs(X))))
# 36-39 water: droplets and strings
for i in range(4):
    r = np.random.RandomState(140 + i); a = np.zeros((N, N)); sh = np.zeros((N, N))
    for _ in range(26 if i < 3 else 60):
        t = r.rand() * 2 * math.pi; d0 = (r.rand() ** 0.6) * 0.8; s = (0.035 + 0.09 * r.rand() ** 3) * (1.1 - d0 * 0.6); px, py = math.cos(t) * d0, math.sin(t) * d0
        u = (X - px) * math.cos(t) + (Y - py) * math.sin(t); v = -(X - px) * math.sin(t) + (Y - py) * math.cos(t)
        q = np.hypot(u / (1.2 + 2.4 * r.rand()), v); m = 1 - ss(s * 0.75, s, q); a = np.maximum(a, m); sh = np.where(m > 0.05, 0.5 - (Y - py) / s * 0.45, sh)
    cell(np.zeros((N, N)), sh, a * 0.9)
# 40-43 stone chips
for i in range(4):
    r = np.random.RandomState(160 + i); k = 7 + i; ang = np.sort(r.rand(k)) * 2 * math.pi; rad = 0.45 + 0.4 * r.rand(k)
    poly = [(math.cos(t) * q, math.sin(t) * q) for t, q in zip(ang, rad)]
    m = drawn(lambda d, S: d.polygon([(S / 2 + x * S / 2, S / 2 + y * S / 2) for x, y in poly], fill=255))
    dirs = r.rand(3) * 2 * math.pi; f = np.maximum.reduce([np.cos(t) * X + np.sin(t) * Y for t in dirs])
    gy, gx = np.gradient(f); sh = 0.5 - gy * N * 0.25 - gx * N * 0.12 + (noise(N, 5, 170 + i, 8) - 0.5) * 0.5
    cell(np.zeros((N, N)), sh, m)
# 44-45 swirl, 46-47 crescents
for i in range(2):
    sp = np.cos(A * (2 + i) + np.log(R + 0.03) * 5.5 + noise(N, 3, 180 + i) * 2.5); cell(np.clip(sp, 0, 1) ** 2 * ss(0.05, 0.3, R) * (1 - ss(0.55, 0.96, R)) * (0.6 + 0.6 * noise(N, 4, 183)))
for i in range(2):
    d1 = np.hypot(X, Y - 0.35); cres = np.exp(-((d1 - 1.05 + 0.02 * i) / (0.05 + 0.03 * i)) ** 2) + 0.5 * np.exp(-((d1 - 0.95) / 0.14) ** 2) * (d1 < 1.06)
    cell(cres * (1 - ss(0.55, 0.95, np.abs(X))) * (Y < 0.4))
# 48 shaft, 49-50 radial bursts, 51 soft cloud, 52 bubble, 53 cross glint, 54 feather, 55 plain disc
cell(np.exp(-(X / 0.32) ** 2) * (0.45 + 0.9 * np.interp(X.ravel(), np.linspace(-1, 1, 48), np.random.RandomState(5).rand(48)).reshape(N, N)) * ss(-1, -0.3, Y) * (1 - ss(0.6, 1, Y)))
for i in range(2):
    r = np.random.RandomState(200 + i); prof = np.interp((A.ravel() + math.pi) / (2 * math.pi), np.linspace(0, 1, 91), np.r_[(q := r.rand(90) ** 3), q[0]]).reshape(N, N)
    cell((np.exp(-R * 2.6) * 0.5 + prof * np.exp(-R * (1.8 + i))) * (1 - ss(0.6, 0.98, R)) + np.exp(-R * R * 40) * 0.7)
n = noise(N, 6, 220, 3); cl = np.clip((1 - R * 1.05) + (n - 0.5) * 1.3, 0, 1); gy, gx = np.gradient(ndi.gaussian_filter(cl, 3)); cell(np.zeros((N, N)), 0.5 + gy * 14 + gx * 5, ss(0.05, 0.75, cl) * (1 - ss(0.8, 1, R)))
cell(np.exp(-((R - 0.8) / 0.035) ** 2) * 0.7 + np.exp(-(((X + 0.33) ** 2 + (Y + 0.36) ** 2) / 0.012)) * 0.9 + (R < 0.8) * 0.08)
cell((np.exp(-np.abs(X) * 45) * np.exp(-np.abs(Y) * 5) + np.exp(-np.abs(Y) * 45) * np.exp(-np.abs(X) * 5)) * (1 - ss(0.4, 1, R)) + np.exp(-R * R * 50))
L = X - 0.25 * (Y * Y); fe = np.sin(np.clip((Y + 0.9) / 1.7, 0, 1) * math.pi) ** 0.8 * 0.26; bar = 0.7 + 0.3 * np.sin((Y - np.abs(L) * 1.6) * 70)
cell((1 - ss(0, 0.03, np.abs(L) - fe)) * bar * 0.7 + np.exp(-(L / 0.015) ** 2) * (np.abs(Y) < 0.85) * 0.6)
cell((1 - ss(0.9, 0.96, R)) * 1.0)
while len(cells) < 64: cell(np.zeros((N, N)))
sprites = np.zeros((3, 2048, 2048), np.float32)
for i, c in enumerate(cells):
    x, y = (i % 8) * N, (i // 8) * N; w = window(N, N, 0.03)
    for k in range(3): sprites[k, y:y + N, x:x + N] = c[k] * (w if k != 1 else 1)

save('flip_explosion', sheet_explosion(), 84)
save('flip_fire', quads(quad_fire('FireBall01', 1.0), quad_fire('FireBall04', 0.9), quad_flame('Flame02', 1.0, 16), quad_flame('SmallFlame01', 1.0, 15)), 84)
save('flip_smoke', quads(quad_smoke('WispySmoke01'), quad_smoke('WispySmoke03'), quad_smoke('WispySmoke03b'), quad_burst()), 80)
save('sprites', sprites, 88)

# ---------------------------------------------------------------- glyph sheet for the ground: 2 x 2 circles of 1024 px
def ring_text(d, S, rad, n, size, seed, width):
    r = np.random.RandomState(seed)
    for i in range(n):
        t = i / n * 2 * math.pi; g = GL[r.randint(len(GL))]; cx, cy = S / 2 + math.cos(t) * rad, S / 2 + math.sin(t) * rad; u = t + math.pi / 2
        for a, b, c, e in g:
            tr = lambda px, py: (cx + (px * math.cos(u) - py * math.sin(u)) * size / 16, cy + (px * math.sin(u) + py * math.cos(u)) * size / 16)
            d.line([*tr(a, b), *tr(c, e)], fill=255, width=width)
def circ(d, S, r, w): d.ellipse([S / 2 - r, S / 2 - r, S / 2 + r, S / 2 + r], outline=255, width=w)
def poly(d, S, r, n, step, rot, w):
    p = [(S / 2 + math.cos(rot + k * 2 * math.pi / n) * r, S / 2 + math.sin(rot + k * 2 * math.pi / n) * r) for k in range(n)]
    for k in range(n): d.line([*p[k], *p[(k + step) % n]], fill=255, width=w)
def circle_holy(d, S):
    h = S / 2; circ(d, S, h * 0.95, S // 200); circ(d, S, h * 0.91, S // 500); circ(d, S, h * 0.74, S // 300); ring_text(d, S, h * 0.825, 36, h * 0.105, 1, S // 420)
    for k in range(16):
        t = k * math.pi / 8; a, b = (0.30, 0.72) if k % 2 == 0 else (0.42, 0.62)
        d.line([h + math.cos(t) * h * a, h + math.sin(t) * h * a, h + math.cos(t) * h * b, h + math.sin(t) * h * b], fill=255, width=S // (260 if k % 2 == 0 else 420))
    for k in range(8):
        t = k * math.pi / 4; q = h * 0.16; cx, cy = h + math.cos(t) * h * 0.56, h + math.sin(t) * h * 0.56; d.ellipse([cx - q, cy - q, cx + q, cy + q], outline=255, width=S // 420)
    circ(d, S, h * 0.30, S // 260); circ(d, S, h * 0.27, S // 600); poly(d, S, h * 0.27, 8, 3, 0, S // 420)
def circle_arcane(d, S):
    h = S / 2; circ(d, S, h * 0.95, S // 260); circ(d, S, h * 0.80, S // 260); ring_text(d, S, h * 0.873, 44, h * 0.09, 2, S // 460); poly(d, S, h * 0.80, 7, 3, -math.pi / 2, S // 380); poly(d, S, h * 0.80, 7, 2, -math.pi / 2, S // 640)
    circ(d, S, h * 0.36, S // 320); ring_text(d, S, h * 0.28, 9, h * 0.1, 5, S // 460); circ(d, S, h * 0.20, S // 420)
    for k in range(7):
        t = -math.pi / 2 + k * 2 * math.pi / 7; q = h * 0.055; cx, cy = h + math.cos(t) * h * 0.80, h + math.sin(t) * h * 0.80; d.ellipse([cx - q, cy - q, cx + q, cy + q], outline=255, fill=0, width=S // 320)
def circle_shadow(d, S):
    h = S / 2; r = np.random.RandomState(9)
    for rad, w in ((0.94, 180), (0.72, 300)):
        p = [(h + math.cos(t) * h * (rad + (r.rand() - 0.5) * 0.022), h + math.sin(t) * h * (rad + (r.rand() - 0.5) * 0.022)) for t in np.linspace(0, 2 * math.pi, 150)]; p[-1] = p[0]; d.line(p, fill=255, width=S // w)
    ring_text(d, S, h * 0.83, 26, h * 0.13, 3, S // 330)
    # A lidless eye: nested crescents around a slit, thorns between them.
    for q, w in ((0.60, 260), (0.46, 380), (0.30, 260)):
        for sg in (-1, 1):
            p = [(h + math.cos(t) * h * q * 1.12, h + sg * h * (math.sin(t) * q * 0.62 - 0.0)) for t in np.linspace(0.0, math.pi, 90)]; d.line(p, fill=255, width=S // w)
    d.polygon([(h, h - h * 0.21), (h + h * 0.045, h), (h, h + h * 0.21), (h - h * 0.045, h)], fill=255); circ(d, S, h * 0.215, S // 420)
    for k in range(9):
        for sg in (-1, 1):
            t = math.pi * (0.14 + 0.09 * k); bx, by = h + math.cos(t) * h * 0.67, h + sg * math.sin(t) * h * 0.372; q = 0.13 + 0.05 * (k % 2)
            d.line([bx, by, bx + math.cos(t) * h * q * 0.6, by + sg * h * q], fill=255, width=S // 340)
    for k in range(15):
        t = k * 2 * math.pi / 15; d.line([h + math.cos(t) * h * 0.94, h + math.sin(t) * h * 0.94, h + math.cos(t + 0.05) * h * 0.99, h + math.sin(t + 0.05) * h * 0.99], fill=255, width=S // 300)
def circle_nature(d, S):
    h = S / 2; circ(d, S, h * 0.93, S // 320)
    for k in range(12):
        t0 = k * math.pi / 6; p = []
        for j in range(60):
            u = j / 59; rr = 0.90 - 0.62 * u + 0.05 * math.sin(u * 9); t = t0 + 0.9 * u * u * (1 if k % 2 else -1) + 0.1 * math.sin(u * 7); p.append((h + math.cos(t) * h * rr, h + math.sin(t) * h * rr))
        d.line(p, fill=255, width=S // 260)
        for j in (12, 24, 36, 47):
            (ax, ay), (bx, by) = p[j], p[j + 2]; an = math.atan2(by - ay, bx - ax)
            for s in (-1, 1):
                a2 = an + s * 0.9; q = h * 0.085; ex, ey = ax + math.cos(a2) * q, ay + math.sin(a2) * q; nx, ny = -math.sin(a2) * q * 0.26, math.cos(a2) * q * 0.26
                d.line([ax, ay, (ax + ex) / 2 + nx, (ay + ey) / 2 + ny, ex, ey, (ax + ex) / 2 - nx, (ay + ey) / 2 - ny, ax, ay], fill=255, width=S // 520)
    ring_text(d, S, h * 0.985, 0, 1, 4, 1); circ(d, S, h * 0.24, S // 400)
def glyph(fn, size=1024, S=3):
    im = Image.new('L', (size * S, size * S), 0); fn(ImageDraw.Draw(im), size * S); a = np.asarray(im.resize((size, size), Image.LANCZOS), np.float32) / 255
    g = ndi.gaussian_filter(a, 9); return a, np.clip(g * 2.2, 0, 1)
gs = [glyph(f) for f in (circle_holy, circle_arcane, circle_shadow, circle_nature)]
line = np.concatenate([np.concatenate([gs[0][0], gs[1][0]], 1), np.concatenate([gs[2][0], gs[3][0]], 1)], 0)
# Ground damage: cracks and scorch as two more planes (tileable is not needed; one stamp each, four variants)
def cracks(seed, size=1024):
    """Broken slabs: borders of a Voronoi diagram whose cells grow outwards, thinning towards an uneven rim."""
    r = np.random.RandomState(seed); y, x = (np.mgrid[0:size, 0:size] + 0.5) / size * 2 - 1; w = [noise(size, 5, seed * 7 + k, 5) - 0.5 for k in range(2)]
    px, py = x + w[0] * 0.10, y + w[1] * 0.10; q = r.rand(120) ** 0.85 * 1.15; t = r.rand(120) * 2 * math.pi
    d1 = np.full((size, size), 9.0); d2 = d1.copy(); p1 = np.zeros((2, size, size))
    P = np.stack([np.cos(t) * q, np.sin(t) * q], 1); best = np.zeros((size, size), int); sec = best.copy()
    for i, (a, b) in enumerate(P):
        d = np.hypot(px - a, py - b); m = d < d1; n = ~m & (d < d2)
        d2 = np.where(m, d1, np.where(n, d, d2)); sec = np.where(m, best, np.where(n, i, sec)); d1 = np.where(m, d, d1); best = np.where(m, i, best)
    e = (d2 ** 2 - d1 ** 2) / (2 * np.hypot(P[best, 0] - P[sec, 0], P[best, 1] - P[sec, 1]) + 1e-6)
    R1 = np.hypot(x, y); an = np.arctan2(y, x); rim = 0.80 + 0.16 * np.interp(an.ravel(), np.linspace(-math.pi, math.pi, 25), np.r_[(v := r.rand(24) * 2 - 1), v[0]]).reshape(size, size)
    fall = np.clip(1 - R1 / rim, 0, 1); keep = ss(0.02, 0.25, fall + (noise(size, 4, seed + 50, 6) - 0.5) * 0.35)
    wid = 0.002 + 0.016 * fall ** 1.3; return (1 - ss(wid * 0.5, wid * 1.15, e)) * keep
crk = np.concatenate([np.concatenate([cracks(1), cracks(2)], 1), np.concatenate([cracks(3), cracks(4)], 1)], 0)
glow = np.clip(ndi.gaussian_filter(crk, 7) * 2.4, 0, 1)
save('ground', (line, crk, glow), 80)

# Tileable noise: r fbm, g ridged, b cellular; used by shields, rifts, beams and decals.
def tile_noise(size, seed, base, octv, ridged=False):
    r = np.random.RandomState(seed); o = np.zeros((size, size)); w = 0
    for i in range(octv):
        n = base << i; g = r.rand(n, n); z = ndi.zoom(np.pad(g, 3, mode='wrap'), size / n, order=3, mode='nearest', grid_mode=True)[int(3 * size / n):, int(3 * size / n):][:size, :size]
        if ridged: z = 1 - np.abs(z * 2 - 1)
        k = 0.52 ** i; o += z * k; w += k
    o /= w; lo, hi = np.percentile(o, [0.5, 99.5]); return np.clip((o - lo) / (hi - lo), 0, 1)
r = np.random.RandomState(3); pts = r.rand(70, 2); pp = np.concatenate([pts + [i, j] for i in (-1, 0, 1) for j in (-1, 0, 1)])
gy, gx = np.mgrid[0:512, 0:512] / 512.0; ds = np.sort(np.stack([np.hypot(gx - a, gy - b) for a, b in pp if -0.25 < a < 1.25 and -0.25 < b < 1.25]), 0)
cel = 1 - np.clip((ds[1] - ds[0]) / 0.055, 0, 1)
save('noise', (tile_noise(512, 11, 4, 6), tile_noise(512, 12, 4, 6, True), cel), 86)
json.dump({'planes': ['heat', 'shade', 'opacity'], 'sheets': {
    'flip_explosion': {'size': 2048, 'frames': [5, 5], 'cell': 409}, 'flip_fire': {'size': 2048, 'quads': ['fireball 8x8', 'wisp fire 8x8', 'torch flame 8x4', 'small flame 8x4']},
    'flip_smoke': {'size': 2048, 'quads': ['smoke 8x8', 'wispy 8x8', 'thin 8x8', 'burst 5x5']}, 'sprites': {'size': 2048, 'grid': [8, 8]},
    'ground': {'size': 2048, 'planes': ['magic circles 2x2: holy, arcane, shadow, nature', 'cracks 2x2', 'crack glow']}, 'noise': {'size': 512, 'planes': ['fbm', 'ridged', 'cells']}}}, open(f'{OUT}/manifest.json', 'w'), indent=1)
