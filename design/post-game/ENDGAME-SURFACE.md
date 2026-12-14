---
status: normative
---

# The endgame's surface (how it looks and moves)

Status: plan of record. Date: 2026-12-10. Companion to `ENDGAME.md`, which holds what is
told: the rulings, the terms, the picking rule, the sentences, the wire and the build
order. This file holds what a device does with it: the play's pacing and controls,
accessibility, the stage, the word detail and the layouts. Terms in bold in
`ENDGAME.md` section 4 mean the same here.

The seam: the server decides what is told; a device decides how it looks and moves. A
device reads two routes (`ENDGAME.md` section 7). From keystrokes it draws. From picks
it shows sentences it was sent, lights squares it was sent, and starts each lead-in
where it was told. It decides no moment, chooses no sentence and applies no threshold.

Arrangement and feel are each platform's own, and the web is not the visual spec for
iOS or Android. What is fixed is written as a requirement. What is the web's reference
is marked as that. Every number is in section 7 and is provisional.

## 1. What a device holds

- The keystrokes: every keystroke with its square, person, value, solve-clock time and
  whether it was correct and a placement; and the word rows.
- The picks: for each, its time, where its lead-in starts, its squares and its
  sentences.
- The game view: the grid, the clues, the roster and its colours.

A person who joined after the game completed has the picks and not the keystrokes
(`ENDGAME.md` section 7.3). They get the finished board and the list of section 3, and
no play and no word detail.

## 2. The play

### 2.1 Rows

One **word row** for each entry of `rows`. One **pick row** for each pick the device can
render. One **end row** at the solve length. Rows are in time order; at one instant a
word row comes before a pick row, and pick rows keep the order of `picks`.

A word row names nobody: its clue tag and its letters as they stood when it was
finished, each tinted by its square's owner. No finisher's mark.

### 2.2 What any platform's pacing must do

Playback is not synced between people, and its durations are a matter of feel and of
the viewer's language. So there is no shared schedule and no vector for one. A
platform's pacing is its own, tuned in its device review, and must meet these:

1. **A pick's lead-in plays at the speed it happened**, from `playFromSeconds` to
   `atSeconds`, up to a cap on its play time; past the cap it speeds up evenly.
2. **A pick holds at least long enough to read its sentence** in the viewer's language,
   and never less than a floor.
3. **Routine words pass quickly**, their letters landing in typing order, and their
   total is bounded however many words the grid has.
4. **Silence is run through, never waited out.** A long gap takes about a second of
   play, inside a lead-in or outside one.
5. **A pick's squares are lit** while its sentence rests on the line, and at no other
   time.
6. **A whole play of a typical game lands around a minute.**
7. **Play is on demand** and stops at rest on the finished board.

Each platform tests its own rule against these.

### 2.3 The web's reference rule

As the prototype has it. A starting point other platforms may tune.

The web's room (2026-12-13, `ENDGAME-WEB-ROOM-PROTO.md`) no longer plays this rule: it plays
the Metronome clock of section 7.1 at its first numbers, without OPEN_STEP and the
ritardando, and a collision holds the board (`apps/web/src/endgame/clock.ts`). The
collision rule, the opening's rows and Story's clue band are open decisions there, one
swappable thing each (`seams.ts`). The rule below stays as the record of 18.3 and of the
requirement "the board and the log are one position", which still holds.

Play runs on its own clock, in play seconds. The board's position is a count of
keystrokes landed; the readout in the log's head shows the solve-clock time of that
position, interpolated between keystrokes. "Real time" below means the solve clock.

Each row covers the real time since the row before it (since 0 for the first). That
interval splits into an approach and a lead-in part at the `playFromSeconds` of the next
pick at or after the row, which for a pick row is its own. After the last pick there
are no lead-ins.

1. **Approach.** Its keystrokes land evenly, in order, over the dwell. The dwell is one
   number for the whole play: ROUTINE_BUDGET divided by the count of word rows, no less
   than DWELL_MIN and no more than WORD_DWELL. If two consecutive marks in the approach
   (the previous row's time, each keystroke, and the row's own time when it has no
   lead-in part) are QUIET or more apart, it takes the longer of the dwell and QUIET_RUN
   instead. A row with no lead-in part and nothing to land takes 0.6 of the dwell. A row
   wholly inside a lead-in has no approach.
