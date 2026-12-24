#!/usr/bin/env python3
"""Ambience beds: seamless stereo loops. usage: build_beds.py [id ...]"""
import os, sys
import numpy as np
from scipy import signal
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import synth
from synth import fs, pk, lp, hp, bp, rng, noise, trim, pitch, norm, n_
from dsp import SR, db, lin, lufs, limit, encode, load
from common import OUT, read_manifest, write_manifest, write_credits

PAD = 1.0
BEDS = {}

def bed(bid, level, kbps=56):
    def deco(fn):
        BEDS[bid] = (level, kbps, fn)
        return fn
    return deco

def stereo_fs(sid, start, dur):
    synth.mark('fs:%s' % sid)
    return load(os.path.join(synth.RAW, 'fs', '%s.ogg' % sid), ch=2, start=start, dur=dur)

def loop2(x, xf=2.0):
    """Seamless loop from a recording: the tail crossfades into the head."""
    return synth.loopify(x, xf)

def widen(x, frac=0.47):
    """Decorrelate a near-mono loop: the right ear hears the same place half a loop later."""
    mono = x.mean(axis=1) if x.ndim == 2 else x
    other = np.roll(mono, int(len(mono) * frac))
    side = x if x.ndim == 2 else np.stack([x, x], 1)
    wide = np.stack([mono * 0.85 + other * 0.4, other * 0.85 + mono * 0.4], 1)
    return wide if np.allclose(side[:, 0], side[:, 1], atol=1e-3) else side

def circ_add(buf, snd, at, gl, gr):
    """Place a sound on a loop, wrapping around the end."""
    idx = (at + np.arange(len(snd))) % len(buf)
    buf[idx, 0] += snd * gl
    buf[idx, 1] += snd * gr

def circ_verb(x, seconds, decay, damp, wet, seed):
    """Reverb that wraps around the loop point."""
    out = x.copy()
    n = len(x)
    for c in range(2):
        h = synth.ir(seconds, decay, damp, seed + c, 0.02)
        full = signal.fftconvolve(x[:, c], h)
        tail = np.zeros(n)
        for i in range(0, len(full), n):
            part = full[i:i + n]
            tail[:len(part)] += part
        out[:, c] += tail * wet
    return out

def pnoise(dur, color, seed, lo, hi):
    n = n_(dur)
    f = np.fft.rfftfreq(n, 1 / SR)
    mag = ((f > lo) & (f < hi)).astype(float)
    mag = np.convolve(mag, np.ones(31) / 31, 'same')
    if color == 'pink': mag /= np.sqrt(np.maximum(f, 20))
    if color == 'brown': mag /= np.maximum(f, 20)
    return norm(np.fft.irfft(mag * np.exp(2j * np.pi * rng(seed).random(len(f))), n))

def swell(dur, cycles, seed, lo):
    t = np.arange(n_(dur)) / SR
    r = rng(seed)
    y = sum(np.sin(2 * np.pi * c * t / dur + r.uniform(0, 6)) for c in cycles) / len(cycles)
    return lo + (1 - lo) * (0.5 + 0.5 * y)

# ---------------------------------------------------------------------------
@bed('lake', -31)
def lake():
    return loop2(stereo_fs('568819', 9.0, 40.0), 3.0)

@bed('forest_day', -31)
def forest_day():
    return widen(loop2(hp(stereo_fs('757868', 25.0, 42.0), 90), 3.0))

