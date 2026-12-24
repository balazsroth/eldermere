#!/usr/bin/env python3
"""Cut, loop, level and encode the music. usage: build_music.py [id ...]   (all when omitted)
Source files are the composers' own downloads in <raw>/music (see CREDITS below for the pages).
"""
import json, os, sys
import numpy as np
from scipy import signal, ndimage
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from dsp import SR, load, db, lin, lufs, limit, fade, encode
from common import OUT, RAW, read_manifest, write_manifest, write_credits

PAD = 1.0

# id: (state, source, options)
TRACKS = {
    'menu_illusionist':   ('menu',    'sb_the-illusionist.mp3', dict(cut=(1.8, 213), fade=(0.3, 4), lufs=-17)),
    'explore_mountains':  ('explore', 'sb_path-through-the-mountains.mp3', dict(cut=(2, 139.6), fade=(0.3, 4.5), lufs=-18.5)),
    'explore_stone':      ('explore', 'sb_memories-of-stone.mp3', dict(cut=(0, 162), fade=(0.3, 10), lufs=-18.5)),
    'explore_invocation': ('explore', 'sb_invocation.mp3', dict(cut=(0, 214), fade=(0.3, 3), lufs=-18.5)),
    'village_ambiance':   ('village', 'cc_village-ambiance.mp3', dict(cut=(0, 128), fade=(0.8, 6), lufs=-20)),
    'village_bard':       ('village', 'rm_bards_tale.wav', dict(fade=(0.1, 2.5), lufs=-20.5)),
    'forest_dust':        ('forest',  'sb_shadows-and-dust.mp3', dict(cut=(22, 170), fade=(2, 9), lufs=-20)),
    'forest_awakening':   ('forest',  'sb_awakening.mp3', dict(cut=(0, 98.3), fade=(0.3, 3), lufs=-20)),
    'crypt_decoherence':  ('crypt',   'sb_decoherence.mp3', dict(cut=(8, 168), fade=(3, 10), lufs=-20)),
    'combat_juggernaut':  ('combat',  'sb_juggernaut.mp3', dict(loop=((28, 60), (70, 100)), lufs=-16.5, kbps=64)),
    'combat_hunted':      ('combat',  'sb_hunted.mp3', dict(loop=((8, 30), (55, 80)), lufs=-16.5, kbps=64)),
    'boss_midnight':      ('boss',    'sb_march-of-midnight.mp3', dict(loop=((18, 40), (80, 118)), lufs=-15.5, kbps=64)),
    'arena_forge':        ('arena',   'sb_song-of-the-forge.mp3', dict(loop=((22, 60), (80, 118)), lufs=-16, kbps=64)),
    'victory_stars':      ('victory', 'sb_where-stars-fall.mp3', dict(cut=(243.0, 270.6), fade=(0.6, 2.5), lufs=-16, kbps=72)),
}

SB = 'https://www.scottbuckley.com.au/library/'
CC = 'https://creatorchords.com/music/'
def credit(src):
    name = os.path.splitext(src)[0]
    tag, slug = name.split('_', 1)
    words = slug.replace('-2022', '').split('-')
    title = ' '.join(w if i and w in ('of', 'and', 'the') else w.capitalize() for i, w in enumerate(words))
    if tag == 'sb': return dict(name=title, author='Scott Buckley', source=SB + slug + '/', license='CC BY 4.0')
    if tag == 'cc': return dict(name=title, author='Alexander Nakarada (CreatorChords)', source=CC + slug + '/', license='CC BY 4.0')
    return dict(name="Medieval: The Bard's Tale", author='RandomMind', source='https://opengameart.org/content/medieval-the-bards-tale', license='CC0')

def features(x, hop=0.05):
    m = x.mean(axis=1)
    m = signal.resample_poly(m, 147, 640)  # 48000 -> 11025
    sr = 11025
    f, t, Z = signal.stft(m, sr, nperseg=4096, noverlap=4096 - int(sr * hop), boundary=None, padded=False)
    P = np.abs(Z) ** 2
    sel = (f > 55) & (f < 4000)
    chroma = np.zeros((12, P.shape[1]))
    pc = np.round(12 * np.log2(f[sel] / 440.0)).astype(int) % 12
    for k in range(12): chroma[k] = P[sel][pc == k].sum(axis=0)
    chroma = chroma / (np.linalg.norm(chroma, axis=0) + 1e-9)
    edges = np.geomspace(40, 5400, 25)
    bands = np.array([P[(f >= a) & (f < b)].sum(axis=0) if ((f >= a) & (f < b)).any() else np.zeros(P.shape[1]) for a, b in zip(edges[:-1], edges[1:])])
    lb = np.log10(bands + 1e-8)
    loud = lb.mean(axis=0)
    lb = lb - loud
    lb /= (np.linalg.norm(lb, axis=0) + 1e-9)
    F = np.vstack([chroma * 0.8, lb * 0.6]).T
    F /= np.linalg.norm(F, axis=1, keepdims=True) + 1e-9
    return F, loud, int(sr * hop) / sr, 4096 / sr / 2

