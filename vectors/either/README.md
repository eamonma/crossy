---
status: normative
---

# Either vectors

What is right when a square, or a group of squares, may be right in more than one way (PROTOCOL.md section
10, "Either"). Precedence when sources disagree: these vectors, then PROTOCOL.md, then any implementation.

A top-level family outside `v1/`: the ways are the server's alone, as the solution is (INV-6), and no client
is told that there are any. `packages/engine/src/either.test.ts` runs every case. The Swift and Kotlin
engines are never given a solution outside their own tests, so neither ports the family.

## Layout

| file          | what it pins                                                     |
| ------------- | ---------------------------------------------------------------- |
| `check.json`  | which squares of a full board are wrong; none completes the game |
| `credit.json` | who placed each square                                           |

## Case shapes

`given.solution` is `[cell, answer]` pairs, as in `first-correct/`. `given.either` is the groups: `cells`,
and `ways`, each with one value for each of `cells`, in their order. The first way is the one `solution`
holds.

`check.json` has the grid's `cols` and `rows`, no black squares, and `board`, one value for each square. The
runner types the board into an empty game. `then.wrongCells` is empty when the last letter must complete the
game; otherwise the game goes on and a Check that passes must mark exactly those, ascending.

`credit.json` has `events` and `then.owners`, both in the shape of `first-correct/`.
