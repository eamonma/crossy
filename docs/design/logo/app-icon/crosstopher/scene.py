"""Crossy app icon, Crosstopher: one of the crossword's black squares, come alive. A glazed ink tile with two
bone enamel eyes sits in a grid of bone porcelain cells and glances at the gold cursor cell beside him
(someone else's move). Rendered by render.sh, which holds the shipped parameters; everything below is the
scene and its options. The ground is composited afterwards (comp.py) onto the mode's token.

Runs inside Blender 5.3 (Cycles, OptiX GPU):
  blender -b --factory-startup -P scene.py -- --mode light|dark|tint --out OUT.png [--samples N] [--px N] [--set k=v ...]

Every option is a key in P below, set with --set k=v (values parse as JSON, else stay strings). A key written
MODE:k=v (light:, dark:, tint:) applies only when rendering that mode, after all the plain keys, so one arg
list can carry the whole family: the shipped icon passes its tinted lighting as tint:key_e=150 and so on.

Him (the body, "Blok"): a tile, rounded square in plan, edge rolled, front face crowned.
  a, b, c          half width, half height, half depth          rc, rb, crown   plan corner, edge roll, face swell
  bx, bz, by       position                                     roll, yaw, pitch  the hand-set lean, in degrees
  ink              glaze colour (#17161A shipped)                ink_rough, ink_coat, ink_coat_rough, ink_spec
  shape=super      the superellipsoid body (p, q) instead of the tile; body=bone|gold swaps his material
The eyes: a bone enamel inlay drawn as a mask over the face and pressed in as real geometry.
  eyes=0           no eyes                                      expr=NAME   an expression (EXPR below; 15 of them)
  eye_r            eye radius (0.22 shipped)                     eye_gap, eye_x, eye_z   spacing and centre
  eye_w, eye_h, eye_rr   eye box and corner roundness            look, look_amt   glance angle (deg) and how far
  pupil_r          pupil size as a fraction of the eye           pupil_w, pupil_h, pupil_rr
  hl, hl_r         the catchlight, on/off and size               lid, lid_lo, lid_tilt   upper and lower lids
  relief, relief_edge, pupil_relief   how deep the inlay sits    eye_col, eye_emit   enamel colour and glow
  eye_jit, eye_seed   hand-drawn unevenness (off when 0)
The grid: bone porcelain cells and the gold cursor, at pitch 2a + cell_gap.
  grid=i0,i1,j0,j1 fill that rectangle with bone cells (his own cell 0,0 and the gold cells are skipped)
  cells="i,j;i,j"  explicit bone cells instead                  gold_cells="i,j"   the gold cursor cell(s)
  cell_gap, cell_t, cell_rc, cell_rb, cell_crown, gold_crown    cell geometry
  cell_jit, cell_pj, seed   hand-set wobble: rotation in degrees and position as a fraction of the gap
  cell_col, cell_rough, cell_coat, cell_coat_rough, cell_tone   the grid's porcelain, apart from his eyes' bone
  gold_col (#D9A43A), gold_rough, gold_emit, gold_grad, gold_refl   the gold; gold_refl scales it in reflections
  cur_gx, cur_gz   where on the gold its one glint lands         pin_e, pin_size   the glint's light
  cur=1            a small free-standing gold cursor instead (cur_x, cur_z, cur_s, ...); tray=1 a bone tray
Camera: lens, frame (width of view), cam_el, cam_az, aim_x, aim_z.
Ground: wall=1 (a shadow catcher behind the grid) or floor=1 (under him); ground=HEX is its colour, which
  render.sh sets to the grout colour, the only place the ground shows. ground_glossy=1 lets the glaze see it.
Light (lights never appear in reflections; the glaze sees only the world):
  key_az, key_el, key_e, key_size, key_col   the key          fill_e, fill_col   the fill
  bounce_e, bounce_on                          bounce from below
  rim_e, dark_rim, rim_y, rim_col              warm rims (dark_rim applies in dark and tint)
  lamp_e, lamp_r, lamp_x, lamp_y, lamp_z, lamp_col, lamp_glossy   a point light at the gold: the cursor as a lamp
  diff_world, env_e, env_warm                  what diffuse rays see, and the reflected world's strength and warmth
The glaze's world, seen only by glossy rays: one slow sweep, no shapes.
  sw_auto=1 centres it on what his face mirrors; soft_lo, soft_hi are its ends across the face (sw_w wide),
  soft_hi2 the one brighter step that only the rolled top edge tilts far enough to catch (sw_w2 wide), and
  sw_gap holds the face's level a while past its range so a crowned face never reaches that line. That is
  what keeps the face one calm black with the highlight only along the top edge. limb darkens the
  directions beside and behind him so his outline stays crisp. sw_tilt, sw_bias, sw_p0, sw_p1 shape it.
  bcard_e, gcard_e, sheen_e: reflected cards and a sheen disc, all off in the shipped icon.
Tinted mode (--mode tint): every colour goes to its grey, lights go white, and these scale the result:
  tint_ink, tint_bone, tint_cell (the grid's darkness), tint_eye_emit (his eyes glow), tint_gold,
  tint_gold_emit, tint_env, tint_key, tint_fill, tint_exp. dark_exp applies in dark and tint; dark_gold_emit in dark.
Exposure: exposure, dark_exp, tint_exp (Khronos PBR Neutral view transform).
Scenes beyond the icon (the brand scenes round; share-card.sh renders the web share card, android.sh the
Android launcher layers). None of these change the icon at their defaults:
  --w N --h N      any aspect, in place of the square --px
  pattern=ROWS     a whole crossword as text, rows top to bottom split by "/": . bone, # ink, @ him,
                   g gold (the first carries the glint), * glowing bone, _ no cell
  inks="i,j;..."   flat ink cells; ink_t, ink_rc, ink_rb make them thick like him; ink_cell_coat, ink_cell_rough
  glow_cells, glow_e, glow_col   bone cells that glow
  gtilt=-90        tilts the grid into a floor he stands in
  lscale           pushes the lights out, keeping their energy at him, so a big grid lights evenly
  fstop, focus_dx  depth of field, focused on him (focus_dx shifts the focus point); cam_roll, aim_y
  body_on=0        hides him and leaves his cell empty; body_shadow=0 drops his shadow
  layer=bg|hold|fg the Android layers: no him; him with the grid held out; him with the grid as shadow catcher
  cells_glossy=0   keeps the grid out of his glaze
  cell_N           cell tessellation (96, the shipped icon; the brand scenes rendered at 72)
  wall_size        the shadow catcher's side (60, the shipped icon; 200 for big grids)
  gold_rough_k, floor_jit   accepted, unused
  expressions: waking, peek (one eye open), away, away-down
"""
import argparse, json, math, random, sys
import bpy, bmesh
import numpy as np
from mathutils import Matrix, Vector

ap = argparse.ArgumentParser()
ap.add_argument("--mode", default="light")
ap.add_argument("--out", required=True)
ap.add_argument("--samples", type=int, default=160)
ap.add_argument("--px", type=int, default=1024)
ap.add_argument("--w", type=int, default=0)
ap.add_argument("--h", type=int, default=0)
ap.add_argument("--set", nargs="*", default=[])
A = ap.parse_args(sys.argv[sys.argv.index("--") + 1:])
SET = {}
for kv in A.set:
    k, v = kv.split("=", 1)
    try: SET[k] = json.loads(v)
    except Exception: SET[k] = v

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene


