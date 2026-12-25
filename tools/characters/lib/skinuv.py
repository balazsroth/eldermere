"""Skin atlas layout: upright, face-magnified head on top, clothed torso, one shared hand and foot below."""
import functools
import numpy as np
import mh, races
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
S = 2048


@functools.lru_cache(None)
def islands():
    b = mh.base(); fu = b['fuv']; n = len(b['vt']); e = np.concatenate([fu[:, [0, 1]], fu[:, [1, 2]], fu[:, [2, 3]]])
    _, l = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)), False); return l


def _map(uv, box, src, rot=False, mirror=False):
    """src: (u0, v0, u1, v1) -> box (x, y, w, h) in pixels, y down"""
    u = (uv[:, 0] - src[0]) / (src[2] - src[0]); v = (uv[:, 1] - src[1]) / (src[3] - src[1])
    if mirror: u = 1 - u
    if rot: u, v = v, 1 - u            # turns the sideways head upright
    return np.stack([box[0] + u * box[2], box[1] + (1 - v) * box[3]], 1)


@functools.lru_cache(None)
def atlas():
    """(n uv, 2) pixel coordinates in the new atlas"""
    b = mh.base(); vt = b['vt']; l = islands(); out = np.zeros_like(vt)
    boxes = {0: ((6, 6, 2036, 1072), (.641, .149, .994, .818), True, False), 2: ((6, 1090, 846, 950), (.009, .138, .752, .974), False, False),
             7: ((870, 1090, 470, 452), (.570, .011, .763, .196), False, False), 4: ((870, 1090, 470, 452), (.361, .012, .554, .197), False, True),
             8: ((1350, 1090, 420, 398), (.198, .010, .366, .169), False, False), 5: ((1350, 1090, 420, 398), (.023, .010, .191, .169), False, True),
             1: ((1790, 1090, 200, 150), (.758, .012, .924, .136), False, False), 3: ((1790, 1260, 110, 145), (.012, .547, .077, .633), False, False), 6: ((1910, 1260, 110, 145), (.086, .547, .151, .633), False, False)}
    for i, (box, src, rot, mir) in boxes.items():
        m = l == i; out[m] = _map(vt[m], box, src, rot, mir)
    # magnify the face
    m = l == 0; c = face_centre(out); q = out[m] - c; R = np.array([640., 520.]); r = np.linalg.norm(q / R, axis=1); k = np.where(r < 1, 1 + .95 * (1 - r) ** 2, 1); out[m] = c + q * k[:, None]
    return out


def face_centre(px):
    """Pixel position of the bridge of the nose"""
    b = mh.base(); v = b['v']; eye = mh.joint(v, 'joint-l-eye'); d = np.abs(v[:13380, 0]) * 3 + np.abs(v[:13380, 1] - (eye[1] - .28)) + np.maximum(0, 2.2 - v[:13380, 2]) * 2
    i = int(d.argmin()); f, k = np.nonzero(b['faces'] == i); ids = b['fuv'][f, k]; ids = ids[islands()[ids] == 0]; return px[ids].mean(0)


@functools.lru_cache(None)
def maps():
    """Per atlas pixel: triangle, barycentrics. Triangles index both faces (positions) and face uvs."""
    from raster import raster
    b = mh.base(); tv = mh.tri(b['faces']); F = b['faces']; U = b['fuv']
    tu = np.concatenate([U[:, [0, 1, 2]], U[:, [0, 2, 3]]]); a = np.concatenate([F[:, [0, 1, 2]], F[:, [0, 2, 3]]])
    l = islands()[tu[:, 0]]; order = np.argsort(np.isin(l, (4, 5)))[::1]          # left hand and foot are written last
    order = np.concatenate([np.nonzero(np.isin(l, (4, 5)))[0], np.nonzero(~np.isin(l, (4, 5)))[0]])
    ids, bc = raster(atlas(), tu[order], S, S); return ids, bc, a[order], tu[order]


