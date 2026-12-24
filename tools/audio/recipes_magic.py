"""Spell families, abilities, support spells and their looping textures."""
from synth import *
from scipy import signal

KBPS = 56
SOUNDS = {}

def sound(sid, level, **meta):
    def deco(fn):
        SOUNDS[sid] = (dict(level=level, **meta), fn)
        return fn
    return deco

CAST = dict(pri=6, max=3, pitch=0.05, ref=4.5)
IMPACT = dict(pri=7, max=3, pitch=0.06, ref=7)
BIG = dict(pri=8, max=2, pitch=0.03, ref=12, duck=0.25)

def cut(x, s, f=0.4): return fade(x[: n_(s)], 0.001, min(len(x) / SR, s) * f)
def seg(x, a, dur, fin=0.005, fout=0.3): return fade(x[n_(a): n_(a + dur)], fin, min(fout, dur * 0.7))
def t_(x): return trim(x, -42)
def ice(i): return t_(pk('ice-electricity-magic', 'qubodupIceDamage0*.flac')[i % 8])
def elec(i): return t_(pk('ice-electricity-magic', 'qubodupElectricityDamage0*.flac')[i % 2])
def spellfire(i): return t_(pk('80-cc0-rpg-sfx', 'spell_fire_0*.ogg')[i % 7])
def growth(i): return t_(pk('growth-spell', 'qubodupGrowthSpell0*.flac')[i % 3])
def earth(): return t_(pk('earth-element-magic-spell', '*.flac')[0])
def drain(i): return t_(pk('energy-drain', 'qubodup*.ogg')[i % len(pk('energy-drain', 'qubodup*.ogg'))])
def blast(i):
    ev = events(fs('802725'), rel=-30, gap=0.25, maxlen=2.6, minlen=0.3)
    return ev[i % len(ev)]
def puffs():
    return events(fs('761330'), rel=-24, gap=0.2, maxlen=1.1, minlen=0.25)
def zap(): return t_(fs('512471'))
def thunder(): return t_(fs('840628'))
def freeze(): return t_(fs('723875'))
def shatter(): return t_(fs('608685'))
def icebreak(): return t_(fs('422633'))
def explosion(): return t_(pk('100-cc0-sfx', 'explosion.ogg')[0])
def rocks(kind='breaking'): return [t_(x) for x in pk('75-cc0-breaking-falling-hit-sfx', 'bfh1_rock_%s_*.ogg' % kind)]

D3, F3, A3, Bb3, D4, Eb4, F4, G4, Ab4, A4, D5, F5, A5 = 146.83, 174.61, 220.0, 233.08, 293.66, 311.13, 349.23, 392.0, 415.3, 440.0, 587.33, 698.46, 880.0

# ---- fire -----------------------------------------------------------------
@sound('fire_cast', -19, **CAST)
def fire_cast():
    p = puffs()
    return [verb(mix((cut(p[i * 3 % len(p)], 0.85), 0), (cut(spellfire(i), 0.8), -6), (whoosh(0.45, 180, 1400, 400, q=1, seed=200 + i), -9)), 0.1, 0.7, 6)
            for i in range(4)]

@sound('fire_impact', -15, **IMPACT)
def fire_impact():
    out = []
    for i, f in enumerate([1.0, 0.9, 1.12]):
        out.append(verb(mix((cut(pitch(explosion(), f), 1.3, 0.6), 0), (cut(seg(fs('683179'), 0, 1.2), 1.2), -4), (thud(60, 0.6, 0.4, seed=i), -3),
                            (cut(spellfire(i + 3), 0.9), -10, 0.1)), 0.18, 1.2, 3.8))
    return out

@sound('fire_explosion', -12, **BIG)
def fire_explosion():
    return [verb(mix((explosion(), 0), (cut(pitch(blast(i), 0.75), 1.8, 0.6), -5), (thud(46, 1.1, 0.4, seed=i), -1),
                     (cut(seg(fs('683179'), 0, 1.5), 1.5), -5), (pitch(rocks('falling')[i], 0.8), -14, 0.3)), 0.3, 1.8, 2.6)
            for i in range(2)]

# ---- frost ----------------------------------------------------------------
@sound('frost_cast', -20, **CAST)
def frost_cast():
    fr = freeze()
    return [verb(mix((cut(ice(i), 0.7), -4), (seg(fr, 0.6 + i * 1.1, 0.8, 0.05), -6), (whoosh(0.5, 900, 6500, 3000, q=2.5, seed=210 + i), -7),
                     (shimmer(0.5, 2200, 26, seed=i), -13)), 0.2, 1.1, 4.5, 8000)
            for i in range(3)]

