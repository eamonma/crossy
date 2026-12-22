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
- **`validate(value)`**: whether a JSON value is a sound document (checks D1 to D10). Every
  command keeps them, so a break is a damaged file or a bug.

## Purity

`src` imports `@crossy/engine` and `@crossy/protocol/studio` and nothing else. Ids and times arrive
as data. The `studio-is-pure` rule in `.dependency-cruiser.cjs` enforces it. `testing.ts` is for
tests and is not exported.
