#!/usr/bin/env bash
# Render Crosstopher's expressions sheet (sheets/emotions.jpg): every expr=NAME in the icon's scene, eyes only,
# in the first round's pose (standing on the gold ground, the original eye size and glaze).
#
#   BLENDER   Blender 5.3 command (default `blender`; on the render box, `flatpak run org.blender.Blender`)
#   OUT       output folder (required): one NAME.png per expression and emotions.png, the 5x3 sheet
#   NAMES     expressions to render (default: all 15)
#   PX, SAMPLES   render size and Cycles samples (default 512 and 160, as the archived sheet)
#   FONT      label font file for the sheet (the archived sheet used Liberation Sans Bold)
#
# Requires Blender 5.3 with an OptiX-capable GPU, python3 with numpy + Pillow, and ImageMagick for the sheet.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
src="$here/../logo/app-icon/crosstopher"
if [ -z "${OUT:-}" ]; then
  echo "emotions.sh: set OUT to an output folder" >&2
  exit 2
fi
mkdir -p "$OUT"
read -r -a blender <<<"${BLENDER:-blender}"
names=${NAMES:-watching curious surprised delighted wink smug sleepy asleep side-eye thinking worried focused starstruck shy eye-roll}
gold="#D9A43A"
# The first round's pose: standing on the floor, turned 20 degrees, leaning 4 toward what he watches.
pose=(a=0.62 b=0.62 c=0.26 floor=1 wall=0 yaw=-20 roll=4 cam_el=12 frame=2.15 aim_z=-0.03)

for n in $names; do
  lean=()
  case $n in asleep | sleepy | focused) lean=(roll=0) ;; esac # these read better upright
  "${blender[@]}" -b --factory-startup --python-exit-code 1 -P "$src/scene.py" -- \
    --mode light --out "$OUT/raw-$n.png" --samples "${SAMPLES:-160}" --px "${PX:-512}" \
    --set "${pose[@]}" "expr=$n" ${lean[@]+"${lean[@]}"} "ground=$gold" >"$OUT/$n.log" 2>&1 ||
    {
      tail -20 "$OUT/$n.log"
      exit 1
    }
  python3 "$src/comp.py" "$OUT/raw-$n.png" "$OUT/$n.png" "$gold"
  rm -f "$OUT/raw-$n.png" "$OUT/$n.log"
  echo "$OUT/$n.png"
done

args=()
for n in $names; do args+=(-label "$n" "$OUT/$n.png"); done
magick montage "${args[@]}" -tile 5x -geometry 384x384+10+10 -background "#8A8A8A" -fill "#111" \
  ${FONT:+-font "$FONT"} -pointsize 22 -depth 8 -type TrueColor "PNG24:$OUT/emotions.png"
echo "$OUT/emotions.png"
