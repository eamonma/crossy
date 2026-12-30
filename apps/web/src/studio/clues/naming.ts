// Pointing at an entry while a clue is written: the grid is asked for one, and its name goes in where
// the caret is. A press in the grid is how a maker leaves a clue too, so the grid only listens when it
// is asked, by the button, its key or a command, or when the clue can only go on with a name: "See ",
// or "With " at the start.
import { useCallback, useEffect, useRef } from "react";
import type { KeyboardEvent, RefObject } from "react";
import { asksForEntry, placeKey, printedName } from "@crossy/clues";
import type { EntryView } from "@crossy/clues";
import { useSource } from "../../grid/source";
import type { EntryAsk } from "@crossy/studio-desk";
import type { ClueFieldHandle } from "./ClueField";

export interface Naming {
  /** The grid listens. */
  readonly on: boolean;
  /** Ask, or stop asking. */
  readonly toggle: () => void;
  /** The clue as far as the caret, each time that changes. */
  readonly onCaret: (before: string) => void;
  /** The maker typed, which is an answer of its own. */
  readonly onTyped: () => void;
  readonly onKey: (event: KeyboardEvent) => boolean;
  readonly end: () => void;
}

export function useNaming({
  ask,
  entry,
  field,
  editable,
}: {
  ask: EntryAsk;
  entry: EntryView;
  field: RefObject<ClueFieldHandle | null>;
  editable: boolean;
}): Naming {
  const on = useSource(ask.now, (asked) => asked !== null);
  const by = useRef(entry);
  useEffect(() => {
    by.current = entry;
  });
  /** The words the grid has been asked for already: called off, they do not ask again. */
  const words = useRef<string | null>(null);

  const begin = useCallback(
    (keys: boolean): void =>
      ask.ask({
        by: by.current,
        keys,
        take(named, or) {
          const swap = field.current?.putName(printedName(named));
          if (or !== null && swap !== undefined)
            ask.named.set({
              entry: named,
              or,
              swap: () => swap(printedName(or)),
            });
        },
      }),
    [ask, field],
  );
  const start = useCallback((): void => {
    field.current?.restore();
    begin(true);
  }, [begin, field]);

  // Another entry's clue, or none.
  const place = placeKey(entry);
  useEffect(() => () => ask.end(), [ask, place]);

  // A command comes from a menu, which gives the keyboard back as it closes.
  const wanted = useSource(ask.wanted);
  useEffect(() => {
    if (!wanted) return;
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (!ask.wanted.read() || field.current === null) return;
        ask.wanted.set(false);
        start();
      }),
    );
  }, [wanted, ask, field, start]);

  const onCaret = useCallback(
    (before: string): void => {
      const asked = ask.now.read();
      if (!asksForEntry(before)) {
        words.current = null;
        if (asked?.keys === false) ask.end();
        return;
      }
      if (!editable || asked !== null || words.current === before) return;
      words.current = before;
      begin(false);
    },
    [ask, begin, editable],
  );
  return {
    on,
    toggle: () => (on ? ask.end() : start()),
    onCaret,
    // Where the words asked, what they are now is what counts.
    onTyped: () => {
      if (ask.now.read()?.keys === true) ask.end();
    },
    onKey: (event) => !event.nativeEvent.isComposing && ask.key(event),
    end: ask.end,
  };
}
