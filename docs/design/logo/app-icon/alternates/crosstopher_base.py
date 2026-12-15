"""Base loader and parametric helpers for Onsen (onsen.py), one of the iOS alternate app icons.

Reuses docs/design/logo/app-icon/crosstopher/scene.py verbatim to construct the shipped
Crosstopher (Blok geometry, eye enamel inlays, relief, glaze material, sweep world, and
camera rig) without ever redrawing him. Concept scripts call load_crosstopher(), add their
setting, accessories, and lighting, and call render_scene().

All custom geometry uses numpy + mesh.from_pydata (matching scene.py) so headless Blender 5.3
runs cleanly with --factory-startup and zero operator-context surprises.
"""
import argparse
import ast
import math
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = Path(__file__).resolve().parent
SCENE_PY = HERE.parent / "crosstopher" / "scene.py"

# Exact shipped Crosstopher body, glaze, eye, and sweep parameters from crosstopher/render.sh.
# Grid and shadow-catcher wall are off by default so each concept builds its own setting around him.
SHIPPED_CROSSTOPHER = [
    "rb=0.07", "rc=0.17", "c=0.3", "a=0.66", "b=0.66", "crown=0.05",
    "roll=-4", "yaw=0", "pitch=0", "bx=0.0", "bz=0.0", "by=0.0",
    "eye_r=0.22", "eye_gap=0.54", "eye_x=0.1", "eye_z=0.16", "look=5", "pupil_r=0.74", "hl_r=0.3",
    "ink=#17161A", "ink_rough=0.2",
    "sw_w=0.1", "sw_w2=0.08", "soft_hi=0.1", "soft_hi2=14", "sw_gap=0.1",
    "grid=", "cells=", "gold_cells=", "wall=0", "floor=0",
    "tint_env=0.5", "tint_cell=0.25", "tint_eye_emit=2.5", "tint_gold=0.45", "tint_gold_emit=0.35",
    "tint:key_e=150", "tint:fill_e=20", "tint:bounce_on=0", "tint:diff_world=0.12",
    "dark:eye_emit=1.8", "dark:env_warm=0.2", "dark:bounce_on=0", "dark:diff_world=0.06",
]


def parse_cli():
    ap = argparse.ArgumentParser()
    ap.add_argument("--mode", choices=("light", "dark", "tint"), default="light")
    ap.add_argument("--out", required=True)
    ap.add_argument("--samples", type=int, default=256)
    ap.add_argument("--px", type=int, default=1024)
    ap.add_argument("--set", nargs="*", default=[])
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    return ap.parse_args(argv)


def _load_scene_module(argv_after_dash):
    """Parse crosstopher/scene.py and exec everything up through def build(), skipping its final
    build()/render() invocation so we can run build() and extend the scene before rendering."""
    src = SCENE_PY.read_text(encoding="utf-8")
    tree = ast.parse(src, filename=str(SCENE_PY))
    cut = len(tree.body)
    for idx, node in enumerate(tree.body):
        if isinstance(node, ast.FunctionDef) and node.name == "build":
            cut = idx + 1
            break
    tree.body = tree.body[:cut]
    ast.fix_missing_locations(tree)

    old_argv = sys.argv
    sys.argv = [str(SCENE_PY), "--", *argv_after_dash]
    ns = {"__file__": str(SCENE_PY), "__name__": "crosstopher_scene"}
    try:
        exec(compile(tree, str(SCENE_PY), "exec"), ns)
    finally:
        sys.argv = old_argv
    return ns


