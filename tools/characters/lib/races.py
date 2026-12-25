"""Body definitions: race, body type and face -> hm08 vertices (metres, feet at y = 0)."""
import functools
import numpy as np
import mh

BONES = ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'head',
         'clavicle_l', 'upperarm_l', 'lowerarm_l', 'hand_l',
         'thumb_01_l', 'thumb_02_l', 'thumb_03_l', 'index_01_l', 'index_02_l', 'index_03_l', 'middle_01_l', 'middle_02_l', 'middle_03_l',
         'ring_01_l', 'ring_02_l', 'ring_03_l', 'pinky_01_l', 'pinky_02_l', 'pinky_03_l',
         'clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r',
         'thumb_01_r', 'thumb_02_r', 'thumb_03_r', 'index_01_r', 'index_02_r', 'index_03_r', 'middle_01_r', 'middle_02_r', 'middle_03_r',
         'ring_01_r', 'ring_02_r', 'ring_03_r', 'pinky_01_r', 'pinky_02_r', 'pinky_03_r',
         'thigh_l', 'calf_l', 'foot_l', 'ball_l', 'thigh_r', 'calf_r', 'foot_r', 'ball_r']
PARENT = {}
_r, _ = mh.rig()
for _b in BONES:
    PARENT[_b] = _r[_b]['parent'] if _r[_b]['parent'] in BONES else None


@functools.lru_cache(None)
def weights():
    """(n verts, n bones) dense weights in BONES order"""
    _, w = mh.rig()
    W = np.zeros((len(mh.base()['v']), len(BONES)))
    for i, b in enumerate(BONES):
        for v, x in w[b]: W[v, i] = x
    s = W.sum(1); W[s < 1e-6, 0] = 1
    return W / W.sum(1, keepdims=True)


def heads_tails(v):
    r, _ = mh.rig()
    h = np.array([mh.joint(v, r[b]['head']['cube_name']) for b in BONES])
    t = np.array([mh.joint(v, r[b]['tail']['cube_name']) for b in BONES])
    return h, t


def reshape(v, spec):
    """Scales bones along (len) and across (thick) their axis with smooth skinning weights.
    spec: {bone: (length factor, thickness factor)}; children follow."""
    W = weights(); h, t = heads_tails(v)
    nh = np.zeros_like(h); M = np.zeros((len(BONES), 3, 3))
    for i, b in enumerate(BONES):
        l, th = spec.get(b, spec.get(b[:-2] + '_x', (1, 1)))
        a = t[i] - h[i]
        # children are attached to the parent's own frame, so measure along the chain to the first child instead of the tail
        kids = [j for j, c in enumerate(BONES) if PARENT[c] == b]
        a = a / (np.linalg.norm(a) + 1e-9)
        A = np.outer(a, a)
        M[i] = A * l + (np.eye(3) - A) * th
        p = PARENT[b]
        nh[i] = h[i] if p is None else nh[BONES.index(p)] + M[BONES.index(p)] @ (h[i] - h[BONES.index(p)])
    out = np.zeros_like(v)
    for i in range(len(BONES)):
        w = W[:, i:i + 1]
        if w.max() <= 0: continue
        out += w * ((v - h[i]) @ M[i].T + nh[i])
    return out


def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


@functools.lru_cache(None)
def uv_mask(name):
    """Samples one of the CC0 region masks (ears, lips, face, eyelids, fingernails) at the body vertices"""
    from PIL import Image
    im = np.asarray(Image.open(mh.DATA + f'/textures/mpfb_{name}.jpg').convert('L'), float) / 255
    b = mh.base(); n = len(b['v']); acc = np.zeros(n); cnt = np.zeros(n)
    uv = b['vt'][b['fuv'].ravel()]; h, w = im.shape
    x = np.clip((uv[:, 0] * w).astype(int), 0, w - 1); y = np.clip(((1 - uv[:, 1]) * h).astype(int), 0, h - 1)
    np.add.at(acc, b['faces'].ravel(), im[y, x]); np.add.at(cnt, b['faces'].ravel(), 1)
    return acc / np.maximum(cnt, 1)


