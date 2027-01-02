---
status: descriptive
verified: ed77d8e6
---

# Crossy Android Architecture

Status: draft 1, written during the overnight port (2026-07-13). Owner review pending.
This is a **delta document**: `apps/ios/ARCHITECTURE.md` is the base spec. Everything
there holds here unless a section below says otherwise. Decision numbers continue the
iOS log as AAD-n (Android Architecture Decision).

## What carries over unchanged

- The shape (§1): modular monolith, CRUD shell as plain per-screen view models, one
  stateful store per connected game mirroring the server actor.
- The GameStore formalism (§3, AD-1): one inbound consumption loop as the client-side
  mailbox, sequenced state plus optimistic overlay (INV-10), engine called
  synchronously, render models out, effects behind ports. No TCA-equivalent
  (no Redux/MVI framework); the vectors are the formalism.
- Ports and adapters (§4, AD-6): ports defined in `:store`, adapters outward,
  reconnect logic is store code, adapters only sleep, jitter, and dial.
- Persistence (§6, AD-4 as amended): no game-state DB. The Keystore token store plus
  client-local prefs and caches: NavigationSettingsStore (typing + swipe),
  ReactionSettingsStore, the OkHttp avatar cache.
- Replay (§7): the store is pure over an injected transport; previews and tests feed
  it scripted frames or real `cell_events`.
- Testing (§9): client-store vectors against `:store`, contract snapshots against
  `packages/protocol` fixtures, integration harness against the local stack.

## Building from a clone

JDK 21, the Android SDK (`ANDROID_HOME`, or `sdk.dir` in `apps/android/local.properties`) and the Node of `.node-version`,
which Gradle has to find on its `PATH`. Then:

```sh
corepack pnpm install
cd apps/android
./gradlew :app:assembleProdDebug
```

Node is for the Studio, whose program Gradle builds from `packages/` (`studioProgram`) and builds again when anything there
changes. Run the first line again after a pull that changes `pnpm-lock.yaml`. Without node or that line, the build stops and
says what to run.

## Module graph (AAD-1, mirrors AD-2)

Gradle modules; arrows point inward only. An undeclared module dependency is an
unresolved import at compile time, so `settings.gradle.kts` plus each module's
dependency block is the dependency-cruiser, exactly as `Package.swift` is on iOS.

| module           | ring             | imports                                                                                           | iOS twin              | JVM-pure |
| ---------------- | ---------------- | ------------------------------------------------------------------------------------------------- | --------------------- | -------- |
| `:engine`        | domain           | nothing                                                                                           | `CrossyEngine`        | yes      |
| `:protocol`      | domain edge      | kotlinx.ser                                                                                       | `CrossyProtocol`      | yes      |
| `:store`         | application      | engine, protocol                                                                                  | `CrossyStore`         | yes      |
| `:api`           | adapter          | protocol, studioaccount                                                                           | `CrossyAPI`           | yes      |
| `:session`       | adapter          | store, protocol                                                                                   | `CrossySession`       | yes      |
| `:design`        | adapter          | nothing                                                                                           | `CrossyDesign`        | yes      |
| `:party`         | domain           | nothing                                                                                           | none yet              | yes      |
| `:crews`         | domain           | protocol                                                                                          | `CrossyCrews`         | yes      |
| `:slop`          | domain           | protocol                                                                                          | `CrossySlop`          | yes      |
| `:floor`         | domain           | kotlinx.ser                                                                                       | `CrossyFloor`         | yes      |
| `:longplayer`    | domain           | kotlinx.ser                                                                                       | none yet              | yes      |
| `:finishsound`   | domain           | nothing                                                                                           | `CrossyFinishSound`   | yes      |
| `:hand`          | domain           | nothing                                                                                           | `CrossyHand`          | yes      |
| `:studio`        | domain           | engine, kotlinx.ser                                                                               | `CrossyStudio`        | yes      |
| `:studioaccount` | application      | studio, coroutines, androidx.sqlite                                                               | `CrossyStudioAccount` | yes      |
| `:boards`        | domain           | kotlinx.ser                                                                                       | `CrossyBoards`        | yes      |
| `:stage`         | domain           | boards                                                                                            | `CrossyStage`         | yes      |
| `:showsound`     | domain           | stage                                                                                             | `CrossyShowSound`     | yes      |
| `:studiodesk`    | adapter          | studio, coroutines, androidx.javascriptengine                                                     | `CrossyStudioDesk`    | no       |
| `:studioui`      | adapter          | studiodesk, studioaccount, ui, design                                                             | `CrossyStudioUI`      | no       |
| `:ui`            | adapter          | store, design, party, crews, slop, floor, longplayer, finishsound, boards, stage, showsound, hand | `CrossyUI`            | no       |
| `:app`           | composition root | everything                                                                                        | app target            | no       |

