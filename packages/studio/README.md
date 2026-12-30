---
status: descriptive
---

# @crossy/studio

The rules of a puzzle being made: pure functions over the document in `@crossy/protocol/studio`.
The design is `design/studio/ARCHITECTURE.md`; `vectors/studio/` pins the behaviour.

- **`createDocument(options)`**: a new puzzle, with a preset's rules copied in.
- **`derive(document, previous?)`**: entries, numbers, crossings, the clue each entry shows, and
  the slices the grid draws. Give it the last view and everything that did not change keeps its
  identity.
- **`apply(document, command)`**: every edit. The same document comes back when nothing changed.
- **`standingGrid(document, options?, view?)`**: the part of the grid that stands, as rows for the
  filler. `blocks: true` for a build, where suggested black squares are free too.
- **`placeThemeEntries(document, placements, view?)`**: the commands that put theme entries in the grid
  or move them, or why they cannot stand there.
- **`leftTheGrid(before, after)`**: the theme entries that were in one view's grid and are not in the
  other's.
- **`diff(before, after)`** and **`patch(document, changes, back?)`**: an edit as addresses with a
  value on each side, put in or taken back out. `patch` throws `ChangeDoesNotFit` if the document
  has moved on.
- **`merge(base, mine, theirs)`**: two devices' edits as one document, or a clash. The same answer
  with the sides swapped; what a clash keeps is the caller's to decide.
- **`record`, `stepBack`, `stepForward`, `readHistory`**: undo and redo as plain data to store.
- **`check(document, view?)`** and **`warnings(document, view?)`**: what stops publishing, and what
  can be ignored. Codes with facts; the words are the copy catalog's.
- **`publishProblems(document, view?)`**: `check` and `warnings` together, for publishing.
- **`compile(document, view?)`**: the puzzle as a room plays it, with its solution, for the server
  only. The one place a maker's letters become a solution. Throws `NotPublishable` on an error.
- **`migrate(json)`**: a saved puzzle in today's shape. Throws `SchemaTooNew` or
  `DocumentUnreadable`.
- **`validate(value)`**: whether a JSON value is a sound document (checks D1 to D10). Every
  command keeps them, so a break is a damaged file or a bug.

## Purity

`src` imports `@crossy/engine` and `@crossy/protocol/studio` and nothing else, apart from the types
of the puzzle people solve, which `publish.ts` takes from `@crossy/protocol`. Ids and times arrive
as data. The `studio-is-pure` rule in `.dependency-cruiser.cjs` enforces it. `testing.ts` is for
tests and is not exported.