@functools.lru_cache(None)
def ear_mask():
    m = uv_mask('ears'); x = mh.base()['v'][:, 0]
    return [np.where(x > 0, m, 0), np.where(x < 0, m, 0)]


@functools.lru_cache(None)
def ear_groups():
    """(vertex ids, distance from the attachment line in edge steps, normalised) per side"""
    b = mh.base(); out = []
    F = b['faces']; E = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 3]], F[:, [3, 0]]])
    for m in ear_mask():
        ids = np.nonzero(m > .5)[0]; inside = np.zeros(len(m), bool); inside[ids] = True
        d = np.full(len(m), 99.0); d[~inside] = 0
        for _ in range(12):
            np.minimum.at(d, E[:, 0], d[E[:, 1]] + 1); np.minimum.at(d, E[:, 1], d[E[:, 0]] + 1)
        out.append((ids, np.clip(d[ids], 0, 5)))
    return out


def elf_ears(v, length):
    """Pulls the outer rim of the upper ear into a long, slightly swept-back point"""
    v = v.copy()
    for side, (ids, depth) in zip((1, -1), ear_groups()):
        p = v[ids]; lo, hi = p[:, 1].min(), p[:, 1].max(); H = hi - lo
        y = (p[:, 1] - lo) / H
        att = smooth(0, 2.5, depth)
        h = smooth(.42, 1.0, y) * att
        d = np.array([side * .50, .70, -.70]); d /= np.linalg.norm(d)
        top = p[(y > .86)].mean(0)
        q = p + d * length * (h ** 1.35)[:, None]
        tip = top + d * length
        rel = q - tip; proj = (rel @ d)[:, None] * d
        along = np.clip(-(rel @ d) / (length + H * .45), 0, 1)       # 0 at the tip
        k = (1 - np.clip(along * 1.25, 0, 1) ** .75) * h
        q = tip + proj + (rel - proj) * (1 - .93 * np.clip(k, 0, 1))[:, None]
        v[ids] = q
    return v


def bump(v, center, radius, vec, ids=None):
    """Gaussian sculpt dab"""
    d2 = ((v - np.asarray(center)) ** 2).sum(1) / radius ** 2
    return v + np.exp(-d2 * 2)[:, None] * np.asarray(vec)


