#!/usr/bin/env bash
# Look prototype only. Renders the porcelain animals (figures.py) and makes the contact sheet's images from
# them (post.py). Run where Blender 5.3 sees an OptiX GPU, with python3, numpy and Pillow beside it.
#
#   BLENDER   Blender command (default `blender`; on the render box, `flatpak run org.blender.Blender`)
#   OUT       where the finished images go (required; nothing is written into the repo)
#   RAW       where the 16-bit renders go (default: a temporary folder, removed afterwards)
#   SAMPLES   Cycles samples (default 256)
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
out="${OUT:?set OUT to a folder outside the repo}"
read -r -a blender <<<"${BLENDER:-blender}"
samples="${SAMPLES:-256}"
if [[ -n "${RAW:-}" ]]; then raw="$RAW"; mkdir -p "$raw"; else
  raw="$(mktemp -d "${TMPDIR:-/tmp}/animals.XXXXXX")"; trap 'rm -rf "$raw"' EXIT; fi

shot() {  # shot NAME ARGS...
  local name="$1"; shift
  "${blender[@]}" -b --factory-startup --python-exit-code 1 -P "$here/figures.py" -- \
    --samples "$samples" --out "$raw/$name.png" "$@" | grep -E "Saved|scaled|Error" || true
  [[ -s "$raw/$name.png" ]] || { echo "missing $name" >&2; exit 1; }
}

animals=(hedgehog greyhound cat bird)
declare -A mine=([hedgehog]=ochre [greyhound]=teal [cat]=poppy [bird]=poppy)
declare -A other=([hedgehog]=teal [greyhound]=poppy [cat]=ochre [bird]=teal)

for a in "${animals[@]}"; do
  for f in bisque teal poppy ochre; do
    shot "iso-$a-$f" --scene iso --animal "$a" --finish "$f" --px 450
  done
  shot "board-$a-dark" --scene board --animal "$a" --finish "${mine[$a]}" --other "${other[$a]}" --px 300
  shot "board-$a-light" --scene board --animal "$a" --finish "${mine[$a]}" --other "${other[$a]}" --px 300 --palette light
done
shot lineup-bisque --scene lineup --animal hedgehog,greyhound,cat,bird --finish bisque --px 300
shot lineup-glazed --scene lineup --animal hedgehog,greyhound,cat,bird --finish poppy,teal,ochre,teal --px 300
shot iso-hedgehog-gold --scene iso --animal hedgehog --finish gold --px 450      # the trophy it must not be
shot flat-greyhound --scene iso --animal greyhound --finish bisque --hinge 0 --px 450  # straight down, unhinged
shot flat-cat --scene iso --animal cat --finish bisque --hinge 0 --px 450

mkdir -p "$out"
python3 "$here/post.py" "$raw" "$out"
