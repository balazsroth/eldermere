"""Weapons: python build_weapons.py [id ...]. Origin in the palm, +Y along the weapon, +X towards the knuckles (cutting edge, arrow), +Z out of the back of the hand."""
import sys, os, json, subprocess, glob
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, 'lib'))
import numpy as np
from PIL import Image
import bpy, garment as G, shapes as S, paints as pt, recipes as R, texkit as tk
from outfit import Outfit, Part
from kit import buckle, disc, slab, flask, unit, UP
from garment import spline
from texkit import ss, band, interlace, scroll, runes, diamonds, greek
from writer import Writer
RAW = os.environ.get('CHAR_RAW', '/tmp/claude-0/s/076306337769/scratchpad/characters/work/raw'); OUT = os.path.join(HERE, '../../public/assets/characters/weapons'); PH = os.environ.get('PH_ROOT', '/tmp/claude-0/s/076306337769/scratchpad/characters/dl/ph')
V = lambda *a: np.array(a, float)


# ------------------------------------------------------------------ paint
def bark(tint=(.20, .13, .085), name='Bark014', rune=None, polish=(.35, .62), glow=0.):
    def f(c):
        c.fill(name, tint=tint, rough=.8, bump=1.1, scale=.45); c.shade(1 + .16 * c.noise(.06, 5, 'b')); c.lift(.0011 * c.noise(.02, 4, 'k', aniso=(6., 1.)))
        p = band(c.v, *polish, .05) if polish else 0.; c.rough = np.clip(c.rough - .25 * p, .3, 1); c.shade(1.25, p)
        if rune: a, b, col = rune; m = runes('staff', 10)((c.y / .16) % 1, np.clip(np.abs(((c.u + .5) % 1) - .5) * c.W / .020 + .0, 0, 1)); q = np.clip((((c.u + .02) % 1) * c.W) / .020, 0, 1); m = runes('staff', 10)((c.y / .30) % 1, q) * band(c.v, a, b, .01) * ((((c.u + .02) % 1) * c.W) < .020); c.lift(-.0012 * m); c.paint(col, m, rough=.4); c.emi = np.maximum(c.emi, m * glow)
        pt.finish(c, .55, .8)
    return f


def crystal(col, vein=.8, core=.55):
    """Clear facets with bright cracks and a glowing core"""
    def f(c):
        n = c.noise(.018, 4, 'c'); k = np.exp(-(np.abs(n) / .10) ** 1.2); edge = np.exp(-np.minimum(c.u % (1 / 6), (1 / 6) - c.u % (1 / 6)) * c.W / .0014); c.paint(np.array(col) * .55, 1., rough=.12, metal=0.); c.shade(1 + .3 * c.noise(.03, 3, 'd')); c.emi += np.clip(core * (.55 + .45 * ss(-1.2, 1.2, c.noise(.04, 3, 'e'))) + vein * k * .6 + edge * .35, 0, 1); c.lift(.0003 * c.noise(.01, 3, 'f'))
    return f


def wrap(tint=(.16, .09, .05), pitch=.016, cord=False):
    """Leather strip or cord wound around a grip"""
    def f(c):
        pt.leather(c, 'Leather033A', tint=tint, rough=.55); q = ((c.y + c.u * pitch) / pitch) % 1; c.lift(.0016 * np.sin(q * np.pi) ** (.5 if not cord else 1.)); c.shade(.45, np.exp(-(np.minimum(q, 1 - q) / .06) ** 2))
        if cord: a = ((c.x / .004) + q * 3) % 1; c.lift(.0006 * np.sin(a * np.pi)); c.shade(.75 + .25 * np.sin(a * np.pi))
        pt.finish(c, .4)
    return f


def blade(tint=pt.STEEL, rune=None, rough=.26, dark=0.):
    def f(c):
        pt.steel(c, 'Metal049A', tint=tint, rough=rough, dents=.0002, scratches=.35, grime=.25); c.col = c.col * .4 + np.asarray(c.col).reshape(-1, 3).mean(0) * .6; e = np.minimum(c.u, 1 - c.u); c.shade(1.25, 1 - ss(.02, .10, e)); c.rough = np.clip(c.rough - .08 * (1 - ss(.02, .10, e)), .1, 1); c.lift(-.0010 * band(np.abs(c.u - .5), -.1, .085, .02) * (1 - ss(.68, .74, c.v))); c.lift(.0003 * c.noise(.012, 3, 'n') * (1 - ss(.0, .05, e)))
        if dark: c.shade(1 - dark * ss(-.6, 1., c.noise(.05, 5, 'p')))
        if rune: col, glow = rune; m = runes('blade', 8)((c.y / .26) % 1, np.clip((c.u - .42) / .16, 0, 1)) * band(c.u, .42, .58, .01) * band(c.v, .08, .62, .01); c.lift(-.0006 * m); c.paint(col, m, rough=.3, metal=.6); c.emi = np.maximum(c.emi, m * glow)
        pt.finish(c, .2, .5)
    return f


gold = R.metal(pt.GOLD); bronze = R.metal(pt.BRONZE, 'Metal048C', .42); silver = R.metal(pt.SILVER, 'Metal055A', .30); iron = R.metal((.20, .20, .21), 'Metal046B', .5)
def ornate(tint, strip, period=.05, name='Metal048C'):
    def f(c): pt.steel(c, name, tint=tint, rough=.36, dents=.0001, scratches=.2); r = strip((c.x / (c.W / max(1, round(c.W / period)))) % 1, np.clip((c.v - .2) / .6, 0, 1)) * band(c.v, .2, .8, .02); c.lift(.0014 * r); c.shade(.5, (1 - r) * band(c.v, .2, .8, .02)); pt.finish(c, .5, .8)
    return f


# ------------------------------------------------------------------ geometry
def add(o, name, P, paint, low, closed=True, **k): k.setdefault('hem', ()); k.setdefault('lowsmooth', .15); return o.add(Part(name, P, closed, low, paint, **k))