# macro: gender age muscle weight proportions height cup
RACES = {
    'human': {
        'm': dict(height=1.80, macro=dict(gender=1, age=.5, muscle=.68, weight=.48, proportions=.75, height=.6), ethnic=(.05, .05, .9)),
        'f': dict(height=1.69, macro=dict(gender=0, age=.47, muscle=.55, weight=.42, proportions=.8, height=.55, cup=.45, firm=.7), ethnic=(.05, .1, .85)),
    },
    'elf': {
        'm': dict(height=1.93, macro=dict(gender=.86, age=.46, muscle=.56, weight=.3, proportions=.9, height=.75), ethnic=(.0, .22, .78),
                  t={'head-oval': .5, 'head-scale-horiz-decr': .25, 'x-cheek-bones-incr': .55, 'x-cheek-volume-decr': .45, 'chin-width-decr': .3, 'chin-triangle': .35, 'x-eye-corner2-up': .55,
                     'x-eye-scale-incr': .25, 'nose-scale-horiz-decr': .35, 'nose-width2-decr': .4, 'nose-point-width-decr': .3, 'eyebrows-angle-up': .35, 'neck-scale-horiz-decr': .25, 'neck-scale-vert-incr': .3},
                  shape={'thigh_x': (1.03, .96), 'calf_x': (1.04, .95), 'lowerarm_x': (1.03, .95), 'upperarm_x': (1.02, .95)}, ears=.55),
        'f': dict(height=1.82, macro=dict(gender=0, age=.45, muscle=.5, weight=.28, proportions=.95, height=.7, cup=.32, firm=.8), ethnic=(.0, .25, .75),
                  t={'head-oval': .4, 'x-cheek-bones-incr': .5, 'x-cheek-volume-decr': .3, 'chin-triangle': .3, 'x-eye-corner2-up': .55, 'x-eye-scale-incr': .3, 'nose-scale-horiz-decr': .3, 'nose-width2-decr': .3,
                     'eyebrows-angle-up': .35, 'neck-scale-vert-incr': .3},
                  shape={'thigh_x': (1.04, .96), 'calf_x': (1.04, .95), 'lowerarm_x': (1.03, .95)}, ears=.55),
    },
    'dwarf': {
        'm': dict(height=1.39, macro=dict(gender=1, age=.6, muscle=.95, weight=.72, proportions=.45, height=.35), ethnic=(.0, .0, 1),
                  t={'nose-scale-horiz-incr': .55, 'nose-volume-incr': .6, 'nose-scale-depth-incr': .25, 'nose-hump-incr': .4, 'forehead-nubian-incr': .35, 'eyebrows-trans-forward': .5, 'head-square': .4, 'x-cheek-volume-incr': .3,
                     'chin-width-incr': .5, 'x-eye-scale-decr': .2, 'x-ear-scale-incr': .4, 'neck-scale-horiz-incr': .5},
                  shape={'thigh_x': (.70, 1.02), 'calf_x': (.72, 1.06), 'upperarm_x': (.80, 1.05), 'lowerarm_x': (.80, 1.08), 'hand_x': (1.05, 1.1), 'spine_01': (.92, 1.06), 'spine_02': (.92, 1.08), 'spine_03': (.96, 1.08),
                         'pelvis': (1, 1.06), 'neck_01': (.75, 1.08), 'head': (1.10, 1.12), 'foot_x': (1.08, 1.1), 'clavicle_x': (1.08, 1)}),
        'f': dict(height=1.31, macro=dict(gender=.12, age=.52, muscle=.78, weight=.68, proportions=.5, height=.35, cup=.6, firm=.6), ethnic=(.0, .0, 1),
                  t={'nose-scale-horiz-incr': .3, 'nose-volume-incr': .35, 'head-round': .4, 'x-cheek-volume-incr': .35, 'chin-width-incr': .2, 'x-ear-scale-incr': .25, 'neck-scale-horiz-incr': .3},
                  shape={'thigh_x': (.72, 1.02), 'calf_x': (.74, 1.05), 'upperarm_x': (.82, 1.03), 'lowerarm_x': (.82, 1.05), 'hand_x': (1.02, 1.06), 'spine_01': (.93, 1.04), 'spine_02': (.93, 1.05), 'spine_03': (.96, 1.05),
                         'neck_01': (.78, 1.04), 'head': (1.12, 1.13), 'foot_x': (1.05, 1.08), 'clavicle_x': (1.04, 1)}),
    },
    'halfling': {
        'm': dict(height=1.19, macro=dict(gender=1, age=.56, muscle=.52, weight=.60, proportions=.55, height=.4), ethnic=(.0, .0, 1),
                  t={'head-round': .5, 'nose-point-up': .4, 'nose-volume-incr': .35, 'nose-scale-vert-decr': .2, 'x-cheek-volume-incr': .35, 'x-cheek-bones-incr': .3, 'mouth-scale-horiz-incr': .3, 'mouth-angles-up': .45,
                     'x-ear-scale-incr': .35, 'x-ear-shape-pointed': .6, 'chin-cleft-incr': .2, 'mouth-dimples-in': .3},
                  shape={'thigh_x': (.84, 1.0), 'calf_x': (.84, 1.02), 'upperarm_x': (.90, 1.0), 'lowerarm_x': (.90, 1.02), 'neck_01': (.85, 1.0), 'head': (1.20, 1.22), 'foot_x': (1.18, 1.16), 'hand_x': (1.06, 1.06), 'spine_01': (.95, 1), 'spine_02': (.95, 1)}),
        'f': dict(height=1.13, macro=dict(gender=0, age=.52, muscle=.5, weight=.55, proportions=.6, height=.4, cup=.5, firm=.65), ethnic=(.0, .0, 1),
                  t={'head-round': .35, 'nose-point-up': .4, 'nose-scale-vert-decr': .2, 'x-cheek-volume-incr': .25, 'x-cheek-bones-incr': .3, 'mouth-scale-horiz-incr': .2, 'mouth-angles-up': .4, 'x-ear-scale-incr': .3, 'x-ear-shape-pointed': .6},
                  shape={'thigh_x': (.86, 1.0), 'calf_x': (.86, 1.02), 'upperarm_x': (.91, 1.0), 'lowerarm_x': (.91, 1.02), 'neck_01': (.88, 1.0), 'head': (1.21, 1.22), 'foot_x': (1.12, 1.1), 'hand_x': (1.04, 1.04), 'spine_01': (.96, 1), 'spine_02': (.96, 1)}),
    },
    'orc': {
        'm': dict(height=2.04, macro=dict(gender=1, age=.55, muscle=1.0, weight=.66, proportions=.6, height=.7), ethnic=(.45, .1, .45), orc=1.0,
                  t={'nose-scale-horiz-incr': .6, 'nose-width1-incr': .5, 'nose-flaring-incr': .7, 'nose-point-up': .35, 'nose-scale-depth-decr': .35, 'chin-prognathism-incr': .7, 'chin-width-incr': .7, 'chin-prominent-incr': .4, 'chin-height-incr': .2,
                     'head-square': .5, 'mouth-scale-horiz-incr': .6, 'mouth-lowerlip-volume-incr': .4, 'eyebrows-trans-down': .5, 'eyebrows-trans-forward': .7, 'x-eye-scale-decr': .3, 'forehead-trans-backward': .35,
                     'neck-scale-horiz-incr': .8, 'neck-scale-depth-incr': .6, 'x-ear-shape-pointed': 1.0, 'x-ear-scale-incr': .3, 'x-cheek-bones-incr': .5, 'torso-vshape-incr': .5, 'torso-muscle-dorsi-incr': .6},
                  shape={'upperarm_x': (1.03, 1.10), 'lowerarm_x': (1.07, 1.12), 'hand_x': (1.1, 1.14), 'clavicle_x': (1.12, 1.05), 'spine_03': (1.02, 1.06), 'head': (1.0, .98), 'calf_x': (.96, 1.03), 'thigh_x': (.97, 1.02)}, ears=.22),
        'f': dict(height=1.90, macro=dict(gender=.18, age=.5, muscle=.95, weight=.52, proportions=.75, height=.7, cup=.45, firm=.8), ethnic=(.4, .15, .45), orc=.62,
                  t={'nose-scale-horiz-incr': .35, 'nose-flaring-incr': .4, 'nose-point-up': .25, 'nose-scale-depth-decr': .2, 'chin-prognathism-incr': .4, 'chin-width-incr': .4, 'mouth-scale-horiz-incr': .35, 'mouth-lowerlip-volume-incr': .3,
                     'eyebrows-trans-down': .3, 'eyebrows-trans-forward': .4, 'neck-scale-horiz-incr': .4, 'x-ear-shape-pointed': 1.0, 'x-ear-scale-incr': .25, 'x-cheek-bones-incr': .5},
                  shape={'upperarm_x': (1.02, 1.06), 'lowerarm_x': (1.05, 1.08), 'hand_x': (1.05, 1.08), 'clavicle_x': (1.07, 1.02), 'calf_x': (.98, 1.02)}, ears=.22),
    },
}

