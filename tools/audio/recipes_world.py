"""Items, doors, bells, progress jingles, arena signals, world loops and the random ambience one-shots."""
from synth import *
from scipy import signal

KBPS = 48
SOUNDS = {}

def sound(sid, level, **meta):
    def deco(fn):
        SOUNDS[sid] = (dict(level=level, **meta), fn)
        return fn
    return deco

def t_(x, th=-42): return trim(x, th)
def cut(x, s, f=0.4): return fade(x[: n_(s)], 0.001, min(len(x) / SR, s) * f)
def seg(x, a, dur, fin=0.005, fout=0.3): return fade(x[n_(a): n_(a + dur)], fin, min(fout, dur * 0.7))
def kn(p): return pk('50-rpg-sound-effects', p)
def rp(p): return pk('rpg-sound-pack', p)
def rd(p): return pk('80-cc0-rpg-sfx', p)
def bfh(kind): return [t_(x) for x in pk('75-cc0-breaking-falling-hit-sfx', 'bfh1_%s_*.ogg' % kind)]
def harp(f, dur=1.6, bright=0.45, seed=2): return pluck(f, dur, 0.997, bright, seed)
def arpeggio(notes, step=0.09, dur=1.8, bright=0.45, seed=0):
    return mix(*[(harp(f, dur, bright, seed + i), -2 - i * 0.2, i * step) for i, f in enumerate(notes)])

D2, A2, D3, F3, Fs3, G3, A3, Bb3, C4, D4, E4, F4, Fs4, G4, A4, B4, C5, D5, E5, Fs5, G5, A5, D6 = (
    73.42, 110.0, 146.83, 174.61, 185.0, 196.0, 220.0, 233.08, 261.63, 293.66, 329.63, 349.23, 369.99, 392.0, 440.0, 493.88,
    523.25, 587.33, 659.25, 739.99, 783.99, 880.0, 1174.66)

def strings(notes, dur, attack=0.25, release=0.6, seed=3):
    """A bowed section: detuned saw-like partials with vibrato, gently filtered."""
    r = rng(seed)
    t = np.arange(n_(dur)) / SR
    y = np.zeros_like(t)
    for f0 in notes:
        for _ in range(6):
            f = f0 * (1 + r.uniform(-0.005, 0.005))
            vib = 1 + 0.004 * np.sin(2 * np.pi * r.uniform(4.6, 6.0) * t + r.uniform(0, 6)) * np.minimum(1, t / 0.5)
            ph = 2 * np.pi * np.cumsum(f * vib) / SR + r.uniform(0, 6)
            for k in range(1, int(min(24, 6000 / f)) + 1):
                y += np.sin(k * ph) / k
    y = lp(y, 3200) + noise(dur, 'pink', seed) * 0.02 * np.max(np.abs(y))
    e = np.minimum(1, t / attack) * np.minimum(1, (dur - t) / release)
    return norm(y * np.clip(e, 0, 1))

def fanfare():
    return t_(fs('803823'), -36)

def drum(seed, f=68, dur=0.9):
    return mix((thud(f, dur, 0.6, seed=seed), 0), (modal([(f * 1.3, 1, .3), (f * 2.1, .5, .18), (f * 2.9, .3, .1)], dur, seed), -6),
               (lp(noise(0.2, 'white', seed), 2500) * env_ad(n_(0.2), 0.001, 0.035), -12))

# ---- items ----------------------------------------------------------------
@sound('potion_drink', -23, pri=6, max=1, pitch=0.05, ref=3)
def potion_drink():
    cork = t_(fs('804664'), -34)
    gulps = sorted(events(fs('210593'), rel=-22, gap=0.15, maxlen=0.5, minlen=0.15), key=lambda e: -np.max(np.abs(e)))[:4]
    return [mix((cork, -6), (gulps[i], 0, 0.3), (gulps[i + 1], -2, 0.62), (shimmer(0.5, 1320, 14, seed=i), -22, 0.8)) for i in range(2)]

@sound('item_pickup', -27, pri=7, max=3, pitch=0.05, ref=3, rev=0.3)
def item_pickup():
    lea = kn('handleSmallLeather*.ogg')
    drop = kn('dropLeather.ogg')[0]
    return [verb(mix((cut(t_(x), 0.35), 0), (harp(f, 0.8, 0.5, i), -9, 0.04), (harp(f * 1.5, 0.8, 0.5, i + 1), -12, 0.1)), 0.14, 0.9, 5)
            for i, (x, f) in enumerate([(lea[0], D5), (lea[1], E5), (drop, G5)])]

