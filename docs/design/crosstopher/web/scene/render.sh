#!/usr/bin/env bash
# Crosstopher on the web's signed-out pages (the "Scene" direction): the shipped icon's scene seen
# from one camera position through two windows, a tall one for the left half of a wide window and
# a wide one for the top of a phone. His body never turns; only his eyes would move, and these
# renders bake them in the `watching` expression. post.py turns the output into the web's WebP set
# and manifest.json.
#
# Per crop and per theme (light, dark):
#   on, gone           the stills the pages ship: him with his eyes, beside the gold cell (on) or
#                      beside no cell at all (gone, the room that won't open)
#   plate, plate_gone  the same two with eyes=0: him baked into the room, his eyes left for the live
#                      component (apps/web/src/crosstopher) to draw. A plate set in its format.
#
#   BLENDER   Blender 5.3 command (default `blender`; on the render box, `flatpak run org.blender.Blender`)
#   SAMPLES   Cycles samples (default 200)
#   OUT       output folder (required): OUT/raw/*.png, OUT/ARGS.txt
#   ONLY      render only names matching this pattern (e.g. ONLY='tall-light-on'), for a check
#   SCALE     divide every size by this (e.g. SCALE=4 for a quick framing check)
#
# Requires Blender 5.3 with an OptiX-capable GPU.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
scene="$here/../../../logo/app-icon/crosstopher/scene.py"
out="${OUT:?set OUT to a scratch folder}"
read -r -a blender <<<"${BLENDER:-blender}"
S=${SAMPLES:-200}
K=${SCALE:-1}
mkdir -p "$out/raw"

# His look: exactly the shipped icon's (logo/app-icon/crosstopher/render.sh), without its crop.
look=(rb=0.07 rc=0.17 c=0.3 a=0.66 b=0.66 roll=-4 cell_gap=0.045 cell_jit=3 seed=5
  eye_r=0.22 eye_gap=0.54 eye_x=0.1 eye_z=0.16 look=5 pupil_r=0.74 hl_r=0.3
  ink=#17161A ink_rough=0.2 sw_w=0.1 sw_w2=0.08 gold_refl=0.5 crown=0.05 soft_hi=0.1 soft_hi2=14
  sw_gap=0.1 gold_emit=0.95 pin_e=7)
# Lights off by moonlight: exactly render.sh's dark_only.
dark_only=(key_e=300 key_col=#A9B8FF fill_e=10 bounce_on=0 diff_world=0.06 eye_emit=1.8 env_warm=0.2
  gold_emit=1.4 pin_e=3 cell_col=#B4B8C6 lamp_e=100 lamp_y=-0.8 lamp_r=0.8 lamp_z=-0.4)

# Where he stands, the same for every crop: left of the camera's aim, leaning as the icon leans.
pose=(bx=-0.6 bz=-0.08)
# The two windows. Both keep the camera where the prototype's stub camera stood (lens 85, frame 3.1,
# from below and a little right): scene.py puts the camera frame/2 * lens/18 from its aim, so the tall
# crop narrows the frame and lengthens the lens by the same factor (3.1 / 2.1) to stay at that
# distance, and moves the aim along the image's horizontal axis (cos 10, sin 10) to centre on him
# and the gold's near edge.
#   wide: 2048x1600, the whole stub frame. Him, the gold beside him, bone all round.
#   tall: 2000x2500, a 2.1 wide window on it. Him large, the gold a full-height column at the edge.
wide=(lens=85 frame=3.1 cam_el=-18 cam_az=10 aim_x=0 aim_y=0 aim_z=0)
tall=(lens=125.476 frame=2.1 cam_el=-18 cam_az=10 aim_x=-0.3644 aim_y=-0.0643 aim_z=0)
declare -A size=([wide]="2048 1600" [tall]="2000 2500")
# The two states of the cell beside him.
on=(grid=-2,2,-2,2 gold_cells=1,0 cur_gx=-0.5)
gone=(gold_cells= "cells=-2,-2;-1,-2;0,-2;1,-2;2,-2;-2,-1;-1,-1;0,-1;1,-1;2,-1;-2,0;-1,0;2,0;-2,1;-1,1;0,1;1,1;2,1;-2,2;-1,2;0,2;1,2;2,2")

ground() { [ "$1" = dark ] && echo "#0B0A10" || echo "#D6D2C8"; }

# render NAME CROP MODE ARGS...   ->  OUT/raw/NAME.png (straight alpha; post.py composites)
render() {
  local name=$1 crop=$2 mode=$3
  shift 3
  if [ -n "${ONLY:-}" ] && [[ "$name" != $ONLY ]]; then return; fi
  local w h
  read -r w h <<<"${size[$crop]}"
  w=$((w / K)) h=$((h / K))
  local -n cam=$crop
  local extra=()
  [ "$mode" = dark ] && extra=("${dark_only[@]}")
  local args=("${look[@]}" "${extra[@]}" "${pose[@]}" "${cam[@]}" "$@" "ground=$(ground "$mode")")
  local t0=$SECONDS
  "${blender[@]}" -b --factory-startup --python-exit-code 1 -P "$scene" -- \
    --mode "$mode" --out "$out/raw/$name.png" --samples "$S" --w "$w" --h "$h" \
    --set "${args[@]}" >"$out/raw/$name.log" 2>&1 || {
    tail -20 "$out/raw/$name.log"
    exit 1
  }
  rm -f "$out/raw/$name.log"
  echo "$name	$mode	--w $w --h $h --samples $S --set ${args[*]}	$((SECONDS - t0))s" >>"$out/ARGS.txt"
  echo "$name $((SECONDS - t0))s"
}

rm -f "$out/ARGS.txt"
for crop in tall wide; do
  for mode in light dark; do
    render "$crop-$mode-on" "$crop" "$mode" "${on[@]}"
    render "$crop-$mode-gone" "$crop" "$mode" "${gone[@]}"
    render "$crop-$mode-plate" "$crop" "$mode" "${on[@]}" eyes=0
    render "$crop-$mode-plate_gone" "$crop" "$mode" "${gone[@]}" eyes=0
  done
done
