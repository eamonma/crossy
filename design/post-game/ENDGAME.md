---
status: normative
---

# The endgame (what is told)

Status: plan of record. Date: 2026-12-10; the middle slots built 2026-12-12. The owner
approved building it, and answered the five gating questions of section 11 on 2026-12-12.
Version 1 of the picker is built (Wave 18.4): section 5's rule with section 5.7's numbers,
`vectors/endgame/picks/` and the stored read of section 8. Two slots ship behind their own
switch, the holdout (the owner reads its real sentences first) and the decision (untested
on real checks when the rule was written; measured on one export since, 5.6). The defaults
in section 2 stand until the owner strikes them. Both routes of section 7 are in
`PROTOCOL.md` section 12.

This document and `ENDGAME-SURFACE.md` split along the design's own seam. **The server
decides what is told; a device decides how it looks and moves.** This file holds what is
told: the rulings, the terms, the picking rule, the sentences, the wire, where each
piece lives and the build order. `ENDGAME-SURFACE.md` holds the play's clock and
controls, accessibility, the stage, the word view and the layouts.

Revised 2026-12-14. The surface was redesigned on iOS on 2026-12-12 and tuned on the phone
on 2026-12-13; the web took the same design on 2026-12-13, and Android's dark build plays
its clock. The board keeps one pace and a pick's sentences ride over it as captions. What
is told, the wire and the picker are unchanged by it; sections 2, 3, 5.4, 9, 10 and 11 note
where the play differs from what this file first said.

Companions: `RETHINK.md` holds the audit and the principles this answers (its rules are
cited as "rule n", its recorded rulings as "Rn"). `SITTINGS.md` owns the active-time axis
(D29). `FIRST-CORRECT.md` owns attribution. `ANALYSIS.md`, `REPLAY.md` and `TITLES.md`
describe the post-game this replaces and stay the law for it until it retires.
`SHARE.md` is untouched.

The prototype that settled the content (`apps/web/proto/endgame/` on its own branch) is
throwaway and stays out of main. The implementation follows this document (5.5).

## 1. Purpose

A finished room is a recording. The endgame plays it back: the board fills in the order
it was solved, with every letter anyone typed, while a log beside it names each word as
it finishes and stops on the few moments worth a sentence. People on the call watch one
thing and point at it. It replaces the Analysis panel on every surface (section 9).

## 2. Rulings (2026-12-10)

**Owner rulings.** Recorded, not reopened.

1. Nothing in today's post-game is held dear. Content is designed first; phone and
   desktop layouts follow from it.
2. Replay is the centre. Not "the Line" (one serif sentence as the screen), not "the
   Poster" as the main thing. No ranking of people anywhere.
3. On a completed game the replay may show what people typed, wrong letters included, to
   room members only. This reverses REPLAY.md's "it will not ship letters".
4. The main surface is the play-by-play with pacing driven by content. The per-word
   instant replay is in as a detail opened from a word, not as the main thing.
5. Titles are out of this build. They may return later, recomputed, possibly derived from
   the picks.

**Agreed with the owner in the architecture review.** The first draft had the main seam
right and four seams wrong. Each ruling's reasoning is where it lands.

6. Two routes, split by what they carry: keystrokes, with letters, and picks, without.
   Keystrokes go only to people who were members when the game completed (section 7).
7. Where a pick's lead-in starts is content and is the server's. Every duration is the
   platform's own. There is no shared schedule (5.4, `ENDGAME-SURFACE.md` section 2).
8. The server chooses the sentences and sends each as a key with typed values. A device
   looks the key up and formats the values. Catalog keys are part of the contract
   (section 6).
9. Picks are stored once per room with the version of the rule that chose them. A
   retune never re-picks a room by itself. Vectors pin the picker's mechanics, not its
   thresholds (section 8).
10. One clock, zero at the first keystroke, for everything new (section 4).
11. A word is finished at the first keystroke that completes it, and a word row names
    nobody (section 4).
12. The new pure functions live in their own package, which only the API imports
    (section 8).
13. The play, the word detail, the opening and the finish ship first. Only the middle
    slots wait for the owner's signature (section 10).

**Owner answers to section 11, 2026-12-12.** Recorded, not reopened.

20. A slot with no clear winner stays empty, also in the busiest game. No absolute
    escape and no counted fact (question 1).
21. CLEAR stays 1.25 (question 2).
22. The holdout stays in for now. The owner reads its real sentences before version 1
    is switched on. Its numbers and its switch sit together in `numbers.ts`, so
    dropping it is one edit (question 3).
23. The decision slot is built as specified and marked untested on real games. It has
    its own switch, so it can ship off if a real run disagrees (question 4).
24. The clash's runner-up is drawn only from the top's own kind (question 5).

**Owner ruling, 2026-12-13.** Recorded, not reopened.

25. The opening is the game's first keystroke, right or wrong, lighting its square. The
    first-word sentence goes. The owner played three openings on real finished rooms in the
    iOS pacing lab (since removed; `ENDGAME-SURFACE.md` section 7.1 keeps the decision
    record): the first placement with the first word as a
    second row, as version 1 had it; no opening at all; and the first keystroke. The
    ruling: "the first keystroke is good". The first placement overweighted the start, two captions
    in the play's first seconds, and named the wrong square: the first letter was wrong in
    15 of 37 games, and the first placement then came up to 14 keystrokes in. Dropping the
    opening lost the game's first moment and its person. An erasure writes no letter, so
    the opening is the first keystroke that writes one. Picker version 2 (5.2, 8).

**Orchestrator defaults.** Each stands until the owner strikes it.

14. Moments are picked by the game's own rhythm: eight slots, one pick each or none,
    seven at most (section 5).
15. A sentence about a wrong letter never names who typed it. Captions are set in the
    interface face.
16. From the prototype's other variants the play takes stepping between picks, tap to
    skip and hold to pause, and picked squares marked on the finished board. Not taken: a
    short cut of only the picks, and tapping a name to see that person's squares. The
    owner struck two of these since. Hold to pause, on 2026-12-12: a hold plays at twice
    the speed (`ENDGAME-SURFACE.md` section 2.6). Tap to skip, on 2026-12-13 ("undefined
    behavior"): a tap on the board opens the word, play running or not (section 2.4
    there).
17. Abandoned games get no endgame in this build. Reactions are not recorded and are not
    a signal. A solo game gets the same play with whatever slots fill.
18. A wrong letter fixed by whoever typed it is told with no name. The pick carries no
    person and its second sentence is passive (6.1, 6.3). Settled in Wave 18.2, before
    any device shipped the key set.
19. The sentences about written-over squares count distinct squares, and the second
    agrees with the first: "It" after one square, "They" after more (6.3). Settled in
    Wave 18.2.

## 3. The content

**The play.** The board and a log. The log has one row for each word, at the keystroke
that finished it, one row for each pick, and a last row for the finished board. Pressing
play runs the log past a fixed line; the board shows the moment under the line. A word
row passes quickly. A pick row stops, the board plays what happened around it at the
speed it happened, and the row stays as long as its sentence takes to read. Play is on
demand, never automatic (rule 13).

That was the 2026-12-10 play. Since the iOS redesign (2026-12-12) the board keeps one pace,
a keystroke at a time, and a long silence becomes a short beat stamped with its length. A
pick's sentences arrive as a caption on the frame its moment is reached and light its
squares while they are read; the board does not stop for them, except that a third caption
due while two are read slows it briefly. The play eases into its last keystrokes and holds
the finished board until the captions up have been read. Content still decides what is
said and what is lit; the pace no longer bends to it. `ENDGAME-SURFACE.md` section 2 has the
rule.

**The picks.** Usually three to five sentences, seven at most, each a counted fact about
this game with the squares it was counted from (rule 2). They are the only prose here,
and the one source of "what mattered" from now on (section 9).

**The word detail.** One word alone replays with every try, wrong letters and erasures
included.

**Deliberately absent.** Any ranking or comparison of people (R1). Titles. The stat
trio, the legend and its isolation, the momentum ribbon and its captions. A scrubber
separate from the log. A speed control, until the owner added one on iOS on 2026-12-12
(the web followed). A short cut of only the picks. A line that
explains how to read the screen. Anything on a share path: the card and `/s/{token}`
are unchanged and never carry a letter (R8).

**States.**

- Solo: the same screen. No clash can occur with one person.
- No middle slot fills: the play runs with the opening, the finish and every word row.
  Nothing stands in for the missing picks (RETHINK section 5).
- A person who joined after the game completed: the finished board with the picks as a
  list, and no play and no word detail, because the keystrokes are not theirs to see.
- Neither route answers (an older server, a failed fetch): the finished board at rest
  with the room's bar, no play control, no notice.
- Abandoned: unchanged from today. One quiet line, and both routes answer 404.
- A live finish: the bloom plays on an uncovered board, as today. The log appears in the
  bay, at rest, once it settles. Nothing opens over the board (rule 6).
