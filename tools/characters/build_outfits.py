"""Builds outfits: python build_outfits.py <outfit|all> [--geo] [--draft] [body ...]. Textures once per outfit, meshes per body."""
import sys, os, json, time, importlib, subprocess
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [os.path.join(HERE, 'lib'), HERE]
import numpy as np
import bpy, races, garment as G, shapes as S
from outfit import Outfit
from kit import Kit
from writer import Writer
RAW = os.environ.get('CHAR_RAW', '/tmp/claude-0/s/076306337769/scratchpad/characters/work/raw'); OUT = os.path.join(HERE, '../../public/assets/characters')
ALL = [f'{r}_{s}' for r in races.RACES for s in 'mf']


def crush(body, meta):
    """Ellipsoid that keeps hair and ears inside the headgear: centre, height where it starts, radii"""
    y0 = S.eye_y(body) + meta.get('hat', .05) * body.height / 1.8; c, D, R = S.head_ring(body, y0, 72, .004); i = len(R) // 2; rz = (R[0] + R[i]) / 2; cz = c[2] + (R[i] - R[0]) / 2; top = S.skull_top(body) - y0
    return [round(float(x), 4) for x in (0, y0, cz, y0 - .004, R[len(R) // 4] * .985, top * 1.05, rz * .985)]


def weave():
    """Tiling wool weave for close views: normal x, normal y, brightness (ambientCG Fabric066, CC0)"""
    import texkit; from PIL import Image
    m = texkit.mat('Fabric066'); n = m['col'].shape[0]; k = n // 512; r = lambda a: a[:512 * k, :512 * k].astype(np.float32).reshape(512, k, 512, k).mean((1, 3)); from scipy.ndimage import gaussian_filter
    l = r(m['col'].mean(-1)); l = l / gaussian_filter(l, 40, mode='wrap'); l = np.clip(.5 + (l - 1) / l.std() * .11, 0, 1); x, y = r(m['sx']), r(m['sy']); q = max(x.std(), y.std()) * 3.2; a = np.stack([.5 + x / q * .5, .5 + y / q * .5, l], -1)
    Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).save(OUT + '/outfit/weave.webp', quality=88, method=6)


def main():
    a = sys.argv[1:]; geo = '--geo' in a; draft = '--draft' in a; a = [x for x in a if not x.startswith('--')]; names = [a[0]] if a[0] != 'all' else ['wizard', 'rogue', 'warrior', 'ranger', 'cleric', 'warlock']; bodies = a[1:] or ALL
    os.makedirs(OUT + '/outfit', exist_ok=True); os.makedirs(RAW, exist_ok=True); ref = G.Body(races.build('human', 'm')); weave()
    for n in names:
        t0 = time.time(); mod = importlib.import_module('outfits.' + n); k = Kit(ref); o = Outfit(n, ref, min(1024, getattr(mod, 'ATLAS', 2048)) if draft else getattr(mod, 'ATLAS', 2048)); mod.build(o, k); print(n, 'geometry', round(time.time() - t0, 1), 's', len(o.parts), 'parts', flush=True)
        o.layout() if geo else o.bake(f'{OUT}/outfit/{n}', verbose=True, ss=1 if draft else 2)
        fn = f'{OUT}/outfit/{n}.json'; info = json.load(open(fn)) if os.path.exists(fn) else {}; meta = mod.META
        info.update(id=n, tex=n, show=meta.get('show', ['hands']), dyes=meta['dyes'], headgear=meta.get('headgear'), emissive=meta.get('emissive'), gloves=meta.get('gloves'), nohead=meta.get('nohead'), nobody=meta.get('nobody'), hem=meta.get('hem'), plates=meta.get('plates'), texel=round(2048 / o.dens * o.atlas / 2048, 4)); info.setdefault('chains', {}); info.setdefault('crush', {})
        for bk in bodies:
            t1 = time.time(); r, s = bk.split('_'); b = ref if bk == 'human_m' else G.Body(races.build(r, s)); lods, ch, bones = o.meshes(b); w = Writer()
            for i, m in enumerate(lods): w.add(f'outfit_LOD{i}', m)
            p = f'{RAW}/{n}_{bk}.glb'; w.save(p); info['chains'][bk] = ch; info['bones'] = bones[52:]
            if meta.get('headgear') and not meta.get('nobody') and not meta.get('nohead'): info['crush'][bk] = crush(b, meta)
            r = subprocess.run(['node', HERE + '/pack.mjs', p, f'{OUT}/outfit/{n}_{bk}.glb'], capture_output=True, text=True); print(bk, round(time.time() - t1, 1), 's', r.stdout.strip() or r.stderr[-600:], flush=True)
        json.dump(info, open(fn, 'w'), separators=(',', ':'))
    subprocess.run([sys.executable, HERE + '/build_manifest.py'])


if __name__ == '__main__': main()
