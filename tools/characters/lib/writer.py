"""Minimal GLB writer: named meshes with attributes and morph targets (no skins or nodes hierarchy; the game builds the skeleton)."""
import json, struct
import numpy as np


class Writer:
    def __init__(s): s.b = bytearray(); s.views = []; s.acc = []; s.meshes = []; s.nodes = []

    def _acc(s, a, target=34962, minmax=False):
        a = np.ascontiguousarray(a); ct = {np.dtype('float32'): 5126, np.dtype('uint32'): 5125, np.dtype('uint16'): 5123, np.dtype('uint8'): 5121}[a.dtype]
        while len(s.b) % 4: s.b += b'\0'
        s.views.append(dict(buffer=0, byteOffset=len(s.b), byteLength=a.nbytes, **({'target': target} if target else {}))); s.b += a.tobytes()
        d = dict(bufferView=len(s.views) - 1, componentType=ct, count=len(a), type={1: 'SCALAR', 2: 'VEC2', 3: 'VEC3', 4: 'VEC4'}[1 if a.ndim == 1 else a.shape[1]])
        if minmax: d['min'] = a.min(0).tolist(); d['max'] = a.max(0).tolist()
        s.acc.append(d); return len(s.acc) - 1

    def add(s, name, m, extras=None):
        """m: position, normal, uv, joints, weights, index, color?, morphs {name: delta}"""
        at = {'POSITION': s._acc(m['position'].astype(np.float32), minmax=True)}
        if 'normal' in m: at['NORMAL'] = s._acc(m['normal'].astype(np.float32))
        if 'uv' in m: at['TEXCOORD_0'] = s._acc(m['uv'].astype(np.float32))
        if 'joints' in m: at['JOINTS_0'] = s._acc(m['joints'].astype(np.uint8)); at['WEIGHTS_0'] = s._acc(m['weights'].astype(np.float32))
        if 'color' in m: at['COLOR_0'] = s._acc(m['color'].astype(np.float32))
        if 'flow' in m: at['_FLOW'] = s._acc(m['flow'].astype(np.float32))
        p = dict(attributes=at, indices=s._acc(m['index'].astype(np.uint32).ravel(), 34963)); me = dict(name=name, primitives=[p])
        if m.get('morphs'):
            p['targets'] = [{'POSITION': s._acc(d.astype(np.float32), minmax=True)} for d in m['morphs'].values()]; me['extras'] = dict(targetNames=list(m['morphs'])); me['weights'] = [0.0] * len(m['morphs'])
        if extras: me.setdefault('extras', {}).update(extras)
        s.meshes.append(me); s.nodes.append(dict(name=name, mesh=len(s.meshes) - 1))

    def save(s, path):
        while len(s.b) % 4: s.b += b'\0'
        j = dict(asset=dict(version='2.0', generator='Eldermere characters'), scene=0, scenes=[dict(nodes=list(range(len(s.nodes))))], nodes=s.nodes, meshes=s.meshes, accessors=s.acc, bufferViews=s.views, buffers=[dict(byteLength=len(s.b))])
        t = json.dumps(j, separators=(',', ':')).encode(); t += b' ' * (-len(t) % 4)
        open(path, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(t) + len(s.b)) + struct.pack('<I4s', len(t), b'JSON') + t + struct.pack('<I4s', len(s.b), b'BIN\0') + bytes(s.b))


def compact(m, keep):
    """Keeps a triangle subset and drops unused vertices"""
    I = m['index'].reshape(-1, 3)[keep]; u, inv = np.unique(I, return_inverse=True); out = {k: (v[u] if isinstance(v, np.ndarray) and k != 'index' else v) for k, v in m.items() if k != 'morphs'}
    out['index'] = inv.reshape(-1, 3).astype(np.uint32)
    if m.get('morphs'): out['morphs'] = {k: d[u] for k, d in m['morphs'].items()}
    return out
