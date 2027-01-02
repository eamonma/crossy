#!/bin/sh
# PostToolUse hook: after an edit to a copy file, which help articles quote or watch it, and what in them has
# to be read again (packages/help/README.md). It only tells: `pnpm help:check` is what holds the line, in
# `pnpm lint` and in CI. So whatever goes wrong here, no install or a file half written, it says nothing.
#
# The checkout is read from the edited path, as in ds-validate.sh, so an edit inside a worktree is told of that
# worktree's help.
payload=$(cat)
case "$payload" in
  */copy/*.yaml*) ;;
  *) exit 0 ;;
esac
file=$(printf '%s' "$payload" | sed -n 's/.*"file_path"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -n 1)
case "$file" in
  /*/copy/*.yaml) ;;
  *) exit 0 ;;
esac
surface=$(basename "$file" .yaml)
cd "${file%/copy/*}/packages/help" 2>/dev/null || exit 0
[ -x node_modules/.bin/tsx ] || exit 0
# Hooks inherit the agent's PATH, which an nvm setup leaves without node.
if ! command -v node >/dev/null 2>&1; then
  for bin in "$HOME/.nvm/versions/node/v$(cat ../../.node-version 2>/dev/null)".*/bin; do
    [ -x "$bin/node" ] && PATH="$bin:$PATH"
  done
fi
node_modules/.bin/tsx src/cli.ts edited "$surface" 2>/dev/null
exit 0
