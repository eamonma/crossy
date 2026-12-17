"""Look prototype only. Small porcelain animals that stand on the Glaze reveal's board tiles: the hedgehog
(the last square), the greyhound (a run), the cat tipping a teacup (wrote over solved squares) and the bows'
bird. One hand for all four: every figure is a few smooth, swollen parts (spheres, eggs and tapered rods)
joined with a soft fillet, cut flat where it meets the tile, no part thinner than about a twentieth of a
square. The eyes are ink dots fired under the glaze, so they are there in bisque and glazed alike.

The tiles are the kiln's own (apps/web/src/demo/reveal/kiln/tile.py): the same rounded square, bisque,
satin glaze, key, world and orthographic camera straight down. The board is seen from straight above, so
each figure is hinged up toward the camera at the back of its feet (HINGE degrees): from above it reads as
the animal seen from the front, 90 - HINGE degrees up, standing on a board that is still flat. Its shadow
on the board is the upright figure's, cast by an unseen copy, so it falls as a standing thing's would.

Runs inside Blender 5.3 (Cycles, OptiX GPU). render.sh runs every shot; post.py composites and sizes them.
  blender -b --factory-startup --python-exit-code 1 -P figures.py -- --scene iso|board|lineup \
      --animal hedgehog|greyhound|cat|bird[,..] --finish bisque|teal|poppy|ochre|gold[,..] --out OUT.png
"""
import argparse, math, sys
import bpy, bmesh
import numpy as np
from mathutils import Matrix, Vector

ap = argparse.ArgumentParser()
ap.add_argument("--scene", default="iso", choices=["iso", "board", "lineup"])
ap.add_argument("--animal", default="hedgehog")
ap.add_argument("--finish", default="bisque")
ap.add_argument("--other", default="teal", help="board: an earlier title's tiles, in another colour")
ap.add_argument("--palette", default="dark", choices=["dark", "light"],
                help="the identity colours' dark-ground (night board) or light-ground variants")
ap.add_argument("--hinge", type=float, default=55.0, help="degrees the figure leans toward the camera")
ap.add_argument("--px", type=int, default=300, help="pixels per board square")
ap.add_argument("--samples", type=int, default=256)
ap.add_argument("--res", type=float, default=0.006, help="figure mesh voxel, in squares")
ap.add_argument("--out", required=True)
A = ap.parse_args(sys.argv[sys.argv.index("--") + 1:])

# ---- the kiln's tile, unchanged (kiln/tile.py) -------------------------------------------------------
HALF, RC, RB, T, CROWN = 0.47, 0.11, 0.085, 0.075, 0.01
TOP = 2 * T + CROWN          # the tile's face, resting on the board: where a figure stands
BISQUE = "#E9E2D4"
INK = "#17161A"
# The room palette the reveal's rooms use (apps/web/src/ui/identityRoster.ts): teal, poppy and ochre, the
# amber that sits close to gold. Dark-ground variants for the night board, light-ground for a light one.
GLAZE = {"dark": {"teal": "#3BC7B4", "poppy": "#FF7A50", "ochre": "#E0A93E"},
         "light": {"teal": "#17917F", "poppy": "#DE5722", "ochre": "#C98A1B"}}[A.palette]
GOLD = "#D9A43A"             # Crosstopher's gold: only for the "never this" comparison

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene


