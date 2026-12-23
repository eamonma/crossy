// Keys and presses while a run is played again. The arrows step, with Shift to the next failure,
// Space plays and pauses, and a press on the grid follows the entry there. Escape ends it, and so
// does a press on anything that is not the replay's. No other key does anything: what it would have
// done was meant for the grid as it looks now, which is not the grid it would land in.
import { useEffect } from "react";
import type { RefObject } from "react";
import { squareAt } from "../../../grid/units";
import type { Replay } from "./replay";

/** On everything a replay draws outside the grid. */
export const REPLAY_PART = "data-replay-part";
const PASSES = new Set(["Tab", "Shift", "Control", "Alt", "Meta", "CapsLock"]);

export function useReplayInput(
  root: RefObject<HTMLElement | null>,
  replay: Replay | null,
  end: () => void,
): void {
  useEffect(() => {
    if (replay === null) return;
    const where = ({ target }: Event): "part" | "grid" | "away" => {
      if (!(target instanceof Element)) return "away";
      if (target.closest(`[${REPLAY_PART}]`) !== null) return "part";
      return root.current?.contains(target) === true ? "grid" : "away";
    };
    const onKey = (e: KeyboardEvent) => {
      if (PASSES.has(e.key)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return end();
      const { target } = e;
      const pressable =
        target instanceof Element && target.closest("button") !== null;
      // A button's own keys, and the ones that scroll what is beside the grid.
      if (pressable && (e.key === " " || e.key === "Enter")) return;
      if (
        /^(ArrowUp|ArrowDown|PageUp|PageDown)$/.test(e.key) &&
        where(e) === "part"
      )
        return;
      e.preventDefault();
      e.stopPropagation();
      switch (e.key) {
        case " ":
          if (!e.repeat) replay.toggle();
          return;
        case "ArrowRight":
          return e.shiftKey ? replay.hopToDead(1) : replay.hop(1);
        case "ArrowLeft":
          return e.shiftKey ? replay.hopToDead(-1) : replay.hop(-1);
        case "Home":
          return replay.holdAt(0);
        case "End":
          return replay.holdAt(replay.run.steps);
        case "Escape":
          if (replay.state.read().following === null) end();
          else replay.follow(null);
      }
    };
    /** The click after a press on the grid is part of it. */
    const onPress = (e: Event) => {
      const at = where(e);
      if (at === "part") return;
      if (at === "away") return end();
      e.preventDefault();
      e.stopPropagation();
      const canvas = root.current?.querySelector(".st-stage");
      const { button, clientX, clientY } = e as PointerEvent;
      if (e.type !== "pointerdown" || button !== 0 || canvas == null) return;
      const hit = squareAt(
        replay.run.shape,
        canvas.getBoundingClientRect(),
        clientX,
        clientY,
      );
      if (hit !== null) replay.followAt(hit.square);
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", onPress, true);
    window.addEventListener("click", onPress, true);
    window.addEventListener("contextmenu", onPress, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onPress, true);
      window.removeEventListener("click", onPress, true);
      window.removeEventListener("contextmenu", onPress, true);
    };
  }, [root, replay, end]);
}
