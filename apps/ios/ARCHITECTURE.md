---
status: descriptive
verified: 8eced56
---

# Crossy iOS Architecture

Status: draft 1, for owner review. Date: 2026-07-10.
Companions: `apps/ios/DESIGN.md` (look and feel), `apps/ios/EXPERIENCE.md` (product
and UX), `apps/ios/ROADMAP.md` (execution).

**Scope and precedence.** This document owns the app-internal architecture of
`apps/ios`: module graph, state formalism, concurrency, ports, persistence, and the
testing strategy that pins it all. It realizes the client contract the root
`DESIGN.md` section 4 already sets (protocol codec / store / views, three rings,
dependencies inward); it owns no semantics, which stay with `PROTOCOL.md` and
`vectors/`. Decisions carry AD numbers; **proposed** means adopted as the working
default, ratified by the owner merging this document.

## 1. The shape

The app is a modular monolith with one stateful core, the api/session fault line
replayed in miniature. Shell screens (Rooms, create, join, account) are plain CRUD
over REST: per-screen `@Observable` view models, boring on purpose. The room is a
stateful realtime core: one store per connected game, built as the client mirror of
the server's per-game actor. Pattern follows the nature of the context, not a
uniform ideology.

## 2. Module graph (AD-2)

SwiftPM targets; arrows point inward only; an undeclared import is a compile error,
so the target graph is the dependency-cruiser and the layering ceremony is one
`Package.swift`. Guard tests keep the hard rules greppable, as the vector runner
already does for engine purity.

