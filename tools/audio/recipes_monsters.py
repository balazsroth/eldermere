"""Creature voices: wolves, spiders, bandits, the drowned, wraiths, the golem and the Drowned King."""
from synth import *
from scipy import signal

KBPS = 56
SOUNDS = {}

def sound(sid, level, **meta):
    def deco(fn):
        SOUNDS[sid] = (dict(level=level, **meta), fn)
        return fn
    return deco

def t_(x, th=-40): return trim(x, th)
def cut(x, s, f=0.4): return fade(x[: n_(s)], 0.001, min(len(x) / SR, s) * f)
def seg(x, a, dur, fin=0.01, fout=0.3): return fade(x[n_(a): n_(a + dur)], fin, min(fout, dur * 0.6))
def ev(x, **kw):
    a = dict(rel=-24, gap=0.14, maxlen=2.0, minlen=0.2); a.update(kw)
    return events(x, **a)
def loudest(segs, n): return sorted(segs, key=lambda e: -float(np.sqrt(np.mean(e ** 2))))[:n]
def bfh(kind): return [t_(x) for x in pk('75-cc0-breaking-falling-hit-sfx', 'bfh1_%s_*.ogg' % kind)]
def cre(p): return [t_(x) for x in pk('80-cc0-creature-sfx', p)]
def water(i): return t_(pk('40-cc0-water-splash-slime-sfx', 'splash_*.ogg')[i])

IDLE = dict(pri=3, max=2, pitch=0.07, ref=6)
ATTACK = dict(pri=6, max=3, pitch=0.07, ref=6)
HURT = dict(pri=5, max=3, pitch=0.09, ref=5)
DEATH = dict(pri=7, max=3, pitch=0.05, ref=7)

# ---- wolf ------------------------------------------------------------------
def dog_growls(): return loudest(ev(fs('122183'), gap=0.25, maxlen=1.8, minlen=0.6), 4)
def snarl(): return t_(fs('260776'), -30)
def wgrowl(): return t_(fs('338674'), -34)
def whines(): return ev(fs('701268'), rel=-22, gap=0.2, maxlen=2.0, minlen=0.25)

@sound('wolf_growl', -23, **IDLE)
def wolf_growl():
    g = dog_growls()
    return [fade(pitch(x, 0.78), 0.05, 0.25) for x in g[:3]] + [pitch(wgrowl(), 0.9)[: n_(2.2)]]

@sound('wolf_howl', -17, pri=8, max=2, pitch=0.04, ref=22, rev=0.8)
def wolf_howl():
    x = hp(fs('500646'), 220)
    return [verb(seg(x, a, d, 0.25, 0.9), 0.3, 2.2, 2.0, 3000) for a, d in [(1.8, 4.6), (29.2, 4.8), (40.6, 4.8)]]

@sound('wolf_attack', -17, **ATTACK)
def wolf_attack():
    s, w = snarl(), wgrowl()
    bite = [t_(x) for x in pk('rpg-sound-pack', 'bite-small*.wav')]
    return [mix((cut(pitch(s, f), 1.0), 0), (cut(pitch(w, 1.25), 0.6), -7), (cut(bite[i], 0.3), -10, 0.22)) for i, f in enumerate([0.82, 0.95, 0.73])]

@sound('wolf_hurt', -19, **HURT)
def wolf_hurt():
    w = sorted(ev(fs('825629'), rel=-20, gap=0.08, maxlen=0.6, minlen=0.15), key=lambda e: -float(np.max(np.abs(e))))[:2]
    q = whines()
    short = sorted(q, key=len)[:2]
    return [fade(pitch(x, f), 0.008, 0.12) for x, f in zip(w + short, [0.72, 0.68, 0.85, 0.9])]

@sound('wolf_death', -18, **DEATH)
def wolf_death():
    q = sorted(whines(), key=len, reverse=True)
    s = snarl()
    return [verb(mix((pitch(q[i], 0.72 - 0.04 * i), 0), (cut(pitch(s, 0.7), 0.4), -8), (thud(80, 0.35, seed=i), -13, 0.9))[: n_(2.4)], 0.12, 0.9, 5) for i in range(2)]

