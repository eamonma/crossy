"""The porcelain animals' kiln: one figure rendered as stills an app can composite, the way it does
the reveal's tile (apps/web/src/endgame/titles/kiln/tile.py). Materials, key and sky are that
script's, so a figure and a tile are one family.

The board is seen from straight above; a figure seen that way flattens into a relief. So the figure is
drawn standing, as a pop-up: its own camera looks at it from the front and ELEVATION degrees up, and
the still is laid over the board with its foot on the square. Its shadow is cast by the tile's own
key, so it falls the way the tiles' shadows do, and is seen by the figure's own camera, so it lies
under the figure's feet at any size.

Passes, each a still on a transparent frame VIEW squares across:

  bisque   the unglazed figure: matte bone clay with a fine grain (and its eyes, when it has them)
  shade    the glazed body in white: its shading, for the page to deepen a person's colour by
  sheen    the glaze's satin alone, on black
  mask     where the glaze lies: 1 on glaze, 0 on bare clay (the foot ring, a reserve) and on eyes
  cav      the surface's curvature, 0.5 flat: post.py thins the glaze on edges and pools it in
           hollows with it
  shadow   the figure's shadow on the board, as its own camera sees it
  glazed   a check only: the figure glazed in Cycles in one colour, to hold the composite against

  --seq thrown:N renders N bisque frames of the figure thrown on a wheel from its tile's clay: it
  grows from a low pat and turns as it comes, ending as the bisque still.

Runs inside Blender 5.3 (Cycles, OptiX GPU):
  blender -b --factory-startup --python-exit-code 1 -P scene.py -- --animal hare --out /abs/dir
"""
import argparse, math, os, sys
import bpy
import numpy as np
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import figures

ap = argparse.ArgumentParser()
ap.add_argument("--animal", required=True, choices=figures.ORDER)
ap.add_argument("--out", required=True)
ap.add_argument("--passes", default="bisque,shade,sheen,mask,cav,shadow")
ap.add_argument("--eyes", default="none", help="comma list of none, kin, dot")
ap.add_argument("--glazed", default="", help="comma list of colours for the check render")
ap.add_argument("--seq", default="", help="thrown:N")
ap.add_argument("--px", type=int, default=768)
ap.add_argument("--seqpx", type=int, default=384, help="the thrown frames' size")
ap.add_argument("--samples", type=int, default=192)
ap.add_argument("--h", type=float, default=0.005, help="the mesh's grid pitch, in squares")
ap.add_argument("--turn", type=float, default=0.0, help="degrees off the presented view")
A = ap.parse_args(sys.argv[sys.argv.index("--") + 1:])

VIEW = 1.6          # the frame, in squares: the tile stills' own
ELEVATION = 34.0    # the figure's camera, degrees above level
AIM = 0.3           # the height that camera looks at, so a figure sits mid frame
BISQUE = "#E9E2D4"
BONE = "#EDEAE2"
INK = "#17161A"
ROOM = {"teal": "#3BC7B4", "poppy": "#FF7A50", "ochre": "#E0A93E", "violet": "#9D95FF"}
KEY_BOARD = (135.0, 52.0)    # the tile's key: azimuth, elevation
KEY_FIGURE = (222.0, 42.0)   # the same light as the standing figure meets it: upper left, in front

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene


