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

Version 3 of the picker (2026-12-16, section 5.8) adds a second tier: a few full moments,
each with a caption, and one-line beats that never stop or slow the play, as many as the
play's length allows. It adds nine kinds, spacing, an end zone and caps, and every pick on
the wire gains its tier and a one-line short form. Sections 5.1 to 5.7 still define the
candidates it chooses from; versions 1 and 2 are kept as their record.

Titles (section 5.9) return, recomputed from the log as the owner allowed in ruling 5.
Version 2 (2026-12-18, rulings 40 to 47) plays up to five moments after the last square,
the rarest last, each a fun name over a counted fact, from a catalogue of kinds whose bars
were set on real solves. They are chosen once with the picks and ride the picks route as an
additive field. The engine, the wire and the copy are built; the clients follow.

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
   the picks. (They returned as section 5.9: rulings 33 to 39, then 40 to 47.)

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

**Owner rulings, 2026-12-15 and 2026-12-16 (picker version 3).** Recorded, not reopened.
Section 5.8 is their mechanics.

26. Two tiers. Full moments: quiet then; surge, with run as its one-person form; many
    hands; wiped and back; the check; the last square, with full but not done and two
    hands at the end as its variants; and the break when there is one. Beats: the first
    letter, everyone in, halfway, the long one, two at once and ten to go. A full kind
    that does not win a full place may be told as its beat.
27. The budget is the play's seconds over 5.5, held between 3 and 12. Full places: at
    most 4 in the middle plus the finish on a daily, 1 plus the finish on a mini. The
    finish, the first letter and ten to go always fire. Full order: many hands, surge or
    run, quiet then, wiped and back, the check, the break.
28. At most 2 full moments of the trouble group, a second only after any qualifying high
    has its place. The wrong letter is a beat. The person who wrote over is still named.
29. A full place needs a clear winner (CLEAR, ruling 20 kept for full moments). A kind
    whose top is not clear is told as a beat.
30. Spacing: any two moments at least 16 keystrokes or 4 percent of the log apart, two
    full moments twice that. Nothing but the finish opens in the last 12 keystrokes or
    4 seconds of play.
31. Caps: one full per kind; two beats per kind, one each for halfway, everyone in and
    ten to go; never the same kind twice in a row. Over budget, beats go first, lowest
    measure first, never the fixed three; a full moment is never dropped for a beat.
32. A line may use the verb the room would use ("wiped", "back") when the fact under it
    is still a count. A moment may credit a pair.
33. After the replay on a phone (2026-12-16): the budget by the play's length stands
    (ruling 27). Ten to go is always the last ten squares, so it is the one pick beside
    the finish that the end of ruling 30 holds.

**Owner rulings, 2026-12-15 and 2026-12-16 (titles).** Recorded, not reopened. Section 5.9
is their mechanics.

33. Credits for acts, for people. A room title over the finished board when one is earned,
    and none when nothing earns it. Credits people share, phrased from a moment. (Its "no
    role nouns" and "in plain words" were overturned by ruling 39.)
34. Everyone who placed a square gets a meaningful title: something specific they did in
    this game, a real word, a region, or a count with context. A title that could belong to
    anyone in any game is too weak.
35. Each person gets their single most telling act, never a rank. No "most", no shares,
    nothing that compares people. Rooms may be compared; people never. The quietest player
    is credited with their best word, made specific where it mattered.
36. No two people take the same kind of title in one game, except a credit they share. One
    personal title each, plus any shared credit they are in.
37. Someone who joined and placed nothing gets a bow: their name and colour, no title. A
    solver alone gets a title, and the room can earn a room title.
38. Where titles show: credits roll on the TV after the last square; they close the log on
    phones; the public share card carries the room title only, never a personal title; the
    room title also shows on the Rooms screen's recently solved cards. The owner approves
    the voice on a sheet of realistic rooms before any of it merges.

**Owner ruling, 2026-12-17 (the titles' voice).** Recorded, not reopened.

39. Titles are fun and whimsical, not a descriptor of fact. Role nouns, nicknames and
    playful names are wanted ("The closer", "Mayor of the southeast"). The fact stays,
    true and counted, as the small line under the name.

**Owner rulings, 2026-12-18 (titles version 2).** "Let's implement": the measured catalogue
replaces the first titles. Recorded, not reopened. Section 5.9 is their mechanics. Ruling 40
overturns 34 and 36, and the bow of 37; 38's room title has no counterpart (section 11,
question 11).

40. No title for everyone: "everyone gets a title can be dropped". Nobody is padded in.
41. Kinds too rare to count on become hidden achievements later, not now.
42. Names are fun and whimsical over a counted fact, and the lines talk like a human.
43. Up to five titles.
44. The reveal is the title, the deed, a beat, then the name: "no guessing" before it.
45. Never compare or rank people.
46. Time reads in rounded prose.
47. The closing line is "We solved it."

**Owner rulings, 2026-12-19 (titles after they shipped).** "Your recs are ok." Recorded, not
reopened. Rulings 48 and 49 make defaults 20 and 21 rulings; 50 and 51 are mechanics in 5.9.

48. Fixed names: one name a kind, no pools (was default 20).
49. Don't leave one out (was default 21): 5.9, step 5.
50. The quiet phone hides the colours. With a TV in the room, a phone's own board shows no one's
    colour until its reveal is over, so nothing on it says who before the TV names them.
51. No bisque at rest. Once the reveal is over, only squares a person earned stay as tiles,
    glazed; the room's moment leaves none.

**Owner ruling, 2026-12-19 (the quiet phone, further).** Asked whether the log's rows and the
live finish's bloom should stay plain too: "sure". Recorded, not reopened; 5.9 has the mechanics.

52. The quiet phone keeps everything plain. Ruling 50 reaches past the board: until the reveal
    is over, the log's rows under the board show no one's colour, and the live finish's bloom
    on the phone plays in no one's colour.

**Owner rulings, 2026-12-19 (the titles ceremony).** "The title awards show should show up after a
game always if there are awards. It should not let folks scroll and always show on the TV." Then:
"The awards ceremony should be ephemeral. It should always show on finish on participating devices
at the moment of finish but not forcibly post hoc." Recorded, not reopened. 5.9 holds the mechanics.

53. At the finish it is a ceremony. On every device that saw the finish land, a room with titles
    plays the reveal, and nobody skips it: no tap, no key, no scroll, nothing behind it reachable.
    The TV always stages it.
54. Never forced afterwards. Opening a finished room never plays the reveal by itself. Play again
    stays, and a person rewatching can step out of it.

**Owner rulings, 2026-12-19 (the titles package).** Three prototypes put to the owner, each a yes
to the proposal as made. Recorded, not reopened. 5.9 holds the mechanics.

55. The Marquee: titles after the finish. Once the ceremony is over, the room's titles stand as a
    credits row in the room's head ("The proofreader · Mara", "The seesaw · Ivo and Sena"), each
    a control that plays its title's moment alone on the reveal stage. On a phone the lead title
    shows with "+N", which opens the rest. Titles stay off the share card (ruling 38). The
    animals standing on the board are the where. The clue list's Titles section stays as the
    full list. Not taken: place cards on the board, a cast list on the people chips, titles on
    the share card.
56. Fired late. At the finish the board turns to bisque, unglazed porcelain kiln tiles, which is
    also the quiet phone's plain state in place of the grey bloom. Through the reveal each title
    glazes its own squares at its name and they stay glazed; under the closing line the rest of
    the board glazes in one wave; then the board rests on the flat mosaic with the titles'
    squares kept glazed. Never a fully glazed board at rest: it reads as coloured grid tiles.
57. The animals. A porcelain animal for every kind, Fable's 28, with ink-dot eyes. Thrown: the
    deed's last tile is pulled up into the animal, turning, in bisque, and a clear glaze runs down
    it at the name: matt bisque turns to shining white porcelain, in no one's colour, whoever the
    title names. A title with no squares brings its own spare tile in the caption band. At rest each stands at four fifths size on the free black square nearest its deed (the
    nearest the middle for a squareless title), never covering a letter; a board with no black
    square free gets a shelf under it.
    Rewritten 2026-12-25, the owner looking at the animals: "i think we should remove all the
    colour from the animals, even for todays' ceremony". Superseded: "the glaze runs down it at
    the name. A shared title glazes it in each named person's colour in equal bands, the room's
    own in everyone's colours". The board's squares and the name keep the person's colour.
58. Android's Studio room card takes Crossy's warm grey, as iOS and the web have it, in place of
    Material's lavender.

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
20. Fixed names (titles, 2026-12-18): one name a kind, no pools. Each kind's alternate is
    kept in its copy note, to swap in. Ruled 2026-12-19 (ruling 48); its vectors are
    `keys.json`'s `kinds` and `lines.json`.
21. Don't leave one out (titles, 2026-12-18): when the titles name everyone but one person
    and that person earned any kind, the lowest pick gives way to their best; in a pair, a
    title naming both outranks a title naming one. Someone who earned nothing stays out
    (5.9, step 5). Ruled 2026-12-19 (ruling 49); its vectors are `choose.json`'s four "don't
    leave one out" cases.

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

**Deliberately absent.** Any ranking or comparison of people (R1). Titles, until section
5.9, which brings them back as moments that rank nobody. The stat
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
  (`solveTrace`). For a rebus, its first whole answer (`FIRST-CORRECT.md`). One per square. Its author is the square's **owner**.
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
24). Version 3 raised RUN_FLOOR from 6 to 8 and RUN_SHARE from 4 to 5 percent, retired
MAX_PICKS, and added the rows after RUN_IN (section 5.8). They ship as one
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
| RUN_FLOOR           | 8     | placements by one person in the window                            |
| RUN_RATIO           | 2     | times `usualWindow`                                               |
| RUN_SHARE           | 5%    | of the grid squares                                               |
| CLEAR               | 1.25  | the top's measure over its runner-up's, for a middle slot to fill |
| APART               | 20 s  | two candidates closer than this are one moment                    |
| WINDOW              | 60 s  | the consequence window                                            |
| CONSEQUENCE_MIN     | 3     | placements for a stall's or a break's consequence to be stated    |
| MAX_PICKS           | 7     | version 2's cap; version 3 has the budget                         |
| LEAD                | 2.5 s | the lead-in before an instant pick                                |
| RUN_IN              | 1 s   | the lead-in before a stretch of typing begins                     |
| BUDGET_RATE         | 5.5 s | play seconds a pick (5.8)                                         |
| BUDGET_LEAST        | 3     | the budget's floor                                                |
| BUDGET_MOST         | 12    | the budget's ceiling                                              |
| BUDGET_KEY_RATE     | 8     | keystrokes a play second, the play's KEY_RATE                     |
| BUDGET_PLAY_FLOOR   | 12 s  | the least a play's keystrokes take, the play's PLAY_FLOOR         |
| BUDGET_PLAY_CEIL    | 75 s  | the most they take, the play's PLAY_CEIL                          |
| FULL_MINI           | 1     | full places in the middle on a mini                               |
| FULL_MIDI           | 2     | on a midi                                                         |
| FULL_DAILY          | 4     | on a daily                                                        |
| MINI_SQUARES        | 50    | a grid of this many squares or fewer is a mini                    |
| MIDI_SQUARES        | 140   | up to this many, a midi; more, a daily                            |
| SPACING             | 16    | keystrokes between two moments                                    |
| SPACING_SHARE       | 4%    | of the log's keystrokes, when more than SPACING                   |
| SPACING_FULL        | 2     | times the spacing, between two full moments                       |
| END_KEYS            | 12    | the end zone's keystrokes                                         |
| END_PLAY            | 4 s   | the end zone's play seconds, when more keystrokes than END_KEYS   |
| TROUBLE_MAX         | 2     | full moments of the trouble group                                 |
| BEATS_PER_KIND      | 2     | beats of one kind                                                 |
| SURGE_WINDOW        | 30 s  | `BURST_WINDOW_MS`                                                 |
| SURGE_FLOOR         | 12    | placements by anyone in the window                                |
| SURGE_SHARE         | 6%    | of the grid squares                                               |
| SURGE_RATIO         | 2     | times the room's middle window                                    |
| SURGE_PEOPLE        | 2     | people in a surge                                                 |
| SURGE_EACH          | 3     | placements each of them made in it                                |
| HANDS_MIN           | 5     | squares in a many hands word                                      |
| HANDS_WINDOW        | 90 s  | its first placement to its last                                   |
| HANDS_PEOPLE        | 3     | people who had placed a square, for the everyone rule             |
| HANDS_PAIR_SWITCHES | 2     | changes of owner along the word, in a room of two                 |
| WIPED_MIN           | 3     | distinct squares in a wiped and back                              |
| TWO_MIN             | 5     | squares in each word of two at once                               |
| TWO_SOLO_MIN        | 7     | the same in a game one person placed                              |
| LONG_MIN            | 10    | squares in the long one                                           |
| EVERYONE_MIN        | 2     | people who placed a square, for everyone in                       |
| EVERYONE_SHARE      | 25%   | of the solve: after it, the last arrival is late                  |
| HALFWAY_MIN         | 30    | grid squares for a halfway                                        |
| TO_GO               | 10    | squares left at ten to go                                         |
| TWO_HANDS           | 1 s   | the last two placements, two people's, this close                 |
| FOUND_AFTER         | 15 s  | a full grid with a wrong square, solved this long after or more   |