@sound('loot_rare', -20, pri=8, max=1, pitch=0.01, rev=0.4, duck=0.2)
def loot_rare():
    return [verb(mix((arpeggio((D4, A4, D5, Fs5, A5), 0.085, seed=4), 0), (shimmer(1.3, 1760, 28, seed=8, rise=0.3), -10, 0.15),
                     (bell(D6, 2.0, 1.0, 3, 0.6), -14, 0.42), (choir((D4, Fs4, A4), 1.8, 'ah', 3, seed=12, attack=0.5, release=1.0), -12, 0.1)), 0.3, 1.9, 2.6, 7000)]

@sound('gold', -24, pri=6, max=2, pitch=0.07, ref=3, rev=0.3)
def gold():
    a = [t_(x) for x in rd('item_coins_*.ogg')]
    b = kn('handleCoins*.ogg')
    return [verb(mix((cut(a[i], 0.7), 0), (cut(t_(b[i % 2]), 0.6), -7, 0.05 * i), (cut(t_(rp('coin*.wav')[i % 3]), 0.5), -9, 0.12)), 0.08, 0.5, 8) for i in range(4)]

@sound('equip_weapon', -23, pri=6, max=2, pitch=0.05, ref=3, rev=0.4)
def equip_weapon():
    un = [t_(x, -36) for x in rp('sword-unsheathe*.wav')]
    belt = kn('beltHandle*.ogg')
    return [mix((cut(un[i], 0.8), -3), (cut(t_(belt[i % 2]), 0.5), -2, 0.04)) for i in range(3)]

@sound('equip_armor', -23, pri=6, max=2, pitch=0.05, ref=3, rev=0.4)
def equip_armor():
    ch = [t_(x) for x in rp('chainmail*.wav')]
    al = t_(rp('armor-light.wav')[0])
    cl = kn('clothBelt*.ogg')
    return [mix((cut(ch[i], 0.8), -2), (cut(al, 0.6), -5, 0.12), (cut(t_(cl[i]), 0.6), -4)) for i in range(2)]

@sound('page_turn', -28, pri=7, max=2, pitch=0.07, rev=0.2)
def page_turn():
    return [cut(t_(x), 0.8, 0.2) for x in kn('bookFlip*.ogg')]

# ---- doors and mechanisms ---------------------------------------------------
@sound('chest_open', -20, pri=8, max=2, pitch=0.04, ref=5)
def chest_open():
    creak = t_(fs('377552'), -34)
    latch = kn('metalLatch.ogg')[0]
    wood = bfh('wood_hit')
    return [verb(mix((cut(t_(latch), 0.3), -5), (pitch(creak, 0.75 + 0.12 * i), -3, 0.16), (cut(pitch(wood[i], 0.7), 0.35), -7, 0.62),
                     (shimmer(0.8, 1400, 14, seed=i), -19, 0.55)), 0.14, 0.9, 5)
            for i in range(2)]

def door_events():
    return events(fs('402464'), rel=-24, gap=0.12, maxlen=2.5, minlen=0.05)

@sound('door_open', -23, pri=6, max=2, pitch=0.05, ref=4)
def door_open():
    cr = kn('doorOpen*.ogg')
    long_ = door_events()[0]
    return [verb(fade(t_(cr[0]), 0.002, 0.1), 0.12, 0.8, 5), verb(fade(t_(cr[1]), 0.002, 0.1), 0.12, 0.8, 5), verb(cut(long_, 2.0), 0.12, 0.8, 5)]

@sound('door_close', -21, pri=6, max=2, pitch=0.05, ref=4)
def door_close():
    return [verb(cut(t_(x), 1.0), 0.14, 0.9, 5) for x in kn('doorClose*.ogg')[:3]]

@sound('door_locked', -23, pri=7, max=1, pitch=0.04, ref=4)
def door_locked():
    lk = [t_(x) for x in rd('lock_*.ogg')]
    wood = bfh('wood_hit')
    return [verb(mix((cut(lk[i], 0.45), -2), (cut(pitch(wood[i], 0.65), 0.3), -4, 0.06), (cut(lk[(i + 1) % 3], 0.3), -5, 0.3),
                     (cut(pitch(wood[i], 0.7), 0.3), -8, 0.33)), 0.1, 0.7, 6)
            for i in range(2)]

