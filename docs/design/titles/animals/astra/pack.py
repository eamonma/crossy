"""Left half is four portraits in reading order. Right half is the full board."""
from pathlib import Path
import sys
from PIL import Image

src, out = map(Path, sys.argv[1:])
animals = ("hedgehog", "greyhound", "cat", "bird")
for animal in animals:
    atlas = Image.new("RGBA", (1920, 960))
    for i, view in enumerate(("bisque", "teal", "poppy", "ochre", "board")):
        size = 960 if i == 4 else 480
        at = (960, 0) if i == 4 else (480*(i % 2), 480*(i // 2))
        with Image.open(src / f"{animal}-{view}.png") as image:
            atlas.paste(image.convert("RGBA").resize((size, size), Image.Resampling.LANCZOS), at)
    path = out / f"{animal}.webp"
    atlas.save(path, quality=94, method=6, alpha_quality=100)
    with Image.open(path) as check:
        check.load()
        assert check.size == atlas.size
    print(path, path.stat().st_size)
total = sum((out / f"{name}.webp").stat().st_size for name in animals)
if total >= 2_000_000:
    raise SystemExit(f"Over budget at {total} bytes")
