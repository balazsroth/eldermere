"""Painting functions shared by the outfits. Each returns a function (canvas) -> None."""
import numpy as np
import paints as pt, texkit as tk
from texkit import ss, band, interlace, scroll, runes, greek, diamonds


def sole(c): pt.leather(c, 'Leather026', tint=(.09, .07, .055), rough=.8); c.shade(.7, ss(.5, .6, c.v)); c.lift(.001 * (np.sin(c.x / .004 * 2 * np.pi) > 0) * ss(.25, .3, c.v) * (1 - ss(.55, .6, c.v)))


def boot(tint=(.16, .10, .065), name='Leather033A', straps=2, trim=None, cuff=.05):
    def f(c):
        pt.leather(c, name, tint=tint, rough=.62, crease=.0016); v = c.v; u = c.u; ankle = .50
        c.lift(.0022 * np.sin(c.y / .013 * 2 * np.pi + 2 * c.noise(.05, 2, 'a')) * np.exp(-((v - ankle) / .09) ** 2)); c.shade(.8, np.exp(-((v - ankle) / .05) ** 2) * .6)
        pt.leather_edge(c, c.y, .010, along=c.x)
        front = np.abs(u - .5) * c.W; c.seam(front, .034, mask=(v > ankle * .95)); c.stitch(front, .038, c.y, mask=(v > ankle * .95)); c.seam(np.minimum(u, 1 - u) * c.W, 0.)
        # toe and heel caps
        pt.leather_edge(c, c.H * .80 - c.y, .006, along=c.x, light=1.15); 
        for k in range(straps):
            y0 = c.H * (.16 + .15 * k) + .012 * np.sin(u * 2 * np.pi + k); m = band(c.y - y0, 0, .024, .0008); pt.leather(c, 'Leather026', tint=tuple(np.array(tint) * .7), mask=m, rough=.5); c.lift(.0022, m); d = np.minimum(c.y - y0, y0 + .024 - c.y); c.stitch(d, .003, c.x, mask=m); c.shade(.6, band(c.y - y0, -.004, 0, .001))
            x = c.W * .27; yb = float(c.H * (.16 + .15 * k) + .012 * np.sin(.27 * 2 * np.pi + k) + .012); q = np.maximum(np.abs(c.x - x) / .014, np.abs(c.y - yb) / .016); m2 = band(q, .72, 1., .05); c.fill('Metal048C', m2, tint=pt.BRONZE, metal=1., rough=.4); c.lift(.003, m2)
            pt.rivet(c, [x + .03, x + .045], [yb, yb], .0028, pt.BRONZE)
        if trim: trim(c)
        c.dirt(ss(.72, 1, v) * .55 + ss(.5, 0, np.minimum(u, 1 - u) / .12) * ss(.6, .75, v) * .5, amount=.6); pt.finish(c, .45)
    return f


def belt(tint=(.17, .095, .05), name='Leather033A', holes=True, stamp=None, metal=pt.BRONZE):
    def f(c):
        pt.leather(c, name, tint=tint, rough=.5, crease=.0006); pt.leather_edge(c, c.y, .006, along=c.x); pt.leather_edge(c, c.H - c.y, .006, along=c.x)
        if stamp: r = stamp((c.x / (c.H * 1.1)) % 1, np.clip((c.v - .28) / .44, 0, 1)) * band(c.v, .28, .72, .02); c.lift(-.0009 * r); c.shade(.62, r)
        if holes:
            x = c.W * .5 + np.array([.05, .075, .1, .125]); pt.rivet(c, x, np.full(4, c.H / 2), .003, (.02, .015, .01), 0., .9, -.001)
        pt.finish(c, .5)
    return f


def metal(tint=pt.BRONZE, name='Metal048C', rough=.36, relief=None):
    def f(c):
        pt.steel(c, name, tint=tint, rough=rough, dents=.0002, scratches=.3)
        if relief: relief(c)
        pt.finish(c, .5, .8)
    return f


