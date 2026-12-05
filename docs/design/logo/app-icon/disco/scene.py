"""Crossy app icon, the Disco Grid: a disco ball whose tiles are a crossword. Rendered by render.sh,
which holds the shipped parameters; everything below is the scene and its options.
rig= picks what the glossy tiles reflect. For every rig except "studio" the diffuse lights are invisible
to glossy rays and the reflected world is built separately, so lighting and reflection are decoupled:
  sweep   a smooth product-sweep gradient, warm above, dark below
  room    a dark room: a warm horizon line, a dim ceiling, one soft window
  ring    a ring light round the lens, reflecting as arcs
  round   one big circular softbox
  edge    satin faces, polished bevels, long thin strip lights: highlights become lines on tile edges
  pin     a dark room and one small warm pinspot
  roompin the room plus the pinspot
  floor   lit from the dance floor: warm glow below, dark above
  stars   a dark room with a few small warm lamps (round glints)
  soft    a featureless, very low-contrast gradient: nothing in the glaze reads as a highlight
  band    a crisp horizon: warm bright above, dark below; tile tilt flips tiles across it
Adds: other players' cursor tiles (cursors=), a lit active word (word=), an inlaid clue number (clue=, needs a font file beside this script),
limb-aware tilt (jit_limb) and a tinted gold that glows.
Runs inside Blender 5.3:
  blender -b --factory-startup -P scene.py -- --mode light|dark|tint --out OUT.png [--set k=v ...]

A sphere of tiles. The front bands share one column count so the face reads as a crossword grid;
the polar rows are staggered with fewer tiles (as on a real mirror ball) so no meridians converge
into a lantern cage. Tiles can be curved toward the sphere (curv) so the silhouette stays a circle,
and each tile is tilted by a small seeded jitter so neighbours catch different light (sparkle).
Grout is a parameter (ink or a warm grey) and gaps are thin. Hardware is one hairline wire and a
small flush cap. The ground is composited afterwards (comp.py) onto the exact brand token.
"""
import argparse, json, math, os, random, sys
import bpy, bmesh
from mathutils import Matrix, Vector

ap = argparse.ArgumentParser()
ap.add_argument("--mode", default="light")
ap.add_argument("--out", required=True)
ap.add_argument("--samples", type=int, default=160)
ap.add_argument("--px", type=int, default=1024)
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
    R=1.0, a=25.714, nb=5, nlon=14, polar=1, cap_deg=9.0, pole_min=5,
    gap=0.022, tile_t=0.05, bev=0.012, curv=0.0, jit=0.0, seed=4, sub=6,
    yaw=0.0, pitch=0.0, cam_el=0.0,
    black="1,1;-1,-1;2,-2;-2,2;0,3;0,-3", gold="1,-1",
    bone="#EDEAE2", ink="#1D1B18", grout="#1D1B18", gold_col="#E2B55E",
    tile_rough=0.35, tile_coat=1.0, tile_coat_rough=0.04, tile_metal=0.0, tile_trans=0.0, tile_sss=0.0,
    tile_film=0.0, glow=0.0, dark_glow=0.0, glow_col="#FFE7C4", tile_var=0.0,
    black_rough=0.06, black_spec=0.5, tint_bone=1.0, tint_coat=1.0, tint_gold_emit=0.0, tint_glow=None, gold_flat=1, black_coat=1.0, gold_rough=0.08, gold_lift=0.02, gold_emit=0.0, dark_gold_emit=0.0,
    wire=1, wire_r=0.006, capfit=1,
    lens=85.0, frame=2.55, ball_z=-0.03, aim_z=0.0,
    wall=1, wall_y=3.0, shadow=1,
    key_az=-130.0, key_el=40.0, key_e=450.0, key_size=3.0, fill_e=120.0, bounce_e=120.0, rim_e=300.0, rim_y=1.5,
    spark=40, spark_seed=1, spark_size=0.35, spark_e=30.0, gcard=1, gcard_e=6.0, gcard_size=2.0, gcard_d=3.0,
    gcard_rot=45.0, pin_e=0.0, pin_size=0.15, pin_up=6.0, pin_side=6.0, gcard_lo=0.25, gcard_hi=0.7, gcard_floor=0.25,
    world_top=0.9, world_bot=0.25, world_mid=0.04, world=1.0, exposure=-1.3, dark_exp=0.0,
)
P.update(dict(rig="studio", env_e=1.0, env_warm=1.0, edge_mat=0, edge_rough=0.05, face_coat_rough=None,
              ring_r=1.6, ring_d=3.2, ring_e=3.0, ring_w=0.12, disc_r=1.1, disc_e=4.0, disc_az=-135.0, disc_el=35.0,
              strip_e=12.0, strip_w=0.06, pin_spot_e=60.0, pin_spot_r=0.18, win_e=2.0, hor_e=1.2, diff_world=0.35,
              room_ceiling=0.06, black_gloss=0, star_n=7, star_seed=3, glints="", soft_lo=0.3, soft_hi=0.45, glint_r=0.12, glint_e=250.0, band_z=0.53, band_w=0.03))
