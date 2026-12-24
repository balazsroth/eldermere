"""
Paints the world map from the real terrain: watercolour washes, Dufour style hachures, inked landmarks.
  node tools/ui/dump-terrain.mjs <dir>;  python tools/ui/build-map.py <dir> public/assets/ui/art
Writes map.webp (paper) and map-night.webp (silver on dark water, for the small map of the HUD).
"""
import json, sys, numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, map_coordinates, distance_transform_edt, zoom, binary_dilation
sys.path.insert(0, __file__.rsplit('/', 1)[0]); import engrave as E
SRC, OUT = sys.argv[1], sys.argv[2]
S, SS, M = 2400, 2, .0625                                            # sheet, supersampling of the ink, margin
K = S * (1 - 2 * M) / 1024; OFF = S * M; I = S * SS
rng = np.random.default_rng(41); N = 1025
H = np.fromfile(f'{SRC}/heights.f32', np.float32).reshape(N, N); BIO = np.fromfile(f'{SRC}/biome.f32', np.float32).reshape(N, N, 3); L = json.load(open(f'{SRC}/layout.json'))
P = lambda x, z: ((x + 512) * K + OFF, (z + 512) * K + OFF)           # metres -> sheet pixels
yy, xx = np.mgrid[0:S, 0:S].astype(np.float32); U = (xx - OFF) / K; V = (yy - OFF) / K      # sheet -> grid
grid = lambda A, o=1: map_coordinates(A, [np.clip(V, 0, N - 1), np.clip(U, 0, N - 1)], order=o)
inside = (U > 0) & (U < 1024) & (V > 0) & (V < 1024)
nz = lambda cell, seed, o=4, ax=1.0: E.noise(S, S, cell, o, seed, ax)
h = grid(gaussian_filter(H, 1.6)); water = (h < 0) & inside; woods = np.clip(grid(gaussian_filter(BIO[..., 0], 3)), 0, 1); pine = np.clip(grid(gaussian_filter(BIO[..., 1], 3)), 0, 1)
Hs = gaussian_filter(H, 3.2); gz, gx = np.gradient(Hs); 

# ------------------------------------------------------------------ ink
ink = Image.new('L', (I, I), 0); D = ImageDraw.Draw(ink); AFF = [0., 0., 1.]
tf = lambda p: (np.asarray(p, float) - AFF[:2]) * AFF[2] + AFF[:2]
def scaled(cx, cy, k, fn, *a):
    """Landmarks are drawn larger than life, as map makers do."""
    AFF[:] = [cx, cy, k]; fn(*a); AFF[:] = [0., 0., 1.]
class Dabs(list):
    def append(self, d): super().append((tf(d[0]), d[1], d[2]))
def stroke(pts, w=1.6, taper=(.35, .35), wob=.5, tone=255, close=False):
    """Pen line with pressure: pts in sheet pixels, w = width in sheet pixels."""
    p = tf(pts); w = w * AFF[2] ** .45
    if close: p = np.vstack([p, p[:1]])
    seg = np.hypot(*np.diff(p, axis=0).T); t = np.concatenate([[0], np.cumsum(seg)]); 
    if t[-1] < .5: return
    n = max(3, int(t[-1] / 2.2)); s = np.linspace(0, t[-1], n); q = np.stack([np.interp(s, t, p[:, 0]), np.interp(s, t, p[:, 1])], 1)
    j = gaussian_filter(rng.normal(0, 1, (n, 2)), (min(4, n / 6), 0)) * wob * 2.2; q = q + j; f = s / t[-1]
    pr = np.minimum(1, np.minimum(taper[0] + (1 - taper[0]) * f * 5, taper[1] + (1 - taper[1]) * (1 - f) * 5)) * (1 + gaussian_filter(rng.normal(0, 1, n), 3) * .5)
    d = np.gradient(q, axis=0); d /= np.maximum(1e-6, np.hypot(d[:, 0], d[:, 1]))[:, None]; nn = np.stack([-d[:, 1], d[:, 0]], 1) * (np.clip(pr, .2, 1.5) * w / 2)[:, None]
    D.polygon([tuple(v) for v in np.vstack([q + nn, (q - nn)[::-1]]) * SS], fill=tone)
def blank(pts, fill=0): D.polygon([tuple(v * SS) for v in tf(pts)], fill=fill)
def ell(cx, cy, rx, ry, a0=0, a1=2 * np.pi, n=36): a = np.linspace(a0, a1, n); return np.stack([cx + np.cos(a) * rx, cy + np.sin(a) * ry], 1)
dabs = Dabs()                                                            # (polygon, colour, strength) laid on as washes
def hatch(poly_x0, poly_x1, y0f, y1f, step=3.2, w=1.0):
    for x in np.arange(poly_x0, poly_x1, step): stroke([(x, y0f(x)), (x, y1f(x))], w, (.6, .2), .25)

def shoreline():
    lvl = gaussian_filter(np.where(inside, h, 5), 1.2)
    import numpy as _n
    edge = np.abs(lvl) / (np.hypot(*np.gradient(lvl)) + 1e-3); return np.clip(1.5 - edge, 0, 1) * inside
