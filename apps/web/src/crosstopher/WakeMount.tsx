// Where a room hands the finish wake its inputs. It decides once, at the live completion edge, and
// loads the drawing (FinishWake.tsx, him and the tile plate) only when he does wake, so a room that
// never finishes live pays for none of it. ReplayWakeMount does the same for the endgame's replay:
// the same wake, every time play arrives at the finish.
import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { useReducedMotion } from "../ui/settings/useReducedMotion";
import { FinishArrival, replayWake } from "./replayWake";
import type { ReplayMoment } from "./replayWake";
import { finishWake } from "./wakeChooser";
import type { Wake, WakeBoard } from "./wakeChooser";

const FinishWake = lazy(() => import("./FinishWake"));

/** A wake and its run: a new run restarts the drawing from its first beat. */
interface Run {
  readonly wake: Wake;
  readonly n: number;
}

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
  const [run, setRun] = useState<Run | null>(null);
  useEffect(() => {
    if (decided.current || !bloom) return;
    // Once per mount, and the bloom edge itself happens once per game seen live (INV-3).
    decided.current = true;
    const w = finishWake({ bloom, finalCell, reduce, board });
    setRun(w === null ? null : { wake: w, n: 1 });
  }, [bloom, finalCell, reduce, board]);

  return <Drawn run={run} board={board} onDone={() => setRun(null)} />;
}

/** The replay, as the endgame's player hands out its frames (EndgamePlayer.onFrame). */
export interface ReplayFrames {
  onFrame(cb: (m: ReplayMoment) => void): () => void;
}

export function ReplayWakeMount({
  replay,
  count,
  finalCell,
  board,
}: {
  replay: ReplayFrames;
  /** Keystrokes in the replay: the finish's position. */
  count: number;
  /** The last square filled in the replay: its last keystroke's square. */
  finalCell: number | null;
  board: WakeBoard;
}) {
  const reduce = useReducedMotion();
  const reduceNow = useRef(reduce);
  reduceNow.current = reduce;
  const [run, setRun] = useState<Run | null>(null);
  useEffect(() => {
    const watch = new FinishArrival(count);
    return replay.onFrame((m) => {
      if (!watch.see(m)) return;
      const w = replayWake({
        arrived: true,
        reduce: reduceNow.current,
        finalCell,
        board,
      });
      // A replay short enough to arrive again before he settles starts him over.
      if (w !== null) setRun((r) => ({ wake: w, n: (r?.n ?? 0) + 1 }));
    });
  }, [replay, count, finalCell, board]);

  return <Drawn run={run} board={board} onDone={() => setRun(null)} />;
}

function Drawn({
  run,
  board,
  onDone,
}: {
  run: Run | null;
  board: WakeBoard;
  onDone: () => void;
}) {
  if (run === null) return null;
  return (
    <Suspense fallback={null}>
      <FinishWake
        key={run.n}
        wake={run.wake}
        cols={board.cols}
        rows={board.rows}
        onDone={onDone}
      />
    </Suspense>
  );
}
