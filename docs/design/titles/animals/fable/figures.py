"""The titles' porcelain animals, one for each of the 28 kinds, one maker's hand. numpy only, so
Blender's Python runs it.

Each figure is one signed distance field: a few swollen eggs and stubs, fused with the same soft
fillet and cut flat where it stands. Surface nets turn the field into a quad mesh. Two numbers ride on
every vertex for the glaze:

  cav   the surface's curvature at the scale of a fingertip (sum of principal curvatures, per
        square): high on edges, where a fired glaze breaks thin and pale; negative in hollows,
        where it pools deep
  glz   1 where the glaze lies, 0 where the clay is left bare: the foot ring every figure stands
        on, and a figure's own reserve (the penguin's front, the zebra's stripes, a nest, a perch)

The hand's rules. One board square is 1 by 1 and z = 0 is the top of the tile the figure stands on.
Every figure fits the same footprint (a circle of the tile's own half width, fit()) and stands no
higher than 0.86. Little is thinner than 0.08. One exaggerated feature carries each read at 28 px.
What a figure stands on, where it stands on anything, is bare clay and part of it.

A figure faces +x. Its `present` turns it to its three-quarter view for a camera at -y.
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


# ---- the hand's extra tools ----

def carve(d, hole, k=0.02):
    """d with `hole` pressed out of it, the lip softened."""
    return -join(-d, hole, k)


def hoop(p, c, R, r):
    """A ring standing upright, in the plane y = c[1]: a curled horn, a curled tail."""
    q = np.hypot(p[..., 0] - c[0], p[..., 2] - c[2]) - R
    return np.hypot(q, p[..., 1] - c[1]) - r


def press(d, dist, depth=0.02, width=0.016):
    """A groove pressed into a surface along the line `dist` is measured from. Glaze pools in it."""
    return d + depth * np.exp(-(dist / width) ** 2)


def tube(p, points, radii, k=0.03):
    """A limb through several points, its radius given at each: a curved neck, a tail. The bends
    are eased, so no crease shows where one length meets the next."""
    d = stub(p, points[0], points[1], radii[0], radii[1])
    for i in range(1, len(points) - 1):
        d = join(d, stub(p, points[i], points[i + 1], radii[i], radii[i + 1]), k)
    return d


def blade(p, c, r, m, taper=0.4):
    """An egg that narrows toward its +x end: a wing."""
    q = (p - np.asarray(c, F32)) @ m
    w = (1 - taper * np.clip(q[..., 0] / r[0], -1, 1)).astype(F32)
    q[..., 2] = q[..., 2] / w
    return egg(q, (0, 0, 0), r) * np.minimum(w, 1)


def both_of(a, b, k=0.02):
    """Only where both forms are, the edge between them rounded."""
    return -join(-a, -b, k)


# ---- the twenty-eight ----

def hare(p):
    """The sprinter. Flat out: stretched long and low, forepaws reaching, ears streaming back."""
    m = both(p)
    d = egg(p, (-0.03, 0, 0.27), (0.3, 0.165, 0.155), rot(pitch=-7))
    d = join(d, egg(p, (0.27, 0, 0.33), (0.15, 0.13, 0.125)), 0.07)              # head, up off its paws
    d = join(d, egg(p, (0.385, 0, 0.3), (0.07, 0.075, 0.06)), 0.05)              # muzzle
    d = join(d, egg(m, (0.0, 0.075, 0.475), (0.27, 0.058, 0.046), rot(yaw=-5, pitch=-11)), 0.03)  # ear
    d = join(d, stub(m, (0.14, 0.09, 0.21), (0.37, 0.1, 0.05), 0.075, 0.06), 0.045)   # foreleg, reaching
    d = join(d, egg(m, (-0.2, 0.125, 0.22), (0.15, 0.09, 0.14), rot(pitch=28)), 0.06)  # haunch
    d = join(d, stub(m, (-0.26, 0.15, 0.12), (-0.47, 0.16, 0.045), 0.07, 0.055), 0.04)  # hind foot, kicked back
    d = join(d, egg(p, (-0.335, 0, 0.33), (0.062, 0.062, 0.062)), 0.03)          # scut
    return stand(d, p)


def peacock(p):
    """The headliner. The whole fan, up, for one long answer."""
    m = both(p)
    d = _fan(p)
    d = join(d, egg(p, (0.05, 0, 0.23), (0.15, 0.14, 0.2)), 0.05)                # body
    d = join(d, tube(p, [(0.08, 0, 0.36), (0.13, 0, 0.5), (0.165, 0, 0.62)], [0.075, 0.058, 0.055]), 0.04)   # neck
    d = join(d, egg(p, (0.185, 0, 0.66), (0.09, 0.08, 0.08)), 0.03)              # head
    d = join(d, stub(p, (0.245, 0, 0.65), (0.33, 0, 0.62), 0.042, 0.024), 0.02)  # beak
    for y in (-0.052, 0.0, 0.052):
        d = join(d, stub(p, (0.165, 0.4 * y, 0.72), (0.14, y, 0.8 + (0.02 if y == 0 else 0)), 0.026, 0.036), 0.012)   # crest, three
    d = join(d, egg(m, (0.13, 0.08, 0.035), (0.09, 0.055, 0.045)), 0.03)         # feet
    return stand(d, p)


FAN = (np.array([-0.1, 0, 0.36], F32), rot(pitch=14))   # the fan's centre and lean


def _fan(p):
    """A fluted shell. The flutes die away toward the body, so the glaze pools at the rim alone."""
    q = (p - FAN[0]) @ FAN[1]
    a = np.arctan2(q[..., 2], q[..., 1])
    r = np.hypot(q[..., 1], q[..., 2])
    return egg(q, (0, 0, 0), (0.055, 0.4, 0.42)) - 0.02 * np.cos(11 * a) * np.clip((r - 0.14) / 0.2, 0, 1)


def penguin(p):
    """The ice breaker. One upright egg, flippers out for balance, the front left bare."""
    m = both(p)
    d = egg(p, (0, 0, 0.3), (0.245, 0.255, 0.33))
    d = join(d, egg(p, (0.025, 0, 0.6), (0.175, 0.175, 0.165)), 0.1)             # head
    d = join(d, stub(p, (0.13, 0, 0.61), (0.3, 0, 0.625), 0.085, 0.036), 0.03)   # beak, short and stout
    d = join(d, egg(m, (-0.02, 0.262, 0.3), (0.1, 0.05, 0.2), rot(roll=-17)), 0.035)   # flipper
    d = join(d, egg(m, (0.15, 0.115, 0.035), (0.13, 0.085, 0.048), rot(yaw=14)), 0.03)  # foot
    d = join(d, stub(p, (-0.2, 0, 0.1), (-0.3, 0, 0.03), 0.07, 0.045), 0.05)     # tail
    return stand(d, p)


def crab(p):
    """The can opener. Two pincers, up and ready."""
    m = both(p)
    d = egg(p, (0, 0, 0.19), (0.215, 0.3, 0.155))                                # shell, wide and domed
    d = join(d, stub(m, (0.08, 0.25, 0.22), (0.17, 0.36, 0.42), 0.08, 0.075), 0.04)   # arm
    claw = carve(egg(m, (0.2, 0.38, 0.56), (0.112, 0.095, 0.155)),
                 egg(m, (0.2, 0.39, 0.72), (0.15, 0.03, 0.11)), 0.015)           # pincer, parted
    d = join(d, claw, 0.03)
    for x in (-0.13, -0.01, 0.11):
        d = join(d, stub(m, (x, 0.22, 0.15), (x * 1.3, 0.385, 0.04), 0.06, 0.05), 0.03)   # legs
    d = join(d, stub(m, (0.17, 0.08, 0.28), (0.2, 0.09, 0.375), 0.05, 0.06), 0.02)    # eye stalk, short
    return stand(d, p)


def cat(p):
    """The saboteur. Sat neat, tail round its feet, one paw out to the side, mid swipe."""
    m = both(p)
    d = egg(p, (-0.04, 0, 0.25), (0.2, 0.2, 0.26))
    d = join(d, egg(p, (-0.05, 0, 0.11), (0.22, 0.225, 0.13)), 0.07)             # haunches
    d = join(d, egg(p, (0.06, 0, 0.58), (0.185, 0.2, 0.155)), 0.06)              # head, wide
    d = join(d, stub(m, (0.05, 0.115, 0.67), (0.04, 0.165, 0.83), 0.085, 0.026), 0.03)   # ear, broad at the root
    d = join(d, egg(p, (0.215, 0, 0.545), (0.06, 0.085, 0.052)), 0.035)          # muzzle
    d = join(d, stub(p, (0.12, -0.04, 0.32), (0.17, -0.05, 0.05), 0.075, 0.07), 0.04)  # the foreleg it sits on
    d = join(d, stub(p, (0.1, 0.13, 0.43), (0.15, 0.33, 0.56), 0.07, 0.088), 0.04)     # the paw that swipes
    d = join(d, tube(p, [(-0.1, -0.15, 0.075), (-0.07, -0.33, 0.08), (-0.02, -0.37, 0.25)],
                     [0.078, 0.068, 0.058], 0.045), 0.05)                        # tail, out and up at the tip
    return stand(d, p)


OWL_DISH = ((0.268, 0.118, 0.6), (0.105, 0.105, 0.105))   # the hollow each eye sits in


def owl(p):
    """The proofreader. Nothing gets past those two round eyes."""
    m = both(p)
    d = egg(p, (0, 0, 0.32), (0.235, 0.255, 0.34))
    d = join(d, egg(p, (0.02, 0, 0.6), (0.2, 0.25, 0.175)), 0.08)                # brow, wide
    d = join(d, stub(m, (0.02, 0.165, 0.72), (0.0, 0.215, 0.805), 0.075, 0.04), 0.035)    # ear tuft, out to the side
    d = carve(d, egg(m, *OWL_DISH), 0.02)                                        # the eyes' dishes
    d = join(d, stub(p, (0.17, 0, 0.56), (0.24, 0, 0.5), 0.048, 0.026), 0.015)   # beak
    d = join(d, egg(m, (-0.03, 0.235, 0.3), (0.13, 0.05, 0.2), rot(roll=-9)), 0.03)   # wing
    d = join(d, egg(m, (0.17, 0.09, 0.03), (0.08, 0.055, 0.04)), 0.025)          # feet
    return stand(d, p)


def _mane(p):
    return stub(p, (0.08, 0, 0.56), (0.22, 0, 0.82), 0.056, 0.046)


def zebra(p):
    """The referee. The striped shirt: the stripes are bare clay, so the glaze draws them."""
    m = both(p)
    d = stub(p, (-0.2, 0, 0.4), (0.1, 0, 0.4), 0.165, 0.16)                      # barrel
    d = join(d, stub(m, (0.11, 0.09, 0.33), (0.13, 0.095, 0.04), 0.08, 0.068), 0.04)    # foreleg
    d = join(d, stub(m, (-0.21, 0.095, 0.33), (-0.23, 0.1, 0.04), 0.085, 0.068), 0.04)  # hind leg
    d = join(d, stub(p, (0.14, 0, 0.46), (0.26, 0, 0.68), 0.125, 0.095), 0.05)   # neck
    d = join(d, egg(p, (0.35, 0, 0.7), (0.15, 0.088, 0.092), rot(pitch=-28)), 0.04)    # head
    d = join(d, egg(m, (0.25, 0.07, 0.81), (0.04, 0.036, 0.07), rot(roll=-14)), 0.02)  # ear, round
    d = join(d, _mane(p), 0.02)                                                  # mane, upright
    d = join(d, stub(p, (-0.35, 0, 0.44), (-0.41, 0, 0.25), 0.05, 0.04), 0.03)   # tail
    d = join(d, egg(p, (-0.42, 0, 0.2), (0.052, 0.052, 0.066)), 0.02)            # its tuft
    return stand(d, p)


def hen(p):
    """The house sitter. A broody hen, sat, on a rolled nest of bare clay."""
    m = both(p)
    d = egg(p, (-0.02, 0, 0.215), (0.285, 0.25, 0.24))
    d = join(d, egg(p, (0.13, 0, 0.26), (0.17, 0.19, 0.2)), 0.08)                # breast
    d = join(d, egg(p, (-0.275, 0, 0.42), (0.19, 0.085, 0.1), rot(pitch=128)), 0.08)   # tail
    neck = join(stub(p, (0.17, 0, 0.36), (0.235, 0, 0.52), 0.125, 0.105),
                egg(p, (0.25, 0, 0.555), (0.12, 0.11, 0.115)), 0.05)
    d = join(d, neck, 0.07)
    for x, z, r in ((0.185, 0.675, 0.05), (0.26, 0.7, 0.055), (0.33, 0.67, 0.047)):    # comb
        d = join(d, egg(p, (x, 0, z), (r, 0.042, r)), 0.022)
    d = join(d, stub(p, (0.34, 0, 0.555), (0.445, 0, 0.53), 0.058, 0.028), 0.025)      # beak
    d = join(d, egg(p, (0.345, 0, 0.465), (0.04, 0.04, 0.055)), 0.02)            # wattle
    d = join(d, egg(m, (-0.05, 0.225, 0.26), (0.19, 0.06, 0.125), rot(pitch=-14)), 0.035)  # wing
    d = join(d, ring(p, 0.05, NEST[0], NEST[1], NEST[2]), 0.045)                 # nest
    return stand(d, p)


NEST = (0.265, 0.062, 1.1)   # the nest's plan radius, its roll, its stretch along the hen


def hound(p):
    """The bloodhound. Nose down to the square it found, tail up, ears to its knees."""
    m = both(p)
    d = stub(p, (-0.25, 0, 0.35), (0.04, 0, 0.355), 0.14, 0.135)                 # body
    d = join(d, stub(m, (-0.25, 0.075, 0.27), (-0.28, 0.09, 0.04), 0.07, 0.066), 0.06)    # hind leg
    d = join(d, stub(m, (0.0, 0.08, 0.27), (0.03, 0.095, 0.04), 0.068, 0.066), 0.06)      # foreleg
    d = join(d, tube(p, [(-0.31, 0, 0.4), (-0.44, 0, 0.52), (-0.465, 0, 0.64)], [0.06, 0.052, 0.04]), 0.05)   # tail, a sabre
    d = join(d, stub(p, (0.06, 0, 0.36), (0.15, 0, 0.385), 0.12, 0.115), 0.05)   # neck, reaching down
    head = join(egg(p, (0.2, 0, 0.4), (0.15, 0.15, 0.14), rot(pitch=-15)),
                stub(p, (0.3, 0, 0.31), (0.385, 0, 0.205), 0.1, 0.092), 0.035)   # muzzle, deep and square
    d = join(d, head, 0.05)
    d = join(d, egg(p, (0.43, 0, 0.17), (0.056, 0.062, 0.054)), 0.014)           # nose
    d = join(d, egg(m, (0.17, 0.165, 0.23), (0.085, 0.04, 0.19), rot(roll=5, pitch=-6)), 0.025)   # ear
    return stand(d, p)


def _shell(p):
    """The tortoise's shell: a dome, a ring and six spokes pressed into it, a rolled rim."""
    q = p - np.array([-0.04, 0, 0], F32)
    d = egg(q, (0, 0, 0.14), (0.3, 0.27, 0.29))
    r = np.hypot(q[..., 0] / 0.3, q[..., 1] / 0.27)
    turn = np.arctan2(q[..., 1] / 0.27, q[..., 0] / 0.3) / (math.pi / 3) + 0.5
    spoke = np.where(r > 0.5, np.abs(turn - np.round(turn)) * (math.pi / 3) * r, 1.0)
    d = press(d, np.minimum(np.abs(r - 0.5), spoke) * 0.28, 0.022, 0.017)
    return join(d, egg(q, (0, 0, 0.115), (0.35, 0.32, 0.055)), 0.02)


