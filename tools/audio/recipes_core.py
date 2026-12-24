"""Interface, footsteps and body movement: the small first bundle."""
from synth import *

KBPS = 64
SOUNDS = {}

def sound(sid, level, **meta):
    def deco(fn):
        SOUNDS[sid] = (dict(level=level, **meta), fn)
        return fn
    return deco

# ---- footsteps -----------------------------------------------------------
STEP = dict(pri=2, max=4, pitch=0.07, ref=2.2, rev=0.7)

def steps(x, window, n=8, maxlen=0.42, rel=-24, gap=0.07, hipass=55):
    ev = [hp(s, hipass) for s in events(x, rel=rel, gap=gap, maxlen=maxlen, window=window, minlen=0.06)]
    return pick(ev, n)

sound('step_grass', -31, **STEP)(lambda: steps(fs('556042'), (0.2, 19.0)))
sound('step_dirt', -30, **STEP)(lambda: steps(fs('556002'), (0.2, 16.5)))
sound('step_wood', -29, **STEP)(lambda: steps(fs('543685'), (0.0, 12.6), maxlen=0.45, gap=0.12))
sound('step_stone', -30, **STEP)(lambda: steps(fs('465299'), (1.0, 40.0), maxlen=0.36, rel=-20, gap=0.1))
sound('step_sand', -31, **STEP)(lambda: steps(fs('564893'), (0.2, 27.0)))
sound('step_snow', -31, **STEP)(lambda: steps(fs('613849'), None, maxlen=0.55, gap=0.15))

@sound('step_water', -27, **STEP)
def step_water():
    drops = pk('fantasy-sound-effects-library', 'Footstep_Water_*.wav')[:8]
    return [fade(trim(x, -40)[: n_(0.55)], 0.003, 0.2) for x in drops]

# ---- movement ------------------------------------------------------------
@sound('cloth_move', -36, pri=1, max=2, pitch=0.08, ref=2)
def cloth_move():
    ev = events(fs('435289'), rel=-18, gap=0.12, maxlen=0.45, minlen=0.12)
    return [fade(s, 0.03, 0.12) for s in pick(ev, 6)]

@sound('armor_move', -34, pri=1, max=2, pitch=0.07, ref=2)
def armor_move():
    ev = events(fs('805470'), rel=-18, gap=0.1, maxlen=0.45, minlen=0.1)
    chain = [trim(c, -35)[: n_(0.35)] for c in pk('rpg-sound-pack', 'chainmail*.wav')]
    out = pick(ev, 4)
    out += [mix((c, 0), (s, -8)) for c, s in zip(chain, pick(ev, 6, seed=8)[2:])]
    return [fade(s, 0.01, 0.1) for s in out]

@sound('jump', -30, pri=3, max=2, pitch=0.06, ref=2.5)
def jump():
    cl = pick(events(fs('481075'), rel=-16, gap=0.1, maxlen=0.3, minlen=0.1), 4)
    boots = pk('fantasy-weapons-and-apparel-sfx-library', 'boots-leather-jump-0*.wav')
    return [fade(mix((trim(b, -35)[: n_(0.35)], 0), (c, -7), (whoosh(0.22, 250, 900, 500, seed=i), -15)), 0.002, 0.1)
            for i, (b, c) in enumerate(zip(boots + boots[:1], cl))]

def heavy_steps():
    return events(fs('556002'), rel=-18, gap=0.12, maxlen=0.5, minlen=0.08, window=(35.0, 47.0))

@sound('land', -25, pri=4, max=2, pitch=0.06, ref=3)
def land():
    return [fade(mix((s, 0), (thud(95, 0.22, seed=i), -9)), 0.002, 0.12) for i, s in enumerate(pick(heavy_steps(), 5))]

@sound('land_heavy', -18, pri=6, max=2, pitch=0.05, ref=4)
def land_heavy():
    ev = pick(heavy_steps(), 3, seed=5)
    cl = events(fs('481075'), rel=-16, gap=0.1, maxlen=0.35, minlen=0.1)
    ar = events(fs('805470'), rel=-18, gap=0.1, maxlen=0.35, minlen=0.1)
    return [verb(mix((s, -2), (thud(70, 0.45, 0.45, seed=i), 0), (cl[i], -10, 0.02), (ar[i], -13, 0.04)), 0.12, 0.7, 7)
            for i, s in enumerate(ev)]

@sound('dodge', -24, pri=4, max=2, pitch=0.07, ref=3)
def dodge():
    cl = pick(events(fs('481075'), rel=-16, gap=0.14, maxlen=0.5, minlen=0.2), 5, seed=12)
    sc = pick(events(fs('556002'), rel=-22, gap=0.07, maxlen=0.3, window=(0.2, 16.5)), 5, seed=13)
    return [fade(mix((whoosh(0.34, 180, 1100, 300, seed=20 + i), -3), (c, 0, 0.03), (s, -9, 0.24)), 0.004, 0.1)
            for i, (c, s) in enumerate(zip(cl, sc))]

