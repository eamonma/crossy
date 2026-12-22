// The rules of a puzzle being made (design/studio/ARCHITECTURE.md). Pure: ids and times arrive as
// data. Imports the engine's numbering and the protocol's document types, and nothing else.
export { createDocument, presetRules } from "./create";
export type { NewPuzzleOptions } from "./create";
export { derive, numberAt } from "./derive";
export type {
  EntryView,
  GridSlices,
  PuzzleNumbers,
  PuzzleView,
  Shape,
} from "./derive";
export { clueText, isBlank, normalParts, shownClue } from "./clue";
export { lettersOf } from "./letters";
export { validate } from "./validate";
export type { DocumentRule, Violation } from "./validate";