P.update(dict(cursors="", word="", word_col="#F2DDA4", word_glow=0.0, word_mode="lac", clue="", clue_txt="1",
              clue_size=0.11, cur_glow=0.0, jit_limb=1, gold_glow=0.0))
P.update(SET)
LOOKS = {
    "porcelain": {},
    "opal": dict(tile_rough=0.55, tile_coat=0.35, glow=0.12, dark_glow=1.6, glow_col="#FFE2BC", bone="#F3EEE4"),
    "satin": dict(tile_metal=1.0, tile_rough=0.2, tile_coat=0.0, bone="#E6E3DD"),
    "silver": dict(tile_metal=1.0, tile_rough=0.08, tile_coat=0.0, bone="#ECE9E3"),
}
P.update(LOOKS[P.get("look", "porcelain")]); P.update(SET)
MODE = A.mode
DK = MODE in ("dark", "tint")
TINT = MODE == "tint"
rng = random.Random(P["seed"])


def pairs(s):
    out = []
    for t in str(s).split(";"):
        t = t.strip()
        if t:
            a, b = t.split(","); out.append((int(a), int(b)))
    return out


# ---------------------------------------------------------------- materials
def grey(h):
    c = lin(h); y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
    return (y, y, y)


def col(h):
    return grey(h) if TINT else lin(h)