- An old room: opens at rest on the finished board. No bloom (rule 11).

## 4. Terms

Both routes and both documents use these words exactly.

- **Keystroke.** One `cell_events` row: a letter (or rebus string) written to a square,
  or an erasure (`value` null). Keystrokes are in `seq` order and numbered from 0.
- **The solve clock.** The one clock for everything new. A keystroke's time is its
  active time (D29: `collapseIdle` over the cell events) minus the first keystroke's
  active time. The first keystroke is at 0; the **solve length** is the last
  keystroke's time. It is sent as it is, and a rule that divides by it uses no less
  than 1 second. Integer milliseconds in the package; seconds on the wire, as
  `ms / 1000`, unrounded.
  - The clock never steps back. A keystroke whose active time is earlier than the one
    before it in `seq` order takes that keystroke's time, so times are non-decreasing
    along the log and equal times keep `seq` order. A device lands keystrokes in order
    as its clock passes each time, and can rely on this. It is a guard: the 37 real logs
    have no backward step in 16,864 gaps.
  - Against the headline time: the frozen `activeSolveSeconds` runs from
    `first_fill_at`, the first letter written, to `completed_at`, the last keystroke,
    with the same gaps collapsed, rounded to a second. So the solve length equals the
    headline to within rounding, except when the log opens with erasures of empty
    squares, which are keystrokes but not fills: then it is longer by the time from the
    first keystroke to the first letter. The headline stays `activeSolveSeconds` (R7).
  - Against the analysis bundle: the bundle's zero is the first correct letter, and it
    keeps that zero until it retires. The new surface reads no time from the bundle.
- **Correct.** A keystroke with a letter that passes the engine comparator for its
  square.
- **Standing letter.** A square's latest keystroke at a given moment, unless that was
  an erasure.
- **Placement.** The keystroke that is a square's first correct entry: the solve trace
  (`solveTrace`). One per square. Its author is the square's **owner**.
- **Word.** A clue's squares. A word is **complete** when every square's standing letter
  is correct.
- **Finished.** A word is finished at the first keystroke at which it is complete. Every
  word in a completed game is finished exactly once, so every word has exactly one row.
  A word broken later and restored is not finished twice; that is the clash's material.
  Three reasons for the first and not the last: the viewer sees the word fill at that
  moment, so the row belongs there; it is the first-correct law the product already
  uses for squares (`FIRST-CORRECT.md`); and it makes "the first word" the first word
  row by definition. An earlier draft used the last completion, and the opening then
  disagreed with the rows.
- **A word row names nobody.** The author of the finishing keystroke may have typed one
  letter of ten, and typing direction is not recorded, so a finishing letter is often
  incidental to a crossing word. A word row shows the clue and its letters tinted by
  each square's owner. No sentence credits a person with finishing a word. Inferring
  direction from a person's neighbouring keystrokes is a later possibility, not in this
  build.
- **A square's word.** The across word through the square, or the down word if no
  across word crosses it. Sentences place a square "in" this word.
- **Grid squares.** The count of playable squares.
- **A check or a vote on the solve clock.** It sits at the time of the latest keystroke
  before it in `seq` order, plus the wall time since that keystroke, and never past the
  next keystroke's time.
- **The window.** The WINDOW after a pick, both ends included, in which its consequence
  is counted.

## 5. The picking rule

Notable means unusual for this game: a floor that scales with the game (a share of its
length or its grid) stands beside a small absolute one. A moment has a consequence, and
the consequence is a count. The cut has a shape, not a ranking: eight slots, each taking
one candidate or staying empty, and a middle slot fills only when its largest candidate
is an outlier in its own game, clear of the runner-up and not merely the most.

Every number named in capitals is in 5.7. Section 5.6 is why the rule is this one.

### 5.1 Baselines

`q(list, p)` is the nearest-rank mark of an ascending list of `n` values:
`list[min(n - 1, floor(n * p))]`, and 0 for an empty list.

| Baseline          | Definition                                                                                                                                             |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| the usual gap     | for a gap g between consecutive keystrokes (or consecutive placements): `q(0.9)` over all such gaps with one occurrence of g removed                   |
| `usualWindow`     | for every placement, the count of that person's placements in the RUN_WINDOW starting at it, itself included; `q(0.5)` over all placements by everyone |
| `writesPerSquare` | letters written, divided by squares that had at least one letter written                                                                               |

A candidate measured against a baseline of 0 does not qualify.

### 5.2 Slots and candidates

Each candidate has a time `at` (when it landed), a start `from` (equal to `at` for an
instant), its squares (the first is the one to look at), a **measure** its slot compares
it on, and a consequence. A candidate that needs a square's word is not generated for a
square in no word.

The four middle slots:

| Slot    | Kind           | A candidate from                                   | Qualifies when                                                        | Measure                      |
| ------- | -------------- | -------------------------------------------------- | --------------------------------------------------------------------- | ---------------------------- |
| stall   | `silence`      | a gap of GAP_FLOOR between keystrokes              | the gap is GAP_RATIO times its usual gap, and GAP_SHARE of the solve  | the gap over solve length    |
| stall   | `no-placement` | a gap of GAP_FLOOR between placements              | the same, against the usual gap between placements                    | the same                     |
| holdout | `wrong-letter` | a wrong letter that stood WRONG_FLOOR              | it stood WRONG_SHARE of the solve, with PASSES_MIN passes             | its passes                   |
| clash   | `written-over` | OVERWRITE_MIN keystrokes in one go                 | always                                                                | its keystroke count          |
| clash   | `traded`       | TRADE_MIN switches in one square                   | its switches are REWRITE_RATIO times `writesPerSquare`                | its switches                 |
| run     | `run`          | RUN_FLOOR placements by one person in a RUN_WINDOW | the count is RUN_RATIO times `usualWindow`, and RUN_SHARE of the grid | the count over `usualWindow` |

The kinds, exactly:

- **`silence`**: two consecutive keystrokes. `from` is the first, `at` the second, the
  breaking keystroke.
- **`no-placement`**: two consecutive placements with at least DROUGHT_MIN_LETTERS
  letters written between them. People typed and no square went in.
- Both stalls. Consequence: the placements in the window after `at`, the breaking
  keystroke excluded; stated from CONSEQUENCE_MIN. A sitting seam is zero on the solve
  clock, so it is never a stall.
- **`wrong-letter`**: a keystroke lands on a square whose standing letter is wrong.
  `from` is when the wrong letter was typed; `at` is the keystroke that replaced or
  erased it, and its author is the candidate's only person, unless that author also
  typed the wrong letter: then the candidate has no person (6.1). Its **passes** are the
  letters (not erasures) written to the other squares of the one or two words through
  it, later than PASS_AFTER after `from` and before `at`, by anyone. Consequence: the
  words through the square that are finished in the window from `at`; any count is
  stated.
- **`written-over`**: a keystroke writes over a finished square when the standing letter
  is correct, the keystroke leaves the square not correct (a wrong letter or an
  erasure), and its author is not the square's owner. One go is a run of such keystrokes
  by one person, each within OVERWRITE_JOIN of the one before; another person's such
  keystroke ends it. `from` and `at` are its first and last keystroke. If every square
  in it has one owner, that owner is carried. Consequence, always stated: the time from
  `at` until every square in the go stands correct again. Under RESTORE_FLOOR the
  sentence says they were right again within that time; from RESTORE_FLOOR it says they
  stayed wrong for it. A go has two counts. OVERWRITE_MIN and the measure count its
  keystrokes. Its sentences count its distinct squares, so a go of two keystrokes in one
  square qualifies and reads "1 finished square".
- **`traded`**: per square, the longest stretch of consecutive letters that alternates
  between the same two people. Its switches are its letters minus one. No consequence.
- **`run`**: for each person, take the RUN_WINDOW holding the most of their placements
  (the earliest wins a tie). If it holds RUN_FLOOR or more it is a candidate; remove its
  placements and repeat, so two runs never share a square. `from` and `at` are its first
  and last placement. Consequence: the words finished by one of the run's placements;
  any count is stated.

The four other slots:

- **Opening** (always fills). The first letter: the first keystroke that writes a letter,
  right or wrong (ruling 25). Its square is the one lit and its person is who typed it. An
  erasure writes no letter, so an erasure of an empty square before it is the clock's zero
  and not the opening, and the opening's lead-in then need not clamp at zero. No check or
  vote comes before it: a check needs a full grid (`GRID_NOT_FULL`). Its one sentence is
  the owner-approved "{user} placed the first square in {clue}.", for a right or a wrong
  first letter alike, and says nothing about whether the letter was right (6.1). Kind
  `first-letter`, from version 2. Version 1's opening was the first
  placement with the first word finished as a second sentence (kind `first-square`); the
  rooms version 1 chose keep it (section 8).
