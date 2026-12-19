// The React seam over the reaction model (Wave 7.3): it owns the ReactionModel instance, subscribes
// the view to it, wires the store's incoming-reaction relay into it, and holds the small bit of
// UI state the pure model does not, namely the radial HUD's open/anchor state, the captured-key
// state, and the HUD's idle-close timer. Everything sequenced lives in the model or the pure
// reactionKeys reducer; this file is only the glue between them and React, so both game surfaces
// (LiveGame and the demo) share one wiring.
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { GameStore } from "../store/gameStore";
import { ReactionModel } from "./reactionModel";
import type { ReactionBurst, ReactionEntry } from "./reactionModel";
import { holdCount } from "./spam";
import type { ReactionHold } from "./useHoldPress";
import {
  HUD_CLOSED,
  REACTION_KEYS_IDLE,
  reactionKeyDown,
  reactionKeyUp,
} from "./reactionKeys";
import type { HudState, ReactionKeyState } from "./reactionKeys";
import type { ResolvedReactionSet } from "./reactionSet";

/** How long the radial HUD waits with no input before it closes itself (owner ruling: ~3 s). */
const HUD_IDLE_MS = 3000;

export interface UseReactions {
  /** The live stickers to paint (raw entries; CrosswordGrid piles and positions them). */
  readonly entries: readonly ReactionEntry[];
  /** The fountains rising now: frames that stood for more than one sticker (the finish spam). */
  readonly bursts?: readonly ReactionBurst[];
  /**
   * Whether a held reaction streams the finish spam (PROTOCOL.md §9): the game is complete. A tap
   * is one sticker either way.
   */
  readonly spam?: boolean;
  readonly hudOpen: boolean;
  /** The cell the open HUD is anchored to, for positioning the overlay. */
  readonly hudCell: number | null;
  /** Fire a reaction at an explicit cell (the tray, anchored to the caller's cursor cell), with
   * the finish spam's `count`. Whether a frame went out: the 5-a-second cap may hold it. */
  readonly send: (
    emoji: string,
    cell: number,
    count?: number,
  ) => boolean | void;
  /** Fire from an open HUD slot (click): anchors to the HUD's cell and dismisses the ring,
   * matching the fire-and-dismiss keyboard rule. */
  readonly sendFromHud: (emoji: string) => void;
  readonly closeHud: () => void;
  /**
   * Handle one keydown (leader, mapped, direct, Esc, captured repeats). Returns true when the
   * caller should preventDefault and skip the letter handler; false lets an unmapped key fall
   * through as a normal keystroke (the accidental-`/` rule).
   */
  readonly handleKeyDown: (
    key: string,
    cell: number,
    repeat: boolean,
  ) => boolean;
  /** Handle one keyup: releases a captured mapped key back to normal typing. */
  readonly handleKeyUp: (key: string) => void;
}

