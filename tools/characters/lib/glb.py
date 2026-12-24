"""Small glTF binary reader (numpy only), enough for skeletons, animations and meshes."""
import json, struct
import numpy as np

CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


class Glb:
    def __init__(self, path):
        d = open(path, 'rb').read()
        magic, ver, length = struct.unpack('<4sII', d[:12])
        assert magic == b'glTF', path
        off = 12; self.bin = b''
        while off < length:
            n, t = struct.unpack('<I4s', d[off:off + 8])
            c = d[off + 8:off + 8 + n]
            if t == b'JSON': self.j = json.loads(c)
            else: self.bin = c
            off += 8 + n
        self.nodes = self.j.get('nodes', [])
        self.parent = {c: i for i, n in enumerate(self.nodes) for c in n.get('children', [])}
        self.names = [n.get('name', str(i)) for i, n in enumerate(self.nodes)]

    def acc(self, i):
        a = self.j['accessors'][i]; bv = self.j['bufferViews'][a['bufferView']]
        t = CT[a['componentType']]; n = NC[a['type']]
        off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
        st = bv.get('byteStride'); sz = np.dtype(t).itemsize * n
        if st and st != sz:
            r = np.frombuffer(self.bin, np.uint8, count=st * (a['count'] - 1) + sz, offset=off)
            r = np.lib.stride_tricks.as_strided(r, (a['count'], sz), (st, 1)).copy().view(t).reshape(-1, n)
        else:
            r = np.frombuffer(self.bin, t, a['count'] * n, off).reshape(-1, n)
        if a.get('normalized') and t != np.float32:
            r = np.maximum(r / np.iinfo(t).max, -1.0)
        return r

    def trs(self, i):
        n = self.nodes[i]
        if 'matrix' in n:
            m = np.array(n['matrix'], float).reshape(4, 4).T
            s = np.linalg.norm(m[:3, :3], axis=0)
            return m[:3, 3], mat2quat(m[:3, :3] / s), s
        return (np.array(n.get('translation', [0, 0, 0]), float), np.array(n.get('rotation', [0, 0, 0, 1]), float),
                np.array(n.get('scale', [1, 1, 1]), float))


# quaternions are x, y, z, w; all functions broadcast
def qmul(a, b):
    a, b = np.broadcast_arrays(a, b)
    ax, ay, az, aw = np.moveaxis(a, -1, 0); bx, by, bz, bw = np.moveaxis(b, -1, 0)
    return np.stack([aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx,
                     aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz], -1)


def qinv(q): return q * np.array([-1, -1, -1, 1.0])


def qrot(q, v):
    q, v = np.asarray(q, float), np.asarray(v, float)
    u = q[..., :3]; w = q[..., 3:]
    t = 2 * np.cross(np.broadcast_to(u, np.broadcast_shapes(u.shape, v.shape)), v)
    return v + w * t + np.cross(np.broadcast_to(u, t.shape), t)


def qaxis(axis, ang):
    axis = np.asarray(axis, float); axis = axis / np.linalg.norm(axis, axis=-1, keepdims=True)
    ang = np.asarray(ang, float)[..., None]
    return np.concatenate([np.broadcast_to(axis * np.sin(ang / 2), np.broadcast_shapes(axis.shape, ang.shape[:-1] + (3,))), np.cos(ang / 2)], -1)


def qbetween(a, b):
    a = a / np.linalg.norm(a, axis=-1, keepdims=True); b = b / np.linalg.norm(b, axis=-1, keepdims=True)
    q = np.concatenate([np.cross(a, b), 1 + (a * b).sum(-1, keepdims=True)], -1)
    return q / np.maximum(np.linalg.norm(q, axis=-1, keepdims=True), 1e-9)


def qnorm(q): return q / np.linalg.norm(q, axis=-1, keepdims=True)


def slerp(a, b, t):
    a, b = np.broadcast_arrays(np.asarray(a, float), np.asarray(b, float)); t = np.asarray(t, float)[..., None]
    d = (a * b).sum(-1, keepdims=True); b = np.where(d < 0, -b, b); d = np.abs(d).clip(0, 1)
    th = np.arccos(d); s = np.sin(th)
    wa = np.where(s < 1e-5, 1 - t, np.sin((1 - t) * th) / np.maximum(s, 1e-9)); wb = np.where(s < 1e-5, t, np.sin(t * th) / np.maximum(s, 1e-9))
    return qnorm(a * wa + b * wb)


def quat2mat(q):
    x, y, z, w = np.moveaxis(np.asarray(q, float), -1, 0)
    return np.stack([np.stack([1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], -1),
                     np.stack([2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], -1),
                     np.stack([2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)], -1)], -2)


def mat2quat(m):
    m = np.asarray(m, float)
    t = np.trace(m)
    if t > 0:
        s = np.sqrt(t + 1) * 2
        return np.array([(m[2, 1] - m[1, 2]) / s, (m[0, 2] - m[2, 0]) / s, (m[1, 0] - m[0, 1]) / s, s / 4])
    i = int(np.argmax(np.diag(m))); j, k = (i + 1) % 3, (i + 2) % 3
    s = np.sqrt(max(1 + m[i, i] - m[j, j] - m[k, k], 1e-12)) * 2
    q = np.zeros(4); q[i] = s / 4; q[3] = (m[k, j] - m[j, k]) / s; q[j] = (m[j, i] + m[i, j]) / s; q[k] = (m[k, i] + m[i, k]) / s
    return q