- **Decision.** `check`: each accepted room check. Its squares are those whose standing
  letter was wrong when it ran; its vote is the passing vote that closed at the `seq`
  just before it (a check older than check votes has none). Consequence: the time until
  every marked square stands correct. `vote`: each vote that failed or was cancelled;
  `from` is when it opened, `at` when it closed; no squares. Approvals are 1 (the
  proposer) plus the approving ballots; the electorate is the frozen list's length
  (PROTOCOL.md section 10). Both always qualify.
- **The break between sittings.** `break`: each sitting seam (a wall-clock gap of
  `SITTING_GAP_MS` or more between consecutive keystrokes). `at` is the seam on the
  solve clock, its square is the new sitting's first keystroke, its sitting number
  counts from 2. Always qualifies. Consequence: the placements after the new sitting's
  first keystroke in `seq`, up to the window's end; stated from CONSEQUENCE_MIN. By
  `seq` and not by time, because the seam is zero on the solve clock: the old sitting's
  last keystroke shares its instant, and a window by time would count it.
- **Finish** (always fills). The last keystroke, which completed the board, with the
  words it finished: two, one, or none when it restored a square whose words were
  finished earlier. Its person is the author of that keystroke, who need not be the
  square's owner.

"Always fills" is a statement about a completed game, the only kind either route serves.
The function is total over any log, and `vectors/endgame/opening-finish.json` pins the
rest: no letter (an empty log, or erasures only) means no opening, a last keystroke that
is not a correct letter means no finish, and the rule above for a square in no word holds
for these two as for any candidate, so the pick is not generated and does not move to
another square.

Never picked, and not candidates: the word open longest (most words get an early letter
from a crossing, so it measures the grid, not a moment), the most-written square (one
per game by definition, and usually a busy square, not two people at odds), and two
people writing one square within 2 seconds.

### 5.3 Choosing

**Order within a middle slot**, among candidates that qualify: the larger measure; then
a stated consequence before none; then the earlier `at`; then the kind listed first in
5.2; then the lower first square. The first is the slot's **top**.

**Standing clear.** The top's **runner-up** is the candidate of the same slot with the
largest measure, qualified or not, that is a different moment: its `at` is more than
APART from the top's and it shares no square with it. In the clash slot it is also of the
top's own kind, since a count of keystrokes and a count of switches are not one unit
(ruling 24). If the top's measure is under CLEAR times the runner-up's, the slot stays
empty; the second-best is not tried. With no runner-up the top stands. Distance is
between landing times, so two overlapping stalls that end more than APART from each
other on different squares are two moments; that is a case for the owner's read of the
audit.

**The decision and the break** take their first by: a stated consequence before none;
then the larger of 1 plus the marked count for a check, 0 for a vote, the wall-clock gap
for a break; then the earlier `at`; then the kind listed first and the lower first
square, as in a middle slot.

**The cap.** MAX_PICKS is 7 and there are eight slots. When all eight fill, one middle
pick is dropped: the first without a stated consequence in the order decision, clash,
run, holdout, stall, break, and if all six state one, the first in that order. With a
smaller MAX_PICKS the drop repeats until the picks fit. The opening and the finish are
never dropped, even under a cap of 2 or less. On the export of 2026-12-12 one game of 35
fills all eight slots, and the cap drops its decision (5.6).

A stated consequence, per kind: a stall's or a break's `followed` is not null; a wrong
letter or a run finished a word; a written-over always states one; a check marked a
square; a traded square and a vote never do.

**The order.** Picks are returned in time order, ties in slot order (opening, stall,
holdout, clash, run, decision, break, finish).

### 5.4 The lead-in

Each pick carries where its lead-in starts on the solve clock, `playFrom`. The play
shows the stretch from `playFrom` to `at` as it happened. Which stretch is worth showing
is content, so the picker decides it; how long it takes to show is the device's.

- `silence`: `playFrom = at`. A silence has nothing to show.
- `run` and `written-over`, which are a stretch of typing: `playFrom = from - RUN_IN`.
- every other kind: `playFrom = at - LEAD`.
- then clamped, over the final picks in order, so lead-ins never overlap: no earlier
  than the previous pick's `at`, no earlier than 0, no later than `at`.
- the arithmetic is in whole milliseconds, so `playFrom` is again an exact `ms / 1000`.

No device plays the lead-in since the Metronome clock (`ENDGAME-SURFACE.md` section 2.3):
the board keeps one pace through a pick. The picker still computes `playFrom` and the wire
still carries it, so a later replay of one moment could use it.

### 5.5 This document and the prototype

The rule above is the prototype's "standing clear" rule. Its earlier rule survives there
as "First cut" (fixed floors only, the largest candidate enough, a consequence ranked
before size, the never-picked kinds eligible) and is history.

The rows below are where this document first departed from the prototype. The prototype
implements all nine as of commit `4e10a0d`, and the figures in 5.6 were measured with
them. The table stays as the record of what the implementation must do.

| #   | Before `4e10a0d`                                                                                                | This document                                                               |
| --- | --------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| 1   | The three never-picked kinds are still candidates, so they can be a runner-up and empty a slot                  | They are not candidates                                                     |
| 2   | Over the cap, drops the middle pick with the smallest "ratio", a number with a different unit in each slot      | The fixed order of 5.3                                                      |
| 3   | Ties after time are left to sort stability; the breaking keystroke is found by time and square                  | Kind order, then the lower first square; the breaking keystroke by identity |
| 4   | The break counts the new sitting's first keystroke in its own consequence; the stall excludes its breaker       | Both exclude it; the break counts after it by `seq` (5.2)                   |
| 5   | A written-over square restored before the go ended is measured to its next correct keystroke, or the game's end | Measured from the board: until every square in the go stands correct        |
| 6   | A check finds its vote by closing time within 2 seconds; checks and votes are placed on the clock by wall time  | Both by `seq`                                                               |
| 7   | A word counts toward a run if its keystroke is in one of the run's squares                                      | It must be finished by one of the run's placements                          |
| 8   | "The last word" is one of the words the last keystroke completed, chosen by map order                           | The finish names every word the last keystroke finished                     |
| 9   | A solo check reads "1 of 1 approved"                                                                            | An electorate of one takes the plain check sentence (rule 9)                |

Row 1 matters most. With the most-written square as a possible runner-up the clash slot
filled in 3 of 37 games; without it, 14.

The architecture review, later the same day, changed three things: a word is finished
at its first completion and not its last (section 4); a word row and the opening's
second sentence name nobody; and the lead-in is the picker's (5.4). The prototype has
the first two as of commit `8703ccc`, and the aggregate was run again with them (5.6).

### 5.6 What real games showed (2026-12-10, 37 games, aggregates only)

The tuning pass below ran the prototype over all 37 games of the first export, the two
abandoned ones included. Version 1's own figures, on a second export of the same
period with checks and votes, follow at the end of this section.

The picker was run over 37 completed games. Only counts left the owner's machine.

- **Wrong letters are ordinary.** A median 31 percent of letters typed are wrong, up to
  56 percent. Erasures are 23 percent of keystrokes. The median game has 81 wrong
  letters in 372 keystrokes.
- **Standing time says nothing.** In most games some wrong letter stands for nearly the
  whole solve: the longest-standing is a median 97 percent of it. Hence passes: a wrong
  letter is a moment only if people typed in the words through it while it stood.
- **The commoner stall is typing with no square placed**: 12 picks to 8 plain silences.
- **Written-over squares are right again within seconds.** Only 1 or 2 of 32 goes
  stayed wrong for 20 seconds. Hence the two sentences.
- **The games.** Median solve 20 minutes, a tenth over 1 hour 55 minutes, 8 of 37 over
  two or more sittings. Grids from 5 by 5 to 21 by 21, including 14 by 15 and 16 by 15.
  1 to 9 writers. The largest log has 1,871 keystrokes.

Slot fill, of 37:

| Slot            | First cut | Standing clear |
| --------------- | --------- | -------------- |
| opening, finish | 37        | 37             |
| stall           | 30        | 20             |
| holdout         | 33        | 17             |
| clash           | 34        | 14             |
| run             | 34        | 15             |
| break           | 8         | 8              |
| decision        | untested  | untested       |

The export held no checks or votes, so the decision slot has not met a real game. Of the
14 clash picks, 12 are written-over and 2 traded, and 12 state a consequence. Under the
first cut nearly every game had 6 or 7 picks. Now: 5 games have 2, 8 have 3, 12 have 4,
7 have 5, 4 have 6, 1 has 7.

Measured again with a word finished at its first completion: slot fill and picks per
game did not move. In 33 of the 37 games at least one word's row moved, a median 9 words
a game, because words are often completed, broken by a stray letter and restored. Every
picked run now states the words it finished (15 of 15). 2 of the 35 completed games end
on a restored square and take the plain finish.

