// A theme entry that leaves the grid is said once, with Undo, whatever the maker did that took it: a
// letter typed over, a black square, a smaller grid. One place looks at the grid before and after, so no
// command reports for itself. What autofill puts in does not come through here.
import { Copy } from "@crossy/copy/studio";
import { leftTheGrid } from "@crossy/studio";
import type { PuzzleView } from "../contracts";
import type { NoticeMessage } from "../Notice";
import type { OwnedStudioStore } from "../store/studioStore";
import { joinList } from "../../ui/listJoin";

export function watchDepartures(
  store: Pick<OwnedStudioStore, "read" | "history">,
  { undo, say }: { undo: () => void; say: (message: NoticeMessage) => void },
): (before: PuzzleView) => void {
  let before: PuzzleView | null = null;
  const look = (): void => {
    const left = leftTheGrid(before!, store.read().view);
    before = null;
    if (left.length === 0) return;
    const at = store.history().undo.length;
    say({
      text: Copy.studio.said.leftGrid({
        entries: joinList(left),
        count: left.length,
      }),
      // Back to before it left, with whatever was done to the grid since.
      undo: () => {
        for (let n = store.history().undo.length; n >= at && n > 0; n -= 1)
          undo();
      },
    });
  };
  // A few commands run together are one act: a word that comes out to go somewhere else has not left.
  return (view) => {
    if (before === null) queueMicrotask(look);
    before ??= view;
  };
}
