"""Procedural window glass and the Eldermere banner. python -I glass_banner.py <out materials dir>"""
import numpy as np, sys, math
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd
O = sys.argv[1] + '/'; rng = np.random.default_rng(4)
sv = lambda a, n, q=80, m=None: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(O + n + '.webp', quality=q, method=6, exact=True, use_sharp_yuv=True)
def glass(name, S, cells, lead, tone, warm):
    """cells(x, y) -> (id_a, id_b, distance to the lead line) on a unit tile"""
    y, x = np.mgrid[0:S, 0:S] / S; a, b, d = cells(x, y); k = (a * 7919 + b * 104729).astype(np.int64) % 997; r = rng.random((997, 6)); q = r[k]
    ld = np.clip((lead - d) / .003 + .5, 0, 1); hgt = ld * np.sqrt(np.clip(1 - (d / lead) ** 2, 0, 1)); n1 = nd.gaussian_filter(rng.normal(size=(S, S)), 9, mode='wrap'); n1 /= n1.std(); n2 = nd.gaussian_filter(rng.normal(size=(S, S)), 40, mode='wrap'); n2 /= n2.std()
    base = np.array(tone)[None, None] * (.75 + .5 * q[..., :1]) * (1 + .12 * n2[..., None]); alb = base * (1 - ld[..., None]) + ld[..., None] * np.array([.17, .165, .155]) * (1 + .15 * n1[..., None])
    grime = np.clip(1 - d / (lead * 3.2), 0, 1) * (1 - ld); alb = alb * (1 - .35 * grime[..., None]) + .35 * grime[..., None] * np.array([.12, .11, .08])
    gx, gy = (q[..., 1] - .5) * .12, (q[..., 2] - .5) * .12; h = n1 * .0016 + hgt * .012; dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * S / 6 + gx * (1 - ld); dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * S / 6 + gy * (1 - ld); N = np.stack([-dx, dy, np.ones_like(dx)], -1); N /= np.linalg.norm(N, axis=-1, keepdims=True)
    w = warm(q, x, y); em = w * (1 - ld[..., None]) * (1 - .45 * grime[..., None]) * (1 + .10 * n2[..., None])
    sv(alb, name + '_albedo'); sv(N * .5 + .5, name + '_normal', 82); sv(np.stack([1 - .5 * grime, .12 + .1 * q[..., 3] + ld * .45, ld * .6], -1), name + '_arm', 75); sv(em, name + '_emissive', 80); print(name, alb.mean((0, 1)), em.mean((0, 1)))
def diamonds(x, y, n=7, m=5):
    u, v = x * n + y * m, x * n - y * m; a, b = np.floor(u), np.floor(v); fu, fv = u - a, v - b; L = math.hypot(n, m); return a % (2 * n), b % (2 * n) + 50, np.minimum(np.minimum(fu, 1 - fu), np.minimum(fv, 1 - fv)) / L
glass('window', 512, diamonds, .0075, (.115, .135, .125), lambda q, x, y: np.stack([.98 - .10 * q[..., 4], .60 - .16 * q[..., 4], .25 - .1 * q[..., 5]], -1) * (.62 + .38 * q[..., 3:4]))
def gothic(x, y):
    # tall quarries with a diamond in every second crossing
    n, m = 6, 4; u, v = x * n, y * m; a, b = np.floor(u), np.floor(v); fu, fv = u - a, v - b; d = np.minimum(np.minimum(fu, 1 - fu) / n, np.minimum(fv, 1 - fv) / m)
    cx, cy = np.round(u), np.round(v); e = np.abs(u - cx) / n * 1.35 + np.abs(v - cy) / m * .8; R = .062; ins = e < R; dd = np.abs(e - R); d2 = np.where(ins, dd, np.minimum(d, dd)); return np.where(ins, cx % n + 20, a % n), np.where(ins, cy % m + 30, b % m), d2
def gw(q, x, y):
    c = np.where(q[..., :1] < .07, np.array([.25, .42, .85]), np.where(q[..., :1] < .13, np.array([.85, .22, .14]), np.where(q[..., :1] < .19, np.array([.25, .6, .35]), np.array([1., .70, .33])))); return c * (.55 + .45 * q[..., 3:4])
