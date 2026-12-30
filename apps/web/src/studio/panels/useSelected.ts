// What the panels share: the selected entry, and the last survey.
import { useSource } from "../../grid/source";
import { useMemo, useSyncExternalStore } from "react";
import type { RefObject } from "react";
import { entryAt } from "@crossy/studio-desk";
import { useSession, useStudio } from "../contracts";
import type {
  AutofillSession,
  EntryView,
  StudioStore,
  Survey,
} from "../contracts";

export function useSelected(studio: StudioStore): EntryView | undefined {
  const view = useStudio(studio, (s) => s.view);
  const cursor = useSession(studio.session, (s) => s.cursor);
  const direction = useSession(studio.session, (s) => s.direction);
  return useMemo(
    () => entryAt(view, cursor, direction),
    [view, cursor, direction],
  );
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