@sound('frost_impact', -16, **IMPACT)
def frost_impact():
    s, b = shatter(), icebreak()
    return [verb(mix((cut(pitch(s, f), 0.9, 0.6), -2), (cut(pitch(b, f * 0.9), 0.8), -3), (cut(ice(i + 3), 0.6), -6), (thud(120, 0.25, seed=i), -9),
                     (shimmer(0.4, 2900, 30, seed=5 + i), -18)), 0.16, 1.0, 4.5, 8000)
            for i, f in enumerate([1.0, 1.18, 0.86])]

@sound('frost_nova', -13, **BIG)
def frost_nova():
    fr = freeze()
    return [verb(mix((seg(fr, 0.5, 2.2, 0.02, 0.9), -1), (cut(pitch(shatter(), 0.72), 1.3), -3), (whoosh(0.9, 250, 5200, 1200, q=1.2, peak_at=0.18, seed=220 + i), 0),
                     (thud(64, 0.6, 0.45, seed=i), -6), (shimmer(1.6, 1800, 40, seed=8 + i), -12, 0.15)), 0.28, 1.8, 2.8, 7000)
            for i in range(2)]

# ---- lightning ------------------------------------------------------------
@sound('lightning_cast', -19, **CAST)
def lightning_cast():
    z = zap()
    return [verb(mix((z, -3), (pitch(z, 0.7), -5, 0.09), (cut(elec(i), 0.7), -4), (pitch(z, 1.3), -10, 0.22),
                     (whoosh(0.3, 2000, 6000, 1500, q=2, seed=230 + i), -13)), 0.12, 0.7, 6, 9000)
            for i in range(3)]

@sound('lightning_impact', -13, **IMPACT)
def lightning_impact():
    th = thunder()
    z = zap()
    return [verb(mix((seg(th, 0, 1.3 + 0.2 * i, 0.001, 0.9), 0), (z, -5), (pitch(z, 0.55), -7, 0.02), (cut(elec(i), 0.6), -8), (thud(55, 0.5, 0.4, seed=i), -7)),
                 0.12, 1.2, 3.5, 8000)
            for i in range(3)]

@sound('chain_lightning', -14, pri=8, max=2, pitch=0.04, ref=9)
def chain_lightning():
    z = zap()
    th = thunder()
    out = []
    for k in range(2):
        r = rng(40 + k)
        lay = [(seg(th, 0, 0.9, 0.001, 0.6), -5), (cut(elec(k), 1.0), -5)]
        for j, t0 in enumerate([0.0, 0.11, 0.2, 0.33, 0.47]):
            lay.append((pitch(z, r.uniform(0.6, 1.5)), -3 - j * 1.6, t0 + r.uniform(0, 0.03)))
        out.append(verb(mix(*lay), 0.18, 1.0, 4.5, 8000))
    return out

# ---- arcane ---------------------------------------------------------------
def harmony(notes, dur, seed=0, attack=0.02, decay=0.5):
    y = sum(tone(f, dur, ((1, 1), (2, 0.35), (3.01, 0.12)), vib=0.004, detune=0.003, seed=seed + i) for i, f in enumerate(notes))
    return norm(y * env_ad(n_(dur), attack, decay))

@sound('arcane_cast', -20, **CAST)
def arcane_cast():
    w = t_(fs('876167'))
    return [verb(mix((cut(pitch(w, f), 1.0), 0), (harmony(n, 0.8, i, 0.03, 0.28), -13), (shimmer(0.45, 1400, 30, seed=12 + i, rise=0.35), -13),
                     (whoosh(0.4, 300, 2400 + 300 * i, 800, q=3, seed=240 + i), -10)), 0.2, 1.1, 4.5)
            for i, (f, n) in enumerate(zip([1.0, 1.12, 0.92], [(D4, A4, D5), (F4, A4, D5), (A3, D4, A4)]))]

@sound('arcane_impact', -15, **IMPACT)
def arcane_impact():
    c = t_(fs('879797'))
    return [verb(mix((cut(blast(i), 1.2, 0.6), 0), (cut(pitch(c, f), 1.2), -10), (thud(72, 0.45, 0.4, seed=i), -5), (harmony((D3, A3, Eb4), 0.8, 20 + i, 0.005, 0.2), -12)),
                 0.22, 1.3, 3.5)
            for i, f in enumerate([1.0, 0.84, 1.12])]

@sound('arcane_shield', -18, pri=7, max=2, pitch=0.03, ref=5)
def arcane_shield():
    c = t_(fs('802726'))
    return [verb(mix((seg(c, 0, 1.6, 0.15, 0.8), -4), (fade(harmony((D3, A3, D4, A4), 1.6, 3, 0.45, 0.6), 0.01, 0.5), -5),
                     (shimmer(1.1, 1200, 24, seed=30 + i, rise=0.5), -12), (whoosh(0.8, 150, 1600, 500, q=1.5, peak_at=0.65, seed=250 + i), -8),
                     (modal([(587.33, 1, .9), (880, .6, .7), (1760, .2, .4)], 1.6, i), -10, 0.38)), 0.25, 1.4, 3.5)
            for i in range(2)]

