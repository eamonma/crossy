// The flare in a live room (design/solve/FLARE.md F1 to F18), one seam for LiveApp: the call
// button and key, the line over the reaction row, the board's two marks and its duck, and the
// polite words a screen reader hears. LiveApp places what this returns and moves its own cursor
// only when the person goes or comes back (F12, F13).
import { useCallback, useMemo } from "react";
import type { ReactNode, RefObject } from "react";
import type { Direction } from "@crossy/engine";
import { Copy } from "@crossy/copy/web";
import type { Clue, Puzzle } from "../domain/types";
import type { GameStore } from "../store/gameStore";
import type { BoardDuck, BoardFlare } from "../ui/CrosswordGrid";
import { duckForward } from "../ui/duck";
import { useBoardDuck } from "../ui/useBoardDuck";
import { toast } from "@/components/ui/sonner";
import { isMacPlatform } from "../shortcuts/chords";
import { keycaps } from "../shortcuts/catalog";
import { boardFlare } from "./boardFlare";
import { CallButton } from "./CallButton";
import { FlareLine } from "./FlareLine";
import { sentLine } from "./lines";
import { mayFlare } from "./target";
import { CALL_KEY, useCall } from "./useCall";
import type { Call, CallSource } from "./useCall";
import { useRoomFlare } from "./useRoomFlare";

type Cursor = { readonly cell: number; readonly direction: Direction };

/** How long the sender's quiet line and the hold hint stay (F3, F5). */
export const QUIET_LINE_MS = 2500;
/** The sender's line. */
export const SENT_TOAST = "flare-sent";

const NOTHING: ReadonlySet<number> = new Set();

export interface LiveFlare {
  /** The call button for the end of the reaction row, or null where the person has none (F2). */
  readonly button: ReactNode;
  /** The line over the reaction row, or null. */
  readonly line: ReactNode;
  /** The reaction row is covered by the line. */
  readonly covered: boolean;
  /** The polite words for a live region (F18). */
  readonly announce: string;
  readonly gridFlare: BoardFlare | null;
  /** The squares the call's marks are on, which every other rule keeps forward (SALIENCE.md Y6). */
  readonly called: ReadonlySet<number>;
  readonly gridDuck: BoardDuck | null;
  /** The duck's phase, for the board's wrapper (its stickers step back too). */
  readonly duckPhase: BoardDuck["phase"] | undefined;
  /** The call key on the board (F6): true when taken. */
  keyDown(key: string, repeat: boolean): boolean;
  keyUp(key: string): boolean;
  /** Call the room to the cursor's word at once, or null for somebody who may not call (F2). */
  readonly now: Call["now"] | null;
  /** Call the room to a held clue (ASKING.md A7). */
  readonly toClue: Call["toClue"];
  /** The sender's rest: neither the button nor the menu sends (F5). */
  readonly resting: boolean;
}

