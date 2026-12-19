"""Five porcelain animals for the titles, one maker's hand. numpy only, so Blender's Python runs it.

Each figure is one signed distance field: a few swollen eggs and stubs, fused with the same soft
fillet and cut flat where it stands. Surface nets turn the field into a quad mesh. Two numbers ride on
every vertex for the glaze:

  cav   the surface's curvature at the scale of a fingertip (sum of principal curvatures, per
        square): high on edges, where a fired glaze breaks thin and pale; negative in hollows,
        where it pools deep
  glz   1 where the glaze lies, 0 where the clay is left bare: the foot ring every figure stands
        on, and a figure's own reserve (the penguin's front, the hen's nest, the tortoise under its lid)

The hand's rules. One board square is 1 by 1 and z = 0 is the top of the tile the figure stands on.
Every figure fits the same footprint (a circle of the tile's own half width, fit()) and stands 0.5 to
0.86 high. Nothing is thinner than 0.08. One exaggerated feature carries each read at 28 px: ears, a lid, a beak, a
comb, a nose on the ground. No props: the animal alone plays the title.

A figure faces +x. PRESENT turns each to its three-quarter view for a camera at -y.
"""
import math
import numpy as np

F32 = np.float32
FOOT = 0.042      # the bare foot ring's height
FILLET = 0.05     # the hand's usual join


# ---- the field's vocabulary ----

def rot(yaw=0.0, pitch=0.0, roll=0.0):
    """Local axes as columns. Degrees: yaw about z, pitch lifts the +x end, roll about x."""
    a, b, c = (math.radians(v) for v in (yaw, -pitch, roll))
    rz = np.array([[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1]])
    ry = np.array([[math.cos(b), 0, math.sin(b)], [0, 1, 0], [-math.sin(b), 0, math.cos(b)]])
    rx = np.array([[1, 0, 0], [0, math.cos(c), -math.sin(c)], [0, math.sin(c), math.cos(c)]])
    return (rz @ ry @ rx).astype(F32)


def egg(p, c, r, m=None):
    """An ellipsoid at c with radii r, turned by m. A close bound on its distance."""
    q = p - np.asarray(c, F32) + F32(1e-6)
    if m is not None:
        q = q @ m
    r = np.asarray(r, F32)
    k0 = np.linalg.norm(q / r, axis=-1)
    k1 = np.linalg.norm(q / (r * r), axis=-1)
    return k0 * (k0 - 1.0) / k1


def stub(p, a, b, ra, rb):
    """A rounded limb from a to b, its radius running ra to rb."""
    a = np.asarray(a, F32); b = np.asarray(b, F32)
    ba = b - a
    pa = p - a
    h = np.clip((pa @ ba) / float(ba @ ba), 0, 1)
    return np.linalg.norm(pa - h[..., None] * ba, axis=-1) - (ra + (rb - ra) * h)


def ring(p, z, R, r, sx=1.0):
    """A rolled ring lying flat at height z: plan radius R (stretched by sx along x), roll r."""
    q = np.hypot(p[..., 0] / sx, p[..., 1]) - R
    return np.hypot(q, p[..., 2] - z) - r


def join(a, b, k=FILLET):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def both(p):
    """p folded across the figure's midline, for a pair of parts drawn once on the +y side."""
    q = p.copy()
    q[..., 1] = np.abs(q[..., 1])
    return q


def stand(d, p):
    """Cut flat at z = 0 with a soft lower edge: where the figure meets its tile."""
    return -join(-d, p[..., 2], 0.018)


# ---- the five ----

def hare(p):
    """The sprinter. A loaf of a hare leaning into it, the ears laid flat back by the speed."""
    m = both(p)
    d = egg(p, (-0.05, 0, 0.215), (0.265, 0.2, 0.205), rot(pitch=-6))
    d = join(d, egg(p, (0.1, 0, 0.2), (0.17, 0.165, 0.185)), 0.08)
    d = join(d, egg(m, (-0.13, 0.125, 0.16), (0.165, 0.1, 0.16)), 0.05)       # haunch
    d = join(d, egg(p, (0.215, 0, 0.41), (0.165, 0.15, 0.145), rot(pitch=8)), 0.07)  # head
    d = join(d, egg(p, (0.335, 0, 0.375), (0.075, 0.085, 0.065)), 0.05)       # muzzle
    ear = egg(m, (-0.045, 0.085, 0.6), (0.235, 0.062, 0.05), rot(yaw=-6, pitch=-22))
    d = join(d, ear, 0.035)
    d = join(d, egg(m, (0.215, 0.09, 0.05), (0.1, 0.065, 0.06)), 0.04)        # forepaw
    d = join(d, egg(m, (-0.03, 0.175, 0.045), (0.135, 0.06, 0.055)), 0.04)    # hind foot
    d = join(d, egg(p, (-0.315, 0, 0.235), (0.085, 0.085, 0.085)), 0.03)      # scut
    return stand(d, p)


