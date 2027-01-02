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
import { cx } from "../../ui/primitives";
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
  /** Put the caret back where it was. */
  restore(): void;
  /** Put an entry's name in where the caret is, as an undo step of its own. The answer puts another
   * name in the place of it. */
  putName(name: string): (other: string) => void;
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
  tool,
  onCaret,
  onTyped,
  onKey,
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
  /** `step`: an undo step that typing before and after it does not join. */
  onChange: (runs: TextPart[], step?: string) => void;
  onLeave: () => void;
  onUndo: () => void;
  onRedo: () => void;
  /** Enter, or the phone keyboard's return key. A clue has no line breaks. */
  onEnter: () => void;
  /** Beside Italic. */
  tool?: ReactNode;
  /** The clue as far as the caret, when the caret moves. */
  onCaret: (before: string) => void;
  /** Something was typed or pasted. */
  onTyped: () => void;
  /** True when the key is not the field's. */
  onKey: (event: KeyboardEvent) => boolean;
}) {
  const labelId = useId();
  const field = useRef<HTMLDivElement>(null);
  const composing = useRef(false);
  const lastSubject = useRef<string | null>(null);
  const lastSelection = useRef<readonly [number, number]>([0, 0]);
  const shown = useRef("");
  /** The clue as it was when a name was last put in it. */
  const beforeName = useRef<{
    readonly words: string;
    readonly caret: readonly [number, number];
  } | null>(null);
  /** Italic was turned on or off with nothing selected: it applies to what is typed next. */
  const pending = useRef<boolean | null>(null);
  const [italic, setItalic] = useState(false);

  const caretAt = useRef(onCaret);
  useLayoutEffect(() => {
    caretAt.current = onCaret;
  });
  const noteSelection = useCallback((): void => {
    if (field.current === null) return;
    const at = readSelection(field.current);
    if (at === null) return;
    const [from, to] = at;
    const [wasFrom, wasTo] = lastSelection.current;
    if (from !== wasFrom || to !== wasTo) pending.current = null;
    lastSelection.current = at;
    const before = from === to ? Math.max(0, from - 1) : from;
    const clue = readRuns(field.current);
    setItalic(pending.current ?? hasStyle(clue, before, to, "i"));
    if (field.current.ownerDocument.activeElement === field.current)
      caretAt.current(textOfRuns(clue).slice(0, from));
  }, []);

  useLayoutEffect(() => {
    const element = field.current;
    if (element === null || composing.current) return;
    const moved = lastSubject.current !== subject;
    lastSubject.current = subject;
    const text = textOfRuns(runs);
    shown.current = text;
    if (moved) lastSelection.current = [text.length, text.length];
    // The name taken out again: the caret is back where the name went in.
    else if (text === beforeName.current?.words)
      lastSelection.current = beforeName.current.caret;
    if (JSON.stringify(readRuns(element)) === JSON.stringify(runs)) return;
    writeRuns(element, runs);
    if (element.ownerDocument.activeElement !== element) return;
    const [from, to] = lastSelection.current;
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
  const put = useCallback(
    (next: TextPart[], from: number, to: number, step?: string): void => {
      lastSelection.current = [from, to];
      onChange(next, step);
    },
    [onChange],
  );
  useImperativeHandle(ref, () => {
    const element = (): HTMLElement => field.current!;
    // What the browser says now comes first: `selectionchange` is late when keys come fast.
    const caret = (length: number): [number, number] => {
      const [from, to] = readSelection(element()) ?? lastSelection.current;
      return [Math.min(from, length), Math.min(to, length)];
    };
    return {
      focus,
      restore() {
        const { length } = textOfRuns(readRuns(element()));
        const [from, to] = caret(length);
        element().focus();
        writeSelection(element(), from, to);
      },
      putName(name) {
        const clue = readRuns(element());
        const words = textOfRuns(clue);
        const [from, to] = caret(words.length);
        beforeName.current = { words, caret: [from, to] };
        // A name stands apart from the words round it.
        const lead = /[^\s([“‘"'*/–—-]$/.test(words.slice(0, from)) ? " " : "";
        const trail = /^[A-Za-z0-9]/.test(words.slice(to)) ? " " : "";
        const at = from + lead.length;
        const step = `name:${crypto.randomUUID()}`;
        const end = at + name.length + trail.length;
        const added = [{ t: lead + name + trail }];
        put(replaceRange(clue, from, to, added), end, end, step);
        return (other) => {
          const now = readRuns(element());
          const upTo = at + name.length;
          if (textOfRuns(now).slice(at, upTo) !== name) return;
          const [was] = caret(Infinity);
          const next = was < upTo ? was : was + other.length - name.length;
          put(replaceRange(now, at, upTo, [{ t: other }]), next, next, step);
        };
      },
    };
  }, [focus, put]);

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
    onTyped();
    put(next, caret, caret);
    onCaret(textOfRuns(next).slice(0, caret));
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
    if (onKey(event)) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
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
    <div className="sc-write min-w-0 rounded-4 border border-border-strong bg-panel has-[.sc-field:focus-visible]:ring-2 has-[.sc-field:focus-visible]:ring-focus-ring">
      <span id={labelId} className="sr-only">
        {label}
      </span>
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
          "sc-field px-3 py-2 text-lead text-text outline-none",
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
          onTyped();
          put(replaceRange(readRuns(element), from, to, pasted), caret, caret);
        }}
      />
      <div className="sc-field-tools flex items-center px-1 pb-1">
        {tool}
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
        {aside !== null && (
          <span className="ml-auto px-2 text-caption text-text-muted">
            {aside}
          </span>
        )}
      </div>
    </div>
  );
}
