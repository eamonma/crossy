---
status: descriptive
verified: 8eced56
---

# Crossy iOS Experience

Status: draft 1, for owner review. Date: 2026-07-09.
Companion: `apps/ios/DESIGN.md` (look and feel, materials, motion).

**Scope and precedence.** This document owns the iPhone app's product vision, flows,
screens, states, and copy voice. It owns no semantics: wire behavior, navigation
rules, and store reconciliation are owned by `PROTOCOL.md` and `vectors/`; roles,
identity, and architecture by the root `DESIGN.md`. Where a flow below touches an
endpoint or message, the citation is the authority, not the prose here.

## 1. What the iOS app is

The web client is where you land from a link. The iOS app is where the ritual lives:
the same few friends, the evening call, the room in your pocket. Its job is to make
the recurring solve feel native and inevitable: haptics under your fingers, the room
following you out through the Dynamic Island, an invite that unfurls in the group
chat and opens straight into the app.

**v1 scope** (owner decisions, 2026-07-09): iPhone first. Named accounts only;
Discord OAuth via Supabase; no guest sign-in (guests are a web-only spectate
feature). More sign-in options come later, Sign in with Apple and passkeys among
them, deliberately unrushed. iOS 18 floor (owner ruling 2026-07-10, amending root
DESIGN.md D06): the full glass chrome needs iOS 26; 18 through 25 gets the same
layout on a simple blur material (apps/ios/DESIGN.md section 4). Nothing here races
a deadline.

The app runs on an iPad too, since 2027-01-01: the room has layouts of its own there
(`design/solve/UX.md`, "A wide window") and so has home ("Rooms (home)" below), and every other
screen is the phone's, as wide as the window. On an iPad with iPadOS 27 the Apple Pencil writes on
the board ("The Pencil" there). A letter written by hand is drawn in that hand on every iPhone and
iPad in the room.

**Non-goals for this app's v1**, recorded so nobody quietly builds them: offline solving, widgets beyond the Live Activity, puzzle construction or
discovery, analytics UI (root DESIGN.md section 1 non-goals apply wholesale). Android
ships as its own app (`apps/android/PARITY.md`), out of this document's scope.

## 2. The journey

Seven moments, in order. Each is grounded in surface that already exists in
production.

1. **First open.** No tour, no carousel. Crosstopher opens it: large across the top,
   him in his cell with the gold seat beside him. He is asleep when the screen appears,
   wakes once and looks at the gold, the seat the person is about to take, then watches
   it and blinks now and then. Under him the plain "Crossy" wordmark, then the ways in.
   Reduce Motion shows him awake and still (owner ruling 2026-12-13).
2. **Sign in.** `ASWebAuthenticationSession` to Discord through Supabase. The sheet
   is the system's; the frame behind it stays quiet. Tokens live in the Keychain.
3. **Rooms.** Home is the rooms you belong to (`GET /games`): the grid's geometry as
   a fingerprint, the people as dots, the puzzle title. Cards sell people, not
   progress; the endpoint deliberately carries no lifecycle status (PROTOCOL.md
   section 12), and when the Archive read grant lands a status chip is an additive
   change.
4. **Bring a puzzle.** Open a .puz, .ipuz or JSON file, here or from another app (`POST
/puzzles`). Rejections arrive named (PROTOCOL.md section 12), so the copy tells
   the truth instead of apologizing.
5. **The invite.** Create a game (`POST /games`), get the code: eight characters
   from an alphabet built to be read aloud on a call. Share via the system sheet;
   `/g/{code}` unfurls server-side and opens as a universal link.
6. **Walk in solving.** A link or code seats a full account as a solver at once
   (`POST /games/join` or `/{id}/join`; owner decision 2026-07-10), so the room
   opens live with the first letter one tap away. Spectating is the guest posture,
   and guests are web-only: an iOS joiner never waits.
7. **The room, and the mosaic.** The solve is the product (section 3). Completion is
   server-noticed, exactly once; the timer freezes and the mosaic plays
   (`gameCompleted`, INV-3).

## 3. Screens

### Welcome

