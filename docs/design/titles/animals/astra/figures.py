"""Model in the board plane. A unit is one cell, z=0 is the crown of the tile."""
import math
import bpy
from mathutils import Vector

clay = None
ink = None
bone = None
parts = []


def finish(obj, mat):
    obj.data.materials.append(mat or clay)
    for face in obj.data.polygons:
        face.use_smooth = True
    parts.append(obj)
    return obj


def oval(name, at, radii, angle=0, mat=None):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=32, location=at)
    obj = bpy.context.object
    obj.name = name
    obj.scale = radii
    obj.rotation_euler.z = math.radians(angle)
    return finish(obj, mat)


def nose(x, y, r):
    # Seat the ink on the actual polished surface, including the tapered snouts.
    graph = bpy.context.evaluated_depsgraph_get()
    hit, position, *_ = bpy.context.scene.ray_cast(
        graph, Vector((x, y, 1)), Vector((0, 0, -1)))
    if not hit:
        raise ValueError(f"Ink missed clay at {x}, {y}")
    z = position.z + .08*r
    oval("Nose", (x, y, z), (r, r, .68*r), mat=ink)


def sweep(name, *ribs, mat=None):
    """Rounded strokes. Each rib gives centre, half breadth and half depth."""
    n = 16
    verts, faces = [], []
    for i, (x, y, z, w, h) in enumerate(ribs):
        a, b = ribs[max(i-1, 0)], ribs[min(i+1, len(ribs)-1)]
        theta = math.atan2(b[1]-a[1], b[0]-a[0])
        for j in range(n):
            t = math.tau*j/n
            d = w*math.cos(t)
            verts.append((x-d*math.sin(theta), y+d*math.cos(theta), z+h*math.sin(t)))
            if i:
                k, l = i*n+j, i*n+(j+1)%n
                faces.append((k-n, l-n, l, k))
    faces.extend([tuple(reversed(range(n))), tuple(range(len(verts)-n, len(verts)))])
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    mod = obj.modifiers.new("Polish", "SUBSURF")
    mod.levels = 2
    mod.render_levels = 3
    finish(obj, mat)


def hedgehog():
    # A single scalloped mantle, with the face tucked back into its return.
    shell = oval("Mantle", (-.018, .018, .145), (.365, .365, .16))
    for v in shell.data.vertices:
        x, y, z = v.co
        a = math.atan2(y, x)
        ridge = .5 + .5*math.cos(12*a + 1.9*z)
        strength = min(1, max(0, .65 + y - x))
        scale = 1 + strength*(.115*ridge - .035)*(1-z*z)
        v.co.x *= scale
        v.co.y *= scale
        v.co.z += strength*.12*ridge*(1-z*z)*max(z, 0)
    shell.data.update()
    sweep("Curl", (-.26,.14,.19,.035,.035), (-.04,.22,.21,.15,.11),
          (.23,.17,.19,.18,.14), (.29,-.09,.17,.145,.14),
          (.14,-.255,.17,.12,.115), (-.01,-.285,.18,.04,.05))
    oval("Ear", (.215,.054,.307), (.066,.084,.035), -28)
    nose(-.006,-.281,.041)


def greyhound():
    # Two long diagonals under a tucked waist. Far paws are lower in the clay.
    sweep("Whip tail", (-.17,-.01,.12,.047,.05), (-.31,.03,.12,.034,.04),
          (-.38,.225,.12,.019,.02), (-.445,.22,.11,.008,.009))
    sweep("Far hock", (-.14,.00,.08,.076,.08), (-.12,-.135,.06,.058,.06),
          (-.25,-.17,.05,.036,.05), (-.32,-.32,.035,.022,.036))
    sweep("Far paw", (.085,.08,.08,.07,.08), (.13,-.1,.055,.045,.06),
          (.28,-.085,.044,.032,.045), (.35,-.12,.037,.022,.04))
    sweep("Deep chest", (-.285,-.045,.11,.052,.06), (-.205,-.045,.12,.16,.145),
          (-.065,.03,.13,.075,.11), (.095,.025,.135,.21,.17),
          (.16,.14,.135,.13,.14), (.185,.284,.14,.072,.08))
    sweep("Drive", (-.16,.015,.165,.086,.075), (-.18,-.1,.16,.12,.095),
          (-.33,-.14,.105,.049,.06), (-.36,-.245,.072,.033,.05),
          (-.43,-.29,.052,.027,.04))
    sweep("Reach", (.075,.06,.16,.095,.085), (.115,-.09,.15,.075,.07),
          (.265,-.015,.115,.04,.05), (.39,.024,.09,.039,.048),
          (.43,-.015,.085,.019,.026))
    sweep("Long nose", (.08,.26,.15,.055,.06), (.175,.265,.16,.14,.12),
          (.275,.25,.15,.10,.1), (.315,.208,.15,.053,.065),
          (.425,.20,.155,.045,.048))
    sweep("Flying ear", (.17,.27,.218,.06,.054), (.09,.305,.215,.09,.056),
          (-.012,.27,.195,.052,.035), (-.103,.32,.18,.012,.015))
    nose(.405,.201,.033)


