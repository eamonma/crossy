#!/usr/bin/env bash
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
out="${OUT:-$here/OUT}"
mkdir -p "$out"
out="$(cd "$out" && pwd -P)"
work="$(mktemp -d "$out/.kiln.XXXXXXXX")"
trap 'rm -rf -- "$work"' EXIT
export TMPDIR="$work"
flatpak run org.blender.Blender -b --factory-startup --python-exit-code 1 \
  -P "$here/scene.py" -- "$work" "${SAMPLES:-128}"
python3 "$here/pack.py" "$work" "$out"
