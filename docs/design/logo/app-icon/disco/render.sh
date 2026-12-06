#!/usr/bin/env bash
# Render the Disco Grid (light, dark, tinted), the iOS app icon before Crosstopher, into OUT.
#
# scene.py builds and renders the ball in Blender (Cycles, OptiX GPU); comp.py lays each
# render on its mode's ground token. The parameters below are exactly the shipped icon's.
#
#   BLENDER   Blender 5.3 command (default `blender`; on the render box, `flatpak run org.blender.Blender`)
#   SAMPLES   Cycles samples (default 256)
#   OUT       output folder (required: the appiconset now holds Crosstopher, ../crosstopher/render.sh)
#
# Requires Blender 5.3 with an OptiX-capable GPU, and python3 with numpy + Pillow.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [ -z "${OUT:-}" ]; then
  echo "disco/render.sh: set OUT to an output folder. The Disco Grid is the previous icon; the" >&2
  echo "appiconset holds Crosstopher now (../crosstopher/render.sh)." >&2
  exit 2
fi
out="$OUT"
mkdir -p "$out"
read -r -a blender <<<"${BLENDER:-blender}"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

# base.args, then the final's overrides: no reflected room (rig=soft), one glint on the gold.
read -r -a base <<<"$(cat "$here/base.args")"
common=(spark=0 key_e=700 fill_e=90 diff_world=0.7 jit=5 rig=soft env_e=1.0 tint_env=0.3
  gcard_e=3 gcard_lo=0.0 gcard_hi=1.0 gcard_floor=0.5 gcard_size=3.0 pin_e=20 pin_size=0.04)
light_only=(key_az=-105 key_el=50 diff_world=0.5) # separates the ball's limb from the #F2F1EC ground

render() { # mode file ground [comp args...] -- [scene args...]
  local mode=$1 file=$2 ground=$3; shift 3
  local comp=(); while [ $# -gt 0 ] && [ "$1" != -- ]; do comp+=("$1"); shift; done; shift
  "${blender[@]}" -b --factory-startup --python-exit-code 1 -P "$here/scene.py" -- \
    --mode "$mode" --out "$tmp/raw-$file" --samples "${SAMPLES:-256}" --px 1024 \
    --set "${base[@]}" "${common[@]}" "$@" >"$tmp/$file.log" 2>&1 ||
    { tail -20 "$tmp/$file.log"; exit 1; }
  python3 "$here/comp.py" "$tmp/raw-$file" "$tmp/$file" "$ground" ${comp[@]+"${comp[@]}"}
}

render light light.png "#F2F1EC" -- "${light_only[@]}"
render dark dark.png "#121118" --
render tint tinted.png "#131313" --bloom 1.0 --bloom_t 0.93 --bloom_mode lum --bloom_r 0.018 --

# Opaque 8-bit RGB for Xcode; tinted is the greyscale render (iOS applies the user's tint).
python3 - "$tmp" "$out" <<'PY'
import sys
from PIL import Image
tmp, out = sys.argv[1], sys.argv[2]
for name, grey in (("light.png", False), ("dark.png", False), ("tinted.png", True)):
    im = Image.open(f"{tmp}/{name}").convert("L" if grey else "RGB")
    im.convert("RGB").save(f"{out}/{name}")
print("wrote light.png, dark.png, tinted.png ->", out)
PY