`:engine` carries the D32 vote machine (Vote.kt ports `applyWithVote`, #320); the
`families` list in `apps/android/vectors.skip.json` is drained to `[]`, so every
engine vector family executes against `:engine`.

`:party` carries `follow`, the follower's fold over the room's playback, green on every
case of `vectors/party/follow.json`, the shown word's included. Like `:engine` it declares
no main dependency (a guard test reads its build file), so it keeps plain twins of the
playback shapes it reads instead of importing `:protocol`'s serializable ones. `:ui`'s
`RoomFollower` wires it into the endgame: it maps the store's playback frames and the player's
touches onto the fold, and the fold's effects onto the player and the wire.

`:crews` carries the rules of crews and their invitations: what a crew is called, the nearest crew
to some people, who sits where at the table, which invitation shows and where, and when the list is
asked for again. It runs the `vectors/crews` files their README gives a client. No IO, no clock (the
time is an argument), no Android. `:ui`'s `CrewsModel` wires it in: it tells the timing and the
placement where the person is, and does what they answer over the `CrewsPort` that `:app` fills.

`:slop` carries the rules of a puzzle being made: what may be typed, what a screen draws for an
answer, how the patterns tried are played, which joke is on, and snake. It runs `vectors/slop`'s
`screen` and `asked` cases. No IO, no clock, no chance of its own (a roll is an argument), no Android.
`:ui`'s `crossy.ui.slop` wires it in over the `SlopPort` that `:app` fills.

`:ui`'s `crossy.ui.files` takes a puzzle file from the press on it to the server: which format it is sent as, by how it
begins and no further (INV-6), what is said of it, and `PuzzleFilesModel`, which holds the files on their way.
`:app`'s `crossy.app.files` has the phone's side: what an intent lends, reading it, and the shelf on disk. There is one
model in the process (`CrossyApplication`), since a lent file has to be read whether or not a screen is up. Nothing of a
file is logged.

`:floor` carries how a crew's solved puzzles lie round its table and how everything on that floor moves
(PROTOCOL.md 12d, "Puzzles laid out"): the crystal, the slabs, the animals, the table that is turned back in
time, the bell and the light, stepped with the time passed in, with what is felt and heard told as numbers. Its one
dependency reads air hockey's numbers and writes a match down. Its tests are iOS CrossyFloorTests in Kotlin, the approved feel among
them (`FloorFeelTests`). How a puzzle turns, tips and goes home in the hand is `design/crews/PUZZLE-IN-HAND.md`:
`FloorHeld` has the hand and `FloorHome` the way down, and `FloorRoundTests` runs `vectors/puzzle-in-hand`. The
table and its chairs stand over the puzzles round them once the table is up, so nothing there goes up:
`FloorFurnitureTests` holds that for every crew and count. `FloorRings` has the months, which a slow hand lights one of: the
iPhone's rules and numbers, with the rim's speed taken over a whole frame, since a finger is told of between frames and not
between steps. It is asked in every step and makes nothing for the collector (`FloorRingsTests`).

Air hockey is there too (`design/crews/AIR-HOCKEY.md`): `HockeyRink`, `HockeyPuck` and `HockeyMind` are the physics and
the animals and run `vectors/air-hockey`, `HockeyMatch` is a match, which is one value, and `HockeyDoor`, `FloorMallets` and
`FloorHockey` are the way in and the rink on the floor. Its numbers are a copy of `packages/air-hockey/air-hockey.json`,
whole, with a test that holds the copy to it. A match makes nothing for the collector to clear away.

`:longplayer` carries what is on the back of a solved puzzle (`design/crews/LONG-PLAYER.md`): the website's
`packages/long-player` function by function, laid out and baked to two pictures by arithmetic alone. It runs
every file of `vectors/long-player`. Its numbers are a copy of that package's `long-player.json`, whole, and a
test holds the copy to it: change the one, copy it to
`longplayer/src/main/resources/crossy/longplayer/`. Its one dependency reads that file.

`:finishsound` carries the piano piece of a finish (`design/post-game/ENDGAME.md` section 5.11): the notes read from a
puzzle's black squares, and the piece as one sound out of its files. It runs `vectors/finish-sound`, and depends on
nothing. The files are `packages/finish-sound/sounds` itself, a folder of `:ui`'s assets, so there is no copy to hold to
it. `:ui`'s `crossy.ui.finishsound` decodes them, says when the piece is heard, and plays it. Its decoding is tested on
an emulator (`FinishSoundFilesTests`), which CI does not run.

`:hand` carries a handwritten letter (`packages/hand/HAND.md`): its bytes, its text and the shape to fill, whole or up
to a moment. It is the website's `packages/hand` function by function and runs every file of `vectors/hand`. Like
`:engine` it declares no main dependency, and its guard test holds that.

`:boards` carries a dressed puzzle (PROTOCOL.md section 12, "A strip of boards"): how a layer, a drawing or a strip is
read, where everything on a strip is at a millisecond, and which shapes a drawing paints. It is the player's half of
`packages/boards` and runs the files of `vectors/boards` marked "player"; `steps.json` and `cut.json` are the server's.
`:ui`'s `crossy.ui.pictures` draws it on the board people solve on: once, away from the main thread, into pictures that
`CrossyGrid` lays under everything that says something, each open square holding back what its letter needs.
`crossy.ui.ending` is what a solved puzzle ends with. `PuzzleEnding` is the host: when one plays, what waits for it, and
how it is skipped and replayed. `EndingPiece` is a thing that plays there and `EndingStage` its canvas; each kind is read
and opened in `EndingAnswer`. `StripEnding` is a strip of boards, with all that never moves drawn once. `PicturesEnding` is
a maker's own pictures, whose files `Film` takes apart, since the system plays a moving one by its own clock. The puzzles
in `fixtures/boards` are written by `apps/web/scripts/android-boards.ts` and `scripts/moonrise.py`, for the tests and for
the debug build's `DressedLabActivity`, which also logs an ending's frame times.

`:stage` carries a show, what a board puts on once its puzzle is solved (PROTOCOL.md section 12, "A show"): what is left
of one as it was sent, and where everything is at a moment, as plain data in the order it is painted. It is the website's
`packages/stage` and runs every file of `vectors/stage`. It is told the time and has no clock. A prop's path
and a show's numbers are read as `:boards` reads them.

`:showsound` carries what a show sounds like: the website's fourteen sounds and their room, made from the same arithmetic,
and all that is heard of one show as one sound, to be started once. Its tests hold every sound to the numbers that the
website keeps of its own (`apps/web/src/art/ending/sound/heard.json`).

`:ui` plays a show as one kind of ending. `ShowEnding` in `crossy.ui.ending` is the piece that the host plays, and
`crossy.ui.show` draws it: `ShowMoment` says what is no longer as the board has it, and only that is drawn. The board at
rest and the squares that changed are each one picture (`ShowSheet`) that the graphics chip keeps until something else is on
it. Every letter is an outline, set once. Its faces are `packages/slop`'s files, which the build puts among the assets.
`crossy.ui.finishsound` has it heard, by the finish's rules and off the finish's switch, and a show that was heard takes the
place of the finish's piece. A debug build has the website's sample shows on a bench, from the link
`crossy://debug-show` (`ShowLabActivity`), and from there each in a room with one letter to go (`DressedLabActivity`).

`:studio` carries the rules of a puzzle being made that hold with no desk to ask (`design/studio/ARCHITECTURE.md`): what a
sound document is, opening an old one, two devices' changes as one, what stops a puzzle being published, and the short
string that tells whether a published one has changed. A document is the JSON it came as, so a field this app does not know
goes back as it was written (INV-S15). Every other rule is the desk's (`design/studio/DESK.md`), which the app runs and does
not port: `studio/vectors.skip.json` lists those files of `vectors/studio` with the reason for each, and
`ProgramVectorTests` plays every file, those included, against the program the app ships with, which node runs for it.

`:studioaccount` keeps a maker's puzzles on the phone and in step with their account, and publishes them (sections 4.3 and 5
of the same document). `PuzzleDatabase` is one SQLite file, written at every change before anything is sent and only from the
revision a save names (INV-S6). `SyncState` is pure, with the time and the merge passed in, and `RunningSync` does what it
decides, with what is remembered written down before each call. `MakerPuzzles` is one list of what is on the phone and in the
account, and whose puzzle is whose (INV-S10); `OpenPuzzle` is one open page, and `OpenPublishing` its press of Publish, whose
key outlives the app. Everything but the storage runs on one thread, the scope in `StudioTime`, whose dispatcher is the main
one and not the immediate one. SQLite comes with the app (`BundledSQLiteDriver`): undo steps run to megabytes, and the
phone's own reads no row past two. `:api`'s `StudioAccountHttp` fills both ports over the routes of PROTOCOL.md section 12c.
Nothing here needs the desk: the list, saving and syncing work on a phone that cannot run it.

