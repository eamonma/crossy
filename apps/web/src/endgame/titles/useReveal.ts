// The titles reveal's run on one screen: its sequence, its clock and whether it is over. Every
// screen of a room starts its clock at the finish it saw land, so screens that saw it together play
// together with nothing sent between them (ENDGAME-SURFACE.md 2.8 rule 14). Titles that arrive
// after their first title was due start a little after they arrive instead, so none is cut; a
// screen that catches up once the ceremony is over never starts it (scene.ts `anchorOf`).
import { useEffect, useMemo, useRef, useState } from "react";
import { closingLine } from "./reader";
import type { SaidTitle } from "./reader";
import { anchorOf } from "./scene";
import type { Scene } from "./scene";
import { buildSequence } from "./sequence";
import type { Sequence } from "./sequence";
import { endOf } from "./light";

export interface RevealRun {
  readonly seq: Sequence;
  /** Seconds on the reveal's clock. */
  readonly t: number;
  readonly done: boolean;
  /** End it here, now (a member stepping out of Play again early). */
  readonly skip: () => void;
}

export function useReveal({
  titles,
  scene,
  startMs,
  solo,
  cast,
  nameOf,
  alone = false,
}: {
  titles: readonly SaidTitle[];
  /** Null: this screen plays no reveal. */
  scene: Scene | null;
  /** The wall clock (ms) the reveal's clock starts from: the finish this screen saw land. */
  startMs: number;
  solo: boolean;
  cast: readonly string[];
  nameOf: (userId: string) => string;
  /** One title's moment alone: no closing line. */
  alone?: boolean;
}): RevealRun | null {
  const names = useRef(nameOf);
  names.current = nameOf;
  const castKey = cast.join("\u0000");
  const seq = useMemo(
    () =>
      scene === null
        ? null
        : buildSequence({
            titles,
            solo,
            beat: scene.beat,
            first: scene.first,
            closing: closingLine(solo),
            cast,
            nameOf: (id) => names.current(id),
            alone,
          }),
    // The cast is read by its content; a fresh array of the same people is the same reveal.
    [titles, scene, solo, castKey, alone],
  );

  // Anchored once, when the sequence first exists.
  const [anchor, setAnchor] = useState<number | "missed" | null>(null);
  useEffect(() => {
    if (seq === null || anchor !== null) return;
    setAnchor(anchorOf(seq, startMs, Date.now()));
  }, [seq, anchor, startMs]);

  const [t, setT] = useState(0);
  const [skipped, setSkipped] = useState(false);
  const end = seq === null ? 0 : endOf(seq);
  const missed = anchor === "missed";
  const done =
    seq !== null && (skipped || missed || (anchor !== null && t >= end));

  useEffect(() => {
    if (anchor === null || anchor === "missed" || done) return;
    let id = 0;
    const tick = () => {
      setT((Date.now() - anchor) / 1000);
      id = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(id);
  }, [anchor, done]);

  const skip = useMemo(() => () => setSkipped(true), []);
  if (seq === null || anchor === null) return null;
  return { seq, t: missed ? end : t, done, skip };
}