def lin(h):
    c = [int(h.lstrip("#")[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def tile_sdf(X):
    qx = np.abs(X[..., 0]) - (HALF - RC); qy = np.abs(X[..., 1]) - (HALF - RC)
    d2 = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - RC
    u = d2 + RB; v = np.abs(X[..., 2]) - (T - RB)
    return np.hypot(np.maximum(u, 0), np.maximum(v, 0)) + np.minimum(np.maximum(u, v), 0) - RB


def tile_mesh(name, N=96):
    t = np.linspace(-1, 1, N + 1)
    t = 0.55 * t + 0.45 * np.sin(t * math.pi / 2)
    U, V = np.meshgrid(t, t, indexing="xy")
    one = np.ones_like(U)
    verts, faces, n1 = [], [], N + 1
    for axis in range(3):
        for s in (-1, 1):
            Q = [np.stack([s * one, U, V], -1), np.stack([U, s * one, V], -1), np.stack([U, V, s * one], -1)][axis]
            Q = Q * np.array([HALF, HALF, T])
            lo = np.zeros(U.shape); hi = np.full(U.shape, 4.0)
            for _ in range(50):
                mid = (lo + hi) / 2
                f = tile_sdf(Q * mid[..., None])
                hi = np.where(f > 0, mid, hi); lo = np.where(f > 0, lo, mid)
            X = Q * ((lo + hi) / 2)[..., None]
            top = np.clip(X[..., 2] / T, 0, 1) ** 2
            X[..., 2] += CROWN * top * np.clip(1 - (X[..., 0] / HALF) ** 2, 0, 1) * np.clip(1 - (X[..., 1] / HALF) ** 2, 0, 1)
            base = len(verts)
            verts.extend(map(tuple, X.reshape(-1, 3).tolist()))
            for j in range(N):
                for i in range(N):
                    k = base + j * n1 + i
                    faces.append((k, k + 1, k + n1 + 1, k + n1))
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    return me


# ---- the figures' one hand: signed distances in squares ------------------------------------------------
def V3(v): return np.asarray(v, dtype=np.float64)
def length(v): return np.sqrt((v * v).sum(-1))
def sphere(p, c, r): return length(p - V3(c)) - r


def egg(p, c, rad):
    q = p - V3(c); r = V3(rad)
    k0 = length(q / r); k1 = length(q / (r * r))
    return k0 * (k0 - 1) / np.maximum(k1, 1e-9)


def rod(p, a, b, r1, r2):
    """A rod from a to b whose radius tapers from r1 to r2, rounded at both ends (a round cone)."""
    a = V3(a); b = V3(b); ba = b - a; l2 = ba @ ba; rr = r1 - r2; a2 = l2 - rr * rr; il2 = 1 / l2
    pa = p - a; y = pa @ ba; z = y - l2
    w = pa * l2 - y[..., None] * ba
    x2 = (w * w).sum(-1); y2 = y * y * l2; z2 = z * z * l2
    k = np.sign(rr) * rr * rr * x2
    d_b = np.sqrt(x2 + z2) * il2 - r2
    d_a = np.sqrt(x2 + y2) * il2 - r1
    d_m = (np.sqrt(np.maximum(x2 * a2 * il2, 0)) + y * rr) * il2 - r1
    return np.where(np.sign(z) * a2 * z2 > k, d_b, np.where(np.sign(y) * a2 * y2 < k, d_a, d_m))


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def smax(a, b, k): return -smin(-a, -b, k)


def union(ds, k):
    d = ds[0]
    for e in ds[1:]: d = smin(d, e, k)
    return d


def ground(p, d):
    """Every figure is cut flat where it stands, with a small round on the cut."""
    return smax(d, -p[..., 2], 0.012)


K = 0.045  # the fillet between parts: one value for the whole set


def hedgehog(p):
    c = (0, 0, 0.27); R = 0.25
    body = sphere(p, c, R)
    face = rod(p, (0, -0.12, 0.22), (0, -0.30, 0.15), 0.10, 0.035)
    feet = np.minimum(sphere(p, (-0.09, -0.17, 0.045), 0.05), sphere(p, (0.09, -0.17, 0.045), 0.05))
    d = union([body, face, feet], K)
    # Quills: soft cones on a Fibonacci sphere, swept back, everywhere but the tucked face and the belly.
    n = 170; i = np.arange(n) + 0.5
    phi = np.arccos(1 - 2 * i / n); th = math.pi * (1 + 5 ** 0.5) * i
    dirs = np.stack([np.cos(th) * np.sin(phi), np.sin(th) * np.sin(phi), np.cos(phi)], -1)
    fdir = np.array([0, -1, -0.35]); fdir /= np.linalg.norm(fdir)
    q = None
    for dv in dirs:
        if dv @ fdir > 0.25 or dv[2] < -0.45: continue
        sw = dv + np.array([0, 0.55, 0.2]); sw /= np.linalg.norm(sw)
        a = V3(c) + dv * (R - 0.03); b = V3(c) + dv * R + sw * 0.05
        e = rod(p, a, b, 0.045, 0.026)
        q = e if q is None else np.minimum(q, e)
    d = smin(d, q, 0.022)
    eyes = [((-0.075, -0.235, 0.265), 0.026), ((0.075, -0.235, 0.265), 0.026), ((0, -0.31, 0.15), 0.03)]
    return ground(p, d), eyes, ((-0.4, 0.4), (-0.42, 0.4), (-0.02, 0.62))


def greyhound(p):
    parts = [
        egg(p, (0.10, 0, 0.30), (0.16, 0.11, 0.15)),                  # the deep chest
        rod(p, (0.04, 0, 0.32), (-0.16, 0, 0.35), 0.09, 0.06),        # the tucked waist, rising to the hips
        sphere(p, (-0.19, 0, 0.345), 0.075),                          # the hips
        rod(p, (0.17, 0, 0.37), (0.27, 0, 0.48), 0.066, 0.05),        # the neck, long
        rod(p, (0.28, 0, 0.50), (0.44, 0, 0.45), 0.06, 0.028),        # the head, all muzzle
        rod(p, (0.27, 0, 0.54), (0.19, 0, 0.555), 0.032, 0.024),      # the folded ears, as one
        rod(p, (0.14, 0, 0.25), (0.41, 0, 0.18), 0.054, 0.038),       # the forelegs, reaching together
        rod(p, (-0.19, 0, 0.30), (-0.31, 0, 0.15), 0.07, 0.042),      # the hind legs, driving
        rod(p, (-0.31, 0, 0.15), (-0.37, 0, 0.038), 0.042, 0.038),    #   down to the one paw on the tile
        rod(p, (-0.24, 0, 0.38), (-0.35, 0, 0.42), 0.034, 0.028),     # the tail, up and away from the legs
        rod(p, (-0.35, 0, 0.42), (-0.45, 0, 0.40), 0.028, 0.025),
    ]
    d = union(parts, 0.04)
    eyes = [((0.335, -0.05, 0.51), 0.02), ((0.335, 0.05, 0.51), 0.02)]
    return ground(p, d), eyes, ((-0.52, 0.5), (-0.14, 0.14), (-0.02, 0.6))


def cup(p):
    """A teacup tipping over the tile's edge: a bowl with a rolled rim and a loop handle, pivoting on its foot."""
    piv = np.array([0.34 + 0.066, -0.10, 0.0]); ang = math.radians(-24)
    ca, sa = math.cos(ang), math.sin(ang)
    q = p - piv
    # rotate world into the cup's frame (about y)
    lx = ca * q[..., 0] + sa * q[..., 2]; lz = -sa * q[..., 0] + ca * q[..., 2]; ly = q[..., 1]
    lx = lx + 0.066
    r = np.hypot(lx, ly); z = lz + 0.02
    # the bowl's profile: an arc of a circle, from the axis under the bowl up to the rim, thickened
    cz, R, tw = 0.12, 0.105, 0.016
    top = math.asin((0.172 - cz) / R)
    angle = np.arctan2(z - cz, r)
    on = angle <= top
    rim = np.array([R * math.cos(top), cz + R * math.sin(top)])
    d_arc = np.where(on, np.abs(np.hypot(r, z - cz) - R), np.hypot(r - rim[0], z - rim[1]))
    bowl = d_arc - tw
    bowl = smax(bowl, -(z - 0.026), 0.008)                            # the foot, flat
    # the handle: a loop on the far side from the cat, kept out of the bowl
    hx = np.hypot(np.hypot(lx - 0.125, z - 0.115) - 0.045, ly) - 0.019
    hx = smax(hx, -(np.hypot(r, z - cz) - R), 0.006)
    return np.minimum(bowl, hx), piv, ang


def cat(p):
    parts = [
        rod(p, (-0.04, 0.04, 0.15), (-0.01, -0.01, 0.36), 0.16, 0.105),   # the sitting body, a pear
        egg(p, (0.0, -0.04, 0.52), (0.135, 0.12, 0.115)),               # the head
        rod(p, (-0.07, -0.03, 0.58), (-0.10, -0.02, 0.69), 0.045, 0.016),  # ears
        rod(p, (0.07, -0.03, 0.58), (0.10, -0.02, 0.69), 0.045, 0.016),
        rod(p, (-0.06, -0.10, 0.24), (-0.07, -0.15, 0.032), 0.045, 0.034),  # the paw that stays down
        rod(p, (-0.14, 0.12, 0.04), (-0.21, -0.04, 0.035), 0.042, 0.04),  # the tail, round the base
        rod(p, (-0.21, -0.04, 0.035), (-0.13, -0.18, 0.035), 0.04, 0.034),
    ]
    d = union(parts, K)
    c, piv, ang = cup(p)
    # the paw out, resting on the near rim of the cup: teasing, and the cup never falls
    rim_local = np.array([-0.066 - 0.095, 0.0, 0.172 - 0.02])  # near rim, in the cup's frame before the foot shift
    lx, lz = rim_local[0], rim_local[2]
    ca, sa = math.cos(ang), math.sin(ang)
    wx = ca * lx - sa * lz + piv[0]; wz = sa * lx + ca * lz
    paw_end = (wx - 0.012, piv[1] + 0.0, wz + 0.03)
    paw = rod(p, (0.06, -0.07, 0.30), paw_end, 0.046, 0.036)
    d = smin(d, paw, K)
    eyes = [((-0.045, -0.155, 0.54), 0.022), ((0.055, -0.152, 0.54), 0.022)]
    return ground(p, np.minimum(d, c)), eyes, ((-0.32, 0.62), (-0.3, 0.22), (-0.02, 0.75))


def bird(p):
    parts = [
        rod(p, (0.05, 0, 0.33), (-0.15, 0, 0.38), 0.14, 0.065),        # the round body, tapering back
        rod(p, (-0.15, 0, 0.38), (-0.29, 0, 0.50), 0.06, 0.03),        # the tail, cocked up
        sphere(p, (0.14, 0, 0.47), 0.09),                              # the head, no neck
        rod(p, (0.21, 0, 0.48), (0.30, 0, 0.465), 0.035, 0.014),       # the beak
        rod(p, (0.01, -0.055, 0.22), (0.03, -0.055, 0.03), 0.032, 0.03),  # stout legs
        rod(p, (0.01, 0.055, 0.22), (0.03, 0.055, 0.03), 0.032, 0.03),
        egg(p, (0.06, -0.055, 0.02), (0.065, 0.034, 0.03)),            # feet
        egg(p, (0.06, 0.055, 0.02), (0.065, 0.034, 0.03)),
    ]
    d = union(parts, 0.05)
    eyes = [((0.19, -0.072, 0.5), 0.02), ((0.19, 0.072, 0.5), 0.02)]
    return ground(p, d), eyes, ((-0.38, 0.36), (-0.2, 0.2), (-0.02, 0.6))


FIG = {"hedgehog": hedgehog, "greyhound": greyhound, "cat": cat, "bird": bird}
# Each turned a little toward the camera, which sits in front of the figure (-y).
YAW = {"hedgehog": 18, "greyhound": -12, "cat": -12, "bird": -32}
# One footprint for the set: each figure is sized so that, seen from above, it fills the same box.
SPAN = 0.88


# ---- surface nets: a smooth quad mesh from the distance field ------------------------------------------
def sdf_only(name):
    f = FIG[name]
    return lambda P: f(P)[0]


SCALE = 1.25  # the whole set, so a figure's footprint fills most of its square


def build(name, h):
    f0 = FIG[name]

    def fn(P):
        d, eyes, bounds = f0(P / SCALE)
        return d * SCALE, [(tuple(np.multiply(a, SCALE)), r * SCALE) for a, r in eyes], \
            tuple((lo * SCALE, hi * SCALE) for lo, hi in bounds)
    _, eyes, bounds = fn(np.zeros((1, 3)))
    axes = [np.arange(lo, hi + h, h) for lo, hi in bounds]
    G = np.stack(np.meshgrid(*axes, indexing="ij"), -1)
    F = fn(G.reshape(-1, 3))[0].reshape(G.shape[:3])
    nx, ny, nz = F.shape
    inside = F < 0
    corners = [(i, j, k) for k in (0, 1) for j in (0, 1) for i in (0, 1)]
    cv = [F[i:nx - 1 + i, j:ny - 1 + j, k:nz - 1 + k] for i, j, k in corners]
    edges = [(a, b) for a in range(8) for b in range(a + 1, 8) if sum(x != y for x, y in zip(corners[a], corners[b])) == 1]
    acc = np.zeros(cv[0].shape + (3,)); cnt = np.zeros(cv[0].shape)
    for a, b in edges:
        va, vb = cv[a], cv[b]
        m = (va < 0) != (vb < 0)
        t = np.where(m, va / np.where(m, va - vb, 1), 0)
        oa, ob = np.array(corners[a], float), np.array(corners[b], float)
        acc += m[..., None] * (oa + t[..., None] * (ob - oa)); cnt += m
    act = cnt > 0
    idx = -np.ones(act.shape, dtype=np.int64); idx[act] = np.arange(act.sum())
    ii = np.argwhere(act)
    verts = np.array([lo for lo, _ in bounds]) + h * (ii + acc[act] / cnt[act][:, None])
    # One quad around every grid edge the surface crosses, joining the four cells that share that edge.
    def quads_for(m, off, cells):
        ijk = np.argwhere(m) + off
        i, j, k = ijk.T
        q = np.stack([idx[i + a, j + b, k + c] for a, b, c in cells], 1)
        flip = ~inside[i, j, k]
        q[flip] = q[flip][:, ::-1]
        return q
    quads = np.concatenate([
        quads_for(inside[:-1, 1:-1, 1:-1] != inside[1:, 1:-1, 1:-1], (0, 1, 1),
                  [(0, -1, -1), (0, 0, -1), (0, 0, 0), (0, -1, 0)]),
        quads_for(inside[1:-1, :-1, 1:-1] != inside[1:-1, 1:, 1:-1], (1, 0, 1),
                  [(-1, 0, -1), (-1, 0, 0), (0, 0, 0), (0, 0, -1)]),
        quads_for(inside[1:-1, 1:-1, :-1] != inside[1:-1, 1:-1, 1:], (1, 1, 0),
                  [(-1, -1, 0), (0, -1, 0), (0, 0, 0), (-1, 0, 0)]),
    ])
    sdf = lambda P: fn(P)[0]

    def grad(P, e=1e-3):
        g = np.zeros_like(P)
        for ax in range(3):
            dv = np.zeros(3); dv[ax] = e
            g[:, ax] = (sdf(P + dv) - sdf(P - dv)) / (2 * e)
        return g
    for _ in range(4):  # onto the true surface
        g = grad(verts)
        verts = verts - (sdf(verts) / np.maximum((g * g).sum(-1), 1e-9))[:, None] * g
    g = grad(verts); normals = g / np.linalg.norm(g, axis=1, keepdims=True)
    # Curvature for the glaze: it thins and breaks paler on tight convex edges and pools deeper in hollows.
    e = 0.03
    lap = -6 * sdf(verts)
    for ax in range(3):
        dv = np.zeros(3); dv[ax] = e
        lap = lap + sdf(verts + dv) + sdf(verts - dv)
    lap = lap / (e * e)
    # Averaged over the mesh a few times, so the glaze moves in soft pools rather than following facets.
    nb = np.zeros(len(verts)); deg = np.zeros(len(verts))
    ea = np.concatenate([quads[:, i] for i in range(4)]); eb = np.concatenate([quads[:, (i + 1) % 4] for i in range(4)])
    for _ in range(12):
        nb[:] = 0; deg[:] = 0
        np.add.at(nb, ea, lap[eb]); np.add.at(deg, ea, 1)
        np.add.at(nb, eb, lap[ea]); np.add.at(deg, eb, 1)
        lap = 0.5 * lap + 0.5 * nb / np.maximum(deg, 1)
    brk = np.clip((lap - 10) / 25, 0, 1) ** 1.5
    pool = np.clip((-lap - 1) / 12, 0, 1)
    # Eyes: ink dots pressed onto the surface, a third of their size proud of it.
    eye_list = []
    for anchor, r in eyes:
        P = np.array([anchor], float)
        for _ in range(8):
            gg = grad(P); P = P - (sdf(P) / (gg * gg).sum(-1))[:, None] * gg
        n = grad(P)[0]; n /= np.linalg.norm(n)
        eye_list.append((P[0] - n * r * 0.62, r))
    return verts, quads, normals, np.stack([brk, pool], 1), eye_list


def rot_z(deg):
    a = math.radians(deg); c, s = math.cos(a), math.sin(a)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])


def rot_x(deg):
    a = math.radians(deg); c, s = math.cos(a), math.sin(a)
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])