# Face variants: detail targets on top of the race. They leave the skull and ears alone so one hair fit serves all of them.
FACES = {
    'm': [
        dict(t={'nose-hump-incr': .25, 'chin-width-incr': .25, 'x-cheek-bones-incr': .35, 'chin-jaw-drop-incr': .25, 'x-cheek-volume-decr': .25}),
        dict(t={'chin-width-incr': .8, 'nose-scale-horiz-incr': .5, 'nose-hump-incr': .8, 'nose-scale-vert-incr': .3, 'x-cheek-inner-decr': .7, 'mouth-scale-vert-decr': .4, 'eyebrows-trans-down': .6, 'x-eye-height2-decr': .5, 'mouth-angles-down': .3, 'chin-cleft-incr': .5},
             eth=(.0, .0, 1), age=.28),
        dict(t={'chin-triangle': .7, 'nose-scale-vert-incr': .5, 'nose-width2-decr': .5, 'x-cheek-volume-decr': .8, 'mouth-scale-horiz-decr': .3, 'x-eye-corner2-up': .5, 'nose-point-down': .4, 'chin-height-incr': .3, 'x-cheek-bones-incr': .5}, eth=(.0, .7, .3)),
        dict(t={'mouth-lowerlip-volume-incr': .5, 'mouth-upperlip-volume-incr': .5, 'nose-width1-incr': .4, 'x-cheek-bones-incr': .4, 'chin-width-incr': .35, 'eyebrows-angle-up': .3, 'nose-point-up': .2}, eth=(.95, .0, .05)),
    ],
    'f': [
        dict(t={'x-cheek-bones-incr': .30, 'x-cheek-volume-incr': .15, 'mouth-lowerlip-volume-incr': .30, 'mouth-upperlip-volume-incr': .20, 'mouth-angles-up': .45, 'chin-width-decr': .35, 'x-eye-scale-incr': .15, 'nose-point-up': .25, 'nose-scale-horiz-decr': .30, 'nose-point-width-decr': .30, 'eyebrows-left-inner-up': 0.35, 'eyebrows-right-inner-up': 0.35, 'eyebrows-trans-up': .30}),
        dict(t={'nose-hump-incr': .30, 'nose-scale-vert-incr': .20, 'mouth-scale-horiz-incr': .35, 'mouth-angles-up': .60, 'mouth-laugh-lines-out': .35, 'x-cheek-volume-incr': .25, 'x-cheek-bones-incr': .35, 'chin-width-decr': .15, 'eyebrows-left-inner-up': 0.25, 'eyebrows-right-inner-up': 0.25, 'eyebrows-trans-up': .30}, eth=(.0, .0, 1), age=.20),
        dict(t={'x-eye-corner2-up': .35, 'nose-scale-horiz-decr': .30, 'nose-point-up': .15, 'chin-triangle': .45, 'chin-width-decr': .20, 'mouth-cupidsbow-incr': .50, 'mouth-lowerlip-volume-incr': .30, 'mouth-angles-up': .35, 'x-cheek-bones-incr': .55, 'eyebrows-left-inner-up': 0.45, 'eyebrows-right-inner-up': 0.45, 'eyebrows-trans-up': .25}, eth=(.0, .75, .25)),
        dict(t={'x-cheek-volume-incr': .45, 'mouth-lowerlip-volume-incr': .45, 'mouth-upperlip-volume-incr': .45, 'nose-width1-incr': .20, 'nose-point-up': .25, 'x-eye-scale-incr': .22, 'chin-width-decr': .25, 'mouth-angles-up': .50, 'eyebrows-left-inner-up': 0.35, 'eyebrows-right-inner-up': 0.35, 'eyebrows-trans-up': .30}, eth=(.85, .0, .15)),
    ],
}