export function useLiveFlare(opts: {
  readonly store: GameStore;
  readonly puzzle: Puzzle;
  readonly role: "host" | "solver" | "spectator";
  readonly cursor: Cursor;
  /** The viewer's current word, kept forward by the duck. */
  readonly ownWord: readonly number[];
  /** Move the viewer's own cursor, as if they had put it there. */
  readonly moveTo: (cursor: Cursor) => void;
  readonly boardRef: RefObject<HTMLElement | null>;
  /** No sheet or list over the board (F16). */
  readonly boardShown: boolean;
  readonly isDark: boolean;
  readonly reduced: boolean;
  /** Your initial and wire colour, for the button's face (F1); the colour is null until the
   * first snapshot names it. */
  readonly self: { readonly initial: string; readonly color: string | null };
  /** Draw the sender's line another way, with the faces of those who are away (ASKING.md A8). False: it
   * has nothing to add. */
  readonly onSent?: (word: Clue) => boolean;
}): LiveFlare {
  const { store, puzzle, cursor, isDark, reduced, boardRef, moveTo } = opts;
  const duck = useBoardDuck(reduced);
  const request = duck.request;
  const onCall = useCallback(
    (shown: { clue: { cells: readonly number[] } }, change: string) => {
      // F9, F14: a new word ducks the board; a join or a move does not run it again.
      if (change === "new" || change === "replaced")
        request({ keep: new Set(shown.clue.cells) });
    },
    [request],
  );
  const room = useRoomFlare({
    store,
    puzzle,
    boardShown: opts.boardShown,
    reduced,
    onCall,
  });

  const keyName = useMemo(() => keyLabel(), []);
  const enabled = mayFlare({
    role: opts.role,
    status: store.status,
    sync: store.sync,
  });
  const call = useCall({
    store,
    puzzle,
    cursor,
    enabled,
    onHint: (source: CallSource) =>
      toast({
        id: "flare-hint",
        tone: "neutral",
        message:
          source === "key" && keyName !== null
            ? Copy.room.flare.keyHint({ key: keyName })
            : Copy.room.flare.holdHint,
        duration: QUIET_LINE_MS,
      }),
    onSent: (word) => {
      if (opts.onSent?.(word) !== true)
        toast({
          id: SENT_TOAST,
          tone: "neutral",
          message: sentLine(word),
          duration: QUIET_LINE_MS,
        });
      // F5: one light haptic on a phone, where the browser has one.
      if (typeof navigator !== "undefined" && "vibrate" in navigator)
        navigator.vibrate(10);
    },
  });

  const focusBoard = (): void => boardRef.current?.focus();
  const { shown, phase } = room;
  const line =
    shown !== null && phase !== null ? (
      <FlareLine
        key={shown.key}
        shown={shown}
        phase={phase}
        isDark={isDark}
        reduced={reduced}
        cursor={cursor}
        onGo={() => {
          const goal = room.go(cursor);
          if (goal !== null) moveTo(goal);
          focusBoard();
        }}
        onBack={() => {
          const from = room.back();
          if (from !== null) moveTo(from);
          focusBoard();
        }}
        onDismiss={() => {
          room.dismiss();
          focusBoard();
        }}
        onFocusLost={focusBoard}
      />
    ) : null;

  const gridFlare =
    shown !== null && phase !== null ? boardFlare(shown, phase, isDark) : null;
  const marks = phase === "on" ? shown : null;
  const called = useMemo(
    () =>
      marks === null
        ? NOTHING
        : new Set([...marks.clue.cells, ...marks.callers.map((c) => c.cell)]),
    [marks],
  );
  const gridDuck =
    duck.phase !== null && duck.keep !== null
      ? {
          forward: duckForward(duck.keep, {
            cells: opts.ownWord,
            cell: cursor.cell,
          }),
          phase: duck.phase,
        }
      : null;

  // F2: a host's or solver's while the game is ongoing. Drawn from the first frame, like the tray,
  // so its arrival moves nothing; it sends only once the room has synced.
  const button =
    opts.role !== "spectator" && store.status === "ongoing" ? (
      <CallButton
        call={call}
        face={opts.self}
        isDark={isDark}
        keyName={keyName}
        disabled={!enabled}
      />
    ) : null;

  return {
    button,
    line,
    covered: line !== null && phase === "on",
    announce: room.announce,
    gridFlare,
    called,
    gridDuck,
    duckPhase: duck.phase ?? undefined,
    keyDown: (key, repeat) => call.keyDown(key, repeat),
    keyUp: (key) => call.keyUp(key),
    now: enabled ? call.now : null,
    toClue: call.toClue,
    resting: call.state.kind === "resting",
  };
}

/** The call key's name for a tooltip on a computer, or null where there is likely no keyboard. */
function keyLabel(): string | null {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function")
    return null;
  if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches)
    return null;
  return (
    keycaps({ key: CALL_KEY }, isMacPlatform(navigator.userAgent))[0] ?? null
  );
}