def place(verts, yaw, hinge, at):
    """The figure turned by yaw, then hinged toward the camera about the back of its feet, then moved so its
    feet stand on the tile at `at`. Returns the map, applied to points; and the upright map for its shadow."""
    Rz = rot_z(yaw)
    V = verts @ Rz.T
    feet = V[:, 2] < 0.03
    hy = V[feet, 1].max()
    Rx = rot_x(-hinge)
    W = (V - [0, hy, 0]) @ Rx.T + [0, hy, 0]
    # Centred on its square as it looks from above, sitting a little high, since it stands up toward the eye.
    cf = (W.min(0) + W.max(0)) / 2; cu = V[feet].mean(0)
    sh = np.array([at[0] - cf[0], at[1] + 0.1 - cf[1], TOP])
    su = np.array([at[0] - cu[0], at[1] - cu[1] + 0.06, TOP])

    def visible(P):
        return ((P @ Rz.T) - [0, hy, 0]) @ Rx.T + [0, hy, 0] + sh

    def upright(P):
        return P @ Rz.T + su
    return visible, upright, Rx @ Rz, Rz


def mesh_obj(name, verts, quads, normals=None, color=None, coll=()):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts.tolist(), [], quads.tolist())
    me.update()
    me.polygons.foreach_set("use_smooth", np.ones(len(me.polygons), dtype=bool))
    if normals is not None:
        me.normals_split_custom_set_from_vertices(normals.tolist())
    if color is not None:
        ca = me.color_attributes.new("curv", "FLOAT_COLOR", "POINT")
        rgba = np.zeros((len(verts), 4)); rgba[:, :2] = color; rgba[:, 3] = 1
        ca.data.foreach_set("color", rgba.ravel())
    ob = bpy.data.objects.new(name, me); sc.collection.objects.link(ob)
    for c in coll: c.objects.link(ob)
    return ob


