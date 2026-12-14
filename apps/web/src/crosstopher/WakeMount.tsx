// Where a room hands the finish wake its inputs. It decides once, at the live completion edge, and
// loads the drawing (FinishWake.tsx, him and the tile plate) only when he does wake, so a room that
// never finishes live pays for none of it. ReplayWakeMount does the same for the endgame's replay:
// the same wake, the first time this device watches the game through to the finish.
import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { useReducedMotion } from "../ui/settings/useReducedMotion";
import { FinishArrival, liveWoke, replaySeen, replayWake } from "./replayWake";
import type { ReplayMoment, WakeMemory } from "./replayWake";
import { finishWake } from "./wakeChooser";
import type { Wake, WakeBoard } from "./wakeChooser";

const FinishWake = lazy(() => import("./FinishWake"));

export function WakeMount({
  bloom,
  finalCell,
  board,
  gameId,
}: {
  /** The live completion edge (useCompletionBloomEdge). */
  bloom: boolean;
  /** The store's finishing square (GameStore.finalCell). */
  finalCell: number | null;
  board: WakeBoard;
  /** Noted when he wakes, so the replay keeps him asleep for this game in this session. */
  gameId: string;
}) {
  const reduce = useReducedMotion();
  const decided = useRef(false);
  const [wake, setWake] = useState<Wake | null>(null);
  useEffect(() => {
    if (decided.current || !bloom) return;
    // Once per mount, and the bloom edge itself happens once per game seen live (INV-3).
    decided.current = true;
    const w = finishWake({ bloom, finalCell, reduce, board });
    if (w !== null) liveWoke.add(gameId);
    setWake(w);
  }, [bloom, finalCell, reduce, board, gameId]);

  return <Drawn wake={wake} board={board} onDone={() => setWake(null)} />;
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
  gameId,
  seen = replaySeen,
  live = liveWoke,
}: {
  replay: ReplayFrames;
  /** Keystrokes in the replay: the finish's position. */
  count: number;
  /** The last square filled in the replay: its last keystroke's square. */
  finalCell: number | null;
  board: WakeBoard;
  gameId: string;
  seen?: WakeMemory;
  live?: WakeMemory;
}) {
  const reduce = useReducedMotion();
  const reduceNow = useRef(reduce);
  reduceNow.current = reduce;
  const [wake, setWake] = useState<Wake | null>(null);
  useEffect(() => {
    const watch = new FinishArrival(count);
    return replay.onFrame((m) => {
      if (!watch.see(m)) return;
      const w = replayWake({
        arrived: true,
        reduce: reduceNow.current,
        gameId,
        finalCell,
        board,
        seen,
        live,
      });
      if (w !== null) setWake(w);
    });
  }, [replay, count, finalCell, board, gameId, seen, live]);

  return <Drawn wake={wake} board={board} onDone={() => setWake(null)} />;
}

function Drawn({
  wake,
  board,
  onDone,
}: {
  wake: Wake | null;
  board: WakeBoard;
  onDone: () => void;
}) {
  if (wake === null) return null;
  return (
    <Suspense fallback={null}>
      <FinishWake
        wake={wake}
        cols={board.cols}
        rows={board.rows}
        onDone={onDone}
      />
    </Suspense>
  );
}
