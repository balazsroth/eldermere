"""Shared skeleton: alignment of each body's bind pose to the animation library's T-pose and the exported rig data."""
import os, numpy as np
import mh, races
from races import BONES, PARENT
from glb import Glb, qmul, qinv, qrot, qnorm, mat2quat, quat2mat

M2M = os.environ.get('M2M_ROOT', '/tmp/claude-0/s/076306337769/scratchpad/characters/dl/m2mplain')
B = {b: i for i, b in enumerate(BONES)}
CHILD = {'upperarm': 'lowerarm', 'lowerarm': 'hand', 'hand': 'middle_01', 'thigh': 'calf', 'calf': 'foot'}
for _f in ('index', 'middle', 'ring', 'pinky', 'thumb'): CHILD[_f + '_01'] = _f + '_02'; CHILD[_f + '_02'] = _f + '_03'; CHILD[_f + '_03'] = _f + '_04_leaf'


def world(g, frame=None):
    """World positions and rotations of a skeleton file by node name; frame: dict node -> {path: value}"""
    P, Q = {}, {}
    def go(i, p, q, s):
        t, r, sc = g.trs(i)
        if frame and i in frame: t = frame[i].get('translation', t); r = frame[i].get('rotation', r)
        P[g.names[i]] = p + qrot(q, t * s); Q[g.names[i]] = qmul(q, r)
        for c in g.nodes[i].get('children', []): go(c, P[g.names[i]], Q[g.names[i]], s * sc)
    for i in range(len(g.nodes)):
        if i not in g.parent: go(i, np.zeros(3), np.array([0, 0, 0, 1.]), np.ones(3))
    return P, Q


_src = None
def source_rest():
    global _src
    if _src is None: _src = world(Glb(M2M + '/human/animations/rest-pose.glb'))
    return _src


def frame_axes(p, bone, side):
    """Orthonormal frame (primary, secondary) of a limb bone from joint positions p(name)"""
    base = bone; s = '_' + side; f = lambda n: p(n + s)
    if base in ('foot', 'ball'):
        a = f('ball') - f('foot'); a[1] = 0; b = np.array([0, 1., 0])
    else:
        a = f(CHILD[base]) - f(base)
        if base in ('upperarm', 'lowerarm'):
            ref = p('__hinge' + s)
            b = ref
        elif base in ('thigh', 'calf'): b = f('ball') - f('foot'); b = b * [1, 0, 1]
        elif base.startswith('thumb'): b = np.cross(f('thumb_02') - f('thumb_01'), f('index_01') - f('thumb_01'))
        else: b = f('index_01') - f('pinky_01')
    a = a / np.linalg.norm(a); b = b - a * (a @ b); b = b / np.linalg.norm(b)
    return np.stack([a, b, np.cross(a, b)], 1)


def alignment(v):
    """Per bone quaternion A: bind pose direction -> T-pose of the animation library"""
    h, t = races.heads_tails(v); J = {b: h[i].copy() for b, i in B.items()}
    for b, i in B.items():
        if b[-5:-2] == '_03' or '_03_' in b and b[:5] != 'spine': J[b.replace('_03_', '_04_leaf_')] = t[i].copy()
    Ps, _ = source_rest(); A = np.tile([0, 0, 0, 1.], (len(BONES), 1))
    def tgt(n):
        if n.startswith('__hinge'):
            s = n[-2:]; u = J['lowerarm' + s] - J['upperarm' + s]; f = J['hand' + s] - J['lowerarm' + s]; return np.cross(f, u) * (1 if s == '_l' else -1)
        return J[n].copy()
    def src(n):
        if n.startswith('__hinge'): return np.array([0, 1., 0])
        return Ps[n].copy()
    for b, i in B.items():
        if b[-2:] not in ('_l', '_r') or b.startswith('clavicle'): continue
        base, s = b[:-2], b[-1]
        if base == 'ball': base = 'foot'
        A[i] = mat2quat(frame_axes(src, base, s) @ frame_axes(tgt, base, s).T)
    return A, h


def rig(v):
    """JSON ready rig of a body: bind joints, alignment quaternions, T-pose offsets and leg length"""
    A, h = alignment(v); off = np.zeros_like(h)
    for b, i in B.items():
        p = PARENT[b]
        off[i] = h[i] if p is None else qrot(A[B[p]], h[i] - h[B[p]])
    pos = np.zeros_like(h)
    for b, i in B.items(): pos[i] = off[i] + (pos[B[PARENT[b]]] if PARENT[b] else 0)
    ground = min(pos[B['foot_l'], 1], pos[B['foot_r'], 1]) - h[B['foot_l'], 1]
    off[0, 1] -= ground      # straighter legs in the T-pose are longer than in the bind pose
    return dict(joints=h.round(5).tolist(), align=A.round(6).tolist(), offsets=off.round(5).tolist(), leg=round(float(off[0, 1]), 5), ankle=round(float(h[B['foot_l'], 1]), 5))


TWIST = ['lowerarm_t1_l', 'lowerarm_t2_l', 'upperarm_t_l', 'lowerarm_t1_r', 'lowerarm_t2_r', 'upperarm_t_r']
BONES2 = BONES + TWIST


def split_twist(P, W, J):
    """Spreads forearm and upper arm weights over helper bones that the game twists. W: (n, 52 + extra); returns (n, 58 + extra)"""
    n = len(BONES); out = np.concatenate([W[:, :n], np.zeros((len(W), 6), W.dtype), W[:, n:]], 1)
    for k, s in enumerate('lr'):
        a, b = J['lowerarm_' + s], J['hand_' + s]; t = np.clip((P - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1); w = W[:, B['lowerarm_' + s]]
        out[:, B['lowerarm_' + s]] = w * np.maximum(0, 1 - 2 * t); out[:, n + 3 * k] = w * (1 - np.abs(2 * t - 1)); out[:, n + 3 * k + 1] = w * np.maximum(0, 2 * t - 1)
        a, b = J['upperarm_' + s], J['lowerarm_' + s]; t = np.clip((P - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1); w = W[:, B['upperarm_' + s]]; k2 = np.clip(1 - t * 1.6, 0, 1)
        out[:, B['upperarm_' + s]] = w * (1 - k2); out[:, n + 3 * k + 2] = w * k2
    return out