def lin(h):
    c = [int(h.lstrip("#")[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def aim(az, el):
    a, e = math.radians(az), math.radians(el)
    return Vector((math.cos(e) * math.cos(a), math.cos(e) * math.sin(a), math.sin(e)))


# ---- materials ----

def principled(name):
    m = bpy.data.materials.new(name); m.use_nodes = True
    return m, m.node_tree, m.node_tree.nodes["Principled BSDF"]


def grain(nt, b):
    """The grain of fired clay: a fine bump, felt rather than seen."""
    co = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise"); noise.inputs["Scale"].default_value = 190.0
    noise.inputs["Detail"].default_value = 6.0
    bump = nt.nodes.new("ShaderNodeBump"); bump.inputs["Strength"].default_value = 0.08
    bump.inputs["Distance"].default_value = 0.002
    nt.links.new(co.outputs["Object"], noise.inputs["Vector"])
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], b.inputs["Normal"])


def mat_bisque():
    m, nt, b = principled("bisque")
    b.inputs["Base Color"].default_value = (*lin(BISQUE), 1)
    b.inputs["Roughness"].default_value = 0.92
    b.inputs["Specular IOR Level"].default_value = 0.25
    grain(nt, b)
    return m


def mat_shade():
    m, nt, b = principled("shade")
    b.inputs["Base Color"].default_value = (1, 1, 1, 1)
    b.inputs["Roughness"].default_value = 0.6
    b.inputs["Specular IOR Level"].default_value = 0.0
    return m


def mat_sheen():
    """The satin alone: a black body under a soft coat. Softer than the tile's, so a round figure
    carries a broad satin and no hot spot."""
    m, nt, b = principled("sheen")
    b.inputs["Base Color"].default_value = (0, 0, 0, 1)
    b.inputs["Roughness"].default_value = 1.0
    b.inputs["Specular IOR Level"].default_value = 0.0
    b.inputs["Coat Weight"].default_value = 1.0
    b.inputs["Coat Roughness"].default_value = 0.34
    return m


def mat_value(name, attribute, scale=1.0, offset=0.0):
    """A vertex number as light, straight to the frame."""
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    at = nt.nodes.new("ShaderNodeAttribute"); at.attribute_name = attribute
    mul = nt.nodes.new("ShaderNodeMath"); mul.operation = "MULTIPLY_ADD"
    mul.inputs[1].default_value = scale; mul.inputs[2].default_value = offset
    em = nt.nodes.new("ShaderNodeEmission"); out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(at.outputs["Fac"], mul.inputs[0])
    nt.links.new(mul.outputs["Value"], em.inputs["Color"])
    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
    return m


def mat_enamel(name, colour, rough):
    m, nt, b = principled(name)
    b.inputs["Base Color"].default_value = (*lin(colour), 1)
    b.inputs["Roughness"].default_value = rough
    return m


def mat_glazed(colour):
    """The check: glaze as Cycles shades it. Thin and pale on edges, deep in hollows, bare clay
    where the mask says."""
    m, nt, b = principled("glazed")
    c = np.array(lin(colour))
    at = nt.nodes.new("ShaderNodeAttribute"); at.attribute_name = "cav"

    def band(lo, hi):
        n = nt.nodes.new("ShaderNodeMapRange"); n.interpolation_type = "SMOOTHSTEP"
        n.inputs["From Min"].default_value = lo; n.inputs["From Max"].default_value = hi
        nt.links.new(at.outputs["Fac"], n.inputs["Value"])
        return n.outputs["Result"]

    def mix(fac, a, bcol):
        # A Mix node's colour sockets by place: factor 0, A 6, B 7, result 2.
        n = nt.nodes.new("ShaderNodeMix"); n.data_type = "RGBA"
        nt.links.new(fac, n.inputs[0])
        if isinstance(a, tuple): n.inputs[6].default_value = a
        else: nt.links.new(a, n.inputs[6])
        n.inputs[7].default_value = bcol
        return n.outputs[2]

    pale = tuple(c + (1 - c) * 0.6) + (1,)
    deep = tuple(c * c * 0.55) + (1,)
    col = mix(band(*THIN), tuple(c) + (1,), pale)
    col = mix(band(*POOL), col, deep)
    nt.links.new(col, b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = 0.6
    b.inputs["Coat Weight"].default_value = 1.0
    b.inputs["Coat Roughness"].default_value = 0.34
    # Bare clay under the mask.
    clay = nt.nodes.new("ShaderNodeBsdfPrincipled")
    clay.inputs["Base Color"].default_value = (*lin(BISQUE), 1)
    clay.inputs["Roughness"].default_value = 0.92
    clay.inputs["Specular IOR Level"].default_value = 0.25
    grain(nt, clay)
    glz = nt.nodes.new("ShaderNodeAttribute"); glz.attribute_name = "glz"
    ms = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(glz.outputs["Fac"], ms.inputs["Fac"])
    nt.links.new(clay.outputs["BSDF"], ms.inputs[1]); nt.links.new(b.outputs["BSDF"], ms.inputs[2])
    nt.links.new(ms.outputs["Shader"], nt.nodes["Material Output"].inputs["Surface"])
    return m


# Curvature, per square, where the glaze thins to pale and where it pools: post.py's own numbers.
THIN = (7.0, 24.0)
POOL = (-2.0, -11.0)
CAV_SPAN = 80.0     # the cav still holds curvature over -CAV_SPAN .. CAV_SPAN


# ---- the room ----

def world():
    """What the glaze sees: one slow sweep, bright toward the key's side, no shapes in it. A faint
    floor of cool light keeps a figure's far side off black, so its outline holds on a night board."""
    w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True
    nt = w.node_tree; bg = nt.nodes["Background"]
    coord = nt.nodes.new("ShaderNodeTexCoord")
    dot = nt.nodes.new("ShaderNodeVectorMath"); dot.operation = "DOT_PRODUCT"
    nt.links.new(coord.outputs["Generated"], dot.inputs[0])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.2
    ramp.color_ramp.elements[1].position = 1.0; ramp.color_ramp.elements[1].color = (*lin("#DDE3F2"), 1)
    nt.links.new(dot.outputs["Value"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    return dot, ramp, bg


def set_world(kind):
    board = kind == "shadow"
    d = aim(*(KEY_BOARD if board else KEY_FIGURE))
    # The tile's sweep leans a little above its key; keep that lean.
    W_DOT.inputs[1].default_value = Vector((d.x * 0.8, d.y * 0.8, d.z + 0.2)).normalized()
    floor = 0.0 if kind in ("sheen", "shadow") else 0.16
    W_RAMP.color_ramp.elements[0].color = (floor * 0.85, floor * 0.92, floor * 1.1, 1)
    W_BG.inputs["Strength"].default_value = 1.4 if kind == "sheen" else 0.3


def key(name, az, el, energy):
    """The room's key, soft, a touch cool: the board's moonlight."""
    d = bpy.data.lights.new(name, "AREA"); d.energy = energy; d.size = 2.0; d.color = lin("#EEF0F6")
    ob = bpy.data.objects.new(name, d); sc.collection.objects.link(ob)
    target = Vector((0, 0, AIM if name == "figure" else 0))
    ob.location = target + aim(az, el) * 3.0
    ob.rotation_euler = (target - ob.location).to_track_quat("-Z", "Y").to_euler()
    ob.visible_glossy = False  # lights never appear in reflections
    return ob


def camera():
    c = bpy.data.cameras.new("figure"); c.type = "ORTHO"; c.ortho_scale = VIEW
    fig = bpy.data.objects.new("figure-cam", c); sc.collection.objects.link(fig)
    e = math.radians(ELEVATION)
    target = Vector((0, 0, AIM))
    fig.location = target + 6 * Vector((0, -math.cos(e), math.sin(e)))
    fig.rotation_euler = (target - fig.location).to_track_quat("-Z", "Y").to_euler()
    return fig


# ---- the figure ----

def mesh_of(name, g):
    me = bpy.data.meshes.new(name)
    me.from_pydata(g["verts"].tolist(), [], g["quads"].tolist()); me.update()
    for nm in ("cav", "glz"):
        if nm in g:
            me.attributes.new(nm, "FLOAT", "POINT").data.foreach_set("value", g[nm].astype(np.float32))
    for p in me.polygons: p.use_smooth = True
    return me


def figure(name):
    g = figures.build(name, A.h)
    ob = bpy.data.objects.new(name, mesh_of(name, g)); sc.collection.objects.link(ob)
    relax = ob.modifiers.new("relax", "SMOOTH"); relax.factor = 0.5; relax.iterations = 4
    return ob, g


def lens(name, at, normal, r, depth, mat, parent):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, location=at)
    ob = bpy.context.active_object; ob.name = name
    ob.scale = (r, r, depth)
    ob.rotation_euler = Vector(normal).to_track_quat("Z", "Y").to_euler()
    for p in ob.data.polygons: p.use_smooth = True
    ob.data.materials.append(mat); ob.parent = parent
    return ob


def eyes(kind, name, g, parent):
    """kin: Crosstopher's own, a bone inlay with his ink for a pupil and one bone catchlight.
    dot: a small dot of ink under the glaze, a figurine's eye."""
    parts = []
    # Toward the light and up, in the figure's own axes, for the catchlight.
    turn = math.radians(-figures.FIGURES[name]["present"])
    up_left = Vector((-0.6 * math.cos(turn), -0.6 * math.sin(turn), 0.8))
    for spec in figures.FIGURES[name]["eyes"]:
        r = spec["r"] * g["scale"]
        for side in ((1,) if spec["one"] else (1, -1)):
            at = (spec["at"][0], spec["at"][1] * side, spec["at"][2])
            out = (spec["out"][0], spec["out"][1] * side, spec["out"][2])
            p, n = figures.surface_point(name, at, out, g["cx"], g["scale"])
            p, n = Vector(p.tolist()), Vector(n.tolist())
            if kind == "dot":
                parts.append(lens("dot", p - n * r * 0.04, n, r * 0.5, r * 0.2, INK_M, parent))
                continue
            parts.append(lens("bone", p - n * r * 0.12, n, r, r * 0.36, BONE_M, parent))
            parts.append(lens("pupil", p + n * r * 0.1, n, r * 0.72, r * 0.3, INK_M, parent))
            flat = (up_left - n * up_left.dot(n)).normalized()
            parts.append(lens("glint", p + n * r * 0.32 + flat * r * 0.3, n, r * 0.2, r * 0.1, BONE_M, parent))
    return parts


# ---- rendering ----

def setup():
    sc.render.engine = "CYCLES"
    p = bpy.context.preferences.addons["cycles"].preferences
    p.compute_device_type = "OPTIX"; p.get_devices()
    for d in p.devices: d.use = d.type == "OPTIX"
    sc.cycles.device = "GPU"
    sc.cycles.samples = A.samples
    sc.cycles.use_denoising = True; sc.cycles.denoiser = "OPENIMAGEDENOISE"
    sc.render.film_transparent = True
    sc.render.resolution_x = sc.render.resolution_y = A.px
    sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_mode = "RGBA"
    sc.render.image_settings.color_depth = "16"
    sc.view_settings.look = "None"


def shoot(kind, path, material):
    """One still. Eyes keep their own enamel in the bisque and the check, and are held out of every
    glaze pass: no glaze lies on them."""
    board = kind == "shadow"
    plain = kind in ("bisque", "glazed")
    set_world(kind)
    KEY_B.hide_render = not board; KEY_F.hide_render = board
    GROUND.hide_render = not board
    FIG.visible_camera = not board
    FIG.data.materials.clear(); FIG.data.materials.append(material)
    for e in EYES:
        e.is_holdout = not plain and not board
        e.visible_camera = not board
    sc.view_settings.view_transform = "Raw" if kind in ("mask", "cav") else "Standard"
    sc.cycles.use_denoising = kind not in ("mask", "cav")
    sc.cycles.samples = 32 if kind in ("mask", "cav") else A.samples
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


def ease_out(x): return 1 - (1 - min(1, max(0, x))) ** 3


def thrown(n, folder):
    """Thrown on the wheel: a low pat of clay, about a tile's worth, is pulled up into the figure,
    turning one and a quarter times and slowing, a touch past its height before it settles. Each
    frame is the clay's own field on its way from pat to figure (figures.clay), meshed afresh. Once
    the figure is whole its eyes open, so the last frame is the bisque still an app shows next."""
    global EYES
    whole = FIG.data
    EYES = eyes("dot", A.animal, G, FIG)
    full = [tuple(e.scale) for e in EYES]
    sc.render.resolution_x = sc.render.resolution_y = A.seqpx
    for f in range(n):
        u = f / (n - 1)
        made = min(1, u / 0.72); made = made * made * (3 - 2 * made)   # slow off the pat, slow into the figure
        if made < 1:
            FIG.data = mesh_of("clay", figures.build(A.animal, max(A.h, 0.006), morph=made))
        else:
            FIG.data = whole
        tall = 1 + 0.07 * math.sin(math.pi * min(1, max(0, (u - 0.45) / 0.5)))   # a little too tall, then down
        FIG.scale = (1 / math.sqrt(tall), 1 / math.sqrt(tall), tall)
        FIG.rotation_euler.z = BASE + math.radians(-450 * (1 - ease_out(u)))
        seen = 0.0 if made < 1 else min(1, (u - 0.72) / 0.14)
        seen = seen * seen * (3 - 2 * seen)
        for e, size in zip(EYES, full):
            e.hide_render = seen <= 0
            e.scale = [v * max(seen, 1e-3) for v in size]
        shoot("bisque", f"{folder}/{f:03d}.png", M["bisque"])
        if FIG.data is not whole:
            clay = FIG.data; FIG.data = whole; bpy.data.meshes.remove(clay)
    FIG.scale = (1, 1, 1); FIG.rotation_euler.z = BASE
    for e in EYES: bpy.data.objects.remove(e, do_unlink=True)
    EYES = []
    sc.render.resolution_x = sc.render.resolution_y = A.px


setup()
W_DOT, W_RAMP, W_BG = world()
sc.camera = camera()
KEY_F = key("figure", *KEY_FIGURE, 120)
KEY_B = key("board", *KEY_BOARD, 120)
bpy.ops.mesh.primitive_plane_add(size=VIEW * 3, location=(0, 0, 0))
GROUND = bpy.context.active_object; GROUND.is_shadow_catcher = True
BONE_M = mat_enamel("bone", BONE, 0.3); INK_M = mat_enamel("ink", INK, 0.2)
M = {"bisque": mat_bisque(), "shade": mat_shade(), "sheen": mat_sheen(), "shadow": mat_shade(),
     "mask": mat_value("mask", "glz"), "cav": mat_value("cav", "cav", 0.5 / CAV_SPAN, 0.5)}
FIG, G = figure(A.animal)
BASE = math.radians(figures.FIGURES[A.animal]["present"] + A.turn)
FIG.rotation_euler.z = BASE
EYES = []

root = f"{A.out}/{A.animal}"
for look in [e for e in A.eyes.split(",") if e]:
    for e in EYES: bpy.data.objects.remove(e, do_unlink=True)
    EYES = [] if look == "none" else eyes(look, A.animal, G, FIG)
    for kind in [k for k in A.passes.split(",") if k]:
        if look != "none" and kind in ("shadow", "cav", "sheen", "shade"):
            continue  # eyes change none of these but by a hole post.py takes from the mask
        shoot(kind, f"{root}/{look}/{kind}.png", M[kind])
    for colour in [c for c in A.glazed.split(",") if c]:
        shoot("glazed", f"{root}/{look}/glazed-{colour}.png", mat_glazed(ROOM.get(colour, colour)))
if A.seq:
    for e in EYES: bpy.data.objects.remove(e, do_unlink=True)
    EYES = []
    style, n = A.seq.split(":")
    thrown(int(n), f"{root}/{style}")