export function useReactions(
  store: GameStore,
  reactionSet: ResolvedReactionSet,
  /** The game is complete: a held reaction key streams the finish spam (PROTOCOL.md §9). */
  spam = false,
): UseReactions {
  const model = useMemo(
    () =>
      new ReactionModel({
        send: (emoji, cell, count) => store.react(emoji, cell, count),
        selfUserId: () => store.selfUserId,
      }),
    [store],
  );
  useEffect(() => () => model.dispose(), [model]);

  const version = useSyncExternalStore(model.subscribe, model.getVersion);
  const entries = useMemo(() => {
    void version;
    return model.entries;
  }, [model, version]);
  const bursts = useMemo(() => {
    void version;
    return model.bursts;
  }, [model, version]);

  // Route the store's incoming reaction notices into the model (PROTOCOL.md §6). The store relays
  // but stores nothing, so this is the only place an inbound reaction becomes a sprite.
  useEffect(
    () => store.subscribeReaction((r) => model.receive(r)),
    [store, model],
  );

  // The reducer's full state lives in a ref (the captured key never affects render); only the HUD
  // slice mirrors into React state so the ring mounts and unmounts.
  const stateRef = useRef<ReactionKeyState>(REACTION_KEYS_IDLE);
  const [hud, setHud] = useState<HudState>(HUD_CLOSED);
  const idleRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearIdle = useCallback(() => {
    if (idleRef.current !== null) {
      clearTimeout(idleRef.current);
      idleRef.current = null;
    }
  }, []);
  const applyState = useCallback((next: ReactionKeyState) => {
    if (next === stateRef.current) return;
    const hudChanged = next.hud !== stateRef.current.hud;
    stateRef.current = next;
    if (hudChanged) setHud(next.hud);
  }, []);
  const armIdle = useCallback(() => {
    clearIdle();
    idleRef.current = setTimeout(() => {
      idleRef.current = null;
      applyState({ hud: HUD_CLOSED, captured: stateRef.current.captured });
    }, HUD_IDLE_MS);
  }, [clearIdle, applyState]);
  useEffect(() => () => clearIdle(), [clearIdle]);

  const closeHud = useCallback(() => {
    clearIdle();
    applyState({ hud: HUD_CLOSED, captured: stateRef.current.captured });
  }, [clearIdle, applyState]);

  const send = useCallback(
    (emoji: string, cell: number, count?: number): boolean =>
      model.send(emoji, cell, count),
    [model],
  );

  // A held reaction key on a completed board (PROTOCOL.md §9): its auto-repeats carry the hold's
  // ramp, one step for each frame that went out under the 5-a-second cap. Its keyup ends it.
  const holdRef = useRef<{ key: string; frame: number } | null>(null);

  const sendFromHud = useCallback(
    (emoji: string) => {
      const cell = stateRef.current.hud.cell;
      if (cell === null) return;
      model.send(emoji, cell);
      // Fire-and-dismiss, matching the keyboard rule (owner ruling 2026-07-14). A pointer fire
      // has no held key, so there is nothing to capture.
      closeHud();
    },
    [model, closeHud],
  );

  const handleKeyDown = useCallback(
    (key_: string, cell: number, repeat: boolean): boolean => {
      const result = reactionKeyDown(
        reactionSet,
        stateRef.current,
        key_,
        cell,
        repeat,
      );
      if (result.fire !== null) {
        const held = holdRef.current;
        const key = key_.toLowerCase();
        if (!repeat || held === null || held.key !== key) {
          holdRef.current = spam ? { key, frame: 0 } : null;
        }
        const hold = holdRef.current;
        const count = hold === null ? 1 : holdCount(hold.frame);
        if (model.send(result.fire.emoji, result.fire.cell, count) && hold)
          hold.frame += 1;
      }
      applyState(result.state);
      if (result.state.hud.open) armIdle();
      else clearIdle();
      return result.consumed;
    },
    [reactionSet, model, applyState, armIdle, clearIdle, spam],
  );

  const handleKeyUp = useCallback(
    (key: string): void => {
      if (holdRef.current?.key === key.toLowerCase()) holdRef.current = null;
      applyState(reactionKeyUp(reactionSet, stateRef.current, key));
    },
    [reactionSet, applyState],
  );

  return {
    entries,
    bursts,
    spam,
    hudOpen: hud.open,
    hudCell: hud.cell,
    send,
    sendFromHud,
    closeHud,
    handleKeyDown,
    handleKeyUp,
  };
}

/**
 * The hold of a reaction sent at `cell` (the tray, at the cursor) on a completed board: a tap is
 * one sticker, a hold streams the finish spam there (PROTOCOL.md §9). Undefined before completion,
 * where a reaction button is a plain click.
 */
export function cellHold(
  reactions: UseReactions,
  cell: number,
): ReactionHold | undefined {
  if (reactions.spam !== true) return undefined;
  return {
    first: (emoji) => (reactions.send(emoji, cell) !== false ? cell : null),
    again: (emoji, at, count) => reactions.send(emoji, at, count) !== false,
  };
}

/**
 * The hold of the `/` ring's slots on a completed board: the first frame closes the ring as a tap
 * does, and the rest of the hold lands on the ring's square.
 */
export function hudHold(reactions: UseReactions): ReactionHold | undefined {
  const cell = reactions.hudCell;
  if (reactions.spam !== true || cell === null) return undefined;
  return {
    first: (emoji) => {
      const sent = reactions.send(emoji, cell) !== false;
      reactions.closeHud();
      return sent ? cell : null;
    },
    again: (emoji, at, count) => reactions.send(emoji, at, count) !== false,
  };
}
