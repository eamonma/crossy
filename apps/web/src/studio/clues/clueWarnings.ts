// The clue checks in a component: the count in the bar, the row in Errors and warnings, and the clue
// screens all read the one set of them (@crossy/studio-desk).
import { useMemo } from "react";
import { clueChecks as checksOf, cluedLetters } from "@crossy/studio-desk";
import type { ClueChecks } from "@crossy/studio-desk";
import type { DefinitionSource } from "@crossy/definitions";
import { useStudio } from "../contracts";
import type { StudioStore } from "../contracts";
import { useKnownDefinitions } from "../definitions/definitionStore";
import { printedLines } from "./printedLines";

/** The one set of checks of an open puzzle. */
export const clueChecks = (
  studio: StudioStore,
  source: DefinitionSource,
): ClueChecks => checksOf(studio, source, printedLines);

/** How many entries' clues have warnings. */
export function useCluesWithWarnings(
  studio: StudioStore,
  source: DefinitionSource,
): number {
  const entries = useStudio(studio, (s) => s.view.entries);
  const answers = useStudio(studio, (s) => s.document.answers);
  const { definitions, find } = clueChecks(studio, source);
  const clued = useMemo(
    () => cluedLetters(entries, answers),
    [entries, answers],
  );
  const known = useKnownDefinitions(definitions, clued);
  return find(entries, answers, known).filter((list) => list.length > 0).length;
}
