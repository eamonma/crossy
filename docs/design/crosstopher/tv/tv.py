"""Front row: Crosstopher on the party TV, lit by the board he watches (README.md beside this).

The icon's own scene.py builds him (the shipped look, the moonlit dark), run up to its render the
way docs/design/crosstopher/invite/invite.py runs it. Then this script turns the room into the TV's:

  - the floor is real, not a shadow catcher: the TV's night ground (#121118), matte, so the
    board's light pools on it beside him;
  - the board is one rectangular area light off-frame to screen right, where the real board sits on
    the TV. It is the only light that reaches the floor. Cool bone in the lobby, gold at the finish.
    Lights never appear in reflections (brand.md), so it lights him and the floor and is not seen.

Runs inside Blender 5.3, with scene.py's arguments:
  blender -b --factory-startup --python-exit-code 1 -P tv.py -- --mode dark --out OUT.png --w W --h H --set ...

Options from the environment:
  SCREEN  JSON: the board's light. x, y, z its centre; w, h its size; e its energy (W); col its hex.
  FLOOR   JSON: rough (roughness), spec (specular), col (hex), scale (of scene.py's 60 wide plane),
          glow (its own radiance, linear RGB, so unlit floor lands on the
          ground's colour after the view transform), back_y (the backdrop). Absent: scene.py's shadow catcher.
"""
import json, math, os

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
SCENE = os.environ.get("SCENE_PY") or os.path.normpath(
    os.path.join(HERE, "..", "..", "logo", "app-icon", "crosstopher", "scene.py"))

src = open(SCENE).read()
cut = src.rindex("bpy.ops.render.render(write_still=True)")
NS = {"__name__": "__main__", "__file__": SCENE}
exec(compile(src[:cut], SCENE, "exec"), NS)
A, P, lin = NS["A"], NS["P"], NS["lin"]


def norm(h):
    c = lin(h)
    m = max(c)
    return tuple(x / m for x in c)


body = bpy.data.objects["Blok"]
him = body.matrix_world.translation.copy()

floor = os.environ.get("FLOOR")
if floor:
    f = json.loads(floor)
    for o in bpy.data.objects:
        if o.type == "MESH" and o.is_shadow_catcher and o.name.startswith("Plane"):
            o.is_shadow_catcher = False
            o.scale = (f.get("scale", 12.0),) * 3   # the far edge past the horizon: no line where the floor stops
            o.visible_glossy = True
            m = bpy.data.materials.new("TvFloor")
            m.use_nodes = True
            b = m.node_tree.nodes["Principled BSDF"]
            b.inputs["Base Color"].default_value = (*lin(f.get("col", "#121118")), 1)
            b.inputs["Roughness"].default_value = f.get("rough", 0.45)
            b.inputs["Specular IOR Level"].default_value = f.get("spec", 0.35)
            # Unlit floor shows as the TV's ground after the view transform, so it meets the ground
            # past its horizon with no band.
            # Khronos PBR Neutral subtracts an offset set by the darkest channel, which saturates near
            # blacks: the ground's own hex as emission comes out blue. `glow` is the floor's radiance
            # in linear light, solved through that curve and the dark exposure to land on GROUND.
            glow = f.get("glow")
            if glow:
                b.inputs["Emission Color"].default_value = (*glow, 1)
                b.inputs["Emission Strength"].default_value = 1.0
            o.data.materials.clear()
            o.data.materials.append(m)
    # The far side of the room: a dark backdrop, so the floor mirrors night at grazing angles and
    # not the glaze's cool world. A holdout to the camera, so there it is the TV's own ground.
    bpy.ops.mesh.primitive_plane_add(size=200, location=(0, f.get("back_y", 7.0), 0), rotation=(math.radians(90), 0, 0))
    bk = bpy.context.active_object
    mb = bpy.data.materials.new("TvBack")
    mb.use_nodes = True
    bb = mb.node_tree.nodes["Principled BSDF"]
    bb.inputs["Base Color"].default_value = (*lin(f.get("col", "#121118")), 1)
    bb.inputs["Roughness"].default_value = 1.0
    bb.inputs["Specular IOR Level"].default_value = 0.0
    bk.data.materials.append(mb)
    bk.visible_glossy = True
    bk.is_holdout = True   # the camera sees the TV's ground through it (post.py lays it on GROUND)

screen = os.environ.get("SCREEN")
if screen:
    s = json.loads(screen)
    d = bpy.data.lights.new("Board", "AREA")
    d.shape = "RECTANGLE"
    d.size = s.get("w", 3.0)
    d.size_y = s.get("h", 2.0)
    d.energy = s.get("e", 400.0)
    d.color = norm(s.get("col", "#C9CFDD"))
    o = bpy.data.objects.new("Board", d)
    bpy.context.scene.collection.objects.link(o)
    o.location = Vector((s.get("x", 4.0), s.get("y", -1.5), s.get("z", 0.6)))
    o.rotation_euler = (him - o.location).to_track_quat("-Z", "Y").to_euler()
    o.visible_camera = False
    o.visible_glossy = False

bpy.ops.render.render(write_still=True)
print("@@DONE", A.out)