**Version 1 on the export of 2026-12-12** (`pickMoments` with the numbers of 5.7, the 35
completed games of 37; aggregates only). This export carries checks and votes: 21 checks
in 10 games, 67 vote rows in 9 games, of 26 closed votes 19 passed, 6 failed and 1 was
cancelled.

| Slot            | Standing clear (5.6, of 37) | Version 1 (of 35) |
| --------------- | --------------------------- | ----------------- |
| opening, finish | 37                          | 35                |
| stall           | 20                          | 19                |
| holdout         | 17                          | 17                |
| clash           | 14                          | 16                |
| run             | 15                          | 15                |
| break           | 8                           | 8                 |
| decision        | untested                    | 9                 |

- The clash rises from 14 to 16 by ruling 24 alone: two written-over goes no longer lose
  to a traded square that is not their kind. Of the 16, 14 are written-over and 2
  traded.
- The decision: every one of the 10 games with a check has a decision candidate, and
  all 10 tops are checks (no failed or cancelled vote outranks a check, which states
  marked squares). 9 of the 10 checks found the passing vote that led to them; 2 of
  those had an electorate of one and take the plain sentence. Marked squares run from 2
  to 33, and the time until all stood correct from 0:22 to 39:16. The cap drops the
  decision in the one game where all eight slots fill, so 9 of 35 games carry one.
- Picks per game, decision on: 3 games have 2, 6 have 3, 9 have 4, 10 have 5, 5 have 6,
  2 have 7. Decision off: 4, 6, 12, 8, 4 and 1. Holdout and decision both off: 6, 8, 14,
  6 and 1, none over 6.
- 69 of 84 middle picks state a consequence.
- The busiest game, 1,871 keystrokes, still fills no middle slot of its own rhythm, and
  now gets a decision pick (ruling 20 leaves it so).

### 5.7 Picker numbers

Version 1's numbers, unchanged in version 2: the prototype's defaults after the first
tuning pass on the 37 games, kept by the owner's answers of 2026-12-12 (rulings 20 to
24). They ship as one
constants table beside `PICKER_VERSION` (section 8), `packages/endgame/src/numbers.ts`,
held to this table row by row by a unit test. Changing one raises the version. Each
slot's numbers sit together there; the holdout and the decision each carry an `on`
switch beside them, both on in version 1. The play's numbers are in
`ENDGAME-SURFACE.md`.

| Name                | Value | Meaning                                                           |
| ------------------- | ----- | ----------------------------------------------------------------- |
| GAP_FLOOR           | 45 s  | a stall is a candidate from here                                  |
| GAP_RATIO           | 5     | times the usual gap (`q(0.9)` of the others)                      |
| GAP_SHARE           | 3%    | of the solve length                                               |
| DROUGHT_MIN_LETTERS | 5     | letters typed inside a stretch with no placement                  |
| WRONG_FLOOR         | 60 s  | a wrong letter is a candidate once it has stood this long         |
| WRONG_SHARE         | 5%    | of the solve length                                               |
| PASSES_MIN          | 5     | letters typed in the words through a wrong letter while it stood  |
| PASS_AFTER          | 10 s  | a pass starts this long after the wrong letter was typed          |
| OVERWRITE_MIN       | 2     | keystrokes in one go of writing over                              |
| OVERWRITE_JOIN      | 20 s  | the most between two keystrokes of one go                         |
| RESTORE_FLOOR       | 20 s  | under it "right again within", from it "stayed wrong for"         |
| TRADE_MIN           | 3     | switches between two people in one square                         |
| REWRITE_RATIO       | 2.5   | times `writesPerSquare`, for `traded`                             |
| RUN_WINDOW          | 30 s  | `BURST_WINDOW_MS`, already an engine constant                     |
| RUN_FLOOR           | 6     | placements by one person in the window                            |
| RUN_RATIO           | 2     | times `usualWindow`                                               |
| RUN_SHARE           | 4%    | of the grid squares                                               |
| CLEAR               | 1.25  | the top's measure over its runner-up's, for a middle slot to fill |
| APART               | 20 s  | two candidates closer than this are one moment                    |
| WINDOW              | 60 s  | the consequence window                                            |
| CONSEQUENCE_MIN     | 3     | placements for a stall's or a break's consequence to be stated    |
| MAX_PICKS           | 7     | the cap                                                           |
| LEAD                | 2.5 s | the lead-in before an instant pick                                |
| RUN_IN              | 1 s   | the lead-in before a stretch of typing begins                     |

## 6. Sentences

The server chooses the sentences. A pick carries them in order, each a catalog key and
typed values. A device looks the key up, formats the values and joins the sentences. It
holds no branching by kind and applies no threshold. The reason: which sentence applies
is a rule (was it an erasure, did the consequence reach its floor, was the electorate
one), and a rule decided on three devices is decided three ways. Titles set the
precedent: the wire sends a key and the label is shared ground.

### 6.1 Voice

From RETHINK section 5, held by the catalog's lint where a rule is mechanical.

- A sentence is a subject, a count, a noun. "Bo wrote over 3 finished squares."
- Counts are digits. Times are clock digits. No causes and no judgement words: never
  stuck, helped, carried, saved, because, thanks to, great, nice. No percentages. No
  exclamation marks.
- People are named by display name, each name with its colour dot. The viewer is named
  like everyone else, so the sentence is the same on every screen and can be read aloud
  on a call (open question 6).
- A name never takes a possessive (copy-catalog.md section 8).
- **A sentence about a wrong letter never names who typed it.** It may name who replaced
  it. The rule is enforced where sentences are chosen: no value of a wrong-letter
  sentence or of a check's marked squares is ever the typist, and the stored pick does
  not carry the typist. The board still draws a wrong try as a ring in the typist's
  colour, and the keystrokes still say who typed what: the rule is about sentences.
  - **When the typist fixed their own letter, the sentence names nobody.** On real
    games most replaced letters are replaced or erased by whoever typed them (71
    percent of 5,457 replacements in the 35 completed games of 5.6, a median 73 percent
    a game), and a sentence that named the fixer would then name the typist. So the pick's `userId` is
    null in that case and the second sentence takes a passive form with no name ("It
    was replaced."). The rule holds for every candidate, and the holdout does not have
    to skip a letter its typist fixed (default 18).
  - **The opening is not a sentence about a wrong letter.** It names who typed the
    game's first letter, which may be wrong, and says nothing about whether it was right.
    That is left to the board, as for any keystroke (ruling 25).
- No sentence credits a person with finishing a word (section 4).
- Captions are set in the interface face everywhere. No serif treatment.

### 6.2 The values

`args` maps each of the sentence's argument names to one typed value. A value is an
object with exactly one member, whose name is its type. Never a formatted string.

| Type       | On the wire                                           | The device renders                                                                                                                     |
| ---------- | ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `user`     | `{ "user": "<userId>" }`                              | the person's display name with their colour dot; `analysis.unknownSolver` for an id it cannot resolve                                  |
| `clue`     | `{ "clue": { "number": 17, "direction": "across" } }` | `solve.clueName` ("17 Across")                                                                                                         |
| `duration` | `{ "duration": 94.4 }`                                | a span in seconds as clock digits: `M:SS` under an hour, `H:MM:SS` from an hour, floored to a second, never under `0:01`               |
| `time`     | `{ "time": 812.4 }`                                   | a moment on the solve clock as clock digits, floored to a second                                                                       |
| `count`    | `{ "count": 4 }`                                      | a whole number, 0 or more, that selects the message's plural form and prints as digits. At most one per sentence (the catalog's limit) |
| `number`   | `{ "number": 2 }`                                     | a whole number printed as digits that selects nothing: a sitting's ordinal, a vote's tally                                             |

A device drops a pick whole if it does not know one of its keys, or a value's type, or
if an argument the message declares is missing. A dropped pick has no row and no dot.
`kind` and `slot` stay on the pick as information, for drawing and accessibility. A
device must not choose words from them, and a pick of a kind it has never heard of
still renders when it knows the keys.

The sentences are joined in order into one paragraph by a catalog key, so a language
that sets no space between sentences can say so. That key is the surface's chrome, not a
sentence: it never travels, it lands with the first platform that draws the log (18.3),
and it lives outside `endgame.pick`, where the catalog's test admits only the keys the
picker can send (6.5).

### 6.3 The keys

Under `endgame.pick`. The wire sends the part after that prefix. Wording is the
prototype's, changed only where a ruling or the catalog forced it (6.5). Types are the
obvious ones unless noted: `{user}`, `{owner}` a `user`; `{clue}` a `clue`; `{span}`,
`{window}` a `duration`; `{time}` a `time`; `{count}` a `count`; `{sitting}`,
`{approvals}`, `{electorate}` a `number`.

