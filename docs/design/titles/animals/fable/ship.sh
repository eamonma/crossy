#!/usr/bin/env bash
# Lays render.sh's packed assets (OUT/assets) into the three apps, the ink-dot look only: the web's
# stills at 256 and 512 px, Android's at 256 px, and the iOS catalog (apps/ios/scripts/animals/
# catalog.sh). Then writes each kind's glazed span everywhere it lives: the two manifests,
# EndgameAnimals.swift and Animals.kt. It replaces files and numbers and adds none: the apps read
# the same names, sizes, frame and foot as before.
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
    for still in bisque mask shade sheen; do cp "$dir/$px/dot/$still.webp" "$web/$kind/$px/$still.webp"; done
    cp "$dir/$px/shadow.webp" "$web/$kind/$px/shadow.webp"
  done
  for still in bisque mask shade sheen; do cp "$dir/256/dot/$still.webp" "$droid/$kind/$still.webp"; done
  cp "$dir/256/shadow.webp" "$droid/$kind/shadow.webp"
  cp "$dir/thrown.webp" "$web/$kind/thrown.webp"
  cp "$dir/thrown.webp" "$droid/$kind/thrown.webp"
done
bash "$repo/apps/ios/scripts/animals/catalog.sh" "$src"

python3 - "$src/manifest.json" "$repo" <<'PY'
import json, re, sys

packed = json.load(open(sys.argv[1]))
repo = sys.argv[2]
num = lambda v: json.dumps(round(v, 4))


def rewrite(path, pattern, value):
    """Each kind's span, written into the one place `pattern` finds for it."""
    text = open(path).read()
    for kind, k in packed["kinds"].items():
        lo, hi = (num(v) for v in k["glazed"])
        text, n = re.subn(pattern(re.escape(kind)), lambda m: m.group(1) + value(lo, hi), text)
        if n != 1:
            sys.exit(f"{path}: found {n} places for {kind}, wanted 1")
    open(path, "w").write(text)


for manifest in ("apps/web/src/endgame/titles/animals/manifest.json", "apps/android/ui/src/main/assets/animals/manifest.json"):
    shipped = json.load(open(f"{repo}/{manifest}"))
    for key in ("frame", "foot", "thrown"):
        if shipped[key] != packed[key]:
            sys.exit(f"{manifest}: {key} is {shipped[key]}, the render's is {packed[key]}; the apps hold that number too")
    if set(shipped["kinds"]) != set(packed["kinds"]):
        sys.exit(f"{manifest}: its kinds are not the render's")
    rewrite(f"{repo}/{manifest}", lambda kind: r'("%s": \{[^}]*?"glazed": )\[[^\]]*\]' % kind, lambda lo, hi: f"[{lo}, {hi}]")
rewrite(f"{repo}/apps/ios/Sources/CrossyUI/EndgameAnimals.swift",
        lambda kind: r'("%s": Kind\([^)\n]*glazed: )[0-9.]+\.\.\.[0-9.]+' % kind, lambda lo, hi: f"{lo}...{hi}")
rewrite(f"{repo}/apps/android/store/src/main/kotlin/crossy/store/endgame/Animals.kt",
        lambda kind: r'("%s" to k\("[a-z ]+", [A-Za-z.]+, (?:true|false), )[0-9.]+, [0-9.]+' % kind, lambda lo, hi: f"{lo}, {hi}")
print("glazed spans written for", len(packed["kinds"]), "kinds")
PY
