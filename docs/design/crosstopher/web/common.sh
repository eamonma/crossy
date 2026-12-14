# Shared args for the web plates. Sourced by render.sh. Blender 5.3 on boats (RTX 3090, OptiX, OIDN).
# Every render is the icon's own scene.py with the shipped look; only camera, layer and light change.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo="$(cd "$here/../../../.." && pwd)"
src="$repo/docs/design/logo/app-icon/crosstopher"
read -r -a BL <<<"${BLENDER:-flatpak run org.blender.Blender}"
# His look: exactly the shipped icon's (render.sh `common`), without its crop.
look=(rb=0.07 rc=0.17 c=0.3 a=0.66 b=0.66 roll=-4 cell_gap=0.045 cell_jit=3 seed=5
  eye_r=0.22 eye_gap=0.54 eye_x=0.1 eye_z=0.16 look=5 pupil_r=0.74 hl_r=0.3
  ink=#17161A ink_rough=0.2 sw_w=0.1 sw_w2=0.08 gold_refl=0.5 crown=0.05 soft_hi=0.1 soft_hi2=14
  sw_gap=0.1 gold_emit=0.95 pin_e=7)
# Lights off by moonlight, exactly render.sh's dark_only.
dark_only=(key_e=300 key_col=#A9B8FF fill_e=10 bounce_on=0 diff_world=0.06 eye_emit=1.8 env_warm=0.2
  gold_emit=1.4 pin_e=3 cell_col=#B4B8C6 lamp_e=100 lamp_y=-0.8 lamp_r=0.8 lamp_z=-0.4)
# The stub camera: the icon's camera (lens 85, from below and a little right) pulled back to a 1.28:1
# frame. Him left of centre, the gold cell beside him running off the right edge, bone all round.
# These are the numbers the stub's manifest.json carries for the page's camera.
stub=(cam_el=-18 cam_az=10 frame=3.1 bx=-0.6 bz=-0.08 grid=-2,2,-2,2 gold_cells=1,0 cur_gx=-0.5)
W=${W:-1152}; H=${H:-900}; S=${S:-200}
out="${OUT:?set OUT to a scratch folder for the renders}"
mkdir -p "$out/raw"
args="$out/ARGS.txt"
# plate NAME MODE GROUND args...  -> $out/NAME.png: the room with him hidden (layer=bg), on the grout
plate() {
  local name=$1 mode=$2 ground=$3; shift 3
  local extra=(); [ "$mode" = dark ] && extra=("${dark_only[@]}")
  "${BL[@]}" -b --factory-startup --python-exit-code 1 -P "$src/scene.py" -- \
    --mode "$mode" --out "$out/raw/$name.png" --samples "$S" --w "$W" --h "$H" \
    --set "${look[@]}" "${extra[@]}" layer=bg "$@" "ground=$ground" >"$out/raw/$name.log" 2>&1 ||
    { tail -20 "$out/raw/$name.log"; exit 1; }
  python3 "$here/comp_rect.py" "$out/raw/$name.png" "$out/$name.png" "$ground"
  echo "$name $mode ground=$ground ${look[*]} ${extra[*]} layer=bg $* --w $W --h $H --samples $S" >>"$args"
}
# him NAME MODE args...  -> $out/NAME.png: him alone (layer=fg, eyes=0), straight alpha, his shadow in it
him() {
  local name=$1 mode=$2; shift 2
  local extra=(); [ "$mode" = dark ] && extra=("${dark_only[@]}")
  "${BL[@]}" -b --factory-startup --python-exit-code 1 -P "$src/scene.py" -- \
    --mode "$mode" --out "$out/$name.png" --samples "$S" --w "$W" --h "$H" \
    --set "${look[@]}" "${extra[@]}" layer=fg eyes=0 "$@" >"$out/raw/$name.log" 2>&1 ||
    { tail -20 "$out/raw/$name.log"; exit 1; }
  echo "$name $mode ${look[*]} ${extra[*]} layer=fg eyes=0 $* --w $W --h $H --samples $S (straight alpha)" >>"$args"
}
