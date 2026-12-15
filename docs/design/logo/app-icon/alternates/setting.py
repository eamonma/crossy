"""Crosstopher in other settings: three of the iOS alternate app icons (First Snow, Orbit, Library).

He stays himself: the icon's own scene.py builds him (same body, glaze, eyes and expression rig); this
script runs it, then adds a setting's place, props and accessory around him and renders.

  blender -b --factory-startup --python-exit-code 1 -P setting.py -- --setting NAME --mode light|dark|tint \
      --out OUT.png [--blend OUT.blend] [--px 1024] [--samples 256] [--set k=v ...]

--set k=v goes to scene.py (applied after the setting's own args). Settings: see SETTINGS at the bottom.
"""
import math, os, random, sys
import bpy, bmesh
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
SCENE = os.path.join(HERE, "..", "crosstopher", "scene.py")

argv = sys.argv[sys.argv.index("--") + 1:]
own = {"--setting": None, "--blend": None}
fwd = []; i = 0
while i < len(argv):
    if argv[i] in own: own[argv[i]] = argv[i + 1]; i += 2
    else: fwd.append(argv[i]); i += 1
NAME = own["--setting"]

# the icon's own look, minus its crop and grid: every setting starts from this
BASE = dict(rb=0.07, rc=0.17, c=0.3, a=0.66, b=0.66, cam_el=-6, cam_az=8, frame=3.0, bx=0, bz=0, roll=-4,
            eye_r=0.22, eye_gap=0.54, eye_x=0.0, eye_z=0.16, look=5, pupil_r=0.74, hl_r=0.3,
            ink="#17161A", ink_rough=0.2, sw_w=0.1, sw_w2=0.08, cur_gx=-0.5, gold_refl=0.5, crown=0.05, soft_hi=0.1,
            soft_hi2=14, sw_gap=0.1, gold_emit=0.95, pin_e=7, wall=0, grid="", gold_cells="",
            tint_env=0.5, tint_cell=0.25, tint_eye_emit=2.5, tint_gold=0.45, tint_gold_emit=0.35)


def fmt(v):
    if isinstance(v, str): return v
    return str(v).lower() if isinstance(v, bool) else repr(v)


def run_scene(args):
    """Exec scene.py up to (not including) its build() and render; return its namespace."""
    src = open(SCENE).read()
    cut = src.rindex("\nbuild()\n")
    sets = [f"{k}={fmt(v)}" for k, v in args.items()]
    # forwarded --set k=v pairs ride after the setting's own
    extra = []
    if "--set" in fwd:
        j = fwd.index("--set"); extra = fwd[j + 1:]; head = fwd[:j]
    else: head = fwd
    sys.argv = ["blender", "--"] + head + ["--set"] + sets + extra
    ns = {"__name__": "scene", "__file__": SCENE}
    exec(compile(src[:cut], SCENE, "exec"), ns)
    return ns


# ---------------------------------------------------------------- helpers over the scene's namespace
class K:
    ns = None


def P(): return K.ns["P"]
def MODE(): return K.ns["MODE"]
def TINT(): return K.ns["TINT"]
def DK(): return K.ns["DK"]
def lin(h): return K.ns["lin"](h)
def col(h): return K.ns["col"](h)


def link(o):
    bpy.context.scene.collection.objects.link(o); return o


def mesh_obj(name, verts, faces, smooth=True, mat=None):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in verts], [], faces); me.update()
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    for f in me.polygons: f.use_smooth = smooth
    o = link(bpy.data.objects.new(name, me))
    if mat: o.data.materials.append(mat)
    return o


def subsurf(o, lv=2):
    m = o.modifiers.new("ss", "SUBSURF"); m.levels = lv; m.render_levels = lv; return o