LAST = {}
def on_shaft(y): return (np.array([np.interp(y, LAST['p'][:, 1], LAST['p'][:, i]) for i in (0, 2)]), float(np.interp(y, LAST['p'][:, 1], LAST['r']))) if LAST else (np.zeros(2), 0.)


def shaft(path, r, n=150, nu=28, knots=(), rough=.0016, seed=1, cap=True):
    """Hand worn wood: uneven radius, knots and long grooves"""
    p = spline(path, n); t = np.linspace(0, 1, n); r = np.interp(t, np.linspace(0, 1, len(r)), r); P = S.tube(p, r, nu, ref=(0, 0, 1)); d = P - p[:, None]; L = np.linalg.norm(d, axis=-1, keepdims=True); rn = np.random.default_rng(seed); th = np.arange(nu) / nu * 2 * np.pi; f = np.zeros((n, nu))
    for _ in range(9): m, ph, w = rn.integers(2, 7), rn.uniform(0, 6.3), rn.uniform(-9, 9); f += np.sin(m * th[None] + ph + w * t[:, None]) * rn.uniform(.3, 1)
    f *= rough / 2.5
    for y, a, h, s in knots: f += h * np.exp(-((t[:, None] - y) / s) ** 2) * np.clip(np.cos(th[None] - a), 0, 1) ** 2
    P = p[:, None] + d / L * (L + f[..., None])
    LAST.update(p=p, r=np.linalg.norm(P - p[:, None], axis=-1).max(1))
    if cap: P = np.concatenate([np.repeat(p[:1, None], nu, 1), P, np.repeat(p[-1:, None], nu, 1)])
    return P


def gem(h, r, sides=6, waist=.62, seed=0, tip=.0004):
    """Pointed crystal, pointing up, base at 0"""
    rn = np.random.default_rng(seed); th = np.arange(sides) / sides * 2 * np.pi + rn.uniform(0, 1); rr = r * rn.uniform(.85, 1.12, sides); off = rn.uniform(-.06, .06, sides) * h; rows = []
    for y, k in ((0, .02), (.12, .72), (waist, 1.), (1., 0.)):
        e = tip if k == 0 else 0; rows.append(np.stack([np.sin(th) * (rr * k + e), np.full(sides, y * h) + off * (0 < y < 1), np.cos(th) * (rr * k + e)], 1))
    return np.array(rows)


def put(P, pos, up): u = unit(V(*up)); z = unit(np.cross(V(1, 0, .01), u)); x = np.cross(u, z); return P @ np.stack([x, u, z]) + V(*pos)


def gems(o, items, paint, sides=6):
    for i, (pos, up, h, r) in enumerate(items): add(o, f'gem{i}', put(gem(h, r, sides, seed=i), pos, up), paint, (4, sides), flat=True, lowsmooth=0, folds=0, ao=False, dens=1.4)


def ring(o, name, y, r, h, paint, x=0., z=0., k=1.12, nu=28):
    c, q = on_shaft(y); x, z = (c if LAST else (x, z)); r = max(r, q + .0008); add(o, name, S.lathe([(r * .9, y - h / 2), (r * k, y - h / 2 + h * .12), (r * k * 1.05, y - h * .2), (r * k * .96, y), (r * k * 1.05, y + h * .2), (r * k, y + h / 2 - h * .12), (r * .9, y + h / 2)], nu, n=16) + V(x, 0, z), paint, (8, 14))


def staff_grip(o, paint):
    y = np.linspace(-.165, .165, 40); q = [on_shaft(v) for v in y]; c = np.array([[a[0], v, a[1]] for (a, _), v in zip(q, y)]); r = np.array([b for _, b in q]); add(o, 'grip', S.tube(c, np.maximum(r + .0012, .0165), 24, ref=(0, 0, 1)), paint, (10, 12))


def spike(o, y0, y1, r, paint): add(o, 'ferrule', S.lathe([(r * 1.05, y0), (r * 1.12, y0 - .01), (r * .98, y0 - .03), (r * .7, y0 - (y0 - y1) * .7), (.0005, y1)], 24, n=18), paint, (8, 12))


def tendrils(o, base, n, h, bulge, r0, close, paint, twist=.6, seed=3, name='tendril', nu=12, top=1.):
    """Roots that open around the crystal and close above it"""
    rn = np.random.default_rng(seed)
    for i in range(n):
        a = i / n * 2 * np.pi + rn.uniform(-.2, .2); k = rn.uniform(.85, 1.15); pts = [V(np.sin(a) * r0 * .3, base - .05, np.cos(a) * r0 * .3)]
        for t in np.linspace(0, 1, 6): b = a + twist * t + rn.uniform(-.12, .12); R_ = r0 * .7 + (bulge * k - r0 * .7) * np.sin(np.pi * min(1, t * .62 + .02) ** .9) * (1 - close * t ** 3); pts.append(V(np.sin(b) * R_, base + h * k * top * t, np.cos(b) * R_))
        pts.append(pts[-1] + V(np.sin(a + 2) * .015, -.012, np.cos(a + 2) * .015)); p = spline(pts, 60); r = np.interp(np.linspace(0, 1, 60), [0, .2, .8, 1], [r0 * .62, r0 * .50, r0 * .24, .0012]); add(o, f'{name}{i}', S.tube(p, r * (1 + .10 * np.sin(np.linspace(0, 30, 60) + i)), nu, ref=(0, 1, .2)), paint, (18, 7), share=None if i == 0 else name + '0')