def _lid(p):
    """The tortoise's shell as a pot's lid: a dome, a rolled brim, a knob to lift it by."""
    d = egg(p, (-0.04, 0, 0.14), (0.29, 0.265, 0.275))
    d = join(d, egg(p, (-0.04, 0, 0.125), (0.35, 0.325, 0.06)), 0.025)
    knob = join(egg(p, (-0.04, 0, 0.47), (0.078, 0.078, 0.056)),
                stub(p, (-0.04, 0, 0.38), (-0.04, 0, 0.44), 0.05, 0.042), 0.03)
    return join(d, knob, 0.03)


def tortoise(p):
    """The closer. It gets there last and puts the lid on: the shell is a pot's lid, glazed, and the
    tortoise under it is left bare."""
    m = both(p)
    d = _lid(p)
    head = join(egg(p, (0.375, 0, 0.275), (0.14, 0.115, 0.108), rot(pitch=22)),
                stub(p, (0.16, 0, 0.12), (0.33, 0, 0.24), 0.095, 0.085), 0.05)
    d = join(d, head, 0.035)
    d = join(d, egg(m, (0.17, 0.265, 0.06), (0.11, 0.09, 0.08)), 0.035)        # fore foot
    d = join(d, egg(m, (-0.25, 0.25, 0.06), (0.11, 0.09, 0.08)), 0.035)        # hind foot
    d = join(d, stub(p, (-0.33, 0, 0.07), (-0.4, 0, 0.05), 0.05, 0.036), 0.03)  # tail
    return stand(d, p)


def penguin(p):
    """The ice breaker. One upright egg, flippers out for balance, the front left bare."""
    m = both(p)
    d = egg(p, (0, 0, 0.3), (0.245, 0.255, 0.33))
    d = join(d, egg(p, (0.025, 0, 0.6), (0.175, 0.175, 0.165)), 0.1)           # head
    d = join(d, stub(p, (0.13, 0, 0.615), (0.325, 0, 0.66), 0.08, 0.028), 0.03)  # beak
    d = join(d, egg(m, (-0.02, 0.262, 0.3), (0.1, 0.05, 0.2), rot(roll=-17)), 0.035)  # flipper
    d = join(d, egg(m, (0.15, 0.115, 0.035), (0.13, 0.085, 0.048), rot(yaw=14)), 0.03)  # foot
    d = join(d, stub(p, (-0.2, 0, 0.1), (-0.3, 0, 0.03), 0.07, 0.045), 0.05)    # tail
    return stand(d, p)


def hen(p):
    """The house sitter. A broody hen, sat, on a rolled nest of bare clay."""
    m = both(p)
    d = egg(p, (-0.02, 0, 0.215), (0.285, 0.25, 0.24))
    d = join(d, egg(p, (0.13, 0, 0.26), (0.17, 0.19, 0.2)), 0.08)              # breast
    d = join(d, egg(p, (-0.275, 0, 0.42), (0.19, 0.085, 0.1), rot(pitch=128)), 0.08)  # tail
    neck = join(stub(p, (0.17, 0, 0.36), (0.235, 0, 0.52), 0.125, 0.105),
                egg(p, (0.25, 0, 0.555), (0.12, 0.11, 0.115)), 0.05)
    d = join(d, neck, 0.07)
    for x, z, r in ((0.185, 0.675, 0.05), (0.26, 0.7, 0.055), (0.33, 0.67, 0.047)):  # comb
        d = join(d, egg(p, (x, 0, z), (r, 0.042, r)), 0.022)
    d = join(d, stub(p, (0.34, 0, 0.555), (0.435, 0, 0.53), 0.052, 0.024), 0.025)  # beak
    d = join(d, egg(p, (0.345, 0, 0.465), (0.04, 0.04, 0.055)), 0.02)           # wattle
    d = join(d, egg(m, (-0.05, 0.225, 0.26), (0.19, 0.06, 0.125), rot(pitch=-14)), 0.035)  # wing
    d = join(d, ring(p, 0.05, NEST[0], NEST[1], NEST[2]), 0.045)                # nest
    return stand(d, p)


