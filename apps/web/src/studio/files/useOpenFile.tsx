// The Studio's way in for a file: a picker, or a file dropped anywhere on the page. A file that comes in whole
// opens at once. One that does not says first what the Studio has no place for.
import { useRef, useState } from "react";
import type { ReactNode } from "react";
import { InfoIcon, NotebookPenIcon } from "lucide-react";
import { Copy } from "@crossy/copy/studio";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useFileDrop } from "../../ui/useFileDrop";
import type { StudioDocument } from "../contracts";
import { LossList, NewsLine } from "./news";
import type { FileOutcome } from "./readMakersFile";

const words = Copy.studioFiles.opening;
const PICKED = ".puz,.ipuz,.crossy,.json,application/json";

export function useOpenFile({
  newId,
  onOpen,
}: {
  newId: () => string;
  /** Put the puzzle with the maker's others and open it. */
  onOpen: (document: StudioDocument) => Promise<void>;
}): { readonly choose: () => void; readonly boxes: ReactNode } {
  const input = useRef<HTMLInputElement>(null);
  const [outcome, setOutcome] = useState<FileOutcome | null>(null);
  const choose = (): void => input.current?.click();

  const take = async (files: readonly File[]): Promise<void> => {
    const [file, ...more] = files;
    if (file === undefined) return;
    if (more.length > 0)
      return setOutcome({ file: file.name, why: words.oneAtATime });
    let read: FileOutcome;
    try {
      // The readers come in a file of their own: most visits open none.
      const { readMakersFile } = await import("./readMakersFile");
      read = await readMakersFile(file, newId);
    } catch {
      read = { file: file.name, why: words.unread };
    }
    if ("document" in read && read.lost.size === 0 && read.noted === 0)
      return onOpen(read.document);
    setOutcome(read);
  };
  const over = useFileDrop((files) => void take(files));

  return {
    choose,
    boxes: (
      <>
        <input
          ref={input}
          type="file"
          accept={PICKED}
          aria-label={words.picker}
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            // The same file can be chosen again.
            e.target.value = "";
            void take(files);
          }}
        />
        {over && (
          <div
            className="pointer-events-none fixed inset-3 z-(--z-dropdown) grid place-items-center rounded-5 border-2 border-dashed border-focus-ring bg-panel/90"
            aria-hidden
          >
            <p className="m-0 rounded-4 bg-panel px-5 py-3 text-center text-lead font-semibold text-text">
              {words.drop}
            </p>
          </div>
        )}
        <OutcomeDialog
          outcome={outcome}
          onClose={() => setOutcome(null)}
          onAnother={() => {
            setOutcome(null);
            choose();
          }}
          onOpen={(document) => {
            setOutcome(null);
            void onOpen(document);
          }}
        />
      </>
    ),
  };
}

function OutcomeDialog({
  outcome,
  onClose,
  onAnother,
  onOpen,
}: {
  outcome: FileOutcome | null;
  onClose: () => void;
  onAnother: () => void;
  onOpen: (document: StudioDocument) => void;
}) {
  // What it says stays while the box goes.
  const [shown, setShown] = useState(outcome);
  if (outcome !== null && outcome !== shown) setShown(outcome);
  return (
    <Dialog open={outcome !== null} onOpenChange={(open) => !open && onClose()}>
      {shown !== null &&
        ("why" in shown ? (
          <DialogContent>
            <DialogHeader>
              <DialogTitle className="mr-8 wrap-anywhere">
                {words.cannot({ file: shown.file })}
              </DialogTitle>
              <DialogDescription>{shown.why}</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="ghost" size="lg" onClick={onClose}>
                {words.close}
              </Button>
              <Button size="lg" onClick={onAnother}>
                {words.another}
              </Button>
            </DialogFooter>
          </DialogContent>
        ) : (
          <Losses {...shown} onClose={onClose} onOpen={onOpen} />
        ))}
    </Dialog>
  );
}

/** The puzzle, as far as a line can say which one. */
function linesOf({ grid, meta }: StudioDocument): string {
  return [
    Copy.studio.list.size({ cols: grid.cols, rows: grid.rows }),
    meta.byline,
    meta.copyright ?? "",
  ]
    .filter((line) => line !== "")
    .join(" · ");
}

function Losses({
  file,
  document: made,
  lost,
  noted,
  onClose,
  onOpen,
}: Extract<FileOutcome, { document: StudioDocument }> & {
  onClose: () => void;
  onOpen: (document: StudioDocument) => void;
}) {
  return (
    <DialogContent className="max-h-dvh overflow-y-auto sm:max-w-md">
      <DialogHeader>
        <DialogTitle className="mr-8 wrap-anywhere">
          {words.title({ title: made.meta.title || file })}
        </DialogTitle>
        <DialogDescription className="wrap-anywhere">
          {linesOf(made)}
        </DialogDescription>
      </DialogHeader>
      <div data-news className="flex flex-col gap-3">
        {lost.size > 0 && (
          <NewsLine icon={<InfoIcon />}>
            <p>{words.lostTitle}</p>
            <LossList losses={lost} />
          </NewsLine>
        )}
        {noted > 0 && (
          <NewsLine icon={<NotebookPenIcon />}>
            <p>{words.notes({ count: noted })}</p>
          </NewsLine>
        )}
      </div>
      <DialogFooter>
        <Button variant="ghost" size="lg" onClick={onClose}>
          {Copy.studio.create.cancel}
        </Button>
        <Button size="lg" onClick={() => onOpen(made)}>
          {words.go}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
