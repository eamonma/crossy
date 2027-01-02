// A maker's puzzle before the browser's print window: the pages, and whether the answers go with them. The
// same options as a room's (print/PrintOptions.tsx).
import { useId, useMemo, useState } from "react";
import { Copy } from "@crossy/copy/studio";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { PageOptions } from "../../print/PrintOptions";
import { PrintOnRequest } from "../../print/RoomPrint";
import type { PuzzleView, StudioDocument } from "../contracts";
import { pagesOf } from "./pages";

const words = Copy.studioFiles.print;

export function PrintPuzzle({
  document: puzzle,
  view,
  onClose,
  returnTo,
}: {
  document: StudioDocument;
  view: PuzzleView;
  onClose: () => void;
  /** Where the keyboard goes once the options close. */
  returnTo: () => HTMLElement | null;
}) {
  const id = useId();
  const [withAnswers, setWithAnswers] = useState(false);
  const all = useMemo(
    () => pagesOf(puzzle, view, Copy.studio.list.untitled),
    [puzzle, view],
  );
  const pages = useMemo(
    () => [all.puzzle, ...(withAnswers ? [all.answers] : [])],
    [all, withAnswers],
  );
  return (
    <>
      <PrintOnRequest pages={pages} />
      <PageOptions
        open
        onOpenChange={(open) => !open && onClose()}
        returnTo={returnTo}
        title={words.title({ title: all.puzzle.words.title })}
        pages={pages}
        says={words.paper}
      >
        <div className="po-switch">
          <Label htmlFor={id}>{words.answers}</Label>
          <Switch
            id={id}
            checked={withAnswers}
            onCheckedChange={setWithAnswers}
          />
        </div>
      </PageOptions>
    </>
  );
}
