"""Shared painting recipes."""
import numpy as np
from scipy.ndimage import gaussian_filter
from texkit import ss, band, interlace, scroll, runes, greek, diamonds, fbm

GOLD = (.83, .62, .30); STEEL = (.56, .57, .58); BRONZE = (.55, .38, .22); DARKSTEEL = (.23, .23, .25); SILVER = (.74, .74, .72)


def edges(c, closed=True):
    """Distances to the four borders in metres: top, bottom, left, right"""
    return c.y, c.H - c.y, c.x, c.W - c.x


def cloth(c, fabric='Fabric066', dye='A', scale=1., tint=None, bump=.7, rough=.88, contrast=.55, shade=.05, wrinkle=.0005, gain=1., desat=None):
    c.fill(fabric, scale=scale, dye=dye, tint=tint, bump=bump, rough=rough, contrast=contrast, gain=gain, desat=desat)
    c.shade(1 + shade * c.noise(.12, 4, 'sh')); c.lift(wrinkle * c.noise(.07, 2, 'wr'))


def leather(c, name='Leather033A', tint=None, scale=1., mask=1., rough=None, bump=.8, dye=None, wear=.35, gain=1., contrast=1., crease=.0008):
    c.fill(name, mask, scale=scale, tint=tint, rough=rough, bump=bump, dye=dye, gain=gain, contrast=contrast); c.shade(1 + .13 * c.noise(.09, 5, 'ls'), mask); c.lift(crease * c.noise(.035, 4, 'cr'), mask)


def leather_edge(c, d, width=.012, light=1.35, stitch=True, along=None, color=(.52, .43, .30), mask=1., pitch=.0075):
    """Burnished edge with a stitch line"""
    c.lift(.0011 * ss(0, .003, d) * 1., mask); c.shade(light, (1 - ss(.0005, .0035, d)) * mask * .8); c.lift(-.0005, np.exp(-((d - width * .55) / .0015) ** 2) * mask)
    if stitch: c.stitch(d, width, along if along is not None else c.x, pitch=pitch, color=color, mask=mask)


def rivet(c, x, y, r=.005, col=STEEL, metal=1., rough=.35, h=.0025):
    """Domed stud at metres (x, y); arrays allowed"""
    for xx, yy in zip(np.atleast_1d(x), np.atleast_1d(y)):
        for wrap in (0, c.W, -c.W):
            X = xx + wrap
            if X < -r * 2 or X > c.W + r * 2: continue
            x0, x1 = max(0, int((X - r * 2) / c.px)), min(c.w, int((X + r * 2) / c.px) + 2); y0, y1 = max(0, int((yy - r * 2) / c.py)), min(c.h, int((yy + r * 2) / c.py) + 2)
            if x1 <= x0 or y1 <= y0: continue
            s = (slice(y0, y1), slice(x0, x1)); d = np.hypot(c.x[s] - X, c.y[s] - yy); k = 1 - ss(r * .85, r * 1.05, d); K = k[..., None]
            c.height[s] = c.height[s] * (1 - k) + k * (c.height[s] + h * np.sqrt(np.clip(1 - (d / r) ** 2, 0, 1))) - .0006 * np.exp(-((d - r * 1.15) / (r * .2)) ** 2)
            c.col[s] = c.col[s] * (1 - K) + np.asarray(col) * K; c.metal[s] = c.metal[s] * (1 - k) + metal * k; c.rough[s] = c.rough[s] * (1 - k) + rough * k; c.dA[s] *= 1 - k; c.dB[s] *= 1 - k; c.sx[s] *= 1 - k; c.sy[s] *= 1 - k
            sh = np.exp(-((d - r * 1.25) / (r * .35)) ** 2); c.col[s] *= (1 - .45 * sh)[..., None]


def steel(c, name='Metal055A', tint=STEEL, rough=.38, mask=1., scratches=.5, dents=.0009, scale=1., grime=1.):
    c.fill(name, mask, tint=tint, metal=1., rough=rough, bump=.5, scale=scale); c.lift(dents * c.noise(.07, 3, 'dent'), mask); c.shade(1 + .10 * c.noise(.05, 5, 'st'), mask)
    if scratches:
        n = c.noise(.02, 3, 'scr', aniso=(.06, 1.)); k = ss(1.2, 2.0, n) * scratches; c.rough = np.clip(c.rough + .18 * k * mask, 0, 1); c.shade(1.18, k * mask)
    gr = ss(.2, 1.6, c.noise(.09, 5, 'grime')) * np.asarray(mask) * grime; c.rough = np.clip(c.rough + .16 * gr, 0, 1); c.shade(.78, gr)


def plate_edge(c, d, width=.012, tint=GOLD, mask=1., roll=.002, name='Metal048C'):
    """Rolled brass or steel border"""
    k = (1 - ss(width * .92, width, d)) * mask; c.fill(name, k, tint=tint, metal=1., rough=.34, bump=.5); c.lift(roll * np.sqrt(np.clip(1 - ((d / width - .5) * 2) ** 2, 0, 1)), k); c.lift(-.001, np.exp(-((d - width * 1.15) / .0014) ** 2) * mask); c.shade(.55, np.exp(-((d - width * 1.15) / .0018) ** 2) * mask)


def mail(c, scale=1., tint=(.42, .42, .43), mask=1., name='Chainmail002'):
    c.fill(name, mask, scale=scale, tint=tint, metal=.95, rough=.42, bump=1.1); c.shade(1 + .15 * c.noise(.08, 4, 'ml'), mask)


def finish(c, wear=.4, cav=.6):
    c.cavity(cav); c.edge_wear(wear)