def staff_ember(o):
    w = bark((.16, .095, .06)); add(o, 'shaft', shaft([(.004, -.93, 0), (-.010, -.60, .006), (.006, -.25, -.004), (-.002, .10, .004), (.008, .42, -.006), (0, .62, 0)], [.0125, .014, .0150, .0145, .0165, .021], knots=[(.18, 1., .006, .012), (.46, 4., .007, .014), (.71, 2.4, .010, .018), (.86, 5., .010, .016), (.9, .8, .011, .02)]), w, (44, 10)); spike(o, -.88, -.98, .0145, iron)
    staff_grip(o, wrap((.17, .085, .045))); ring(o, 'r0', -.165, .0185, .018, gold); ring(o, 'r1', .165, .0190, .018, gold); ring(o, 'r2', .565, .0225, .034, ornate(pt.GOLD, diamonds(), .02))
    tendrils(o, .60, 6, .235, .066, .020, .72, w, twist=1.1); gems(o, [((0, .625, 0), (.05, 1, .02), .165, .029), ((.012, .63, .012), (.55, 1, .4), .085, .015), ((-.014, .632, .004), (-.6, 1, .1), .075, .014), ((.002, .63, -.014), (.05, 1, -.65), .080, .014)], crystal((.95, .30, .06)))
    for i, a in enumerate((.4, 2.5, 4.6)): add(o, f'strap{i}', S.tube(spline([V(np.sin(a) * .019, .545, np.cos(a) * .019), V(np.sin(a) * .030, .50, np.cos(a) * .030), V(np.sin(a + .3) * .028, .43, np.cos(a + .3) * .028), V(np.sin(a + .2) * .034, .37 - .02 * i, np.cos(a + .2) * .034)], 24), .0035, 8, ref=(0, 1, 0), flat=.4), wrap((.20, .10, .05)), (8, 5), share=None if i == 0 else 'strap0'); add(o, f'bead{i}', S.lathe([(.0005, -.008), (.006, -.005), (.0075, 0), (.006, .005), (.0005, .008)], 14, n=10) + V(np.sin(a + .2) * .034, .362 - .02 * i, np.cos(a + .2) * .034), gold, (6, 8), share=None if i == 0 else 'bead0')
    return dict(tip=[0, .74, 0], grip='staff', length=1.83, light=dict(color='#ff7a24', at=[0, .72, 0], size=.6))


def staff_frost(o):
    w = bark((.42, .40, .36), 'Wood051', rune=(.55, .80, (.45, .75, .95)), glow=.7); add(o, 'shaft', shaft([(0, -.93, 0), (.004, -.5, 0), (-.003, 0, .002), (.002, .4, 0), (0, .66, 0)], [.0120, .0135, .0140, .0145, .0165], rough=.0006), w, (40, 10)); spike(o, -.88, -1.0, .0138, silver); staff_grip(o, wrap((.10, .12, .16)))
    for i, (y, h) in enumerate(((-.165, .02), (.165, .02), (.36, .014), (.655, .05))): ring(o, f'r{i}', y, .0178, h, silver if i < 3 else ornate(pt.SILVER, interlace(3), .05, 'Metal055A'))
    for s in (1, -1):           # crescent of silver holding the ice
        a = np.linspace(-.5, 2.25, 9); p = [V(s * (.012 + np.sin(q + .5) * .085) * (1 if q > -.4 else .2), .755 - np.cos(q + .5) * .085, 0) for q in a]; p = spline([V(s * .004, .66, 0)] + p, 70); add(o, f'horn{s}', S.tube(p, np.interp(np.linspace(0, 1, 70), [0, .15, .7, 1], [.0085, .0095, .0065, .0008]), 12, ref=(0, 0, 1), flat=1.5), silver, (20, 8), share=None if s == 1 else 'horn1')
    rn = np.random.default_rng(4); it = [((0, .685, 0), (0, 1, 0), .200, .024)] + [((np.sin(a) * .010, .70, np.cos(a) * .010), (np.sin(a) * k, 1, np.cos(a) * k), h, .0115) for a, k, h in [(i * 1.05 + rn.uniform(-.2, .2), rn.uniform(.45, 1.0), rn.uniform(.075, .130)) for i in range(6)]]; gems(o, it, crystal((.45, .78, .98), .7, .42)); return dict(tip=[0, .80, 0], grip='staff', length=1.9, light=dict(color='#7fd0ff', at=[0, .78, 0], size=.6))


def staff_storm(o):
    w = bark((.085, .07, .065), 'Wood051', rune=(.60, .82, (.55, .55, 1.)), glow=.8); add(o, 'shaft', shaft([(0, -.93, 0), (0, -.4, 0), (0, .2, 0), (0, .62, 0)], [.0130, .0140, .0145, .0155], rough=.0007), w, (36, 10)); spike(o, -.88, -1.0, .0140, bronze); staff_grip(o, wrap((.09, .07, .075), .013))
    for i, (y, h) in enumerate(((-.165, .02), (.165, .02), (.34, .016), (.62, .06))): ring(o, f'r{i}', y, .0182, h, bronze if i < 3 else ornate(pt.GOLD, greek(), .022))
    for i, (r, tilt) in enumerate(((.088, .0), (.070, 1.15))):        # two crossed rings, a levitating stone inside
        th = np.linspace(0, 2 * np.pi, 49); p = np.stack([np.cos(th) * r, np.sin(th) * r, np.zeros(49)], 1); c, s = np.cos(tilt), np.sin(tilt); p = p @ np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]]).T + V(0, .745, 0); add(o, f'orbit{i}', S.tube(p, .0062 - .0012 * i, 10, ref=(.01, 1, .02) if i else (0, 0, 1), closed_path=True), ornate(pt.GOLD, runes('orb', 10), .16), (48, 7))
    for i in range(3): a = i * 2.09 + .5; add(o, f'prong{i}', S.tube(spline([V(np.sin(a) * .010, .64, np.cos(a) * .010), V(np.sin(a) * .045, .675, np.cos(a) * .045), V(np.sin(a) * .062, .73, np.cos(a) * .062), V(np.sin(a) * .052, .79, np.cos(a) * .052), V(np.sin(a) * .062, .865, np.cos(a) * .062)], 50), np.interp(np.linspace(0, 1, 50), [0, .7, 1], [.0065, .0042, .0006]), 9, ref=(0, 1, .1)), bronze, (16, 6), share=None if i == 0 else 'prong0')
    gems(o, [((0, .688, 0), (0, 1, 0), .118, .027)], crystal((.55, .50, 1.), 1., .6)); return dict(tip=[0, .75, 0], grip='staff', length=1.9, light=dict(color='#8f8cff', at=[0, .745, 0], size=.7))


