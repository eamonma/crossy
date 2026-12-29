// The React seam over the call's hold machine (hold.ts; design/solve/FLARE.md F2 to F6): the
// button's pointer and click paths and the board's call key drive one machine, so one rest covers
// both. A send reads the cursor as it stands at that moment and picks the word through target.ts.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type React from "react";
import type { Direction } from "@crossy/engine";
import type { Clue, Puzzle } from "../domain/types";
import { HOLD_IDLE, holdDeadline, holdStep } from "./hold";
import type { HoldEvent, HoldState } from "./hold";
import { clueTarget, flareTarget, flareWord } from "./target";
import { takesCallKey } from "./callKey";

export { CALL_KEY } from "./callKey";

/** Where a hold was let go too early: the button or the key, whose hints differ. */
export type CallSource = "button" | "key";

export interface Call {
  readonly state: HoldState;
  /** The button's handlers. */
  readonly button: {
    readonly onPointerDown: (e: React.PointerEvent) => void;
    readonly onClick: (e: React.MouseEvent) => void;
    readonly onContextMenu: (e: React.MouseEvent) => void;
  };
  /** The call key's press on the board: true when it was taken, so the caller drops the event. */
  keyDown(key: string, repeat: boolean): boolean;
  /** The call key let go: true when it was the call key. */
  keyUp(key: string): boolean;
  /** Call the room to the cursor's word at once, for a press that was deliberate already (F3). */
  now(): void;
  /** Call the room to a clue the sender need not be on (ASKING.md A7). Pressed on purpose, so it goes at
   * once, and it rests with the button. */
  toClue(clue: Clue, filled: ReadonlySet<number>): void;
}

export function useCall(opts: {
  readonly store: { flare(cell: number, direction: Direction): void };
  readonly puzzle: Pick<
    Puzzle,
    "cols" | "rows" | "blocks" | "acrossClues" | "downClues"
  >;
  /** The sender's cursor; never moved by a call (F4). */
  readonly cursor: { readonly cell: number; readonly direction: Direction };
  /** A host or solver in an ongoing, synced game (F2). Off cancels a hold in progress. */
  readonly enabled: boolean;
  /** A hold let go before it sent (F3). */
  readonly onHint: (source: CallSource) => void;
  /** A call went out, to this word (F5's quiet line and haptic). */
  readonly onSent: (word: Clue) => void;
}): Call {
  const [state, setState] = useState<HoldState>(HOLD_IDLE);
  const stateRef = useRef(state);
  const live = useRef(opts);
  live.current = opts;
  // Which control started the hold in progress, for the hint it earns.
  const source = useRef<CallSource>("button");

  type Target = { cell: number; direction: Direction };
  const step = useCallback((e: HoldEvent, to?: Target): void => {
    const out = holdStep(stateRef.current, e);
    stateRef.current = out.state;
    setState(out.state);
    const o = live.current;
    if (out.hint) o.onHint(source.current);
    if (!out.send) return;
    const target = to ?? flareTarget(o.puzzle, o.cursor);
    if (target === null) return;
    o.store.flare(target.cell, target.direction);
    const word = flareWord(o.puzzle, target.cell, target.direction);
    if (word !== null) o.onSent(word);
  }, []);

  // The machine changes by itself at the end of a hold and of a rest.
  useEffect(() => {
    const at = holdDeadline(state);
    if (at === null) return;
    const id = setTimeout(
      () => step({ type: "elapsed", at: Date.now() }),
      Math.max(0, at - Date.now()),
    );
    return () => clearTimeout(id);
  }, [state, step]);

  // F2: the button leaving (the game completing, the role changing) cancels a hold mid-way.
  useEffect(() => {
    if (!opts.enabled && stateRef.current.kind === "holding")
      step({ type: "cancel", at: Date.now() });
  }, [opts.enabled, step]);

  // A pointer hold ends on a release anywhere: the finger may slide off the button.
  const endPointer = useRef<(() => void) | null>(null);
  useEffect(() => () => endPointer.current?.(), []);

  const now = useCallback((): void => {
    if (live.current.enabled) step({ type: "activate", at: Date.now() });
  }, [step]);

  const button = useMemo(
    () => ({
      onPointerDown: (e: React.PointerEvent) => {
        if (e.button !== 0 || !live.current.enabled) return;
        source.current = "button";
        step({ type: "press", at: Date.now() });
        const release = (): void => {
          end();
          step({ type: "release", at: Date.now() });
        };
        const cancel = (): void => {
          end();
          step({ type: "cancel", at: Date.now() });
        };
        const end = (): void => {
          window.removeEventListener("pointerup", release);
          window.removeEventListener("pointercancel", cancel);
          endPointer.current = null;
        };
        endPointer.current?.();
        endPointer.current = end;
        window.addEventListener("pointerup", release);
        window.addEventListener("pointercancel", cancel);
      },
      // A click with no pointer behind it (detail 0) is a keyboard, screen reader, switch or voice
      // activation: deliberate already, so it sends at once (F3). A pointer's click is the hold's.
      onClick: (e: React.MouseEvent) => {
        if (e.detail === 0) now();
      },
      // A long press must never open the system's menu over the button.
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    }),
    [step, now],
  );

  const keyDown = useCallback(
    (key: string, repeat: boolean): boolean => {
      if (!takesCallKey(key) || !live.current.enabled) return false;
      if (!repeat) {
        source.current = "key";
        step({ type: "press", at: Date.now() });
      }
      return true;
    },
    [step],
  );
  const keyUp = useCallback(
    (key: string): boolean => {
      if (!takesCallKey(key)) return false;
      if (source.current === "key") step({ type: "release", at: Date.now() });
      return true;
    },
    [step],
  );

  const toClue = useCallback(
    (clue: Clue, filled: ReadonlySet<number>): void => {
      if (!live.current.enabled) return;
      step(
        { type: "activate", at: Date.now() },
        clueTarget(clue, live.current.cursor, filled),
      );
    },
    [step],
  );

  return { state, button, keyDown, keyUp, now, toClue };
}