def bake_vertex(val):
    """Interpolates per vertex values into the atlas"""
    ids, bc, tv, tu = maps(); ok = ids >= 0; out = np.zeros((S, S) + val.shape[1:], np.float32); q = val[tv[ids[ok]]]
    out[ok] = (q * (bc[ok] if val.ndim == 1 else bc[ok][..., None])).sum(1); return out


@functools.lru_cache(None)
def regions():
    """Per face: 0 head and neck, 1 hands, 2 forearms, 3 shins and feet, 4 covered by the baked underclothes, 5 the bare band of the upper arm"""
    k = cloth_field(); f = mh.base()['faces']; W = races.weights()[:13380]; B = {b: i for i, b in enumerate(races.BONES)}
    hand = W[:, [i for b, i in B.items() if b.split('_')[0] in ('hand', 'thumb', 'index', 'middle', 'ring', 'pinky')]].sum(1); fore = W[:, [B['lowerarm_l'], B['lowerarm_r']]].sum(1) + hand; leg = W[:, [i for b, i in B.items() if b.split('_')[0] in ('calf', 'foot', 'ball')]].sum(1)
    out = np.zeros(len(f), int); m = lambda a, t=.5: a[f].mean(1) > t
    out[m(leg)] = 3; out[m(fore)] = 2; out[m(hand)] = 1; out[(k[f] > 0).any(1)] = 4; up = W[:, [B['upperarm_l'], B['upperarm_r']]].sum(1); out[(out == 0) & m(up, .25)] = 5; return out


@functools.lru_cache(None)
def cloth_field():
    """> 0 (decimetres inside) where the baked linen shirt and breeches cover the reference body"""
    v = mh.apply(mh.base()['v'], mh.macro_targets(.5, .5, .5, .5, .5, .5)); W = races.weights()[:13380]; h, t = races.heads_tails(v); J = {b: h[i] for i, b in enumerate(races.BONES)}; p = v[:13380]
    neck = J['neck_01']; d = (neck[1] - .42 - .12 * np.clip(p[:, 2] - neck[2], -1, 1.5)) - p[:, 1]                    # collar line
    arms = np.zeros(len(p)) + 9; knees = p[:, 1] - (J['calf_l'][1] - .35)
    for s in 'lr':
        a, b = J['upperarm_' + s], J['lowerarm_' + s]; u = (b - a) / np.linalg.norm(b - a); w = W[:, [i for i, n in enumerate(races.BONES) if n.endswith('_' + s) and n.split('_')[0] not in ('thigh', 'calf', 'foot', 'ball', 'clavicle')]].sum(1)
        q = np.linalg.norm(b - a) * .72 - (p - a) @ u; arms = np.where(w > .3, np.minimum(arms, q), arms)
    head = W[:, races.BONES.index('head')] > .5; out = np.minimum(np.minimum(d, arms), knees); out[head] = -5; return out


def clothe(v):
    """Turns the covered part of a body into a smooth linen layer: no anatomy left in the geometry. v in metres."""
    v = v.copy(); f = mh.base()['faces']; k = np.clip(cloth_field() / .25, 0, 1); p = v[:13380].copy()
    E = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 3]], f[:, [3, 0]]]); A = coo_matrix((np.ones(len(E) * 2), (np.r_[E[:, 0], E[:, 1]], np.r_[E[:, 1], E[:, 0]])), (13380, 13380)).tocsr(); A.data[:] = 1; deg = np.maximum(np.asarray(A.sum(1)).ravel(), 1)
    for _ in range(26):
        for lam in (.55, -.50): p += (((A @ p) / deg[:, None]) - p) * lam * k[:, None]
    for _ in range(5): p += (((A @ p) / deg[:, None]) - p) * .5 * k[:, None]
    n = mh.vnormals(p, f); h = p[:, 1].max(); v[:13380] = p + n * (.0045 * h / 1.8 * np.minimum(1, k * 3))[:, None]; return v
