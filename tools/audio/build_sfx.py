#!/usr/bin/env python3
"""Build the effect sprites. usage: build_sfx.py <group> [<group> ...]   (core combat magic world monsters)
Recipes live in recipes_<group>.py. Writes public/assets/audio/sfx/<group>.webm, updates manifest.json
and tools/audio/credits/sfx_<group>.json.
"""
import importlib, json, os, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import synth
from dsp import SR, encode, db
from common import OUT, read_manifest, write_manifest, write_credits

LOOP_PAD = 0.2
GAP = 0.1

def build(group):
    mod = importlib.import_module('recipes_' + group)
    synth.USED.clear()
    chunks, sounds, t = [np.zeros(synth.n_(GAP))], {}, GAP
    for sid, (meta, fn) in mod.SOUNDS.items():
        synth._current[0] = sid
        opts = dict(meta)
        level = opts.pop('level')
        loop = opts.pop('loop', False)
        out = fn()
        out = out if isinstance(out, list) else [out]
        v = []
        for x in out:
            if loop:
                y = synth.finalize_loop(x, level)
                pad = synth.n_(LOOP_PAD)
                z = np.concatenate([y[-pad:], y, y[:pad]])
                v.append([round(t + LOOP_PAD, 6), round(len(y) / SR, 6)])
            else:
                z = synth.finalize(x, level)
                v.append([round(t, 4), round(len(z) / SR, 4)])
            gap = np.zeros(synth.n_(GAP))
            chunks += [z, gap]
            t += (len(z) + len(gap)) / SR
        sounds[sid] = dict(g=group, v=v, **opts)
    synth._current[0] = None
    data = np.concatenate(chunks)
    os.makedirs(os.path.join(OUT, 'sfx'), exist_ok=True)
    path = os.path.join(OUT, 'sfx', group + '.webm')
    encode(data, path, mod.KBPS if hasattr(mod, 'KBPS') else 64)
    m = read_manifest()
    m['groups'][group] = {'file': 'sfx/%s.webm' % group, 'seconds': round(len(data) / SR, 2), 'bytes': os.path.getsize(path)}
    m['sounds'] = {k: s for k, s in m['sounds'].items() if s['g'] != group}
    m['sounds'].update(sounds)
    write_manifest(m)
    write_credits('sfx_' + group, synth.USED)
    print(group, len(sounds), 'ids', sum(len(s['v']) for s in sounds.values()), 'variations', '%.1f s' % (len(data) / SR), os.path.getsize(path) // 1024, 'KiB')

if __name__ == '__main__':
    for g in sys.argv[1:]: build(g)