Cold open for the signed-out. One screen: Crosstopher's plate bleeding across the top
(his eyes drawn live from his scene's maths, body still; he does not follow touches),
the wordmark under him, then Continue with Apple, Continue with Discord and the quiet
other ways in. No tagline (owner ruling 2026-12-13).
When launched from an invite link while signed out, the join context is held and
honored after auth completes. Auth failure returns here with a plain retry, never a
dead end. A quiet Privacy link stands beneath the provider buttons (opens the
live `/privacy` page in the system browser via `Link`, ArrivalConfig's web origin),
so the policy is reachable before anyone signs in.

### Rooms (home)

The signed-in root, the home tab of the shell (system tab bar: Rooms, Puzzles;
DESIGN.md §4). The person's puck beside the title opens Settings as a sheet. Room cards from `GET /games` (cursor-paginated, newest
first): geometry fingerprint, member dots, puzzle title, optional game name. Join
stands top-trailing as a glass capsule (code or QR, one panel); New game becomes
the standing action at the bottom when the create-flow slice lands (amended
2026-07-10 late: Join left the bottom cluster for the top corner). Empty state is
an invitation, not a void: one line and the same actions. The puzzles library is
its own tab (`GET /puzzles`): each upload's one action, New game, starts a fresh
game from it (`POST /games`) and opens the created room, the replay-without-reupload
path (the web gallery mirrors it).

### A puzzle file

Open a file, at the top of Puzzles, brings the phone's own file chooser, for one file or several. Share and Open in
Crossy do the same from Files, Mail, Messages and a browser, for .puz and .ipuz; a .json file is opened from Puzzles
alone, since most of those on a phone are somebody else's.

- **The puzzle is the answer.** Its card is scrolled to and ringed, and starting a game stays a press. A file that came
  in whole gets no words. One that was refused, lost something or was there already has a line under its name, in the
  website's words, until it is put away. One bad file never stops the others.
- **Nobody is moved out of a room**, or off a page that leads to one. They are told where they are, in the clue bar in a
  room, with a button to Puzzles, where the card waits. Anybody else is taken to Puzzles.
- **Signed out**, the sign-in screen says that the file waits, and it is added after the sign-in.
- **No file is lost on the way.** One that the network failed is kept, with Try again under it. One that was on its way
  when the app was closed goes when the app is next open. It goes only to the person who opened it.

### Home in a wide window

An iPad, and any window at least 720 points wide (`HomeWindow`), has the list and what is chosen in it side by side. A
narrower window is the phone's app, whole, at the same place, and wide again is this. A room that is open stays open
while the window changes, and the home under it changes once it is left.

- **The list**, at the left: an invitation to answer, with any others behind one line, then the crews in one low row,
  then the rooms in progress, solved and ended. Over it are your puck, which opens Settings, then Join and New
  game together, and the search under them. Nothing floats over what scrolls. A search finds a room by its name, its puzzle or its people, and reads on to the last of them.
- **Beside it**: a room at rest, drawn as a table with its people and its black squares, with Open puzzle under it. It
  is the room chosen last, or the one played last when home opens. It says what `GET /games` says: no letters, and not
  who is there. A crew is its own page, and New game is Puzzles.
- **Into a room**: one press. The room grows out of its board on the table, or out of its row, over both columns, and
  back pours it into the table. Where back leads is `Whereabouts`, as on a phone.
- **A room that has gone** from the list while it was chosen gives its place to the next one.
- **Nothing yet**: no list. You are at an empty table, with Join a room, New crew and New game.
- **From a keyboard**: the arrows go through the list and Return opens the room at the table. The search is
  Command-F. New game is Command-N and back Command-[, and both are in the menu bar.

### Create a game

Pick one of your puzzles, or open a file ("A puzzle file", above). Optional
name, 80 chars trimmed (PROTOCOL.md section 12). Creation returns the invite code;
the share card is the immediate next beat, share sheet one tap away. Ingestion
failures read as named, human sentences (section 5).

### Join a room (code or QR)

The camera sheet (`CodeSheet`, the sheet Show on a TV also is): a window, the code's
squares, one line, and nothing else. The window scans any invite QR — the projector's
share link, the `/g/{code}` unfurl link, or a bare code (InviteScan digests all three).
Under it the code is a crossword entry: eight squares in two fours, the read-aloud
alphabet, uppercased as typed, the next square wearing the person's own cursor. There is
no field and no button: a scan fills the squares and the eighth square sends, one attempt
per scanned code. While the code is on its way the window's mark closes into a square and
the line says "Joining…"; a joined code draws its check, the sheet closes itself after a
short beat, and the room opens. The camera stays live while a code is typed (owner ruling
2026-07-11): the squares taking the keyboard raises the sheet a detent, and the window
gives up height, never its picture, so a person can scan and type at once. `POST
/games/join` resolves the code alone; `GAME_NOT_FOUND` reads "That code doesn't match
any room." A refused code stands in the squares, quiet, with its sentence: the next key
starts over, delete edits it, return sends it again. `DENIED` (kicked) is honest and
final, scanned or typed. A refused or absent camera gives way to a card as tall as what
it holds: the squares, up with the keyboard, the one plain sentence and Open Settings —
never a dead end. A tapped invite link that failed opens the same card with its code
standing and the reason under it. Success lands a full account in the room as a solver
(owner decision 2026-07-10).

### The room (solve screen)

The stack: room bar / grid / dynamic clue bar / key deck. Since 2026-12-05 (owner ruling,
Home Row) the layout is `design/solve/UX.md`: a constant dynamic clue bar, three letter rows
at the system keyboard's height, and a verb row (reaction key, previous clue,
direction bar, next clue); materials stay in `apps/ios/DESIGN.md`. Connect on entry:
`GET /games/{id}` for the solution-stripped puzzle, membership, and session endpoint,
then the WebSocket handshake (PROTOCOL.md section 2).

States, each honest and distinct:

- **Solving.** The standard landing: full accounts seat as solvers on join.
  Typing through the custom key deck (never the system keyboard; the deck does hold
  the keyboard's frame, so Picture in Picture and FaceTime rest above it, DESIGN.md
  section 4): optimistic overlay, echo clears it (INV-10). Navigation follows the vectored
  rules; swipe along the solving direction is next/previous word, across it toggles
  (root DESIGN.md section 5); the verb row's keys do the same. Tap the dynamic clue bar or pull
  it up for the clue browser.
  A hold on the Check control proposes a majority vote (`checkPuzzle`); the room
  answers on two keys where the letters were, and a passing vote marks the wrong cells until
  each is edited (`design/check-vote/UX.md`). Rebus entry composes in a lens
  beside its square (`design/solve/REBUS.md`). Conflicts are the
  300 ms flash, nothing silent (D02).
- **Watching (spectator).** An edge on iOS, not the landing: full accounts seat as
  solvers, so this state serves the rare full-account spectator (a seat predating
  the 2026-07-10 seating change, or a future role change), and because the
  protocol allows it the client renders it honestly: the full live room,
  read-only, one affordance, Join in (`POST /games/{id}/role`). Spectator
  cursors are neither rendered nor broadcast by default (root DESIGN.md
  section 15).
- **Resyncing / reconnecting.** The three-state weather (PROTOCOL.md section 7)
  rendered as described in `DESIGN.md` section 8: calm dot, breathing dot, dimmed
  room with countdown. None of it renders until the connection has stayed non-live
  for 2 s (`RoomWeather.reconnectOverlayGraceSeconds`), so a routine edge recycle
  passes invisibly. Input during reconnect is held gracefully, not swallowed
  silently: the overlay and reconciliation rules of PROTOCOL.md section 8 govern.
- **Completed.** The board keeps its solving frame (2026-12-05, `design/solve/UX.md`;
  the deck leaves, nothing reflows). The mosaic plays under a brief roster-colored
  confetti drift (owner ask 2026-07-11; Reduce Motion skips the drift, the summary still
  lands). On a finish seen live, and only then, the black square beside the last square
  filled lifts out of its cell, opens its eyes, looks at that square and closes: the
  finish wake, as on the web (`CrosstopherWakeLayer.swift`; never under Reduce Motion,
  never on a revisit or a reconnect). The stats arrive with it (owner ruling 2026-07-10): the frozen
  time, entries, solvers (`gameCompleted.stats`). The time pill seals, a quiet
  check beside the frozen clock, and its tap summons the stats card back (the
  pill inflated, DESIGN.md section 4). The settle melts into a blurred color
  field, the mosaic blur (`apps/ios/DESIGN.md` section 8 owns the ruling). Then
  the endgame takes the board (ROADMAP 18.5; every completed room's since 18.5.6,
  `design/post-game/ENDGAME-SURFACE.md`): the solve plays back on Paper beside a log
  that stops on the picked moments, each word opens as its Story, and a reconnect
  or a later joiner gets the list. While the board rests, a sentence over the log says what
  each person was like, and a press on a person lights their squares
  (`design/post-game/PERSONALITIES.md`). The share card leads the share menu, the clue
  list stands in the bar, and the reaction key leads the endgame's one bar. The
  connection stays open; the room becomes a finished object you can revisit from
  Rooms. One per-device escape hatch stays while the endgame beds in: a link
  carrying `endgame=0` (`crossy://endgame?endgame=0` is the shortest) shows that
  device's completed rooms as the finished board with the dynamic clue bar and its list
  instead, and `endgame=1` clears it (`EndgameOptOut`).
- **Abandoned.** Terminal and quiet: the board freezes with a one-line notice,
  and the pill keeps the frozen clock alone. No endgame (ENDGAME.md ruling 17).
- **Kicked.** `kicked` notice then close: the room exits with one honest sentence;
  the code is dead for this account thereafter (denylist).

### Everyone round the board

Pinch the board smaller past its whole self, or press the faces in the bar, and it draws
back with everyone in the room standing round it (`Sources/CrossyUI/Around/`, PROTOCOL.md
section 12g). The clue, your square and the keys stay where they are, so a letter typed
there goes in and brings the board back; so do a press on the board, a larger pinch and the
faces again. Press a person and their squares light, with who they are in the clue's place,
Go to, and Remove for the host. Press yourself and the colours nobody has come out from you
both ways round, as small empty places: press one to have it. It works alone too, where it
is you and the colours. In a crew's puzzle the people of the crew who have not come stand in
their places as outlines, for somebody in that crew, and each fills as that person comes in;
press one and the line says who, and "Not here yet". They never make the board or a place
smaller, and once the puzzle is over nobody is still to come. A room with somebody else in
it opens this way once, for about 1.8 seconds, or until the first press for the host of a
puzzle nobody has started. Never under VoiceOver, and never a finished one, whose faces open
the menu below. With over 24 people, or no room for it, a press opens the menu too.

### Roster menu

A hold on the faces opens it, or a press wherever there is no board to step back from. With
VoiceOver a press opens it, and stepping back is a named action.

Morphs from the room-bar pucks: everyone in the room with color, name, role, and
connection state; the invite capsule (members only, any role, PROTOCOL.md
section 12). Host powers live here: kick (`DELETE /games/{id}/members/{userId}`,
never themselves) and abandon (`POST /games/{id}/abandon`, one confirm, plainly
worded). A spectator's one action here is Join in, while the room runs; a finished or
ended room offers none (`RosterList.offersJoinIn`).

Each member's row also offers Go to when they hold a live cursor (`board.cursors`,
PROTOCOL.md sections 4 and 9): tapping it moves the camera to the cell they are
currently solving, on the same follow curve a clue-browser jump already rides
(GridCamera). No cursor, no action: the row renders plain. Placement follows the
host's other power: for the room owner, Go to sits next to Kick; for anyone else,
it takes the slot Kick would occupy. Self's own row never offers it, since you do
not jump to yourself. Web mirrors the same rule from the solving-now roster: a
teammate's avatar dot becomes the action when they have a live cursor.

