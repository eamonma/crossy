"""Left half is four portraits in reading order. Right half is the full board."""
from pathlib import Path
import sys
from PIL import Image, ImageEnhance

src, out, kiln = map(Path, sys.argv[1:])
resample = Image.Resampling.LANCZOS


def layer(name):
    # The kiln stills are 1.6 cells wide, centred on a single square.
    with Image.open(kiln / f"{name}.webp") as image:
        return image.convert("RGBA").resize((512, 512), resample).crop((96, 96, 416, 416))


bisque = layer("bisque")
shade = layer("shade")
shade.putalpha(ImageEnhance.Brightness(shade.getchannel("A")).enhance(.75))
sheen = layer("sheen")


def glazed(colour):
    tile = Image.new("RGBA", bisque.size, colour)
    tile.alpha_composite(shade)
    tile.alpha_composite(sheen)
    tile.putalpha(bisque.getchannel("A"))
    return tile


def board(centre):
    grid = Image.new("RGBA", (960, 960), "#121118")
    tiles = [bisque, glazed("#3BC7B4"), bisque,
             glazed("#FF7A50"), centre, bisque,
             bisque, glazed("#E0A93E"), bisque]
    for i, tile in enumerate(tiles):
        grid.alpha_composite(tile, (320*(i % 3), 320*(i // 3)))
    return grid


def arrival(animal):
    # Hold the second square in the middle row at full light for the figure.
    # Leave the other five columns to the right for live title type.
    ground = Image.new("RGBA", bisque.size, "#121118")
    dim = Image.blend(Image.alpha_composite(ground, bisque), ground, .78)
    banner = Image.new("RGBA", (2240, 960), "#121118")
    for y in range(3):
        for x in range(7):
            if (x, y) != (1, 1):
                banner.paste(dim, (320*x, 320*y))
    with Image.open(src / f"{animal}-arrival.png") as image:
        banner.alpha_composite(image.convert("RGBA").resize(bisque.size, resample), (320, 320))
    return banner


def save(image, name):
    path = out / f"{name}.webp"
    image.save(path, quality=94, method=6, alpha_quality=100)
    with Image.open(path) as check:
        check.load()
        assert check.size == image.size
    print(path, path.stat().st_size)
    return path.stat().st_size


total = 0
animals = ("hedgehog", "greyhound", "cat", "bird")
for animal in animals:
    atlas = Image.new("RGBA", (1920, 960))
    for i, view in enumerate(("bisque", "teal", "poppy", "ochre", "board")):
        size = 320 if i == 4 else 480
        at = (960, 0) if i == 4 else (480*(i % 2), 480*(i // 2))
        with Image.open(src / f"{animal}-{view}.png") as image:
            crop = image.convert("RGBA").resize((size, size), resample)
            atlas.paste(board(crop) if view == "board" else crop, at)
    total += save(atlas, animal)
    total += save(arrival(animal), f"{animal}-arrival")
if total >= 2_000_000:
    raise SystemExit(f"Over budget at {total} bytes")
