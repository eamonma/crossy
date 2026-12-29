// Dismissing a clue somebody asked about (design/solve/ASKING.md A26). What was asked is gone from every place
// at once, and the server hears of it only once the time to undo it has passed, as when a crew is left
// (crews/leaving.ts), or at once when the reader leaves the room or this page may not be here to say so
// later. What the server never hears of is simply still there.
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { askDismissed } from "@crossy/protocol";
import type { ClueAsk, EndAsksRequest } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { dismissToast, toast } from "@/components/ui/sonner";
import { UNDO_MS } from "../crews/leaving";
import { pageEnds } from "../net/pageEnds";
import { clueKey } from "./marks";
import { clueName } from "./words";

const D = Copy.asking.dismiss;

export interface Dismissing {
  readonly gameId: string;
  /** Each clue, with the latest ask about it that the reader had. */
  readonly clues: readonly EndAsksRequest[];
  /** Tell the server of one. It is called once, and has to outlive the page. */
  readonly send: (one: EndAsksRequest) => Promise<{ readonly ok: boolean }>;
  /** The page keeps the keyboard where it is: a board that somebody types on. */
  readonly leavesKeyboard?: boolean;
}

/** The line that says what was dismissed. */
export interface DismissedLine {
  readonly message: string;
  readonly leavesKeyboard: boolean;
  readonly onUndo: () => void;
  /** The pointer or the keyboard came onto the line, or went. */
  readonly onHold: (held: boolean) => void;
  readonly onAway: () => void;
}
export interface DismissedLines {
  readonly show: (id: string, line: DismissedLine) => void;
  readonly hide: (id: string) => void;
}

interface Entry extends Dismissing {
  readonly line: string;
  clock: ReturnType<typeof setTimeout> | null;
  told: boolean;
  /** Those the server did not take are not in it. */
  ends: readonly EndAsksRequest[];
}

const sayDismissed = (clues: readonly EndAsksRequest[]): string =>
  clues.length === 1
    ? D.done({ label: clueName(clues[0]!.clue) })
    : D.doneMany({ count: clues.length });

export class Dismissals {
  private entries: readonly Entry[] = [];
  private listeners = new Set<() => void>();
  private stopWatching: (() => void) | null = null;
  private you: string | null = null;
  private lines = 0;

  constructor(private readonly on: DismissedLines) {}

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  /** Another one whenever `without` may answer differently. */
  readonly getSnapshot = (): unknown => this.entries;

  /** What is left of a room's asks. */
  readonly without = (
    gameId: string,
    asks: readonly ClueAsk[],
  ): readonly ClueAsk[] => {
    const ends = this.entries.flatMap((one) =>
      one.gameId === gameId ? one.ends : [],
    );
    if (ends.length === 0) return asks;
    const left = asks.filter(
      (ask) =>
        !ends.some(
          ({ clue, askedAt }) =>
            clueKey(clue) === clueKey(ask.clue) && askDismissed(ask, askedAt),
        ),
    );
    return left.length === asks.length ? asks : left;
  };

  /** Whose they are. What somebody else dismissed is told and forgotten. */
  belongTo(you: string): void {
    if (you === this.you) return;
    this.you = you;
    if (this.entries.length === 0) return;
    void this.sendNow();
    this.entries = [];
    this.changed();
  }

  dismiss(what: Dismissing): void {
    if (what.clues.length === 0) return;
    const entry: Entry = {
      ...what,
      line: `dismissed-${++this.lines}`,
      clock: null,
      told: false,
      ends: what.clues,
    };
    this.entries = [...this.entries, entry];
    this.wait(entry);
    this.on.show(entry.line, {
      message: sayDismissed(entry.clues),
      leavesKeyboard: entry.leavesKeyboard === true,
      onUndo: () => {
        if (entry.told) return;
        this.settle(entry);
        this.entries = this.entries.filter((one) => one !== entry);
        this.changed();
      },
      onHold: (held) => {
        if (entry.told) return;
        this.stop(entry);
        if (!held) this.wait(entry);
      },
      onAway: () => {
        if (this.entries.includes(entry)) void this.send(entry);
      },
    });
    this.changed();
  }

  /** Tell the server of what was dismissed, in one room or in all of them. */
  readonly sendNow = async (gameId?: string): Promise<void> => {
    await Promise.all(
      this.entries
        .filter((one) => gameId === undefined || one.gameId === gameId)
        .map((one) => this.send(one)),
    );
  };

  private wait(entry: Entry): void {
    entry.clock = setTimeout(() => void this.send(entry), UNDO_MS);
  }
  private stop(entry: Entry): void {
    if (entry.clock !== null) clearTimeout(entry.clock);
    entry.clock = null;
  }
  /** There is nothing to undo any more. */
  private settle(entry: Entry): void {
    this.stop(entry);
    this.on.hide(entry.line);
  }

  private async send(entry: Entry): Promise<void> {
    if (entry.told) return;
    entry.told = true;
    this.settle(entry);
    this.watch();
    const answers = await Promise.all(
      entry.clues.map((one) => entry.send(one).catch(() => ({ ok: false }))),
    );
    if (answers.every(({ ok }) => ok)) return;
    entry.ends = entry.clues.filter((_, i) => answers[i]!.ok);
    this.entries = this.entries.filter(
      (one) => one !== entry || entry.ends.length > 0,
    );
    this.changed();
  }

  private changed(): void {
    this.entries = [...this.entries];
    this.watch();
    for (const listener of [...this.listeners]) listener();
  }

  /** Listen for the page's end while there is something the server has not been told. */
  private watch(): void {
    const waits = this.entries.some((one) => !one.told);
    if (waits === (this.stopWatching !== null)) return;
    if (waits) this.stopWatching = pageEnds(() => void this.sendNow());
    else {
      this.stopWatching?.();
      this.stopWatching = null;
    }
  }
}

/** This page's. */
export const dismissals = new Dismissals({
  show: (id, { message, leavesKeyboard, onUndo, onHold, onAway }) =>
    toast({
      id,
      tone: "neutral",
      message,
      action: { label: D.undo, onPress: onUndo },
      stands: { ...(leavesKeyboard && { leavesKeyboard }), onHold, onAway },
    }),
  hide: dismissToast,
});

/** What is left of one room's asks, as things are dismissed and brought back. */
export function useNotDismissed(
  gameId: string,
  asks: readonly ClueAsk[],
): readonly ClueAsk[] {
  const now = useSyncExternalStore(
    dismissals.subscribe,
    dismissals.getSnapshot,
    dismissals.getSnapshot,
  );
  return useMemo(
    () => dismissals.without(gameId, asks),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `now` is what `without` answers from.
    [gameId, asks, now],
  );
}

/** The same for many rooms, without those that have nothing left. */
export function useRoomsNotDismissed<
  R extends { readonly gameId: string; readonly asks: readonly ClueAsk[] },
>(): (rooms: readonly R[]) => readonly R[] {
  const now = useSyncExternalStore(
    dismissals.subscribe,
    dismissals.getSnapshot,
    dismissals.getSnapshot,
  );
  return useCallback(
    (rooms) => withoutDismissed(dismissals, rooms),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as above.
    [now],
  );
}

export const withoutDismissed = <
  R extends { readonly gameId: string; readonly asks: readonly ClueAsk[] },
>(
  { without }: Pick<Dismissals, "without">,
  rooms: readonly R[],
): readonly R[] =>
  rooms.flatMap((room) => {
    const asks = without(room.gameId, room.asks);
    if (asks === room.asks) return [room];
    return asks.length === 0 ? [] : [{ ...room, asks }];
  });
