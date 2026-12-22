// What the panels share: the selected entry, its name, and how to go to another.
import { useSource } from "../../grid/source";
import { useMemo, useSyncExternalStore } from "react";
import type { RefObject } from "react";
import { Copy as Shared } from "@crossy/copy/web";
import { entryAt, entryIn } from "../autofill";
import { useSession, useStudio } from "../contracts";
import type {
  AutofillSession,
  EntryView,
  Place,
  PuzzleView,
  StudioStore,
  Survey,
} from "../contracts";

/** "51 Down". */
export const nameOf = (entry: Pick<EntryView, "number" | "dir">): string =>
  Shared.solve.clueName({ number: entry.number, direction: entry.dir });
/** "51D". */
export const tagOf = (entry: Pick<EntryView, "number" | "dir">): string =>
  Shared.solve.clueTag({ number: entry.number, direction: entry.dir });
/** Names a place by the number it has now. */
export const namer =
  (view: Pick<PuzzleView, "entries">, name: typeof nameOf = nameOf) =>
  (place: Place): string => {
    const entry = entryIn(view, place);
    return entry === undefined ? "" : name(entry);
  };

export function useSelected(studio: StudioStore): EntryView | undefined {
  const view = useStudio(studio, (s) => s.view);
  const cursor = useSession(studio.session, (s) => s.cursor);
  const direction = useSession(studio.session, (s) => s.direction);
  return useMemo(
    () => entryAt(view, cursor, direction),
    [view, cursor, direction],
  );
}

/** Select an entry, at its first empty square. */
export function goToEntry(studio: StudioStore, entry: EntryView): void {
  const { letters } = studio.read().view.slices;
  const empty = entry.squares.find((square) => !letters.has(square));
  studio.session.set({
    cursor: empty ?? entry.squares[0]!,
    direction: entry.dir,
    area: null,
  });
}
export function goToSquare(studio: StudioStore, square: number): void {
  studio.session.set({ cursor: square, area: null });
}

/** The last survey, for the grid as it is or as it was a moment ago; null before the first. */
export function useSurvey(autofill: AutofillSession): Survey | null {
  return useSource(autofill.survey, (s) =>
    s.status === "ready" ? s.survey : null,
  );
}

/** Whether a panel can be seen: not behind a tab and not collapsed. A panel stays mounted when it is
 * hidden, and work nobody sees is work wasted. */
export function useShown(ref: RefObject<HTMLElement | null>): boolean {
  const [subscribe, read] = useMemo(() => {
    let shown = typeof ResizeObserver === "undefined";
    return [
      (tell: () => void) => {
        const element = ref.current;
        if (element === null || typeof ResizeObserver === "undefined")
          return () => {};
        const observer = new ResizeObserver(() => {
          const now = element.getClientRects().length > 0;
          if (now === shown) return;
          shown = now;
          tell();
        });
        observer.observe(element);
        return () => observer.disconnect();
      },
      () => shown,
    ] as const;
  }, [ref]);
  return useSyncExternalStore(subscribe, read, read);
}
