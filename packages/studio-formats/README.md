---
status: descriptive
---

# @crossy/studio-formats

Between puzzle files and a maker's document (`design/studio/ARCHITECTURE.md`, section 6.4). Pure: bytes go in and come
out, and the browser has the files. `packages/puzzle-files` knows each format's bytes.

- **`openFile(bytes, newId)`**: a .puz, .ipuz or Crossy file as a sound document, or one named refusal. With it
  comes what the Studio has no place for (`lost`) and the clues that have no answer to be kept under (`homeless`).
  The names on the puzzle are marked as a file's.
- **`exportNews(document, view?)`**: what a maker is told before they choose a kind of file. What a .puz has no
  place for, what is theirs alone and stays out of files for other people, and what is not finished.
- **`writeFile(document, kind, view?)`** and **`fileName(title, kind)`**: the bytes, as `puz`, `ipuz` or
  `crossy`, and a name for them.
- **`toPrint(document, view)`**: the puzzle as it is printed, with its answers apart.

`kept.ts` is what an ipuz file had besides: taken in within `LIMITS.kept`, carried in the document, and given
back as it was. A part that goes with something in the puzzle is not given back once that has changed.

The words are the copy catalog's (`copy/studioFiles.yaml`). `madeUp.test-util.ts` makes puzzles of every shape
for the laws the tests hold.