NEST = (0.265, 0.062, 1.1)   # the nest's plan radius, its roll, its stretch along the hen


def hound(p):
    """The bloodhound. Sat on the square it found, head low over it, ears hanging past its chin."""
    m = both(p)
    d = egg(p, (-0.1, 0, 0.21), (0.22, 0.2, 0.23))
    d = join(d, egg(p, (0.04, 0, 0.3), (0.165, 0.17, 0.22), rot(pitch=-20)), 0.08)   # chest
    d = join(d, egg(m, (-0.08, 0.165, 0.12), (0.165, 0.09, 0.13)), 0.05)        # haunch
    d = join(d, stub(m, (0.12, 0.095, 0.3), (0.185, 0.105, 0.05), 0.08, 0.066), 0.05)  # foreleg
    d = join(d, egg(m, (0.225, 0.105, 0.04), (0.09, 0.066, 0.05)), 0.03)        # forepaw
    d = join(d, stub(p, (-0.27, 0, 0.1), (-0.39, 0, 0.3), 0.066, 0.046), 0.045)  # tail
    head = join(egg(p, (0.2, 0, 0.5), (0.17, 0.15, 0.14), rot(pitch=-24)),
                stub(p, (0.27, 0, 0.455), (0.4, 0, 0.35), 0.105, 0.088), 0.05)
    d = join(d, head, 0.07)
    d = join(d, egg(p, (0.455, 0, 0.335), (0.052, 0.058, 0.048)), 0.02)         # nose
    ear = egg(m, (0.13, 0.17, 0.38), (0.095, 0.046, 0.205), rot(roll=13, pitch=6))
    d = join(d, ear, 0.03)
    return stand(d, p)


# ---- where the clay is left bare (negative inside the reserve) ----

def _foot(p):
    """The foot ring: the glaze stops a little above the tile, its line wavering as a dipped one does."""
    a = np.arctan2(p[..., 1], p[..., 0])
    return p[..., 2] - (FOOT + 0.006 * np.sin(5 * a + 0.7) + 0.003 * np.sin(11 * a))


def bare_plain(p):
    return _foot(p)


def bare_tortoise(p):
    return np.minimum(_foot(p), 0.012 - _lid(p))


def bare_penguin(p):
    front = egg(p, (0.2, 0, 0.3), (0.19, 0.185, 0.255))
    return np.minimum(_foot(p), front)


def bare_hen(p):
    nest = np.maximum(ring(p, 0.05, NEST[0], NEST[1] + 0.012, NEST[2]), p[..., 2] - 0.1)
    return np.minimum(_foot(p), nest)


# name: field, reserve, the turn that presents it, the eyes (a point inside the head, the way one
# eye looks out from it, and its radius)
FIGURES = {
    "hare": dict(sdf=hare, bare=bare_plain, present=-142,
                 eye=dict(at=(0.23, 0, 0.42), out=(0.62, 0.74, 0.25), r=0.046)),
    "tortoise": dict(sdf=tortoise, bare=bare_tortoise, present=-140,
                     eye=dict(at=(0.375, 0, 0.275), out=(0.5, 0.82, 0.3), r=0.04)),
    "penguin": dict(sdf=penguin, bare=bare_penguin, present=-116,
                    eye=dict(at=(0.03, 0, 0.6), out=(0.78, 0.56, 0.28), r=0.05)),
    "hen": dict(sdf=hen, bare=bare_hen, present=-140,
                eye=dict(at=(0.25, 0, 0.56), out=(0.5, 0.84, 0.2), r=0.04)),
    "hound": dict(sdf=hound, bare=bare_plain, present=-138,
                  eye=dict(at=(0.2, 0, 0.5), out=(0.72, 0.5, 0.48), r=0.042)),
}
ORDER = ["hare", "tortoise", "penguin", "hen", "hound"]

LO = np.array([-0.56, -0.5, -0.03], F32)
HI = np.array([0.56, 0.5, 0.84], F32)


# ---- field to mesh ----

