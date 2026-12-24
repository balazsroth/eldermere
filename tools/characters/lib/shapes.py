"""Parametric grids for accessories, boots, hats and armour pieces (all (rows, cols, 3) in metres)."""
import numpy as np
from scipy.ndimage import gaussian_filter1d, gaussian_filter
import bpy  # makes mathutils importable
from mathutils.bvhtree import BVHTree
import garment as G
from garment import ray_out, circ, spline, frames, hull_radius, grid_normals, B
import texkit
from texkit import ss
from memo import memo


def bvh_of(body, grids, with_body=True):
    V, F, n = [], [], 0
    if with_body: V.append(body.torso_v); F += [tuple(map(int, f)) for f in body.f]; n = G.NB
    for P, closed in grids:
        a, b = P.shape[:2]; V.append(P.reshape(-1, 3))
        F += [(n + i * b + j, n + i * b + (j + 1) % b, n + (i + 1) * b + (j + 1) % b, n + (i + 1) * b + j) for i in range(a - 1) for j in range(b if closed else b - 1)]; n += a * b
    return BVHTree.FromPolygons([tuple(q) for q in np.concatenate(V)], F)


def ring_band(bvh, y, width, nu=128, nv=10, offset=.004, center=(0, 0, 0), smooth=3, a0=np.pi, a1=None, hull=True, slope=None):
    """Belt like band. y: height or function(theta). Column 0 at the back. a1: open band from a0 to a1."""
    th = circ(nu) if a1 is None else np.linspace(a0, a1, nu); D = np.stack([np.sin(th), np.zeros(nu), np.cos(th)], 1)
    yy = np.array([y(t) if callable(y) else y for t in th]); out = []
    ts = np.linspace(.5, -.5, nv); W = np.array([width(t) if callable(width) else width for t in th]); Rs = []
    for t in ts:
        R = np.array([ray_out(bvh, (center[0], yy[j] + t * W[j], center[2]), D[j]) for j in range(nu)])
        if hull and a1 is None: R = hull_radius(np.maximum(R, .03), th)
        Rs.append(gaussian_filter1d(R, smooth, mode='wrap' if a1 is None else 'nearest'))
    Rs = np.array(Rs); Rs = np.maximum(gaussian_filter1d(Rs, 2, axis=0, mode='nearest'), Rs - .004) + offset
    if slope is not None: Rs = Rs + slope * (-ts[:, None])
    return np.stack([np.stack([center[0] + D[:, 0] * Rs[i], yy + t * W, center[2] + D[:, 2] * Rs[i]], 1) for i, t in enumerate(ts)])


def tube(path, radius, nu=12, ref=(0, 1, 0), closed_path=False, flat=1., cap=False, twist=0.):
    """Sweeps a (possibly flattened) circle along a path. radius: number or array per point."""
    path = np.asarray(path, float); n = len(path)
    if closed_path:
        t = np.roll(path, -1, 0) - np.roll(path, 1, 0)
        if np.allclose(path[0], path[-1]): t[0] = t[-1] = path[1] - path[-2]
        t /= np.linalg.norm(t, axis=1, keepdims=True); r = np.broadcast_to(np.asarray(ref, float), path.shape); a = r - (r * t).sum(1, keepdims=True) * t; a /= np.linalg.norm(a, axis=1, keepdims=True); b = np.cross(t, a)
    else: t, a, b = frames(path, ref)
    R = np.broadcast_to(np.asarray(radius, float), (n,))[:, None, None]; th = np.arange(nu) / nu * 2 * np.pi; th = th[None] + np.linspace(0, twist, n)[:, None]
    P = path[:, None] + R * (np.cos(th)[..., None] * a[:, None] * flat + np.sin(th)[..., None] * b[:, None])
    if cap:
        P = np.concatenate([np.repeat(path[:1, None], nu, 1), P[:1] * .3 + path[:1, None] * .7 , P, P[-1:] * .3 + path[-1:, None] * .7, np.repeat(path[-1:, None], nu, 1)])
    return P


def lathe(profile, nu=24, sup=2., sx=1., sz=1., n=None):
    """Rotates (r, y) points; sup > 2 makes it boxier (superellipse). Rows go from the first point on."""
    p = np.asarray(profile, float)
    if n: q = np.linspace(0, len(p) - 1, n); p = np.stack([np.interp(q, np.arange(len(p)), p[:, 0]), np.interp(q, np.arange(len(p)), p[:, 1])], 1)
    th = np.arange(nu) / nu * 2 * np.pi; c, s = np.cos(th), np.sin(th); r = (np.abs(c) ** sup + np.abs(s) ** sup) ** (-1 / sup)
    return np.stack([np.stack([a * r * s * sx, np.full(nu, y), a * r * c * sz], 1) for a, y in p])