def bsdf_mat(name, c, rough, metal=0.0, coat=0.0, coat_rough=0.04, emit=None, emit_s=0.0, trans=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*c, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Coat Roughness"].default_value = coat_rough
    if trans: b.inputs["Transmission Weight"].default_value = trans
    if emit is not None:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = emit_s
    return m


GLOW = (P["tint_glow"] if TINT and P["tint_glow"] is not None else P["dark_glow"]) if DK else P["glow"]


def bone_mat(name, shade=1.0):
    c = tuple(x * shade * (P["tint_bone"] if TINT else 1.0) for x in col(P["bone"]))
    m = bsdf_mat(name, c, P["tile_rough"], metal=P["tile_metal"], coat=P["tile_coat"] * (P["tint_coat"] if TINT else 1.0), coat_rough=P["tile_coat_rough"],
                 trans=P["tile_trans"], emit=(1, 1, 1) if TINT else lin(P["glow_col"]), emit_s=GLOW * shade)
    b = m.node_tree.nodes["Principled BSDF"]
    if P["tile_film"]:
        b.inputs["Thin Film Thickness"].default_value = P["tile_film"]; b.inputs["Thin Film IOR"].default_value = 1.4
    if P["tile_sss"]:
        b.inputs["Subsurface Weight"].default_value = P["tile_sss"]; b.inputs["Subsurface Radius"].default_value = (0.2, 0.15, 0.1)
    return m


# a few bone shades so tiles differ slightly even where the light is even (tile_var = spread)
M_BONES = [bone_mat(f"Bone{i}", 1.0 - P["tile_var"] * i / 4) for i in range(5)]
# polished chamfers for the edge rig: the face stays satin, the bevel carries the line highlight
M_EDGE = bsdf_mat("Edge", tuple(x * (P["tint_bone"] if TINT else 1.0) for x in col(P["bone"])), 0.3, coat=1.0, coat_rough=P["edge_rough"])
M_INK = bsdf_mat("Ink", col(P["ink"]), P["black_rough"], coat=P["black_coat"])
M_INK.node_tree.nodes["Principled BSDF"].inputs["Specular IOR Level"].default_value = P["black_spec"]
gc = (0.9, 0.9, 0.9) if TINT else lin(P["gold_col"])
M_GOLD = bsdf_mat("Gold", gc, P["gold_rough"], metal=1.0, emit=gc,
                  emit_s=P["tint_gold_emit"] if TINT else P["dark_gold_emit"] if DK else P["gold_emit"])
def cursor_mat(name, hexc, mode, glow):
    """Another player's cursor: lac = coloured glaze, metal = anodised, glow = lit from inside."""
    c = grey(hexc) if TINT else lin(hexc)
    if TINT: c = tuple(x * 0.8 for x in c)
    if mode == "metal":
        return bsdf_mat(name, c, 0.18, metal=1.0, emit=c, emit_s=0.0 if TINT else glow)
    if mode == "glow":
        return bsdf_mat(name, c, 0.35, coat=0.6, emit=c, emit_s=0.0 if TINT else (glow or 1.2))
    return bsdf_mat(name, c, 0.3, coat=1.0, emit=c, emit_s=0.0 if TINT else glow)


CURS = {}
for t in str(P["cursors"]).split(";"):
    t = t.strip()
    if t:
        f = t.split(",")
        CURS[(int(f[0]), int(f[1]))] = cursor_mat("Cur" + f[2], "#" + f[2].lstrip("#"), f[3] if len(f) > 3 else "lac", P["cur_glow"])
M_WORD = None
if P["word"]:
    wc = tuple(x * (P["tint_bone"] if TINT else 1.0) for x in col(P["word_col"]))
    M_WORD = bsdf_mat("Word", wc, P["tile_rough"], coat=P["tile_coat"] * (P["tint_coat"] if TINT else 1.0),
                      emit=(1, 1, 1) if TINT else lin(P["word_col"]), emit_s=0.0 if TINT else (P.get("word_dark_glow", P["word_glow"]) if DK else P["word_glow"]))
if P["gold_glow"] and not TINT:
    M_GOLD.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = P["gold_glow"]
M_CHROME = bsdf_mat("Chrome", (0.9, 0.9, 0.91), 0.08, metal=1.0)
M_GROUT = bsdf_mat("Grout", col(P["grout"]), 0.6)


# ---------------------------------------------------------------- geometry
def link(o):
    sc.collection.objects.link(o); return o


def sph(lat, lon, r=1.0):
    la, lo = math.radians(lat), math.radians(lon)
    return Vector((r * math.cos(la) * math.sin(lo), -r * math.cos(la) * math.cos(lo), r * math.sin(la)))


GOLD_FRAME = []
FRAMES = {}
TILE_N = {}


def tile(name, lat0, lat1, lon0, lon1, mat, lift=0.0, jit=0.0):
    """A tile over a lat/lon patch: subdivided, a blend of its flat chord (curv=0) and the sphere (curv=1),
    inset by the gap, tilted by a random jitter, given thickness and a bevelled rim."""
    R = P["R"]; curv = 0.0 if (mat is M_GOLD and P["gold_flat"]) else P["curv"]
    n_ = P["sub"] if curv > 0 else 1
    g = P["gap"] / 2
    latc, lonc = (lat0 + lat1) / 2, (lon0 + lon1) / 2
    dlat = math.degrees(g / R); dlon = math.degrees(g / (R * max(0.15, math.cos(math.radians(latc)))))
    la0, la1, lo0, lo1 = lat0 + dlat, lat1 - dlat, lon0 + dlon, lon1 - dlon
    nc = sph(latc, lonc)
    corners = [sph(la0, lo0), sph(la0, lo1), sph(la1, lo1), sph(la1, lo0)]
    d = min(c.dot(nc) for c in corners)                       # chord plane through the lowest corner
    pts = []
    for j in range(n_ + 1):
        for i in range(n_ + 1):
            la = la0 + (la1 - la0) * j / n_; lo = lo0 + (lo1 - lo0) * i / n_
            # bilinear on the flat quad keeps the flat tile exactly planar
            u, v = i / n_, j / n_
            fl = (corners[0] * (1 - u) * (1 - v) + corners[1] * u * (1 - v) + corners[2] * u * v + corners[3] * (1 - u) * v)
            fl = fl + nc * (d - fl.dot(nc))
            s = sph(la, lo)
            pts.append(fl.lerp(s, curv))
    # lift so the outermost point sits at R (+lift)
    top = max(p.dot(nc) for p in pts)
    pts = [p * R + nc * ((R + lift) - top * R) for p in pts]
    cen = sum(pts, Vector()) / len(pts)
    if jit and P["jit_limb"]:
        # tilt only tiles that face the camera; at the silhouette a tilt shows as a step
        jit = jit * max(0.0, min(1.0, (-nc.y - 0.25) / 0.45))
    if jit:
        ax = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1))).cross(nc).normalized()
        rot = Matrix.Rotation(math.radians(jit) * rng.uniform(0.35, 1.0), 4, ax)
        pts = [cen + (rot @ (p - cen).to_4d()).to_3d() for p in pts]
    nn = n_ + 1
    bot = [p - (p.normalized() if curv > 0 else nc) * P["tile_t"] for p in pts]
    verts = pts + bot
    faces = []
    for j in range(n_):
        for i in range(n_):
            a = j * nn + i; faces.append((a, a + 1, a + nn + 1, a + nn))
            b = len(pts) + a; faces.append((b + nn, b + nn + 1, b + 1, b))
    ring = [j * 0 + i for i in range(n_)] + [i * nn + n_ for i in range(n_)] + [n_ * nn + n_ - i for i in range(n_)] + [(n_ - i) * nn for i in range(n_)]
    for k in range(len(ring)):
        a, b = ring[k], ring[(k + 1) % len(ring)]
        faces.append((b, a, a + len(pts), b + len(pts)))
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    o = link(bpy.data.objects.new(name, me))
    bv = o.modifiers.new("B", "BEVEL"); bv.width = P["bev"]; bv.segments = 3; bv.limit_method = "ANGLE"
    bv.angle_limit = math.radians(40); bv.harden_normals = True
    me.materials.append(mat)
    if P["edge_mat"] and mat in M_BONES:
        me.materials.append(M_EDGE); bv.material = 1
    for p in me.polygons: p.use_smooth = curv > 0
    FRAMES[name] = (pts[n_ * nn], pts[n_ * nn + n_], pts[0])
    TILE_N[name] = (cen.copy(), (pts[0] - pts[1]).cross(pts[nn] - pts[0]).normalized())
    if mat is M_GOLD:
        GOLD_FRAME.append((cen.copy(), (pts[0] - pts[1]).cross(pts[nn] - pts[0]).normalized()))
    return o


def lathe(name, prof, mat, segs=96):
    verts, faces = [], []
    m = len(prof)
    for k in range(segs):
        a = 2 * math.pi * k / segs
        for r, z in prof: verts.append((r * math.cos(a), r * math.sin(a), z))
    for k in range(segs):
        k2 = (k + 1) % segs
        for j in range(m - 1): faces.append((k * m + j, k * m + j + 1, k2 * m + j + 1, k2 * m + j))
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    o = link(bpy.data.objects.new(name, me)); me.materials.append(mat)
    return o