@bed('forest_night', -33)
def forest_night():
    c = loop2(hp(stereo_fs('750874', 30.0, 37.0), 150), 3.0)
    wind = pnoise(len(c) / SR, 'pink', 3, 80, 700)[: len(c)] * swell(len(c) / SR, [2, 3, 5], 3, 0.3)[: len(c)]
    w = widen(c)
    w += np.stack([wind, np.roll(wind, len(wind) // 3)], 1) * 0.02
    return w

@bed('village', -31)
def village():
    a = stereo_fs('703642', 1.0, 21.0)
    b = stereo_fs('703642', 72.0, 21.0)
    k = n_(2.0)
    w = np.linspace(0, np.pi / 2, k)[:, None]
    x = np.concatenate([a[:-k], a[-k:] * np.cos(w) + b[:k] * np.sin(w), b[k:]])
    x = hp(loop2(x, 2.5), 110)
    birds = loop2(hp(stereo_fs('757868', 60.0, len(x) / SR + 2.0), 700), 2.0)[: len(x)]
    y = x.copy()
    y[: len(birds)] += birds * (np.sqrt(np.mean(x ** 2)) / (np.sqrt(np.mean(birds ** 2)) + 1e-9)) * 0.35
    return widen(y)

@bed('ruins_wind', -30)
def ruins_wind():
    d = 30.0
    rec = loop2(hp(stereo_fs('486599', 0.3, 30.8), 60), 2.5)
    rec = widen(rec)
    n = len(rec)
    moan = bp(pnoise(n / SR, 'white', 5, 250, 1400), 380, 520, 2) * swell(n / SR, [1, 2, 3], 5, 0.0)[: n] ** 2
    high = bp(pnoise(n / SR, 'white', 6, 400, 2000), 640, 800, 2) * swell(n / SR, [2, 3, 5], 8, 0.0)[: n] ** 3
    rms = np.sqrt(np.mean(rec ** 2))
    rec[:, 0] += norm(moan) * rms * 0.9 + norm(high) * rms * 0.25
    rec[:, 1] += np.roll(norm(moan), n // 5) * rms * 0.9 + np.roll(norm(high), n // 7) * rms * 0.35
    return rec

@bed('crypt_drips', -33)
def crypt_drips():
    d = 24.0
    buf = np.zeros((n_(d), 2))
    r = rng(17)
    drop = trim(fs('683102'), -35)[: n_(0.5)]
    for i in range(34):
        at = r.integers(0, len(buf))
        if r.random() < 0.5:
            snd = pitch(drop, r.uniform(0.75, 1.5))
        else:  # synthetic drip: a short rising resonance
            t = np.arange(n_(0.09)) / SR
            f = r.uniform(700, 1900) * (1 + 0.6 * t / 0.09)
            snd = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.018) * np.minimum(1, t / 0.002)
        pan = r.uniform(0.15, 0.85)
        g = r.uniform(0.1, 1.0) ** 1.6
        circ_add(buf, norm(snd), at, g * np.cos(pan * np.pi / 2), g * np.sin(pan * np.pi / 2))
    buf = circ_verb(buf, 3.0, 2.0, 3200, 0.9, 21)
    seep = pnoise(d, 'pink', 8, 900, 4000) * swell(d, [3, 7, 11], 9, 0.4)
    rms = np.sqrt(np.mean(buf ** 2))
    buf += np.stack([seep, np.roll(seep, len(seep) // 2)], 1) * rms * 0.9
    return buf

@bed('crypt_drone', -30, 48)
def crypt_drone():
    d = 32.0
    t = np.arange(n_(d)) / SR
    r = rng(31)
    buf = np.zeros((len(t), 2))
    for f0, amp in [(36.7, 1.0), (55.0, 0.6), (73.4, 0.35), (110.0, 0.16), (116.54, 0.09), (155.6, 0.05)]:
        for c in range(2):
            f = (round(f0 * d) + c) / d  # whole cycles per loop; the ears beat slowly
            lfo = 0.65 + 0.35 * np.sin(2 * np.pi * r.integers(1, 5) * t / d + r.uniform(0, 6))
            buf[:, c] += amp * lfo * (np.sin(2 * np.pi * f * t) + 0.3 * np.sin(4 * np.pi * f * t + 1))
    air = pnoise(d, 'brown', 12, 30, 600) * swell(d, [1, 3], 12, 0.35)
    breath = bp(pnoise(d, 'white', 13, 150, 900), 240, 330, 2) * swell(d, [2, 5], 14, 0.0) ** 2
    rms = np.sqrt(np.mean(buf ** 2))
    for c in range(2):
        buf[:, c] += norm(np.roll(air, c * len(air) // 3)) * rms * 1.0 + norm(np.roll(breath, c * len(air) // 4)) * rms * 0.3
    return buf

@bed('rain', -27)
def rain():
    return widen(loop2(hp(stereo_fs('454128', 150.0, 33.0), 120), 2.0))

@bed('storm_wind', -26)
def storm_wind():
    x = widen(loop2(hp(stereo_fs('408266', 1.0, 23.0), 45), 3.0))
    n = len(x)
    gust = swell(n / SR, [1, 2, 3, 5], 41, 0.45)[: n]
    return x * gust[:, None]

@bed('castle', -36, 48)
def castle():
    d = 28.0
    tone_ = pnoise(d, 'brown', 51, 35, 300)
    far = loop2(lp(stereo_fs('486599', 0.3, 30.8), 420, 4), 2.8)[: n_(d)]
    buf = np.stack([tone_, np.roll(tone_, len(tone_) // 2)], 1)
    rms = np.sqrt(np.mean(buf ** 2))
    far *= rms / (np.sqrt(np.mean(far ** 2)) + 1e-9)
    buf[: len(far)] += widen(far)[: len(far)] * 0.9
    return buf

def main(ids):
    m = read_manifest()
    os.makedirs(os.path.join(OUT, 'beds'), exist_ok=True)
    for bid, (target, kbps, fn) in BEDS.items():
        if ids and bid not in ids: continue
        synth._current[0] = 'ambience:' + bid
        x = fn()
        x = x - x.mean(axis=0)
        x = x * lin(target - lufs(x))
        x = limit(x, -3.0)
        pad = n_(PAD)
        y = np.concatenate([x[-pad:], x, x[:pad]])
        path = os.path.join(OUT, 'beds', bid + '.webm')
        encode(y, path, kbps)
        m = read_manifest()
        m['beds'][bid] = dict(file='beds/%s.webm' % bid, loopStart=PAD, loopEnd=round(PAD + len(x) / SR, 6))
        write_manifest(m)
        print(bid, '%.1f s' % (len(x) / SR), os.path.getsize(path) // 1024, 'KiB', 'LUFS %.1f' % lufs(x), flush=True)
    if not ids: write_credits('beds', synth.USED)

if __name__ == '__main__':
    main(sys.argv[1:])