| Kind           | Key                               | Text                                                                                  |
| -------------- | --------------------------------- | ------------------------------------------------------------------------------------- |
| `first-letter` | `opening.square`                  | {user} placed the first square in {clue}.                                             |
| `first-square` | `opening.square`                  | the same                                                                              |
| retired        | `opening.word`                    | The first word, {clue}, was finished at {time}.                                       |
| `silence`      | `silence.gap`                     | Nobody typed for {span}.                                                              |
|                | `silence.next`                    | {user} typed next in {clue}.                                                          |
|                | `silence.nextFollowed`            | {user} typed next in {clue}, and {count} squares went in within {window}.             |
|                | `silence.erased`                  | {user} erased a letter next in {clue}.                                                |
|                | `silence.erasedFollowed`          | {user} erased a letter next in {clue}, and {count} squares went in within {window}.   |
| `no-placement` | `noPlacement.gap`                 | No square was placed for {span}, across {count} letters typed.                        |
|                | `noPlacement.next`                | {user} placed the next in {clue}.                                                     |
|                | `noPlacement.nextFollowed`        | {user} placed the next in {clue}, and {count} squares went in within {window}.        |
| `wrong-letter` | `wrongLetter.stood`               | A wrong letter stood in {clue} for {span}.                                            |
|                | `wrongLetter.passedReplaced`      | {count} letters were typed in the words through it before {user} replaced it.         |
|                | `wrongLetter.passedErased`        | {count} letters were typed in the words through it before {user} erased it.           |
|                | `wrongLetter.replaced`            | {user} replaced it.                                                                   |
|                | `wrongLetter.erased`              | {user} erased it.                                                                     |
|                | `wrongLetter.passedReplacedPlain` | {count} letters were typed in the words through it before it was replaced.            |
|                | `wrongLetter.passedErasedPlain`   | {count} letters were typed in the words through it before it was erased.              |
|                | `wrongLetter.replacedPlain`       | It was replaced.                                                                      |
|                | `wrongLetter.erasedPlain`         | It was erased.                                                                        |
|                | `wrongLetter.finished`            | {count} words through that square finished within {window}.                           |
| `written-over` | `writtenOver.squares`             | {user} wrote over {count} finished squares.                                           |
|                | `writtenOver.squaresOf`           | {user} wrote over {count} finished squares that {owner} placed.                       |
|                | `writtenOver.rightAgain`          | They were right again within {span}.                                                  |
|                | `writtenOver.wrongFor`            | They stayed wrong for {span}.                                                         |
| `traded`       | `traded`                          | {first} and {second} wrote over each other {count} times in 1 square in {clue}.       |
| `run`          | `run.placed`                      | {user} placed {count} squares in {span}.                                              |
|                | `run.finished`                    | That finished {count} words.                                                          |
| `check`        | `check.called`                    | {user} called a check vote at {time}.                                                 |
|                | `check.tally`                     | {approvals} of {electorate} approved.                                                 |
|                | `check.plain`                     | The puzzle was checked at {time}.                                                     |
|                | `check.marked`                    | {count} squares were marked, and all were replaced within {span}.                     |
| `vote`         | `vote.failed`                     | It failed.                                                                            |
|                | `vote.cancelled`                  | It was cancelled.                                                                     |
| `break`        | `sittingBreak.stopped`            | The room stopped for {span}.                                                          |
|                | `sittingBreak.first`              | {user} typed first in sitting {sitting}.                                              |
|                | `sittingBreak.firstFollowed`      | {user} typed first in sitting {sitting}, and {count} squares went in within {window}. |
| `last-square`  | `finish.two`                      | {user} placed the last square at {time}, finishing {first} and {second}.              |
|                | `finish.one`                      | {user} placed the last square at {time}, finishing {clue}.                            |
|                | `finish.plain`                    | {user} placed the last square in {clue}, at {time}.                                   |

In `traded`, `{first}` and `{second}` are each a `user`; in `finish.two`, each a `clue`.
Every `{count}` is an ICU plural with whole-sentence branches, also where English never
meets the singular, so a translation has every category. `check.marked` reads "1 square
was marked, and it was replaced within {span}." in its `one` branch. The surface's
`banned` list carries the voice: stuck, helped, carried, saved, because, fastest,
slowest, rank, cell, slot.

There are 39 keys, and `vectors/endgame/sentence-keys.json` is their authority. The
break's keys are `sittingBreak.*` and not `break.*`: a key is an accessor path on every
platform, `break` is a reserved word in Swift and Kotlin, and the catalog's lint refuses
it as a key segment. The pick's `kind` and `slot` are still `break`.

**The opening's words since ruling 25.** `opening.square` is unchanged: "{user} placed
the first square in {clue}." The owner played exactly this sentence in the iOS lab on
first letters right and wrong, and approved it as is. Here "placed the first square"
means typed the game's first letter, not this document's placement (section 4). Both
kinds of opening take it, so a version 1 room reads as it did, less its first-word
sentence, and an installed build renders a version 2 opening with no change.

`opening.word`, the first word finished, is **retired**: `sentences` emits it for no pick,
and a stored version 1 opening loses it on read. It stays in the key list with
`retired: true`, in the catalog, and in every device's table until no shipped build reads
it, so a build that still looks it up keeps working. Removing it then is one contract step,
taken in the vector, the catalog and every device's table together. Of the 39 keys, 38
are emitted.

The four `Plain` keys of a wrong letter are the nameless forms, for a letter its own
typist fixed (6.1). They take no `{user}`.

Every `{count}` of a written-over sentence is the distinct squares written over, not the
keystrokes that did it. `rightAgain` and `wrongFor` take that same `{count}`, which
selects their form and is not printed, so the second sentence agrees with the first
(default 19). Their `one` branches read "It was right again within {span}." and "It
stayed wrong for {span}."

### 6.4 Which sentences a pick yields

The pure function `sentences` (section 8) maps a stored pick to its sentences. It
applies no threshold: every choice below reads a stored fact, and
`vectors/endgame/sentences.json` has a case for each form.

- `first-letter`: `opening.square`, alone. `first-square`, version 1's opening as a room
  stores it, the same; its stored `firstWord` is read by no sentence (ruling 25).
- `silence`: `gap`, then one of the four `next` or `erased` forms by whether the
  breaking keystroke was an erasure and whether the consequence is stated.
  `no-placement` the same with its two forms.
- `wrong-letter`: `stood`; then `passedReplaced` or `passedErased`, or with no passes
  `replaced` or `erased`; then `finished` when words finished is above 0. The second
  sentence is the `Plain` form of the same four exactly when the pick's `userId` is
  null, and then no sentence of the pick has a `user` value.
- `written-over`: `squaresOf` when one owner is carried, else `squares`; then
  `wrongFor` when it stayed wrong RESTORE_FLOOR or more, else `rightAgain`. Both
  sentences carry the pick's `count`.
- `run`: `placed`, then `finished` when words finished is above 0. Its `span` is the
  run's first placement to its last, `at` less `from`.
- `check`: `called` and `tally` when it has a vote with an electorate of 2 or more, else
  `plain`; then `marked` when the marked count is above 0. The time of `called` is the
  check's `from`, when its vote opened; the time of `plain` is its `at`.
- `vote`: `check.called` at the time it was called, `check.tally`, then `failed` or
  `cancelled`.
- `break`: `sittingBreak.stopped`, then one of the two `first` forms.
- `last-square`: `two`, `one` or `plain` by how many words the last keystroke finished.
  `one` names the word that was finished; `plain` names the square's word.

A sentence that states the window takes it from beside the picks, not from the pick
(section 8): `sentences(pick, windowSeconds)`. The opening and the finish state none.

### 6.5 The catalog

**Keys are contract.** A key the picker can emit must exist in `copy/endgame.yaml` with
the same argument names, a `count` or `number` declared `number` and every other type
declared `string`. A key in use is never renamed or removed; a new sentence is a new
key. The check cannot live in the picker's package, which imports nothing but the
engine. So the list of keys with their argument names and types is shared ground,
`vectors/endgame/sentence-keys.json`, as `vectors/analysis/title-labels.json` is for
titles. The package's test holds `sentences` to emit only listed keys; a test in
`packages/copy`, beside `titleLabels.test.ts`, holds every listed key to the catalog
(`sentenceKeys.test.ts`), and the catalog to no key under `endgame.pick` that the list
lacks.

The catalog supports what this needs: named arguments, one plural or one select per
message with whole-sentence branches, a special case as its own key, formatted values
passed in as strings, and a message split at its name arguments so each name can carry
its dot (copy-catalog.md section 8). Three limits shaped the table.

- **One plural per message.** The prototype's run sentence holds two counts ("placed 9
  squares in 0:24, finishing 2 words"); the words finished became a second sentence. Two
  counts in one sentence would need a second plural: a lint change and three emitters,
  the hard one being Android, whose plurals resource selects on one quantity.
- **No plural with a select.** "You" for the viewer, with agreement in other languages,
  would need both, or a second set of keys. Naming the viewer avoids it.
