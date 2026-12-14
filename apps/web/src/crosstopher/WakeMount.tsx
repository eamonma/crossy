// Where the room hands the finish wake its inputs. It decides once, at the live completion edge, and
// loads the drawing (FinishWake.tsx, him and the tile plate) only when he does wake, so a room that
// never finishes live pays for none of it.
import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { useReducedMotion } from "../ui/settings/useReducedMotion";
import { finishWake } from "./wakeChooser";
import type { Wake, WakeBoard } from "./wakeChooser";

const FinishWake = lazy(() => import("./FinishWake"));

export function WakeMount({
  bloom,
  finalCell,
  board,
}: {
  /** The live completion edge (useCompletionBloomEdge). */
  bloom: boolean;
  /** The store's finishing square (GameStore.finalCell). */
  finalCell: number | null;
  board: WakeBoard;
}) {
  const reduce = useReducedMotion();
  const decided = useRef(false);
  const [wake, setWake] = useState<Wake | null>(null);
  useEffect(() => {
    if (decided.current || !bloom) return;
    // Once per mount, and the bloom edge itself happens once per game seen live (INV-3).
    decided.current = true;
    setWake(finishWake({ bloom, finalCell, reduce, board }));
  }, [bloom, finalCell, reduce, board]);

  if (wake === null) return null;
  return (
    <Suspense fallback={null}>
      <FinishWake
        wake={wake}
        cols={board.cols}
        rows={board.rows}
        onDone={() => setWake(null)}
      />
    </Suspense>
  );
}