def place(P, pos, z, up=(0, 1, 0)):
    """Moves a local grid so its +Z points along z and +Y near up"""
    z = np.asarray(z, float); z = z / np.linalg.norm(z); x = np.cross(np.asarray(up, float), z); x /= np.linalg.norm(x); y = np.cross(z, x)
    return P @ np.stack([x, y, z]) + np.asarray(pos)


def at_surface(bvh, theta, y, center=(0, 0, 0), offset=0.):
    d = np.array([np.sin(theta), 0, np.cos(theta)]); r = ray_out(bvh, (center[0], y, center[2]), d); return np.array([center[0], y, center[2]]) + d * (r + offset), d


def pouch(w=.095, h=.11, d=.05, nu=48, nv=40):
    """Soft leather belt pouch"""
    t = np.linspace(0, 1, nv); y = h * (.5 - t); r = np.minimum(1, np.sin(np.clip(t, 0, 1) * np.pi) * 3.2) ** .5; bulge = .90 + .16 * np.sin(np.clip(t, 0, 1) ** 1.5 * np.pi)
    P = lathe(np.stack([r * bulge, y], 1), nu, 4.5); P[..., 0] *= w / 2; P[..., 2] *= d / 2 * (.72 + .5 * ss(0, .75, t))[:, None]; P[..., 2] -= P[..., 2].min(1, keepdims=True)                 # flat back against the belt, full belly at the bottom
    P[..., 1] += .10 * h * np.exp(-(P[..., 0] / (w * .34)) ** 2) * -(t[:, None] - .5) * .8; f = P[..., 2] / d; P[..., 2] += .0045 * ss(.3, .8, f) * (t < .46)[:, None]                          # flap lies on top
    return P


