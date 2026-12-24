"""Skin texture sets: albedo, normal, ARM (ao, roughness, subsurface) and a mask (scalp, lips, stubble).
Sources: MakeHuman system skins and Mindfront skins (CC0). Everything below the collar is painted as linen."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), 'lib'))
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter as gf, map_coordinates
import mh, races, skinuv, raster, texkit
from texkit import ss, fbm
S = skinuv.S; OUT = os.path.join(os.path.dirname(__file__), '../../public/assets/characters/skin')
SY = mh.PACKS + '/system/skins/'
SETS = {'m_young': ('m', SY + 'young_caucasian_male/young_lightskinned_male_diffuse.png'), 'm_mid': ('m', SY + 'middleage_caucasian_male/middleage_lightskinned_male_diffuse.png'), 'm_old': ('m', SY + 'old_caucasian_male/old_lightskinned_male_diffuse.png'),
        'f_young': ('f', SY + 'young_caucasian_female/young_lightskinned_female_diffuse.png'), 'f_mid': ('f', SY + 'middleage_caucasian_female/middleage_lightskinned_female_diffuse.png'), 'f_old': ('f', SY + 'old_caucasian_female/old_lightskinned_female_diffuse.png'),
        'orc': ('m', SY + 'middleage_caucasian_male/middleage_lightskinned_male_diffuse.png')}


def vertex_ao(v, rays=72, dist=.10):
    import bpy; from mathutils import Vector; from mathutils.bvhtree import BVHTree
    f = mh.base()['faces']; p = v[:13380]; n = mh.vnormals(p, f); bv = BVHTree.FromPolygons([tuple(q) for q in p], [tuple(map(int, q)) for q in f]); r = np.random.default_rng(2); d = r.normal(size=(rays, 3)); d /= np.linalg.norm(d, axis=1, keepdims=True); out = np.ones(len(p))
    for i in np.nonzero(races.weights()[:13380, [races.BONES.index('head'), races.BONES.index('neck_01')] + [k for k, b in enumerate(races.BONES) if b.split('_')[0] in ('hand', 'thumb', 'index', 'middle', 'ring', 'pinky')]].sum(1) > .2)[0]:
        q = d + n[i] * 1.03; q /= np.linalg.norm(q, axis=1, keepdims=True); o = Vector(p[i] + n[i] * .0015); h = 0
        for k in q:
            t = bv.ray_cast(o, Vector(k), dist)
            if t[0] is not None: h += 1 - t[3] / dist * .7
        out[i] = 1 - h / rays
    return out


def scalp_field():
    """Per vertex scalp coverage with a natural hairline (base mesh, decimetres)"""
    v = mh.base()['v'][:13380]; e = mh.joint(mh.base()['v'], 'joint-l-eye'); W = races.weights()[:13380]; y = v[:, 1] - e[1]; z = v[:, 2] - e[2]; x = np.abs(v[:, 0])
    front = .74 - .10 * ss(.25, .6, x) + .06 * ss(0, .12, x) * (1 - ss(.12, .3, x))                 # height of the hairline above the eyes at the front
    line = np.where(z > -.55, front - ss(-.05, -.6, z) * (.62), np.interp(z, [-2.2, -1.25, -.95, -.55], [-1.05, -.95, -.25, .12]))
    k = ss(-.07, .09, y - line); ear = races.ear_mask()[0][:13380] + races.ear_mask()[1][:13380]; return k * (1 - ss(.1, .5, ear)) * (W[:, races.BONES.index('head')] > .1)


def stubble_field():
    v = mh.base()['v'][:13380]; e = mh.joint(mh.base()['v'], 'joint-l-eye'); y = v[:, 1] - e[1]; x = np.abs(v[:, 0]); z = v[:, 2] - e[2]
    cheek = -.62 - .42 * ss(.55, .15, x); side = np.interp(z, [-.95, -.7, -.3, .4], [-9, 0, -.25, -.62]); top = np.where(z > -.15, cheek, np.maximum(side, cheek))
    k = ss(.05, -.10, y - top) * ss(-2.05, -1.65, y) * ss(-1.0, -.72, z); lip = races.uv_mask('lips')[:13380]; return k * (1 - ss(.1, .4, lip))


def main(which=None):
    os.makedirs(OUT, exist_ok=True); ids, bc, tv, tu = skinuv.maps(); ok = ids >= 0; uv = mh.base()['vt']; q = (uv[tu[ids[ok]]] * bc[ok][..., None]).sum(1)
    b = mh.base(); fields = {k: skinuv.bake_vertex(f) for k, f in dict(cloth=skinuv.cloth_field(), scalp=scalp_field(), stubble=stubble_field(), lips=races.uv_mask('lips')[:13380], ears=(races.ear_mask()[0] + races.ear_mask()[1])[:13380], lids=races.uv_mask('eyelids')[:13380], nails=races.uv_mask('fingernails')[:13380], face=races.face_mask()[:13380]).items()}
    isl = np.full((S, S), -1); isl[ok] = skinuv.islands()[tu[ids[ok], 0]]; head = isl == 0; hand = np.isin(isl, (4, 7)); mouth = np.isin(isl, (1, 3, 6))
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32); r = np.random.default_rng(7); aos = {}
    # pores: sparse dents of varying size
    def pores(density, rad, seed):
        n = np.zeros((S, S), np.float32); g = np.random.default_rng(seed); k = int(S * S * density); n[g.integers(0, S, k), g.integers(0, S, k)] = g.uniform(.4, 1, k); a = gf(n, rad, mode='wrap'); return a / a.std()
    P1 = pores(.012, 1.5, 1); P2 = pores(.004, 2.4, 2); fine = gf(r.normal(size=(S, S)).astype(np.float32), 1.0, mode='wrap'); fine /= fine.std()
    dots = np.zeros((S, S), np.float32); k = int(S * S * .02); dots[r.integers(0, S, k), r.integers(0, S, k)] = 1; dots = np.clip(gf(dots, .8, mode='wrap') * 5.5, 0, 1)
    for name, (sex, src) in SETS.items():
        if which and name not in which: continue
        im = np.asarray(Image.open(src).convert('RGB'), np.float32) / 255; h, w = im.shape[:2]; c = np.stack([(1 - q[:, 1]) * h - .5, q[:, 0] * w - .5])
        col = np.zeros((S, S, 3), np.float32); col[ok] = np.stack([map_coordinates(im[..., k], c, order=3, mode='nearest') for k in range(3)], -1); col = np.clip(raster.fill(col, ok), 0, 1)
        lum = col @ np.array([.3, .59, .11], np.float32)
        if sex not in aos: aos[sex] = np.clip(raster.fill(skinuv.bake_vertex(vertex_ao(races.build('human', sex))), ok), 0, 1)
        ao = aos[sex]; age = {'young': .35, 'mid': .8, 'old': 1.25}.get(name.split('_')[-1], 1.0); orc = name == 'orc'
        soft = ss(.05, .4, fields['lips']) + ss(.3, .8, fields['lids']) * .7; pm = np.clip(1 - soft, 0, 1)
        # relief from the photographed detail (dark = deep) plus synthetic pores
        hp = (gf(lum, 1.2) - gf(lum, 9)) * head + (gf(lum, .8) - gf(lum, 6)) * ~head
        hgt = hp * (9. if name != 'm_young' else 7.) * age * (1 - .7 * fields['scalp']) - (P1 * .035 + P2 * .05) * pm * head * (.8 + .5 * (age > .5)) + fine * .010
        hgt += .10 * np.sin(xx * .75 + 3 * fbm((S, S), 1, 60, 2, 'lip')) * ss(.2, .7, fields['lips']) * .5
        mot = fbm((S, S), 1, 220, 5, name); mot2 = fbm((S, S), 1, 60, 4, name + 'b')
        if orc:
            g = lum[..., None] / max(lum[head].mean(), .1); t = ss(-1.2, 1.2, mot)[..., None]; skin = np.array([.345, .385, .265]) * (1 - t) + np.array([.42, .41, .325]) * t
            redness = np.clip((col[..., 0] - col[..., 1]) - (col[..., 0] - col[..., 1])[head].mean(), -.1, .3)[..., None]; col = skin * (.25 + .75 * g ** 1.7) + redness * np.array([.75, .10, .12]); spots = ss(.7, 2.3, mot2)[..., None]; col = col * (1 - .26 * spots); col *= (1 - .012 * P1 * pm)[..., None]
            warts = pores(.00018, 7, 9); wk = np.clip(warts - 2.2, 0, 5); hgt += wk * .22 * pm; col *= (1 - .04 * np.clip(wk, 0, 3))[..., None]
            for (x0, y0), (x1, y1), wd in (((.545, .16), (.60, .30), 9), ((.40, .33), (.455, .29), 7), ((.62, .40), (.655, .50), 6), ((.47, .08), (.50, .02), 6)):      # old scars
                a = np.array([x0 * S, y0 * S]); d = np.array([x1 * S, y1 * S]) - a; L = np.linalg.norm(d); d /= L; s = (xx - a[0]) * d[0] + (yy - a[1]) * d[1]; e = np.abs((xx - a[0]) * -d[1] + (yy - a[1]) * d[0] + 7 * np.sin(s / 31)); m = np.exp(-(e / wd) ** 2) * ss(-12, 25, s) * (1 - ss(L - 25, L + 12, s)); hgt += -.35 * m + .35 * np.exp(-((e - wd * 1.7) / (wd * .6)) ** 2) * ss(-12, 25, s) * (1 - ss(L - 25, L + 12, s)); col = col * (1 - .5 * m[..., None]) + np.array([.52, .42, .36]) * .5 * m[..., None]
            col = np.clip(col, 0, 1)
        else:
            col *= (1 + .010 * mot + .008 * mot2 - .005 * P1 * pm * head)[..., None]; col[..., 0] *= 1 + .012 * mot2
            if name == 'f_mid' or name == 'm_mid':       # age spots and thin broken veins on the cheeks
                sp = ss(1.5, 2.1, fbm((S, S), 1, 26, 2, 'sp' + name)) * head; col *= (1 - .10 * sp)[..., None]
        rough = .56 - .10 * ss(.2, .9, fields['face']) * (1 - np.clip(P1 * .1, -.3, .6)) + .05 * mot2 * .5 + .09 * (age > .5); rough = np.where(fields['lips'] > .3, .36, rough); rough = np.where(fields['nails'] > .5, .32, rough)
        sss_ = .45 + .5 * ss(.2, .8, fields['ears']) + .25 * hand; sss_[~head & ~hand] = .35; tex_px = np.where(head, .00016, .00022)
        # linen underclothes
        cf = raster.fill(fields['cloth'], ok) * .1; lin = texkit.Canvas(S, S, S * .0009, S * .0009, 'linen'); lin.fill('Fabric045', tint=(.70, .655, .56), scale=.6, bump=.8); lin.lift(.0014 * lin.noise(.05, 4, 'fold')); lin.shade(1 + .08 * lin.noise(.12, 4, 'v'))
        edge = np.abs(cf) + (cf < 0) * 9; lin.seam(edge, .022, .001, .0022); lin.shade(.8, np.exp(-(edge / .004) ** 2)); k = ss(-.001, .001, cf) * (isl == 2)
        gy, gx = np.gradient(gf(hgt, .6)); n = np.stack([-gx * 4.2, gy * 4.2, np.ones_like(gx)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True); ln = lin.normal(); K = k[..., None]
        n = n * (1 - K) + ln * K; n /= np.linalg.norm(n, axis=-1, keepdims=True); col = col * (1 - K) + lin.col * K; rough = rough * (1 - k) + .92 * k; sss_ = sss_ * (1 - k)
        cav = np.clip(1 + hp * 6 * head, .55, 1.); aof = np.clip((.12 + ao * .95) * cav, 0, 1); col[mouth] = np.array([.30, .10, .10]) * (.5 + lum[mouth][..., None] * .6)
        sv = lambda a, nme, q_: Image.fromarray((np.clip(raster.fill(a.astype(np.float32), ok), 0, 1) * 255 + .5).astype(np.uint8)).save(f'{OUT}/{name}_{nme}.webp', quality=q_, method=6)
        sv(col, 'albedo', 90); sv(n * .5 + .5, 'normal', 88); sv(np.stack([aof, rough, sss_], -1), 'arm', 86)
        if name in ('m_young', 'f_young'):
            jag = fbm((S, S), 1, 14, 3, 'hl', aniso=(2.2, 1)) * .22; sc = ss(.2, .8, raster.fill(fields['scalp'], ok) + jag * (raster.fill(fields['scalp'], ok) > .02) * 1.) * head; st = raster.fill(fields['stubble'], ok) * head * dots
            Image.fromarray((np.clip(raster.fill(np.stack([sc, raster.fill(fields['lips'], ok), st], -1).astype(np.float32), ok), 0, 1) * 255).astype(np.uint8)).save(f'{OUT}/{sex}_mask.webp', quality=88, method=6)
        print(name, [os.path.getsize(f'{OUT}/{name}_{x}.webp') // 1024 for x in ('albedo', 'normal', 'arm')], flush=True)


if __name__ == '__main__': main(sys.argv[1:])
