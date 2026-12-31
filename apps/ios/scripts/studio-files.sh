#!/bin/sh
# What the Studio runs on, built from this checkout into the app: the desk's program, the word list, the
# definitions and the licenses of both. The app target runs this at every build, so none of them can be older
# than the source, and none is committed. It needs node and `pnpm install`.
#   apps/ios/scripts/studio-files.sh <folder> [Debug]
# A Debug build has some puzzles to try things on as well.
set -e
to=${1:?"a folder to write into"}
here=$(cd "$(dirname "$0")" && pwd)
packages=$(cd "$here/../../../packages" && pwd)
# Xcode starts with the system's PATH alone.
for bin in /opt/homebrew/bin /usr/local/bin "$HOME"/.nvm/versions/node/*/bin; do
  [ -d "$bin" ] && PATH="$PATH:$bin"
done
tsx="$packages/studio-desk/node_modules/.bin/tsx"
if [ ! -x "$tsx" ]; then
  echo "error: run pnpm install first: the Studio's program is built from packages/studio-desk"
  exit 1
fi
mkdir -p "$to"
(cd "$packages/studio-desk" && "$tsx" scripts/bundle.ts "$to/studio-desk.js")
words="$packages/fill/words/cwl-2024-01-07.words"
[ "$to/studio-words.bin" -nt "$words" ] || gunzip -c "$words" > "$to/studio-words.bin"
definitions="$packages/definitions/definitions.br"
[ "$to/studio-definitions.br" -nt "$definitions" ] || cp "$definitions" "$to/studio-definitions.br"
cp "$packages/definitions/LICENSES.txt" "$to/studio-licenses.txt"
if [ "$2" = Debug ]; then cp "$here/studio-samples.json" "$to/studio-samples.json"; fi