2. **Lead-in part.** Cut at its keystrokes. A piece no longer than DEAD_AIR plays at the
   speed it happened. A longer piece is dead air and plays in QUIET_RUN, or its own
   length if shorter. If the live pieces of one lead-in, over all the rows in it, total
   more than LEAD_CAP, they all scale by LEAD_CAP over that total.
3. **Arrival.** A word row and the end row arrive under the line after their lead-in
   part has played. A pick row arrives after its approach, plays its lead-in part while
   it sits under the line, and then holds.
4. **Hold.** A pick stays under the line, counted from its arrival, for the longest of:
   its lead-in part plus TAIL, MIN_HOLD, and the words in its rendered caption over
   READ_RATE. Words are the caption's runs of non-space characters; a script that sets
   no spaces needs its own rate, with translations.
5. **Lit squares.** What is lit on the board belongs to the row at rest on the line. A
   pick's squares are lit from the frame its row comes to rest until the frame it starts
   to leave, including any part of its lead-in that plays under it. Nothing is lit while
   the log is moving, so a pick's squares never light under another row. A log brought
   to rest by hand lights the squares of the row it rests on, word rows included.

**The board and the log are one position.** At every frame the board shows exactly the
moment under the line as the log is drawn, in play as under a finger: play moves the
log, and the board is read off the log by the same function a scrub uses. Play has no
second clock for the board. Smoothing moves the pair together and never one against the
other. This is a requirement on every platform, not a web detail.

The log travels with play: between a row's start and its arrival the line moves from the
previous row to this one in proportion to time. A change of speed is a glide: the log's
path is the schedule's path averaged over SMOOTH seconds centred on the moment, which
adds no lag. The line itself never moves; it sits at 60 percent of the log's height. A
row turns to full ink on the frame its centre reaches the line, which is the frame its
last letter lands.

Why this is written down: the first prototype moved the log through a 0.22 s follow
while the board ran on the schedule's clock, so the board led the log by about 0.21 s on
every row, half a row at 0.4 s a row and nearly a whole row at 0.23 s. The owner saw it
as "somewhat out of sync". Measured after the fix, a word's last letter and its row's
centre land in the same frame.

Measured on the 37 real games with this rule: median 0:55, a tenth over 1:13, longest
1:20; the largest log (1,871 keystrokes, 21 by 21) plays in 0:45. Rows: median 73, most 134. At a flat WORD_DWELL the routine rows were up to 78 percent of a 21 by 21's play,
which is why they share a budget. Frame time held on the largest log: p95 about 17.6 ms
on a phone at 4 times CPU throttle. Scrubbing that log there dips to about 30 frames a
second.

### 2.4 Controls

- **Play and pause.** One button in the log's head; Space on a keyboard. Play starts
  from where the log sits, and from the top when the log is on the end row.
- **Scrolling the log** takes over at once and pauses play. The board follows the
  scroll: keystrokes land as rows pass the line, with no fade while the finger drives.
  When scrolling settles on a row, its squares light. The log snaps to rows.
- **The log takes one gesture.** A drag scrolls wherever it starts: on a word's
  squares, a time, a clue tag, a sentence or a gap. A touch becomes a drag at 6 pt of
  travel, and a touch that became a drag never opens a word or moves the position on
  release. Only a clear tap acts: under 10 pt of travel and lifted within 250 ms, the
  board's own tap. A slow press that never moves does nothing. Nothing on a row takes
  the touch for itself, since a control under the finger owns the touch and swallows
  the drag on a phone (the owner found it on an iPhone; the simulator does not show it).
- **A tap on a row.** A word row is one target: a tap anywhere on it, its time and clue
  tags included, opens a word's detail. In a row of several words the nearest word
  opens; where words stack, the tapped line decides first, then the nearest word on it.
  A tap on a sentence row or the end row brings that row under the line. Down and Up
  (or J and K) move one row and land at once.