`:studiodesk` runs the open puzzle: `packages/studio-desk` itself (`design/studio/DESK.md`), in Android's JavaScript sandbox,
which is V8 out of the phone's WebView in a process of its own. `StudioDesk` carries messages, timers and ids and decides
nothing. Everything asked of it waits in one line, and leaves the line once it is answered and its document is the
listener's. So when the system ends the process, what was being done is done again in a new one on the last document there
was: no letter is lost and none is typed twice. Three things hold this up:

- `SandboxHost` is the only owner of the sandbox, and never closes an engine in it by itself. Closing one while another is
  open crashed the process in more than half of the tries. It ends the whole sandbox, which never did.
- It needs WebView 113 (2023), and asks the sandbox what it can do, not which version it is. An older one is
  `EngineTrouble.OLD_WEBVIEW`, for a screen to say; the puzzles, their saving and syncing need none of this.
- The word list and searches take most of the memory, and only ending the process gives it back: with a 21, 45 MB for the
  desk, 70 with the words, 108 after a search. So when nobody fills for 30 seconds the process goes, and the next press
  starts one again with the desk alone.

The program and the word list are assets the build makes (`studioAssets`), so there is no copy of either to keep in step. `ScenarioTests`
plays every scenario of `vectors/studio/desk` with node for an engine, and `SandboxTests` plays them in the sandbox, kills its
process in the middle of presses, a search and a save, and logs times and sizes. That one needs an emulator, and CI does not
run it: `./gradlew :studiodesk:connectedDebugAndroidTest`.

