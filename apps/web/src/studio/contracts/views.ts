// What the document looks like to the screens that read it: the slices the grid draws
// (design/studio/GRID.md, section 14) and the entries the panels list (ARCHITECTURE.md, section
// 11). Read only. Every slice keeps its identity until its own content changes, so comparing two
// with === is the whole change test.
export type { Entry, Pattern, Structure } from "@crossy/engine";
export type {
  Change,
  Command,
  EntryView,
  GridSlices,
  NewPuzzleOptions,
  Problem,
  PuzzleNumbers,
  PuzzleView,
  Shape,
  Warning,
} from "@crossy/studio";