- **No possessive on a name.** "3 of Ada's finished squares" became "3 finished squares
  that Ada placed".

## 7. The wire

Two routes, split by what they carry. Keystrokes are frozen facts with letters. Picks
are letter-free judgement that will be retuned. In one payload, the rule that keeps
share code away from letters would also keep the share card away from picks, and the
card would go on telling the old story. Both routes are written into `PROTOCOL.md`
section 12 and pinned in `vectors/endgame/`: keystrokes in Wave 18.1, picks in 18.2.

### 7.1 Keystrokes

```
GET /games/{id}/keystrokes       member at completion, completed game only
->
{
  "durationSeconds": 1670.2,
  "events": [
    { "cell": 34, "userId": "…", "value": "S", "atSeconds": 0, "correct": true, "first": true },
    { "cell": 35, "userId": "…", "value": "Q", "atSeconds": 1.4, "correct": false, "first": false },
    { "cell": 35, "userId": "…", "value": null, "atSeconds": 3.1, "correct": false, "first": false }
  ],
  "rows": [
    { "event": 41, "clues": [{ "number": 17, "direction": "across" }] }
  ]
}
```

- **`events`**: every keystroke, in `seq` order. An event's index in the array is its
  identity. `value` is what was typed, or null for an erasure. `atSeconds` is the solve
  clock. `correct` and `first` are the terms of section 4. A square's owner is the
  `userId` of its `first` event. No names: the device holds the roster from the game
  view.
- **`rows`**: one per keystroke that finished a word. `event` is that keystroke's
  index; `clues` are the words it finished, across before down, then by number.
  Ascending by `event`. A word appears in at most one row, and in a completed game in
  exactly one. **Rows are sent, not derived**: "finished" is
  the kind of rule three devices get subtly different, and a device that derived it
  would also need the comparator.
- **`durationSeconds`**: the solve length.
- One response, no pagination. The largest real log, 1,871 keystrokes, is about 200 KB
  as written here before compression. If that is uncomfortable in practice, `userId`
  becomes an index into a list of people before any device ships.

### 7.2 Picks

```
GET /games/{id}/picks            member, completed game only
->
{
  "pickerVersion": 2,
  "picks": [
    {
      "slot": "stall", "kind": "no-placement",
      "atSeconds": 812.4, "playFromSeconds": 809.9, "cells": [112],
      "sentences": [
        { "key": "noPlacement.gap",
          "args": { "span": { "duration": 94.4 }, "count": { "count": 23 } } },
        { "key": "noPlacement.nextFollowed",
          "args": { "user": { "user": "…" },
                    "clue": { "clue": { "number": 30, "direction": "across" } },
                    "count": { "count": 4 }, "window": { "duration": 60 } } }
      ]
    }
  ]
}
```

- **`picks`**: at most seven, in time order. `atSeconds` is where the pick's row sits.
  `playFromSeconds` is where its lead-in starts (5.4). `cells` are the squares to light,
  the first being the one to look at; empty for a vote. `sentences` are section 6.
- **`pickerVersion`**: the `PICKER_VERSION` of the rule that chose these picks, as stored
  with them. 0 meant the opening and the finish only, which no rule chose, computed on
  read (Wave 18.2); it is no longer served. 1 is section 5's rule with the opening on
  the first placement, still served for the rooms it chose. 2 is section 5's rule as
  written, the opening on the first letter (ruling 25). A device reads the picks the same
  way whatever the version, and never branches on it.
- **The opening across the change** (expand and contract). The wire's shape is unchanged:
  the first word was never a field, only a second sentence, and a sentence list of any
  length is valid. From version 2 the opening carries one sentence and the kind
  `first-letter`, a value a device has not seen and does not read. `opening.word` is sent
  for no room, version 1's included; it stays in the catalog and in every device's table
  until no shipped build reads it (6.3).
- No letters, no formatted text, no numbers outside `args` but `pickerVersion`, each
  pick's two times and its `cells`. The window travels as a value where a sentence uses
  it. The structured pick's facts and its `fromSeconds` stay on the server (section 8):
  the wire carries what to say, already chosen.

### 7.3 Gating

Both routes: **completed only**, by `game_state.completed_at`; ongoing, abandoned or
never played is `GAME_NOT_FOUND`. Both are served with a private cache policy.

- **Picks: members**, the analysis bundle's gate. A non-member is `NOT_PARTICIPANT`.
- **Keystrokes: members who were members when the game completed.** The check is the
  caller's `memberships.joined_at` at or before `game_state.completed_at`. Both columns
  exist and the API can read both today (its own table, and the grant of migration
  0005), so nothing is missing. `joined_at` is set once, by the insert: a re-join is
  `ON CONFLICT DO NOTHING` and does not move it. A later joiner gets the same
  `NOT_PARTICIPANT` as a non-member, so the route is no oracle. One caveat for the
  wave: `joined_at` is the database's clock and `completed_at` the session's, so a join
  within their skew of the completion can land on either side.
- A person kicked or tombstoned has no membership row and gets neither route, as today.

### 7.4 The INV-6 argument

The keystrokes route is the only payload in the system that carries typed letters after
the fact, which is why it has its own route, its own type and the tighter gate.

- **No solution value enters it.** Every `value` is a `cell_events` value: something a
  member typed, broadcast to the room when it was typed. The package takes the solution
  as an input and returns booleans computed from it. The response type has no field
  read from the solution, and `ClientPuzzle` is untouched. Nothing is stripped at
  runtime, because nothing solution-typed is ever in the object. On a completed game
  the board is already the solution and every member's device holds it, so `correct` on
  a past keystroke tells a member nothing new.
- **Not completed, not served.** On an ongoing game the events leak progress and
  `correct` is a free check. On an abandoned game `correct` is a free check on a puzzle
  the group can start again, and stays one forever. Picks are built from correctness
  too. Hence no abandoned endgame in this build (ruling 17).
- **Picks hold no letter.** Their type has user ids, squares, clues, seconds and whole
  numbers, like the analysis bundle. A leak would be a type error, not a missed strip.
- **Share code cannot reach the letters.** A dependency-cruiser rule forbids any source
  file in `apps/api/src/share` from reaching the keystrokes read model through any
  chain of imports, so a re-export elsewhere does not open a way in. It forbids that
  one module and only that. The share card may read picks: the picks read model does
  not import the keystrokes read model. Both take a game's rows from one shared read
  (`archive/play-log-inputs.ts`) and each computes its own result.
- **The sentence rule is not a privacy boundary.** The keystrokes say who typed what,
  and a member's device draws it. Ruling 15 governs what sentences say.

Tests named for INV-6: the keystrokes route answers 404 for an ongoing and for an
abandoned game, and 403 alike for a non-member and for a member who joined after
completion; its response holds no value that is not in the game's `cell_events`; the
boundary rule fails on a fixture that imports the keystrokes read model from the share
module, directly or through a re-export; a serialization golden holds the picks response
to its typed values.

## 8. Where it lives

**The package** (`packages/endgame`, `@crossy/endgame`; vectors first). Not
`packages/engine`: the engine is the game's rules and the web app bundles it, and none
of this may run on a device.

```
playLog(events, solution, words)                 -> { durationSeconds, events, rows }
openingAndFinish(log, words, numbers)            -> picks      // structured; 18.2
pickMoments(events, solution, words, checks, votes, numbers)
                                                 -> picks      // structured; 18.4
sentences(pick, windowSeconds)                   -> [{ key, args }]
picksBody(stored)                                -> the picks route's body; 18.4
```

- `pickMoments` takes `playLog`'s three inputs and not the log, because a play log has
  neither `seq` nor the wall clock, and the picker needs both: a check or a vote is placed
  on the solve clock by `seq` and wall time (section 4), and a break's gap is wall
  clock. It computes the play log itself, so there is one log. Grid squares, for
  RUN_SHARE, are the solution's squares.
- `picksBody` maps a stored row to the wire: the stored version as `pickerVersion`, and
  each pick's sentences from its facts and the stored window.

- `openingAndFinish` is the whole of version 0: the two picks that always fill, with
  their lead-ins. `pickMoments` takes over in 18.4, fills these two slots the same way
  around the picks it chooses, and runs the lead-in's clamp over its final list.
- `sentences` takes the window as a second argument because the window is stored once
  beside a room's picks and not in each pick (Storage, below). The opening and the
  finish state no window and take none.

- The purity of INV-9: no IO, clock, randomness or ambient identity. It imports
  `@crossy/engine` and nothing else, for `collapseIdle`, `solveTrace` and the
  comparator, so there is no second definition of a sitting or of correctness.
- `words` is the clue list as data (`{ number, direction, cells }`); `checks` and
  `votes` are rows as data with `seq` and epoch milliseconds; `numbers` is the table of
  5.7, passed in.