def pmat(name, hexc, rough=0.5, metal=0.0, coat=0.0, coat_rough=0.1, sheen=0.0, sss=0.0, emit=0.0,
         trans=0.0, ior=1.45, k=1.0, spec=0.5):
    """A Principled material. In tinted mode every colour goes to its grey (scene.col)."""
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    c = tuple(x * k for x in col(hexc))
    b = nt.nodes.new("ShaderNodeBsdfPrincipled")
    b.inputs["Base Color"].default_value = (*c, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Coat Roughness"].default_value = coat_rough
    b.inputs["Specular IOR Level"].default_value = spec
    b.inputs["Sheen Weight"].default_value = sheen
    b.inputs["Subsurface Weight"].default_value = sss
    b.inputs["Transmission Weight"].default_value = trans
    b.inputs["IOR"].default_value = ior
    if emit:
        b.inputs["Emission Color"].default_value = (*c, 1); b.inputs["Emission Strength"].default_value = emit
    out = nt.nodes.new("ShaderNodeOutputMaterial"); nt.links.new(b.outputs[0], out.inputs[0])
    return m


def bsdf(m): return [n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"][0]


def emit_mat(name, hexc, s=1.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    e = nt.nodes.new("ShaderNodeEmission"); e.inputs["Color"].default_value = (*col(hexc), 1)
    e.inputs["Strength"].default_value = s
    out = nt.nodes.new("ShaderNodeOutputMaterial"); nt.links.new(e.outputs[0], out.inputs[0])
    return m


def ramp_emit(name, stops, axis="Z", lo=0.0, hi=1.0, s=1.0, coord="Object", radial=False):
    """Emission whose colour runs through stops [(pos, hex)] along an object axis (lo..hi) or radially."""
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    N = nt.nodes.new; L = nt.links.new
    tc = N("ShaderNodeTexCoord"); sep = N("ShaderNodeSeparateXYZ"); L(tc.outputs[coord], sep.inputs[0])
    if radial:
        vl = N("ShaderNodeVectorMath"); vl.operation = "LENGTH"; L(tc.outputs[coord], vl.inputs[0]); v = vl.outputs["Value"]
    else: v = sep.outputs[axis]
    mr = N("ShaderNodeMapRange"); mr.inputs["From Min"].default_value = lo; mr.inputs["From Max"].default_value = hi
    L(v, mr.inputs["Value"])
    r = N("ShaderNodeValToRGB"); cr = r.color_ramp; cr.interpolation = "EASE"
    cr.elements[0].position = stops[0][0]; cr.elements[0].color = (*col(stops[0][1]), 1)
    cr.elements[1].position = stops[-1][0]; cr.elements[1].color = (*col(stops[-1][1]), 1)
    for p_, h in stops[1:-1]:
        e = cr.elements.new(p_); e.color = (*col(h), 1)
    L(mr.outputs["Result"], r.inputs["Fac"])
    e = N("ShaderNodeEmission"); L(r.outputs["Color"], e.inputs["Color"]); e.inputs["Strength"].default_value = s
    out = N("ShaderNodeOutputMaterial"); L(e.outputs[0], out.inputs[0])
    return m


def camera_only(o):
    for a in ("visible_diffuse", "visible_glossy", "visible_shadow", "visible_transmission", "visible_volume_scatter"):
        setattr(o, a, False)
    return o


def no_glaze(o):
    """Keep a prop out of reflections, so his face stays one calm black."""
    o.visible_glossy = False; return o


def parent_to(o, body):
    o.parent = body; o.matrix_parent_inverse = Matrix.Identity(4); return o


def lathe(name, prof, seg=128, mat=None):
    """Revolve [(r, z), ...] about z. Profiles that start or end at r=0 close themselves."""
    verts, faces = [], []
    n = len(prof)
    for s in range(seg):
        t = 2 * math.pi * s / seg
        for r, z in prof: verts.append((r * math.cos(t), r * math.sin(t), z))
    for s in range(seg):
        s2 = (s + 1) % seg
        for k in range(n - 1):
            a, b = s * n + k, s * n + k + 1; c, d = s2 * n + k + 1, s2 * n + k
            faces.append((a, b, c, d))
    return mesh_obj(name, verts, faces, mat=mat)


def sweep(name, path, section, closed_path=True, mat=None):
    """Sweep a closed 2D section [(u, v)] along a planar closed path in xy: u along the path's outward normal,
    v along z. path: list of (x, y, extra_u)."""
    verts, faces = [], []
    n = len(section); m = len(path)
    for i_, (x, y, du) in enumerate(path):
        xp, yp, _ = path[(i_ + 1) % m]; xm, ym, _ = path[(i_ - 1) % m]
        tx, ty = xp - xm, yp - ym; L_ = math.hypot(tx, ty) or 1
        nx, ny = ty / L_, -tx / L_
        if nx * x + ny * y < 0: nx, ny = -nx, -ny
        for u, v in section:
            verts.append((x + nx * (u + du), y + ny * (u + du), v))
    rng_ = range(m) if closed_path else range(m - 1)
    for i_ in rng_:
        i2 = (i_ + 1) % m
        for k in range(n):
            k2 = (k + 1) % n
            faces.append((i_ * n + k, i_ * n + k2, i2 * n + k2, i2 * n + k))
    return mesh_obj(name, verts, faces, mat=mat)


def superellipse(a, c, p, nseg, k=0.0, kn=0):
    """Closed path around a rounded rectangle in xy (half sizes a, c), with an optional rib offset."""
    out = []
    for s in range(nseg):
        t = 2 * math.pi * s / nseg
        ct, st = math.cos(t), math.sin(t)
        x = a * np.sign(ct) * abs(ct) ** (2 / p); y = c * np.sign(st) * abs(st) ** (2 / p)
        out.append((x, y, k * math.cos(kn * t) if kn else 0.0))
    return out


def rounded_section(hu, hv, p=3, n=24):
    return [(hu * np.sign(math.cos(t)) * abs(math.cos(t)) ** (2 / p), hv * np.sign(math.sin(t)) * abs(math.sin(t)) ** (2 / p))
            for t in (2 * math.pi * s / n for s in range(n))]


def box(name, a, c, b, loc, mat=None, p=8, q=8, N=24, rot=(0, 0, 0)):
    o = K.ns["superquad"](name, a, b, c, p, q, N)
    if mat: o.data.materials.append(mat)
    o.location = loc; o.rotation_euler = rot
    return o


def by_mode(light, dark=None, tint=None):
    m = MODE(); v = {"light": light, "dark": dark, "tint": tint}.get(m)
    return light if v is None else v


def body():
    return bpy.data.objects["Blok"]


def point(name, loc, energy, color="#FFFFFF", r=0.3):
    d = bpy.data.lights.new(name, "POINT"); d.energy = energy; d.shadow_soft_size = r
    d.color = (1, 1, 1) if TINT() else tuple(x / max(lin(color)) for x in lin(color))
    o = link(bpy.data.objects.new(name, d)); o.location = loc; o.visible_glossy = False
    return o


def opaque():
    bpy.context.scene.render.film_transparent = False


def angle_bump(nt, b, nrib, strength=0.4, dist=0.02):
    """Vertical ribs around z (knit), as a bump on Principled b."""
    N = nt.nodes.new; L = nt.links.new
    tc = N("ShaderNodeTexCoord"); sep = N("ShaderNodeSeparateXYZ"); L(tc.outputs["Object"], sep.inputs[0])
    at = N("ShaderNodeMath"); at.operation = "ARCTAN2"; L(sep.outputs["Y"], at.inputs[0]); L(sep.outputs["X"], at.inputs[1])
    mu = N("ShaderNodeMath"); mu.operation = "MULTIPLY"; L(at.outputs[0], mu.inputs[0]); mu.inputs[1].default_value = nrib
    si = N("ShaderNodeMath"); si.operation = "SINE"; L(mu.outputs[0], si.inputs[0])
    ab = N("ShaderNodeMath"); ab.operation = "ABSOLUTE"; L(si.outputs[0], ab.inputs[0])
    bu = N("ShaderNodeBump"); bu.inputs["Strength"].default_value = strength; bu.inputs["Distance"].default_value = dist
    L(ab.outputs[0], bu.inputs["Height"]); L(bu.outputs["Normal"], b.inputs["Normal"])


def noise_bump(nt, b, scale=20.0, strength=0.3, dist=0.02, detail=4.0):
    N = nt.nodes.new; L = nt.links.new
    tx = N("ShaderNodeTexNoise"); tx.inputs["Scale"].default_value = scale; tx.inputs["Detail"].default_value = detail
    bu = N("ShaderNodeBump"); bu.inputs["Strength"].default_value = strength; bu.inputs["Distance"].default_value = dist
    L(tx.outputs["Fac"], bu.inputs["Height"]); L(bu.outputs["Normal"], b.inputs["Normal"])


# ---------------------------------------------------------------- settings
# Each: ARGS (scene.py overrides on top of BASE) and a build function run after scene.py's build().

def winter_args():
    return dict(grid="-1,1,-1,1", gold_cells="1,0", wall=1, cell_gap=0.045, cell_jit=3, seed=5,
                bx=-0.2, bz=-0.3, frame=2.7, aim_x=0.02, aim_z=0.05, cam_el=2, cam_az=10, eye_x=0.1,
                key_col="#DDE6F4", key_e=560, fill_col="#C9D6EA", fill_e=110, cell_col="#EEF0F0", env_warm=0.0,
                ground="#8F9BAE",
                # lights off by moonlight, as the shipped icon's dark: a cool key, the gold cell as the room's lamp
                **{"dark:key_e": 300, "dark:key_col": "#A9B8FF", "dark:fill_e": 10, "dark:bounce_on": 0,
                   "dark:diff_world": 0.06, "dark:eye_emit": 1.8, "dark:env_warm": 0.2, "dark:gold_emit": 1.4,
                   "dark:pin_e": 3, "dark:cell_col": "#B4B8C6", "dark:lamp_e": 100, "dark:lamp_y": -0.8,
                   "dark:lamp_r": 0.8, "dark:lamp_z": -0.4, "dark:ground": "#0B0A10",
                   "tint:pin_e": 2, "tint:key_e": 150, "tint:fill_e": 20, "tint:bounce_on": 0, "tint:diff_world": 0.12,
                   "tint:lamp_e": 40, "tint:lamp_y": -0.45, "tint:ground": "#131313"})


def winter():
    """First snow: his grid out in the cold, snow along every cell's top, a knit beanie with a pompom."""
    b = body(); Pp = P()
    snow = pmat("Snow", "#F6F8FA", rough=0.55, sss=0.25, k=by_mode(1.0, 0.85, 0.3))
    noise_bump(snow.node_tree, bsdf(snow), scale=9, strength=0.25)
    a = Pp["a"]; pitch = 2 * a + Pp["cell_gap"]; wall_y = Pp["c"] * 0.8
    rs = random.Random(3)
    for o in list(bpy.data.objects):
        if o.name.startswith("Cell"):
            mw = o.matrix_world; c_ = mw.translation
            lump = K.ns["superquad"]("Snow_" + o.name, a * rs.uniform(0.95, 1.04), 0.13 * rs.uniform(0.85, 1.15), 0.17, 2.4, 2.0, 40)
            lump.data.materials.append(snow)
            lump.location = (c_.x + rs.uniform(-0.04, 0.04), c_.y - 0.1, c_.z + a + 0.02)
            lump.rotation_euler = (0, math.radians(rs.uniform(-3, 3)), 0)
            no_glaze(lump)
    # the beanie, in his own frame so it leans with him
    wool = pmat("Wool", "#C8452B", rough=0.85, sheen=0.7)
    bsdf(wool).inputs["Sheen Tint"].default_value = (1.0, 0.8, 0.7, 1)
    angle_bump(wool.node_tree, bsdf(wool), 26, strength=0.35, dist=0.03)
    dome = K.ns["superquad"]("BeanieDome", 0.735, 0.5, 0.385, 2.6, 2.6, 64)
    bm = bmesh.new(); bm.from_mesh(dome.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -0.02], context="VERTS"); bm.to_mesh(dome.data); bm.free()
    dome.data.materials.append(wool); dome.location = (0, 0, 0.5); parent_to(dome, b); no_glaze(dome)
    cuff_mat = pmat("Cuff", "#C8452B", rough=0.85, sheen=0.7)
    bsdf(cuff_mat).inputs["Sheen Tint"].default_value = (1.0, 0.8, 0.7, 1)
    path = superellipse(0.73, 0.38, 3.2, 192, k=0.012, kn=48)
    sec = [(u, v + 0.56) for u, v in rounded_section(0.06, 0.14, 2.6, 24)]
    cuff = sweep("BeanieCuff", path, sec, mat=cuff_mat); subsurf(cuff, 1); parent_to(cuff, b); no_glaze(cuff)
    pom = pmat("Pompom", "#D4552F", rough=0.95, sheen=1.0)
    noise_bump(pom.node_tree, bsdf(pom), scale=60, strength=0.6, dist=0.02)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=5, radius=0.23, location=(0, 0, 1.12))
    pp = bpy.context.active_object; pp.name = "Pompom"; pp.data.materials.append(pom)
    tx = bpy.data.textures.new("Fluff", "CLOUDS"); tx.noise_scale = 0.05
    dm = pp.modifiers.new("fluff", "DISPLACE"); dm.texture = tx; dm.strength = 0.04
    for f in pp.data.polygons: f.use_smooth = True
    parent_to(pp, b); no_glaze(pp)


def orbit_args():
    return dict(frame=3.5, aim_x=0.2, aim_z=0.15, cam_el=-4, cam_az=4, roll=-14, expr="curious", eye_x=0.06,
                cur=1, cur_s=0.2, cur_t=0.07, cur_x=1.35, cur_z=1.15, cur_y=0.1, cur_roll=12, cur_gx=-0.3,
                key_az=-150, key_el=30, key_e=900, key_col="#FFF4E6", fill_e=40, fill_col="#7C8CFF",
                bounce_on=0, diff_world=0.25, env_warm=0.0,
                **{"dark:key_e": 520, "dark:key_col": "#C9D3FF", "dark:eye_emit": 1.8, "dark:gold_emit": 1.4,
                   "dark:pin_e": 3, "dark:lamp_e": 60, "dark:lamp_r": 0.4, "dark:lamp_y": -0.3, "dark:diff_world": 0.1,
                   "tint:key_e": 420, "tint:fill_e": 10, "tint:lamp_e": 30, "tint:pin_e": 2, "tint:diff_world": 0.1})


def orbit():
    """Orbit: a small planet of his own, a bone ring round him, the gold cell his moon."""
    opaque(); b = body()
    sky = ramp_emit("Space", [(0.0, "#2B3C8F"), (0.55, "#1D2A6E"), (1.0, "#141C4E")], lo=0.0, hi=9.0,
                    s=by_mode(1.5, 0.6, 0.55), radial=True)
    bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 8, 0), rotation=(math.radians(90), 0, 0))
    bg = bpy.context.active_object; bg.data.materials.append(sky); camera_only(bg)
    ring = pmat("Ring", "#EDEAE2", rough=0.45, coat=0.4, coat_rough=0.15)
    rk = by_mode(1.0, 0.8, 0.55)
    # faint banding across the ring, like a planet's: bone tones, never a colour
    nt = ring.node_tree; N = nt.nodes.new; L = nt.links.new
    tc = N("ShaderNodeTexCoord"); vl = N("ShaderNodeVectorMath"); vl.operation = "LENGTH"; L(tc.outputs["Object"], vl.inputs[0])
    wv = N("ShaderNodeValToRGB"); cr = wv.color_ramp; cr.interpolation = "CONSTANT"
    bands = [(0.0, "#EDEAE2"), (0.3, "#D9D4C8"), (0.42, "#EDEAE2"), (0.7, "#E2DED3"), (0.85, "#C9C3B5")]
    mr = N("ShaderNodeMapRange"); mr.inputs["From Min"].default_value = 1.08; mr.inputs["From Max"].default_value = 1.62
    L(vl.outputs["Value"], mr.inputs["Value"])
    cr.elements[0].position = 0; cr.elements[0].color = (*[v * rk for v in col(bands[0][1])], 1)
    cr.elements[1].position = bands[1][0]; cr.elements[1].color = (*[v * rk for v in col(bands[1][1])], 1)
    for p_, h in bands[2:]:
        e = cr.elements.new(p_); e.color = (*[v * rk for v in col(h)], 1)
    L(mr.outputs["Result"], wv.inputs["Fac"]); L(wv.outputs["Color"], bsdf(ring).inputs["Base Color"])
    ann = lathe("Ring", [(1.08, 0.0), (1.62, 0.0), (1.62, 0.018), (1.08, 0.018), (1.08, 0.0)], 256, ring)
    ann.data.polygons.foreach_set("use_smooth", [False] * len(ann.data.polygons))
    ann.rotation_euler = (math.radians(20), 0, math.radians(-8))
    ann.location = (0, 0, -0.05)
    rot = Matrix.Rotation(math.radians(P()["roll"]), 4, "Y")
    ann.matrix_world = Matrix.Translation(b.matrix_world.translation) @ rot @ Matrix.Translation((0, 0, -0.05)) @ ann.rotation_euler.to_matrix().to_4x4()
    no_glaze(ann)
    # a few faint far stars, small and dim (no sparkle)
    star = emit_mat("Star", "#DDE3FF", 1.0)
    rs = random.Random(11)
    for k in range(9):
        x, z = rs.uniform(-4, 4), rs.uniform(-4, 4)
        if abs(x) < 2.3 and abs(z) < 2.0: continue
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=rs.uniform(0.012, 0.022), location=(x * 0.55, 6, z * 0.55))
        st = bpy.context.active_object; st.data.materials.append(star); camera_only(st)


