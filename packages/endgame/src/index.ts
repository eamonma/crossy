// @crossy/endgame: the pure functions behind the endgame's two routes
// (design/post-game/ENDGAME.md section 8). Server-side only. apps/api is the one importer
// (the endgame-only-in-api boundary rule): a device that ran any of this would be deciding
// what is told, which is the server's. It imports @crossy/engine and nothing else
// (endgame-is-pure), so a sitting and correctness each keep their one definition.
//
//   playLog(events, solution, words)        -> the keystrokes route's body
//   replayReactions(events, records)        -> its reactions, on the same clock
//   openingAndFinish(log, words, numbers)   -> the opening and the finish, structured
//   pickMoments(events, solution, words, checks, votes, numbers)
//                                           -> every pick of version 1, structured
//   sentences(pick, windowSeconds)          -> [{ key, args }]
//   titles(inputs, bars)                    -> a room's titles, structured (section 5.9)
//   titleRoom(inputs), chooseTitles(room, bars)
//                                           -> the candidates, and which of them play
//   titlesBody(titles)                      -> the titles' names and lines
//   personalities(inputs)                   -> one for everyone who placed a square, structured
//                                              (PERSONALITIES.md); no route serves them yet
//   personalitiesMet(inputs), choosePersonality(kinds)
//                                           -> every kind each person meets, and which one plays
//   personalitiesBody(personalities)        -> their names and lines
//   picksBody(stored)                       -> the picks route's body from a stored row
export { playLog } from "./play-log";
export type {
  ClueRef,
  PlayLog,
  PlayLogEvent,
  PlayLogRow,
  Word,
} from "./play-log";
export { CURTAIN_GAP_MS, replayReactions } from "./reactions";
export type { ReactionRecord, ReplayReaction } from "./reactions";
export { openingAndFinish } from "./opening-finish";
export { pickMoments } from "./pick-v3";
export { pickMomentsV2 } from "./pick-moments";
export type { CheckRow, VoteRow } from "./pick-moments";
export { picksBody } from "./picks-body";
export type { PicksBody, PickView, StoredPicks } from "./picks-body";
export {
  PERSONALITIES_VERSION,
  PERSONALITY_RULES,
  PICKER_NUMBERS,
  PICKER_VERSION,
  TITLE_BARS,
  TITLE_KINDS,
  TITLE_RULES,
  TITLES_VERSION,
} from "./numbers";
export type {
  PersonalityRule,
  PersonalityRules,
  PickerNumbers,
  TitleBar,
  TitleBars,
  TitleKindRow,
  TitleRules,
} from "./numbers";
export {
  chooseTitles,
  titleBucket,
  titleQualifies,
  titleRoom,
  titles,
} from "./titles";
export type { TitleInputs, TitleRoom } from "./titles";
export { TITLE_KEYS, TITLE_KIND_KEYS, titlesBody } from "./titles-body";
export type {
  TitleLine,
  TitlesView,
  TitleValue,
  TitleView,
} from "./titles-body";
export type {
  Title,
  TitleCandidate,
  TitleFacts,
  TitleFamily,
  TitleKind,
  Titles,
} from "./title";
export {
  choosePersonality,
  personalities,
  personalitiesMet,
} from "./personalities";
export type { PersonMet } from "./personalities";
export {
  PERSONALITY_KEYS,
  PERSONALITY_KIND_KEYS,
  personalitiesBody,
} from "./personalities-body";
export type { PersonalityView } from "./personalities-body";
export type {
  Personality,
  PersonalityFacts,
  PersonalityKind,
} from "./personality";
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