### 5.8 Version 3: two tiers

Version 3 tells two tiers of moment (rulings 26 to 32). A **full moment** keeps the
caption the play has always had. A **beat** is one short line at its own moment that
never stops or slows the play (`ENDGAME-SURFACE.md` section 2.8). More moments are told
without more stopping: as many as the play's length allows. The candidates of 5.2 are
read unchanged; this section adds kinds and replaces the choosing of 5.3 for version 3.
`vectors/endgame/picks/v3/` pins it; `packages/endgame/src/pick-v3.ts` is the code.

**The kinds.** Each pick is one kind; a kind and its forms are one **family** for the
caps and the order (run is surge's family, a vote the check's). A candidate's
**strength** is its measure over the bar it had to reach, 1 at the bar, so beats of
different kinds compare.

| Kind            | Tier        | Slot       | A candidate, and when it qualifies                                                                                                                                                                                                                                                 | Measure (clear test) | Strength                     |
| --------------- | ----------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- | ---------------------------- |
| `first-letter`  | beat, fixed | `opening`  | 5.2's opening                                                                                                                                                                                                                                                                      | none                 | fixed                        |
| `many-hands`    | full        | `hands`    | at a word's finish: HANDS_MIN squares or more, owned by everyone who had placed a square by then when they number HANDS_PEOPLE or more; where two had, both, with HANDS_PAIR_SWITCHES changes of owner along the word. Its placements fall within HANDS_WINDOW. Told at its finish | changes of owner     | length over HANDS_MIN        |
| `surge`         | full        | `run`      | the room's densest SURGE_WINDOW, then the next without its placements, while SURGE_FLOOR or more. Qualifies at the largest of SURGE_FLOOR, SURGE_SHARE of the grid and SURGE_RATIO times the room's middle window, with SURGE_PEOPLE people placing SURGE_EACH or more in it       | placements           | placements over its bar      |
| `run`           | full        | `run`      | 5.2's run; its full place only when no surge stands clear                                                                                                                                                                                                                          | 5.2's                | placements over its bar      |
| `silence`       | full        | `stall`    | 5.2's stall, both kinds, competing as in 5.3: quiet, then                                                                                                                                                                                                                          | 5.2's                | the gap over its bar         |
| `no-placement`  | full        | `stall`    | the same                                                                                                                                                                                                                                                                           | 5.2's                | the gap over its bar         |
| `written-over`  | full        | `clash`    | 5.2's go, wiped and back: qualifies at WIPED_MIN distinct squares, all right again under RESTORE_FLOOR. A go that stayed wrong is no moment                                                                                                                                        | distinct squares     | squares over WIPED_MIN       |
| `check`         | full        | `decision` | 5.2's check, taking its first as in 5.3                                                                                                                                                                                                                                            | none                 | 1                            |
| `break`         | full        | `break`    | 5.2's break, taking its first; a later seam is a beat                                                                                                                                                                                                                              | none                 | 1                            |
| `wrong-letter`  | beat        | `holdout`  | 5.2's holdout, qualifying as there                                                                                                                                                                                                                                                 | none                 | passes over PASSES_MIN       |
| `vote`          | beat        | `decision` | 5.2's failed or cancelled vote                                                                                                                                                                                                                                                     | none                 | 1                            |
| `everyone-in`   | beat        | `everyone` | when EVERYONE_MIN people placed a square, the placement that gave the last of them their first; `late` when after EVERYONE_SHARE of the solve                                                                                                                                      | none                 | 1                            |
| `halfway`       | beat        | `halfway`  | on a grid of HALFWAY_MIN squares or more, the placement numbered half the grid, rounded up                                                                                                                                                                                         | none                 | 1                            |
| `long-one`      | beat        | `long`     | the grid's longest word, LONG_MIN squares or more, at its first completion; the first finished on a tie                                                                                                                                                                            | none                 | length over LONG_MIN         |
| `two-at-once`   | beat        | `double`   | a keystroke that finishes an across and a down word, each TWO_MIN squares or more, whose other squares share no owner. In a game one person placed, TWO_SOLO_MIN and no owner rule                                                                                                 | none                 | the shorter over its minimum |
| `ten-to-go`     | beat, fixed | `togo`     | the placement after which TO_GO squares are left, always: the count is TO_GO on every grid, and the pick stays where it lands, inside the end zone too. None on a grid too small to leave that many                                                                                | none                 | fixed                        |
| `last-square`   | full, fixed | `finish`   | 5.2's finish, when neither variant below holds                                                                                                                                                                                                                                     | none                 | fixed                        |
| `two-hands`     | full, fixed | `finish`   | the finish when the last two placements are two people's, TWO_HANDS apart or closer, the last of them the last keystroke                                                                                                                                                           | none                 | fixed                        |
| `full-not-done` | full, fixed | `finish`   | the finish, when two hands does not hold, if every square first held a letter with one or more wrong and the solve ended FOUND_AFTER or more later                                                                                                                                 | none                 | fixed                        |

`traded` is not a candidate in version 3. The room's middle window is `q(0.5)`, over
every placement, of anyone's placements in the SURGE_WINDOW starting at it.

**The budget.** The play's length is the keystrokes' play on the Metronome clock
(`ENDGAME-SURFACE.md` 7.1, beats left out): the keystrokes over BUDGET_KEY_RATE, held
between BUDGET_PLAY_FLOOR and BUDGET_PLAY_CEIL. The budget is that over BUDGET_RATE,
rounded down, held between BUDGET_LEAST and BUDGET_MOST. It counts every pick. Full
places in the middle are FULL_MINI, FULL_MIDI or FULL_DAILY by the grid's squares; the
finish and the break are outside them.

**The end zone.** The last END_KEYS keystrokes, or as many as END_PLAY play seconds
holds if more. No pick but the finish and ten to go lands there. Ten to go is the end's
own countdown: it is the last TO_GO squares on every grid (owner ruling 2026-12-16; an
earlier draft moved it out of the zone and stated what was left there, so a long room
read "19 to go").

