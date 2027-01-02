# Crossy

Real-time collaborative crossword solver. Read `DESIGN.md` (architecture, data model,
rationale) and `PROTOCOL.md` (wire contract) before touching gameplay code; `ROADMAP.md`
tracks execution phases/waves and what is currently unblocked.

There are multiple agents working in workstreams that may merge into main here at any
time, so don't be surprised if main changes without you knowing. Rebase often. Work on
a branch per wave-track; keep PRs scoped to one track.

Main is golden: every change lands through a PR with green checks (enforced by a
repository ruleset; squash merges, no direct pushes). Deploys happen only from the
pipeline off main, never from a local machine. The one exception is first-time
provisioning (creating a service, minting a secret), which is done once and committed
as config-as-code.

## Precedence when sources disagree

Conformance vectors (`vectors/`) > `PROTOCOL.md` > `DESIGN.md` prose > any
implementation. A divergence between an implementation and a vector is a bug in the
implementation (or a reviewed vector change), never a reason to fork behavior.

## Commands

- `pnpm install` — workspace install (pnpm via corepack; version pinned in `packageManager`)
- `pnpm lint` — eslint + boundary rules (dependency-cruiser)
- `pnpm typecheck` — `tsc --noEmit` in every workspace package
- `pnpm test` — vitest in every workspace package
- `pnpm format` / `pnpm format:check` — prettier

All four checks run in CI on every push and must be green on a fresh clone; fresh-clone
reproducibility is a launch gate (DESIGN.md §9).

## Tests that wait

Wait for the result: `waitFor` from `@crossy/waits` in Vitest, locator assertions or `expect.poll`
in Playwright, `await waitForUI("the reply") { ... }` in CrossyUITests.
Use `settle` before measuring moving elements. A timeout is a guard, not a speed test.
Move a test clock when time matters. Count writes or draws to bound work.
Hold a reply at a gate to force an order, or accept both orders. Check fields,
not short strings in random IDs. Close pages, stop tasks and restore clocks in teardown.
`pnpm lint` checks common mistakes in `scripts/test-waits.mjs`. Keep the existing
counts going down, not up.

## Writing style

- Avoid AI isms in prose
- Avoid em dashes
- Write with clarity and purpose
- Use high leverage language
- Be concise
- Use the exact word. "The board is full", never "every square has something in it". "Something",
  "a thing" and a trailing "in it" usually hide a verb or a noun you have not looked for.
- No sentence trails off in "in it", "on it" or "for it". "We solved it" is fine. The copy lint
  checks; prose, help and PRs follow by hand.
- Never quote the owner in this repo, which is public: not in docs, the brand log, comments,
  test names, commits or PRs. Say what was decided, in our own words.

## Help changes with the product

A change that somebody can see comes with its help in the same pull request, or with a reason for none
in `help/coverage.yaml`, behind the same flag as the change. `pnpm help:check` runs in `pnpm lint`.
Before touching `help/`, or when that check fails, use the `help` skill (`.claude/skills/help/SKILL.md`).

## Working model

Claude orchestrates; substantive implementation goes to worktree-isolated subagents.
The orchestrator reviews diffs, pushes agent branches, opens PRs, and arms squash
auto-merge. Subagents never push. Small doc edits may be done inline. Nothing is
racing a deadline.

Strong preference for TDD. Write the failing test first (a vector where the behavior
is normative, a unit or integration test otherwise), watch it fail, then implement to
green. Tests written after the code assert what it does, not what it should; the
vectors-before-implementations rule below is this preference made law for shared
ground. Briefs to subagents carry the same expectation.

Owner-held, never do directly: secret and DNS mutations, Supabase/Railway dashboard
changes, production deploys and destructive migrations. Ask, with the exact command
ready to paste.

- The owner's commit signing needs a hardware key: agent commits and rebases use
  `-c commit.gpgsign=false`. Force-pushes are owner-run; hand over the command.
- Any brief that starts services mandates teardown plus an orphan sweep afterward.
- When a diff changes a contract, sweep callers outside its fence (`e2e/`,
  `scripts/`) before merging.

## Project tracker

What to build, when and why lives in the private repo `eamonma/crossy-tracker`; clone it
beside this checkout. This repo keeps how things work. Never name tracker items, ideas or
strategy in this public repo, its PRs, issues or commits.

- Session start: `gh issue list -R eamonma/crossy-tracker -l now`, then `-l owner-action`,
  then `-l decision` (open ones are questions waiting on the owner).
- Before launching a subagent, save its brief in the tracker's `briefs/`, commit and push.
- When a PR opens for an item, comment `PR: eamonma/crossy#N` on it; after merges run the
  tracker's `bin/sweep --apply`.
- An owner ruling made in chat becomes a `decision` issue in the same turn. Taste still goes
  to `docs/design/brand-log/` too, as a new file.
- Anything only the owner can run is an `owner-action` issue with the exact command.

## Design taste

High-end and intentional: Verner Panton, the Eameses, space-age; claude.ai and
apple.com product pages as quality bars. Lead with a point of view and named
directions the owner can react to. Work that reads as AI slop gets killed, UI or
prose. The web UI is not a visual spec for other platforms.

Crosstopher, a crossword black square with eyes, is the brand character and the iOS
icon. Before any visual, icon, logo or brand work, read `docs/design/brand.md`: the
approved identity rules and the standing taste. The running log of what the owner liked
and rejected is `docs/design/brand-log/`, one file per reaction. When the owner reacts to
design work, add a new `docs/design/brand-log/YYYY-MM-DD-<slug>.md` (never edit
`brand.md` for a dated entry).

Website styling: read `apps/web/TOKENS.md` before writing any. Looks go in the component, on
the shared parts and tokens; a stylesheet is for page layout, motion and drawings.

## Recurring gotchas

- macOS is case-insensitive: sibling module basenames must differ in more than case
  (`PartyView.tsx` vs `partyView.ts` class of bug; three occurrences so far).
- Read gradle exit codes from gradle's own `$?`, never a piped tail's.

## Hard rules

- **Engine purity (INV-9)**: `packages/engine` imports nothing — no other workspace
  packages, no npm deps, no node builtins. No IO, clock, randomness, or ambient
  identity; timestamps and user ids arrive as data. Enforced by dependency-cruiser.
- **Layering**: dependencies point inward only. Apps may import `packages/*`; packages
  never import apps; apps never import each other.
- **A room's screen only gets smaller**: a feature goes in a module of its own and the screen says where it
  stands (`apps/web/src/ui/checkVote` is the pattern). `scripts/room-screen-lines.mjs` holds the count.
- **INV-6**: solutions never leave the server. Client-facing payloads are typed
  `ClientPuzzle` (no solution field). Never add runtime stripping as a substitute.
- **Single writer per table** (DESIGN.md §9). Cross-service schema changes are
  expand/contract, never a breaking rename in one deploy.
- **ASCII-only casing** everywhere values are normalized or compared; locale-aware
  casing is forbidden (INV-1).
- Test names cite the invariant they defend (`INV-n`) so coverage is greppable.
- `vectors/` and `packages/protocol` are shared normative ground: small, focused PRs
  reviewed against `PROTOCOL.md`. Vectors are written before implementations.
- A feature flag's name has a verb and says what happens when it is on (`stage-slop-endings`), never
  what it turns off (ANALYTICS.md, "Feature flags").
- No build orchestrator (turbo/nx) until it hurts. Plain pnpm workspaces.
