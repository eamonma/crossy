// The titles reveal's run on one screen: its sequence, its clock and whether it is over. Every
// screen of a room starts its clock at the finish it saw land, so screens that saw it together play
// together with nothing sent between them (ENDGAME-SURFACE.md 2.8 rule 14). Titles that arrive
// after their first title was due start a little after they arrive instead, so none is cut.
import { useEffect, useMemo, useRef, useState } from "react";
import { closingLine } from "./reader";
import type { SaidTitle } from "./reader";
import type { Scene } from "./scene";
import { buildSequence } from "./sequence";
import type { Sequence } from "./sequence";
import { endOf } from "./light";

/** A late start leaves this long before the first title. */
const LATE_LEAD = 1.2;

export interface RevealRun {
  readonly seq: Sequence;
  /** Seconds on the reveal's clock. */
  readonly t: number;
  readonly done: boolean;
  /** End it here, now (a member stepping out early). */
  readonly skip: () => void;
}

export function useReveal({
  titles,
  scene,
  startMs,
  solo,
  cast,
  nameOf,
}: {
  titles: readonly SaidTitle[];
  /** Null: this screen plays no reveal. */
  scene: Scene | null;
  /** The wall clock (ms) the reveal's clock starts from: the finish this screen saw land. */
  startMs: number;
  solo: boolean;
  cast: readonly string[];
  nameOf: (userId: string) => string;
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
          }),
    // The cast is read by its content; a fresh array of the same people is the same reveal.
    [titles, scene, solo, castKey],
  );

  // Anchored once, when the sequence first exists.
  const [anchor, setAnchor] = useState<number | null>(null);
  useEffect(() => {
    if (seq === null || anchor !== null) return;
    const now = Date.now();
    const first = seq.cards[0]!.start;
    const late = (now - startMs) / 1000 > first - LATE_LEAD;
    setAnchor(late ? now - (first - LATE_LEAD) * 1000 : startMs);
  }, [seq, anchor, startMs]);

  const [t, setT] = useState(0);
  const [skipped, setSkipped] = useState(false);
  const end = seq === null ? 0 : endOf(seq);
  const done = seq !== null && (skipped || (anchor !== null && t >= end));

  useEffect(() => {
    if (anchor === null || done) return;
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
  return { seq, t, done, skip };
}