@sound('blink', -18, pri=7, max=2, pitch=0.05, ref=5)
def blink():
    sp = t_(fs('880771'))
    w = t_(fs('876167'))
    return [verb(mix((rev(cut(pitch(w, 1.5), 0.45)), -2), (thud(180, 0.14, 0.3, seed=i), -4, 0.42), (cut(pitch(sp, 1.0 + 0.1 * i), 0.8), -11, 0.42),
                     (whoosh(0.35, 4000, 900, 250, q=2, peak_at=0.08, seed=260 + i), -6, 0.43)), 0.2, 1.0, 5)
            for i in range(2)]

# ---- holy -----------------------------------------------------------------
@sound('holy_cast', -20, **CAST)
def holy_cast():
    sp = t_(fs('880771'))
    return [verb(mix((choir(n, 1.1, 'ah', 4, seed=i, attack=0.09, release=0.6), -3), (bell(D5 * f, 1.2, 0.6, i, 0.7), -10), (cut(sp, 1.0), -14),
                     (whoosh(0.45, 700, 3800, 2000, q=2, seed=270 + i), -12)), 0.3, 1.8, 2.8, 6000)
            for i, (n, f) in enumerate([((D4, A4), 1.0), ((F4, A4), 1.5), ((A3, D4), 1.189)])]

@sound('holy_impact', -16, **IMPACT)
def holy_impact():
    return [verb(mix((bell(D4 * f, 1.8, 0.9, i, 0.8), -3), (choir((D4, A4, D5), 1.3, 'ah', 4, seed=10 + i, attack=0.015, release=0.9), -5),
                     (cut(blast(2), 0.9, 0.6), -7), (thud(95, 0.3, seed=i), -6), (shimmer(0.7, 2000, 30, seed=33 + i), -15)), 0.28, 1.8, 2.8, 6000)
            for i, f in enumerate([1.0, 1.189, 0.891])]

@sound('smite', -13, **BIG)
def smite():
    th = thunder()
    return [verb(mix((rev(shimmer(0.5, 1500, 50, seed=50 + i)), -9), (seg(th, 0, 1.4, 0.001, 0.9), -3, 0.45), (bell(D4, 2.2, 1.2, i, 0.8), -5, 0.45),
                     (choir((D3, A3, D4, F4), 1.8, 'ah', 4, seed=20 + i, attack=0.02, release=1.2), -5, 0.45), (thud(52, 0.8, 0.4, seed=i), -2, 0.45)),
                 0.28, 2.0, 2.5, 7000)
            for i in range(2)]

@sound('sanctuary', -16, pri=8, max=1, pitch=0.01, ref=12, duck=0.2)
def sanctuary():
    return [verb(mix((choir((D3, A3, D4, 369.99, A4), 3.4, 'ah', 5, seed=31, attack=0.5, release=1.8), 0), (bell(D4, 3.0, 1.8, 2, 0.75), -8),
                     (bell(A4, 2.6, 1.3, 3, 0.7), -12, 0.5), (shimmer(2.6, 1175, 22, seed=41), -12, 0.2),
                     (whoosh(1.4, 120, 900, 300, q=1.2, peak_at=0.35, seed=280), -9)), 0.35, 2.6, 2.0, 6000)]

# ---- shadow ---------------------------------------------------------------
@sound('shadow_cast', -19, **CAST)
def shadow_cast():
    return [verb(mix((rev(cut(blast(i % 3), 0.7)), -3), (lp(cut(drain(i), 0.9), 3200), -5), (choir(n, 0.9, 'oo', 4, seed=40 + i, attack=0.25, release=0.3, breath=0.2), -7),
                     (whoosh(0.6, 1500, 300, 90, q=1.5, peak_at=0.4, seed=290 + i), -6)), 0.22, 1.4, 3.5, 2800)
            for i, n in enumerate([(D3, Eb4), (A3, Bb3), (F3, D4)])]

@sound('shadow_impact', -15, **IMPACT)
def shadow_impact():
    return [verb(mix((lp(cut(blast(i), 1.3, 0.6), 2400), -1), (thud(48, 0.8, 0.35, seed=i), 0), (choir((D3, Eb4, Ab4), 1.0, 'oo', 3, seed=50 + i, attack=0.01, release=0.8, breath=0.4), -10),
                     (lp(cut(drain(i + 1), 1.0), 2000), -9)), 0.25, 1.6, 3.0, 2500)
            for i in range(3)]

def whisper(a, dur): return seg(hp(fs('175944'), 200), a, dur, 0.08, 0.4)

