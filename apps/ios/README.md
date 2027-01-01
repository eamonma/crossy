---
status: descriptive
verified: 8eced56
---

# apps/ios

A SwiftPM package plus a thin, committed Xcode project (`Crossy/Crossy.xcodeproj`,
ARCHITECTURE.md AD-5). The package holds seven library targets; the project holds the app
target and the `CrossyWidgets` extension (the Live Activity). This file is orientation
only; ARCHITECTURE.md §2 (AD-2) owns the module graph and the ring rules.

## Targets

`Package.swift` declares its libraries, each with a matching test target:

- **`CrossyEngine`**: the pure crossword domain, the Swift twin of `packages/engine`
  (INV-9: imports nothing; timestamps and user ids arrive as data). Implemented, bound,
  and green.
- **`CrossyStudio`**: a puzzle being made: its document and every rule of it, the Swift twin
  of `packages/studio`, green on `vectors/studio`.
  Pure, no Foundation.
- **`CrossyStudioAccount`**: those puzzles kept on the phone and in step with the maker's
  account, and publishing them; the twin of `apps/web/src/studio/account`.
- **`CrossyStudioDesk`**: one of those puzzles being worked on: runs `packages/studio-desk`, which
  decides everything, and gives a screen typed values. Green on `vectors/studio/desk`. Its tests
  build the program from the checkout, so they need node and `pnpm install`.
- **`CrossyStudioUI`**: the Studio's screens and the way into them (`design/studio/PHONE.md`). Its tests
  build the program as well.
- **`CrossyProtocol`**: Codable twins of every wire and REST payload, pinned by contract
  snapshots; what an invitation's notification says and what a press on one does.
- **`CrossyStore`**: GameStore, optimistic overlay, reconciliation, the connection state
  machine; the store ports are protocols defined here.
- **`CrossyAPI`**: REST client, auth session, Keychain, issuer-pinned tokens, and which account
  this phone is sent notifications for (`PushRegistrar`).
- **`CrossySession`**: the `URLSessionWebSocketTask` transport implementing the store's port.
- **`CrossyDesign`**: tokens (grounds, roster, type scale, motion); shared with the widget.
- **`CrossyUI`**: SwiftUI views, the Canvas grid, the key deck, haptics.
- **`CrossyParty`**: the follower's pure fold over the room's playback, green on
  `vectors/party/follow.json`. Foundation only; not yet wired into the app.
- **`CrossyCrews`**: the pure rules about crews, green on the parts of `vectors/crews` a
  client runs, and the timing of `GET /invitations`. Drawn by `CrossyUI/Crews`.
- **`CrossyFloor`**: a crew's solved puzzles laid round its table, pure: where each lies, and how the crystal, the
  slabs, the animals, the table and the light move, stepped with the time passed in. Drawn in Metal by
  `CrossyUI/Floor`.
- **`CrossySlop`**: what a waiting room shows, green on `vectors/slop`, with its patterns and Snake. Drawn by
  `CrossyUI/Slop`.
- **`CrossyBoards`**: a dressed puzzle's boards: what of them can be read, where everything is at a given millisecond
  and what a drawing paints, green on `vectors/boards`. It is told the time and draws nothing.
- **`CrossyStage`**: the same for a show a board puts on once it is solved, green on `vectors/stage`.
- **`CrossyShowSound`**: what such a show sounds like, held to the website's own numbers.

`VectorRunnerTests` runs the conformance vectors; the other seven suites
(`CrossyProtocolTests` through `CrossyUITests`) pin their own targets.

## Run

```
pnpm install                                # the app carries the Studio's program, built from packages/
swift test --package-path apps/ios          # vectors plus every unit suite
# app target (signing disabled, simulator):
xcodebuild build -project apps/ios/Crossy/Crossy.xcodeproj -scheme Crossy \
  -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO
# app UI tests (CrossyAppUITests: the room on its offline fixtures, a booted simulator):
xcodebuild test -project apps/ios/Crossy/Crossy.xcodeproj -scheme Crossy \
  -destination 'platform=iOS Simulator,name=iPhone 18 Pro' \
  -only-testing:CrossyAppUITests/DeckKeyboardUITests
```

Crews without a server: launch with `-i3Fixture -i3SignedIn -i3Crews three` (the other states are
listed in `Crossy/Crossy/Crews/FixtureCrews.swift`; `CrewsWalk` walks them).
Rooms without a server: the same with `-i3Rooms some` (`Crossy/Crossy/Home/FixtureHome.swift`, `WideHomeWalk`, which
needs an iPad).
Slop without a server: `-i3Fixture -i3SignedIn -i3Slop ask` (`Crossy/Crossy/Slop/FixtureSlop.swift`, `SlopWalk`).
A plan without a server: the same with `-i3Plan deluxe` (`Crossy/Crossy/Plan/FixturePlan.swift`, `PlanWalk`).
The Studio without a server: `-i3Fixture -i3SignedIn -i3Studio -i3Tab puzzles`
(`Crossy/Crossy/Studio/FixtureStudio.swift`, `StudioWalk`).

`CrossyAppUITests` is the app's XCUITest bundle (not the package's `CrossyUITests`, which
is unit tests for `CrossyUI`). `DeckKeyboardUITests` holds the deck's claim on the system
keyboard; `DeckMotionWalks` walks the deck's motion for a screen recording and asserts
little. It runs locally, not in CI.

## Vector runner

`VectorRunnerTests` mirrors `packages/engine/src/vectors.test.ts`: it discovers every
family under `vectors/v1`, decodes every case with Codable structs, and gates on a checked
skip manifest. Discovery and shape validation are hard pass/fail; the manifest is checked,
not trusted.

The engine is bound. `EngineBindings.bound` is `reducer`, `navigation`, `comparator`,
`completion`, `check`, `numbering` (EngineBindings.swift): six families, none skipped, each with a
`case` in `run` that parses the vector, calls `CrossyEngine`, and asserts the vector's
`then`. Binding a family is a compile-time act (a `case` cannot name a symbol that does not
exist yet), so `bound` is the checked mirror the guard tests read.

`vectors.skip.json` carries two disjoint buckets. `families` (skipped-until-engine) is
empty: the Wave 3 port bound four families (reducer, comparator, navigation, completion)
and drained it; Wave 15.1 unbound `check` when the contract was rewritten to the
attributed-majority vote; Wave 15.5 ported the vote state machine (`applyWithVote`) and
rebound it. A per-family guard fails the build if a bound family reappears there. `foreign.families` are `client-store`
and `clue-runs`: consumers that are never the engine (the store; the clue-run renderer),
shape-validated here but executed by their own suites. A family that reaches `run` with no
binding falls through to `.noEngineBinding`; that path is now the foreign honest-failure
guard only.

## CI

`.github/workflows/ios.yml` runs `swift test` on `macos-26`, pinned (not `macos-latest`), and builds
the app on `xcode-27`: the Pencil's reader is PencilKit's from iOS 27. An older Xcode builds the app
without it and warns, and the job fails if the built app has no reader. Two jobs run per iOS-touching
push, path-filtered to `apps/ios/**`, `vectors/**` and the packages the Studio's program is built from: `swift test` (the vector runner plus
the unit suites) and a signing-disabled simulator build of the app target. See the file for
why the Swift port runs on macOS rather than piggybacking on the Ubuntu JS job.