def ball():
    R = P["R"]; a = P["a"]; nb = P["nb"]; nlon = P["nlon"]; a_lon = 360.0 / nlon
    blacks = set(pairs(P["black"])); golds = set(pairs(P["gold"]))
    words = set()
    if P["word"]:
        # word = "b,c0,c1" (across) or "b0,b1,c|v" (down)
        w = str(P["word"]).split(",")
        if w[-1].endswith("v"):
            words = {(bb, int(w[2][:-1])) for bb in range(int(w[0]), int(w[1]) - 1, -1)}
        else:
            words = {(int(w[0]), cc) for cc in range(int(w[1]), int(w[2]) + 1)}
    objs = []
    h = nb // 2
    for b in range(-h, h + 1):
        lat0, lat1 = (b - 0.5) * a, (b + 0.5) * a
        for ci in range(nlon):
            cc = ci if ci <= nlon // 2 else ci - nlon
            lon0, lon1 = (cc - 0.5) * a_lon, (cc + 0.5) * a_lon
            bone = rng.choice(M_BONES)
            m = M_GOLD if (b, cc) in golds else CURS.get((b, cc)) or (M_INK if (b, cc) in blacks else
                 M_WORD if (b, cc) in words else bone)
            hero = m is M_GOLD or (b, cc) in CURS
            objs.append(tile(f"T{b}_{cc}", lat0, lat1, lon0, lon1, m, P["gold_lift"] if hero else 0.0,
                             P["jit"] * (0.3 if hero else 1.0)))
    edge = (h + 0.5) * a
    top = 90.0 - P["cap_deg"]
    if P["polar"]:
        # staggered polar rows: as many rows of roughly square tiles as fit between the grid and the cap
        span = top - edge
        rows = max(1, int(round(span / (a * 0.85))))
        hh = span / rows
        for s in (1, -1):
            for r_ in range(rows):
                l0, l1 = edge + r_ * hh, edge + (r_ + 1) * hh
                lc = (l0 + l1) / 2
                n = max(P["pole_min"], int(round(360.0 * math.cos(math.radians(lc)) / hh)))
                off = (r_ + 1) * 0.5 * 360.0 / n + 7.0
                for k in range(n):
                    lo0 = off + k * 360.0 / n; lo1 = lo0 + 360.0 / n
                    la0, la1 = (l0, l1) if s > 0 else (-l1, -l0)
                    objs.append(tile(f"P{s}_{r_}_{k}", la0, la1, lo0, lo1, rng.choice(M_BONES), 0.0, P["jit"]))
    else:
        top = edge
    if P["clue"]:
        # an inlaid ink numeral in the top-left corner of one cell, like a printed clue number
        b, cc = pairs(P["clue"])[0]
        tl, tr, bl = FRAMES[f"T{b}_{cc}"]
        rt = (tr - tl).normalized(); dn = (bl - tl).normalized(); nm = rt.cross(-dn).normalized()
        if nm.dot(tl) < 0: nm = -nm
        # sit the numeral on the curved face near the corner: tilt toward the sphere normal there
        pc = tl + rt * P["clue_size"] * 0.7 + dn * P["clue_size"] * 0.7
        nm = nm.lerp(pc.normalized(), P["curv"]).normalized()
        rt = (rt - nm * rt.dot(nm)).normalized(); dn = nm.cross(rt).normalized() * -1
        if dn.dot(bl - tl) < 0: dn = -dn
        cu = bpy.data.curves.new("Clue", "FONT"); cu.body = str(P["clue_txt"]); cu.size = P["clue_size"]
        try: cu.font = bpy.data.fonts.load(os.path.join(os.path.dirname(os.path.abspath(__file__)), "URWGothic-Demi.otf"))
        except Exception as e: print("@@FONT", e)
        cu.align_x = "LEFT"; cu.align_y = "TOP"
        to = link(bpy.data.objects.new("Clue", cu))
        M = Matrix((rt, -dn, nm)).transposed().to_4x4()
        org = tl + rt * P["clue_size"] * 0.35 + dn * P["clue_size"] * 0.3
        hit, loc, _n, _i = bpy.data.objects[f"T{b}_{cc}"].ray_cast(org + nm * 0.5, -nm)
        M.translation = (loc if hit else org) + nm * 0.004
        to.matrix_world = M
        cu.materials.append(M_INK if not P.get("clue_gold") else M_GOLD)
        objs.append(to)
    # grout core
    bpy.ops.mesh.primitive_uv_sphere_add(segments=96, ring_count=48, radius=R - P["tile_t"] * 0.7)
    co = bpy.context.active_object; co.data.materials.append(M_GROUT)
    for p in co.data.polygons: p.use_smooth = True
    objs.append(co)
    if P["capfit"]:
        la = math.radians(top)
        prof = [(R * math.cos(la) * 0.995, R * math.sin(la) - 0.03)]
        for i in range(17):
            ang = la + (math.pi / 2 - la) * i / 16
            prof.append((max(0.0, (R + 0.004) * math.cos(ang)), (R + 0.004) * math.sin(ang)))
        for s in (1, -1):
            pr = [(r, s * z) for r, z in prof]
            if s < 0: pr = list(reversed(pr))
            objs.append(lathe(f"Cap{s}", pr, M_CHROME))
    if P["wire"]:
        rr = P["wire_r"]
        objs.append(lathe("Wire", [(0.0, R), (rr, R), (rr, 8.0), (0.0, 8.0)], M_CHROME, 24))
        objs.append(lathe("Eye", [(0.0, R + 0.035), (0.03, R + 0.035), (0.035, R + 0.02), (0.035, R - 0.01), (0.0, R - 0.01)], M_CHROME, 32))
    return objs