@sound('curse', -18, pri=7, max=2, pitch=0.04, ref=6)
def curse():
    return [verb(mix((whisper(a, 1.5), -3), (rev(bell(174.61, 1.3, 0.7, i, 0.6)), -7), (choir((D3, Eb4), 1.5, 'oo', 3, seed=60 + i, attack=0.5, release=0.6, breath=0.5), -8),
                     (thud(60, 0.6, 0.35, seed=i), -5, 1.22)), 0.25, 1.8, 2.8, 4000)
            for i, a in enumerate([1.2, 7.5])]

@sound('soul_drain', -18, pri=7, max=2, pitch=0.04, ref=6)
def soul_drain():
    return [verb(mix((cut(drain(i), 1.8), 0), (rev(whisper(3.0 + 6 * i, 1.4)), -7), (choir((D4, Eb4), 1.5, 'oo', 3, seed=70 + i, attack=0.9, release=0.3, breath=0.3), -10),
                     (whoosh(1.4, 200, 700, 2000, q=2.5, peak_at=0.75, seed=300 + i), -9)), 0.25, 1.5, 3.2, 4000)
            for i in range(2)]

@sound('void_rift', -13, **BIG)
def void_rift():
    low = tone([41.2, 36.7], 2.8, ((1, 1), (2, 0.6), (3.02, 0.35), (4.97, 0.2)), vib=0.02, vibf=3.0) * env_points(2.8, [(0, 0), (0.5, 1), (1.8, 0.7), (2.8, 0)])
    return [verb(mix((low, -1), (rev(cut(explosion(), 1.0)), -5), (thud(40, 1.0, 0.35), -2, 0.95), (lp(cut(drain(0), 2.0), 1500), -6, 0.9),
                     (choir((D3, Eb4, Ab4), 2.0, 'oo', 4, seed=80, attack=0.7, release=0.8, breath=0.5), -10, 0.4)), 0.3, 2.2, 2.3, 2200)]

@sound('summon', -16, pri=8, max=1, pitch=0.02, ref=10, duck=0.2)
def summon():
    s = t_(fs('880765'))
    return [verb(mix((cut(s, 3.2, 0.5), 0), (choir((D3, A3, Bb3), 2.6, 'oh', 5, seed=90, attack=1.2, release=0.8), -8), (thud(44, 1.0, 0.4), -4, 1.4)),
                 0.25, 2.0, 2.5)]

@sound('shadow_step', -20, pri=6, max=2, pitch=0.06, ref=4)
def shadow_step():
    return [verb(mix((rev(whoosh(0.4, 3000, 700, 150, q=1.6, peak_at=0.1, seed=310 + i)), -2), (thud(70, 0.3, 0.4, seed=i), -3, 0.36),
                     (lp(cut(drain(i), 0.5), 1800), -10, 0.2), (whoosh(0.35, 700, 200, 80, q=1, peak_at=0.1, seed=320 + i), -6, 0.38)), 0.18, 1.1, 4.5, 2400)
            for i in range(2)]

# ---- nature ---------------------------------------------------------------
@sound('nature_cast', -20, **CAST)
def nature_cast():
    return [verb(mix((seg(growth(i), 0.1 * i, 1.0, 0.04), 0), (cut(earth(), 0.8), -9), (whoosh(0.6, 500, 3200, 1200, q=1, seed=330 + i), -9),
                     (pluck(D4 * f, 0.9, 0.996, 0.4, i), -13), (pluck(A4 * f, 0.9, 0.996, 0.4, i + 1), -15, 0.08)), 0.18, 1.0, 4.5)
            for i, f in enumerate([1.0, 1.122, 0.891])]

@sound('nature_impact', -16, **IMPACT)
def nature_impact():
    wb = [t_(x) for x in pk('75-cc0-breaking-falling-hit-sfx', 'bfh1_wood_breaking_*.ogg')]
    return [verb(mix((cut(wb[i], 0.8), 0), (seg(growth(i), 0.2, 0.9, 0.01), -4), (cut(earth(), 0.9), -8, 0.05), (thud(80, 0.35, seed=i), -5)), 0.12, 0.8, 5)
            for i in range(3)]

@sound('root_trap', -16, pri=7, max=2, pitch=0.05, ref=7)
def root_trap():
    wb = [t_(x) for x in pk('75-cc0-breaking-falling-hit-sfx', 'bfh1_wood_breaking_*.ogg')]
    cr = pk('50-rpg-sound-effects', 'creak*.ogg')
    return [verb(mix((growth(i), -1), (pitch(t_(cr[i]), 0.7), -6, 0.15), (cut(wb[i + 1], 0.8), -5, 0.25), (cut(earth(), 1.2), -4), (thud(65, 0.4, seed=i), -6, 0.2)),
                 0.15, 1.0, 4.5)
            for i in range(2)]

