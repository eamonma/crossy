---
status: normative
---

# The endgame's surface (how it looks and moves)

Status: plan of record. Date: 2026-12-12, revising 2026-12-10. Companion to
`ENDGAME.md`, which holds what is told: the rulings, the terms, the picking rule, the
sentences, the wire and the build order. This file holds what a device does with it: the
play's clock and controls, accessibility, the stage, the word view and the layouts.
Terms in bold in `ENDGAME.md` section 4 mean the same here.

**Scope.** On 2026-12-12 the owner chose to ship a redesign of the endgame on iOS to the
TestFlight group, from the iOS prototype on `proto/ios-endgame-look`, and pinned web
(18.3) and Android (18.6) at their dark builds. This file is iOS's build spec. A section
or rule marked **iOS** is iOS's alone; an unmarked one holds on every platform. The
pinned builds keep the 2026-12-10 rules where they differ, kept in Appendix A, until the
owner unpins them. The prototype is the source for behaviour the owner approved on the
phone; this file is the source for the build.

The seam: the server decides what is told; a device decides how it looks and moves. A
device reads two routes (`ENDGAME.md` section 7). From keystrokes it draws. From picks
it shows sentences it was sent, lights squares it was sent, and places each where it was
told. It decides no moment, chooses no sentence and applies no threshold. The clock,
the captions, the speed and the board tap below all read what was sent and keep to it.

Arrangement and feel are each platform's own. iOS is the reference for behaviour, not a
visual spec for web or Android. What is fixed is written as a requirement. Every number
is in section 7 and is provisional.

## 1. What a device holds

- The keystrokes: every keystroke with its square, person, value, solve-clock time and
  whether it was correct and a placement; and the word rows.
- The picks: for each, its time, where its lead-in starts, its squares and its
  sentences.
- The game view: the grid, the clues, the roster and its colours.

A person who joined after the game completed has the picks and not the keystrokes
(`ENDGAME.md` section 7.3). They get the finished board and the list of section 3, and
no play and no word view.

## 2. The play

### 2.1 Rows

One **word row** for each entry of `rows`. One **pick row** for each pick the device can
render. One **end row** at the solve length. Rows are in time order; at one instant a
word row comes before a pick row, and pick rows keep the order of `picks`. A pick row
sits at its own moment, `atSeconds`, never where its lead-in starts.

A word row names nobody: its clue tag and its letters as they stood when it was
finished, each tinted by its square's owner. No finisher's mark.

Two arrangements, **iOS**:

- **The opening in two rows.** A pick whose later sentence carries both a `time` value
  at or after the pick's moment and a `clue` value splits there. The sentences before it
  stay the pick's row. The rest become a second row at that `time`, lighting that clue's
  squares. The device invents no moment: the time and the word are values the wire sent.
  In today's catalog only `opening.word` does this. Whether the second row is told at
  all is the server's (`ENDGAME.md` open question 11).
- **The finish takes in the words it reports.** The play's last pick (the latest
  `atSeconds`) takes in the word rows finished at its own moment whose clue its
  sentences name, read from typed `clue` values and never from `kind`. Those rows go and
  the pick lights their squares as well as its own. A word finished then that the
  sentence does not name keeps its row. So the last letters land under the sentence that
  reports them, and the play ends on it.

### 2.2 What a play must do

**iOS.** The pinned builds keep the 2026-12-10 list (A.1).

1. **One unit moves.** The board advances a keystroke at a time, at one rate for the
   whole play. Nothing the device chooses slows the board or speeds it up.
2. **Silence is stamped, never waited out.** A long gap takes a short beat and says how
   long it was.
3. **Sentences ride over the board.** A pick's sentence arrives as a caption on the frame
   its moment is reached, and its squares stay outlined while it is read. The board
   keeps moving. The one automatic stop is a collision: a caption due before the last
   one has been read.
4. **Reading is in wall-clock seconds**, in the viewer's language, at any speed.
5. **A pick's squares are lit** while its caption is read in play, and at rest while its
   row is on the line, and at no other time.
6. **The length follows the keystrokes**, between a floor and a ceiling: a short solve
   plays short, a long one in a little over a minute.
7. **Play is on demand** and stops on the finished board with the finish caption up.

**The board and the log are one position**, on every platform: the board shows the
moment the log stands for, and where control changes hands the board never jumps. On
iOS the board is read off the log by one map under a finger, and during play the log is
drawn from the board like a chat feed, each row gliding in to land on the frame its last
letter lands, so the two meet on every row (2.3). The pinned builds read the board off
the log in play as well (A.2).

