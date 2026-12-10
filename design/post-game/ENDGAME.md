---
status: normative
---

# The endgame (the play, the picks, the word detail)

Status: plan of record. Date: 2026-12-10. The owner approved building it. Three things
here are not final and say so where they appear: every number in section 11 is
provisional until tuned on real games, the wire in section 12 is proposed until Wave 18.1
writes it into `PROTOCOL.md`, and the calls marked "default" in section 2 stand until the
owner strikes them.

Companions: `RETHINK.md` holds the audit and the principles this answers (its rules are
cited as "rule n", its recorded rulings as "Rn"). `SITTINGS.md` owns the active-time axis
(D29). `ANALYSIS.md`, `REPLAY.md` and `TITLES.md` describe the post-game this replaces
and stay the law for it until Wave 18.6. `SHARE.md` is untouched.

The prototype that settled the content (`apps/web/proto/endgame/` on its own branch) is
throwaway and stays out of main. This document is the record of its rules.

## 1. Purpose

A finished room is a recording. The endgame plays it back: the board fills in the order
it was solved, with every letter anyone typed, while a log beside it names each word as
it finishes and stops on the few moments worth a sentence. People on the call watch one
thing and point at it.

It replaces the Analysis panel on every surface: the stat trio, the legend, the momentum
ribbon, the titles list and the web-only ribbon replay.

## 2. Rulings (2026-12-10)

Owner rulings. Recorded, not reopened.

1. Nothing in today's post-game is held dear. Content is designed first; phone and
   desktop layouts follow from it.
2. Replay is the centre. Not "the Line" (one serif sentence as the screen), not "the
   Poster" as the main thing. No ranking of people anywhere.
3. On a completed game the replay may show what people typed, wrong letters included, to
   room members only. This reverses REPLAY.md's "it will not ship letters".
4. The main surface is the play-by-play with pacing driven by content (the prototype's
   "Play-by-play+"). The per-word instant replay is in as a detail opened from a word,
   not as the main thing.
5. Titles are out of this build. They may return later, recomputed, possibly derived from
   the picks. The analysis bundle keeps its `titles` field.

Orchestrator defaults. Each stands until the owner strikes it.

6. Moments are picked by the game's own rhythm: eight slots, one pick each or none, seven
   at most (section 5). Three changes to the prototype's rule: the holdout's consequence
   counts only words through the replaced square; the run ranks by size before
   consequence; a sentence about a wrong letter never names who typed it (section 6).
   Captions are set in the interface face.
7. Picks are computed on the server by a pure engine function pinned by vectors. Clients
   never derive them. The wire carries kinds, counts, squares, clues, user ids and times,
   never prose; clients compose sentences from the copy catalog.
8. Pacing is a client rule (section 7), because a hold depends on the rendered sentence's
   length and copy will be translated.
9. Keystrokes with letters travel on a new route, members only, completed games only,
   apart from `GET /games/{id}/analysis` (section 12). No share path reads it.
10. From the prototype's other variants the play takes stepping between picks, tap to
    skip and hold to pause, and picked squares marked on the finished board. Not taken: a
    separate short cut of only the picks, and tapping a name to see that person's
    squares.
11. Abandoned games get no endgame in this build. Reactions are not recorded and are not
    a signal. A solo game gets the same play with whatever slots fill.
12. Every number is provisional. The tuning pass on real finished games is a gate before
    the picker's vectors are written (section 15).

## 3. The content

**The play.** The board and a log. The log has one row for each keystroke that finished
a word, one row for each pick, and a last row for the finished board. Pressing play runs
the log past a fixed line; the board shows the moment under the line. A word row passes
quickly with its letters landing in typing order. A pick row stops under the line, the
board plays what happened around it at the speed it happened with the pick's squares
lit, and the row stays as long as its sentence takes to read. Play is on demand, never
automatic (R6, rule 13). At rest the log sits on its last row and the board is finished.

**The picks.** At most seven sentences, each a counted fact about this game with the
squares it was counted from (rule 2). They are the only prose in the endgame.

**The word detail.** Opened from a word, on the board or in the log. That word alone
replays with every try, wrong letters and erasures included, over a strip that keeps
each square's earlier tries. One press returns to the log where it was left.

**Deliberately absent.** Any ranking or comparison of people (R1). Titles. The stat
trio, the legend and its isolation, the momentum ribbon and its captions. A scrubber
separate from the log. A speed control. A short cut of only the picks. A line that
explains how to read the screen. Anything on a share path: the card and `/s/{token}`
are unchanged and never carry a letter (R8).

**Solo.** The same screen. No clash can occur with one person, and titles are already
off. The opening and the finish always fill; the prototype's solo room fills those two
and nothing else, and the play is still the grid arriving in order.

**When no middle slot fills.** The play runs with the opening and the finish and every
word row. That is a complete play; nothing is shown in place of the missing picks
(RETHINK section 5: say nothing when there is nothing to say).

**When the route gives nothing.** An older server, a failed fetch, or a game with no
keystrokes: the finished board at rest with the room's bar, no play control and no
notice. The word detail is unavailable.

**Abandoned.** Unchanged from today: one quiet line, no endgame, the route answers 404
(section 12).

**A live finish.** The bloom plays on an uncovered board, as today. The log appears in
the bay, at rest, once it settles. Nothing opens over the board (rule 6).

**An old room.** Opens at rest on the finished board. No bloom, nothing to dismiss
(rule 11).

## 4. Terms

The picker and the play read one log. These words are used exactly.

- **Keystroke.** One `cell_events` row: a letter (or rebus string) written to a square,
  or an erasure (`value` null). Keystrokes are in `seq` order and numbered from 0.
- **Solve clock.** A keystroke's time is its active time (D29: `collapseIdle` over the
  cell events) minus the first keystroke's active time. The first keystroke is at 0;
  `duration` is the last keystroke's time. This is the D29 axis with a different zero
  from the analysis bundle, whose zero is the first correct letter. The endgame never
  mixes the two. The engine works in integer milliseconds; seconds appear only on the
  wire, as `ms / 1000`, unrounded. Every time in a sentence is on this clock. Playback
  has its own clock, in play seconds (section 7.2).
- **Correct.** A keystroke with a letter that passes the engine comparator for its
  square.
- **Standing letter.** A square's latest keystroke at a given moment, unless that was
  an erasure.