`:studioui` is the Studio's screens: the list of puzzles, and the open one with its steps. `StudioDoor` is all there is of it
before somebody goes in: who it is shown to, and whether their account is being deleted. `StudioHome` is one visit, and
outlives the screens over it, so turning the phone closes no puzzle; `StudioPuzzle` is the open one, which joins the desk to
the page that keeps it. A letter is drawn, then written down, and only then is the next press taken, so an app that is killed
can lose the letter that is being written and no other. `KilledAppTests` kills one twelve times to hold that, on an emulator, and
twelve times more with a save to the account on its way.
`StudioPuzzle` has the press of Publish too, as `OpenPublishing` keeps it, and says what came of one that is answered while the
maker is at another step. `standingOf` is the one place that says where a puzzle stands and what comes next, and offers no press
the desk calls not ready: the desk knows errors, such as those of a look, that `:studio` does not.
The grid draws from a `GridScene`, which `GridMotion` moves: autofill's letters become the puzzle's when the last of them is in
the grid, or at once when nobody is looking any more.
The keys are `:ui`'s own, at the solving room's frames on a phone that stands; `StudioLayout` has the grid beside the panel on a
wide screen and lower keys on a small one, and the grid is there in all of them. The grid is its own, since a maker's square
says more than a solver's, and `GridHands` is what a finger on it does. `StudioInApp` in `:app` gives it the account and a
folder, and `StudioLabActivity` is the same screens over an account that is made up, in a debug build.

The desk answers from another process, so a letter can be on its way when another device's changes arrive, and what comes back
is the whole puzzle as it was. So an answer from the account waits until nothing is in the desk's line (`PuzzleEditor.isQuiet`),
and the changes go into the line ahead of the next press. The iPhone and the website need no such wait: their desk answers in the
same turn.

