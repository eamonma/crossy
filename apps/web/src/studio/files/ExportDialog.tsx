// Taking a puzzle out of the Studio: the kinds of file there are, and for the one that is chosen what it has
// no place for, said before there is a file. A kind that keeps everything has nothing under it.
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { CircleAlertIcon, InfoIcon, LockIcon } from "lucide-react";
import { Copy } from "@crossy/copy/studio";
import { exportNews, fileName, writeFile } from "@crossy/studio-formats";
import type { ExportNews, FileKind } from "@crossy/studio-formats";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { downloadFile } from "../../lib/downloadFile";
import { ErrorLine } from "../../ui/ErrorLine";
import type { PuzzleView, StudioDocument } from "../contracts";
import { PrintPuzzle } from "./PrintPuzzle";
import "./files.css";

const words = Copy.studioFiles;
const KINDS = ["puz", "ipuz", "pdf", "crossy"] as const;
type Kind = (typeof KINDS)[number];

export interface Exported {
  readonly document: StudioDocument;
  readonly view: PuzzleView;
}

export function ExportDialog({
  open,
  onOpenChange,
  puzzle,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** As it stands when the dialog opens. */
  puzzle: () => Exported;
}) {
  const [printing, setPrinting] = useState<Exported | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  // Before the dialog takes the keyboard, so that the pages can give it back to where it was.
  if (open && opener.current === null)
    opener.current = document.activeElement as HTMLElement | null;
  useEffect(() => {
    if (!open && printing === null) opener.current = null;
  }, [open, printing]);
  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          aria-describedby={undefined}
          className="max-h-dvh overflow-y-auto sm:max-w-lg"
        >
          <Choices
            puzzle={puzzle}
            onPrint={(what) => {
              setPrinting(what);
              onOpenChange(false);
            }}
            onClose={() => onOpenChange(false)}
          />
        </DialogContent>
      </Dialog>
      {printing !== null && (
        <PrintPuzzle
          {...printing}
          onClose={() => setPrinting(null)}
          returnTo={() => opener.current}
        />
      )}
    </>
  );
}

function Choices({
  puzzle,
  onPrint,
  onClose,
}: {
  puzzle: () => Exported;
  onPrint: (puzzle: Exported) => void;
  onClose: () => void;
}) {
  const id = useId();
  const [exported] = useState(puzzle);
  const { document: made, view } = exported;
  const news = useMemo(() => exportNews(made, view), [made, view]);
  const [kind, setKind] = useState<Kind>("puz");
  const [failed, setFailed] = useState(false);
  const title = made.meta.title.trim();
  const save = (file: FileKind): void => {
    try {
      const bytes = writeFile(made, file, view);
      // As bytes and nothing more: with a type of its own a browser may add an ending to the name.
      const type = "application/octet-stream";
      downloadFile(new Blob([bytes.slice()], { type }), fileName(title, file));
      onClose();
    } catch {
      setFailed(true);
    }
  };
  return (
    <>
      <DialogHeader>
        <DialogTitle className="mr-8 wrap-anywhere">
          {words.export.title({ title: title || Copy.studio.list.untitled })}
        </DialogTitle>
      </DialogHeader>
      <fieldset className="sf-kinds">
        <legend className="sr-only">{words.export.kind}</legend>
        {KINDS.map((one) => (
          <label
            key={one}
            className="sf-kind has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus-ring"
          >
            <input
              className="sf-kind-button"
              type="radio"
              name={id}
              checked={one === kind}
              onChange={() => {
                setKind(one);
                setFailed(false);
              }}
            />
            <span className="sf-kind-name">{words.export[one].name}</span>
            <span className="sf-kind-says">{words.export[one].says}</span>
          </label>
        ))}
      </fieldset>
      <div className="sf-news" aria-live="polite">
        <NewsOf kind={kind} news={news} />
        {failed && <ErrorLine role="alert">{words.export.failed}</ErrorLine>}
      </div>
      <DialogFooter>
        <Button type="button" variant="ghost" size="lg" onClick={onClose}>
          {Copy.studio.create.cancel}
        </Button>
        <Button
          type="button"
          size="lg"
          disabled={kind === "puz" && news.lostInPuz === null}
          onClick={() => (kind === "pdf" ? onPrint(exported) : save(kind))}
        >
          {words.export[kind].go}
        </Button>
      </DialogFooter>
    </>
  );
}

/** What there is to say of one kind of file. Nothing, where the file has everything. */
function NewsOf({
  kind,
  news: { lostInPuz, yours, unfinished },
}: {
  kind: Kind;
  news: ExportNews;
}) {
  if (kind === "pdf" || kind === "crossy") return null;
  if (kind === "puz" && lostInPuz === null)
    return (
      <Line icon={<CircleAlertIcon />}>
        <p>{words.lost.bars}</p>
      </Line>
    );
  const lost = kind === "puz" ? [...lostInPuz!] : [];
  const kept = privateLine(yours);
  return (
    <>
      {lost.length > 0 && (
        <Line icon={<InfoIcon />}>
          <p>{words.lost.title}</p>
          <ul>
            {lost.map(([what, count]) => {
              const line = words.lost[what];
              return (
                <li key={what}>
                  {typeof line === "string" ? line : line({ count })}
                </li>
              );
            })}
          </ul>
        </Line>
      )}
      {(unfinished.squares > 0 || unfinished.clues > 0) && (
        <Line icon={<InfoIcon />}>
          <p>
            {unfinished.squares > 0
              ? words.unfinished.squares({ count: unfinished.squares })
              : words.unfinished.clues({ count: unfinished.clues })}
          </p>
        </Line>
      )}
      {kept !== null && (
        <Line icon={<LockIcon />} quiet>
          <p>{kept}</p>
        </Line>
      )}
    </>
  );
}

/** What is the maker's alone and is kept back on purpose, which is not a loss. */
function privateLine({ notes, clues }: ExportNews["yours"]): string | null {
  if (clues === 0) return notes ? words.yours.notes : null;
  return notes
    ? words.yours.both({ count: clues })
    : words.yours.clues({ count: clues });
}

function Line({
  icon,
  quiet,
  children,
}: {
  icon: ReactNode;
  quiet?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="sf-line" data-quiet={quiet}>
      {icon}
      <div>{children}</div>
    </div>
  );
}