def area(name, loc, size, energy, aim, color=(1, 1, 1), shape="SQUARE", sx=None, sy=None, glossy=None):
    d = bpy.data.lights.new(name, "AREA"); d.energy = energy; d.color = color
    if shape == "RECTANGLE": d.shape = "RECTANGLE"; d.size = sx; d.size_y = sy
    else: d.size = size
    o = link(bpy.data.objects.new(name, d)); o.location = Vector(loc)
    o.rotation_euler = (Vector(aim) - o.location).to_track_quat("-Z", "Y").to_euler()
    o.visible_camera = False
    if glossy is None: glossy = P["rig"] == "studio"
    o.visible_glossy = glossy
    return o


def emitter(name, ob, strength, color=(1.0, 0.96, 0.9)):
    """Geometry seen only in reflections: lights nothing, casts nothing, invisible to the camera."""
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    em = nt.nodes.new("ShaderNodeEmission"); out = nt.nodes.new("ShaderNodeOutputMaterial")
    em.inputs["Color"].default_value = (*((1, 1, 1) if TINT else color), 1); em.inputs["Strength"].default_value = strength
    nt.links.new(em.outputs[0], out.inputs[0]); ob.data.materials.append(m)
    for attr in ("visible_camera", "visible_diffuse", "visible_shadow", "visible_transmission", "visible_volume_scatter"):
        setattr(ob, attr, False)
    return ob


def aim(ob, tgt):
    ob.rotation_euler = (Vector(tgt) - ob.location).to_track_quat("Z", "Y").to_euler()


def rig_geometry(cam):
    """The things the tiles reflect, per rig (all glossy-only)."""
    rg = P["rig"]; c0 = Vector((0, 0, P["ball_z"])); E = P["env_e"] * (P.get("tint_env", 1.0) if TINT else 1.0)
    if rg == "ring":
        # a torus round the lens axis, between camera and ball
        bpy.ops.mesh.primitive_torus_add(major_radius=P["ring_r"], minor_radius=P["ring_w"], major_segments=96, minor_segments=12)
        t = bpy.context.active_object
        d = (c0 - cam.location).normalized(); t.location = c0 - d * P["ring_d"]
        t.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
        emitter("Ring", t, P["ring_e"] * E)
    if rg == "round":
        a, e = math.radians(P["disc_az"]), math.radians(P["disc_el"])
        loc = c0 + Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e))) * 3.5
        bpy.ops.mesh.primitive_circle_add(vertices=96, radius=P["disc_r"], fill_type="NGON", location=loc)
        dsk = bpy.context.active_object; aim(dsk, c0); emitter("Disc", dsk, P["disc_e"] * E)
    if rg == "edge":
        # long thin strips: two verticals either side, one horizontal above, one low behind-left
        for i, (loc, rot) in enumerate([((-2.6, -2.2, 0.3), 0), ((2.8, -1.6, 0.0), 0), ((0.0, -2.6, 2.6), 90), ((-1.0, -2.8, -2.4), 90)]):
            bpy.ops.mesh.primitive_plane_add(size=1, location=Vector(loc) + c0)
            st = bpy.context.active_object; st.scale = (P["strip_w"], 7.0, 1); aim(st, c0)
            st.rotation_euler.rotate_axis("Z", math.radians(rot))
            emitter(f"Strip{i}", st, P["strip_e"] * E * (1.0 if i < 3 else 0.5))
    if P["glints"]:
        # deliberate glints: a small warm disc on the mirror direction of each chosen tile, nudged by
        # (up, side) degrees so the sparkle sits off-centre on the curved face
        bpy.context.view_layer.update(); MWp = bpy.data.objects["Pivot"].matrix_world
        for k, t in enumerate(str(P["glints"]).split(";")):
            f = [float(x) for x in t.split(",")]
            b, cc = int(f[0]), int(f[1]); du = f[2] if len(f) > 2 else 0.0; ds = f[3] if len(f) > 3 else 0.0
            sc_ = f[4] if len(f) > 4 else 1.0
            cen, n = TILE_N[f"T{b}_{cc}"]
            c = (MWp @ cen.to_4d()).to_3d(); n = (MWp.to_3x3() @ n).normalized()
            if n.dot(c - c0) < 0: n = -n
            v = (c - cam.location).normalized(); r = v - 2 * v.dot(n) * n
            side = r.cross(Vector((0, 0, 1))).normalized(); up2 = side.cross(r).normalized()
            r = (Matrix.Rotation(math.radians(du), 3, side) @ Matrix.Rotation(math.radians(ds), 3, up2) @ r).normalized()
            bpy.ops.mesh.primitive_circle_add(vertices=32, radius=P["glint_r"], fill_type="NGON", location=c + r * 4.0)
            dsk = bpy.context.active_object; aim(dsk, c); emitter(f"Glint{k}", dsk, P["glint_e"] * E * sc_, (1.0, 0.88, 0.7))
    if rg == "stars":
        # a few small warm lamps scattered round the room: each catches a tile or two as a round glint
        rs = random.Random(P["star_seed"])
        for i in range(P["star_n"]):
            while True:
                v = Vector((rs.uniform(-1, 1), rs.uniform(-1, 0.2), rs.uniform(-0.6, 1)))
                if 0.3 < v.length <= 1: break
            v.normalize()
            bpy.ops.mesh.primitive_circle_add(vertices=32, radius=P["pin_spot_r"] * rs.uniform(0.6, 1.0), fill_type="NGON", location=c0 + v * 4.0)
            dsk = bpy.context.active_object; aim(dsk, c0); emitter(f"Star{i}", dsk, P["pin_spot_e"] * E * rs.uniform(0.5, 1.0), (1.0, 0.88, 0.7))
    if rg in ("pin", "roompin"):
        a, e = math.radians(P["key_az"]), math.radians(P["key_el"])
        loc = c0 + Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e))) * 4.0
        bpy.ops.mesh.primitive_circle_add(vertices=48, radius=P["pin_spot_r"], fill_type="NGON", location=loc)
        dsk = bpy.context.active_object; aim(dsk, c0); emitter("Pinspot", dsk, P["pin_spot_e"] * E, (1.0, 0.9, 0.72))