- **Placement.** The keystroke that is a square's first correct entry: the solve trace
  (`solveTrace`). One per square. Its author is the square's **owner**.
- **Word.** A clue's squares. A word is **complete** when every square's standing letter
  is correct. Its **start** is the first keystroke that wrote a letter into any of its
  squares. Its **fall** is the last keystroke at which it went from not complete to
  complete. In a completed game every word has exactly one fall.
- **A square's word.** The across word through the square, or the down word if no
  across word crosses it. Sentences place a square "in" this word.
- **A check or a vote on the solve clock.** It sits at the time of the latest keystroke
  before it in `seq` order, plus the wall time since that keystroke, and never past the
  next keystroke's time.
- **The window.** The WINDOW after a pick, both ends included, in which its consequence
  is counted.

## 5. The picking rule

Three ideas, from the prototype.

1. Notable means unusual for this game. The log gives the game's own baselines, and a
   candidate qualifies by how many times its baseline it is, above a small absolute
   floor so a quiet game does not manufacture drama.
2. A moment has a consequence, and the consequence is a count: what went in after a
   silence broke, how long written-over squares stayed wrong. A candidate with one ranks
   above a candidate without.
3. The cut has a shape, not a ranking. Eight slots; each takes its best candidate or
   stays empty.

Every number named in capitals is in section 11.

### 5.1 Baselines

`q(list, p)` is the nearest-rank mark of an ascending list of `n` values:
`list[min(n - 1, floor(n * p))]`, and 0 for an empty list.

| Baseline            | Definition                                                                                                                                               |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `gaps`              | the time between each pair of consecutive keystrokes                                                                                                     |
| `placementGaps`     | the time between each pair of consecutive placements                                                                                                     |
| `usualWindow`       | for every placement, the count of that person's placements in the RUN_WINDOW starting at it, itself included; `q(0.5)` over all placements by all people |
| `wrongStand`        | for every wrong letter written, the time until the next keystroke in that square; `q(0.5)`                                                               |
| `wordOpen`          | for every word, its fall time minus its start time; `q(0.5)`                                                                                             |
| `writesPerSquare`   | letters written, divided by squares that had at least one letter written                                                                                 |
| the usual gap for g | `q(0.9)` over `gaps` (or `placementGaps`) with one occurrence of g removed, so one long silence in a short log is not its own baseline                   |

A candidate measured against a baseline of 0 does not qualify.

### 5.2 Slots and candidates

Each candidate has a time `at` (when it landed), a start `from` (equal to `at` for an
instant), its squares (the first is the one to look at), a **standout** number used for
ranking, and a consequence that is either stated or absent. A candidate that needs a
square's word is not generated for a square in no word.

**Opening** (always fills). The first placement. Its second sentence names the first
word: the first keystroke at which any word became complete, whether or not it stayed
complete, and who typed it.

**Stall, and what ended it.** Two kinds.

- `silence`: two consecutive keystrokes at least GAP_FLOOR apart. `from` is the first,
  `at` is the second, which is the breaking keystroke. Standout: the gap over the usual
  gap in `gaps`.
- `no-placement`: two consecutive placements at least GAP_FLOOR apart with at least
  DROUGHT_MIN_LETTERS letters written between them. Standout: the gap over the usual
  gap in `placementGaps`.
- Both qualify at a standout of GAP_RATIO or more. Consequence: the placements in the
  window after `at`, the breaking keystroke excluded; stated from CONSEQUENCE_MIN.
- A sitting seam is zero on the solve clock, so it is never a stall.

**What held out, and what released it.** Two kinds.

- `wrong-letter`: a keystroke lands on a square whose standing letter is wrong and has
  stood at least WRONG_FLOOR. `from` is when the wrong letter was typed, `at` is the
  keystroke that replaced or erased it. Standout: the time it stood over `wrongStand`;
  qualifies at WRONG_RATIO. Consequence: the words through that square that fall within
  the window; stated from HOLDOUT_WORDS_MIN. At most two words cross a square.
- `word-open`: only the one word with the longest time between its start and its fall
  (the earliest fall wins a tie), and only if that time is at least WORD_OPEN_FLOOR.
  `from` is the start, `at` is the fall, the squares are the word's. Standout: that time
  over `wordOpen`; qualifies at WORD_OPEN_RATIO. Consequence: the letters written into
  its squares over the whole game; stated from WORD_OPEN_TYPED times its length.

**Clash** (needs two people). Four kinds.

- `written-over`: a keystroke writes over a finished square when the standing letter is
  correct, the keystroke leaves the square not correct (a wrong letter or an erasure),
  and its author is not the square's owner. One go is a run of such keystrokes by one
  person, each within OVERWRITE_JOIN of the one before; another person's such keystroke
  ends it. A go of OVERWRITE_MIN or more is a candidate and always qualifies. `from` and
  `at` are its first and last keystroke. Standout: its keystroke count. If every square
  in it has one owner, that owner is carried. Consequence: the time from `at` until
  every square in the go stands correct again; stated from RESTORE_FLOOR.
- `traded`: per square, the longest stretch of consecutive letters that alternates
  between the same two people. Its switches are its letters minus one. A candidate from
  TRADE_MIN switches. Standout: switches over `writesPerSquare`; qualifies at
  REWRITE_RATIO. No consequence.
- `rewritten`: only the one square with the most letters written (the square touched
  first wins a tie), from REWRITE_MIN letters, written by at least two people. Standout:
  its letters over `writesPerSquare`; qualifies at REWRITE_RATIO. No consequence.
- `same-moment`: a letter written to a square whose standing letter was written by
  someone else no more than SAME_MOMENT before. Once per square. Always qualifies.
  Standout: 1. No consequence.

**Run.** `run`: for each person, take the RUN_WINDOW holding the most of their
placements (the earliest wins a tie). If it holds RUN_FLOOR or more it is a candidate;
remove its placements and repeat, so two runs never share a square. `from` and `at` are
its first and last placement, its squares are in placement order. Standout: its count
over `usualWindow`; qualifies at RUN_RATIO. Consequence: the words whose fall is one of
the run's placements; any count is stated.

**Decision.** Two kinds, both always qualify.

- `check`: each accepted room check. Its squares are those whose standing letter was
  wrong when it ran. Its vote is the passing vote that closed at the `seq` just before
  it; a check older than check votes has none. Standout: 1 plus the marked count.
  Consequence: the time from the check until every marked square stands correct.