- **Stepping between picks.** Right and Left on a keyboard, two buttons beside play, and
  a horizontal swipe on the log. Stepping pauses play, sets the board to the pick's
  moment and lights its squares. A button or a swipe travels there in GLIDE; a key lands
  at once. A held button repeats. The steps form a ring through the end row.
- **During play, the board is the screen.** A tap on the board (under 250 ms, under
  10 pt of travel) moves on: it ends the hold under the line, or between holds jumps to
  the next pick's arrival. Pressing and holding pauses for as long as the press lasts.
  This is the web's reference rule. iOS and Android differ (owner ruling 2026-12-13): a tap on the
  board opens that word's detail by the board-tap rule, play running or not. Play pauses,
  and closing the word resumes it. A still press from 350 ms plays at twice the chosen
  speed until it lifts, and its lift is no tap. A still touch lifted between 250 and
  350 ms does nothing, so no touch reads as both. A tap never moves play on: tap-to-skip
  had no mark of its own, and taps at the hold's edge went either way.
- **At rest or paused, the board is the index.** A tap on a square opens its word's
  detail: the across word first, the same square again for the down word, the solve
  screen's convention.
- **A word in a word row** opens its detail at any time, play running or not. Enter
  opens the word under the line, or the first clue a pick under the line names.

iOS, the web and Android ship the one gesture and the whole-row tap. On the web the log
follows a press from down to up itself (`logTouch.ts`): a drag moves the log wherever it
starts, and only a clear tap acts. A mouse never drags the log by accident, so a held mouse
click still acts; the travel rule holds for it. Android reads a clear tap against the rows
as drawn (`crossy.store.endgame.logTarget`), and no row or word takes the touch for itself.

- **Hover** (a mouse, not during play) lights a row's squares.
- **At rest**, every square in a pick carries a small ink dot (section 4). The dots are
  present only at rest.