`:ui`'s `crossy.ui.floor` draws the floor in OpenGL ES 3, with no library, on a surface under the page.
`FloorStage` has the floor and belongs to the page: `:app` keeps it in `Screen.CrewFloor`, so a room opened over
it comes back to the same puzzle in the hand, and a view is only somewhere to draw. The floor moves on the main
thread, and each frame is handed as numbers (`FloorNumbers`) to the one thread that has the graphics chip
(`FloorShop`), which the picture on the crew's page shares. A frame is drawn only while something moves.
`FloorStart` watches for the first one: none in five seconds and everything is made once more from nothing, and
then the puzzles are shown as a list. Android may take the chip from an app behind another, and what was on it
is made again from what is known. `FloorPace` draws fewer points where a phone cannot keep up, then sixty frames
where a screen asks for more. The back of a puzzle is baked on a thread of its own from when that is pressed
(`FloorBaker`), the last three are kept on the chip and nowhere else, and `FloorBackLight` lights the one in the
hand. The drawing is tested on an emulator (`FloorRendererTests`, and `FloorBackTests` against the reference pictures; `ui/src/androidTest`),
which CI does not run: `./gradlew :ui:connectedDebugAndroidTest`; `FloorStills` there draws pictures to look at, and
`FloorFrames` says how long a frame takes and how many things one makes. Which month each puzzle is of is worked out with the
floor (`FloorMonths`, by the phone's own calendar and time zone), and whether anybody has seen one is kept beside the rim's hint.

`FloorRink` is air hockey on the screen: when a table has any, which finger has the mallet, what is said and what is kept
(`CrewHockey`, whose file is in no backup). Its shaders are made after the first frame, and there is no air hockey until they are.
`HockeyStills` draws pictures of it.

To try the floor with no crew, a debug build opens it on made-up puzzles from the link `crossy://debug?floor=25`,
and on the puzzles whose backs are the hard ones with `&hard=1` or `&hard=long`.

`:protocol` decodes `movePlayback`, `playback`, `screens`, `board.playback` and
`board.screens`, and the member's screen-seat REST shapes with the pairing-code reader
(`vectors/party/seat.json`'s code cases). `:store` keeps the room's playback in `rev`
order and the screen count, and sends `movePlayback` as a touch that is never re-sent.

JVM-pure modules build and test with no Android SDK: the whole domain core runs
headless on any CI box, and the integration round trip against the local stack is a
plain JVM test. Only `:ui` and `:app` need the Android toolchain.

`:design` stays JVM-pure by holding values, not framework types: ARGB ints, dp/sp
scalars, millisecond durations. `:ui` maps values to Compose types at the edge. This
is what lets token twins be snapshot-tested against the iOS/web values headlessly.

## A feature of a room

`RoomScreen` says where a room's features stand, and no more. Each feature has an owner in a file of its own. It is
given what it needs by name, has all of the feature's state, decides, and can be driven in a test with no screen. One
layer reads the owner and draws. Nine are out so far: the check vote (`vote/RoomVote.kt`, which `rememberRoomVote` ties
to the screen's life, and `VoteLayer`), reactions (`RoomReactions.kt`, with the fan in `VerbRow` and the stickers in
`ReactionStickerLayer`), calls to the room (`RoomFlare.kt` and `FlareLayer.kt`, with the key in `VerbRow`), asking
(`asks/RoomAsking.kt` and `AskLayer.kt`), Crosstopher on the board (`RoomWake.kt` with `BoardWakeLayer`), what a finish
offers its people (`crews/FinishStand.kt`, whose rows are `FinishOffer.kt`'s), what a finished room asks the server for
(`FinishAnswers.kt`, which draws nothing), the finish itself (`RoomFinish.kt` and `FinishBloom.kt`) and the finished
page (`FinishedPage.kt`, which is there only while the room is solved). What was asked, what waits and what was
dismissed is `AskRoomModel`'s, which outlives the screen.

What else in the room cares about a feature reads a small value the owner publishes (`RoomVote.marks` for the board,
`RoomVote.turn` for the keyboard, `RoomFlare.motion` for how far the board steps back). Who has the clue bar's words is
decided in `DynamicClueBar`. Somebody else's call and an ask are in the room's own bar, and the ask waits while a call
stands (`RoomFlare.isStanding`). A callback of the store that only one can listen to has one owner: the vote's five are
set in `RoomVote.listen` and nowhere else.

A finish is at one stage at a time (`RoomFinish.stage`): opened finished, waits, blooms or stands. It is read from the
room's status and from what has been given here, so there is no frame between two of them, and nothing outside the file
can set it. What the rest of the room needs to know of a finish is asked of the stage. The steps from one to the next
are the table in `RoomFinishTests`.

`scripts/room-screen-lines.mjs` has the number of lines `RoomScreen.kt` may have. It only goes down.

## Language and framework mapping

| iOS                             | Android                                          |
| ------------------------------- | ------------------------------------------------ |
| Swift 6 / SwiftPM               | Kotlin 2.2 / Gradle version catalog              |
| SwiftUI                         | Jetpack Compose (Material3 shell, custom canvas) |
| `@Observable` + `@MainActor`    | main-dispatcher-confined store, `StateFlow`      |
| `AsyncStream` of inbound frames | `Flow`/`Channel` of inbound frames               |
| `Codable` twins                 | `kotlinx.serialization` twins                    |
| `URLSessionWebSocketTask`       | OkHttp WebSocket                                 |
| Keychain                        | Android Keystore via EncryptedSharedPreferences  |
| XCTest vector runner            | JUnit 5 vector runner (dynamic tests per case)   |
| Canvas grid                     | Compose `Canvas` grid                            |

## Concurrency (AAD-2, mirrors AD-3)

The GameStore is confined to `Dispatchers.Main.immediate` and publishes a render
model via `StateFlow`. Compose reads it with `collectAsStateWithLifecycle`. The
transport adapter parses JSON off-main and delivers typed messages across the flow;
the main thread sees only cheap state transitions. Same rationale, same revisit
trigger (profiling on a 25x25 with a full room) as AD-3.

In JVM tests the store runs on a test dispatcher; nothing in `:store` names an
Android main looper (it is JVM-pure), so confinement is the composition root's job.

## Divergences from iOS, recorded

- **AAD-3 Native Google Sign-In deferred.** OAuth (Discord / Apple / Hisbaan) and
  email OTP ship with the PKCE flow ported from `CrossyAPI`; dev-token sign-in was
  removed on the owner's call (PARITY.md). Native Google Sign-In still needs owner
  console work (the Android analog of the Apple Developer owner-held actions) and
  lands as its own track.
- **AAD-4 The Live Activity's counterpart is a notification** (2026-12-25; before, none in v1). A room
  left running is an ongoing notification, which Android 16 can promote to a Live Update. The rules are
  `LiveRooms`, tested on the JVM; `LiveRoomNotification` draws it with the system's own styles, since a Live
  Update may have no layout of ours. The first release of Android 16 promotes only a colorized notification
  and every one since refuses those, so there it is an ordinary one.
- **AAD-5 Identity.** `applicationId` is `party.crossy.app`; the Kotlin packages stay `crossy.*`.
  A release is signed with a key read from the environment or an uncommitted file
  (`app/build.gradle.kts`), and unsigned without one. The app takes the https links of
  crossy.party and crossy.ing because that key's fingerprint is in the hosts' `assetlinks.json`
  (`apps/api/src/well-known/android.ts`).
- **AAD-7 One session in the process, and no Google-services plugin.** `CrossyApplication` holds the
  account's session and this phone's notifications, since a message from Firebase and a press on Not now run
  the app with no activity, and a refresh token is spent once. The activity lends the session its captcha
  WebView. Firebase is set up in code from the values in `app/build.gradle.kts` (`FirebaseSetup`), so a fresh
  clone needs no file, and only `:app` knows of it.
- **AAD-8 Analytics with no vendor SDK** (2027-01-01). `:app`'s `analytics/` is the port, when its two events are
  said, and an adapter over PostHog's capture API. The SDK would also ask for feature flags on every sign-in and
  watch the app's links, taps and crashes, and not all of that can be turned off. `AppSession` says why there is
  somebody (`IdentityChange`), since a session kept from last time is no sign-in. Revisit if Android sends more than
  a few kinds of event, or PostHog retires the API.
- **AAD-6 Widget/Glance deferred.** The iOS widget extension has no Android twin yet.

## Engine purity on this side of the fence (INV-9)

`:engine`'s main source set declares zero dependencies — no workspace modules, no
libraries. The vector runner's JSON parsing lives in the test source set only. A
guard test greps the build file so the empty dependency surface is CI-visible, the
same greppable-invariant pattern the repo uses everywhere (`INV-n` in test names).

## CI

`android.yml` mirrors `ios.yml`: a separate path-filtered workflow (`apps/android/**`,
`vectors/**`), ubuntu runner, JVM tests only — the vector families, contract
snapshots, and store suite all run without an emulator. App assembly on CI and
device tests are added when they earn their runtime cost.
