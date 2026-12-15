#!/usr/bin/env python3
"""Lay the invite render on its ground: the plate scripts/og-generate.ts reads.

  python3 plate.py RAW GROUND OUT

RAW is render.sh's raw/pulled.png (straight alpha over the shadow catcher). It is composited onto
GROUND (a hex colour) in linear light, so the wall's shadows read as they do in Blender, and written
as OUT, an opaque 1200x630 PNG. Needs numpy and Pillow.
"""
import sys

import numpy as np
from PIL import Image

RAW, GROUND, OUT = sys.argv[1:4]
W, H = 1200, 630

tolin = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
tosrgb = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.clip(c, 0, 1) ** (1 / 2.4) - 0.055)

fg = np.asarray(Image.open(RAW).convert("RGBA")).astype(float) / 255
g = np.array([int(GROUND.lstrip("#")[i:i + 2], 16) for i in (0, 2, 4)], float) / 255
comp = tolin(fg[..., :3]) * fg[..., 3:] + tolin(g) * (1 - fg[..., 3:])
im = Image.fromarray((tosrgb(np.clip(comp, 0, 1)) * 255 + 0.5).astype(np.uint8))
if im.size != (W, H):
    im = im.resize((W, H), Image.LANCZOS)
im.save(OUT, optimize=True)
print("wrote", OUT, im.size)