### Clue browser

The clue bar, stretched: both directions, current word pinned, filled words quietly
de-emphasized, tap to jump. Cross-referenced clues link both ways ("See 17-Across"
navigates). In the endgame room the record takes the slot's space, so the list stands in
the bar beside back and opens as a sheet; a chosen clue lands the cursor as a row tap
does and opens that word's Story (`EndgameClueList`; 18.5.4).

### A crew's floor

From a crew's page, a picture over its solved puzzles opens all of them, round the crew's table, with a crystal
to look at them by. Every place is there at once and the colours come in as they are read. A card under the floor
says what is looked at: the puzzle, its day and who was there. How it behaves is DESIGN.md section 8, "The crew's
floor". From a puzzle that is up, its room is pushed over the floor, and back from the room it is still in the
hand.

### Settings

One native grouped list with its own navigation stack; each section is a pushed page
(Phase 16; `design/settings/UX.md` owns structure and behavior, `copy/settings.yaml` every
string). Root: Profile, then Reactions and Solving, then the Live Activity switch, then
Account, then Privacy and Terms (in-app Safari sheets), and the version footer.

- **Profile.** Your puck and one Name row that edits in place, Save and Cancel in the
  bar (`PATCH /me`, with its reject and rate-limit states); a nameless account is also
  caught at first launch by the onboarding sheet (`docs/design/name-onboarding.md`).
