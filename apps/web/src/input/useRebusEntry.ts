// The room's rebus entry (design/solve/REBUS.md): the state a solve screen holds while someone
// composes several letters for one square, and the handful of ways in and out. The rules are the
// pure modules' (rebus.ts, rebusKeys.ts); this hook only keeps the entry, applies what it writes,
// and remembers on this device that the person has written one, so the first-time line (R25)
// leaves for good.
import { useCallback, useEffect, useState } from "react";
import type { InputEnv, Mutation, Selection } from "./actions";
import { openRebus, rebusKeep } from "./rebus";
import type { RebusEntry } from "./rebus";
import { rebusKeyEffect, rebusLeave } from "./rebusKeys";

/** Set once the person has written a rebus square on this device (R25). */
export const REBUS_LEARNED_KEY = "crossy.rebus.learned";

function readLearned(): boolean {
  try {
    return globalThis.localStorage?.getItem(REBUS_LEARNED_KEY) === "1";
  } catch {
    return false;
  }
}

function writeLearned(): void {
  try {
    globalThis.localStorage?.setItem(REBUS_LEARNED_KEY, "1");
  } catch {
    // Storage refused (private mode, quota): the line shows again next time, nothing worse.
  }
}

export interface RebusRoom {
  /** The open entry, or null. */
  readonly entry: RebusEntry | null;
  /** The first-time line shows (R25). */
  readonly hint: boolean;
  /** Bumped on each letter refused past the cap (R9). */
  readonly full: number;
  /** A key from the keyboard. True when the entry took it (open, grow, write, move). `repeat` is a
   * held key's autorepeat: a held Backspace stops at an empty entry and never closes it (R15). */
  key(key: string, shift: boolean, repeat?: boolean): boolean;
  /** The Rebus key: opens an entry on the cursor's square, or writes the open one (R1, R12). */
  press(): void;
  /** A held square (R2): writes any open entry, then opens one there. */
  hold(cell: number): void;
  /** Before any move that is not a key (a click, a clue jump): write and close (R13). */
  leave(): void;
  /** A press on the entry or its square: keep the opening value to add to it (R18). */
  keep(): void;
}

export function useRebusEntry({
  env,
  values,
  enabled,
  apply,
  select,
  togglePencil,
  initial,
}: {
  /** The board as input sees it, read fresh at each call. */
  env: () => InputEnv;
  /** What each square renders now, for an entry's opening value. */
  values: ReadonlyMap<number, string>;
  /** The room takes letters from this person: a solver or host, synced, ongoing (R4). */
  enabled: boolean;
  apply: (mutations: readonly Mutation[]) => void;
  select: (selection: Selection) => void;
  togglePencil: () => void;
  /** An entry already open on the first render: the lab's stills only. */
  initial?: () => RebusEntry | null;
}): RebusRoom {
  const [entry, setEntry] = useState<RebusEntry | null>(
    () => initial?.() ?? null,
  );
  const [full, setFull] = useState(0);
  const [learned, setLearned] = useState(readLearned);

  // A room that stops taking letters closes the entry, writing nothing (R17).
  useEffect(() => {
    if (!enabled) setEntry(null);
  }, [enabled]);

  const write = useCallback(
    (mutations: readonly Mutation[]) => {
      if (mutations.length === 0) return;
      apply(mutations);
      if (!learned) {
        setLearned(true);
        writeLearned();
      }
    },
    [apply, learned],
  );

  const key = (k: string, shift: boolean, repeat = false): boolean => {
    if (!enabled) return false;
    // A held Backspace empties the entry and holds there, so it never closes the entry and runs
    // on into the word's letters; a fresh press closes it (R15).
    if (
      repeat &&
      entry !== null &&
      entry.letters === "" &&
      (k === "Backspace" || k === "Delete")
    )
      return true;
    const out = rebusKeyEffect(env(), values, entry, k, shift);
    if (out === null) return false;
    if (out.togglePencil === true) togglePencil();
    if (out.full === true) setFull((n) => n + 1);
    write(out.mutations);
    setEntry(out.entry);
    select(out.selection);
    return true;
  };

  const leaveNow = (): void => {
    if (entry === null) return;
    write(rebusLeave(entry, env().pencil === true));
    setEntry(null);
  };

  return {
    entry,
    hint: !learned,
    full,
    key,
    press: () => {
      if (!enabled) return;
      if (entry === null) {
        const { cell } = env().selection;
        setEntry(openRebus(cell, values.get(cell) ?? null));
        setFull(0);
        return;
      }
      key("Enter", false);
    },
    hold: (cell) => {
      if (!enabled) return;
      leaveNow();
      select({ ...env().selection, cell });
      setEntry(openRebus(cell, values.get(cell) ?? null));
      setFull(0);
    },
    leave: leaveNow,
    keep: () => {
      if (entry !== null) setEntry(rebusKeep(entry));
    },
  };
}
