"""Perspective crops from CC0 panoramas (Poly Haven) for the gallery only; never shipped with the game."""
import sys, numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates
Image.MAX_IMAGE_PIXELS = None
src, out = sys.argv[1], sys.argv[2]
def crop(name, yaw, pitch, fov, dst, exposure=1.0, tint=(1, 1, 1), sat=1.0, gamma=1.0, W=2560, H=1440):
    im = np.asarray(Image.open(f'{src}/{name}.jpg').convert('RGB'), np.float32) / 255
    h, w, _ = im.shape
    f = .5 * W / np.tan(np.radians(fov) / 2)
    x, y = np.meshgrid(np.arange(W) - W / 2, H / 2 - np.arange(H))
    d = np.stack([x, y, np.full_like(x, f, dtype=float)], -1); d /= np.linalg.norm(d, axis=-1, keepdims=True)
    p = np.radians(pitch); c, s = np.cos(p), np.sin(p)
    dy = d[..., 1] * c + d[..., 2] * s; dz = -d[..., 1] * s + d[..., 2] * c
    lon = np.arctan2(d[..., 0], dz) + np.radians(yaw); lat = np.arcsin(np.clip(dy, -1, 1))
    u = (lon / (2 * np.pi) + .5) % 1 * (w - 1); v = (.5 - lat / np.pi) * (h - 1)
    o = np.stack([map_coordinates(im[..., i], [v, u], order=1) for i in range(3)], -1)
    l = o.mean(-1, keepdims=True); o = l + (o - l) * sat
    o = np.clip(o * exposure * np.array(tint), 0, 1) ** gamma
    Image.fromarray((o * 255).astype('uint8')).save(f'{out}/{dst}.webp', quality=82)
crop('lakeside_dawn', 5, 2, 82, 'dawn', .82, (.86, 1, 1.02), .8, 1.15)
crop('lakeside_night', 20, 3, 85, 'night', .62, (.7, 1.0, 1.12), .62, 1.25)
crop('misty_pines', 10, 0, 80, 'forest', .92, (.95, 1, .98), .7, 1.1)
crop('lakeside_dawn', -100, -6, 60, 'shore', .5, (.8, 1, 1.02), .5, 1.2)