- **Reactions.** Your five as an open fan over a clue bar (the room's fan moved into
  the deck's verb row on 2026-12-05; this stage follows in a later Settings pass);
  select one, and a Suggested pick replaces it and saves at once (a pick already in the set swaps).
- **Solving.** Four sections in the manifest's order (`vectors/settings/solving.json`,
  through `SolvingSettingsRegistry`), each led by its demo. Within a word: the route trace
  shows where typing moves the cursor (`SolvingTrace`). Between clues: the clue hop shows
  Next clue and Backspace crossing clues (`ClueHopTrace`). Both are computed from the real
  navigation and still until you change a setting. Touch: the swipe pad judges a test
  swipe with the real classifier under each preset (`SwipePadVerdict`). Board: Outline
  cursors and words.
- **Live Activity.** A switch in place, default on, per device. Off, leaving a room
  starts no island and turning it off ends a running one and unregisters its push
  token. Off in iOS Settings, the switch reads off, is disabled, and offers a row that
  opens Crossy's page in iOS Settings.
- **Account.** How you signed in, Sign out, and Delete account… in its own group,
  confirmed by the system dialog (`DELETE /account`, root DESIGN.md section 8).

## 4. System behaviors

- **Universal links.** `/g/{code}` opens the app when installed (associated
  domains against the API host serving `GET /g/{code}`); the web shell remains the
  fallback for everyone else. Signed-out deep links hold their context through auth.