- `vote`: each vote that failed or was cancelled. `from` is when it opened, `at` when it
  closed. No squares. Standout: 0. No consequence.
- Approvals are 1 (the proposer) plus the approving ballots; the electorate is the
  frozen list's length (PROTOCOL.md section 10).

**The break between sittings.** `break`: each sitting seam (a wall-clock gap of
`SITTING_GAP_MS` or more between consecutive keystrokes). `at` is the seam's time on the
solve clock, its square is the first keystroke of the new sitting, and its sitting number
counts from 2. Always qualifies. Standout: the wall-clock gap. Consequence: the
placements in the window after the seam, the sitting's first keystroke excluded; stated
from CONSEQUENCE_MIN.

**Finish** (always fills). The last keystroke, which completed the board, with every
word through its square. All of them fell on it.

### 5.3 Ranking, the cap, the order

Within a slot, among candidates that qualify, the pick is the first by:

1. a stated consequence before none;
2. the larger standout;
3. the earlier `at`;
4. the kind listed first in 5.2;
5. the lower first square.

The run slot ranks differently: the larger count, then more words finished, then the
earlier `at`, then the lower first square.

MAX_PICKS is 7 and there are eight slots. When all eight fill, one middle pick is
dropped: the first without a stated consequence in the order decision, clash, run,
holdout, stall, break, and if all six state one, the first in that order. The opening
and the finish are never dropped.

Picks are returned in time order, ties in slot order (opening, stall, holdout, clash,
run, decision, break, finish).

### 5.4 Where this departs from the prototype

Decided on 2026-12-10 (ruling 6):

- The holdout counted every word that fell in the window. It counts only words through
  the replaced square. The prototype stated that consequence from 2 words; with at most
  two crossing words the floor becomes HOLDOUT_WORDS_MIN, 1.
- The run ranked consequence first, so a 6-square run that finished 1 word beat a
  9-square run that finished none. Size ranks first.
- The wrong-letter sentence named who typed the letter. It no longer does.

Resolved while writing this, each because the prototype was ambiguous or inconsistent:

- The cap dropped the middle pick with the smallest standout, comparing numbers with
  different units across slots (a multiple of a baseline, a count of squares, seconds of
  wall clock). The fixed order in 5.3 replaces that comparison and follows what it did
  in practice.
- The break counted the new sitting's first keystroke in its own consequence; the stall
  excluded its breaking keystroke. Both exclude it.
- A written-over square restored before the go ended was measured as wrong until its
  next correct keystroke or the end of the game. It is measured from the board: the time
  until every square in the go stands correct.
- A check found its vote by closing time within 2 seconds, and checks and votes found
  their place on the clock by wall time. Both use `seq`.
- A word's fall counted as part of a run if its keystroke was in one of the run's
  squares. It must be one of the run's placements.
- When the last keystroke finished two words, which one was "the last word" depended on
  map order. The finish names every word through the last square.
- A solo check read "1 of 1 approved". An electorate of one takes the plain check
  sentence (rule 9).
- Ties in ranking were left to sort stability. Steps 4 and 5 of 5.3 make the order
  total.

## 6. Captions

### 6.1 Voice

From RETHINK section 5, held by the catalog's lint where a rule is mechanical.

- A sentence is a subject, a count, a noun. "Bo wrote over 3 finished squares."
- Counts are digits. Times are clock digits: `M:SS` under an hour, `H:MM:SS` from an
  hour, floored, never under `0:01` for a span.
- No causes and no judgement words: never stuck, helped, carried, saved, because,
  thanks to, great, nice. No percentages. No exclamation marks.
- People are named by display name, each name with its colour dot. A person with no
  name in the roster is `analysis.unknownSolver`. The viewer is named like everyone
  else, so the sentence is the same on every screen and can be read aloud on a call
  (open question 1).
- A name is an argument in a whole sentence and never takes a possessive
  (copy-catalog.md section 8).
- A clue is cited by `solve.clueName` ("17 Across"), passed as `{label}`.
- **A sentence about a wrong letter never names who typed it.** It may name who replaced
  it. This covers the wrong-letter sentence and a check's marked squares. The board
  still draws a wrong try as a ring in the typist's colour, and the route still carries
  who typed what: the rule is about sentences, not about the data.
- Captions are set in the interface face, medium weight: 17 px in a phone's log, 19 px
  in the desktop rail. No serif treatment.

### 6.2 Structure

A caption is one to three sentences. Each sentence is one catalog message, whole, with
its arguments. The client renders them in order as one paragraph, joined by a catalog
key so a language that sets no space between sentences can say so. The wire sends a
consequence as a number or null, and the client states it exactly when it is not null;
no client applies a threshold.

### 6.3 The sentences

Draft keys under `endgame.pick`. Wording is the prototype's, changed only where a ruling
or the catalog forced it (6.4). `{count}` is the plural argument wherever it appears;
`{window}` is the window as clock digits from the wire's `windowSeconds`.

