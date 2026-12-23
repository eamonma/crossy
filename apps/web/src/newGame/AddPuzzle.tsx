// The ways to add a puzzle, side by side where there is room: a file, making one with Slop where the
// account has it, pasted text, and the browser extension. A refusal is said here, and what was pasted
// stays to be put right.
import { useEffect, useId, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Cross2Icon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { ErrorLine } from "../ui/ErrorLine";
import { Spinner } from "../ui/settings/layout";
import type { NewGame } from "./useNewGame";

const C = Copy.create.add;

/** The paste field's placeholder: code rather than language, so not catalog copy. */
const JSON_SKELETON = '{ "size": { "rows": 15, "cols": 15 }, "grid": [ … ] }';

export function AddPuzzle({
  game,
  first = false,
  onAdded,
  onMake,
  onClose,
}: {
  game: NewGame;
  /** For someone with no puzzles this is the page. */
  first?: boolean;
  onAdded: () => void;
  /** To Slop, for an account that has it. */
  onMake?: (() => void) | undefined;
  onClose?: () => void;
}) {
  const id = useId();
  const picker = useRef<HTMLInputElement>(null);
  const [pasting, setPasting] = useState(false);
  const [text, setText] = useState("");
  const { adding } = game;
  const add = async (what: Parameters<NewGame["add"]>[0]): Promise<void> => {
    if (await game.add(what)) onAdded();
  };
  return (
    <section className="ng-add" aria-label={C.show}>
      <Way
        title={C.file.title}
        body={
          <>
            {C.file.body} <span className="ng-add-drop">{C.file.drop}</span>
          </>
        }
      >
        <Button
          type="button"
          size="lg"
          variant={first ? "default" : "secondary"}
          disabled={adding}
          onClick={() => picker.current?.click()}
        >
          {adding && !pasting && <Spinner />}
          {C.file.choose}
        </Button>
        <input
          ref={picker}
          type="file"
          className="sr-only"
          tabIndex={-1}
          aria-label={C.file.label}
          accept=".json,application/json"
          onChange={(e) => {
            const chosen = [...(e.target.files ?? [])];
            // So the same file can be chosen again once it is put right.
            e.target.value = "";
            if (chosen.length > 0) void add(chosen);
          }}
        />
      </Way>
      {onMake !== undefined && (
        <Way title={Copy.slop.newGame.title} body={Copy.slop.newGame.body}>
          <Button type="button" size="lg" variant="secondary" onClick={onMake}>
            {Copy.slop.newGame.make}
          </Button>
        </Way>
      )}
      <Way title={C.paste.title} body={pasting ? null : C.paste.body}>
        {pasting ? (
          <>
            <Label htmlFor={id} className="sr-only">
              {C.paste.label}
            </Label>
            <textarea
              id={id}
              autoFocus
              rows={4}
              spellCheck={false}
              value={text}
              className="field ng-paste"
              placeholder={JSON_SKELETON}
              onChange={(e) => {
                setText(e.target.value);
                game.forgetRefused();
              }}
            />
            <div className="ng-buttons">
              <Button
                type="button"
                size="lg"
                variant="secondary"
                disabled={text.trim() === "" || adding}
                onClick={() => void add({ text })}
              >
                {adding && <Spinner />}
                {C.paste.submit}
              </Button>
              <Button
                type="button"
                size="lg"
                variant="ghost"
                onClick={() => {
                  setPasting(false);
                  setText("");
                  game.forgetRefused();
                }}
              >
                {C.paste.cancel}
              </Button>
            </div>
          </>
        ) : (
          <Button
            type="button"
            size="lg"
            variant="secondary"
            onClick={() => setPasting(true)}
          >
            {C.paste.show}
          </Button>
        )}
      </Way>
      <Way title={C.site.title} body={C.site.body} />
      {game.refused !== null && (
        <div className="ng-add-refused">
          <ErrorLine role="alert">{game.refused}</ErrorLine>
        </div>
      )}
      {onClose !== undefined && (
        <div className="ng-add-close">
          <Button
            type="button"
            variant="ghost"
            size="icon-lg"
            aria-label={C.close}
            onClick={onClose}
          >
            <Cross2Icon />
          </Button>
        </div>
      )}
    </section>
  );
}

function Way({
  title,
  body,
  children,
}: {
  title: string;
  body: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="ng-add-way">
      <h2 className="ng-heading">{title}</h2>
      {body !== null && <p className="ng-line">{body}</p>}
      {children}
    </div>
  );
}

/** How long after the last word of a drag it is over. A browser says one is going on far more often. */
const DRAG_OVER_MS = 600;

/** A file dragged over the page, and dropped anywhere in the window: missing the page would otherwise open
 * the file in its place. Answers whether one is being dragged. */
export function useFileDrop(
  onFiles: (files: readonly File[]) => void,
): boolean {
  const [over, setOver] = useState(false);
  const latest = useRef(onFiles);
  latest.current = onFiles;
  useEffect(() => {
    let last: ReturnType<typeof setTimeout> | undefined;
    const ofFiles = (e: DragEvent): boolean =>
      e.dataTransfer?.types.includes("Files") === true;
    const dragged = (e: DragEvent): void => {
      if (!ofFiles(e)) return;
      e.preventDefault();
      setOver(true);
      clearTimeout(last);
      last = setTimeout(() => setOver(false), DRAG_OVER_MS);
    };
    const dropped = (e: DragEvent): void => {
      if (!ofFiles(e)) return;
      e.preventDefault();
      clearTimeout(last);
      setOver(false);
      const files = [...(e.dataTransfer?.files ?? [])];
      if (files.length > 0) latest.current(files);
    };
    window.addEventListener("dragover", dragged);
    window.addEventListener("drop", dropped);
    return () => {
      clearTimeout(last);
      window.removeEventListener("dragover", dragged);
      window.removeEventListener("drop", dropped);
    };
  }, []);
  return over;
}