- **Socket lifecycle.** `URLSessionWebSocketTask` running the shared reconnect state
  machine, backoff and jitter per PROTOCOL.md section 7. Backgrounding closes the
  socket after a grace period and condenses the room to the island; foregrounding
  reconnects via fresh `hello` (scenePhase-driven). Heartbeat every 15 s while
  active.
- **The Live Activity**, staged honestly:
  - v1: started on backgrounding an ongoing room. The shared timer renders natively
    from `firstFillAt` (zero updates, survives app death, D15); board state is
    last-known.
  - later: ActivityKit push updates from the session service (fill progress,
    presence line, the away-completion moment). New infrastructure: APNs key
    (owner-held secret) and per-activity push tokens; scoped as its own track in the
    roadmap, touching the session service.
- **Store conformance.** The iOS store passes the shared client-store vectors in
  XCTest (overlay reconciliation, gap-to-sync, crash rollback), exactly as the
  engine port passes the engine vectors. This is the drift fence; the UI renders
  sequenced state plus overlay and nothing else (INV-10).
- **What a press came to.** Said where the press was, with Undo there where there is one,
  and the page stays still (DESIGN.md §4, In place). Coming back within its time finds it.
- **Errors.** Every surfaced error keys on the stable code (REST vocabulary,
  PROTOCOL.md section 12; WS codes, section 11), mapped to one human sentence each.
  No raw codes on screen, no prose keyed on message text.

## 5. Copy voice

Plain and warm (ID-5, owner ruling 2026-07-10): common words, controls that say
what happens, no metaphors on controls, nothing precious. Errors say what went
wrong and what to do, without apology. The API speaks in roles; the app does not
have to.

Lexicon:

