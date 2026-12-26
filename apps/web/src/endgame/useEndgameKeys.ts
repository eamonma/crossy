// The keyboard. The room's own reaction keys come first (`/` and its ring, `!`, `?`), aimed at the
// square the endgame would land on. With the board focused by the person, the board takes the
// arrows, Enter and Space itself (Board.tsx: a focus square, and Enter opens what its preview
// shows); the focus it takes quietly as the endgame opens takes none of them. The clue list
// keeps its own keys while focus is in it. Anywhere else, the map in endgameKeyMap.ts.
import { useEffect, useRef } from "react";
import type { UseReactions } from "../reactions/useReactions";
import type { EndgamePlayer } from "./player";
import { endgameKeyAction } from "./endgameKeyMap";

const typing = (e: KeyboardEvent) => {
  const t = e.target as HTMLElement | null;
  return (
    !!t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)
  );
};
const onButton = (e: KeyboardEvent) =>
  !!(e.target as HTMLElement | null)?.closest?.("button, [role=button]");
/** The board handles its own keys while it has focus the person gave it. The focus it takes
 * quietly as the endgame opens (`data-quiet-focus`) leaves them to the room, so the arrows step
 * the moments until the person clicks the board or tabs into it. */
export const boardTakesKeys = (target: EventTarget | null): boolean =>
  !!(target as HTMLElement | null)?.closest?.(
    ".er-board:not([data-quiet-focus])",
  );
const onBoard = (e: KeyboardEvent) => boardTakesKeys(e.target);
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
      const action = endgameKeyAction(e.key, {
        story: engine.story !== null,
        onButton: onButton(e),
      });
      if (action === "boost") {
        if (!e.repeat) engine.boost(true);
        return;
      }
      if (r.current.handleKeyDown(e.key, engine.reactionTarget(), e.repeat)) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (action === "close") {
        const snap = engine.getSnapshot();
        if (snap.fan) engine.closeFan();
        else if (engine.story) engine.closeWord();
        else return;
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (onBoard(e) || action === null) return;
      switch (action) {
        case "toggle":
          engine.toggle();
          break;
        case "next":
          engine.step(1, false);
          break;
        case "previous":
          engine.step(-1, false);
          break;
        case "storyNext":
          engine.storyStepRow(1);
          break;
        case "storyPrevious":
          engine.storyStepRow(-1);
          break;
        case "rowDown":
          engine.moveRow(1);
          break;
        case "rowUp":
          engine.moveRow(-1);
          break;
        case "wordNext":
          engine.moveWord(1);
          break;
        case "wordPrevious":
          engine.moveWord(-1);
          break;
        case "openLine":
          engine.openLine();
          break;
        case "slower":
          engine.cycleSpeed(-1);
          break;
        case "faster":
          engine.cycleSpeed(1);
          break;
      }
      e.preventDefault();
      e.stopPropagation();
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