def library_args():
    return dict(frame=2.75, aim_z=0.05, cam_el=-4, cam_az=-8, roll=3, eye_r=0.19, eye_gap=0.6, eye_z=0.12,
                expr="watching", look=-150, look_amt=0.35, key_e=450, key_col="#FFD9AE", fill_e=50, fill_col="#FFE7CC",
                bounce_e=40, fstop=0.6, diff_world=0.35,
                **{"dark:key_e": 160, "dark:fill_e": 12, "dark:bounce_on": 0, "dark:diff_world": 0.08, "dark:eye_emit": 1.8,
                   "tint:key_e": 160, "tint:fill_e": 12, "tint:bounce_on": 0, "tint:diff_world": 0.1})


def library():
    """Library: round cherry spectacles, a walnut desk, shelves of books soft behind."""
    opaque(); b = body()
    zmin = -0.68
    bk = by_mode(1.0, 0.55, 0.35)
    walnut = pmat("Walnut", "#5B3A26", rough=0.35, coat=0.5, coat_rough=0.15, k=bk)
    noise_bump(walnut.node_tree, bsdf(walnut), scale=3, strength=0.05)
    bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 0, zmin)); d = bpy.context.active_object
    d.data.materials.append(walnut); no_glaze(d)
    wall = pmat("LibWall", "#3D2A20", rough=0.8, k=bk)
    bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 4.2, 0), rotation=(math.radians(90), 0, 0))
    bpy.context.active_object.data.materials.append(wall); no_glaze(bpy.context.active_object)
    spines = ["#6E2A25", "#6B6A3A", "#4A5563", "#E6DFD0", "#2B2A2E", "#8C4A2F", "#D9D2C2", "#3F5A4C", "#A2412F"]
    mats = [pmat(f"Spine{k}", h, rough=0.7, k=bk) for k, h in enumerate(spines)]
    shelf = pmat("Shelf", "#4A2F20", rough=0.5, k=bk)
    rs = random.Random(7)
    for row, z0 in enumerate([-0.9, 0.35, 1.6, 2.85]):
        o = box(f"Shelf{row}", 6, 0.35, 0.04, (0, 3.6, z0), shelf); no_glaze(o)
        x = -5.5
        while x < 5.5:
            w_ = rs.uniform(0.07, 0.16); h = rs.uniform(0.75, 1.05)
            bk = box("Book", w_ / 2, 0.3, h / 2, (x + w_ / 2, 3.6, z0 + 0.04 + h / 2), rs.choice(mats), p=10, q=10, N=6)
            if rs.random() < 0.07: bk.rotation_euler = (0, math.radians(rs.uniform(-12, 12)), 0)
            no_glaze(bk); x += w_ + 0.006
    # spectacles in his frame: two round rims around his eyes, a keyhole bridge, temples to his sides
    # tinted: the frames go to a light grey so the tint lands on them and his eyes, not a dark smudge
    ac = pmat("Acetate", by_mode("#A3282A", "#B22E2C", "#D8D8D8"), rough=0.22, coat=0.8, coat_rough=0.1, sss=0.2)
    Pp = P(); ez = Pp["eye_z"]; g = Pp["eye_gap"] / 2; yf = -(Pp["c"] + Pp["crown"]) - 0.035
    for s in (-1, 1):
        bpy.ops.mesh.primitive_torus_add(major_radius=0.265, minor_radius=0.032, major_segments=96, minor_segments=24,
                                         location=(s * g, yf, ez), rotation=(math.radians(90), 0, 0))
        r = bpy.context.active_object; r.data.materials.append(ac); bpy.ops.object.shade_smooth()
        parent_to(r, b); no_glaze(r)
        tm = box(f"Temple{s}", 0.022, 0.22, 0.03, (s * 0.69, yf + 0.25, ez + 0.06), ac, p=4, q=4, N=12)
        parent_to(tm, b); no_glaze(tm)
        hg = box(f"Hinge{s}", 0.06, 0.03, 0.035, (s * 0.64, yf + 0.01, ez + 0.06), ac, p=4, q=4, N=12)
        parent_to(hg, b); no_glaze(hg)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.06, minor_radius=0.022, major_segments=48, minor_segments=16,
                                     location=(0, yf, ez + 0.13), rotation=(math.radians(90), 0, 0))
    br = bpy.context.active_object; br.data.materials.append(ac); bpy.ops.object.shade_smooth(); parent_to(br, b); no_glaze(br)
    point("Lamp", (-1.8, -1.2, 1.6), by_mode(140, 260, 200), "#FFC58A", 0.4)


SETTINGS = {
    "winter": (winter_args, winter),
    "orbit": (orbit_args, orbit),
    "library": (library_args, library),
}

args_fn, build_fn = SETTINGS[NAME]
args = dict(BASE); args.update(args_fn())
K.ns = run_scene(args)
K.ns["build"]()
build_fn()
bpy.context.view_layer.update()
if own["--blend"]:
    for im in bpy.data.images:
        if im.name == "EyeMask": im.pack()
    bpy.ops.wm.save_as_mainfile(filepath=own["--blend"], compress=True)
if bpy.context.scene.render.film_transparent: print("@@GROUND", K.ns["P"]["ground"] or "#000000")
bpy.ops.render.render(write_still=True)
print("@@DONE", K.ns["A"].out)
