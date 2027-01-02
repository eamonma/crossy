---
status: descriptive
---

# @crossy/puzzle-files

What a puzzle file says, whichever kind of file it is. One reader for each kind, shared by the API and the
Studio, so a stranger's bytes are parsed and checked in one place.

- **`readPuz(bytes, room)`** and **`readIpuz(text, room)`** give a `PuzzleFile` or one named refusal. The
  order of the checks is fixed and written over each. `room` says what whoever asks can use: the largest grid,
  and their own word on the squares.
- **`PuzzleFile`** is the file in plain terms: squares, entries with their clues, and the lines of text. What
  the file had that this type does not hold is named in `beyond`, by the names of `LEFT_OUT`. Of an ipuz file it is
  also in `kept` and `extensions` as it was, so that the writer can put it back. That is a stranger's data: it is
  carried, and never shown or run.
- **`writePuz(file)`** and **`writeIpuz(file)`** give the bytes and the text back. `lostInPuz` says what a .puz
  has no place for, and `fitsPuz` whether the grid can be one at all. What a format can carry comes back the
  same (`laws.test.ts`).
- **`parseClueRuns`**, `writeClueRuns`, `decodeEntities` and `prose.ts` read the markup that clues, notes and names may have.
  Every format the API takes uses them.

`PROTOCOL.md` section 12 ("Puzzle files") says what the API makes of a file, and `vectors/puzzle-files/` pins
both readers.

## The answers

A file holds its answers. A `FileAnswer` is opaque in TypeScript, and the boundary rule
`puzzle-files-never-reach-a-solver` says who may import this package: the API's puzzle library and the Studio's
formats. INV-6 stands as it did.

## The formats

- `.puz` was never published by its maker. Its layout is at the top of `puzFormat.ts`.
- ipuz is at https://libipuz.org/ipuz-spec.html. ipuz is a trademark of Puzzazz, Inc., used with permission.
