# Endgame rethink: audit, principles, directions

**Status: pinned (owner, 2026-12-05).** Not normative and not scheduled. The owner's
ruling on reading it: "I like the replay as the centre, but this direction requires
substantial craft. I think we need to give this a great amount of attention; put a pin
in this for now." Nothing here overrides `ANALYSIS.md`, `REPLAY.md`, `TITLES.md`,
`SHARE.md` or `SITTINGS.md`; where a direction would overturn a recorded ruling it says
so. Pick this up as its own phase, starting from section 6.

**Unpinned 2026-12-10.** The owner approved building the endgame. Section 8 records the
rulings; `ENDGAME.md` and `ENDGAME-SURFACE.md` are the build spec. The audit below is
left as written.

What exists outside this file: a design canvas with today's post-game and the six
directions drawn for phone and desktop
(https://claude.ai/artifact/8gFepAjbwi5awcdbqQvmvD). The screenshots and the seeded
local stack this audit cites lived in a session scratch directory (paths under
`/private/tmp/`, called `shots/` below) and are not kept; the method in section 0 says
how to regenerate them.

One thing already follows from it: the Home Row solve screen (`design/solve/UX.md`)
leaves the keyboard's bay empty at completion, on purpose, until this work decides what
the record in that bay is.

## 0. How this was looked at

Neither offline route reaches the real post-game. The iOS `-demoRoom -i2dComplete`
script plays the bloom but wires no analysis fetch, so the panel would sit on
"Loading" (`apps/ios/Crossy/Crossy/DemoRoom.swift:244`, `SolveScreen.swift:615`).
The web `?demo=1` board has no backend and keeps the retired completion popup
(`apps/web/src/App.tsx:619`).

So I ran a throwaway local stack from the scratchpad (Testcontainers Postgres, the
real api and session services, Vite dev, mock JWKS, own port band, never production)
and seeded finished games straight into `cell_events` and `game_state`. The bundles
on screen are computed by the real API and engine. Rooms seeded, all on the repo's own
15x15 mosaic fixture grid: four friends in one sitting (27:50), a solo solve, two
people over two evenings, eight people, an abandoned game at 118 of 186, and six
one-letter-from-done rooms whose last letter a scripted teammate placed over a real
local WebSocket, so the live completion could be filmed. The harness is
`/private/tmp/claude-501/s/716925806573/scratchpad/endgame-rethink/work/stack.mts`
and is reusable for the prototype.

Caveats on the captures. Clue text is placeholder. In the live web frames the last
letter landed about 28 minutes after the seeded events, so those frames read 56:39
with a long stall; that is my seed, not the product. Not captured: iOS dark (the
simulator's appearance override never reached the app; the machine was under very
heavy load from other work), a small iPhone, and the iOS panel for the solo and
eight-person rooms (simctl cannot tap, so the open panel was captured only where a
live finish opens it by itself). Android has no offline harness that renders the
completed state, so Android is from code.

## 1. The audit

### 1.1 What the post-game shows today

One content stack, the same on all three clients, in this order
(`apps/ios/Sources/CrossyUI/AnalysisPanel.swift:70-129`,
`apps/web/src/ui/AnalysisPanel.tsx:200-330`, Android `AnalysisPanel.kt`):

| #   | Element                                                                                                                                                               | What it is for                                   |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| 1   | Gold eyebrow "SOLVED TOGETHER", with "Share card" (web adds "Copy share link")                                                                                        | names the state; hosts the share action          |
| 2   | Stat trio: TIME, SOLVERS, SQUARES                                                                                                                                     | the retired completion popup's headline          |
| 3   | Legend chips, self first as "You"; tapping one isolates that solver on the board                                                                                      | reads the mosaic's colours; the isolation filter |
| 4   | Caption "Each square shows who solved it first."                                                                                                                      | explains the mosaic                              |
| 5   | Momentum ribbon (web label "The room's tempo", iOS and Android "Momentum"), shaded stall, "picked up" marker; web desktop adds a play button and a draggable playhead | the room's pace; on web, the replay transport    |
| 6   | A two-line caption explaining how to read the ribbon                                                                                                                  | explains the chart                               |
| 7   | Titles: one row per titled solver, in ladder-rank order (dot, caps label, name, one grey evidence line)                                                               | credit and teasing                               |

Around it: the board wears the mosaic (a saturated letterless field at the bloom's
peak, settling to a blurred colour field under the letters), a clear glass word loupe,
and a brief confetti drift on iOS and Android.

How each surface presents it:

- **Web desktop, under 2200 px.** A right rail with tabs Clues and Analysis, Analysis
  selected on completion. Board left, wearing the mosaic. `shots/web-1440-quad-light.png`,
  `shots/web-1440-quad-dark.png`, `shots/web-1280-quad-light.png`.
- **Web at 2200 px and up.** The same panel as a 512 px column centred in a
  full-width dock under the board, with the ribbon below the fold at 1300 px tall.
  `shots/web-2560-quad-light-dock.png`.
- **Mobile web.** Nothing at rest but a "Done" badge. A list icon labelled "Show all
  clues and analysis" opens a 75dvh bottom sheet (`apps/web/src/ui/Clues.tsx:737`)
  over a blurred, dimmed board. No replay. `shots/mweb-390-quad-light-rest.png`,
  `shots/sheet-mweb.png`.
- **iOS.** A live finish plays the bloom, then melts the clue chrome open on the
  Analysis tab as a near full-height glass panel (`SolveScreen.swift:647-653`).
  Reopening a finished room shows the board and a gold "ANALYSIS" pill. No replay.
  `shots/sheet-ios-live-film.png`, `shots/ios-17-quad-light-analysis-open.png`,
  `shots/ios-17-quad-light-rest.png`.
- **Android.** A gold "ANALYSIS" door in the clue bar opens a Material modal bottom
  sheet with a Clues / Analysis segmented control (`ClueBar.kt:236`). No replay.
  Share is marked partial and not device-verified in `apps/android/PARITY.md`.
- **Abandoned.** iOS and Android show one grey line, "The host ended this game"
  (`CompletionMoment.swift:673`). Web shows nothing at all: no badge, no notice, a live
  looking selection and a frozen clock. The analysis endpoint answers 404.
  `shots/ios-17-abandoned-light.png`, `shots/web-1440-abandoned-light.png`.
- **Share.** A server-rendered card (portrait, og, solo) and a public page that loops
  the replay. `shots/sheet-cards.png`.

### 1.2 The critique

**It is a report, and the report covers the picture.** The surface is a KPI strip, a
legend, a line chart with a paragraph explaining how to read it, and a list. Meanwhile
the thing people just made together, the board, is either beside it (desktop) or under
it (every phone). On iOS the panel is fully open about four seconds after the last
letter in my recording: completion at t=5.0, bloom and confetti to t=7.0, settle at
t=8.0, panel covering the board at t=9.0 (`shots/sheet-ios-live-film.png`). The best
two seconds in the product hand off to a settings-style list.

**The stat trio carries almost no information.** Solvers: everyone on the call knows
who was there. Squares: 186 is a property of the grid, the same number every time
this puzzle is played, and says nothing about tonight. Time: already on screen in
the header. Two of three cells would be missed by nobody.

**The one chart needs a caption to be read, and has no people in it.** "Height
tracks solving speed. The shaded span is the room's longest pause; the marker is where
solving picked back up." A picture that needs that sentence has failed as a picture.
The ribbon is a single neutral line normalized to its own peak: no names, no words, no
clues, in a product whose whole subject is people. Its real job, shown by the web
replay, is to be a transport.

**The replay is the best thing here and it is nearly hidden.** Pressing play on web
desktop fills the board in solve order in each person's colour
(`shots/web-1440-quad-light-replay.png`). It is the only element that makes you lean
in. It lives behind a 28 px icon in a chart header, on one of five surfaces. Phones,
where a thumb scrub is the natural gesture, do not have it. REPLAY.md already says iOS
"very likely" should.

**The settled mosaic does not do its stated job.** It exists to show who solved
what. At rest it is a blurred pastel field, and with four solvers of neighbouring hue,
or with eight of any hue, you cannot tell who did what
(`shots/web-1440-quad-light.png`, `shots/web-1440-octet-light.png`,
`shots/ios-17-octet-light-rest.png`). The saturated letterless field at the bloom's
peak is the most Panton thing in the product (`shots/web-1440-live-bloom-field.png`,
`shots/ios-17-live-bloom.png`) and it lasts under two seconds. Isolation was added to
recover legibility, but on iOS, Android and mobile web the chips sit on a panel that
covers the board they filter.

**Titles are the right instinct in the wrong dress.** Personal, playful, counted:
correct. Rendered as ten-point caps over a name over a grey line, every title at the
same weight, in ladder order instead of you-first, and inert. "Overwrote 4 correct
squares": which four? "Led 5 of the long ones": which five? The log knows; the screen
does not say, and tapping does nothing. With eight people it is an eight-row list that
scrolls (`shots/web-1440-octet-light-titles.png`). A few detail lines read as written
rather than counted ("One square, flawlessly chosen", "Roamed the whole grid", "Busiest
pencil").

**The most narratable facts are shipped and never shown.** `moments.firstToFall` and
`moments.lastSquare` are in the bundle and decoded by all three clients, and rendered
by none (the only non-test references are the decoders: `completionAttribution.ts`,
`REST.swift`, `Rest.kt`). Who placed the last letter, and where, is not on any screen.

**Solo is a degraded group screen.** "SOLVERS 1", a legend with one chip reading
"You", the caption "Each square shows who solved it first.", and a board in one flat
colour (`shots/web-1440-solo-light.png`, `shots/ios-17-solo-light-rest.png`). The share
card already has a better idea, a pale-to-gold fill-order ramp, that the app itself
never shows (`shots/card-solo-portrait-light.png`).

**Abandoned gets nothing**, though the log holds everything and the game is terminal.

**A week later it is the same screen**, minus the celebration. Nothing says when it
was, or reads like something kept.

**Truth and parity defects found on the way** (each small, each real):

- Web's header clock is wall clock. On the two-evening room it reads 20:33:11 while the
  panel beside it reads 32:49 with "2 sittings" (`shots/web-1440-duo-sittings-light.png`;
  `apps/web/src/LiveApp.tsx:1211` derives it from `firstFillAt` and `completedAt`).
  D29 says active time is the headline on every surface. iOS reads
  `headlineSolveSeconds` and is correct.
- Mobile web's entry button says "clues and analysis" and opens the Clues tab
  (`LiveApp.tsx:1447`), so Analysis is two taps deep and unannounced; the on-screen
  keyboard stays up under a frozen board; nothing appears at completion but the bloom
  (`shots/mweb-390-live-settled.png`). The board also looks clipped at the right edge
  in my 390 px captures, which may be the zoomed mobile grid by design; worth a look.
- Web desktop populates the panel within about a second of the last letter, while the
  bloom is still playing beside it (`shots/seq/web-live-t01100.png`). iOS waits for the
  settle. Neither gives the moment the screen.
- The ribbon's label differs by platform ("The room's tempo" against "Momentum").
- The bundle is computed on read and cached only in API memory
  (`apps/api/src/archive/analysis.ts`, `analysisCache`). A ladder edit therefore
  re-titles every old room. That was the point when sittings landed; it is at odds with
  a finished room being a keepsake.

**Worth keeping.** First-correct attribution: fair and true. The bloom's field. The
replay's coupling of one clock to two views. The titles law: count, never interpret;
one title each; no shared axis. Active time and sittings. The share card: handsome,
spoiler-free by construction, one server render for every client. Isolation as a
filter. Exactly-once celebration (INV-3). Everything vector-pinned.

### 1.3 The data

**Recorded durably** (`apps/session/src/writer.ts:128,146,164,203`; DESIGN.md section 9):

- `cell_events (game_id, seq, cell, user_id, value, at)`: every write and every clear
  (value null), in order, with who and when and what was typed, wrong letters included.
  Kept in full, forever. This is a complete per-cell fill history.
- `check_events`: each accepted room check, its proposer, its time.
  `check_vote_events`: every vote opened, cast and closed, with electorate and outcome.
- `game_state`: final board (each cell's value and last writer, standing check marks,
  check count), `first_fill_at`, `completed_at`, `abandoned_at`, and frozen `stats`
  (`solveTimeSeconds`, `totalEvents`, `participantCount`, `checkCount`,
  `activeSolveSeconds`, `sittingCount`).
- `memberships` (role, `joined_at`), `games` (creator, created time, puzzle snapshot
  with clue cell indices, name), `puzzles` (title, author).

**Served today** (`GET /games/{id}/analysis`, completed games, members only):
`owners`, `momentum` (40 samples, duration), `moments` (first, last, turning point),
`sequence` (cell and second), `titles` (user, key, one evidence number), `sittings`.
User ids, cells, keys and numbers. No letters.

**Computed on the server and thrown away.** The whole per-solver stat sheet behind the
titles (`packages/engine/src/titles.ts:102-130`): fills, wrong writes, overwrites,
writes, burst, opening and closing fills, slots started and finished, meddles, slots
touched, marquee leads, spread, focus, home-quadrant fills, span, sittings present.
Only the winning key and one number per person leave the server.

**Derivable today with no new wire**, from `owners` + `sequence` + the clue cell
indices the client already holds: per-person square counts; per-word credit (who
placed each letter), when each word fell, the order words fell, the last word, how
long each word stood between its first and last letter; territory by region; every
stall, not only the longest; one person's run of consecutive squares; the fill-order
ramp. House rule applies: any number that reaches a screen should be an engine
reducer with vectors, shipped on the wire, so three clients cannot disagree. These
are small additive projections of a trace the API already walks.

**Recorded but needing a new wire field** (all cells, ids, counts, times; no letters):
which squares a title's evidence refers to (the saboteur's four squares, the
headliner's five words); wrong-guess counts per cell (the most fought-over square);
when checks and votes happened.

**Not recorded at all.** Cursor paths and dwell, so "where someone was stuck" is
unknowable and should stay unclaimed. Presence over time (connects and disconnects),
so attendance is only inferable from writes. Reactions: `react` is ephemeral
(PROTOCOL.md section 5 and 9), so the fire someone sent when a word fell is gone.
Which clue anyone had selected. Reactions are the one tempting gap: a count of
reactions per moment is the truest social signal available and is still a count. It
would cost a new append-only table written by the session service, an additive bundle
field, vectors, and a change in what a reaction is (from passing to kept), which is an
owner decision, not a design detail.

**What INV-6 permits once a game is completed.** A participant's client already holds
every final letter of a completed board; REPLAY.md relies on exactly this to replay
letters from local fills while the wire carries only cells and times. So anything
built from final letters plus cells, ids and times is safe on the client. Two
boundaries:

- _What people typed._ Wrong guesses are event values, not solution content, and on a
  completed game they reveal nothing the client lacks. But shipping them would put a
  letter-bearing field in a bundle whose safety today is that no field can hold a
  letter, and it would reverse REPLAY.md's ruling that tier 2 "will not ship letters".
  It must never reach the public share page.
- _Abandoned games._ The unfilled cells' answers must never ship, and neither may
  correctness: marking which filled cells were right is a free check on a puzzle the
  group can start again from the library. An abandoned recap can use only what the
  client already has (the standing letters and each cell's last writer, PROTOCOL
  section 4) plus event times and counts. So: hands by last writer, squares filled,
  time spent, sittings. No first-correct mosaic, no titles that depend on correctness.

### 1.4 Owner rulings on record

Numbered so the directions can say what they keep and what they would overturn.

- **R1** Moments may be judged, people are never scored against each other. No
  leaderboard, no rating, no fastest solver (ANALYSIS.md).
- **R2** The Analysis tab is the whole post-game surface; the completion popup is
  retired; Analysis is the default tab; Clues stays available and shows the plain
  board (2026-07-13).
- **R3** Titles count and never interpret; at most one title per solver; a title may
  cite its own number; no shared axis. The unlock moment is dead (2026-07-16).
- **R4** Everyone who landed a square gets a title; everyone who typed is in the pool;
  a solo solve has none (2026-07-16).
- **R5** The settled record is a blurred colour field under crisp ink; isolation is
  crisp (2026-07-17).
- **R6** Replay: compressed real time in about eight seconds, fixed length plus scrub,
  no speed control, owner tint throughout, on demand and never auto-play, rests on the
  full mosaic, unsolved squares blank. Mobile web is not a first-class replay surface;
  iOS owns its own call (2026-07-13).
- **R7** Active time is the headline time everywhere; sitting count is context at two
  or more; wall clock is flavour only (D29).
- **R8** The share card never carries a letter; the server render is the single visual
  source for native clients; credits keep wire order; a solo card uses the fill-order
  ramp (SHARE.md).
- **R9** iOS: the panel arrives after the bloom settles and melts open on Analysis
  (2026-07-13); confetti is restrained and skipped under Reduce Motion (2026-07-11);
  post-game stats live on the analysis surface, never the facts sheet (2026-07-12);
  the word loupe is glass above paper (2026-07-16); isolation is a filter and can never
  replay the bloom.
- **R10** Abandoned is terminal and quiet, one line; a recap is deferred.
- **R11** Title labels are vector-pinned; the detail lines are client-owned prose.
- **R12** Colour stays with the person; chrome stays achromatic (iOS DESIGN.md).
- **R13** The bundle is served for completed games to members only.

## 2. First principles

### 2.1 What the two minutes are

The puzzle falls. Someone says something. Then, in roughly this order, people ask:
who got that one; I cannot believe you stamped over my answer; we sat on that corner
for ages; how long did that take; one more, or goodnight. The friends are the
entertainment. The screen's job is to give the conversation things to point at. A
report read in silence is the wrong shape for a room that is talking.

Testing the candidates:

- **Reliving a moment.** Yes, and only replay does it today.
- **Credit and bragging.** Yes, personal and specific, never a table.
- **Teasing.** Yes. It is why the saboteur outranks everything on the ladder. It needs
  evidence you can show the accused.
- **Who carried which corner.** Yes, and the mosaic answers it only when it is crisp.
- **The turning point.** Sometimes. A stall and a break is a story when it was long;
  the 120-second floor is right. It is one beat, not a chart.
- **Where the group got stuck.** People want it and the log cannot honestly give it.
  What can be counted is how long a word stood half-filled. Say that, never "stuck".
- **How tonight compares with last week.** Not in these two minutes. Different puzzle,
  different people, different length. It belongs to a later surface or to nothing.
- **A thing to post.** Yes, for one person in the room, once. Already well served.
- **A reason to start another.** Yes, as one quiet action. Never a prompt.

What changes with the room:

- **Solo.** No one to credit or tease. The interesting axis is time: the order the
  grid came, the word that held out, the pace. Titles are rightly off.
- **Two.** A duet. Two hands on one grid is the whole picture; titles are thin with
  two people and a turning point matters more.
- **Three to five.** The design centre. Territory, titles and teasing all work.
- **Eight.** A cast. No list fits; the mosaic turns to confetti; only one person at a
  time can be read. Needs paging or isolation by default, and you-first ordering.
- **Abandoned.** People want an honest account, not a celebration: how far, who did
  what, where it stopped. And the same permanence as a finished room.
- **A week later.** One person, alone, no call. They want to know what this was (which
  puzzle, when, who), see the picture, maybe play it back, maybe play the puzzle again.
  No celebration, nothing to dismiss.

Phone against desktop. The phone is in one hand, often with the call on speaker,
looked at in bursts of a few seconds. Only the board is big enough to be a picture, so
there is room for one picture, one sentence and one control at a time, and the thumb
reaches the bottom third. The desktop has width, a pointer and a keyboard: board and
a companion column at once, hover for evidence without a mode, space to play.

### 2.2 The rules

Each is written so a design can pass or fail it.

1. **The board is the analysis.** Every fact shown is drawn on the grid or points at
   squares on it. A fact with no place on the board or on the solve's clock does not
   ship. (Fails today: Solvers, Squares.)
2. **Every claim opens to its evidence.** Any number or sentence is the output of a
   tested, vector-pinned function over recorded events, and one tap or hover shows the
   squares or the moment it was counted from. Test: can a sceptical friend on the call
   check it in one gesture? (Fails today: every title.)
3. **Count, never interpret.** R3, kept and extended to all copy. No causes, no
   "stuck", no "helped", no generated prose.
4. **People are colour; everything else is ink.** Identity colours are the only
   chroma. If a picture needs a caption to be read, redraw the picture. (Fails today:
   the ribbon and its caption.)
5. **Credit is personal, never comparative, and you come first.** R1 and R3 kept.
   Everyone sees the same facts; each person sees their own first. No fact exists on
   one screen and not another, so "look at this" always works on a call.
6. **The celebration owns the screen; the record waits to be asked.** Nothing covers
   or competes with the board during the bloom, and the record never arrives as a
   sheet over the picture it explains. (Fails today: iOS melt, Android and web sheets,
   the web rail populating mid-bloom.)
7. **The room moves, the instrument does not.** Carried from the solve screen. At
   completion the board stays where it was. The space the keyboard leaves is where the
   record lives. (Fails today: iOS re-centres the board, then covers it.)
8. **One glance, one sentence, one thumb.** On a phone the first screen after the
   bloom is one picture, at most one sentence and one control, with nothing to scroll
   before the point.
9. **Designed for one, two, five and eight.** No section that vanishes and leaves a
   hole, no list longer than the screen, no label that is silly for one person.
   (Fails today: solo, eight.)
10. **Terminal is terminal.** An abandoned room gets an honest record built only from
    facts that leak nothing.
11. **A finished room is a keepsake.** It opens settled, says when and who, and shows
    the same facts next year as tonight.
12. **Sharing is its own composition.** Never an export of the screen, never a letter.
    R8, kept.
13. **Once, on the edge.** Motion that celebrates plays once, when it happens, and
    never on a revisit. Replay moves only when asked. INV-3 and R6, kept.

## 3. The givens, challenged

- **That it is a tab or a panel.** Wrong frame. A tab beside Clues says "reference
  material". The post-game is a state of the room. Keep clue lookup; drop the idea
  that analysis is a second document.
- **That it is charts.** There should be no chart. The grid is the chart; the ribbon
  is a scrubber wearing a chart's clothes.
- **That phone and desktop show the same content.** Same facts, yes. Same
  arrangement, no. Phone is one thing at a time under a fixed board. Desktop is the
  board with its notes beside it.
- **That it appears the instant the puzzle completes.** No. Bloom, hold, one line,
  then rest. The web rail filling in during the bloom is the worst offender because it
  looks deliberate.
- **That everyone sees the same thing.** Same facts, own-first order. Different facts
  per person would break pointing on a call, so I would not go further than ordering.
- **That the board disappears or shrinks.** Never again. This is the one given I
  would make a hard rule against.
- **That titles and awards are the mechanism for credit.** Half right. Territory is
  the primary credit and it is already on the board. Titles are captions on a hand.
  They should stay, lose their list, and gain their evidence.
- **That sharing is an export of this screen.** It already is not, and that is right.
  The open question is the reverse: whether the screen should become the share.

## 4. Directions

Six, each indexing the solve by a different thing: structure, time, language, people,
words, artifact. Sketches are 390x844 and about 1440x900.

Two pieces of stage recur and are worth naming once.

- **The bay.** On a phone the keyboard leaves at completion and frees the bottom two
  fifths of the screen. The board stays put (rule 7) and the record lives in the bay.
- **Crisp on touch.** The blurred field (R5) may stay as the room at rest. Any act of
  reading (isolate, scrub, tap a word) switches to the crisp per-cell tint that
  isolation and replay already use.

### Direction 1. House Style

**Thesis.** Keep the tab and the panel, cut everything that does not earn its place,
and stop covering the board. The disciplined best version of today, and the baseline
the others must beat.

**At completion.** The bloom plays on an uncovered board. After the settle the panel
rises into the bay on phones and fills the rail on desktop. Order: one line of time
and context, then titles with yours first, then a slim transport. The stat trio, both
captions and the legend block go; the legend's job moves to the title rows, which are
the people. Tapping a title row lights that person's squares, and, where the evidence
has squares, those squares.

```
PHONE                                  DESKTOP
+----------------------------------+   +------------------------------------------------------------------------+
| <    [v 27:50]   [^]    (E P J T)|   | Tuesday evening  Done  27:50                          (E P J T)  Share |
|                                  |   +---------------------------------------------+--------------------------+
| +------------------------------+ |   |                                             | Clues    Analysis        |
| |                              | |   |                                             | ------------------------ |
| |  BOARD, where it was while   | |   |                                             | SOLVED TOGETHER   Share  |
| |  solving. Never covered.     | |   |      BOARD, mosaic                          | 27:50, one sitting       |
| |  Mosaic at rest.             | |   |                                             |                          |
| |                              | |   |      title row hovered:                     | o You    THE ICE BREAKER |
| +------------------------------+ |   |      that hand goes crisp,                  |   Ended a 4:02 silence   |
| [ Clues | Analysis ]      Share  |   |      evidence squares ring                  | o Jules  THE SABOTEUR    |
| 27:50, one sitting               |   |                                             |   Overwrote 4 squares    |
| o You    THE ICE BREAKER       > |   |                                             | o Priya  THE HEADLINER   |
| o Jules  THE SABOTEUR          > |   |                                             | o Tomas  THE SPRINTER    |
| o Priya  THE HEADLINER         > |   |                                             |                          |
| |>  ~~~/\~~~[  ]~/\~~~~  27:50   |   |                                             | |> ~~~/\~~[  ]~/\~~ 27:50|
+----------------------------------+   +---------------------------------------------+--------------------------+
```

**Facts used.** Everything in today's bundle. New wire: `evidenceCells` per title
(additive, cells only, vectors first) if evidence is to light. Replay ports to iOS,
Android and mobile web on the existing `sequence`.

**Solo.** Time line, the fill-order ramp on the board (the share card's solo idea, in
the app), the transport. **Abandoned.** The same panel with a plain line ("Ended at
118 of 186") and hands by last writer; needs the gate change in 1.3. **Eight.** Your
row, then the rest; the bay scrolls, which bends rule 9.

**Share.** Unchanged.

**Keeps** R1 to R13, except that R9's full melt becomes a bay-height rise.

**Best thing.** Shippable in pieces, no ruling overturned, fixes the worst of today.
**Most likely to kill it.** It is still a list beside a board. It would be better and
nobody would feel anything.

### Direction 2. Playback

**Thesis.** A finished board is a recording. The post-game is a player, and scrubbing
it is the analysis. The radical one: there is no dashboard at all.

**At completion.** Bloom, hold, settle. Then the bay holds one large scrubber parked
at the end, with ticks for chapters. The chapters are the counted beats: first
square, each sitting seam, the long silence, the square that ended it, the last
square. Drag and the board fills and empties in each person's colour; a single
caption under the board reads the playhead. Titles are captions pinned to the time
they were earned: scrub past the saboteur's overwrites and those squares blink out
and come back. Nothing plays until touched (R6).

```
PHONE                                  DESKTOP
+----------------------------------+   +------------------------------------------------------------------------+
| <    [v 27:50]   [^]    (E P J T)|   | Tuesday evening  Done  27:50                          (E P J T)  Share |
|                                  |   +----------------------------------------------+-------------------------+
| +------------------------------+ |   |                                              | CHAPTERS                |
| |  # # . . . # # # . . . # #   | |   |                                              |  0:00  First square     |
| |  # # # . . . # # . . # # #   | |   |                                              |        o Tomas, 1 Across|
| |  board filled to playhead,   | |   |       BOARD, filled to the playhead,         | 13:33  Silence, 4:02    |
| |  each square in its solver's | |   |       crisp tint, unsolved blank             | 17:35  o You end it     |
| |  colour, the rest blank      | |   |                                              |        25 squares in 30s|
| +------------------------------+ |   |                                              | 21:10  o Jules, 4 over  |
|  11:37    82 of 186              |   |                                              | 27:50  Last square      |
|  o Priya, 8 squares in 30 s      |   |                                              |        o Priya, 54 Down |
|                                  |   |                                              |                         |
|  |>  .----|----[====]--|---o     |   +----------------------------------------------+-------------------------+
|      first    silence   last     |   | |>   0:00 .------|---------[=====]--|----------------o 27:50   11:37   |
|  Share              Play again   |   |          first           silence   break            last               |
+----------------------------------+   +------------------------------------------------------------------------+
```

**Facts used.** `sequence`, `owners`, `moments` (all three, including the two unused
today), `sittings`, `titles`. New wire, additive: a time and cells for each title's
evidence so captions can pin and light. Optional and larger: what people actually
typed (wrong guesses appearing and being corrected), which is the funniest material in
the log and reverses REPLAY.md's "will not ship letters". Optional later: a shared
playhead so one person's scrub moves everyone's board, at the cost of a new ephemeral
message; I would not start there.

**Solo.** Its best case: the grid arriving in order, the ramp as the tint. **Abandoned.**
The film stops where the room stopped; honest by construction, using last-writer hands
and event times only. **Eight.** Scales without change; a scrub shows one moment, not
eight rows.

**Share.** The link that already opens to the looping replay becomes the primary
share; the card is its still.

**Keeps** R1, R3, R4, R6 (on demand, fixed length, owner tint, blank unsolved), R7, R8.
**Overturns** R2 (no tab, no panel) and R6's "mobile web is not first-class" for
replay. Strains R5: the room rests on the blurred field but spends its life crisp.

**Best thing.** It is the only direction where the product shows the room what
actually happened, and it already works on one surface. **Most likely to kill it.**
At rest it is a board and a slider, and a slider does not invite. If people do not
touch it they see nothing. It needs a strong parked state, which is why it wants
direction 3's sentence above it.

### Direction 3. The Line

**Thesis.** One sentence a friend could say out loud, set in type under the board,
with every noun in it tappable. Nothing else until asked.

**At completion.** Bloom, hold. As it settles, a single serif sentence fades in under
the board, built from fixed clauses the way the ladder is built from rungs: each
clause has a gate and a count, and at most three run. Tapping an underlined noun shows
its evidence on the board ("4:02" shades the squares either side of the silence;
"Jules" isolates his hand; "the last square" rings it). Below it: Share, Play again.

```
PHONE                                  DESKTOP
+----------------------------------+   +------------------------------------------------------------------------+
| <    [v 27:50]   [^]    (E P J T)|   | Tuesday evening  Done                                 (E P J T)  Share |
|                                  |   +------------------------------------------------------------------------+
| +------------------------------+ |   |                                                                        |
| |                              | |   |        +----------------------------+                                  |
| |  BOARD, mosaic               | |   |        |                            |    Four of you, 27:50.           |
| |  (the tapped noun's          | |   |        |                            |                                  |
| |   evidence goes crisp)       | |   |        |    BOARD, mosaic           |    Quiet for 4:02 until          |
| |                              | |   |        |                            |    _you_ put in 35 Across.       |
| +------------------------------+ |   |        |                            |                                  |
|                                  |   |        |                            |    _Jules_ wrote over            |
|  Four of you, 27:50.             |   |        |                            |    4 finished squares.           |
|  Quiet for _4:02_ until _you_    |   |        +----------------------------+                                  |
|  put in _35 Across_.             |   |                                          _Priya_ had the last square.  |
|  _Jules_ wrote over 4 finished   |   |                                                                        |
|  squares.                        |   |                                          Share     Play again          |
|                                  |   |                                                                        |
|  Share              Play again   |   |                                                                        |
+----------------------------------+   +------------------------------------------------------------------------+
```

**Facts used.** Duration and sittings, the turning point, the last square, titles and
their evidence, per-word finish (to name "35 Across"). New normative ground: a clause
table with gates, an order and pinned wording (`vectors/analysis/lines.json`), because
here the sentence is the product and three clients must print the same one. Needs the
word projection and title evidence cells on the wire.

**Solo.** "On your own, 28:08. The last word in was 19 Across." **Abandoned.** "Ended
at 118 of 186 after 17:16." **Eight.** At most three clauses however many people; the
rest is reached through names. Passes rule 9 cleanly.

**Share.** The sentence is also the caption the share sheet offers with the card. It
contains clue numbers, never answers, so it is safe to post.

**Keeps** R1, R3 (clauses count, with gates), R7, R8, R12. **Overturns** R2. Leaves
titles as the source of clauses and stops listing them, which bends R4's promise that
everyone gets a visible superlative: in a big room most titles would be one tap away.

**Best thing.** It is glanceable, speakable and calm; it passes rule 8 better than
anything here; it is the register of the share card and of apple.com. **Most likely to
kill it.** Templated sentences are one bad clause from reading as machine-written, and
the owner has killed copy for that. It survives only if the clause table is small,
flat and edited by a person, and if silence is allowed when no clause passes its gate.

### Direction 4. Hands

**Thesis.** Credit is territory. Each person gets a plate about themselves, their own
hand alone on the board, and the room is the deck.

**At completion.** Bloom, hold, settle. Then the board isolates to your hand, crisp,
and the bay shows your plate: your colour, your name, your title as the caption, the
title's own fact, and the count of your squares. Swipe for the next person; the board
follows. The last plate is everyone, the full mosaic. On desktop the plates stand in a
column and hovering one isolates.

```
PHONE                                  DESKTOP
+----------------------------------+   +------------------------------------------------------------------------+
| <    [v 27:50]   [^]    (E P J T)|   | Tuesday evening  Done  27:50                          (E P J T)  Share |
|                                  |   +---------------------------------------------+--------------------------+
| +------------------------------+ |   |                                             | +----------------------+ |
| |  . . . . # # . . . . . . .   | |   |                                             | | o YOU                | |
| |  . . . # # # . . . . . . .   | |   |                                             | | The ice breaker      | |
| |  only your squares in your   | |   |      BOARD                                  | | Ended a 4:02 silence | |
| |  colour; everyone else paper | |   |      hovered plate's hand is crisp,         | | 39 squares           | |
| |  . . . . . . # # # . . . .   | |   |      the rest recedes to paper              | +----------------------+ |
| +------------------------------+ |   |                                             | +----------------------+ |
| +------------------------------+ |   |                                             | | o JULES              | |
| | o YOU                        | |   |                                             | | The saboteur         | |
| | The ice breaker              | |   |                                             | | Wrote over 4 squares | |
| | Ended a 4:02 silence         | |   |                                             | +----------------------+ |
| | 39 squares                   | |   |                                             | +----------------------+ |
| +------------------------------+ |   |                                             | | o PRIYA   The head.. | |
|        (o) o  o  o  [all]        |   |                                             | +----------------------+ |
|  Share my hand      Play again   |   |                                             |  Everyone                |
+----------------------------------+   +---------------------------------------------+--------------------------+
```

**Facts used.** `owners`, `titles`. New wire if a plate carries more than the title:
the caller's own row of the stat sheet, or everyone's (additive `solvers` field;
computed already, only served). New share variant: a card with one hand coloured, which
needs a `solver` parameter on the card route and a builder variant.

**Solo.** One plate: your hand as a fill-order ramp, the last word, the time.
**Abandoned.** Hands by last writer; plates carry only square counts. **Eight.** The
only direction that gets better with eight: a deck pages where a list scrolls, and one
hand at a time is the only way an eight-colour board can be read.

**Share.** "My hand", per person, plus the room card.

**Keeps** R3's one-title rule if a plate shows only its title's fact and its
territory. **Strains R1 and R3** the moment plates carry the same stat rows: a deck
you swipe through is a shared axis by stealth. Needs an explicit ruling. **Overturns**
R2.

**Best thing.** Everyone looks at their own first, which is true to how people behave,
and it makes the mosaic legible. **Most likely to kill it.** On a call it splits the
room into private screens at the moment they want a common one, and plates drift toward
a scoreboard unless the no-shared-axis law is held hard.

### Direction 5. Word by Word

**Thesis.** The question on the call is "who got that one", so the solved grid answers
it wherever you touch it and the clue list becomes the credits. There is no analysis
surface at all.

**At completion.** Bloom, hold, settle. The room is then simply the room with credit
switched on. Tap any word: the loupe frames it, its letters take their solvers'
colours, and the clue bar reads the clue and a credit line. The clue list gains, per
row, the solvers' dots and when the word fell, and can be sorted by puzzle order or
solve order. Three counted word moments sit at the head: the first word in, the last
word in, and the holdout (the word that stood longest between its first and last
letter).

```
PHONE                                  DESKTOP
+----------------------------------+   +------------------------------------------------------------------------+
| <    [v 27:50]   [^]    (E P J T)|   | Tuesday evening  Done  27:50                          (E P J T)  Share |
|                                  |   | 34A  Sky sight      o Priya S T A   o You R     fell 52nd, at 19:04    |
| +------------------------------+ |   +---------------------------------------------+--------------------------+
| |                              | |   |                                             | Puzzle order | Solve order|
| |  BOARD                       | |   |                                             | First in   1A  o Tomas   |
| |        .---------.           | |   |                                             | Last in   54D  o Priya   |
| |        | S T A R |  loupe;   | |   |      BOARD                                  | Held out  25A  9:12      |
| |        '---------'  letters  | |   |      selected word in its solvers'          | ------------------------ |
| |        in solvers' colours   | |   |      colours under the loupe                | ACROSS                   |
| +------------------------------+ |   |                                             |  1 Kind of orbit  o  0:04|
|  34A  Sky sight                  |   |                                             |  5 Old flame?    oo  3:41|
|  o Priya S T A    o You R        |   |                                             | 10 Second wind    o  6:10|
|  Fell 52nd of 68, at 19:04       |   |                                             | 14 It may be..   ooo 11:02|
|                                  |   |                                             | 15 Sky sight      o  2:15|
|  <  prev word        next word > |   |                                             | ...                      |
|  First in  Last in  Held out     |   |                                             | DOWN ...                 |
+----------------------------------+   +---------------------------------------------+--------------------------+
```

**Facts used.** `owners`, `sequence`, and the clue cell indices already on the client.
All derivable today; to honour the tested-function rule it should become an engine
projection with vectors, shipped additively (`words`: per slot, first and finish
second, finishing order, owner split). No letters on the wire; letters come from the
local board.

**Solo.** Works unchanged and is the best solo story here: the order the grid came and
the word that held out. **Abandoned.** Works for standing words using last writer and
event times; unfinished words say nothing. **Eight.** Indifferent to head count, which
is its quiet strength.

**Share.** Unchanged. Nothing word-level can be shared without spoiling.

**Keeps** R1, R3 ("held out 9:12" is a count; it must never say stuck), R7, R8, and the
loupe ruling in R9. **Overturns** R2 by merging Analysis into Clues. This is the
clue-layer moment TITLES.md set aside as "a separate, later concern".

**Best thing.** It answers the question people actually ask, with zero new chrome, and
it is true in every room size. **Most likely to kill it.** It is reference, not a
moment. There is nothing to look at first, so the two minutes after the bloom feel
empty unless something else opens the scene.

### Direction 6. The Poster

**Thesis.** The post-game is one composed object, the same one the group chat will
see, and a finished room becomes a poster you keep.

**At completion.** The bloom's letterless field does not settle back into a working
board. The screen recomposes around it into the poster: lockup, puzzle title and
byline, the mosaic at full strength, the time, and the credits as film credits. Two
actions: Share and Replay. The lettered board is one tap behind it ("Board"). The
rooms list becomes a wall of these.

```
PHONE                                  DESKTOP
+----------------------------------+   +------------------------------------------------------------------------+
| <                          Board |   | <  Rooms                                                         Board |
|                                  |   +------------------------------------------------------------------------+
|  [#] Crossy          2 Dec 2026  |   |                                                                        |
|                                  |   |     [#] Crossy                                         2 Dec 2026      |
|  Midsummer Crossings             |   |                                                                        |
|  by Wren Ellery, 15x15           |   |     +--------------------------+      Midsummer Crossings              |
| +------------------------------+ |   |     |                          |      by Wren Ellery, 15x15            |
| |                              | |   |     |                          |                                       |
| |  MOSAIC, letterless,         | |   |     |   MOSAIC, letterless,    |      27:50                            |
| |  full-strength field         | |   |     |   full-strength field    |                                       |
| |                              | |   |     |                          |      o Jules   the saboteur           |
| +------------------------------+ |   |     |                          |      o Eamon   the ice breaker        |
|  27:50                           |   |     |                          |      o Priya   the headliner          |
|  o Jules  the saboteur           |   |     +--------------------------+      o Tomas   the sprinter           |
|  o Eamon  the ice breaker        |   |                                                                        |
|  o Priya  the headliner          |   |                                       Share        Replay              |
|  o Tomas  the sprinter           |   |                                                                        |
|  Share                  Replay   |   |                                                                        |
+----------------------------------+   +------------------------------------------------------------------------+
```

**Facts used.** Exactly the share card's inputs, all of which exist. No new data. To be
a true keepsake the bundle should be persisted once at completion instead of being
recomputed on read (one API-owned column or table, single writer), so a ladder edit
cannot re-title an old poster.

**Solo.** The gold ramp poster, already designed. **Abandoned.** A plain, unfinished
poster: the mosaic with its gaps, "Ended at 118 of 186". Honest, and oddly good-looking.
**Eight.** Credits in two columns, at most eight, as the card already does.

**Share.** The poster is the share. What you see is what you send.

**Keeps** R1, R3, R4, R7, R8, R11. **Overturns** R2 and, on this surface, R5 (the
poster is crisp, not blurred). Makes the solved, lettered board secondary.

**Best thing.** The highest craft ceiling and the cheapest build: no drift between
screen and share, a real object, a rooms list worth scrolling. **Most likely to kill
it.** It is static, and it hides the letters at the exact moment people want to point
at words. It serves the group chat and the week after better than the call.

### Killed, and why

- **An awards ceremony** (titles revealed one at a time). Makes a talking room wait
  for an animation, and is dead on every revisit.
- **A generated recap.** Non-deterministic, uncountable, reads as AI. Fails rules 2
  and 3 by design.
- **Any leaderboard, MVP, percentage bar or contribution pie.** R1. Also turns a
  friendly room competitive, which is not this product.
- **A "where you got stuck" heat map.** Cursor dwell is not recorded and stuck is an
  interpretation. The honest remainder is "held out", which direction 5 carries.
- **Tonight against last week.** Different puzzles and rosters are not comparable,
  and it needs a cross-game read model. A separate surface, if ever.
- **Different private facts per viewer.** Breaks pointing on a call. Ordering only.
- **A film strip of six thumbnail boards.** A weaker Playback; its content survives as
  chapters.
- **A room-wide synced replay as the opening move.** New ephemeral message, and it
  takes control of other people's screens. Parked as a later option inside Playback.
- **Ranking moments by recorded reactions.** The best social signal available, but it
  changes what a reaction is. Parked behind an owner question.
- **A bigger celebration.** The bloom is already right. The problem is what follows it.
- **A better chart.** Any chart.

## 5. Calls that hold in any direction

**Voice and copy.**

- A sentence is a subject, a count, a noun. "Jules wrote over 4 finished squares."
- No praise words, no exclamation marks, no second-person cheering, no jokes in
  system copy. The only wit allowed is a title's label, which is pinned in vectors.
- No captions that explain a picture. If it needs one, the picture is wrong.
- Times as M:SS. Counts as digits. No percentages: a percentage is a rank.
- "You" for the viewer, names for everyone else, each with their colour dot.
- Never "stuck", "helped", "carried", "saved". Those are causes.
- Say nothing when there is nothing to say. No empty states, no placeholder titles.
- Rewrite the detail lines that editorialize: "One square, flawlessly chosen" to
  "1 square, none wrong"; "Busiest pencil, 61 letters down" to "61 letters typed";
  "Roamed the whole grid" to a count of rows and columns reached (needs the number on
  the wire, since the rung carries no evidence today). These lines are client-owned
  (R11); I would pin them in vectors too, since three clients print them.
- Abandoned copy stays flat: "The host ended this game at 118 of 186."

**Colour.** Identity colours are the only chroma and mean a person, always. Gold is
the brand's mark and appears once, on the completion mark; it is not a data colour, so
the gold ribbon on iOS and the gold Analysis door go to ink. Colour is never the only
carrier: a name or an initial accompanies it wherever a claim is made. The blurred
field may stay as the room at rest; any act of reading goes crisp. I would also ask
the owner to look again at whether the rest state should be crisp in rooms of two to
four, since the fog is where attribution is lost.

**Motion and Reduce Motion.** The bloom and confetti play once on the live edge and
never again. The record arrives with one short rise or fade in the bay, never a
surface travelling across the board. Replay moves only when asked. Under Reduce
Motion: the settled frame at once (as today), the record present without animation,
and replay offered as steps between chapters with a cross-fade, while a direct drag
of the scrubber stays allowed because the person is driving it.

**The hand-off.** T+0: the last letter lands; the keyboard leaves; the board does not
move. T+0.1: the field blooms. Hold 1.6 s and settle 0.9 s, as today
(`CompletionMoment.swift:68-70`). About T+3: the record's first line appears in the
bay. About T+4: its controls. Nothing opens over the board, on any platform, ever. On
desktop the rail stays empty until the settle. A late joiner or a reopened room gets
the settled state immediately.

**Accessibility.** After the board, the first thing VoiceOver and TalkBack reach is
the record's first line. A word announces its clue, its answer and who placed it. The
scrubber is an adjustable control whose value reads time and squares ("11:37 of 27:50,
82 of 186 squares"). Titles are a list of name, title, fact. Hit targets 44 pt.
Dynamic Type wraps the line and lets the bay scroll rather than shrinking the board.
Reduce Transparency turns glass solid. Tint behind ink keeps the board's contrast
floors on both grounds.

**An old room.** Opens settled, no bloom, no confetti. The first line carries the
date and the people. Share stays. One quiet action offers the same puzzle again (the
library's new-game path already exists). The record shows the same facts as the night
it was made, which argues for persisting the bundle at completion.

**Parity.** One bundle, one set of engine reducers, one copy table, one set of
gestures (tap a word, scrub, isolate) on iOS, Android and web. Arrangement is free
per platform and the web is not the visual spec. No platform ships a fact the others
cannot show; today's web-only replay is the gap to close first. Every new number is an
engine reducer with vectors before any client draws it, and every wire change is
additive, since `vectors/` and PROTOCOL.md are shared ground.

## 6. Recommendation

**Build Playback as the spine, touchable Word by Word, opening on The Line, with
House Style's cuts taken immediately.** Hold Hands and The Poster.

Why this and not the others. Playback is the only direction that shows the room what
happened, it already exists on one surface with its wire and vectors done, and it is
most natural exactly where it is missing, under a thumb. Its weakness is a dull
parked state, and The Line is the cure: one sentence gives the room its headline and
gives the scrubber its chapters. Word by Word answers the question people actually
ask and costs no chrome. Hands is the right answer for eight people and the riskiest
against R1, so it waits on a ruling. The Poster is the right answer for the week
after and can arrive later as the cover of an old room without changing anything
built before it.

Order of work:

1. **The stage, no wire change.** The board stops moving and is never covered; the
   record lives in the bay on phones; the desktop rail stays empty until the settle;
   Solvers, Squares and both captions go; titles list you first. Fix on the way: the
   web header clock on multi-sitting rooms, the mobile web entry that opens Clues, the
   dead keyboard under a finished board, the missing abandoned notice on web, the
   ribbon label mismatch.
2. **Replay on every surface**, on the existing `sequence`: a thumb scrubber on iOS,
   Android and mobile web, with chapter ticks from the `moments` the bundle already
   carries, first and last square included.
3. **Tap a word for its credit.** The `words` projection: vectors, engine, additive
   bundle field, then the three clients.
4. **The Line.** The clause table as vectors, then the sentence replaces the eyebrow
   and the stat strip.
5. **Titles that light their evidence.** `evidenceCells` and a time per title, so
   titles become chapter captions and stop being a list.
6. **Solo and abandoned.** The ramp in the app; the abandoned record under the
   leak-free rules in 1.3 (a gate change to R13 and R10).
7. **Later.** The Poster as the cover of old rooms, with the bundle persisted at
   completion. Hands, if the owner rules for it.

**Prototype first.** The twelve seconds after the last letter on a phone: bloom, hold,
the line, the bay with its scrubber, as an interactive canvas at 390x844 fed by real
bundles from the seeded stack, in three rooms (four people, solo, eight). That one
prototype tests rules 6, 7 and 8 and the two bets in the recommendation: that a parked
scrubber under a sentence invites a touch, and that a crisp scrubbed board reads on a
phone. Second, an iOS spike of thumb-scrub replay on the real board, because feel
cannot be judged in a browser.

**Three questions whose answers would change this.**

1. **Which two minutes is this for: the call, or the keepsake?** If what matters most
   is the thing posted and the room reopened later, The Poster leads and Playback
   becomes its Replay button.
2. **Does "one title, no shared axis" stand exactly as written, or may a person see a
   few of their own numbers?** If it may loosen, Hands becomes the answer for big
   rooms and the stat sheet goes on the wire. If it stands, titles stay captions and
   Hands stays killed.
3. **May the record grow?** Three separate yeses: a recap for abandoned games (a gate
   change); recorded reactions (a reaction stops being ephemeral); and what people
   actually typed, for completed rooms only (reverses REPLAY.md's "will not ship
   letters"). The third would make Playback far funnier and is the one I would most
   like, and least assume.

## 7. Screenshot index

All under `/private/tmp/claude-501/s/716925806573/scratchpad/endgame-rethink/shots/`.

- Desktop web, four people: `web-1440-quad-light.png`, `web-1440-quad-dark.png`,
  `web-1440-quad-light-titles.png`, `web-1440-quad-light-isolate.png`,
  `web-1440-quad-light-replay.png`, `web-1440-quad-light-cluestab.png`,
  `web-1280-quad-light.png`, `web-2560-quad-light-dock.png`.
- Desktop web, other rooms: `web-1440-solo-light.png`,
  `web-1440-duo-sittings-light.png`, `web-1440-octet-light.png`,
  `web-1440-octet-light-titles.png`, `web-1440-octet-dark.png`,
  `web-1440-abandoned-light.png`.
- Desktop web, live finish: `web-1440-live-bloom-field.png`,
  `web-1440-live-settled.png`, frames in `seq/web-live-*.png`.
- Mobile web: `mweb-390-quad-light-rest.png`, `mweb-390-quad-light-sheet-clues.png`,
  `mweb-390-quad-light-sheet-analysis.png`,
  `mweb-390-quad-light-sheet-analysis-scrolled.png`,
  `mweb-390-quad-dark-sheet-analysis.png`, `mweb-390-octet-light-sheet-analysis.png`,
  `mweb-390-abandoned-light.png`, `mweb-390-live-bloom.png`,
  `mweb-390-live-settled.png`.
- iOS (iPhone 17, light): `ios-17-quad-light-rest.png`,
  `ios-17-quad-light-analysis-open.png`, `ios-17-live-t0.png`,
  `ios-17-live-bloom.png`, `ios-17-solo-light-rest.png`,
  `ios-17-octet-light-rest.png`, `ios-17-abandoned-light.png`, the film strip
  `sheet-ios-live-film.png`, frames in `seq/ios-live-film-*.png`.
- Share cards from the local server: `card-quad-portrait-light.png`,
  `card-quad-portrait-dark.png`, `card-quad-og-light.png`,
  `card-solo-portrait-light.png`, `card-solo-og-light.png`,
  `card-octet-portrait-light.png`, `card-octet-og-light.png`.
- Contact sheets: `sheet-mweb.png`, `sheet-web-a.png`, `sheet-web-b.png`,
  `sheet-web-c.png`, `sheet-web-d.png`, `sheet-mix.png`, `sheet-cards.png`.

## 8. Rulings, 2026-12-10

A prototype with six variants was built for phone and desktop, fed by seeded rooms. The
owner approved building what it settled on. `ENDGAME.md` (what is told) and
`ENDGAME-SURFACE.md` (how it looks and moves) are the build spec; this section is the
record of what was decided. The audit above is unchanged.

Owner rulings:

1. Nothing in today's post-game is held dear. Content is designed first; phone and
   desktop layouts follow from it.
2. Replay is the centre. Not The Line (direction 3) as the screen, not The Poster
   (direction 6) as the main thing. No ranking of people anywhere (R1 stands).
3. On a completed game the replay may show what people typed, wrong letters included,
   to room members only. This is the third yes of question 3 in section 6, and it
   reverses REPLAY.md's "it will not ship letters".
4. The main surface is the play-by-play with pacing driven by content. The per-word
   instant replay is in as a detail opened from a word, not as the main thing.
5. Titles are out of this build. They may return later, recomputed, possibly derived
   from the picked moments. The analysis bundle keeps its `titles` field for the share
   card and shipped clients.

Agreed with the owner in the architecture review, the same day. The first draft had the
main seam right (the server decides what is told, a device decides how it looks and
moves) and four seams wrong:

6. Two routes, split by what they carry: keystrokes, with letters, only for people who
   were members when the game completed; picks, letter-free, for members. Share code is
   barred from the first and free to read the second.
7. Where a pick's lead-in starts is the server's. Every duration is the platform's own.
   No shared schedule.
8. The server chooses the sentences and sends keys with typed values; a device looks up
   and formats. Catalog keys are part of the contract.
9. Picks are stored once per room with the version of the rule that chose them. A
   retune never re-picks a room by itself. Vectors pin the picker's mechanics, not its
   thresholds.
10. One clock, zero at the first keystroke, for everything new.
11. A word is finished at the first keystroke that completes it, and a word row names
    nobody.
12. The new pure functions live in their own package, which only the API imports.
13. The play, the word detail, the opening and the finish ship first; only the middle
    slots wait for the owner's signature on the numbers.

Picks become the one source of "what mattered". The bundle's `moments` and `titles`
retire with the old panels, and re-basing the share card on picks is a named follow-up.

Orchestrator defaults, each open to the owner striking it (`ENDGAME.md` section 2):
moments picked by the game's own rhythm, eight slots and seven at most, a middle slot
filling only when its largest candidate stands clear of the next; a sentence about a
wrong letter never names who typed it; no endgame for abandoned games in this build;
every number provisional until the owner signs the table, after a first tuning pass on
37 real games the same day.

What this does to the rulings in 1.4: R2, R6 and R4 are superseded as each platform's
new endgame ships (R4 for as long as titles are out); R5 is an open question in
`ENDGAME.md`; R1, R7, R8, R10, R12 and R13 stand, and the keystrokes route has a tighter
gate than R13's. Of the six directions, Playback is
built, with Word by Word inside it as the word detail. The Line, Hands and The Poster
are not built.