def world():
    if P["rig"] != "studio":
        return world_split()
    w = bpy.data.worlds.new("W"); wn = w.node_tree; wn.nodes.clear()
    geo = wn.nodes.new("ShaderNodeTexCoord"); sep = wn.nodes.new("ShaderNodeSeparateXYZ")
    mr = wn.nodes.new("ShaderNodeMapRange"); mr.inputs["From Min"].default_value = -1
    ramp = wn.nodes.new("ShaderNodeValToRGB"); bg = wn.nodes.new("ShaderNodeBackground"); wo = wn.nodes.new("ShaderNodeOutputWorld")
    bt, tp, md = P["world_bot"], P["world_top"], P["world_mid"]
    ramp.color_ramp.elements[0].position = 0.4; ramp.color_ramp.elements[0].color = (bt, bt, bt, 1)
    ramp.color_ramp.elements[1].position = 0.75; ramp.color_ramp.elements[1].color = (tp, tp * 0.98, tp * 0.95, 1)
    e = ramp.color_ramp.elements.new(0.52); e.color = (md, md, md, 1)
    wn.links.new(geo.outputs["Generated"], sep.inputs[0]); wn.links.new(sep.outputs["Z"], mr.inputs["Value"])
    wn.links.new(mr.outputs["Result"], ramp.inputs["Fac"]); wn.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    wn.links.new(bg.outputs["Background"], wo.inputs["Surface"]); bg.inputs["Strength"].default_value = P["world"]
    sc.world = w


