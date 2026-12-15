#!/usr/bin/env bash
# The invite link's preview art, Pulled out, 1200x630 (README.md here): the Scene's wall, the gold
# cell slid out of its slot toward you, as a chair is pulled out from a table. The icon's own
# scene.py through invite.py, then plate.py lays the render on its ground.
#
#   BLENDER   Blender 5.3 command (default `blender`; on the render box, `flatpak run org.blender.Blender`)
#   OUT       output folder (required): OUT/raw/pulled.png (straight alpha), OUT/pulled.blend,
#             OUT/ARGS.txt, and OUT/pulled.png (opaque, the plate og-generate reads)
#   SAMPLES   Cycles samples (default 400)
#   SCALE     divide the size by this, for a framing check
#
# Requires Blender 5.3 with an OptiX GPU, and python3 with numpy and Pillow for plate.py.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
out="${OUT:?set OUT to a scratch folder}"
read -r -a blender <<<"${BLENDER:-blender}"
S=${SAMPLES:-400}
K=${SCALE:-1}
W=$((1200 / K)) H=$((630 / K))
mkdir -p "$out/raw"

# His look: exactly the shipped icon's.
look=(rb=0.07 rc=0.17 c=0.3 a=0.66 b=0.66 roll=-4 cell_gap=0.045 cell_jit=3 seed=5
  eye_r=0.22 eye_gap=0.54 eye_x=0.1 eye_z=0.16 look=5 pupil_r=0.74 hl_r=0.3
  ink=#17161A ink_rough=0.2 sw_w=0.1 sw_w2=0.08 gold_refl=0.5 crown=0.05 soft_hi=0.1 soft_hi2=14
  sw_gap=0.1 gold_emit=0.95 pin_e=7)
# The Scene's wall, the gold cell slid out of its slot toward you and turned a little; its shadow
# falls in the empty slot. Him centred, looking at it.
pulled=(lens=95 cam_el=-12 cam_az=-8 frame=5.6 bx=-0.6 bz=0 aim_x=0.3 aim_z=-0.1 lscale=1.4
  grid=-4,4,-2,2 gold_cells=1,0 cur_gx=-0.3 cell_N=72 wall_size=200 look=-14)
pull='{"dy":-0.95,"dx":0.55,"dz":-0.22,"yaw":-20,"tilt":8}'
ground="#D6D2C8"

args=("${look[@]}" "${pulled[@]}" "ground=$ground")
t0=$SECONDS
PULL="$pull" BLEND="$out/pulled.blend" "${blender[@]}" -b --factory-startup --python-exit-code 1 \
  -P "$here/invite.py" -- --mode light --out "$out/raw/pulled.png" --samples "$S" --w "$W" --h "$H" \
  --set "${args[@]}" >"$out/raw/pulled.log" 2>&1 || {
  tail -30 "$out/raw/pulled.log"
  exit 1
}
rm -f "$out/raw/pulled.log"
echo "pulled	light	PULL=$pull	--w $W --h $H --samples $S --set ${args[*]}	$((SECONDS - t0))s" >"$out/ARGS.txt"
echo "pulled $((SECONDS - t0))s"

python3 "$here/plate.py" "$out/raw/pulled.png" "$ground" "$out/pulled.png"