| Kind           | Key                            | Text                                                                                  |
| -------------- | ------------------------------ | ------------------------------------------------------------------------------------- |
| `first-square` | `opening.square`               | {name} placed the first square in {label}.                                            |
|                | `opening.word`                 | {name} finished the first word, {label}, at {time}.                                   |
| `silence`      | `silence.gap`                  | Nobody typed for {time}.                                                              |
|                | `silence.next`                 | {name} typed next in {label}.                                                         |
|                | `silence.nextFollowed`         | {name} typed next in {label}, and {count} squares went in within {window}.            |
|                | `silence.erased`               | {name} erased a letter next in {label}.                                               |
|                | `silence.erasedFollowed`       | {name} erased a letter next in {label}, and {count} squares went in within {window}.  |
| `no-placement` | `noPlacement.gap`              | No square was placed for {time}, across {count} letters typed.                        |
|                | `noPlacement.next`             | {name} placed the next in {label}.                                                    |
|                | `noPlacement.nextFollowed`     | {name} placed the next in {label}, and {count} squares went in within {window}.       |
| `wrong-letter` | `wrongLetter.stood`            | A wrong letter stood in {label} for {time}.                                           |
|                | `wrongLetter.replaced`         | {name} replaced it.                                                                   |
|                | `wrongLetter.replacedFinished` | {name} replaced it, and {count} words through that square finished within {window}.   |
|                | `wrongLetter.erased`           | {name} erased it.                                                                     |
|                | `wrongLetter.erasedFinished`   | {name} erased it, and {count} words through that square finished within {window}.     |
| `word-open`    | `wordOpen.stood`               | {label} stood {time} between its first letter and its last.                           |
|                | `wordOpen.typed`               | {count} letters were typed into it.                                                   |
| `written-over` | `writtenOver.squares`          | {name} wrote over {count} finished squares.                                           |
|                | `writtenOver.squaresOf`        | {name} wrote over {count} finished squares that {owner} placed.                       |
|                | `writtenOver.wrongFor`         | They stayed wrong for {time}.                                                         |
| `traded`       | `traded`                       | {first} and {second} wrote over each other {count} times in 1 square in {label}.      |
| `rewritten`    | `rewritten`                    | 1 square in {label} was written {count} times.                                        |
| `same-moment`  | `sameMoment.apart`             | {first} and {second} wrote the same square in {label} {count} seconds apart.          |
|                | `sameMoment.under1`            | {first} and {second} wrote the same square in {label} less than 1 second apart.       |
| `run`          | `run.placed`                   | {name} placed {count} squares in {time}.                                              |
|                | `run.finished`                 | That finished {count} words.                                                          |
| `check`        | `check.called`                 | {name} called a check vote at {time}.                                                 |
|                | `check.tally`                  | {approvals} of {electorate} approved.                                                 |
|                | `check.plain`                  | The puzzle was checked at {time}.                                                     |
|                | `check.marked`                 | {count} squares were marked, and all were replaced within {time}.                     |
| `vote`         | `vote.failed`                  | It failed.                                                                            |
|                | `vote.cancelled`               | It was cancelled.                                                                     |
| `break`        | `break.stopped`                | The room stopped for {time}.                                                          |
|                | `break.first`                  | {name} typed first in sitting {sitting}.                                              |
|                | `break.firstFollowed`          | {name} typed first in sitting {sitting}, and {count} squares went in within {window}. |
| `last-square`  | `finish.one`                   | {name} placed the last square at {time}, finishing {label}.                           |
|                | `finish.two`                   | {name} placed the last square at {time}, finishing {first} and {second}.              |

How a caption is assembled:

- `first-square`: `opening.square`, then `opening.word` when a first word exists.
- `silence`: `gap`, then one of the four `next` or `erased` forms by whether the
  breaking keystroke was an erasure and whether `followed` is stated. `no-placement` the
  same with its two forms.
- `wrong-letter`: `stood`, then one of four by `erased` and whether `wordsFinished` is
  above 0.
- `word-open`: `stood`, then `typed` when stated.
- `written-over`: `squaresOf` when one owner is carried, else `squares`; then `wrongFor`
  when stated.
- `run`: `placed`, then `finished` when `wordsFinished` is above 0.
- `check`: `called` and `tally` when it has a vote with an electorate of 2 or more, else
  `plain`; then `marked`.
- `vote`: `check.called`, `check.tally`, then `failed` or `cancelled`.
- `break`: `stopped`, then one of the two `first` forms.
- `last-square`: `two` when two words cross the last square, else `one`.

Every `{count}` is an ICU plural with whole-sentence branches (`one {# square went in}`
and so on), also where English never meets the singular (a run is at least RUN_FLOOR), so
a translation has every category. `check.marked` reads "1 square was marked, and it was
replaced within {time}." in its `one` branch.

The surface's `banned` list carries the voice: stuck, helped, carried, saved, because,
fastest, slowest, rank, cell, slot.

### 6.4 What the catalog supports, and what it does not

It supports what this needs: named arguments, one plural or one select per message with
whole-sentence branches, a zero or special case as its own key, clock digits passed in
as a string, and a message split at its name arguments so each name can carry its dot
(the rich-text pattern, copy-catalog.md section 8).

Three limits shaped the table above.

- **One plural per message.** Three of the prototype's sentences held two counts. Each
  now holds one: the run's words finished became a second sentence; "typed into its 5
  squares" became "typed into it"; "written 6 times, by 3 people" lost the people, whom
  the board shows by colour. If the owner wants two counts in one sentence, the catalog
  needs a second plural: a lint change and three emitters, the hard one being Android,
  whose plurals resource selects on one quantity.
- **No plural with a select.** Saying "You" to the viewer with correct agreement in
  other languages would need both, or a second set of keys for every sentence with a
  person as subject. Naming the viewer avoids it.
- **No possessive on a name.** "3 of Ada's finished squares" became "3 finished squares
  that Ada placed".

Not needed now, needed with translations: a reading rate for scripts that set no spaces
between words (section 7.2 counts spaces), and a locale-aware duration.

## 7. The play

### 7.1 Rows

One **word row** for each keystroke that is a fall, carrying every word that fell on it
(one or two). One **pick row** for each pick. One **end row** at `duration`. Rows are in
time order; at one instant a word row comes before a pick row, and pick rows keep the
order of `picks`. Word rows are sent on the wire (section 12).

### 7.2 Pacing

Play runs on its own clock, in play seconds. Its length falls out of the log. The
board's position is a count of keystrokes landed; the readout in the log's head shows
the solve-clock time of that position, interpolated between keystrokes. "Real time"
below means the solve clock.

Each pick has a **zone** of real time before it, `[zoneFrom, at]`:

- `silence`: `zoneFrom = at`. The silence is not played; the quiet rule below runs the
  clock through it.
- `run` and `written-over`, which are a stretch of typing: `zoneFrom = from - 1`.
- every other kind: `zoneFrom = at - LEAD`.
- then clamped so zones never overlap: no earlier than the previous pick's `at`, no
  earlier than 0, no later than `at`.

Each row covers the real time since the row before it (since 0 for the first). That
interval splits into an approach and a zone part at the `zoneFrom` of the next pick at
or after the row, which for a pick row is its own. After the last pick there are no
zones.

1. **Approach.** Its keystrokes land evenly, in order, over WORD_DWELL. If two
   consecutive marks in it (the previous row's time, each keystroke, and the row's own
   time when it has no zone part) are QUIET or more apart, it takes the longer of WORD_DWELL
   and QUIET_RUN instead: the clock runs through a silence. A row with no zone and
   nothing to land takes 0.6 of WORD_DWELL. A row wholly inside a zone has no approach.