def staff_elder(o):
    w = bark((.33, .27, .19), 'Wood051', rune=(.18, .80, (.95, .80, .40)), glow=.75, polish=None); add(o, 'shaft', shaft([(.010, -.95, 0), (-.014, -.55, .01), (.010, -.2, -.004), (-.002, .10, .002), (-.012, .42, .008), (.004, .66, 0)], [.0130, .0155, .0150, .0150, .0180, .0230], knots=[(.2, 2., .008, .014), (.62, 5., .009, .016), (.84, 1., .012, .02)]), w, (48, 10)); spike(o, -.90, -1.02, .0150, gold); staff_grip(o, wrap((.33, .27, .18), .013)); ring(o, 'r0', -.165, .0195, .02, gold, .0045); ring(o, 'r1', .165, .0195, .02, gold, -.0035, .003); ring(o, 'r2', .60, .0235, .05, ornate(pt.GOLD, scroll(), .07), 0., .002)
    t = bark((.36, .30, .21), 'Wood051', polish=None); tendrils(o, .64, 3, .34, .098, .024, .45, t, twist=-.8, seed=8, nu=14); tendrils(o, .64, 5, .20, .058, .018, .8, t, twist=1.4, seed=5, name='inner')
    gems(o, [((0, .675, 0), (0, 1, 0), .185, .030)], crystal((.35, .95, .75), .8, .55)); return dict(tip=[0, .78, 0], grip='staff', length=1.98, light=dict(color='#7dffd0', at=[0, .77, 0], size=.75))


def staff_warlock(o):
    w = bark((.055, .045, .042), 'Bark012'); add(o, 'shaft', shaft([(-.006, -.93, 0), (.014, -.62, -.008), (-.012, -.28, .010), (.002, .06, -.002), (.014, .36, .010), (0, .60, 0)], [.0115, .0150, .0135, .0145, .0165, .0200], knots=[(.15, 0, .008, .01), (.35, 3, .010, .014), (.66, 1, .010, .014), (.83, 4., .012, .016)], rough=.0026), w, (52, 10)); spike(o, -.86, -1.0, .0135, iron); staff_grip(o, wrap((.15, .035, .035), .013)); ring(o, 'r0', -.17, .0195, .02, iron, -.007, .006); ring(o, 'r1', .17, .0195, .02, iron, .006); ring(o, 'r2', .575, .0225, .04, ornate((.30, .30, .31), runes('w', 8), .14, 'Metal046B'))
    bone = lambda c: (c.fill('Leather022', tint=(.52, .46, .36), rough=.55, bump=.5), c.shade(1 - .5 * ss(.55, 0, c.v)), c.lift(.0008 * np.sin(c.y / .012 * 2 * np.pi)), pt.finish(c, .5, .9))
    for i, s in enumerate((1, -1)): add(o, f'horn{i}', S.horn(V(s * .012, .60, 0), [(s * .9, .55, 0), (s * .8, .9, .1), (s * -.1, 1, .15), (s * -.9, .75, 0), (s * -.9, -.1, -.2)], .33, .0165, n=60, nu=16, nr=14), bone, (24, 10), share=None if i == 0 else 'horn0')
    for i in range(4): a = i * 1.57 + .8; add(o, f'claw{i}', S.horn(V(np.sin(a) * .012, .60, np.cos(a) * .012), [(np.sin(a), .6, np.cos(a)), (np.sin(a) * .5, 1, np.cos(a) * .5), (-np.sin(a) * .7, 1, -np.cos(a) * .7)], .115, .0075, n=36, nu=10, ridges=.03), iron, (12, 7), share=None if i == 0 else 'claw0')
    gems(o, [((0, .628, 0), (0, 1, 0), .135, .027)], crystal((.55, .95, .25), 1., .6)); return dict(tip=[0, .71, 0], grip='staff', length=1.83, light=dict(color='#9dff4a', at=[0, .70, 0], size=.6))