- Three boundary rules, in the form `.dependency-cruiser.cjs` already uses (`forbidden`
  entries with `from` and `to` path patterns; nothing there stops a package importing
  the engine):
  - `endgame-is-pure`: from `packages/endgame/src` (tests excepted) to anything but
    itself and the engine.
  - `endgame-only-in-api`: from anything but `apps/api` and the package itself to
    `packages/endgame` or `@crossy/endgame`. A device that imports it has left the
    contract.
  - `share-never-reads-keystrokes`: from `apps/api/src/share` to the keystrokes read
    model, transitively (`reachable`), so a barrel or a helper that hands the read model
    on is caught too. Test files are excepted from the transitive form, because the
    share route tests build the whole app, and are held to the direct ban by a companion
    entry, `share-tests-never-import-keystrokes`. This is the config's first rule
    between two folders of one app; the format allows it.

**Vectors** (`vectors/endgame/`, a new family with its README). Vectors keep
implementations and prose in agreement about meaning. Pinning numbers we expect to
tune, for a function with one implementation, would only make tuning expensive. So:

- `play-log.json`: deterministic facts with no tunables. The clock's zero on the first
  keystroke, with a wrong letter and with an erasure before the first correct letter; a
  seam collapsing to zero; `correct` and `first`, including a rebus first character; a
  word finished, broken and restored (one row, at the first completion); a word
  finished by a keystroke that is not a placement; two words finished on one keystroke;
  a last keystroke that finishes no word.
- `picks/`: the picker's mechanics, one small file a slot (`stall`, `holdout`,
  `clash`, `run`, `decision`, `break`) and one for choosing between slots
  (`choosing`). **Each file carries its own numbers, and each case overrides only the
  numbers it is about**, so a retune of the shipped defaults touches no vector. What a
  pass is, with the PASS_AFTER edge, an erasure and the typist's own run; what a go is;
  how each consequence is counted, the break's by `seq`; a top at CLEAR and just under
  it; a runner-up ignored for sharing a square or landing within APART; a runner-up that
  does not qualify and still empties the slot; the clash's runner-up of the top's own
  kind; a top with no runner-up; the ordering steps; the rows of 5.5; the cap; the
  lead-in and its clamp; a solo log; logs where only the opening and the finish fill; a
  check with a vote, with an electorate of one, and with none; both switches off.
  `picks/stored.json` pins the stored read: the version and the window come from the
  row.
- `opening-finish.json` (18.2, rewritten for version 2): the opening and the finish from
  a play log, each case carrying its own LEAD. The first letter, right or wrong, with and
  without an erasure before it, and a wrong first letter someone else replaced; a last
  keystroke that finishes two words, one and none; the lead-in and its clamp for these
  two; a solo log, an empty log, a log of erasures only, a log where nothing was ever
  correct, a square in no word.
- `sentences.json`: stored picks in, sentences out, every key at least once, and no
  wrong-letter value that is the typist.
- `sentence-keys.json`: the keys with their argument names and types (6.5).
- The shipped defaults are one constants table beside `PICKER_VERSION`, held to section
  5.7 by an ordinary unit test.

**Storage.** The keepsake is which moments were chosen. They are stored once per room
in an API-owned table, so a retune cannot change an old room behind its back (rule 11).

| `game_picks`     |                                                            |
| ---------------- | ---------------------------------------------------------- |
| `game_id`        | uuid, primary key, references `games`, `ON DELETE CASCADE` |
| `picker_version` | integer, not null                                          |
| `picks`          | jsonb, not null: `{ windowSeconds, picks }`                |
| `computed_at`    | timestamptz, not null, default `now()`                     |

- Migration 0016, the shape of `share_tokens` (0013). Single writer: the API (INV-7).
  Grants: `SELECT, INSERT, DELETE` to `crossy_api`, none to the session. No `UPDATE`: a
  stored row is final, and a grant without it carries no token the expand-only guard
  reads as bulk DML. Row level security on with no policy, and `SELECT` to
  `authenticated` so the deny-all is a live guarantee. Expand-only: a new table and one
  foreign key. In DESIGN.md section 9's single-writer list.
- **What is stored is the structured pick**: its kind and its facts (below), with
  `windowSeconds` beside them. Not the sentence keys. Sentences are derived on read by
  `sentences`, so wording can improve without re-picking, and storage depends on kinds,
  which are append-only: a kind is never removed or redefined.
- Written on the first read of a room's picks: compute, insert with
  `ON CONFLICT (game_id) DO NOTHING`, return what is stored. Two first reads at once
  compute the same picks.
- A retune bumps `PICKER_VERSION`. Rooms already stored keep their picks. Re-picking
  old rooms is a command the owner runs on purpose, never automatic: delete the room's
  row, and its next read picks it under the running version.
- Storage begins with version 1. Version 0 was never stored: it was the opening and the
  finish, untuned facts computed on read and held in a process cache. So a room read
  under version 0 has no row, and its first read after 18.4 deploys picks it under
  version 1 and stores it. Its opening and finish are the same facts; it gains whatever
  middle picks stand clear, and the finish's lead-in may clamp to a middle pick before
  it. No device keeps picks between reads, and none branches on the version.
- Version 2 (ruling 25) changes the opening and nothing else. A room stored by version 1
  keeps its `first-square` opening at the first placement, and on read it loses only its
  first-word sentence. Moving those rooms' openings to the first letter is the owner's
  command, run on purpose after version 2 deploys: delete the rows version 1 stored
  (`DELETE FROM game_picks WHERE picker_version = 1`), and each room's next read picks it
  under version 2.
- Nothing letter-shaped is stored (INV-6).

The stored pick. Every pick has `slot`, `kind`, `atSeconds`, `fromSeconds`,
`playFromSeconds` and `cells`, then:

| `kind`         | Facts                                                                                                                                         |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `first-letter` | `userId` (typed the first letter, right or wrong), `clue`                                                                                     |
| `first-square` | version 1 only: `userId`, `clue`, `firstWord: { clue, atSeconds } \| null`; no sentence reads `firstWord`                                     |
| `silence`      | `gapSeconds`, `userId` (typed next), `erased`, `clue`, `followed \| null`                                                                     |
| `no-placement` | `gapSeconds`, `typed`, `userId` (placed next), `clue`, `followed \| null`                                                                     |
| `wrong-letter` | `stoodSeconds`, `userId \| null` (who replaced it, never who typed it; null when the typist did), `erased`, `clue`, `passes`, `wordsFinished` |
| `written-over` | `userId`, `count` (distinct squares, not keystrokes), `ownerId \| null`, `restoredSeconds`, `stayedWrong`                                     |
| `traded`       | `userIds` (two), `count`, `clue`                                                                                                              |
| `run`          | `userId`, `count`, `wordsFinished`                                                                                                            |
| `check`        | `userId`, `vote: { approvals, electorate } \| null`, `marked`, `clearedSeconds`                                                               |
| `vote`         | `userId`, `calledSeconds`, `approvals`, `electorate`, `outcome` (`failed` or `cancelled`)                                                     |
| `break`        | `gapSeconds` (wall clock), `userId` (typed first), `sitting`, `followed \| null`                                                              |
| `last-square`  | `userId`, `clue`, `finished` (zero, one or two clues, across first)                                                                           |

A consequence under its floor is stored as null, and `stayedWrong` is stored, so a later
change to a floor does not reword a stored room. `followed` is the count of placements in
the window, or null. A check that marked nothing stores 0 for both `marked` and
`clearedSeconds`. The types are `packages/endgame/src/pick.ts`.

**API** (`apps/api`, Archive module). Two read models beside `analysis.ts`,
`keystrokes.ts` and `picks.ts`. Both read `cell_events` under the existing grant, through
one shared read, `play-log-inputs.ts`; neither imports the other. The picker also reads
`check_events` and
`check_vote_events`, which the API role could not read before Wave 18.1: migrations 0012
and 0014 give `crossy_session` its grant and `crossy_api` none. Migration 0015, expand-only,
adds `GRANT SELECT` on each to `crossy_api`, the shape of 0005 and 0008. The session stays
the single writer of both.

**Copy** (`copy/endgame.yaml`, platforms web, ios and android; never `server`): the keys
of 6.3 and the surface's chrome.

**Devices** (web, iOS, Android): everything in `ENDGAME-SURFACE.md`, and looking up and
formatting sentences. Nothing else. A device that finds itself deciding which moment
matters, or which sentence applies, has left the contract.

## 9. What it replaces

| Platform    | Today                                                                                                      | After                                                         |
| ----------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Web desktop | the rail's Analysis tab (stat trio, legend, ribbon with its replay transport, titles); the dock at 2200 px | the board where it was, the play in the clue rail's cell      |
| Mobile web  | a 75dvh sheet over a dimmed board; no replay                                                               | the board where it was, the play where the tray and keys were |
| iOS         | the glass panel that melts open over the board after the bloom; the gold Analysis pill on reopen           | the board where it was, Paper below it                        |
| Android     | the Analysis door and its modal sheet                                                                      | the board where it was, the play in the bay                   |
| Abandoned   | one quiet line                                                                                             | unchanged                                                     |
| Share       | the card and `/s/{token}`                                                                                  | unchanged in this phase                                       |