def find_loop(x, starts, lengths):
    F, loud, hop, off = features(x)
    T = len(F)
    best = (-9, 0, 0)
    a0, a1 = int(starts[0] / hop), int(starts[1] / hop)
    for L in range(int(lengths[0] / hop), int(lengths[1] / hop)):
        if L + a0 + 40 >= T: break
        s = np.einsum('ij,ij->i', F[:T - L], F[L:]) - np.abs(loud[:T - L] - loud[L:]) * 0.35
        s = ndimage.uniform_filter1d(s, int(3.0 / hop))
        hi = min(a1, len(s) - 40)
        if hi <= a0: break
        i = a0 + int(np.argmax(s[a0:hi]))
        if s[i] > best[0]: best = (float(s[i]), i, L)
    score, i, L = best
    a, b = int((i * hop + off) * SR), int(((i + L) * hop + off) * SR)
    # beat accurate: line up the onset patterns of the bars leading into both points
    h = 0.005
    on = onsets(x, h)
    ia, ib = int(a / SR / h), int(b / SR / h)
    w, r = int(4.0 / h), int(0.45 / h)
    ref = on[ia - w:ia + int(0.5 / h)]
    best_c, best_d = -9.0, 0
    for d in range(-r, r + 1):
        seg = on[ib - w + d: ib + int(0.5 / h) + d]
        if len(seg) != len(ref): continue
        c = float(np.dot(ref, seg) / (np.linalg.norm(ref) * np.linalg.norm(seg) + 1e-9)) - abs(d) * 0.0002
        if c > best_c: best_c, best_d = c, d
    return a, b + int(best_d * h * SR), (score, round(best_c, 2), round(best_d * h, 3))

def onsets(x, h):
    """Spectral-flux onset strength, one value per h seconds."""
    m = signal.resample_poly(x.mean(axis=1), 147, 640)
    hop = int(11025 * h)
    f, t, Z = signal.stft(m, 11025, nperseg=512, noverlap=512 - hop, boundary=None, padded=False)
    L = np.log1p(np.abs(Z) * 200)
    flux = np.maximum(0, np.diff(L, axis=1)).sum(axis=0)
    flux = np.concatenate([np.zeros(int(256 / hop) + 1), flux])
    flux -= ndimage.uniform_filter1d(flux, int(0.5 / h))
    return ndimage.gaussian_filter1d(np.maximum(0, flux), 2)

def make_loop(x, a, b, xf):
    k = min(int(xf * SR), a)
    loop = x[a:b].copy()
    out_, in_ = x[b - k:b], x[a - k:a]
    rho = float(np.clip(np.sum(out_ * in_) / (np.sqrt(np.sum(out_ ** 2) * np.sum(in_ ** 2)) + 1e-12), 0, 1))
    w = np.linspace(0, np.pi / 2, k)
    fo, fi = np.cos(w), np.sin(w)
    g = np.sqrt(fo ** 2 + fi ** 2 + 2 * rho * fo * fi)  # keep the power level through the seam
    loop[-k:] = out_ * (fo / g)[:, None] + in_ * (fi / g)[:, None]
    return loop, rho

def level(x, target, ceiling=-1.5):
    y = x * lin(target - lufs(x))
    y = limit(y, ceiling)
    return y

def main(ids):
    m = read_manifest()
    report = {}
    for tid, (state, src, o) in TRACKS.items():
        if ids and tid not in ids: continue
        x = load(os.path.join(RAW, 'music', src))
        entry = dict(id=tid)
        if 'loop' in o:
            starts, lengths = o['loop']
            a, b, score = find_loop(x, starts, lengths)
            loop, rho = make_loop(x, a, b, 1.2)
            loop = level(loop, o['lufs'])
            pad = int(PAD * SR)
            y = np.concatenate([loop[-pad:], loop, loop[:pad]])
            entry.update(loopStart=PAD, loopEnd=round(PAD + len(loop) / SR, 6))
            report[tid] = dict(a=round(a / SR, 3), b=round(b / SR, 3), score=score, rho=round(rho, 2))
        else:
            if 'cut' in o: x = x[int(o['cut'][0] * SR): int(o['cut'][1] * SR)]
            if 'repeat' in o: x = np.concatenate([x] * o['repeat'])
            y = level(fade(x, *o['fade']), o['lufs'])
        path = os.path.join(OUT, 'music', tid + '.webm')
        os.makedirs(os.path.dirname(path), exist_ok=True)
        encode(y, path, o.get('kbps', 56))
        entry.update(file='music/%s.webm' % tid, duration=round(len(y) / SR, 3), bytes=os.path.getsize(path))
        lst = [t for t in m['music'].get(state, []) if t['id'] != tid] + [entry]
        m['music'][state] = sorted(lst, key=lambda t: t['id'])
        write_manifest(m)
        print(tid, '%.1f s' % entry['duration'], entry['bytes'] // 1024, 'KiB', 'LUFS %.1f' % lufs(y), report.get(tid, ''), flush=True)
    used = {}
    for tid, (state, src, o) in TRACKS.items():
        used.setdefault(src, []).append('music:' + state)
    extra = [dict(credit(s), usedFor=sorted(set(v))) for s, v in used.items()]
    write_credits('music', {}, extra)

if __name__ == '__main__':
    main(sys.argv[1:])