def _configure_cycles_device(sc, samples):
    """Use Cycles GPU with OptiX when available, falling back to CUDA/HIP/CPU cleanly."""
    sc.render.engine = "CYCLES"
    cy = sc.cycles
    cy.samples = samples
    cy.use_adaptive_sampling = True
    cy.adaptive_threshold = 0.004
    cy.seed = 0
    cy.use_denoising = True
    cy.denoiser = "OPENIMAGEDENOISE"
    cy.max_bounces = 12
    cy.glossy_bounces = 8
    cy.diffuse_bounces = 4
    cy.transmission_bounces = 8
    cy.sample_clamp_indirect = 10

    prefs = bpy.context.preferences.addons["cycles"].preferences
    chosen_gpu = False
    for backend in ("OPTIX", "CUDA", "HIP", "ONEAPI", "METAL"):
        try:
            prefs.compute_device_type = backend
            prefs.get_devices()
            matched = [d for d in prefs.devices if d.type == backend]
            if matched:
                for d in prefs.devices:
                    d.use = d.type == backend
                cy.device = "GPU"
                chosen_gpu = True
                break
        except Exception:
            continue
    if not chosen_gpu:
        cy.device = "CPU"


class SceneCtx:
    """Thin handle around scene.py's namespace, Blok, camera, and colour helpers."""

    def __init__(self, ns, args):
        self.ns = ns
        self.args = args
        self.sc = bpy.context.scene
        self.mode = args.mode
        self.dk = args.mode in ("dark", "tint")
        self.tint = args.mode == "tint"
        self.blok = bpy.data.objects["Blok"]
        self.cam = bpy.data.objects["Cam"]

    def lin(self, h):
        return self.ns["lin"](h)

    def col(self, h, tint_scale=1.0):
        c = self.ns["col"](h)
        if self.tint:
            return tuple(min(1.0, x * tint_scale) for x in c)
        return c

    def lcol(self, h):
        """Light colour from hex normalized to max 1; pure white in tinted mode."""
        return self.ns["hcol"](h, (1.0, 1.0, 1.0))

    def link(self, ob):
        self.sc.collection.objects.link(ob)
        return ob

    def add_area(self, name, loc, size, energy, aim, color_hex="#FFFFFF", glossy=False, size_y=None):
        d = bpy.data.lights.new(name, "AREA")
        d.energy = energy
        d.color = self.lcol(color_hex)
        if size_y is not None:
            d.shape = "RECTANGLE"
            d.size = size
            d.size_y = size_y
        else:
            d.size = size
        o = self.link(bpy.data.objects.new(name, d))
        o.location = Vector(loc)
        o.rotation_euler = (Vector(aim) - o.location).to_track_quat("-Z", "Y").to_euler()
        o.visible_camera = False
        o.visible_glossy = glossy
        return o

    def add_point(self, name, loc, energy, radius=0.25, color_hex="#FFFFFF", glossy=False):
        d = bpy.data.lights.new(name, "POINT")
        d.energy = energy
        d.shadow_soft_size = radius
        d.color = self.lcol(color_hex)
        o = self.link(bpy.data.objects.new(name, d))
        o.location = Vector(loc)
        o.visible_camera = False
        o.visible_glossy = glossy
        return o

    def add_pin_glint(self, target_ob, gx=0.0, gz=0.25, half=0.25, energy=6.0, size=0.04, color_hex="#FFF5E0"):
        """Single receiver-linked specular glint (matching scene.py's gold_glint rule: only target sees it)."""
        bpy.context.view_layer.update()
        MW = target_ob.matrix_world
        c = MW.translation.copy()
        right = MW.to_3x3() @ Vector((1, 0, 0))
        up = MW.to_3x3() @ Vector((0, 0, 1))
        pt = c + right * gx * half + up * gz * half + Vector((0, -0.02, 0))
        MI = MW.inverted()
        o_ = MI @ self.cam.location
        d = (MI.to_3x3() @ (pt - self.cam.location)).normalized()
        ok, loc_l, nrm_l, _ = target_ob.ray_cast(o_, d)
        if ok:
            loc = MW @ loc_l
            n = (MW.to_3x3() @ nrm_l).normalized()
        else:
            loc, n = pt, Vector((0, -1, 0))
        v = (loc - self.cam.location).normalized()
        r = v - 2 * v.dot(n) * n
        rc = bpy.data.collections.new("PinRecv_" + target_ob.name)
        rc.objects.link(target_ob)
        pin = self.add_area("Pin_" + target_ob.name, loc + r * 3.8, size, energy, loc, color_hex=color_hex, glossy=True)
        pin.visible_diffuse = False
        pin.data.use_shadow = False
        pin.light_linking.receiver_collection = rc
        return pin

    def parent_to_blok(self, ob, local_matrix):
        """Place an accessory in Blok's local coordinate frame so it inherits his exact -4 deg lean."""
        ob.matrix_world = self.blok.matrix_world @ local_matrix
        return ob

    def set_glossy_hidden(self, *objs):
        """Keep bright or nearby backdrop geometry out of Crosstopher's calm black face glaze."""
        for o in objs:
            o.visible_glossy = False

    def clear_default_lights(self):
        for name in ("Key", "Fill", "Bounce", "RimR", "RimL", "Lamp"):
            o = bpy.data.objects.get(name)
            if o is not None:
                bpy.data.objects.remove(o, do_unlink=True)