@sound('gate_open', -16, pri=9, max=1, pitch=0.01, ref=18, duck=0.25)
def gate_open():
    g = t_(fs('336888'))
    creak = t_(fs('637583'))
    return [verb(mix((seg(g, 0, 6.0, 0.02, 1.6), 0), (pitch(creak, 0.75), -6, 0.8), (thud(48, 1.2, 0.5, seed=3), -5, 4.6)), 0.2, 1.8, 2.6, 4000)]

@sound('stone_door', -17, pri=9, max=1, pitch=0.02, ref=14, duck=0.2)
def stone_door():
    g = t_(fs('844329'))
    d = t_(fs('578491'), -36)
    return [verb(mix((seg(g, 0.2, 6.0, 0.05, 1.4), 0), (seg(d, 1.0, 5.0, 0.3, 1.5), -4), (lp(noise(5.5, 'brown', 9), 180) * env_points(5.5, [(0, 0), (0.6, 1), (4.5, 0.8), (5.5, 0)]), -6),
                     (thud(42, 1.4, 0.5, seed=4), -3, 5.3)), 0.25, 2.2, 2.3, 3500)]

@sound('lever', -22, pri=7, max=2, pitch=0.05, ref=4)
def lever():
    latch = kn('metalLatch.ogg')[0]
    ch = [t_(x) for x in rd('chain_*.ogg')]
    return [verb(mix((cut(t_(latch), 0.4), -2), (cut(ch[i], 0.6), -6, 0.14), (cut(pitch(bfh('metal_hit')[i], 0.6), 0.4), -8, 0.34), (thud(95, 0.2, seed=i), -7, 0.34)),
                 0.12, 0.8, 5)
            for i in range(2)]

# ---- bells, shrines, seals ----------------------------------------------------
def toll(length=9.0):
    """One stroke of a real large bell (the last of the recorded peal, so its tail is free)."""
    return seg(fs('147913'), 13.66, length, 0.002, length * 0.5)

@sound('bell_big', -15, pri=9, max=3, pitch=0.004, ref=40, rev=0.7, duck=0.3)
def bell_big():
    return [verb(mix((toll(9.0), 0), (bell(146.8, 7.0, 3.5, 2, 0.7), -13)), 0.18, 2.4, 2.0, 5000)]

def drowned(f, seed):
    """The bell under the mere: dull, slow, with the water moving around it."""
    b = lp(pitch(toll(7.0), f), 850, 3)
    sw = lp(rev(pitch(toll(2.2), f)), 700)
    water = lp(t_(pk('40-cc0-water-splash-slime-sfx', 'loop_bubbles_*.ogg')[0]), 900)
    water = np.tile(water, 4)[: n_(7.0)] * env_points(7.0, [(0, 0), (1.5, 1), (5, 0.5), (7, 0)])[: len(np.tile(water, 4)[: n_(7.0)])]
    t = np.arange(len(b)) / SR
    wob = np.interp(np.arange(len(b)) + 55 * np.sin(2 * np.pi * 0.7 * t + seed), np.arange(len(b)), b)
    y = mix((sw, -10), (wob, 0, 1.9), (water, -22, 1.6), (thud(38, 2.0, 0.7, seed=seed), -12, 1.9))
    return verb(y, 0.75, 3.2, 1.4, 1400, seed=30 + seed)[: n_(11.0)]

@sound('bell_drowned', -18, pri=9, max=2, pitch=0.006, ref=60, rev=0.6, duck=0.25)
def bell_drowned():
    return [fade(drowned(0.73, 0), 0.05, 2.5)]

@sound('shrine_activate', -18, pri=9, max=1, pitch=0.01, ref=12, duck=0.3)
def shrine_activate():
    return [verb(mix((bell(D4, 3.2, 1.8, 1, 0.7), -4), (choir((D3, A3, D4, Fs4), 3.4, 'ah', 5, seed=5, attack=0.9, release=1.8), 0),
                     (shimmer(2.6, 1175, 20, seed=9, rise=0.3), -10, 0.3), (arpeggio((D4, A4, D5, A5), 0.16, seed=20), -6, 0.2)), 0.35, 2.6, 2.0, 6500)]