def orc_sculpt(v, k):
    """Heavy brow ridge, sunken eyes, broad jaw. v in decimetres."""
    r = mh.rig()[0]
    eye = (mh.joint(v, 'joint-l-eye') + mh.joint(v, 'joint-r-eye')) / 2
    ex = mh.joint(v, 'joint-l-eye')[0]
    front = v[:13380][np.abs(v[:13380, 0]) < .05]; fz = front[np.abs(front[:, 1] - eye[1] - .25) < .1][:, 2].max()
    for s in (1, -1):
        v = bump(v, (s * ex * .8, eye[1] + .20, fz - .12), .26, (0, -.05 * k, .15 * k))
        v = bump(v, (s * ex * 1.7, eye[1] + .16, fz - .35), .22, (s * .05 * k, 0, .08 * k))
    v = bump(v, (0, eye[1] + .2, fz), .2, (0, 0, .12 * k))
    return v


@functools.lru_cache(None)
def build(race='human', sex='m', face=0, custom=None):
    """Returns vertices (metres, grounded). custom: optional hashable tuple of extra (target, weight) pairs plus macro overrides ('macro:age', v)."""
    d = RACES[race][sex]; f = FACES[sex][face]
    m = dict(d['macro']); extra = {}
    for k, w in (custom or ()):
        if k.startswith('macro:'): m[k[6:]] = w
        elif k not in ('height',): extra[k] = w
    v0 = mh.base()['v']
    eth = np.array(d['ethnic'])
    v = mh.apply(v0, mh.macro_targets(ethnic=tuple(eth), **m))
    t = mh.lr(d.get('t', {})); v = mh.apply(v, t)
    # face variant: ethnic and age differences only act on the face mask
    face_t = mh.lr({**f['t']})
    if 'eth' in f or 'age' in f:
        m2 = dict(m); m2['age'] = min(1, m['age'] + f.get('age', 0))
        e2 = eth * .2 + np.array(f.get('eth', eth)) * .8
        v2 = mh.apply(mh.apply(v0, mh.macro_targets(ethnic=tuple(e2), **m2)), t)
        k = face_mask()[:, None]
        # align at the head joint so only shape changes
        dj = mh.joint(v2, 'joint-head') - mh.joint(v, 'joint-head')
        v = v * (1 - k) + (v2 - dj) * k
    v = mh.apply(v, face_t)
    if extra: v = mh.apply(v, mh.lr(extra))
    if d.get('orc'): v = orc_sculpt(v, d['orc'])
    if d.get('ears'): v = elf_ears(v, d['ears'])
    if d.get('shape'): v = reshape(v, d['shape'])
    nb = 13380
    h = dict(custom or ()).get('height', d['height'])
    body = v[:nb]; s = h / (body[:, 1].max() - body[:, 1].min())
    v = (v - [0, body[:, 1].min(), 0]) * s
    return v


