// What a file says of each answer, under the answer's letters as the Studio keeps it.
import { linkReferences } from "@crossy/clues";
import type {
  AnswerRecord,
  Clue,
  Dir,
  KeptFields,
  StudioDocument,
} from "@crossy/protocol/studio";
import { fromAnswer, parseClueRuns } from "@crossy/puzzle-files";
import type { FileEntry, PuzzleFile } from "@crossy/puzzle-files";
import {
  countOf,
  cut,
  derive,
  isLetters,
  lettersOf,
  LIMITS,
} from "@crossy/studio";
import type { EntryView } from "@crossy/studio";
import { missedWithout } from "./kept";
import type { Tell } from "./openLosses";

/** A clue of an entry with an empty square. The Studio keeps a clue by its answer's letters, so this one has no
 * place until there are some. */
export interface HomelessClue {
  readonly number: number;
  readonly dir: Dir;
  readonly text: string;
}
export interface OpenedAnswers {
  readonly answers: StudioDocument["answers"];
  readonly homeless: readonly HomelessClue[];
  /** What else the file says of each clue that is in, by the clue's id. */
  readonly kept: ReadonlyMap<string, KeptFields>;
}

/** What the file says of each answer, under the answer's letters. */
export function readAnswers(
  file: PuzzleFile,
  bare: StudioDocument,
  newId: () => string,
  tell: Tell,
): OpenedAnswers {
  const { entries } = derive(bare);
  const answers: Record<string, AnswerRecord> = {};
  const homeless: HomelessClue[] = [];
  const kept = new Map<string, KeptFields>();
  const said = [...file.across, ...file.down];
  // The Studio numbers a grid as the file's reader does, so the two lists are of the same entries.
  entries.forEach((entry, i) => {
    const one = said[i]!;
    const { letters } = entry;
    const clue = readClue(one, entries, newId, tell);
    if (letters === null || !isLetters(letters)) {
      if (clue !== null)
        homeless.push({
          number: entry.number,
          dir: entry.dir,
          text: [
            parseClueRuns(one.clue).text,
            one.enumeration && `(${one.enumeration})`,
          ]
            .filter(Boolean)
            .join(" "),
        });
      if (one.explanation !== undefined) tell("others");
      tellOfKept(one, tell);
      return;
    }
    const before = answers[letters];
    const record: AnswerRecord = before ?? {
      clues: [],
      ...aboutAnswer(one, letters),
    };
    if (clue === null) tellOfKept(one, tell);
    else if (!hasClue(record, clue)) {
      // An answer that is in the grid twice has one clue in the Studio. The other waits beside it.
      if (record.clues.length > 0) tell("repeats");
      record.clues = [...record.clues, clue];
      record.final ??= clue.id;
      const other = answerBeside(one, letters);
      if (one.kept !== undefined || other !== undefined)
        kept.set(clue.id, {
          ...one.kept,
          ...(other !== undefined && { answer: other }),
        });
    }
    if (Object.keys(record).length > 1 || record.clues.length > 0)
      answers[letters] = record;
  });
  return { answers, homeless, kept };
}

/** With no clue to go with, there is nothing to keep these by. */
const tellOfKept = ({ kept = {} }: FileEntry, tell: Tell): void =>
  Object.keys(kept).forEach((field) => tell(missedWithout(field)));

const hasClue = ({ clues }: AnswerRecord, { parts }: Clue): boolean =>
  clues.some((one) => JSON.stringify(one.parts) === JSON.stringify(parts));

function readClue(
  { clue }: FileEntry,
  entries: readonly EntryView[],
  newId: () => string,
  tell: Tell,
): Clue | null {
  const { text, runs } = parseClueRuns(clue);
  if (text === "") return null;
  if (text.length > LIMITS.clue) tell("words");
  const styled = (runs ?? [{ t: text }]).map(({ t, s }) =>
    s === undefined ? { t } : { t, s: [...s] },
  );
  return {
    id: newId(),
    parts: linkReferences(styled, entries, []),
    source: "import",
    accepted: true,
  };
}

/** An answer the file gives the clue that is not the one in the grid, as some puzzles have it. */
function answerBeside(
  { answer }: FileEntry,
  letters: string,
): string | undefined {
  const written = answer === undefined ? "" : fromAnswer(answer);
  return written !== "" && lettersOf(written) !== letters ? written : undefined;
}

/** How the answer is written, its length where that says something else, and what its maker explains of it. */
function aboutAnswer(
  { answer, enumeration, explanation }: FileEntry,
  letters: string,
): Omit<AnswerRecord, "clues"> {
  const written = answer === undefined ? "" : fromAnswer(answer);
  const own =
    lettersOf(written) === letters && written !== letters
      ? { answer: cut(written, LIMITS.letters * 2) }
      : {};
  // "3 5", "(3, 5)" and "3,5" are one length.
  const length = (enumeration ?? "")
    .replace(/^\((.*)\)$/, "$1")
    .trim()
    .replace(/\s*,\s*|\s+/g, ",");
  return {
    ...own,
    ...(length !== "" &&
      length !== countOf(own) && { enumeration: cut(length, LIMITS.line) }),
    ...(explanation !== undefined && {
      explanation: cut(fromAnswer(explanation), LIMITS.paragraph),
    }),
  };
}
