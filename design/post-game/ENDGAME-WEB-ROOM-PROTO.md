---
status: descriptive
---

# The endgame in the real web room: a prototype

Date: 2026-12-13, round 3. Promoted the same day: the room it describes is now the production
endgame, on by default (`?endgame=0` opts a browser out), and the prototype's code is gone
(section "Promoted", at the end).
What follows is the prototype as it was reviewed.

Round 3 was a throwaway prototype, not a plan of record. Round 3 answers three
owner notes on round 2: keep the full-colour drawing at completion, a clicked Story row must be the
current row from its first frame, and the capsule's end buttons must nest in its rounded ends
(sections below: "The completion drawing", "A row click in Story", "The capsule's ends").

Round 1 put the endgame in
the real room in three variants (Today, Column, Sheet). The owner's verdict: the jump from the full
solving board to a smaller board in another layout was "horrible"; Column is the base; the tick
must not move when a word opens; the playhead belongs in the column; the hover did not say which
direction a click takes; Paper and Story looked inconsistent. This round builds Column only, to
those notes.

## How it runs

The harness renders the real signed-in shell around the real room: `AppShell` and `LiveApp`,
composed as `App.tsx` composes them for `/game/<id>`. A stand-in for the api and the session socket
(`fakeServer.ts`) answers the room's reads and plays the service's side of a finish, so everything
the room draws is the room's own code on simulated data (`data/rooms.ts`). No real game is read.

LiveApp carries one fenced, dev-only block tagged `PROTO(endgame-room)`, gated on
`import.meta.env.DEV` and `?proto=endgame`. From the first completed frame it renders
`proto/endgame-room/Mount.tsx` in place of the finished room's body, and hands it the solve as it
stood: the active clue, the cursor, and the solving grid, rail and keyboard for the handover, and
today's completion drawing (the room's own `CompletedMosaic`, built with the same props as today's
`EndgameStage` path) for the board to draw in place. It also lets the prototype set the toolbar's clock. The app's production build
drops all of it (`pnpm --filter @crossy/web build`, then a grep of `dist/` for the mount, its
events and its globals: none).

```
pnpm --filter @crossy/web exec vite --config proto/endgame-room/vite.config.ts        # :5392
pnpm --filter @crossy/web exec vite build --config proto/endgame-room/vite.config.ts --outDir <dir>
pnpm --filter @crossy/web exec vitest run --config proto/endgame-room/vite.config.ts  # 81 tests
```