@sound('poison', -20, pri=5, max=2, pitch=0.07, ref=4)
def poison():
    bub = [t_(x) for x in pk('40-cc0-water-splash-slime-sfx', 'bubble_*.ogg')]
    hiss = lambda i: hp(noise(1.1, 'white', 340 + i), 3500) * env_points(1.1, [(0, 0), (0.06, 1), (0.3, 0.45), (1.1, 0)])
    return [verb(mix((cut(pitch(bub[i], 0.8), 1.0), 0), (hiss(i), -12), (cut(pitch(bub[(i + 1) % 3], 1.3), 0.6), -7, 0.2)), 0.1, 0.7, 6) for i in range(3)]

@sound('smoke_bomb', -17, pri=6, max=2, pitch=0.05, ref=6)
def smoke_bomb():
    return [verb(mix((lp(cut(explosion(), 0.5, 0.8), 1400), -2), (thud(90, 0.25, seed=i), -2), (lp(noise(1.4, 'pink', 350 + i), 4500) * env_points(1.4, [(0, 0), (0.05, 1), (0.4, 0.45), (1.4, 0)]), -7),
                     (cut(t_(pk('100-cc0-sfx-2', 'sfx100v2_air_*.ogg')[i]), 1.0), -9, 0.04)), 0.12, 0.8, 5)
            for i in range(2)]

# ---- generic --------------------------------------------------------------
@sound('hit_magic', -18, pri=6, max=4, pitch=0.1, ref=4.5)
def hit_magic():
    z = zap()
    return [verb(mix((thud(140 - 10 * i, 0.16, seed=i), -2), (cut(ice(i), 0.3), -9), (cut(pitch(z, 0.8 + 0.2 * i), 0.14), -13),
                     (harmony((D4 * f, A4 * f), 0.35, 60 + i, 0.002, 0.08), -9), (whoosh(0.2, 3000, 1200, 500, q=2, peak_at=0.1, seed=360 + i), -6)), 0.14, 0.8, 6)
            for i, f in enumerate([1.0, 1.189, 0.891, 1.335])]

@sound('spell_fizzle', -27, pri=5, max=1, pitch=0.06, ref=3)
def spell_fizzle():
    z = zap()
    return [mix((whoosh(0.4, 1800, 600, 150, q=2, peak_at=0.12, seed=370), 0), (pitch(z, 0.5), -9, 0.05), (harmony((A4, Ab4), 0.4, 5, 0.005, 0.1), -12))]

# ---- abilities ------------------------------------------------------------
@sound('meteor_fall', -17, pri=8, max=2, pitch=0.03, ref=14)
def meteor_fall():
    out = []
    for i in range(2):
        a = whoosh(1.5, 3800, 900, 250, q=1.4, peak_at=0.92, seed=380 + i)
        roar = lp(noise(1.5, 'brown', 390 + i), 700) * env_points(1.5, [(0, 0), (1.35, 1), (1.5, 0.6)])
        fire = seg(fs('564621'), 1.0 + i, 1.5, 0.8, 0.05)
        out.append(mix((a, -2), (roar, 0), (fire, -7), (tone([900, 180], 1.5, ((1, 1), (1.5, 0.4))) * env_points(1.5, [(0, 0), (1.3, 1), (1.5, 0)]), -18)))
    return out

@sound('meteor_impact', -10, pri=9, max=2, pitch=0.03, ref=18, duck=0.4)
def meteor_impact():
    rb = rocks()
    rf = rocks('falling')
    return [verb(mix((explosion(), 0), (pitch(explosion(), 0.55), -1, 0.02), (thud(36, 1.6, 0.4, seed=i), 0), (cut(pitch(rb[i], 0.7), 1.6), -4),
                     (pitch(rf[i + 2], 0.8), -11, 0.55), (pitch(rf[i + 4], 1.0), -15, 0.85), (seg(thunder(), 0, 2.2, 0.001, 1.4), -5)), 0.3, 2.2, 2.2, 3000)
            for i in range(2)]

@sound('shield_wave', -15, pri=7, max=2, pitch=0.04, ref=8)
def shield_wave():
    met = [t_(x) for x in pk('75-cc0-breaking-falling-hit-sfx', 'bfh1_metal_hit_*.ogg')]
    gong = lambda i: modal([(110, 1, .9), (167, .7, .7), (283, .5, .55), (431, .35, .4), (719, .2, .25)], 1.6, i)
    return [verb(mix((gong(i), -3), (cut(met[i], 0.5), -8), (whoosh(0.9, 180, 1500, 300, q=1.1, peak_at=0.2, seed=400 + i), 0), (thud(62, 0.55, 0.4, seed=i), -2)),
                 0.2, 1.4, 3.5)
            for i in range(2)]