def wand_grimoire(o):
    """Spell book held open in the off hand by its spine strap"""
    def cover(c):
        R.leather((.12, .035, .04), 'Leather030', .5, edge=())(c); r = np.maximum(np.abs(c.u - .5) * 2 * c.W / c.H * 1., np.abs(c.v - .5) * 2)
        for e in ('top', 'bottom', 'left', 'right'): d = dict(top=c.y, bottom=c.H - c.y, left=c.x, right=c.W - c.x)[e]; c.trim(d, .006, .012, c.x if e in ('top', 'bottom') else c.y, runes('g', 8), c.W / 2 if e in ('top', 'bottom') else c.H / 2, tint=pt.GOLD, thread=False)
        q = np.hypot((c.u - .5) * c.W, (c.v - .5) * c.H); a = np.arctan2(c.v - .5, c.u - .5); m = band(q, .036, .040, .0006) + band(q, .026, .0275, .0005) + (1 - ss(.010, .0112, q)) + band(q, .011, .027, .0005) * (np.abs(((a / np.pi * 4) % 1) - .5) < .06); m = np.clip(m, 0, 1); c.fill('Metal048C', m, tint=pt.GOLD, metal=1., rough=.35); c.lift(.0012, m); c.emi = np.maximum(c.emi, (1 - ss(.008, .010, q)) * .9)
    def pages(c): c.fill('Fabric061', tint=(.60, .52, .38), rough=.9, bump=.3); ln = (np.abs(((c.y / .0085) % 1) - .5) < .16) * band(c.u, .12, .88, .01) * band(c.v, .10, .9, .01) * (c.noise(.004, 2, 'txt') > -.5); c.paint((.10, .06, .05), ln * .8, rough=.9); q = np.hypot((c.u - .5) * c.W, (c.v - .3) * c.H); m = band(q, .022, .024, .0006) + band(q, .015, .016, .0005); c.paint((.55, .85, .35), np.clip(m, 0, 1), rough=.6); c.emi = np.maximum(c.emi, np.clip(m, 0, 1) * .8); c.shade(.55, np.exp(-np.minimum(c.x, c.W - c.x) / .006) * .6)
    u = np.linspace(0, 1, 16); v = np.linspace(0, 1, 14)
    for i, s in enumerate((1, -1)):
        op = .30; X = s * u[None] * .125 * np.cos(op); Z = u[None] * .125 * np.sin(op) - .012; Y = .10 - v[:, None] * .20; g = np.stack(np.broadcast_arrays(X, Y, Z), -1); add(o, f'cover{i}', g + V(0, .02, .045), cover, (6, 6), closed=False, hem=('top', 'bottom', 'right'), thick=.004, flip=(s > 0), share=None if i == 0 else 'cover0', lowsmooth=0, folds=0)
        b = .016 * np.sin(np.clip(u, 0, 1) ** .45 * np.pi * .92) + .004; pg = np.stack(np.broadcast_arrays(s * u[None] * .115 * np.cos(op), .092 - v[:, None] * .184, u[None] * .115 * np.sin(op) - .012 + b[None]), -1); add(o, f'page{i}', pg + V(0, .02, .045), pages, (5, 10), closed=False, hem=('top', 'bottom', 'right'), thick=.012, flip=(s < 0), share=None if i == 0 else 'page0', lowsmooth=0, folds=0, dens=1.3)
    add(o, 'spine', S.tube(spline([(0, .115, .034), (0, .02, .032), (0, -.082, .034)], 20), .012, 14, ref=(0, 0, 1), flat=.5), R.leather((.10, .03, .035), 'Leather030', .5), (6, 8)); add(o, 'strap', S.tube(spline([(-.004, .06, .034), (-.006, .03, .0), (-.006, .0, -.022), (-.006, -.02, .0), (-.004, -.05, .034)], 24), .008, 8, ref=(1, 0, 0), flat=.25), wrap((.16, .09, .05)), (12, 6)); return dict(tip=[0, .05, .12], grip='book', length=.24, light=dict(color='#9dff4a', at=[0, .05, .10], size=.35))


def edged(o, name, L, w, t, paint, y0, tip=.16, belly=lambda q: 1., nv=80, low=22, curve=0.):
    """Double edged blade from two bevelled faces, sharp edges stay sharp"""
    u = np.linspace(-1, 1, 41); q = np.linspace(1, 0, nv); prof = np.interp(np.abs(u), [0, .22, .30, .72, 1], [.55, .60, .95, .80, 0.])
    W_ = np.array([w * belly(x) * min(1, ((1 - x) / tip) ** .62) if x > 1 - tip else w * belly(x) for x in q]); T_ = t * np.clip(W_ / w, 0, 1) ** .8 * (1 - .45 * q)
    for i, s in enumerate((1, -1)): P = np.stack([u[None] * W_[:, None] / 2 * s + curve * q[:, None] ** 2, (y0 + q * L)[:, None] * np.ones_like(u)[None], s * prof[None] * T_[:, None] / 2], -1); add(o, f'{name}{i}', P, paint, (low, 11), closed=False, flip=(G.grid_normals(P, False)[..., 2].sum() * s < 0), share=None if i == 0 else name + '0', lowsmooth=0, folds=.7, dens=1.1)


def hilt(o, y0, y1, r, tint, metal, guard_w, guard_y, pommel, wrap_pitch=.012):
    add(o, 'grip', S.lathe([(r * .86, y1), (r * 1.02, y1 - (y1 - y0) * .3), (r * 1.08, (y0 + y1) / 2), (r * .95, y0 + (y1 - y0) * .2), (r * .85, y0)], 20, 2.2, 1.15, .85, n=24), wrap(tint, wrap_pitch), (8, 10)); add(o, 'pommel', pommel, metal, (9, 14))


def sword_iron(o):
    edged(o, 'blade', .80, .050, .0095, blade(), .066); hilt(o, -.062, .052, .0145, (.13, .075, .045), iron, 0, 0, S.lathe([(.0005, -.118), (.012, -.116), (.021, -.104), (.0245, -.090), (.021, -.076), (.013, -.064), (.011, -.060)], 24, 2., 1., .62, n=20))
    x = np.linspace(-1, 1, 40); add(o, 'guard', S.tube(np.stack([x * .098, .060 - .012 * np.abs(x) ** 2.2, np.zeros(40)], 1), .0085 * (1 + .55 * np.abs(x) ** 6) * (1 - .1 * np.abs(x)), 12, ref=(0, 0, 1), flat=.8, cap=True), R.metal((.34, .34, .35), 'Metal055A', .42), (20, 8)); return dict(tip=[0, .866, 0], grip='sword', length=.98)