@sound('seal_obtain', -16, pri=9, max=1, pitch=0.0, rev=0.4, duck=0.5)
def seal_obtain():
    g = t_(fs('844329'))
    return [verb(mix((seg(g, 4.0, 1.8, 0.3, 0.8), -9), (thud(46, 1.4, 0.45, seed=2), -6, 1.3), (bell(D3, 4.0, 2.2, 4, 0.8), -5, 1.3),
                     (choir((D3, A3, D4, F4, A4), 3.6, 'ah', 5, seed=8, attack=0.25, release=2.0), -1, 1.3), (strings((D3, A3, F4), 3.6, 0.5, 1.8), -6, 1.3),
                     (arpeggio((D4, F4, A4, D5, F4 * 2), 0.14, seed=30), -7, 1.6)), 0.35, 2.8, 1.9, 6000)]

@sound('fire_ignite', -21, pri=6, max=2, pitch=0.06, ref=4)
def fire_ignite():
    sp = [t_(x) for x in rd('spell_fire_0*.ogg')]
    fire = fs('637523')
    return [verb(mix((cut(sp[i], 0.8), -2), (whoosh(0.5, 150, 1100, 300, q=0.9, seed=i), -4, 0.05), (seg(fire, 4 + i * 3, 1.2, 0.2, 0.7), -5, 0.15)), 0.1, 0.7, 6)
            for i in range(2)]

# ---- progress jingles ---------------------------------------------------------
JINGLE = dict(pri=10, max=1, pitch=0.0, rev=0.25)

@sound('level_up', -16, duck=0.6, **JINGLE)
def level_up():
    return [verb(mix((arpeggio((D4, Fs4, A4, D5, Fs5, A5), 0.075, seed=1), -3), (strings((D3, A3, D4, Fs4, A4), 3.0, 0.45, 1.4), -5, 0.15),
                     (choir((D4, Fs4, A4, D5), 2.8, 'ah', 4, seed=3, attack=0.4, release=1.4), -7, 0.3), (fanfare(), -6, 0.3),
                     (bell(D5, 2.6, 1.4, 2, 0.6), -11, 0.5), (drum(1, 62, 1.2), -7, 0.5), (shimmer(1.6, 1760, 18, seed=2), -16, 0.55)), 0.28, 2.2, 2.3, 7000)]

@sound('quest_accept', -21, duck=0.4, **JINGLE)
def quest_accept():
    return [verb(mix((arpeggio((D3, A3, D4, F4), 0.11, 2.2, 0.35, seed=6), 0), (strings((D3, A3, F4), 2.4, 0.6, 1.2, seed=4), -8, 0.2),
                     (bell(D4, 2.6, 1.4, 5, 0.55), -12, 0.33)), 0.3, 2.0, 2.4, 6000)]

@sound('quest_update', -25, duck=0.2, **JINGLE)
def quest_update():
    return [verb(mix((harp(A4, 1.5, 0.4, 8), 0), (harp(D5, 1.6, 0.45, 9), -2, 0.13), (bell(D6, 1.0, 0.4, bright=0.5), -20, 0.13)), 0.26, 1.6, 3.0)]

@sound('quest_complete', -17, duck=0.6, **JINGLE)
def quest_complete():
    return [verb(mix((t_(fs('878605'), -44), -6), (arpeggio((D4, A4, D5), 0.1, seed=10), -4), (strings((G3, B4 / 2, D4, G4), 1.3, 0.2, 0.5, seed=5), -6, 0.1),
                     (strings((D3, A3, Fs4, A4), 2.6, 0.2, 1.4, seed=6), -5, 1.15), (choir((D4, Fs4, A4), 2.4, 'ah', 4, seed=11, attack=0.2, release=1.4), -8, 1.15),
                     (drum(2, 62, 1.2), -8, 1.15), (bell(D5, 2.4, 1.2, 6, 0.6), -12, 1.15)), 0.28, 2.2, 2.3, 6500)]