def tortoise(p):
    """The closer. It gets there last, and it gets there. The shell is glazed; the tortoise is not."""
    m = both(p)
    d = _shell(p)
    head = join(egg(p, (0.4, 0, 0.3), (0.125, 0.105, 0.1), rot(pitch=14)),
                stub(p, (0.22, 0, 0.14), (0.36, 0, 0.26), 0.08, 0.07), 0.04)
    d = join(d, head, 0.035)
    d = join(d, stub(m, (0.1, 0.21, 0.1), (0.17, 0.32, 0.045), 0.09, 0.08), 0.035)      # foreleg
    d = join(d, stub(m, (-0.2, 0.2, 0.1), (-0.29, 0.29, 0.045), 0.09, 0.08), 0.035)    # hind leg
    d = join(d, stub(p, (-0.33, 0, 0.08), (-0.42, 0, 0.045), 0.05, 0.036), 0.03)       # tail
    return stand(d, p)


def squirrel(p):
    """The safecracker. It kept at the nut until it gave."""
    m = both(p)
    d = egg(p, (0, 0, 0.24), (0.17, 0.16, 0.23), rot(pitch=8))
    d = join(d, egg(p, (0.1, 0, 0.52), (0.135, 0.125, 0.12)), 0.06)              # head
    d = join(d, egg(p, (0.21, 0, 0.5), (0.06, 0.065, 0.055)), 0.035)             # snout
    d = join(d, stub(m, (0.06, 0.08, 0.61), (0.05, 0.1, 0.685), 0.05, 0.034), 0.02)    # ear, round
    tail = join(stub(p, (-0.2, 0, 0.1), (-0.36, 0, 0.38), 0.11, 0.13),
                stub(p, (-0.36, 0, 0.38), (-0.26, 0, 0.7), 0.13, 0.11), 0.05)
    d = join(d, join(tail, egg(p, (-0.16, 0, 0.77), (0.11, 0.1, 0.09)), 0.05), 0.04)   # tail, an S
    d = join(d, stub(m, (0.07, 0.12, 0.36), (0.2, 0.065, 0.37), 0.05, 0.045), 0.03)    # arm
    d = join(d, egg(p, (0.225, 0, 0.37), (0.075, 0.075, 0.09)), 0.015)           # the nut
    d = join(d, egg(m, (0.1, 0.11, 0.04), (0.11, 0.06, 0.05)), 0.03)             # feet
    return stand(d, p)