def load_crosstopher(overrides=None, args=None):
    """Build the shipped Crosstopher via scene.py and return a SceneCtx ready for setting assembly."""
    if args is None:
        args = parse_cli()
    set_args = list(SHIPPED_CROSSTOPHER)
    if overrides:
        set_args.extend(overrides)
    if args.set:
        set_args.extend(args.set)

    argv = [
        "--mode", args.mode,
        "--out", args.out,
        "--samples", str(args.samples),
        "--px", str(args.px),
        "--set", *set_args,
    ]
    ns = _load_scene_module(argv)
    ns["build"]()

    sc = bpy.context.scene
    _configure_cycles_device(sc, args.samples)
    sc.render.film_transparent = False
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGB"
    sc.render.image_settings.color_depth = "8"
    return SceneCtx(ns, args)


def render_scene(ctx, exposure_offset=0.0):
    """Refresh the glaze sweep to match Blok's final pose/camera, then render to ctx.args.out."""
    bpy.context.view_layer.update()
    fc = ctx.blok.matrix_world.translation
    fn = (ctx.blok.matrix_world.to_3x3() @ Vector((0, -1, 0))).normalized()
    fv = (fc - ctx.cam.location).normalized()
    ctx.ns["world"](fv - 2 * fv.dot(fn) * fn)
    if exposure_offset:
        ctx.sc.view_settings.exposure += exposure_offset
    ctx.sc.render.filepath = ctx.args.out
    bpy.ops.render.render(write_still=True)
    print("@@DONE", ctx.args.out)


# ---------------------------------------------------------------- parametric geometry
def make_mesh(ctx, name, verts, faces, smooth=True, weld=1e-6):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    bm = bmesh.new()
    bm.from_mesh(me)
    if weld > 0:
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=weld)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    if smooth:
        for poly in me.polygons:
            poly.use_smooth = True
    return ctx.link(bpy.data.objects.new(name, me))


def tile_box(ctx, name, hx, hy, hz, rc=0.06, rb=0.025, crown=0.0, N=48):
    """Rounded rectangular slab using scene.py's own tile_sdf superquad builder."""
    return ctx.ns["superquad"](name, hx, hz, hy, 5.5, 2.6, N=N, tile=(rc, rb, crown))


def lathe_mesh(ctx, name, profile_rz, segs=96, cap_bottom=False, cap_top=False, twist_fn=None):
    """Revolve [(r, z), ...] around Z. Optional twist_fn(theta, r, z) -> (r2, z2) for ribbing/dimples."""
    thetas = np.linspace(0.0, 2.0 * math.pi, segs, endpoint=False)
    verts = []
    faces = []
    n_rings = len(profile_rz)
    for r, z in profile_rz:
        for th in thetas:
            r2, z2 = twist_fn(th, r, z) if twist_fn else (r, z)
            verts.append((r2 * math.cos(th), r2 * math.sin(th), z2))
    for j in range(n_rings - 1):
        b0 = j * segs
        b1 = (j + 1) * segs
        for i in range(segs):
            i2 = (i + 1) % segs
            faces.append((b0 + i, b0 + i2, b1 + i2, b1 + i))
    if cap_bottom and profile_rz[0][0] > 1e-5:
        ci = len(verts)
        verts.append((0.0, 0.0, profile_rz[0][1]))
        for i in range(segs):
            faces.append((ci, (i + 1) % segs, i))
    if cap_top and profile_rz[-1][0] > 1e-5:
        ci = len(verts)
        verts.append((0.0, 0.0, profile_rz[-1][1]))
        b = (n_rings - 1) * segs
        for i in range(segs):
            faces.append((ci, b + i, b + (i + 1) % segs))
    return make_mesh(ctx, name, verts, faces, smooth=True)


