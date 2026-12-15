#!/usr/bin/env python3
"""Lay a Front row render on the TV's ground, ease its edges into it, and check they land.

  python3 post.py RAW GROUND OUT.webp

RAW is straight alpha (the world is transparent past the floor's horizon). It is composited onto
GROUND in linear light, then every edge is eased into GROUND, so on the TV he stands in the
screen's own night with no picture's edge around him. Written as lossless WebP: lossy YUV rounding
moves the ground a level, which shows as an edge on the TV.

The check reads the written file back: its outermost pixel ring must be GROUND exactly, and it
prints how far the band inside the ring strays from GROUND. Exits 1 if the ring misses. Needs
numpy and Pillow.
"""
import sys

import numpy as np
from PIL import Image

RAW, GROUND, OUT = sys.argv[1:4]

tolin = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
tosrgb = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.clip(c, 0, 1) ** (1 / 2.4) - 0.055)

ground8 = np.array([int(GROUND.lstrip("#")[i:i + 2], 16) for i in (0, 2, 4)])
fg = np.asarray(Image.open(RAW).convert("RGBA")).astype(float) / 255
g = tolin(ground8.astype(float) / 255)
comp = tolin(fg[..., :3]) * fg[..., 3:] + g * (1 - fg[..., 3:])

# Ease each edge into the ground over a band: wide everywhere, widest at the top (the floor's far
# edge) and the right (toward the board, where its light pools). In fractions of the frame, so
# every size fades alike.
h, w = comp.shape[:2]
y = np.linspace(0, 1, h)[:, None]
x = np.linspace(0, 1, w)[None, :]
ease = lambda t: np.clip(t, 0, 1) ** 2 * (3 - 2 * np.clip(t, 0, 1))
k = ease(y / 0.3) * ease((1 - y) / 0.22) * ease(x / 0.22) * ease((1 - x) / 0.28)
comp = comp * k[..., None] + g * (1 - k[..., None])

im = Image.fromarray((tosrgb(np.clip(comp, 0, 1)) * 255 + 0.5).astype(np.uint8))
im.save(OUT, lossless=True, method=6)

back = np.asarray(Image.open(OUT).convert("RGB")).astype(int)
ring = np.concatenate([back[0], back[-1], back[:, 0], back[:, -1]])
off = np.abs(ring - ground8).max()
band = max(2, round(min(h, w) * 0.02))
edge = np.ones((h, w), bool)
edge[band:-band, band:-band] = False
stray = np.abs(back[edge] - ground8).max()
print(f"wrote {OUT} {im.size}: ring off ground by {off}, outer {band} px band by at most {stray}")
if off != 0:
    sys.exit(f"{OUT}: the edge does not land on {GROUND}")