@sound('place_discovered', -19, duck=0.5, **JINGLE)
def place_discovered():
    return [verb(mix((choir((D3, A3, D4), 3.4, 'oo', 5, seed=15, attack=1.1, release=1.8), -5), (choir((A3, E4, A4), 2.4, 'ah', 4, seed=16, attack=0.7, release=1.5), -8, 1.0),
                     (strings((D2 * 2, A2 * 2, E4), 3.4, 1.2, 1.8, seed=7), -5), (arpeggio((D4, A4, E5, A5), 0.2, 2.6, 0.35, seed=12), -6, 0.6),
                     (bell(A3, 3.2, 2.0, 7, 0.6), -13, 0.6)), 0.35, 2.8, 1.9, 6000)]

# ---- arena ---------------------------------------------------------------------
@sound('arena_tick', -18, pri=10, max=2, pitch=0.0, rev=0.3)
def arena_tick():
    return [verb(mix((drum(3, 82, 0.7), 0), (bell(D5, 0.6, 0.22, bright=0.7), -14)), 0.16, 1.0, 4)]

@sound('arena_go', -12, duck=0.5, **JINGLE)
def arena_go():
    f = fanfare()
    return [verb(mix((drum(4, 55, 1.4), -2), (drum(5, 70, 1.0), -6, 0.02), (seg(f, 0, 1.8, 0.005, 0.6), -2), (strings((D3, A3, D4), 1.8, 0.05, 1.0, seed=8), -6),
                     (bell(146.8, 2.4, 1.4, 8, 0.9), -10)), 0.24, 1.8, 2.6, 6000)]

@sound('arena_win', -13, duck=0.7, **JINGLE)
def arena_win():
    f = fanfare()
    return [verb(mix((f, 0), (strings((D3, A3, D4, Fs4, A4), 4.2, 0.3, 2.0, seed=9), -6, 0.5), (choir((D4, Fs4, A4, D5), 4.0, 'ah', 5, seed=17, attack=0.4, release=2.0), -8, 0.7),
                     (drum(6, 55, 1.4), -6), (drum(7, 62, 1.0), -10, 0.35), (drum(8, 55, 1.6), -5, 0.7), (bell(D5, 3.0, 1.6, 9, 0.6), -13, 0.7)), 0.3, 2.4, 2.1, 6500)]

@sound('arena_lose', -16, duck=0.7, **JINGLE)
def arena_lose():
    low = lambda notes, d, s: lp(strings(notes, d, 0.12, d * 0.5, seed=s), 1500)
    return [verb(mix((low((D3, F4 / 2, A3), 1.4, 10), -3), (low((A2 * 2 * 0.9439, D3, F3), 1.4, 11), -3, 0.8), (low((D2, A2, D3, F3), 3.0, 12), 0, 1.6),
                     (drum(9, 52, 1.6), -5), (drum(10, 46, 2.0), -3, 1.6), (bell(D3, 3.5, 2.0, 10, 0.6), -13, 1.6), (choir((D3, A3), 3.0, 'oo', 4, seed=18, attack=0.6, release=1.6), -10, 1.6)),
                 0.3, 2.4, 2.1, 4000)]

# ---- loops -----------------------------------------------------------------------
L = dict(loop=True, pri=4, pitch=0.02, rev=0.5)

def looped(x, dur, xf=0.4):
    need = n_(dur) + n_(xf)
    while len(x) < need: x = np.concatenate([x[:-n_(0.2)], fade(x, 0.2, 0)])
    return loopify(x[:need], xf)[: n_(dur)]

def pnoise(dur, color, seed, lo, hi):
    n = n_(dur)
    f = np.fft.rfftfreq(n, 1 / SR)
    mag = np.convolve(((f > lo) & (f < hi)).astype(float), np.ones(15) / 15, 'same')
    if color == 'pink': mag /= np.sqrt(np.maximum(f, 20))
    if color == 'brown': mag /= np.maximum(f, 20)
    return norm(np.fft.irfft(mag * np.exp(2j * np.pi * rng(seed).random(len(f))), n))

def wob(dur, cycles, seed, lo=0.5):
    t = np.arange(n_(dur)) / SR
    r = rng(seed)
    y = sum(np.sin(2 * np.pi * c * t / dur + r.uniform(0, 6)) for c in cycles) / len(cycles)
    return lo + (1 - lo) * (y * 0.5 + 0.5)

def add(*layers): return sum(norm(x) * lin(g) for x, g in layers)

