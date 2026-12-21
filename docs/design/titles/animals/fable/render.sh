#!/usr/bin/env bash
# Renders every title kind's porcelain animal as kiln stills and thrown frames (scene.py), packs the
# shippable set (post.py) and lays the animals on the reveal's stage (stage.py): the sheet's stills
# and clips. Run where Blender 5.3 sees an OptiX GPU, with python3 (numpy, Pillow) and ffmpeg.
#
#   BLENDER   Blender command (default `blender`; on the render box, `flatpak run org.blender.Blender`)
#   OUT       where everything goes (required, absolute)
#   KILN      the tile's stills: the repo's apps/web/src/endgame/titles/kiln
#   FONTS     the repo's apps/api/src/share/fonts
#   ONLY      animals to render (default: all 28)
#   JOBS      Blender processes at once (default 3)
#   FRAMES_ONLY  set to render the thrown frames alone, keeping the stills already in OUT
#   SAMPLES   Cycles samples (default 192); PX the stills' render size (default 768)
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
out="${OUT:?set OUT to an absolute folder}"
kiln="${KILN:-$here/../../../../../apps/web/src/endgame/titles/kiln}"
fonts="${FONTS:-$here/../../../../../apps/api/src/share/fonts}"
export BLENDER="${BLENDER:-blender}" HERE="$here" RENDERS="$out/renders" PX="${PX:-768}" SAMPLES="${SAMPLES:-192}" FRAMES_ONLY="${FRAMES_ONLY:-}"
mkdir -p "$out/renders" "$out/logs"
all="$(cd "$here" && python3 -c 'import figures; print(" ".join(figures.ORDER))')"

# One Blender for each animal: its stills without eyes and with the ink dot (Crosstopher's bone eyes
# too, on the two the sheet compares), then its 30 thrown frames.
one() {
  looks=none,dot; case "$1" in hare|penguin) looks=none,dot,kin;; esac
  extra=(); [ "$1" = hen ] && extra=(--glazed ochre)   # the check: Cycles' own glaze
  [ -n "${FRAMES_ONLY:-}" ] && { looks=none; extra=(--passes ""); }
  $BLENDER -b --factory-startup --python-exit-code 1 -P "$HERE/scene.py" -- --animal "$1" --out "$RENDERS" \
    --px "$PX" --samples "$SAMPLES" --eyes "$looks" --seq thrown:30 "${extra[@]}" > "$2/$1.log" 2>&1 || { echo "FAILED $1"; tail -5 "$2/$1.log"; exit 1; }
}
export -f one
start=$(date +%s)
printf '%s\n' ${ONLY:-$all} | xargs -P "${JOBS:-3}" -I{} bash -c 'one {} "$0"' "$out/logs"
echo "rendered in $(( $(date +%s) - start )) s"

python3 "$here/post.py" "$out/renders" "$out/stills" "$PX" > "$out/logs/post.log"   # what the sheet is drawn from
python3 "$here/post.py" pack "$out/renders" "$out/assets"                           # what an app would carry
stage() { python3 "$here/stage.py" "$1" "$out/stills" "$kiln" "$fonts" "${@:2}" --renders "$out/renders"; }
mkdir -p "$out/sheet"
stage stills "$out/sheet"
for card in sprinter seesaw all-hands slow-cooker; do stage clip "$out/sheet/thrown-$card.mp4" --card "$card" & done
stage clip "$out/sheet/thrown-closer-phone.mp4" --card closer --form phone &
stage clip "$out/sheet/rise-sprinter.mp4" --card sprinter --arrival rise &
wait
echo "done in $(( $(date +%s) - start )) s"