def _rocker(p):
    """A curved plank under the horse: the low arc of a big circle, its edges rounded."""
    arc = np.abs(np.hypot(p[..., 0], p[..., 2] - 0.78) - 0.74) - 0.036
    d = both_of(arc, np.abs(p[..., 1]) - 0.11, 0.03)
    d = both_of(d, np.abs(p[..., 0]) - 0.4, 0.03)
    return both_of(d, p[..., 2] - 0.4, 0.03) - 0.014


def horse(p):
    """The cavalry. It arrives at a gallop, on rockers."""
    m = both(p)
    d = stub(p, (-0.15, 0, 0.47), (0.1, 0, 0.47), 0.135, 0.13)
    d = join(d, stub(m, (0.1, 0.07, 0.42), (0.28, 0.085, 0.17), 0.07, 0.056), 0.04)    # foreleg, flung forward
    d = join(d, stub(m, (-0.16, 0.07, 0.42), (-0.32, 0.085, 0.18), 0.075, 0.056), 0.04)  # hind leg, flung back
    d = join(d, stub(p, (0.12, 0, 0.52), (0.23, 0, 0.74), 0.105, 0.08), 0.05)    # neck
    d = join(d, egg(p, (0.31, 0, 0.75), (0.135, 0.078, 0.082), rot(pitch=-32)), 0.04)  # head
    d = join(d, stub(m, (0.215, 0.05, 0.81), (0.2, 0.07, 0.895), 0.044, 0.026), 0.02)  # ear
    d = join(d, stub(p, (0.07, 0, 0.6), (0.18, 0, 0.83), 0.048, 0.042), 0.02)    # mane
    d = join(d, tube(p, [(-0.27, 0, 0.5), (-0.39, 0, 0.45), (-0.43, 0, 0.32)], [0.06, 0.052, 0.042]), 0.03)   # tail, flying
    return stand(join(d, _rocker(p), 0.025), p)