@sound('campfire', -26, ref=3, **L)
def campfire():
    return add((looped(fs('637523')[n_(2):], 9.0, 0.8), 0), (pnoise(9.0, 'brown', 1, 60, 500) * wob(9.0, [3, 5, 11], 1, 0.3), -13))

@sound('torch', -31, ref=2, **L)
def torch():
    return add((looped(hp(fs('564621'), 150)[n_(1):], 4.0, 0.6), -2), (pnoise(4.0, 'pink', 2, 200, 1800) * wob(4.0, [5, 13, 19], 2, 0.35), -6))

@sound('swim_loop', -30, ref=3, **L)
def swim_loop():
    return looped(lp(fs('568819')[n_(14):], 4500), 6.0, 1.0)

@sound('fountain', -28, ref=4, **L)
def fountain():
    w = pk('40-cc0-water-splash-slime-sfx', 'loop_water_*.ogg')
    return add((looped(w[0], 6.0, 0.5), 0), (looped(w[1], 6.0, 0.5), -5), (pnoise(6.0, 'white', 3, 1500, 7000), -18))

@sound('waterfall', -21, ref=14, **L)
def waterfall():
    return add((pnoise(6.0, 'pink', 4, 100, 6000) * wob(6.0, [7, 13, 23], 4, 0.75), 0), (pnoise(6.0, 'brown', 5, 40, 500), -4),
               (looped(pk('40-cc0-water-splash-slime-sfx', 'loop_water_*.ogg')[2], 6.0, 0.5), -9))

@sound('seal_hum', -30, ref=3, **L)
def seal_hum():
    d = 4.0
    t = np.arange(n_(d)) / SR
    r = rng(6)
    y = np.zeros_like(t)
    for f0, a in [(D3, 1), (A3, .6), (D4, .4), (F4, .2), (A4, .15), (D6, .04)]:
        for det in (-1, 0, 1):
            f = (round(f0 * d) + det) / d
            y += a * np.sin(2 * np.pi * f * t + r.uniform(0, 6))
    air = bp(pnoise(d, 'white', 7, 800, 4000), 1100, 1500, 2) * wob(d, [2, 3], 7, 0.0) ** 2
    return add((y * wob(d, [1, 2], 6, 0.6), 0), (air, -14))

@sound('heartbeat', -27, pri=10, ref=3, loop=True, pitch=0.0, rev=0)
def heartbeat():
    x = fs('332819')
    first = np.flatnonzero(np.abs(x) > np.abs(x).max() * 0.12)[0]
    period = 0.75  # 80 beats per minute
    y = lp(x[max(0, first - n_(0.02)):][: n_(period * 4)], 260)
    return fade(y, 0.002, 0.02)

# ---- random one-shots of the surroundings --------------------------------------
def spot(sid, level, ref, **kw):
    meta = dict(pri=1, max=2, pitch=0.06, ref=ref)
    meta.update(kw)
    return sound(sid, level, **meta)

@spot('amb_bird', -29, 12)
def amb_bird():
    ev = events(hp(fs('757868')[n_(10):], 2400), rel=-20, gap=0.25, maxlen=2.0, minlen=0.3)
    ev = sorted(ev, key=lambda e: -float(np.sqrt(np.mean(e ** 2))))[:6]
    return [fade(hp(e, 2000), 0.03, 0.15) for e in ev]

@spot('amb_owl', -24, 22, pitch=0.04)
def amb_owl():
    a = events(fs('465697'), rel=-24, gap=0.35, maxlen=2.5, minlen=0.2)
    b = t_(fs('558396'), -34)
    return [verb(hp(e, 180), 0.3, 1.8, 2.5) for e in (a[0], a[-1], b)]

@spot('amb_wolf_far', -26, 55, pitch=0.05)
def amb_wolf_far():
    x = fs('500646')
    return [verb(lp(hp(seg(x, a, d, 0.3, 1.2), 200), 2600), 0.55, 2.8, 1.7, 2200) for a, d in [(1.8, 6.0), (29.0, 7.0)]]

@spot('amb_crow', -26, 14)
def amb_crow():
    a, b = t_(fs('361470'), -34), t_(fs('813115'), -34)
    return [verb(a, 0.2, 1.2, 3.5), verb(b, 0.2, 1.2, 3.5), verb(mix((a, 0), (pitch(a, 0.94), -3, 0.5)), 0.2, 1.2, 3.5)]

