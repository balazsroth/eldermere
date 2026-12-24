"""Sound building blocks: slicing recordings, layering, and offline synthesis (mono float arrays at 48 kHz)."""
import glob, os
import numpy as np
from scipy import signal
from dsp import SR, load, db, lin, rms_curve, lufs, block_loudness, k_weight, fade, hp, lp, bp

RAW = os.environ.get('AUDIO_RAW', '/tmp/claude-0/s/076306337769/scratchpad/audio/raw')
USED = {}          # source key -> set of sound ids, for the credits file
_current = [None]  # id being built
_cache = {}

def rng(seed=None): return np.random.default_rng(seed)

def mark(key):
    if _current[0]: USED.setdefault(key, set()).add(_current[0])

def fs(sid):
    """A Freesound preview fetched by fetch_fs.py."""
    mark('fs:%s' % sid)
    p = os.path.join(RAW, 'fs', '%s.ogg' % sid)
    if p not in _cache: _cache[p] = load(p, ch=1)[:, 0]
    return _cache[p].copy()

def pk(pack, pattern):
    """Files of a downloaded pack, as a sorted list of mono arrays."""
    mark('pk:%s' % pack)
    hits = sorted(glob.glob(os.path.join(RAW, 'packs', pack, '**', pattern), recursive=True))
    hits = [h for h in hits if '__MACOSX' not in h and not os.path.basename(h).startswith('._')]
    if not hits: raise FileNotFoundError('%s/%s' % (pack, pattern))
    out = []
    for h in hits:
        if h not in _cache: _cache[h] = load(h, ch=1)[:, 0]
        out.append(_cache[h].copy())
    return out

def n_(seconds): return int(seconds * SR)

def trim(x, thresh=-45, pre=0.004, tail=0.01):
    """Cut leading and trailing silence, relative to the peak."""
    a = np.abs(x)
    if not len(a) or a.max() == 0: return x
    idx = np.flatnonzero(a > a.max() * lin(thresh))
    return x[max(0, idx[0] - n_(pre)): min(len(x), idx[-1] + n_(tail))]

def events(x, rel=-28, gap=0.09, minlen=0.03, maxlen=1.0, window=None, pre=0.012):
    """Split a recording into separate hits / steps by its envelope."""
    if window: x = x[n_(window[0]): n_(window[1])]
    h = n_(0.005)
    m = len(x) // h
    env = np.sqrt(np.mean(x[:m * h].reshape(m, h) ** 2, axis=1) + 1e-12)
    ref = np.percentile(env, 98)
    floor = np.percentile(env, 15)
    th = max(ref * lin(rel), floor * 2.5)
    on = env > th
    segs = []
    i = 0
    while i < m:
        if not on[i]: i += 1; continue
        j = i
        quiet = 0
        k = i
        while k < m and quiet < gap / 0.005:
            if on[k]: j = k; quiet = 0
            else: quiet += 1
            k += 1
        a, b = max(0, i * h - n_(pre)), min(len(x), (j + 1) * h + n_(0.05))
        if b - a >= n_(minlen):
            s = x[a:b][:n_(maxlen)]
            segs.append(fade(s, 0.002, min(0.06, len(s) / SR * 0.35)))
        i = j + 1
        while i < m and on[i]: i += 1
    return segs

def pick(segs, n, seed=3):
    """n typical segments: drop the outliers in level, keep a spread."""
    if len(segs) <= n: return segs
    lv = np.array([db(np.sqrt(np.mean(s ** 2))) for s in segs])
    order = np.argsort(np.abs(lv - np.median(lv)))
    pool = order[: max(n, int(len(segs) * 0.75))]
    r = rng(seed)
    sel = sorted(r.choice(pool, n, replace=False))
    return [segs[i] for i in sel]

def pitch(x, factor):
    """Resample: factor > 1 is higher and shorter."""
    if abs(factor - 1) < 1e-3: return x
    idx = np.arange(0, len(x) - 1, factor)
    return np.interp(idx, np.arange(len(x)), x)

def norm(x, peak=1.0):
    m = np.max(np.abs(x)) if len(x) else 0
    return x * (peak / m) if m > 0 else x