# ---- spider -----------------------------------------------------------------
def svoice(): return loudest(ev(fs('395395'), rel=-26, gap=0.2, maxlen=1.2, minlen=0.15), 5)
def chatter(): return t_(pk('spider-chattering', '*.wav')[0])
def hiss(seed, d=0.9):
    y = bp(noise(d, 'white', seed), 2200, 9000, 2)
    return y * env_points(d, [(0, 0), (0.08, 1), (d * 0.6, 0.7), (d, 0)]) * (0.75 + 0.25 * np.sin(2 * np.pi * 31 * np.arange(n_(d)) / SR))

@sound('spider_hiss', -23, **IDLE)
def spider_hiss():
    v, c = svoice(), chatter()
    return [mix((hiss(600 + i), 0), (pitch(v[i], 1.25), -10), (seg(c, 0.3 + i * 1.3, 0.8), -9)) for i in range(3)]

@sound('spider_skitter', -29, pri=2, max=2, pitch=0.1, ref=4)
def spider_skitter():
    c = chatter()
    L_ = len(c) / SR - 0.75
    return [seg(c, L_ * k, 0.7, 0.04, 0.2) for k in (0.05, 0.35, 0.65, 0.95)]

@sound('spider_attack', -19, **ATTACK)
def spider_attack():
    v, c = svoice(), chatter()
    bite = [t_(x) for x in pk('rpg-sound-pack', 'bite-small*.wav')]
    return [mix((cut(pitch(v[i], 1.15), 0.8), -2), (hiss(610 + i, 0.5), -6), (cut(bite[i], 0.3), -6, 0.2), (seg(c, 2 + i, 0.4), -10)) for i in range(3)]

@sound('spider_hurt', -20, **HURT)
def spider_hurt():
    v = svoice()
    bug = cre('bug_*.ogg')
    return [mix((cut(pitch(v[i], 1.55), 0.45), 0), (cut(bug[i], 0.4), -7)) for i in range(4)]

@sound('spider_death', -19, **DEATH)
def spider_death():
    v, c = svoice(), chatter()
    slime = [t_(x) for x in pk('40-cc0-water-splash-slime-sfx', 'slime_*.ogg')]
    return [verb(mix((pitch(v[i], 0.72), 0), (hiss(620 + i, 1.2), -9, 0.1), (pitch(seg(c, 1 + i * 2, 1.0, 0.01, 0.8), 0.7), -8, 0.3), (cut(slime[i], 0.5), -11, 0.05)), 0.1, 0.8, 5)
            for i in range(2)]

# ---- bandits -----------------------------------------------------------------
def voice(name): return t_(pk('male-gruntyelling-sounds', name + '.wav')[0], -32)
def pain(name): return t_(pk('11-male-human-paindeath-sounds', name + '.wav')[0], -34)
def v_(x, lim=1.2): return fade(hp(x[: n_(lim)], 80), 0.006, min(len(x) / SR, lim) * 0.25)

@sound('bandit_alert', -20, pri=5, max=2, pitch=0.05, ref=9)
def bandit_alert():
    return [verb(v_(voice(n), 1.6), 0.12, 0.9, 5) for n in ('yell1', '1yell1', '1yell9', '3yell4')]

@sound('bandit_attack', -21, **ATTACK)
def bandit_attack():
    return [v_(voice('3grunt%d' % i), 0.7) for i in range(1, 7)]

@sound('bandit_hurt', -21, **HURT)
def bandit_hurt():
    return [v_(pitch(pain(n), 0.9), 0.7) for n in ('pain1', 'pain3', 'pain5', 'painh', 'paino')]

@sound('bandit_death', -19, **DEATH)
def bandit_death():
    return [verb(v_(pitch(pain(n), 0.88), 2.0), 0.14, 0.9, 5) for n in ('die1', 'die2', 'deathh')]