PIVOT = ((-0.02, 0, 0.0), (-0.02, 0, 0.2), 0.16, 0.07)   # the seesaw's fulcrum


def dachshund(p):
    """The seesaw. One long dog across a pivot, up at one end and down at the other."""
    m = both(p)
    d = stub(p, (-0.3, 0, 0.23), (0.24, 0, 0.4), 0.12, 0.115)                    # the plank
    d = join(d, stub(m, (-0.27, 0.08, 0.18), (-0.3, 0.09, 0.05), 0.065, 0.055), 0.03)   # hind leg, down
    d = join(d, stub(m, (0.2, 0.08, 0.33), (0.25, 0.09, 0.21), 0.065, 0.055), 0.03)     # foreleg, in the air
    d = join(d, egg(p, (0.36, 0, 0.51), (0.135, 0.105, 0.1), rot(pitch=-4)), 0.05)      # head
    d = join(d, stub(p, (0.42, 0, 0.495), (0.535, 0, 0.475), 0.07, 0.052), 0.03) # snout
    d = join(d, egg(m, (0.31, 0.105, 0.46), (0.06, 0.04, 0.115), rot(roll=12)), 0.02)   # ear
    d = join(d, stub(p, (-0.39, 0, 0.26), (-0.485, 0, 0.42), 0.055, 0.04), 0.03) # tail
    d = join(d, stub(p, *PIVOT), 0.02)                                           # the pivot
    return stand(d, p)


def goose(p):
    """The pillow fight. Wings up, neck out, feathers about to fly."""
    m = both(p)
    d = egg(p, (-0.08, 0, 0.22), (0.25, 0.19, 0.19))
    d = join(d, egg(p, (0.06, 0, 0.26), (0.14, 0.15, 0.16)), 0.06)               # breast
    d = join(d, tube(p, [(0.1, 0, 0.32), (0.2, 0, 0.52), (0.3, 0, 0.68)], [0.095, 0.075, 0.066]), 0.05)   # neck, out
    d = join(d, egg(p, (0.33, 0, 0.72), (0.095, 0.082, 0.078)), 0.03)            # head
    d = join(d, egg(p, *BILL), 0.02)                                             # bill, flat
    d = join(d, blade(m, (-0.15, 0.19, 0.5), (0.25, 0.048, 0.115), rot(yaw=-8, pitch=52, roll=-24), 0.42), 0.035)   # wing, up
    d = join(d, stub(p, (-0.28, 0, 0.26), (-0.4, 0, 0.4), 0.09, 0.046), 0.04)    # tail
    d = join(d, egg(m, (0.03, 0.1, 0.035), (0.1, 0.065, 0.045)), 0.03)           # feet
    return stand(d, p)


BILL = ((0.445, 0, 0.7), (0.095, 0.058, 0.04), rot(pitch=-8))   # the goose's


PERCH = ((0, 0, 0.0), (0, 0, 0.15), 0.165, 0.14)   # the parrot's stump


def parrot(p):
    """The jinx. It says what you say, when you say it."""
    m = both(p)
    d = egg(p, (0, 0, 0.42), (0.18, 0.19, 0.25), rot(pitch=8))
    d = join(d, egg(p, (0.06, 0, 0.69), (0.16, 0.16, 0.145)), 0.06)              # head
    d = join(d, _beak(p), 0.02)
    d = join(d, egg(m, (-0.04, 0.175, 0.42), (0.11, 0.05, 0.2), rot(pitch=10)), 0.03)   # wing
    d = join(d, stub(p, (-0.1, 0, 0.3), (-0.31, 0, 0.04), 0.09, 0.06), 0.04)     # tail, long, down past the perch
    d = join(d, egg(m, (0.1, 0.075, 0.175), (0.06, 0.045, 0.04)), 0.02)          # feet
    d = join(d, stub(p, *PERCH), 0.02)                                           # the perch
    return stand(d, p)


def _beak(p):
    """A parrot's beak: a round hook, bare clay."""
    return join(egg(p, (0.21, 0, 0.68), (0.09, 0.072, 0.1), rot(pitch=-28)),
                stub(p, (0.265, 0, 0.64), (0.245, 0, 0.545), 0.052, 0.028), 0.025)


def pelican(p):
    """The potluck. Everyone brought something, and it all went in the one bill."""
    m = both(p)
    d = egg(p, (-0.1, 0, 0.24), (0.24, 0.19, 0.21))
    d = join(d, tube(p, [(0.0, 0, 0.36), (0.03, 0, 0.52), (0.08, 0, 0.63)], [0.09, 0.076, 0.07]), 0.05)   # neck
    d = join(d, egg(p, (0.1, 0, 0.67), (0.1, 0.09, 0.085)), 0.03)                # head
    d = join(d, stub(p, (0.16, 0, 0.665), (0.46, 0, 0.47), 0.052, 0.034), 0.03)  # bill
    d = join(d, egg(p, (0.3, 0, 0.46), (0.165, 0.088, 0.115), rot(pitch=-32)), 0.035)  # pouch, full
    d = join(d, egg(m, (-0.12, 0.17, 0.27), (0.17, 0.06, 0.13), rot(pitch=-10)), 0.04)  # wing
    d = join(d, stub(p, (-0.28, 0, 0.26), (-0.38, 0, 0.32), 0.08, 0.045), 0.04)  # tail
    d = join(d, egg(m, (0.02, 0.09, 0.035), (0.1, 0.06, 0.045)), 0.03)           # feet
    return stand(d, p)


def butterfly(p):
    """The hinge. Two wings on one body: one letter that closed two words."""
    m = both(p)
    d = stub(p, (0, 0, 0.12), (0, 0, 0.47), 0.074, 0.062)
    d = join(d, egg(p, (0.01, 0, 0.59), (0.085, 0.085, 0.085)), 0.03)            # head
    d = join(d, stub(m, (0.01, 0.035, 0.66), (0.02, 0.11, 0.8), 0.032, 0.042), 0.015)  # antenna
    d = join(d, egg(m, (-0.03, 0.23, 0.52), (0.05, 0.21, 0.2), rot(yaw=-20, roll=18)), 0.03)    # upper wing
    d = join(d, egg(m, (-0.03, 0.19, 0.2), (0.05, 0.175, 0.175), rot(yaw=-20, roll=-12)), 0.03)  # lower wing
    return stand(d, p)


