#!/usr/bin/env python3
"""A made-up puzzle with a maker's own pictures, for the debug lab and the tests: dusk on the board while it is solved, and
the moon coming up once it is. Writes fixtures/boards/moonrise{.json,-board.png,.gif}. Needs Pillow.

    python3 apps/android/scripts/moonrise.py
"""
import hashlib
import json
from pathlib import Path

from PIL import Image, ImageDraw

FOLDER = Path(__file__).resolve().parent.parent / "fixtures" / "boards"
SIDE, FRAMES, FINE = 360, 30, 2
SKY = ["#17204f", "#1d2759", "#242f63", "#2e386d", "#3a4277", "#4b4d80", "#615a88", "#7b688c"]
HILLS = [(0.2, 0.7, "#1a2450"), (0.85, 0.76, "#121a40"), (0.45, 0.84, "#0a1030")]


def draw(t: float) -> Image.Image:
    """`t` is how far up the moon is, 0 to 1."""
    size = SIDE * FINE
    image = Image.new("RGB", (size, size))
    pen = ImageDraw.Draw(image)

    def disc(x, y, r, color):
        pen.ellipse([(x - r) * size, (y - r) * size, (x + r) * size, (y + r) * size], fill=color)

    for band, color in enumerate(SKY):
        pen.rectangle([0, band / 8 * size, size, (band + 1) / 8 * size], fill=color)
    for star in range(40):
        disc((star * 37 + 11) % 100 / 100, (star * 53 + 29) % 60 / 100, 0.003, "#fff6d8")
    y = 0.86 - 0.58 * t
    disc(0.66, y, 0.165, "#6d6a86")
    disc(0.66, y, 0.12, "#f6e7b8")
    for x, top, color in HILLS:
        pen.ellipse([(x - 0.8) * size, top * size, (x + 0.8) * size, (top + 1) * size], fill=color)
    return image.resize((SIDE, SIDE), Image.LANCZOS)


def layer(file: Path, alt: str) -> dict:
    frame = {"x": -0.2, "y": -0.2, "w": 15.4, "h": 15.4}
    return {"picture": hashlib.sha256(file.read_bytes()).hexdigest(), "alt": alt, "frame": frame}


frames = [draw(1 - (1 - i / (FRAMES - 1)) ** 2) for i in range(FRAMES)]
board, film = FOLDER / "moonrise-board.png", FOLDER / "moonrise.gif"
frames[0].quantize(64).save(board, optimize=True)
palette = frames[-1].quantize(64)
flat = [frame.quantize(palette=palette, dither=Image.Dither.NONE) for frame in frames]
# It says to repeat for ever, as these files do.
flat[0].save(film, save_all=True, append_images=flat[1:], duration=80, loop=0, optimize=False)
told = json.loads((FOLDER / "current.json").read_text())
told["puzzle"]["art"] = [layer(board, "Dusk over the hills")]
told["ending"] = {"art": [layer(film, "The moon comes up over the hills")]}
(FOLDER / "moonrise.json").write_text(json.dumps(told, separators=(",", ":"), ensure_ascii=False) + "\n")