# ---- the drowned --------------------------------------------------------------
def wet(x, seed, cutoff=2100):
    """A voice from a throat full of lake water."""
    t = np.arange(len(x)) / SR
    r = rng(seed)
    d = 40 * np.sin(2 * np.pi * 5.3 * t + r.uniform(0, 6)) + 22 * np.sin(2 * np.pi * 11.7 * t)
    y = np.interp(np.arange(len(x)) + d, np.arange(len(x)), x)
    y = lp(y + 0.6 * np.concatenate([np.zeros(n_(0.028)), y])[: len(y)], cutoff)
    b = t_(pk('40-cc0-water-splash-slime-sfx', 'loop_bubbles_*.ogg')[seed % 2])
    b = np.tile(b, int(len(y) / len(b)) + 1)[: len(y)]
    e = np.abs(signal.hilbert(y))
    e = lp(e, 8)
    return mix((y, 0), (b * np.maximum(0, e) / (e.max() + 1e-9), -13))

def zombie(sid, th=-36): return t_(fs(sid), th)
def moans(): return loudest(ev(fs('58626'), rel=-20, gap=0.25, maxlen=2.4, minlen=0.6), 6)

@sound('drowned_moan', -23, **IDLE)
def drowned_moan():
    m = moans()
    src = [zombie('426628'), zombie('196723'), m[0], m[3]]
    return [verb(fade(wet(pitch(x, 0.82), i)[: n_(3.2)], 0.1, 0.5), 0.2, 1.3, 3.5) for i, x in enumerate(src)]

@sound('drowned_attack', -19, **ATTACK)
def drowned_attack():
    m = moans()
    return [mix((wet(pitch(cut(m[i], 0.9), 0.95), i, 3200), 0), (cut(water(i + 1), 0.6), -11)) for i in (1, 2, 4)]

@sound('drowned_hurt', -21, **HURT)
def drowned_hurt():
    m = moans()
    return [mix((wet(pitch(cut(m[i], 0.5), 1.12), i, 2800), 0), (cut(water(i + 3), 0.35), -7)) for i in (0, 2, 3, 5)]

@sound('drowned_death', -19, **DEATH)
def drowned_death():
    gur = t_(pk('40-cc0-water-splash-slime-sfx', 'loop_bubbles_*.ogg')[0])
    gur = np.tile(gur, 4)[: n_(1.6)] * env_points(1.6, [(0, 0), (0.2, 1), (1.6, 0)])[: len(np.tile(gur, 4)[: n_(1.6)])]
    return [verb(mix((wet(pitch(x, 0.66), 7 + i, 1600)[: n_(2.6)], 0), (cut(water(9 + i), 1.0), -9, 1.1), (lp(gur, 2500), -9, 0.9)), 0.18, 1.4, 3.2)
            for i, x in enumerate([zombie('426628'), moans()[1]])]

# ---- wraith -------------------------------------------------------------------
def whisp(a, d): return seg(hp(fs('175944'), 250), a, d, 0.15, 0.6)
def ghost(a, d): return seg(hp(fs('194628'), 250), a, d, 0.15, 0.6)

def wail(f0, f1, dur, seed):
    """A keening cry: harmonics through vowel formants with a trembling pitch, plus breath."""
    t = np.arange(n_(dur)) / SR
    r = rng(seed)
    f = np.interp(t, [0, dur * 0.25, dur], [f0 * 0.8, f0, f1]) * (1 + 0.025 * np.sin(2 * np.pi * 6.5 * t) + 0.01 * np.sin(2 * np.pi * 17 * t + 1))
    y = np.zeros_like(t)
    for det in (0.994, 1.0, 1.008):
        ph = 2 * np.pi * np.cumsum(f * det) / SR + r.uniform(0, 6)
        for k in range(1, 12): y += np.sin(k * ph) / k ** 1.1
    y = bp(y, 600, 1300, 1) + 0.6 * bp(y, 2200, 3400, 1) + hp(noise(dur, 'white', seed), 2500) * np.max(np.abs(y)) * 0.12
    return norm(y * env_points(dur, [(0, 0), (dur * 0.18, 1), (dur * 0.6, 0.75), (dur, 0)]))

@sound('wraith_whisper', -27, pri=3, max=2, pitch=0.05, ref=6)
def wraith_whisper():
    return [verb(mix((whisp(a, 2.0), 0), (rev(ghost(b, 1.6)), -6, 0.3)), 0.45, 2.2, 2.2) for a, b in [(0.8, 5.0), (7.6, 22.0), (14.2, 41.0)]]