def hachures():
    """Strokes run downhill; steeper or shaded ground gets thicker and closer strokes."""
    step = 5.1; pts = [(a, b) for a in np.arange(2, 1022, step / K * 1.0) for b in np.arange(2, 1022, step / K * 1.55)]; rng.shuffle(pts); light = np.array([-.62, -.78])
    ys = np.array([p[1] for p in pts]) + rng.uniform(-1.6, 1.6, len(pts)); xs = np.array([p[0] for p in pts]) + rng.uniform(-1.4, 1.4, len(pts))
    smp = lambda A, x, y: map_coordinates(A, [y, x], order=1, mode='nearest')
    GX, GZ = smp(gx, xs, ys), smp(gz, xs, ys); sl = np.hypot(GX, GZ); hh = smp(Hs, xs, ys)
    for x, y, a, b, s, q in zip(xs, ys, GX, GZ, sl, hh):
        if s < .30 or q < .4: continue
        shade = (a * light[0] + b * light[1]) / s                      # > 0: slope faces the light (rises away from it)
        dark = np.clip(.5 + shade * -.5, 0, 1)                            # 1 = in shadow
        dens = np.clip((s - .3) * .8, 0, 1) * (.32 + .68 * dark)
        if rng.random() > .25 + dens * .95: continue
        ln = 5.5 + 7 * min(1, s * .6); path = [(x, y)]; px, py = x, y
        for _ in range(5):
            i, k = min(N - 1, max(0, int(py))), min(N - 1, max(0, int(px))); g = np.hypot(gx[i, k], gz[i, k]) + 1e-6; px -= gx[i, k] / g * ln / K / 5; py -= gz[i, k] / g * ln / K / 5; path.append((px, py))
        if smp(Hs, np.array([px]), np.array([py]))[0] < .3: continue
        stroke([P(u - 512, v - 512) for u, v in path], .45 + 2.1 * dens * (.5 + .5 * dark), (.9, .15), .15)

def tree(x, y, s, kind):
    if kind == 'pine':
        w = s * .42; body = [(x, y - s), (x + w * .55, y - s * .5), (x + w * .38, y - s * .5), (x + w, y - s * .08), (x - w, y - s * .08), (x - w * .38, y - s * .5), (x - w * .55, y - s * .5)]; blank(body)
        stroke([(x, y - s), (x - w * .55, y - s * .52), (x - w * .3, y - s * .5), (x - w, y - s * .08)], .9, (.6, .6), .3); stroke([(x, y - s), (x + w * .6, y - s * .5), (x + w * .32, y - s * .48), (x + w, y - s * .08), (x - w, y - s * .06)], 1.5, (.6, .5), .3)
        for f in (.25, .45, .62, .8): stroke([(x + w * .1, y - s * (1 - f)), (x + w * f * .85, y - s * (1 - f) + s * .1)], 1.1, (.5, .4), .2)
        stroke([(x, y - s * .08), (x, y + s * .1)], 1.4, (1, .6), .1)
    else:
        r = s * .40; c = y - s * .56; blank(ell(x, c, r * 1.05, r)); a0 = rng.uniform(0, 6)
        for k in range(7):
            a = a0 + k * 2 * np.pi / 7; stroke(ell(x + np.cos(a) * r * .72, c + np.sin(a) * r * .66, r * .42, r * .40, a - 1.25, a + 1.25, 9), 1.45 if np.cos(a - .8) > 0 else .85, (.6, .6), .15)
        for k in range(4): a = .15 + k * .32; stroke(ell(x, c, r * (.3 + k * .14), r * (.28 + k * .14), a - .5, a + .55, 7), .95, (.4, .3), .2)
        stroke([(x - s * .03, y - s * .2), (x - s * .04, y + s * .08)], 1.2, (1, .7), .1); stroke([(x + s * .05, y - s * .2), (x + s * .05, y + s * .08)], 1.5, (1, .7), .1)
    dabs.append((ell(x + s * .16, y + s * .06, s * .5, s * .13), (90, 98, 76), .22))
keep = [(p['x'], p['z'], {'mereford': 84, 'castle': 96, 'whisperwood': 32, 'caerVael': 66, 'banditCamp': 50, 'crypt': 40, 'arena': 58, 'lake': 0}[p['id']]) for p in L['places']]
def forest():
    R = np.fromfile(f'{SRC}/road.f32', np.float32).reshape(N, N); t = []
    for a in np.arange(6, 1018, 13.6):
        for b in np.arange(6, 1018, 10.4):
            x, z = a + rng.uniform(-3.6, 3.6), b + rng.uniform(-3, 3); i, k = int(np.clip(z, 0, 1024)), int(np.clip(x, 0, 1024)); o, p, g = BIO[i, k]
            if H[i, k] < 1 or R[i, k] < 4.5 or any((x - 512 - cx) ** 2 + (z - 512 - cz) ** 2 < r * r for cx, cz, r in keep): continue
            if np.hypot(gx[i, k], gz[i, k]) > .95: continue
            d = max(o * 1.05, p * .8, g * .34)
            if rng.random() < d * .95 and d > .2: t.append((z, x, 'leaf' if o > p and rng.random() < .85 or g > p and g > o else 'pine'))
    for z, x, k in sorted(t): u, v = P(x - 512, z - 512); tree(u, v, rng.uniform(25, 33) * (1.0 if k == 'pine' else .94), k)
    return len(t)