| surface            | word                                                           |
| ------------------ | -------------------------------------------------------------- |
| home               | Rooms                                                          |
| spectator state    | Watching                                                       |
| role upgrade       | Join in                                                        |
| completion         | Solved together                                                |
| invite share       | Anyone with this code can join                                 |
| join failure       | That code doesn't match any room                               |
| kicked             | The host removed you from this room                            |
| abandoned          | The host ended this game                                       |
| diagramless reject | Crossy doesn't support diagramless puzzles.                    |
| oversize reject    | This grid is larger than 25x25, Crossy's limit.                |
| unsolvable reject  | A cell in this puzzle can't be typed, so Crossy can't take it. |

Final strings live in the catalog (`copy/`); the room's are `copy/room.yaml` and
`copy/common.yaml`.

Rejection copy above is voice guidance, one sentence per named code; the codes
themselves are the contract (PROTOCOL.md section 12).

## 6. Launch cut

**v1 blocking:** auth and Keychain session; Rooms with both list endpoints; create,
ingest, share; join by code and universal link; the full solve room (watching,
solving, weather, completed, abandoned, kicked); presence and conflict flash; check;
rebus entry (a plain inline field qualifies; the bubble theater does not gate
launch); clue browser; the mosaic in a simple form (tint, hold, settle); pan and
zoom to the 25x25 cap; account with deletion.

**Follow-on:** Live Activity pushes and the away-completion moment; presence glints;
the clarity beat; mosaic choreography; pan-thinning chrome; App Store screenshot
pass. Auth breadth (Sign in with Apple, passkeys) is owner-gated and deliberately
unscheduled; it gates public App Store release, not the TestFlight v1
(`apps/ios/ROADMAP.md`, distribution note).

**Shipped beyond this cut.** Surfaces that landed after this document's launch-cut was
drawn, recorded so the doc matches reality; each keeps its own home:

- **Reactions.** Ephemeral emoji reactions with a fan (in the deck's verb row since
  2026-12-05, `design/solve/UX.md`) and a Canvas sticker layer; your personal five are
  editable in Settings (`ReactionFan`, `ReactionModel`, `ReactionSetStore`; PRs #248, #250, #256). The sticker's iMessage-loud entrance is a
  DESIGN.md motion ruling (PR #258). The endgame has no verb row, so the key lives in the
  glass the hand already holds: a glass circle at the leading edge of the endgame's one bar
  (owner ruling 2026-12-12), in the same frame in Paper, Story and the list, never moved and
  never drawn twice. Opening it divides the transport's glass beside it into the five, the
  verb row's grammar, in every view; the list divides without motion. At rest (paused or
  finished) a press on a square opens the fan over it; during play a press stays the 2x
  hold. A reaction lands on the pressed square, else the open word (the square it opened
  from, or its middle), else the word the line lights, else the moment's word, the room's
  cursor last; a ring marks that square while the fan is open, and VoiceOver hears it as
  the key's hint. Stickers ride over the stage while it covers the board
  (`EndgameReactions`, `EndgameRoomReactions`).
- **The endgame's one bar.** The bar belongs to the room, not to a view (owner ruling
  2026-12-12): full width inside 16 pt margins, on Paper's baseline two points over the home
  indicator's band (where iOS floats its own bars), one 52 pt height, at any text size. The
  react circle leads it; the transport takes the rest and its faces change in place as a word
  opens or closes, one quick cross-fade on the chrome timing: Paper's speed, previous, play
  and next; Story's play and tape; the list's previous and next. Nothing slides across the
  bar: play sits in Paper's middle and at Story's lead and fades where it stands (owner,
  device review 2026-12-13; it used to travel between them). Story rises between the board and the bar and stops above it, so a pull down
  moves the sheet and never the bar; through the pull the transport keeps Story's faces, and
  changes back to Paper's once the close commits, while the sheet is still going. Under Reduce
  Motion the faces fade plainly over 0.15 s. VoiceOver reads react, then
  the transport's controls (`EndgameDock`, `EndgameDockView`).