def ladybird(p):
    """The dominoes. A back full of pips."""
    m = both(p)
    d = egg(p, (-0.04, 0, 0.1), (0.33, 0.31, 0.32))
    d = press(d, np.abs(p[..., 1]), 0.02, 0.014)                                 # the line down its back
    d = join(d, egg(p, (0.3, 0, 0.14), (0.135, 0.185, 0.135)), 0.03)             # head
    d = join(d, stub(m, (0.36, 0.075, 0.21), (0.42, 0.12, 0.3), 0.032, 0.042), 0.015)  # antenna
    for x in (-0.2, 0.0, 0.18):
        d = join(d, egg(m, (x, 0.31, 0.035), (0.06, 0.055, 0.045)), 0.02)        # feet
    return stand(d, p)


def octopus(p):
    """All hands. Eight of them, every one in."""
    d = egg(p, (0, 0, 0.46), (0.235, 0.235, 0.28))
    for i in range(8):
        a = math.radians(22.5 + 45 * i)
        c, s = math.cos(a), math.sin(a)
        arm = join(stub(p, (0.1 * c, 0.1 * s, 0.24), (0.33 * c, 0.33 * s, 0.065), 0.088, 0.068),
                   egg(p, (0.395 * c, 0.395 * s, 0.115), (0.07, 0.07, 0.082)), 0.03)   # the tip, curled up
        d = join(d, arm, 0.035)
    return stand(d, p)


def pig(p):
    """The hunt. Snout out, after the truffle."""
    m = both(p)
    d = egg(p, (-0.06, 0, 0.3), (0.27, 0.215, 0.215))
    d = join(d, stub(m, (0.09, 0.1, 0.2), (0.11, 0.11, 0.04), 0.075, 0.065), 0.04)     # foreleg
    d = join(d, stub(m, (-0.21, 0.1, 0.2), (-0.23, 0.11, 0.04), 0.08, 0.065), 0.04)    # hind leg
    d = join(d, egg(p, (0.24, 0, 0.32), (0.165, 0.155, 0.145), rot(pitch=-12)), 0.06)  # head
    d = join(d, stub(p, (0.34, 0, 0.29), (0.43, 0, 0.265), 0.09, 0.085), 0.03)   # snout
    d = join(d, egg(p, (0.465, 0, 0.26), (0.03, 0.088, 0.082), rot(pitch=-12)), 0.012)  # its flat end
    d = join(d, egg(m, (0.2, 0.125, 0.495), (0.056, 0.036, 0.088), rot(pitch=-14, roll=-20)), 0.025)   # ear, upright
    d = join(d, hoop(p, (-0.36, 0, 0.4), 0.05, 0.034), 0.02)                     # tail, one curl
    return stand(d, p)


SPOUT = (0.12, 0.42)   # where the whale blows, and the height the bare clay starts at


def _spout(p):
    """The whale's spout: a short stem and three fat drops, one up and one falling each way."""
    x = SPOUT[0]
    d = stub(p, (x, 0, 0.36), (x, 0, 0.5), 0.062, 0.056)
    d = join(d, egg(p, (x, 0, 0.62), (0.062, 0.06, 0.095)), 0.035)
    for s in (1, -1):
        d = join(d, egg(p, (x + 0.115 * s, 0, 0.555), (0.058, 0.056, 0.088), rot(pitch=-55 * s)), 0.035)
    return d


def whale(p):
    """The second wind. Up for air, then down again to finish."""
    m = both(p)
    d = egg(p, (0.04, 0, 0.19), (0.33, 0.22, 0.21))
    d = join(d, stub(p, (-0.2, 0, 0.2), (-0.38, 0, 0.46), 0.12, 0.06), 0.06)     # tail stock
    d = join(d, egg(m, (-0.41, 0.1, 0.53), (0.075, 0.13, 0.044), rot(yaw=22)), 0.03)   # fluke
    d = join(d, egg(m, (0.1, 0.22, 0.07), (0.11, 0.075, 0.042), rot(yaw=-25)), 0.03)   # flipper
    d = join(d, _spout(p), 0.02)
    return stand(d, p)


COIL = (-0.07, 0.0, 0.37)   # the snail shell's centre


def _coil(p):
    """The snail's shell: a thick disc on edge, one spiral pressed into each face, fading at the rim."""
    d = egg(p, COIL, (0.27, 0.15, 0.27))
    u, v = p[..., 0] - COIL[0], p[..., 2] - COIL[2]
    r = np.hypot(u, v)
    turn = r / 0.095 - np.arctan2(v, u) / (2 * math.pi)
    line = np.abs(turn - np.round(turn)) * 0.095
    return press(d, line, 0.028 * np.clip((0.255 - r) / 0.045, 0, 1), 0.017)


def snail(p):
    """The slow cooker. Many sittings. It gets there."""
    m = both(p)
    d = egg(p, (0.0, 0, 0.05), (0.42, 0.125, 0.1))                               # foot
    d = join(d, stub(p, (0.24, 0, 0.09), (0.36, 0, 0.3), 0.09, 0.08), 0.04)      # neck
    d = join(d, egg(p, (0.38, 0, 0.33), (0.09, 0.085, 0.08)), 0.03)              # head
    d = join(d, stub(m, (0.38, 0.045, 0.38), (0.42, 0.09, 0.53), 0.034, 0.046), 0.015)  # horn
    d = join(d, _coil(p), 0.03)
    return stand(d, p)


def roadrunner(p):
    """The blitz. Head out, tail out, mid stride and already past you."""
    m = both(p)
    d = egg(p, (-0.02, 0, 0.38), (0.2, 0.15, 0.14), rot(pitch=-4))               # body, level
    d = join(d, stub(p, (0.1, 0, 0.42), (0.24, 0, 0.52), 0.09, 0.076), 0.045)    # neck, stretched
    d = join(d, egg(p, (0.29, 0, 0.56), (0.105, 0.09, 0.085)), 0.03)             # head
    d = join(d, stub(p, (0.36, 0, 0.555), (0.475, 0, 0.535), 0.052, 0.03), 0.02) # beak
    d = join(d, egg(p, (0.225, 0, 0.665), (0.115, 0.042, 0.058), rot(pitch=32)), 0.02)   # crest, blown back
    d = join(d, stub(p, (-0.17, 0, 0.42), (-0.42, 0, 0.61), 0.085, 0.05), 0.045) # tail, straight out
    d = join(d, egg(m, (-0.03, 0.14, 0.4), (0.14, 0.046, 0.09)), 0.03)           # wing, tucked
    d = join(d, stub(p, (0.03, 0.075, 0.3), (0.18, 0.085, 0.07), 0.066, 0.056), 0.03)   # one leg forward
    d = join(d, egg(p, (0.225, 0.085, 0.038), (0.09, 0.056, 0.044)), 0.02)
    d = join(d, stub(p, (-0.05, -0.075, 0.3), (-0.21, -0.085, 0.075), 0.066, 0.056), 0.03)  # one leg back
    d = join(d, egg(p, (-0.24, -0.085, 0.04), (0.09, 0.056, 0.046)), 0.02)
    return stand(d, p)