def house(x, y, w, d=1, tw=False):
    hh = w * .52; r = w * .46; a = [(x - w / 2, y), (x - w / 2, y - hh), (x + w * .1, y - hh), (x + w * .1, y)]; roof = [(x - w * .56, y - hh * .95), (x - w * .32, y - hh - r), (x + w * .42, y - hh - r), (x + w * .16, y - hh * .95)]; gable = [(x + w * .1, y), (x + w * .1, y - hh), (x + w * .36, y - hh - r), (x + w * .56, y - hh), (x + w * .56, y)]
    for q in (a, gable, roof): blank(q)
    dabs.append((roof, (150, 74, 46), .55)); dabs.append((gable, (90, 80, 66), .3))
    stroke(a + a[:1], 1.0, wob=.25); stroke(gable, 1.3, wob=.25); stroke(roof + roof[:1], 1.35, wob=.25)
    for f in np.linspace(.12, .88, 6): stroke([(x - w * .32 + w * .74 * f, y - hh - r), (x - w * .56 + w * .72 * f, y - hh * .97)], .75, (.7, .4), .2)
    for f in (.2, .36, .5): stroke([(x + w * (.1 + f * .9 * .5), y - 1), (x + w * (.1 + f * .9 * .5), y - hh * .8)], .6, (.6, .2), .15)
    stroke([(x - w * .26, y), (x - w * .26, y - hh * .5), (x - w * .14, y - hh * .5), (x - w * .14, y)], .9, wob=.1)
def tower(x, y, w, hgt, roof=1.5, flag=False, ruin=False, door=False):
    top = y - hgt; body = [(x - w / 2, y), (x - w / 2, top), (x + w / 2, top), (x + w / 2, y)]
    if ruin: body = [(x - w / 2, y), (x - w / 2, top + w * .5), (x - w * .2, top), (x, top + w * .7), (x + w * .2, top + w * .35), (x + w / 2, top + w * 1.1), (x + w / 2, y)]
    blank(body); stroke(body, 1.4, wob=.3); stroke(ell(x, y, w / 2, w * .12, 0, np.pi, 10), 1.1, wob=.1)
    for f in np.linspace(.58, .95, 5): stroke([(x - w / 2 + w * f, y), (x - w / 2 + w * f, top + (w * .9 if ruin else 2))], .9, (.8, .5), .2)
    for _ in range(int(hgt * w / 160)): bx, by = x + rng.uniform(-.4, .1) * w, y - rng.uniform(.1, .85) * hgt; stroke([(bx, by), (bx + w * .16, by)], .7, wob=.1)
    if ruin: return
    if roof: rf = [(x - w * .66, top + 1), (x, top - w * roof), (x + w * .66, top + 1)]; blank(rf); dabs.append((rf, (62, 88, 96), .6)); stroke(rf + rf[:1], 1.4, wob=.25); [stroke([(x + w * .02, top - w * roof * .95), (x + w * f, top)], .85, (.3, .7), .15) for f in (.12, .28, .42, .54)]
    else:
        for i in range(4): bx = x - w * .58 + i * w * .32; q = [(bx, top + 1), (bx, top - w * .22), (bx + w * .18, top - w * .22), (bx + w * .18, top + 1)]; blank(q); stroke(q, 1.1, wob=.15)
    if flag: ty = top - w * roof; stroke([(x, ty), (x, ty - w * .8)], 1.0, wob=.1); fl = [(x, ty - w * .8), (x + w * .8, ty - w * .62), (x, ty - w * .45)]; dabs.append((fl, (150, 45, 32), .85)); stroke(fl, 1, wob=.15)
    stroke([(x - w * .12, y - hgt * .62), (x - w * .12, y - hgt * .74)], 1.8, (1, 1), .05)
    if door: stroke(np.vstack([[(x - w * .16, y)], ell(x, y - w * .28, w * .16, w * .22, np.pi, 2 * np.pi, 8), [(x + w * .16, y)]]), 1.3, wob=.1)
def wall(a, b, hgt):
    (x0, y0), (x1, y1) = a, b; q = [(x0, y0), (x0, y0 - hgt), (x1, y1 - hgt), (x1, y1)]; blank(q); n = max(3, int(np.hypot(x1 - x0, y1 - y0) / 7)); c = []
    for i in range(n): f0, f1, fm = i / n, (i + 1) / n, (i + .5) / n; at = lambda f, d: (x0 + (x1 - x0) * f, y0 + (y1 - y0) * f - hgt - d); c += [at(f0, 3.4), at(fm, 3.4), at(fm, 0), at(f1, 0)]
    stroke(c, 1.1, wob=.1); stroke([a, b], 1.3, wob=.25)
    for i in range(int(n * 1.6)): f = rng.random(); g = rng.uniform(.2, .85); bx, by = x0 + (x1 - x0) * f, y0 + (y1 - y0) * f - hgt * g; stroke([(bx, by), (bx + 5, by)], .7, wob=.1)