@spot('amb_whisper', -31, 6, pri=2)
def amb_whisper():
    x = fs('175944')
    return [verb(seg(hp(x, 200), a, 2.6, 0.5, 1.0), 0.4, 2.0, 2.4) for a in (0.8, 6.5, 14.0)]

@spot('amb_dog', -28, 25)
def amb_dog():
    a = t_(fs('813116'), -34)
    b = events(fs('792440'), rel=-22, gap=0.2, maxlen=1.2, minlen=0.1)
    return [verb(lp(a, 4000), 0.35, 1.6, 2.8), verb(lp(b[0], 4000), 0.35, 1.6, 2.8), verb(lp(mix((a, 0), (pitch(a, 1.06), -4, 0.55)), 4000), 0.35, 1.6, 2.8)]

@spot('amb_chicken', -30, 8)
def amb_chicken():
    ev = events(fs('456803'), rel=-22, gap=0.3, maxlen=1.6, minlen=0.4)
    return [fade(hp(e, 250), 0.01, 0.1) for e in ev[:5]]

@spot('amb_hammer', -26, 18, pri=2, pitch=0.02)
def amb_hammer():
    ev = events(fs('321889'), rel=-22, gap=0.2, maxlen=2.0, minlen=0.3)
    ev = sorted(ev, key=len, reverse=True)[:3]
    return [verb(lp(e, 6000), 0.2, 1.2, 3.5) for e in ev]

@spot('amb_creak', -29, 6)
def amb_creak():
    cr = [t_(x) for x in kn('creak*.ogg')]
    return [verb(fade(pitch(c, 0.85), 0.02, 0.15), 0.2, 1.0, 4) for c in cr]

@spot('amb_plop', -31, 8)
def amb_plop():
    a = t_(fs('683102'), -34)
    sp = pk('40-cc0-water-splash-slime-sfx', 'splash_*.ogg')
    return [verb(a, 0.2, 1.2, 3.5), verb(pitch(a, 0.7), 0.2, 1.2, 3.5), verb(lp(cut(t_(sp[2]), 0.6), 3500), 0.2, 1.2, 3.5), verb(lp(cut(t_(sp[8]), 0.6), 3500), 0.2, 1.2, 3.5)]

@spot('amb_drowned_bell', -25, 70, pri=3, max=1, pitch=0.004, duck=0.15)
def amb_drowned_bell():
    return [fade(drowned(0.62, 3), 0.1, 3.0)]

@spot('amb_thunder', -17, 45, pri=4, max=2, pitch=0.1, rev=0.3)
def amb_thunder():
    return [fade(t_(fs('840628'))[: n_(6.0)], 0.005, 2.0), fade(t_(fs('534023'))[: n_(7.0)], 0.01, 2.5), fade(t_(fs('567945'), -38)[: n_(7.0)], 0.02, 2.5)]

@spot('amb_drip', -30, 4, pitch=0.2, max=3)
def amb_drip():
    a = cut(t_(fs('683102'), -34), 0.5)
    return [verb(pitch(a, f), 0.7, 2.4, 2.0, 4500, seed=40 + i) for i, f in enumerate([1.0, 1.35, 0.8])]

@spot('amb_rumble', -27, 18, pri=2)
def amb_rumble():
    st_ = [t_(x) for x in rd('stones_*.ogg')]
    return [verb(mix((lp(noise(3.0, 'brown', 20 + i), 140) * env_points(3.0, [(0, 0), (0.8, 1), (1.6, 0.4), (3, 0)]), 0), (lp(cut(st_[i], 0.8), 2000), -14, 0.9)), 0.35, 2.2, 2.2, 1500)
            for i in range(3)]

@spot('amb_moan', -29, 16, pri=2, pitch=0.08)
def amb_moan():
    a = t_(fs('426628'), -36)
    return [verb(lp(pitch(a, f), 1100), 0.6, 2.0, 2.4, 1600) for f in (0.72, 0.6)]

@spot('amb_chain', -30, 9)
def amb_chain():
    ch = [t_(x) for x in rd('chain_*.ogg')]
    return [verb(pitch(c, 0.85), 0.5, 2.4, 2.0, 4000) for c in ch]