def bee(p):
    """The rush hour. Busy."""
    m = both(p)
    d = egg(p, (-0.07, 0, 0.225), (0.27, 0.215, 0.205))                          # abdomen
    d = join(d, egg(p, (0.25, 0, 0.245), (0.14, 0.16, 0.15)), 0.04)              # head
    d = join(d, stub(p, (-0.3, 0, 0.21), (-0.41, 0, 0.17), 0.062, 0.03), 0.03)   # sting
    d = join(d, stub(m, (0.3, 0.07, 0.365), (0.37, 0.11, 0.475), 0.032, 0.042), 0.015)  # antenna
    d = join(d, egg(m, WING[0], WING[1], WING[2]), 0.03)                         # wing
    for x in (-0.17, -0.03, 0.11):
        d = join(d, egg(m, (x, 0.11, 0.065), (0.055, 0.05, 0.075)), 0.03)        # feet, six, tucked under
    return stand(d, p)


WING = ((-0.07, 0.11, 0.485), (0.17, 0.048, 0.125), rot(yaw=-20, pitch=28, roll=-38))   # the bee's


BEADS = [(-0.4 + 0.125 * i, 0.118 + 0.2 * math.sin(math.pi * i / 5)) for i in range(6)]   # the caterpillar's, tail first


def caterpillar(p):
    """The wave. One after another, down the line."""
    m = both(p)
    d = egg(p, (0.37, 0, 0.2), (0.155, 0.155, 0.15))                             # head
    for x, z in BEADS:
        d = join(d, egg(p, (x, 0, z), (0.115, 0.128, 0.118)), 0.016)             # a square each
    d = join(d, stub(m, (0.4, 0.065, 0.32), (0.45, 0.105, 0.44), 0.032, 0.042), 0.015)   # antenna
    return stand(d, p)


def camel(p):
    """The slow burn. One sitting, and it stayed sat."""
    m = both(p)
    d = egg(p, (-0.05, 0, 0.21), (0.3, 0.19, 0.18))
    d = join(d, egg(p, (-0.18, 0, 0.385), (0.12, 0.13, 0.155)), 0.055)           # hump
    d = join(d, egg(p, (0.06, 0, 0.38), (0.115, 0.125, 0.145)), 0.055)           # hump
    d = join(d, tube(p, [(0.2, 0, 0.26), (0.31, 0, 0.42), (0.34, 0, 0.6)], [0.1, 0.08, 0.07]), 0.05)   # neck, a slow curve
    d = join(d, egg(p, (0.41, 0, 0.645), (0.125, 0.08, 0.075), rot(pitch=-10)), 0.03)   # head
    d = join(d, egg(p, (0.5, 0, 0.61), (0.06, 0.066, 0.062)), 0.03)              # its soft nose
    d = join(d, egg(m, (0.335, 0.066, 0.705), (0.036, 0.032, 0.046)), 0.015)     # ear, small
    d = join(d, egg(m, (0.16, 0.135, 0.07), (0.115, 0.066, 0.072)), 0.04)        # foreleg, folded
    d = join(d, egg(m, (-0.2, 0.145, 0.075), (0.13, 0.072, 0.078)), 0.04)        # hind leg, folded
    d = join(d, stub(p, (-0.33, 0, 0.24), (-0.4, 0, 0.1), 0.048, 0.038), 0.03)   # tail
    return stand(d, p)


# Six chicks: where each sits, and the way it looks (degrees off straight ahead). The back ones sit
# higher, so every face shows over the one in front.
CHICKS = [(0.155, 0.112, 0.2, 20), (0.155, -0.112, 0.2, -20), (-0.04, 0.19, 0.25, 34), (-0.04, -0.19, 0.25, -34),
          (0.0, 0.0, 0.31, 0), (-0.17, 0.0, 0.37, 0)]


def _look(deg, up=20.0):
    a, e = math.radians(deg), math.radians(up)
    return np.array([math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e)])


def chicks(p):
    """The full house. Six in the nest, shoulder to shoulder, every one looking out."""
    d = join(ring(p, 0.06, 0.3, 0.085), egg(p, (0, 0, 0.03), (0.3, 0.3, 0.07)), 0.03)   # nest
    for x, y, z, deg in CHICKS:
        c = np.array([x, y, z])
        d = join(d, egg(p, c, (0.115, 0.115, 0.12)), 0.012)
        b = _look(deg)
        d = join(d, stub(p, c + 0.085 * b, c + 0.165 * b, 0.046, 0.02), 0.012)   # beak, a point
    return stand(d, p)


HORN = (0.19, 0.15, 0.47)   # the middle of the ram's horn


def _horn(p):
    """A ram's horn: a thick coil on edge beside the head, one spiral pressed into its face."""
    d = egg(p, HORN, (0.115, 0.06, 0.115))
    u, v = p[..., 0] - HORN[0], p[..., 2] - HORN[2]
    r = np.hypot(u, v)
    turn = r / 0.075 - np.arctan2(v, u) / (2 * math.pi)
    line = np.abs(turn - np.round(turn)) * 0.075
    return press(d, line, 0.024 * np.clip((0.105 - r) / 0.03, 0, 1), 0.015)


# The ram's wool: lumps along the back, the rump and each flank.
WOOL = [((-0.25, 0.0, 0.52), 0.13), ((-0.06, 0.0, 0.55), 0.135), ((0.09, 0.0, 0.5), 0.12), ((-0.33, 0.0, 0.4), 0.12),
        ((-0.2, 0.12, 0.42), 0.13), ((0.0, 0.12, 0.42), 0.125)]


def ram(p):
    """The veto. Head down. No."""
    m = both(p)
    d = egg(p, (-0.1, 0, 0.42), (0.25, 0.2, 0.2))                                # all wool
    for c, r in WOOL:
        d = join(d, egg(m, c, (r, r, r)), 0.045)
    d = join(d, stub(m, (0.06, 0.1, 0.28), (0.12, 0.105, 0.04), 0.075, 0.062), 0.035)   # foreleg, braced
    d = join(d, stub(m, (-0.2, 0.1, 0.28), (-0.24, 0.105, 0.04), 0.075, 0.062), 0.035)  # hind leg
    d = join(d, egg(p, (0.31, 0, 0.35), (0.16, 0.105, 0.11), rot(pitch=-40)), 0.04)     # head, lowered
    d = join(d, _horn(m), 0.02)                                                  # horn, curled
    d = join(d, egg(p, (-0.41, 0, 0.44), (0.05, 0.05, 0.05)), 0.02)              # tail
    return stand(d, p)


