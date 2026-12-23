// The field a clue is written in: one line of text that can hold italics, for the title of a book
// or a film. It is a contenteditable, since a textarea cannot show a style. The browser edits the
// page; every edit is read back as styled runs, and the page is written again only when the clue
// differs from it (a reference took its name, an undo, another draft). Undo is the puzzle's own.
import {
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { KeyboardEvent, ReactNode, Ref } from "react";
import { Copy } from "@crossy/copy/studio";
import { FontItalicIcon } from "@radix-ui/react-icons";
import { Button } from "@/components/ui/button";
import { isMacPlatform } from "../../shortcuts/chords";
import { CapsLabel, cx } from "../../ui/primitives";
import { hasStyle, insertedRange, replaceRange, setStyle } from "@crossy/clues";
import type { TextPart } from "@crossy/clues";
import {
  readPasted,
  readRuns,
  readSelection,
  textOfRuns,
  writeRuns,
  writeSelection,
} from "./fieldDom";

export interface ClueFieldHandle {
  /** Put the caret at the end of the clue. */
  focus(): void;
}

const mac = (): boolean =>
  typeof navigator !== "undefined" && isMacPlatform(navigator.userAgent);

export function ClueField({
  ref,
  label,
  aside,
  describedBy,
  subject,
  runs,
  readOnly = false,
  onChange,
  onLeave,
  onUndo,
  onRedo,
  onEnter,
}: {
  ref?: Ref<ClueFieldHandle>;
  label: ReactNode;
  /** Beside the label: which draft this is. */
  aside?: ReactNode;
  describedBy?: string | undefined;
  /** Which clue this is. The caret goes to the end when it changes. */
  subject: string;
  runs: readonly TextPart[];
  readOnly?: boolean;
  onChange: (runs: TextPart[]) => void;
  onLeave: () => void;
  onUndo: () => void;
  onRedo: () => void;
  /** Enter, or the phone keyboard's return key. A clue has no line breaks. */
  onEnter: () => void;
}) {
  const labelId = useId();
  const field = useRef<HTMLDivElement>(null);
  const composing = useRef(false);
  const lastSubject = useRef(subject);
  const lastSelection = useRef<readonly [number, number]>([0, 0]);
  const shown = useRef("");
  /** Italic was turned on or off with nothing selected: it applies to what is typed next. */
  const pending = useRef<boolean | null>(null);
  const [italic, setItalic] = useState(false);

  const noteSelection = useCallback((): void => {
    if (field.current === null) return;
    const at = readSelection(field.current);
    if (at === null) return;
    const [from, to] = at;
    const [wasFrom, wasTo] = lastSelection.current;
    if (from !== wasFrom || to !== wasTo) pending.current = null;
    lastSelection.current = at;
    const before = from === to ? Math.max(0, from - 1) : from;
    setItalic(
      pending.current ?? hasStyle(readRuns(field.current), before, to, "i"),
    );
  }, []);

  useLayoutEffect(() => {
    const element = field.current;
    if (element === null || composing.current) return;
    const moved = lastSubject.current !== subject;
    lastSubject.current = subject;
    const text = textOfRuns(runs);
    shown.current = text;
    if (JSON.stringify(readRuns(element)) === JSON.stringify(runs)) return;
    writeRuns(element, runs);
    if (element.ownerDocument.activeElement !== element) return;
    const [from, to] = moved
      ? [text.length, text.length]
      : lastSelection.current;
    writeSelection(
      element,
      Math.min(from, text.length),
      Math.min(to, text.length),
    );
  }, [runs, subject]);

  const focus = useCallback((): void => {
    const element = field.current;
    if (element === null) return;
    element.focus();
    const end = textOfRuns(readRuns(element)).length;
    writeSelection(element, end, end);
  }, []);
  useImperativeHandle(ref, () => ({ focus }), [focus]);

  function put(next: TextPart[], from: number, to: number): void {
    lastSelection.current = [from, to];
    onChange(next);
  }

  function edited(): void {
    const element = field.current;
    if (element === null) return;
    let next = readRuns(element);
    const caret = readSelection(element)?.[1] ?? 0;
    const typed = insertedRange(shown.current, textOfRuns(next), caret);
    if (pending.current !== null && typed !== null) {
      const [from, to] = typed;
      if (hasStyle(next, from, to, "i") !== pending.current)
        next = setStyle(next, from, to, "i");
      if (!composing.current) pending.current = null;
    }
    put(next, caret, caret);
  }

  const toggleItalic = useCallback((): void => {
    const element = field.current;
    if (element === null || readOnly) return;
    const [from, to] = readSelection(element) ?? lastSelection.current;
    if (from === to) {
      pending.current = !italic;
      setItalic(!italic);
      element.focus();
      return;
    }
    const next = setStyle(readRuns(element), from, to, "i");
    lastSelection.current = [from, to];
    setItalic(hasStyle(next, from, to, "i"));
    element.focus();
    onChange(next);
  }, [italic, onChange, readOnly]);

  // What the browser would do by itself: its own undo, its format menu, a new line.
  const commands = useRef({ onUndo, onRedo, onEnter, toggleItalic });
  useLayoutEffect(() => {
    commands.current = { onUndo, onRedo, onEnter, toggleItalic };
  });
  useEffect(() => {
    const element = field.current;
    if (element === null) return;
    const before = (event: InputEvent): void => {
      const { inputType } = event;
      if (inputType === "historyUndo") commands.current.onUndo();
      else if (inputType === "historyRedo") commands.current.onRedo();
      else if (inputType === "formatItalic") commands.current.toggleItalic();
      else if (
        inputType === "insertParagraph" ||
        inputType === "insertLineBreak"
      )
        commands.current.onEnter();
      else if (!inputType.startsWith("format")) return;
      event.preventDefault();
    };
    element.addEventListener("beforeinput", before);
    return () => element.removeEventListener("beforeinput", before);
  }, []);
  useEffect(() => {
    document.addEventListener("selectionchange", noteSelection);
    return () => document.removeEventListener("selectionchange", noteSelection);
  }, [noteSelection]);

  function onKeyDown(event: KeyboardEvent): void {
    const mod = mac()
      ? event.metaKey && !event.ctrlKey
      : event.ctrlKey && !event.metaKey;
    if (!mod || event.altKey) return;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (key === "i" && !event.shiftKey) toggleItalic();
    else if (key === "z" && !event.shiftKey) onUndo();
    else if ((key === "z" && event.shiftKey) || (key === "y" && !mac()))
      onRedo();
    else return;
    event.preventDefault();
    event.stopPropagation();
  }

  const empty = runs.length === 0;
  return (
    <div className="sc-write">
      <div className="flex min-h-6 items-center gap-2">
        <span id={labelId} className="min-w-0 truncate" onClick={() => focus()}>
          <CapsLabel>{label}</CapsLabel>
        </span>
        <span className="ml-auto text-caption text-text-muted">{aside}</span>
        <Button
          variant="ghost"
          size="icon"
          aria-label={Copy.studioClues.field.italic}
          aria-pressed={italic}
          disabled={readOnly}
          // Keep the selection it acts on.
          onMouseDown={(event) => event.preventDefault()}
          onClick={toggleItalic}
        >
          <FontItalicIcon />
        </Button>
      </div>
      <div
        ref={field}
        role="textbox"
        aria-labelledby={labelId}
        aria-describedby={describedBy}
        aria-readonly={readOnly}
        aria-placeholder={Copy.studioClues.field.placeholder}
        contentEditable={!readOnly}
        suppressContentEditableWarning
        tabIndex={0}
        spellCheck
        autoCapitalize="sentences"
        enterKeyHint="next"
        data-placeholder={Copy.studioClues.field.placeholder}
        data-empty={empty || undefined}
        className={cx(
          "sc-field rounded-4 border border-border-strong bg-panel px-4 py-3 text-lead text-text outline-none",
          "focus-visible:ring-2 focus-visible:ring-focus-ring",
          readOnly && "opacity-60",
        )}
        onInput={edited}
        onCompositionStart={() => {
          composing.current = true;
        }}
        onCompositionEnd={() => {
          composing.current = false;
          edited();
        }}
        onKeyDown={onKeyDown}
        onBlur={onLeave}
        onDrop={(event) => event.preventDefault()}
        onPaste={(event) => {
          event.preventDefault();
          const element = field.current;
          if (element === null || readOnly) return;
          const pasted = readPasted(
            event.clipboardData.getData("text/html"),
            event.clipboardData.getData("text/plain"),
          );
          const [from, to] = readSelection(element) ?? lastSelection.current;
          const caret = from + textOfRuns(pasted).length;
          put(replaceRange(readRuns(element), from, to, pasted), caret, caret);
        }}
      />
    </div>
  );
}