def world_split():
    """Diffuse rays see a dim even grey; glossy rays see the rig's environment (a direction-based shader)."""
    w = bpy.data.worlds.new("W"); nt = w.node_tree; nt.nodes.clear()
    N = nt.nodes.new; L = nt.links.new
    tc = N("ShaderNodeTexCoord"); sep = N("ShaderNodeSeparateXYZ"); L(tc.outputs["Generated"], sep.inputs[0])
    z = sep.outputs["Z"]; rg = P["rig"]; E = P["env_e"] * (P.get("tint_env", 1.0) if TINT else 1.0)

    def math_(op, a, b=None, clamp=False):
        n = N("ShaderNodeMath"); n.operation = op; n.use_clamp = clamp
        for k, v in enumerate((a, b)):
            if v is None: continue
            if isinstance(v, (int, float)): n.inputs[k].default_value = v
            else: L(v, n.inputs[k])
        return n.outputs[0]

    def ramp(fac, stops):
        r = N("ShaderNodeValToRGB"); cr = r.color_ramp; cr.interpolation = "EASE"
        for i, (pos, val) in enumerate(stops):
            el = cr.elements[i] if i < 2 else cr.elements.new(pos)
            el.position = pos; el.color = (*val, 1)
        L(fac, r.inputs["Fac"]); return r.outputs["Color"]

    warm = lambda v, k=1.0: (v, v * (1 - 0.04 * P["env_warm"] * k), v * (1 - 0.12 * P["env_warm"] * k))
    zf = math_("MULTIPLY_ADD", z, 0.5) if False else None
    zz = N("ShaderNodeMapRange"); zz.inputs["From Min"].default_value = -1; L(z, zz.inputs["Value"]); zf = zz.outputs["Result"]
    if rg == "soft":
        # featureless: a very gentle linear rise from soft_lo below to soft_hi above, no bands or shapes
        r = N("ShaderNodeValToRGB"); cr = r.color_ramp; cr.interpolation = "LINEAR"
        cr.elements[0].position = 0.0; cr.elements[0].color = (*warm(P["soft_lo"]), 1)
        cr.elements[1].position = 1.0; cr.elements[1].color = (*warm(P["soft_hi"]), 1)
        L(zf, r.inputs["Fac"]); refl = r.outputs["Color"]
    elif rg in ("stars",):
        refl = ramp(zf, [(0.45, warm(0.02)), (0.9, warm(0.06))])
    elif rg == "band":
        # a hard-ish horizon: bright warm above, near black below; the tile tilt flips tiles across it
        b0 = P["band_z"]
        refl = ramp(zf, [(b0 - P["band_w"], warm(0.03)), (0.98, warm(1.0)), (b0 + P["band_w"], warm(0.6))])
    elif rg in ("sweep", "edge", "ring", "round"):
        # product sweep: dark below the horizon, a soft rise through it, warm and bright overhead
        lo = 0.015 if rg != "sweep" else 0.02
        col = ramp(zf, [(0.35, warm(lo)), (0.95, warm(0.9 if rg == "sweep" else 0.35)), (0.55, warm(0.12 if rg == "sweep" else 0.05))])
        refl = col
    elif rg == "floor":
        # lit from the dance floor: a warm glow below the horizon, a dark ceiling
        refl = ramp(zf, [(0.2, warm(0.9, 2.0)), (0.62, warm(0.02)), (0.5, warm(0.25, 2.0))])
    elif rg in ("room", "pin", "roompin"):
        dark = 0.012 if rg == "pin" else 0.02
        base = ramp(zf, [(0.45, warm(dark)), (0.9, warm(P["room_ceiling"] if rg == "room" else dark * 1.5))])
        add = N("ShaderNodeMix"); add.data_type = "RGBA"; add.blend_type = "ADD"; add.inputs["Factor"].default_value = 1.0
        L(base, add.inputs[6])
        if rg in ("room", "roompin"):
            # warm horizon line: a narrow band just below eye level
            hz = math_("MULTIPLY", math_("POWER", math_("DIVIDE", math_("ADD", z, 0.04), 0.05), 2.0), -1.0)
            hz = math_("MULTIPLY", math_("EXPONENT", hz), P["hor_e"])
            # one soft window up and to the left
            dvec = Vector((-0.55, -0.45, 0.70)).normalized()
            dp = N("ShaderNodeVectorMath"); dp.operation = "DOT_PRODUCT"; L(tc.outputs["Generated"], dp.inputs[0]); dp.inputs[1].default_value = dvec
            win = math_("MULTIPLY", math_("POWER", math_("MAXIMUM", math_("SUBTRACT", dp.outputs["Value"], 0.93), 0.0), 1.0), P["win_e"] / 0.07, clamp=False)
            tot = math_("ADD", hz, win)
            cc = N("ShaderNodeCombineColor"); L(math_("MULTIPLY", tot, 1.0), cc.inputs[0]); L(math_("MULTIPLY", tot, 0.9), cc.inputs[1]); L(math_("MULTIPLY", tot, 0.72), cc.inputs[2])
            L(cc.outputs[0], add.inputs[7])
        else:
            add.inputs[7].default_value = (0, 0, 0, 1)
        refl = add.outputs[2]
    bg_r = N("ShaderNodeBackground"); L(refl, bg_r.inputs["Color"]); bg_r.inputs["Strength"].default_value = E
    bg_d = N("ShaderNodeBackground"); dw = P["diff_world"]; bg_d.inputs["Color"].default_value = (*warm(dw), 1)
    lp = N("ShaderNodeLightPath"); mx = N("ShaderNodeMixShader"); out = N("ShaderNodeOutputWorld")
    L(lp.outputs["Is Glossy Ray"], mx.inputs[0]); L(bg_d.outputs[0], mx.inputs[1]); L(bg_r.outputs[0], mx.inputs[2])
    L(mx.outputs[0], out.inputs["Surface"]); sc.world = w


