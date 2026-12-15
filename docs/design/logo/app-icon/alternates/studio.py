"""Extend the shipped scene before its render call. Coordinates are X right, -Y out, Z up."""
from pathlib import Path
from types import SimpleNamespace

import bpy


def device(cycles):
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for backend in ("OPTIX", "CUDA", "HIP", "ONEAPI", "METAL"):
        try:
            prefs.compute_device_type = backend
            prefs.get_devices()
        except (TypeError, ValueError, RuntimeError):
            continue
        if any(d.type == backend for d in prefs.devices):
            for d in prefs.devices:
                d.use = d.type == backend
            cycles.device = "GPU"
            print("Cycles:", backend)
            return
    cycles.device = "CPU"
    print("Cycles: CPU")


def render(setting, **options):
    # scene.py is an executable. Keep its parser, rig and render settings, replacing
    # only its unconditional OptiX selection and deferring the final build/render.
    path = Path(__file__).resolve().parents[1] / "crosstopher" / "scene.py"
    source, footer, _ = path.read_text().partition("\nbuild()\nbpy.ops.render.render(")
    before, start, rest = source.partition("    prefs = bpy.context.preferences.addons")
    _, end, after = rest.partition('cy.device = "GPU"; cy.samples = A.samples')
    if not (footer and start and end):
        raise RuntimeError("Check scene.py device selection and render entry point")
    namespace = {"device": device, "__file__": str(path), "__name__": "icon"}
    exec(compile(before + "    device(cy)\n    cy.samples = A.samples" + after,
                 str(path), "exec"), namespace)
    scene = SimpleNamespace(**namespace)
    scene.P.update(wall=0, grid="")
    scene.P.update(options)
    scene.build()
    setting(scene)
    r = scene.sc.render
    r.film_transparent = False
    r.image_settings.color_mode = "RGB"
    r.image_settings.color_depth = "8"
    bpy.ops.render.render(write_still=True)


def finish(s, obj, color, tint=0.24):
    obj.visible_glossy = False
    m = bpy.data.materials.new(obj.name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    rgb = (tint,) * 3 if s.TINT else s.lin(color)
    shader = s.principled(nt, rgb, 0.68, spec=0.13)
    nt.links.new(shader.outputs[0], nt.nodes.new("ShaderNodeOutputMaterial").inputs[0])
    obj.data.materials.append(m)
    return obj


def wall(s, color, y=0.42):
    bpy.ops.mesh.primitive_plane_add(size=20, location=(0, y, 0), rotation=(1.57079633, 0, 0))
    return finish(s, bpy.context.object, color, 0.19)


def oval(s, name, pos, radii, color, angle=0, tint=0.24):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=96, ring_count=48, location=pos)
    o = bpy.context.object
    o.name = name
    o.scale = radii
    o.rotation_euler.y = angle
    for f in o.data.polygons:
        f.use_smooth = True
    return finish(s, o, color, tint)


def tube(s, name, points, radius, color, tint=0.24):
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.resolution_u = 24
    curve.bevel_depth = radius
    curve.bevel_resolution = 10
    curve.use_fill_caps = True
    spline = curve.splines.new("BEZIER")
    if points[0] == points[-1]:
        spline.use_cyclic_u = True
        points = points[:-1]
    spline.bezier_points.add(len(points) - 1)
    for p, xyz in zip(spline.bezier_points, points):
        p.co = xyz
        p.handle_left_type = p.handle_right_type = "AUTO"
    return finish(s, s.link(bpy.data.objects.new(name, curve)), color, tint)
