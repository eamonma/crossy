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
//   titles(inputs, pickerNumbers, numbers)  -> a room's titles, structured (section 5.9)
//   titlesBody(titles)                      -> the titles' names and details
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
export {
  PICKER_NUMBERS,
  PICKER_VERSION,
  TITLE_NUMBERS,
  TITLES_VERSION,
} from "./numbers";
export type { PickerNumbers, TitleNumbers } from "./numbers";
export { titles } from "./titles";
export type { TitleInputs } from "./titles";
export { TITLE_KEYS, TITLE_NAMES, titlesBody } from "./titles-body";
export type {
  CreditView,
  RoomView,
  SharedView,
  TitleLine,
  TitlesView,
  TitleValue,
} from "./titles-body";
export type {
  Credit,
  CreditKind,
  Region,
  RoomTitle,
  SharedCredit,
  Titles,
} from "./title";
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
