#!/usr/bin/env bash
# Render the web share card's art: Crosstopher at 1200x630, light, no type.
#
# The icon's crop widened. He and the gold cursor sit at the left with a row of bone above and below;
# the grid ends at the gold, and the page beyond (#E4E0D6, a touch lighter than the grout) is the clean
# space the type goes on. apps/web/public/og.render.sh sets the type over this render to make og.png.
#
#   BLENDER   Blender 5.3 command (default `blender`; on the render box, `flatpak run org.blender.Blender`)
#   SAMPLES   Cycles samples (default 512)
#   OUT       output file (default: share-card.png beside this script, the committed source)
#
# Requires Blender 5.3 with an OptiX-capable GPU, and python3 with numpy + Pillow.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
out="${OUT:-$here/share-card.png}"
read -r -a blender <<<"${BLENDER:-blender}"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
page="#E4E0D6"

# His look, exactly the icon's (render.sh), without its crop.
look=(rb=0.07 rc=0.17 c=0.3 a=0.66 b=0.66 roll=-4 cell_gap=0.045 cell_jit=3 seed=5
  eye_r=0.22 eye_gap=0.54 eye_x=0.1 eye_z=0.16 look=5 pupil_r=0.74 hl_r=0.3
  ink=#17161A ink_rough=0.2 sw_w=0.1 sw_w2=0.08 gold_refl=0.5 crown=0.05 soft_hi=0.1 soft_hi2=14
  sw_gap=0.1 gold_emit=0.95 pin_e=7)
# The card: a long lens from slightly below, the grid from three columns left of him to the gold,
# the lights pushed out to cover it. Rendered at the brand scenes' tessellation and wall.
card=(lens=135 cam_el=-6 cam_az=5 gold_cells=1,0 cur_gx=-0.4 lscale=1.5 frame=4.75 aim_x=1.55 aim_z=0.12
  grid=-3,1,-3,3 cell_N=72 wall_size=200)

"${blender[@]}" -b --factory-startup --python-exit-code 1 -P "$here/scene.py" -- \
  --mode light --out "$tmp/raw.png" --samples "${SAMPLES:-512}" --w 1200 --h 630 \
  --set "${look[@]}" "${card[@]}" "ground=$page" >"$tmp/log" 2>&1 ||
  {
    tail -20 "$tmp/log"
    exit 1
  }

# Lay the render (straight alpha over a shadow catcher) on the page colour in linear light: opaque RGB.
python3 - "$tmp/raw.png" "$out" "$page" <<'PY'
import sys
import numpy as np
from PIL import Image

raw, out, page = sys.argv[1:4]
rgb = np.array([int(page.lstrip("#")[i:i + 2], 16) for i in (0, 2, 4)], float) / 255
tolin = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
tosrgb = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.clip(c, 0, 1) ** (1 / 2.4) - 0.055)
fg = np.asarray(Image.open(raw).convert("RGBA")).astype(float) / 255
comp = tolin(fg[..., :3]) * fg[..., 3:] + tolin(rgb) * (1 - fg[..., 3:])
Image.fromarray((tosrgb(np.clip(comp, 0, 1)) * 255 + 0.5).astype(np.uint8)).save(out)
print("wrote", out)
PY
