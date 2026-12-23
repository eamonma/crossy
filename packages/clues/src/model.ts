// The document's types as the clue screens use them.
import type { AnswerRecord, CluePart, Letters } from "@crossy/protocol/studio";

export type {
  AnswerRecord,
  Clue,
  CluePart,
  Dir,
  Letters,
  Place,
} from "@crossy/protocol/studio";
export type { EntryView } from "@crossy/studio";

export type TextPart = Extract<CluePart, { t: string }>;
export type TextStyle = NonNullable<TextPart["s"]>[number];
/** Another entry's number, read with today's. */
export type ReferencePart = Extract<CluePart, { ref: unknown }>;
export type Answers = Readonly<Record<Letters, AnswerRecord>>;