def sword_king(o):
    edged(o, 'blade', 1.12, .078, .013, blade((.40, .45, .45), rune=((.35, .85, .80), .85), rough=.34, dark=.35), .088, belly=lambda q: 1. - .16 * np.sin(q * np.pi) + .10 * np.exp(-((q - .02) / .03) ** 2)); hilt(o, -.150, .070, .0165, (.09, .11, .11), bronze, 0, 0, S.lathe([(.0005, -.232), (.013, -.228), (.024, -.212), (.029, -.192), (.024, -.172), (.014, -.156), (.012, -.150)], 24, 2., 1., .70, n=22), .016)
    for i, s in enumerate((1, -1)): add(o, f'guard{i}', S.horn(V(0, .076, 0), [(s, .05, 0), (s, -.1, 0), (s * .8, .35, 0), (s * .2, 1, 0)], .185, .0155, n=44, nu=14, ridges=.05, nr=9), ornate((.30, .52, .44), scroll(), .06), (18, 9), share=None if i == 0 else 'guard0')
    add(o, 'collar', S.lathe([(.020, .058), (.030, .064), (.034, .080), (.030, .100), (.018, .108)], 24, 3., 1.35, .62, n=16), ornate((.32, .55, .47), diamonds(), .02), (8, 14)); gems(o, [((0, .064, .016), (0, 1, .02), .034, .010), ((0, .064, -.016), (0, 1, -.02), .034, .010)], crystal((.3, .9, .85))); return dict(tip=[0, 1.21, 0], grip='sword', length=1.44, light=dict(color='#5fe0d0', at=[0, .5, 0], size=.3))


def daggers_shadow(o):
    edged(o, 'blade', .285, .036, .007, blade((.17, .16, .19), rune=((.55, .30, .85), .8), rough=.30), .050, tip=.32, belly=lambda q: 1 + .18 * np.sin(q * 7.5) * (1 - q), low=20); hilt(o, -.055, .040, .0120, (.05, .04, .06), iron, 0, 0, S.horn(V(0, -.052, 0), [(.0, -1, 0), (.25, -1, 0), (.9, -.5, 0)], .055, .0105, n=24, nu=12, ridges=.0))
    for i, s in enumerate((1, -1)): add(o, f'guard{i}', S.horn(V(0, .046, 0), [(s, .1, 0), (s, .4, 0), (s * .35, 1, 0)], .075, .0085, n=30, nu=10, ridges=.0), iron, (12, 7), share=None if i == 0 else 'guard0')
    gems(o, [((0, .038, .006), (0, 1, .02), .020, .0065)], crystal((.6, .3, 1.))); return dict(tip=[0, .335, 0], grip='dagger', pair=True, length=.45, light=dict(color='#a060ff', at=[0, .2, 0], size=.2))


def mace_sun(o):
    add(o, 'shaft', S.lathe([(.0125, .46), (.0125, .30), (.0135, .10), (.0135, -.08), (.0130, -.14)], 20, n=40), R.leather((.55, .42, .22), 'Leather033A', .5, edge=()), (10, 10)); add(o, 'grip', S.lathe([(.0165, .085), (.0175, 0), (.0165, -.10)], 20, n=24), wrap((.60, .52, .40), .013), (7, 12)); add(o, 'pommel', S.lathe([(.0005, -.160), (.012, -.157), (.019, -.143), (.021, -.130), (.017, -.116), (.013, -.108)], 22, n=18), gold, (9, 14))
    for i, y in enumerate((.095, .30, .44)): ring(o, f'r{i}', y, .0165, .022, gold)
    for i in range(8):           # flanges like sun rays around a glowing core
        a = i / 8 * 2 * np.pi; long = i % 2 == 0; h = np.linspace(0, 1, 22); out = (.030 + (.050 if long else .036) * np.sin(h * np.pi) ** .7 * (.55 + .45 * h)); u = np.linspace(-1, 1, 7); P = np.stack([np.stack([np.full(7, .0), np.full(7, .455 + .155 * hh), .012 + (oo - .012) * (1 - np.abs(u)) ** 1.0], 1) + np.stack([u * .0048, np.zeros(7), np.zeros(7)], 1) for hh, oo in zip(h, out)]); c, s = np.cos(a), np.sin(a); P = P @ np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]]).T; P = P[::-1]; add(o, f'ray{i}', P, gold, (12, 5), closed=False, flip=((G.grid_normals(P, False) * (P * [1, 0, 1])).sum() < 0), share=None if i < 1 else 'ray0', lowsmooth=0)
    add(o, 'core', S.lathe([(.012, .45), (.026, .475), (.031, .53), (.026, .585), (.012, .61)], 20, n=18), crystal((1., .80, .35), .6, .7), (8, 10), ao=False); add(o, 'crown', S.lathe([(.020, .600), (.024, .612), (.016, .625), (.008, .645), (.0005, .675)], 20, n=18), gold, (9, 12)); return dict(tip=[0, .55, 0], grip='mace', length=.84, light=dict(color='#ffd27a', at=[0, .53, 0], size=.4))


