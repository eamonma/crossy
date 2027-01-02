// The rules of a puzzle being made (design/studio/ARCHITECTURE.md). Pure: ids and times arrive as
// data. Imports the engine's numbering and the protocol's document types, and nothing else.
export { apply } from "./apply";
export type {
  AnswerCommand,
  Command,
  GridCommand,
  PuzzleCommand,
} from "./commands";
export { ChangeDoesNotFit, diff, patch } from "./changes";
export type { Change } from "./changes";
export { canonical, fingerprint } from "./canonical";
export { check, warnings } from "./check";
export type { Problem, ProblemCode, Warning, WarningCode } from "./check";
export { createDocument, presetRules } from "./create";
export type { NewPuzzleOptions } from "./create";
export { derive, numberAt } from "./derive";
export { placeThemeEntries } from "./place";
export type { Placed, PlaceHurdle, ThemePlacement } from "./place";
export { leftTheGrid, standingGrid } from "./standing";
export type { StandingGrid, StandingOptions } from "./standing";
export { merge } from "./merge";
export type { Merged } from "./merge";
export type {
  EntryView,
  GridSlices,
  PuzzleNumbers,
  PuzzleView,
  Shape,
} from "./derive";
export { compile, NotPublishable, publishProblems } from "./publish";
export type { CompiledPuzzle, PublishProblems } from "./publish";
export { clueText, countOf, isBlank, normalParts, shownClue } from "./clue";
export { cut, FILL_PATTERN, isLetters, lettersOf, LIMITS } from "./letters";
export * as Described from "./described/index";
export * as Looks from "./look/index";
export { partnersOf } from "./symmetry";
export { isShallow, validate } from "./validate";
export type { DocumentRule, Violation } from "./validate";
export {
  HISTORY_LIMIT,
  JOIN_WITHIN_MS,
  NO_HISTORY,
  readHistory,
  record,
  stepBack,
  stepForward,
} from "./history";
export type { History, Move, Step } from "./history";
export {
  DocumentUnreadable,
  migrate,
  SCHEMA_VERSION,
  SchemaTooNew,
} from "./migrate";
