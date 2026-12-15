#!/usr/bin/env bash
# Regenerate all static 1200x630 OpenGraph preview PNGs (`og.png`, `og-ios.png`, `og-invite.png`)
# and the 180x180 `apple-touch-icon.png` from the unified template (`@crossy/share-card`
# `brandOgCardSvg`) and the vendored brand fonts via `scripts/og-generate.ts`.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo="$(cd "$here/../../.." && pwd)"
cd "$repo"
exec ./node_modules/.bin/tsx scripts/og-generate.ts
