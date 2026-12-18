#!/usr/bin/env bash
# Renders the titles reveal's porcelain tile (tile.py, four passes) and trims the passes into the stills
# the app bundles, Sources/CrossyUI/Resources/Kiln (post.py). Run where Blender 5.3 sees an OptiX GPU.
#
#   BLENDER   Blender command (default `blender`; on the render box, `flatpak run org.blender.Blender`)
#   OUT       where the stills go (default: Sources/CrossyUI/Resources/Kiln)
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
out="${OUT:-$here/../../Sources/CrossyUI/Resources/Kiln}"
read -r -a blender <<<"${BLENDER:-blender}"
tmp="$(mktemp -d "${TMPDIR:-/tmp}/glaze.XXXXXX")"
trap 'rm -rf "$tmp"' EXIT
for kind in bisque shade sheen shadow; do
  "${blender[@]}" -b --factory-startup --python-exit-code 1 -P "$here/tile.py" -- --pass "$kind" --out "$tmp/$kind.png"
done
mkdir -p "$out"
python3 "$here/post.py" "$tmp" "$out"