**Spacing.** A pick holds keystrokes. A full moment of a kind told while it happens
(the stall, the run, the surge, wiped and back) holds its stretch, its first keystroke
to the one it lands on; every other pick, and every beat, the keystroke it lands on; a
check or a vote, the last keystroke before it. Two picks are apart by the keystrokes
between what they hold, none when they overlap. Two moments need SPACING, or
SPACING_SHARE of the log if more; two full moments need SPACING_FULL times that. Two
picks never share a slot and a time, so their log rows' keys stay apart.

**Choosing.**

1. **The fixed three:** the first letter and ten to go as beats, the finish (in its
   form) as a full moment. Nothing checks them.
2. **Full moments**, one family at a time, in the order many hands, surge or run, quiet
   then, wiped and back, the check, the break. The family's top must qualify and stand
   clear of its runner-up (5.3: APART, no shared square, CLEAR); the surge's top is
   tried before the run's. The check and the break take their first, with no clear
   test. The top takes a full place when one is left (the break always may), when it is
   not trouble or the trouble group (wiped and back, the check) holds fewer than
   TROUBLE_MAX, and when it fits: out of the end zone, spaced from every pick, and
   neither of its neighbours in time order of its own family. Highs come first in the
   order, so a second trouble moment is admitted only after every qualifying high has
   had its chance.
3. **Beats.** Every qualifying candidate that took no full place, of every family, and
   the beat-only kinds, by strength, then family order (opening, everyone in, many
   hands, surge, quiet, wiped, check, break, wrong letter, two at once, the long one,
   halfway, ten to go), then the earlier, then the lower first square. Family order
   before time means a full kind told as a beat wins a tie with a beat-only kind: on a
   synthetic two-sitting room, time first lost the break to a halfway beside it. Each is taken while
   the picks number under the budget, up to BEATS_PER_KIND of its family (one halfway,
   one everyone in, one ten to go), when it fits as a beat. So over budget the weakest
   beats are the ones not told, and a full moment is never dropped for one.
4. **The order and the lead-ins.** Time order, ties in slot order (opening, everyone,
   stall, holdout, clash, run, hands, double, long, halfway, togo, decision, break,
   finish). Lead-ins as in 5.4, a surge's as a run's.

The fixed three and the full moments stand past the budget when they alone exceed it: on
a mini of 12 seconds' play the budget is 3, the fixed three, and a full moment there is a
fourth.

**Where the rulings left a choice**, this document chose, each a number or a line to
change:

- **The trouble group** is wiped and back and the check, the full kinds about something
  wrong. With one full place a kind it holds two, so TROUBLE_MAX of 2 does not bind at
  the shipped numbers; it binds if quiet is counted as trouble or the cap is lowered.
- **The break** sits outside the middle's full places ("plus the break").
- **A midi** gets FULL_MIDI, 2, between the mini's 1 and the daily's 4.
- **Play seconds** are the replay's keystroke play, so a daily of median length (about
  390 keystrokes) plays 49 seconds and its budget is 8; from 528 keystrokes the budget
  is at its ceiling of 12.
- **A surge or a run beat** is told at its last placement, the line the board has just
  shown.

**Version 3 on the wire** (section 7.2, PROTOCOL.md section 14, additive): each pick
carries its `tier` and its `short`, one sentence. A version 3 pick stores its `tier`;
a pick stored by an earlier version has none and is full.

### 5.9 Titles

Rulings 40 to 57. `vectors/endgame/titles/` pins them;
`packages/endgame/src/titles.ts` is the selection, `titles-detect.ts` the kinds,
`titles-log.ts` the replay they share and `titles-body.ts` the words. This is version 2
(`TITLES_VERSION`). Version 1, a title for everyone, never reached a deployed database.

A title is a moment and the people in it: a fun name over a counted fact. After the last
square the reveal plays up to five, the rarest last, then the curtain call and the closing
line, "We solved it." Nobody is padded in: a room that earned two hears two, and a room
that earned none hears none.

**Four families.** A **feat** is one person's award; its line is a citation that starts
with For. A **moment for two** names both people, landing together at the same size. A
**grid-shaped** moment is something only this grid could show, and names everyone in it. A
**room** moment is the whole room's: it names nobody, and the cast stands at the beat.

**The kinds.** 28 can play in the reveal. `kinds.json` holds each one's floor, the least
that makes its line worth saying, and its story; a candidate under its floor does not exist.
Short windows are measured on the solve clock with a seam at every sitting, so none reaches
across a break; breaks and sittings are wall clock.