The picker: Today, Column, then Live, Phone, Worst case and Dark. State lives in the hash
(`#column-live-dark`). **Live** opens the room one keystroke before the end with its clock running:
click the empty square (40 Down's last) and type its letter, and the finish happens as it would in
a real room. `R` replays.

## No jump at completion

The finished room is drawn in LiveApp's own solving markup, class for class: the band, the
two-column grid, the board stage, the fit box, the tray's row. So the board's frame is the solve's
by construction, and the stills measure it:

| Board frame (CSS px)               | Live solve              | Endgame at rest      | Word open |
| ---------------------------------- | ----------------------- | -------------------- | --------- |
| Desktop 1440 x 900, light and dark | 81, 97.8, 723.4 x 723.4 | the same             | the same  |
| Phone 390 x 844, light and dark    | 12, 91, 450 x 450       | the same             | the same  |
| Today, for comparison              | 81, 97.8, 723.4 x 723.4 | 131.5, 78, 781 x 781 |           |

What stays put: the toolbar, the band (the clue strip, the clue bar on a phone, still naming the
clue the solve ended on), the board, and the tray's row under the board, which keeps its height on
desktop once the tray has gone so the vertically centred board never moves. What changes: the clue
rail's cell becomes the endgame's column, and the toolbar's time pill becomes the play's clock.

**The handover**, on a live finish only: the solve stays on top exactly as it stood (its grid with
the cursor, its rail, the tray, the phone's keyboard) until the endgame is drawn underneath, then it
fades out over the first 60 percent of 240 ms while the column fades in over the last 70, ease-out.
On the board, the solve's paint lifts off today's completion drawing, which starts its sweep as the
fade starts (round 3, below). Opacity only, nothing slides or scales, so Reduce Motion keeps it at
120 ms. A room opened already finished has no handover. The frame strips print the board's rect on
every frame; it never changes.

## One column, two states

Paper (the log of moments) and Story (one word) are one column in one frame
(`core/geometry.ts`, under test: it takes the column's size and never the open word):

- **The header line**, Story's only: the pager "‹ 29 Down ›" in the rail's caps at the rows' x (the
  ‹ hangs in the margin), and a quiet × at the trailing edge. Esc closes. Paper sets no header: its
  name, "The solve, word by word", is the log's accessible name and is never set in type (the
  owner, 2026-12-13: "do we really need the eyebrow text here?"), so its rows and margin rule run
  to the column's top. Paper's "+0:58" stamp stands alone where Story keeps its ×. The line and
  the caption room keep their place in the column, so nothing moves when a word opens.
- **The margin rule**, with the times hung right-aligned before it (as on iOS Paper), and the
  content past it.
- **The tick**: a short ink stroke out of the column's edge at the line. It never moves. Story's
  goes, like Paper's moments, scroll under it: the go playing sits on the line.
- **The slot** over the top of the page: Paper's caption while one is up, Story's clue as title and
  its one times line. The page gives way under it, across the whole column.
- **One row rhythm**: 52 px rows on desktop, 48 on a phone, for moments and goes alike; one hover.
- **The foot**: the react circle at its leading edge, fixed, and beside it one capsule that changes
  in place: speed, ‹, play, › on Paper; play and the tape in Story (iOS's one bar).

Measured on the stills, Paper at rest against Story with a word open (CSS px, identical in light
and dark):

|                           | Desktop        | Phone            |
| ------------------------- | -------------- | ---------------- |
| Column's dashed rule x    | 836.4          | 0 (its top rule) |
| Tick x, width, y          | 837.4, 10, 470 | 0, 8, 693        |
| Time column's right edge  | 913.4          | 68               |
| Margin rule x             | 925.4          | 78               |
| Header name x, baseline y | 939.4, 114     | 90, 576          |
| Row content x             | 939.4          | 90               |

Every value is the same in both states. (Round 2's measure; since 2026-12-13 only Story sets the
header name, at the same x and baseline.)

**The wheel** belongs to the log. Paper's page drags itself and Story's glides on its own, so each
takes every wheel over it with a native, non-passive listener and gives none on (React's wheel
listener is passive and cannot). Before, an unconsumed wheel reached the document: the room fits
the window, so nothing scrolled, but Chrome on a Mac sent it to the root's elastic overscroll,
which dragged the whole room on a trackpad, at the log's ends and before them. A pinch (a wheel
with ctrl) stays the browser's zoom.

**The tape** is real: one fine tick a keystroke (at most 3 px wide, never a block) in its typist's
colour, light for a wrong letter, short and grey for an erasure, cut into goes by the beat. The
playhead is an ink stem that reaches the end of the last bar at rest, parks on the end of a tapped
go's bar, and follows the pointer while scrubbing. A row tap plays its go and pauses at its end;
Play continues. The pager moves to the real next word, in clue-list order (Across, then Down).

## Hover shows what a click will do

One function answers both (the engine's `actionAt`, ported from iOS's board-tap rule: the same
square again opens the crossing word; a square of the word under the line opens that word; with a
word open, its direction is kept; first touch takes the word that finished first, else Across).
Hover draws a light outline round the word a click would open and the band names it ("7D Viewing
port on a capsule"), so the direction is stated, not implied. During play a click opens the word
too (play pauses, and resumes when it closes), so the preview shows the word then as well. The
test runs every rule through runs of clicks and checks the
preview before each click against the word the click opens.

The keyboard gets the same. With the board focused (it takes focus when the finish unmounts the
grid, quietly), the arrows move a focus square over the white squares and Enter opens what its
preview shows; the first key shows the square where the solve's cursor stood. Off the board, the
round 1 keys stand: Space, ← → moments, ↑ ↓ rows or words, `,` `.` speed.

## The toolbar's clock

The head line ("31:54 plays in 0:37 186 / 186") is gone. The toolbar's time pill reads the time of
the keystroke the board shows: the playhead's solve time during play or at a moment, the time of the
step in Story, and the room's own final time on the finished board.

## The completion drawing (round 3)

The owner: "i still like the drawing of full colour upon game completion". Today's room draws it on
a live finish: `LiveApp` puts `CompletedMosaic` with `bloom` on `EndgameStage` until the mosaic
reports its settle beat, then swaps in `Endgame`. The arc is `ContributionMosaic`'s: ink, a diagonal
sweep into each square's full owner colour with the letters gone (about 1.7 s), the peak held
(1.05 s), and at the settle beat today's room cuts to the endgame's board. Round 2 had lost it: its
mount replaced the finished room from the first completed frame, so the board went straight from
the solve to the people's washes.

Round 3 draws the same component, unchanged, over the prototype's board in the board's own fit
box, so the frame stays the solve's: measured on every filmed frame of the live finish, desktop and
phone, light and dark, the board's rect never moves (0 px). The timing, chosen so the two read as
one moment:

- The bloom mounts the instant the solve starts to lift (the handover's fade), not on the finish
  keystroke, so the sweep starts from the top-left square as the solve's grid fades off it and the
  column fades in. However long the endgame's data takes, the two start together.
- The sweep and the peak run as today, under nothing.
- At the settle beat the mosaic lifts off the endgame's board over 360 ms (opacity, ease-out; 120
  ms under Reduce Motion, where the mosaic itself skips the sweep). Today cuts here; the lift lets
  the letters and the washes come back as one change.
- Anything started on the board mid-bloom (Play, a word, a step) lifts it at once.
- A room opened already finished draws no bloom, as today.

The phases are `core/bloom.ts` (under test). Strips: `column-*-completion-strip.png`, with
`today-desktop-*-completion-strip.png` for comparison, filmed in real time.

## A row click in Story (round 3)

The owner: clicking a row marked the row above it before playing. The cause was the step-to-row
mapping. A step names the go holding the last keystroke landed; a tapped go starts at its
before-state, where that keystroke is the previous go's last, so for the beat before its first
letter (about 450 ms, 27 frames at 60 Hz) the row above was current, and the page glided toward it.
`markedRow` (core/goTap.ts) fixes the mapping: until a run lands its first keystroke, it stands in
the row of that keystroke. It reads only the replay's start and the step, never the clicked row.
Tests click the first, a middle and the last row and check the current row on every frame from the
click through the go's pause; the page still follows the current row. Filmed in the room (29 Down,
row 11 of 13): round 2 marked row 10 for 27 frames after the click, round 3 for none
(`desktop-*-row-click-sequence.png`: click+0, mid-go, the pause).

## The capsule's ends (round 3)

The owner: the end buttons' hover fill sat inset from the capsule's rounded end with an uneven gap.
Round 2's keys were the capsule's full height inside 4 px of side padding, so a fill touched the
hairline above and below and sat 4 px (5 at the right) off the end. Now the keys sit flush and each
draws its fill inset by 4 px on every side: an end key's fill sits concentric in the capsule's end,
radius 17 against the capsule's inner 21. A press darkens the fill and presses the glyph; the fill
never moves. Story's tape ends the capsule inset the same way, rounded to nest (its focus ring hugs
it). The fan (the room's tray, floated over the react circle) becomes a capsule with circular stamps
inset 4 px, so its last stamp nests too; its press keeps the room's own scale, which stays
concentric because a circle scales about its centre. The react circle is its own fill and was
already exact.

| End gap, top / bottom / end (CSS px), light and dark | Round 2         | Round 3         |
| ---------------------------------------------------- | --------------- | --------------- |
| Paper speed, hover                                   | 0 / 0 / 4       | 4 / 4 / 4       |
| Paper ›, hover                                       | 0 / 0 / 5       | 4 / 4 / 4       |
| Paper keys, pressed                                  | 0.84 / 0.84 / 5 | 4 / 4 / 4       |
| Story play, hover and pressed                        | 0 / 0 / 4       | 4 / 4 / 4       |
| Story tape                                           | 0 / 0 / 12      | 4 / 4 / 4       |
| Fan, last stamp, hover                               | 4 / 4 / 6       | 4 / 4 / 4       |
| Fan, last stamp, pressed                             | 5.6 / 5.6 / 7.6 | 5.6 / 5.6 / 5.6 |

Fill radius against the capsule's inner radius, round 3: keys 17 in 21, fan stamps 16 in 20 (14.4
pressed, gap 5.6). Measured from the DOM and checked on the 4x crops' pixels; the crops of every end
in every state are in `crops/` and the sheets `capsule-ends-*-before-after.png`.