@sound('swim_stroke', -27, pri=3, max=2, pitch=0.1, ref=3)
def swim_stroke():
    sp = pk('40-cc0-water-splash-slime-sfx', 'splash_*.ogg')
    return [fade(lp(trim(s, -35)[: n_(0.75)], 5500), 0.04, 0.25) for s in sp[:6]]

@sound('splash_small', -21, pri=4, max=3, pitch=0.1, ref=4)
def splash_small():
    sp = pk('40-cc0-water-splash-slime-sfx', 'splash_*.ogg')
    return [fade(trim(s, -40)[: n_(0.9)], 0.002, 0.25) for s in sp[6:11]]

@sound('splash_big', -15, pri=7, max=2, pitch=0.07, ref=7)
def splash_big():
    sp = pk('40-cc0-water-splash-slime-sfx', 'splash_*.ogg')
    water = pk('fantasy-sound-effects-library', 'Footstep_Water_*.wav')
    out = []
    for i in range(3):
        out.append(verb(mix((trim(sp[11 + i], -45), 0), (thud(85, 0.4, 0.4, seed=i), -8), (pitch(sp[2 + i], 0.62), -3, 0.05),
                            (water[i * 2], -10, 0.35))[: n_(1.5)], 0.15, 1.0, 5))
    return out

# ---- interface -----------------------------------------------------------
UI = dict(pri=9, max=2, pitch=0.015, rev=0)

def harp(f, dur=1.4, bright=0.45, seed=2): return pluck(f, dur, 0.997, bright, seed)

D4, E4, F4, G4, A4, C5, D5, E5, F5, G5, A5, D6 = 293.66, 329.63, 349.23, 392.0, 440.0, 523.25, 587.33, 659.25, 698.46, 783.99, 880.0, 1174.66

@sound('ui_hover', -37, **UI)
def ui_hover():
    a = pk('51-ui-sound-effects-buttons-switches-and-clicks', 'rollover*.wav')
    return [fade(lp(trim(x, -35)[: n_(0.09)], 5200), 0.002, 0.03) for x in a[:3]]

@sound('ui_click', -28, **UI)
def ui_click():
    a = pk('50-rpg-sound-effects', 'metalClick.ogg') + pk('51-ui-sound-effects-buttons-switches-and-clicks', 'click*.wav')
    wood = pk('100-cc0-sfx-2', 'sfx100v2_wood_hit_*.ogg')
    return [verb(mix((trim(a[0], -35)[: n_(0.12)], -5), (pitch(trim(wood[i], -30)[: n_(0.1)], 1.5), -3), (harp(D5, 0.5, 0.3, i), -12)), 0.1, 0.5, 9)
            for i in range(3)]

@sound('ui_open', -27, **UI)
def ui_open():
    b = pk('50-rpg-sound-effects', 'bookFlip*.ogg')
    return [verb(mix((trim(x, -35)[: n_(0.5)], 0), (harp(D4, 0.9, 0.3, 4), -10), (harp(A4, 0.8, 0.3, 5), -12, 0.07)), 0.16, 0.9, 5) for x in b[:2]]

@sound('ui_close', -29, **UI)
def ui_close():
    b = pk('50-rpg-sound-effects', 'bookPlace*.ogg')
    return [verb(mix((trim(x, -35)[: n_(0.4)], 0), (harp(A4, 0.6, 0.25, 6), -13), (harp(D4, 0.7, 0.25, 7), -12, 0.06)), 0.14, 0.7, 6) for x in b[:2]]

@sound('ui_equip', -23, **UI)
def ui_equip():
    belt = pk('50-rpg-sound-effects', 'beltHandle*.ogg')
    latch = pk('50-rpg-sound-effects', 'metalLatch.ogg')[0]
    return [verb(mix((trim(b, -35)[: n_(0.45)], 0), (trim(latch, -35)[: n_(0.25)], -7, 0.12)), 0.1, 0.5, 9) for b in belt[:2]]

@sound('ui_error', -25, **UI)
def ui_error():
    wood = pk('100-cc0-sfx-2', 'sfx100v2_wood_hit_*.ogg')
    w = pitch(trim(wood[0], -30)[: n_(0.16)], 0.62)
    low = lambda f, s: pluck(f, 0.5, 0.985, 0.25, s)
    return verb(mix((w, -4), (low(146.83, 3), -3), (w, -7, 0.13), (low(138.59, 8), -4, 0.13)), 0.08, 0.4, 10)

@sound('ui_confirm', -23, **UI)
def ui_confirm():
    return verb(mix((harp(D4, 1.3, 0.4, 2), -2), (harp(A4, 1.3, 0.45, 3), -3, 0.07), (harp(D5, 1.4, 0.5, 4), -3, 0.14),
                    (bell(D6, 1.2, 0.5, bright=0.6), -19, 0.14)), 0.22, 1.6, 3.2)

@sound('chat_message', -28, **UI)
def chat_message():
    return verb(mix((harp(A5, 0.7, 0.45, 9), -2), (harp(E5, 0.7, 0.35, 10), -6, 0.09)), 0.2, 1.0, 4)