# ---- where the clay is left bare (negative inside the reserve) ----

def _foot(p):
    """The foot ring: the glaze stops a little above the tile, its line wavering as a dipped one does."""
    a = np.arctan2(p[..., 1], p[..., 0])
    return p[..., 2] - (FOOT + 0.006 * np.sin(5 * a + 0.7) + 0.003 * np.sin(11 * a))


def _also(p, *reserves):
    return np.minimum.reduce([_foot(p), *reserves])


def bare_plain(p):
    return _foot(p)


def bare_peacock(p):
    """The fan's eyes: four dots of bare clay on its face, two each side of the head."""
    dots = []
    for a in (24, 58, 122, 156):
        l = np.array([0.05, 0.29 * math.cos(math.radians(a)), 0.29 * math.sin(math.radians(a))], F32)
        dots.append(egg(p, FAN[0] + FAN[1] @ l, (0.062, 0.062, 0.062)))
    return _also(p, *dots)


def bare_penguin(p):
    return _also(p, egg(p, (0.2, 0, 0.3), (0.19, 0.185, 0.255)))


def bare_owl(p):
    return _also(p, egg(both(p), OWL_DISH[0], np.array(OWL_DISH[1]) + 0.01))


def bare_zebra(p):
    """Stripes, wide enough to read on a phone. The mane, the nose and the tail's tuft are dipped whole."""
    stripes = (np.cos(2 * math.pi * (p[..., 0] + 0.3 * p[..., 2]) / 0.125) + 0.1) * 0.02
    whole = np.minimum.reduce([_mane(p) - 0.012, egg(p, (0.46, 0, 0.64), (0.085, 0.1, 0.09)),
                               egg(p, (-0.42, 0, 0.2), (0.07, 0.07, 0.085))])
    return _also(p, np.maximum.reduce([stripes, 0.13 - p[..., 2], -whole]))


def bare_hen(p):
    return _also(p, np.maximum(ring(p, 0.05, NEST[0], NEST[1] + 0.012, NEST[2]), p[..., 2] - 0.1))


def bare_tortoise(p):
    return _also(p, 0.012 - _shell(p))


def bare_squirrel(p):
    return _also(p, egg(p, (0.225, 0, 0.37), (0.085, 0.085, 0.1)))


def bare_horse(p):
    return _also(p, _rocker(p) - 0.012)


def bare_dachshund(p):
    return _also(p, np.maximum(stub(p, *PIVOT) - 0.012, p[..., 2] - 0.185))


def bare_goose(p):
    return _also(p, np.maximum(egg(p, BILL[0], np.array(BILL[1]) + 0.012, BILL[2]), 0.375 - p[..., 0]))


def bare_parrot(p):
    return _also(p, np.maximum(stub(p, *PERCH) - 0.012, p[..., 2] - 0.15),
                 np.maximum(_beak(p) - 0.01, 0.168 - p[..., 0]))


def bare_butterfly(p):
    return _also(p, egg(both(p), (-0.03, 0.28, 0.55), (0.1, 0.07, 0.07)), egg(both(p), (-0.03, 0.22, 0.19), (0.1, 0.05, 0.05)))


def bare_ladybird(p):
    m = both(p)
    pips = []
    for x, y in ((-0.2, 0.15), (0.0, 0.2), (0.15, 0.1)):
        z = 0.1 + 0.32 * math.sqrt(1 - ((x + 0.04) / 0.33) ** 2 - (y / 0.31) ** 2)
        pips.append(egg(m, (x, y, z), (0.07, 0.07, 0.07)))
    return _also(p, 0.275 - p[..., 0], *pips)


def bare_whale(p):
    return _also(p, np.maximum(_spout(p) - 0.012, SPOUT[1] - p[..., 2]))


def bare_snail(p):
    return _also(p, 0.012 - _coil(p))


def bare_bee(p):
    x = p[..., 0]
    bands = np.minimum.reduce([np.abs(x + 0.23), np.abs(x + 0.09), np.abs(x - 0.05)]) - 0.035
    return _also(p, np.maximum.reduce([bands, 0.075 - p[..., 2], x - 0.12]),
                 egg(both(p), WING[0], np.array(WING[1]) + 0.012, WING[2]))


def bare_chicks(p):
    return _also(p, np.maximum(p[..., 2] - 0.125, 0.2 - np.hypot(p[..., 0], p[..., 1])))


# One entry per title kind, in the catalogue's order (vectors/endgame/titles/keys.json).
#   kind     the title it stands for, and `animal`, its own name here and in every file
#   wears    one: a person's glaze. shared: two or more people's, in bands. room: the whole room's
#            colours in bands. nobody: it stays bisque
#   squares  whether the title has squares on the board for it to rise from
#   present  the turn that shows it best to a camera at -y (it faces +x)
#   eyes     each a point inside a head, the way one eye looks out from it and its radius; the
#            other eye mirrors it across the figure, unless it is one eye alone (one)
def _fig(kind, animal, sdf, wears="one", squares=True, bare=bare_plain, present=-140, eyes=()):
    return animal, dict(kind=kind, sdf=sdf, wears=wears, squares=squares, bare=bare, present=present, eyes=list(eyes))


def _eye(at, out, r, one=False):
    return dict(at=at, out=out, r=r, one=one)


def _faces():
    """Each chick's two eyes, either side of its own beak."""
    eyes = []
    for x, y, z, deg in CHICKS:
        for side in (30, -30):
            eyes.append(_eye((x, y, z), tuple(_look(deg + side, 24)), 0.03, one=True))
    return eyes


