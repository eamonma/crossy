// The keyboard. The room's own reaction keys come first (`/` and its ring, `!`, `?`), aimed at the
// square the endgame would land on. With the board focused, the board takes the arrows, Enter and
// Space itself (Board.tsx: a focus square, and Enter opens what its preview shows). The clue list
// keeps its own keys while focus is in it. Anywhere else:
//
//   Space            play and pause (in Story, the word's replay)
//   Right, Left      the next or previous moment (in Story, the next or previous go)
//   Down, Up, J, K   one row (in Story, the next or previous word)
//   Enter            open the word under the line
//   Escape           close the tray, then Story
//   , and .          slower and faster; Shift held plays at twice the speed
import { useEffect, useRef } from "react";
import type { UseReactions } from "../reactions/useReactions";
import type { EndgamePlayer } from "./player";

const typing = (e: KeyboardEvent) => {
  const t = e.target as HTMLElement | null;
  return (
    !!t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)
  );
};
const onButton = (e: KeyboardEvent) =>
  (e.target as HTMLElement | null)?.tagName === "BUTTON";
/** The board handles its own keys while it has focus. */
const onBoard = (e: KeyboardEvent) =>
  !!(e.target as HTMLElement | null)?.closest?.(".er-board");
/** A dialog over the room, or the clue list's page (`data-own-keys`), owns every key while focus
 * is in it: Escape closes it, not Story under it, and its arrows never step the play. */
const inDialog = (e: KeyboardEvent) =>
  !!(e.target as HTMLElement | null)?.closest?.(
    "[role=dialog], [data-own-keys]",
  );

export function useEndgameKeys(
  engine: EndgamePlayer,
  reactions: UseReactions,
): void {
  const r = useRef(reactions);
  r.current = reactions;
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (typing(e) || inDialog(e) || e.metaKey || e.ctrlKey || e.altKey)
        return;
      if (e.key === "Shift") {
        if (!e.repeat) engine.boost(true);
        return;
      }
      if (r.current.handleKeyDown(e.key, engine.reactionTarget(), e.repeat)) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      const snap = engine.getSnapshot();
      if (e.key === "Escape") {
        if (snap.fan) engine.closeFan();
        else if (engine.story) engine.closeWord();
        else return;
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (onBoard(e)) return;
      const story = engine.story !== null;
      let handled = true;
      switch (e.key) {
        case " ":
          if (onButton(e)) handled = false;
          else engine.toggle();
          break;
        case "ArrowRight":
          if (story) engine.storyStepRow(1);
          else engine.step(1, false);
          break;
        case "ArrowLeft":
          if (story) engine.storyStepRow(-1);
          else engine.step(-1, false);
          break;
        case "ArrowDown":
        case "j":
        case "J":
          if (story) engine.moveWord(1);
          else engine.moveRow(1);
          break;
        case "ArrowUp":
        case "k":
        case "K":
          if (story) engine.moveWord(-1);
          else engine.moveRow(-1);
          break;
        case "Enter":
          if (onButton(e) || story) handled = false;
          else engine.openLine();
          break;
        case ",":
        case "<":
          engine.cycleSpeed(-1);
          break;
        case ".":
        case ">":
          engine.cycleSpeed(1);
          break;
        default:
          handled = false;
      }
      if (handled) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === "Shift") engine.boost(false);
      r.current.handleKeyUp(e.key);
    };
    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", up, true);
    return () => {
      window.removeEventListener("keydown", down, true);
      window.removeEventListener("keyup", up, true);
    };
  }, [engine]);
}