def castle():
    c = [P(x, z) for x, z in L['curtain']]; dabs.append(([(x, y - 6) for x, y in c], (196, 178, 140), .5)); blank([(x, y - 8) for x, y in c])
    back = [4, 5, 6, 7]; order = sorted(range(len(c)), key=lambda i: (c[i][1] + c[(i + 1) % len(c)][1]))
    for i in order[:5]: wall(c[i], c[(i + 1) % len(c)], 15)
    for i in sorted(range(len(c)), key=lambda i: c[i][1])[:5]: tower(c[i][0], c[i][1] + 2, 15, 30, 0)
    def keep_():
     cx, cy = P(2, -176)
     for a in ((-42, 4, 22, 54, 1.5), (40, 0, 20, 60, 1.6), (-18, -20, 24, 92, 1.7), (22, -22, 18, 76, 1.8)): tower(cx + a[0], cy + a[1], a[2], a[3], a[4], flag=a[2] == 24)
     q = [(cx - 34, cy + 16), (cx - 34, cy - 24), (cx + 34, cy - 24), (cx + 34, cy + 16)]; blank(q); stroke(q + q[:1], 1.4, wob=.3); rf = [(cx - 40, cy - 23), (cx - 28, cy - 52), (cx + 28, cy - 52), (cx + 40, cy - 23)]; blank(rf); dabs.append((rf, (62, 88, 96), .6)); stroke(rf + rf[:1], 1.5, wob=.3)
     for f in np.linspace(0, 1, 15): stroke([(cx - 28 + 56 * f, cy - 52), (cx - 40 + 80 * f, cy - 23)], .8, (.6, .5), .2)
     for f in (-24, -12, 0, 12, 24): stroke(np.vstack([[(cx + f - 3, cy + 4)], ell(cx + f, cy - 6, 3, 5, np.pi, 2 * np.pi, 7), [(cx + f + 3, cy + 4)]]), 1.1, wob=.1)
     tower(cx + 4, cy + 34, 20, 52, 1.5, door=True)

    scaled(*P(2, -170), 1.42, keep_)
    for i in order[5:]: wall(c[i], c[(i + 1) % len(c)], 17)
    for i in sorted(range(len(c)), key=lambda i: c[i][1])[5:]: tower(c[i][0], c[i][1] + 3, 17, 34, 1.3 if i % 2 else 0)
    b = L['bridge']; (x0, y0), (x1, y1) = P(b['ax'], b['az']), P(b['bx'], b['bz']); blank([(x0, y0 - 5), (x1, y1 - 5), (x1, y1 + 16), (x0, y0 + 16)]); stroke([(x0, y0 - 4), (x1, y1 - 4)], 1.5); stroke([(x0, y0 + 3), (x1, y1 + 3)], 1.5)
    for i in range(3): f0, f1 = (i + .08) / 3, (i + .92) / 3; ax, bx = x0 + (x1 - x0) * f0, x0 + (x1 - x0) * f1; ym = y0 + (y1 - y0) * (f0 + f1) / 2; stroke(np.vstack([[(ax, ym + 24)], ell((ax + bx) / 2, ym + 15, (bx - ax) / 2, 9, np.pi, 2 * np.pi, 12), [(bx, ym + 24)]]), 1.3, wob=.2)
def village():
    hs = [(-258, 130), (-228, 124), (-196, 134), (-276, 154), (-244, 150), (-186, 158), (-262, 178), (-192, 182), (-276, 202), (-246, 200), (-210, 206), (-234, 224), (-184, 206)]
    for x, z in sorted(hs, key=lambda q: q[1]): house(*P(x + rng.uniform(-3, 3), z), rng.uniform(35, 42))
    x, y = P(-219, 181); tower(x, y, 18, 44, 2.1)                     # chapel spire
    (ax, ay), (bx, by) = P(-150, 170), P(-100, 164)                  # pier
    for o in (-3, 3): stroke([(ax, ay + o), (bx, by + o)], 1.3)
    for f in np.linspace(.05, 1, 9): u, v = ax + (bx - ax) * f, ay + (by - ay) * f; stroke([(u, v - 4), (u, v + 4)], .8, wob=.1); stroke([(u, v + 3), (u, v + 10)], 1.3, wob=.1)
    for x, z, s in ((-92, 190, 1), (-70, 150, .9), (-86, 214, .8), (60, 180, .8)): boat(*P(x, z), 30 * s)
def boat(x, y, s):
    q = np.vstack([ell(x, y - s * .1, s * .5, s * .28, 0, np.pi, 12), [(x - s * .5, y - s * .1)]]); blank(q); stroke(q, 1.3, wob=.2); stroke([(x, y - s * .1), (x, y - s * .85)], 1, wob=.1); sail = [(x + 1, y - s * .82), (x + s * .4, y - s * .25), (x + 1, y - s * .22)]; blank(sail); dabs.append((sail, (160, 84, 50), .4)); stroke(sail + sail[:1], 1.1, wob=.2)