def shield_round(o):
    n = 72; th = np.arange(n) / n * 2 * np.pi; rows = []
    for r in np.linspace(.0005, .33, 60): z = .055 * (1 - (r / .33) ** 2) ** .9 + .012; rows.append(np.stack([np.sin(th) * r, np.cos(th) * r, np.full(n, z)], 1))
    def face(c):
        r = c.v * .33; a = c.u * 2 * np.pi; X, Y = np.sin(a) * r, np.cos(a) * r; k = c.x; c.x = X + 1.; ky = c.y; c.y = Y + 1.; c.fill('Wood066', tint=(.62, .55, .44), rough=.6, scale=.8); c.x, c.y = k, ky; pl = np.abs(((X + .33) / .072) % 1 - .5) * .072; c.lift(-.0016 * np.exp(-((.036 - pl) / .0016) ** 2)); c.shade(.45, np.exp(-((.036 - pl) / .002) ** 2)); c.col *= np.array([.93, .90, .82])
        ray = np.abs(((a / (2 * np.pi) * 12) % 1) - .5) * 2; sun = band(r, .10, .235, .001) * (1 - ss(.50, .56, ray * (.45 + r * 3.1))); m = np.clip(sun + band(r, .245, .252, .0006), 0, 1); c.fill('Metal048C', m, tint=pt.GOLD, metal=1., rough=.4); c.lift(.0016, m); rim = ss(.290, .292, r); c.fill('Metal055A', rim, tint=(.52, .52, .52), metal=1., rough=.4); c.lift(.004 * rim); t = scroll()((a / (2 * np.pi) * 12) % 1, np.clip((r - .297) / .026, 0, 1)) * band(r, .297, .323, .0005); c.fill('Metal048C', t, tint=pt.GOLD, metal=1., rough=.4); c.lift(.001 * t)
        for i in range(24): pass
        pt.finish(c, .5, .8)
    add(o, 'face', np.array(rows), face, (16, 40), flip=(G.grid_normals(np.array(rows), True)[..., 2].sum() < 0), size=(.33, 1.35), hem=('bottom',), thick=.010, dens=1.); add(o, 'boss', S.lathe([(.0005, .118), (.030, .113), (.054, .098), (.066, .078), (.074, .070), (.090, .066)], 40, n=30)[..., [0, 2, 1]], ornate(pt.GOLD, interlace(3), .05), (12, 28))
    back = np.array(rows)[::-1] * [1, 1, 1] - V(0, 0, .011); add(o, 'back', back, R.wood((.17, .11, .07), 'Wood051'), (8, 40), dens=.4, flip=(G.grid_normals(back, True)[..., 2].sum() > 0)); add(o, 'handle', S.tube(spline([(0, .085, .055), (0, .06, .012), (0, 0, .0), (0, -.06, .012), (0, -.085, .055)], 30), .011, 10, ref=(1, 0, 0)), wrap((.16, .09, .05)), (12, 7)); return dict(tip=[0, 0, .12], grip='shield', length=.66)


def bow(o, elven):
    s = 1.12 if elven else 1.; wood = R.wood((.50, .42, .30) if elven else (.30, .18, .09), 'Wood051'); pts = [V(.000, 0, 0), V(.012, .16, 0), V(-.012, .40, 0), V(-.085, .66, 0), V(-.120, .76, 0)] if not elven else [V(0, 0, 0), V(.030, .15, 0), V(.030, .36, 0), V(-.050, .62, 0), V(-.110, .72, 0), V(-.095, .83, 0), V(-.050, .87, 0)]
    for i, k in enumerate((1, -1)):
        p = spline([q * V(s, k * s, 1) for q in pts], 90); r = np.interp(np.linspace(0, 1, 90), [0, .12, .5, 1], [.0135, .0150, .0110, .0045]); add(o, f'limb{i}', S.tube(p, r, 16, ref=(1, 0, 0), flat=.62, cap=True), wood if not elven else elf_limb, (34, 8), share=None if i == 0 else 'limb0')
        e = p[-4]; add(o, f'nock{i}', S.horn(p[-7], [p[-1] - p[-7]] * 3, .045, .0062, n=14, nu=10, ridges=0.), gold if elven else R.metal((.45, .38, .28), 'Leather022', .5), (6, 7), share=None if i == 0 else 'nock0'); ends = o.__dict__.setdefault('ends', []); ends.append(e)
    add(o, 'grip', S.lathe([(.0155, .065), (.0175, 0), (.0155, -.065)], 18, 2.2, 1.1, .9, n=20), wrap((.15, .085, .05) if not elven else (.10, .15, .10), .011), (6, 10))
    for i, y in enumerate((.072, -.072)): ring(o, f'r{i}', y, .0160, .014, gold if elven else bronze, x=.002 * i)
    a, b = o.ends; add(o, 'string', S.tube(np.stack([a + (b - a) * t for t in np.linspace(0, 1, 9)]), .0014, 5, ref=(0, 0, 1)), R.cloth('Fabric061', None, tint=(.55, .50, .40)), (9, 4), folds=0, dens=.3, ao=False)
    return dict(tip=[.06, 0, 0], grip='bow', length=1.6 * s, string=[a.round(4).tolist(), b.round(4).tolist()])


def elf_limb(c):
    R.wood((.56, .48, .35), 'Wood051')(c); r = scroll()((c.y / .15) % 1, np.clip((np.abs(c.u - .5) * 2 - .0) * 1.4, 0, 1)) * band(c.v, .10, .85, .02); c.fill('Metal048C', r, tint=pt.GOLD, metal=1., rough=.38); c.lift(.0007 * r)


def club(o): add(o, 'club', shaft([(0, -.14, 0), (.004, .10, .003), (-.006, .32, 0), (.004, .56, -.004), (0, .66, 0)], [.0145, .0165, .024, .040, .030], n=120, nu=30, rough=.004, knots=[(.6, 1, .012, .03), (.75, 3.5, .014, .03), (.82, 5.2, .012, .025), (.9, 2.2, .012, .025)]), bark((.17, .11, .07)), (28, 12)); add(o, 'grip', S.lathe([(.0195, .10), (.0190, 0), (.0170, -.10)], 18, n=24), wrap((.14, .09, .06), .018), (7, 10)); [add(o, f'nail{i}', S.lathe([(.006, 0), (.0052, .004), (.0016, .006), (.0008, .034), (.0002, .036)], 8, n=9)[:, :, :] @ np.stack([unit(np.cross(V(0, 1, .1), V(np.sin(a), .1, np.cos(a)))), unit(V(np.sin(a), .1, np.cos(a))), unit(V(-np.sin(a) * .1, 1, -np.cos(a) * .1))]) + V(np.sin(a) * .036, y, np.cos(a) * .036), iron, (6, 6), share=None if i == 0 else 'nail0', ao=False) for i, (a, y) in enumerate([(0.3, .56), (2.2, .50), (4.1, .57), (5.4, .47), (1.3, .60), (3.3, .61)])]; ring(o, 'band', .43, .034, .022, iron); return dict(tip=[0, .58, 0], grip='mace', length=.8)