2. **Zone part.** Cut at its keystrokes. A piece no longer than DEAD_AIR plays at the
   speed it happened. A longer piece is dead air and plays in QUIET_RUN, or its own
   length if shorter. If the live pieces of one zone, over all the rows in it, total
   more than ZONE_CAP, they all scale by ZONE_CAP over that total.
3. **Arrival.** A word row and the end row arrive under the line after their zone part
   has played. A pick row arrives after its approach, plays its zone part while it sits
   under the line, and then holds.
4. **Hold.** A pick stays under the line, counted from its arrival, for the longest of:
   its zone part plus TAIL, MIN_HOLD, and the words in its rendered caption over
   READ_RATE. Words are the caption's runs of non-space characters.
5. **Lit squares.** A pick's squares are lit from the first second of its zone, through
   the rows that pass inside it, until its hold ends. A pick with an empty zone is lit
   from its arrival, and its own keystroke lands as it arrives.

The log travels with play: between a row's start and its arrival the line moves from the
previous row to this one in proportion to time, through a critically damped follow of
FOLLOW seconds, so a change of speed is a glide. The line itself never moves; it sits at
60 percent of the log's height.

When play reaches the end row it stops and the screen is at rest.

**Tests and a shared vector.** Each platform tests the rule. A shared vector is worth
having and is recommended: `vectors/endgame/schedule.json`, with the rows, the keystroke
times, the picks' kind, `at` and `from`, and each caption's word count as inputs, and
each row's start, arrival and departure and the total as outputs. Word counts as inputs
keep copy and locale out of it. The reason is the call: three people pressing play
together should see the same play, and "plays in 0:48" should read the same on a phone
and a laptop. `vectors/live-activity/clock-schedule.json` is the precedent for a client
schedule pinned by a vector. The follow, fades and flashes stay per platform. Web writes
the reference and the vector in Wave 18.3; it gates iOS and Android, not web.

### 7.3 Controls

- **Play and pause.** One button in the log's head; Space on a keyboard. Play starts
  from where the log sits, and from the top when the log is on the end row.
- **Scrolling the log** takes over at once and pauses play. The board follows the
  scroll: keystrokes land as rows pass the line, with no fade while the finger drives.
  When scrolling settles on a row, its squares light. The log snaps to rows.
- **A row's time** brings that row under the line. Down and Up (or J and K) move one
  row and land at once.
- **Stepping between picks.** Next and previous pick: Right and Left on a keyboard, two
  buttons beside play, and a horizontal swipe on the log. Stepping pauses play, sets the
  board to the pick's moment and lights its squares. A button or a swipe travels there
  in GLIDE; a key lands at once. A held button repeats. The steps form a ring through
  the end row: next from the last pick is the end row, and next from the end row is the
  first pick.
- **During play, the board is the screen.** A tap on the board (under 250 ms, under
  10 pt of travel) moves on: it ends the hold under the line, or between holds jumps to
  the next pick's arrival. Pressing and holding pauses for as long as the press lasts.
- **At rest or paused, the board is the index.** A tap on a square opens its word's
  detail: the across word first, the same square again for the down word, the solve
  screen's convention.
- **A word in a word row** opens its detail at any time. Enter opens the word under the
  line, or the word a pick under the line belongs to.
- **Hover** (a mouse, not during play) lights a row's squares.
- **At rest**, every square in a pick carries a small ink dot (section 8), so the
  finished board shows where the picks are. The dots are present only at rest.

The log's head shows the play button, the clock at the playhead, one line under it
("plays in 0:48" at rest, "0:31 left" during play) and the count of squares in place
over the total.

### 7.4 Reduced motion

With Reduce Motion on, nothing advances by itself and nothing travels. The bay shows the
picks as a plain list, each a time and its sentence, ending with the finished board. In
place of play there are the next and previous steps. Choosing a pick sets the board to
its moment with a short cross-fade and lights its squares. A word opens from the board.
The word detail shows the word lit with every try in its strip and does not sweep.

### 7.5 Screen readers

- After the board, the first thing reached is the picks, as a list in time order. Each
  item reads its time and its sentence. Activating one sets the board to that moment.
- The board is an image whose label reads the moment: the time, and how many squares of
  the total are in place.
- A word in a word row is a button: the clue's name, who finished it, "Open word
  detail".
- Play is available and labelled. While it runs nothing is announced; stepping announces
  the pick's sentence politely.
- The word detail is a region named for its clue. Its strip reads as one line of counts
  (letters typed, squares, people) and never names who typed a wrong letter.
- Targets are 44 pt. Larger text wraps a sentence and lets the log scroll; the board
  does not shrink.

## 8. The stage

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
  nothing borrows red (R12).
- A square that changes fades over 140 ms, ease-out. Under a finger it does not fade.
- **The flash.** In forward play, when a keystroke erases a letter or lands on another
  person's letter, the actor's colour covers the square at 0.9 and fades out over
  300 ms. It is skipped when more than three keystrokes land in one frame, and on a
  scrub or a jump.
- Black squares keep their full weight under the veil.
- The rest state is the finished board in the same crisp tint, with the pick dots. The
  blurred settled field (R5) and the completion bloom are outside this spec: the bloom
  is untouched, and whether the blur survives at rest is open question 4.
- The board and the word strip are excluded from session capture, as the solve board is.

## 9. The word detail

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
- **Its picks.** The picks that belong to the word: a pick that names this word (its
  `clue`, one of its `clues`, or its first word), or a pick of one or two squares whose
  first square is in it. A run, a go of written-over squares, a check and a vote belong
  to no word. A phone shows the first; the desktop rail shows them all. The prototype
  also listed candidates that were not picked; clients do not have them, so the detail
  does not.
- **Controls.** Back to the log (a button; Escape). Replay, which reads "Again" while it
  runs. Down and Up move to the next and previous word, in the order the log meets
  them.
- **Closing.** The board returns to the log's moment. Play resumes if it was running
  when the detail opened.

## 10. Layouts

As the prototype has them. Arrangement is each platform's own; the web is not the visual
spec for iOS or Android. Two rules hold everywhere: the board never moves, shrinks or is
covered (rules 6 and 7), and the record lives in the space the keyboard left.

**Phone** (drawn at 390 by 844). Three bands. The room's bar: the room's name over the
date, the people as overlapping discs, the active time (with the sitting count from 2,
R7). The board, full width, where it stood while solving. The bay below it, to the
bottom safe area: the log's head, then the log. The word detail takes the bay.