def sphere_mesh(ctx, name, radius=1.0, seg_u=72, seg_v=40, deform_fn=None):
    """UV sphere with optional deform_fn(x, y, z) -> (x2, y2, z2) for organic fruit/pom-poms."""
    vs = np.linspace(0.0, math.pi, seg_v + 1)
    us = np.linspace(0.0, 2.0 * math.pi, seg_u, endpoint=False)
    verts = []
    faces = []
    for phi in vs:
        sp, cp = math.sin(phi), math.cos(phi)
        for th in us:
            x = radius * sp * math.cos(th)
            y = radius * sp * math.sin(th)
            z = radius * cp
            if deform_fn:
                x, y, z = deform_fn(x, y, z)
            verts.append((x, y, z))
    for j in range(seg_v):
        b0 = j * seg_u
        b1 = (j + 1) * seg_u
        for i in range(seg_u):
            i2 = (i + 1) % seg_u
            faces.append((b0 + i, b1 + i, b1 + i2, b0 + i2))
    return make_mesh(ctx, name, verts, faces, smooth=True)


def grid_mesh(ctx, name, sx, sy, nx=96, ny=96, z_fn=None):
    """Subdivided XY surface centered at origin, optionally displaced by z_fn(X, Y)."""
    xs = np.linspace(-sx / 2.0, sx / 2.0, nx + 1)
    ys = np.linspace(-sy / 2.0, sy / 2.0, ny + 1)
    X, Y = np.meshgrid(xs, ys, indexing="xy")
    Z = z_fn(X, Y) if z_fn is not None else np.zeros_like(X)
    verts = list(map(tuple, np.stack([X, Y, Z], axis=-1).reshape(-1, 3).tolist()))
    faces = []
    stride = nx + 1
    for j in range(ny):
        for i in range(nx):
            k = j * stride + i
            faces.append((k, k + 1, k + stride + 1, k + stride))
    return make_mesh(ctx, name, verts, faces, smooth=True)