glass('gothic_glass', 512, gothic, .0085, (.10, .125, .15), gw)
# banner, 1:2, drawn at 2x
W, H = 1024, 2048; im = Image.new('RGB', (W, H), (24, 62, 74)); d = ImageDraw.Draw(im); G, G2, SV = (196, 158, 84), (150, 116, 56), (206, 210, 204)
for y in range(0, H, 128):
    for x in range(-64, W, 128):
        cx, cy = x + (64 if (y // 128) % 2 else 0) + 64, y + 64; d.polygon([(cx, cy - 13), (cx + 9, cy), (cx, cy + 13), (cx - 9, cy)], fill=(34, 78, 90))
d.rectangle((0, 0, W, 150), fill=(18, 44, 54)); d.rectangle((0, 150, W, 168), fill=G)
for x0 in (34, W - 34 - 16): d.rectangle((x0, 0, x0 + 16, H), fill=G)
for x0 in (64, W - 64 - 6): d.rectangle((x0, 0, x0 + 6, H), fill=G2)
def bell(cx, top, w, h, col, dr):
    P = []
    for t in np.linspace(0, 1, 60): r = .20 + .19 * math.sin(min(t * 1.35, 1) * math.pi / 2) + .11 * max(0, (t - .62) / .38) ** 1.8; P.append((r * w, top + h * t))
    dr.polygon([(cx + r, y) for r, y in P] + [(cx - r, y) for r, y in reversed(P)], fill=col); dr.pieslice((cx - .2 * w, top - .13 * h, cx + .2 * w, top + .15 * h), 180, 360, fill=col)
cx = W // 2; d.ellipse((cx - 62, 470, cx + 62, 594), outline=G, width=26); bell(cx, 610, 640, 560, G, d)
d.rectangle((cx - 262, 1062, cx + 262, 1080), fill=G2); d.rectangle((cx - 236, 1012, cx + 236, 1022), fill=G2); d.rectangle((cx - 150, 712, cx + 150, 722), fill=G2); d.ellipse((cx - 58, 1166, cx + 58, 1276), fill=G); d.ellipse((cx - 30, 1188, cx + 30, 1244), fill=G2)
# single eye-like rune on the bell, hint of what sleeps below
d.line([(cx, 780), (cx, 960)], fill=(24, 62, 74), width=16); d.line([(cx - 62, 850), (cx, 780), (cx + 62, 850)], fill=(24, 62, 74), width=16, joint='curve'); d.line([(cx - 62, 910), (cx, 960), (cx + 62, 910)], fill=(24, 62, 74), width=16, joint='curve')
for k in range(4):
    y0 = 1360 + k * 82; pts = [(x, y0 + 26 * math.sin(x / W * math.pi * 6 + k * 1.3) - 12 * abs(math.sin(x / W * math.pi * 6 + k * 1.3))) for x in range(104, W - 103, 8)]; d.line(pts, fill=SV if k % 2 == 0 else (120, 160, 168), width=24 - k * 3, joint='curve')
im = im.filter(ImageFilter.GaussianBlur(1.2)).resize((512, 1024), Image.LANCZOS); a = np.asarray(im).astype(np.float32) / 255; h, w = 1024, 512
cl = np.asarray(Image.open(O + 'cloth_albedo.webp').convert('L').resize((256, 256))).astype(np.float32) / 255; cl = np.tile(cl, (4, 2)); cl /= cl.mean(); st = nd.gaussian_filter(rng.normal(size=(h, w)), (60, 14)); st /= st.std(); yy, xx = np.mgrid[0:h, 0:w] / [[[h]], [[w]]]
a = a * (1 + (cl[..., None] - 1) * 1.4) * (1 + .07 * st[..., None]); fr = nd.gaussian_filter(rng.normal(size=(h, w)), 6); fr /= fr.std(); fade = np.clip((yy - .72) / .28, 0, 1)[..., None]; a = a * (1 - .35 * fade) + .35 * fade * np.array([.20, .20, .17]) * (1 + .1 * st[..., None])
edge = .86 + .13 * np.abs(xx - .5) * 2 + .006 * fr + .004 * rng.normal(size=(1, w)); al = np.clip((edge - yy) * h / 2, 0, 1); hole = (nd.gaussian_filter(rng.random((h, w)), 5) > .5 + .075 * (1 - np.clip((yy - .6) / .35, 0, 1)) + .0) & (yy > .68) & (fr > 1.1); al = al * (1 - hole); sv(np.dstack([a, al]), 'banner_albedo', 82); print('banner')