**Desktop.** The bar across the top: name, puzzle title and date, discs, time. The
board on the left, centred, as large as the space allows. A rail on the right, 432 px,
on the panel ground behind a hairline: the log's head, then the log. The word detail
takes the rail.

**A row.** Three columns: the time in tabular digits, the content, a trailing mark. At
least 44 pt tall. The row under the line is in full ink; the rest are muted.

- A word row: the time; for each word, its clue tag (`solve.clueTag`) and its letters as
  small chips, each tinted by its square's owner; the finisher's disc at the end.
- A pick row: the time and the sentence.
- The end row: the time and "Finished board".

The line is two short ticks at the log's edges, 60 percent of the way down.

## 11. Provisional numbers

One table. Every value is the prototype's default and is provisional. The picker rows
freeze at the tuning gate (section 15) and become named engine constants cited by
vectors. The play rows are tuned in device review and become named client constants
cited by the schedule vector.

| Part   | Name                | Value               | Meaning                                                               |
| ------ | ------------------- | ------------------- | --------------------------------------------------------------------- |
| picker | GAP_FLOOR           | 45 s                | a silence or a stretch with no placement is a candidate from here     |
| picker | GAP_RATIO           | 5                   | times the usual gap (`q(0.9)` of the others)                          |
| picker | DROUGHT_MIN_LETTERS | 5                   | letters typed inside a stretch with no placement                      |
| picker | WRONG_FLOOR         | 60 s                | a wrong letter is a candidate once it has stood this long             |
| picker | WRONG_RATIO         | 3                   | times `wrongStand`                                                    |
| picker | WORD_OPEN_FLOOR     | 120 s               | the longest-open word is a candidate from here                        |
| picker | WORD_OPEN_RATIO     | 2.5                 | times `wordOpen`                                                      |
| picker | WORD_OPEN_TYPED     | 2                   | letters typed per square for the consequence to be stated             |
| picker | OVERWRITE_MIN       | 2                   | squares written over in one go                                        |
| picker | OVERWRITE_JOIN      | 20 s                | the most between two keystrokes of one go                             |
| picker | RESTORE_FLOOR       | 20 s                | the time wrong is stated from here                                    |
| picker | TRADE_MIN           | 3                   | switches between two people in one square                             |
| picker | REWRITE_MIN         | 4                   | letters written to one square                                         |
| picker | REWRITE_RATIO       | 2.5                 | times `writesPerSquare`, for `traded` and `rewritten`                 |
| picker | SAME_MOMENT         | 2 s                 | two people, one square                                                |
| picker | RUN_WINDOW          | 30 s                | `BURST_WINDOW_MS`, already an engine constant                         |
| picker | RUN_FLOOR           | 6                   | placements by one person in the window                                |
| picker | RUN_RATIO           | 2                   | times `usualWindow`                                                   |
| picker | WINDOW              | 60 s                | the consequence window                                                |
| picker | CONSEQUENCE_MIN     | 3                   | placements for a stall's or a break's consequence to be stated        |
| picker | HOLDOUT_WORDS_MIN   | 1                   | crossing words for the wrong letter's consequence to be stated        |
| picker | MAX_PICKS           | 7                   | the cap                                                               |
| play   | WORD_DWELL          | 0.4 s               | a word row's approach                                                 |
| play   | READ_RATE           | 3                   | words a second                                                        |
| play   | MIN_HOLD            | 1.8 s               | the shortest hold                                                     |
| play   | TAIL                | 0.5 s               | a hold lasts at least this long after its zone has played             |
| play   | LEAD                | 2.5 s               | real time played before an instant pick                               |
| play   | ZONE_CAP            | 4 s                 | the most live play one zone takes before it speeds up                 |
| play   | DEAD_AIR            | 3 s                 | a gap inside a zone longer than this is run through                   |
| play   | QUIET_RUN           | 1 s                 | the play time a silence or dead air takes                             |
| play   | QUIET               | 120 s               | a gap outside a zone that counts as a silence (`STALL_FLOOR_SECONDS`) |
| play   | FOLLOW              | 0.22 s              | the log's follow time                                                 |
| play   | GLIDE               | 320 ms              | travel to a stepped pick                                              |
| play   | STEP_REPEAT         | 400 ms, then 240 ms | a held step button repeats after the first, then at the second        |
| detail | WORD_STEP           | 300 ms              | between keystrokes in a word's replay                                 |
| detail | WORD_PAUSE          | 520 ms              | added after a keystroke followed by WORD_GAP                          |
| detail | WORD_GAP            | 60 s                | the real gap that earns the pause                                     |

## 12. The wire (proposed)

One new route. `PROTOCOL.md` and `vectors/` change in the waves that implement it, not
here.

```
GET /games/{id}/endgame          member, completed game only
->
{
  "durationSeconds": 1670.2,
  "windowSeconds": 60,
  "events": [
    { "cell": 34, "userId": "…", "value": "S", "atSeconds": 0, "correct": true, "first": true },
    { "cell": 35, "userId": "…", "value": "Q", "atSeconds": 1.4, "correct": false, "first": false },
    { "cell": 35, "userId": "…", "value": null, "atSeconds": 3.1, "correct": false, "first": false }
  ],
  "rows": [
    { "event": 41, "clues": [{ "number": 17, "direction": "across" }] }
  ],
  "picks": [
    {
      "slot": "stall", "kind": "silence",
      "atSeconds": 812.4, "fromSeconds": 418.0, "cells": [112],
      "gapSeconds": 394.4, "userId": "…", "erased": false,
      "clue": { "number": 30, "direction": "across" }, "followed": 4
    }
  ]
}
```

- **`events`**: every keystroke, in `seq` order. An event's index in the array is its
  identity. `value` is what was typed, or null for an erasure. `atSeconds` is the solve
  clock. `correct` and `first` are the terms of section 4. A square's owner is the
  `userId` of its `first` event. No names: the client holds the roster from the game
  view, and a `userId` it cannot resolve reads as `analysis.unknownSolver`.
- **`rows`**: the word rows. `event` is the index of a keystroke that was a fall;
  `clues` are the words that fell on it, across before down. Ascending by `event`.
  **Rows are sent, not derived.** A fall is "the last time the word became complete and
  stayed complete", which is the kind of rule three clients get subtly different, and a
  client that derived it would also need the comparator.
