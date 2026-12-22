import type {
  AnswerRecord,
  Preset,
  Rules,
  StudioDocument,
  Symmetry,
  WordListRef,
} from "@crossy/protocol/studio";
import { cut, isLetters, lettersOf, LIMITS } from "./letters";

export interface NewPuzzleOptions {
  rows: number;
  cols: number;
  preset: Preset;
  /** Replaces the preset's own. */
  symmetry?: Symmetry;
  title?: string;
  byline?: string;
  /** Answers as written: "ice cream". */
  themeEntries?: readonly string[];
  wordLists?: readonly WordListRef[];
}

/**
 * A preset's rules for a size. They are copied into the puzzle, so changing a preset here never
 * changes a puzzle that exists. The limits are the common ones; outlets differ.
 */
export function presetRules(preset: Preset, rows: number, cols: number): Rules {
  const daily = rows === 15 && cols === 15;
  const sunday = rows === 21 && cols === 21;
  const rules: Rules = {
    preset,
    symmetry: "rotational",
    minEntryLength: 3,
    uncheckedAllowed: false,
    connected: true,
    maxWordCount: null,
    enumerations: false,
  };
  switch (preset) {
    case "american":
      return { ...rules, maxWordCount: daily ? 78 : sunday ? 140 : null };
    case "themeless":
      return { ...rules, maxWordCount: daily ? 72 : null };
    case "mini":
      return { ...rules, symmetry: "none", minEntryLength: 2 };
    case "britishBlocked":
    case "britishBarred":
      return { ...rules, uncheckedAllowed: true, enumerations: true };
    case "custom":
      return rules;
  }
}

export const clampSide = (side: number): number =>
  Math.max(1, Math.min(LIMITS.side, Math.trunc(side) || 1));

/** A record marked as a theme entry. The written form is kept when it says more than its letters. */
export function asThemeEntry(
  record: AnswerRecord,
  written: string,
  required?: boolean,
): AnswerRecord {
  const answer = cut(written.trim(), LIMITS.letters * 2);
  return {
    ...record,
    themeEntry: true,
    ...(answer !== lettersOf(answer) && { answer }),
    ...(required !== undefined && { required }),
  };
}

export function createDocument(options: NewPuzzleOptions): StudioDocument {
  const rows = clampSide(options.rows);
  const cols = clampSide(options.cols);
  const answers: StudioDocument["answers"] = {};
  for (const written of options.themeEntries ?? []) {
    const letters = lettersOf(written);
    if (isLetters(letters))
      answers[letters] = asThemeEntry(
        answers[letters] ?? { clues: [] },
        written,
      );
  }
  return {
    schemaVersion: 1,
    type: "crossword",
    rules: {
      ...presetRules(options.preset, rows, cols),
      ...(options.symmetry !== undefined && { symmetry: options.symmetry }),
    },
    grid: {
      rows,
      cols,
      squares: Array.from({ length: rows * cols }, () => ({ kind: "open" })),
    },
    answers,
    meta: {
      title: cut(options.title ?? "", LIMITS.line),
      byline: cut(options.byline ?? "", LIMITS.line),
    },
    autofill: {
      wordLists: [...(options.wordLists ?? [])],
      minScore: 50,
      excluded: [],
      runs: {},
    },
  };
}
