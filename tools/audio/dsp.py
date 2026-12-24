"""Small audio helpers shared by the offline asset scripts (numpy / scipy + ffmpeg)."""
import subprocess
import numpy as np
from scipy import signal

SR = 48000

def load(path, sr=SR, ch=2, start=None, dur=None):
    """Decode any file to float32 [n, ch]."""
    cmd = ['ffmpeg', '-v', 'error', '-nostdin']
    if start is not None: cmd += ['-ss', str(start)]
    if dur is not None: cmd += ['-t', str(dur)]
    cmd += ['-i', str(path), '-f', 'f32le', '-ac', str(ch), '-ar', str(sr), '-']
    raw = subprocess.run(cmd, check=True, capture_output=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, ch).astype(np.float64)

def db(x): return 20 * np.log10(np.maximum(x, 1e-9))
def lin(d): return 10 ** (d / 20)

def rms_curve(x, sr=SR, win=0.5, hop=0.25):
    m = x.mean(axis=1) if x.ndim == 2 else x
    w, h = int(win * sr), int(hop * sr)
    if len(m) < w: return np.array([db(np.sqrt(np.mean(m ** 2)))])
    c = np.concatenate([[0], np.cumsum(m ** 2)])
    idx = np.arange(0, len(m) - w + 1, h)
    return db(np.sqrt((c[idx + w] - c[idx]) / w))

def k_weight(x, sr=SR):
    """ITU-R BS.1770 K weighting (48 kHz coefficients)."""
    assert sr == 48000
    b1 = [1.53512485958697, -2.69169618940638, 1.19839281085285]; a1 = [1.0, -1.69065929318241, 0.73248077421585]
    b2 = [1.0, -2.0, 1.0]; a2 = [1.0, -1.99004745483398, 0.99007225036621]
    y = signal.lfilter(b1, a1, x, axis=0)
    return signal.lfilter(b2, a2, y, axis=0)

def block_loudness(x, sr=SR, win=0.4, hop=0.1):
    y = k_weight(x if x.ndim == 2 else x[:, None], sr)
    w, h = int(win * sr), int(hop * sr)
    if len(y) < w:
        return np.array([-0.691 + 10 * np.log10(np.sum(np.mean(y ** 2, axis=0)) + 1e-12)])
    c = np.concatenate([np.zeros((1, y.shape[1])), np.cumsum(y ** 2, axis=0)])
    idx = np.arange(0, len(y) - w + 1, h)
    z = (c[idx + w] - c[idx]) / w
    return -0.691 + 10 * np.log10(np.sum(z, axis=1) + 1e-12)

def lufs(x, sr=SR):
    """Gated integrated loudness."""
    l = block_loudness(x, sr)
    g = l[l > -70]
    if not len(g): return -70.0
    mean = lambda v: 10 * np.log10(np.mean(10 ** (v / 10)))
    rel = mean(g) - 10
    g = g[g > rel]
    return float(mean(g))

def true_peak(x):
    up = signal.resample_poly(x, 4, 1, axis=0) if len(x) > 16 else x
    return float(db(np.max(np.abs(up))))

def fade(x, fin=0.0, fout=0.0, sr=SR):
    x = x.copy()
    n = len(x)
    a, b = min(int(fin * sr), n), min(int(fout * sr), n)
    if a: x[:a] *= (np.sin(np.linspace(0, np.pi / 2, a)) ** 2)[:, None] if x.ndim == 2 else np.sin(np.linspace(0, np.pi / 2, a)) ** 2
    if b: x[n - b:] *= (np.cos(np.linspace(0, np.pi / 2, b)) ** 2)[:, None] if x.ndim == 2 else np.cos(np.linspace(0, np.pi / 2, b)) ** 2
    return x

def sos(x, kind, f, order=4, sr=SR):
    s = signal.butter(order, f, btype=kind, fs=sr, output='sos')
    return signal.sosfilt(s, x, axis=0)

def hp(x, f, order=2, sr=SR): return sos(x, 'highpass', f, order, sr)
def lp(x, f, order=2, sr=SR): return sos(x, 'lowpass', f, order, sr)
def bp(x, lo, hi, order=2, sr=SR): return sos(x, 'bandpass', [lo, hi], order, sr)

def limit(x, ceiling_db=-1.0, sr=SR, release=0.08):
    """Look-ahead peak limiter: transparent below the ceiling."""
    from scipy.ndimage import minimum_filter1d, uniform_filter1d
    c = lin(ceiling_db)
    peak = np.max(np.abs(x), axis=1) if x.ndim == 2 else np.abs(x)
    gain = np.minimum(1.0, c / np.maximum(peak, 1e-9))
    look = int(0.004 * sr)
    g = minimum_filter1d(gain, size=look * 2 + 1)
    g = uniform_filter1d(minimum_filter1d(g, size=int(release * sr)), size=look * 2 + 1)
    g = np.minimum(g, gain)
    return x * (g[:, None] if x.ndim == 2 else g)

def encode(x, out, kbps, sr=SR, ch=None, app='audio'):
    """Write float [n, ch] to Ogg/Opus (container follows the extension)."""
    if x.ndim == 1: x = x[:, None]
    cmd = ['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(sr), '-ac', str(x.shape[1]), '-i', '-',
           '-c:a', 'libopus', '-b:a', '%dk' % kbps, '-vbr', 'on', '-compression_level', '10', '-application', app,
           '-map_metadata', '-1', str(out)]
    subprocess.run(cmd, input=np.ascontiguousarray(x, np.float32).tobytes(), check=True)

def write_wav(x, out, sr=SR):
    if x.ndim == 1: x = x[:, None]
    cmd = ['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(sr), '-ac', str(x.shape[1]), '-i', '-', '-c:a', 'pcm_f32le', str(out)]
    subprocess.run(cmd, input=np.ascontiguousarray(x, np.float32).tobytes(), check=True)