## Kept from round 1

The room's own reactions (the tray opened from the react circle, its `/` `!` `?` keycaps, the `/`
ring, press and hold or right click on a square), pixel parity outside the endgame's area (the
toolbar and sidebar crops of Today and Column match byte for byte, both themes, both widths), the
worst case, light and dark, and the phone in one layout under the same no-jump rule.

## New strings (prototype literals, no catalog key)

- Harness only: `Today`, `Column`, `Live`, `Phone`, `Worst case`, `Dark`, `Prototype variants`,
  `Replay animation (R)`.
- Fixture data: the worst case's room name and its long clue.

Everything else reads `copy/*.yaml` through `@crossy/copy/web`: `endgame.log.*`, `endgame.play.*`,
`endgame.step.*`, `endgame.word.*`, `room.reactions.*`, `solve.clueName`, `solve.clueTag`,
`completion.grid.focus` (the board's name), `shell.close` (Story's ×, a literal in round 1).

## Found along the way (outside the endgame)

- At completion `GameToolbar` inserted the Solved badge before the clock and dropped the room-actions
  button, so the time pill moved right by the badge's width and the faces slid right by the
  button's (Today too). Since fixed outside the fence: the badge now follows the clock, and the
  room-actions slot is held, empty, after the finish (`e2e/src/roomLayout.spec.ts`).