@sound('wraith_attack', -18, **ATTACK)
def wraith_attack():
    return [verb(mix((rev(wail(520 + 60 * i, 380, 0.45, i)), -9), (wail(820 + 110 * i, 430, 1.1, 10 + i), 0, 0.4), (whisp(3.0 + 5 * i, 0.9), -6, 0.3),
                     (whoosh(0.7, 500, 3000, 900, q=2, peak_at=0.6, seed=630 + i), -8)), 0.4, 2.0, 2.4)
            for i in range(3)]

@sound('wraith_hurt', -21, **HURT)
def wraith_hurt():
    return [verb(mix((wail(1000 + 90 * i, 620, 0.45, 20 + i), 0), (rev(whisp(4.0 + i, 0.4)), -6)), 0.35, 1.6, 3.0) for i in range(3)]

@sound('wraith_death', -19, **DEATH)
def wraith_death():
    return [verb(mix((wail(760 + 80 * i, 150, 2.4, 30 + i), -2), (rev(whisp(1.0 + 6 * i, 2.2)), -2), (rev(shimmer(1.2, 900, 30, seed=40 + i)), -13, 1.0),
                     (whoosh(1.8, 2500, 700, 150, q=1.5, peak_at=0.3, seed=640 + i), -8, 0.6)), 0.5, 3.0, 1.7)
            for i in range(2)]

# ---- golem --------------------------------------------------------------------
def slab(a, d): return seg(t_(fs('844329')), a, d, 0.05, 0.4)
def rumble(d, seed): return lp(noise(d, 'brown', seed), 220) * env_points(d, [(0, 0), (d * 0.2, 1), (d * 0.7, 0.7), (d, 0)])
def stones(): return [t_(x) for x in pk('80-cc0-rpg-sfx', 'stones_*.ogg')]
def groan(f, d):
    g = t_(fs('469123'))
    return fade(lp(pitch(g, f), 700)[: n_(d)], 0.06, d * 0.4)

@sound('golem_idle', -23, **IDLE)
def golem_idle():
    return [verb(mix((pitch(slab(6.3 + i * 1.6, 1.4), 0.75), 0), (rumble(1.8, 650 + i), -5), (cut(stones()[i], 0.6), -13, 0.5), (groan(0.42, 1.8), -12)), 0.18, 1.2, 3.8)
            for i in range(3)]

@sound('golem_step', -17, pri=5, max=3, pitch=0.07, ref=9)
def golem_step():
    r = bfh('rock_falling')
    return [verb(mix((thud(48, 0.6, 0.5, seed=i), 0), (lp(cut(pitch(r[i], 0.6), 0.6), 3000), -8, 0.02), (cut(stones()[i], 0.5), -15, 0.12)), 0.12, 0.9, 5, 2500) for i in range(4)]

@sound('golem_attack', -15, pri=7, max=2, pitch=0.05, ref=10)
def golem_attack():
    r = bfh('rock_breaking')
    return [verb(mix((pitch(slab(7.0 + i, 0.8), 0.9), -4), (groan(0.55, 1.0), -7), (whoosh(0.6, 100, 700, 200, q=1, peak_at=0.6, seed=660 + i), -7, 0.2),
                     (thud(44, 0.7, 0.4, seed=i), -2, 0.65), (cut(pitch(r[i], 0.75), 0.9), -5, 0.65)), 0.14, 1.0, 4.5, 3000)
            for i in range(2)]

@sound('golem_hurt', -18, **HURT)
def golem_hurt():
    r = bfh('rock_breaking')
    h = bfh('rock_hit')[0]
    return [verb(mix((cut(pitch(h, 0.6 + 0.08 * i), 0.5), -2), (cut(r[i], 0.6), -5), (groan(0.62 - 0.04 * i, 0.8), -5, 0.03)), 0.14, 0.9, 5) for i in range(3)]