| target                | ring             | imports                                                                            | contents                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| --------------------- | ---------------- | ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CrossyEngine`        | domain           | nothing                                                                            | reducer, navigation, comparator, completion, check-vote state machine (Vote.swift's `applyWithVote`, Wave 15.5), a grid's entries and numbers (`numberGrid`); pure (INV-9), grown only by vectored contract                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `CrossyStudio`        | domain           | Engine                                                                             | a puzzle being made (`design/studio/ARCHITECTURE.md`): its document, which keeps every field it came with, what is worked out from it (`derive`, `check`, `warnings`, `publishProblems`), what each command does, `merge`, and the bodies of the Studio's routes; pinned by `vectors/studio/`; pure, no Foundation; the only target with a maker's letters (INV-S10); nothing to do with the colour theme called Studio                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `CrossyStudioAccount` | application      | Studio                                                                             | a maker's puzzles on the phone and in their account (`design/studio/ARCHITECTURE.md`, section 4.3): the puzzles file (section 6), `SyncState`, a pure state machine with the time and the merge passed in, `MakerPuzzles` and `OpenPuzzle` over it, whose puzzle is whose, and `OpenPublishing`; the ports `AccountPort` and `PublishingPort`, which know no route or code; nothing in it is logged (INV-S11)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `CrossyStudioDesk`    | adapter          | nothing                                                                            | the open puzzle being worked on, as `packages/studio-desk` decides it (`design/studio/DESK.md`): `StudioDesk` runs that program in JavaScriptCore on the main thread and gives a screen typed values; `WebBeside` runs the filler and the definitions in a web view's process, and `QueueBeside` on a queue, for tests. The program is built from source and handed in as `StudioFiles`; its tests build it from the checkout, so `swift test` needs node and `pnpm install`. It decides nothing, and nothing in it is logged (INV-S11)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `CrossyStudioUI`      | adapter          | Studio, StudioAccount, StudioDesk, Store, Design, Copy, UI                         | the Studio's screens (`design/studio/PHONE.md`): `StudioDoor`, who is shown the way in and what there is of the Studio at each moment; `StudioHome`, one visit; `StudioRig`, the desk and its web view, which go when the visit ends; the app gives it `StudioPorts` and puts its pages on a stack of its own; a target apart from `CrossyUI`, which sees none of a maker's letters (INV-S10); nothing in it is logged (INV-S11)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `CrossyProtocol`      | domain edge      | Foundation                                                                         | Codable twins of every wire and REST payload, pinned by contract snapshots                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `CrossyStore`         | application      | Engine, Protocol                                                                   | GameStore, overlay, reconciliation, connection state machine; ports defined here as protocols                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `CrossyAPI`           | adapter          | Protocol, Studio, StudioAccount                                                    | REST client, auth session, Keychain, the issuer-pinned token handling; `StudioAccountHTTP`, one maker's puzzles and publishing over the Studio's routes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `CrossySession`       | adapter          | Store, Protocol, Party                                                             | `URLSessionWebSocketTask` transport implementing the store's port; `PartyLine`, which routes the room's playback frames off each connection to the party and sends `movePlayback`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `CrossyDesign`        | adapter          | Foundation                                                                         | tokens: grounds, roster, type scale, motion constants; shared with the widget extension                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `CrossyCopy`          | adapter          | Foundation                                                                         | every user-facing string: `Copy` accessors and en.lproj tables generated from `copy/*.yaml` (`docs/design/copy-catalog.md`); never hand-edited                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `CrossyUI`            | adapter          | Store, Design, Copy, Party, Crews, Slop, Floor, LongPlayer, FinishSound, Hand, Pen | SwiftUI views, Canvas grid, key deck, haptics; the room's chrome families (HoldToProposeButton, ShareCard); the vote to check the puzzle in `Vote/`, all of which `RoomVote` owns (in section 3 below; `design/check-vote/UX.md`), and in `FullBoard/` what is said of a full board that is wrong (U12 there; `vectors/full-board/says.json`); the Settings tree (SettingsScreen and one file per pushed page, over the pure SolvingTrace, ClueHopTrace and SwipePadVerdict, the Solving page rendered from SolvingSettingsRegistry; `design/settings/UX.md`); the endgame's remote in `Room/` (`RoomFollower` over the party fold and `EndgameHandle`), which no solve view names; crews in `Crews/` (`CrewsModel`, the one model for the account, over `CrewsPort`, which the app target fills with the §12d routes; `open(invitation:)`, `join(invitation:)` and `notificationReason` are where notifications come in); Slop in `Slop/` and the account's plan in `Plan/`, on like terms; a wide window's layouts in `Wide/` and the letter keys' one rule in `Keys/`, neither naming the other (`design/solve/UX.md`, "A wide window"); a letter in the hand it was written in, on every board in a room, in `Hands/`, and the Pencil in `Pen/` |
| `CrossyParty`         | domain           | Protocol                                                                           | the follower's fold over the room's playback (`follow`, PROTOCOL.md §9a): pure, pinned by `vectors/party/follow.json`, speaking CrossyProtocol's playback shapes; the party's port (`PartyLink`) the session implements; the room's own step stays the session's                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `CrossyCrews`         | domain           | Protocol                                                                           | the rules about crews a client runs (PROTOCOL.md §12d), pure: `placeInvitations`, `crewTitle`, `nearestCrew`, `tableSeats` and `longestIn`, pinned by `vectors/crews/`, and `InvitationTiming`, when `GET /invitations` is asked, with the time passed in                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `CrossySlop`          | domain           | Protocol                                                                           | what a waiting room's answer draws (PROTOCOL.md §12e), pure: `WaitScreen` and `AskedWords`, pinned by `vectors/slop/`, the patterns, the jokes' deal, and Snake                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `CrossyFloor`         | domain           | simd, Foundation, LongPlayer                                                       | a crew's solved puzzles laid round its table (PROTOCOL.md §12d, "Puzzles laid out"), pure: where each lies and what is under a point (`FloorPlan`, `FloorCamera`), and how the crystal, the slabs, the animals and the light move (`FloorWorld`), stepped with the time passed in; air hockey with the crystal (`Hockey/`, `design/crews/AIR-HOCKEY.md`), pinned by `vectors/air-hockey`; `CrossyUI/Floor` draws it in Metal and plays what is felt                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `CrossyLongPlayer`    | domain           | Foundation                                                                         | the back of a solved puzzle (`design/crews/LONG-PLAYER.md`), pure: where its line, its names and its words stand (`LongPlayer.plan`), and the two pictures a shader lights (`LongPlayer.bake`), by arithmetic alone; the twin of `packages/long-player`, file for file, pinned by `vectors/long-player/`; its numbers are that package's `long-player.json`, copied whole and held to it by a test; `CrossyUI/Floor/Back` bakes off the main thread and lights it in Metal                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `CrossyFinishSound`   | domain           | Foundation, Accelerate                                                             | the piano piece of a finish (`design/post-game/ENDGAME.md` section 5.11), pure: the notes read from a puzzle's black squares (`FinishNotes.read`), pinned by `vectors/finish-sound/`, and the piece put together from its files (`FinishPiece.of`); the twin of `packages/finish-sound`, whose `sounds` are copied whole and held to it by a test; `CrossyUI/FinishSound` says when it is heard and plays it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `CrossyShowSound`     | domain           | `CrossyStage`, `CrossyProtocol`, Foundation, Accelerate                            | what a show sounds like (PROTOCOL.md section 12, "A show"), pure: its fourteen sounds made from arithmetic (`ShowKit`), their room, and all that is heard of one show as one sound (`ShowScore`); the twin of `apps/web/src/art/ending/sound`, held to the numbers that the website keeps of its own (`heard.json`); `CrossyUI/FinishSound` says when it is heard and plays it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `CrossyHand`          | domain           | nothing                                                                            | a handwritten letter (`packages/hand/HAND.md`), pure: its bytes and its text (`Hand.read`, `bytes`, `text`), and the shape to fill, whole or up to a moment (`Hand.outline`); the twin of `packages/hand`, file for file, pinned by `vectors/hand/`; `Writing/` leaves out the points nobody can see (`Hand(written:)`), in Swift only, and nothing that reads or draws a letter uses it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `CrossyPen`           | domain           | Hand                                                                               | writing with a pen, pure: what it draws cut into letters (`PenLetters` over `PenGrid`), what is rubbed out, and two readings of a letter settled (`LetterReading`). Its ports are `LetterReader`, given a letter's lines and nothing else (INV-6), `PageReader`, which PencilKit fills in `CrossyUI/Pen/`, and `OwnLetters`, which nothing fills yet. It names no room, no store and no wire, and only `SelectionModel` sends what it reads (`PenFenceTests`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| app target            | composition root | everything                                                                         | wiring, navigation shell, scenePhase, universal links, Live Activity                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

The Live Activity ships as a widget extension importing `CrossyDesign` plus a small
shared attributes type; its exact home is formalized at Phase I5, recorded here so
the graph has no surprise edge.

An invitation as a notification (PROTOCOL.md section 12d) has its rules in the packages and
its system calls in the app target. `CrewNotification` reads one and says what a press does;
`PushRegistrar` keeps a phone and an account in step, and remembers in the Keychain what it
still has to tell the server, so a phone signed out with no network is forgotten later and a
phone signed in again is not. `PushSigning` reads which of Apple's hosts takes the build's
tokens from its provisioning profile, never from Debug or Release. `CrewNotifications` in
the app holds the permission, the two buttons and the press the shell has still to act on.
The process has one `ArrivalModel` (`shared`), because a press can start the app with no screen.

Where a person is in the signed-in app is one value, `Whereabouts` (`CrossyUI/Shell/`): the
tab, what stands over each list, the room chosen last, the sheet that is up and what waits to
open. Every way in and out is an `Event`, and `take` alone says where it leads, so the app
target's shell only draws it. It knows nothing of the window's size. A narrow window is the
phone's tabs over it, and a wide one is `WideHome` (`CrossyUI/Home/`), the system's split
view at the root of its navigation stack, which takes the phone's own pages as they are.
`HomeWindow` says which, by width.

A puzzle file, chosen on Puzzles or opened in another app, goes through `CrossyUI/Files/`. `PuzzleFilesModel` takes it
from there to the server: `PuzzleFileReader` fetches and reads it, within the size the server takes,
`PuzzleFileShelf` keeps it on the phone until the server has answered, and `PuzzleFile.body` says which format it is
sent as, from how the file begins. Nothing reads further than that, because the answers are in it (INV-6), and nothing
of it is logged. The app target fills `PuzzleFilesPort` and says where the person is taken.

## 3. The GameStore (AD-1)

The session service's core insight was that the Game aggregate needs a runtime: one
mailbox, single writer, total order. The client has the same need in miniature.

One `GameStore` per connected game. It consumes a single `AsyncStream` of inbound
messages from the transport port; that one consumption loop is the client-side
mailbox, so event application and local intents interleave in one total order. The
store owns sequenced state, the optimistic overlay, the connection state machine,
presence, and the derived timer origin; it applies the reconciliation rules the
client-store vectors pin (INV-10: sequenced state plus overlay, nothing else); it
calls the engine synchronously for navigation and optimistic echo; and it publishes
a render model that views are pure functions of. Intents flow in, render models
flow out, effects live behind ports.

**Rejected: TCA.** It would put a third-party framework at the app's spine
(major-version churn, macros, its own idioms) to provide a reducer formalism we
already have: the vectors are our formalism, and the domain core is already pure
and pinned. The repo's ethos is no framework until it hurts, and TCA also makes
every subagent diff harder to review, because correctness hides behind library
idioms instead of sitting in plain Swift.

**Rejected: MVVM everywhere.** Game state is one shared, sequenced truth.
Fragmenting it across per-screen view models is how double sources of truth and
INV-10 violations creep in. MVVM survives exactly where its cohesion is right: the
CRUD shell.

**The honest cost** of owning the formalism: no community documentation, and
badly reinventing TCA is a real failure mode. Bounded three ways: the store's
behavior is pinned by shared vectors that fail CI on drift, the scope is one store
rather than a framework, and the server actor is the working precedent for the
shape.

### A feature of a room

`SolveScreen` places things and passes on what the hands do. A feature that stands in the room has an
owner of its own. The check vote (`Vote/`), calls to the room (`Flare/`), asking about a clue (`Asks/`) and reacting
(`Reactions/`) have one:

- `RoomVote`, `RoomFlare`, `RoomAsking` and `RoomReactions` have all of their feature's state in the room and decide
  everything about it. Each is given what it needs by name, such as the store, a clock and what it is felt and heard by
  (`RoomSenses`), so its tests run all of it with no screen. What of asking outlives the screen is `AskRoomModel`'s.
- `VoteLayer`, `FlareLayer`, `AskLayer`, and for the fan `ReactionKeyFan`, draw them. Their `Listens` are how they hear
  what the store keeps and what the room is.
- The rest of the room reads `footprint` and nothing else of them, such as whether there are words for the clue bar. Of
  the reactions it reads the stickers and whether the fan is open.
- `CrewsAtFinish` has what a finished room offers its people's crews, from the finish until the room is left.
  `FinishOffers` hears the room for it and has its sheet and its question.
- `FinishAnswers` (`Finish/`) asks for what a finished room is drawn with, each of the three once, and says from them
  what its letters are and whose each square is.
- `RoomFinish` (`Finish/`) is the moment that the puzzle is solved: what it waits for, and its haptic, sound, bloom and
  confetti, each once. It is at one `stage` at a time, read from the room and from what it has given.
- `FinishedPage` (`Finish/`) is the page that a solved room stands on. It hears what `EndgameSurface` says of itself, has
  the page's clue list and answers what the room asks of it. `FinishedPageLayer` gives the page what each owner has.
- What two features both want is settled by a function of its own. `ClueBarWords` says who has the clue bar's words.
- Each of the store's callbacks has one listener: the vote's four are `RoomVote`'s, `onFlare` is `RoomFlare`'s,
  `onAsked` is `RoomAsking`'s, `onReaction` is `RoomReactions`' and `onLiveFill` is Crosstopher's.

## 4. Ports and adapters

Ports are protocols defined in `CrossyStore` (the inner ring names what it needs);
adapters implement them outward.

- **Transport**: connect, an `AsyncStream` of inbound frames, async send, close.
  `CrossySession` implements it. The reconnect _logic_ (which state, which attempt,
  what the backoff schedule says) is pure store code where the vectors can pin it;
  the adapter only sleeps, jitters, and dials.
- **TokenProvider**: an async current-token accessor. `CrossyAPI` implements it
  over the Keychain session, honoring the pinned ref-domain issuer
  (deploy/README.md).
- **Haptics and celebration** effects: thin ports so the store can request a tick
  without importing UIKit, and tests can assert the request without a device.
- The app target is the composition root: it wires adapters into stores and owns
  nothing else of substance.

## 5. Concurrency (AD-3)

The GameStore is `@MainActor` and `@Observable`. Rationale: SwiftUI reads it
synchronously with no hop; worst-case event rates (a lively room is tens of frames
a second) are trivial for the main thread; and apply is O(1) per event by
construction. The transport adapter runs off-main (its own task/actor), parses
JSON there, and delivers typed messages across the stream, so the main thread sees
only cheap state transitions. The named alternative, an isolated store actor with a
published snapshot, buys thread independence the event rates do not justify and
pays an await on every view read; it is rejected for v1 and revisited only if
profiling on a 25x25 with a full room disagrees.

**An async function is never a default argument.** A wait that tests replace is
`sleep: (... async throws -> Void)? = nil`, and the body has
`sleep ?? { try await Task.sleep(for: $0) }`. Swift writes a default out again in every
module that leaves the argument off. In a debug build those copies ask for different
amounts of room, and the linker of `swift test` can keep one copy's function with
another's size (swiftlang/swift#92017). The function then writes past its room and the
process aborts at its next wait. `AsyncDefaultFenceTests` holds the rule.

## 6. Persistence (AD-4)

No game-state database in v1: no SwiftData, no CoreData, no local model of sequenced
board state. The server is the system of record, a full resync costs about 3 KB
compressed (PROTOCOL.md section 1), and persisting game state would quietly reinvent
the offline posture D19 deliberately deferred.

What does persist is narrow, client-local, and never a shadow of the shared truth:

- **`NavigationSettingsStore`** (CrossyUI): per-device typing and swipe preferences in
  UserDefaults, off the wire entirely (INV-6 untouched; nothing here is a game mutation).
- **`ReactionSetStore`** (CrossyUI): a UserDefaults mirror of the account's reaction set
  from `GET /me`, cached so a cold start offline still shows the last-known five. A
  mirror, never a writer; `PATCH /me` is the single write path (D25).
- **`IslandAvatarStore`** (Crossy/Shared): downscaled avatar PNGs written to the App
  Group container via FileManager, so the widget renders island pucks with no network
  and no async load. The colored initial is always the floor.

Each is a lightweight preference or cache entering behind its own seam, not a schema
the GameStore knows about. Cache further when it hurts, still as an adapter behind a port.

A maker's puzzles are the exception, because for them the phone is the first copy and the
account the second. **`PuzzleDatabase`** (CrossyStudioAccount) is one SQLite file in
Application Support, written at every change before anything is sent, in transactions that
are on the disk when they return: a kill leaves the puzzle as it was before a letter or
after it. The document, what the account last confirmed, and a call that has no answer yet
are in the same file, so they cannot disagree. It holds the puzzles of everyone who has
signed in on the phone, each with its owner, and shows a maker their own and nobody's
(INV-S10). The file is in the phone's backups: a puzzle made signed out is nowhere else,
and one that is in an account is merged with the account's copy after a restore. It is
encrypted until the phone is first unlocked after a restart. When the file says no, on a
full phone, what was typed waits in memory and in a small file beside it
(`UnsavedPuzzles`), and is taken up when the puzzle next opens.

## 7. Replay is the superpower

Because the store is pure over an injected transport, the room runs anywhere. Tests
feed it the client-store vectors. Xcode previews feed it a scripted transport, so
the full solve screen renders live fixtures with no server. And because replay is
deterministic (INV-1), any real game's `cell_events` can be replayed through the
store as a preview fixture: cursors, flashes, completion, the mosaic, all exactly
as they happened. Taste iteration on the grid and motion happens against real
solves at zero infrastructure cost. This property is worth more than any framework
and is defended by the same vectors that create it.

## 8. Project shell (AD-5)

A thin, committed `.xcodeproj` whose sources live in the SwiftPM package; the
project file exists to hold the app target, entitlements, and the widget extension,
and it changes rarely. It is created once by the owner in Xcode (the first-time
provisioning exception in `CLAUDE.md`), then maintained as config. No project
generators until it hurts, mirroring the root's no-orchestrator rule.

## 9. Testing

- **Client-store vectors** run in XCTest against `CrossyStore`: overlay clear on
  echo and on non-fatal error, gap to sync, crash rollback, reconciliation against
  `recentCommandIds` with `agedOut` as case input. This drains the `client-store`
  foreign family from `vectors.skip.json` into a bound consumer, per that
  manifest's own rules. This is the drift fence between the web and iOS stores.
- **Contract snapshots** pin `CrossyProtocol` against the schemas in
  `packages/protocol` (the D04 hand-kept-twin pattern).
- **Integration** (roadmap I1e): the local stack, an injected token, a real socket
  round trip; teardown and orphan sweep are part of the harness.
- **Canvas goldens** for the grid's module rules are deferred and named here so
  the gap is visible; the web grid carries the same rules with no image goldens
  either, and the rules themselves live in root DESIGN.md section 10.

## 10. Decision log

- **AD-1 The room runs on our own store formalism, not TCA** (proposed). The
  client mirror of the server actor: one mailbox, one writer, vector-pinned.
  Rejected: TCA, MVVM-everywhere (section 3).
- **AD-2 Module graph as tabled in section 2** (proposed). The compiler is the
  boundary lint.
- **AD-3 The GameStore is MainActor** (proposed). Revisit only on profiling
  evidence; the dedicated-actor alternative is named in section 5.
- **AD-4 No game-state database in v1** (amended). No SwiftData/CoreData model of
  sequenced state; the Keychain session plus three lightweight client-local stores
  (typing prefs, the reaction-set mirror, the island avatar cache; section 6). Cache
  further when it hurts, behind a port.
- **AD-5 Thin committed Xcode project over SwiftPM sources; no generators**
  (proposed). Created once by the owner; provisioning exception.
- **AD-6 Reconnect logic is store code; adapters only sleep, jitter, and dial**
  (proposed). Keeps the state machine under the vectors.
- **AD-7 Pattern per context: MVVM shell, single-store room** (proposed). The
  api/session fault line in miniature.