def ball(center, r, seg=24):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2, radius=r)
    V = np.array([v.co[:] for v in bm.verts]) + center
    F = [[v.index for v in f.verts] for f in bm.faces]
    bm.free()
    return V, F


# ---- materials ---------------------------------------------------------------------------------------
def node_in(node, ident):
    return next(s for s in node.inputs if s.identifier == ident)


def mix(nt, fac, a, b):
    m = nt.nodes.new("ShaderNodeMix"); m.data_type = "RGBA"
    if isinstance(fac, float): node_in(m, "Factor_Float").default_value = fac
    else: nt.links.new(fac, node_in(m, "Factor_Float"))
    for ident, v in (("A_Color", a), ("B_Color", b)):
        if isinstance(v, tuple): node_in(m, ident).default_value = (*v, 1)
        else: nt.links.new(v, node_in(m, ident))
    return next(s for s in m.outputs if s.identifier == "Result_Color")


MATS = {}


def material(kind):
    if kind in MATS: return MATS[kind]
    m = bpy.data.materials.new(kind); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes["Principled BSDF"]
    if kind == "bisque":
        b.inputs["Base Color"].default_value = (*lin(BISQUE), 1)
        b.inputs["Roughness"].default_value = 0.92
        b.inputs["Specular IOR Level"].default_value = 0.25
        noise = nt.nodes.new("ShaderNodeTexNoise"); noise.inputs["Scale"].default_value = 180.0
        noise.inputs["Detail"].default_value = 6.0
        bump = nt.nodes.new("ShaderNodeBump"); bump.inputs["Strength"].default_value = 0.08
        bump.inputs["Distance"].default_value = 0.002
        nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
        nt.links.new(bump.outputs["Normal"], b.inputs["Normal"])
    elif kind == "ink":
        # Crosstopher's own ink, fired under the glaze: deep, a soft satin, never a glint.
        b.inputs["Base Color"].default_value = (*lin(INK), 1)
        b.inputs["Roughness"].default_value = 0.35
        b.inputs["Specular IOR Level"].default_value = 0.4
    elif kind == "gold":
        # The trophy the set must never be: metal, polished, the key in its reflections.
        b.inputs["Base Color"].default_value = (*lin(GOLD), 1)
        b.inputs["Metallic"].default_value = 1.0
        b.inputs["Roughness"].default_value = 0.16
    else:
        # A glaze over the bisque: satin, the colour deeper where it pools and thinning toward the body's
        # cream on the tightest edges. Dielectric, so its reflections stay white, never the colour's own.
        col = lin(GLAZE[kind])
        attr = nt.nodes.new("ShaderNodeAttribute"); attr.attribute_name = "curv"
        sep = nt.nodes.new("ShaderNodeSeparateColor")
        nt.links.new(attr.outputs["Color"], sep.inputs["Color"])
        deep = tuple(c * 0.62 for c in col)
        thin = tuple(0.55 * c + 0.45 * l for c, l in zip(col, lin(BISQUE)))
        c1 = mix(nt, sep.outputs["Green"], col, deep)
        c2 = mix(nt, sep.outputs["Red"], c1, thin)
        nt.links.new(c2, b.inputs["Base Color"])
        b.inputs["Roughness"].default_value = 0.55
        b.inputs["Specular IOR Level"].default_value = 0.0
        b.inputs["Coat Weight"].default_value = 1.0
        b.inputs["Coat Roughness"].default_value = 0.24
    MATS[kind] = m
    return m


