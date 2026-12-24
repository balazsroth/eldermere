"""UV space triangle rasteriser (numpy)."""
import numpy as np


def raster(uv, tris, h, w):
    """uv: (n,2) in pixels (x, y). Returns triangle id map (-1 empty) and barycentric (h,w,3)."""
    ids = np.full((h, w), -1, np.int32); bc = np.zeros((h, w, 3), np.float32)
    P = uv[tris]
    for k in range(len(tris)):
        a, b, c = P[k]; x0, y0 = np.floor(np.minimum(np.minimum(a, b), c) - .5).astype(int); x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c) + .5).astype(int)
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, w - 1), min(y1, h - 1)
        if x1 < x0 or y1 < y0: continue
        d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(d) < 1e-9: continue
        X = np.arange(x0, x1 + 1)[None] + .5; Y = np.arange(y0, y1 + 1)[:, None] + .5
        v = ((X - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (Y - a[1])) / d; u = ((b[0] - a[0]) * (Y - a[1]) - (X - a[0]) * (b[1] - a[1])) / d
        m = (v >= -.001) & (u >= -.001) & (u + v <= 1.001)
        if not m.any(): continue
        s = (slice(y0, y1 + 1), slice(x0, x1 + 1)); ids[s][m] = k; bc[s][m] = np.stack([1 - u - v, v, u], -1)[m]
    return ids, bc


def fill(a, mask):
    from scipy.ndimage import distance_transform_edt
    i = distance_transform_edt(~mask, return_distances=False, return_indices=True); return a[i[0], i[1]]
