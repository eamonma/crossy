---
status: normative
---

# Look vectors

How a maker dresses a puzzle, as it is saved and as it is published (`design/studio/ARCHITECTURE.md`, section 3.8).
`packages/studio` runs every file. The iPhone app knows nothing of looks yet and runs `kept.json`: what a device does
with a look it does not understand.

| File            | Pins                                                                   |
| --------------- | ---------------------------------------------------------------------- |
| `document.json` | `validate`: check D11                                                  |
| `commands.json` | `setLook`, and what becomes of a look when its grid changes            |
| `merge.json`    | two devices' changes to one look (INV-S7)                              |
| `kept.json`     | a look goes through every other edit, and a merge, as it was (INV-S15) |
| `strip.json`    | the strip of boards it is published as, with every time worked out     |
| `check.json`    | `check`: what of a look stops a puzzle being published                 |

A case is drawn as in [`../README.md`](../README.md), with `look` beside the grid, and is read as the file of the same
name there.

- In **`commands.json`** and **`merge.json`**, `then.look` is exact, and null is a plain puzzle.
- **`kept.json`**: `look` is put on the drawn document as it stands. `when` runs on one device. Where there is `theirs`,
  another device gave the document that look meanwhile, and the two merge. `then` is the document after, with its look
  exactly as it came.
- **`strip.json`**: `then` constrains the fields it lists, numbers agree within 0.001, and null is a field that is not
  there.