def build():
    objs = ball()
    piv = bpy.data.objects.new("Pivot", None); link(piv)
    for o in objs:
        if o.parent is None: o.parent = piv
    MW = Matrix.Translation((0, 0, P["ball_z"])) @ Matrix.Rotation(math.radians(P["yaw"]), 4, "Z") @ Matrix.Rotation(math.radians(P["pitch"]), 4, "X")
    piv.matrix_world = MW
    if P["wall"]:
        bpy.ops.mesh.primitive_plane_add(size=60, location=(0, P["wall_y"], 0), rotation=(math.radians(90), 0, 0))
        w = bpy.context.active_object; w.is_shadow_catcher = True
        w.data.materials.append(bsdf_mat("Wall", (0.8, 0.8, 0.8), 0.9))
    cd = bpy.data.cameras.new("Cam"); cd.clip_end = 200; cd.lens = P["lens"]; cd.sensor_fit = "HORIZONTAL"
    cam = link(bpy.data.objects.new("Cam", cd)); sc.camera = cam
    dist = P["frame"] / 2 / math.tan(math.atan(18 / P["lens"]))
    el = math.radians(P["cam_el"]); tgt = Vector((0, 0, P["ball_z"] + P["aim_z"]))
    cam.location = Vector((0, -dist * math.cos(el), dist * math.sin(el))) + Vector((0, 0, P["ball_z"]))
    cam.rotation_euler = (tgt - cam.location).to_track_quat("-Z", "Y").to_euler()
    if P["rig"] != "studio": rig_geometry(cam)
    kel, kaz = math.radians(P["key_el"]), math.radians(P["key_az"])
    kv = (math.cos(kaz) * math.cos(kel) * 9, math.sin(kaz) * math.cos(kel) * 9, math.sin(kel) * 9)
    TK = P.get("tint_key", 1.0) if TINT else 1.0
    area("Key", kv, P["key_size"], P["key_e"] * TK, (0, 0, 0), color=(1.0, 0.97, 0.92))
    area("Fill", (5.0, -7.0, 1.0), 6.0, P["fill_e"] * (P.get("tint_fill", 1.0) if TINT else 1.0), (0, 0, 0))
    if P["bounce_e"]: area("Bounce", (0.0, -2.5, -4.0), 5.0, P["bounce_e"], (0, 0, 0), color=(1.0, 0.98, 0.95))
    if P["rim_e"]:
        area("RimL", (-3.5, P["rim_y"], 2.5), 2.0, P["rim_e"], (0, 0, 0))
        area("RimR", (3.5, P["rim_y"], 1.0), 2.0, P["rim_e"] * 0.7, (0, 0, 0))
    if P["gcard"] and GOLD_FRAME:
        # a gradient card seen only in reflections, on the gold tile's mirror direction: the cursor flashes
        c, n = GOLD_FRAME[0]
        c = (MW @ c.to_4d()).to_3d(); n = (MW.to_3x3() @ n).normalized()
        if n.dot(c - Vector((0, 0, P["ball_z"]))) < 0: n = -n
        v = (c - cam.location).normalized(); r = v - 2 * v.dot(n) * n
        if P["pin_e"]:
            # a small hot source just off the mirror direction: one bright glint on the gold's curved face
            up = Vector((0, 0, 1)); side = r.cross(up).normalized(); up2 = side.cross(r).normalized()
            rr = (Matrix.Rotation(math.radians(P["pin_up"]), 3, side) @ Matrix.Rotation(math.radians(P["pin_side"]), 3, up2) @ r).normalized()
            pin = area("Pin", c + rr * 4.0, P["pin_size"], P["pin_e"], c, color=(1.0, 0.96, 0.88), glossy=True)
            pin.visible_diffuse = False; pin.data.use_shadow = False
        bpy.ops.mesh.primitive_plane_add(size=P["gcard_size"])
        gp = bpy.context.active_object; gp.location = c + r * P["gcard_d"]
        gp.rotation_euler = (c - gp.location).to_track_quat("Z", "Y").to_euler()
        gp.rotation_euler.rotate_axis("Z", math.radians(P["gcard_rot"]))
        m = bpy.data.materials.new("GCard"); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
        tc = nt.nodes.new("ShaderNodeTexCoord"); gr = nt.nodes.new("ShaderNodeTexGradient")
        rp = nt.nodes.new("ShaderNodeValToRGB"); em = nt.nodes.new("ShaderNodeEmission"); out = nt.nodes.new("ShaderNodeOutputMaterial")
        f0 = P["gcard_floor"]
        rp.color_ramp.elements[0].position = P["gcard_lo"]; rp.color_ramp.elements[0].color = (f0, f0 * 0.92, f0 * 0.8, 1)
        rp.color_ramp.elements[1].position = P["gcard_hi"]; rp.color_ramp.elements[1].color = (1.0, 0.94, 0.84, 1)
        nt.links.new(tc.outputs["Generated"], gr.inputs["Vector"]); nt.links.new(gr.outputs["Fac"], rp.inputs["Fac"])
        nt.links.new(rp.outputs["Color"], em.inputs["Color"]); nt.links.new(em.outputs[0], out.inputs[0])
        em.inputs["Strength"].default_value = P["gcard_e"]
        gp.data.materials.append(m)
        for attr in ("visible_camera", "visible_diffuse", "visible_shadow", "visible_transmission", "visible_volume_scatter"):
            setattr(gp, attr, False)
    if P["spark"]:
        rs = random.Random(P["spark_seed"])
        for i in range(P["spark"]):
            while True:
                v = Vector((rs.uniform(-1, 1), rs.uniform(-1, 1), rs.uniform(-1, 1)))
                if 0.2 < v.length <= 1 and v.y < 0.3: break
            v.normalize()
            area(f"K{i}", v * 6.0, P["spark_size"], P["spark_e"] * rs.uniform(0.5, 1.0) * TK, (0, 0, P["ball_z"]))
    world()
    r = sc.render
    r.resolution_percentage = 100; r.resolution_x = r.resolution_y = A.px
    r.image_settings.file_format = "PNG"; r.image_settings.color_mode = "RGBA"; r.film_transparent = True
    try: sc.view_settings.view_transform = "Khronos PBR Neutral"
    except Exception: sc.view_settings.view_transform = "Standard"
    sc.view_settings.exposure = P["exposure"] + (P["dark_exp"] if DK else 0.0) + (P.get("tint_exp", 0.0) if TINT else 0.0)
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