PROC = dict(staff_ember=staff_ember, staff_frost=staff_frost, staff_storm=staff_storm, staff_elder=staff_elder, staff_warlock=staff_warlock, wand_grimoire=wand_grimoire, sword_iron=sword_iron, sword_king=sword_king, daggers_shadow=daggers_shadow, mace_sun=mace_sun, shield_round=shield_round, bow_ash=lambda o: bow(o, False), bow_elven=lambda o: bow(o, True), club=club)
# Poly Haven models (CC0): file, axis along the weapon, axis towards the knuckles, scale, grip point along the axis, info
SCANS = dict(daggers_iron=('ornate_medieval_dagger', 'y', 'x', 1.12, -.028, dict(grip='dagger', pair=True), ['Vert.003']), mace_blessed=('ornate_medieval_mace', 'y', 'x', 1.25, .02, dict(grip='mace'), None), shield_kite=('kite_shield', 'y', 'x', 1.0, None, dict(grip='shield'), None), axe=('wooden_axe', 'y', 'z', 1.15, -.10, dict(grip='axe'), None))


def scan(name):
    f, up, fwd, k, gy, info, only = SCANS[name]; bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=f'{PH}/{f}/{f}.gltf'); obs = [x for x in bpy.data.objects if x.type == 'MESH' and (not only or x.data.name.split('.0')[0] in [n.split('.0')[0] for n in only])]; print(name, [(x.name, x.data.name) for x in bpy.data.objects if x.type == 'MESH'])
    mats = []; pos, nor, uv, idx, n = [], [], [], [], 0; tot = sum(len(x.data.loops) // 3 for x in obs); lim = 9000
    for x in obs:
        if tot > lim: m = x.modifiers.new('d', 'DECIMATE'); m.ratio = lim / tot
        me = x.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); me.calc_loop_triangles(); T = np.array([t.loops for t in me.loop_triangles]); M = np.array(x.matrix_world); vi = np.array([l.vertex_index for l in me.loops]); v = np.array([q.co for q in me.vertices]) @ M[:3, :3].T + M[:3, 3]; nn = np.array([q.vector for q in me.corner_normals]) @ np.linalg.inv(M[:3, :3]); u = np.array([q.uv for q in me.uv_layers.active.data]); mi = x.material_slots[0].material.name.split('.')[0]
        mats.append(mi) if mi not in mats else None; k_ = mats.index(mi); pos.append(v[vi]); nor.append(nn); uv.append(np.stack([u[:, 0], 1 - u[:, 1], np.full(len(u), k_)], 1)); idx.append(T + n); n += len(vi)
    P, N, U, I = map(np.concatenate, (pos, nor, uv, idx)); C = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1); P, N = C(P), C(N)          # Blender Z up to Y up
    ax = dict(x=V(1, 0, 0), y=V(0, 1, 0), z=V(0, 0, 1)); g = lambda s: ax[s[-1]] * (-1 if s[0] == '-' else 1); X, Y = g(fwd), g(up); R3 = np.stack([X, Y, np.cross(X, Y)]); P, N = P @ R3.T * k, N @ R3.T; N /= np.linalg.norm(N, axis=1, keepdims=True)
    if gy is None: P -= (P.max(0) + P.min(0)) / 2; P[:, 2] += .07 - P[:, 2].min(); info['tip'] = [0, 0, .12]
    else: P -= V((P[:, 0][np.abs(P[:, 1] - gy * k) < .02].mean()), gy * k, P[:, 2][np.abs(P[:, 1] - gy * k) < .02].mean()); info['tip'] = [0, round(float(P[:, 1].max()), 3), 0]
    m = len(mats); U = np.stack([(U[:, 2] + np.mod(U[:, 0], 1.00001)) / m, np.mod(U[:, 1], 1.00001)], 1); key = np.round(np.concatenate([P * 1e4, N * 100, U * 8000], 1)).astype(np.int64); _, a, b = np.unique(key, axis=0, return_index=True, return_inverse=True)
    img = lambda s: np.concatenate([np.asarray(Image.open(glob.glob(f'{PH}/{f}/textures/{q}_{s}_*')[0] if glob.glob(f'{PH}/{f}/textures/{q}_{s}_*') else glob.glob(f'{PH}/{f}/textures/*{s}*')[0]).convert('RGB').resize((1024, 1024), Image.LANCZOS)) for q in mats], 1)
    for s, d, q in (('diff', 'albedo', 88), ('nor_gl', 'normal', 90), ('arm', 'arm', 86)): Image.fromarray(img(s)).save(f'{OUT}/{name}_{d}.webp', quality=q, method=6)
    Image.fromarray(np.zeros((8, 8, 3), np.uint8)).save(f'{OUT}/{name}_mask.webp', lossless=True); info['length'] = round(float(np.ptp(P[:, 1])), 3); w = Writer(); w.add('weapon', dict(position=P[a], normal=N[a], uv=U[a], index=b.reshape(-1)[I].astype(np.uint32))); return w, info


def main():
    ids = sys.argv[1:] or list(PROC) + list(SCANS); os.makedirs(OUT, exist_ok=True)
    for n in ids:
        if n in SCANS: w, info = scan(n)
        else:
            LAST.clear(); o = Outfit(n, None, 1024); info = PROC[n](o); o.bake(f'{OUT}/{n}', quality=88); lods, _, _ = o.meshes(None, (1,)); w = Writer(); w.add('weapon', lods[0])
        w.save(f'{RAW}/w_{n}.glb'); r = subprocess.run(['node', HERE + '/pack.mjs', f'{RAW}/w_{n}.glb', f'{OUT}/{n}.glb', '.4', '.14'], capture_output=True, text=True); print((r.stdout.strip().splitlines() or [r.stderr[-400:]])[-1], flush=True)
        json.dump(dict(id=n, file=n, **info), open(f'{OUT}/{n}.json', 'w'))
    subprocess.run([sys.executable, HERE + '/build_manifest.py'])


if __name__ == '__main__': main()