@sound('ground_slam', -12, pri=8, max=2, pitch=0.05, ref=12, duck=0.2)
def ground_slam():
    rb = rocks()
    rf = rocks('falling')
    return [verb(mix((thud(44, 0.9, 0.4, seed=i), 0), (cut(pitch(rb[i], 0.8), 1.2), -3), (cut(explosion(), 0.6, 0.8), -7), (rf[i], -11, 0.25),
                     (lp(noise(1.2, 'brown', 410 + i), 400) * env_ad(n_(1.2), 0.01, 0.35), -6)), 0.2, 1.3, 3.5, 2800)
            for i in range(3)]

def yell(name): return fade(trim(pk('male-gruntyelling-sounds', name + '.wav')[0], -32), 0.008, 0.2)

def war_drum(seed): return mix((thud(75, 0.5, 0.55, seed=seed), 0), (modal([(96, 1, .25), (152, .5, .15), (221, .3, .1)], 0.6, seed), -5))

@sound('war_cry_m', -14, pri=8, max=2, pitch=0.03, ref=10, duck=0.2)
def war_cry_m():
    return [verb(mix((yell(a), 0), (pitch(yell(a), 0.88), -9, 0.025), (war_drum(i), -7), (whoosh(0.8, 150, 800, 250, q=1, peak_at=0.3, seed=420 + i), -14)), 0.25, 1.4, 3.5)
            for i, a in enumerate(['3yell2', '3yell7', '1yell3'])]

@sound('war_cry_f', -14, pri=8, max=2, pitch=0.03, ref=10, duck=0.2)
def war_cry_f():
    ev = sorted(events(fs('382010'), rel=-22, gap=0.2, maxlen=1.8, minlen=0.45), key=len, reverse=True)
    return [verb(mix((hp(ev[i], 150), 0), (pitch(hp(ev[i], 150), 0.92), -11, 0.025), (war_drum(10 + i), -7), (whoosh(0.8, 200, 1100, 350, q=1, peak_at=0.3, seed=430 + i), -15)),
                 0.25, 1.4, 3.5)
            for i in range(min(3, len(ev)))]

@sound('arrow_fire', -17, pri=6, max=2, pitch=0.05, ref=5)
def arrow_fire():
    rel = t_(fs('394179'))
    p = puffs()
    return [verb(mix((cut(rel, 0.4), 0), (cut(p[(i * 4 + 1) % len(p)], 0.8), -4, 0.03), (cut(spellfire(i + 1), 0.6), -10, 0.05)), 0.1, 0.7, 6) for i in range(3)]

@sound('arrow_rain', -14, pri=8, max=2, pitch=0.03, ref=12)
def arrow_rain():
    hit = [t_(fs('205938')), t_(fs('534956'))]
    rel = t_(fs('394179'))
    out = []
    for k in range(2):
        r = rng(90 + k)
        lay = [(pitch(cut(rel, 0.4), r.uniform(0.85, 1.15)), -6, r.uniform(0, 0.12)) for _ in range(6)]
        for j in range(12):
            w = whoosh(0.3, 1800, r.uniform(3500, 5000), 1000, q=3.5, peak_at=0.65, seed=500 + k * 20 + j)
            lay.append((w, r.uniform(-10, -4), 0.35 + r.uniform(0, 0.9)))
        for j in range(16):
            lay.append((pitch(cut(hit[j % 2], 0.35), r.uniform(0.8, 1.3)), r.uniform(-9, -2), 0.65 + r.uniform(0, 1.1)))
        out.append(verb(mix(*lay), 0.12, 0.9, 5))
    return out

@sound('telegraph', -19, pri=9, max=2, pitch=0.01, ref=14, rev=0.5)
def telegraph():
    rise = tone([196, 392], 0.6, ((1, 1), (1.5, 0.5), (2, 0.35), (3, 0.15)), vib=0.012, vibf=11) * env_points(0.6, [(0, 0), (0.5, 1), (0.6, 0)])
    return [verb(mix((rise, -3), (whoosh(0.6, 300, 1800, 2600, q=3, peak_at=0.85, seed=440), -7), (bell(D5, 0.9, 0.35, bright=0.6), -10, 0.45)), 0.2, 1.0, 5)]

@sound('boss_wave', -10, pri=9, max=2, pitch=0.03, ref=20, duck=0.3)
def boss_wave():
    return [verb(mix((rev(cut(blast(0), 0.9)), -6), (thud(34, 1.5, 0.4, seed=i), 0, 0.85), (whoosh(1.6, 100, 1100, 150, q=0.9, peak_at=0.2, seed=450 + i), 0, 0.82),
                     (choir((D3, A3, Eb4), 1.8, 'oh', 4, seed=95 + i, attack=0.03, release=1.4, breath=0.3), -8, 0.85), (lp(cut(explosion(), 1.0), 1600), -6, 0.85)),
                 0.3, 2.2, 2.2, 2500)
            for i in range(2)]