def world():
    """The kiln's world: one slow sweep, brighter toward the key. Glossy rays see it at the strength the
    kiln's sheen pass used, so the glaze's satin matches the composited tiles."""
    w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True
    nt = w.node_tree; bg = nt.nodes["Background"]
    coord = nt.nodes.new("ShaderNodeTexCoord")
    dot = nt.nodes.new("ShaderNodeVectorMath"); dot.operation = "DOT_PRODUCT"
    dot.inputs[1].default_value = (-0.45, 0.45, 0.77)
    nt.links.new(coord.outputs["Generated"], dot.inputs[0])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.2; ramp.color_ramp.elements[0].color = (0, 0, 0, 1)
    ramp.color_ramp.elements[1].position = 1.0; ramp.color_ramp.elements[1].color = (*lin("#DDE3F2"), 1)
    nt.links.new(dot.outputs["Value"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    lp = nt.nodes.new("ShaderNodeLightPath")
    mx = nt.nodes.new("ShaderNodeMath"); mx.operation = "MULTIPLY_ADD"
    nt.links.new(lp.outputs["Is Glossy Ray"], mx.inputs[0])
    mx.inputs[1].default_value = 1.1; mx.inputs[2].default_value = 0.3
    nt.links.new(mx.outputs["Value"], bg.inputs["Strength"])


def key(name, receivers, blockers, glint=False):
    """The kiln's key: upper left of the frame, soft, a touch cool. Lights never show in reflections,
    except on the gold comparison, where the glint is the point."""
    # The kiln's key moved further off along the same line, scaled to light the same: every square on a
    # wide patch is lit alike, as the app's one still is wherever it is placed.
    f = 8.0 / 3.0
    d = bpy.data.lights.new(name, "AREA"); d.energy = 120 * f * f; d.size = 2.0 * f; d.color = lin("#EEF0F6")
    ob = bpy.data.objects.new(name, d); sc.collection.objects.link(ob)
    az, el, r = math.radians(135), math.radians(52), 3.0 * f
    ob.location = (r * math.cos(el) * math.cos(az), r * math.cos(el) * math.sin(az), r * math.sin(el))
    ob.rotation_euler = (-Vector(ob.location)).to_track_quat("-Z", "Y").to_euler()
    ob.visible_glossy = glint
    ob.light_linking.receiver_collection = receivers
    ob.light_linking.blocker_collection = blockers
    return ob


# ---- the scene ---------------------------------------------------------------------------------------
c_fig = bpy.data.collections.new("figures")      # the hinged figures, lit and shadowed by their own key
c_board = bpy.data.collections.new("board")      # tiles and the shadow catcher
c_shadow = bpy.data.collections.new("shadowing") # what casts on the board: upright copies, and the tiles
world()


def add_tile(x, y, kind, flush=False):
    """A kiln tile in its square. Flush, as at rest, it casts nothing on the board around it."""
    ob = bpy.data.objects.new(f"tile{x}{y}", tile_mesh(f"tile{x}{y}"))
    sc.collection.objects.link(ob); c_board.objects.link(ob)
    if flush: ob.visible_shadow = False
    else: c_shadow.objects.link(ob)
    ob.location = (x, y, T)
    ob.data.materials.append(material(kind))
    return ob


def add_figure(name, kind, at):
    verts, quads, normals, curv, eyes = build(name, A.res)
    vis, up, Rv, Ru = place(verts, YAW[name], A.hinge, at)
    W = vis(verts); k = SPAN / max(np.ptp(W[:, 0]), np.ptp(W[:, 1]))
    verts = verts * k; eyes = [(c * k, r * k) for c, r in eyes]
    vis, up, Rv, Ru = place(verts, YAW[name], A.hinge, at)
    print(name, "scaled", round(k, 3))
    ob = mesh_obj(name, vis(verts), quads, normals @ Rv.T, curv, (c_fig,))
    ob.data.materials.append(material(kind))
    ev, ef = [], []
    for ctr, r in eyes:
        V, F = ball(np.zeros(3), r)
        base = sum(len(x) for x in ev)
        ev.append(vis(V + ctr)); ef.extend([[i + base for i in f] for f in F])
    if ev:
        eo = bpy.data.objects.new(name + "_eyes", bpy.data.meshes.new(name + "_eyes"))
        eo.data.from_pydata(np.concatenate(ev).tolist(), [], ef); eo.data.update()
        eo.data.polygons.foreach_set("use_smooth", np.ones(len(eo.data.polygons), dtype=bool))
        sc.collection.objects.link(eo); c_fig.objects.link(eo)
        eo.data.materials.append(material("ink"))
    sh = mesh_obj(name + "_shadow", up(verts), quads, coll=(c_shadow,))
    for v in ("visible_camera", "visible_diffuse", "visible_glossy", "visible_transmission", "visible_volume_scatter"):
        setattr(sh, v, False)
    return ob


animals = A.animal.split(","); finishes = A.finish.split(",")
finishes = finishes * len(animals) if len(finishes) == 1 else finishes
gold = "gold" in finishes

if A.scene == "iso":
    # One figure on its own tile: the tile glazed with it, or bisque with it.
    add_tile(0, 0, finishes[0]); add_figure(animals[0], finishes[0], (0, -0.04))
    cols, rows, cx, cy = 2.0, 2.0, 0.0, 0.32
elif A.scene == "lineup":
    n = len(animals)
    for i, (an, fi) in enumerate(zip(animals, finishes)):
        x = i - (n - 1) / 2
        add_tile(x, 0, fi); add_figure(an, fi, (x, -0.04))
    cols, rows, cx, cy = n + 0.4, 1.9, 0.0, 0.3
else:
    # A 5 by 4 patch of the board at rest: the deed's three squares glazed flush in the person's colour,
    # the figure standing on the middle one, and an earlier title's two squares in another colour. The
    # flat board (cells, black squares) is drawn under the render by post.py, as the app draws it.
    cols, rows, cx, cy = 5.0, 4.0, 0.0, 0.0
    sq = lambda c, r: (c - (cols - 1) / 2, (rows - 1) / 2 - r)
    for c in (1, 2, 3): add_tile(*sq(c, 2), finishes[0], flush=True)
    for c, r in ((3, 0), (4, 0)): add_tile(*sq(c, r), A.other, flush=True)
    add_figure(animals[0], finishes[0], tuple(np.add(sq(2, 2), (0, -0.04))))

bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, 0))
catcher = bpy.context.active_object; catcher.is_shadow_catcher = True
c_board.objects.link(catcher)

key("key_board", c_board, c_shadow, glint=gold)
key("key_fig", c_fig, c_fig, glint=gold)

cam = bpy.data.cameras.new("cam"); cam.type = "ORTHO"; cam.ortho_scale = max(cols, rows)
co = bpy.data.objects.new("cam", cam); sc.collection.objects.link(co)
co.location = (cx, cy, 6); sc.camera = co

sc.render.engine = "CYCLES"
pr = bpy.context.preferences.addons["cycles"].preferences
pr.compute_device_type = "OPTIX"; pr.get_devices()
for d in pr.devices: d.use = d.type == "OPTIX"
sc.cycles.device = "GPU"
sc.cycles.samples = A.samples
sc.cycles.use_denoising = True; sc.cycles.denoiser = "OPENIMAGEDENOISE"
sc.render.film_transparent = True
sc.render.resolution_x = int(round(cols * A.px)); sc.render.resolution_y = int(round(rows * A.px))
sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_mode = "RGBA"
sc.render.image_settings.color_depth = "16"
sc.view_settings.view_transform = "Standard"; sc.view_settings.look = "None"
sc.render.filepath = A.out
bpy.ops.render.render(write_still=True)