@functools.lru_cache(None)
def face_mask():
    """1 on the face, 0 on cranium, ears and neck, in the base mesh"""
    v = mh.base()['v']; W = weights()[:, BONES.index('head')]
    eye = mh.joint(v, 'joint-l-eye')
    fz = v[:13380, 2].max()
    zmax = v[(np.abs(v[:, 0]) < .1) & (np.abs(v[:, 1] - eye[1]) < .3)][:, 2].max()
    y = v[:, 1] - eye[1]
    m = smooth(zmax - 1.05, zmax - .65, v[:, 2]) * (1 - smooth(.25, .55, y)) * smooth(.4, .9, W)
    for e in ear_mask(): m = m * (1 - e)
    return m


def scale_of(race, sex):
    v = build(race, sex)
    return v


def beard_marks(v):
    """Landmarks in metres: centre of the lips and the scale of the face (1 = reference human)"""
    n = 13380; l = v[:n][uv_mask('lips')[:n] > .6].mean(0); l[0] = 0; e = v[:n][ear_mask()[0][:n] > .6].mean(0); return l, abs(e[2] - l[2]) / .104


def beard_field(p, v):
    """0..1 growth of moustache, cheeks, chin and throat at the points p of the head v (metres)"""
    from texkit import ss
    m, F = beard_marks(v); q = (p - m) / F; a, y, s = np.abs(q[:, 0]), q[:, 1], -q[:, 2]
    top = np.interp(s, [-.01, .008, .020, .032, .050, .064, .078, .088], [-.012, -.010, -.003, .002, .010, .024, .046, .062]); low = np.interp(s, [0, .03, .055, .085], [-.066, -.066, -.052, -.026]); back = np.interp(y, [-.06, -.02, .02, .06], [.062, .092, .090, .088])
    cheek = ss(.003, -.006, y - top) * ss(-.006, .006, y - low) * ss(.004, -.006, s - back)
    patch = 1 - (1 - np.maximum(ss(.012, .007, a), .30)) * ss(-.026, -.020, y) * ss(.022, .014, s) * ss(-.008, -.011, y)       # thinner beside the soul patch
    tache = ss(.0175 + .003, .0165, y + np.maximum(0, a - .010) * .22) * ss(.0050, .0078, y) * ss(.036, .029, a) * ss(.034, .026, s) * (.55 + .45 * ss(.001, .006, a)); link = ss(.021, .025, a) * ss(.036, .031, a) * ss(.012, .006, y) * ss(-.02, -.012, y) * ss(.036, .028, s)
    return np.clip(np.maximum(np.maximum(cheek * patch, tache), link), 0, 1)