# ---- support --------------------------------------------------------------
def arpeggio(notes, step=0.07, dur=1.4, bright=0.45, seed=0):
    return mix(*[(pluck(f, dur, 0.997, bright, seed + i), -2 - i * 0.3, i * step) for i, f in enumerate(notes)])

@sound('heal', -19, pri=7, max=3, pitch=0.02, ref=5)
def heal():
    r = t_(pk('replenish-life-force-sound', 'Replenish.flac')[0])
    return [verb(mix((arpeggio(n, 0.075, seed=i), -2), (choir(n[:3], 1.4, 'ah', 3, seed=100 + i, attack=0.35, release=0.8), -9), (cut(r, 1.3), -8),
                     (shimmer(1.0, 1760, 22, seed=60 + i, rise=0.25), -16)), 0.3, 1.8, 2.8, 6000)
            for i, n in enumerate([(D4, 369.99, A4, D5, 739.99), (G4, 493.88, D5, 783.99, 987.77)])]

@sound('buff', -21, pri=6, max=2, pitch=0.02, ref=4)
def buff():
    return [verb(mix((arpeggio((D4, A4, D5, A5), 0.055, 1.2, 0.5, 7), 0), (whoosh(0.7, 300, 1800, 3500, q=2, peak_at=0.7, seed=460), -10),
                     (shimmer(0.7, 1175, 26, seed=70, rise=0.6), -13)), 0.25, 1.4, 3.5)]

@sound('debuff', -21, pri=6, max=2, pitch=0.02, ref=4)
def debuff():
    return [verb(mix((arpeggio((D5, Ab4, F4, D4, Ab4 / 2), 0.085, 1.0, 0.25, 9), 0), (choir((D3, Ab4 / 2), 1.2, 'oo', 3, seed=110, attack=0.3, release=0.5, breath=0.4), -8),
                     (whoosh(0.8, 1600, 400, 120, q=2, peak_at=0.25, seed=470), -10)), 0.22, 1.4, 3.5, 2600)]

# ---- loops ----------------------------------------------------------------
L = dict(loop=True, pri=4, pitch=0.04, ref=4, rev=0.5)

def periodic_noise(dur, color, seed, lo, hi):
    n = n_(dur)
    f = np.fft.rfftfreq(n, 1 / SR)
    r = rng(seed)
    mag = np.where((f > lo) & (f < hi), 1.0, 0.0)
    mag = np.convolve(mag, np.ones(9) / 9, 'same')
    if color == 'pink': mag /= np.sqrt(np.maximum(f, 20))
    elif color == 'brown': mag /= np.maximum(f, 20)
    return norm(np.fft.irfft(mag * np.exp(2j * np.pi * r.random(len(f))), n))

def wobble(dur, rates, seed, lo=0.55):
    """A periodic slow amplitude curve: whole numbers of cycles fit the loop."""
    t = np.arange(n_(dur)) / SR
    r = rng(seed)
    y = sum(np.sin(2 * np.pi * (max(1, round(f * dur)) / dur) * t + r.uniform(0, 6)) for f in rates) / len(rates)
    return lo + (1 - lo) * (y * 0.5 + 0.5)

def drone(dur, freqs, seed, partials=((1, 1), (2, 0.35))):
    """Sustained partials with whole periods in the loop, so it repeats without a click."""
    t = np.arange(n_(dur)) / SR
    r = rng(seed)
    y = np.zeros_like(t)
    for f0 in freqs:
        for det in (-1, 0, 1):
            f = (round(f0 * dur) + det) / dur
            for m, a in partials:
                y += a * np.sin(2 * np.pi * f * m * t + r.uniform(0, 6))
    return norm(y)

def layer_loop(*layers):
    return sum(norm(x) * lin(g) for x, g in layers)

def looped(x, dur, xf=0.4):
    """A recording stretched or cut to a seamless loop of the given length."""
    need = n_(dur) + n_(xf)
    while len(x) < need: x = np.concatenate([x[:-n_(0.2)], fade(x, 0.2, 0)])
    return loopify(x[:need], xf)

@sound('fire_travel', -23, **L)
def fire_travel():
    d = 2.4
    return layer_loop((looped(fs('564621'), d), -3), (periodic_noise(d, 'pink', 1, 120, 1600) * wobble(d, [3.1, 7.3, 11], 1, 0.4), 0))

@sound('frost_travel', -26, **L)
def frost_travel():
    d = 2.4
    return layer_loop((periodic_noise(d, 'white', 2, 2500, 9000) * wobble(d, [2, 5.5], 2), -5), (drone(d, [1760, 2637, 3520], 3, ((1, 1),)) * wobble(d, [3, 8], 3, 0.2), -13),
                      (periodic_noise(d, 'pink', 4, 300, 1200), -6))