- **The board in Paper** (owner ruling 2026-12-13). One rule, play running or not: a tap
  on the board (under 250 ms, under 10 pt) opens that word by the board-tap rule
  (`EndgameWordPick`: the word under the line first, the same square again for its
  crossing). Play pauses, and closing the
  word (the close, a pull, VoiceOver's escape) resumes it. During play, or while a word
  replays, a still touch from 350 ms (HOLD_AFTER) plays at twice the chosen speed until it
  lifts, with a light tick going in; its lift is no tap. At rest the same press opens the
  reaction fan over the square. A still touch lifted between 250 and 350 ms does nothing.
  A tap no longer moves play on to the next caption: it left no mark, and with the tap and
  the hold meeting at 250 ms the same touch went either way. The web and Android follow the
  same rule (ENDGAME-SURFACE.md section 2.4) (`EndgameTouch.board`).
- **Story's row tap.** A row in a word's Story is one go (or one person's merged goes). A
  tap plays it (owner ruling 2026-12-12): the board jumps to the go's start, plays it at
  Story's pace (0.25 s a keystroke, the run held to ROW_CAP, about 2 s, by a shorter step
  for a long row) and pauses at its end, the playhead across the go's last bar. Play then
  goes on from there to the word's end, and its spoken label reads "Resume the replay".
  The same row again skips to its end while it plays, and plays it again once it has;
  another row, or a row during the word's replay, plays that row's go. While a go plays
  its row is the marked one and the page stays put. Under Reduce Motion and VoiceOver a
  tap lands on the go's end. A thumb on the tape cancels it (`EndgameRowReplay`,
  `WordDetailState.tap`).
- **Story's head, leaving Story and paging.** The head is set in type with no glass (owner
  ruling 2026-12-13). Its first line is the label as a pager in quiet type, "‹ 7 Down ›",
  the chevrons stepping the ring of words in the log's order, and a quiet close at its far
  end; each is a 44 pt target. The clue's text is the title under it (the word's name where
  a puzzle has none), and the times under that; "Last change" shows only when it reads
  differently from "Finished". A clue is never cut: set whole, it stays pinned under the
  pager while the rows keep two rows' room beneath it, and scrolls with the page once it
  would squeeze them (decided from the sheet's height; at the accessibility sizes it always
  scrolls), the pager line staying put; there the replay does not lead the page, so a word
  opens on its clue, and only a thumb on the tape brings its row into sight. A screen reader lands on the heading first. Scrolled,
  the page fades out a clear band before it reaches the times, so nothing shows half-clipped
  there. The page's floor is clear too: the go's stamp over the tape ("5:59 · Lux") rises
  into a band the page draws nothing in, under a fade that comes down to nothing, so it never
  covers a row and no line shows cut above the bar (`EndgameStoryHead`).
  Story is left as a sheet is: the close, a pull down, or VoiceOver's escape. The pull is
  forgiving (device review 2026-12-13: "finnicky and maybe very precise"): it starts from a
  full-width grabber strip over the head's first line (52 pt, the chevrons and the close
  keeping their taps) at any scroll, or from anywhere on the page with the page at its top,
  and a scroll that reaches the top still going down becomes the pull from where the finger
  is. A drag counts as down unless sideways leads by twice as much. The page follows the
  finger and closes past a fifth of Story's height (48 to 100 pt), or where the finger's
  motion would carry it past (UIKit's projection at the fast deceleration rate, about a tenth
  of a second of its speed), or on a 500 pt/s flick; else it springs back. Story opens and
  closes as a native sheet: it rises from past the screen's bottom edge and goes back past it
  on one critically damped spring (response 0.35 s: there in about 0.35 s, settled by 0.45,
  no overshoot), the same curve both ways, and a release carries the finger's speed into it.
  The log's fade and the board's dimming are read off the sheet's place every frame, so they
  share its timing exactly; under Reduce Motion Story fades on the same timing and does not
  travel. Back left the glass; play and the tape are the room's bar's while a word is open (see
  the endgame's one bar). A sideways swipe is a true pager:
  the next word's page, its head with it, follows the finger, and on release the word turns
  past half the width or on a flick, else the page springs back, a finger catching it
  anywhere on the way. The board's word switches when a turn commits; a cancelled swipe
  leaves it alone. The ring wraps, and the chevrons turn with the same motion. The page
  beside is laid out only while a page moves. Under Reduce Motion a turn and a close
  cross-fade (`EndgameStoryMotion`, `EndgameStory`).
- **Paper's clock and captions.** Paper sets no head line (owner ruling 2026-12-12): the
  room's time pill is its clock. While the replay is away from the finished board (playing,
  paused or scrubbed) the pill shows the playhead's solve time, ticking as it runs, its
  digits right-aligned in the final time's width so the pill never changes size; at rest,
  and while a word is open in Story, it shows the room's final time: the stats' active time
  (D29), the facts sheet's headline, on the same axis as the replay, so play ends where the
  pill rests (`TimePillClock`). VoiceOver keeps what the
  line said: the pill's label stays the solved line with the final time and its value reads
  the replay's moment (the board's own words, its time and the squares in place); the play
  button's hint says how long the replay plays, or how long is left. A moment shows once:
  while its caption is up its row is not drawn, and the row comes back in step with the
  caption's fade (`EndgameRoomClock`, `EndgamePaperPage.underCaption`).
