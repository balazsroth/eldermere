"""Melee, shields, bow and the player's own voice."""
from synth import *

KBPS = 64
SOUNDS = {}

def sound(sid, level, **meta):
    def deco(fn):
        SOUNDS[sid] = (dict(level=level, **meta), fn)
        return fn
    return deco

SW = 'swishes-sound-pack'
def swish(i): return trim(pk(SW, 'swish-%d.wav' % i)[0], -38)
def weapons(pattern): return pk('fantasy-weapons-and-apparel-sfx-library', pattern)
def clash(i): return trim(weapons('sword-knife-clash-%02d.wav' % i)[0], -45)
def bfh(kind): return [trim(x, -40) for x in pk('75-cc0-breaking-falling-hit-sfx', 'bfh1_%s_*.ogg' % kind)]
def cut(x, s, f=0.4): return fade(x[: n_(s)], 0.001, min(len(x) / SR, s) * f)
def punches(): return events(fs('241950'), rel=-20, gap=0.1, maxlen=0.35, minlen=0.06)

SWING = dict(pri=5, max=3, pitch=0.08, ref=3.5)

@sound('sword_swing', -23, **SWING)
def sword_swing():
    out = []
    for i, k in enumerate([3, 4, 6, 7, 8]):
        ring = hp(clash([1, 15, 1, 15, 1][i]), 4500)[: n_(0.3)]
        out.append(mix((pitch(swish(k), 0.82), 0, 0.02), (whoosh(0.26, 500, 2600 + 200 * i, 900, seed=30 + i), -8),
                       (fade(ring, 0.06, 0.2), -26, 0.05)))
    return out

@sound('sword_swing_heavy', -20, pri=6, max=2, pitch=0.06, ref=4)
def sword_swing_heavy():
    return [mix((pitch(swish(k), 0.6), -1, 0.1), (whoosh(0.48, 220, 1500, 350, q=1.3, peak_at=0.55, seed=40 + i), 0),
                (fade(hp(clash(1), 3800)[: n_(0.4)], 0.1, 0.25), -27, 0.18))
            for i, k in enumerate([9, 7, 8])]

@sound('dagger_swing', -25, **SWING)
def dagger_swing():
    slice_ = pk('50-rpg-sound-effects', 'knifeSlice*.ogg')
    return [mix((pitch(swish(k), 1.4), 0), (whoosh(0.15, 1400, 5200, 2600, q=2, seed=50 + i), -10),
                (cut(hp(trim(slice_[i % 2], -30), 3000), 0.16), -20, 0.02))
            for i, k in enumerate([10, 11, 12, 13])]

@sound('mace_swing', -22, **SWING)
def mace_swing():
    return [mix((pitch(swish(k), 0.62), 0, 0.05), (whoosh(0.36, 130, 700, 220, q=1.4, seed=60 + i), -4)) for i, k in enumerate([2, 5, 9])]

@sound('club_swing', -22, **SWING)
def club_swing():
    return [mix((pitch(swish(k), 0.52), -2, 0.08), (whoosh(0.44, 90, 480, 150, q=1.2, seed=70 + i), 0)) for i, k in enumerate([1, 7, 3])]

@sound('sword_draw', -23, pri=4, max=2, pitch=0.04, ref=3)
def sword_draw():
    return [trim(x, -38)[: n_(1.1)] for x in pk('rpg-sound-pack', 'sword-unsheathe*.wav')[1:5]]

@sound('sword_sheathe', -27, pri=3, max=2, pitch=0.05, ref=2.5)
def sword_sheathe():
    return [fade(trim(x, -35)[: n_(0.9)], 0.01, 0.1) for x in weapons('seax-sheathe-0*.wav')[:3]]

HIT = dict(pri=7, max=4, pitch=0.08, ref=4.5)

@sound('hit_flesh', -16, **HIT)
def hit_flesh():
    pn = pick(punches(), 5)
    wet = events(fs('344404'), rel=-20, gap=0.1, maxlen=0.25, minlen=0.04)[0]
    return [verb(mix((p, 0), (thud(105 - 6 * i, 0.2, seed=i), -5), (lp(wet, 2600), -13, 0.004), (pitch(swish(10 + i % 4), 1.1), -18)), 0.05, 0.4, 10)
            for i, p in enumerate(pn)]

@sound('hit_armor', -15, **HIT)
def hit_armor():
    met = bfh('metal_hit')
    return [verb(mix((cut(met[i], 0.5), -3), (cut(clash(c), 0.45), -5), (thud(130, 0.18, seed=10 + i), -6)), 0.08, 0.6, 8)
            for i, c in enumerate([15, 1, 5, 11, 19])]

@sound('hit_stone', -16, **HIT)
def hit_stone():
    rk = bfh('rock_falling')
    r1 = bfh('rock_hit')[0]
    pebbles = pk('80-cc0-rpg-sfx', 'stones_*.ogg')
    return [verb(mix((cut(pitch(r1, f), 0.35), 0), (cut(rk[i], 0.45), -8, 0.01), (cut(clash(c), 0.18), -13), (cut(trim(pebbles[i], -30), 0.4), -17, 0.05),
                     (thud(150, 0.12, seed=20 + i), -8)), 0.08, 0.6, 8)
            for i, (f, c) in enumerate([(1.0, 3), (0.86, 7), (1.15, 9), (0.95, 13)])]