- **`picks`**: at most seven, in time order. Every pick has `slot`, `kind`,
  `atSeconds`, `fromSeconds` and `cells` (the squares to light, the first being the one
  to look at; empty for a vote). A client MUST ignore a pick whose `kind` it does not
  know, which is how the picker grows without client lockstep. The consequence fields
  are `followed`, `wrongSeconds`, `typed` on a `word-open`, and `wordsFinished`. One
  under its floor is sent as null (0 for `wordsFinished`).
- **`windowSeconds`**: the consequence window, so no sentence hardcodes a tuned number.
- **`durationSeconds`**: the last keystroke's time. The headline time stays the frozen
  `activeSolveSeconds` (R7).

Fields by kind, beyond the common five:

| `kind`         | Fields                                                                                            |
| -------------- | ------------------------------------------------------------------------------------------------- |
| `first-square` | `userId`, `clue`, `firstWord: { userId, clue, atSeconds } \| null`                                |
| `silence`      | `gapSeconds`, `userId` (typed next), `erased`, `clue`, `followed`                                 |
| `no-placement` | `gapSeconds`, `typed`, `userId` (placed next), `clue`, `followed`                                 |
| `wrong-letter` | `stoodSeconds`, `userId` (who replaced it, never who typed it), `erased`, `clue`, `wordsFinished` |
| `word-open`    | `clue`, `openSeconds`, `typed`                                                                    |
| `written-over` | `userId`, `count`, `ownerId \| null`, `wrongSeconds`                                              |
| `traded`       | `userIds` (two), `count`, `clue`                                                                  |
| `rewritten`    | `count`, `clue`                                                                                   |
| `same-moment`  | `userIds` (two, the earlier first), `apartSeconds` (whole seconds, 0 to 2), `clue`                |
| `run`          | `userId`, `count`, `wordsFinished`                                                                |
| `check`        | `userId`, `vote: { approvals, electorate } \| null`, `marked`, `clearedSeconds`                   |
| `vote`         | `userId`, `calledSeconds`, `approvals`, `electorate`, `outcome` (`failed` or `cancelled`)         |
| `break`        | `gapSeconds` (wall clock), `userId` (typed first), `sitting`, `followed`                          |
| `last-square`  | `userId`, `clues` (one or two, across first)                                                      |

The route ships in Wave 18.1 without `picks`; the field is added in 18.2. A client MUST
tolerate its absence and play the rows alone, though no client ships before it exists.

One response, no pagination. Its size is measured on real logs at the tuning gate. If
the largest is uncomfortable, `userId` becomes an index into a list of people before any
client ships.

### 12.1 Gating

Identical to the analysis bundle's gate.

- **Completed only**, by `game_state.completed_at`. Ongoing, abandoned or never played
  is `GAME_NOT_FOUND`.
- **Members only.** A non-member is `NOT_PARTICIPANT`.
- Served with a private cache policy. A completed game is frozen (INV-4), so the API
  may cache the result in memory by game id, as it caches the bundle.

### 12.2 The INV-6 argument

This is the only payload in the system that carries typed letters after the fact, which
is why it has its own route, its own type and its own gate.

- **No solution value enters it.** Every `value` is a `cell_events` value: something a
  member typed, broadcast to the room when it was typed. The engine function takes the
  solution as an input and returns booleans computed from it. The response type has no
  field read from the solution, and `ClientPuzzle` is untouched. Nothing is stripped at
  runtime, because nothing solution-typed is ever in the object.
- **On a completed game the board is already the solution**, and every member's client
  holds it. `correct` on a past keystroke tells a member nothing the finished board does
  not.
- **Not completed, not served.** On an ongoing game the events leak progress and
  `correct` is a free check. On an abandoned game `correct` is a free check on a puzzle
  the group can start again, and stays one forever. Hence no abandoned endgame in this
  build (ruling 11): its picks would be built from correctness.
- **The analysis bundle keeps its property.** No field of `GET /games/{id}/analysis`
  can hold a letter, and the share card and `/s/{token}` read only that bundle. A
  dependency-cruiser rule forbids `apps/api/src/share` from importing the endgame read
  model, so "no share path reads it" is a build failure, not a habit.
- **The sentence rule is not a privacy boundary.** The events say who typed what, and a
  member's client draws it. Ruling 6 governs what sentences say.

Tests named for INV-6 in Wave 18.1: the route answers 404 for an ongoing and for an
abandoned game and 403 for a non-member; the response of a completed game holds no value
that is not in its `cell_events`; the boundary rule fails on a fixture that imports the
read model from the share module.

## 13. Where it lives

**Engine** (`packages/engine`, imports nothing, INV-9; vectors first):

```
playLog(events, solution, words)        -> { durationSeconds, events, rows }
pickMoments(log, words, checks, votes)  -> picks
```

`words` is the clue list as data (`{ number, direction, cells }`), as `titleStats` takes
its slots. `checks` and `votes` are rows as data with `seq` and epoch milliseconds.
`playLog` composes `collapseIdle` and `solveTrace`; it adds no second definition of a
sitting or of correctness. The engine's existing `Beat` type is the bundle's; the new
type is a pick.

**Vectors** (`vectors/endgame/`, a new family with its README):

- `play-log.json`: the solve clock's zero on the first keystroke with a wrong letter
  before the first correct one; a seam collapsing to zero; `correct` and `first`,
  including a rebus first character; a word broken and restored (one fall, the last);
  two words falling on one keystroke; an erasure.
- `picks.json`: each slot at its floor and one step under; a candidate over its ratio
  and one under; consequence present and absent; each ranking step of 5.3; the run's
  size-before-consequence order; the cap with all eight filled; a solo log (no clash); a
  log where only the opening and the finish fill; a check with a vote, with an
  electorate of one, and with none. Written only after the tuning gate.
- `schedule.json`: the client pacing rule (7.2), recommended.

**API** (`apps/api`, Archive module): a read model beside `analysis.ts`. It reads
`cell_events` under the existing grant, and `check_events` and `check_vote_events` under
a new one. The API role cannot read either today: migrations 0012 and 0014 give
`crossy_session` its grant and `crossy_api` none. Wave 18.1 adds an expand-only migration,
`GRANT SELECT ON "check_events", "check_vote_events" TO "crossy_api"`, the shape of 0005
and 0008. The session stays the single writer of both (INV-7 governs writes). The route
gates, calls the engine, and caches by game id.