@sound('lightning_travel', -24, **L)
def lightning_travel():
    d = 2.4
    r = rng(5)
    z = zap()
    crack = np.zeros(n_(d))
    for _ in range(14):
        g = pitch(z[: n_(0.09)], r.uniform(0.8, 2.0)) * r.uniform(0.3, 1)
        i = r.integers(0, len(crack))
        idx = (i + np.arange(len(g))) % len(crack)
        crack[idx] += g
    return layer_loop((looped(hp(fs('584241'), 150)[n_(2):], d), -2), (crack, -2), (periodic_noise(d, 'white', 6, 1800, 7000) * wobble(d, [13, 23, 31], 6, 0.1), -12))

@sound('arcane_travel', -25, **L)
def arcane_travel():
    d = 2.4
    return layer_loop((drone(d, [293.66, 440.0, 587.33], 7) * wobble(d, [2.5, 6], 7), -3), (periodic_noise(d, 'pink', 8, 700, 4000) * wobble(d, [4, 9], 8, 0.3), 0),
                      (drone(d, [2349.32, 3520], 9, ((1, 1),)) * wobble(d, [7, 11], 9, 0.0), -18))

def choir_loop(notes, dur, vowel, seed, breath=0.08):
    x = choir(notes, dur + 0.9, vowel, 6, seed=seed, attack=0.01, release=0.01, breath=breath)
    return loopify(x, 0.9)[: n_(dur)]

@sound('holy_travel', -26, **L)
def holy_travel():
    d = 3.0
    return layer_loop((choir_loop((D4, A4), d, 'ah', 120), -2), (periodic_noise(d, 'pink', 10, 1500, 7000) * wobble(d, [3, 7], 10, 0.3), -8))

@sound('shadow_travel', -24, **L)
def shadow_travel():
    d = 2.8
    return layer_loop((periodic_noise(d, 'brown', 11, 60, 900) * wobble(d, [2.2, 5], 11, 0.4), -1), (looped(rev(whisper(10.0, 4.0)), d, 0.5), -7), (drone(d, [73.42, 77.78], 12), -8))

@sound('nature_travel', -26, **L)
def nature_travel():
    d = 2.6
    gr = growth(1)
    return layer_loop((looped(gr, d, 0.5), -4), (periodic_noise(d, 'pink', 13, 400, 3500) * wobble(d, [3, 8.5], 13, 0.3), 0))

@sound('channel', -25, **L)
def channel():
    d = 3.2
    return layer_loop((drone(d, [146.83, 220.0, 293.66], 14) * wobble(d, [1.5, 4], 14), -2), (periodic_noise(d, 'pink', 15, 250, 2200) * wobble(d, [2.5, 6], 15, 0.3), -4),
                      (drone(d, [1174.66, 1760], 16, ((1, 1),)) * wobble(d, [5, 8], 16, 0.0), -17))

@sound('sanctuary_loop', -24, **L)
def sanctuary_loop():
    d = 5.0
    return layer_loop((choir_loop((D3, A3, D4, 369.99), d, 'ah', 130), 0), (drone(d, [587.33, 880.0], 17, ((1, 1),)) * wobble(d, [0.4, 1.2], 17, 0.2), -16))

@sound('void_rift_loop', -21, **L)
def void_rift_loop():
    d = 4.0
    return layer_loop((drone(d, [38.89, 41.2, 61.74], 18, ((1, 1), (2, 0.6), (3, 0.3), (5, 0.15))) * wobble(d, [0.5, 1.75], 18), 0),
                      (periodic_noise(d, 'brown', 19, 40, 500) * wobble(d, [0.75, 2.5], 19, 0.3), -3), (choir_loop((D3, Eb4), d, 'oo', 131, 0.4), -13))

@sound('soul_drain_loop', -24, **L)
def soul_drain_loop():
    d = 3.0
    return layer_loop((looped(whisper(14.0, 5.0), d, 0.6), -2), (periodic_noise(d, 'pink', 20, 200, 1800) * wobble(d, [1.66, 3.33], 20, 0.15), -3), (drone(d, [116.54, 123.47], 21), -10))

@sound('burning', -27, **L)
def burning():
    return looped(fs('637523')[n_(3):], 4.0, 0.6)

@sound('poison_cloud', -28, **L)
def poison_cloud():
    d = 4.0
    bub = looped(pk('40-cc0-water-splash-slime-sfx', 'loop_bubbles_*.ogg')[0], d, 0.6)
    return layer_loop((lp(bub, 3000), -3), (periodic_noise(d, 'pink', 22, 2000, 8000) * wobble(d, [0.75, 2], 22, 0.4), -10))
