#!/usr/bin/env bash
# Renders the five porcelain animals as kiln stills (scene.py), trims them (post.py) and lays them on
# the reveal's stage (stage.py): the sheet's stills and its two arrival clips. Run where Blender 5.3
# sees an OptiX GPU, with python3 (numpy, Pillow) and ffmpeg.
#
#   BLENDER   Blender command (default `blender`; on the render box, `flatpak run org.blender.Blender`)
#   OUT       where everything goes (required, absolute)
#   KILN      the tile's stills: the repo's apps/web/src/endgame/titles/kiln
#   FONTS     the repo's apps/api/src/share/fonts
#   SAMPLES   Cycles samples (default 192); PX the stills' render size (default 768)
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
out="${OUT:?set OUT to an absolute folder}"
kiln="${KILN:-$here/../../../../../apps/web/src/endgame/titles/kiln}"
fonts="${FONTS:-$here/../../../../../apps/api/src/share/fonts}"
read -r -a blender <<<"${BLENDER:-blender}"
shot() { "${blender[@]}" -b --factory-startup --python-exit-code 1 -P "$here/scene.py" -- --out "$out/renders" --px "${PX:-768}" --samples "${SAMPLES:-192}" "$@"; }

for animal in hare tortoise penguin hen hound; do
  shot --animal "$animal" --eyes none,dot,kin
done
shot --animal hen --passes "" --glazed ochre                 # the check: Cycles' own glaze, beside the composite
for animal in hare tortoise; do                             # the thrown arrival's bisque frames
  shot --animal "$animal" --passes "" --px 512 --seq thrown:30
done

python3 "$here/post.py" "$out/renders" "$out/stills" "${PX:-768}"   # what the sheet is drawn from
python3 "$here/post.py" "$out/renders" "$out/ship" 256              # what a phone would carry
python3 "$here/post.py" "$out/renders" "$out/ship-tv" 512           # and a TV
stage() { python3 "$here/stage.py" "$1" "$out/stills" "$kiln" "$fonts" "${@:2}"; }
stage stills "$out/sheet" --check "$out/renders/hen/none/glazed-ochre.png"
stage clip "$out/sheet/thrown.mp4" --arrival thrown --frames "$out/renders/hare/thrown"
stage clip "$out/sheet/rise.mp4" --arrival rise
stage clip "$out/sheet/thrown-phone.mp4" --arrival thrown --frames "$out/renders/tortoise/thrown" --card closer --form phone
