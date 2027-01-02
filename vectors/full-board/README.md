---
status: normative
---

# Full board vectors

What a room is told of a board that is full and not right. The law is PROTOCOL.md sections 6
(`cellSet`) and 10 (completion). Vectors are written before the code they pin.

- `sent.json` pins which `cellSet` carries `fullButWrong`. Its reader is the session, which plays
  every case through a real game actor.
- `receive.json` pins how the field is read. Its readers are every decoder: `packages/protocol` for
  the web and the TV, and iOS and Android, each reading the file by path.
- `says.json` pins when somebody solving is told. Its readers are the web, iOS and Android, each against
  its own port of the rule.

The family sits at the top level, not under `vectors/v1/`, so the closed v1 runners never glob it and
need no skip-list entry. No engine emits the field: the session adds it, as it adds `firstFillAt`.

Precedence when sources disagree: these vectors, then PROTOCOL.md, then any implementation.

## What is sent (`sent.json`)

- `given`: the puzzle, `{ cols, rows, blocks, solution, either? }`, with `solution` one string a square
  and `null` at a black one, `either` as in `vectors/either/`, and `board`, the letter on each square or
  `null`. The game is ongoing. Two solvers, `u1` and `u2`, are connected, and so are a spectator and a
  screen.
- `when`: what `u1` sends, in order: `placeLetter`, `clearCell` or `checkPuzzle`, without the
  `commandId` that the reader adds.
- `then.steps`: one list for each of those, the frames it is answered with, in order, as
  `{ type, fullButWrong? }`. It is exact: a frame with no `fullButWrong` in the list has no such key at
  all, and no frame is missing from it. Everybody connected is sent the same frames.

## What is read (`receive.json`)

`frame` is a `cellSet` as parsed JSON, and `then.fullButWrong` is whether it says that the board is full
and wrong: `true` says so, and anything else is read as absent. Everything else in the frame is read as
if the field were not there.

## When it is said (`says.json`)

The words are for somebody who can solve, and for a room's TV, which types nothing and so never waits.
Whoever only watches is not told. What the words are,
where they stand and how they make way for the clue is each app's (`design/check-vote/UX.md` U12).

A case is one person's room, read again after each thing that happens. `when` is the readings, and
`then`, one for one, is whether the words stand after it.

- `status`: the game's.
- `full`: every square has a letter, on the room's board and with what this person has typed on top of it.
- `lastLetter`: whether the last letter the room took said `fullButWrong`. `null` when the board came in a
  snapshot and no letter has come since.
- `waiting`: something this person typed has not been taken by the room yet.
- `vote`: the room is voting whether to check.
- `marks`: squares that a check found wrong are marked.

`"putAway"` in the place of a reading is the person putting the words away.

The rules, the first that fits:

1. A game that is over, or a board that is not full, says nothing, and the next full board is a new one.
2. A vote, or the marks of a check, and nothing is said of this full board again.
3. Said once and gone, for whatever reason, it is not said of this full board again.
4. The board is wrong if the last letter said so, or if no letter has come since a snapshot. A letter that
   does not say so takes the words away.
5. Until they have been said, the words wait for what this person typed.

## INV-6

The field is a yes about the whole board. It names no square and counts none. PROTOCOL.md section 6 says
why it tells nobody more than they knew.