### 2.3 The clock: Metronome

**iOS.** The pinned builds play the 2026-12-10 rule (A.2). Time-lapse, one solve-clock
compression with long gaps cut, was the alternative on the phone and is rejected.

Play runs on its own clock, in play seconds. The board's position is the count of
keystrokes landed. Nothing below reads `playFromSeconds`: the lead-in is not played. The
wire still carries it (`ENDGAME.md` section 5.4).

1. **The rate.** A play of K keystrokes spends K / KEY_RATE seconds on keystrokes, held
   between PLAY_FLOOR and PLAY_CEIL. Every keystroke takes the same STEP, that time over
   K. The first lands START after play is pressed.
2. **Beats.** Where two consecutive keystrokes are GAP or more apart on the solve clock,
   the later one takes the longer of STEP and BEAT instead, and shows the stamp (2.5).
   All beats together keep to BEAT_SHARE of the keystrokes' time; past it, every beat
   shrinks by the same factor. A gap is under 30 minutes on the active clock (D29), so a
   stamp never reads hours.
3. **Captions.** A pick's caption appears on the first play second the board reaches its
   row's position. Its squares stay outlined for its read time, the longer of LIGHT_MIN
   and its words over READ_RATE, in wall seconds. Words are the rendered caption's runs
   of non-space characters; a script that sets no spaces needs its own rate, with
   translations.
