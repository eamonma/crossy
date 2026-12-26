#!/usr/bin/env bash
# Lays render.sh's packed assets (OUT/assets) into the three apps, the ink-dot look only: the web's
# stills at 256 and 512 px, Android's at 256 px, and the iOS catalog (apps/ios/scripts/animals/
# catalog.sh). It replaces files and adds none, and stops if the apps' manifests are not the render's:
# the apps read the same names, sizes, frame and foot as before.
#
#   ship.sh ASSETS_DIR
set -euo pipefail
src="$(cd "${1:?the assets folder render.sh packed}" && pwd)"
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo="$(cd "$here/../../../../.." && pwd)"
web="$repo/apps/web/src/endgame/titles/animals"
droid="$repo/apps/android/ui/src/main/assets/animals"

for dir in "$src"/*/; do
  kind="$(basename "$dir")"
  [ -d "$web/$kind" ] && [ -d "$droid/$kind" ] || { echo "the apps have no kind called $kind"; exit 1; }
  for px in 256 512; do
    for still in bisque shade sheen; do cp "$dir/$px/dot/$still.webp" "$web/$kind/$px/$still.webp"; done
    cp "$dir/$px/shadow.webp" "$web/$kind/$px/shadow.webp"
  done
  for still in bisque shade sheen; do cp "$dir/256/dot/$still.webp" "$droid/$kind/$still.webp"; done
  cp "$dir/256/shadow.webp" "$droid/$kind/shadow.webp"
  cp "$dir/thrown.webp" "$web/$kind/thrown.webp"
  cp "$dir/thrown.webp" "$droid/$kind/thrown.webp"
done
bash "$repo/apps/ios/scripts/animals/catalog.sh" "$src"

python3 - "$src/manifest.json" "$repo" <<'PY'
import json, sys

packed = json.load(open(sys.argv[1]))
for manifest in ("apps/web/src/endgame/titles/animals/manifest.json", "apps/android/ui/src/main/assets/animals/manifest.json"):
    if json.load(open(f"{sys.argv[2]}/{manifest}")) != packed:
        sys.exit(f"{manifest} is not the render's; the apps hold its numbers too (EndgameAnimals.swift, Animals.kt)")
print("shipped", len(packed["kinds"]), "kinds")
PY