- On a phone, once the Solved badge is in, the clock runs under the presence avatars.
- On a phone a 15 by 15 board is 450 px wide in a 390 px window (the board's 30 px square floor),
  so its right edge scrolls, while solving and after.
- `StageBoard` still reads `--eg-ground` from today's `.eg-stage`; the prototype sets the tokens on
  its own frame.

## Open questions

1. The band keeps naming a word after the finish (the line's word, the hovered word, the open word).
   In Story that repeats the clue under the pager. Keep it, or quiet the band while Story is open?
2. The capsule's change animates its width (240 ms, once per open and close), because a scale would
   distort its border and shadow. Acceptable, or should the capsule be full width on both sides?
3. A phone's page is short: with Story's title up, about two goes show above the foot.

## Promoted (2026-12-13)

The owner approved round 3 and lifted the web pin. The room is production code in
`apps/web/src/endgame/`, on for every finished room. One per-browser escape hatch stays while it
beds in, as on iOS: `?endgame=0` opts the browser out and is remembered, so its finished rooms
are today's, and `?endgame=1` clears it (`apps/web/src/endgame/optOut.ts`). The fenced `PROTO(endgame-room)` mount, the harness, the picker, the stand-in server
and the simulated rooms are deleted; the review lab is `?demo=endgame` on the synthetic
fixtures, and the e2e spec plays a real finish on a local stack.

**Kept exactly.** Column as the base, drawn in LiveApp's solving markup, so the board's frame
is the solve's at completion (the e2e spec measures it through a live finish). The handover
and today's completion drawing on the board, timed as round 3 has them (`bloom.ts`). The tick
fixed at the line, the playhead in the column. Hover shows what a click opens, one rule for
both (`actionAt` on the board, `rowTarget` in Paper). A Story row click marks its own row from
click+0, through the go, at the pause (`markedRow`). The capsule's end keys and the fan's
stamps concentric with 4/4/4 px gaps, the focus ring in the gap. The one bar, the tape, the
pager, the toolbar's clock, the keyboard, the room's reactions, Reduce Motion as opacity only.

**Moved in.** The controller is `player.ts` (`EndgamePlayer`), the clocks `clock.ts` and
`wordStory.ts`, the parts `EndgameRoom`, `EndgameColumn`, `EndgameBoard`, `EndgameBar`,
`textParts`, and the round's pure modules keep their names (`goTap`, `told`, `wordPick`,
`pager`, `storyScroll`, `boardFocus`, `columnGeometry`, `bloom`), with their tests. The clock
reaches the toolbar through an `onClock` prop, not a window global.

**Added in promotion.**

- The whole-row tap and the spoken log, from the web branch that first built them on 18.3
  (`logTouch.ts`): a word row is one target and opens the word drawn nearest, the tapped line
  first; only a clear tap acts (under 10 px, and under 250 ms for a finger or a pen); every
  row is one element a screen reader reaches, a word row naming its clues and each further
  word its own button; no row is a tab stop.
- The other forms in the same frame: the picks as a list for a person without the keystrokes
  (`EndgameList.tsx`), and the finished board with an empty column when neither route
  answered or the answers are on their way.
- Story's close is named for its word ("Close 7 Down", `endgame.word.close`).
- The handover waits for a solve seen live. A reload mounts before the first sync says the
  game is over, so the room's bloom gate reads the connection too (iOS's CelebrationGate:
  live and ongoing, then completed); a reload or a revisit opens at rest, and with the endgame
  off lands on the settled record with no re-bloom. While the solve fades it takes no input.
