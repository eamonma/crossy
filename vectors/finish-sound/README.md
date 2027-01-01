---
status: normative
---

# The finish sound

When the last right letter goes in, a room hears a short piano piece, about five seconds: two low chords, up to eight
notes read from the puzzle's black squares over them, and one landing chord that is the same every time. This folder
pins the notes: which they are, when each is played, how loud it is in each ear, and the squares it is read from.
`design/post-game/ENDGAME.md` section 5.11 says when a screen plays the piece and when it does not.

| file         | what it pins                                      | who runs it               |
| ------------ | ------------------------------------------------- | ------------------------- |
| `notes.json` | the notes of a grid, in the order they are played | every app that plays them |

`packages/finish-sound` has the rule, and the sound as files in `packages/finish-sound/sounds`. The rule reads black
squares and never a letter, so no case here has one (INV-6).

## A case

`given.grid` is the puzzle, a line for each row, `#` for a black square and `.` for one that takes a letter.
`then.notes` is every note, and every number in it is exact:

| field           | what it is                                                                              |
| --------------- | --------------------------------------------------------------------------------------- |
| `note`          | the note, as MIDI numbers them: 60 is the C in the middle of a piano. It names its file |
| `at`            | milliseconds after the piece begins                                                     |
| `left`, `right` | what its file is multiplied by in each ear                                              |
| `squares`       | the squares it is read from, in the order they are read, counted from 0 along each row  |

## Playing it

`chords.mp3` starts with the piece, as it is. Each note's file, `<note>.mp3`, starts at the note's `at`, times `left`
and `right`. Nothing else is done to any of them: each file is already in its room and at its level. The landing is
1,660 ms after the piece begins, inside `chords.mp3`.

## The rule

A **run** is the squares of a line from its first one that is not black up to the next that is. A line that is all
black has none. Two scales, in half steps:

- **up from D** (74): 0, 2, 5, 7, 10, 12, 14
- **down from A** (81): 0, 2, 7, 9, 12, 14

A **step** is a place in a scale, counted from 0. One past the end is the last.

The shorter side says which of two ways a grid is read.

### Nine or more each way

Eight rows are read, from the top to the bottom, evenly spread: the one numbered `k`, from 0 to 7, is row
`k * (rows - 1) / 7`, rounded, a half up. They are played at 10, 170, 335, 510, 720, 905, 1,105 and 1,335 ms.

- A row above the middle of the grid is read from its left end. Its note is up from D by as many steps as its first
  run has squares, less 2, and by 1 at the least.
- Every other row is read from its right end, and its note is down from A in the same way.
- A row that is all black, or that has no black square, is a rest: it has no note. **Two rests never come together.**
  After a rest the next row is never counted as one, so a row with no black square there has its note. A row that is
  all black has none even there, and the row after it may be a rest.

### Eight or fewer one way

Three rows and then three columns are read: the first, the middle and the last, where the one numbered `k`, from 0 to
2, is `k * (count - 1) / 2`, rounded, a half up. They are played at 10, 235, 475, 720, 985 and 1,300 ms.

- A row is read from its left end. Its note is up from D by `k` steps, and one more for each square that its first run
  is short of the whole row.
- A column is read from its bottom. Its note is down from A by `k` steps, and one more for each square that its first
  run is short of the whole column.
- A line that is all black has no note. Nothing else is a rest.

A grid with no black square plays D E G, A G D, which is the same tune upside down.

### How loud

A note at 10 or 720 ms is struck with a chord and is 3.5 dB under its file. Every other is 6 dB under. The notes cross
from left to right as the hand does. With `t` in seconds, `pan` is `0.37 * t - 0.25`, and

- `left` is the level times `sqrt(2) * cos((pan + 1) * pi / 4)`
- `right` is the level times `sqrt(2) * sin((pan + 1) * pi / 4)`

each rounded to three places. There are twelve moments in all, so an app may write the twelve pairs down.
