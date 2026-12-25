"""Wolf and spider: python build_beasts.py [wolf spider]. Sculpted as a distance field, surfaced, decimated, coloured per vertex; the game grows the fur in the shader.
uv = (fur length in metres, softness), color = coat, _FLOW = combing direction."""
import sys, os, json, subprocess
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, 'lib'))
import numpy as np
import bpy
from scipy.spatial import cKDTree
from sdf import Clay, decimate, blob, spike, unit
from texkit import ss
from writer import Writer
RAW = os.environ.get('CHAR_RAW', '/tmp/claude-0/s/076306337769/scratchpad/characters/work/raw'); OUT = os.path.join(HERE, '../../public/assets/characters/beast')
V = lambda *a: np.array(a, float)


class Rig:
    def __init__(s): s.names, s.par, s.pos, s.tail = [], [], [], []
    def bone(s, n, parent, at, tail=None): s.names.append(n); s.par.append(s.names.index(parent) if parent else -1); s.pos.append(V(*at)); s.tail.append(None if tail is None else V(*tail)); return n
    def done(s):
        for i, t in enumerate(s.tail):
            if t is None: k = [j for j, p in enumerate(s.par) if p == i]; s.tail[i] = s.pos[k[0]] if k else s.pos[i] + V(0, 0, .02)
        return s
    def weights(s, P, only=None, power=4., soft=.012, skip=()):
        D = np.full((len(P), len(s.names)), 9.)
        for i, n in enumerate(s.names):
            if (only and n not in only) or n in skip: continue
            a, b = s.pos[i], s.tail[i]; d = b - a; t = np.clip(((P - a) @ d) / max(d @ d, 1e-9), 0, 1); D[:, i] = np.linalg.norm(P - a - t[:, None] * d, axis=1)
        W = 1 / (D + soft) ** power; W[D > 8] = 0; return W / W.sum(1, keepdims=True)


def top4(W): j = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, j, 1); return j.astype(np.uint8), (w / w.sum(1, keepdims=True)).astype(np.float32)
def mix(a, b, k): return a + (b - a) * np.asarray(k)[..., None]
def fbm(P, scale, seed=0, oct=3):
    r = np.random.default_rng(seed); o = np.zeros(len(P))
    for i in range(oct): f = 2 ** i / scale; d = unit(r.normal(size=(6, 3))); o += sum(np.sin(P @ (q * f) * 6.28 + r.uniform(0, 6.28)) for q in d) / 6 ** .5 / 2 ** i
    return o


class Beast:
    def __init__(s, name, rig): s.name, s.rig, s.fur, s.hard, s.info = name, rig, [[], [], []], [[], [], []], {}
    def clay(s, c, targets, paint, only=None, skip=(), grow=None, smooth=.7):
        v, n, q = c.mesh(smooth); g = None
        for l, t in enumerate(targets):
            P, T = decimate(v, q, t); N = c.normal(P, e=c.h * 1.6); W = s.rig.weights(P, only, skip=skip); col, ln, flow = paint(P, N, W); flow = unit(flow - (flow * N).sum(1, keepdims=True) * N); s.fur[l].append(dict(position=P, normal=N, index=T, color=np.clip(col, 0, 1), uv=np.stack([ln, np.zeros(len(P))], 1), flow=flow, W=W))
    def add(s, mesh, color, bone, gloss=.5, lods=(0, 1), glow=0.):
        P, N, T = mesh; W = s.rig.weights(P, bone if isinstance(bone, (list, tuple)) else [bone]); m = dict(position=P, normal=N, index=T, color=np.broadcast_to(np.asarray(color, float), P.shape).copy(), uv=np.tile([gloss, glow], (len(P), 1)), W=W)
        for l in lods: s.hard[l].append(m)
    def save(s):
        w = Writer(); os.makedirs(RAW, exist_ok=True); os.makedirs(OUT, exist_ok=True); tris = {}
        for kind, sets in (('fur', s.fur), ('hard', s.hard)):
            for l, ms in enumerate(sets):
                if not ms: continue
                o = {k: np.concatenate([m[k] for m in ms]) for k in ('position', 'normal', 'color', 'uv', 'W') + (('flow',) if kind == 'fur' else ())}; k = np.cumsum([0] + [len(m['position']) for m in ms]); o['index'] = np.concatenate([m['index'] + a for m, a in zip(ms, k)]).astype(np.uint32); o['joints'], o['weights'] = top4(o.pop('W')); w.add(f'{kind}_LOD{l}', o); tris[f'{kind}{l}'] = len(o['index'])
        p = f'{RAW}/{s.name}.glb'; w.save(p); r = subprocess.run(['node', HERE + '/pack.mjs', p, f'{OUT}/{s.name}.glb'], capture_output=True, text=True); print(r.stdout.strip().splitlines()[-1] if r.stdout.strip() else r.stderr[-500:], flush=True)
        json.dump(dict(id=s.name, bones=s.rig.names, parents=s.rig.par, joints=[np.round(p, 4).tolist() for p in s.rig.pos], tris=tris, **s.info), open(f'{OUT}/{s.name}.json', 'w'), separators=(',', ':'))


