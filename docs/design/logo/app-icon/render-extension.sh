#!/usr/bin/env bash
# Regenerate the browser extension's icons (apps/extension/public/icons).
#
# 16, 32 and 48 are the flat mark, asleep, drawn from generate.py's own geometry
# on a transparent ground. The browser gives one PNG to light and dark toolbars
# alike, so it is the moonlight version: on a dark bar the sliver of bone finds
# his top edge, where the plain mark's body sinks into the bar and leaves only
# the gold. On a light bar the sliver disappears and he reads as the plain mark.
#
# 128 is where his face shows, so it is the iOS icon's committed light render,
# never a redraw: the tile at 96 with 16 of clear space around it, which is how
# the Chrome Web Store asks for a 128.
#
# Requires `python3` + Pillow.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo="$(cd "$here/../../../.." && pwd)"

PYTHONDONTWRITEBYTECODE=1 python3 - "$here/.." "$repo" <<'PY'
import os
import sys

from PIL import Image, ImageDraw

logo, repo = sys.argv[1], sys.argv[2]
sys.path.insert(0, logo)
import generate as g

OUT = os.path.join(repo, "apps/extension/public/icons")
RENDER = os.path.join(
    repo, "apps/ios/Crossy/Crossy/Assets.xcassets/AppIcon.appiconset/light.png")
SS = 16             # supersampling, boxed down
TILE, STORE = 96, 128
TILE_RADIUS = 0.225  # of the tile's side, close to the corner iOS cuts


def polygon(cmds, k, dx, dy):
    """A baked path (M, L, C, Z) as points, its cubics flattened."""
    pts, cur = [], None
    for c, p in cmds:
        if c in "ML":
            cur = p[0]
            pts.append(cur)
        elif c == "C":
            for i in range(1, 17):
                t, u = i / 16, 1 - i / 16
                pts.append(tuple(u ** 3 * cur[j] + 3 * u * u * t * p[0][j]
                                 + 3 * u * t * t * p[1][j] + t ** 3 * p[2][j]
                                 for j in (0, 1)))
            cur = p[2]
    return [(x * k + dx, y * k + dy) for x, y in pts]


def flat(size):
    """The mark at `size`, its ink centred and filling the width."""
    n = size * SS
    shapes = g.asleep_shapes(True)
    x0, y0, x1, y1 = g.ink_bounds(shapes)
    k = n / max(x1 - x0, y1 - y0)
    dx, dy = n / 2 - (x0 + x1) / 2 * k, n / 2 - (y0 + y1) / 2 * k
    im = Image.new("RGBA", (n, n), (0, 0, 0, 0))
    draw = ImageDraw.Draw(im)
    for cmds, fill in shapes:
        draw.polygon(polygon(cmds, k, dx, dy), fill=fill)
    # Averaged with alpha premultiplied, so no edge darkens toward the empty ground.
    return im.convert("RGBa").resize((size, size), Image.BOX).convert("RGBA")


def store():
    tile = Image.open(RENDER).convert("RGB").resize((TILE, TILE), Image.LANCZOS)
    n = TILE * SS
    mask = Image.new("L", (n, n), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, n - 1, n - 1), TILE_RADIUS * n, fill=255)
    tile.putalpha(mask.resize((TILE, TILE), Image.BOX))
    im = Image.new("RGBA", (STORE, STORE), (0, 0, 0, 0))
    im.paste(tile, ((STORE - TILE) // 2,) * 2)
    return im


for size, im in [(16, flat(16)), (32, flat(32)), (48, flat(48)), (STORE, store())]:
    im.save(os.path.join(OUT, f"icon-{size}.png"), optimize=True)
    print(f"wrote icon-{size}.png")
PY
