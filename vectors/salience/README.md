---
status: normative
---

# Salience vectors

What the board does when the viewer's clue names another clue. The law is
`design/solve/SALIENCE.md` (the Y-rules) and, for which entries a clue names, DESIGN.md D26. Each
file was written before the code it pins (CLAUDE.md).

| File          | Pins                                                         | Rules         |
| ------------- | ------------------------------------------------------------ | ------------- |
| `links.json`  | a clue's text to the entries it names, starred ones too      | D26           |
| `layers.json` | every layer a board paints, who paints it and its tier       | Y1            |
| `board.json`  | a board's state to each square's tier and how far it is back | Y2 to Y9, Y17 |
| `clock.json`  | when the board steps back and comes forward                  | Y12 to Y16    |

Readers: the web (`apps/web/src/ui/salience.vectors.test.ts`), iOS (`CrossyUITests`) and Android
(`:ui` unit tests), each reading the files by path. The family sits at the top level, not under
`vectors/v1/`, so the closed v1 runners never glob it and need no skip-list entry. A reader fails on
a file in this folder that it does not know, and on a tier, stage or square letter that is not
listed here.

Every `then` is exact: a key absent from it must be absent from the result.

## `links.json`

`given.clues` maps an entry (`17A`, `42D`) to its text, or to `null` for a clue with no text; a
platform whose clue text is never absent reads `null` as the empty string. `given.active` is the
viewer's entry, or `null`. `then.names` is the set of entries the clue names, listed acrosses first
and then downs, each by number. Order carries no meaning.

Three cases came out of running the three platforms' patterns side by side, where they disagreed:

- **A no-break space is a space**, between a number and its direction, inside a list, in "starred
  clues" and before a star. JavaScript and iOS agree. The JVM's `\s` is ASCII only, so Android's unit
  tests answer no where an Android phone, whose engine is ICU, answers yes.
- **Letters are matched in ASCII only** (INV-1): a long s, U+017F, is not an s. JavaScript is right.
  iOS and Kotlin fold it, and then read the word as Down because it is not exactly "across".
- D26 leans toward naming nothing, so a hyphen that is not U+002D joins nothing on any platform.

## `layers.json`

One row a layer: `layer`, `tier` (`never`, `asks` or `back`), and `on`, the platforms that paint it.
A platform's own table holds exactly the rows that list it.

## `board.json`

The state after every wait and leg has ended.

- `given.grid`: a string a row, `.` for an open square and `#` for a black one. Squares are numbered
  row by row from 0.
- `given.on`: the setting (Y4). `given.status`: the game's. `given.viewer`: `{ cell, direction }`, or
  `null` for a board drawn without a cursor.
- `given.linked`: the squares of the linked entries. `given.leaving`, when present: the squares of
  the entries that were linked, on a board still waiting to come forward (Y14).
- `given.friends`: `{ cell, direction }` for each. `given.stickers`: the squares that wear one.
- `given.call`, when present: a call showing. `word` and `squares` are its marks; `ducking` is whether
  its duck is at its deepest now.
- `then.back`: whether the board is stepped back. When it is:
  - `then.squares`, a string a row: `#` black, `y` the viewer's square or word, `a` a square that asks
    for room, `k` one kept forward while the board waits (Y14), `s` one whose marks step back. `y`
    goes to the viewer's own square first, then `a`, then `y` to the rest of the viewer's word, then
    `k`.
  - `then.friends`, in `given.friends` order: how much of its strength each gives up, `mark` for the
    coat, arrow and puck and `word` for the word's hairline in the outlined style.
  - `then.stickers`: the same for the sticker layer.
- `then.ducked`, only while a call ducks: `d` for each square the call's own duck takes, to the
  platform's own depth (`FLARE.md` F9), `.` for the rest and `#` for black. It is there whether or not
  the board is stepped back.

## `clock.json`

- `given.reduced`: reduced motion.
- `when`: what the board is told and when, in milliseconds. `applies` is Y3 and Y4 together; `wants`
  is a linked entry and a friend together (Y2). `at` never goes backwards.
- `then`: the stage at each instant asked for, after anything told at that instant. `forward` is
  rest; `stepping` is the leg down; `back` is stepped back; `returning` is the leg up. A leg ends at
  the instant its time is up. `level` is how far the board is back, 0 to 1, given only where every
  easing agrees: at rest, at the start and end of a leg, and when stepped back.
