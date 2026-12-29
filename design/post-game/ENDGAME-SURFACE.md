---
status: normative
---

# The endgame's surface (how it looks and moves)

Status: plan of record. Date: 2026-12-16, revising 2026-12-14, 2026-12-12 and 2026-12-10.
Companion to `ENDGAME.md`, which holds what is told: the rulings, the terms, the picking
rule, the sentences, the wire and the build order. This file holds what a device does with
it: the play's clock and controls, accessibility, the stage, the word view and the layouts.
Terms in bold in `ENDGAME.md` section 4 mean the same here.

**Open questions for the owner.** Each is shipped as described below until the owner rules.

1. **One pace.** Section 2.2 began as "nothing the device chooses slows the board". The
   device review of 2026-12-13 made three exceptions on purpose (a third caption's slow-down,
   the ending's ritardando, the finished board's hold; section 7.1), and `ENDGAME.md` ruling
   4 still says pacing is driven by content. Is one pace the rule with named exceptions, or an
   aim?
2. **First touch opens the word that finished first** (2.7, rule 4), not plain across. iOS
   and the web ship it; Android takes rules 1 to 3 and still opens across on a first touch
   (2.7). No vector holds it, though two platforms now share it. Confirm, and say whether
   Android follows.
3. **The finish takes in the words it reports** (2.1). iOS and the web drop the word rows the
   finish names; `ENDGAME.md` section 4 says every word has exactly one row. Android keeps
   every row.
4. **The web's ending.** The web holds the finished board END_HOLD for the finish alone
   (2.8) and plays no ritardando (7.1). Port the ritardando, or keep the web's ending?
5. **Android.** Since 2026-12-16 every finished room opens the endgame, as on iOS and the
   web, and it plays the replay rules of 2.8. Since 2026-12-19 it has the speed of 2.6 and,
   in the play, Story for its word view (section 5). Its head, layout and screen reader order
   are still the 2026-12-10 surface (Appendix A), and its list forms keep the A.4 detail.
6. **Prototype defaults no one ruled on**, shipped as the prototype had them: names always
   on, with no switch; a go ends after 20 s of quiet; the speed remembered on the device
   (iOS; the web starts at 1× every load); the Paper and Story slider values (section 7);
   Story at rest under Reduce Motion.
7. **Reading a line.** The numbers of 2026-12-16 (READ_LEAD, WAIT_MOST, QUIET_COUNT,
   STAND_MAX at 4.5 s, QUIET_BEAT at 1.8 s; 2.8 rules 5, 6, 12, 24 and 25) were set from
   measurements in the simulator (7.1) and are not yet seen on a device. Two choices in
   them are the owner's to keep or change: a line that cannot be read whole is not told in
   that play, and ten to go is told inside the end zone.

**Scope.** On 2026-12-12 the owner chose a redesign of the endgame from an iOS prototype
(`proto/ios-endgame-look`, throwaway) to ship on iOS to the TestFlight group, and pinned web
and Android at their dark builds. The device reviews of 2026-12-13 tuned it. The same day the
owner lifted the web's pin, and the web room took the design in its own frame
(`ENDGAME-WEB-ROOM-PROTO.md`). Android's dark build took the clock and its rulings and keeps
the 2026-12-10 surface for the rest (Appendix A).

A rule here holds on iOS and the web unless marked. **iOS**, **The web** or **Android** marks
a platform's own rule or difference. Where Android keeps the 2026-12-10 rule, the section
points to Appendix A.

The seam: the server decides what is told; a device decides how it looks and moves. A
device reads two routes (`ENDGAME.md` section 7). From keystrokes it draws. From picks it
shows sentences it was sent, lights squares it was sent, and places each where it was told.
It decides no moment, chooses no sentence and applies no threshold. The clock, the
captions, the speed and the board tap below all read what was sent and keep to it.

Arrangement and feel are each platform's own. iOS is the reference for behaviour, not a
visual spec for the web or Android. What is fixed is written as a requirement. Every number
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