**Copy** (`copy/endgame.yaml`, platforms web, ios and android; never `server`): the
sentences of 6.3 and the play's chrome. Each platform keeps one map from `kind` to keys,
exhaustive, with a test that every kind maps, as the titles do.

**Clients** (web, iOS, Android): the stage (section 8), the schedule (7.2), the controls
(7.3 to 7.5), the word detail (section 9), the layouts (section 10), and the sentence
assembly (6.3). Nothing else. A client that finds itself computing which moment matters
has left the contract.

## 14. What it replaces

| Platform    | Today                                                                                                      | After                                       |
| ----------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Web desktop | the rail's Analysis tab (stat trio, legend, ribbon with its replay transport, titles); the dock at 2200 px | the board with the play in the rail         |
| Mobile web  | a 75dvh sheet over a dimmed board; no replay                                                               | the board with the play in the bay          |
| iOS         | the glass panel that melts open over the board after the bloom; the gold Analysis pill on reopen           | the board where it was, the play in the bay |
| Android     | the Analysis door and its modal sheet                                                                      | the board where it was, the play in the bay |
| Abandoned   | one quiet line                                                                                             | unchanged                                   |
| Share       | the card and `/s/{token}`                                                                                  | unchanged                                   |

The Share card action moves from the panel's eyebrow to the room's bar. The clue list
stays reachable where each platform has it today, with the play in the Analysis panel's
place (open question 6).

**The bundle stays whole.** `GET /games/{id}/analysis` loses no field in this phase.
Shipped iOS and Android builds read `owners`, `momentum`, `moments`, `sequence`, `titles`
and `sittings` for the panel they still have. The server's card and share page read
`owners`, `titles`, `sequence`, `momentum.durationSeconds` and `sittings.count`, and web
builds its card from the same bundle. Removing a field is a later contract step, taken
once no shipped client reads it.

**Recorded rulings this supersedes**, when each platform's Wave 18.6 lands: R2 (the
Analysis tab is the post-game surface), R6's eight-second sweep on the ribbon and its
exclusion of mobile web (its "on demand, never auto-play" stands), REPLAY.md's "will not
ship letters", and R4's promise of a title for everyone, for as long as titles are out.
R5 is open question 4. R1, R7, R8, R10, R12 and R13 stand; R13's gate now covers two
routes.

## 15. Build sequence (ROADMAP Phase 18)

- **18.0** this document, the RETHINK rulings note, the roadmap entry.
- **18.1 The keystroke route.** In order: `vectors/endgame/play-log.json`, its README
  and the `PROTOCOL.md` section 12 row; the engine's `playLog`, green against it; the
  grant migration, the read model, the route with its gate tests and the
  dependency-cruiser rule. No picks yet. Unblocked now.
- **18.2 The picker.**
  - **The tuning gate.** The prototype's picker takes the changes of section 5.4 first,
    so the rule tuned is the rule that ships. Then the owner reads its audit over real
    finished games: at least 20, covering solo, two, three to five and six or more
    people, and one sitting and several. Each pick is marked keep or cut, each empty
    slot agreed or missed. The numbers in section 11 move until the owner signs the
    table. Real games stay on the owner's machine: the prototype's tool prints counts
    only and writes the audit beside the games file, and no game, name or letter enters
    the repository.
  - Then, in order: `vectors/endgame/picks.json` written from the signed table; the
    engine's `pickMoments`; the route's `picks` field and its `PROTOCOL.md` amendment.
    All three are blocked on the gate.
- **18.3 Web.** The stage, the log, the pacing, the controls and the word detail, built
  against 18.1 and a fixture `picks` array, so it starts before the gate: pacing and
  drawing depend on a pick's shape, not on a threshold. `copy/endgame.yaml` lands here,
  also before the gate. Web writes `vectors/endgame/schedule.json` from its tested
  rule. It ships after 18.2.
- **18.4 iOS** and **18.5 Android.** Blocked on 18.2 and the schedule vector to ship;
  the stage and the log can start after 18.1. Each has an owner device review, since
  the feel of the log under a thumb cannot be judged in a browser.
- **18.6 Retire.** Per platform, after its endgame ships: the Analysis panel, the
  ribbon, the legend and isolation, the titles list, the ribbon replay, their catalog
  keys and tests. `ANALYSIS.md`, `REPLAY.md` and `TITLES.md` shrink to what the bundle
  and the share card still need. The bundle is not touched.

Gates, in one place: the tuning gate before any picker vector; an INV-6 review on the
route's PR; the schedule vector before iOS and Android ship; a device review per native
platform.

## 16. Open questions for the owner

1. **"You" or the name.** RETHINK section 5 says "You" for the viewer. The prototype
   names everyone, and this spec follows it: one sentence on every screen, readable
   aloud, and no second set of keys. Strike this to get "You".
2. **Does the clash name who wrote over?** Ruling 6 keeps the typist of a wrong letter
   out of sentences. "Bo wrote over 3 finished squares that Ada placed" names Bo, who
   typed wrong letters over right ones. This spec treats writing over as an act on a
   finished square, the teasing RETHINK 2.1 wants, and keeps the name. If the rule
   should cover it, the sentence becomes "3 finished squares were written over".
3. **The cap's drop order** (5.3) and **the holdout's floor of 1 word** (5.4) are this
   spec's resolutions, not the prototype's numbers. Both go to the tuning gate.
4. **The board at rest.** The prototype rests on the crisp tint. R5 ruled a blurred
   field at rest. Default: crisp, so the board reads the same at rest and in play and
   the pick dots sit on squares with edges. This overturns R5.
5. **A keepsake that changes.** Picks are computed on read, so a later retune re-picks
   every old room, the tension rule 11 names. Persisting picks at first read needs an
   API-owned table. Default: compute on read for now.
6. **The clue list and the Share action.** Defaults in section 14. The word detail
   already shows a word's clue; the full list may not need to survive on phones.
7. **Who is a member.** A person who joins a room after it completed is a member and
   would see what was typed. The analysis bundle has the same gate today. Default: no
   change.
8. **Tap on the board during play** skips; it does not open a word (7.3). The
   prototype's play opened the word. Taking tap-to-skip from the other variant forced a
   choice.