4. **Collision.** A caption due before the last one has had its read time holds play on
   the keystroke before its own (or, sharing the last one's keystroke, just after it)
   for the rest of that read time. This is the only automatic stop.
5. **The end.** Play ends on the frame the last keystroke lands. The finish caption
   stays up at rest until the log moves.
6. **Rows arrive.** Each row arrives under the line in one glide of ROW_GLIDE, ease-out,
   ending on the play second the board reaches its position; a pick row ends on its
   caption's appearance. A glide that starts before the last has ended takes over from
   where the log stands. So during play the log rests on the last row that arrived and
   the board may be up to one row ahead of it.
7. **Under a finger.** The board is read off the log: a row's own position on its
   centre, and between two rows the keystrokes land evenly. A finger taking hold during
   play puts the log where the board is, which moves it at most the fraction of the row
   in flight. A pause glides the log forward onto the row in flight in 0.6 of GLIDE while
   the board waits, then both land that row's last letters together. Never back.
8. **Speed** (2.6) scales play seconds: keystrokes, beats, glides and the time left. Read
   time does not scale, so a change of speed rebuilds the play, which moves collisions,
   and goes on from the same position.
9. **Skip.** A tap on the board during play goes to the next caption's appearance, or to
   the end.

The arithmetic, not a device measure: 41 keystrokes play in 12 s; the real games' median
of 372 in about 50 s with beats and START; 1,871 reach the ceiling at 75 s, and at most
82.5 s with beats. Even the largest log held at 4× lands under two keystrokes in a
60 Hz frame, so in forward play the flash (section 4) always plays.

### 2.4 Controls

- **Play and pause.** One button; Space on a keyboard. Play starts from where the log
  sits, and from the top when the log is on the end row. **iOS:** the button sits in the
  transport (section 6), and a pause glides forward (2.3).
- **Scrolling the log** takes over at once and pauses play. The board follows the
  scroll: keystrokes land as rows pass the line, with no fade while the finger drives.
  When scrolling settles on a row, its squares light. The log snaps to rows.
- **The log takes one gesture.** A drag scrolls wherever it starts: on a word's
  squares, a time, a clue tag, a sentence or a gap. A touch becomes a drag at 6 pt of
  travel, and a touch that became a drag never opens a word or moves the position on
  release. Only a clear tap acts: under 10 pt of travel and lifted within 250 ms. A slow
  press that never moves does nothing, except during play on iOS, where it is the hold
  of 2.6. Nothing on a row takes the touch for itself, since a control under the finger
  owns the touch and swallows the drag on a phone (the owner found it on an iPhone; the
  simulator does not show it).
- **A tap on a row.** A word row is one target: a tap anywhere on it, its time and clue
  tags included, opens a word's view. In a row of several words the nearest word
  opens; where words stack, the tapped line decides first, then the nearest word on it.
  A tap on a sentence row or the end row brings that row under the line. Down and Up
  (or J and K) move one row and land at once.
- **Stepping between picks.** Right and Left on a keyboard, two buttons beside play, and
  a horizontal swipe on the log. Stepping pauses play, sets the board to the pick's
  moment and lights its squares. A button or a swipe travels there in GLIDE; a key lands
  at once. A held button repeats. The steps form a ring through the end row.
- **During play, the board is the screen.** A tap on the board (under 250 ms, under
  10 pt of travel) moves on (2.3, item 9). **iOS:** a still press past 250 ms plays at
  twice the chosen speed for as long as it lasts (2.6). The pinned builds pause instead.
- **At rest or paused, the board is the index.** A tap on a square opens a word's view.
  **iOS:** which word is the rule of 2.7, and a press does nothing. The pinned builds
  open across first and flip on the same square (A.3).
- **A word in a word row** opens its view at any time, play running or not. Enter
  opens the word under the line, or the first clue a pick under the line names.
- **Hover** (a mouse, not during play) lights a row's squares.
- **At rest**, every square in a pick carries a small ink dot (section 4). The dots are
  present only at rest.

**The head.** **iOS:** at rest, the clock at the playhead, then "plays in 0:48", then
the count of squares in place over the total ("148 / 189"). During play there is no
clock: the count leads ("60 / 186") in a slot as wide as its widest value, so nothing
beside it moves as it gains a digit, and "0:47 left" follows it. Both times are wall
seconds at the current speed. The pinned head is in A.3.

iOS ships the one gesture and the whole-row tap. The pinned builds still differ: on
both, a tap on a word row's time brings the row under the line instead of opening its
word, and a tap in a word row's gaps does nothing.

### 2.5 Captions

**iOS.**

- **Form.** A headline over its deck: the pick's first sentence is the headline and the
  rest is the deck, two steps under it (section 8), so a second sentence never starts at
  the end of a line. A caption is set as its row is set, so the one settles into the
  other.
- **Place.** A slot at the top of the page, under the running line, where the clue stood
  while solving. The slot is fixed for the play. It overlays the record and never pushes
  it, so the line never moves under the reader when a caption comes or goes. The line
  sits low enough for a full caption above it for the whole play.
- **Arrival.** In over ARRIVE on the curve a row's glide lands on, from 6 pt below. The
  page under the slot gives way on the same number, a cross-fade through the bare
  ground, so a caption and a row are never both half there over the same lines.
- **Leaving.** Whole for its read time, then a dissolve over FADE that does not move. The
  slot stays empty until the next caption. The last caption never fades.
- **Its row.** While a caption is up, its pick's own row is a trace of itself and comes
  back as the caption goes, so the same words are never set twice at full ink.
- **Fit.** A caption steps down the scale only when the page runs out of room, never by
  a fraction.
- **The stamp.** "+M:SS" marks a beat: a slug of ink with the numerals in the ground's
  colour, square-cornered like a square of the board, never a capsule. It sits at the
  head's far end, under the board's corner, and never over passing rows. It lands
  pressed down from a little large over PRESS, stands, and dissolves in the last quarter
  of STAMP without moving. Its read time is in wall seconds.

What the play says is print; what it says about time is ink. Nothing here is a badge.

### 2.6 Speed

**iOS.** This replaces the 2026-12-10 rule that pressing and holding pauses. The pinned
builds have no speed control.

- **The control** leads the transport, in the transport's own type, with no chip around
  it. Its steps are 0.5×, 0.75×, 1×, 1.5× and 2×. A tap steps up one, and round to 0.5×
  after 2×; a long press lists them. The choice is remembered on the device. It is quiet
  at 1× and in full ink at any other speed. Its slot is as wide as its widest step, so
  stepping moves nothing beside it. A light haptic tick marks a change.
- **The hold.** During play, or while a word replays, a still touch on the board or the
  page (under 10 pt of travel) becomes a hold at 250 ms. While it lasts, play runs at
  twice the chosen speed, never past 4×, with a light tick going in. The hold has no mark
  of its own: the speed control reads the doubled speed in full ink and goes back when
  the finger lifts. One object that changes, in a slot that already fits it. A touch
  that travels becomes a drag and ends the hold.
- **What scales.** Play seconds: keystrokes, beats, glides, the time left and a word's
  replay. Not reading: a caption's read time and fade, and the stamp, stay in wall
  seconds.
- **During play a tap moves on**, as before. At rest or paused a press does nothing, so a
  hold never collides with opening a word.

### 2.7 A tap on the board

**iOS.** At rest or paused, a tap on a white square opens a word by the first of these
that applies:

1. **The same square again**, while the word it opened is open: the crossing word.
   Checked first, so a square in the line's word can still reach its crossing.
2. **A square in the word under the line**: that word. A word row on the line opens its
   word through the square; a pick row on the line whose lit squares hold the square
   opens the first word its sentences name through it.
3. **A word open**: the square's word in the same direction, the solve screen's sticky
   direction.
4. **First touch**: the word that finished first through the square, read from `rows`.
   Across on a tie or where neither is finished. Where one word crosses the square,
   that word.

The tapped square rides on the open word and goes when it closes, so tap, Back, tap opens
the same word again. A black square does nothing. A hardware or rig command to open the
word at a square follows the same rule. In the list (section 3) the chosen moment is the
line.

Why finished first: in the real games the word that finished first through a square is
the word its letter was typed in 9 times in 10, so it is the word someone was working on
there. Plain across is right about half the time. The prototype's "First tap" switch
compared the two; the build ships finished first. The rule reads only `rows` and the
words, so it is the device's; it wants a vector before a second platform adopts it.

## 3. The list, reduced motion and screen readers

**The picks as a plain list** is the form without motion: each pick a time and its
sentence, in order, ending with the finished board. It serves three cases.

- **Reduce Motion.** Nothing advances by itself and nothing travels. The bay shows the
  list in place of the log, with the next and previous steps in place of play. Choosing
  a pick sets the board to its moment with a short cross-fade and lights its squares. A
  word opens from the board by 2.7 on iOS. Its view does not sweep: **iOS**, Story opens
  at rest on the word's last step with every row shown, nothing replays by itself, the
  tape scrubs under a thumb, and moving between words fades without travel.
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
  - iOS reads the log this way. The pinned builds still reach the picks first as a
    separate list and the word rows only through their word buttons.
  - While play runs nothing is announced; stepping announces the pick's sentence
    politely.
  - **iOS:** the speed control reads "Playback speed, 1.5×" (`endgame.play.speed`), and
    "Playing at 2×" while a hold lasts (`endgame.play.boosted`). The stamp reads "Skipped
    2 minutes 40 seconds of quiet" (`endgame.play.cut`): minutes and seconds each said
    only when there is one of it, singular at one, floored to the second as its digits
    are ("Skipped 1 minute 5 seconds of quiet", "Skipped 50 seconds of quiet").
  - **iOS:** the word view's heading is the word's name, then its clue, "25 Across.
    Clue text." (`endgame.word.heading`), and the name alone when the puzzle has no clue
    text. The rows are one element, "Every letter typed in this word", whose value is the
    word's counts. The tape is adjustable: its value is how many keystrokes of the total
    have landed and when, and a swipe up or down moves one go. Spoken labels never name
    anyone, whatever Names is set to. The pinned word detail is a region named for its
    clue, whose strip reads as one line of counts (A.4).
  - Targets are 44 pt. Larger text wraps a sentence and lets the log scroll; the board
    does not shrink.

## 4. The stage

How a square is drawn while the play, a step or a word view has the board. Sizes are
in units of a 36-unit square.

| State                    | Drawing                                                                                                                              |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| Empty                    | the bare square                                                                                                                      |
| A correct letter         | the letter over a wash of the square's owner's colour at `WASH_ALPHA` (0.3), whoever typed the standing letter                       |
| A wrong letter           | the letter inside a ring in the typist's colour: inset 2.6, stroke 2.4, corner radius 2. No wash                                     |
| A rebus entry            | the letter size steps 24, 15, 11, 8.5 for 1, 2, 3 and 4 or more characters                                                           |
| Lit (a row, a pick)      | an ink outline, stroke 2.6, around the lit squares taken together; every other white square veiled by the ground at 0.36 (0.42 dark) |
| Lit (the word view)      | the same, the veil at 0.70 (0.72 dark)                                                                                               |
| A pick's square, at rest | an ink dot, radius 2, centred 6.5 in from the top and right edges, at 0.85                                                           |

- Right and wrong differ by fill against ring. Identity colours are the only chroma;
  nothing borrows red (R12). Black squares keep their full weight under the veil.
- A square that changes fades over 140 ms, ease-out. Under a finger it does not fade.
- **The flash.** In forward play, when a keystroke erases a letter or lands on another
  person's letter, the actor's colour covers the square at 0.9 and fades out over
  300 ms. It is skipped when more than three keystrokes land in one frame, and on a
  scrub or a jump.
- A caption's squares are lit as a pick's (2.5); nothing else is lit during play.
- The rest state is the finished board in the same crisp tint, with the pick dots. The
  completion bloom is untouched. Whether the blurred settled field (R5) survives at rest
  is `ENDGAME.md` open question 8.
- The board and the word strip are excluded from session capture, as the solve board is.
- Captions are set in the interface face. **iOS** sizes are in section 8; the pinned
  sizes are in A.5.

## 5. The word view

**iOS: Story.** It is the default and only word view. The pinned word detail is A.4.

Story is a page and a tape: the page lists each go at the word, and the tape at the
thumb is the replay's time axis. A go is presentation: one person's run of keystrokes in
the word, unbroken by anyone else or by TAKE_GAP of solve-clock quiet. Story groups
what the device holds and changes no pick and no sentence.

- **Opening.** The view takes the record's space; the log stays mounted beneath it,
  hidden and inert. Play pauses. The board goes to the finished board with the word lit
  strongly, its squares clear, and the replay runs from the top.
- **The head.** "25 Across" is the label, small (13, medium), spelled out, falling to the
  tag ("25A") where the row cannot hold it. Beside it the pager: glass with the previous
  and next words' tags, "‹ 24A · 26D ›"; a tap moves one and a hold repeats. Under them
  the clue's text is the title (section 8). Under the title, quiet, the word's times:
  "First letter 0:42 · Finished 6:10", and "Last change 8:01" when anyone touched the
  word after it finished. No crossing-word label: the board lights a whole word, not a
  square, so the head names the open word and no other. At the accessibility sizes the
  clue and its times scroll with the page.
- **The page.** First the pick that names the word, if any, in prose. Then one row per
  go, and under the rows the word's counts: squares, letters typed and people, joined by
  a separator in code. A row is its time in a column; the word as that go left it, in
  the board's own squares; and who, a colour dot with the name beside it. In the squares,
  the go's own letters sit on its typist's wash (correct) or ring (wrong), letters it
  left alone are quiet at REST_INK, and a letter it erased is struck through at half ink.
  Rows not played yet are at AHEAD. The row the playhead is in is marked, and the page
  keeps it in sight at 60 percent of its height. A tap on a row holds the replay at that
  row's end.
- **Merged goes.** Consecutive goes by one person merge into one row when no wrong letter
  appeared or was fixed in any of them. A row always remains where the word changed
  hands, where a wrong letter appeared and where one was fixed. A merged row reads like
  any other: its time is the span of its goes, first to last ("5:59 to 8:56",
  `endgame.word.span`), set on two lines in the time column, broken before its last
  time, so the column is a word wider and not a whole time wider. It says no count: no
  "N goes in a row".
- **Names.** On by default: a name beside each colour dot. Off: the colour alone.
- **The tape.** In the glass at the thumb: Back, play, the tape, and the speed (2.6). One
  tick per keystroke in its typist's colour, cut into goes, with each change of go a gap
  as wide as GO_BEAT is to WORD_STEP. A tick lights when the playhead reaches its leading
  edge, so it lights as its keystroke lands, and goes dark once a scrub is back behind
  it. Ticks not played yet are at TAPE_AHEAD. A thumb on the tape runs the board: the
  playhead stays under it, each keystroke passed gives a light tick, and squares change
  without a fade. Lifting holds the step. Over the playhead rides the go's stamp, "6:10 ·
  Bo" (the time alone with Names off), the same ink slug as the play's stamp.
- **Steady replay.** Every keystroke takes WORD_STEP. A change of go costs GO_BEAT while
  the page's row moves on. Nothing else pauses, so the playhead keeps one speed. A replay
  that would run past WORD_CAP takes a shorter step for the whole of it, down to
  WORD_FLOOR, so its rate holds from the first keystroke to the last and from wherever
  it resumes. The first keystroke lands one step in. Play runs from the held step, or
  from the top when the word stands whole. Speed and the hold apply.
- **Moving between words.** The pager, Down and Up, and a sideways swipe on the page
  (past a quarter of its width, or a flick), in the order the log meets the words, as a
  ring. The page leaves and arrives 22 pt the way it went, with a fade.
- **Its picks.** A pick with this word among its sentences' `clue` values, or a pick of
  one or two squares whose first square is in it. This reads values and squares, never
  `kind`. The phone shows the first.
- **Closing.** Back (the button; Escape). The board returns to the log's moment. Play
  resumes if it was running when the view opened.

`endgame.word.heading` is in the catalog. Story's other words are hard-coded in the
prototype (`ProtoWordCopy`) and are promoted with the Story build: the three labelled
times, the pager's spoken labels, the replay's pause label, the tape's name, value and
start, the rows' name, and the go's stamp.

## 6. Layouts

Two rules hold everywhere: the board never moves, shrinks or is covered (RETHINK rules 6
and 7), and the record lives in the space the keyboard left.

**iOS phone: Paper.** Three bands. The room's bar. The board, full width, where it stood
while solving. The page below it, to the bottom edge. Glass, Reel, Drum and Lights down
were the other looks and are rejected.

- **The page.** The record is content, so it is printed on the room's own ground, with no
  card. The board's column line nearest 60 pt from the leading edge runs on down the
  page as the margin, a hairline in the grid line's colour. Times hang in it, set 9 pt
  short of it; sentences and words are set 13 pt past it, with 20 pt at the trailing
  edge.
- **The running line.** A 38 pt band at the top of the page holding the head (2.4). In a
  word view it holds the word's label and its time.
- **The line.** A short ink stroke, 9 by 2 pt, out of the margin, at LINE of the page's
  height. It rises if the room's longest sentence would otherwise run under the glass,
  and sits low enough for a full caption above it. It never moves during a play.
- **Rows.** A word row is ROW tall for each line of words. Its words are the board's own
  squares, SQUARE on a side, paper, lattice, wash and glyph, joined edge to edge, each
  after its clue tag. Words that do not fit on one line stack one to a line, and a long
  word's squares shrink before it runs past the edge. A sentence row is set as its
  caption, its first line on the line beside its time. The end row is "Finished board"
  at the sentence's size.
- **Ink.** The row on the line is in full ink; rows away from it fall to QUIET over
  40 pt.
- **Edges.** The page runs under the running line with a fade and stops short of the
  glass. A sentence leaves above the glass and is never set half under it.
- **The transport.** One piece of glass near the thumb, at the bottom trailing corner,
  52 pt tall: the speed, a hairline rule, previous, play and pause, next. Glass is only
  what the hand takes hold of. In a word view the glass is Story's (section 5).
- **Text size.** A sentence grows with the reader's text size to 1.35 times, small type
  to 1.2 times, and the board never shrinks to make room.

**The pinned layouts** (the phone's bay and the desktop's rail) are A.5.

## 7. Play numbers

**iOS**, from the prototype. Provisional, tuned in device review. The picker's numbers,
the lead-in's start among them, are in `ENDGAME.md` section 5.7. The pinned builds' are
A.6.

| Part    | Name        | Value                        | Meaning                                                        |
| ------- | ----------- | ---------------------------- | -------------------------------------------------------------- |
| clock   | KEY_RATE    | 8 a second                   | the keystroke rate a play aims for                             |
| clock   | PLAY_FLOOR  | 12 s                         | the least the keystrokes play                                  |
| clock   | PLAY_CEIL   | 75 s                         | the most the keystrokes play                                   |
| clock   | START       | 0.3 s                        | from pressing play to the first keystroke                      |
| clock   | GAP         | 45 s                         | a solve-clock gap between two keystrokes that earns a beat     |
| clock   | BEAT        | 0.4 s                        | the play a gap takes                                           |
| clock   | BEAT_SHARE  | 10 percent                   | all beats together, as a share of the keystrokes' play         |
| clock   | ROW_GLIDE   | 0.18 s                       | a row's arrival under the line, ease-out                       |
| caption | READ_RATE   | 2.8                          | words a second                                                 |
| caption | LIGHT_MIN   | 2 s                          | the shortest read time                                         |
| caption | ARRIVE      | 0.22 s                       | a caption's arrival, and the page giving way under it          |
| caption | FADE        | 0.3 s                        | a caption's dissolve after its read time                       |
| caption | STAMP       | 1.2 s                        | how long a "+M:SS" stamp stays                                 |
| caption | PRESS       | 0.12 s                       | the stamp landing                                              |
| speed   | SPEEDS      | 0.5, 0.75, 1, 1.5 and 2×     | the control's steps                                            |
| speed   | HOLD        | twice the chosen, at most 4× | a held press during play or a replay                           |
| touch   | HOLD_AFTER  | 250 ms                       | a still touch becomes a hold                                   |
| play    | GLIDE       | 0.36 s                       | travel to a stepped pick; a pause glides forward in 0.6 of it  |
| play    | STEP_REPEAT | 400 ms, then 240 ms          | a held step button repeats after the first, then at the second |
| word    | TAKE_GAP    | 20 s                         | solve-clock quiet that ends a go                               |
| word    | WORD_STEP   | 0.25 s                       | a keystroke in a word's replay                                 |
| word    | GO_BEAT     | 0.25 s                       | a change of go in a word's replay                              |
| word    | WORD_CAP    | 12 s                         | the longest a word's replay runs                               |
| word    | WORD_FLOOR  | 0.08 s                       | the shortest step a long replay takes                          |
| word    | REST_INK    | 0.2                          | the ink of letters a go left alone                             |
| word    | AHEAD       | 0.4                          | the ink of rows not played yet                                 |
| word    | TAPE_AHEAD  | 0.3                          | the ink of ticks not played yet                                |
| word    | TICK        | 24 pt                        | a tick's height                                                |
| word    | WORD_SQUARE | 26 pt                        | a row's squares, at most                                       |
| page    | SENTENCE    | 22 pt                        | the step a sentence and its caption take                       |
| page    | ROW         | 44 pt                        | a word row's height for each line of words                     |
| page    | SQUARE      | 22 pt                        | a word row's squares, at most                                  |
| page    | QUIET       | 0.42                         | the ink of rows away from the line                             |
| page    | LINE        | 0.52                         | the line's place, as a share of the page's height              |

## 8. Type

**iOS.** Principles first; the sizes follow from them. They are iOS's, not a visual spec
for the other platforms.

- **One scale.** The system's own steps and nothing between them: 12 a note, 13 a time or
  a clue tag or a line of facts, 15 a control, 17 prose, 20, 22 a sentence on the page,
  28, and 34 a running clock. The play's type and the system's styles speak one scale.
- **A sentence's step is the look's voice.** On Paper a sentence and its caption are 22.
  A deck sits two steps under its headline, 17 under 22, so the pair reads as two things
  at a squint.
- **What does not fit steps down the scale**, never by a fraction, and stops at 15.
- **Three weights, one job each.** Semibold is what is said: a headline, a primary
  numeral, a title, a control. Regular is what is read after it: a deck, a clue's text
  in prose. Medium is the small type, at 12 and 13, which needs the weight to hold on
  both grounds. Bold is for symbols only.
- **Tracking** adds nothing below 20. Display type tightens as it grows: −0.01 em at 20
  and 22, −0.016 em at 28, −0.02 em at 34. A deck takes none at any size.
- **Leading** opens as type shrinks and as it is read for longer: a headline 1.21, a
  row's sentence 1.25, a deck or a clue's text 1.31.
- **Numerals** are tabular where they tick or stack (the clock, the count, the time
  left, the time column, clue tags, the stamp, the speed) and proportional in sentences
  and on static lines of facts.
- **No paragraph ends on one word.** Sentences, decks and clue titles bind their last two
  words.
- **Heads agree.** 15 over 13 on one line, 17 over 13 in a block.
- **Two strengths of ink** under the board: full for what is said, quiet (0.62) for what
  stands beside it.
- **The clue as a title.** Semibold at 22, lines balanced. It holds to three lines and
  steps down to 20, then 17, only when it would run past them; at 17 it may take four.
  Past that a head that stays put cuts it, and a page that scrolls sets it whole. A
  blank stays with the word it belongs to, and typewriter quotes are set as the marks
  they mean, all of a kind or none. No word of the puzzle's text is changed.
- **Text size.** The page's sentences grow to 1.35 times and its small type to 1.2; the
  word view, which scrolls, grows its title to 1.7 and its prose to 2.6. The transport
  keeps its size and offers the large content viewer.
- Captions are set in the interface face (`ENDGAME.md` ruling 15).

## 9. What the prototype settled

**iOS.** Every switch on the prototype's panel, and what the build does with it. The
prototype is throwaway; none of its chrome ships.

| Switch                               | Choices on the phone                                                  | The build                                                             |
| ------------------------------------ | --------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Look                                 | Glass, Paper, Reel, Drum, Lights down                                 | Paper (owner)                                                         |
| Paper's sliders                      | sentence, row, square, quiet rows, line                               | the prototype's defaults (section 7)                                  |
| Opening                              | One row, Two rows, Square only (prototype default)                    | Two rows (2.1); Square only is the server's to decide                 |
| Tell the first word after            | 30 s                                                                  | goes with Square only                                                 |
| Clock                                | Today, Metronome, Time-lapse                                          | Metronome (owner)                                                     |
| The clock's sliders                  | KEY_RATE, PLAY_FLOOR, PLAY_CEIL, GAP, BEAT, BEAT_SHARE, ROW_GLIDE     | the prototype's defaults (owner)                                      |
| Captions                             | Fade after reading, Stay until the next                               | Fade after reading (owner)                                            |
| Hold on the board                    | 2×, Pause                                                             | 2× (owner)                                                            |
| First tap                            | Finished first, Across                                                | Finished first                                                        |
| Step glide                           | 0.36 s                                                                | 0.36 s                                                                |
| Finish                               | Hold to read, Land and end (prototype default)                        | Land and end's rows (2.1); its hold rule was Today's and goes with it |
| Finish floor                         | Keep 2 s, Drop                                                        | goes with Today                                                       |
| Today's sliders                      | read rate, hold, tail, dwell, budget, lead-in cap, smoothing, gap cap | go with Today                                                         |
| Sentence sits at lead-in             | on, off                                                               | retired: a sentence sits at its moment (owner)                        |
| Word view                            | Today, Story, Takes, Spotlight, Lifeline                              | Story (owner)                                                         |
| Replay clock                         | Today, Steady                                                         | Steady (owner)                                                        |
| Steady's sliders                     | step, change of go, replay at most                                    | the prototype's defaults (owner)                                      |
| A go ends after                      | 20 s                                                                  | 20 s                                                                  |
| Merge one person's back-to-back goes | on, off                                                               | on (owner)                                                            |
| Names                                | on, off                                                               | on; no switch in the product                                          |
| Story's sliders                      | letters left alone, square, rows not played, tick height              | the prototype's defaults (section 7)                                  |
| The other word views' sliders        | Takes, Spotlight, Lifeline, and Today's replay pace                   | go with their views                                                   |
| The speed control's choice           | remembered across launches                                            | remembered on the device, 1× until changed                            |

## Appendix A. The pinned builds (web 18.3, Android 18.6)

Pinned by the owner on 2026-12-12 at the 2026-12-10 rules, until iOS ships and the owner
unpins them. Everything in sections 1 to 4 not marked **iOS** holds for them too. What
differs is kept here as it stood. Code on the pinned builds cites the 2026-12-10
numbering: its sections 2.2 and 2.3 are A.1 and A.2, its 2.4 is 2.4 with A.3's
differences, and its 5, 6 and 7 are A.4, A.5 and A.6.

### A.1 What any platform's pacing must do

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

### A.2 The web's reference rule

As the prototype has it. A starting point other platforms may tune.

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
other.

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

### A.3 Controls that differ

- **During play, the board is the screen.** A tap on the board (under 250 ms, under
  10 pt of travel) moves on: it ends the hold under the line, or between holds jumps to
  the next pick's arrival. Pressing and holding pauses for as long as the press lasts.
- **At rest or paused, the board is the index.** A tap on a square opens its word's
  detail: the across word first, the same square again for the down word, the solve
  screen's convention.
- **The head.** The log's head shows the play button, the clock at the playhead, one
  line under it ("plays in 0:48" at rest, "0:31 left" during play) and the count of
  squares in place over the total.
- No speed control, no captions, no stamp.

### A.4 The word detail

- **Opening.** The detail takes the log's space; the log stays mounted beneath it,
  hidden and inert. It arrives with a 180 ms fade and a 6 pt rise. Play pauses.
- **The replay.** The board goes to the finished board with the word lit strongly. The
  word's squares clear, and after 380 ms every keystroke in them replays in order, one
  every WORD_STEP, with WORD_PAUSE added after a keystroke that was followed by
  WORD_GAP or more of real time. The stage rules apply, the flash included.
- **The head.** The clue's name, the clue's text on one line, and a time: the current
  keystroke's during the replay, otherwise the word's first and last keystroke ("0:42
  to 6:10").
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
- The word detail is a region named for its clue. Its strip reads as one line of counts
  and never names who typed a wrong letter.

### A.5 Layouts

As the web prototype has them.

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

Captions are set in the interface face, medium weight: 17 px in a phone's log, 19 px in
the desktop rail.

### A.6 Play numbers

The web's reference values, from the prototype. Android's own differ where its rule
says so (smooth 0.30 s, read rate 2.8).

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
