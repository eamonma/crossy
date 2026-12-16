// @crossy/endgame: the pure functions behind the endgame's two routes
// (design/post-game/ENDGAME.md section 8). Server-side only. apps/api is the one importer
// (the endgame-only-in-api boundary rule): a device that ran any of this would be deciding
// what is told, which is the server's. It imports @crossy/engine and nothing else
// (endgame-is-pure), so a sitting and correctness each keep their one definition.
//
//   playLog(events, solution, words)        -> the keystrokes route's body
//   openingAndFinish(log, words, numbers)   -> the opening and the finish, structured
//   pickMoments(events, solution, words, checks, votes, numbers)
//                                           -> every pick of version 1, structured
//   sentences(pick, windowSeconds)          -> [{ key, args }]
//   picksBody(stored)                       -> the picks route's body from a stored row
export { playLog } from "./play-log";
export type {
  ClueRef,
  PlayLog,
  PlayLogEvent,
  PlayLogRow,
  Word,
} from "./play-log";
export { openingAndFinish } from "./opening-finish";
export { pickMoments } from "./pick-v3";
export { pickMomentsV2 } from "./pick-moments";
export type { CheckRow, VoteRow } from "./pick-moments";
export { picksBody } from "./picks-body";
export type { PicksBody, PickView, StoredPicks } from "./picks-body";
export { PICKER_NUMBERS, PICKER_VERSION } from "./numbers";
export type { PickerNumbers } from "./numbers";
export { SENTENCE_KEYS, sentences, shortLine } from "./sentences";
export type {
  Sentence,
  SentenceKey,
  SentenceValue,
  ValueType,
} from "./sentences";
export type {
  BreakPick,
  CheckPick,
  EndgamePick,
  FirstLetterPick,
  FirstSquarePick,
  LastSquarePick,
  NoPlacementPick,
  PickKind,
  PickSlot,
  RunPick,
  SilencePick,
  TradedPick,
  VotePick,
  WrittenOverPick,
  WrongLetterPick,
} from "./pick";
