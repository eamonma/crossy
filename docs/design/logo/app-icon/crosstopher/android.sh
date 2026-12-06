#!/usr/bin/env bash
# Render Crosstopher as the Android adaptive launcher icon's two raster layers, at every density.
#
# An adaptive icon is a 108dp background and a 108dp foreground that the launcher masks (circle, squircle,
# rounded square) to the inner 72dp and shifts against each other for parallax. Only the inner 66dp circle is
# guaranteed to show, so he sits inside it and the gold cell is cropped by the mask, as on iOS.
#
#   background  the grid and the gold, without him. His own cell is a plain bone cell (glow_cells=0,0 at
#               glow_e=0), so when parallax slides him off it a cell shows, never a hole.
#   foreground  him alone with his shadow, straight-alpha RGBA. The grid is a shadow catcher (layer=fg), so
#               the shadow is rendered, not derived, and lands on the background as a multiply. Two more
#               passes, him with the grid held out (his exact alpha) and the cells alone (where the gaps
#               are), let android.py clean the shadow before it downsamples.
#
# The look is the iOS icon's (render.sh `common`, minus its crop); only the camera and the grid differ.
# Each layer is rendered at 864 px (2x xxxhdpi) and downsampled to 108/162/216/324/432 px.
# The themed-icon layer (Android 13+) is the flat vector res/drawable/ic_launcher_monochrome.xml, not rendered.
#
#   BLENDER   Blender 5.3 command (default `blender`; on the render box, `flatpak run org.blender.Blender`)
#   SAMPLES   Cycles samples (default 512)
#   OUT       res folder (default: the app's src/main/res); writes mipmap-<density>/ic_launcher_{background,foreground}.png
#   EXTRA     more k=v scene args, applied last; requires OUT
#
# Requires Blender 5.3 with an OptiX-capable GPU, and python3 with numpy + Pillow.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [ -n "${EXTRA:-}" ] && [ -z "${OUT:-}" ]; then
  echo "android.sh: EXTRA changes the icon; set OUT to a scratch folder so the shipped PNGs stay put" >&2
  exit 2
fi
out="${OUT:-$here/../../../../../apps/android/app/src/main/res}"
read -r -a blender <<<"${BLENDER:-blender}"
read -r -a extra <<<"${EXTRA:-}"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
ground="#D6D2C8"

# The shipped look, verbatim from render.sh `common` without its crop keys (cam_el cam_az frame bx bz grid
# gold_cells cur_gx) and without the tint: keys (launchers have no tinted raster).
look=(rb=0.07 rc=0.17 c=0.3 a=0.66 b=0.66 roll=-4 cell_gap=0.045 cell_jit=3 seed=5
  eye_r=0.22 eye_gap=0.54 eye_x=0.1 eye_z=0.16 look=5 pupil_r=0.74 hl_r=0.3
  ink=#17161A ink_rough=0.2 sw_w=0.1 sw_w2=0.08 gold_refl=0.5 crown=0.05 soft_hi=0.1 soft_hi2=14
  sw_gap=0.1 gold_emit=0.95 pin_e=7)
# The adaptive crop: a longer lens and a wider frame so he fits the 66dp circle, a 7x7 grid so the 108dp
# canvas is cells to its edges, the gold to his right. His own cell is bone in both layers.
crop=(lens=100 cam_el=-14 cam_az=8 frame=4.1 aim_x=0.24 grid=-3,3,-3,3 gold_cells=1,0 cur_gx=-0.3
  glow_cells=0,0 glow_e=0)

render() { # layer file samples [scene args...]
  local layer=$1 file=$2 samples=$3
  shift 3
  "${blender[@]}" -b --factory-startup --python-exit-code 1 -P "$here/scene.py" -- \
    --mode light --out "$tmp/$file" --samples "$samples" --px 864 \
    --set "${look[@]}" "${crop[@]}" "layer=$layer" "$@" ${extra[@]+"${extra[@]}"} "ground=$ground" >"$tmp/$file.log" 2>&1 ||
    {
      tail -20 "$tmp/$file.log"
      exit 1
    }
}

n="${SAMPLES:-512}"
render bg bg.png "$n"
render fg fg.png "$n"
render hold hold.png "$n"
render bg cells.png 16 wall=0 # the cells alone, a mask of where the grout gaps are
python3 "$here/comp.py" "$tmp/bg.png" "$tmp/background.png" "$ground"
python3 "$here/android.py" "$tmp/cells.png" "$tmp/fg.png" "$tmp/hold.png" "$tmp/background.png" "$out"
