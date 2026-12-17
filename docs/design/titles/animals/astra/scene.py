"""Render four material studies and a three-square-wide board for each animal."""
from pathlib import Path
import sys

import bpy

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).parent))
import figures
import kiln

work, samples = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
prefs.compute_device_type = "OPTIX"
prefs.get_devices()
for device in prefs.devices:
    device.use = device.type == "OPTIX"
if not any(d.use for d in prefs.devices):
    raise RuntimeError("OptiX GPU unavailable")
scene.cycles.device = "GPU"
scene.cycles.samples = int(samples)
scene.cycles.use_denoising = True
scene.cycles.denoiser = "OPENIMAGEDENOISE"
scene.render.film_transparent = True
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.render.image_settings.color_depth = "16"
scene.view_settings.view_transform = "Standard"
scene.view_settings.look = "None"

camera = bpy.data.cameras.new("Overhead")
camera.type = "ORTHO"
scene.camera = bpy.data.objects.new("Overhead", camera)
scene.collection.objects.link(scene.camera)
scene.camera.location = (0, 0, 5)
kiln.world()
kiln.key()

# RevealLab uses the dark roster variants for both phones and TV.
finishes = {
    "bisque": kiln.material("bisque"),
    "teal": kiln.material("teal", "#3BC7B4"),
    "poppy": kiln.material("poppy", "#FF7A50"),
    "ochre": kiln.material("ochre", "#E0A93E"),
}
bone = kiln.material("bone", "#EDEAE2")
ink = kiln.material("ink", "#17161A")
tile = kiln.tile_mesh()
tile.data.materials.append(bone)
tile.location.z = -kiln.T - kiln.CROWN
tiles = [tile]
for y, row in enumerate([".t.", "pX.", ".o."]):
    for x, cell in enumerate(row):
        if cell == "X":
            continue
        neighbour = tile.copy()
        scene.collection.objects.link(neighbour)
        neighbour.location.x, neighbour.location.y = x-1, 1-y
        neighbour.material_slots[0].link = "OBJECT"
        neighbour.material_slots[0].material = {
            ".": bone, "t": finishes["teal"], "p": finishes["poppy"], "o": finishes["ochre"]
        }[cell]
        tiles.append(neighbour)


def still(name, span, pixels):
    camera.ortho_scale = span
    scene.render.resolution_x = scene.render.resolution_y = pixels
    scene.render.filepath = str(Path(work) / (name + ".png"))
    bpy.ops.render.render(write_still=True)


for animal, colour in [("hedgehog", "ochre"), ("greyhound", "teal"),
                       ("cat", "poppy"), ("bird", "ochre")]:
    for item in tiles:
        item.hide_render = True
    pieces = figures.build(animal, finishes["bisque"], ink, bone)
    body = [ob for ob in pieces if ob.data.materials[0] == finishes["bisque"]]
    for name, material in finishes.items():
        for ob in body:
            ob.data.materials[0] = material
        still(f"{animal}-{name}", 1.04, 640)
    for item in tiles:
        item.hide_render = False
    for ob in body + [tile]:
        ob.data.materials[0] = finishes[colour]
    still(f"{animal}-board", 3, 1200)
    for ob in pieces:
        bpy.data.objects.remove(ob, do_unlink=True)