The Share card action moves from the panel's eyebrow to the room's bar. The clue list
stays reachable where each platform has it today, with the play in the Analysis panel's
place (open question 9). On iOS and the web it stands in the endgame room's bar, and a
chosen clue opens that word's Story (ENDGAME-WEB-ROOM-PROTO.md, "Promoted").

**Picks are the one source of "what mattered".** The bundle's `moments` and `titles`
are the old story, and they retire with the old panels: nothing new reads them. The
share card is their last reader. Re-basing the card on picks is a named follow-up,
outside this phase; the two-route split is what makes it possible.

**The bundle stays whole until then.** `GET /games/{id}/analysis` loses no field in this
phase. Shipped iOS and Android builds read `owners`, `momentum`, `moments`, `sequence`,
`titles` and `sittings` for the panel they still have. The server's card and share page
read `owners`, `titles`, `sequence`, `momentum.durationSeconds` and `sittings.count`,
and web builds its card from the same bundle. Removing a field is a later contract
step, taken once no shipped reader remains.

**Recorded rulings this supersedes**, as each platform's old panel retires: R2, R6's
eight-second sweep on the ribbon and its exclusion of mobile web (its "on demand, never
auto-play" stands), REPLAY.md's "will not ship letters", and R4 for as long as titles
are out. R5 is open question 8. R1, R7, R8, R10 and R12 stand. R13's gate now covers
the picks route, and the keystrokes route has a tighter one.

## 10. Build order (ROADMAP Phase 18)

The play, the word detail, the opening and the finish ship first. The four middle
slots, the decision and the break join when the owner has signed the table. **The
owner's signature blocks 18.4 and nothing else.**

- **18.0** the two documents, the RETHINK rulings, the roadmap entry.
- **18.1 The keystrokes route.** `vectors/endgame/play-log.json` and its README; the
  package with `playLog` and its two boundary rules; the route with its gate and INV-6
  tests and the share boundary rule; the `PROTOCOL.md` row. Also the grant for
  `check_events` and `check_vote_events`, so the owner's next export can include them.
- **18.2 The picks route, first cut.** The opening and the finish only, computed on
  read, version 0 (`openingAndFinish`, `opening-finish.json`). `sentences`,
  `sentences.json` and `sentence-keys.json`, and the structured pick's types for every
  kind. The **whole** key set of 6.3 lands in `copy/endgame.yaml` here, with its drift
  test, including the keys of kinds not yet emitted, so no shipped device meets an
  unknown key when the middle slots arrive. The `PROTOCOL.md` row. The surface's chrome,
  the sentence join among it, waits for 18.3.
- **18.3 Web.** The surface of `ENDGAME-SURFACE.md`. Ships after 18.1 and 18.2, without
  waiting for the gate. Pinned on the 2026-12-10 surface on 2026-12-12 while iOS went
  first; the owner lifted the pin on 2026-12-13, and the room took iOS's design
  (`ENDGAME-WEB-ROOM-PROTO.md`, "Promoted").
- **18.4 The middle slots.** Independent of the native waves.
  - **The gate: the owner signs the table of 5.7.** Tuning has had its first pass
    (5.6). What remains, in order: the decision slot is run over real checks and votes,
    which needs 18.1's grant and a fresh export; the owner reads the per-game audit and
    watches real rooms play; open questions 1 to 5 are answered; the owner signs. Real
    games stay on the owner's machine: the prototype's tool prints counts only and
    writes the audit beside the games file, and no game, name or letter enters the
    repository.
  - Then: `vectors/endgame/picks/`; `pickMoments` with its constants table and
    `PICKER_VERSION` 1; the `game_picks` migration and the stored read; the
    `PROTOCOL.md` amendment. No device changes: the keys are already shipped.
  - Built 2026-12-12 after the owner answered questions 1 to 5 (rulings 20 to 24). The
    decision slot was run over real checks and votes the same day (5.6). Open before
    version 1 is switched on: the owner's read of the real holdout sentences (ruling
    22), in the audit written beside the export.
- **18.5 iOS** and **18.6 Android.** Each after 18.1 and 18.2, each with an owner
  device review, since the feel of the log under a thumb cannot be judged in a browser.
  iOS's review produced the redesign of 2026-12-12, which goes to TestFlight first
  (`ROADMAP.md` 18.5.1 to 18.5.7). Android, pinned with the web on 2026-12-12, stays
  dark behind its opt-in; its clock and the 2026-12-13 rulings have landed, its touch,
  word view and layout are still the 2026-12-10 surface (`ENDGAME-SURFACE.md` Appendix A).
- **18.7 Retire.** Per platform, after its endgame ships: the Analysis panel, the
  ribbon, the legend and isolation, the titles list, the ribbon replay, their catalog
  keys and tests. `ANALYSIS.md`, `REPLAY.md` and `TITLES.md` shrink to what the bundle
  and the share card still need. The bundle is not touched.

Named follow-up, outside this phase: the share card re-based on picks.

## 11. Open questions for the owner

About the rule, from the real games. These five were the gate for 18.4. **Answered by
the owner on 2026-12-12**, each as recommended, with question 4 built behind a switch
(rulings 20 to 24).

1. **The busiest game gets the fewest picks.** The 1,871-keystroke room lands only the
   opening and the finish, because in a long busy game nothing stands clear. Three
   options: leave it; an absolute escape (a stall of 10 percent of the solve fills its
   slot whatever its runner-up); or, when several candidates qualify and none stands
   clear, the slot tells their count as one fact ("Nobody typed for 3:00 or more 5
   times."). The count was measured. With it on, of 37, the stall fills in 27, the
   holdout in 28, the clash in 22 and the run in 32; 3, 1, 6, 10, 11 and 6 games have 2
   to 7 picks; 43 counted facts appear in 26 games. That undoes the spread the rule was
   tuned for. Recommended: leave the slot empty, and revisit a narrower form (for
   example only when a game would otherwise have no middle pick) after the owner has
   watched real rooms. A counted fact, if ever adopted, needs its own kind and keys.
   **Answered 2026-12-12: leave it** (ruling 20).
2. **1.25 as "clear".** At 1.5 the typical game has 3 picks. Recommended: keep 1.25.
   **Answered 2026-12-12: kept** (ruling 21).
3. **Whether the holdout earns its slot.** 17 of 37 games get one, and each is a
   sentence about a wrong letter. Recommended: keep it through the owner's read of
   those 17 sentences; if they read as blame, the slot goes and the cut has seven.
   **Answered 2026-12-12: kept for now, behind its own switch**; the owner reads the
   real sentences before version 1 is switched on (ruling 22).
4. **The decision slot is untested on real games.** Recommended: run it over real
   checks and votes before `picks.json` is written, as the gate says. **Answered
   2026-12-12: build it as specified, marked untested, behind its own switch** (ruling
   23). Run over the export of 2026-12-12 the same day (5.6).
5. **The clash's runner-up.** A `traded` candidate that fails its own qualification can
   still stand as runner-up and empty the slot against a written-over go, comparing
   switches with keystrokes. Options: draw the runner-up only from candidates that
   qualify; draw it only from the top's own kind in the clash slot; leave it.
   Recommended: the top's own kind, since the two measures are not the same unit. The
   14 of 37 in 5.6 was measured with the rule as written. **Answered 2026-12-12: the
   top's own kind** (ruling 24).

About the rest. Each has its default in the text, applied in version 1.

6. **"You" or the name.** RETHINK section 5 says "You" for the viewer. The prototype
   names everyone, and this follows it: one sentence on every screen, readable aloud,
   no second set of keys.
7. **Does the clash name who wrote over?** Ruling 15 keeps the typist of a wrong letter
   out of sentences. "Bo wrote over 3 finished squares that Ada placed" names Bo. This
   treats writing over as an act on a finished square, the teasing RETHINK 2.1 wants,
   and keeps the name. Struck, the sentence becomes "3 finished squares were written
   over".
8. **The board at rest.** The prototype rests on the crisp tint; R5 ruled a blurred
   field. Default: crisp, so the board reads the same at rest and in play and the pick
   dots sit on squares with edges. This overturns R5.
9. **The clue list and the Share action.** Defaults in section 9. The word detail
   already shows a word's clue; the full list may not need to survive on phones.
10. **Tap on the board during play** skipped; it did not open a word. The prototype's play
    opened the word; taking tap-to-skip from another variant forced the choice. **Answered
    by the owner on 2026-12-13**: tap-to-skip was "undefined behavior", and a tap on the
    board opens the word, play running or not (`ENDGAME-SURFACE.md` section 2.4).