def ruins():
    cx, cy = P(290, -30); 
    for x, y, w, hg in ((-30, -28, 20, 62), (26, -34, 18, 48), (54, -6, 16, 30), (-62, -4, 15, 26)): tower(cx + x, cy + y, w, hg, ruin=True)
    for a in np.linspace(.15, 2 * np.pi + .15, 12)[:-1]:
        x, y = cx + np.cos(a) * 52, cy + 26 + np.sin(a) * 22; s = rng.uniform(13, 21); q = [(x - 3.6, y), (x - 3, y - s), (x + 2.6, y - s - 2), (x + 3.6, y)]; blank(q); stroke(q + q[:1], 1.25, wob=.25); stroke([(x + 1.6, y - 1), (x + 1.4, y - s + 1)], 1.3, wob=.1)
    q = [(cx + 6, cy - 12), (cx + 6, cy - 40)]; 
    for dx in (0, 22): stroke([(cx - 6 + dx, cy + 6), (cx - 6 + dx, cy - 22)], 3.2, (1, 1), .3)
    stroke(ell(cx + 5, cy - 22, 12, 11, np.pi, 2 * np.pi, 14), 2.4, (1, 1), .3)
def camp():
    cx, cy = P(190, 265); a = np.linspace(0, 2 * np.pi, 46)[:-1]; ring = [(cx + np.cos(t) * 62, cy + np.sin(t) * 40) for t in a if not (2.75 < t < 3.45)]
    stake = lambda p: (blank([(p[0] - 2.4, p[1]), (p[0] - 2.4, p[1] - 13), (p[0], p[1] - 17), (p[0] + 2.4, p[1] - 13), (p[0] + 2.4, p[1])]), stroke([(p[0] - 2.4, p[1]), (p[0] - 2.4, p[1] - 13), (p[0], p[1] - 17), (p[0] + 2.4, p[1] - 13), (p[0] + 2.4, p[1])], 1.05, wob=.12))
    for p in sorted(ring, key=lambda p: p[1]):
        if p[1] <= cy: stake(p)
    for x, y, s in ((-26, -8, 26), (18, -14, 30), (-4, 16, 32), (36, 10, 24)):
        x, y = cx + x, cy + y; q = [(x - s * .55, y), (x, y - s * .8), (x + s * .55, y)]; blank(q); dabs.append((q, (150, 60, 40), .42)); stroke(q + q[:1], 1.4, wob=.3); stroke([(x, y - s * .8), (x - s * .1, y)], 1.0, wob=.2); stroke([(x, y - s * .8), (x + s * .12, y)], 1.0, wob=.2); [stroke([(x + 1, y - s * .72), (x + s * f, y - 1)], .8, (.3, .6), .1) for f in (.24, .34, .44)]
    for sx in (-50, 50): x, y = cx + sx, cy - 20; [stroke([(x + o, y + 8), (x + o * .6, y - 28)], 1.3, wob=.2) for o in (-8, 8)]; stroke([(x - 7, y - 6), (x + 6, y - 16)], .9); q = [(x - 9, y - 26), (x - 9, y - 38), (x + 9, y - 38), (x + 9, y - 26)]; blank(q); stroke(q + q[:1], 1.3, wob=.2); stroke([(x - 12, y - 38), (x, y - 50), (x + 12, y - 38)], 1.4, wob=.2)
    for p in sorted(ring, key=lambda p: p[1]):
        if p[1] > cy: stake(p)
def crypt():
    cx, cy = P(235, -278); r = [(-46, 14), (-40, -14), (-26, -30), (-14, -46), (4, -52), (20, -40), (32, -24), (44, -8), (48, 14)]; blank([(cx + a, cy + b) for a, b in r]); stroke([(cx + a, cy + b) for a, b in r], 1.8, wob=.8)
    q = np.vstack([[(cx - 15, cy + 14)], ell(cx + 1, cy - 4, 16, 20, np.pi, 2 * np.pi, 14), [(cx + 17, cy + 14)]]); blank(q, 235); stroke(np.vstack([[(cx - 20, cy + 14)], ell(cx + 1, cy - 4, 21, 26, np.pi, 2 * np.pi, 14), [(cx + 22, cy + 14)]]), 1.6, wob=.4)
    for a, b, c, d in ((-34, 8, -24, -16), (-22, -28, -10, -34), (26, -22, 30, 8), (34, -4, 40, 12), (20, -34, 24, -14), (30, -18, 36, 4)): stroke([(cx + a, cy + b), (cx + c, cy + d)], 1.5, wob=.5)
def arena():
    cx, cy = P(360, 350)
    for k, r in enumerate((62, 53, 44, 35)): q = ell(cx, cy - 4 + k * 2.4, r, r * .56); (blank(q) if k == 0 else None); stroke(q, 1.7 if k in (0, 3) else 1.0, wob=.35, close=True)
    for a in np.linspace(0, 2 * np.pi, 27)[:-1]: stroke([(cx + np.cos(a) * 36, cy + 3 + np.sin(a) * 20), (cx + np.cos(a) * 61, cy - 4 + np.sin(a) * 34)], .85, wob=.2)
    dabs.append((ell(cx, cy + 3, 34, 19), (200, 170, 110), .6))
    for a in np.linspace(np.pi * 1.08, np.pi * 1.92, 7): x, y = cx + np.cos(a) * 62, cy - 4 + np.sin(a) * 34; q = [(x - 3.5, y + 3), (x - 3.5, y - 17), (x + 3.5, y - 17), (x + 3.5, y + 3)]; blank(q); stroke(q + q[:1], 1.2, wob=.2); stroke([(x + 1.6, y), (x + 1.6, y - 15)], 1.2, wob=.1)