# ---------------------------------------------------------------- procedural materials
def _new_mat(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    return m, nt


def _set_if(bsdf, name, val):
    if name in bsdf.inputs:
        bsdf.inputs[name].default_value = val


def mat_solid(ctx, name, hex_col, rough=0.35, metal=0.0, coat=0.0, coat_rough=0.05,
              spec=0.5, emit_hex=None, emit_s=0.0, tint_scale=1.0, sheen=0.0):
    m, nt = _new_mat(name)
    N, L = nt.nodes.new, nt.links.new
    c = ctx.col(hex_col, tint_scale=tint_scale)
    b = N("ShaderNodeBsdfPrincipled")
    b.inputs["Base Color"].default_value = (*c, 1.0)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Coat Roughness"].default_value = coat_rough
    b.inputs["Specular IOR Level"].default_value = spec
    if sheen:
        _set_if(b, "Sheen Weight", sheen)
        _set_if(b, "Sheen Roughness", 0.55)
    if emit_hex is not None and emit_s > 0.0:
        ec = ctx.col(emit_hex, tint_scale=tint_scale)
        b.inputs["Emission Color"].default_value = (*ec, 1.0)
        b.inputs["Emission Strength"].default_value = emit_s
    out = N("ShaderNodeOutputMaterial")
    L(b.outputs[0], out.inputs[0])
    return m


def mat_wood(ctx, name, hex_a, hex_b, scale=5.0, grain=16.0, rough=0.40, coat=0.12,
             bump=0.025, stretch=(0.25, 1.0, 1.0), tint_scale=0.42):
    m, nt = _new_mat(name)
    N, L = nt.nodes.new, nt.links.new
    tc = N("ShaderNodeTexCoord")
    mp = N("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = stretch
    L(tc.outputs["Object"], mp.inputs["Vector"])

    wv = N("ShaderNodeTexWave")
    wv.wave_type = "BANDS"
    wv.bands_direction = "Z"
    wv.wave_profile = "SIN"
    wv.inputs["Scale"].default_value = scale
    wv.inputs["Distortion"].default_value = 3.2
    wv.inputs["Detail"].default_value = 4.0
    wv.inputs["Detail Scale"].default_value = grain * 0.1
    L(mp.outputs["Vector"], wv.inputs["Vector"])

    cr = N("ShaderNodeValToRGB")
    cr.color_ramp.elements[0].position = 0.22
    cr.color_ramp.elements[0].color = (*ctx.col(hex_a, tint_scale), 1.0)
    cr.color_ramp.elements[1].position = 0.78
    cr.color_ramp.elements[1].color = (*ctx.col(hex_b, tint_scale), 1.0)
    L(wv.outputs["Fac"], cr.inputs["Fac"])

    bp = N("ShaderNodeBump")
    bp.inputs["Strength"].default_value = bump
    bp.inputs["Distance"].default_value = 0.015
    L(wv.outputs["Fac"], bp.inputs["Height"])

    b = N("ShaderNodeBsdfPrincipled")
    L(cr.outputs["Color"], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = rough
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Coat Roughness"].default_value = 0.22
    L(bp.outputs["Normal"], b.inputs["Normal"])

    out = N("ShaderNodeOutputMaterial")
    L(b.outputs[0], out.inputs[0])
    return m


def mat_fabric(ctx, name, hex_a, hex_b, weave_scale=55.0, rib_scale=0.0, rough=0.88,
               bump=0.08, sheen=0.45, tint_scale=0.55):
    m, nt = _new_mat(name)
    N, L = nt.nodes.new, nt.links.new
    tc = N("ShaderNodeTexCoord")

    ns = N("ShaderNodeTexNoise")
    ns.inputs["Scale"].default_value = weave_scale
    ns.inputs["Detail"].default_value = 6.0
    ns.inputs["Roughness"].default_value = 0.65
    L(tc.outputs["Object"], ns.inputs["Vector"])

    fac_out = ns.outputs["Fac"]
    if rib_scale > 0.0:
        wv = N("ShaderNodeTexWave")
        wv.wave_type = "BANDS"
        wv.bands_direction = "X"
        wv.inputs["Scale"].default_value = rib_scale
        wv.inputs["Distortion"].default_value = 1.4
        wv.inputs["Detail"].default_value = 3.0
        L(tc.outputs["Object"], wv.inputs["Vector"])
        add = N("ShaderNodeMath")
        add.operation = "MULTIPLY_ADD"
        add.inputs[1].default_value = 0.65
        L(wv.outputs["Fac"], add.inputs[0])
        mul = N("ShaderNodeMath")
        mul.operation = "MULTIPLY"
        mul.inputs[1].default_value = 0.35
        L(ns.outputs["Fac"], mul.inputs[0])
        L(mul.outputs[0], add.inputs[2])
        fac_out = add.outputs[0]

    cr = N("ShaderNodeValToRGB")
    cr.color_ramp.elements[0].position = 0.25
    cr.color_ramp.elements[0].color = (*ctx.col(hex_a, tint_scale), 1.0)
    cr.color_ramp.elements[1].position = 0.78
    cr.color_ramp.elements[1].color = (*ctx.col(hex_b, tint_scale), 1.0)
    L(fac_out, cr.inputs["Fac"])

    bp = N("ShaderNodeBump")
    bp.inputs["Strength"].default_value = bump
    bp.inputs["Distance"].default_value = 0.015
    L(fac_out, bp.inputs["Height"])

    b = N("ShaderNodeBsdfPrincipled")
    L(cr.outputs["Color"], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = rough
    b.inputs["Specular IOR Level"].default_value = 0.25
    _set_if(b, "Sheen Weight", sheen)
    _set_if(b, "Sheen Roughness", 0.6)
    L(bp.outputs["Normal"], b.inputs["Normal"])

    out = N("ShaderNodeOutputMaterial")
    L(b.outputs[0], out.inputs[0])
    return m


def mat_stone(ctx, name, hex_a, hex_b, scale=10.0, rough=0.68, bump=0.04, coat=0.0,
              tint_scale=0.45):
    m, nt = _new_mat(name)
    N, L = nt.nodes.new, nt.links.new
    tc = N("ShaderNodeTexCoord")
    ns = N("ShaderNodeTexNoise")
    ns.inputs["Scale"].default_value = scale
    ns.inputs["Detail"].default_value = 6.0
    ns.inputs["Roughness"].default_value = 0.6
    L(tc.outputs["Object"], ns.inputs["Vector"])

    cr = N("ShaderNodeValToRGB")
    cr.color_ramp.elements[0].position = 0.25
    cr.color_ramp.elements[0].color = (*ctx.col(hex_a, tint_scale), 1.0)
    cr.color_ramp.elements[1].position = 0.78
    cr.color_ramp.elements[1].color = (*ctx.col(hex_b, tint_scale), 1.0)
    L(ns.outputs["Fac"], cr.inputs["Fac"])

    bp = N("ShaderNodeBump")
    bp.inputs["Strength"].default_value = bump
    bp.inputs["Distance"].default_value = 0.012
    L(ns.outputs["Fac"], bp.inputs["Height"])

    b = N("ShaderNodeBsdfPrincipled")
    L(cr.outputs["Color"], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = rough
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Coat Roughness"].default_value = 0.14
    L(bp.outputs["Normal"], b.inputs["Normal"])

    out = N("ShaderNodeOutputMaterial")
    L(b.outputs[0], out.inputs[0])
    return m


def mat_backdrop_grad(ctx, name, hex_bot, hex_top, emit_s=0.75, tint_bot=0.08, tint_top=0.16):
    """Smooth vertical gradient backdrop (emissive + matte diffuse). Keep visible_glossy=False
    on the backdrop object so Crosstopher's calm glaze stays untouched."""
    m, nt = _new_mat(name)
    N, L = nt.nodes.new, nt.links.new
    tc = N("ShaderNodeTexCoord")
    sep = N("ShaderNodeSeparateXYZ")
    L(tc.outputs["Generated"], sep.inputs[0])

    cr = N("ShaderNodeValToRGB")
    cr.color_ramp.interpolation = "EASE"
    c0 = (tint_bot, tint_bot, tint_bot) if ctx.tint else ctx.lin(hex_bot)
    c1 = (tint_top, tint_top, tint_top) if ctx.tint else ctx.lin(hex_top)
    cr.color_ramp.elements[0].position = 0.12
    cr.color_ramp.elements[0].color = (*c0, 1.0)
    cr.color_ramp.elements[1].position = 0.88
    cr.color_ramp.elements[1].color = (*c1, 1.0)
    L(sep.outputs["Y"], cr.inputs["Fac"])

    b = N("ShaderNodeBsdfPrincipled")
    L(cr.outputs["Color"], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = 0.95
    b.inputs["Specular IOR Level"].default_value = 0.0
    if emit_s > 0.0:
        L(cr.outputs["Color"], b.inputs["Emission Color"])
        b.inputs["Emission Strength"].default_value = emit_s
    out = N("ShaderNodeOutputMaterial")
    L(b.outputs[0], out.inputs[0])
    return m


def add_backdrop_plane(ctx, name, y_pos, width, height, mat, z_center=0.0):
    """Full-bleed vertical backdrop plane behind the scene, hidden from glossy reflections."""
    p = grid_mesh(ctx, name, width, height, nx=4, ny=4)
    p.matrix_world = Matrix.Translation((0.0, y_pos, z_center)) @ Matrix.Rotation(math.radians(90.0), 4, "X")
    p.data.materials.append(mat)
    p.visible_glossy = False
    p.visible_shadow = False
    return p
