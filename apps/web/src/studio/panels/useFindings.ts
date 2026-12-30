// The puzzle's errors and warnings as a panel reads them. @crossy/studio-desk finds and words them.
import { useMemo, useSyncExternalStore } from "react";
import { findingsOf, nameOfWarning } from "@crossy/studio-desk";
import type { Findings } from "@crossy/studio-desk";
import { useCluesWithWarnings } from "../clues/clueWarnings";
import { useStudio } from "../contracts";
import type { StudioServices, StudioStore, Warning } from "../contracts";

/** Errors, warnings, the warnings the maker chose not to see, and how many clues have warnings. Those
 * are listed and ignored where the clues are. */
export function useFindings(
  studio: StudioStore,
  { ignored, definitions }: Pick<StudioServices, "ignored" | "definitions">,
): Findings & { readonly ignored: readonly Warning[]; readonly clues: number } {
  const clues = useCluesWithWarnings(studio, definitions);
  const document = useStudio(studio, (s) => s.document);
  const view = useStudio(studio, (s) => s.view);
  const id = useStudio(studio, (s) => s.id);
  const read = () => ignored.read(id);
  const names = useSyncExternalStore(ignored.subscribe, read, read);
  return useMemo(() => {
    const { errors, warnings } = findingsOf(document, view);
    const isIgnored = (w: Warning): boolean => names.has(nameOfWarning(w));
    return {
      errors,
      warnings: warnings.filter((w) => !isIgnored(w)),
      ignored: warnings.filter(isIgnored),
      clues,
    };
  }, [document, view, names, clues]);
}