def shrine():
    cx, cy = P(-310, -90); 
    for dx, s in ((-13, 26), (0, 36), (13, 24)): q = [(cx + dx - 5, cy), (cx + dx - 4, cy - s), (cx + dx + 4, cy - s), (cx + dx + 5, cy)]; blank(q); stroke(np.vstack([[(cx + dx - 5, cy)], ell(cx + dx, cy - s, 4.5, 5, np.pi, 2 * np.pi, 7), [(cx + dx + 5, cy)]]), 1.3, wob=.2); stroke([(cx + dx + 2.5, cy), (cx + dx + 2, cy - s)], 1.4, wob=.2)
def drowned(layer):
    """The old town under the lake: outlines only, broken by the waves."""
    global D; keepD = D; D = ImageDraw.Draw(layer); cx, cy = P(-6, 78)
    for x, y, w, hg, r in ((-92, 0, 15, 34, 2), (-66, -22, 12, 24, 1.8), (-34, -10, 17, 52, 2.2), (-8, 14, 13, 26, 1.5), (30, -14, 15, 38, 2), (58, 10, 12, 22, 1.8), (86, -8, 14, 30, 2)):
        x, y = cx + x, cy + y; stroke([(x - w / 2, y), (x - w / 2, y - hg), (x, y - hg - w * r), (x + w / 2, y - hg), (x + w / 2, y)], 1.2, wob=.3); stroke([(x - w / 2, y - hg), (x + w / 2, y - hg)], 1, wob=.2)
    for x, y in ((-78, 16), (-48, 12), (10, -8), (44, 20), (70, 24), (-20, 30)): x, y = cx + x, cy + y; stroke([(x - 11, y), (x - 11, y - 9), (x, y - 18), (x + 11, y - 9), (x + 11, y)], 1.1, wob=.3)
    by = cy + 66; q = np.array([(-26, 20), (-19, 13), (-15, -8), (-10, -22), (0, -27), (10, -22), (15, -8), (19, 13), (26, 20)]); stroke(q + (cx, by), 1.9, wob=.3); stroke(ell(cx, by + 20, 26, 5), 1.5, wob=.2, close=True); stroke([(cx - 17, by + 8), (cx + 17, by + 8)], 1, wob=.2); stroke(ell(cx, by - 30, 4, 4), 1.4, wob=.1, close=True)
    for r in (44, 60, 78, 98): 
        for a0, a1 in ((-.55, .55), (np.pi - .55, np.pi + .55)): stroke(ell(cx, by, r, r * .55, a0, a1, 22), 1.0, (.2, .2), .4)
    D = keepD
def roads():
    for r in L['roadPts']:
        q = np.array([P(*p) for p in r['pts']]); d = np.gradient(q, axis=0); d /= np.maximum(1e-6, np.hypot(*d.T))[:, None]; n = np.stack([-d[:, 1], d[:, 0]], 1); w = r['w'] * K * .82
        blank(np.vstack([q + n * w * 1.3, (q - n * w * 1.3)[::-1]])); dabs.append((np.vstack([q + n * w, (q - n * w)[::-1]]), (206, 176, 122), .75)); t = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(q, axis=0).T))]); L0 = t[-1]
        for s in (1, -1):
            e = q + n * w * s; a = 0.
            while a < L0:
                ln = rng.uniform(26, 60) if r['paved'] > .05 else 7; m = (t >= a) & (t <= a + ln)
                if m.sum() > 1: stroke(e[m], 1.25, (.6, .6), .25)
                a += ln + (rng.uniform(1.5, 4) if r['paved'] > .05 else 6)
def stream():
    q = np.array([P(x, z) for x, z, w in L['streamPts']]); w = np.array([max(1.4, p[2] * K * .5) for p in L['streamPts']]); d = np.gradient(q, axis=0); d /= np.maximum(1e-6, np.hypot(*d.T))[:, None]; n = np.stack([-d[:, 1], d[:, 0]], 1) * w[:, None]
    blank(np.vstack([q + n, (q - n)[::-1]])); dabs.append((np.vstack([q + n, (q - n)[::-1]]), (84, 132, 140), .9)); stroke(q + n, 1.3, (.4, 1), .3); stroke(q - n, 1.0, (.4, 1), .3); stroke(q, .7, (.3, 1), .4)
    x, y = P(-100, -262); [stroke([(x + o, y - 16), (x + o * 1.15, y + 12)], 1.0, (.7, .4), .4) for o in (-7, -4, -1, 2, 5, 8)]; stroke(ell(x, y + 13, 14, 5, .2, np.pi - .2), 1.1, wob=.6)

