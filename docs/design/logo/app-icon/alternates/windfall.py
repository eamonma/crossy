import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy
from studio import finish, render, tube, wall


def windfall(s):
    wall(s, "#D7D0C4")
    # A folded maple leaf caught on the upper left corner. The petiole trails right.
    edge = [(.04, -.01), (.23, -.02), (.20, .045), (.36, .16),
            (.27, .17), (.27, .25), (.14, .18), (.18, .39), (.095, .34)]
    outline = edge + [(0, .53)] + [(-x, z) for x, z in reversed(edge)]
    verts = [(0, -.077, .135)] + [(x, .035*abs(x), z) for x, z in outline]
    faces = [(0, i, i % len(outline) + 1) for i in range(1, len(verts))]
    mesh = bpy.data.meshes.new("Maple")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    leaf = finish(s, s.link(bpy.data.objects.new("Leaf", mesh)), "#C03721")
    leaf.location = (-.46, -.36, .44)
    leaf.rotation_euler.y = -.55
    leaf.modifiers.new("Paper", "SOLIDIFY").thickness = .018
    bevel = leaf.modifiers.new("Edge", "BEVEL")
    bevel.width = .006
    bevel.segments = 3
    tube(s, "Petiole", [(-.47, -.38, .46), (-.39, -.39, .37),
                         (-.22, -.38, .34)], .016, "#8E3825")


render(windfall, cam_el=-9, cam_az=4, bz=-.17, key_el=27, key_az=-145)
