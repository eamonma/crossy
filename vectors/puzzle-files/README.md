---
status: normative
---

# Puzzle file vectors

What becomes of a person's own puzzle file on `POST /puzzles` (PROTOCOL.md section 12, "Puzzle files").
Precedence when sources disagree: these vectors, then PROTOCOL.md, then any implementation.

A top-level family outside `v1/`: the input holds the answers, which a solver is never sent (INV-6).
`packages/puzzle-files` has the readers and `apps/api/src/puzzles/files.vectors.test.ts` runs every case. No
phone ports them.

Every puzzle here is made up. The bytes in `puz.json` were written by puzpy, a `.puz` library that shares
no code with the reader, so the two agree on the format and not only with each other. The locked file is
really locked.

## Layout

| file        | what it pins                                      |
| ----------- | ------------------------------------------------- |
| `puz.json`  | a `.puz` file, as the base64 the envelope carries |
| `ipuz.json` | an ipuz file                                      |
| `note.json` | the plain text of a maker's note                  |

Each is a bare array of cases, UTF-8, prettier-formatted. An expected object constrains the fields it
lists, and an array matches in length and order.

## Case shapes

`puz.json` has the file in `file`. `ipuz.json` has it in `document`, to be written out as JSON, or in
`text`, which is the file exactly. `expect` is one of two things:

- What is accepted: `puzzle`, the `ClientPuzzle`, whole: a field it does not list is absent; `title` and
  `author`; `leftOut`, where `[]` means that the answer carries no such field. Where the case is about
  them, also `solution`, for the server alone, and `printed` (DESIGN.md D44). `either`, for the server alone
  too, is the squares that are right in more than one way (PROTOCOL.md section 10); a case without it says
  that there are none.
- What is refused: `error`, the code, with the facts the code carries (`clues`, `kind`) and no others.

`note.json` has the note as the file has it in `raw` and as a client is sent it in `note`, where null
means that the puzzle has none.