| Kind           | Family | A candidate (its floor)                                                                                                                                            | Measure, larger is rarer                  | Story    |
| -------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------- | -------- |
| `sprinter`     | feat   | one person's placements, each within 2.5 s of their last, eight or more, not all in one answer                                                                     | placements                                |          |
| `headliner`    | feat   | every square of an answer of 7 or more among the grid's six longest, one person, first to last inside 30 s                                                         | length, less one a 3 s                    |          |
| `ice-breaker`  | feat   | the placement that ended 60 s or more of one sitting with no new right square; not if five silent minutes lie inside, nor if the game's last keystroke ends it     | seconds                                   | quiet    |
| `can-opener`   | feat   | the same from 45 s, then five or more placements by anyone in the next 60 s                                                                                        | placements after                          | quiet    |
| `saboteur`     | feat   | one go (keystrokes within 5 s) typing over or erasing three or more right squares someone else placed                                                              | squares, plus 0.9 for coming back at once | wipe     |
| `proofreader`  | feat   | one pass (fixes within 20 s) putting right three or more wrong letters someone else left standing 30 s; erasing one and typing the right letter within 10 s counts | squares                                   |          |
| `referee`      | feat   | an accepted check called by this person (the vote's proposer), with a wrong square standing, in a room of two or more                                              | wrong squares standing                    | check    |
| `house-sitter` | feat   | a sitting with one typist, ten placements or more, in a shared game of two sittings or more                                                                        | placements                                | sittings |
| `bloodhound`   | feat   | the grid full with a wrong square 60 s or more before the finish, and one person typed the last right letter in every wrong square                                 | seconds                                   | finish   |
| `closer`       | feat   | the last square, one to go for 20 s or more, no hunt, in a room of two or more                                                                                     | seconds                                   | finish   |
| `safecracker`  | feat   | one square written four times or more by one person inside 90 s, nobody else touching it, the last its placement                                                   | tries                                     |          |
| `cavalry`      | feat   | a first keystroke after half the squares were placed, then eight placements or more                                                                                | placements                                |          |
| `seesaw`       | pair   | an answer of four or more placed by exactly two people inside 90 s, three handoffs or more in the order its squares went in                                        | handoffs                                  |          |
| `pillow-fight` | pair   | one square, two people's letters alternating, each within 60 s, three switches or more; two right letters in a row are no switch                                   | switches                                  |          |
| `jinx`         | pair   | a placement, and another person's same right letter in the square within a second                                                                                  | 1000 less the gap in ms                   |          |
| `potluck`      | grid   | an answer placed by three or more people inside 90 s, when not every placer is in it                                                                               | people, plus 0.9 for speed                | hands    |
| `hinge`        | grid   | one keystroke finishing an Across and a Down of five or more each                                                                                                  | squares in the two                        |          |
| `dominoes`     | grid   | four or more answers finished inside one 10 s window, the earliest window that holds the most                                                                      | answers                                   |          |
| `all-hands`    | room   | the potluck when every placer is in it, three or more                                                                                                              | people, plus 0.9 for speed                | hands    |
| `hunt`         | room   | the bloodhound's moment, put right by more than one person                                                                                                         | seconds                                   | finish   |
| `second-wind`  | room   | a break of six hours or more leading into the last sitting, a placement on each side                                                                               | hours                                     | sittings |
| `slow-cooker`  | room   | three sittings or more                                                                                                                                             | sittings                                  | sittings |
| `blitz`        | room   | a daily's grid (141 squares or more): its squares over the minutes of play                                                                                         | squares a minute                          | speed    |
| `rush-hour`    | room   | the most placements in any 60 s that three or more people shared, fifteen or more                                                                                  | placements                                | speed    |
| `wave`         | room   | consecutive placements each by a different person inside 10 s, four or more (three in a room of three); names the room when it is everyone                         | people                                    |          |
| `slow-burn`    | room   | the longest sitting, 45 minutes or more                                                                                                                            | minutes                                   |          |
| `full-house`   | room   | six or more placers                                                                                                                                                | people                                    |          |
| `veto`         | room   | a check vote closed failed; it names nobody, the caller included                                                                                                   | 1                                         | check    |

The bloodhound, the hunt and the closer all tell the finish; a room hears one. A grid of
fewer than 20 squares earns nothing (a test room or a toy), and neither does an unfinished
one.

**The full house lifts each person's first square**, in the order they got in. A placement
owns its square for good, so each of them wears its person's colour on the finished board,
even where someone typed over it later. It names nobody, and its squares go through the
selection's lifted-squares guard like any title's.

**The other room moments lift squares too**, each a few that tell its story:

- **The slow cooker:** the first square placed in each sitting, one for each time we came back.
  A sitting that placed nothing has none.
- **The slow burn:** the first and last squares placed in its longest sitting (the earlier of two
  as long).
- **The veto:** the squares standing wrong when the vote closed, the ones the check would have
  marked; none when nothing was wrong.
- **The blitz:** the first and last squares placed, the run's two ends. Two squares make an easy
  majority for the lifted-squares guard, and the blitz gets no exemption from it.

**Bunched keystrokes earn no speed.** Keystrokes are stamped by the server, so a client that
sends a burst at once looks like fast hands. Two of one person's placements less than 0.05 s
apart (`minKeyGapSeconds`) were sent together, not typed. Such a pair never joins a
sprinter's burst, and a headliner's answer holding one earns nothing. The jinx keeps its
second (it is two people, never one client's burst), and the room's speed kinds count
placements, not one person's.

The floor sits under real typing. Of 3,854 gaps between one person's consecutive placements
in the shared dailies, 1.1% were under 10 ms and 0.3% 10 to 25 ms, while 27.8% fell between
50 and 200 ms; typing peaks at 100 to 200 ms. An earlier floor of 0.2 s silenced the
headliner in every room and cut the sprinter from 47% of rooms to 12.5%.

**Bars are percentiles, frozen.** For one bucket and one kind, take every real room's best
moment of the kind. The bar is the value whose share of rooms is nearest the kind's target,
never over a third: 22% for the commonest shapes, 18% and 15% for the rest. A kind that
fewer rooms than its target ever reach keeps its floor and fires at its natural rate; a
kind with no dial (the full house, the veto) has no bar. The same table gives each moment
its **rarity**: the smallest share of rooms whose best it reaches, from the kind's own
rate down its ladder of cuts. Bars are computed offline and shipped as fixed numbers,
`TITLE_BARS` in `numbers.ts`, held to `vectors/endgame/titles/bars.json`. A room's titles
are chosen once and never move; recompute when the population has grown, and raise the
version when you do.

A bucket is a room size (one placer, two, or three or more) by a grid size (50 squares or
fewer, 51 to 140, or more). **Provenance:** the shipped table is the pooled table of all 32
completed shared dailies on production, 2026-12-18 (21 groups, 11 pairs), read only and
de-identified, measured with these rules and the bunching floor at 0.05 s. Bars and cuts are
rounded down to three places, so the room that set a value still reaches it. No bucket has
the thirty rooms or so a table of its own needs, so every bucket reads the pooled table until
it does. Solo rooms, minis and midis have too few production rooms for tables of their own,
so for now **minis and midis read the shared dailies' table**. One room is about three points
of rate: read the rates that way.

**The blitz plays in dailies only.** Squares a minute do not carry across grid sizes: 20 of
the 21 production minis of 20 squares or more clear the dailies' blitz bar. Until minis and
midis have tables of their own, the blitz's floor is a daily's grid, 141 squares or more.

**Choosing up to five.**

1. Keep each candidate that reaches its kind's bar in the room's bucket.
2. Rank by rarity, rarest first. A tie goes to the earlier moment, then the catalogue's
   order.
3. Take from the top under four guards: no kind twice; no story twice; no card more than
   half of whose squares are already lifted; and in a room of three or more, no card that
   names only people already named. A pair may hear a name twice.
4. Stop at the cap: two alone, three for a pair, four for three to five people, five for
   six or more. A room that earned fewer gets fewer.
5. **Don't leave one out** (ruling 49). When the picks name every placer but one, and that
   person has a candidate over its bar, their best takes the place of the lowest pick whose
   people are all named without it, or of the lowest pick when none is; with a place free it
   is added. Their best is the first in rank whose kind and story the remaining picks do not
   already hold; in a pair, a title naming both comes before a title naming one. Someone who
   earned nothing stays out.
6. Play them rarest last; a tie in rarity plays the earlier first.

Measured on production with bars set this way, a typical group daily earned three titles
(mean 3.1, none earned zero) and a pair daily two, and no kind cleared its bar in more than
a third of group dailies; on the one pooled table with the bunching floor at 0.05 s, the 32
shared dailies averaged three (2.97).

**The reveal** (rulings 43 and 44). Each title is its name, then its line (the deed, its
squares lifting), a beat, then the name of who it is: nothing before the name says who.
Alone the name is never in doubt, so the reveal flips: the line, then the title. After the
last title, the curtain call, then "We solved it." ("You solved it." alone).

At rest the board keeps each square a person earned as a tile glazed in their colour (a title
for two or more in equal bands of theirs), a square earned twice in the glaze it took last.
**No bisque at rest** (ruling 51): the room's moment lifts its squares as bisque while it is
told, but leaves no tile behind and takes no one's glaze away.

**Fired late** (ruling 56). In a room with titles, the finish turns the board to bisque: a wave
from the top left lifts every square out of the board as an unglazed kiln tile and sets it back
flush, and the blocks take Crosstopher's ink glaze. It takes the bloom's place on every screen
that saw the finish, and it is the quiet phone's plain state (rulings 50 and 52): clay says no
one's colour. Through the reveal each title's squares lift out of the clay, glaze at its name and
stay glazed after its card has gone; the room's moment lifts its squares in bisque and sets them
back as clay. Under the closing line the rest of the clay glazes in one wave, a thin glaze of
each square's writer's colour over the bone body, and lets go to the flat mosaic: the board rests
as it always has, the titles' squares kept as glazed tiles. A quiet phone holds its clay until
its reveal is over, then glazes in the same one wave. A room with no titles blooms as before. The
amber guard holds for every glaze: the gold player's colour fires toward umber, so no glaze reads as the house gold,
which is only ever the cell Crosstopher watches.

**The animals** (ruling 57). Each kind has a porcelain animal, Fable's 28
(`docs/design/titles/animals/fable/`): the sprinter a hare, the proofreader an owl, the seesaw a
dachshund, the hunt a pig, the closer a tortoise, and so on. With the deed, the deed's last tile is
thrown into the animal, turning, in bisque; at the name a clear glaze runs down it, and it is white
porcelain: a title for one, for several and the room's own moment all alike, for no animal wears a
colour. Its ink-dot eyes stay. The veto names nobody, so its animal stays bisque. White stands off a
board by shadow and shine: a soft shade lies close round a glazed animal, so its lit edge is seen on
a white board, and under it is the shadow it always had. A title with no squares
brings its own spare tile to the caption band and is thrown from that. In the card's gap the last
tile comes back, glazed, and the animal goes home: at rest each animal stands at four fifths size
on the free black square nearest its deed's last square, so it stays inside that square and
covers no letter; a squareless title takes the one nearest the middle, after every title with
squares has stood; where no black square is free, the shelf under the board.
`vectors/endgame/titles/rest-spots.json` pins the rule, and every device reads it. Reduce Motion
has no wave and no Thrown: the board crossfades to clay and back, and each animal appears on its
square at its name.

**The Marquee** (ruling 55). Once the reveal is over, the room's titles stand as a credits row
with the room: each its name and who, "The seesaw · Ivo and Sena", the room's
moment its name alone. The rarest leads, so the row is the playing order reversed. Each plays its
own moment alone on the reveal stage: the stage comes up over the rested board, that title's
squares lift, its animal is thrown and glazed and goes home, with no closing line, and a tap or
Escape steps out as Play again allows. On a phone the lead shows and "+N" opens the rest.
`vectors/endgame/titles/marquee.json` pins the order, the lead and N. Titles stay off the share
card (ruling 38). The row never takes room above the board, which keeps the solve's frame at every
width: on the web it stands in the tray's row under the board on a desktop, and at the top of the
column under the board on a phone, where the moments' strip stands in play; iOS sets it in the
record's running line.

**The voice: a name over a line** (ruling 42). The name is the kind's one fixed name
(ruling 48), set large: "The sprinter", "The hunt". The line is the counted fact, said the
way a person would say it aloud: a feat's starts with For ("For rattling off 14 squares in
28 seconds."), a room's speaks as we ("We came back two days later and finished the puzzle."), and
alone a room's line takes you for we. The rules the names and lines keep:

- **The name says the deed.** Someone who has never seen this table reads the name and the
  line and knows what happened and why it is theirs. A name that needs its rule explained is
  the wrong name: "The jinx" and "The full house" were, and are now "Great minds" and "The
  whole gang".
- **A line is a sentence with a verb.** What was done, then the count: "For typing the same
  letter in the same square of 5 Down, within a second of each other." Never a list of nouns
  ("the same square, the same letter, inside a second"). A line for two or more never says
  them: the names come after it.
- **Count, never interpret.** Whimsy lives in the name; the line stays true. No line tells a
  story the log cannot show.
- **Never compare or rank people** (ruling 45). No "most", no "best", nothing that sets one
  person against another. A title names what someone did in this game.
- **Kind, not cruel.** The saboteur, the safecracker, the referee and the cavalry each end on
  something that came out fine, and none says whose letters were wrong.
- **INV-6.** No answer letters in a name or a line: a line's only values are a clue, a
  duration, a time on the solve clock and whole numbers.

Numbers under ten in a line are words: a count a line prints travels twice, as `count`,
which picks the plural, and as `amount`, a `numeral` to print. A `duration` and a `time` read
in rounded prose (ruling 46) by `vectors/endgame/titles/durations.json`: below one second
"under a second"; round to the nearest whole unit, ties up; move to minutes at 60 rounded
seconds, hours at 60 rounded minutes and days at 48 rounded hours, rounding from the
original seconds each time. A duration reads "four minutes"; a moment reads "four minutes
in". The play log keeps the clock digits of 6.2.

| Kind           | Name             | Line, read aloud                                                                                                                  |
| -------------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `sprinter`     | The sprinter     | For rattling off 14 squares in 28 seconds.                                                                                        |
| `headliner`    | The one-liner    | For filling in all 15 squares of 17 Across in 12 seconds.                                                                         |
| `ice-breaker`  | The ice breaker  | For the letter in 37 Across that ended three minutes without a single new square.                                                 |
| `can-opener`   | The spark        | For the letter in 12 Across that ended one minute without a new square. Then 24 more followed in the next minute.                 |
| `saboteur`     | The saboteur     | For wiping 10 squares we already had right. Back in nine seconds.                                                                 |
| `proofreader`  | The proofreader  | For fixing six of our wrong letters in one pass.                                                                                  |
| `referee`      | The referee      | For calling a check 19 minutes in. The check caught three wrong squares.                                                          |
| `house-sitter` | The house sitter | For filling in 31 squares alone while everyone else was away.                                                                     |
| `bloodhound`   | The bloodhound   | For finding the one wrong square in a full grid, in three minutes.                                                                |
| `closer`       | The closer       | For getting the very last square, in 14 Across. That square held out for two minutes.                                             |
| `safecracker`  | The safecracker  | For cracking one square in 14 Down on try number five.                                                                            |
| `cavalry`      | The cavalry      | For turning up 12 minutes in, after half the grid was done, and filling in 23 squares.                                            |
| `seesaw`       | The seesaw       | For taking turns on 37 Down, back and forth four times. (Every square: For taking turns on every square of 31 Across.)            |
| `pillow-fight` | The pillow fight | For typing over each other in one square of 14 Down, four letters in all.                                                         |
| `jinx`         | Great minds      | For typing the same letter in the same square of 5 Down, within a second of each other.                                           |
| `potluck`      | The potluck      | For chipping in on 23 Down, one answer with letters from three people. (One each: For chipping in on 23 Across, one letter each.) |
| `hinge`        | The two for one  | For finishing 17 Across and 4 Down with a single letter.                                                                          |
| `dominoes`     | The dominoes     | For finishing five answers in eight seconds, one after another.                                                                   |
| `all-hands`    | All hands        | Every one of us put a letter in 18 Across.                                                                                        |
| `hunt`         | The hunt         | The grid was full and four squares were wrong. We found them all in two minutes.                                                  |
| `second-wind`  | The second wind  | We came back 44 hours later and finished the puzzle.                                                                              |
| `slow-cooker`  | The slow cooker  | We sat down five times over three days.                                                                                           |
| `blitz`        | The blitz        | All 186 squares in nine minutes.                                                                                                  |
| `rush-hour`    | The rush hour    | In one minute, four of us filled in 43 squares.                                                                                   |
| `wave`         | The conga line   | A square each from four of us, one after another, in three seconds.                                                               |
| `slow-burn`    | The marathon     | One sitting lasted 52 minutes.                                                                                                    |
| `full-house`   | The whole gang   | All eight of us got a square on the board.                                                                                        |
| `veto`         | The veto         | A check was called 19 minutes in. We voted no and finished the puzzle anyway.                                                     |

A kind's key is the wire's and never changes; its name is the catalog's. Seven kinds wear a name
that is not their key's words: `headliner` The one-liner, `can-opener` The spark, `jinx` Great
minds, `hinge` The two for one, `wave` The conga line, `slow-burn` The marathon and `full-house`
The whole gang. The rest of this section, the vectors and the code call a kind by its key's words.

Each name's note in `copy/endgame.yaml` carries the catalogue's alternate (The whirlwind, The
showstopper, and so on) and an earlier name where there was one, to swap in on a ruling, never to
rotate.

**Kept for the hidden achievements** (ruling 41). Twelve kinds fire too rarely for the
reveal to count on (at most one of the 32 shared dailies), or are a condition of the whole
game with no moment to replay. They are not built. Each has its rule in `kinds.json`'s
`deferred`: the worrywart (a check that found nothing), the steady hand (twenty placements
and not one wrong letter), the relay (a long answer, half each), the alley-oop (one letter,
then the rest from another), the handshake (crossing answers finished together), the photo
finish (the last two squares, two people, a second apart), the mirror (opposite squares a
second apart), the boomerang (started and finished in one answer), the bullseye (the last
square the dead centre), the avalanche (the last fifth at twice the pace), ships in the night
(never two of us at once) and the clean sheet (not one wrong letter). They return as a
collection, kept and found later, never padding the reveal.

**Stored and served.** The titles are computed with the picks on a room's first read and
stored beside them in `game_picks.picks`, with `TITLES_VERSION`, as kinds and facts:
`{ solo, reveal }`, the reveal in playing order. Each title's name and line are chosen on
read by `titlesBody`, as for sentences. A row stored before titles has none, and is served
without them. A change to a rule raises the version and changes no stored room: titles are read
under every version from 2 up to the running one, because a kind and its facts are append-only (none
is removed or redefined). Titles a newer build stored are left alone and not sent. Deleting the row
re-picks the room, titles and all.

**INV-6.** A title names a word by its clue, and otherwise carries user ids, squares,
seconds and whole numbers, exactly as a pick does: no letter, by type.

**Where it shows**: the reveal plays at the finish, on every screen that saw the last square
land: the TV stages it, and each phone stages it or, with a TV in the room, stays quiet. A room
opened afterwards plays nothing by itself (ruling 54). Version 1 had a room title for the public
share card and the Rooms screen's recently solved cards; version 2 has none, so what those cards
carry is open (section 11, question 11).

**The ceremony at the finish** (rulings 53 and 54, `ENDGAME-SURFACE.md` 2.8 rule 21). On a screen
that saw the finish land, the reveal cannot be skipped: no tap, click or key steps it on or out, the
page does not scroll, and nothing behind it takes a touch, a key, a swipe back or a screen reader's
focus until it is over. A stage and a quiet phone are held alike. Reduce Motion plays the same
sequence without motion and is held the same. A screen reader hears each title as it lands, on a
quiet phone too. A room with no titles, or titles that never arrive, shows nothing and holds
nothing. Every screen runs the ceremony's clock from the finish; a screen that catches up after the
ceremony's end (a late reconnect, titles that arrive too late) never starts it, since it is the
moment of finish and not a catch-up. A screen that heard the finish land runs from that moment; one
that caught up from a snapshot runs from the server's finish time.

**The quiet phone hides the colours** (rulings 50 and 52). With a TV in the room the TV stages
the reveal and each phone stays quiet (`ENDGAME-SURFACE.md` rule 17). Until its reveal is over,
nothing on the phone's page says who in colour before the TV names them:

- **The board** keeps its letters and shows no one's wash, ring or trace. Android's quiet phone
  lays a plain board over its own, which does the same.
- **The log under it** draws every colour in the neutral a person the roster cannot resolve
  already gets (the web's sand 8, the ground's number ink on iOS and Android): a word row's
  squares, the dot by each name a sentence says, the strip's line, and a word's goes in Story.
  Every row can give a title away, so the whole log goes plain rather than chosen rows. A word
  row's squares say who placed them, and every feat counts squares; a moment's sentence names
  who did what a title may retell, the finish's sentence most plainly ("The closer"). The end
  row names nobody. Names stay as written: they are the server's sentences, in ink, never in
  colour.
- **The live finish's bloom** on the phone plays in the same neutral. It is decided as the bloom
  starts (a finish seen live with a TV in the room) and holds until the reveal is over, so it
  never changes colour while it plays.

The colours come back at rest. The reveal's own colour at the phone owner's name stays theirs.
The room's bar and toolbar keep their avatars: they say who is in the room, not who earned what.

**What a person was like** is a separate thing, with its own rules and its own document:
`PERSONALITIES.md`. It never plays in the ceremony, and it has no animal and no stage. It is kept in
the room's `game_picks` row with the titles, and shows once the ceremony is over and on every
later visit.

**Watching them again.** After the reveal, or in a room opened afterwards, the board rests on its
glazed squares and its animals, and the Marquee heads the room. The room's clue list keeps the titles: whenever the reveal is not playing it opens
on them, under a Titles heading, each as it played, its name, its line and who (a dot in their
colour by each name; the room's moment names nobody). The heading holds the one control that
plays them again: it closes the list and plays the same reveal from the top, staged on this
device whatever else is in the room, quicker to the name, with no buzz. Play again is a person
rewatching, so a tap or Escape steps out of it (on iOS a tap steps it on). A room without titles
has neither. The web's list is a page of the column (`CluePage.tsx`, `titles/TitlesSection.tsx`),
iOS's the bar's sheet (`EndgameTitlesSection`). Android follows.

### 5.10 What follows the finish

**What comes before it.** A puzzle may end with a picture of its maker's, with a strip of boards, or with
a show that its own letters and black squares put on (`PROTOCOL.md` section 12, "Showing an ending", "A strip
of boards" and "A show"). It plays once over the solve as
it stood, and everything in this document waits until it is over or skipped: Crosstopher, the bloom or the
clay, the titles and the log. The titles then count from there. In a room with a TV every page counts from
when the whole picture is over, skipped or not, so no phone says a title before the TV. Then it is gone,
and the finished board rests in everybody's colours as any other does. Anybody can replay it from the
room's menu once the titles are over, those who came later too; its last frame is held a moment and the
colours come back. A strip's last board goes corner to corner in the finish's own wave
(`art/ending/EndingLayer.tsx`), so the colours take its place square by square and no plain board stands
between the two. On iOS (`CrossyUI/Ending`) it goes corner to corner in the kiln's wave, Skip ending stands
at the foot of the screen, and Replay ending is at the head of the finished room's clue list.

A show goes in the same wave. The black squares that wake in it are not Crosstopher, and every one is asleep in
its place before he opens his eyes; a show that is skipped is taken away in 160 ms for the same reason. Its
sounds (`art/ending/sound`) play on the TV where the TV's own do. On the website they have a switch of their own,
Turn sound on, beside Skip ending: off until somebody presses it, and remembered by that browser. With a TV in the
room every other screen is quiet and has no such switch. A show that was heard is the room's finish, so the piece
of section 5.11 gives way, and the show comes home on the chord that the piece lands on.

On iPhone and iPad (`CrossyUI/Ending/Show`) a show goes as on the website, and what leaves the top of the board goes on
behind the room's bar. Its sounds have no switch of their own: they are on and off with the one in Settings that section
5.11 has, silent while the device is, and heard again when somebody replays the ending. They are the website's, made from
the same recipes (`CrossyShowSound`), which a test holds to numbers that the website keeps
(`apps/web/src/art/ending/sound/heard.json`).

The log goes on past its last row. Under Finished board (`endgame.log.finished`) come what everyone was
like (`PERSONALITIES.md`), then the next puzzle (`PROTOCOL.md` section 12d). Both belong to the log and
scroll with it. Neither stands over it, so the log never steps away for them and nothing needs putting
away.

- **At rest the page shows that it goes up.** Finished board stands one row down from the top, under the
  titles' row where a phone has one. The row before it is in sight above, fading. The words begin one
  notch below. During play a row is still read on the line, half way down, and the last one rises from
  there when play ends or what follows arrives. A screen too short for everything keeps that top row and
  lets the end run on below.
- **Scrolling past Finished board changes nothing on the board**, which stays finished with whoever is lit.
  Scrolling up from it goes back through the solve. The two are one page under one finger, and a throw
  goes from either into the other.
- **Off the finish** what follows waits under the last row and takes no press or focus of its own. A
  press on it goes to the finish.
- **The next puzzle is a row**: the crew's table where a row has its time, the words where a row's start,
  and one plain way on. The states of the offer are all there, and an invitation that follows the finish
  takes its place.
- **The order for a screen reader** is Finished board, the words, the next puzzle, then the controls.

The device's own scrolling moves the page, so the finger's speed goes on through the join between the log
and what follows (ENDGAME-SURFACE section 2.4). The next puzzle has its question at the rows' size and the
buttons of the crew pages under it: the first filled with ink, the rest quiet, each a finger tall.

On an iPhone that is `EndgamePageScroll.swift`. The end of the page stretches and springs back, and the
next puzzle has no picture. The puzzle that was solved has a row of the same kind before it, while the reader
can add the puzzle to a crew or take it out of one (`PROTOCOL.md` section 12d, `Crews/FinishPuzzle.swift`).
Only its button adds the puzzle, not a press on its words, since people who were not there will see who solved
what. A crew that has the puzzle is a plain sentence with Undo, or later the way out. One button on the page
is filled: an invitation's, then the one crew's that can have the puzzle, then the next puzzle's.

Android has the same rows and the same question, scrolled by the platform's own fling and stretch
(`EndgamePage.kt`, ENDGAME-SURFACE section 2.4), with the play's controls over the page and never moved. The
puzzle that was solved has a row of the same kind before the next one, while the reader can add the puzzle
to a crew or take it out of one (`PROTOCOL.md` section 12d, `crews/FinishOffer.kt`): only its button adds the
puzzle, and one button on the page is filled. What a press came to is brought into sight. On a page too short for a
log under the strip and the controls, the strip lies over the top of the log and the titles' credits step
aside. Where neither the keystrokes nor the picks came, what follows stands under the board by itself.

On the web it is `logScroll.ts` (the arithmetic), `useLogScroll.ts` (the scroll box and who has it) and
`Tail.tsx` (what follows, and a pressed row held in its place). The picks' list goes on the same way and
opens at the same place. On a phone's page shorter than the room needs, the board gives up height at rest
and scrolls. It takes the height back once the page is still somewhere else, never while a hand or a throw
is moving it.

### 5.11 The sound of a finish

When the last right letter goes in, whoever sees it happen can hear a short piano piece, **Goodnight**: two low
chords, up to eight notes read from the puzzle's black squares over them, and one landing chord that is the
same every time. It is about five seconds long. `vectors/finish-sound/README.md` has the rule, `packages/finish-sound`
runs it, and the sound is eleven files in `packages/finish-sound/sounds`: the chords, and one for each note
there can be, each already in its room. An app starts them at their times and does nothing else to them.

- **Once, for a finish seen live.** Not for a room opened finished, one that a reconnect finds finished, a
  replay, or a puzzle given up, and never twice for one finish.
- **It starts as the finish starts to draw.** The landing is at 1.66 s, where the color is whole. Where the finish waits,
  for an ending or for the endgame to be ready, the sound waits with it.
- **An ending with a sound of its own goes first.** The ending says so in one place, `EndingShow.sounds()`
  (`art/ending/show.ts`), and the piece gives way. One that is only pictures or a strip of boards has no
  sound, so the piece plays after it with the finish.
- **With a TV in the room every other screen is quiet** (`board.screens`, PROTOCOL.md sections 1 and 6), and the
  TV plays the piece for everybody.
- **It is never late and never an error.** A browser that does not let a page sound, an output that has gone, a
  file that did not come: the finish is silent, and nothing is said of it. A tab that nobody was looking at is silent too.
- **It tells nobody anything before the finish (INV-6).** The rule reads where a puzzle is black and nothing else.
  Every file is fetched, whatever the puzzle, at the first press in the room, and the piece is put together only
  once the puzzle is finished. On a phone the files are in the app, and are read when a room that is being solved opens.
  An iPhone's speaker takes a while to start, so it runs, silent, from when two squares or fewer are open.

**On the website** (`apps/web/src/finishSound`) it is off until somebody turns it on in Settings, and that browser
remembers. Turning the switch on plays the piece once, softly. With the switch off nothing is fetched. Leaving
the room, hiding the tab or turning the switch off ends the piece in a quarter of a second. Where a browser lets a page say so,
other music goes on playing under it.

**On iPhone, iPad and Android** (`CrossyUI/FinishSound`, `crossy.ui.finishsound`) it is on until somebody turns it off in
Settings, and that device remembers. Turning the switch on plays the piece once, softly. It is silent while the device is
on silent or vibrate, and other music goes on under it, neither stopped nor turned down. It starts beside the success
haptic, off the same gate (INV-3), or not at all: where sound cannot start within 50 ms that finish has none. A finish
that came while the app was away is silent, and so is its drawing on the way back: a device that has been away plays only
what the server says was finished after it returned. Leaving the room or the app, or turning the switch off, ends the piece
in a quarter of a second. On iPhone and iPad a show is heard by the same rules, off the same switch and through the same
speaker, which is awake by the last letter. `FinishSound` decides whether it was heard, as `EndingShow.sounds()` says on the
website: one skipped before its first sound was not, and the piece plays. On Android no ending has a sound yet.

The color on a phone is whole before the landing, and the piece is not stretched to meet it. On Android it is whole 0.45 s
after the finish and holds until 2.05 s, so the landing at 1.66 s comes 1.21 s into it. On iPhone the color waits for the
answer that says who solved each square, and is whole 0.45 s after that, for 1.6 s: the landing falls inside it where the
answer takes up to 1.2 s, and before it where the answer takes longer.

**On a party TV** it is the TV's finish, in place of the bell's tune that Gilt had for it, played by the TV's own player and
switched with its other sounds, which are on until somebody turns them off (`party/sound`). The website's switch
has no say there. The files come with the TV's first press. The piece starts with the TV's finish: the
bloom is whole after 0.35 s and holds until 2.75 s, so the landing at 1.66 s falls inside it, and where
the board turns to clay for the titles the last tiles are coming down. The first title is at 4.25 s, and the
titles make no sound. From the piece's start until it has rung out the TV plays nothing else, so a cup set down for
somebody who comes in late never lands on it. It is as loud over its loudest three seconds as the tune was.

## 6. Sentences

The server chooses the sentences. A pick carries them in order, each a catalog key and
typed values. A device looks the key up, formats the values and joins the sentences. It
holds no branching by kind and applies no threshold. The reason: which sentence applies
is a rule (was it an erasure, did the consequence reach its floor, was the electorate
one), and a rule decided on three devices is decided three ways. Titles set the
precedent: the wire sends a key and the label is shared ground.

### 6.1 Voice

From RETHINK section 5, held by the catalog's lint where a rule is mechanical.

- A sentence is a subject, a count, a noun. "Bo wrote over 3 finished squares." From
  version 3 a line may use the verb the room would use ("wiped", "back") when the fact
  under it is still a count, and keep one number while the lit squares carry the rest
  (ruling 32).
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
| `user`     | `{ "user": "<userId>" }`                              | the person's display name with their colour dot; `common.someone` for an id it cannot resolve                                          |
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

| Kind           | Key                               | Text                                                                                                 |
| -------------- | --------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `first-letter` | `opening.square`                  | {user} placed the first square in {clue}.                                                            |
| `first-square` | `opening.square`                  | the same                                                                                             |
| retired        | `opening.word`                    | The first word, {clue}, was finished at {time}.                                                      |
| `silence`      | `silence.gap`                     | Nobody typed for {span}.                                                                             |
|                | `silence.next`                    | {user} typed next in {clue}.                                                                         |
|                | `silence.nextFollowed`            | {user} typed next in {clue}, and {count} squares went in within {window}.                            |
|                | `silence.erased`                  | {user} erased a letter next in {clue}.                                                               |
|                | `silence.erasedFollowed`          | {user} erased a letter next in {clue}, and {count} squares went in within {window}.                  |
| `no-placement` | `noPlacement.gap`                 | No square was placed for {span}, across {count} letters typed.                                       |
|                | `noPlacement.next`                | {user} placed the next in {clue}.                                                                    |
|                | `noPlacement.nextFollowed`        | {user} placed the next in {clue}, and {count} squares went in within {window}.                       |
| `wrong-letter` | `wrongLetter.stood`               | A wrong letter stood in {clue} for {span}.                                                           |
|                | `wrongLetter.passedReplaced`      | {count} letters were typed in the words through that square before {user} replaced the wrong letter. |
|                | `wrongLetter.passedErased`        | {count} letters were typed in the words through that square before {user} erased the wrong letter.   |
|                | `wrongLetter.replaced`            | {user} replaced the wrong letter.                                                                    |
|                | `wrongLetter.erased`              | {user} erased the wrong letter.                                                                      |
|                | `wrongLetter.passedReplacedPlain` | {count} letters were typed in the words through that square before the wrong letter was replaced.    |
|                | `wrongLetter.passedErasedPlain`   | {count} letters were typed in the words through that square before the wrong letter was erased.      |
|                | `wrongLetter.replacedPlain`       | The wrong letter was replaced.                                                                       |
|                | `wrongLetter.erasedPlain`         | The wrong letter was erased.                                                                         |
|                | `wrongLetter.finished`            | {count} words through that square finished within {window}.                                          |
| `written-over` | `writtenOver.squares`             | {user} wrote over {count} finished squares.                                                          |
|                | `writtenOver.squaresOf`           | {user} wrote over {count} finished squares that {owner} placed.                                      |
|                | `writtenOver.rightAgain`          | The squares were right again within {span}.                                                          |
|                | `writtenOver.wrongFor`            | The squares stayed wrong for {span}.                                                                 |
| `traded`       | `traded`                          | {first} and {second} wrote over each other {count} times in 1 square in {clue}.                      |
| `run`          | `run.placed`                      | {user} placed {count} squares in {span}.                                                             |
|                | `run.finished`                    | That finished {count} words.                                                                         |
| `check`        | `check.called`                    | {user} called a check vote at {time}.                                                                |
|                | `check.tally`                     | {approvals} of {electorate} approved.                                                                |
|                | `check.plain`                     | The puzzle was checked at {time}.                                                                    |
|                | `check.marked`                    | {count} squares were marked, and all were replaced within {span}.                                    |
| `vote`         | `vote.failed`                     | The vote failed.                                                                                     |
|                | `vote.cancelled`                  | The vote was cancelled.                                                                              |
| `break`        | `sittingBreak.stopped`            | The room stopped for {span}.                                                                         |
|                | `sittingBreak.first`              | {user} typed first in sitting {sitting}.                                                             |
|                | `sittingBreak.firstFollowed`      | {user} typed first in sitting {sitting}, and {count} squares went in within {window}.                |
| `last-square`  | `finish.two`                      | {user} placed the last square at {time}, finishing {first} and {second}.                             |
|                | `finish.one`                      | {user} placed the last square at {time}, finishing {clue}.                                           |
|                | `finish.plain`                    | {user} placed the last square in {clue}, at {time}.                                                  |

In `traded`, `{first}` and `{second}` are each a `user`; in `finish.two`, each a `clue`.
Every `{count}` is an ICU plural with whole-sentence branches, also where English never
meets the singular, so a translation has every category. `check.marked` reads "1 square
was marked, and it was replaced within {span}." in its `one` branch. The surface's
`banned` list carries the voice: stuck, helped, carried, saved, because, fastest,
slowest, rank, cell, slot.

There are 71 keys, 39 above and 32 of version 3 below, and
`vectors/endgame/sentence-keys.json` is their authority. The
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
taken in the vector, the catalog and every device's table together. Of the 71 keys, 70
are emitted.

**Version 3's keys** (5.8). A full moment says these; a beat says its short form alone,
and every pick carries its short form on the wire (7.2). Types as above; `{first}` and
`{second}` are each a `user` in `surge.*` and `finish.twoHands`, each a `clue` in
`twoAtOnce.words`.

| Kind                   | Key                       | Text                                                                         |
| ---------------------- | ------------------------- | ---------------------------------------------------------------------------- |
| `silence`              | `quiet.gap`               | Quiet for {span}.                                                            |
| `no-placement`         | `quiet.typed`             | {count} letters typed, and no new square for {span}.                         |
| both                   | `quiet.next`              | Then {user}, in {clue}.                                                      |
|                        | `quiet.nextFollowed`      | Then {user}, and {count} squares went in within {window}.                    |
| `no-placement`, beat   | `quiet.beatTyped`         | No new square for {span}.                                                    |
| `surge`                | `surge.squares`           | {count} squares in {span}.                                                   |
|                        | `surge.everyone`          | All {count} of you.                                                          |
|                        | `surge.pair`              | {first} and {second}.                                                        |
|                        | `surge.more`              | {first}, {second} and {count} more.                                          |
| `many-hands`           | `manyHands.all`           | {clue} took all {count} of you, in {span}.                                   |
|                        | `manyHands.both`          | {clue} took both of you, in {span}.                                          |
| `written-over`         | `wiped.squares`           | {user} wiped {count} finished squares.                                       |
|                        | `wiped.squaresOf`         | {user} wiped {count} squares {owner} placed.                                 |
|                        | `wiped.back`              | Back in {span}.                                                              |
|                        | `wiped.beat`              | {user} wiped {count} squares, back in {span}.                                |
| `check`                | `check.markedSquares`     | The check marked {count} squares.                                            |
|                        | `check.rightLater`        | All {count} were right {span} later.                                         |
|                        | `check.calledIt`          | {user} called the check.                                                     |
| `vote`                 | `vote.down`               | Check voted down.                                                            |
|                        | `vote.off`                | Check called off.                                                            |
| `break`                | `sittingBreak.back`       | Back after {span}.                                                           |
|                        | `sittingBreak.typedFirst` | {user} typed first.                                                          |
| the finish, short form | `finish.beat`             | {user} placed the last square.                                               |
| `full-not-done`        | `finish.fullWrong`        | Full at {time} with {count} squares wrong.                                   |
|                        | `finish.lastAfter`        | {user} placed the last square {span} later.                                  |
| `two-hands`            | `finish.twoHands`         | {first} and {second} placed the last two squares within a second, at {time}. |
| `everyone-in`          | `everyoneIn.all`          | All {count} in.                                                              |
|                        | `everyoneIn.late`         | {user}, in at {time}.                                                        |
| `halfway`              | `halfway.time`            | Halfway, at {time}.                                                          |
| `long-one`             | `longOne.squares`         | {clue}, all {count} squares, is in.                                          |
| `two-at-once`          | `twoAtOnce.words`         | One letter finished {first} and {second}.                                    |
| `ten-to-go`            | `toGo.squares`            | {count} to go.                                                               |

The four `Plain` keys of a wrong letter are the nameless forms, for a letter its own
typist fixed (6.1). They take no `{user}`.

Every `{count}` of a written-over sentence is the distinct squares written over, not the
keystrokes that did it. `rightAgain` and `wrongFor` take that same `{count}`, which
selects their form and is not printed, so the second sentence agrees with the first
(default 19). Their `one` branches read "The square was right again within {span}." and "The
square stayed wrong for {span}."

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

**Version 3** (5.8). A pick that stores no `tier` was chosen before version 3 and reads
exactly as above. A version 3 pick reads by its tier:

- A **beat** says its short form and nothing else.
- A **full** moment, by kind: `silence`, `quiet.gap`; `no-placement`, `quiet.typed`; then
  either `quiet.next` or, with a consequence stated, `quiet.nextFollowed`. `run`,
  `run.placed` alone. `surge`, `surge.squares`, then `surge.everyone` when its people are
  everyone and three or more, `surge.pair` for two, `surge.more` for three or more who
  are not everyone. `many-hands`, `manyHands.both` for two, else `manyHands.all`.
  `written-over`, `wiped.squaresOf` with one owner, else `wiped.squares`, then
  `wiped.back`. `check`, `check.markedSquares`, then `check.rightLater` when it marked a
  square, then `check.calledIt` when a vote of two or more led to it. `break`,
  `sittingBreak.back` then `sittingBreak.typedFirst`. `full-not-done`,
  `finish.fullWrong` then `finish.lastAfter`. `two-hands`, `finish.twoHands`. Every other
  kind says its short form, or its version 2 sentences (`last-square`, `wrong-letter`).
- **The short form** (`shortLine`): `opening.square`; `quiet.gap`; `quiet.beatTyped`;
  `wrongLetter.stood`, which names nobody; `wiped.beat`; `run.placed`; `surge.squares`;
  the many hands line; `check.markedSquares`; `vote.down` or `vote.off`;
  `sittingBreak.back`; `finish.beat` for every finish; and the beat-only kinds' own lines.
  A pick stored before version 3 has none of its own: its first sentence stands in.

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
- **`hand`** (2027-01-01, DESIGN.md D54): on an event whose letter was handwritten, the hand
  it was written in, as text; absent on every other. This route alone serves it.
- **`rows`**: one per keystroke that finished a word. `event` is that keystroke's
  index; `clues` are the words it finished, across before down, then by number.
  Ascending by `event`. A word appears in at most one row, and in a completed game in
  exactly one. **Rows are sent, not derived**: "finished" is
  the kind of rule three devices get subtly different, and a device that derived it
  would also need the comparator.
- **`durationSeconds`**: the solve length.
- **`reactions`** (2026-12-19, DESIGN.md D34): the room's recorded reactions on the same
  clock, each `{ afterEvent, atSeconds, userId, emoji, cell, count }`, absent for a room
  with none. Reactions after the last keystroke are the curtain call, played after the
  end row. They are not rows and never move the fingerprint. They keep arriving for ten
  minutes after completion, so this response is frozen only after that, and carries an
  `ETag` until then. `PROTOCOL.md` section 12 has the rules; `vectors/reactions/` pins them.
- One response, no pagination. The largest real log, 1,871 keystrokes, is about 200 KB
  as written here before compression. If that is uncomfortable in practice, `userId`
  becomes an index into a list of people before any device ships.

### 7.2 Picks

```
GET /games/{id}/picks            member, completed game only
->
{
  "pickerVersion": 3,
  "picks": [
    {
      "slot": "stall", "kind": "no-placement", "tier": "full",
      "atSeconds": 812.4, "playFromSeconds": 809.9, "cells": [112],
      "sentences": [
        { "key": "quiet.typed",
          "args": { "count": { "count": 23 }, "span": { "duration": 94.4 } } },
        { "key": "quiet.nextFollowed",
          "args": { "user": { "user": "…" }, "count": { "count": 4 },
                    "window": { "duration": 60 } } }
      ],
      "short": { "key": "quiet.beatTyped", "args": { "span": { "duration": 94.4 } } }
    },
    {
      "slot": "halfway", "kind": "halfway", "tier": "beat",
      "atSeconds": 830, "playFromSeconds": 827.5, "cells": [94],
      "sentences": [ { "key": "halfway.time", "args": { "time": { "time": 830 } } } ],
      "short": { "key": "halfway.time", "args": { "time": { "time": 830 } } }
    }
  ],
  "titles": {
    "reveal": [
      {
        "kind": "sprinter", "userIds": ["…"], "atSeconds": 724.1, "cells": [40, 41, 42],
        "name": { "key": "sprinter.name", "args": {} },
        "line": { "key": "sprinter.line",
                  "args": { "count": { "count": 11 }, "amount": { "numeral": 11 },
                            "span": { "duration": 29.4 } } }
      },
      {
        "kind": "potluck", "userIds": ["…", "…", "…"], "atSeconds": 901, "cells": [3, 18, 33],
        "name": { "key": "potluck.name", "args": {} },
        "line": { "key": "potluck.lineOneEach",
                  "args": { "clue": { "clue": { "number": 3, "direction": "down" } } } }
      }
    ]
  }
}
```

- **`picks`**: in time order; at most seven up to version 2, the budget of 5.8 from
  version 3. `atSeconds` is where the pick's row sits.
  `playFromSeconds` is where its lead-in starts (5.4). `cells` are the squares to light,
  the first being the one to look at; empty for a vote. `sentences` are section 6.
- **`pickerVersion`**: the `PICKER_VERSION` of the rule that chose these picks, as stored
  with them. 0 meant the opening and the finish only, which no rule chose, computed on
  read (Wave 18.2); it is no longer served. 1 is section 5's rule with the opening on
  the first placement, still served for the rooms it chose. 2 is section 5's rule as
  written, the opening on the first letter (ruling 25). 3 is 5.8's two tiers. A device reads the picks the same
  way whatever the version, and never branches on it.
- **`tier` and `short`** (version 3, additive, PROTOCOL.md section 14). `tier` is `"full"`
  or `"beat"`; a pick stored before version 3 is `"full"`. `short` is one sentence, the
  pick's one-line short form (6.4). A beat's `sentences` are its short form alone, so a
  device that predates both fields reads every pick as a full one, by its sentences, and
  a beat as a one-sentence caption. A device reads a tier it does not know as full.
- **The opening across the change** (expand and contract). The wire's shape is unchanged:
  the first word was never a field, only a second sentence, and a sentence list of any
  length is valid. From version 2 the opening carries one sentence and the kind
  `first-letter`, a value a device has not seen and does not read. `opening.word` is sent
  for no room, version 1's included; it stays in the catalog and in every device's table
  until no shipped build reads it (6.3).
- **`titles`** (5.9, additive, PROTOCOL.md section 14): absent for a room stored before
  titles. `reveal`: up to five titles in playing order, the rarest last, each `kind`,
  `userIds` (empty for a moment that is the whole room's), `atSeconds`, `cells`, `name` and
  `line`, each a sentence of the same shape as a pick's, a key under `endgame.title.` with
  typed values. The value types are 6.2's and one more: `numeral`, `{ "numeral": 3 }`, a
  whole number the device writes out (0 to 9 as the word `endgame.numeral` gives, 10 up as
  digits) and passes as a string. A device plays them in the order sent and reads titles as
  it reads picks: it chooses no words from `kind`, and drops a title whose key, value type or
  argument it does not know. `vectors/endgame/titles/keys.json` lists every server title key.
  For `duration` and `time`, use the prose rule in 5.9 and
  `vectors/endgame/titles/durations.json`.
- No letters, no formatted text, no numbers outside `args` but `pickerVersion`, each
  pick's two times and its `cells`, and each title's time and `cells`. The window travels as a value where a sentence uses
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
                                                 -> picks      // structured; version 3
pickMomentsV2(events, solution, words, checks, votes, numbers)
                                                 -> picks      // version 2, for its vectors
sentences(pick, windowSeconds)                   -> [{ key, args }]
shortLine(pick, windowSeconds)                   -> { key, args }   // version 3
titles(inputs, bars)                             -> titles     // structured; 5.9
titlesBody(titles)                               -> the titles' names and lines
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
- `picks/v3/`: version 3's mechanics (5.8), `kinds.json` for each kind's trigger and
  `choosing.json` for the tiers, the budget, spacing, the end zone, the caps, the trouble
  cap and the order beats are taken in.
- `picks/v2/`: version 2's, frozen, one small file a slot (`stall`, `holdout`,
  `clash`, `run`, `decision`, `break`) and one for choosing between slots
  (`choosing`). They still pin the candidates version 3 reads. **Each file carries its own numbers, and each case overrides only the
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
- `titles/` (5.9): the catalogue (`kinds.json`) and the bars (`bars.json`) the package ships;
  each kind firing and just missing its bar (`detect.json`); the selection (`choose.json`);
  whole rooms (`titles.json`); the names and lines from stored titles (`lines.json`); and the
  title keys (`keys.json`), which `packages/copy` holds the catalog to.
- The shipped defaults are one constants table beside `PICKER_VERSION`, held to section
  5.7 by an ordinary unit test.

**Storage.** The keepsake is which moments were chosen. They are stored once per room
in an API-owned table, so a retune cannot change an old room behind its back (rule 11).

| `game_picks`     |                                                                                                             |
| ---------------- | ----------------------------------------------------------------------------------------------------------- |
| `game_id`        | uuid, primary key, references `games`, `ON DELETE CASCADE`                                                  |
| `picker_version` | integer, not null                                                                                           |
| `picks`          | jsonb, not null: `{ windowSeconds, picks, titlesVersion?, titles?, personalitiesVersion?, personalities? }` |
| `computed_at`    | timestamptz, not null, default `now()`                                                                      |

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
- Personalities (`PERSONALITIES.md`) joined the row on 2026-12-26. A row from before them is given
  them on its next read: taken out and put back whole in one transaction, since there is no
  `UPDATE`, its picks, titles, versions and `computed_at` as they were. It is the one thing a read
  adds to a stored row.
- Nothing letter-shaped is stored (INV-6).

The stored pick. Every pick has `slot`, `kind`, `atSeconds`, `fromSeconds`,
`playFromSeconds` and `cells`, from version 3 its `tier` (`full` or `beat`), then:

| `kind`          | Facts                                                                                                                                         |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `first-letter`  | `userId` (typed the first letter, right or wrong), `clue`                                                                                     |
| `first-square`  | version 1 only: `userId`, `clue`, `firstWord: { clue, atSeconds } \| null`; no sentence reads `firstWord`                                     |
| `silence`       | `gapSeconds`, `userId` (typed next), `erased`, `clue`, `followed \| null`                                                                     |
| `no-placement`  | `gapSeconds`, `typed`, `userId` (placed next), `clue`, `followed \| null`                                                                     |
| `wrong-letter`  | `stoodSeconds`, `userId \| null` (who replaced it, never who typed it; null when the typist did), `erased`, `clue`, `passes`, `wordsFinished` |
| `written-over`  | `userId`, `count` (distinct squares, not keystrokes), `ownerId \| null`, `restoredSeconds`, `stayedWrong`                                     |
| `traded`        | `userIds` (two), `count`, `clue`                                                                                                              |
| `run`           | `userId`, `count`, `wordsFinished`                                                                                                            |
| `check`         | `userId`, `vote: { approvals, electorate } \| null`, `marked`, `clearedSeconds`                                                               |
| `vote`          | `userId`, `calledSeconds`, `approvals`, `electorate`, `outcome` (`failed` or `cancelled`)                                                     |
| `break`         | `gapSeconds` (wall clock), `userId` (typed first), `sitting`, `followed \| null`                                                              |
| `last-square`   | `userId`, `clue`, `finished` (zero, one or two clues, across first)                                                                           |
| `surge`         | `count`, `userIds` (those who placed SURGE_EACH in it, most first), `everyone`                                                                |
| `many-hands`    | `clue`, `userIds` (its owners in word order), `count`                                                                                         |
| `everyone-in`   | `userId` (the last to place a first square), `count` (people who placed one), `late`                                                          |
| `halfway`       | none beyond the common fields                                                                                                                 |
| `long-one`      | `clue`, `count` (its squares)                                                                                                                 |
| `two-at-once`   | `clues` (the across word, then the down word)                                                                                                 |
| `ten-to-go`     | `count` (squares left)                                                                                                                        |
| `full-not-done` | `userId`, `clue`, `finished`, as `last-square`; `fullSeconds` (when the grid was first full), `wrong` (squares wrong then)                    |
| `two-hands`     | `userId`, `clue`, `finished`, as `last-square`; `otherId` (who placed the square before the last)                                             |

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
of 6.3, the title names and details of 5.9 under `endgame.title` with `endgame.numeral`,
and the surface's chrome.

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
share card was their last new reader, and since 2026-12-26 it says each person's personality from the
picks row instead (`SHARE.md`). The bundle's `titles` are read only by the old panels.

**The bundle stays whole until then.** `GET /games/{id}/analysis` loses no field in this
phase. Shipped iOS and Android builds read `owners`, `momentum`, `moments`, `sequence`,
`titles` and `sittings` for the panel they still have. The server's card and share page
read `owners`, `sequence`, `momentum.durationSeconds` and `sittings.count`,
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

The share card's titles are re-based on the picks row (`PERSONALITIES.md`, 2026-12-26).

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
11. **What the share card and the Rooms card carry, now that titles have no room title.**
    Version 1's room title was the one title the public share card and the Rooms screen's
    recently solved cards were to carry (ruling 38). Version 2 has none. Options: carry
    nothing; carry the reveal's rarest room moment when it has one (it names nobody, so it
    keeps the share card's rule of no personal title); or carry the rarest title of any
    family. Default until ruled: nothing, since neither card is built.
