"""Eye atlas (512 px): sclera from the MakeHuman eye photo (CC0) in the upper left quarter, neutral iris fibres in the upper right."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), 'lib'))
import numpy as np, mh
from PIL import Image
from scipy.ndimage import map_coordinates, gaussian_filter
OUT = os.path.join(os.path.dirname(__file__), '../../public/assets/characters/skin/eye.webp')
im = np.asarray(Image.open(mh.PACKS + '/system/eyes/materials/grey_eye.png').convert('RGB'), float) / 255; h, w = im.shape[:2]
lum = im.mean(-1); sub = gaussian_filter((lum < .35).astype(float)[:, w // 2:], 6); yy, xx = np.nonzero(sub > .5); cy, cx = yy.mean(), xx.mean() + w // 2; ri = np.sqrt((sub > .5).sum() / np.pi)
# iris radius from the radial luminance profile
r = np.arange(0, w * .3); th = np.linspace(0, 2 * np.pi, 360, endpoint=False); prof = np.array([map_coordinates(lum, [cy + q * np.sin(th), cx + q * np.cos(th)], order=1).mean() for q in r]); g = np.gradient(gaussian_filter(prof, 3)); lo = int(ri * .8); R = lo + int(g[lo:int(w * .2)].argmax())
N = 256; y, x = (np.mgrid[0:N, 0:N] + .5) / N - .5; e = np.hypot(x, y); s = R / .128 * 1.0; S = np.zeros((N, N, 3)); ex, ey = x / .96, y / .96; q = np.hypot(ex, ey); lim = np.minimum(1, .30 / np.maximum(q, 1e-6)); q2 = np.maximum(q, .150); f = np.where(q < .150, .150 / np.maximum(q, 1e-6), lim)
for k in range(3): S[..., k] = map_coordinates(im[..., k], [cy + ey * f * s, cx + ex * f * s], order=1, mode='nearest')
S = S / S[(q > .15) & (q < .25)].mean() * .86; S = np.where((q < .150)[..., None], S[(q > .15) & (q < .17)].mean(0), S); S *= (1 - .35 * np.clip((q - .2) / .2, 0, 1))[..., None] * np.array([1, .985, .97])
I = np.zeros((N, N, 3)); i = map_coordinates(lum, [cy + y / .47 * R * .96, cx + x / .47 * R * .96], order=3); m = (e < .47) & (e > .19); base = np.array([i[(np.abs(e - t) < .01)].mean() for t in np.linspace(0, .5, 40)]); i = i / np.interp(e, np.linspace(0, .5, 40), base); i = np.clip(.5 * np.clip(i, 0, 4) ** 1.6, 0, 1); I[:] = i[..., None]
o = np.zeros((512, 512, 3)); o[:N, :N] = np.clip(S, 0, 1); o[:N, N:] = I; Image.fromarray((o * 255).astype(np.uint8)).save(OUT, quality=92, method=6); print('iris radius', R, 'of', w)