def sample(sdf, h):
    """The field on a grid of pitch h over the figure's box."""
    ax = [np.arange(LO[i], HI[i] + h, h, dtype=F32) for i in range(3)]
    n = [len(a) for a in ax]
    F = np.empty(n, F32)
    X, Y = np.meshgrid(ax[0], ax[1], indexing="ij")
    for k in range(0, n[2], 12):
        z = ax[2][k:k + 12]
        P = np.stack(np.broadcast_arrays(X[..., None], Y[..., None], z[None, None, :]), -1)
        F[:, :, k:k + len(z)] = sdf(P.reshape(-1, 3)).reshape(n[0], n[1], len(z))
    return F


def blur(F, sigma):
    """A Gaussian blur of the grid, sigma in cells, one axis at a time."""
    r = int(math.ceil(3 * sigma))
    w = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2); w /= w.sum()
    for axis in range(3):
        P = np.pad(F, [(r, r) if a == axis else (0, 0) for a in range(3)], mode="edge")
        out = np.zeros_like(F)
        for i, wi in enumerate(w):
            sl = [slice(None)] * 3; sl[axis] = slice(i, i + F.shape[axis])
            out += F32(wi) * P[tuple(sl)]
        F = out
    return F


def trilinear(G, q):
    """G read at fractional cell positions q."""
    i = np.floor(q).astype(np.int64)
    for a in range(3):
        np.clip(i[:, a], 0, G.shape[a] - 2, out=i[:, a])
    f = (q - i).astype(F32)
    out = np.zeros(len(q), F32)
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (f[:, 0] if dx else 1 - f[:, 0]) * (f[:, 1] if dy else 1 - f[:, 1]) * (f[:, 2] if dz else 1 - f[:, 2])
                out += w * G[i[:, 0] + dx, i[:, 1] + dy, i[:, 2] + dz]
    return out


CORNERS = [(0, 0, 0), (1, 0, 0), (0, 1, 0), (1, 1, 0), (0, 0, 1), (1, 0, 1), (0, 1, 1), (1, 1, 1)]
EDGES = [(0, 1), (2, 3), (4, 5), (6, 7), (0, 2), (1, 3), (4, 6), (5, 7), (0, 4), (1, 5), (2, 6), (3, 7)]


def surface_nets(F):
    """Naive surface nets: one vertex per cell the surface crosses, one quad per crossed grid edge.
    Returns vertices in cell units and quads wound to face out of the solid."""
    inside = F < 0
    nx, ny, nz = F.shape
    count = np.zeros((nx - 1, ny - 1, nz - 1), np.uint8)
    for dx, dy, dz in CORNERS:
        count += inside[dx:nx - 1 + dx, dy:ny - 1 + dy, dz:nz - 1 + dz]
    ia, ja, ka = np.nonzero((count > 0) & (count < 8))
    vid = np.full((nx - 1, ny - 1, nz - 1), -1, np.int32)
    vid[ia, ja, ka] = np.arange(len(ia), dtype=np.int32)
    f = [F[ia + dx, ja + dy, ka + dz] for dx, dy, dz in CORNERS]
    acc = np.zeros((len(ia), 3), F32); n = np.zeros(len(ia), F32)
    for a, b in EDGES:
        fa, fb = f[a], f[b]
        hit = (fa < 0) != (fb < 0)
        t = np.where(hit, fa / np.where(hit, fa - fb, 1), 0).astype(F32)
        ca = np.array(CORNERS[a], F32); cb = np.array(CORNERS[b], F32)
        acc += hit[:, None] * (ca + t[:, None] * (cb - ca))
        n += hit
    V = np.stack([ia, ja, ka], -1).astype(F32) + acc / n[:, None]

    quads = []
    # Each grid edge the surface crosses, by axis; the four cells around it, counter-clockwise seen
    # from the axis's positive end.
    around = {
        0: [(0, -1, -1), (0, 0, -1), (0, 0, 0), (0, -1, 0)],
        1: [(-1, 0, -1), (-1, 0, 0), (0, 0, 0), (0, 0, -1)],
        2: [(-1, -1, 0), (0, -1, 0), (0, 0, 0), (-1, 0, 0)],
    }
    for axis in range(3):
        lo = [1, 1, 1]; lo[axis] = 0
        hi = [nx - 1, ny - 1, nz - 1]
        s0 = tuple(slice(lo[a], hi[a]) for a in range(3))
        s1 = tuple(slice(lo[a] + (a == axis), hi[a] + (a == axis)) for a in range(3))
        a0 = inside[s0]; a1 = inside[s1]
        i, j, k = np.nonzero(a0 != a1)
        first_in = a0[i, j, k]
        i += lo[0]; j += lo[1]; k += lo[2]
        q = np.stack([vid[i + dx, j + dy, k + dz] for dx, dy, dz in around[axis]], -1)
        q[~first_in] = q[~first_in][:, ::-1]
        quads.append(q)
    Q = np.concatenate(quads)
    return V, Q[(Q >= 0).all(1)]