@sound('hit_wood', -17, **HIT)
def hit_wood():
    w = bfh('wood_hit') + [trim(x, -40) for x in pk('100-cc0-sfx-2', 'sfx100v2_wood_hit_*.ogg')]
    return [verb(mix((cut(w[i], 0.45), 0), (thud(115, 0.14, seed=30 + i), -10)), 0.06, 0.5, 9) for i in range(5)]

@sound('dagger_stab', -18, **HIT)
def dagger_stab():
    st = events(fs('411742'), rel=-22, gap=0.12, maxlen=0.35, minlen=0.05)
    pn = pick(punches(), 4, seed=7)
    return [mix((cut(st[i % len(st)], 0.28), -6), (p, -3, 0.012), (pitch(swish(11 + i % 3), 1.5), -12), (thud(130, 0.12, seed=40 + i), -9))
            for i, p in enumerate(pn)]

@sound('backstab', -13, pri=8, max=2, pitch=0.05, ref=5, duck=0.15)
def backstab():
    st = events(fs('411742'), rel=-22, gap=0.12, maxlen=0.4, minlen=0.05)
    pn = pick(punches(), 3, seed=9)
    return [verb(mix((cut(st[0], 0.35), -5), (p, -2, 0.03), (thud(70, 0.4, 0.45, seed=i), 0, 0.02), (rev(hp(cut(clash(1), 0.25), 3000)), -16),
                     (modal([(2350, 1, 0.14), (3720, .6, 0.1), (5410, .3, .07)], 0.5, i), -19, 0.25)), 0.14, 0.9, 6)
            for i, p in enumerate(pn)]

@sound('mace_hit', -14, **HIT)
def mace_hit():
    pn = pick(punches(), 4, seed=11)
    met = bfh('metal_hit')
    return [verb(mix((thud(78, 0.32, 0.45, seed=50 + i), 0), (p, -3), (cut(pitch(met[(i + 2) % len(met)], 0.6), 0.45), -8),
                     (modal([(310, 1, .11), (733, .5, .08), (1190, .3, .05)], 0.4, i), -12)), 0.08, 0.6, 7)
            for i, p in enumerate(pn)]

@sound('shield_block', -14, pri=7, max=3, pitch=0.06, ref=5)
def shield_block():
    w = bfh('wood_hit') + bfh('wood_breaking')
    met = bfh('metal_hit')
    return [verb(mix((cut(pitch(w[i], 0.72), 0.45), 0), (thud(92, 0.28, seed=60 + i), -3), (cut(met[(i + 1) % len(met)], 0.3), -12),
                     (cut(clash([5, 11, 19, 3][i]), 0.25), -14)), 0.1, 0.6, 7)
            for i in range(4)]

@sound('shield_parry', -13, pri=8, max=2, pitch=0.04, ref=6, duck=0.1)
def shield_parry():
    out = []
    for i, c in enumerate([1, 15, 8]):
        f = 2050 * (1 + 0.07 * i)
        ring = modal([(f, 1, .55), (f * 1.006, .7, .5), (f * 1.52, .5, .32), (f * 2.31, .3, .2)], 1.4, i)
        out.append(verb(mix((cut(clash(c), 0.7), 0), (ring, -12), (thud(160, 0.1, seed=70 + i), -10)), 0.16, 1.2, 4.5))
    return out

@sound('shield_bash', -13, pri=7, max=2, pitch=0.05, ref=5)
def shield_bash():
    w, met = bfh('wood_hit'), bfh('metal_hit')
    pn = pick(punches(), 3, seed=13)
    return [verb(mix((thud(68, 0.4, 0.42, seed=80 + i), 0), (cut(pitch(w[i], 0.65), 0.45), -3, 0.01), (cut(met[i + 2], 0.4), -10, 0.01),
                     (p, -6), (whoosh(0.2, 200, 800, 300, seed=i), -15)), 0.1, 0.7, 7)
            for i, p in enumerate(pn)]

# ---- bow ------------------------------------------------------------------
@sound('bow_draw', -27, pri=4, max=2, pitch=0.05, ref=2.5)
def bow_draw():
    sq = [trim(x, -30) for x in weapons('quiver-leather-squeeze-*.wav')]
    cr = pk('50-rpg-sound-effects', 'creak*.ogg')
    out = []
    for i, (a, b) in enumerate([(0, 6), (2, 9), (4, 11)]):
        stretch = pitch(trim(cr[i], -30), 1.7)
        body = mix((cut(sq[a], 0.5), -4), (cut(sq[b], 0.45), -6, 0.3), (fade(cut(stretch, 0.6), 0.15, 0.2), -9, 0.12))
        out.append(fade(body[: n_(0.95)], 0.05, 0.2))
    return out