def lin(h):
    c = [int(h.lstrip("#")[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


P = dict(
    # the block: half extents a (x), b (z), c (y, depth); p squares the plan, q pillows the section
    # shape="tile" (default): a rounded square in plan (corner rc) with a rolled edge (rb) and a crowned face
    shape="tile", rc=0.18, rb=0.085, crown=0.05,
    a=0.74, b=0.74, c=0.22, p=5.5, q=2.6, N=176, roll=-4.0, yaw=0.0, pitch=0.0, bx=0.0, bz=0.0, by=0.0,
    body="ink", ink="#1D1B18", bone="#EDEAE2", gold_col="#D9A43A",
    ink_rough=0.35, ink_coat=1.0, ink_coat_rough=0.05, ink_spec=0.5, ink_lift=1.0,
    bone_rough=0.35, bone_coat=1.0, bone_coat_rough=0.04,
    gold_rough=0.1, gold_emit=0.9, gold_grad=0.35, dark_gold_emit=None,
    # the eyes (body units): a rounded box hw=eye_r*eye_w, hh=eye_r*eye_h, corner eye_rr (1 = fully round)
    eyes=1, expr="watching", eye_r=0.165, eye_w=1.0, eye_h=1.0, eye_rr=1.0, eye_gap=0.44, eye_x=0.09, eye_z=0.15,
    look=10.0, look_amt=0.8, pupil_r=0.68, pupil_rr=1.0, pupil_w=1.0, pupil_h=1.0, lid=0.0, lid_lo=0.0, lid_tilt=0.0,
    hl=1.0, hl_r=0.28, eye_jit=0.0, eye_seed=2, relief=0.012, relief_edge=0.02, pupil_relief=0.0, tex=2048,
    eye_emit=0.2, tint_eye_emit=0.6, tint_ink=1.0, tint_bone=0.9, tint_cell=0.55,
    # the cursor it watches: a gold cell
    cur=0, cur_x=0.95, cur_z=0.62, cur_s=0.2, cur_t=0.07, cur_p=7.0, cur_q=3.0, cur_rc=0.05, cur_rb=0.025, cur_crown=0.012, cur_roll=7.0, cur_y=None,
    cur_gx=-0.25, cur_gz=0.3, tint_gold=0.75, tint_gold_emit=0.0,
    # neighbour cells: "i,j;i,j" grid offsets from the block, pitch = 2a + gap
    cells="", gold_cells="", cell_gap=0.06, cell_t=0.07, cell_p=9.0, cell_q=4.0, cell_rc=0.07, cell_rb=0.03, cell_crown=0.012, gold_crown=0.03, cell_jit=2.0, seed=4, cell_s=None,
    tray=0, tray_m=0.16, tray_t=0.08,
    # camera
    lens=85.0, frame=2.3, cam_el=0.0, cam_az=0.0, aim_x=0.0, aim_z=0.0,
    wall=1, wall_y=None, floor=0, ground=None, ground_glossy=0,
    # light: the Disco Grid final4 set (rig=soft)
    key_az=-115.0, key_el=50.0, key_e=700.0, key_size=3.0, fill_e=90.0, bounce_e=60.0,
    rim_e=0.0, rim_y=-0.4, rim_col="#FFE2B0", dark_rim=None,
    soft_lo=0.1, soft_hi=1.2, soft_hi2=5.0, sw_w2=0.12, sw_auto=1, sw_w=0.2, sw_bias=0.0, sw_p0=0.28, sw_p1=0.74, sw_tilt=25.0, limb=0.9, limb_y0=-0.3, limb_y1=0.7, env_e=1.0, env_warm=1.0, tint_env=0.3, diff_world=0.7,
    gcard_e=0.0, gcard_lo=0.0, gcard_hi=1.0, gcard_floor=0.5, gcard_size=3.0, gcard_d=3.0, gcard_rot=45.0,
    pin_e=20.0, pin_size=0.04,
    bcard_e=0.0, bcard_size=5.0, bcard_d=3.0, bcard_rot=45.0, bcard_lo=0.25, bcard_hi=0.85, bcard_floor=0.0,
    wob=0.0, wob_seed=1,
    sheen_e=0.0, sheen_az=-125.0, sheen_el=55.0, sheen_r=1.6, sheen_d=4.0,
    exposure=-0.65, dark_exp=-0.2, tint_exp=0.0, tint_key=1.0, tint_fill=1.0,
    # blok-look additions
    cell_col=None, cell_coat=None, cell_rough=None, cell_coat_rough=None, cell_tone=0.0, eye_col=None,
    # scenes/ additions: pattern, ink cells, grid tilt, light scale, layers
    pattern="", inks="", fstop=0.0, focus_dx=0.0, ink_t=None, ink_rc=None, ink_rb=None, cells_glossy=1, floor_jit=None, body_on=1, gtilt=0.0, lscale=1.0, layer="all", aim_y=0.0, cam_roll=0.0, cell_N=96, wall_size=60,
    ink_cell_coat=None, ink_cell_rough=None, gold_rough_k=None, body_shadow=1, glow_cells="", glow_e=0.0, glow_col="#F4EBD6",
    lamp_e=0.0, lamp_r=0.25, lamp_y=-0.35, lamp_col=None, lamp_glossy=0, bounce_on=1, key_col=None, fill_col=None, grid="", cell_pj=0.0, gold_refl=1.0, lamp_z=0.0, sw_gap=0.0, lamp_x=0.0,
)
MODE = A.mode
for k_, v_ in SET.items():
    if ":" not in k_: P[k_] = v_
for k_, v_ in SET.items():
    if ":" in k_:
        m_, kk = k_.split(":", 1)
        if m_ == MODE: P[kk] = v_
DK = MODE in ("dark", "tint")
TINT = MODE == "tint"
rng = random.Random(P["seed"])
rng_t = random.Random(P["seed"] + 100)


def grey(h):
    c = lin(h); y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
    return (y, y, y)


def col(h):
    return grey(h) if TINT else lin(h)


def hcol(h, default):
    """A light colour from hex, normalised to max 1 (white in tint mode)."""
    if not h or TINT: return default if not TINT else (1, 1, 1)
    c = lin(h); m = max(c); return tuple(x / m for x in c)


def link(o):
    sc.collection.objects.link(o); return o


# ---------------------------------------------------------------- geometry
def sq_front(X, Z, a, b, c, p, q):
    """Front surface y (toward the camera, negative) of the superellipsoid at plan position X, Z."""
    f = 1.0 - np.abs(X / a) ** p - np.abs(Z / b) ** p
    return -c * np.clip(f, 0, 1) ** (1.0 / q)


def tile_sdf(X, a, b, c, rc, rb):
    """Rounded square in plan (corner radius rc), extruded to half depth c, edge rolled to radius rb."""
    qx = np.abs(X[..., 0]) - (a - rc); qz = np.abs(X[..., 2]) - (b - rc)
    d2 = np.hypot(np.maximum(qx, 0), np.maximum(qz, 0)) + np.minimum(np.maximum(qx, qz), 0) - rc
    u = d2 + rb; v = np.abs(X[..., 1]) - (c - rb)
    return np.hypot(np.maximum(u, 0), np.maximum(v, 0)) + np.minimum(np.maximum(u, v), 0) - rb


def superquad(name, a, b, c, p, q, N=96, press=None, wob=0.0, wob_seed=1, tile=None):
    """|x/a|^p + |z/b|^p + |y/c|^q = 1 as a cube-sphere mesh. press(X, Z) -> depth pushes the front in."""
    t = np.linspace(-1, 1, N + 1)
    t = 0.55 * t + 0.45 * np.sin(t * math.pi / 2)          # more vertices toward the rolled edges
    U, V = np.meshgrid(t, t, indexing="xy")
    one = np.ones_like(U)
    verts = []; faces = []
    n1 = N + 1
    for axis in range(3):
        for s in (-1, 1):
            if axis == 0: Q = np.stack([s * one, U, V], -1)
            elif axis == 1: Q = np.stack([U, s * one, V], -1)
            else: Q = np.stack([U, V, s * one], -1)
            Q = Q * np.array([a, c, b])
            lo = np.zeros(U.shape); hi = np.full(U.shape, 4.0)
            for _ in range(50):
                mid = (lo + hi) / 2
                X = Q * mid[..., None]
                if tile: f = tile_sdf(X, a, b, c, tile[0], tile[1]) + 1
                else: f = np.abs(X[..., 0] / a) ** p + np.abs(X[..., 2] / b) ** p + np.abs(X[..., 1] / c) ** q
                hi = np.where(f > 1, mid, hi); lo = np.where(f > 1, lo, mid)
            X = Q * ((lo + hi) / 2)[..., None]
            if wob:
                # a hand-made outline: a slow, small in-plane swell (never a visible wave)
                rw = random.Random(wob_seed); th = np.arctan2(X[..., 2], X[..., 0])
                k = 1 + wob * (0.6 * np.sin(2 * th + rw.uniform(0, 6.28)) + 0.4 * np.sin(3 * th + rw.uniform(0, 6.28)) + 0.3 * np.sin(5 * th + rw.uniform(0, 6.28)))
                X[..., 0] *= k; X[..., 2] *= k
            if tile and tile[2]:
                # crown: the front face swells a little toward its middle, so the glaze carries a slow gradient
                fr = np.clip(-X[..., 1] / c, 0, 1) ** 2
                X[..., 1] -= tile[2] * fr * np.clip(1 - (X[..., 0] / a) ** 2, 0, 1) * np.clip(1 - (X[..., 2] / b) ** 2, 0, 1)
            if press is not None and axis == 1 and s == -1:
                X[..., 1] += press(X[..., 0], X[..., 2])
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
    for f_ in me.polygons: f_.use_smooth = True
    return link(bpy.data.objects.new(name, me))


# ---------------------------------------------------------------- the eyes, as fields over the face
def rbox(x, z, hw, hh, rr):
    r = min(hw, hh) * rr
    qx = np.abs(x) - (hw - r); qz = np.abs(z) - (hh - r)
    return np.hypot(np.maximum(qx, 0), np.maximum(qz, 0)) + np.minimum(np.maximum(qx, qz), 0) - r


def arc_sdf(x, z, ra, rb, half_deg, up=True):
    """An arc of radius ra and stroke radius rb spanning +-half_deg about straight up (or down): a closed, smiling eye."""
    if not up: z = -z
    sn, cs = math.sin(math.radians(half_deg)), math.cos(math.radians(half_deg))
    ax = np.abs(x)
    k = np.where(cs * ax > sn * z, ax * sn + z * cs, np.hypot(ax, z))
    return np.sqrt(np.maximum(ax * ax + z * z + ra * ra - 2 * ra * k, 0)) - rb


# Expressions, eyes only (expr=NAME). Each is overrides for both eyes, then for his right (L, on our left) and
# his left (R). kind: open (default), arc (closed and smiling), sleep (closed, the arc hangs), line (shut).
EXPR = {
    "watching": {},
    "curious": dict(both=dict(look=55, look_amt=0.85, pupil_r=0.7)),
    "surprised": dict(both=dict(eye_h=1.12, pupil_r=0.42, look_amt=0.0, hl_r=0.34, r_k=1.08)),
    "delighted": dict(both=dict(kind="arc")),
    "wink": dict(L=dict(kind="arc"), both=dict(look=0, look_amt=0.5)),
    "sleepy": dict(both=dict(lid=0.46, look=-70, look_amt=0.6, pupil_r=0.6, hl=0)),
    "asleep": dict(both=dict(kind="sleep")),
    "side-eye": dict(both=dict(lid=0.3, lid_lo=0.16, look=0, look_amt=1.0, hl=0)),
    "thinking": dict(both=dict(look=125, look_amt=0.95)),
    "worried": dict(both=dict(lid=0.2, lid_tilt=-22, look=-80, look_amt=0.45, pupil_r=0.6)),
    "focused": dict(both=dict(lid=0.2, lid_tilt=16, lid_lo=0.1, look=-90, look_amt=0.35, pupil_r=0.6)),
    "starstruck": dict(both=dict(pupil_r=0.8, look_amt=0.0, hl_r=0.36, hl2=1)),
    "smug": dict(both=dict(lid_lo=0.4, look=0, look_amt=0.55, pupil_r=0.66)),
    "shy": dict(both=dict(look=-140, look_amt=0.9, pupil_r=0.7, r_k=0.92)),
    "eye-roll": dict(both=dict(look=90, look_amt=1.0, lid=0.12, hl=0)),
    # scenes/ additions
    "waking": dict(L=dict(kind="sleep"), R=dict(lid=0.34, look=-10, look_amt=0.7, pupil_r=0.66)),
    "peek": dict(L=dict(kind="sleep"), R=dict(look=0, look_amt=0.8, pupil_r=0.72)),
    "away": dict(both=dict(look=180, look_amt=0.9, pupil_r=0.72)),
    "away-down": dict(both=dict(look=-155, look_amt=0.9, pupil_r=0.7, lid=0.12)),
}


def eye_fields(X, Z):
    """Signed distances over plan coords: white (bone inlay incl. pupil area), pupil, highlight. Negative = inside."""
    rj = random.Random(P["eye_seed"]); j = P["eye_jit"]
    EX = EXPR.get(P.get("expr", "watching"), {})
    dW = np.full(X.shape, 1e3); dP = np.full(X.shape, 1e3); dH = np.full(X.shape, 1e3)
    for s in (-1, 1):
        Q = dict(P); Q.update(EX.get("both", {})); Q.update(EX.get("L" if s < 0 else "R", {}))
        r = Q["eye_r"] * Q.get("r_k", 1.0) * (1 + j * rj.uniform(-1, 1))
        cx = Q["eye_x"] + s * Q["eye_gap"] / 2 + j * r * rj.uniform(-1, 1) * 0.6
        cz = Q["eye_z"] + j * r * rj.uniform(-1, 1) * 0.6
        x = X - cx; z = Z - cz
        kind = Q.get("kind", "open")
        if kind in ("arc", "sleep"):
            up = kind == "arc"
            dW = np.minimum(dW, arc_sdf(x, z + (0.45 if up else -0.35) * r, r * 0.82, r * 0.2, 62 if up else 58, up))
            continue
        if kind == "line":
            dW = np.minimum(dW, rbox(x, z, r, r * 0.16, 1.0)); continue
        hw, hh = r * Q["eye_w"], r * Q["eye_h"]
        d = rbox(x, z, hw, hh, Q["eye_rr"])
        lt = math.tan(math.radians(Q["lid_tilt"])) * s
        if Q["lid"]: d = np.maximum(d, (z - x * lt) - hh * (1 - 2 * Q["lid"]))
        if Q["lid_lo"]: d = np.maximum(d, -z - hh * (1 - 2 * Q["lid_lo"]))
        dW = np.minimum(dW, d)
        if Q["pupil_r"] > 0:
            pr = r * Q["pupil_r"]
            la = math.radians(Q["look"])
            top = hh * (1 - 2 * Q["lid"]) if Q["lid"] else hh
            pcx = math.cos(la) * (hw - pr * Q["pupil_w"]) * Q["look_amt"]
            pcz = math.sin(la) * (hh - pr * Q["pupil_h"]) * Q["look_amt"]
            if Q["lid"]: pcz = min(pcz, top - pr * 0.55)
            dp = rbox(x - pcx, z - pcz, pr * Q["pupil_w"], pr * Q["pupil_h"], Q["pupil_rr"])
            dP = np.minimum(dP, np.maximum(dp, d))
            if Q["hl"]:
                hr = pr * Q["hl_r"]
                dh = np.hypot(x - pcx + pr * 0.38, z - pcz - pr * 0.38) - hr
                if Q.get("hl2"): dh = np.minimum(dh, np.hypot(x - pcx - pr * 0.36, z - pcz + pr * 0.36) - hr * 0.5)
                dH = np.minimum(dH, np.maximum(dh, d))
    return dW, dP, dH


def eye_image(a, b):
    R = int(P["tex"])
    xs = (np.arange(R) + 0.5) / R * 2 * a - a; zs = (np.arange(R) + 0.5) / R * 2 * b - b
    X, Z = np.meshgrid(xs, zs)
    px = 2 * a / R
    cov = lambda d: np.clip(0.5 - d / px, 0, 1)
    dW, dP, dH = eye_fields(X, Z)
    W = cov(dW); Pm = cov(dP) * (1 - cov(dH))
    arr = np.zeros((R, R, 4), np.float32)
    arr[..., 0] = W; arr[..., 1] = Pm; arr[..., 3] = 1
    img = bpy.data.images.new("EyeMask", R, R, alpha=True, float_buffer=True, is_data=True)
    img.pixels.foreach_set(arr.ravel()); img.update()
    return img


def eye_press(X, Z):
    """Depth pushed into the face (positive y = inward): a shallow dish for the enamel; relief<0 raises it."""
    if not P["eyes"] or not (P["relief"] or P["pupil_relief"]): return np.zeros(X.shape)
    dW, dP, _ = eye_fields(X, Z)
    e = P["relief_edge"]
    sm = lambda d: (lambda t: t * t * (3 - 2 * t))(np.clip(-d / e, 0, 1))
    return P["relief"] * sm(dW) + P["pupil_relief"] * sm(dP)


# ---------------------------------------------------------------- materials
def principled(nt, c, rough, metal=0.0, coat=0.0, coat_rough=0.04, spec=0.5, emit=None, emit_s=0.0):
    b = nt.nodes.new("ShaderNodeBsdfPrincipled")
    b.inputs["Base Color"].default_value = (*c, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Coat Roughness"].default_value = coat_rough
    b.inputs["Specular IOR Level"].default_value = spec
    if emit is not None:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = emit_s
    return b


def ink_bsdf(nt):
    k = P["ink_lift"] * (P["tint_ink"] if TINT else 1.0)
    return principled(nt, tuple(x * k for x in col(P["ink"])), P["ink_rough"], coat=P["ink_coat"],
                      coat_rough=P["ink_coat_rough"], spec=P["ink_spec"])


def bone_bsdf(nt, emit_s=0.0, k=None, hexc=None, rough=None, coat_rough=None, shade=1.0, coat=None):
    c = tuple(x * shade * ((P["tint_bone"] if k is None else k) if TINT else 1.0) for x in col(hexc or P["bone"]))
    return principled(nt, c, P["bone_rough"] if rough is None else rough, coat=P["bone_coat"] if coat is None else coat,
                      coat_rough=P["bone_coat_rough"] if coat_rough is None else coat_rough, emit=c, emit_s=emit_s)


def gold_bsdf(nt):
    """Deep gold metal. Its own warmth is a slow diagonal gradient (brighter to the upper left), standing in for
    the gradient card the Disco Grid's gold reflected, so no card has to exist for the ink glaze to catch."""
    gc = tuple([P["tint_gold"]] * 3) if TINT else lin(P["gold_col"])
    e = P["tint_gold_emit"] if TINT else (P["dark_gold_emit"] if DK and P["dark_gold_emit"] is not None else P["gold_emit"])
    b = principled(nt, gc, P["gold_rough"], metal=1.0, emit=gc, emit_s=e)
    if P["gold_grad"] and e:
        tc = nt.nodes.new("ShaderNodeTexCoord"); sep = nt.nodes.new("ShaderNodeSeparateXYZ"); nt.links.new(tc.outputs["Generated"], sep.inputs[0])
        d = nt.nodes.new("ShaderNodeMath"); d.operation = "SUBTRACT"; nt.links.new(sep.outputs["Z"], d.inputs[0]); nt.links.new(sep.outputs["X"], d.inputs[1])
        m = nt.nodes.new("ShaderNodeMath"); m.operation = "MULTIPLY_ADD"; nt.links.new(d.outputs[0], m.inputs[0])
        m.inputs[1].default_value = e * P["gold_grad"]; m.inputs[2].default_value = e
        nt.links.new(m.outputs[0], b.inputs["Emission Strength"])
    return b


def simple_mat(name, kind, shade=1.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    if kind == "ground":
        # the shadow catcher still shows in the glaze, so it wears the ground's own colour (gold, Studio, Observatory)
        g = P["ground"] or {"light": "#F2F1EC", "dark": "#121118", "tint": "#131313"}[MODE]
        b = principled(nt, col(g), 0.9, spec=0.2)
        out = nt.nodes.new("ShaderNodeOutputMaterial"); nt.links.new(b.outputs[0], out.inputs[0])
        return m
    if kind == "gold" and P["gold_refl"] != 1.0:
        g = gold_bsdf(nt); lp = nt.nodes.new("ShaderNodeLightPath"); blk = nt.nodes.new("ShaderNodeBsdfDiffuse")
        blk.inputs["Color"].default_value = (0, 0, 0, 1)
        f = nt.nodes.new("ShaderNodeMath"); f.operation = "MULTIPLY"; nt.links.new(lp.outputs["Is Glossy Ray"], f.inputs[0]); f.inputs[1].default_value = 1.0 - P["gold_refl"]
        mx = nt.nodes.new("ShaderNodeMixShader"); nt.links.new(f.outputs[0], mx.inputs[0]); nt.links.new(g.outputs[0], mx.inputs[1]); nt.links.new(blk.outputs[0], mx.inputs[2])
        out = nt.nodes.new("ShaderNodeOutputMaterial"); nt.links.new(mx.outputs[0], out.inputs[0])
        return m
    b = bone_bsdf(nt, k=P["tint_cell"], hexc=P["cell_col"], rough=P["cell_rough"], coat_rough=P["cell_coat_rough"], shade=shade, coat=P["cell_coat"]) if kind == "bone" else {"ink": ink_bsdf, "gold": gold_bsdf}[kind](nt)
    out = nt.nodes.new("ShaderNodeOutputMaterial"); nt.links.new(b.outputs[0], out.inputs[0])
    return m


def body_mat(a, b):
    """Body glaze with the eyes inlaid: mask.R = bone enamel, mask.G = pupil (ink), front face only."""
    m = bpy.data.materials.new("Body"); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    N = nt.nodes.new; L = nt.links.new
    kind = P["body"]
    base = {"ink": ink_bsdf, "bone": bone_bsdf, "gold": gold_bsdf}[kind](nt)
    out = N("ShaderNodeOutputMaterial")
    if not P["eyes"]:
        L(base.outputs[0], out.inputs[0]); return m
    ee = (P["tint_eye_emit"] if TINT else P["eye_emit"])
    white = bone_bsdf(nt, ee, hexc=P["eye_col"]) if kind != "bone" else ink_bsdf(nt)
    pupil = ink_bsdf(nt) if kind != "bone" else bone_bsdf(nt)
    tc = N("ShaderNodeTexCoord"); sep = N("ShaderNodeSeparateXYZ"); L(tc.outputs["Object"], sep.inputs[0])

    def mad(v, k, c0):
        n = N("ShaderNodeMath"); n.operation = "MULTIPLY_ADD"; L(v, n.inputs[0])
        n.inputs[1].default_value = k; n.inputs[2].default_value = c0; return n.outputs[0]
    cmb = N("ShaderNodeCombineXYZ")
    L(mad(sep.outputs["X"], 0.5 / a, 0.5), cmb.inputs[0]); L(mad(sep.outputs["Z"], 0.5 / b, 0.5), cmb.inputs[1])
    tex = N("ShaderNodeTexImage"); tex.image = eye_image(a, b); tex.interpolation = "Cubic"; tex.extension = "CLIP"
    L(cmb.outputs[0], tex.inputs["Vector"])
    rgb = N("ShaderNodeSeparateColor"); L(tex.outputs["Color"], rgb.inputs[0])
    front = N("ShaderNodeMath"); front.operation = "LESS_THAN"; L(sep.outputs["Y"], front.inputs[0]); front.inputs[1].default_value = 0.0

    def mul(x, y):
        n = N("ShaderNodeMath"); n.operation = "MULTIPLY"; L(x, n.inputs[0]); L(y, n.inputs[1]); return n.outputs[0]
    m1 = N("ShaderNodeMixShader"); L(mul(rgb.outputs[0], front.outputs[0]), m1.inputs[0]); L(base.outputs[0], m1.inputs[1]); L(white.outputs[0], m1.inputs[2])
    m2 = N("ShaderNodeMixShader"); L(mul(rgb.outputs[1], front.outputs[0]), m2.inputs[0]); L(m1.outputs[0], m2.inputs[1]); L(pupil.outputs[0], m2.inputs[2])
    L(m2.outputs[0], out.inputs[0])
    return m


# ---------------------------------------------------------------- light
def area(name, loc, size, energy, aim, color=(1, 1, 1), glossy=False):
    d = bpy.data.lights.new(name, "AREA"); d.energy = energy; d.color = color; d.size = size
    o = link(bpy.data.objects.new(name, d)); o.location = Vector(loc)
    o.rotation_euler = (Vector(aim) - o.location).to_track_quat("-Z", "Y").to_euler()
    o.visible_camera = False; o.visible_glossy = glossy
    return o


def reflect_only(ob):
    for attr in ("visible_camera", "visible_diffuse", "visible_shadow", "visible_transmission", "visible_volume_scatter"):
        setattr(ob, attr, False)


def world(face_dir=None):
    """Diffuse rays see a dim even grey; glossy rays see a featureless, very low-contrast gradient (rig=soft)."""
    w = bpy.data.worlds.new("W"); w.use_nodes = True; nt = w.node_tree; nt.nodes.clear()
    N = nt.nodes.new; L = nt.links.new
    tc = N("ShaderNodeTexCoord"); sep = N("ShaderNodeSeparateXYZ"); L(tc.outputs["Generated"], sep.inputs[0])
    E = P["env_e"] * (P["tint_env"] if TINT else 1.0)
    warm = lambda v, k=1.0: (v, v * (1 - 0.04 * P["env_warm"] * k), v * (1 - 0.12 * P["env_warm"] * k))
    # the gradient runs along an axis in the picture plane (sw_tilt degrees toward the upper left), and may be
    # steepened (sw_p0..sw_p1) so one slow sweep crosses the faces: no cards, so no edges in any glaze
    st = math.radians(P["sw_tilt"])
    dt = N("ShaderNodeVectorMath"); dt.operation = "DOT_PRODUCT"; L(tc.outputs["Generated"], dt.inputs[0])
    dt.inputs[1].default_value = (-math.sin(st), 0.0, math.cos(st))
    zz = N("ShaderNodeMapRange"); zz.inputs["From Min"].default_value = -1; L(dt.outputs["Value"], zz.inputs["Value"])
    r = N("ShaderNodeValToRGB"); cr = r.color_ramp; cr.interpolation = "EASE"
    wl = (lambda v: (v, v, v)) if TINT else warm
    p0, p1 = P["sw_p0"], P["sw_p1"]
    if P["sw_auto"] and face_dir is not None:
        # centre the sweep on what the block's face mirrors, so the face sits mid-ramp from any camera or pose:
        # its upper-left shoulder climbs to soft_hi, its lower right falls to soft_lo
        tc_ = (face_dir.x * -math.sin(st) + face_dir.z * math.cos(st)) * 0.5 + 0.5 + P["sw_bias"]
        p0, p1 = max(0.0, tc_ - P["sw_w"]), min(1.0, tc_ + P["sw_w"])
    cr.elements[0].position = p0; cr.elements[0].color = (*wl(P["soft_lo"]), 1)
    cr.elements[1].position = p1; cr.elements[1].color = (*wl(P["soft_hi"]), 1)
    if P["soft_hi2"]:
        # past the face's own range the sweep climbs once more: only the rolled upper edge tilts far enough to
        # see it, so the glaze shows as one soft line along the shoulder, never as a shape on the face
        if P["sw_gap"]:
            # hold the face's own level a little past its range, so a crowned face never reaches the line
            eg = cr.elements.new(min(1.0, p1 + P["sw_gap"])); eg.color = (*wl(P["soft_hi"]), 1)
        e2 = cr.elements.new(min(1.0, p1 + P["sw_gap"] + P["sw_w2"])); e2.color = (*wl(P["soft_hi2"]), 1)
    L(zz.outputs["Result"], r.inputs["Fac"])
    # negative fill: directions beside and behind the subject go dark, so a glazed limb stays crisp and dark
    # instead of fading to a grey halo
    lm = N("ShaderNodeMapRange"); lm.interpolation_type = "SMOOTHSTEP"; L(sep.outputs["Y"], lm.inputs["Value"])
    lm.inputs["From Min"].default_value = P["limb_y0"]; lm.inputs["From Max"].default_value = P["limb_y1"]
    lm.inputs["To Min"].default_value = 1.0; lm.inputs["To Max"].default_value = 1.0 - P["limb"]
    sm = N("ShaderNodeMath"); sm.operation = "MULTIPLY"; L(lm.outputs["Result"], sm.inputs[0]); sm.inputs[1].default_value = E
    bg_r = N("ShaderNodeBackground"); L(r.outputs["Color"], bg_r.inputs["Color"]); L(sm.outputs[0], bg_r.inputs["Strength"])
    bg_d = N("ShaderNodeBackground"); bg_d.inputs["Color"].default_value = (*warm(P["diff_world"]), 1)
    lp = N("ShaderNodeLightPath"); mx = N("ShaderNodeMixShader"); out = N("ShaderNodeOutputWorld")
    L(lp.outputs["Is Glossy Ray"], mx.inputs[0]); L(bg_d.outputs[0], mx.inputs[1]); L(bg_r.outputs[0], mx.inputs[2])
    L(mx.outputs[0], out.inputs["Surface"]); sc.world = w


def gold_glint(ob, cam, gx, gz, half, pre="gcard", pin=True, recv=None):
    """A gradient card on the object's mirror direction (seen only in reflections) plus, for gold, one small
    hot source: the single glint. pre="bcard" gives the ink body a slow diagonal gradient instead."""
    G = lambda k: P[pre + "_" + k]
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    MW = ob.matrix_world; c = MW.translation.copy()

    def hit(pt):
        MI = MW.inverted(); o_ = MI @ cam.location; d = (MI.to_3x3() @ (pt - cam.location)).normalized()
        ok, loc, nrm, _i = ob.ray_cast(o_, d)
        return (MW @ loc, (MW.to_3x3() @ nrm).normalized()) if ok else (pt, Vector((0, -1, 0)))
    loc, n = hit(c + Vector((0, -0.02, 0)))
    v = (loc - cam.location).normalized(); r = v - 2 * v.dot(n) * n
    rc_ = bpy.data.collections.new("Recv_" + pre)
    for o_ in (recv or [ob]): rc_.objects.link(o_)
    if G("e"): card(loc, r, G, rc_)
    if pin and P["pin_e"]:
        right = MW.to_3x3() @ Vector((1, 0, 0)); up = MW.to_3x3() @ Vector((0, 0, 1))
        loc2, n2 = hit(c + right * gx * half + up * gz * half + Vector((0, -0.02, 0)))
        v2 = (loc2 - cam.location).normalized(); r2 = v2 - 2 * v2.dot(n2) * n2
        pin = area("Pin", loc2 + r2 * 4.0, P["pin_size"], P["pin_e"], loc2, color=(1.0, 0.96, 0.88), glossy=True)
        pin.visible_diffuse = False; pin.data.use_shadow = False
        pin.light_linking.receiver_collection = rc_      # a light, so it occludes nothing: only the gold sees it


def card(loc, r, G, rc_):
    bpy.ops.mesh.primitive_plane_add(size=G("size"))
    gp = bpy.context.active_object; gp.location = loc + r * G("d")
    gp.rotation_euler = (loc - gp.location).to_track_quat("Z", "Y").to_euler()
    gp.rotation_euler.rotate_axis("Z", math.radians(G("rot")))
    m = bpy.data.materials.new("GCard"); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    tc = nt.nodes.new("ShaderNodeTexCoord"); gr = nt.nodes.new("ShaderNodeTexGradient")
    rp = nt.nodes.new("ShaderNodeValToRGB"); em = nt.nodes.new("ShaderNodeEmission"); out = nt.nodes.new("ShaderNodeOutputMaterial")
    f0 = G("floor"); wm = (1.0, 1.0, 1.0) if TINT else (1.0, 0.94, 0.84)
    rp.color_ramp.elements[0].position = G("lo"); rp.color_ramp.elements[0].color = (f0 * wm[0], f0 * wm[1], f0 * wm[2], 1)
    rp.color_ramp.elements[1].position = G("hi"); rp.color_ramp.elements[1].color = (*wm, 1)
    nt.links.new(tc.outputs["Generated"], gr.inputs["Vector"]); nt.links.new(gr.outputs["Fac"], rp.inputs["Fac"])
    nt.links.new(rp.outputs["Color"], em.inputs["Color"]); nt.links.new(em.outputs[0], out.inputs[0])
    em.inputs["Strength"].default_value = G("e")
    gp.data.materials.append(m); reflect_only(gp)
    gp.light_linking.receiver_collection = rc_   # note: a linked mesh card still occludes other objects' glossy rays


# ---------------------------------------------------------------- scene
def build():
    a, b, c = P["a"], P["b"], P["c"]
    TL = P["shape"] == "tile"
    body = superquad("Blok", a, b, c, P["p"], P["q"], P["N"], press=eye_press if P["eyes"] else None, wob=P["wob"], wob_seed=P["wob_seed"],
                     tile=(P["rc"], P["rb"], P["crown"]) if TL else None)
    body.data.materials.append(body_mat(a, b))
    body.matrix_world = (Matrix.Translation((P["bx"], P["by"], P["bz"])) @ Matrix.Rotation(math.radians(P["roll"]), 4, "Y")
                         @ Matrix.Rotation(math.radians(P["yaw"]), 4, "Z") @ Matrix.Rotation(math.radians(P["pitch"]), 4, "X"))
    wall_y = P["wall_y"] if P["wall_y"] is not None else c * 0.8
    golds = []; GRID = []
    pitch = 2 * a + P["cell_gap"]
    G = Matrix.Identity(4)
    if P["gtilt"]:
        # tilt the grid about x so it becomes a floor (gtilt=-90): his cell's centre on the wall lands under him,
        # the wall plane at his lowest point, so he stands in his own cell
        bpy.context.view_layer.update()
        zmin = min((body.matrix_world @ v.co).z for v in body.data.vertices)
        src = Vector((P["bx"], wall_y, P["bz"])); dst = Vector((P["bx"], P["by"] + P.get("g_dy", 0.0), zmin + P.get("g_dz", 0.0)))
        G = Matrix.Translation(dst) @ Matrix.Rotation(math.radians(P["gtilt"]), 4, "X") @ Matrix.Translation(-src)
    cs = P["cell_s"] if P["cell_s"] is not None else a

    MESH = {}; MAT = {}

    def cell_mesh(kind):
        k = kind if kind in ("gold", "ink") else "plain"
        if k == "ink" and P["ink_t"] is None: k = "plain"
        if k not in MESH:
            t_ = P["ink_t"] if k == "ink" else P["cell_t"]
            rc_ = P["ink_rc"] if k == "ink" and P["ink_rc"] is not None else P["cell_rc"]
            rb_ = P["ink_rb"] if k == "ink" and P["ink_rb"] is not None else P["cell_rb"]
            o = superquad("CellMesh_" + k, cs, cs, t_, P["cell_p"], P["cell_q"], int(P["cell_N"]),
                          tile=(rc_, rb_, P["gold_crown"] if kind == "gold" else P["cell_crown"]) if TL else None)
            o.data.materials.append(None); MESH[k] = o.data; bpy.data.objects.remove(o)
        return MESH[k]

    def cell_mat(kind):
        if kind not in MAT:
            if kind == "ink":
                m = bpy.data.materials.new("InkCell"); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
                b_ = ink_bsdf(nt)
                if P["ink_cell_coat"] is not None: b_.inputs["Coat Weight"].default_value = P["ink_cell_coat"]
                if P["ink_cell_rough"] is not None: b_.inputs["Roughness"].default_value = P["ink_cell_rough"]
                out = nt.nodes.new("ShaderNodeOutputMaterial"); nt.links.new(b_.outputs[0], out.inputs[0])
            elif kind == "glow":
                m = simple_mat("GlowCell", "bone")
                bb = [n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"][0]
                bb.inputs["Emission Color"].default_value = (*col(P["glow_col"]), 1); bb.inputs["Emission Strength"].default_value = P["glow_e"]
            else:
                m = simple_mat("Mat_" + kind, kind)
            MAT[kind] = m
        return MAT[kind]

    def cell(name, i, j, kind):
        o = link(bpy.data.objects.new(name, cell_mesh(kind)))
        o.material_slots[0].link = "OBJECT"; o.material_slots[0].material = cell_mat(kind)
        jit = math.radians(P["cell_jit"])
        pj = P["cell_pj"] * P["cell_gap"]
        t_ = P["ink_t"] if (kind == "ink" and P["ink_t"] is not None) else P["cell_t"]
        o.matrix_world = G @ (Matrix.Translation((P["bx"] + i * pitch + rng.uniform(-pj, pj), wall_y - t_ * 0.9, P["bz"] + j * pitch + rng.uniform(-pj, pj)))
                          @ Matrix.Rotation(rng.uniform(-jit, jit), 4, "Y") @ Matrix.Rotation(rng.uniform(-jit, jit), 4, "X")
                          @ Matrix.Rotation(rng.uniform(-jit, jit), 4, "Z"))
        GRID.append(o)
        return o
    ij = lambda key: [tuple(int(v) for v in t.split(",")) for t in str(P[key]).split(";") if t.strip()]
    bone_cells = ij("cells"); ink_cells = ij("inks"); gold_list = ij("gold_cells"); glow_list = ij("glow_cells")
    if P["grid"]:
        i0, i1, j0, j1 = (int(v) for v in str(P["grid"]).split(","))
        skip = set(gold_list) | {(0, 0)} | set(ink_cells)
        bone_cells = [(i, j) for j in range(j0, j1 + 1) for i in range(i0, i1 + 1) if (i, j) not in skip]
    if P["pattern"]:
        # rows top to bottom, "/" between rows: . bone  # ink  @ him  g gold (the first one carries the glint)
        # * a glowing bone cell  _ no cell
        rows = str(P["pattern"]).split("/")
        r0, c0 = next((r, row.index("@")) for r, row in enumerate(rows) if "@" in row)
        bone_cells, ink_cells, gold_list, glow_list = [], [], [], []
        for r, row in enumerate(rows):
            for c_, ch in enumerate(row):
                t = (c_ - c0, r0 - r)
                if ch == ".": bone_cells.append(t)
                elif ch == "#": ink_cells.append(t)
                elif ch == "g": gold_list.append(t)
                elif ch == "*": glow_list.append(t)
    glow_set = set(glow_list)
    for k, (i, j) in enumerate(bone_cells): cell(f"Cell{k}", i, j, "glow" if (i, j) in glow_set else "bone")
    for k, (i, j) in enumerate(c for c in glow_list if c not in set(bone_cells)): cell(f"Glow{k}", i, j, "glow")
    for k, (i, j) in enumerate(ink_cells): cell(f"Ink{k}", i, j, "ink")
    for k, (i, j) in enumerate(gold_list): golds.append((cell(f"GoldCell{k}", i, j, "gold"), cs))
    if P["cur"]:
        s = P["cur_s"]
        o = superquad("Cursor", s, s, P["cur_t"], P["cur_p"], P["cur_q"], 96, tile=(P["cur_rc"], P["cur_rb"], P["cur_crown"]) if TL else None)
        o.data.materials.append(simple_mat("CursorGold", "gold"))
        cy = P["cur_y"] if P["cur_y"] is not None else wall_y - P["cur_t"] * 0.9
        o.matrix_world = Matrix.Translation((P["cur_x"], cy, P["cur_z"])) @ Matrix.Rotation(math.radians(P["cur_roll"]), 4, "Y")
        golds.append((o, s))
    if P["tray"]:
        ta = a + P["tray_m"]
        o = superquad("Tray", ta, ta, P["tray_t"], 9.0, 4.0, 96, tile=(P["rc"] + P["tray_m"] * 0.6, 0.03, 0.0) if TL else None)
        o.data.materials.append(simple_mat("TrayBone", "bone"))
        o.matrix_world = Matrix.Translation((P["bx"], wall_y + P["tray_t"] * 0.2, P["bz"])) @ Matrix.Rotation(math.radians(P["roll"] * 0.5), 4, "Y")
        wall_y += P["tray_t"] * 1.1
    if P["floor"]:
        bpy.context.view_layer.update()
        zmin = min((body.matrix_world @ v.co).z for v in body.data.vertices)
        bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, zmin + P.get("floor_dz", 0.0)))
        fl = bpy.context.active_object; fl.is_shadow_catcher = True
        fl.data.materials.append(simple_mat("Floor", "ground")); fl.visible_glossy = bool(P["ground_glossy"])
    elif P["wall"]:
        bpy.ops.mesh.primitive_plane_add(size=P["wall_size"], location=(0, wall_y, 0), rotation=(math.radians(90), 0, 0))
        w = bpy.context.active_object; w.is_shadow_catcher = True; w.matrix_world = G @ w.matrix_world; GRID.append(w)
        w.data.materials.append(simple_mat("Wall", "ground")); w.visible_glossy = bool(P["ground_glossy"])
    cd = bpy.data.cameras.new("Cam"); cd.clip_end = 200; cd.lens = P["lens"]; cd.sensor_fit = "HORIZONTAL"
    cam = link(bpy.data.objects.new("Cam", cd)); sc.camera = cam
    dist = P["frame"] / 2 / math.tan(math.atan(18 / P["lens"]))
    el = math.radians(P["cam_el"]); az = math.radians(P["cam_az"]); tgt = Vector((P["aim_x"], P["aim_y"], P["aim_z"]))
    cam.location = tgt + Vector((dist * math.sin(az) * math.cos(el), -dist * math.cos(az) * math.cos(el), dist * math.sin(el)))
    cam.rotation_euler = (tgt - cam.location).to_track_quat("-Z", "Y").to_euler()
    if P["cam_roll"]: cam.rotation_euler.rotate_axis("Z", math.radians(P["cam_roll"]))
    if P["fstop"]:
        cd.dof.use_dof = True; cd.dof.aperture_fstop = P["fstop"]
        cd.dof.focus_distance = (cam.location - (body.matrix_world.translation + Vector((P["focus_dx"], 0, 0)))).length
    kel, kaz = math.radians(P["key_el"]), math.radians(P["key_az"])
    LS = P["lscale"]; LE = LS * LS
    kv = (math.cos(kaz) * math.cos(kel) * 9 * LS, math.sin(kaz) * math.cos(kel) * 9 * LS, math.sin(kel) * 9 * LS)
    area("Key", kv, P["key_size"] * LS, P["key_e"] * LE * (P["tint_key"] if TINT else 1.0), (0, 0, 0), color=hcol(P["key_col"], (1.0, 0.97, 0.92)))
    area("Fill", (5.0 * LS, -7.0 * LS, 1.0 * LS), 6.0 * LS, P["fill_e"] * LE * (P["tint_fill"] if TINT else 1.0), (0, 0, 0), color=hcol(P["fill_col"], (1, 1, 1)))
    if P["bounce_e"] and P["bounce_on"]: area("Bounce", (0.0, -2.5 * LS, -4.0 * LS), 5.0 * LS, P["bounce_e"] * LE, (0, 0, 0), color=(1.0, 0.98, 0.95))
    rim = P["dark_rim"] if (DK and P["dark_rim"] is not None) else P["rim_e"]
    if rim:
        rc = (1, 1, 1) if TINT else tuple(x / max(lin(P["rim_col"])) for x in lin(P["rim_col"]))
        area("RimR", (3.6, P["rim_y"], 1.6), 1.6, rim, (0, 0, 0), color=rc)
        area("RimL", (-3.6, P["rim_y"], 2.4), 1.6, rim * 0.5, (0, 0, 0), color=rc)
    if P["sheen_e"]:
        # one large soft disc seen only in the glaze: a slow gradient across the block's shoulder
        sa, se = math.radians(P["sheen_az"]), math.radians(P["sheen_el"])
        loc = Vector((math.cos(sa) * math.cos(se), math.sin(sa) * math.cos(se), math.sin(se))) * P["sheen_d"]
        bpy.ops.mesh.primitive_circle_add(vertices=96, radius=P["sheen_r"], fill_type="NGON", location=loc)
        dsk = bpy.context.active_object
        dsk.rotation_euler = (Vector((0, 0, 0)) - dsk.location).to_track_quat("Z", "Y").to_euler()
        m = bpy.data.materials.new("Sheen"); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
        tc = nt.nodes.new("ShaderNodeTexCoord"); gr = nt.nodes.new("ShaderNodeTexGradient"); gr.gradient_type = "SPHERICAL"
        mp = nt.nodes.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (1 / P["sheen_r"],) * 3
        em = nt.nodes.new("ShaderNodeEmission"); out = nt.nodes.new("ShaderNodeOutputMaterial")
        mu = nt.nodes.new("ShaderNodeMath"); mu.operation = "MULTIPLY"; mu.inputs[1].default_value = P["sheen_e"]
        nt.links.new(tc.outputs["Object"], mp.inputs["Vector"]); nt.links.new(mp.outputs[0], gr.inputs["Vector"])
        nt.links.new(gr.outputs["Fac"], mu.inputs[0]); nt.links.new(mu.outputs[0], em.inputs["Strength"])
        em.inputs["Color"].default_value = (1, 1, 1, 1) if TINT else (1.0, 0.96, 0.9, 1)
        nt.links.new(em.outputs[0], out.inputs[0]); dsk.data.materials.append(m); reflect_only(dsk)
    if P["lamp_e"] and golds:
        g0 = golds[0][0]; lc = g0.matrix_world.translation + Vector((P["lamp_x"], P["lamp_y"], P["lamp_z"]))
        ld = bpy.data.lights.new("Lamp", "POINT"); ld.energy = P["lamp_e"]; ld.shadow_soft_size = P["lamp_r"]
        ld.color = (1, 1, 1) if TINT else tuple(x / max(lin(P["lamp_col"] or P["gold_col"])) for x in lin(P["lamp_col"] or P["gold_col"]))
        lo = link(bpy.data.objects.new("Lamp", ld)); lo.location = lc; lo.visible_glossy = bool(P["lamp_glossy"])
    if P["body"] == "gold": golds.append((body, a))
    if P["bcard_e"] and P["body"] == "ink": gold_glint(body, cam, 0, 0, a, pre="bcard", pin=False)
    if golds:
        o, half = golds[0]
        gold_glint(o, cam, P["cur_gx"], P["cur_gz"], half, recv=[g[0] for g in golds])
    if P["layer"] == "bg" or not P["body_on"]:
        body.hide_render = True                    # the Android background: grid and gold, no him (his hole stays)
    if P["layer"] == "fg":
        for o_ in GRID: o_.is_shadow_catcher = True  # the Android foreground: him alone, his shadow on the grid as alpha
    if P["layer"] == "hold":
        for o_ in GRID: o_.is_holdout = True         # him alone, the grid cut out (still lights and reflects him)
    if not P["body_shadow"]: body.visible_shadow = False
    if not P["cells_glossy"]:
        for o_ in GRID:
            if not o_.name.startswith("GoldCell"): o_.visible_glossy = False   # no bone (or floor) in his glaze
    bpy.context.view_layer.update()
    fc = body.matrix_world.translation; fn = (body.matrix_world.to_3x3() @ Vector((0, -1, 0))).normalized()
    fv = (fc - cam.location).normalized()
    world(fv - 2 * fv.dot(fn) * fn)
    r = sc.render
    r.resolution_percentage = 100; r.resolution_x = A.w or A.px; r.resolution_y = A.h or A.px
    r.image_settings.file_format = "PNG"; r.image_settings.color_mode = "RGBA"; r.film_transparent = True
    try: sc.view_settings.view_transform = "Khronos PBR Neutral"
    except Exception: sc.view_settings.view_transform = "Standard"
    sc.view_settings.exposure = P["exposure"] + (P["dark_exp"] if DK else 0.0) + (P["tint_exp"] if TINT else 0.0)
    r.engine = "CYCLES"; cy = sc.cycles
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"; prefs.get_devices()
    for d in prefs.devices: d.use = d.type == "OPTIX"
    cy.device = "GPU"; cy.samples = A.samples
    cy.use_adaptive_sampling = True; cy.adaptive_threshold = 0.004; cy.seed = 0
    cy.use_denoising = True; cy.denoiser = "OPENIMAGEDENOISE"
    cy.max_bounces = 12; cy.glossy_bounces = 8; cy.diffuse_bounces = 3; cy.transmission_bounces = 8
    cy.sample_clamp_indirect = 10
    r.filepath = A.out


build()
bpy.ops.render.render(write_still=True)
print("@@DONE", A.out)
