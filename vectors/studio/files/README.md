---
status: normative
---

# Studio vectors: what came in with a file

What a document keeps of the file it was opened from (`design/studio/ARCHITECTURE.md`, section 6.4): the parts the
Studio has no use for, and whose names are on the puzzle. `packages/studio` runs every file. The phones open no file
yet. The Android app's own rules run `document.json` and `check.json`. The iPhone's run none of these: a field they do
not know goes through them as it is (INV-S15).

| File            | Pins                                                                               |
| --------------- | ---------------------------------------------------------------------------------- |
| `document.json` | `validate`: check D12, and where a name came from (D10)                            |
| `commands.json` | `apply`: a name that is written here is the maker's, and so is one they answer for |
| `check.json`    | `check`: a name from a file stops a puzzle being published                         |

A case is drawn as in [`../README.md`](../README.md), with `kept` beside the grid, and is read as the file of the same
name there.