def wolf():
    R = Rig(); R.bone('root', None, (0, 0, 0)); R.bone('pelvis', 'root', (0, .72, -.42), (0, .74, -.24)); R.bone('spine1', 'pelvis', (0, .745, -.22), (0, .75, -.02)); R.bone('spine2', 'spine1', (0, .75, .0), (0, .73, .18)); R.bone('chest', 'spine2', (0, .72, .20), (0, .74, .33)); R.bone('neck1', 'chest', (0, .775, .34), (0, .86, .455)); R.bone('neck2', 'neck1', (0, .86, .455), (0, .925, .545)); R.bone('head', 'neck2', (0, .930, .555), (0, .925, .76)); R.bone('jaw', 'head', (0, .915, .605), (0, .892, .765))
    for s, k in (('l', 1), ('r', -1)): R.bone('ear_' + s, 'head', (k * .050, .985, .553), (k * .066, 1.085, .55))
    R.bone('tail1', 'pelvis', (0, .735, -.52), (0, .68, -.63)); R.bone('tail2', 'tail1', (0, .68, -.63), (0, .58, -.72)); R.bone('tail3', 'tail2', (0, .58, -.72), (0, .46, -.78)); R.bone('tail4', 'tail3', (0, .46, -.78), (0, .35, -.80))
    for s, k in (('l', 1), ('r', -1)):
        R.bone('scap_' + s, 'chest', (k * .085, .78, .20), (k * .105, .61, .315)); R.bone('humer_' + s, 'scap_' + s, (k * .106, .605, .318), (k * .112, .475, .205)); R.bone('radius_' + s, 'humer_' + s, (k * .112, .475, .205), (k * .100, .20, .224)); R.bone('carp_' + s, 'radius_' + s, (k * .100, .20, .224), (k * .10, .045, .245)); R.bone('paw_' + s, 'carp_' + s, (k * .10, .042, .250), (k * .10, .02, .31))
        R.bone('thigh_' + s, 'pelvis', (k * .085, .68, -.425), (k * .112, .475, -.295)); R.bone('shin_' + s, 'thigh_' + s, (k * .112, .475, -.295), (k * .104, .262, -.505)); R.bone('meta_' + s, 'shin_' + s, (k * .104, .262, -.505), (k * .10, .045, -.468)); R.bone('hpaw_' + s, 'meta_' + s, (k * .10, .042, -.463), (k * .10, .02, -.40))
    R.done(); c = Clay((-.27, -.01, -.98), (.27, 1.13, .86), .0075)
    c.ball((0, .655, .10), (.132, .182, .27), .05); c.ball((0, .640, .275), (.112, .145, .120), .05); c.cone((0, .672, -.04), (0, .698, -.36), .136, .112, .05, (V(1, 0, 0), .86)); c.ball((0, .700, -.42), (.112, .118, .128), .05); c.ball((0, .795, .20), (.050, .045, .12), .05); c.path([V(0, .79, .10), V(0, .782, -.1), V(0, .785, -.3), V(0, .755, -.46)], [.045, .042, .045, .045], .04)
    c.path([V(0, .72, .27), V(0, .815, .40), V(0, .895, .52)], [.132, .118, .094], .05, flat=(V(1, 0, 0), .86))
    c.ball((0, .948, .578), (.080, .066, .088), .03); c.path([V(0, .942, .625), V(0, .934, .70), V(0, .930, .772)], [.046, .0350, .0265], .022, flat=(V(1, 0, 0), .92))
    for k in (1, -1):
        c.ball((k * .036, .982, .634), (.026, .014, .030), .014); c.ball((k * .058, .920, .585), (.036, .042, .058), .03); c.ball((k * .015, .908, .755), (.013, .012, .026), .012); c.ball((k * .0425, .958, .652), .0115, .006, cut=True)
        c.path([V(k * .046, .985, .555), V(k * .060, 1.040, .545), V(k * .066, 1.092, .553)], [.036, .025, .004], .014, flat=(V(0, 0, 1), .42)); c.ball((k * .059, 1.035, .572), (.017, .040, .016), .008, cut=True)
        c.ball((k * .092, .665, .245), (.045, .125, .088), .035, ); c.cone((k * .108, .605, .305), (k * .112, .475, .205), .066, .054, .03); c.ball((k * .108, .52, .235), (.040, .075, .055), .03); c.path([V(k * .112, .478, .203), V(k * .105, .33, .214), V(k * .100, .20, .224), V(k * .10, .06, .243)], [.050, .037, .029, .026], .018); c.ball((k * .1, .20, .226), (.030, .032, .032), .015); c.ball((k * .112, .485, .178), (.020, .026, .022), .015)
        c.cone((k * .080, .665, -.41), (k * .108, .49, -.305), .104, .062, .04, (V(1, 0, 0), .72)); c.ball((k * .092, .58, -.40), (.055, .125, .096), .04); c.path([V(k * .112, .475, -.300), V(k * .108, .37, -.405), V(k * .104, .262, -.502), V(k * .10, .06, -.476)], [.062, .044, .0290, .0265], .02); c.ball((k * .104, .268, -.512), (.025, .032, .030), .012)
        for z in (.268, -.445):
            c.ball((k * .1, .034, z), (.038, .030, .046), .015)
            for i, x in enumerate((-.0235, -.0085, .0085, .0235)): c.ball((k * .1 + x, .020, z + .034 + (.010 if i in (1, 2) else 0)), (.0105, .0165, .021), .005)
    c.ball((0, .892, .712), (.026, .0180, .086), .005, cut=True); c.path([V(0, .735, -.50), V(0, .68, -.63), V(0, .58, -.72), V(0, .46, -.78), V(0, .37, -.80)], [.042, .044, .044, .036, .014], .04); c.noise(.0012, .02, 3)
    DARK, GREY, TAN, PALE, PINK = V(.050, .045, .042), V(.155, .138, .120), V(.235, .180, .125), V(.42, .375, .315), V(.085, .030, .028)
    tail = [R.names.index(f'tail{i}') for i in range(1, 5)]; low = [i for i, n in enumerate(R.names) if n.split('_')[0] in ('radius', 'carp', 'paw', 'shin', 'meta', 'hpaw')]; ears = [i for i, n in enumerate(R.names) if n.startswith('ear')]; hd = R.names.index('head')
    def paint(P, N, W):
        x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]; tl, lg, er = W[:, tail].sum(1), W[:, low].sum(1), W[:, ears].sum(1); n1 = fbm(P, .16, 1); up = ss(-.1, .75, N[:, 1] + .10 * n1); face = ss(.56, .64, z) * (1 - er)
        col = mix(np.tile(TAN, (len(P), 1)), GREY, ss(.55, .72, y + .02 * n1)); col = mix(col, DARK * 1.3, up * ss(.62, .74, y) * .85); col = mix(col, PALE, ss(-.05, -.75, N[:, 1] + .15 * n1) * (y > .3) * .9); col = mix(col, PALE * .85, ss(.05, .30, z) * ss(.70, .58, y) * ss(.09, .03, x) * .7); col = mix(col, TAN * 1.15, lg * .75); col = mix(col, PALE * .8, lg * ss(.03, -.02, P[:, 0] * np.sign(P[:, 0]) - .1) * .4)
        col = mix(col, GREY * 1.1, face); col = mix(col, DARK * 1.5, face * ss(.955, .975, y) * ss(.036, .012, x)); col = mix(col, PALE * .62, face * ss(.942, .918, y + .004 * n1) * ss(.012, .026, x + (z < .70) * .01)); col = mix(col, DARK * 1.6, er * ss(.2, -.4, N[:, 2])); col = mix(col, PALE * .6, er * ss(.2, .6, N[:, 2])); col = mix(col, DARK, tl * ss(-.76, -.80, z)); col = mix(col, DARK * 1.6, tl * ss(0, .8, N[:, 1]) * .7)
        mouth = (z > .628) & (N[:, 1] < -.6) & (x < .021) & (y < .916) & (y > .85); lip = (z > .63) & (y < .920) & (N[:, 1] < -.05) & ~mouth; col[mouth] = PINK; col = mix(col, DARK, lip * .8); eye = np.exp(-((np.hypot(np.hypot(x - .042, y - .957), z - .652) - .013) / .007) ** 2); col = mix(col, DARK * .6, eye * .9); col *= (1 + .13 * fbm(P, .05, 5) + .10 * n1)[:, None]
        ln = .030 + .016 * ss(.60, .80, y) + .022 * ss(.20, .42, z) * ss(.60, .54, z) - .010 * ss(-.2, -.9, N[:, 1]); ln = ln + .006 * n1 * (1 - lg); ln = ln * (1 - lg) + lg * (.0095 + .016 * ss(-.2, -.8, N[:, 2]) * ss(.12, .40, y)); ln = ln * (1 - tl) + tl * .050; hf = ss(.545, .60, z) * (y > .8); ln = ln * (1 - hf) + hf * (.026 * ss(.655, .575, z) * ss(.03, .07, x) + .012 * ss(.64, .57, z) + .0030); ln = ln * (1 - er) + er * .0065; ln = np.where(mouth | (y < .012), 0, ln) * (1 - .9 * eye)
        F = np.tile(V(0, -.42, -1.), (len(P), 1)); F = mix(F, V(0, -1., -.12), lg); F = mix(F, V(0, -.75, -.75), tl); F = mix(F, V(0, .1, -1.), hf); F = mix(F, V(0, 1., -.1), er); F[:, 0] += np.sign(P[:, 0]) * .10; return col, np.maximum(ln, 0), F
    b = Beast('wolf', R); b.clay(c, (4000, 2000, 850), paint, skip=('root', 'jaw')); j = Clay((-.06, .84, .55), (.06, .95, .82), .004); j.path([V(0, .902, .60), V(0, .897, .69), V(0, .902, .764)], [.036, .0270, .0190], .012, flat=(V(0, 1, 0), .60)); j.ball((0, .914, .70), (.018, .0135, .075), .006, cut=True)
    def pj(P, N, W): x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]; col = np.tile(PALE * .9, (len(P), 1)); t = (N[:, 1] > .35); col[t] = PINK; col = mix(col, DARK, (~t) * ss(.893, .904, y) * .9); return col, np.where(t, 0, .0045 + .012 * ss(.67, .60, z)), np.tile(V(0, 0, -1.), (len(P), 1))
    b.clay(j, (500, 220, 90), pj, only=['jaw'])
    b.add(blob((0, .939, .789), (.0150, .0105, .0100), 14, 9), (.012, .011, .011), 'head', .32); b.add(blob((0, .905, .700), (.0125, .0040, .058), 10, 7), (.30, .09, .085), 'jaw', .35)
    for k in (1, -1):
        b.add(blob((k * .0408, .9575, .6490), .0112, 14, 10), (.30, .135, .016), 'head', .05, glow=.10); b.add(blob((k * .0452, .9580, .6592), (.0044, .0052, .0036), 8, 6), (.004, .004, .004), 'head', .05)
        a = -k * .42; Rz = np.array([[np.cos(a), -np.sin(a), 0], [np.sin(a), np.cos(a), 0], [0, 0, 1.]])       # lids: a slanted almond instead of a round button
        b.add(blob((k * .0415, .9662, .6500), (.0165, .0068, .0125), 14, 8, Rz), (.030, .026, .023), 'head', .55); b.add(blob((k * .0415, .9478, .6500), (.0150, .0050, .0118), 14, 8, Rz), (.030, .026, .023), 'head', .55)
        b.add(spike(V(k * .0155, .920, .768), [V(k * .0165, .906, .771), V(k * .0155, .892, .765)], .0044, n=6, nu=7), (.62, .56, .44), 'head', .3); b.add(spike(V(k * .0125, .902, .760), [V(k * .0134, .914, .765), V(k * .0134, .924, .761)], .0038, n=6, nu=7), (.62, .56, .44), 'jaw', .3)
        for i in range(6): z = .744 - i * .019; h = .010 + .005 * (i in (3, 4)); b.add(spike(V(k * (.017 + .0016 * i), .917, z), [V(k * (.0175 + .0016 * i), .917 - h, z - .001)], .0045, n=3, nu=5), (.60, .54, .42), 'head', .3, (0,)); b.add(spike(V(k * (.0135 + .0014 * i), .903, z - .008), [V(k * (.0140 + .0014 * i), .903 + h * .8, z - .008)], .0042, n=3, nu=5), (.60, .54, .42), 'jaw', .3, (0,))
        for i in range(3): x = (i - 1) * .006; b.add(spike(V(x * k, .919, .780), [V(x * k, .911, .782)], .0028, n=3, nu=5), (.62, .56, .44), 'head', .3, (0,))
        for z, bn in ((.268, 'paw_'), (-.445, 'hpaw_')):
            for i, x in enumerate((-.0235, -.0085, .0085, .0235)): a = V(k * .1 + x, .022, z + .048 + (.010 if i in (1, 2) else 0)); b.add(spike(a, [a + V(0, -.006, .014), a + V(0, -.018, .021)], .0046, n=4, nu=6), (.030, .026, .022), bn + ('l' if k > 0 else 'r'), .35, (0,))
    legs = [dict(a=f'humer_{s}', b=f'radius_{s}', c=f'carp_{s}', d=f'paw_{s}', girdle=f'scap_{s}', front=1) for s in 'lr'] + [dict(a=f'thigh_{s}', b=f'shin_{s}', c=f'meta_{s}', d=f'hpaw_{s}', front=0) for s in 'lr']
    b.info = dict(kind='quad', legs=legs, height=.95, head='head', mouth=[0, .90, .80], shells=[11, 4, 1], fur=.0031, eye='#ffb03a'); b.save()


