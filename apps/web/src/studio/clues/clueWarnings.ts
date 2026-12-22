// What the clue checks find in an open puzzle, worked out once for each version of it however many
// screens ask: the count in the bar, the row in Errors and warnings, and the clue screens. Checks that
// need a definition find more as definitions arrive.
import { useMemo } from "react";
import {
  createDefinitionStore,
  useKnownDefinitions,
} from "../definitions/definitionStore";
import type {
  DefinitionStore,
  KnownDefinitions,
} from "../definitions/definitionStore";
import type { DefinitionSource } from "../definitions/types";
import { useStudio } from "../contracts";
import type { StudioStore } from "../contracts";
import { recordOf, shownClue } from "./answers";
import { checkClues } from "./checks";
import type { ClueCheckInput, ClueWarning } from "./checks";
import type { Answers, EntryView } from "./model";
import { createPrintedLines } from "./printedLines";

/** By entry index. */
export type ClueWarnings = readonly (readonly ClueWarning[])[];
export interface ClueChecks {
  /** The puzzle's definitions, asked for once. */
  readonly definitions: DefinitionStore;
  /** Lines a text takes in a print column. */
  readonly printedLines: (text: string) => number;
  /** The warnings about the clue each entry shows, or about another one while it is in the field. */
  find(
    entries: readonly EntryView[],
    answers: Answers,
    known: KnownDefinitions,
    editing?: ClueCheckInput["editing"],
  ): ClueWarnings;
}

function createClueChecks(source: DefinitionSource): ClueChecks {
  const printedLines = createPrintedLines();
  let last: {
    readonly of: readonly unknown[];
    readonly found: ClueWarnings;
  } | null = null;
  return {
    definitions: createDefinitionStore(source),
    printedLines,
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
): ClueChecks {
  const known = checks.get(studio);
  if (known?.source === source) return known.checks;
  const made = createClueChecks(source);
  checks.set(studio, { source, checks: made });
  return made;
}

/** How many entries' clues have warnings. */
export function useCluesWithWarnings(
  studio: StudioStore,
  source: DefinitionSource,
): number {
  const entries = useStudio(studio, (s) => s.view.entries);
  const answers = useStudio(studio, (s) => s.document.answers);
  const { definitions, find } = clueChecks(studio, source);
  const clued = useMemo(
    () =>
      entries.flatMap((entry) =>
        entry.letters === null || shownClue(recordOf(answers, entry)) === null
          ? []
          : [entry.letters],
      ),
    [entries, answers],
  );
  const known = useKnownDefinitions(definitions, clued);
  return find(entries, answers, known).filter((list) => list.length > 0).length;
}