One **word row** for each entry of `rows`. One **pick row** for each pick the server
sent, whether or not this device can say it. One **end row** at the solve length. Rows are
in time order; at one instant a word row comes before a pick row, and pick rows keep the
order of `picks`. A pick row sits at its own moment, `atSeconds`, never where its lead-in
starts (`pickRowSeconds`; the owner's choice on the prototype, 2026-12-12).
`vectors/endgame/log-rows.json` pins these rows and their fingerprint for every device.

A pick this device cannot say (its catalog lacks the key, or its kind is newer than the
build) keeps its row and plays as a moment without a sentence: its squares light, its row
shows its time alone, and it takes no caption. So the rows depend on the server's data
alone, and every build agrees on every row's index (owner, 2026-12-14). The finish taking
in the words it reports is presentation on top of these rows; a device that folds maps its
rows back to them.

A word row names nobody: its clue tag and its letters as they stood when it was
finished, each tinted by its square's owner. No finisher's mark.

- **The opening is one row**, as its pick was sent, lighting its square (`ENDGAME.md`
  ruling 25). A device makes no opening of its own and splits nothing off a pick. A pick
  from an older server that still carries the first-word sentence stays one row.
- **The finish takes in the words it reports** (iOS and the web; open question 3). The
  play's last pick (the latest `atSeconds`) takes in the word rows finished at its own
  moment whose clue its sentences name, read from typed `clue` values and never from
  `kind`. Those rows go and the pick lights their squares as well as its own. A word
  finished then that the sentence does not name keeps its row. So the last letters land
  under the sentence that reports them. **Android** keeps every word row.

### 2.2 What a play must do

Section 2.8 holds the rules for moments in play (rewind, the end zone, how long a moment
stands, one at a time, the phone's strip, told while it happens). Where a rule below says
otherwise, 2.8 holds.

1. **One unit moves.** The board advances a keystroke at a time, at one rate for the play.
   It bends in three named places only (section 7.1; open question 1): the keystrokes slow
   before a third caption that cannot wait, the last keystrokes ease into the finish, and
   the finished board holds until it has been read. Nothing else the device chooses slows
   the board or speeds it up.
2. **Silence is stamped, never waited out.** A long gap takes a short beat and says how
   long it was. A silence a moment tells rests the board for the reading of its line
   instead (2.8, rule 12).
3. **Sentences ride over the board.** A pick's sentence arrives as a caption on the frame
   its moment is reached, and its squares stay outlined while it is read. The board keeps
   moving. Two captions can be up at once; a third waits (2.3).
4. **Reading is in wall-clock seconds**, in the viewer's language, at any speed.
5. **A pick's squares are lit** while its caption is read in play, and at rest while its
   row is on the line, and at no other time.
6. **The length follows the keystrokes**, between a floor and a ceiling: a short solve
   plays short, a long one in a little over a minute.
7. **Play is on demand** and stops on the finished board with the finish caption up.

**The board and the log are one position**, on every platform: the board shows the moment
the log stands for, and where control changes hands the board never jumps. Under a finger
the board is read off the log by one map. During play the log is drawn from the board like a
chat feed, each row gliding in to land on the frame its last letter lands, so the two meet on
every row (2.3).

Why this is written down: the first web prototype moved the log through a 0.22 s follow
while the board ran on the schedule's clock, so the board led the log by about 0.21 s on
every row. The owner saw it as "somewhat out of sync".

### 2.3 The clock: Metronome

Every platform plays it (`EndgameClock.swift`, `apps/web/src/endgame/clock.ts`,
`crossy.store.endgame.Clock`). Time-lapse, one solve-clock compression with long gaps cut,
was the alternative on the phone and is rejected. The 2026-12-10 schedule it replaced is A.2.

Play runs on its own clock, in play seconds. The board's position is the count of
keystrokes landed. Nothing below reads `playFromSeconds`: the lead-in is not played in an
ordinary play. A replay of one moment starts at it (2.8, rule 1). The wire carries it
(`ENDGAME.md` section 5.4).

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
4. **Two at a time; a third waits.** A caption due while one other is read appears beside
   it, on time, in the other half of the caption room. A third waits for the older of the
   two: the keystrokes since the newer caption slow first, none slower than OPEN_STEP; what
   that cannot cover holds the board, at most HOLD_CAP; past that, the older read is cut
   short. This is the only automatic stop. Section 7.1 has the whole rule.
5. **The end** (and 2.8, rule 2). The last RIT_KEYS keystrokes slow to RIT_STEP, the finish caption arrives
   with the last letter, and the finished board holds until the captions up have been read
   (at least END_MIN). Then play ends; the finish caption stays up at rest until the log
   moves. **The web** has no ritardando: the finished board holds END_HOLD for the finish
   alone (2.8), then play ends and the finish caption stays (open question 4).
6. **Rows arrive.** Each row arrives under the line in one glide of ROW_GLIDE, ease-out,
   ending on the play second the board reaches its position; a pick row ends on its
   caption's appearance. A glide that starts before the last has ended takes over from
   where the log stands. So during play the log rests on the last row that arrived and
   the board may be up to one row ahead of it.
7. **Under a finger.** The board is read off the log: a row's own position on its
   centre, and between two rows the keystrokes land evenly. A finger taking hold during
   play puts the log where the board is, which moves it at most the fraction of the row
   in flight. A pause glides the log forward onto the row in flight in 0.6 of GLIDE, and
   the board lands that row's last letters with it. Never back.
8. **Speed** (2.6) scales play seconds: keystrokes, beats, glides and the time left. Read
   time does not scale, so a change of speed rebuilds the play, which moves collisions,
   and goes on from the same position, keeping both captions' ages and halves.

**iOS** plays items 3 to 5 by the shared rules of 2.8 since 2026-12-16, with the numbers
of 7.3: a moment opens as play crosses its start going forward (its own position, or where
its stretch starts when it is told live) and stands its line's reading time, READ_LEAD and
its words at READ_RATE between STAND_MIN and STAND_MAX, or its own play and RESOLVE if
longer. One stands at a time and each is read whole: the next waits for it, at most
WAIT_MOST after its own event, while the board keeps pace, or is not told. Nothing a moment
does stops or slows the board; a picked silence rests it QUIET_BEAT, unstamped. No moment
but the finish and ten to go stands in the end zone, the last END_KEYS keystrokes or the
last END_ZONE wall seconds; the finished board then holds END_HOLD for the finish alone and
waits for no earlier moment. Play tells only what lies ahead of where it began, and the
person's play at rest on a moment's row starts at its lead-in (`playFromSeconds`), the one
place iOS reads it. The follower's play never leads in. LIGHT_MIN, OPEN_STEP, HOLD_CAP,
SLOT_GAP and END_MIN are not iOS's any more (`EndgameClock.swift`, `EndgameLive.swift`).
**Android** plays them the same, with the same numbers, since 2026-12-18 (`Clock.kt`,
`Live.kt`).

The arithmetic of the keystrokes alone: 41 keystrokes play in 12 s; the real games' median
of 372 in about 50 s with beats and START; 1,871 reach the ceiling at 75 s, and at most
82.5 s with beats. The waits and the ending add to that; section 7.1 has whole plays measured
on the 37 real games. Even the largest log held at 4× lands under two keystrokes in a 60 Hz
frame, so in forward play the flash (section 4) always plays.

### 2.4 Controls

- **Play and pause.** One button in the transport (section 6); Space on a keyboard. Play
  starts from where the log sits, and from the top when the log is on the end row. A pause
  glides forward (2.3).
- **Scrolling the log** takes over at once and pauses play, however small the movement, wherever play is
  and whether or not the page has anywhere to go, and a room that watches together is told as the hand
  takes hold (PROTOCOL.md section 9a). The board follows the
  scroll: keystrokes land as rows pass the line, with no fade while the finger drives.
  When scrolling settles on a row, its squares light. The log snaps to rows. Past the end row the
  page goes on (ENDGAME.md 5.10): it does not snap there, and the board stays finished.
- **iOS scrolls as every page on the phone does.** The page is one length, from the first row to the end
  of what follows the last, and a clear `UIScrollView` over it (`EndgamePageScroll.swift`) says how far
  down it is. So the finger's speed carries on when it lets go and through the join between the log and
  what follows, both ways; an end stretches and springs back; and a touch catches the page in flight and
  presses nothing. Letting go sets only where the system stops: on the nearest row in the log, on Finished
  board one row down from the top, and past that wherever it was going. While the page moves past the last
  row nothing on it is set again, and the board is not drawn. A press, a step or a screen reader moves the
  page on one critically damped spring, which a finger takes over where it is.
- **The web scrolls as the browser does.** Paper is a scroll box of one length (`useLogScroll.ts`), and a
  wheel, a trackpad and a finger are the browser's own. Scroll snapping puts a row on the line in the log
  and Finished board one row down from the top. What follows is one snap area taller than the page, so it
  rests anywhere. Play, a step and a key write the scroll position frame by frame with snapping off, and
  any hand takes the page from them: the wheel, the finger or the key itself, and never what it scrolled,
  which may be nothing. A scroll with none of those behind it is the browser's own, or a screen reader's or
  Find in the page, which look the same from here: the page is left there, and neither the board nor the room
  moves. Going past the last row sets no style and lays nothing out. The page
  keeps what it cannot scroll (`overscroll-behavior: contain`), so the window never moves.
- **Android scrolls as every list on the phone does.** The page is the same one length, a Compose
  `scrollable` (`EndgamePage.kt`) with the platform's own fling, catch and stretch. A throw that ends in the
  log keeps its speed until it is a row short and a spring takes that speed onto the row, as a snapping list
  does; a throw into what follows the last row is left alone. A press that opens something keeps its place
  under the finger, and a step or play takes the page back to the line on a spring.
- **The log takes one gesture.** A drag scrolls wherever it starts: on a word's
  squares, a time, a clue tag, a sentence or a gap. A touch becomes a drag at 6 pt of
  travel, and a touch that became a drag never opens a word or moves the position on
  release (on iOS the system says when a drag begins, and past 6 pt a touch is no tap). Only a clear tap
  acts: under 10 pt of travel and lifted within 250 ms. Nothing
  on a row takes the touch for itself, since a control under the finger owns the touch and
  swallows the drag on a phone (the owner found it on an iPhone; the simulator does not
  show it). **The web** follows a press itself (`logTouch.ts`); a mouse never drags the log
  by accident, so a held mouse click still acts. **Android** reads a clear tap against the
  rows as drawn (`crossy.store.endgame.LogTap`) and starts a drag at the platform's own
  touch slop.
- **A tap on a row.** A word row is one target: a tap anywhere on it, its time and clue
  tags included, opens a word's view. In a row of several words the nearest word
  opens; where words stack, the tapped line decides first, then the nearest word on it.
  A tap on a sentence row or the end row brings that row under the line. Down and Up
  (or J and K) move one row and land at once.
- **Stepping between picks.** Right and Left on a keyboard, two buttons beside play, and
  on iOS and Android a horizontal swipe on the log. Stepping pauses play, sets the board to
  the pick's moment and lights its squares. A button or a swipe travels there in GLIDE; a
  key lands at once. A held button repeats. The steps form a ring through the end row.
- **A tap on the board opens a word, play running or not** (owner ruling 2026-12-13), by
  the rule of 2.7. Play pauses where it stood, and closing the word resumes it. A tap never
  moves play on: tap-to-skip had no mark of its own, and taps at the edge of a caption's
  read went either way ("undefined behavior").
- **A still press on the board** from HOLD_AFTER is the hold for 2× during play or a word's
  replay (2.6), and its lift is no tap. At rest it opens the reaction fan over the square
  (on the web a right click does too), and a ring marks the square the reaction will land
  on. A still touch lifted between the tap's 250 ms and HOLD_AFTER does nothing, so no
  touch reads as both.
- **A word in a word row** opens its view at any time, play running or not. Enter
  opens the word under the line, or the first clue a pick under the line names.
- **Hover** (the web, a mouse). Over a log row, when play is not running, it lights the
  row's squares. Over the board, at any time, it outlines the word a click would open, and
  the band above the board names it.
- **On the finished board at rest**, every square in a pick carries a small ink dot
  (section 4). The dots show nowhere else.
- **The web's other keys**: `,` and `.` step the speed, a held Shift plays at 2×, Escape
  closes the reaction fan, then Story. With the board focused, the arrows move a focus
  square over the white squares and Enter opens the word its preview shows.

**No head line.** The play sets no clock, count or "plays in" line of its own (owner
ruling 2026-12-12). The room's time pill is the clock at the playhead while the replay is
away from the finished board, and the room's final time at rest. The board's spoken label
gives the squares in place, and on iOS the play button's spoken hint gives the replay's
length or what is left (`endgame.play.length`, `endgame.play.left`). **The web**'s pill
reads the step's time while Story is open; iOS's reads the final time then. **Android**
keeps the 2026-12-10 head (A.3).

**Android** keeps the controls of A.3 where they differ: a first board tap opens across,
and there is no hover. The speed control (2.6) leads its head. Its bar has the clue list, the share card, the
analysis and the reaction fan (5.1). With a TV in the room the play is the room's remote:
its own controls drive the shared replay and follow it, a line over the bar says who moved
it or who is showing which word, and stepped out it offers Back to the room and Play from
here for everyone.

### 2.5 Captions

- **Form.** A headline over its deck: the pick's first sentence is the headline and the
  rest is the deck, two steps under it (section 8), so a second sentence never starts at
  the end of a line. A caption is set as its row is set, so the one settles into the
  other.
- **Place.** (On a phone, 2.8 rule 7 holds.) The caption room at the top of the page, under the running line, where the
  clue stood while solving. The room is fixed for the play: two halves, SLOT_GAP apart. A
  caption takes the top half unless the one before it is still up as it appears, then the
  other, and keeps its half for its whole life. It overlays the record and never pushes it,
  so the line never moves under the reader when a caption comes or goes. The line sits low
  enough for three caption lines above it for the whole play.
- **Arrival.** In over ARRIVE on the curve a row's glide lands on, from 6 pt below. The
  page under the room gives way on the same number, a cross-fade through the bare ground,
  so a caption and a row are never both half there over the same lines. **The web** fades
  in without the rise.
- **Leaving.** Whole for its read time, then a dissolve over FADE that does not move. The
  half stays empty until the next caption. The last caption never fades.
- **Its row.** While a caption is up its pick's own row is not drawn, and it comes back in
  step with the caption's fade, so the same words are never set twice at full ink. **The
  web** steps the row back by as much as the caption is up, during play and at rest on the
  finish (2.8 rule 7).
- **Fit.** A caption steps down the scale only when the page runs out of room, never by a
  fraction. **The web** on a desktop chooses one size for the whole room from its height,
  by fractions of its token size (`captionStep`); a caption that does not fit sets its
  headline alone. On a phone, the strip (2.8 rule 7, `stripFit`).
- **The stamp.** "+M:SS" marks a beat: a slug of ink with the numerals in the ground's
  colour, never a capsule (corners 0.34 of its type size on iOS, 4 px on the web). On iOS it
  sits at the running line's far end, under the board's corner; on the web at the column's
  top trailing corner, where Story keeps its close. It never sits over passing rows. It
  lands pressed down from a little large over PRESS, stands, and dissolves in the last
  quarter of STAMP without moving. Its read time is in wall seconds. **Android** computes
  the stamp and does not draw it.

What the play says is print; what it says about time is ink. Nothing here is a badge.

**Android** has no caption room either since 2026-12-16: its strip is the band between the
board and the log's head (2.8, 7.4).

**iOS: the strip** (shared rules 4, 5 and 8; since 2026-12-16). iOS has no caption room. A
moment in play is one line in the running line, the 44 pt band under the board, set from
the margin's text column to the trailing edge (`EndgameStripView`):

- **Form.** The pick's first sentence alone, semibold, in ink, with each name's dot. The
  deck stays in the row. 17 pt, stepping to 16 and 15 before it would run past the edge;
  two lines at 15 inside the band are the last resort, and a sentence longer still (a long
  name) runs on over the page's fade rather than be cut, so a line is never clipped. It
  hangs from the band's top and grows with the text size to 1.15 times.
- **The page.** It never clears or dims for a moment. The band clears under the strip as
  it does under a stamp, and the moment's own row is not drawn while the strip tells it,
  so the same words never show twice.
- **Live.** A run, a write-over, a silence and a drought are told while they happen
  (`EndgameLive`): the line opens where the stretch starts and its count and span tick up
  to the ones the server sent; the outline grows square by square for a run, follows the
  wipe of a write-over and then traces each square back in as it is put right. Every other
  kind is told at its own moment. A stretch too long to tell within STAND_MAX is told at
  its end. The line holds still while it counts: it is sized and placed for the sentence
  as sent and its digits are of one width (2.8, rule 24).
- **Motion.** In on a fade over ARRIVE, out on a dissolve over FADE, never moving.
- **The stamp** stands at the band's far end, beside the line when both fit at the line's
  own size, and gives way when they do not. A told silence wears none: its line says it.

### 2.6 Speed

This replaces the 2026-12-10 rule that pressing and holding pauses.

- **The control** leads Paper's transport, in the transport's own type, with no chip
  around it. Its steps are 0.5×, 0.75×, 1×, 1.5× and 2×. A tap steps up one, and round to
  0.5× after 2×. It is quiet at 1× and in full ink at any other speed. Its slot is as wide
  as its widest step, so stepping moves nothing beside it.
  - **iOS:** a long press lists the steps; the choice is remembered on the device
    (`endgame.play.speed` in UserDefaults), 1× until changed; a light haptic tick marks a
    change; VoiceOver's swipe up or down steps it.
  - **The web:** `.` steps up as a tap does and `,` steps down, stopping at 0.5×. No list,
    and every load starts at 1×.
- **The hold.** During play, or while a word replays, a still touch on the board (on iOS
  also on the page) becomes a hold at HOLD_AFTER. While it lasts, play runs at twice the
  chosen speed, never past 4×, with a light tick going in on iOS. The hold has no mark of
  its own: the speed control reads the doubled speed in full ink and goes back when the
  finger lifts. One object that changes, in a slot that already fits it. A touch that
  travels becomes a drag and ends the hold. **The web** also holds from 250 ms on the log,
  and with Shift. **Android** has the hold on the board during play only, with no tick. Its
  control leads the play's head; a long press lists the steps, the choice is remembered on
  the device under iOS's key, a change gives a light tick, and TalkBack adjusts it a step at
  a time as a slider. With a TV in the room the TV menu holds the speed too.
- **What scales.** Play seconds: keystrokes, beats, glides, the time left and a word's
  replay. Not reading: a caption's read time and fade, and the stamp, stay in wall
  seconds. So faster play, and a hold, tell fewer lines, each for its whole reading time
  (2.8, rule 25).

### 2.7 A tap on the board

iOS and the web. A tap on a white square opens a word by the first of these that applies:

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

The tapped square rides on the open word and goes when it closes, so tap, close, tap opens
the same word again. A black square does nothing. A hardware or rig command to open the
word at a square follows the same rule. In the list (section 3) the chosen moment is the
line. The web's hover and its focus square preview the same rule (`actionAt`).

Why finished first: in the real games the word that finished first through a square is
the word its letter was typed in 9 times in 10, so it is the word someone was working on
there. Plain across is right about half the time. The prototype's "First tap" switch
compared the two; the build ships finished first (open question 2). The rule reads only
`rows` and the words, so it is the device's (`EndgameWordPick`, `wordPick.ts`).

**Android** takes rules 1 to 3 (since 2026-12-16), in the play and in the stepped list; a
first touch opens across, and the same square again its crossing word.

### 2.8 Moments in play

Owner-approved plan of 2026-12-16 (steps 1 to 3 of the endgame's next round). These rules
hold on every platform; each builds them in its own idiom. They read no field a device did
not already get: a moment's row, squares, times, lead-in and kind, and the keystrokes. The
numbers are in 7.1.

**Honest rewind.**

1. **A moment plays only when play crosses its start moving forward.** Play that starts
   anywhere after a moment's start shows nothing for it: no sentence, no outline. That holds
   for a scrub, a step back, and a rewind that lands after the moment. A rewind to before a
   moment, then play, crosses it, so it plays. A change of speed keeps what the play started
   from.
2. **"Show me that again."** The person's own press of play while at rest on a moment's row
   replays it: play goes back to its lead-in (`playFromSeconds`), at least one keystroke
   before it opens, and runs through it. Play that a device is driven to (a follower, a
   word's view closing, a seek during play) is ordinary play and does not replay.

**The end belongs to the finish.**

3. **The end zone** is the last END_KEYS keystrokes or the last END_PLAY play seconds,
   whichever is longer. No moment but the finish opens or stands in it. A moment that cannot
   be gone before the zone starts is not shown in play; it keeps its row in the log, and at
   rest it is there as ever. **Ten to go is the one exception.** It is the end's own
   countdown, always the last ten squares (`ENDGAME.md` section 5.8), so it is told inside
   the zone when its line can be read before the last letter lands, and it is gone by then.
4. **The finished board holds END_HOLD** after the last keystroke lands, for the finish
   alone. It never waits for an earlier moment's sentence.

**How long a moment stands.**

5. **Its words set it.** A line stands its reading time: READ_LEAD to find it (its
   arrival, and the eye's trip down from the board), then its words at READ_RATE, held
   between STAND_MIN and STAND_MAX, in wall seconds, whatever its tier. The words are the
   runs of non-space characters of what the screen says: a phone's one line, a desktop's
   whole caption. A moment told while it happens also stands until RESOLVE after its
   event. Until 2026-12-16 the screen set it (STAND, and BEAT_STAND for a beat); the
   decision record in 7.1 has what that measured.
6. **One at a time, each read whole.** A line is never cut short of its reading time. A
   moment due while another is being read waits for it, the board moving on, and opens as
   that one goes, at most WAIT_MOST after its own event. For a moment told while it happens
   the event is the end of its stretch, so it opens partway into the stretch instead. Past
   that it is not told in this play and keeps its row: a one-line beat gives way to a full
   moment, wholly, never shown and cut; of two of a tier the later gives way; and a wait
   that would carry a moment into the end zone drops it. The board never slows or holds for
   a moment (the party TV's stand, rule 15, is the one exception).

**What shows.**

7. **On a phone a moment is one line** in a strip under the board, never half the screen:
   its first sentence, at about 15 to 17 pt, in a strip under about 56 pt. The page does not
   clear or dim. The line never clips: it fits the width, or a long name gives way with an
   ellipsis, or it takes two lines at the smallest size. The same words never show twice at
   once: while a moment says its sentence, its row in the log steps back.
8. **No veil while playing.** The outlined squares are the highlight. The veil, the dim over
   the rest of the board, is only for a moment the person has stopped on (and a word
   replaying alone).
9. **The whole grid fits on a phone during replay**, so a moment's squares are never off
   screen.

**Told while it happens ("Called live").**

10. **A moment opens at its own start**, not after its event is over: a run or a writing
    over as its first keystroke lands, a stretch with no square placed after the placement
    before it, a wrong letter when it was typed, and an instant as it lands. A stretch too
    long to stand opens partway, so it stands STAND_MAX and goes RESOLVE after its event.
    Its row in the log arrives when the event is over.
11. **Its count ticks up** as the squares land, and a span it states counts with the solve
    clock, never past what was sent. Until the event is over it says its first sentence
    alone; then it says what was sent.
12. **A silence is told while the board is quiet.** The board rests QUIET_BEAT, about the
    time its line takes to read, and the moment opens as the quiet begins. Its span counts
    the quiet in the first QUIET_COUNT of the rest, easing out, then stands still on the
    whole of it until the letter that breaks the quiet lands; the room's time pill runs
    with it. No stamp says it twice. The board rests only for a silence that is told: one
    that is not (crowded out, rewound past, in the end zone) takes the plain beat and its
    stamp, so the board never rests with nothing to say why.
13. **A repair is shown being repaired.** A writing over or a check stands, while that fits,
    until every square it broke stands right again; each square traces back in as it is put
    right, and a sentence about the repair waits for it.

**The TV stages, the phones glance** (owner rulings 2026-12-15 and 2026-12-16). A room watched
together on the party TV tells its moments big on the TV; the phones in hand glance.

14. **No new sync points.** The room meets at moments' rows as ever (PROTOCOL.md §9a): a
    following phone that reaches one first waits for the TV's cue. The socket carries nothing new.
15. **The board never stops on a phone. The TV's stands still FREEZE** on a wrong state, so the
    sofa sees it before it is put right: a wrong letter on the board as it stood just before the
    keystroke that put it right, a writing over once its last square is written over, and a check
    as the vote marks the board (`still.ts`). Only for a moment play crosses, and never in the end
    zone. The TV takes the stop back from the keystrokes since the last moment's row, at most
    TAKE_MOST of them, so it still reaches every moment's row when the phones do and no phone
    waits on it. Where those keystrokes are too few, what is left is a lag the next cue absorbs.
    The board stops only under a moment that is up as it stops: one not told in this play
    (rule 6) takes no stand, and a beat never moves a moment's line past its stand.
16. **The TV's veil** follows rule 8, with the stand as a stop: while its board moves, the outline
    is the highlight and nothing is veiled; standing still on a wrong state, or at rest on a
    moment, the rest of the board steps back. Why: a moment comes every few seconds, and a veil
    over the whole board for each one, while it moves, reads from the sofa as the lights going down
    and up all through the play and dims the play the room came to watch. The stand is where the
    TV stops on a moment, which is what the veil is for.
17. **A quiet phone while a TV plays.** While this phone follows a room that plays on a TV, the
    page keeps the board, the one-line strip and the bar; the log steps away (laid out still, so it
    comes back where it was). A desktop following tells the moment in the strip too. Paused, alone,
    stepped out or with no TV, the page is the phone's. While the TV plays the titles, nothing on
    the page shows anyone's colour until the reveal is over: not the board, not the log's rows,
    the strip or Story under it, and not the live finish before them, which in a room with
    titles is the board turned to clay (`ENDGAME.md` rulings 50, 52 and 56, section 5.9).
18. **Lift a moment to the TV.** At rest on a moment, the running line (on the web the column's
    top, where the strip stands in play) offers the word the moment names first, with today's
    show-a-word press, and the press names the word. A moment that names no word offers nothing,
    and nothing is offered while playing or in a word's view.
19. **Rooms may be compared, people never.** Nothing the TV or a phone stages ranks one person
    against another.
20. **A finale's place.** After the screening's finish, while Front row sees the room out, the TV
    keeps a place for a closing sequence (`party/tv/Finale.tsx`). Nothing is drawn there yet.
21. **The titles at the finish are a ceremony** (owner rulings 2026-12-19, `ENDGAME.md` rulings 53
    and 54). On every screen that saw the finish land, a room with titles plays the reveal and holds
    the screen until it is over: no tap, click, key or Escape steps it on or out, the page does not
    scroll, and nothing behind it takes a touch, a key, a swipe back or a screen reader's focus. A
    stage and a quiet phone are held alike; the TV stages it as ever. The web makes the rest of the
    page inert, locks its scroll and stops every key before the room's handlers
    (`titles/pageHold.ts`); iOS takes every touch over the room, disables its bar and turns off the
    room push's edge pop and zoom dismiss (`CeremonyPopHold.swift`); Android takes every touch,
    the bar's included, and turns system back off. Reduce Motion plays it without motion and holds the same.
    A screen reader hears each title as it lands. A screen whose clock is past the ceremony's end
    when it catches up never starts it. A room opened afterwards plays none by itself; Play again
    (5.1, the clue list) is a person rewatching, and can be stepped out of.

**The room's reactions reach the TV, and never cover what it stages.** Every board the TV shows,
live, finished or screening, draws each reaction as the phone's sticker on its square, 1.4 times a
phone's size against the square and standing 7 s. One person's same emoji is one sticker that moves
to their newest square; at most one sticker stands per six open squares, between 3 and 6, and past
that the oldest steps out. A lifted word paints over them. The TV sends none (`party/tv/TvStickers.tsx`).

**Fired late, the animals and the Marquee** (owner rulings 2026-12-19, `ENDGAME.md` rulings 55 to
57 and section 5.9). Numbered on from the reading rules below.

26. **The finish fires the board late.** In a room with titles the finish turns the board to
    bisque in a wave from the top left, in the bloom's place, on every screen that saw it; on a
    quiet phone that clay is the plain state until its reveal is over, then it glazes in one wave.
    On a stage each title glazes its own squares at its name and they stay; under the closing
    line the rest glazes in one wave and lets go to the flat mosaic, the titles' squares kept as
    glazed tiles. The whole board, its porcelain and its animals draw in one canvas (SwiftUI
    `Canvas`, Compose `Canvas`), each glaze composited once and cached: an SVG node per tile
    cannot hold a 225-tile wave on a mid phone.
27. **Each title brings its animal.** Thrown from the deed's last tile, bisque, glazed clear at
    the name (white porcelain, in no one's colour), home in the card's gap to its black square at four fifths size
    (`vectors/endgame/titles/rest-spots.json`), or to the shelf under a board with none free.
    Reduce Motion: no wave, no Thrown; the board and the animals appear as they end.
28. **The Marquee credits the finished room.** A credits row once the reveal is over, never in
    the board's way: the board keeps the solve's frame (a desktop's sits in the tray's row under
    the board, a phone's at the top of the column, where the strip stands in play). Rarest first (`vectors/endgame/titles/marquee.json`), each credit playing its title's
    moment alone, stepped out of with a tap or Escape. A phone shows the lead and "+N", which opens
    the rest. It stands through Play again and a moment's replay, the one playing marked.

**The web.** `titles/fired.ts` is the board's timeline (`finishFrame` for the room's own board,
`stageFrame` for the stage), `titles/kilnDraw.ts` the painter, `titles/KilnCanvas.tsx` the canvas,
`titles/KilnFinish.tsx` the finish's clay in the bloom's place (on the TV in `FinishBoard`, until
the stage's curtain covers it), `titles/GlazedRest.tsx` the rest's tiles and animals over the
room's board, `titles/restSpots.ts` and `titles/marqueeOrder.ts` the two vectors' rules,
`titles/Marquee.tsx` the row. The animals ship under `titles/animals/`, the ink-dot look at 256
and 512 px and the Thrown sheet, fetched for the night's kinds only.

**A beat** (picker version 3, `ENDGAME.md` section 5.8). A pick whose `tier` is `"beat"`
is one short line: its sentences are its one-line short form.

21. **A beat is told at its own moment**, whatever its kind: never live, never opening
    partway into a stretch, never tracing a repair. It stands its line's reading time, as
    any line does (rule 5), in the place a full moment would take: the phone's strip, the
    desktop's caption room. A beat is short because its line is short, not by a number of
    its own. One beat opens before its row: a silence told as a beat opens as its quiet
    begins, so its line says the rest the board is taking, and that gap wears no stamp.
22. **A beat never stops or slows anything.** A silence told as a beat keeps the plain
    beat, not QUIET_BEAT, and a beat never delays a full moment's line: where the two
    cannot both be read, the beat is the one not told (rule 6). Rules 1 to 6 hold for a
    beat as for any moment: it plays only when play crosses it, it opens in no end zone
    (ten to go aside), and one moment stands at a time.
23. **A full moment keeps today's treatment.** A pick without a `tier`, or with one a
    device does not know, is full.

**Reading a line** (2026-12-16, after the replay on a phone; the record is in 7.1).

24. **A line that counts holds still.** While a moment is told as it happens only its
    figures change. The line is sized and placed for the sentence as sent, and its digits
    are of one width, so nothing beside a figure moves and the type never steps mid-count.
25. **Speed never shortens reading.** Reading is in wall seconds at every speed and under a
    hold. Faster play leaves less room between moments, so by rule 6 it tells fewer lines,
    each one whole; slower play tells them all. A change of speed keeps the line up and its
    age. The quiet's rest is play time, so it shortens with speed while its line does not.

**The web.** `clock.ts` (the timeline; `readTime` and `plan` are rules 5 and 6), `live.ts`
(where a moment opens, its count, its mend, the quiet's `quietShare`), `captionFit.ts` (the
strip and the desktop room), `player.ts` (`play(true)` for the
person's press, `toldText`, `spotlight`'s veil, `traces`). On a desktop one caption has the
whole caption room, headline over deck, the page under it giving way as before; arrow keys
step the moments when the room opens, since the board's quiet focus (`data-quiet-focus`)
leaves them to the room until the person clicks the board or tabs into it. On a phone the
strip spans the column's top over the margin rule, at 17, 16 or 15 px, and the board drops
its 30 px floor once the replay is entered (`data-replayed`: played, stepped or scrubbed; a
word's view alone is not the replay), and keeps the solve's frame before that. A repaired square traces back in as a flash in the colour of the hand that put
it back. A press of play on a moment's row in a room watching together carries the row the
replay starts on. The party TV takes the same moments on `TV_NUMBERS` (clock.ts), which carry
its stand (`still.ts`); its screening board veils only while it stands still or rests
(`ScreeningBoard.tsx`). The remote turns the page quiet (`party/remote/quiet.ts`) through a slot
the column reads (`pageQuiet.ts`), and fills the word view's slot, which `MomentLift.tsx` also
offers at rest on a moment. A long name in a moment's sentence ends in an ellipsis inside its line,
in a row as in the strip, and the strip sets two lines at most, ending a longer sentence in an
ellipsis, so it stays under STRIP_MOST (56 px).

**iOS** and **Android**: their own parts, beside these rules. iOS reads the quiet from
`RoomFollower.quiet` and the lift from `EndgameLift`, offered by `RoomWordTVButton` in the running
line; the TV is the web's alone, so no phone carries FREEZE.

**Android.** `Clock.kt` (the timeline: `from`, the end zone, stand times, one at a time),
`Live.kt` (where a moment opens, the squares its outline holds), `Player.kt` (`leadIn` for
the person's press at rest on a moment's row; the handle's `play` never uses it). The strip
is one line in a 48 dp band under the board, at 17, 16 or 15 sp, two lines at 15 only when
nothing else fits, its first sentence alone; the moment's row in the log steps back while
the strip says it. The board's veil (`StageState.veiled`) is off while playing. The board
fits the solve's frame, so the whole grid is on screen. A counted moment's count and span
tick up as it is told (`Live.told`), never past what was sent; the strip is sized for the
sentence as sent and sets its figures tabular, so only the figures change (rule 24).

## 3. The list, reduced motion and screen readers

**The picks as a plain list** is the form without motion: each pick a time and its
sentence, in order, ending with the finished board.

- **Reduce Motion.** Nothing advances by itself and nothing travels.
  - **iOS** shows the list in place of Paper, with the next and previous steps in place
    of play. Choosing a pick sets the board to its moment with a short cross-fade and
    lights its squares. A word opens from the board by 2.7. Story opens at rest on the
    word's last step with every row shown, nothing replays by itself, a row tap lands on
    its go's end, the tape scrubs under a thumb, and moving between words or closing fades
    without travel.
  - **The web** keeps Paper in place of the list and holds the same rule: play steps to
    the next moment and lands, a row tap lands, Story opens with its word whole, and the
    handover and the completion drawing's lift are short fades.
  - **Android** shows the stepped list (A.3).
- **A person without the keystrokes.** The list, on the finished board. Choosing a pick
  lights its squares; the board does not change.
  - **iOS** draws that board in its solvers' colours, from the first-correct owners of
    `GET /games/{id}/analysis`, which every member reads and the share card and share
    page already draw; in ink until they land. Who typed what, and when, stays with the
    keystrokes. One quiet line at the list's foot says the replay is for the people who
    were in the room when it was solved (`endgame.moments.replayKept`).
  - **The web** keeps the board in ink and has no foot line.
- **A screen reader**, with or without Reduce Motion:
  - In the play, after the board comes the log, every row one element, in the log's
    order. Nothing in the log is hidden from a screen reader. In the list, after the
    board comes the list. No row is a tab stop on the web, since Down, Up and Enter move
    through the log.
  - A sentence row or the end row reads its time and its sentence ("Finished board" for
    the end). Activating it sets the board to that moment.
  - The board is an image whose label reads the moment: the time, and how many squares
    of the total are in place (`endgame.board.moment`). On iOS a swipe up or down reads it
    one word at a time (`endgame.board.word`).
  - A word row is a button: its clues' names and "Open word detail"
    (`endgame.log.openWord`, the names joined as a list). Activating it opens the first
    word. Each further word in the row is a named action on iOS, "Open 4 Down"
    (`endgame.log.openNamed`), and on the web a button of its own after the row's, named
    the same way. It names nobody.
  - While play runs nothing is announced; stepping announces the pick's sentence
    politely.
  - The speed control reads "Playback speed, 1.5×" (`endgame.play.speed`), and "Playing at
    2×" while a hold lasts (`endgame.play.boosted`). The stamp reads "Skipped 2 minutes 40
    seconds of quiet" (`endgame.play.cut`): minutes and seconds each said only when there
    is one of it, singular at one, floored to the second as its digits are ("Skipped 1
    minute 5 seconds of quiet", "Skipped 50 seconds of quiet").
  - Story's heading comes first. On iOS it is the word's name, then its clue, "25 Across.
    Clue text." (`endgame.word.heading`), and the name alone when the puzzle has no clue
    text; on the web it is the clue's text. The rows are a group named "Every letter typed
    in this word" (`endgame.word.history`), each row a button of its own; on iOS a row reads
    its time and what the go left (`endgame.word.row`) and never names anyone. The tape is
    adjustable: its value is how many keystrokes of the total have landed and when
    (`endgame.word.scrubValue`). On iOS a swipe up or down moves one go and the value ends
    with the word's counts; on the web an arrow moves one keystroke. The close is named for
    its word ("Close 7 Down", `endgame.word.close`). Spoken labels never name anyone,
    whatever a row shows beside its squares.
  - Targets are 44 pt. Larger text wraps a sentence and lets the log scroll; the board
    does not shrink.
  - **Android** reaches the picks first as a separate list and the word rows only through
    their word buttons (A.3).

## 4. The stage

How a square is drawn while the play, a step or a word view has the board. Sizes are
in units of a 36-unit square.

| State                    | Drawing                                                                                                                              |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| Empty                    | the bare square                                                                                                                      |
| A correct letter         | the letter over a wash of the square's owner's colour at `WASH_ALPHA` (0.3), whoever typed the standing letter                       |
| A wrong letter           | the letter inside a ring in the typist's colour: inset 2.6, stroke 2.4, corner radius 2. No wash                                     |
| A rebus entry            | the solve board's type ladder: one line to four characters, two from five (`design/solve/REBUS.md` R20, R24)                         |
| Lit (a row, a pick)      | an ink outline, stroke 2.6, around the lit squares taken together; every other white square veiled by the ground at 0.36 (0.42 dark) |
| Lit (the word view)      | the same, the veil at 0.70 (0.72 dark)                                                                                               |
| A pick's square, at rest | an ink dot, radius 2, centred 6.5 in from the top and right edges, at 0.85                                                           |

- **iOS** veils nothing while play runs (shared rule 5): the outline is the highlight, and
  the veil is for a moment the person has stopped on and for a word open in Story. The
  board is the solve board's own camera fit, so the whole grid is always on screen during
  replay (shared rule 6).
- Right and wrong differ by fill against ring. Identity colours are the only chroma;
  nothing borrows red (R12). Black squares keep their full weight under the veil.
- A square that changes fades over 140 ms, ease-out. Under a finger it does not fade.
- Every platform draws a rebus as its solve board does, on the type ladder
  (`design/solve/REBUS.md` R20).
- **The flash.** In forward play, when a keystroke erases a letter or lands on another
  person's letter, the actor's colour covers the square at 0.9 and fades out over
  300 ms. It is skipped when more than three keystrokes land in one frame, and on a
  scrub or a jump.
- A caption's squares are lit as a pick's (2.5); nothing else is lit during play.
- The rest state is the finished board in the same crisp tint, with the pick dots. The
  completion bloom is untouched. Whether the blurred settled field (R5) survives at rest
  is `ENDGAME.md` open question 8.
- **The finish wake (the web).** When play arrives at the finish by playing, at any speed, the
  frame the last square lands, the room's finish wake plays on the board: the black square
  beside that square opens its eyes, looks at it, holds about seven seconds and closes. Every
  watch through to the finish wakes him, never a scrub or a step onto the finish, never under
  Reduce Motion (brand.md, 2026-12-14). It is
  a layer over the board, as on a live finish: the board does not move, and the captions and
  the final hold are unchanged (`apps/web/src/crosstopher/replayWake.ts`).
- The board and the word strip are excluded from session capture, as the solve board is.
- Captions are set in the interface face. iOS sizes are in section 8, the web's and
  Android's in section 6.

## 5. The word view

**Story**, on iOS and the web, and on Android in the play since 2026-12-19. **Android** draws
Story in the bay the log leaves: the pager head and the close, the clue and the word's times,
play and the tape on one line under them, then the rows, the counts and the pick. It has no
stamp over the playhead and no sideways page turn; the pager moves between words. The hold
does not reach Story's replay. Its list forms keep the 2026-12-10 word detail (A.4).

Story is a page and a tape: the page lists each go at the word, and the tape in the bar is
the replay's time axis. A go is presentation: one person's run of keystrokes in the word,
unbroken by anyone else or by TAKE_GAP of solve-clock quiet. Story groups what the device
holds and changes no pick and no sentence.

- **Opening.** Play pauses. The board goes to the finished board with the word lit
  strongly, its squares clear, and the replay runs from the top. **iOS:** Story is a
  native sheet that rises from the screen's bottom edge between the board and the bar and
  stops above the bar; the log fades and the board dims, read off the sheet's place each
  frame (7.2). **The web:** Story takes the column's own frame, so nothing moves when a
  word opens; the line and the caption room keep their place.
- **The head.** Set in type, with no glass (owner ruling 2026-12-13). Its first line is the
  label as a quiet pager, "‹ 7 Down ›": the chevrons step the ring of words, a hold
  repeats, and a close sits at the line's far end; each is a 44 pt target. The label is
  small (13, medium), spelled out, falling to the tag ("25A") where the line cannot hold
  it. Under it the clue's text is the title (section 8; the word's name where a puzzle has
  none). Under the title, quiet, the word's times: "First letter 0:42 · Finished 6:10", and
  "Last change 8:01" only when it reads differently from "Finished". No crossing-word
  label: the board lights a whole word, not a square, so the head names the open word and
  no other.
- **A long clue is never cut (iOS).** Set whole, the clue stays pinned under the pager while the
  rows keep two rows' room beneath it, and scrolls with the page once it would squeeze
  them (decided from the sheet's height; at the accessibility sizes it always scrolls), the
  pager line staying put. There the replay does not lead the page, so a word opens on its
  clue. A scrolled page fades out a clear band before it reaches the times. **The web**
  steps the title down by the clue's length and keeps it in the caption room.
- **The page.** First, on iOS, the pick that names the word, if any, in prose. Then one row
  per go, and under the rows the word's counts: squares, letters typed and people, joined
  by a separator in code. A row is its time in a column; the word as that go left it, in
  the board's own squares; and who, a colour dot with the name beside it. In the squares,
  the go's own letters sit on its typist's wash (correct) or ring (wrong), letters it left
  alone are quiet at REST_INK, and a letter it erased is struck through at half ink. On
  iOS rows not played yet are at AHEAD; the web uses Paper's fade by distance from the
  line. The row the playhead is in is marked, and the page keeps it in sight at 60 percent
  of its height.
- **A tap on a row plays its go** (owner ruling 2026-12-12). The board jumps to the go's
  start, plays it at Story's pace (the run held to ROW_CAP by a shorter step for a long
  row) and pauses at its end, the playhead across the go's last bar. Play then goes on
  from there to the word's end, and its spoken label reads "Resume the replay"
  (`endgame.word.resumeReplay`). On iOS the same row again skips to its end while it plays
  and plays it again once it has. A tapped row is the marked row from its first frame
  (`markedRow` on the web). Under Reduce Motion and VoiceOver a tap lands on the go's end.
  A thumb on the tape cancels it.
- **Merged goes.** Consecutive goes by one person merge into one row when no wrong letter
  appeared or was fixed in any of them. A row always remains where the word changed
  hands, where a wrong letter appeared and where one was fixed. A merged row reads like
  any other: its time is the span of its goes, first to last, set on two lines in the time
  column, broken before its last time, so the column is a word wider and not a whole time
  wider. iOS sets "5:59 to 8:56" (`endgame.word.span`); the web sets the two times alone. It
  says no count: no "N goes in a row".
- **Names.** On: a name beside each colour dot. There is no switch.
- **The tape.** In the bar: Story's faces are play and the tape (section 6). One tick per
  keystroke in its typist's colour, cut into goes, with each change of go a gap as wide as
  GO_BEAT is to the step. A tick lights when the playhead reaches its leading edge, so it
  lights as its keystroke lands, and goes dark once a scrub is back behind it. Ticks not
  played yet are at TAPE_AHEAD. A thumb on the tape runs the board: the playhead stays
  under it, each keystroke passed gives a light tick on iOS, and squares change without a
  fade. Lifting holds the step. **iOS:** over the playhead rides the go's stamp, "6:10 ·
  Bo" (the time alone for a person with no name; `endgame.word.stamp`), the same ink slug
  as the play's stamp, rising into a clear band at the page's floor so it never covers a
  row.
- **Steady replay.** Every keystroke takes WORD_STEP. A change of go costs GO_BEAT while
  the page's row moves on. Nothing else pauses, so the playhead keeps one speed. A replay
  that would run past WORD_CAP takes a shorter step for the whole of it, down to
  WORD_FLOOR, so its rate holds from the first keystroke to the last and from wherever
  it resumes. The first keystroke lands one step in. Play runs from the held step, or
  from the top when the word stands whole. Speed and the hold apply. **The party TV**
  replays a shown word on this clock, at 1×, after its rise and lead (`wordScreening.ts`),
  and holds only once the last keystroke and the closing step have played.
- **Moving between words.** The pager, Down and Up, and on iOS a sideways swipe on the
  page, as a ring. **iOS** pages for real: the next word's page, its head with it, follows
  the finger, and on release the word turns past half the width or on a flick, else the
  page springs back (7.2); the board's word switches when a turn commits. The ring is in
  the order the log meets the words. **The web** has no swipe; its ring is the clue list's
  order (Across by number, then Down), and a turn fades in place.
- **Its picks** (iOS). A pick with this word among its sentences' `clue` values, or a pick
  of one or two squares whose first square is in it. This reads values and squares, never
  `kind`. The page shows the first. The web shows none in Story.
- **Closing.** The close (named for its word), Escape, and on iOS a pull down or
  VoiceOver's escape: a pull starts from a full-width grabber over the head's first line at
  any scroll, or from anywhere on the page with the page at its top (7.2). The board
  returns to the log's moment. Play resumes if it was running when the view opened.

Story's words are all in the catalog (`endgame.word.*`).

### 5.1 The clue list

The finished room keeps its clue list. Every clue at full strength: the solve's rule greys
a filled word, and a solved room fills every word. A chosen clue opens that word's Story,
exactly as a board tap or a log row does, play pausing and resuming as they do.

- **iOS:** a pill in the room's bar opens the list as a sheet; the word open in Story is the
  current row, and the sheet opens on it, else at the top (`EndgameClueList.rows`).
- **The web:** a third page of the column, after Paper and Story, in their frame (owner,
  2026-12-14: "page is good"; `CluePage.tsx`). A circle ends the bar, as react leads it,
  and toggles the page; on a phone the clue bar toggles it too. Story's header line holds
  Across and Down where Story keeps its pager, and the close where Story keeps its own.
  Each row hangs the time its word was finished, then its tag and clue, the word on its
  owners' washes, and how many wrong letters went into its squares (`endgame.clues.wrong`).
  Nobody is named. It fades in place over the page it covers and nothing rises over the
  board. `ENDGAME-WEB-ROOM-PROTO.md` has its keys and focus. In a window wide enough for clues
  either side of the board (`design/solve/FRAME.md`), the same list stands on the board's other
  side from the finish on, and the bar has no circle.
- **Android:** a sheet from the bar's Clues lists every clue at full strength; choosing one
  opens its word (since 2026-12-16).
- **The titles head it** on the web and iOS, in a room that earned them: a Titles heading with
  Play again at its end, then each title as it played, whenever the reveal is not playing
  (`ENDGAME.md` 5.9, "Watching them again"). Play again closes the list and plays the reveal
  from the top; a tap or Escape steps out of it.

## 6. Layouts

Two rules hold everywhere: the board never moves, shrinks or is covered (RETHINK rules 6
and 7), and the record lives in the space the keyboard left.

**iOS: Paper.** Three bands. The room's bar. The board, full width, where it stood while
solving. The page below it, to the bottom edge. Glass, Reel, Drum and Lights down were the
other looks and are rejected.

- **The page.** The record is content, so it is printed on the room's own ground, with no
  card. The board's column line nearest 60 pt from the leading edge runs on down the
  page as the margin, a hairline in the grid line's colour. Times hang in it, set 9 pt
  short of it; sentences and words are set 13 pt past it, with 20 pt at the trailing
  edge.
- **The running line.** A 44 pt band at the top of the page that holds the strip and the
  stamp (2.5). The page fades out a clear band under it while either stands, and runs up to
  the board when neither does.
- **The line.** A short ink stroke out of the margin, 9 by 2 pt, in the middle of what the
  page shows: halfway from the board's floor to the top of the room's bar. Where the times would meet it, the stroke shortens first, to 5 pt, then the
  times step down, so the two never touch. It rises if the room's longest row would run under
  the bar, never into the running line, and never moves during a play. The page keeps no
  caption room.
- **Rows.** A word row is ROW tall for each line of words. Its words are the board's own
  squares, SQUARE on a side, paper, lattice, wash and glyph, joined edge to edge, each
  after its clue tag. Words that do not fit on one line stack one to a line, and a long
  word's squares shrink before it runs past the edge. A sentence row is set as its
  caption, its first line on the line beside its time. The end row is "Finished board"
  at the sentence's size.
- **Ink.** The row on the line is in full ink; rows away from it fall to QUIET over
  40 pt.
- **After the last row** come what everyone was like (`PERSONALITIES.md`), a square in the margin where a
  row has its time and a hairline between two people, then this puzzle and a crew, and then the next puzzle.
  The type is the page's: a headline at SENTENCE, everything after it at 17, and buttons at 15 semibold in
  capsules 44 pt tall. One button is filled with ink, the first thing the page asks (`ENDGAME.md` 5.10).
- **Edges.** The page runs under the running line with a fade, and on under the bar.
- **The one bar** (owner ruling 2026-12-12). The bar belongs to the room, not to a view:
  full width inside 16 pt margins, two points over the home indicator's band, 52 pt tall at
  any text size. A react circle leads it, in the same frame in Paper, Story and the list,
  never moved and never drawn twice; opening it divides the transport into the five. The
  transport takes the rest, and its faces change in place, one quick cross-fade: Paper's
  speed, previous, play and next; Story's play and tape; the list's previous and next.
  Nothing slides across the bar (device review 2026-12-13). Glass is only what the hand
  takes hold of.
- **Text size.** A sentence grows with the reader's text size to 1.35 times, small type
  to 1.2 times, and the board never shrinks to make room. The bar keeps its size and offers
  the large content viewer.

**The web: the room's own frame** (owner, 2026-12-13). The finished room is drawn in the
solving room's own markup, so the board's frame is the solve's to the pixel at completion,
on a phone and on a desktop, through a live finish's handover. The column takes the clue
rail's cell (on a phone, the space the tray and the keyboard left), and the band above the
board keeps its place. Paper, Story and the clue page are one column in one frame:

- A header line, set only by Story and the clue page. Paper's rows and margin rule run to
  the column's top; its name is spoken only.
- The margin rule, with the times hung right-aligned before it and the content past it.
- After Finished board, once the titles are over, come what everyone was like and, only for an
  account with crews, what comes next: the invitation that follows this finish, or the next puzzle
  for the same people (`crews/FinishOffer.tsx`, PROTOCOL.md section 12d). Both are rows of the log
  (ENDGAME.md 5.10).
- The tick: a short ink stroke out of the column's edge at the line, at about half the
  page's height. It stands still through the log, and goes up with Finished board past it.
- The caption room over the top of the page (2.5) on a desktop; on a phone the one-line
  strip over the column's top (2.8).
- One row rhythm for moments and goes: 52 px rows on a desktop, 48 on a phone. Sentences at
  17 px on a phone and 19 px on a desktop, medium weight; a word row's squares at 18 px.
- The foot: the react circle at its leading edge and the clue-list circle at its trailing
  edge, both fixed, and between them one capsule that changes in place: speed, ‹, play, ›
  in Paper; play and the tape in Story.

`ENDGAME-WEB-ROOM-PROTO.md` has the measures and the handover; `design/solve/FRAME.md` says where the
column stands on a desk.

**Android** keeps the phone bay of A.5.

## 7. Play numbers

From the prototype, tuned in device review. Provisional. The picker's numbers, the lead-in's
start among them, are in `ENDGAME.md` section 5.7. The clock's are in 7.1 and Story's
sheet's in 7.2. A dash is a part the platform does not have; Android's list forms' word
detail and its layout numbers are A.6 and A.5.

| Part  | Name        | iOS                          | The web                                                           | Android             | Meaning                                                        |
| ----- | ----------- | ---------------------------- | ----------------------------------------------------------------- | ------------------- | -------------------------------------------------------------- |
| touch | DRAG_START  | 6 pt                         | 6 px                                                              | the platform's slop | a touch on the log becomes a drag                              |
| touch | TAP         | 10 pt, 250 ms                | 10 px; 250 ms on the log (a mouse, any time), 290 ms on the board | 10 dp, 250 ms       | the most a clear tap travels and lasts                         |
| touch | HOLD_AFTER  | 350 ms                       | 350 ms on the board, 250 ms on the log                            | 350 ms              | a still touch becomes a hold                                   |
| speed | SPEEDS      | 0.5, 0.75, 1, 1.5 and 2×     | the same                                                          | the same            | the control's steps                                            |
| speed | HOLD        | twice the chosen, at most 4× | the same                                                          | the same            | a held press during play or a replay                           |
| play  | GLIDE       | 0.36 s                       | 0.36 s                                                            | 0.3 s               | travel to a stepped pick; a pause glides forward in 0.6 of it  |
| play  | STEP_REPEAT | 400 ms, then 240 ms          | the same                                                          | the same            | a held step button repeats after the first, then at the second |
| play  | SWIPE       | 36 pt, or 90 pt projected    | -                                                                 | 40 dp               | a sideways swipe on the log that steps                         |
| word  | TAKE_GAP    | 20 s                         | 20 s                                                              | the same            | solve-clock quiet that ends a go                               |
| word  | WORD_STEP   | 0.25 s                       | 0.25 s                                                            | the same            | a keystroke in a word's replay                                 |
| word  | GO_BEAT     | 0.25 s                       | 0.25 s                                                            | the same            | a change of go in a word's replay                              |
| word  | WORD_CAP    | 12 s                         | 12 s                                                              | the same            | the longest a word's replay runs                               |
| word  | WORD_FLOOR  | 0.08 s                       | 0.08 s                                                            | the same            | the shortest step a long replay takes                          |
| word  | ROW_CAP     | 2 s                          | 2 s                                                               | the same            | the longest a tapped row's go plays                            |
| word  | REST_INK    | 0.2                          | 0.2                                                               | the same            | the ink of letters a go left alone                             |
| word  | AHEAD       | 0.4                          | -                                                                 | the same            | the ink of rows not played yet                                 |
| word  | TAPE_AHEAD  | 0.3                          | 0.3                                                               | the same            | the ink of ticks not played yet                                |
| word  | TICK        | 24 pt                        | 16 px                                                             | 24 dp               | a tick's height                                                |
| word  | WORD_SQUARE | 26 pt                        | 26 px                                                             | 26 dp               | a row's squares, at most                                       |
| page  | SENTENCE    | 22 pt                        | 17 px phone, 19 px desktop                                        | -                   | the step a sentence takes on the page                          |
| page  | ROW         | 44 pt a line of words        | 48 px phone, 52 px desktop                                        | -                   | a row's height                                                 |
| page  | SQUARE      | 22 pt                        | 18 px                                                             | -                   | a word row's squares, at most                                  |
| page  | QUIET       | 0.42                         | 0.42                                                              | -                   | the ink of rows away from the line                             |

### 7.1 The Metronome clock

Every platform plays this clock (`EndgameClock.swift`, `apps/web/src/endgame/clock.ts`,
`crossy.store.endgame.Clock`, `Player`): one keystroke rate a play; a long gap is a stamped
beat; a caption reads in wall seconds; two captions can be up at once; a third caption's
wait is the one automatic stop. Values are `EndgameClockNumbers.ios`, the web's `NUMBERS`
and `ClockNumbers.ANDROID`, the same on all three except where marked. The reading numbers
(READ_LEAD, WAIT_MOST and QUIET_COUNT, with STAND_MAX and QUIET_BEAT as changed) are iOS's
and the web's since 2026-12-16, and Android's since 2026-12-18.

| Name        | Value                    | Meaning                                                                                                                       |
| ----------- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| KEY_RATE    | 8 /s                     | keystrokes a play second, the rate a play aims for                                                                            |
| PLAY_FLOOR  | 12 s                     | the least the keystrokes play                                                                                                 |
| PLAY_CEIL   | 75 s                     | the most the keystrokes play                                                                                                  |
| START       | 0.3 s                    | from pressing play to the first keystroke                                                                                     |
| GAP         | 45 s                     | a solve-clock gap that becomes a beat with a "+M:SS" stamp                                                                    |
| BEAT        | 0.4 s                    | a beat's play                                                                                                                 |
| BEAT_SHARE  | 10%                      | all beats together, as a share of the keystrokes' play                                                                        |
| ROW_GLIDE   | 0.18 s                   | a row's arrival under the line, ease-out                                                                                      |
| READ_RATE   | 2.8                      | words a wall second a line is read at (2.8, rule 5)                                                                           |
| LIGHT_MIN   | 2 s                      | the shortest read before 2.8 rule 5; no platform reads it now                                                                 |
| ARRIVE      | 0.22 s                   | a caption's arrival, and the page giving way under it                                                                         |
| FADE        | 0.3 s                    | a caption's dissolve after its read time                                                                                      |
| STAMP       | 1.2 s                    | how long a "+M:SS" stamp stays                                                                                                |
| PRESS       | 0.12 s                   | the stamp landing                                                                                                             |
| OPEN_STEP   | 0.75 s                   | the slowest a keystroke plays while a third caption waits (named for the opening, where the rule began) (not on the web, 2.8) |
| HOLD_CAP    | 0.5 s                    | the most a third caption holds the board once the keystrokes have slowed (wall) (not on the web, 2.8)                         |
| SLOT_GAP    | 10 pt                    | between the two halves of the caption room (not on the web, 2.8)                                                              |
| RIT_KEYS    | 6                        | the keystrokes the ending's ritardando slows (not on the web)                                                                 |
| RIT_STEP    | 0.5 s                    | the last keystroke's step, where the ritardando ends (not on the web)                                                         |
| END_MIN     | 1 s                      | the least the finished board holds once the last keystroke lands (wall; not on the web)                                       |
| READ_LEAD   | 0.5 s                    | the time to find a line before reading it: its arrival, and the eye's trip down from the board (wall; 2.8, rule 5)            |
| STAND_MIN   | 1.6 s                    | the least a line's reading time (wall; 2.8)                                                                                   |
| STAND_MAX   | 4.5 s                    | the most a line's reading time, and the longest stretch told whole (wall; 2.8)                                                |
| WAIT_MOST   | 1 s                      | the most a line waits, after its event, for the line before it to be read (wall; 2.8, rule 6)                                 |
| RESOLVE     | 1.2 s                    | a moment told while it happens stands this long past its event (wall; 2.8)                                                    |
| QUIET_BEAT  | 1.8 s                    | the board's rest for a told silence, about its line's reading time (play; 2.8, rule 12)                                       |
| QUIET_COUNT | 60%                      | the share of that rest in which the silence's span counts up and lands (2.8, rule 12)                                         |
| END_KEYS    | 12                       | the end zone in keystrokes, or END_PLAY, whichever is longer (2.8)                                                            |
| END_PLAY    | 4 s                      | the end zone in play seconds (2.8)                                                                                            |
| END_HOLD    | 2.5 s                    | the finished board's hold for the finish alone (wall; 2.8)                                                                    |
| FREEZE      | 0.6 s, the party TV only | how long the TV's board stands still on a wrong state (wall; 2.8 rule 15); 0 on every phone and desktop                       |
| TAKE_MOST   | 50%                      | the most of the keystrokes since the last moment's row that a stand takes its time back from (2.8 rule 15)                    |

**The web** shows one moment at a time since 2026-12-16 (2.8, rule 6); the two rules below
are iOS's and the record of how the web played before.

**Two captions at a time** (owner ruling 2026-12-13: "b and a is good"). A caption due
while one other is read appears beside it, on time: both rows lit, outlined together, and
the board keeps pace. The caption room is two fixed halves, SLOT_GAP apart. A caption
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

**The opening is one row** (same ruling: "the first keystroke is good"). A device renders
the opening pick as sent: one row lighting its square. It splits no first-word sentence
into a second row, and it computes no opening of its own: which keystroke opens is the
server's (`ENDGAME.md` section 5). A pick from an older server that still carries the
first-word sentence stays one row. The opening reads under a moving board as any pair does:
a caption due during its read appears beside it. Earlier (device review 2026-12-13: "the
start was extremely slow") the opening's two rows collided in the first seconds and the
board stood still for about 2.5 s in the first 3; OPEN_STEP's slow-down began there.

**The end lands** (same review: "the ending was extremely abrupt"; iOS and Android). The
last RIT_KEYS keystrokes slow, each a little more, to RIT_STEP. The finish caption arrives
with the last letter; a finish due while another caption is read appears beside it. The
finished board then holds, the finish's squares lit, until the captions up have been read
and one beside the finish has faded (at least END_MIN), and only then does play end. Play
from the finished board starts at the top.

**iOS** no longer plays two at a time, the third's wait or END_MIN (2.3, 7.3): one moment
stands at a time and the finish holds END_HOLD alone. The record below is how the
2026-12-13 rule was chosen.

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

#### Decision record: reading a line (2026-12-16)

The replay on a phone, with real rooms, the day the one-line strip and the two tiers
landed: lines went by unread, and the silence's beat read as a hitch. Measured before
anything was changed, on eight seeded rooms (six dailies of 268 to 609 keystrokes with 3 to
5 people, two minis; the fixture simulator's keystrokes through the real picker), on iOS's
clock as it was and as it is. A line's reading time is READ_LEAD and its words at
READ_RATE, 1.6 to 4.5 s. "Short" is a line that stood less than that. The finish is left
out: it stays up at rest.

| At 1x, 50 moments                         | Before               | After |
| ----------------------------------------- | -------------------- | ----- |
| Lines told                                | 48                   | 47    |
| Lines short of their reading time         | 28, 25 of them beats | 0     |
| The most a line fell short                | 2.1 s                | 0     |
| The fastest a line had to be read         | 5.6 words a second   | 2.4   |
| Lines of 7 words or more: time up, median | 1.6 s                | 3.4 s |
| Moments not told in play                  | 2                    | 3     |
| The eight plays together                  | 399 s                | 401 s |

| At 2x                             | Before | After |
| --------------------------------- | ------ | ----- |
| Lines told                        | 40     | 38    |
| Lines short of their reading time | 22     | 0     |
| Moments not told in play          | 10     | 12    |

What it showed, by cause:

- **A beat stood 1.6 s whatever it said.** More than half of all lines were short, and all
  but three were beats: the first line of every replay, eight words, had 1.6 s. Beats are
  most of a version 3 play, so this was most of it. A full moment at an instant had 2.4 s
  for up to nine words.
- **The next moment could take the strip after 1.6 s.** Rare at 1x on these rooms, since
  the picker spaces moments 2 s apart, and common at speed.
- **A line that counted moved.** Its width changed with each figure and its type could step
  a size mid-count.
- **The silence.** The board rested 1.4 s while the span raced linearly to its figure,
  which then stood 1.2 s and could be taken by the next moment 0.2 s after the rest. A
  silence that was not told still rested the board, with a stamp. A silence told as a beat
  said its line after the board had moved on, beside a stamp saying the same.
- **Not the cause:** the keystroke rate, which was left alone, and the strip's type, 15 to
  17 pt semibold in full ink.

What was chosen: the reading time by words for every line (rule 5), with READ_RATE the
2.8 the captions were read at before the strip; no line cut short, a wait of at most
WAIT_MOST, and past that the line is not told (rule 6); the silence's rest lengthened to
its line's reading time with the count landing early (rule 12); and the still line (rule
24). Not chosen: holding or slowing the board for a line, which the phone never does;
cutting a line short for the next, which is what went unread; and merging two lines into
one, which would have a device compose a sentence.

The cost: moments near the end are told less often, since a line must be read whole before
the end zone (a nine-word line has to open 7.7 s before the last letter), and faster play
tells fewer lines. On a desktop and the TV, where a caption's words are all its sentences,
most captions stand close to STAND_MAX.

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
| TURN         | half the width              | a sideways page let go past this turns to the next word                    |
| TURN_FLICK   | 400 pt/s                    | a sideways release this fast turns, whatever the reach                     |
| TURN_SETTLE  | 0.34 s                      | the spring a turn or a cancelled turn settles on                           |

A release carries the finger's speed into the spring. The log's fade and the board's
dimming are read off the sheet's place each frame, so they share its timing.

### 7.3 iOS: the replay rules' numbers

Since 2026-12-16 (`EndgameClockNumbers.ios`, `EndgameStrip`, `EndgameLive.quietCount`).
Provisional. The pace numbers of 7.1 (KEY_RATE to BEAT_SHARE, ROW_GLIDE, ARRIVE, FADE,
STAMP, PRESS, RIT_KEYS, RIT_STEP) stand. The reading numbers were set the same day from a
replay on a phone and measured in the simulator, not yet seen on a device.

| Name        | Value         | Meaning                                                                     |
| ----------- | ------------- | --------------------------------------------------------------------------- |
| READ_LEAD   | 0.5 s         | the time to find a line before reading it (wall)                            |
| READ_RATE   | 2.8           | the words a wall second a line is read at                                   |
| STAND_MIN   | 1.6 s         | the least a line's reading time (wall)                                      |
| STAND_MAX   | 4.5 s         | the most a line's reading time; a longer stretch is told at its end (wall)  |
| RESOLVE     | 1.2 s         | how long a moment told live stands once its stretch is over (wall)          |
| WAIT_MOST   | 1 s           | the most a line waits, after its event, for the one before it (wall)        |
| QUIET_BEAT  | 1.8 s         | the board's rest for a picked silence that is told (play)                   |
| QUIET_COUNT | 60%           | the share of that rest in which the silence's span counts up and lands      |
| END_KEYS    | 12            | the end zone's keystrokes                                                   |
| END_ZONE    | 4 s           | the end zone's wall seconds before the last letter; the longer of the two   |
| END_HOLD    | 2.5 s         | the finished board's hold for the finish alone (wall)                       |
| STRIP       | 44 pt         | the running line, where the strip and the stamp stand                       |
| STRIP_TYPE  | 17, 16, 15 pt | the strip's steps; two lines at 15 the last resort; at most 1.15× text size |

A line of 3 words stands 1.6 s, 6 words 2.6 s, 8 words 3.4 s, 9 words 3.7 s and 12 or more
4.5 s.

### 7.4 Android: the replay rules' numbers

Since 2026-12-18 (`ClockNumbers.ANDROID`, `Live.QUIET_COUNT`, `CaptionStrip`). The reading
numbers are 7.3's: READ_LEAD 0.5 s, READ_RATE 2.8, STAND_MIN 1.6 s, STAND_MAX 4.5 s, RESOLVE
1.2 s, WAIT_MOST 1 s, QUIET_BEAT 1.8 s, QUIET_COUNT 60%, END_KEYS 12, END_ZONE 4 s, END_HOLD
2.5 s. Only the strip differs: a 48 dp band at 17, 16 or 15 sp, two lines at 15 the last
resort, sized for the sentence as sent with tabular figures. Seen on an emulator, not yet on a
phone.

## 8. Type

iOS. Principles first; the sizes follow from them. They are iOS's, not a visual spec for
the other platforms: the web sets the endgame in its own tokens at medium weight, and
Android in A.5's sizes.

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
- **Numerals** are tabular where they tick or stack (the time column, clue tags, the
  stamp, the speed) and proportional in sentences and on static lines of facts.
- **No paragraph ends on one word.** Sentences, decks and clue titles bind their last two
  words.
- **Two strengths of ink** under the board: full for what is said, quiet (0.62) for what
  stands beside it.
- **The clue as a title.** Semibold at 22, lines balanced. It holds to three lines and
  steps down to 20, then 17, only when it would run past them; at 17 it may take four.
  Past that it is set whole and the head scrolls with the page (section 5): a clue is never
  cut. A blank stays with the word it belongs to, and typewriter quotes are set as the
  marks they mean, all of a kind or none. No word of the puzzle's text is changed.
- **Text size.** The page's sentences grow to 1.35 times and its small type to 1.2; the
  word view, which scrolls, grows its title to 1.7 and its prose to 2.6. The bar keeps its
  size and offers the large content viewer.
- Captions are set in the interface face (`ENDGAME.md` ruling 15).

## 9. What the prototype settled

Every switch on the iOS prototype's panel (2026-12-12), and what the build does with it.
The prototype is throwaway; none of its chrome ships.

| Switch                               | Choices on the phone                                                  | The build                                                                     |
| ------------------------------------ | --------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Look                                 | Glass, Paper, Reel, Drum, Lights down                                 | Paper (owner)                                                                 |
| Paper's sliders                      | sentence, row, square, quiet rows, line                               | the prototype's defaults (section 7)                                          |
| Opening                              | One row, Two rows, Square only (prototype default)                    | one row at the first keystroke, the server's (owner ruling 2026-12-13; 2.1)   |
| Tell the first word after            | 30 s                                                                  | retired with the first-word sentence                                          |
| Clock                                | Today, Metronome, Time-lapse                                          | Metronome (owner)                                                             |
| The clock's sliders                  | KEY_RATE, PLAY_FLOOR, PLAY_CEIL, GAP, BEAT, BEAT_SHARE, ROW_GLIDE     | the prototype's defaults (owner)                                              |
| Captions                             | Fade after reading, Stay until the next                               | Fade after reading (owner); two at a time since 2026-12-13 (7.1)              |
| Hold on the board                    | 2×, Pause                                                             | 2× (owner), from 350 ms since 2026-12-13                                      |
| First tap                            | Finished first, Across                                                | Finished first (open question 2)                                              |
| Step glide                           | 0.36 s                                                                | 0.36 s                                                                        |
| Finish                               | Hold to read, Land and end (prototype default)                        | Land and end's rows (2.1, open question 3); the end now eases and holds (7.1) |
| Finish floor                         | Keep 2 s, Drop                                                        | went with Today; END_MIN since 2026-12-13                                     |
| Today's sliders                      | read rate, hold, tail, dwell, budget, lead-in cap, smoothing, gap cap | went with Today                                                               |
| Sentence sits at lead-in             | on, off                                                               | retired: a sentence sits at its moment (owner)                                |
| Word view                            | Today, Story, Takes, Spotlight, Lifeline                              | Story (owner)                                                                 |
| Replay clock                         | Today, Steady                                                         | Steady (owner)                                                                |
| Steady's sliders                     | step, change of go, replay at most                                    | the prototype's defaults (owner)                                              |
| A go ends after                      | 20 s                                                                  | 20 s (open question 6)                                                        |
| Merge one person's back-to-back goes | on, off                                                               | on (owner)                                                                    |
| Names                                | on, off                                                               | on; no switch in the product (open question 6)                                |
| Story's sliders                      | letters left alone, square, rows not played, tick height              | the prototype's defaults (section 7)                                          |
| The other word views' sliders        | Takes, Spotlight, Lifeline, and Today's replay pace                   | went with their views                                                         |
| The speed control's choice           | remembered across launches                                            | remembered on the device on iOS, 1× until changed; the web forgets it         |

## Appendix A. The 2026-12-10 surface

The rules the surface had before the redesign. **Android** keeps A.3, A.5 and A.6 for its
head, screen reader order and layout, and A.4 for the word view of its list forms (the play
opens Story, section 5), with the board tap of 2.7 rules 1 to 3; its clock
is section 2.3's with the rules of 2.8. No platform plays A.1 and A.2 any more: they stay as the record of Wave 18.3 and of
the requirement that the board and the log are one position. Code written to the
2026-12-10 numbering cites its sections 2.2 and 2.3 for A.1 and A.2, its 2.4 for 2.4 with
A.3's differences, and its 5, 6 and 7 for A.4, A.5 and A.6.

### A.1 What any platform's pacing had to do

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

### A.2 The web's reference rule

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
   READ_RATE.
5. **Lit squares.** What is lit on the board belongs to the row at rest on the line. A
   pick's squares are lit from the frame its row comes to rest until the frame it starts
   to leave, including any part of its lead-in that plays under it. Nothing is lit while
   the log is moving. A log brought to rest by hand lights the squares of the row it rests
   on, word rows included.

The board was read off the log by the same function a scrub uses, so play had no second
clock for the board. The log travelled with play: between a row's start and its arrival the
line moved from the previous row to this one in proportion to time, and a change of speed
was averaged over SMOOTH seconds centred on the moment. The line sat at 60 percent of the
log's height.

Measured on the 37 real games with this rule: median 0:55, a tenth over 1:13, longest
1:20; the largest log (1,871 keystrokes, 21 by 21) plays in 0:45. Rows: median 73, most 134. At a flat WORD_DWELL the routine rows were up to 78 percent of a 21 by 21's play,
which is why they shared a budget. The owner rejected the uniform clock before it ("its
pacing was horrible because it skipped the important things"); Metronome answers that with
captions that stay until read.

### A.3 Controls, head and screen reader (Android)

- **The board.** A tap on a square opens its word's detail, play running or not, by 2.7's
  rules 1 to 3; a first touch opens the across word. Play pauses and resumes when the word closes. A still press from 350 ms during
  play plays at twice the speed until it lifts. (Before 2026-12-13 a tap during play moved
  on and a press paused.)
- **The head.** The log's head shows the play button, the clock at the playhead (also
  during play), one line under it ("plays in 0:48" at rest, "0:31 left" during play) and
  the count of squares in place over the total.
- No hover, no stamp drawn. The reaction fan sits at the bar's end. Since 2026-12-19 the
  speed control of 2.6 leads the head.
- **Reduce Motion** (an animator duration scale of 0) shows the stepped list with the next
  and previous steps; choosing a pick sets the board with a short fade, and the word detail
  opens with every try shown and does not sweep.
- **A screen reader** reaches the picks first as a strip of "time, sentence" buttons, then
  each word of a word row as its own button (`endgame.log.openWord`); the pick rows and the
  end row in the log are hidden from it. What follows the finish comes between the two: the strip ends with
  Finished board, then what everyone was like, the next puzzle, and the controls (ENDGAME.md 5.10).

### A.4 The word detail (Android)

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
- **Its picks.** As section 5. A phone shows the first.
- **Controls.** Back to the log (a button; Escape). Replay, which reads "Again" while it
  runs. (The 2026-12-10 rule also had Down and Up to the next and previous word; Android
  has no way between words.)
- **Closing.** The board returns to the log's moment. Play resumes if it was running
  when the detail opened.
- The word detail is a region named for its clue. Its strip reads as one line of counts
  and never names who typed a wrong letter.

### A.5 Layouts

**Phone** (drawn at 390 by 844). Three bands. The room's bar: the room's name over the
date, the people as overlapping discs, the active time (with the sitting count from 2,
R7). The board, full width, where it stood while solving. The bay below it, to the
bottom safe area: the log's head, then the log. The word detail takes the bay. Android's
captions take a room above the log's line, in two halves 10 dp apart, one paragraph each at
17, 15 or 13 sp, medium.

**Desktop** (the web's, before the room took the column). The bar across the top: name,
puzzle title and date, discs, time. The board on the left, centred, as large as the space
allows. A rail on the right, 432 px, on the panel ground behind a hairline: the log's head,
then the log. The word detail took the rail.

**A row.** Three columns: the time in tabular digits, the content, a trailing space. At
least 44 pt tall (Android: 48 dp). The row under the line is in full ink; the rest are
muted (Android: 0.40). The line is two short ticks at the log's edges, 60 percent of the way
down.

- A word row: the time; for each word, its clue tag (`solve.clueTag`) and its letters as
  small chips, each tinted by its square's owner.
- A pick row: the time and the sentence.
- The end row: the time and "Finished board".

Captions were set in the interface face, medium weight: 17 px in a phone's log, 19 px in
the desktop rail.

### A.6 Play numbers

The web's values for the 2026-12-10 rule. Android's word detail keeps the detail rows.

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