REACH = 0.47     # every figure's footprint fits a circle of this radius: the tile's own half width
TALLEST = 0.86   # and none stands higher than this


def fit(P):
    """The figure centred on its square and scaled to the common footprint: x offset, scale."""
    cx = (P[:, 0].min() + P[:, 0].max()) / 2
    reach = np.hypot(P[:, 0] - cx, P[:, 1]).max()
    return float(cx), float(min(REACH / reach, TALLEST / P[:, 2].max()))


def largest(P, Q):
    """Only the biggest piece of a mesh: clay on its way to a figure can shed a crumb."""
    label = np.arange(len(P))
    while True:
        new = label.copy()
        np.minimum.at(new, Q.ravel(), np.repeat(label[Q].min(1), 4))
        new = new[new]
        if (new == label).all():
            break
        label = new
    keep = label == np.bincount(label).argmax()
    index = np.cumsum(keep) - 1
    return P[keep], index[Q[keep[Q].all(1)]]


def pat(p):
    """A low round pat of clay, about a tile's worth: what a figure is thrown from."""
    return stand(egg(p, (0, 0, 0.0), (0.4, 0.4, 0.13)), p)


def build(name, h=0.005, log=print, morph=None):
    """The figure's mesh in squares: vertices, quads, and the two glaze numbers on each vertex.
    `morph` (0 to 1) gives the clay on its way from a pat to the figure, placed as the finished
    figure is and with no glaze numbers: bisque only."""
    fig = FIGURES[name]
    if morph is None:
        F = sample(fig["sdf"], h)
    else:
        cx, s = FITS[name]
        centre = np.array([cx, 0, 0], F32)
        F = sample(lambda p: (1 - morph) * pat(p - centre) + morph * fig["sdf"](p), h)
    V, Q = surface_nets(F)
    P = LO + V * F32(h)
    if morph is not None:
        P, Q = largest(P, Q)
        return dict(verts=(P - centre) * F32(s), quads=Q)
    sigma = 0.02 / h
    B = blur(np.clip(F, -0.08, 0.08), sigma)
    cav = trilinear(B, V) / F32(0.02 * 0.02)
    glz = np.clip(fig["bare"](P) / 0.01, 0, 1).astype(F32)
    glz = glz * glz * (3 - 2 * glz)
    cx, s = FITS[name] = fit(P)
    P = (P - np.array([cx, 0, 0], F32)) * F32(s)
    lo, hi = P.min(0), P.max(0)
    log(f"{name}: {len(P)} verts, scale {s:.3f}, x {lo[0]:.3f}..{hi[0]:.3f} y {lo[1]:.3f}..{hi[1]:.3f} "
        f"height {hi[2]:.3f}, cav {np.percentile(cav, 2):.0f}..{np.percentile(cav, 98):.0f}")
    return dict(verts=P, quads=Q, cav=cav, glz=glz, height=float(hi[2]), cx=cx, scale=s)


FITS = {}   # each built figure's fit, for its morph frames


def surface_point(name, origin, direction, cx=0.0, scale=1.0):
    """Where a ray from inside the figure leaves it, and the surface's outward normal there, in the
    fitted figure's own squares (build's cx and scale)."""
    sdf = FIGURES[name]["sdf"]
    o = np.asarray(origin, F32); d = np.asarray(direction, F32); d = d / np.linalg.norm(d)
    t = np.linspace(0, 0.6, 2401, dtype=F32)
    f = sdf(o + t[:, None] * d)
    out = np.nonzero(f > 0)[0]
    p = o + t[out[0] if len(out) else -1] * d
    e = F32(1e-3); I = np.eye(3, dtype=F32)
    g = np.array([sdf((p + I[a] * e)[None])[0] - sdf((p - I[a] * e)[None])[0] for a in range(3)], F32)
    return (p - np.array([cx, 0, 0], F32)) * F32(scale), g / np.linalg.norm(g)


if __name__ == "__main__":
    import sys, time
    for nm in (sys.argv[1:] or ORDER):
        t0 = time.time(); build(nm, 0.008); print(f"  {time.time() - t0:.1f} s")