- The open decisions as seams, one swappable thing each in `seams.ts`, today's choice pinned
  by `seams.test.ts`: the collision rule (`collision.ts`) and Story's clue band
  (`STORY_KEEPS_BAND`, kept).

**Ruled since (owner, 2026-12-13).**

- **A board tap opens the word, play running or not**, as on iOS. Play pauses where it stood
  and resumes when the word closes; a tap never skips ahead (`EndgamePlayer.skip` and
  `Timeline.skipAhead` are gone). Hover previews the word a click opens during play too, and
  the band names it. A still press plays at twice the speed from 350 ms, so a touch lifted
  between the tap's window and that does nothing.
- **The collision is B+A, two at a time** (`PAIR`, the iOS pacing lab's rule and numbers). A
  caption due while one other is read appears beside it, on time; both rows are lit and the
  board keeps pace. A third waits for the older of the two by A's rule: the keystrokes before
  it slow, slow to quick, none past OPEN_STEP (0.75 s); what is left holds at most HOLD_CAP
  (0.5 s, wall seconds), and the older's read is cut by the rest. `holdTheBoard` is gone; one
  at a time with no slowing is the same rule's other setting.
- **The caption room is fixed** (`columnGeometry`'s `caption`: from under the header to 0.62
  of a row above the line). Two at a time it is two fixed halves, SLOT_GAP (10 px) apart, and
  each caption keeps the half it arrived in for its whole life, the finish included at rest.
  Every caption in the room is one type size, chosen once from the room's height
  (`captionStep`: the largest step at which a headline's line fits a half), never from a
  caption, so two up at once always match. A caption that does not fit its half whole at
  that size sets its headline alone (the log's row keeps the rest); only a headline that still
  does not fit is clipped, fading its line's end in a one-line half. A second caption pushes
  nothing: the board's and the column's rects were identical on every frame of a demo play,
  desktop and phone. On a phone the halves are short (25 px on a 390 x 844 viewport, one
  headline line at 0.92), so two captions read as two headlines.
- **The opening is one row**, lighting its square, as its pick says; the first-word row goes
  (`splitOpening` and the opening seam are gone). Which keystroke it marks is the pick's own;
  the demo's opening is the first keystroke, in one sentence.

- **The clue list, as on iOS** ("copy ios good"). Before this the web endgame had no clue list
  at any width. A circle with the list glyph now ends the bar, as react leads it: the same
  44 px circle in the panel recipe, named "Show all clues" (`solve.clueList.show`). Both ends
  hold their place in every face; the capsule between them is the bar less the two circles
  (Paper's keys, unchanged, or Story's tape at full width). It opens the solve's own
  `ClueSheet`, clues only: no Analysis tab, no presence, nothing dimmed (a solved room fills
  every word, so the solve's rule would grey every row), and the word open in Story the one
  marked row. A chosen clue opens that word's Story by its clue (`EndgamePlayer.openClue`),
  exactly as a board tap or a log row does, play pausing and resuming as they do, and the
  sheet closes. On a phone the clue bar's label and list icon open the same sheet; they used
  to open the band's word. Where the sheet rests follows iOS's reason, not its pixels: on a
  desk it stands in the column's frame, with no scrim, so the board stays whole beside or
  above it (`clueSheet.ts`); on a phone it is the solve's 75dvh sheet. Focus moves into the
  sheet and stays there, Escape closes it and gives focus back to the button that opened it,
  and the endgame's keys stand aside while focus is in it, so Escape never closes Story under
  it. Under 340 px wide the foot's sides give 4 px each so Paper's capsule fits whole between
  the circles (at 320: 293 px in 296). The e2e spec checks at 390, 1280 and 2200 that the
  board's rect never moves through it, and the bar at 320 in Paper and Story.

**Changed since: the clue list is a page (2026-12-14).** The owner's ruling on four directions
built behind a picker: "page is good". The sheet above was rejected ("this yee yee ass sheet that
pops up in the endgame"), and so were Card (a finder grown from the clue circle) and Board (no
list, a dial of clues on the capsule's third face). In the finished room the clue list is now a
third page of the column, after Paper and Story, in their frame (`CluePage.tsx`). It fades in
place over the page it covers, which goes inert, and nothing rises over the board. Story's header
line holds Across and Down where Story keeps its pager, and the close where Story keeps its own;
the margin rule and the time column stay. Each row hangs the time its word was finished in the
time column, then its tag and clue, the word as it stood on its owners' washes, and how many wrong
letters went into its squares. Nobody is named. The facts are Story's own (`clueList.ts`): the
finished time is the first word row that has the word, the letters are that row's chips, and a
wrong letter is a keystroke in the word that typed a letter and was not correct. Hovering or
focusing a row outlines its word on the board, and the words its clue names; the band is left
alone. Choosing a row opens that word's Story (`EndgamePlayer.openClue`). On a phone it is the
same page in the phone's column. The circle at the bar's end toggles it and goes ink while it is
up, as react's does while its fan is open; on a phone the clue bar toggles it too. Focus lands on
the word open in Story, else the first clue; Down and Up move a row, Home and End go to the ends,
Enter opens Story, Escape closes the page and focus returns to the circle. The page is a labelled
region ("Clues") that owns its keys, so the endgame's keys stand aside while focus is in it. A
word opened from anywhere else closes it. Under Reduce Motion it comes and goes with no fade.
The solving room's `ClueSheet` is unchanged; the desk framing the finished room needed is gone.
`e2e/src/endgameCluePage.spec.ts` drives it at 390 and 1440 on the lab (`?demo=endgame`, whose
`prose=1` lays clue prose over its bare grids).

**Added since: the finish wake in the replay (2026-12-13).** The live finish wake
(`apps/web/src/crosstopher/`) plays in the replay too: when play lands the last square, the
black square beside it opens its eyes, looks at it, holds and closes, by the same chooser and
the same drawing. `FinishArrival` reads the player's frames for the one edge that counts: play,
short of the finish, landing the last square (a frame's `finish` marks the final hold play
itself arrived at). A scrub, a step, a key's landing or a pause's glide forward reaches the
finish without it. It wakes the first time this device watches that game through
(localStorage, keyed by game id; storage denied counts as the first, once a page), never under
Reduce Motion, and never when the live wake ran for the game in this tab's session. A layer
over the board: the board, the captions and the final hold are as they were. Tests:
`replayWake.test.ts` drives a real player; `e2e/src/crosstopher.spec.ts` plays a finished room
through and steps onto its finish.

**Dropped.** The Today variant and the picker; the worst-case room (the lab's `big` fixture
stands in); the slow-motion handover and the console handles the harness filmed with; the
controller's calls only other layouts used (a score's seek, the whole timeline). The 18.3
surface the room replaces is gone: the stage and bay, the log with its head line ("plays in
0:37", "186 / 186"), the word detail, the list under Reduce Motion, and the pacing rule of
ENDGAME-SURFACE.md section 2.3 (`EndgamePlay`, `WordDetail`, `EndgameStage`,
`EndgameMoments`, `PickCaption`, `pace.ts`).

**The `ultra` width (2200 px and up).** The solving room stacks its clues into a dock under
the board there, and the endgame first kept its two columns, so the board moved at
completion. The endgame now takes the solve's `ultra` rows and the board's raised cell cap,
and the column stands in the dock's row, at the dock's height and the rail's width (45rem),
centred under the board; on a live finish the solve's dock lies over it for the handover.
The e2e spec checks the board's rect at 390, 1280, 2200, 2560 and 3440 wide, and through a
live finish at 2560.

**Still open.** The three open questions above.