@sound('golem_death', -13, pri=9, max=1, pitch=0.02, ref=14, duck=0.2)
def golem_death():
    r, f = bfh('rock_breaking'), bfh('rock_falling')
    lay = [(groan(0.36, 3.0), -3), (rumble(3.6, 670), -3), (pitch(slab(2.0, 3.0), 0.6), -8), (thud(36, 1.4, 0.4, seed=7), 0, 1.7)]
    for i in range(3): lay.append((pitch(r[i], 0.6 + 0.1 * i), -3 - i, 0.2 + i * 0.55))
    for i in range(8): lay.append((pitch(f[i], 0.7 + 0.06 * i), -7 - (i % 3) * 3, 1.5 + i * 0.2))
    return [verb(mix(*lay), 0.22, 1.8, 2.6, 3000)]

# ---- the Drowned King -----------------------------------------------------------
def lion(): return t_(fs('469123'))
def deep(): return t_(fs('222523'))
def troll(i): return cre('troll_*.ogg')[i % 3]

@sound('king_roar', -12, pri=10, max=1, pitch=0.02, ref=30, duck=0.5)
def king_roar():
    return [verb(mix((pitch(lion(), 0.7), 0), (pitch(deep(), 0.66), -4, 0.15), (choir((73.42, 77.78, 110.0), 3.6, 'oh', 5, seed=50 + i, attack=0.2, release=2.0, breath=0.5), -10, 0.1),
                     (pitch(troll(i), 0.55), -9, 0.1), (rumble(3.5, 680 + i), -8)), 0.4, 2.8, 1.8, 3500)
            for i in range(2)]

@sound('king_attack', -16, pri=8, max=2, pitch=0.05, ref=16)
def king_attack():
    return [verb(mix((cut(pitch(deep(), f), 1.3), 0), (pitch(troll(i), 0.62), -6), (choir((73.42, 103.83), 1.2, 'oh', 3, seed=60 + i, attack=0.03, release=0.8, breath=0.6), -11),
                     (whoosh(0.8, 120, 900, 250, q=1, peak_at=0.55, seed=690 + i), -9, 0.2)), 0.25, 1.8, 2.8, 3500)
            for i, f in enumerate([0.78, 0.68, 0.9])]

@sound('king_hurt', -17, pri=7, max=2, pitch=0.06, ref=14)
def king_hurt():
    t = t_(fs('345736'))
    return [verb(mix((cut(pitch(t, f), 0.9), 0), (cut(pitch(troll(i + 1), 0.7), 0.8), -5), (cut(water(i + 2), 0.5), -14)), 0.22, 1.4, 3.2, 3500)
            for i, f in enumerate([0.85, 0.72, 0.98])]

@sound('king_death', -12, pri=10, max=1, pitch=0.0, ref=30, duck=0.7)
def king_death():
    bell_ = seg(fs('147913'), 13.66, 5.0, 0.002, 3.0)
    g = lion()
    return [verb(mix((pitch(g, 0.6), 0), (lp(pitch(g, 0.42), 1200), -4, 2.4), (choir((73.42, 110.0, 116.54, 174.61), 6.0, 'oh', 5, seed=70, attack=1.0, release=3.5, breath=0.4), -8, 1.0),
                     (rumble(5.0, 700), -7, 1.0), (lp(pitch(bell_, 0.7), 1500), -6, 5.0), (cut(water(12), 1.5), -12, 3.8)), 0.45, 3.4, 1.4, 3000)]

# ---- loops ---------------------------------------------------------------------
def looped(x, dur, xf=0.5):
    need = n_(dur) + n_(xf)
    while len(x) < need: x = np.concatenate([x[:-n_(0.2)], fade(x, 0.2, 0)])
    return loopify(x[:need], xf)[: n_(dur)]

L = dict(loop=True, pri=3, pitch=0.03, rev=0.5)

@sound('wraith_loop', -30, ref=4, **L)
def wraith_loop():
    a = looped(hp(fs('175944'), 300)[n_(9):], 6.0, 1.0)
    b = looped(rev(hp(fs('194628'), 300)[n_(30): n_(40)]), 6.0, 1.0)
    return norm(a) + norm(b) * 0.6

@sound('golem_loop', -28, ref=6, **L)
def golem_loop():
    d = 5.0
    return norm(looped(lp(pitch(t_(fs('844329'))[n_(5):], 0.6), 900), d, 0.8)) + norm(looped(lp(noise(d + 1, 'brown', 71), 160), d, 0.8)) * 0.8
