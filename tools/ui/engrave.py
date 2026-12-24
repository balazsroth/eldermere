"""
Banknote style line engraving: tone becomes line thickness, form becomes line curvature.
Generates every raster ornament of the interface:  python engrave.py <out dir>
"""
import sys, numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, zoom
OUT = sys.argv[1] if len(sys.argv) > 1 else '.'
rng = np.random.default_rng(1186)
def smooth(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def noise(h, w, cell, oct=4, seed=0, ax=1.0):
    """Tileable-looking value noise, 0..1; ax stretches it horizontally."""
    r = np.random.default_rng(seed); o = np.zeros((h, w), np.float32); amp, tot = 1, 0
    for i in range(oct):
        c = max(2, cell / 2 ** i); gh, gw = int(h / c) + 3, int(w / (c * ax)) + 3
        g = r.random((gh, gw)).astype(np.float32)
        z = zoom(g, (h / (gh - 3) if gh > 3 else h, w / (gw - 3) if gw > 3 else w), order=3)[:h, :w]
        z = z if z.shape == (h, w) else np.pad(z, ((0, h - z.shape[0]), (0, w - z.shape[1])), mode='edge')
        o += z * amp; tot += amp; amp *= .5
    return o / tot
def lines(phase, tone, aa=.9, minw=.04):
    """phase counts lines; tone 0..1 is ink coverage. Returns anti-aliased coverage."""
    gy, gx = np.gradient(phase); g = np.hypot(gx, gy) + 1e-6          # lines per pixel
    d = np.abs(phase - np.round(phase)); half = np.clip(tone, 0, 1) * .5
    cov = np.clip((half - d) / g / aa + .5, 0, 1)
    fade = smooth(.62, .4, g)                                          # too dense: fall back to flat tone
    return np.where(tone < minw, 0, cov * fade + np.clip(tone, 0, 1) * (1 - fade))
def save_alpha(a, name, q=90):
    a8 = (np.clip(a, 0, 1) * 255).astype('uint8'); rgba = np.dstack([np.full_like(a8, 255)] * 3 + [a8])
    Image.fromarray(rgba, 'RGBA').save(f'{OUT}/{name}.webp', quality=q, alpha_quality=88, method=6)

def doll(H=1500):
    """The cloaked traveller behind the equipment slots: no race, no class, no face."""
    ss = 2; h = H * ss; w = int(h * .56); yy, xx = np.mgrid[0:h, 0:w].astype(np.float32) / h
    x = xx - .28; y = yy
    def curve(pts, t): a = np.array(pts, np.float32); return np.interp(t, a[:, 0], a[:, 1]).astype(np.float32)
    sm = lambda a, s: gaussian_filter(a, s * ss)
    prof = lambda pts: gaussian_filter(curve(pts, y[:, 0]), (7 * ss,))[:, None]
    tone = np.zeros((h, w), np.float32); mask = np.zeros((h, w), bool); z = np.zeros((h, w), np.float32)
    L = np.array([-.55, -.42, .72]); L /= np.linalg.norm(L)
    def lay(m, zz, gain=1.0, base=.10):                                # one solid over the last: lit by its own relief
        nonlocal tone, mask, z
        gy, gx = np.gradient(sm(zz, 1.4)); n = np.dstack([-gx * h, -gy * h, np.ones_like(gx)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
        d = np.clip(n @ L, 0, 1); t = base + gain * (.72 * d ** 1.25 + .3 * np.clip(n @ (L + [0, 0, 1]) / 1.72, 0, 1) ** 22)
        edge = sm(m.astype(np.float32), 5)                             # contact shadow on whatever lies behind
        tone = np.where(m, t, tone * (1 - .75 * edge)); z = np.where(m, zz, z); mask |= m
    def tube(cx, r, m=None, flat=.8): q = (x - cx) / np.maximum(r, 1e-4); inn = np.abs(q) < 1; return (inn if m is None else inn & m), flat * r * np.sqrt(np.clip(1 - q * q, 0, 1))
    # back of the cloak
    r = prof([(0, .1), (.25, .12), (.5, .165), (.93, .205), (1, .21)]); hem = .948 + .008 * np.sin(x * 60); m, zz = tube(0, r, (y > .22) & (y < hem)); lay(m, zz * .3, .32, .05)
    # legs and boots
    for sx in (-1, 1):
        cx = sx * prof([(.5, .036), (.75, .042), (1, .05)]); r = prof([(.5, .043), (.62, .038), (.72, .029), (.76, .033), (.86, .03), (.93, .024), (1, .024)])
        m, zz = tube(cx, r, (y > .52) & (y < .955)); lay(m, zz + .004 * np.sin(y * 210 + x * 50) * (y > .76) * (y < .80), .55, .06)
        fx = (x - sx * .058) / .036; fy = (y - .957) / .021; e = fx ** 2 + fy ** 2; lay((e < 1) & (y < .974), .03 * np.sqrt(np.clip(1 - e, 0, 1)), .85)
    # tunic with a belt
    r = prof([(.2, .085), (.3, .088), (.43, .07), (.47, .07), (.55, .085), (.66, .102), (1, .11)]); hemt = .665 + .006 * np.cos(x * 90)
    m, zz = tube(0, r, (y > .2) & (y < hemt)); k = smooth(.46, .62, y); lay(m, zz + .0065 * k * np.sin(x * 210 + 2 * np.sin(y * 14)) + .003 * (1 - k) * np.sin((y * 95 + np.abs(x) * 60)), .78)
    m, zz = tube(0, prof([(0, .075), (.5, .076), (1, .076)]), (y > .438) & (y < .462)); lay(m, zz + .008, 1.0, .16)
    q = np.maximum(np.abs(x) / .017, np.abs(y - .45) / .0155); lay(q < 1, .075 + .014 * smooth(1, .75, q) - .02 * (q < .5), 1.1, .2)
    # cloak front: two falls of cloth from the clasp, opening towards the ground
    r = prof([(.17, .055), (.205, .098), (.235, .134), (.29, .152), (.4, .163), (.6, .186), (.93, .222), (1, .228)]); gap = prof([(.2, .0), (.24, .006), (.34, .03), (.5, .062), (.7, .088), (.95, .118), (1, .12)])
    hem = .945 + .011 * np.sin(x * 48 + 1) + .02 * (np.abs(x) - .12); f = (np.abs(x) - gap) / np.maximum(r - gap, 1e-3)
    deep = smooth(.24, .6, y); folds = .0125 * deep * np.sin(f * 17 + 1.6 * np.sin(y * 5.2) + 1.1 * np.sign(x)) + .005 * deep * np.sin(f * 37 + 4 * y)
    roll = .012 * np.exp(-(f / .06) ** 2)                              # rolled edge of the cloth
    m, zz = tube(0, r, (np.abs(x) > gap) & (y > .17) & (y < hem)); lay(m, zz * .95 + folds + roll + .02, .92)
    # mantle over the shoulders
    r = prof([(.15, .05), (.185, .088), (.215, .127), (.25, .147), (.31, .158), (1, .16)]); hem = .302 - .45 * x ** 2 * 4 + .006 * np.sin(x * 95)
    m, zz = tube(0, r, (y > .152) & (y < hem)); lay(m, zz + .04 + .0045 * smooth(.2, .3, y) * np.sin(np.arcsin(np.clip(x / r, -1, 1)) * 17), .95, .12)
    # hood: a peaked shell falling onto the shoulders, and the dark inside
    r = prof([(0, 0), (.014, .004), (.03, .026), (.055, .046), (.09, .061), (.13, .066), (.165, .073), (.19, .09), (.21, .105), (1, .11)]); hem = .205 - 1.5 * x ** 2 + .003 * np.sin(x * 120)
    m, zz = tube(.004 * smooth(.06, .0, y), r, (y > .012) & (y < hem), 1.0); fold = .0035 * np.sin(np.sqrt((x / .9) ** 2 + (y - .2) ** 2) * 230) * smooth(.02, .06, np.abs(x)) + .003 * smooth(.15, .2, y) * np.sin(x * 150)
    lay(m, zz + .05 + fold, .88, .10)
    ro = prof([(0, .0), (.045, .0), (.06, .016), (.085, .034), (.115, .041), (.145, .036), (.17, .02), (.182, .0), (1, 0)]); o = np.abs(x) / np.maximum(ro, 1e-4); inside = (o < 1) & (ro > 1e-3)
    d = sm(inside.astype(np.float32), 3); lip = np.clip(4 * d * (1 - d), 0, 1) * ~inside; tone = np.maximum(np.where(inside, 0, tone), lip * np.clip(.62 - 4 * x, .2, .95))
    # bell clasp
    q = np.hypot(x, y - .213) / .0155; m = q < 1; tone = np.where(m, .25 + .7 * np.sqrt(np.clip(1 - q * q, 0, 1)) * np.clip(.7 - 22 * x - 22 * (y - .213), .15, 1), tone); mask |= m
    tone *= .92 + .16 * noise(h, w, 40 * ss, 3, 11)
    phase = (y + .34 * z) * 178; tone = np.where(tone > 0, np.clip(tone, .05, 1) ** 1.18 * .93, 0); ink = lines(phase, tone, minw=.02) * mask
    ph2 = (y * .55 - x + .3 * z) * 150; ink = np.maximum(ink, lines(ph2, np.full_like(tone, .2)) * mask * smooth(.30, .14, tone) * smooth(.035, .08, tone) * .7)
    a = sm(mask.astype(np.float32), .6); rim = np.clip(np.hypot(*np.gradient(a)) * 3.2, 0, 1); ink = np.maximum(ink, rim * .55 * ~inside)
    gy = np.arange(12); ground = np.zeros_like(ink)
    for i in gy: yy0 = .966 + i * .0034; half = .25 * (1 - (i / 12) ** 1.5); ground = np.maximum(ground, smooth(.0011, .0004, np.abs(y - yy0 - .0012 * np.sin(x * 70 + i))) * smooth(half, half * .3, np.abs(x)) * .6)
    ink = np.where(mask & (y < .972), ink, np.maximum(ink * (y < .98), ground))
    im = np.asarray(Image.fromarray((np.clip(ink, 0, 1) * 255).astype('uint8')).resize((w // ss, H), Image.LANCZOS)) / 255.
    save_alpha(im, 'doll')

def bell(S=1200):
    """A cast bell as a surface of revolution, lit from the upper left."""
    ss = 2; N = S * ss; yy, xx = np.mgrid[0:N, 0:N].astype(np.float32) / N
    x = (xx - .5) * 2; y = yy * 2 - 1                                  # -1 top, 1 bottom
    top, bot = -.62, .70; k = .17                                      # ellipse flattening
    def radius(t):                                                     # t 0 crown .. 1 lip
        t = np.clip(t, 0, 1)
        waist = .33 + .16 * t ** 1.4 + .24 * smooth(.62, 1, t) ** 1.5
        shoulder = np.sqrt(np.clip(1 - (1 - np.clip(t / .2, 0, 1)) ** 2.3, 0, 1))
        return waist * (.35 + .65 * shoulder)
    t = (y - top) / (bot - top)
    for _ in range(14):                                                # solve y = y0(t) + k r(t) cos(theta)
        r = radius(t); c = np.sqrt(np.clip(1 - (x / np.maximum(r, 1e-4)) ** 2, 0, 1)); t = (y - k * r * c - top) / (bot - top)
    r = radius(t); inside = (np.abs(x) < r) & (t > 0) & (t < 1)
    s = np.clip(x / np.maximum(r, 1e-4), -1, 1); c = np.sqrt(1 - s * s)
    dt = 1e-3; slope = (radius(t + dt) - radius(t - dt)) / (2 * dt * (bot - top))
    n = np.stack([s, -(-slope), c], -1); n[..., 1] = -slope * -1; n /= np.linalg.norm(n, axis=-1, keepdims=True)
    L = np.array([-.55, -.45, .7]); L /= np.linalg.norm(L); H = L + np.array([0, 0, 1]); H /= np.linalg.norm(H)
    dif = np.clip(n @ L, 0, 1); spec = np.clip(n @ H, 0, 1) ** 26; rim = smooth(.75, 1, np.abs(s)) * (s > 0) * .28
    tone = .16 + .62 * dif + .6 * spec + rim
    bands = np.zeros_like(t)                                           # cast rings
    for b, w in ((.215, .006), (.25, .003), (.63, .005), (.66, .003), (.895, .007), (.93, .003)): bands = np.maximum(bands, smooth(w * 2.2, w, np.abs(t - b)))
    dark = np.zeros_like(t)
    for b, w in ((.232, .008), (.646, .008), (.912, .009)): dark = np.maximum(dark, smooth(w * 2, w, np.abs(t - b)))
    ang = np.arctan2(s, c)
    frieze = (t > .27) & (t < .36); u = ang / np.pi * 11                     # running waves under the shoulder
    f = (u % 1); crest = .75 * np.sin(np.pi * f ** 1.7) - .1; wv = np.abs(-(t - .322) / .04 - crest + .35); wave = smooth(.30, .14, wv) * frieze
    tone = tone * (1 - .75 * dark) + .5 * bands * (.35 + dif) + .45 * wave * (.35 + dif) - .12 * frieze * (1 - wave)
    tone *= .9 + .2 * noise(N, N, 60 * ss, 3, 5)
    phase = t * 92
    ink = lines(phase, np.clip(tone, .05, .97)) * inside
    # crosshatch in the shadow
    ph2 = (ang * 30 + t * 34); ink = np.maximum(ink, lines(ph2, np.full_like(t, .22)) * inside * smooth(.34, .1, tone) * .8)
    # mouth: the inner ellipse and the clapper
    ry = bot; rl = float(radius(np.float32(1.0))); e = (x / rl) ** 2 + ((y - ry) / (k * rl)) ** 2
    mouth = (e < 1) & ~inside & (y > ry - .02)
    lip = smooth(.05, .02, np.abs(np.sqrt(e) - 1)) * (y > ry) ; ink = np.where(inside, ink, np.maximum(ink, lip * .0))
    # canons: the hanging loops, as shaded tori
    crown = np.zeros_like(x)
    for cx, w, hgt, dim in ((-.13, .085, .125, .7), (.13, .085, .125, .5), (0, .10, .20, 1)):
        ey = top + .05; q = np.hypot((x - cx) / w, (y - ey) / hgt); th = np.clip((q - .78) / .22, -1, 1)
        ring = (np.abs(q - .78) < .22) & (y < ey + .02); nx = th * (x - cx) / w - 0; ny = th * (y - ey) / hgt
        sh = np.clip(.55 - .5 * nx - .45 * ny - .25 * (x - cx) / w, .06, .95) * dim + .04
        crown = np.where(ring, lines(q * 13, np.clip(sh, .08, .95)), crown)
    head = (np.abs(x) < .20) & (y > top - .012) & (y < top + .06); crown = np.where(head & ~inside, lines(y * 62 + 6 * x * x, np.clip(.6 - x * 2.2, .1, .9)), crown)
    ink = np.where(inside, ink, np.maximum(ink, crown))
    # clapper
    q = np.hypot(x, (y - (ry + .115)) * 1.0) / .075; ball = q < 1; sh = np.clip(.8 - x / .075 * .5 - (y - ry - .115) / .075 * .35, .1, 1)
    rod = (np.abs(x) < .018) & (y > ry + .0) & (y < ry + .06)
    ink = np.where(ball, lines(y * 58 + 3 * x * x / .01, sh), np.where(rod & ~inside, .8, ink))
    a = ink.reshape(S, ss, S, ss).mean((1, 3)); save_alpha(a, 'bell'); return a

def mere(W=2560, H=1440):
    """Night lake engraving, the backdrop of screens without a 3D scene."""
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32); hz = H * .40
    x = (xx - W * .5) / H; v = np.clip((yy - hz) / (H - hz), 0, 1)
    z = 1 / (v * .96 + .04)                                            # depth, 25 .. 1
    sky = yy < hz
    # water: lines get closer toward the horizon; swell bends them
    swell = noise(H, W, 260, 4, 2, 2.6) - .5; chop = noise(H, W, 60, 3, 3, 4) - .5
    rows = 74 * (1 - (1 - v) ** 1.75) ; rows = 96 * v ** .72
    bell_x = x - .0; rip = np.sin(np.hypot(bell_x * 1.0, (v - .33) * 1.25) * 95) * np.exp(-np.hypot(bell_x, (v - .33) * 1.4) * 4.2)
    phase = rows + swell * 7.5 * v ** .35 + chop * 2.2 * v ** .5 + rip * 1.05 * v ** .4
    moon = np.exp(-((x) / (.05 + .22 * v)) ** 2); glit = smooth(.42, .72, noise(H, W, 26, 3, 7, 5))
    tone = .10 + .16 * (swell + .5) + moon * (.18 + .5 * glit) * (1 - .55 * v) + .10 * np.clip(rip, 0, 1)
    tone *= .55 + .45 * smooth(1.15, .1, np.abs(x)) ; water = lines(phase, np.clip(tone, .05, .8))
    # sky: fine horizontal ruling, brighter round the moon, clouds as breaks
    mx, my = 0, H * .165; d = np.hypot(xx - W * .5, yy - my) / H
    cl = noise(H, W, 300, 5, 11, 3.2); sph = yy / 7.2 + (cl - .5) * 9
    st = .075 + .28 * np.exp(-d * 5.2) + .16 * smooth(.5, .75, cl) * np.exp(-d * 2.2); st *= .55 + .45 * smooth(0, H * .2, yy)
    skyi = lines(sph, np.clip(st, .036, .8), minw=.03)
    disc = d < .052; crater = noise(H, W, 46, 4, 21); mt = np.clip(.98 - .55 * smooth(.45, .75, crater) - .3 * smooth(-.02, .05, (xx - W * .5) / H + (yy - my) / H * .6), .2, 1)
    skyi = np.where(disc, lines(yy / 4.2, mt), skyi * smooth(.054, .064, d))
    # far shore with the castle cliff and drowned spires
    X = x[0]; n1 = noise(8, W, 700, 4, 51)[0] if False else np.interp(np.arange(W), np.linspace(0, W, 14), rng.random(14))
    n1 = gaussian_filter(n1, 70); n2 = gaussian_filter(np.interp(np.arange(W), np.linspace(0, W, 60), rng.random(60)), 9)
    trees = np.zeros(W, np.float32)
    for i in range(520):
        c = rng.integers(0, W); hh = rng.uniform(5, 15); w = hh * rng.uniform(.28, .42); d0 = np.abs(np.arange(W) - c); trees = np.maximum(trees, hh * np.clip(1 - d0 / w, 0, 1))
    def ridge(h, seed_n): return hz - h * H
    far = .018 + .17 * smooth(.22, 1.0, np.abs(X)) * (.6 + .7 * n1); near = .006 + .085 * smooth(.38, 1.0, np.abs(X)) * (.7 + .6 * n2)
    ft = hz - far * H; m = (yy > ft) & sky
    skyi = np.where(m, lines((yy - ft) / 6.5 + .4 * n2 * 6, np.clip(.20 - .0022 * (yy - ft), .05, .3) * smooth(-.2, .1, d - .0) ), skyi)
    def tower(cx, w, h, base, lit=.5):
        nonlocal skyi
        X0 = W * (.5 + cx); dx = np.abs(xx - X0); bt = hz - base
        body = (dx < w) & (yy > bt - h) & (yy < bt); roof = (yy <= bt - h) & (yy > bt - h - w * 3.4) & (dx < w * 1.35 * (yy - (bt - h - w * 3.4)) / (w * 3.4))
        t = np.where(xx < X0 - w * .1, lit, .10); skyi = np.where(body, lines(yy / 4.4, t), np.where(roof, lines(yy / 3.6, t * .75), skyi))
    cb = float(far[int(W * .845)] * H) - 10                              # the castle on its cliff
    for a in ((.300, 8, 40), (.318, 14, 62), (.336, 22, 30), (.356, 11, 92), (.374, 9, 54), (.392, 6, 34)): tower(a[0], a[1], a[2], cb * .86)
    for a in ((-.150, 7, 26), (-.137, 4, 12), (.108, 5, 15), (.121, 8, 34)): tower(a[0], a[1], a[2], 0, .42)   # drowned spires
    nt = hz - near * H - trees * (.35 + .9 * smooth(.25, .7, np.abs(X))); m = (yy > nt) & sky
    skyi = np.where(m, lines(xx / 7 + yy / 16, np.full_like(yy, .05), minw=.03), skyi)
    a = np.where(sky, skyi, water); a *= .35 + .65 * smooth(1.25, .25, np.hypot(x * .95, (yy - H * .42) / H * 1.1))
    lo, mid, hi = np.array([6, 13, 15.]), np.array([12, 28, 31.]), np.array([171, 190, 178.])
    g = np.exp(-d * 2.4)[..., None]; base = lo + (mid - lo) * np.clip(g * 1.3 + .25 * smooth(H, hz, yy)[..., None], 0, 1)
    img = base + (hi - base) * (a[..., None] * .62) + (noise(H, W, 3, 1, 9)[..., None] - .5) * 3
    Image.fromarray(np.clip(img, 0, 255).astype('uint8')).save(f'{OUT}/mere.webp', quality=80, method=6)

def paper(W=1800, H=1200, name='paper', base=(214, 203, 176)):
    fib = noise(H, W, 5, 2, 31, 3) * .5 + noise(H, W, 5, 2, 32, .4) * .5; blot = noise(H, W, 420, 5, 33); mott = noise(H, W, 70, 4, 34)
    tide = noise(H, W, 520, 5, 35); edge = np.abs(tide - .56); ring = smooth(.018, .0, edge) * .55 + smooth(.06, 0, edge) * .25 * (tide > .56)   # dried waterline
    yy, xx = np.mgrid[0:H, 0:W]; e = np.minimum(np.minimum(xx, W - xx), np.minimum(yy, H - yy)) / 260.
    v = 1 + (fib - .5) * .10 + (blot - .5) * .20 + (mott - .5) * .09 - ring * .11 - .17 * np.exp(-e * 2.6)
    img = np.array(base) * v[..., None]; img *= 1 + (blot - .5)[..., None] * np.array([.02, 0, -.09]); img -= (ring * np.array([4, 5, 9])[:, None, None]).transpose(1, 2, 0)
    Image.fromarray(np.clip(img, 0, 255).astype('uint8')).save(f'{OUT}/{name}.webp', quality=78, method=6)

def slate(S=768):
    """Wet slate, tileable, very quiet: the ground of every panel."""
    def tile(cell, o, s):
        n = noise(S * 2, S * 2, cell, o, s)[:S + 128, :S + 128]; w = np.ones(S + 128); r = np.linspace(0, 1, 128); a = n[:S, :S].copy()
        a[:, :128] = n[:S, :128] * r + n[:S, S:S + 128] * (1 - r); b = n[S:S + 128, :S].copy(); b[:, :128] = n[S:S + 128, :128] * r + n[S:S + 128, S:S + 128] * (1 - r)
        a[:128] = a[:128] * r[:, None] + b * (1 - r[:, None]); return a
    v = (tile(200, 5, 41) - .5) * 1.0 + (tile(9, 2, 42) - .5) * .35; g = np.gradient(tile(40, 4, 43))[0] * 9
    t = np.clip(.5 + v * .55 + g, 0, 1)[..., None]; img = np.array([9, 18, 20]) * (1 - t) + np.array([20, 35, 37]) * t
    Image.fromarray(img.astype('uint8')).save(f'{OUT}/slate.webp', quality=82, method=6)
if __name__ == '__main__':
    todo = sys.argv[2:] or ['bell', 'mere', 'paper', 'slate', 'doll']
    for n in todo: globals()[n](); print(n, flush=True)
