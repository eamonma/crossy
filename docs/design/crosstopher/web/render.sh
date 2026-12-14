#!/usr/bin/env bash
# Render the web plates: the stub's Still set and the board tile, light and dark (README.md here).
# On boats, from a copy of the repo:  OUT=~/blender-work/crossy-web/out bash docs/design/crosstopher/web/render.sh
# Then post.sh splits and encodes them. About 14 renders, a few minutes on the RTX 3090.
source "$(dirname "$0")/common.sh"
rm -f "$args"
nogold=(cam_el=-18 cam_az=10 frame=3.1 bx=-0.6 bz=-0.08 gold_cells=)
gone="-2,-2;-1,-2;0,-2;1,-2;2,-2;-2,-1;-1,-1;0,-1;1,-1;2,-1;-2,0;-1,0;2,0;-2,1;-1,1;0,1;1,1;2,1;-2,2;-1,2;0,2;1,2;2,2"

# 1. The rooms, him hidden (1152x900): lit, the lamp flaring, and no cell next door at all.
plate L_bg_on light "#D6D2C8" "${stub[@]}"
plate L_bg_bright light "#D6D2C8" "${stub[@]}" pin_e=14 gold_emit=1.5 lamp_e=60 lamp_y=-0.8 lamp_r=0.8 lamp_z=-0.4
plate L_bg_gone light "#D6D2C8" "${nogold[@]}" "cells=$gone"
plate D_bg_on dark "#0B0A10" "${stub[@]}"
plate D_bg_bright dark "#0B0A10" "${stub[@]}" pin_e=7 gold_emit=2.4 lamp_e=300
plate D_bg_gone dark "#0B0A10" "${nogold[@]}" "cells=$gone"

# 2. Him at rest, alone: beside the gold, and beside no cell.
him L_him light "${stub[@]}"
him D_him dark "${stub[@]}"
him L_him_gone light "${nogold[@]}" "cells=$gone"
him D_him_gone dark "${nogold[@]}" "cells=$gone"

# 3. The board tile: him alone, square on, on nothing (384x384, straight alpha).
W=384; H=384
tile=(wall=0 cam_el=0 cam_az=0 roll=0 bx=0 bz=0 frame=1.56)
for m in light dark; do
  extra=(); [ $m = dark ] && extra=("${dark_only[@]}")
  "${BL[@]}" -b --factory-startup --python-exit-code 1 -P "$src/scene.py" -- --mode $m --out "$out/tile_$m.png" \
    --samples "$S" --w $W --h $H --set "${look[@]}" "${extra[@]}" "${tile[@]}" eyes=0 >"$out/raw/tile_$m.log" 2>&1 ||
    { tail -20 "$out/raw/tile_$m.log"; exit 1; }
  echo "tile_$m $m ${look[*]} ${extra[*]} ${tile[*]} eyes=0 --w $W --h $H --samples $S (straight alpha)" >>"$args"
done
ls "$out"/*.png | wc -l