The log's head shows the play button, the clock at the playhead, one line under it
("plays in 0:48" at rest, "0:31 left" during play) and the count of squares in place
over the total. iOS sets no head line (owner ruling 2026-12-12): the room's time pill is
the clock at the playhead while the replay is away from the finished board, the board's
label says the squares in place, and the line under the clock is the play button's spoken
hint (`apps/ios/EXPERIENCE.md`, Paper's clock). The web's room sets none either: the
toolbar's time pill reads the keystroke the board shows, in Story too, and the room's own
final time on the finished board.

## 3. The list, reduced motion and screen readers

**The picks as a plain list** is the form without motion: each pick a time and its
sentence, in order, ending with the finished board. It serves three cases.

- **Reduce Motion.** Nothing advances by itself and nothing travels. The bay shows the
  list in place of the log, with the next and previous steps in place of play. Choosing
  a pick sets the board to its moment with a short cross-fade and lights its squares. A
  word opens from the board; its detail shows the word lit with every try in its strip
  and does not sweep. The web's room keeps the log in place of the list and holds the same
  rule: play steps to the next moment and lands, a row tap lands, Story opens with its word
  whole, and the handover and the completion drawing's lift are short fades.
- **A person without the keystrokes.** The list, on the finished board. Choosing a pick
  lights its squares; the board does not change.
- **A screen reader**, with or without Reduce Motion:
  - In the play, after the board comes the log, every row one element, in the log's
    order. Nothing in the log is hidden from a screen reader. In the list, after the
    board comes the list.
  - A sentence row or the end row reads its time and its sentence ("Finished board" for
    the end). Activating it sets the board to that moment.
  - The board is an image whose label reads the moment: the time, and how many squares
    of the total are in place.
  - A word row is a button: its clues' names and "Open word detail"
    (`endgame.log.openWord`, the names joined as a list). Activating it opens the first
    word. Each further word in the row is a named action, "Open 4 Down"
    (`endgame.log.openNamed`). It names nobody.
  - iOS and the web read the log this way. The web has no named actions, so each further
    word is a button of its own after the row's, named the same way; no row is a tab stop,
    since Down, Up and Enter move through the log. Android should follow: it still reaches
    the picks first as a separate list and the word rows only through their word buttons.
  - While play runs nothing is announced; stepping announces the pick's sentence
    politely.
  - The word detail is a region named for its clue. Its strip reads as one line of
    counts and never names who typed a wrong letter.
  - Targets are 44 pt. Larger text wraps a sentence and lets the log scroll; the board
    does not shrink.

## 4. The stage

How a square is drawn while the play, a step or a word detail has the board. Sizes are
in units of a 36-unit square.

| State                    | Drawing                                                                                                                              |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| Empty                    | the bare square                                                                                                                      |
| A correct letter         | the letter over a wash of the square's owner's colour at `WASH_ALPHA` (0.3), whoever typed the standing letter                       |
| A wrong letter           | the letter inside a ring in the typist's colour: inset 2.6, stroke 2.4, corner radius 2. No wash                                     |
| A rebus entry            | the letter size steps 24, 15, 11, 8.5 for 1, 2, 3 and 4 or more characters                                                           |
| Lit (a row, a pick)      | an ink outline, stroke 2.6, around the lit squares taken together; every other white square veiled by the ground at 0.36 (0.42 dark) |
| Lit (the word detail)    | the same, the veil at 0.70 (0.72 dark)                                                                                               |
| A pick's square, at rest | an ink dot, radius 2, centred 6.5 in from the top and right edges, at 0.85                                                           |

- Right and wrong differ by fill against ring. Identity colours are the only chroma;
  nothing borrows red (R12). Black squares keep their full weight under the veil.
- A square that changes fades over 140 ms, ease-out. Under a finger it does not fade.
- **The flash.** In forward play, when a keystroke erases a letter or lands on another
  person's letter, the actor's colour covers the square at 0.9 and fades out over
  300 ms. It is skipped when more than three keystrokes land in one frame, and on a
  scrub or a jump.
- The rest state is the finished board in the same crisp tint, with the pick dots. The
  completion bloom is untouched. Whether the blurred settled field (R5) survives at rest
  is `ENDGAME.md` open question 8.
- **The finish wake (the web).** When play arrives at the finish by playing, at any speed, the
  frame the last square lands, the room's finish wake plays on the board: the black square
  beside that square opens its eyes, looks at it, holds and closes. Only the first time the
  device watches that game through, never on a scrub or a step onto the finish, never under
  Reduce Motion, and never when the live wake already ran for the game in this session. It is
  a layer over the board, as on a live finish: the board does not move, and the captions and
  the final hold are unchanged (`apps/web/src/crosstopher/replayWake.ts`).
- The board and the word strip are excluded from session capture, as the solve board is.
- Captions are set in the interface face, medium weight: 17 px in a phone's log, 19 px
  in the desktop rail.

## 5. The word detail

- **Opening.** The detail takes the log's space; the log stays mounted beneath it,
  hidden and inert. It arrives with a 180 ms fade and a 6 pt rise. Play pauses.
- **The replay.** The board goes to the finished board with the word lit strongly. The
  word's squares clear, and after 380 ms every keystroke in them replays in order, one
  every WORD_STEP, with WORD_PAUSE added after a keystroke that was followed by
  WORD_GAP or more of real time. The stage rules apply, the flash included.
- **The head.** The clue's name, the clue's text on one line, and a time: the current
  keystroke's during the replay, otherwise the word's first and last keystroke ("0:42
  to 6:10"). On iOS the clue is the title and is never cut: a clue long enough to squeeze
  the rows scrolls with the page instead (`apps/ios/EXPERIENCE.md`, Story's head).
- **The strip.** One column per square. On top, the square as it stands at this step,
  drawn by the stage rules. Under it, the tries before it, newest first, each in its
  typist's colour (a wash if it was correct, a ring if not), three at most and then a
  count of the rest. A try that was erased is marked as gone.
- **The facts.** Three counts: squares, letters typed, people. Three messages, joined
  by a separator in code.
- **Its picks.** A pick with this word among its sentences' `clue` values, or a pick of
  one or two squares whose first square is in it. This reads values and squares, never
  `kind`. A phone shows the first; the desktop rail shows them all.
- **Controls.** Back to the log (a button; Escape). Replay, which reads "Again" while it
  runs. Down and Up move to the next and previous word, in the order the log meets
  them.
- **Closing.** The board returns to the log's moment. Play resumes if it was running
  when the detail opened.

The web's room shows a word as Story, as iOS does: the word's goes in the column's own
frame, its clue as the title, a pager to the next word in clue-list order, a tape in the
bar, and a row tap that plays its go and pauses at its end (`ENDGAME-WEB-ROOM-PROTO.md`).

## 6. Layouts

As the prototype has them. Two rules hold everywhere: the board never moves, shrinks or
is covered (RETHINK rules 6 and 7), and the record lives in the space the keyboard left.

The web's room goes further (owner, 2026-12-13): the finished room is drawn in the solving
room's own markup, so the board's frame is the solve's to the pixel at completion, on a
phone and on a desktop. The column takes the clue rail's cell (on a phone, the space the
tray and the keyboard left), and the band above the board keeps its place
(`ENDGAME-WEB-ROOM-PROTO.md`, "No jump at completion").

**Phone** (drawn at 390 by 844). Three bands. The room's bar: the room's name over the
date, the people as overlapping discs, the active time (with the sitting count from 2,
R7). The board, full width, where it stood while solving. The bay below it, to the
bottom safe area: the log's head, then the log. The word detail takes the bay.

**Desktop.** The bar across the top: name, puzzle title and date, discs, time. The
board on the left, centred, as large as the space allows. A rail on the right, 432 px,
on the panel ground behind a hairline: the log's head, then the log. The word detail
takes the rail.

**A row.** Three columns: the time in tabular digits, the content, a trailing space. At
least 44 pt tall. The row under the line is in full ink; the rest are muted. The line is
two short ticks at the log's edges, 60 percent of the way down.

- A word row: the time; for each word, its clue tag (`solve.clueTag`) and its letters as
  small chips, each tinted by its square's owner.
- A pick row: the time and the sentence.
- The end row: the time and "Finished board".

## 7. Play numbers

The web's reference values, from the prototype. Provisional, tuned in device review, and
each platform's own to change within section 2.2. The picker's numbers, the lead-in's
start among them, are in `ENDGAME.md` section 5.7.

| Part   | Name           | Value               | Meaning                                                        |
| ------ | -------------- | ------------------- | -------------------------------------------------------------- |
| play   | WORD_DWELL     | 0.4 s               | the most a word row's approach takes                           |
| play   | ROUTINE_BUDGET | 30 s                | play time shared by all word rows                              |
| play   | DWELL_MIN      | 0.2 s               | the least a word row's approach takes                          |
| play   | READ_RATE      | 3                   | words a second                                                 |
| play   | MIN_HOLD       | 1.8 s               | the shortest hold                                              |
| play   | TAIL           | 0.5 s               | a hold lasts at least this long after its lead-in has played   |
| play   | LEAD_CAP       | 4 s                 | the most live play one lead-in takes before it speeds up       |
| play   | DEAD_AIR       | 3 s                 | a gap inside a lead-in longer than this is run through         |
| play   | QUIET_RUN      | 1 s                 | the play time a silence or dead air takes                      |
| play   | QUIET          | 120 s               | a gap outside a lead-in that counts as a silence               |
| play   | SMOOTH         | 0.24 s              | the centred window a change of speed is averaged over          |
| play   | GLIDE          | 320 ms              | travel to a stepped pick                                       |
| play   | STEP_REPEAT    | 400 ms, then 240 ms | a held step button repeats after the first, then at the second |
| detail | WORD_STEP      | 300 ms              | between keystrokes in a word's replay                          |
| detail | WORD_PAUSE     | 520 ms              | added after a keystroke followed by WORD_GAP                   |
| detail | WORD_GAP       | 60 s                | the real gap that earns the pause                              |

### 7.1 iOS: the Metronome clock

iOS plays on its own clock (`EndgameClock.swift`; the full rule is on
`docs/endgame-ios-ship-spec`). Android plays the same clock at the same numbers
(`crossy.store.endgame.Clock`, `Player`), its caption room above the log's line. One keystroke rate a play; a long gap is a stamped beat; a
caption reads in wall seconds; two captions can be up at once; a third caption's wait is
the one automatic stop. Values are `EndgameClockNumbers.ios`.

| Name       | Value  | Meaning                                                                                                 |
| ---------- | ------ | ------------------------------------------------------------------------------------------------------- |
| KEY_RATE   | 8 /s   | keystrokes a play second, the rate a play aims for                                                      |
| PLAY_FLOOR | 12 s   | the least the keystrokes play                                                                           |
| PLAY_CEIL  | 75 s   | the most the keystrokes play                                                                            |
| START      | 0.3 s  | from pressing play to the first keystroke                                                               |
| GAP        | 45 s   | a solve-clock gap that becomes a beat with a "+M:SS" stamp                                              |
| BEAT       | 0.4 s  | a beat's play                                                                                           |
| BEAT_SHARE | 10%    | all beats together, as a share of the keystrokes' play                                                  |
| READ_RATE  | 2.8    | words a wall second a caption is read at                                                                |
| LIGHT_MIN  | 2 s    | the shortest read                                                                                       |
| OPEN_STEP  | 0.75 s | the slowest a keystroke plays while a third caption waits (named for the opening, where the rule began) |
| HOLD_CAP   | 0.5 s  | the most a third caption holds the board once the keystrokes have slowed (wall)                         |
| SLOT_GAP   | 10 pt  | between the two halves of Paper's caption room                                                          |
| RIT_KEYS   | 6      | the keystrokes the ending's ritardando slows                                                            |
| RIT_STEP   | 0.5 s  | the last keystroke's step, where the ritardando ends                                                    |
| END_MIN    | 1 s    | the least the finished board holds once the last keystroke lands (wall)                                 |

**Two captions at a time** (owner ruling 2026-12-13: "b and a is good"). A caption due
while one other is read appears beside it, on time: both rows lit, outlined together, and
the board keeps pace. Paper's caption room is two fixed halves, SLOT_GAP apart. A caption
takes the top half unless the one before it is still up as it appears, then the other, and
keeps its half for its whole life, alone or not, so no caption changes size or moves
mid-read and a second never pushes the first, the board or the log. The older fades as its
own read ends; the newer stays. Each row under the room is veiled by its own caption.

**A third waits** for the older of the two. The keystrokes since the newer caption slow
first, slow to quick, none past OPEN_STEP. What that cannot cover holds the board on the
keystroke before the third's own (just after it when they share a keystroke), at most
HOLD_CAP. Past that, the older read is cut short and the third takes its half. A play built
again (a change of speed, a roster landing) keeps both captions' ages and halves, and a
wait under way keeps only what is left of HOLD_CAP.

**The opening is one row** (same ruling: "the first keystroke is good"). iOS renders the
opening pick as sent: one row lighting its square. It no longer splits a first-word sentence
into a second row, and it computes no opening of its own: which keystroke opens is the
server's (`ENDGAME.md` section 5). A pick from an older server that still carries the
first-word sentence stays one row. The opening reads under a moving board as any pair does:
a caption due during its read appears beside it. Earlier (device review 2026-12-13: "the
start was extremely slow") the opening's two rows collided in the first seconds and the
board stood still for about 2.5 s in the first 3; OPEN_STEP's slow-down began there.

**The end lands** (same review: "the ending was extremely abrupt"). The last RIT_KEYS
keystrokes slow, each a little more, to RIT_STEP. The finish caption arrives with the
last letter; a finish due while another caption is read appears beside it. The finished
board then holds, the finish's squares lit, until the captions up have been read and one
beside the finish has faded (at least END_MIN), and only then does play end. Play from the
finished board starts at the top.

#### Decision record: the collision and the opening (2026-12-13)

Decided by feel on the phone, from a Debug build that put each option in Settings (the
pacing lab, since removed). The rules above are what was chosen.

The collision: a caption due before the one on screen has been read.

| Option              | Rule                                                                                                              | Outcome                                                                                                                                         |
| ------------------- | ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Hold (the old rule) | hold the board for the rest of the read; before the first word, slow first (OPEN_STEP)                            | not chosen: the board stood still 3.6 s a game (median), 20.5 s at most, the longest where the finish landed one keystroke after a long caption |
| A: slow             | the opening's rule everywhere: slow first, hold at most HOLD_CAP, cut the rest                                    | kept for a third caption only: alone it cut 13 of the 46 collisions, the worst three losing 9.5 s of a 10.7 s read                              |
| B+A: two at a time  | beside the one being read, on time; a third waits by A                                                            | **chosen**                                                                                                                                      |
| D: pulse            | the old timing, the hold made to look deliberate: the lit squares breathe, a second stroke walks the log's column | not chosen: the board stands as long as before                                                                                                  |

The opening.

| Option                         | Rule                                                           | Outcome                                                                                                                                                   |
| ------------------------------ | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| First placement (the old rule) | the first correct letter, then the first word as a second row  | not chosen: the first keystroke was a wrong letter in 15 of 37 games, so the opening named a square up to 14 keystrokes in; its two rows overlapped in 30 |
| A: drop                        | no opening                                                     | not chosen                                                                                                                                                |
| B: the first keystroke         | one row at the first keystroke, right or wrong, its square lit | **chosen**; the lab made the sentence on the device, and the rule and its words move to the server                                                        |

The numbers: 37 real games (the 2026-12-12 export), aggregates only, at 1x, each caption
read with its writer's name. "Held" is the board standing still for a caption, the finished
board's hold aside. "Cut" is read time lost to A's cap. "Shared" is read time two captions
spend on screen together. Each cell is median, p90, max.

| Collision | Held s/game     | Longest hold   | Cut s/game    | Shared s/game   | Total play s |
| --------- | --------------- | -------------- | ------------- | --------------- | ------------ |
| Hold      | 3.6, 13.8, 20.5 | 3.1, 8.2, 10.2 | 0             | 0               | 62, 91, 100  |
| A         | 0.5, 1.0, 1.5   | 0.5, 0.5, 0.5  | 0.4, 8.6, 9.6 | 0               | 60, 91, 100  |
| B+A       | 0.0, 0.5, 0.5   | 0.0, 0.5, 0.5  | 0.0, 2.3, 6.0 | 5.1, 10.0, 13.4 | 54, 86, 87   |
| D         | as Hold         | as Hold        | 0             | 0               | as Hold      |

| Opening (collision as Hold) | Held in the first 10 s (median, p90; games with any) | Total play s |
| --------------------------- | ---------------------------------------------------- | ------------ |
| First placement             | 0.6, 1.4; 24 of 37                                   | 62, 91, 100  |
| A: drop                     | 0, 0; 0 of 37                                        | 60, 89, 96   |
| B: the first keystroke      | 0, 0; 2 of 37                                        | 60, 89, 96   |

- 46 collisions outside the opening across the 37 games: none in 8 games, one in 17, two in
  7, three in 5. They gather at the end: 21 are the finish arriving while the last pick is
  read, and 28 fall in the last 5 percent of the log.
- They come in clusters on a board that keeps pace: 30 outside the opening, 20 of two
  captions, 6 of three, 4 of four or more. Two at a time covers the 20 whole. Under B+A, 33
  of the 46 show paired and 7 still cut a read.

### 7.2 iOS: Story's sheet

Story opens and closes as a native sheet (`EndgameStoryMotion.swift`, device review
2026-12-13). Values in points and seconds.

| Name         | Value                       | Meaning                                                                    |
| ------------ | --------------------------- | -------------------------------------------------------------------------- |
| SHEET_SPRING | 0.35 s, damping 1           | open, close and spring back: one critically damped spring, no overshoot    |
| GRABBER      | 52 pt, full width           | a pull from here closes at any scroll; at least 44 pt                      |
| LEAN         | 2                           | sideways must lead by this to be a turn; anything else is down             |
| PULL_LINE    | 20% of height, 48 to 100 pt | a pull let go past this closes                                             |
| PROJECTION   | 0.099 s of the release      | UIKit's projection at the fast deceleration rate (0.99 a millisecond)      |
| PULL_FLICK   | 500 pt/s                    | a release this fast closes (down) or springs back (up), whatever the reach |

A release carries the finger's speed into the spring. The log's fade and the board's
dimming are read off the sheet's place each frame, so they share its timing.
