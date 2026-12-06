#!/usr/bin/env bash
# Render the Crosstopher app icon (light, dark, tinted) into the iOS AppIcon.appiconset.
#
# scene.py builds and renders him in Blender (Cycles, OptiX GPU); comp.py lays each render on its ground.
# The parameters below are exactly the shipped icon's. The ground only shows through the gaps between
# cells, so each mode's ground is the grout colour, and the scene's shadow catcher wears it too.
#
#   BLENDER   Blender 5.3 command (default `blender`; on the render box, `flatpak run org.blender.Blender`)
#   SAMPLES   Cycles samples (default 256)
#   OUT       output folder (default: the app's AppIcon.appiconset)
#   EXTRA     more k=v scene args, applied last (e.g. EXTRA="expr=curious"); requires OUT
#
# Requires Blender 5.3 with an OptiX-capable GPU, and python3 with numpy + Pillow.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [ -n "${EXTRA:-}" ] && [ -z "${OUT:-}" ]; then
  echo "render.sh: EXTRA changes the icon; set OUT to a scratch folder so the shipped PNGs stay put" >&2
  exit 2
fi
out="${OUT:-$here/../../../../../apps/ios/Crossy/Crossy/Assets.xcassets/AppIcon.appiconset}"
mkdir -p "$out"
read -r -a blender <<<"${BLENDER:-blender}"
read -r -a extra <<<"${EXTRA:-}"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

# Portrait crop: him, one row of bone above, the gold cursor as a full-height column to his right.
# Glaze: ink #17161A, the face holds the sweep's low end (soft_hi, sw_gap) and only the rolled top edge
# catches the line (soft_hi2). The tint: keys apply only in tinted mode.
common=(rb=0.07 rc=0.17 c=0.3 a=0.66 b=0.66 cam_el=-18 cam_az=10 frame=2.1 bx=-0.24 bz=-0.16 roll=-4
  grid=-1,1,-1,1 cell_gap=0.045 gold_cells=1,0 cell_jit=3 seed=5
  eye_r=0.22 eye_gap=0.54 eye_x=0.1 eye_z=0.16 look=5 pupil_r=0.74 hl_r=0.3
  ink=#17161A ink_rough=0.2 sw_w=0.1 sw_w2=0.08 cur_gx=-0.5 gold_refl=0.5 crown=0.05 soft_hi=0.1 soft_hi2=14
  sw_gap=0.1 gold_emit=0.95 pin_e=7
  tint_env=0.5 tint_cell=0.25 tint_eye_emit=2.5 tint_gold=0.45 tint_gold_emit=0.35
  tint:pin_e=2 tint:key_e=150 tint:fill_e=20 tint:bounce_on=0 tint:diff_world=0.12 tint:lamp_e=40 tint:lamp_y=-0.45)
# Lights off by moonlight: a cool key on cool bone cells, almost no fill, the gold cell as the room's lamp.
dark_only=(key_e=300 key_col=#A9B8FF fill_e=10 bounce_on=0 diff_world=0.06 eye_emit=1.8 env_warm=0.2
  gold_emit=1.4 pin_e=3 cell_col=#B4B8C6 lamp_e=100 lamp_y=-0.8 lamp_r=0.8 lamp_z=-0.4)

render() { # mode file ground [scene args...]
  local mode=$1 file=$2 ground=$3
  shift 3
  "${blender[@]}" -b --factory-startup --python-exit-code 1 -P "$here/scene.py" -- \
    --mode "$mode" --out "$tmp/raw-$file" --samples "${SAMPLES:-256}" --px 1024 \
    --set "${common[@]}" "$@" ${extra[@]+"${extra[@]}"} "ground=$ground" >"$tmp/$file.log" 2>&1 ||
    {
      tail -20 "$tmp/$file.log"
      exit 1
    }
  python3 "$here/comp.py" "$tmp/raw-$file" "$tmp/$file" "$ground"
}

render light light.png "#D6D2C8"
render dark dark.png "#0B0A10" "${dark_only[@]}"
render tint tinted.png "#131313"

# Opaque 8-bit RGB for Xcode; tinted is the greyscale render (iOS applies the user's tint). The tinted
# scene keeps a trace of warmth (the glint and the diffuse world), so it goes through L here.
python3 - "$tmp" "$out" <<'PY'
import sys
from PIL import Image
tmp, out = sys.argv[1], sys.argv[2]
for name, grey in (("light.png", False), ("dark.png", False), ("tinted.png", True)):
    im = Image.open(f"{tmp}/{name}").convert("L" if grey else "RGB")
    im.convert("RGB").save(f"{out}/{name}")
print("wrote light.png, dark.png, tinted.png ->", out)
PY
