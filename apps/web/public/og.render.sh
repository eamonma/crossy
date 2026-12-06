#!/usr/bin/env bash
# Regenerate the social preview PNG: the share card render with the type set on it.
#
#   python3 og.py        # code -> og.svg (the type as a matte, black on white)
#   ./og.render.sh       # og.svg over the render -> og.png (exactly 1200x630, opaque)
#
# The art is the committed render docs/design/logo/app-icon/crosstopher/share-card.png
# (Blender; share-card.sh beside it reproduces it). This script needs no GPU.
#
# The only rasterizer on this machine is macOS `qlmanage`. It mis-scales a
# non-square viewBox vertically, but renders a SQUARE viewBox 1:1, so og.py emits
# a 1200x1200 square with the 1200x630 type in the top band. `-s 1200` gives a
# 1200x1200 PNG; we crop the top 1200x630, read its darkness as the type's
# coverage and paint ink through it over the render. No
# resampling, so the type stays crisp.
#
# Requires macOS `qlmanage` and `python3` + Pillow.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
art="$here/../../../docs/design/logo/app-icon/crosstopher/share-card.png"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

python3 "$here/og.py"
qlmanage -t -s 1200 -o "$tmp" "$here/og.svg" >/dev/null 2>&1

python3 - "$tmp/og.svg.png" "$art" "$here/og.png" <<'PY'
import sys
from PIL import Image

src, art, dst = sys.argv[1], sys.argv[2], sys.argv[3]
W, H = 1200, 630
CANVAS = 1200

INK = (0x1D, 0x1B, 0x18)  # the type's ink

card = Image.open(art).convert("RGB")
assert card.size == (W, H), f"share card render is {card.size}, want {(W, H)}"
im = Image.open(src).convert("L")
if im.size != (CANVAS, CANVAS):
    im = im.resize((CANVAS, CANVAS), Image.LANCZOS)
# The matte is black type on white: its darkness is the type's coverage.
cover = im.crop((0, 0, W, H)).point(lambda v: 255 - v)
flat = Image.composite(Image.new("RGB", (W, H), INK), card, cover)  # opaque, no alpha
flat.save(dst, optimize=True)
print(f"wrote og.png  {flat.size}  mode={flat.mode}")
PY
echo "done"
