"""Standalone adaptation of apps/web/src/demo/reveal/kiln/tile.py for coloured stills."""
import math
import bpy, bmesh
import numpy as np
from mathutils import Vector

# One board square is 1 by 1. The tile fills 0.94 of it, as the board draws its squares.
HALF = 0.47      # half width
RC = 0.11        # plan corner radius
RB = 0.085       # edge roll radius
T = 0.075        # half thickness
CROWN = 0.01     # the face's swell
BISQUE = "#E9E2D4"  # unglazed porcelain: a warm bone, matte

def lin(h):
    c = [int(h.lstrip("#")[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def tile_sdf(X):
    """Rounded square in plan (x, y), extruded to half thickness T along z, edge rolled to RB."""
    qx = np.abs(X[..., 0]) - (HALF - RC); qy = np.abs(X[..., 1]) - (HALF - RC)
    d2 = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - RC
    u = d2 + RB; v = np.abs(X[..., 2]) - (T - RB)
    return np.hypot(np.maximum(u, 0), np.maximum(v, 0)) + np.minimum(np.maximum(u, v), 0) - RB


def tile_mesh(N=64):
    sc = bpy.context.scene
    """A cube-sphere projected onto the tile's surface by bisection along each ray."""
    t = np.linspace(-1, 1, N + 1)
    t = 0.55 * t + 0.45 * np.sin(t * math.pi / 2)
    U, V = np.meshgrid(t, t, indexing="xy")
    one = np.ones_like(U)
    verts, faces, n1 = [], [], N + 1
    for axis in range(3):
        for s in (-1, 1):
            Q = [np.stack([s * one, U, V], -1), np.stack([U, s * one, V], -1), np.stack([U, V, s * one], -1)][axis]
            Q = Q * np.array([HALF, HALF, T])
            lo = np.zeros(U.shape); hi = np.full(U.shape, 4.0)
            for _ in range(50):
                mid = (lo + hi) / 2
                f = tile_sdf(Q * mid[..., None])
                hi = np.where(f > 0, mid, hi); lo = np.where(f > 0, lo, mid)
            X = Q * ((lo + hi) / 2)[..., None]
            top = np.clip(X[..., 2] / T, 0, 1) ** 2
            X[..., 2] += CROWN * top * np.clip(1 - (X[..., 0] / HALF) ** 2, 0, 1) * np.clip(1 - (X[..., 1] / HALF) ** 2, 0, 1)
            base = len(verts)
            verts.extend(map(tuple, X.reshape(-1, 3).tolist()))
            for j in range(N):
                for i in range(N):
                    k = base + j * n1 + i
                    faces.append((k, k + 1, k + n1 + 1, k + n1))
    me = bpy.data.meshes.new("tile"); me.from_pydata(verts, [], faces); me.update()
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    ob = bpy.data.objects.new("tile", me); sc.collection.objects.link(ob)
    return ob


def fired_glaze(nt, b, colour):
    # The coat thins over a shoulder and gathers where two forms meet.
    rgb = lin(colour)
    edge = nt.nodes.new("ShaderNodeLayerWeight")
    wash = nt.nodes.new("ShaderNodeValToRGB")
    ramp = wash.color_ramp
    ramp.interpolation = "EASE"
    ramp.elements[0].color = (*rgb, 1)
    ramp.elements[0].position = .22
    ramp.elements[1].color = (*(c + .34*(1-c) for c in rgb), 1)
    nt.links.new(edge.outputs["Facing"], wash.inputs["Fac"])

    cavity = nt.nodes.new("ShaderNodeAmbientOcclusion")
    cavity.samples = 4
    cavity.inputs["Distance"].default_value = .065
    pigment = nt.nodes.new("ShaderNodeMixRGB")
    pigment.inputs[1].default_value = (*(c**1.25 for c in rgb), 1)
    nt.links.new(cavity.outputs["AO"], pigment.inputs[0])
    nt.links.new(wash.outputs["Color"], pigment.inputs[2])
    nt.links.new(pigment.outputs[0], b.inputs["Base Color"])
    b.inputs["Coat Weight"].default_value = 1
    b.inputs["Coat Roughness"].default_value = .32
    # A little diffuse return keeps thin edges luminous on the unlit side.
    nt.links.new(pigment.outputs[0], b.inputs["Emission Color"])
    b.inputs["Emission Strength"].default_value = .13


def material(kind, colour=None):
    m = bpy.data.materials.new(kind); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes["Principled BSDF"]
    if kind == "bisque":
        b.inputs["Base Color"].default_value = (*lin(BISQUE), 1)
        b.inputs["Roughness"].default_value = 0.92
        b.inputs["Specular IOR Level"].default_value = 0.25
        # The grain of fired clay: a fine bump, felt rather than seen.
        noise = nt.nodes.new("ShaderNodeTexNoise"); noise.inputs["Scale"].default_value = 180.0
        noise.inputs["Detail"].default_value = 6.0
        bump = nt.nodes.new("ShaderNodeBump"); bump.inputs["Strength"].default_value = 0.08
        bump.inputs["Distance"].default_value = 0.002
        nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
        nt.links.new(bump.outputs["Normal"], b.inputs["Normal"])
    else:
        b.inputs["Base Color"].default_value = (*lin(colour), 1)
        b.inputs["Roughness"].default_value = 0.6
        b.inputs["Specular IOR Level"].default_value = 0.0
        if kind == "bone":
            b.inputs["Coat Weight"].default_value = 1.0
            b.inputs["Coat Roughness"].default_value = 0.24
        elif kind != "ink":
            fired_glaze(nt, b, colour)
    return m


def world():
    """What the glaze sees: one slow sweep, bright toward the key's side, no shapes in it."""
    w = bpy.data.worlds.new("w"); bpy.context.scene.world = w; w.use_nodes = True
    nt = w.node_tree; bg = nt.nodes["Background"]
    coord = nt.nodes.new("ShaderNodeTexCoord")
    # Generated world coordinates: a direction. Brighter up and toward the upper left of the frame.
    dot = nt.nodes.new("ShaderNodeVectorMath"); dot.operation = "DOT_PRODUCT"
    dot.inputs[1].default_value = (-0.45, 0.45, 0.77)
    nt.links.new(coord.outputs["Generated"], dot.inputs[0])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.2; ramp.color_ramp.elements[0].color = (0, 0, 0, 1)
    ramp.color_ramp.elements[1].position = 1.0; ramp.color_ramp.elements[1].color = (*lin("#DDE3F2"), 1)
    nt.links.new(dot.outputs["Value"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    # Combine the kiln's diffuse and satin environments in one exposure.
    path = nt.nodes.new("ShaderNodeLightPath")
    gain = nt.nodes.new("ShaderNodeMath")
    gain.operation = "MULTIPLY_ADD"
    gain.inputs[1].default_value = 3.2
    gain.inputs[2].default_value = 0.3
    nt.links.new(path.outputs["Is Glossy Ray"], gain.inputs[0])
    nt.links.new(gain.outputs[0], bg.inputs["Strength"])


def key():
    """The room's key from the upper left of the frame, soft, a touch cool: the board's moonlight."""
    d = bpy.data.lights.new("key", "AREA"); d.energy = 120; d.size = 2.0; d.color = lin("#EEF0F6")
    ob = bpy.data.objects.new("key", d); bpy.context.scene.collection.objects.link(ob)
    az, el, r = math.radians(135), math.radians(52), 3.0
    ob.location = (r * math.cos(el) * math.cos(az), r * math.cos(el) * math.sin(az), r * math.sin(el))
    ob.rotation_euler = (-Vector(ob.location)).to_track_quat("-Z", "Y").to_euler()
    ob.visible_glossy = False  # lights never appear in reflections
    return ob
