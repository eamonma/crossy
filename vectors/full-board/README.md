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

## INV-6

The field is a yes about the whole board. It names no square and counts none. PROTOCOL.md section 6 says
why it tells nobody more than they knew.