def cat():
    sweep("Question mark", (-.15,-.245,.095,.065,.08), (-.38,-.26,.09,.068,.075),
          (-.385,-.045,.09,.05,.06), (-.34,.014,.09,.046,.05),
          (-.292,-.045,.09,.03,.038))
    oval("Haunch", (-.112,-.103,.12), (.18,.245,.145), -15)
    oval("Paw", (-.028,-.302,.075), (.123,.059,.078))
    # Cock the head toward the falling cup, pivoting both ears with the cheeks.
    from mathutils import Matrix
    head_start = len(parts)
    pivot = Vector((-.07, .162, .18))
    nod = Matrix.Translation(pivot) @ Matrix.Rotation(math.radians(-14), 4, "Z") @ Matrix.Translation(-pivot)
    for x, sign in [(-.195,-1), (.043,1)]:
        sweep("Ear", (x,.213,.15,.103,.085), (x,.30,.16,.081,.071),
              (x+sign*.05,.408,.165,.012,.02))
    oval("Cheeks", (-.07,.162,.18), (.222,.172,.146), -9)
    bpy.context.view_layer.update()
    for piece in parts[head_start:]:
        piece.matrix_world = nod @ piece.matrix_world
    # A wheel-thrown cup, tipped so its hollow and its loop both face the lens.
    bpy.ops.mesh.primitive_torus_add(major_radius=.054, minor_radius=.017,
                                    location=(.193,-.303,.12))
    finish(bpy.context.object, bone)
    profile = [(.001,0), (.058,0), (.064,.016), (.066,.035), (.105,.07),
               (.124,.152), (.124,.168), (.11,.174), (.102,.166), (.095,.097),
               (.061,.059), (.001,.055)]
    verts, faces = [], []
    n = 48
    for i, (r, h) in enumerate(profile):
        for j in range(n):
            t = math.tau*j/n
            verts.append((r*math.cos(t), r*math.sin(t), h))
            if i:
                k, l = i*n+j, i*n+(j+1)%n
                faces.append((k-n, l-n, l, k))
    mesh = bpy.data.meshes.new("Cup")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    cup = bpy.data.objects.new("Cup", mesh)
    bpy.context.collection.objects.link(cup)
    cup.location = (.15,-.177,.058)
    cup.rotation_euler.y = math.radians(54)
    cup.modifiers.new("Lip", "SUBSURF").render_levels = 2
    finish(cup, bone)
    sweep("Nudge", (-.08,-.045,.182,.082,.094), (.066,-.141,.189,.062,.06),
          (.176,-.072,.165,.06,.06), (.191,-.039,.147,.035,.04))


def bird():
    # Tail up, bill down, two small feet drawn back under the breast.
    for x in [-.115,.015]:
        sweep("Foot", (x,-.084,.055,.045,.06), (x-.035,-.29,.046,.031,.05),
              (x+.05,-.32,.043,.038,.048), (x+.095,-.31,.035,.014,.027))
    sweep("Bow", (-.405,.36,.12,.032,.04), (-.32,.315,.125,.114,.104),
          (-.23,.155,.13,.079,.082), (-.188,.074,.14,.186,.155),
          (-.028,-.015,.143,.26,.20), (.104,.027,.14,.215,.165),
          (.169,.18,.145,.104,.1), (.253,.154,.145,.06,.08))
    oval("Crown", (.192,.135,.157), (.146,.145,.137))
    sweep("Bill", (.26,.135,.15,.088,.08), (.343,.092,.145,.067,.064),
          (.446,-.019,.132,.009,.014), mat=ink)
    sweep("Folded wing", (.068,.023,.235,.05,.045), (-.052,-.024,.27,.164,.096),
          (-.25,.112,.245,.102,.071), (-.339,.245,.208,.012,.015))


def build(name, body, black, white):
    global clay, ink, bone
    clay, ink, bone = body, black, white
    parts.clear()
    {"hedgehog": hedgehog, "greyhound": greyhound, "cat": cat, "bird": bird}[name]()
    return list(parts)


def stand(pieces, bisque):
    """Tip the profile up, then fit the actual subdivided silhouette to the cell."""
    from mathutils import Matrix
    tilt = Matrix.Rotation(math.radians(24), 4, "X")
    # Bake the extra depth into mesh coordinates before tilting the whole group.
    graph = bpy.context.evaluated_depsgraph_get()
    for obj in pieces:
        obj.data.transform(Matrix.Diagonal((1, 1, 1.28, 1)) @ obj.matrix_world)
        obj.matrix_world = tilt
    graph.update()
    points = [tilt @ v.co for obj in pieces
              for v in obj.evaluated_get(graph).data.vertices]
    lo = Vector(tuple(min(v[i] for v in points) for i in range(3)))
    hi = Vector(tuple(max(v[i] for v in points) for i in range(3)))
    scale = .765 / max(hi.x-lo.x, hi.y-lo.y)
    offset = -(hi+lo)*(.5*scale)
    offset.z = .014 - scale*lo.z
    for obj in pieces:
        obj.scale = (scale,)*3
        obj.location = offset

    # A low unglazed foot under the weight-bearing part of the animal.
    contact = min(points, key=lambda v: v.z)*scale + offset
    x = max(-.30, min(.30, contact.x))
    y = max(-.31, min(.31, contact.y))
    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=.047, depth=.027,
                                       location=(x, y, .008))
    seat = bpy.context.object
    seat.scale = (1.22, .76, 1)
    finish(seat, bisque)
    pieces.append(seat)
    bpy.ops.mesh.primitive_torus_add(major_radius=.048, minor_radius=.016,
                                    location=(x, y, .009))
    foot = bpy.context.object
    foot.name = "Dry foot"
    foot.scale = (1.22, .76, 1)
    finish(foot, bisque)
    pieces.append(foot)
