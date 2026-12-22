// The board's salience kept on the clock (salience.ts; design/solve/SALIENCE.md Y2, Y12 to Y16). The
// caller gives the board as it stands each render; this returns what the board paints: the squares
// that stay forward and where the board is between rest and stepped back, or null at rest.
import { useEffect, useMemo, useRef, useState } from "react";
import {
  REST,
  decideSalience,
  salienceApplies,
  settled,
  stageOf,
  tell,
  wantsRoom,
} from "./salience";
import type { BoardFacts, Salience, Stage } from "./salience";

/** What the board paints: which squares are forward, and the stage it is at. */
export interface BoardSalience {
  readonly forward: Salience;
  readonly stage: Exclude<Stage, "forward">;
}

const NONE: ReadonlySet<number> = new Set();

export function useBoardSalience(
  facts: Omit<BoardFacts, "leaving">,
  reduced: boolean,
): BoardSalience | null {
  const { on, live, own, linked, friends, called } = facts;
  const applies = salienceApplies(facts);
  const wants = wantsRoom(facts);
  const [{ clock, now }, setTime] = useState({ clock: REST, now: 0 });

  // Told only when the answer changes, so moving inside a clue, or between two that name nothing,
  // renders the board once, as it did before.
  useEffect(() => {
    const at = Date.now();
    setTime((was) => {
      const next = tell(was.clock, { applies, wants }, at);
      return next === was.clock ? was : { clock: next, now: at };
    });
  }, [applies, wants]);

  const { stage, next } = stageOf(clock, now, reduced);
  useEffect(() => {
    if (next === null) return;
    const id = setTimeout(
      () => {
        const at = Math.max(Date.now(), next);
        setTime((was) => ({ clock: settled(was.clock, at), now: at }));
      },
      Math.max(0, next - Date.now()),
    );
    return () => clearTimeout(id);
  }, [next]);

  // The entries last linked, which stay forward while the board waits (Y14).
  const last = useRef<ReadonlySet<number>>(NONE);
  useEffect(() => {
    if (linked.size > 0) last.current = linked;
  }, [linked]);

  const resting = stage === "forward";
  const ownCell = own?.cell;
  const ownCells = own?.cells;
  const forward = useMemo(
    () =>
      resting
        ? null
        : decideSalience({
            on,
            live,
            own:
              ownCell === undefined || ownCells === undefined
                ? null
                : { cell: ownCell, cells: ownCells },
            linked,
            leaving: wants ? null : last.current,
            friends,
            called,
          }),
    [resting, on, live, ownCell, ownCells, linked, wants, friends, called],
  );
  return resting || forward === null ? null : { forward, stage };
}
