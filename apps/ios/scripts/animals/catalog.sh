#!/usr/bin/env bash
# Packs the titles' porcelain animals (docs/design/titles/animals/fable, render.sh's `assets` folder)
# into the asset catalog the app ships, Sources/CrossyUI/Resources/Animals.xcassets: per kind, the
# 256 px stills with the ink-dot eyes (bisque, mask, shade, sheen), its shadow and its thrown sheet,
# each a data set read by NSDataAsset (an image set takes no WebP). The manifest's numbers live in
# Sources/CrossyUI/EndgameAnimals.swift.
#
#   catalog.sh ASSETS_DIR
set -euo pipefail
src="${1:?the folder of the animal assets}"
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
out="$here/../../Sources/CrossyUI/Resources/Animals.xcassets"
rm -rf "$out"
mkdir -p "$out"
printf '{\n  "info" : {\n    "author" : "xcode",\n    "version" : 1\n  }\n}\n' >"$out/Contents.json"

one() { # name file
  local set="$out/$1.dataset"
  mkdir -p "$set"
  cp "$2" "$set/$1.webp"
  printf '{\n  "data" : [\n    {\n      "filename" : "%s.webp",\n      "idiom" : "universal",\n      "universal-type-identifier" : "org.webmproject.webp"\n    }\n  ],\n  "info" : {\n    "author" : "xcode",\n    "version" : 1\n  }\n}\n' "$1" >"$set/Contents.json"
}

for dir in "$src"/*/; do
  kind="$(basename "$dir")"
  for still in bisque mask shade sheen; do
    one "$kind-$still" "$dir/256/dot/$still.webp"
  done
  one "$kind-shadow" "$dir/256/shadow.webp"
  one "$kind-thrown" "$dir/thrown.webp"
done
du -sk "$out" | awk '{ print "Animals.xcassets: " $1 " KB" }'
