"""The invite link's preview, Pulled out: the icon's own scene.py, with the gold cell slid out of its slot.

Runs inside Blender 5.3, exactly as scene.py does, with the same arguments:
  blender -b --factory-startup --python-exit-code 1 -P invite.py -- --mode light --out OUT.png --w 1200 --h 630 --set ...

scene.py builds the room (him, the grid, the gold, the camera, the light) from its --set args. This
script runs it up to the render, then reads its own options from the environment:

  PULL       JSON. Slides the gold cell out of the wall toward the camera, as a chair is pulled out
             from a table: dy (toward the camera is negative), dx, dz, yaw and tilt in degrees.
  BLEND      write the scene as a .blend here (images packed), before rendering.
"""
import json, math, os

import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
SCENE = os.path.normpath(os.path.join(HERE, "..", "..", "logo", "app-icon", "crosstopher", "scene.py"))

src = open(SCENE).read()
cut = src.rindex("bpy.ops.render.render(write_still=True)")
NS = {"__name__": "__main__", "__file__": SCENE}
exec(compile(src[:cut], SCENE, "exec"), NS)   # builds the room; renders nothing
A = NS["A"]


def pull(cfg):
    """Slide the gold cell out of its slot toward the camera (scene -y), turned a little. Its glint
    light and lamp move with it."""
    gold = bpy.data.objects["GoldCell0"]
    c = gold.matrix_world.translation.copy()
    M = (Matrix.Translation(c + Vector((cfg.get("dx", 0.0), cfg.get("dy", -0.45), cfg.get("dz", 0.0))))
         @ Matrix.Rotation(math.radians(cfg.get("yaw", 0.0)), 4, "Z") @ Matrix.Rotation(math.radians(cfg.get("tilt", 0.0)), 4, "X")
         @ Matrix.Translation(-c))
    gold.matrix_world = M @ gold.matrix_world
    for o in bpy.data.objects:
        if o.type == "LIGHT" and o.name.startswith(("Pin", "Lamp")):
            o.matrix_world = M @ o.matrix_world


cfg = os.environ.get("PULL")
if cfg:
    pull(json.loads(cfg))

blend = os.environ.get("BLEND")
if blend:
    try: bpy.ops.file.pack_all()
    except Exception as e: print("pack_all:", e)
    bpy.ops.wm.save_as_mainfile(filepath=blend, compress=True)

bpy.ops.render.render(write_still=True)
print("@@DONE", A.out)