- **Two captions at a time** (owner ruling 2026-12-13: "b and a is good"). A caption due
  while another is read appears beside it, on time, both rows lit and the board keeping
  pace. Paper's caption room is two fixed halves; each caption keeps the half it appeared in,
  so nothing resizes or moves mid-read. A third waits for the older: the keystrokes slow
  first (none slower than 0.75 s, OPEN_STEP), the board holds at most 0.5 s (HOLD_CAP), and
  the older read is cut by the rest (`EndgameClock`, `EndgamePaperPage.captionSlot`,
  ENDGAME-SURFACE.md section 7.1, which keeps the decision record).
- **The replay's opening and ending** (device review 2026-12-13: "the start was extremely
  slow and the ending was extremely abrupt"; owner ruling the same day: "the first keystroke
  is good"). The opening is one row as the server sends it, lighting its square; a caption
  due during its read appears beside it. The last six keystrokes slow to 0.5 s (RIT_KEYS,
  RIT_STEP), the finish arrives with the last letter, and the finished board holds with the
  finish's squares lit until the captions up have been read (at least 1 s, END_MIN); then
  play ends and the transport turns back to play. Play from the finished board starts at the
  top.
- **The endgame room's clue list.** Every clue at full strength (the solve's rule greys a
  filled word, and a solved room's every word is filled); the word open in Story is the
  current row, and the sheet opens on it, else at the top (`EndgameClueList.rows`).
- **Post-game Analysis (retired).** The tabbed analysis surface (PR #210): the
  solver-title ladder (PRs #271, #288/#289/#291), the momentum ribbon and its replay
  (ports web PR #209), the legend and its isolation filter, the directional word loupe
  (PR #287), sittings and active time (PR #285). The endgame replaced it on iOS in
  ROADMAP 18.5.6; the analysis bundle on the wire keeps every field, and the room
  still reads its first-correct owners for the bloom.
- **The check vote.** A hold on Check proposes a room-majority vote, answered
  by moving your own face to one of two keys (`Vote/`, `HoldToProposeButton`);
  `design/check-vote/UX.md` owns the contract.
- **The completion share card.** "Share card" mints the share link, fetches the
  server-rendered card PNG, and presents the system sheet (`ShareCard`; PR #311). It
  is the share menu's first row in every completed room (`ShareMenuCard`; 18.5.4,
  18.5.6). The menu's Share… row in a solved room sends the link with the solve in the
  sealed pill's words ("Solved together in 20:37", which also titles the sheet's preview)
  instead of an invitation to join (`ShareInvite.message`).
- **Swipe presets.** Swipe-sensitivity presets and flick assist, per-device in
  Settings (`NavigationSettingsStore`; PR #312).
- **The mosaic blur.** The settled wash melts into a blurred color field
  (PR #300; DESIGN.md §8 owns the ruling).

## 7. Open questions (owner review)

- **Display name.** Resolved (PR #236): `GET`/`PATCH /me` shipped, with an
  onboarding sheet for nameless accounts and inline Settings editing
  (save / reject / rate-limit states). `docs/design/name-onboarding.md` owns the
  flow. Discord-derived names stay the default; a person can now change theirs.
- **Leaving a room.** No self-leave endpoint exists; membership rows are removed
  only by kick or deletion. v1 answer: rooms simply persist in your list. If leaving
  matters, that is an API-side conversation, not an iOS workaround.
- **Live Activity staging.** Confirm the v1/later split in section 4 before the
  roadmap fences the push-infrastructure track.
