// The ways to another puzzle: making one with Slop where the account has it, a file, pasted text, and the
// browser extension. Behind one button for somebody with puzzles (NewPuzzle), and open beside the board
// for somebody with none (FirstPuzzle), where the empty board takes the file.
import { useEffect, useId, useRef, useState } from "react";
import type { Ref } from "react";
import {
  ClipboardIcon,
  Cross2Icon,
  FileIcon,
  PlusIcon,
} from "@radix-ui/react-icons";
import { SquareIcon } from "../ui/SquareIcon";
import { SLOP_WORDS_MAX } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { canHaveExtension } from "../lib/platform";
import { ErrorLine } from "../ui/ErrorLine";
import { Spinner } from "../ui/settings/layout";

const C = Copy.create.add;

/** The paste field's placeholder: code rather than language, so not catalog copy. */
const JSON_SKELETON = '{ "size": { "rows": 15, "cols": 15 }, "grid": [ … ] }';

/** To Slop, for an account that has it, with the words already typed. */
export type OnMake = (words: string) => void;

const extension = (): boolean =>
  canHaveExtension(navigator.userAgent, navigator.maxTouchPoints);

/** The extension's button, as the browser's toolbar shows it. */
const CrossyButton = () => (
  <img src="/favicon.svg" alt="" className="ng-site-mark" />
);

/* ---- For somebody with puzzles ---- */

export function NewPuzzle({
  button,
  adding,
  onMake,
  onFile,
  onPaste,
}: {
  button: Ref<HTMLButtonElement>;
  adding: boolean;
  onMake: OnMake | undefined;
  onFile: () => void;
  onPaste: () => void;
}) {
  // Whatever opens from the menu takes the keyboard, and the button does not take it back.
  const went = useRef(false);
  const go = (to: () => void) => (): void => {
    went.current = true;
    to();
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          ref={button}
          type="button"
          variant="ghost"
          size="lg"
          disabled={adding}
        >
          {adding ? <Spinner /> : <PlusIcon />}
          {C.show}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        collisionPadding={12}
        className="w-68"
        onCloseAutoFocus={(e) => {
          if (went.current) e.preventDefault();
          went.current = false;
        }}
      >
        <div className="ng-menu">
          {onMake !== undefined && (
            <DropdownMenuItem onSelect={go(() => onMake(""))}>
              <SquareIcon name="slop" />
              {C.slop}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={onFile}>
            <FileIcon />
            {C.file.choose}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={go(onPaste)}>
            <ClipboardIcon />
            {C.paste.show}
          </DropdownMenuItem>
          {extension() && (
            <>
              <DropdownMenuSeparator />
              <p className="ng-menu-site">
                <CrossyButton />
                {C.site.body}
              </p>
            </>
          )}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/* ---- For somebody with none ---- */

export function FirstPuzzle({
  onMake,
  ...paste
}: { onMake: OnMake | undefined } & Omit<
  React.ComponentProps<typeof PastePuzzle>,
  "onClose"
>) {
  const id = useId();
  const [words, setWords] = useState("");
  return (
    <div className="ng-ways">
      {onMake !== undefined && (
        <section className="ng-way">
          <label htmlFor={id} className="ng-heading">
            {Copy.slop.ask.words}
          </label>
          <textarea
            id={id}
            rows={2}
            maxLength={SLOP_WORDS_MAX}
            className="field ng-words"
            placeholder={Copy.slop.ask.example}
            value={words}
            onChange={(e) => setWords(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.shiftKey) return;
              e.preventDefault();
              onMake(words.trim());
            }}
          />
          <Button type="button" size="lg" onClick={() => onMake(words.trim())}>
            {Copy.slop.newGame.make}
          </Button>
        </section>
      )}
      <PastePuzzle {...paste} />
      {extension() && (
        <section className="ng-way ng-way-site">
          <CrossyButton />
          <div>
            <h2 className="ng-heading">{C.site.title}</h2>
            <p className="ng-line">{C.site.body}</p>
          </div>
        </section>
      )}
    </div>
  );
}

/** A refusal is said here, and what was pasted stays to be put right. */
export function PastePuzzle({
  adding,
  refused,
  onPaste,
  onType,
  onClose,
}: {
  adding: boolean;
  /** Why the text was not a puzzle. */
  refused: string | null;
  onPaste: (text: string) => void;
  /** The text has changed since it was refused. */
  onType: () => void;
  /** Given where it was opened by a press, and has the place to itself. */
  onClose?: () => void;
}) {
  const id = useId();
  const [text, setText] = useState("");
  const alone = onClose !== undefined;
  return (
    <section className="ng-way" data-alone={alone || undefined}>
      <div className="ng-way-head">
        <label htmlFor={id} className="ng-heading">
          {C.paste.title}
        </label>
        {alone && (
          <Button
            type="button"
            variant="ghost"
            size="icon-lg"
            aria-label={C.paste.close}
            onClick={onClose}
          >
            <Cross2Icon />
          </Button>
        )}
      </div>
      <textarea
        id={id}
        rows={alone ? 10 : 2}
        autoFocus={alone}
        spellCheck={false}
        className="field ng-paste"
        placeholder={JSON_SKELETON}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          onType();
        }}
      />
      {refused !== null && <ErrorLine role="alert">{refused}</ErrorLine>}
      {(alone || text.trim() !== "") && (
        <Button
          type="button"
          size="lg"
          variant="secondary"
          disabled={text.trim() === "" || adding}
          onClick={() => onPaste(text)}
        >
          {adding && <Spinner />}
          {C.paste.submit}
        </Button>
      )}
    </section>
  );
}

/* ---- A file dropped on the page ---- */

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