@sound('bow_release', -19, pri=6, max=3, pitch=0.05, ref=4)
def bow_release():
    rel = [trim(fs('394179'), -40), trim(fs('384918'), -36), trim(fs('536068'), -40)]
    return [verb(mix((cut(r, 0.45, 0.6), 0), (pluck(98 + 9 * i, 0.3, 0.97, 0.35, i), -9), (whoosh(0.24, 900, 3600, 1500, q=2.2, peak_at=0.2, seed=90 + i), -10, 0.02)),
                 0.06, 0.5, 9)
            for i, r in enumerate(rel)]

@sound('arrow_flyby', -24, pri=4, max=3, pitch=0.12, ref=3)
def arrow_flyby():
    fe = weapons('arrow-feathers-0*.wav')
    return [mix((whoosh(0.3, 1500, 4200 - 300 * i, 900, q=3.5, peak_at=0.55, seed=100 + i), 0), (cut(hp(trim(fe[i], -30), 2000), 0.25), -18, 0.05))
            for i in range(3)]

def arrow_hit(): return [trim(fs('205938'), -40), trim(fs('534956'), -40)]

@sound('arrow_hit_flesh', -18, **HIT)
def arrow_hit_flesh():
    a = arrow_hit()[0]
    pn = pick(punches(), 4, seed=15)
    return [mix((cut(pitch(a, f), 0.3), -4), (p, -2), (thud(120, 0.14, seed=110 + i), -8)) for i, (f, p) in enumerate(zip([0.8, 0.9, 0.75, 0.85], pn))]

@sound('arrow_hit_wood', -19, **HIT)
def arrow_hit_wood():
    a = arrow_hit()
    w = bfh('wood_hit') + bfh('wood_breaking')
    q = lambda f, s: modal([(f, 1, .05), (f * 2.7, .4, .03)], 0.25, s)
    return [verb(mix((cut(pitch(a[i % 2], p), 0.6), 0), (cut(w[i], 0.2), -12), (q(240 + 35 * i, i), -12, 0.01)), 0.07, 0.5, 9)
            for i, p in enumerate([1.0, 1.0, 0.86, 1.13])]

@sound('arrow_hit_stone', -20, **HIT)
def arrow_hit_stone():
    a = arrow_hit()[0]
    r = bfh('rock_hit')[0]
    wsh = weapons('arrow-return-to-quiver-0*.wav')
    return [verb(mix((cut(hp(a, 800), 0.25), -3), (cut(pitch(r, 1.9 + 0.2 * i), 0.15), -4), (cut(trim(wsh[i], -30), 0.3), -13, 0.06)), 0.1, 0.6, 8)
            for i in range(3)]

# ---- player voice ---------------------------------------------------------
VOICE = dict(pri=6, max=2, pitch=0.04, ref=3.5, rev=0.8)

def vclean(x, lo=75, maxlen=1.0): return fade(hp(trim(x, -34)[: n_(maxlen)], lo), 0.006, min(0.12, min(len(x) / SR, maxlen) * 0.3))
def strain(i): return pk('15-vocal-male-strainhurtpainjump-sounds', 'slightscream-%02d.flac' % i)[0]
def male(name): return pk('11-male-human-paindeath-sounds', name + '.wav')[0]
def fem(): return events(fs_or_pack_female(), rel=-24, gap=0.14, maxlen=1.3, minlen=0.15)
def fs_or_pack_female(): return pk('female-hurt-grunts-groans', '*.ogg')[0]
def skyrae(): return events(fs('368843'), rel=-24, gap=0.14, maxlen=1.6, minlen=0.15)

@sound('effort_m', -23, **VOICE)
def effort_m():
    ev = [vclean(strain(i), maxlen=0.45) for i in range(1, 16)]
    short = sorted(ev, key=len)
    return short[:6]

@sound('effort_f', -23, **VOICE)
def effort_f():
    a, b = skyrae(), fem()
    short = sorted(b, key=len)[:3]
    return [vclean(x, 130, 0.45) for x in [a[0], a[1], a[3]] + short]

@sound('hurt_m', -19, **VOICE)
def hurt_m():
    return [vclean(male('pain%d' % i), maxlen=0.8) for i in (1, 2, 3, 4, 5, 6)]

@sound('hurt_f', -19, **VOICE)
def hurt_f():
    b = fem()
    mid = sorted(b, key=len)[2:7]
    return [vclean(x, 130, 0.8) for x in mid] + [vclean(skyrae()[5], 130, 0.8)]

@sound('death_m', -18, pri=8, max=2, pitch=0.03, ref=5)
def death_m():
    return [verb(vclean(male(n), maxlen=1.8), 0.14, 0.9, 5) for n in ('die1', 'die2', 'deathh')]

@sound('death_f', -18, pri=8, max=2, pitch=0.03, ref=5)
def death_f():
    b = sorted(fem(), key=len)
    a = skyrae()
    return [verb(vclean(x, 130, 1.7), 0.14, 0.9, 5) for x in (a[4], b[-1], b[-2])]