def mix(*layers):
    """layers: (signal, gain_db[, delay_s]). Each layer is peak-normalised first, so gains are relative."""
    items = [(norm(l[0]) * lin(l[1]), n_(l[2]) if len(l) > 2 else 0) for l in layers]
    n = max(len(s) + d for s, d in items)
    out = np.zeros(n)
    for s, d in items: out[d:d + len(s)] += s
    return out

def env_ad(n, attack, decay_tau, hold=0.0):
    t = np.arange(n) / SR
    e = np.exp(-np.maximum(0, t - attack - hold) / decay_tau)
    a = max(1, n_(attack))
    e[:a] *= np.linspace(0, 1, a)[:min(a, n)]
    return e

def env_points(dur, pts):
    """Piecewise linear envelope from [(time, value), ...]."""
    t = np.arange(n_(dur)) / SR
    xs, ys = zip(*pts)
    return np.interp(t, xs, ys)

def noise(dur, color='white', seed=None):
    r = rng(seed)
    n = n_(dur)
    w = r.standard_normal(n)
    if color == 'white': return w * 0.3
    spec = np.fft.rfft(w)
    f = np.fft.rfftfreq(n, 1 / SR)
    f[0] = f[1] if n > 1 else 1
    spec *= 1 / np.sqrt(f) if color == 'pink' else 1 / f
    y = np.fft.irfft(spec, n)
    return norm(hp(y, 20), 0.6)

