#!/bin/sh
# PostToolUse hook: the design-system validator on the file an agent just edited
# (apps/web/TOKENS.md, "Validation"). It runs for every agent edit in this repository, so:
#
# - Anything that is not web source or TOKENS.md leaves here without starting node.
# - It is read-only: the validator's --hook mode compares against the baselines on disk
#   and writes nothing.
# - It fails open. Only the validator's own verdict (exit 2, findings on stderr) stops an
#   edit. No install, no node, a crash or a run past the time limit exits 0 with one line
#   on stderr; CI still holds the line.
#
# The checkout is read from the edited path, not from CLAUDE_PROJECT_DIR, so an edit
# inside a worktree is held to that worktree's tokens and baselines.
payload=$(cat)
case "$payload" in
  *apps/web/src/* | *apps/web/TOKENS.md*) ;;
  *) exit 0 ;;
esac
file=$(printf '%s' "$payload" | sed -n 's/.*"file_path"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -n 1)
case "$file" in
  /*/apps/web/src/*.ts | /*/apps/web/src/*.tsx | /*/apps/web/src/*.css | /*/apps/web/TOKENS.md) ;;
  *) exit 0 ;;
esac

skip() {
  echo "ds:validate: skipped, $1. CI still checks this edit." >&2
  exit 0
}

root=${file%%/apps/web/*}
# tsx directly: pnpm's own start-up would triple the wait on every edit.
tsx=apps/web/node_modules/.bin/tsx
cd "$root" 2>/dev/null || skip "$root is not a directory"
[ -x "$tsx" ] || skip "this checkout has no install"
# Hooks inherit the agent's PATH, which an nvm setup leaves without node.
if ! command -v node >/dev/null 2>&1; then
  for bin in "$HOME/.nvm/versions/node/v$(cat .node-version 2>/dev/null)".*/bin; do
    [ -x "$bin/node" ] && PATH="$bin:$PATH"
  done
  command -v node >/dev/null 2>&1 || skip "node is not on PATH"
fi

# Seconds. A run takes 1 to 2 on an idle machine and several times that on a busy one.
limit=${DS_VALIDATE_HOOK_LIMIT:-20}
printf '%s' "$payload" | "$tsx" apps/web/scripts/ds-validate.ts --hook &
run=$!
# The watchdog holds none of the hook's pipes, and dies with its sleep when the run ends
# first, so nothing outlives the hook.
(
  trap 'kill "$nap" 2>/dev/null; exit 0' TERM
  sleep "$limit" &
  nap=$!
  wait "$nap"
  kill -TERM "$run" 2>/dev/null
) </dev/null >/dev/null 2>&1 &
dog=$!
# The shell's own "Terminated" notice for a run the watchdog stopped is not a finding.
wait "$run" 2>/dev/null
code=$?
kill -TERM "$dog" 2>/dev/null
wait "$dog" 2>/dev/null
case "$code" in
  0 | 2) exit "$code" ;;
  # 128 + SIGTERM: the watchdog stopped it.
  143) skip "it passed the ${limit}s limit" ;;
  *) skip "the validator exited $code" ;;
esac