def spider():
    R = Rig(); R.bone('root', None, (0, 0, 0)); R.bone('body', 'root', (0, .44, .08), (0, .45, .24)); R.bone('abdomen', 'body', (0, .465, -.10), (0, .55, -.60)); R.bone('head', 'body', (0, .455, .24), (0, .45, .36)); c = Clay((-1.15, -.01, -.78), (1.15, .92, 1.25), .0085); legs = []
    for s, k in (('l', 1), ('r', -1)):
        R.bone('fang_' + s, 'head', (k * .042, .425, .345), (k * .046, .30, .405)); R.bone('palp_' + s, 'head', (k * .080, .430, .315), (k * .13, .42, .47)); R.bone('palpb_' + s, 'palp_' + s, (k * .13, .42, .47), (k * .10, .24, .57))
        for i, (az, L, zb) in enumerate(((34, 1.10, .20), (66, 1.0, .115), (104, .90, .02), (143, 1.12, -.06))):
            a = np.radians(az); d = V(np.sin(a) * k, 0, np.cos(a)); b0 = V(k * .115, .425, zb) + d * .015; kn = b0 + d * (.335 * L) + V(0, .30 * L ** .5, 0); an = b0 + d * (.665 * L) + V(0, -.055, 0); ft = b0 + d * (.86 * L); ft[1] = .004; n = f'{s}{i}'; R.bone('fem_' + n, 'body', b0, kn); R.bone('tib_' + n, 'fem_' + n, kn, an); R.bone('tar_' + n, 'tib_' + n, an, ft); legs.append(dict(a='fem_' + n, b='tib_' + n, c='tar_' + n, foot=np.round(ft, 4).tolist(), front=0))
            m = b0 + (kn - b0) * .45 + V(0, .018, 0); m2 = kn + (an - kn) * .5 + V(0, .022, 0) + d * .012; m3 = an + (ft - an) * .5 + d * .012
            c.path([b0 - d * .05 + V(0, -.01, 0), b0 + d * .02], [.040, .036], .025); c.path([b0, m, kn], [.036, .039, .028], .012); c.ball(kn, .0305, .012); c.path([kn, m2, an], [.0285, .0260, .0195], .010); c.ball(an, .0215, .008); c.path([an, m3, ft + V(0, .010, 0)], [.0185, .0150, .0105], .006)
    R.done(); c.ball((0, .435, .09), (.150, .088, .185), .03); c.ball((0, .470, .255), (.088, .068, .088), .035); c.ball((0, .505, .10), (.09, .035, .10), .04); c.cone((0, .45, -.05), (0, .47, -.14), .045, .040, .02); c.ball((0, .555, -.385), (.228, .200, .295), .02); c.ball((0, .60, -.27), (.16, .13, .16), .06); c.cone((0, .49, -.64), (0, .455, -.715), .045, .022, .03)
    for k in (1, -1):
        c.path([V(k * .040, .440, .325), V(k * .044, .385, .385), V(k * .046, .325, .400)], [.036, .038, .029], .008); c.path([V(k * .080, .430, .315), V(k * .13, .435, .47), V(k * .115, .33, .55), V(k * .10, .24, .57)], [.022, .019, .018, .012], .010); c.cone((k * .026, .482, -.665), (k * .032, .462, -.74), .016, .008, .01)
    c.noise(.0016, .025, 2); BL, BR, RU, PA = V(.020, .016, .014), V(.075, .048, .032), V(.20, .095, .045), V(.36, .27, .18); lg = [i for i, n in enumerate(R.names) if n[:3] in ('fem', 'tib', 'tar')]; ab = R.names.index('abdomen'); seg = {q: [i for i, n in enumerate(R.names) if n.startswith(q)] for q in ('fem', 'tib', 'tar')}; J = np.array([R.pos[i] for q in ('tib', 'tar') for i in seg[q]]); jt = cKDTree(J)
    def paint(P, N, W):
        x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]; L = W[:, lg].sum(1); A = W[:, ab]; n1 = fbm(P, .12, 3); col = np.tile(BR, (len(P), 1)); jd = jt.query(P)[0]; col = mix(col, BL, L * ss(.10, .16, jd + .01 * n1)); col = mix(col, RU, L * ss(.075, .045, jd + .008 * n1) * .8); col = mix(col, BL * 1.3, W[:, seg['tar']].sum(1) * .7)
        u = (z + .385) / .295; chev = np.abs(((u * 2.6 + x * 3.2) % 1) - .5) < (.17 - .3 * x); back = ss(.45, .8, N[:, 1]); col = mix(col, BL * 1.5, A * ss(-.2, .5, N[:, 1])); col = mix(col, PA, A * chev * ss(.15, .09, x + .012 * n1) * ss(.1, .5, N[:, 1]) * (np.abs(u + .1) < .85) * .85); col = mix(col, RU, A * ss(.12, .16, x) * ss(.6, .1, N[:, 1]) * .45); c0 = ss(.02, .10, z) * (1 - L) * (1 - A); col = mix(col, RU * .8, (1 - L) * (1 - A) * np.exp(-(x / .018) ** 2) * ss(.5, .8, N[:, 1]) * .8); col *= (1 + .18 * fbm(P, .04, 7))[:, None]
        ln = .016 * A + L * (.013 - .006 * W[:, seg['tar']].sum(1)) + .009 * (1 - A) * (1 - L); ln = ln * (1 + .25 * n1); F = np.tile(V(0, -.1, -1.), (len(P), 1)); r = unit(P * [1, 0, 1]); d = np.where(W[:, seg['fem']].sum(1)[:, None] > .5, r + [0, .8, 0], r * .6 + [0, -1, 0]); return col, np.maximum(ln, .003), mix(F, V(0, 0, 0), L) + d * L[:, None]
    b = Beast('spider', R); b.clay(c, (7600, 3200, 1100), paint, skip=('root',)); r = np.random.default_rng(4)
    for x, y, z, q in ((.022, .500, .335, .0165), (.052, .492, .315, .0110), (.028, .528, .312, .0095), (.066, .512, .285, .0085)):
        for k in (1, -1): b.add(blob((k * x, y, z), q, 12, 8), (.020, .003, .002), 'head', .04, glow=.10)
    for k, s in ((1, 'l'), (-1, 'r')): b.add(spike(V(k * .046, .325, .402), [V(k * .043, .270, .402), V(k * .030, .222, .372)], .0125, n=8, nu=8), (.035, .010, .008), 'fang_' + s, .18)
    for q in legs:                       # stiff bristles on the legs
        for bn, m in ((q['a'], 7), (q['b'], 9), (q['c'], 6)):
            i = R.names.index(bn); a, t = R.pos[i], R.tail[i]; d = unit(t - a)
            for _ in range(m): o = unit(np.cross(d, r.normal(size=3))); p = a + (t - a) * r.uniform(.12, .95) + o * .012; h = r.uniform(.028, .058); b.add(spike(p, [p + (o * .75 + d * .6) * h], .0017, .0004, 3, 3), (.03, .02, .015), bn, .5, (0,))
    b.info = dict(kind='spider', legs=legs, height=.80, head='head', mouth=[0, .34, .45], shells=[7, 3, 1], fur=.0036, eye='#ff3a20'); b.save()


if __name__ == '__main__':
    for n in sys.argv[1:] or ('wolf', 'spider'): globals()[n]()
