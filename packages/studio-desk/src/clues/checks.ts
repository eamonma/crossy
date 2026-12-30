// What the clue checks find in an open puzzle, worked out once for each version of it however many
// screens ask. Checks that need a definition find more as definitions arrive.
import { checkClues, recordOf, shownClue } from "@crossy/clues";
import type {
  Answers,
  ClueCheckInput,
  ClueWarning,
  EntryView,
} from "@crossy/clues";
import type { DefinitionSource } from "@crossy/definitions";
import type { StudioStore } from "../contracts";
import { createDefinitionStore } from "./definitionStore";
import type { DefinitionStore, KnownDefinitions } from "./definitionStore";
import type { PrintedLines } from "./printedLines";

/** By entry index. */
export type ClueWarnings = readonly (readonly ClueWarning[])[];
export interface ClueChecks {
  /** The puzzle's definitions, asked for once. */
  readonly definitions: DefinitionStore;
  /** The warnings about the clue each entry shows, or about another one while it is in the field. */
  find(
    entries: readonly EntryView[],
    answers: Answers,
    known: KnownDefinitions,
    editing?: ClueCheckInput["editing"],
  ): ClueWarnings;
}

function createClueChecks(
  source: DefinitionSource,
  printedLines: PrintedLines,
): ClueChecks {
  let last: {
    readonly of: readonly unknown[];
    readonly found: ClueWarnings;
  } | null = null;
  return {
    definitions: createDefinitionStore(source),
    find(entries, answers, known, editing) {
      const input = {
        entries,
        answers,
        definitionOf: known.ready,
        printedLines,
      };
      const entry = entries.find(({ letters }) => letters === editing?.letters);
      const isShown =
        entry === undefined ||
        shownClue(recordOf(answers, entry))?.id === editing?.clueId;
      if (editing !== undefined && !isShown)
        return checkClues({ ...input, editing });
      const of = [entries, answers, known];
      if (last === null || !of.every((one, i) => one === last!.of[i]))
        last = { of, found: checkClues(input) };
      return last.found;
    },
  };
}

const checks = new WeakMap<
  StudioStore,
  { readonly source: DefinitionSource; readonly checks: ClueChecks }
>();
/** The one set of checks of an open puzzle. */
export function clueChecks(
  studio: StudioStore,
  source: DefinitionSource,
  printedLines: PrintedLines,
): ClueChecks {
  const known = checks.get(studio);
  if (known?.source === source) return known.checks;
  const made = createClueChecks(source, printedLines);
  checks.set(studio, { source, checks: made });
  return made;
}

/** The letters of every entry with a clue: the definitions the checks read. */
export const cluedLetters = (
  entries: readonly EntryView[],
  answers: Answers,
): string[] =>
  entries.flatMap((entry) =>
    entry.letters === null || shownClue(recordOf(answers, entry)) === null
      ? []
      : [entry.letters],
  );
