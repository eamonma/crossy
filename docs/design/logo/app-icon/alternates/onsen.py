"""Onsen, an iOS alternate app icon: a hinoki hot-spring bath at dusk.

Crosstopher sits chest-deep in a still, milky nigori jade bath framed by warm horizontal
hinoki cedar boards, balancing a neatly folded bone-linen bath towel on his rolled top
edge and glancing right at a dimpled golden yuzu citrus floating beside him. The bath runs
past the camera, so no floor shows along the bottom edge.

Steam is Veil: a low bank of vapour hugging the bath surface and rolling behind him and
around the yuzu, its own lights linked to the steam alone. The upper cedar slats and the
towel stay crisp, and nothing crosses his face.
"""
import math
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix

sys.path.insert(0, str(Path(__file__).resolve().parent))
import crosstopher_base as cb


def milky_water(ctx, hex_deep, hex_shallow, emit_hex=None, emit_s=0.0, tint_scale=0.3):
    m, nt = cb._new_mat("OnsenMilkyWaterMat")
    N, L = nt.nodes.new, nt.links.new
    tc = N("ShaderNodeTexCoord")
    ns = N("ShaderNodeTexNoise")
    ns.inputs["Scale"].default_value = 0.9
    ns.inputs["Detail"].default_value = 1.0
    L(tc.outputs["Object"], ns.inputs["Vector"])
    cr = N("ShaderNodeValToRGB")
    cr.color_ramp.elements[0].position = 0.35
    cr.color_ramp.elements[0].color = (*ctx.col(hex_deep, tint_scale), 1.0)
    cr.color_ramp.elements[1].position = 0.65
    cr.color_ramp.elements[1].color = (*ctx.col(hex_shallow, tint_scale), 1.0)
    L(ns.outputs["Fac"], cr.inputs["Fac"])
    b = N("ShaderNodeBsdfPrincipled")
    L(cr.outputs["Color"], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = 0.72
    b.inputs["Coat Weight"].default_value = 0.0
    cb._set_if(b, "Specular IOR Level", 0.12)
    if emit_hex is not None and emit_s > 0.0:
        b.inputs["Emission Color"].default_value = (*ctx.col(emit_hex, tint_scale), 1.0)
        b.inputs["Emission Strength"].default_value = emit_s
    # Partly translucent: his body shows softly below the surface, never as a mirror.
    tr = N("ShaderNodeBsdfTransparent")
    mix = N("ShaderNodeMixShader")
    mix.inputs["Fac"].default_value = 0.40
    L(b.outputs[0], mix.inputs[1])
    L(tr.outputs[0], mix.inputs[2])
    out = N("ShaderNodeOutputMaterial")
    L(mix.outputs[0], out.inputs[0])
    return m


def make_box(ctx, name, x0, x1, y0, y1, z0, z1):
    """An axis-aligned box: the domain a steam volume fills."""
    verts = [
        (x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0),
        (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1),
    ]
    faces = [
        (0, 3, 2, 1), (4, 5, 6, 7),
        (0, 1, 5, 4), (2, 3, 7, 6),
        (0, 4, 7, 3), (1, 2, 6, 5),
    ]
    return cb.make_mesh(ctx, name, verts, faces, smooth=False, weld=0.0)


def _math(nt, op, a=None, b=None, clamp=False):
    n = nt.nodes.new("ShaderNodeMath")
    n.operation = op
    n.use_clamp = clamp
    if isinstance(a, (int, float)):
        n.inputs[0].default_value = float(a)
    elif a is not None:
        nt.links.new(a, n.inputs[0])
    if isinstance(b, (int, float)):
        n.inputs[1].default_value = float(b)
    elif b is not None:
        nt.links.new(b, n.inputs[1])
    return n.outputs[0]


def _map_range(nt, val, fmin, fmax, tmin=0.0, tmax=1.0, smooth=True):
    n = nt.nodes.new("ShaderNodeMapRange")
    n.interpolation_type = "SMOOTHSTEP" if smooth else "LINEAR"
    n.clamp = True
    nt.links.new(val, n.inputs["Value"])
    n.inputs["From Min"].default_value = float(fmin)
    n.inputs["From Max"].default_value = float(fmax)
    n.inputs["To Min"].default_value = float(tmin)
    n.inputs["To Max"].default_value = float(tmax)
    return n.outputs["Result"]


def _cloud_mound(nt, wx, wy, wz, cx, cy, cz, rx, ry, rz_rad, strength=1.0):
    """Density of one soft ellipsoidal puff of vapour, 1 at its centre and 0 at its edge."""
    dx = _math(nt, "DIVIDE", _math(nt, "SUBTRACT", wx, cx), rx)
    dy = _math(nt, "DIVIDE", _math(nt, "SUBTRACT", wy, cy), ry)
    dz = _math(nt, "DIVIDE", _math(nt, "SUBTRACT", wz, cz), rz_rad)
    r2 = _math(nt, "ADD", _math(nt, "ADD", _math(nt, "MULTIPLY", dx, dx), _math(nt, "MULTIPLY", dy, dy)),
               _math(nt, "MULTIPLY", dz, dz))
    mound = _map_range(nt, r2, 0.06, 1.0, 1.0, 0.0, smooth=True)
    mound = _math(nt, "POWER", mound, 1.25, clamp=True)
    if strength != 1.0:
        mound = _math(nt, "MULTIPLY", mound, strength)
    return mound


def make_veil_volume_mat(ctx):
    m, nt = cb._new_mat("OnsenSteamVeilMat")
    N, L = nt.nodes.new, nt.links.new

    geom = N("ShaderNodeNewGeometry")
    pos = geom.outputs["Position"]

    sep_raw = N("ShaderNodeSeparateXYZ")
    L(pos, sep_raw.inputs[0])
    rx, ry, rz = sep_raw.outputs["X"], sep_raw.outputs["Y"], sep_raw.outputs["Z"]

    # A domain warp gives the vapour's edges a rolling, uneven outline.
    ns_warp = N("ShaderNodeTexNoise")
    ns_warp.inputs["Scale"].default_value = 2.0
    ns_warp.inputs["Detail"].default_value = 4.0
    ns_warp.inputs["Roughness"].default_value = 0.54
    L(pos, ns_warp.inputs["Vector"])

    v_sub = N("ShaderNodeVectorMath")
    v_sub.operation = "SUBTRACT"
    L(ns_warp.outputs["Color"], v_sub.inputs[0])
    v_sub.inputs[1].default_value = (0.5, 0.5, 0.5)

    v_amp = N("ShaderNodeVectorMath")
    v_amp.operation = "MULTIPLY"
    L(v_sub.outputs["Vector"], v_amp.inputs[0])
    v_amp.inputs[1].default_value = (0.24, 0.08, 0.19)

    v_w = N("ShaderNodeVectorMath")
    v_w.operation = "ADD"
    L(pos, v_w.inputs[0])
    L(v_amp.outputs["Vector"], v_w.inputs[1])

    sep = N("ShaderNodeSeparateXYZ")
    L(v_w.outputs["Vector"], sep.inputs[0])
    wx, wy, wz = sep.outputs["X"], sep.outputs["Y"], sep.outputs["Z"]

    # Four mounds along the waterline and the deck rim, so the bank has no flat top:
    # 1. behind the yuzu and the right of the rim
    m1 = _cloud_mound(nt, wx, wy, wz, cx=0.92, cy=0.52, cz=0.06, rx=0.58, ry=0.22, rz_rad=0.40, strength=1.0)
    # 2. a higher crest in the gap between Crosstopher and the yuzu
    m2 = _cloud_mound(nt, wx, wy, wz, cx=0.58, cy=0.56, cz=0.22, rx=0.34, ry=0.20, rz_rad=0.34, strength=0.82)
    # 3. behind his left side and the left of the rim
    m3 = _cloud_mound(nt, wx, wy, wz, cx=-1.04, cy=0.52, cz=0.14, rx=0.56, ry=0.22, rz_rad=0.42, strength=1.05)
    # 4. a low band joining them along the back rim, behind him
    m4 = _cloud_mound(nt, wx, wy, wz, cx=-0.10, cy=0.55, cz=-0.04, rx=1.25, ry=0.22, rz_rad=0.26, strength=0.72)

    bank_mounds = _math(nt, "MAXIMUM", _math(nt, "MAXIMUM", m1, m2), _math(nt, "MAXIMUM", m3, m4))

    # The vapour starts at the water (z -0.25) and stays in a band behind him (y 0.31 to 0.80).
    z_floor = _map_range(nt, rz, -0.255, -0.17, 0.15, 1.0, smooth=True)
    y_back_in = _map_range(nt, ry, 0.31, 0.40, 0.0, 1.0, smooth=True)
    y_back_out = _map_range(nt, ry, 0.72, 0.80, 1.0, 0.0, smooth=True)
    bank_dens = _math(nt, "MULTIPLY", _math(nt, "MULTIPLY", bank_mounds, z_floor),
                      _math(nt, "MULTIPLY", y_back_in, y_back_out))

    # A low skim curling round the yuzu's back and right, kept behind (y > -0.10) and right of
    # x 0.62, so the yuzu's front and its reflection stay crisp.
    skim_mound = _cloud_mound(nt, wx, wy, wz, cx=0.98, cy=0.14, cz=-0.16, rx=0.42, ry=0.26, rz_rad=0.14, strength=0.58)
    skim_x = _map_range(nt, rx, 0.62, 0.80, 0.0, 1.0, smooth=True)
    skim_y = _map_range(nt, ry, -0.10, 0.12, 0.0, 1.0, smooth=True)
    skim_z = _map_range(nt, rz, -0.255, -0.20, 0.0, 1.0, smooth=True)
    skim_r = _math(nt, "MULTIPLY", _math(nt, "MULTIPLY", skim_mound, skim_x),
                   _math(nt, "MULTIPLY", skim_y, skim_z))

    raw_dens = _math(nt, "MAXIMUM", bank_dens, skim_r)

    # Soft texture inside the bank
    ns_tex = N("ShaderNodeTexNoise")
    ns_tex.inputs["Scale"].default_value = 3.2
    ns_tex.inputs["Detail"].default_value = 4.2
    ns_tex.inputs["Roughness"].default_value = 0.54
    L(v_w.outputs["Vector"], ns_tex.inputs["Vector"])

    puff = _map_range(nt, ns_tex.outputs["Fac"], 0.25, 0.75, 0.46, 1.18, smooth=True)
    d_shaped = _math(nt, "MULTIPLY", raw_dens, puff)

    # Fades out before the volume's top (z 0.70)
    z_ceil = _map_range(nt, rz, 0.56, 0.69, 1.0, 0.0, smooth=True)
    d_shaped = _math(nt, "MULTIPLY", d_shaped, z_ceil)

    if ctx.mode == "light":
        dens_scale = 4.8
        scatter_col = (0.995, 0.996, 0.992)
        emit_col = (0.99, 0.995, 0.985)
        emit_k = 0.14
    elif ctx.mode == "dark":
        dens_scale = 4.5
        scatter_col = (0.97, 0.985, 1.0)
        emit_col = (0.72, 0.83, 0.98)
        emit_k = 0.035
    else:
        dens_scale = 4.2
        scatter_col = (0.95, 0.95, 0.95)
        emit_col = (0.85, 0.85, 0.85)
        emit_k = 0.075

    density = _math(nt, "MULTIPLY", d_shaped, dens_scale)

    vs = N("ShaderNodeVolumeScatter")
    vs.inputs["Color"].default_value = (*scatter_col, 1.0)
    vs.inputs["Anisotropy"].default_value = 0.44
    L(density, vs.inputs["Density"])

    em = N("ShaderNodeEmission")
    em.inputs["Color"].default_value = (*emit_col, 1.0)
    L(_math(nt, "MULTIPLY", d_shaped, emit_k), em.inputs["Strength"])

    add_s = N("ShaderNodeAddShader")
    L(vs.outputs["Volume"], add_s.inputs[0])
    L(em.outputs["Emission"], add_s.inputs[1])

    out = N("ShaderNodeOutputMaterial")
    L(add_s.outputs["Shader"], out.inputs["Volume"])
    return m


def add_steam_veil(ctx):
    """Veil: two volume boxes of low steam behind him and beside the yuzu, lit by their own lights."""
    cy = ctx.sc.cycles
    cy.volume_bounces = 2
    cy.volume_step_rate = 0.25
    cy.volume_preview_step_rate = 0.25
    cy.volume_max_steps = 256

    mat = make_veil_volume_mat(ctx)

    # The bank along the back rim, behind him
    vol_back = make_box(ctx, "SteamVeilBank", -1.45, 1.45, 0.31, 0.80, -0.255, 0.70)
    vol_back.data.materials.append(mat)
    vol_back.visible_glossy = False
    vol_back.visible_shadow = False

    # The skim beside the yuzu, clear of his body and the yuzu's front
    vol_right = make_box(ctx, "SteamVeilRightSkim", 0.60, 1.45, -0.12, 0.32, -0.255, 0.12)
    vol_right.data.materials.append(mat)
    vol_right.visible_glossy = False
    vol_right.visible_shadow = False

    steam_col = bpy.data.collections.new("SteamVeilRecv")
    for o in (vol_back, vol_right):
        steam_col.objects.link(o)

    def link_steam_light(ob):
        ob.light_linking.receiver_collection = steam_col
        ob.data.use_shadow = False
        return ob

    if ctx.mode == "light":
        # Warm white light on the crests of the mounds
        l_top = ctx.add_area("SteamVeilKey", (-1.4, -1.8, 3.8), 3.2, 310.0, (0.2, 0.5, 0.05), color_hex="#FFFBF2")
        link_steam_light(l_top)
        l_rim = ctx.add_area("SteamVeilRim", (0.4, 2.2, 2.4), 3.2, 240.0, (0.2, 0.5, 0.05), color_hex="#FFFFFF")
        link_steam_light(l_rim)
        l_jade = ctx.add_area("SteamVeilBounce", (0.3, 0.2, -1.6), 3.0, 60.0, (0.2, 0.5, 0.0), color_hex="#D0F2E8")
        link_steam_light(l_jade)
    elif ctx.mode == "dark":
        # Lantern gold behind the yuzu, moonlight on the left, so the steam catches light
        l_yuzu = ctx.add_point("SteamVeilLantern", (0.86, 0.28, -0.02), energy=68.0, radius=0.42, color_hex="#FFB340")
        link_steam_light(l_yuzu)
        l_moon = ctx.add_area("SteamVeilMoon", (-2.6, 1.8, 3.4), 2.8, 290.0, (-0.3, 0.5, 0.1), color_hex="#AEC9FF")
        link_steam_light(l_moon)
        l_rim = ctx.add_area("SteamVeilBack", (0.2, 2.4, 2.0), 3.2, 115.0, (0.2, 0.5, 0.05), color_hex="#9AB8F2")
        link_steam_light(l_rim)
    else:
        # A silver band between water and cedar, dimmer than his eyes
        l_t1 = ctx.add_area("SteamVeilTintRim", (-1.2, 2.2, 2.8), 3.2, 160.0, (0.1, 0.5, 0.05))
        link_steam_light(l_t1)
        l_t2 = ctx.add_point("SteamVeilTintYuzu", (0.86, 0.26, 0.0), energy=22.0, radius=0.42)
        link_steam_light(l_t2)


def build_onsen():
    ctx = cb.load_crosstopher(overrides=[
        "lens=85", "frame=2.40", "cam_el=5", "cam_az=6", "aim_x=0.04", "aim_z=0.05",
        "bx=-0.20", "bz=-0.06", "by=0.0", "roll=-4",
        "look=2", "look_amt=0.80",
        "dark:exposure=-0.65", "dark:dark_exp=-0.15",
        "tint:tint_exp=0.05",
    ])
    ctx.clear_default_lights()

    # 1. Backdrop behind hinoki slats (subtle warm dusk wall / deep moonlit night)
    if ctx.mode == "light":
        bg_mat = cb.mat_backdrop_grad(ctx, "OnsenBg", "#8E7A62", "#B59C7E", emit_s=0.35)
    elif ctx.mode == "dark":
        bg_mat = cb.mat_backdrop_grad(ctx, "OnsenBg", "#0B111C", "#162135", emit_s=0.25)
    else:
        bg_mat = cb.mat_backdrop_grad(ctx, "OnsenBg", "#141414", "#222222", emit_s=0.2, tint_bot=0.05, tint_top=0.10)
    cb.add_backdrop_plane(ctx, "OnsenBackdrop", y_pos=1.25, width=7.0, height=7.0, mat=bg_mat)

    # 2. Horizontal hinoki cedar bath boards behind Crosstopher
    if ctx.mode == "light":
        cedar_mat = cb.mat_wood(ctx, "HinokiCedar", "#CFA976", "#E3C89E", scale=4.2, rough=0.44, coat=0.08, bump=0.028)
        rim_mat = cb.mat_wood(ctx, "HinokiRim", "#C49C68", "#DAB98A", scale=3.6, rough=0.38, coat=0.14, bump=0.024)
    elif ctx.mode == "dark":
        cedar_mat = cb.mat_wood(ctx, "HinokiCedar", "#4C586E", "#65748F", scale=4.2, rough=0.46, coat=0.08, bump=0.028)
        rim_mat = cb.mat_wood(ctx, "HinokiRim", "#434E63", "#5B6982", scale=3.6, rough=0.40, coat=0.14, bump=0.024)
    else:
        cedar_mat = cb.mat_wood(ctx, "HinokiCedar", "#404040", "#555555", scale=4.2, rough=0.48, coat=0.06, bump=0.028, tint_scale=0.35)
        rim_mat = cb.mat_wood(ctx, "HinokiRim", "#4A4A4A", "#606060", scale=3.6, rough=0.42, coat=0.10, bump=0.024, tint_scale=0.38)

    slat_h = 0.27
    slat_gap = 0.022
    for idx in range(7):
        zc = -0.08 + idx * (slat_h + slat_gap)
        slat = cb.tile_box(ctx, f"HinokiSlat_{idx}", hx=2.6, hy=0.07, hz=slat_h * 0.5, rc=0.025, rb=0.018, N=28)
        slat.matrix_world = Matrix.Translation((0.05, 0.88 + (idx % 2) * 0.008, zc))
        slat.data.materials.append(cedar_mat)
        slat.visible_glossy = False

    # Thick bevelled hinoki bath deck rim running along the water back edge
    rim = cb.tile_box(ctx, "HinokiDeckRim", hx=2.8, hy=0.22, hz=0.10, rc=0.04, rb=0.032, N=36)
    rim.matrix_world = Matrix.Translation((0.0, 0.62, -0.22))
    rim.data.materials.append(rim_mat)
    rim.visible_glossy = False

    # 3. Calm jade-slate mineral bath water with a nearly still surface with the faintest concentric ripples around Crosstopher and yuzu
    def water_ripple(X, Y):
        r1 = np.hypot(X - (-0.20), Y - 0.0)
        r2 = np.hypot(X - 0.80, Y - (-0.06))
        w1 = 0.0008 * np.sin(r1 * 18.0 - 0.6) * np.exp(-np.maximum(r1 - 0.55, 0.0) * 1.4)
        w2 = 0.0008 * np.sin(r2 * 24.0) * np.exp(-np.maximum(r2 - 0.16, 0.0) * 2.2)
        swell = 0.0006 * np.sin(X * 2.4 + Y * 1.6)
        return w1 + w2 + swell

    # The near edge runs past the camera (y about -5.7): the frame's bottom ray meets the bath
    # near y -3.05, so a shorter plane let the floor show as a strip along the icon's bottom.
    water = cb.grid_mesh(ctx, "OnsenWater", sx=6.0, sy=8.1, nx=128, ny=176, z_fn=water_ripple)
    water.matrix_world = Matrix.Translation((0.0, -2.5, -0.26))
    # Milky nigori bath: translucent pale jade, rough and uncoated, so nothing mirrors in it.
    if ctx.mode == "light":
        w_mat = milky_water(ctx, "#6FA59A", "#8DBDB1")
    elif ctx.mode == "dark":
        w_mat = milky_water(ctx, "#1C4A4C", "#2A6063", emit_hex="#163C40", emit_s=0.12)
    else:
        w_mat = milky_water(ctx, "#5A5A5A", "#6E6E6E", tint_scale=0.25)
    water.data.materials.append(w_mat)
    water.visible_glossy = False

    # 5. Accessory: Neatly folded bone-linen onsen towel balanced on Crosstopher's top rolled edge
    if ctx.mode == "light":
        towel_mat = cb.mat_fabric(ctx, "LinenTowel", "#E6DFD2", "#F5F1E8", weave_scale=75.0, rough=0.88, bump=0.055, sheen=0.45)
    elif ctx.mode == "dark":
        towel_mat = cb.mat_fabric(ctx, "LinenTowel", "#ABB6CC", "#CDD6E8", weave_scale=75.0, rough=0.88, bump=0.055, sheen=0.45)
    else:
        towel_mat = cb.mat_fabric(ctx, "LinenTowel", "#8C8C8C", "#B0B0B0", weave_scale=75.0, rough=0.88, bump=0.055, sheen=0.35, tint_scale=0.82)

    # Bottom fold + upper fold with slight natural offset, parented to Blok's -4 deg lean
    towel_lo = cb.tile_box(ctx, "TowelLower", hx=0.45, hy=0.24, hz=0.055, rc=0.09, rb=0.042, crown=0.008, N=44)
    towel_lo.data.materials.append(towel_mat)
    ctx.parent_to_blok(towel_lo, Matrix.Translation((-0.02, 0.01, 0.705)) @ Matrix.Rotation(math.radians(1.5), 4, "Y"))

    towel_hi = cb.tile_box(ctx, "TowelUpper", hx=0.435, hy=0.23, hz=0.052, rc=0.09, rb=0.040, crown=0.012, N=44)
    towel_hi.data.materials.append(towel_mat)
    ctx.parent_to_blok(towel_hi, Matrix.Translation((0.005, -0.005, 0.788)) @ Matrix.Rotation(math.radians(-1.2), 4, "Y"))

    # 6. Focal gold companion: dimpled golden yuzu citrus floating beside his right flank
    def yuzu_deform(x, y, z):
        th = math.atan2(y, x)
        dimple = 1.0 + 0.014 * math.sin(th * 9.0) * math.cos(z * 18.0)
        squash = 0.88 - 0.04 * max(0.0, z / 0.24) ** 2
        return (x * dimple, y * dimple, z * squash)

    yuzu = cb.sphere_mesh(ctx, "GoldenYuzu", radius=0.245, seg_u=64, seg_v=36, deform_fn=yuzu_deform)
    yuzu.matrix_world = Matrix.Translation((0.80, -0.04, -0.14)) @ Matrix.Rotation(math.radians(-12), 4, "Y")
    yuzu_emit = 0.45 if ctx.mode == "light" else (0.95 if ctx.mode == "dark" else 0.55)
    yuzu_mat = cb.mat_stone(ctx, "YuzuSkin", "#D49B26", "#EAB942", scale=38.0, rough=0.30, bump=0.035, coat=0.45, tint_scale=0.72)
    bsdf_y = [n for n in yuzu_mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"][0]
    bsdf_y.inputs["Emission Color"].default_value = (*ctx.col("#E3AC34", tint_scale=0.72), 1.0)
    bsdf_y.inputs["Emission Strength"].default_value = yuzu_emit
    yuzu.data.materials.append(yuzu_mat)

    # Tiny olive-wood calyx dimple on top of the yuzu
    calyx_prof = [(0.002, 0.0), (0.042, 0.005), (0.032, 0.022), (0.016, 0.042), (0.002, 0.045)]
    calyx = cb.lathe_mesh(ctx, "YuzuCalyx", calyx_prof, segs=24)
    calyx.matrix_world = Matrix.Translation((0.77, -0.05, 0.055)) @ Matrix.Rotation(math.radians(-12), 4, "Y")
    calyx.data.materials.append(cb.mat_solid(ctx, "YuzuStem", "#4B5D32", rough=0.65, tint_scale=0.35))

    # One glint on the yuzu only
    ctx.add_pin_glint(yuzu, gx=-0.25, gz=0.35, half=0.24, energy=5.0 if not ctx.tint else 2.2, size=0.045)

    # 7. Lighting (all custom lights invisible to glossy so Crosstopher's face stays calm black)
    if ctx.mode == "light":
        ctx.add_area("Key", (-4.8, -6.2, 6.2), 3.6, 560.0, (0.0, 0.0, 0.0), color_hex="#FFF4E4")
        ctx.add_area("Fill", (5.2, -5.5, 1.8), 5.5, 95.0, (0.0, 0.0, 0.0), color_hex="#E4EFFA")
        ctx.add_area("WaterBounce", (0.2, -2.2, -3.2), 4.0, 48.0, (0.0, 0.0, 0.1), color_hex="#7AC7C2")
        ctx.add_point("YuzuGlow", (0.95, -0.45, 0.05), energy=22.0, radius=0.45, color_hex="#F2B844")
    elif ctx.mode == "dark":
        # Lights off: cool moonlit outdoor bath + warm paper lantern glow near the yuzu
        ctx.add_area("MoonKey", (-4.8, -6.0, 6.5), 3.2, 260.0, (0.0, 0.0, 0.0), color_hex="#A4B8FF")
        ctx.add_area("MoonFill", (4.5, -5.5, 1.5), 5.0, 14.0, (0.0, 0.0, 0.0), color_hex="#7A94CC")
        ctx.add_point("LanternLamp", (1.25, -0.55, 0.30), energy=115.0, radius=0.65, color_hex="#FFB74A")
    else:
        ctx.add_area("TintKey", (-4.6, -6.0, 6.0), 3.4, 175.0, (0.0, 0.0, 0.0))
        ctx.add_area("TintFill", (4.8, -5.5, 1.5), 5.0, 22.0, (0.0, 0.0, 0.0))
        ctx.add_point("TintLamp", (1.15, -0.50, 0.15), energy=50.0, radius=0.55)

    # 8. Veil steam off the bath surface
    add_steam_veil(ctx)

    cb.render_scene(ctx)


if __name__ == "__main__":
    build_onsen()
