"""Builds public/assets/env/manifest.json from the GLBs on disk plus the hand-written tables below and *.meta.json files of the generators."""
import json, os, struct, glob, sys, re
H = os.path.dirname(os.path.abspath(__file__)); R = os.path.join(H, '../../public/assets/env/')
CAT = dict(trees='tree', rocks='rock', plants='plant', castle='castle', village='building', ruins='ruin', crypt='crypt', camp='camp', arena='arena', props='prop', water='prop')
DIST = dict(tree=[35, 90, 190], rock=[30, 80, 260], plant=[14, 45, 80], building=[45, 110, 400], castle=[50, 140, 600], ruin=[45, 120, 400], crypt=[25, 60, 120], camp=[35, 90, 220], arena=[45, 120, 300], prop=[14, 35, 90])
TRUNK = dict(fir_a=.42, fir_b=.32, fir_c=.5, fir_sapling=.08, pine_a=.33, pine_b=.26, pine_c=.38, oak_a=.95, oak_b=.75, oak_c=1.1, elm_a=.38, ash_a=1.1, dead_a=.95, dead_b=1.1)
def glbjson(p):
    with open(p, 'rb') as f: f.read(12); n = struct.unpack('<I', f.read(4))[0]; f.read(4); return json.loads(f.read(n))
A = {}; files = {}
meta = {}
for m in glob.glob(H + '/meta/*.json'): meta.update(json.load(open(m)))
for p in sorted(glob.glob(R + '*/*.glb')):
    rel = os.path.relpath(p, R); cat = CAT.get(rel.split('/')[0], 'prop'); g = glbjson(p); acc = g['accessors']; files[rel] = dict(bytes=os.path.getsize(p), materials=[m['name'] for m in g['materials']])
    kids = {c for n in g['nodes'] for c in n.get('children', [])}
    def box(i, off=(0, 0, 0)):
        n = g['nodes'][i]; t = [a + b for a, b in zip(off, n.get('translation', [0, 0, 0]))]; lo, hi, tr = [1e9] * 3, [-1e9] * 3, 0
        if 'mesh' in n:
            for q in g['meshes'][n['mesh']]['primitives']:
                a = acc[q['attributes']['POSITION']]; lo = [min(x, y + z) for x, y, z in zip(lo, a['min'], t)]; hi = [max(x, y + z) for x, y, z in zip(hi, a['max'], t)]; tr += acc[q['indices']]['count'] // 3
        for c in n.get('children', []): l, h, r = box(c, t); lo = [min(x, y) for x, y in zip(lo, l)]; hi = [max(x, y) for x, y in zip(hi, h)]; tr += r
        return lo, hi, tr
    for i in g['scenes'][0]['nodes']:
        n = g['nodes'][i]; m = re.match(r'(.*)_LOD(\d)$', n['name']); k = m.group(1) if m else n['name']; e = A.setdefault(k, dict(file=rel, category=cat, lods=[])); lo, hi, tr = box(i); l = len(e['lods'])
        r = lambda v: [round(x, 3) for x in v]
        if not l:
            e.update(size=r([b - a for a, b in zip(lo, hi)]), min=r(lo), max=r(hi)); 
            if n.get('children'): e['children'] = {g['nodes'][c]['name']: r(g['nodes'][c].get('translation', [0, 0, 0])) for c in n['children']}
        e['lods'].append(dict(node=n['name'], tris=tr, until=DIST[cat][l]))
for k, e in A.items():
    e['lods'][-1]['until'] = None; s, lo, hi = e['size'], e['min'], e['max']; c = [round((a + b) / 2, 3) for a, b in zip(lo, hi)]; e['instanced'] = 'children' not in e
    if k in TRUNK: h = min(6, hi[1] * .5); e['collider'] = [dict(kind='cylinder', center=[0, h / 2, 0], radius=TRUNK[k], halfHeight=h / 2)]
    elif e['category'] in ('tree', 'plant'): e['collider'] = [dict(kind='box', center=c, half=[round(x * .42, 3) for x in s])] if re.match('log|stump', k) else []
    elif e['category'] == 'rock': e['collider'] = [dict(kind='trimesh', node=e['lods'][-1]['node'])] if re.match('cliff|crag', k) else [] if k.startswith('stone') else [dict(kind='box', center=c, half=[round(x * f, 3) for x, f in zip(s, (.38, .46, .38))])]
    else: e['collider'] = [dict(kind='box', center=c, half=[round(x / 2, 3) for x in s])]
    if k in meta: e.update(meta[k])
M = dict(version=1, conventions=dict(
    units='metres, Y up, facing +Z, origin on the ground at the centre; wall-mounted modules: origin on the wall plane, bottom centre, facing +Z',
    lods='nodes <name>_LOD0.. ; `until` = suggested distance in metres up to which the level is used (null = forever or until culled)',
    transforms='node transforms are identity (positions are float32), so geometries can go straight into InstancedMesh',
    vertexColors='COLOR_0 is multiplied over the albedo (baked AO, dirt, moss, tint)',
    foliage='materials *_foliage and alpha-tested plants: MASK, double sided; do NOT flip normals on back faces (normals are bent outward). TEXCOORD_1 = wind weights: x sway 0..1 (height based), y flutter 0..1 (towards card tip)',
    sharedMaterials='building GLBs reference ../../textures/materials/*.webp by URI; material.name equals the id in textures/manifest.json, share one material per name',
    colliders='local space: box {center, half, yaw?}, cylinder {center, radius, halfHeight}, trimesh {node}; [] = walk through'), files=files, assets=A)
pl = H + '/planned.json'
if os.path.exists(pl): M['planned'] = {k: v for k, v in json.load(open(pl)).items() if k not in A}
json.dump(M, open(R + 'manifest.json', 'w'), separators=(',', ':')); print(len(A), 'assets', round(sum(f['bytes'] for f in files.values()) / 1e6, 1), 'MB')
