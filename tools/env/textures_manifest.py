"""Writes public/assets/textures/manifest.json from the tables in textures.py and the files on disk."""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from textures import TERRAIN, MATERIALS
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../public/assets/textures/')
SURF = dict(grass='grass', meadow='grass', forest='dirt', dirt='dirt', mud='dirt', cobble='stone', cliff='stone', mossy_rock='stone', scree='stone', shore='sand', sand='sand', moss='grass', snow='snow')
sz = lambda f: os.path.getsize(R + f) if os.path.exists(R + f) else None
m = dict(version=1,
  packing=dict(ah='RGB = albedo (sRGB), A = height 0..1 (linear)', nra='R,G = tangent-space normal x,y (OpenGL, +Y up; z = sqrt(1-x2-y2)), B = roughness, A = ambient occlusion; linear data',
               albedo='sRGB', normal='tangent normal, OpenGL', arm='R = AO, G = roughness, B = metalness; linear', h='height 0..1, linear, 512 px'),
  terrain={}, materials={})
for i, (s, size, tile, g, x) in TERRAIN.items():
    f = dict(ah=f'terrain/{i}_ah.webp', nra=f'terrain/{i}_nra.webp')
    m['terrain'][i] = dict(**f, size=size, tile=tile, surface=SURF[i], bytes=sum(sz(v) or 0 for v in f.values()), ready=all(sz(v) for v in f.values()))
for i, (s, size, tile, g, x) in MATERIALS.items():
    f = {k: f'materials/{i}_{k}.webp' for k in ('albedo', 'normal', 'arm', 'h')}
    m['materials'][i] = dict(**f, size=size, tile=tile, metal=x.get('metal', 0), bytes=sum(sz(v) or 0 for v in f.values()), ready=all(sz(v) for v in f.values()))
m['materials']['castle_trim']['bands'] = dict(note='trim sheet: v ranges measured from the top edge of the image, tiles along u', cornice=[0, .262], cove=[.2, .262], plainThin=[.266, .372], blocksSmall=[.376, .497], blocksMid=[.5, .622], blocksLarge=[.626, .748], plain=[.754, .995])
extra = R + 'extra.json'
if os.path.exists(extra):
    for k, v in json.load(open(extra)).items(): m.setdefault(k, {}).update(v) if isinstance(v, dict) else m.__setitem__(k, v)
json.dump(m, open(R + 'manifest.json', 'w'), indent=1)
print(sum(v['bytes'] for g in ('terrain', 'materials') for v in m[g].values()) / 1e6, 'MB')
