// What the document looks like to the screens that read it: the slices the grid draws
// (design/studio/GRID.md, section 14) and the entries the panels list (ARCHITECTURE.md, section
// 11). Read only. Every slice keeps its identity until its own content changes, so comparing two
// with === is the whole change test.
export type { Entry, Pattern, Structure } from "@crossy/engine";
export type {
  AnswerCommand,
  Change,
  Command,
  EntryView,
  GridCommand,
  GridSlices,
  NewPuzzleOptions,
  Problem,
  PuzzleCommand,
  PuzzleNumbers,
  PuzzleView,
  Shape,
  Warning,
} from "@crossy/studio";