def leather(tint=(.17, .10, .06), name='Leather033A', rough=.6, edge=('top', 'bottom'), extra=None, dye=None, gain=1., stitch=True, wear=.45):
    def f(c):
        pt.leather(c, name, tint=tint, rough=rough, dye=dye, gain=gain)
        for e in edge: pt.leather_edge(c, {'top': c.y, 'bottom': c.H - c.y, 'left': c.x, 'right': c.W - c.x}[e], .010, along=c.x if e in ('top', 'bottom') else c.y, stitch=stitch)
        if extra: extra(c)
        pt.finish(c, wear)
    return f


def cloth(fabric='Fabric066', dye='A', trims=(), hem_dirt=.0, scale=1., extra=None, tint=None, rough=.86, gain=1., seams=(), desat=None, contrast=.55):
    """trims: list of (edge, inset, width, strip, period, base dye, tint)"""
    def f(c):
        pt.cloth(c, fabric, dye=dye, scale=scale, tint=tint, rough=rough, gain=gain, desat=desat, contrast=contrast)
        for u in seams: c.seam(np.abs(c.u - u) * c.W, 0.)
        for t in trims: trim(c, *t)
        if extra: extra(c)
        if hem_dirt: c.dirt(ss(c.H - .22, c.H, c.y) * hem_dirt, amount=.65)
        c.cavity(.4)
    return f


def trim(c, edge, inset, width, strip, period=.09, base='B', tint=(.80, .60, .28), border=True, thread=True, base_gain=1.):
    d = {'top': c.y, 'bottom': c.H - c.y, 'left': c.x, 'right': c.W - c.x}[edge]; a = c.x if edge in ('top', 'bottom') else c.y; L = c.W if edge in ('top', 'bottom') else c.H; period = L / max(1, round(L / period))
    m = ss(inset - .0012, inset, d) * (1 - ss(inset + width, inset + width + .0012, d))
    # mitre with bands on neighbouring edges: horizontal bands stop at the vertical ones
    if base: c.fill('Fabric045', m, dye=base, bump=.5, rough=.7, gain=base_gain); c.lift(.0009, m)
    c.trim(d, inset, width, a, strip, period, tint=tint, thread=thread, mask=1.); c.shade(.7, band(d, inset + width, inset + width + .004, .001) * .6)


def wood(tint=(.22, .14, .085), name='Wood051'):
    def f(c): c.fill(name, tint=tint, rough=.6); c.shade(1 + .15 * c.noise(.05, 4, 'w')); pt.finish(c, .4)
    return f


def glass(col=(.10, .35, .75), glow=1.):
    def f(c):
        c.paint(np.array(col) * .5, 1., rough=.08, metal=0.); fill = ss(.30, .36, c.v) * (1 - ss(.97, 1., c.v)); c.emi += fill * glow * (.65 + .35 * ss(-1, 1, c.noise(.012, 3, 'g'))); c.paint((.25, .17, .10), 1 - ss(.10, .13, c.v), rough=.8); c.paint((.45, .36, .22), band(c.v, .16, .20, .01), rough=.4, metal=1.)
    return f


def book(tint=(.20, .06, .045)):
    def f(c):
        pt.leather(c, 'Leather030', tint=tint, rough=.55); u = c.u; pages = np.maximum(band(u, .20, .30, .004), 0); pages = band((u + .0) % 1, .205, .295, .004); c.fill('Fabric061', pages, tint=(.55, .47, .33), rough=.9); c.lift(-.002, pages); c.lift(.0005 * np.sin(c.x / .0011 * 2 * np.pi), pages)
        for a, b in ((.31, .69), (.81, 1.19)):
            t = ((u - a) % 1) / ((b - a) % 1); inside = (t > 0) & (t < 1); X = np.where(inside, t, 9); r = np.maximum(np.abs(X - .5) * 2, np.abs(c.v - .5) * 2); m = band(r, .74, .80, .01) * (np.abs(c.v - .5) < .45); c.fill('Metal048C', m, tint=pt.GOLD, metal=1., rough=.4); c.lift(.0008, m); q = np.hypot((X - .5) * 1.1, (c.v - .5)); m = band(q, .15, .19, .008) + (1 - ss(.06, .075, q)); c.fill('Metal048C', np.clip(m, 0, 1), tint=pt.GOLD, metal=1., rough=.4); c.lift(.001, np.clip(m, 0, 1))
        pt.finish(c, .5)
    return f