FIGURES = dict([
    _fig("sprinter", "hare", hare, present=-152, eyes=[_eye((0.27, 0, 0.33), (0.5, 0.8, 0.33), 0.044)]),
    _fig("headliner", "peacock", peacock, bare=bare_peacock, present=-100, eyes=[_eye((0.185, 0, 0.66), (0.6, 0.75, 0.3), 0.03)]),
    _fig("ice-breaker", "penguin", penguin, bare=bare_penguin, present=-116, eyes=[_eye((0.03, 0, 0.6), (0.78, 0.56, 0.28), 0.05)]),
    _fig("can-opener", "crab", crab, present=-98, eyes=[_eye((0.2, 0.09, 0.36), (0.9, 0.15, 0.4), 0.036)]),
    _fig("saboteur", "cat", cat, present=-108, eyes=[_eye((0.06, 0, 0.58), (0.8, 0.5, 0.25), 0.044)]),
    _fig("proofreader", "owl", owl, bare=bare_owl, present=-104, eyes=[_eye((0.1, OWL_DISH[0][1], 0.6), (1, 0, 0), 0.062)]),
    _fig("referee", "zebra", zebra, bare=bare_zebra, present=-150, eyes=[_eye((0.35, 0, 0.7), (0.2, 0.95, 0.35), 0.032)]),
    _fig("house-sitter", "hen", hen, bare=bare_hen, present=-140, eyes=[_eye((0.25, 0, 0.56), (0.5, 0.84, 0.2), 0.04)]),
    _fig("bloodhound", "hound", hound, present=-140, eyes=[_eye((0.2, 0, 0.4), (0.62, 0.55, 0.55), 0.038)]),
    _fig("closer", "tortoise", tortoise, bare=bare_tortoise, present=-140, eyes=[_eye((0.4, 0, 0.3), (0.45, 0.83, 0.33), 0.038)]),
    _fig("safecracker", "squirrel", squirrel, bare=bare_squirrel, present=-150, eyes=[_eye((0.1, 0, 0.52), (0.6, 0.75, 0.3), 0.038)]),
    _fig("cavalry", "horse", horse, bare=bare_horse, present=-155, eyes=[_eye((0.31, 0, 0.75), (0.2, 0.95, 0.35), 0.032)]),
    _fig("seesaw", "dachshund", dachshund, "shared", bare=bare_dachshund, present=-165, eyes=[_eye((0.36, 0, 0.51), (0.45, 0.8, 0.4), 0.034)]),
    _fig("pillow-fight", "goose", goose, "shared", bare=bare_goose, present=-150, eyes=[_eye((0.33, 0, 0.72), (0.4, 0.9, 0.25), 0.032)]),
    _fig("jinx", "parrot", parrot, "shared", bare=bare_parrot, present=-135, eyes=[_eye((0.06, 0, 0.69), (0.6, 0.75, 0.3), 0.042)]),
    _fig("potluck", "pelican", pelican, "shared", present=-152, eyes=[_eye((0.1, 0, 0.67), (0.45, 0.85, 0.3), 0.032)]),
    _fig("hinge", "butterfly", butterfly, bare=bare_butterfly, present=-102, eyes=[_eye((0.01, 0, 0.59), (0.85, 0.45, 0.25), 0.03)]),
    _fig("dominoes", "ladybird", ladybird, bare=bare_ladybird, present=-128, eyes=[_eye((0.3, 0, 0.14), (0.75, 0.5, 0.5), 0.04)]),
    _fig("all-hands", "octopus", octopus, "room", present=-100, eyes=[_eye((0, 0, 0.46), (0.9, 0.38, 0.05), 0.046)]),
    _fig("hunt", "pig", pig, "room", present=-150, eyes=[_eye((0.24, 0, 0.32), (0.5, 0.75, 0.45), 0.038)]),
    _fig("second-wind", "whale", whale, "room", bare=bare_whale, present=-150, eyes=[_eye((0.04, 0, 0.19), (0.78, 0.6, 0.12), 0.038)]),
    _fig("slow-cooker", "snail", snail, "room", bare=bare_snail, present=-160, eyes=[_eye((0.42, 0.09, 0.5), (0.6, 0.3, 0.75), 0.03)]),
    _fig("blitz", "roadrunner", roadrunner, "room", present=-158, eyes=[_eye((0.29, 0, 0.56), (0.3, 0.9, 0.3), 0.034)]),
    _fig("rush-hour", "bee", bee, "room", bare=bare_bee, present=-148, eyes=[_eye((0.25, 0, 0.245), (0.7, 0.65, 0.3), 0.046)]),
    _fig("wave", "caterpillar", caterpillar, "room", present=-160, eyes=[_eye((0.37, 0, 0.2), (0.7, 0.65, 0.3), 0.044)]),
    _fig("slow-burn", "camel", camel, "room", present=-155, eyes=[_eye((0.41, 0, 0.645), (0.25, 0.93, 0.3), 0.03)]),
    _fig("full-house", "chicks", chicks, "room", bare=bare_chicks, present=-90, eyes=_faces()),
    _fig("veto", "ram", ram, "nobody", present=-140, eyes=[_eye((0.31, 0, 0.35), (0.6, 0.6, 0.3), 0.036)]),
])
ORDER = list(FIGURES)
KIND = {f["kind"]: name for name, f in FIGURES.items()}

LO = np.array([-0.6, -0.56, -0.03], F32)
HI = np.array([0.6, 0.56, 0.96], F32)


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


PUFF = 0.19   # how much fatter than itself a figure is when it starts to come up


def clay(sdf, p, centre, t, tall):
    """The clay `t` of the way from a pat to a figure `tall` high. A mound is pulled up from the
    pat, taller before it is wider, and the pat sinks away under it. The figure comes up inside the
    mound swollen, every part fat and run into its neighbours, as a lump is before it is worked;
    then the swelling goes and the parts draw apart. Nothing is ever thinner than the figure
    itself, so nothing spikes, and no part arrives cut off from the rest."""
    q = p - centre
    up = min(1.0, t / 0.55); up = up * up * (3 - 2 * up)
    r = np.array([0.4 + 0.3 * t * t, 0.4 + 0.3 * t * t, 0.13 + (1.3 * tall - 0.13) * up], F32)
    swollen = sdf(p) - F32(PUFF * (1 - t) ** 1.6)
    risen = -join(-swollen, -egg(q, (0, 0, 0), r), 0.06)
    return join(risen, pat(q) + F32(0.2 * t), 0.07)


def build(name, h=0.005, log=print, morph=None):
    """The figure's mesh in squares: vertices, quads, and the two glaze numbers on each vertex.
    `morph` (0 to 1) gives the clay on its way from a pat to the figure, placed as the finished
    figure is and with no glaze numbers: bisque only."""
    fig = FIGURES[name]
    if morph is None:
        F = sample(fig["sdf"], h)
    else:
        cx, s, tall = FITS[name]
        centre = np.array([cx, 0, 0], F32)
        F = sample(lambda p: clay(fig["sdf"], p, centre, morph, tall), h)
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
    cx, s = fit(P)
    FITS[name] = (cx, s, float(P[:, 2].max()))
    P = (P - np.array([cx, 0, 0], F32)) * F32(s)
    lo, hi = P.min(0), P.max(0)
    log(f"{name}: {len(P)} verts, scale {s:.3f}, x {lo[0]:.3f}..{hi[0]:.3f} y {lo[1]:.3f}..{hi[1]:.3f} "
        f"height {hi[2]:.3f}, cav {np.percentile(cav, 2):.0f}..{np.percentile(cav, 98):.0f}")
    return dict(verts=P, quads=Q, cav=cav, glz=glz, height=float(hi[2]), cx=cx, scale=s)


FITS = {}   # each built figure's fit and height, for its morph frames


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
