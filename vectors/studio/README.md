---
status: normative
---

# Studio vectors

The rules of a puzzle being made (`design/studio/ARCHITECTURE.md`): what a sound document is, what
is worked out from it, and what each command does. Written before the code they pin.
`packages/studio` runs them today; the API will run the same package. They sit outside
`vectors/v1/`, so the engine's, iOS's and Android's closed runners never read them.

Numbering has its own family, `vectors/v1/numbering`, which every board shares.

| File            | Pins                                                                     |
| --------------- | ------------------------------------------------------------------------ |
| `create.json`   | `createDocument`: the presets and an empty puzzle                        |
| `document.json` | `validate`: checks D1 to D10 of section 8, each broken once              |
| `derive.json`   | `derive`: entries, their clue, offers, partners, slices (INV-S1, INV-S3) |

| `commands.json` | `apply`: what each command does, and what it refuses (INV-S2, S4, S12, S14, S16) |
| `check.json` | `check`: the errors that stop publishing, by code |
| `warnings.json` | `warnings`: broken rules and repeats, by code |
| `merge.json` | `merge`: two devices' edits as one document, or a clash (INV-S7) |
| `migrate.json` | `migrate`: an older document in today's shape, with nothing lost (INV-S9) |
| `standing.json` | `standingGrid`: the part of the grid that stands, for the filler |
| `place.json` | `placeThemeEntries`: theme entries put in the grid and moved (INV-S16) |
| `left.json` | `leftTheGrid`: theme entries a change took out of the grid |
| `publish.json` | `publishProblems` and `compile`: what stops a puzzle, and what a room is given (INV-S12) |

[`look/`](look/README.md) has how a puzzle is dressed. [`desk/`](desk/README.md) has scenarios: a puzzle, what a maker presses, and what is so after.

## A document, drawn

`given` is a drawing, so a case reads like a grid:

```json
{
  "grid": ["AB#", "C_."],
  "squares": { "1": { "fill": "HEART", "circle": true } },
  "answers": {},
  "rules": { "symmetry": "rotational" }
}
```

- In `grid`, `.` is an empty square, `#` a black square, `_` a square that is not part of the
  grid, and anything else is that letter.
- `squares` adds fields to a square, by index, row by row from 0. A rebus is written here, and so is a
  black square that is a suggestion: `{ "suggested": true }`.
- A drawing has today's schema version.
- `rules`, `meta` and `autofill` replace single fields. Left out: the `custom` preset with no
  symmetry, entries of 2 or more, unchecked squares allowed, no connection rule, no word limit, no
  counts; an empty title and byline; no word lists, a minimum score of 50, nothing excluded, no
  runs.

## Cases

An expected object constrains the fields it lists; a list is exact (the rule in
[`vectors/README.md`](../README.md)). Exceptions are named here.

- **`create.json`**: `when` is the options. `then` is the document; `answers`, when listed, is
  exact.
- **`document.json`**: `edit` changes the drawn document before it is checked, since most broken
  documents cannot be drawn. Each edit puts `value` at a path, or takes out what is there when it
  has no `value`. `then` lists every broken rule and its address, exactly.
- **`derive.json`**: `then` is the view. A set is a list, a map an object by square, and
  `slices.partners` is the answer of `partnersOf` for each square in turn. `slices.numbers` is the
  number in each square that has one.
- **`commands.json`**: `when` is a list of commands, run in order. In `then`, `grid` is the drawing
  afterwards; `squares`, `answers`, `meta` and each field of `autofill` are exact where listed;
  `notes: null` means there are none. `changes` lists every address `diff` finds, in order.
  `unchanged: true` means `apply` gave the same document back. Every case also holds that the
  result is sound and that `given` was not touched.
- **`merge.json`**: `mine` and `theirs` are the commands each side ran on `given`. `then.status` is
  `merged` or `clash`; the other fields of `then` are the document, as in `commands.json`. Every
  case holds with its sides swapped.
- **`migrate.json`**: `given` and `then` are whole documents, not drawings, since a drawing has only
  today's shape. `then` is exact, and opening it gives the same again.
- **`standing.json`**: `when` is the options, left out for an autofill of the whole grid. `then` is exact.
- **`place.json`**: `when` is the placements. `then` is the document after the commands, as in
  `commands.json`, or `cannot`: why, and the squares that say so, exactly. Every entry placed is there.
- **`left.json`**: `when` is a list of commands. `then` is the letters of what left, in order.
- **`publish.json`**: `then.errors` and `then.warnings` are whole lists, empty when left out.
  `then.compiled` is exact, a field left out included. A case without it is one `compile` refuses.
- **`check.json`** and **`warnings.json`**: `then` is the whole list, in order, exactly.
