#!/usr/bin/env bash
# Render the iOS alternate app icons (light, dark, tinted) into their appiconsets, then refresh the
# selector's previews from every appiconset (previews.py).
#
# Three rigs, each running the shipped icon's own scene.py (../crosstopher/) with its render deferred:
#   setting.py   First Snow, Orbit, Library: each setting's args and props; grid settings render on a
#                transparent film, so comp.py lays them on their grout.
#   studio.py    Drift, Windfall: one script per setting (drift.py, windfall.py) on an opaque backdrop,
#                with the shipped icon's crop and its lights-off dark and tinted args below.
#   crosstopher_base.py   Onsen (onsen.py): its own camera, lights and per-mode materials.
#
#   BLENDER   Blender 5.3 command (default `blender`; on the render box, `flatpak run org.blender.Blender`)
#   SAMPLES   Cycles samples (default 256)
#   NAMES     which icons (default: firstSnow orbit library drift windfall onsen)
#   MODES     which appearances (default: light dark tint)
#   OUT       the asset catalog holding AppIcon-*.appiconset (default: the app's Assets.xcassets)
#   PREVIEWS  the selector's preview catalog (default: CrossyUI's AppIconPreviews.xcassets); PREVIEWS=0 skips
#
# Requires Blender 5.3 (Cycles on a GPU: OptiX first, then any other backend, then CPU) and python3 with
# numpy and Pillow. Flatpak Blender cannot see the host's /tmp: keep OUT and TMPDIR under your home.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
root="$here/../../../../.."
out="${OUT:-$root/apps/ios/Crossy/Crossy/Assets.xcassets}"
mkdir -p "$out"
out="$(cd "$out" && pwd -P)"
export TMPDIR="${TMPDIR:-$out/.tmp}"
mkdir -p "$TMPDIR"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
if [[ -x "${BLENDER:-}" && -f "${BLENDER:-}" ]]; then
  blender=("$BLENDER")
else
  read -r -a blender <<<"${BLENDER:-blender}"
fi
if [[ "${blender[0]##*/}" == flatpak ]]; then
  blender=("${blender[@]:0:2}" "--env=TMPDIR=$TMPDIR" "${blender[@]:2}")
fi

# studio.py's look: the shipped icon's parameters verbatim (../crosstopher/render.sh).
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

# id -> appiconset name and rig
set_name() {
  case "$1" in
    firstSnow) echo AppIcon-FirstSnow ;; orbit) echo AppIcon-Orbit ;; library) echo AppIcon-Library ;;
    drift) echo AppIcon-Drift ;; windfall) echo AppIcon-Windfall ;; onsen) echo AppIcon-Onsen ;;
    *) echo "render.sh: unknown icon $1" >&2; exit 2 ;;
  esac
}

render_setting() { # setting mode raw-out log
  "${blender[@]}" -b --factory-startup --python-exit-code 1 -P "$here/setting.py" -- \
    --setting "$1" --mode "$2" --out "$3" --samples "${SAMPLES:-256}" --px 1024 >"$4" 2>&1
  # the grid settings render on a transparent film (the shadow catcher): lay them on their grout
  local ground
  ground=$(grep -o '@@GROUND [#0-9A-Fa-f]*' "$4" | awk '{print $2}' || true)
  python3 "$here/../crosstopher/comp.py" "$3" "$3" "${ground:-#000000}"
}

render_studio() { # script mode raw-out log
  local ground args=()
  case "$2" in
    light) ground="#D6D2C8" ;;
    dark) ground="#0B0A10"; args=("${dark_only[@]}") ;;
    tint) ground="#131313" ;;
  esac
  "${blender[@]}" -b --factory-startup --python-exit-code 1 -P "$here/$1.py" -- \
    --mode "$2" --out "$3" --samples "${SAMPLES:-256}" --px 1024 \
    --set "${common[@]}" ${args[@]+"${args[@]}"} "ground=$ground" >"$4" 2>&1
}

render_base() { # script mode raw-out log
  "${blender[@]}" -b --factory-startup --python-exit-code 1 -P "$here/$1.py" -- \
    --mode "$2" --out "$3" --samples "${SAMPLES:-256}" --px 1024 >"$4" 2>&1
}

for id in ${NAMES:-firstSnow orbit library drift windfall onsen}; do
  set_dir="$out/$(set_name "$id").appiconset"
  mkdir -p "$set_dir"
  # the same three appearances as the default's appiconset
  [ -f "$set_dir/Contents.json" ] || cp "$here/Contents.json" "$set_dir/Contents.json"
  for mode in ${MODES:-light dark tint}; do
    file=$mode
    [ "$mode" = tint ] && file=tinted
    raw="$tmp/$id-$file.png" log="$tmp/$id-$file.log"
    case "$id" in
      firstSnow) render_setting winter "$mode" "$raw" "$log" ;;
      orbit | library) render_setting "$id" "$mode" "$raw" "$log" ;;
      drift | windfall) render_studio "$id" "$mode" "$raw" "$log" ;;
      onsen) render_base "$id" "$mode" "$raw" "$log" ;;
    esac || {
      tail -30 "$log"
      exit 1
    }
    # Opaque 8-bit RGB for Xcode; tinted goes through grey (iOS applies the person's tint).
    python3 - "$raw" "$set_dir/$file.png" "$mode" <<'PY'
import sys
from PIL import Image
raw, dst, mode = sys.argv[1:]
im = Image.open(raw)
im = im.convert("L") if mode == "tint" else im.convert("RGB")
im.convert("RGB").save(dst)
PY
    echo "$set_dir/$file.png"
  done
done

if [ "${PREVIEWS:-}" != 0 ]; then
  python3 "$here/previews.py" "$out" \
    "${PREVIEWS:-$root/apps/ios/Sources/CrossyUI/Resources/AppIconPreviews.xcassets}"
fi