def border():
    """Neat line, scale of one hundred paces, wave guilloche between the lines, compass rose."""
    a, b = OFF - 6, S - OFF + 6; o = OFF * .30
    for d, w in ((0, 2.4), (5.5, 1), (OFF - o - 6, 1), (OFF - o, 2.6)): lo, hi = a - d, b + d; [stroke(s, w, (1, 1), .25) for s in ([(lo, lo), (hi, lo)], [(hi, lo), (hi, hi)], [(hi, hi), (lo, hi)], [(lo, hi), (lo, lo)])]
    mid = (OFF - o - 6 + 5.5) / 2; t = np.linspace(0, 1, 1600)
    for k in range(5):
        amp = mid * (.62 - k * .09); ph = k * .5; f = np.pi * 2 * 34; e = np.sin(np.pi * np.clip(t * 26, 0, .5)) * np.sin(np.pi * np.clip((1 - t) * 26, 0, .5)); w = np.sin(t * f + ph) * amp * e; ln = a + (b - a) * t
        for pts in (np.stack([ln, a - mid - 2.7 + w], 1), np.stack([ln, b + mid + 2.7 + w], 1), np.stack([a - mid - 2.7 + w, ln], 1), np.stack([b + mid + 2.7 + w, ln], 1)): stroke(pts, .95, (1, 1), .05)
    c = mid + 2.7
    for x, y in ((a - c, a - c), (b + c, a - c), (a - c, b + c), (b + c, b + c)): stroke(ell(x, y, c * .8, c * .8), 1.5, wob=.1, close=True); stroke(ell(x, y, c * .62, c * .62), .9, wob=.1, close=True); q = np.array([(-26, 20), (-19, 13), (-15, -8), (-10, -22), (0, -27), (10, -22), (15, -8), (19, 13), (26, 20), (-26, 20)]) * c * .017; stroke(q + (x, y), 2.0, wob=.05)
    cx, cy, R = OFF + 172, S - OFF - 176, 104; blank(ell(cx, cy, R * 1.06, R * 1.06)); dabs.append((ell(cx, cy, R * 1.02, R * 1.02), (222, 208, 172), .9))
    for r, w in ((R * .98, 1.8), (R * .92, .9), (R * .62, 1), (R * .30, 1)): stroke(ell(cx, cy, r, r), w, (1, 1), .2, close=True)
    for i in range(72): t = i * np.pi / 36; stroke([(cx + np.cos(t) * R * .92, cy + np.sin(t) * R * .92), (cx + np.cos(t) * R * (.86 if i % 6 else .80), cy + np.sin(t) * R * (.86 if i % 6 else .80))], .8, (1, 1), .05)
    for i, (ln, wd) in enumerate([(.60, .10)] * 8 + [(1.12, .15)] * 4):
        t = (i * np.pi / 4 + np.pi / 8) if i < 8 else (i - 8) * np.pi / 2; dx, dy = np.sin(t), -np.cos(t); nx, ny = -dy, dx; tip = (cx + dx * R * ln, cy + dy * R * ln); l_, r_ = [(cx + dx * R * .16 + s * nx * R * wd, cy + dy * R * .16 + s * ny * R * wd) for s in (-1, 1)]
        blank([(cx, cy), l_, tip, r_]); D.polygon([tuple(np.array(v) * SS) for v in ((cx, cy), r_, tip)], fill=230); stroke([(cx, cy), l_, tip, r_, (cx, cy)], 1.1, (1, 1), .1)
    x, y = cx, cy - R * 1.22; blank(ell(x, y, 12, 14)); q = np.array([(-26, 20), (-19, 13), (-15, -8), (-10, -22), (0, -27), (10, -22), (15, -8), (19, 13), (26, 20), (-26, 20)]) * .62; D.polygon([tuple((v + (x, y)) * SS) for v in q], fill=240)

