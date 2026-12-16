// Lift a moment to the TV (design/post-game/ENDGAME-SURFACE.md 2.8, "The TV stages, the phones
// glance"): at rest on a moment, the top of the column offers the word the moment names, through
// the word view's own slot (wordAction.ts), so the room's remote can put it up on the TV with the
// show-a-word press it already sends. A moment that names no word offers nothing. The endgame
// knows nothing of TVs: with nothing in the slot, nothing is drawn.
import type { LogRow } from "./logRows";
import { useEngine, useSnap } from "./playerContext";
import type { ClueRef } from "./wire";
import { useWordAction } from "./wordAction";

/** The word a row's moment names: the first word its sentences name. Null for a word row, the
 * end row, or a moment that names no word. */
export function liftWord(row: LogRow | undefined): ClueRef | null {
  return row?.kind === "pick" ? (row.pick.clues[0] ?? null) : null;
}

/** At rest on a moment that names a word: the slot's control for that word, naming it. */
export function MomentLift({ desktop }: { desktop: boolean }) {
  const engine = useEngine();
  const snap = useSnap();
  const action = useWordAction();
  if (action === null || snap.playing || snap.storyKey !== null) return null;
  const word = liftWord(engine.rows[snap.lit]);
  if (word === null) return null;
  return (
    <div
      className="ec-lift"
      data-part="lift"
      data-desktop={desktop ? "" : undefined}
    >
      {action(word, true)}
    </div>
  );
}