def sweep_filter(x, freqs, q=2.0, kind='band', block=256):
    """Time-varying biquad; freqs is an array (per sample) of the centre / cut-off frequency."""
    out = np.empty_like(x)
    zi = np.zeros(2)
    for i in range(0, len(x), block):
        f0 = float(np.clip(freqs[min(i + block // 2, len(freqs) - 1)], 20, SR * 0.45))
        w = 2 * np.pi * f0 / SR
        al = np.sin(w) / (2 * q)
        c = np.cos(w)
        if kind == 'band': b = np.array([al, 0, -al])
        elif kind == 'low': b = np.array([(1 - c) / 2, 1 - c, (1 - c) / 2])
        else: b = np.array([(1 + c) / 2, -(1 + c), (1 + c) / 2])
        a = np.array([1 + al, -2 * c, 1 - al])
        out[i:i + block], zi = signal.lfilter(b / a[0], a / a[0], x[i:i + block], zi=zi)
    return out

def whoosh(dur, f0, f1, f2=None, q=1.6, peak_at=0.45, seed=None, color='pink'):
    """Air movement: band-passed noise with a moving centre and a swelling envelope."""
    n = n_(dur)
    f2 = f0 if f2 is None else f2
    freqs = np.interp(np.linspace(0, 1, n), [0, peak_at, 1], [f0, f1, f2])
    y = sweep_filter(noise(dur, color, seed), freqs, q)
    t = np.linspace(0, 1, n)
    e = np.where(t < peak_at, (t / peak_at) ** 2.2, np.maximum(0, 1 - (t - peak_at) / (1 - peak_at)) ** 1.8)
    return norm(y * e)

def tone(freq, dur, partials=((1, 1.0),), vib=0.0, vibf=5.0, detune=0.0, seed=1):
    t = np.arange(n_(dur)) / SR
    r = rng(seed)
    y = np.zeros_like(t)
    f = np.full_like(t, freq) if np.isscalar(freq) else np.interp(t, np.linspace(0, dur, len(freq)), freq)
    for mult, amp in partials:
        d = 1 + detune * r.uniform(-1, 1)
        ph = 2 * np.pi * np.cumsum(f * mult * d * (1 + vib * np.sin(2 * np.pi * vibf * t + r.uniform(0, 6)))) / SR
        y += amp * np.sin(ph + r.uniform(0, 6))
    return norm(y)

def modal(modes, dur, seed=1, strike=0.002):
    """Struck resonant object: (frequency, amplitude, decay seconds) per mode, with a tiny noise click."""
    t = np.arange(n_(dur)) / SR
    r = rng(seed)
    y = np.zeros_like(t)
    for f, a, d in modes:
        if f < SR * 0.45: y += a * np.sin(2 * np.pi * f * t + r.uniform(0, 6)) * np.exp(-t / d)
    k = n_(strike)
    y[:k] *= np.linspace(0, 1, k)
    return norm(y)

def bell(f0, dur, decay=2.0, seed=1, bright=1.0):
    """Church-bell partial series with beating pairs."""
    ratios = [(0.5, 0.5, 1.3), (1.0, 1.0, 1.0), (1.19, 0.75, 0.85), (1.5, 0.4, 0.7), (2.0, 0.65, 0.65),
              (2.51, 0.3, 0.45), (2.66, 0.3, 0.4), (3.01, 0.22, 0.35), (4.16, 0.18, 0.25), (5.43, 0.1, 0.18), (6.8, 0.06, 0.12)]
    modes = []
    for r_, a, d in ratios:
        a_ = a * (bright ** np.log2(max(r_, 1)))
        modes.append((f0 * r_, a_, decay * d))
        modes.append((f0 * r_ * 1.0028, a_ * 0.5, decay * d * 0.9))
    return modal(modes, dur, seed)

def pluck(freq, dur=1.6, damp=0.996, bright=0.55, seed=2):
    """Karplus-Strong string: a soft harp."""
    n = n_(dur)
    p = max(2, int(round(SR / freq - 0.5)))
    r = rng(seed)
    buf = r.uniform(-1, 1, p)
    buf = lp(np.tile(buf, 4), 800 + 9000 * bright, 2)[-p:]
    buf -= buf.mean()
    a = np.zeros(p + 2); a[0] = 1; a[p] = -0.5 * damp; a[p + 1] = -0.5 * damp
    exc = np.zeros(n); exc[:p] = buf[:min(p, n)]
    y = signal.lfilter([1], a, exc)
    return fade(norm(hp(y, 40)), 0.001, min(0.4, dur * 0.4))

def shimmer(dur, base=900, density=40, seed=4, rise=0.0, decay=None):
    """A cloud of short glassy partials from a pentatonic-ish set."""
    r = rng(seed)
    y = np.zeros(n_(dur) + n_(0.6))
    scale = [1, 9 / 8, 6 / 5, 3 / 2, 8 / 5, 2, 9 / 4, 12 / 5, 3, 4]
    for _ in range(int(density * dur)):
        t0 = r.uniform(0, dur * 0.85)
        f = base * scale[r.integers(len(scale))] * (1 + rise * t0 / dur) * r.uniform(0.997, 1.003)
        d = r.uniform(0.08, 0.35)
        g = tone(f, d * 2.2, ((1, 1), (2.76, 0.18))) * env_ad(n_(d * 2.2), 0.004, d * 0.45)
        i = n_(t0)
        amp = r.uniform(0.25, 1.0) * np.sin(np.pi * min(0.98, (t0 + 0.05) / dur)) ** 0.6
        y[i:i + len(g)] += g[:len(y) - i] * amp
    if decay: y *= env_ad(len(y), 0.01, decay)
    return norm(y)

def choir(notes, dur, vowel='ah', voices=5, seed=9, attack=0.3, release=0.6, breath=0.05):
    """Additive source with formant filtering: a soft synthetic choir."""
    r = rng(seed)
    t = np.arange(n_(dur)) / SR
    src = np.zeros_like(t)
    for f0 in notes:
        for _ in range(voices):
            f = f0 * (1 + r.uniform(-0.006, 0.006))
            vib = 1 + 0.006 * np.sin(2 * np.pi * r.uniform(4.3, 5.8) * t + r.uniform(0, 6)) * np.minimum(1, t / 0.6)
            ph = 2 * np.pi * np.cumsum(f * vib) / SR + r.uniform(0, 6)
            for k in range(1, int(min(40, 5200 / f)) + 1):
                src += np.sin(k * ph) / k ** 1.25
    src = norm(src) + noise(dur, 'pink', seed) * breath
    forms = {'ah': [(700, 1.0, 90), (1150, 0.6, 110), (2800, 0.25, 160)], 'oo': [(350, 1.0, 70), (750, 0.35, 90), (2400, 0.1, 150)],
             'oh': [(480, 1.0, 80), (850, 0.6, 100), (2600, 0.18, 150)]}[vowel]
    y = sum(g * bp(src, f - bw, f + bw, 1) for f, g, bw in forms) + 0.12 * lp(src, 500)
    e = np.minimum(1, t / attack) * np.minimum(1, (dur - t) / release)
    return norm(y * np.clip(e, 0, 1))

def thud(f0=90, dur=0.35, drop=0.5, seed=5):
    """Body of an impact: a falling sine with a little low noise."""
    t = np.arange(n_(dur)) / SR
    f = f0 * (drop + (1 - drop) * np.exp(-t / 0.05))
    y = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / (dur * 0.28))
    y += lp(noise(dur, 'white', seed), f0 * 4) * np.exp(-t / (dur * 0.12)) * 0.8
    return fade(norm(y), 0.001, 0.05)

def ir(seconds=1.2, decay=4.0, damp=3000, seed=11, pre=0.008):
    n = n_(seconds)
    t = np.arange(n) / SR
    y = lp(rng(seed).standard_normal(n), damp) * np.exp(-t * decay)
    y[:n_(pre)] = 0
    return y / np.sqrt(np.sum(y ** 2))

def verb(x, wet=0.25, seconds=1.2, decay=4.0, damp=3500, seed=11):
    """Small baked-in space; the engine adds the room of the place on top."""
    h = ir(seconds, decay, damp, seed)
    w = signal.fftconvolve(x, h)
    out = np.zeros(len(w))
    out[:len(x)] = x
    out += w * wet * (np.max(np.abs(x)) / max(1e-9, np.max(np.abs(w))))
    return trim(out, -55, tail=0.02)

def rev(x): return x[::-1].copy()

def sat(x, drive=2.0):
    return np.tanh(norm(x) * drive) / np.tanh(drive)

def loopify(x, xfade=0.5):
    """Make a segment loop seamlessly: equal-power crossfade of its tail into its head."""
    k = n_(xfade)
    body = x[k:].copy() if x.ndim == 1 else x[k:].copy()
    head = x[:k]
    w = np.linspace(0, np.pi / 2, k)
    fo, fi = np.cos(w), np.sin(w)
    if x.ndim == 2: fo, fi = fo[:, None], fi[:, None]
    body[-k:] = body[-k:] * fo + head * fi
    return body

def finalize(x, level, ceiling=-1.5):
    """Level by the loudest 100 ms (K-weighted), with a peak ceiling."""
    x = x - np.mean(x[: min(len(x), 48)]) * 0
    x = hp(x, 28)
    pad = np.concatenate([x, np.zeros(max(0, n_(0.1) - len(x)))])
    loud = block_loudness(pad[:, None], win=0.1, hop=0.02).max()
    y = x * lin(level - loud)
    pk_ = np.max(np.abs(y))
    c = lin(ceiling)
    if pk_ > c:
        over = pk_ / c
        if over < 2.0: # gentle soft clip keeps the loudness of percussive hits
            k = c * 0.6
            a = np.abs(y)
            y = np.where(a < k, y, np.sign(y) * (k + (c - k) * np.tanh((a - k) / (c - k))))
        else:
            k = c * 0.55
            y = y * (2.0 / over)
            a = np.abs(y)
            y = np.where(a < k, y, np.sign(y) * (k + (c - k) * np.tanh((a - k) / (c - k))))
    return fade(y, 0.0015, 0.008)

def finalize_loop(x, level, ceiling=-3.0):
    """Level a loop without fades so the seam stays intact."""
    spec_hp = hp(np.concatenate([x, x, x]), 28)[len(x):2 * len(x)]
    loud = block_loudness(np.tile(spec_hp, max(1, n_(0.5) // len(x) + 1))[:, None], win=0.4, hop=0.1)
    y = spec_hp * lin(level - float(np.percentile(loud, 80)))
    c = lin(ceiling)
    k = c * 0.6
    a = np.abs(y)
    return np.where(a < k, y, np.sign(y) * (k + (c - k) * np.tanh((a - k) / (c - k))))
