// Where a room hands the finish wake its inputs. It decides once, at the live completion edge, and
// loads the drawing (FinishWake.tsx, him and the tile plate) only when he does wake, so a room that
// never finishes live pays for none of it. ReplayWakeMount does the same for the endgame's replay:
// the same wake, every time play arrives at the finish. MilestoneMount plays the glance at half and
// three quarters of a live fill (milestone.ts). Each takes the spotlight for its length, so he is
// never on a screen twice at once: a finish cuts a glance or a blink short and plays in full; any
// other moment that comes while one plays is dropped (spotlight.ts).
import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { orNothing } from "../lib/orNothing";
import { useReducedMotion } from "../ui/settings/useReducedMotion";
import type { LiveFill } from "../store/gameStore";
import { MilestoneWatch, spentMemory } from "./milestone";
import type { KeyValue, MilestoneWake } from "./milestone";
import { FinishArrival, replayWake } from "./replayWake";
import type { ReplayMoment } from "./replayWake";
import { spotlight } from "./spotlight";
import { wakeDoneMs } from "./wakeBeats";
import type { WakeKind } from "./wakeBeats";
import { finishWake } from "./wakeChooser";
import type { Wake, WakeBoard } from "./wakeChooser";

const FinishWake = lazy(orNothing(() => import("./FinishWake")));

/** A wake and its run: a new run restarts the drawing from its first beat. */
interface Run {
  readonly wake: Wake | MilestoneWake;
  readonly n: number;
}

/** Whether a wake of `kind` may play now; if so it holds the spotlight, and `cut` ends it early
 * should a finish arrive. */
const onStage = (kind: WakeKind, cut?: () => void): boolean =>
  spotlight.take(performance.now(), wakeDoneMs(kind), kind, cut);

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
    setRun(w === null || !onStage("finish") ? null : { wake: w, n: 1 });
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
      // One arriving while a finish wake is still up is dropped; a glance or a blink it cuts short.
      if (w !== null && onStage("finish"))
        setRun((r) => ({ wake: w, n: (r?.n ?? 0) + 1 }));
    });
  }, [replay, count, finalCell, board]);

  return <Drawn run={run} board={board} onDone={() => setRun(null)} />;
}

/** The room's live fills, as the store hands them out (GameStore.subscribeLiveFill). */
export interface LiveFills {
  subscribeLiveFill(cb: (f: LiveFill) => void): () => void;
}

function sessionStore(): KeyValue {
  return {
    get: (k) => window.sessionStorage.getItem(k),
    set: (k, v) => window.sessionStorage.setItem(k, v),
  };
}

export function MilestoneMount({
  fills,
  board,
  gameId,
  memory = sessionStore(),
}: {
  fills: LiveFills;
  board: WakeBoard;
  /** The milestones played are kept per game for the session. */
  gameId: string;
  memory?: KeyValue;
}) {
  const reduce = useReducedMotion();
  const reduceNow = useRef(reduce);
  reduceNow.current = reduce;
  const mem = useRef(memory);
  const [run, setRun] = useState<Run | null>(null);
  useEffect(() => {
    const spent = spentMemory(mem.current);
    const watch = new MilestoneWatch(board, [], spent.read(gameId));
    return fills.subscribeLiveFill((f) => {
      watch.reseed(f.before);
      const beat = watch.step(f.cell, f.filled, reduceNow.current);
      spent.write(gameId, watch.spent);
      if (beat !== null && onStage("milestone", () => setRun(null)))
        setRun((r) => ({ wake: beat, n: (r?.n ?? 0) + 1 }));
    });
  }, [fills, board, gameId]);

  return (
    <Drawn
      run={run}
      board={board}
      kind="milestone"
      onDone={() => setRun(null)}
    />
  );
}

function Drawn({
  run,
  board,
  kind = "finish",
  onDone,
}: {
  run: Run | null;
  board: WakeBoard;
  kind?: WakeKind;
  onDone: () => void;
}) {
  if (run === null) return null;
  return (
    <Suspense fallback={null}>
      <FinishWake
        key={run.n}
        kind={kind}
        wake={run.wake}
        cols={board.cols}
        rows={board.rows}
        onDone={onDone}
      />
    </Suspense>
  );
}