@memo
def boot(body, side, top=1.35, nu=48, rows=(30, 16, 22), offset=.006, sole=.014, cuff=0., toe=.012, calf_smooth=2.0):
    """Leather boot upper from the calf over the heel to the toe. Column 0 runs down the heel and along the sole."""
    s = '_' + side; J = body.J; bv = body.bvh(body.faces_of(G.LEG(side), .3)); W = body.W
    foot = W[:, [B['foot' + s], B['ball' + s]]].sum(1) > .5; F = body.v[:G.NB][foot]
    f = J['ball' + s] - J['foot' + s]; f[1] = 0; f /= np.linalg.norm(f); up = np.array([0, 1., 0]); sd = np.cross(up, f)
    A = J['foot' + s]; H = body.height / 1.8
    zt = ((F - A) @ f).max(); c_side = lambda z: np.interp(z, [-.05 * H, 0, .1 * H, zt], [((F[(np.abs((F - A) @ f - q) < .02 * H)] - A) @ sd).mean() for q in (-.04 * H, 0, .1 * H, zt - .02 * H)])
    # calf rows
    path = G.leg_path(body, side, top, 1.86, rows[0]); P1 = G.loft_path(bv, path, f, nu, offset, smooth=(2.5, calf_smooth), far=.3)
    col0 = P1[-1, 0]; piv = A + f * .062 * H + up * (path[-1][1] - A[1]) * .75; out = []
    phis = np.linspace(0, np.pi / 2, rows[1] + 1)[1:]
    def ring(o, q, reach):
        """o: point on the front/top edge, q: direction towards heel/sole"""
        c = o + q * reach * .5; th = np.arange(nu) / nu * 2 * np.pi; D = np.cos(th)[:, None] * q + np.sin(th)[:, None] * np.cross(np.cross(sd, q) * 0 + sd, q * 0 + 1) * 0
        D = np.cos(th)[:, None] * q[None] + np.sin(th)[:, None] * sd[None] * SGN
        R = np.array([ray_out(bv, c, d, .3) for d in D]); return c, D, R
    SGN = 1.
    # orientation check against the calf ring
    q0 = P1[-1].mean(0); e = P1[-1, nu // 4] - q0; SGN = 1. if e @ sd > 0 else -1.
    rings = []
    for ph in phis:
        q = -f * np.cos(ph) - up * np.sin(ph); reach = (.115 - .02 * np.sin(ph)) * H
        c, D, R = ring(piv + sd * c_side(0) * 0, q, reach); rings.append((c, D, R))
    zs = np.linspace((piv - A) @ f, zt - .004 * H, rows[2] + 1)[1:]
    for z in zs:
        # top of the foot at this z
        near = F[np.abs((F - A) @ f - z) < .012 * H]; topy = near[:, 1].max() if len(near) else .03 * H; sideoff = ((near - A) @ sd); mid = (sideoff.max() + sideoff.min()) / 2 if len(near) else 0
        c = A + f * z + sd * mid; c = np.array([c[0], topy * .5, c[2]]); th = np.arange(nu) / nu * 2 * np.pi; D = np.cos(th)[:, None] * (-up)[None] + np.sin(th)[:, None] * sd[None] * SGN
        R = np.array([ray_out(bv, c, d, .3) for d in D]); rings.append((c, D, R))
    Rm = []
    for c, D, R in rings:
        th = np.arange(nu) / nu * 2 * np.pi; R = np.where(R < .004, np.median(R), R); Rm.append(hull_radius(R, th))
    Rm = gaussian_filter1d(np.array(Rm), 1.4, axis=1, mode='wrap'); Rm = gaussian_filter1d(Rm, 1.2, axis=0, mode='nearest')
    P2 = np.array([c + D * (r + offset * 1.1)[:, None] for (c, D, _), r in zip(rings, Rm)])
    # rounded toe cap
    last = P2[-1]; ctr = last.mean(0); cap = [ctr + (last - ctr) * np.cos(a) + f * toe * 1.6 * H * np.sin(a) for a in np.linspace(0, np.pi / 2, 8)[1:]]
    P = np.concatenate([P1, P2, np.array(cap)]); P[..., 1] = np.maximum(P[..., 1], sole * .8)
    if cuff:
        k = np.exp(-np.linspace(0, 6, len(P1)))[:, None, None]; ax = path[:, None]; P[:len(P1)] += (P1 - ax) / np.linalg.norm(P1 - ax, axis=-1, keepdims=True) * k * cuff
    return G.resample_rows(gaussian_filter1d(P, .8, axis=0, mode='nearest'), sum(rows) + 8)


def boot_sole(P, nu=48, h=.014, heel=.010, welt=.0035):
    """Sole and heel under a boot grid"""
    q = P.reshape(-1, 3); low = q[q[:, 1] < .055]; c = np.array([(low[:, 0].max() + low[:, 0].min()) / 2, 0, (low[:, 2].max() + low[:, 2].min()) / 2]); th = np.arange(nu) / nu * 2 * np.pi
    ang = np.arctan2(low[:, 0] - c[0], low[:, 2] - c[2]); r = np.hypot(low[:, 0] - c[0], low[:, 2] - c[2]); R = np.zeros(nu)
    for j, t in enumerate(th):
        d = np.abs((ang - t + np.pi) % (2 * np.pi) - np.pi); m = d < .14; R[j] = r[m].max() if m.any() else 0
    R = gaussian_filter1d(np.where(R > 0, R, np.median(R)), 1.2, mode='wrap'); D = np.stack([np.sin(th), np.zeros(nu), np.cos(th)], 1); rows = []
    for dr, y in ((-.016, h + .004), (welt * .4, h + .003), (welt, h), (welt, .003), (welt * .3, 0), (-.03, 0), (-1, 0)): rows.append(c + D * np.maximum(R + dr, 0)[:, None] + [0, y, 0])
    return np.array(rows)


def horn(base, dirs, length, r0, n=60, nu=20, curl=1., ridges=.08, nr=16):
    """Curved horn. dirs: list of direction vectors sampled along the length"""
    d = spline(np.asarray(dirs, float), n); d /= np.linalg.norm(d, axis=1, keepdims=True); p = np.asarray(base) + np.concatenate([[np.zeros(3)], np.cumsum(d[:-1], 0)]) * length / n
    t = np.linspace(0, 1, n); r = r0 * (1 - t) ** .75 + .0008; r = r * (1 + ridges * np.sin(t * nr * 2 * np.pi) * (1 - t))
    return tube(p, r, nu, ref=(0, 0, 1))


def head_ring(body, y, nu, offset=.0, smooth=3, hull=True):
    """Outline of the skull (with ears) at a height, around the head centre"""
    J = body.J; c = np.array([0, y, J['head'][2] + .012]); bv = body.bvh(body.faces_of(['head'], .5)); th = circ(nu); D = np.stack([np.sin(th), np.zeros(nu), np.cos(th)], 1)
    R = np.array([ray_out(bv, c, d, .4) for d in D]); R = hull_radius(R, th) if hull else R
    return c, D, gaussian_filter1d(R, smooth, mode='wrap') + offset


def skull_top(body): return body.v[:G.NB][body.W[:, B['head']] > .5][:, 1].max()


def eye_y(body):
    import mh; return mh.joint(body.v, 'joint-l-eye')[1]