def paint():
    print('ink', flush=True); hachures(); print('hachures', flush=True); stream(); roads(); print('trees', forest(), flush=True)
    scaled(*P(235, -270), 1.35, crypt); castle(); scaled(*P(-310, -84), 1.5, shrine); scaled(*P(290, -26), 1.32, ruins); village(); scaled(*P(190, 270), 1.18, camp); scaled(*P(360, 352), 1.28, arena)
    x, y = P(92, 118); [tree(x + a, y + b, 22, 'pine') for a, b in ((-9, -2), (8, -4), (0, 6))]
    low = Image.new('L', (I, I), 0); drowned(low); border()
    small = lambda im: np.asarray(im.resize((S, S), Image.LANCZOS), np.float32) / 255
    A, sunk = small(ink), small(low); print('washes', flush=True)
    dw = distance_transform_edt(water); shore = shoreline(); lines = np.zeros_like(h)                         # waterlining: engraved echoes of the shore
    wob = (nz(60, 5) - .5) * 5
    d, gap = 5.0, 5.0
    for k in range(17): lines = np.maximum(lines, np.clip(1.1 - np.abs(dw + wob * min(1, k / 4) - d), 0, 1) * (.95 - k * .045) * (nz(34, 60 + k, 2) > .30 + k * .012)); d += gap; gap *= 1.13
    lines *= water
    A = np.maximum(A, np.maximum(shore * .95, lines * .62)); gou = np.clip(sunk * (.62 + .38 * (np.sin(yy * 1.05 + wob) > -.2)), 0, 1) * water; A = np.where(water, A, np.maximum(A, sunk))
    # ---- washes
    pap = np.asarray(Image.open(f'{OUT}/paper.webp').convert('RGB').resize((S, S), Image.LANCZOS), np.float32) / 255
    fine, mid_, big = nz(3, 71, 2), nz(46, 72), nz(300, 73); col = np.ones((S, S, 3), np.float32)
    def wash(mask, rgb, k, edge=.35, soft=3):
        """Pigment pools at the rim of a wet area and settles in the grain of the paper."""
        nonlocal col
        m = gaussian_filter(mask.astype(np.float32), soft); m = E.smooth(.35, .65, m + (mid_ - .5) * .55) ; rim = np.clip(m - gaussian_filter(m, 9), 0, 1) * 2; t = m * (.62 + .45 * big + .35 * (fine - .5)) + rim * edge
        col *= 1 - (np.clip(t * k, 0, 1))[..., None] * (1 - np.array(rgb, np.float32) / 255)
    hill = E.smooth(38, 95, h + (big - .5) * 40) * inside; high = E.smooth(110, 210, h + (mid_ - .5) * 40) * inside; low_ = (E.smooth(62, 30, h + (big - .5) * 26) * (h > 0)) * inside
    wash(water, (92, 146, 150), .95, .8, 1.2); wash(water & (dw > 60), (70, 120, 132), .42, .1, 26); wash(water & (dw < 16), (60, 104, 112), .5, .1, 5)
    wash(inside & (h > 0), (214, 196, 150), .42, .2, 3); wash(low_ > .5, (178, 182, 120), .5, .22, 8); wash((woods > .3), (128, 148, 92), .72, .4, 5); wash((pine > .34) & (woods < .4), (128, 152, 124), .55, .35, 5); wash(hill > .5, (178, 150, 120), .55, .28, 9); wash(high > .5, (150, 142, 146), .5, .3, 8)
    gzS, gxS = np.gradient(gaussian_filter(grid(H), 5)); sh = np.clip((gxS * .62 + gzS * .78) * -.0 + (gxS * -.62 + gzS * -.78) * .55 * K, 0, 1) * (h > 0) * inside
    sh = gaussian_filter(np.clip((-(gxS * -.62 + gzS * -.78)) * .5 * K, 0, 1), 2) * (h > .5) * inside; col *= 1 - (sh * .62)[..., None] * (1 - np.array((104, 96, 112)) / 255.)
    lay = Image.new('L', (S, S), 0)
    for poly, rgb, k in dabs:
        p = np.asarray(poly, float); x0, y0 = np.floor(p.min(0) - 6).astype(int); x1, y1 = np.ceil(p.max(0) + 6).astype(int); x0, y0, x1, y1 = max(0, x0), max(0, y0), min(S, x1), min(S, y1)
        if x1 <= x0 or y1 <= y0: continue
        t = Image.new('L', ((x1 - x0) * 2, (y1 - y0) * 2), 0); ImageDraw.Draw(t).polygon([((a - x0) * 2, (b - y0) * 2) for a, b in p], fill=255); m = gaussian_filter(np.asarray(t.resize((x1 - x0, y1 - y0), Image.BOX), np.float32) / 255, .9); m = m * (.75 + .5 * mid_[y0:y1, x0:x1]) * k
        col[y0:y1, x0:x1] *= 1 - np.clip(m, 0, 1)[..., None] * (1 - np.array(rgb, np.float32) / 255)
    rx, ry = OFF + 172, S - OFF - 176; ro = E.smooth(112, 106, np.hypot(xx - rx, yy - ry)); col = col * (1 - ro[..., None]) + ro[..., None] * np.array((1.0, .97, .90))
    out = ~inside; fade = E.smooth(0, 3, np.minimum(np.minimum(U, 1024 - U), np.minimum(V, 1024 - V))); col = 1 - (1 - col) * fade[..., None]
    img = pap * 1.07 * col; g = np.clip(A * (.86 + .3 * (fine - .3)), 0, 1)[..., None]; img = img * (1 - g) + np.array((38, 36, 32)) / 255. * g; img = img * (1 - gou[..., None] * .62) + np.array((214, 228, 214)) / 255. * gou[..., None] * .62
    Image.fromarray(np.clip(img * 255, 0, 255).astype('uint8')).save(f'{OUT}/map.webp', quality=80, method=6)
    # ---- night version: the land only, silver ink on dark ground
    a0, a1 = int(OFF), int(S - OFF); c = lambda X: X[a0:a1, a0:a1]
    base = np.array((13, 27, 29)) + (hill * 9 + woods * 5)[..., None] * np.array((1, 1.1, 1)); base = np.where(water[..., None], np.array((22, 62, 70)) - np.clip(dw / 90, 0, 1)[..., None] * np.array((10, 26, 26)), base); g = np.clip(A, 0, 1)[..., None] * np.where(water, .42, .62)[..., None]
    nt = base * (1 - g) + np.array((186, 203, 192)) * g; R = grid(np.fromfile(f'{SRC}/road.f32', np.float32).reshape(N, N)); nt = nt + (R < 0)[..., None] * inside[..., None] * np.array((70, 62, 40)) * (1 - g)
    Image.fromarray(np.clip(c(nt), 0, 255).astype('uint8')).resize((1024, 1024), Image.LANCZOS).save(f'{OUT}/map-night.webp', quality=80, method=6)
paint()
